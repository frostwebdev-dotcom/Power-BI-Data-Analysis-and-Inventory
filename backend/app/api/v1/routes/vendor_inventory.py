"""Cross-vendor inventory and original supplier fields for all purchasing roles."""

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_storage, require_roles
from app.api.v1.routes.vendors import READ_ROLES
from app.core.security import Principal
from app.db.session import get_db
from app.imports.storage import StorageBackend
from app.schemas.products import CataloguePage
from app.schemas.vendor_inventory import InventoryOffer, SourceFields
from app.services.vendor_inventory import search_offers, source_fields

router = APIRouter(
    prefix="/vendor-inventory",
    tags=["vendor inventory"],
    responses={403: {"description": "The caller lacks the required role."}},
)
_read = Depends(require_roles(*READ_ROLES))


@router.get("")
def list_inventory(
    q: str = Query("", max_length=200),
    vendor_id: uuid.UUID | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    principal: Principal = _read,
    session: Session = Depends(get_db),
) -> CataloguePage[InventoryOffer]:
    return search_offers(
        session, principal.organization_id, q=q, vendor_id=vendor_id, page=page, page_size=page_size
    )


@router.get("/{row_id}/source")
def item_source(
    row_id: uuid.UUID,
    principal: Principal = _read,
    session: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> SourceFields:
    return source_fields(session, storage, principal.organization_id, row_id)
