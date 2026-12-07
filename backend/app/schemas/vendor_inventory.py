"""Buyer-facing reads of a vendor's most recent price list."""

import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel

from app.models.enums import AvailabilityStatus


class InventoryOffer(BaseModel):
    id: uuid.UUID
    vendor_name: str
    vendor_code: str
    item_code: str | None
    description: str | None
    upc: str | None
    catalog_item_number: str | None
    unit_cost: Decimal | None
    currency: str | None
    price_basis: str
    quantity: Decimal | None
    reported_quantity: str | None
    quantity_unit: str
    availability: AvailabilityStatus | None
    needs_review: bool
    received_at: datetime
    source: str
    filename: str
    row_number: int
    job_id: uuid.UUID


class SourceColumn(BaseModel):
    name: str
    value: str


class SourceFields(BaseModel):
    columns: list[SourceColumn]
