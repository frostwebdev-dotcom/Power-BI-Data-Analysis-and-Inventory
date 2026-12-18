"""Buyer searches span completed vendor feeds, independently of catalog matching."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from itertools import zip_longest
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError, ServiceUnavailableError
from app.imports.readers import UnreadableFile, open_rows
from app.imports.storage import StorageBackend, StorageError
from app.matching.normalize import normalize_gtin
from app.models.ingestion import ImportJob, ImportJobRow
from app.models.vendor import VendorImportProfile
from app.schemas.products import CataloguePage
from app.schemas.vendor_inventory import InventoryOffer, SourceColumn, SourceFields
from app.services.import_profiles import read_options_of
from app.services.imports import open_raw

# Rank files before applying any search. A removed product cannot reappear from
# an older file just because it matches the buyer's query.
_FEEDS = """
    with feeds as (
        select j.id, j.vendor_id, p.name as source, f.uploaded_at, f.original_filename,
               p.price_semantics, p.quantity_semantics,
               row_number() over (
                   partition by j.vendor_id, p.name
                   order by f.uploaded_at desc, j.completed_at desc, j.id desc
               ) as position
        from import_jobs j
        join import_files f on f.id = j.import_file_id and f.organization_id = :org
        join vendor_import_profiles p on p.id = j.vendor_import_profile_id
            and p.vendor_id = j.vendor_id and p.organization_id = :org
        where j.organization_id = :org and j.status in ('COMPLETED', 'COMPLETED_WITH_ERRORS')
    )
"""
_FROM = """
    from feeds f
    join vendors v on v.id = f.vendor_id and v.organization_id = :org
    join import_job_rows r on r.import_job_id = f.id and r.organization_id = :org
    left join products p on p.id = r.product_id and p.organization_id = :org
    where f.position = 1 and r.status in ('OK', 'WARNING', 'ERROR')
        and r.normalized_data ->> 'superseded_by_row' is null
        and (r.description is not null or r.vendor_sku is not null or r.raw_upc is not null)
"""
_COLUMNS = """
    select r.id, v.name as vendor_name, v.code as vendor_code,
           r.raw_data ->> 'vendor_sku' as item_code, r.description, r.raw_upc as upc,
           coalesce(p.catalog_item_number, r.catalog_item_number) as catalog_item_number,
           r.unit_cost, r.currency, coalesce(f.price_semantics ->> 'per', 'each') as price_basis,
           r.quantity, r.raw_data ->> 'quantity_available' as reported_quantity,
           coalesce(f.quantity_semantics ->> 'unit', 'each') as quantity_unit,
           r.availability_status as availability, (r.status = 'ERROR') as needs_review,
           f.uploaded_at as received_at, f.source, f.original_filename as filename,
           r.row_number, f.id as job_id
"""


def search_offers(
    session: Session,
    org: uuid.UUID,
    *,
    q: str,
    vendor_id: uuid.UUID | None,
    page: int,
    page_size: int,
) -> CataloguePage[InventoryOffer]:
    params: dict[str, Any] = {"org": org}
    conditions = _FROM
    if vendor_id is not None:
        conditions += " and f.vendor_id = :vendor"
        params["vendor"] = vendor_id
    for index, term in enumerate(q.split()):
        key = f"term_{index}"
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        params[key] = f"%{escaped}%"
        gtin = normalize_gtin(term)
        params[f"barcode_{index}"] = gtin.canonical if gtin.usable else term
        # The placeholder names come exclusively from enumerate. All buyer input
        # is bound; LIKE metacharacters are literal parts of an item code.
        matches = [
            f"lower({column}) like lower(:{key}) escape '\\'"
            for column in (
                "r.description",
                "r.raw_data ->> 'vendor_sku'",
                "r.raw_upc",
                "coalesce(p.catalog_item_number, r.catalog_item_number)",
            )
        ]
        matches.append(f"r.normalized_upc = :barcode_{index}")
        conditions += " and (" + " or ".join(matches) + ")"
    count = session.scalar(text(_FEEDS + " select count(*) " + conditions), params)
    order = " order by lower(r.description), v.code, f.source, r.row_number, r.id"
    rows = session.execute(
        text(_FEEDS + _COLUMNS + conditions + order + " limit :limit offset :offset"),
        {**params, "limit": page_size, "offset": (page - 1) * page_size},
    ).mappings()
    return CataloguePage(
        items=[InventoryOffer.model_validate(row) for row in rows],
        total=int(count or 0),
        page=page,
        page_size=page_size,
    )


def _fields(headers: Sequence[str], cells: Sequence[str]) -> SourceFields:
    return SourceFields(
        columns=[
            SourceColumn(name=name or f"Column {index}", value=value)
            for index, (name, value) in enumerate(zip_longest(headers, cells, fillvalue=""), 1)
        ]
    )


def source_fields(
    session: Session, storage: StorageBackend, org: uuid.UUID, row_id: uuid.UUID
) -> SourceFields:
    found = session.execute(
        select(ImportJobRow, ImportJob, VendorImportProfile)
        .join(ImportJob, ImportJob.id == ImportJobRow.import_job_id)
        .join(VendorImportProfile, VendorImportProfile.id == ImportJob.vendor_import_profile_id)
        .where(
            ImportJobRow.organization_id == org,
            ImportJobRow.id == row_id,
            ImportJob.organization_id == org,
            VendorImportProfile.organization_id == org,
        )
    ).one_or_none()
    if found is None:
        raise NotFoundError("This vendor item could not be found.")
    row, job, profile = found
    cells = row.normalized_data.get("source_cells")
    if isinstance(cells, list):
        return _fields(job.error_details["parsing"]["observed_headers"], cells)

    # Older imports only stored mapped values. Read the exact retained bytes,
    # using the immutable profile version and physical row from that import.
    try:
        stream = open_rows(open_raw(storage, job), read_options_of(profile))
        for original in stream.rows:
            if original.row_number == row.row_number:
                return _fields(stream.headers, original.cells + original.extra_cells)
    except (StorageError, UnreadableFile) as exc:
        raise ServiceUnavailableError("The original vendor file could not be read.") from exc
    raise NotFoundError("This row could not be located in the original vendor file.")
