from typing import Annotated
from uuid import UUID

from pydantic import Field, HttpUrl, field_validator

from app.schemas.base import EntityRead, Schema
from app.schemas.media import MediaRead


def _normalize_required_text(value: str, field_label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} cannot be empty")
    return cleaned


class SchoolLandDonorCreate(Schema):
    donor_name: str = Field(min_length=1, max_length=200)
    donor_details: str = Field(min_length=1, max_length=20000)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True
    media_id: UUID | None = None

    @field_validator("donor_name")
    @classmethod
    def _validate_donor_name(cls, value: str) -> str:
        return _normalize_required_text(value, "Donor name")

    @field_validator("donor_details")
    @classmethod
    def _validate_donor_details(cls, value: str) -> str:
        return _normalize_required_text(value, "Donor details")


class SchoolLandDonorUpdate(Schema):
    donor_name: str | None = Field(default=None, min_length=1, max_length=200)
    donor_details: str | None = Field(default=None, min_length=1, max_length=20000)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    media_id: UUID | None = None

    @field_validator("donor_name")
    @classmethod
    def _validate_donor_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_text(value, "Donor name")

    @field_validator("donor_details")
    @classmethod
    def _validate_donor_details(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_text(value, "Donor details")


class SchoolLandDonorMediaPublic(Schema):
    id: UUID
    image_url: Annotated[HttpUrl, Field(serialization_alias="imageUrl")]
    original_filename: str
    file_format: str
    width: int | None = None
    height: int | None = None
    alt_text: str
    resource_type: str = "image"


class SchoolLandDonorRead(EntityRead):
    donor_name: str
    donor_details: str
    display_order: int
    is_active: bool
    media_id: UUID | None = None
    media: MediaRead | None = None


class SchoolLandDonorPublicRead(Schema):
    id: UUID
    donor_name: str
    donor_details: str
    display_order: int
    media_id: UUID | None = None
    media: SchoolLandDonorMediaPublic | None = None


class SchoolLandDonorReorderRequest(Schema):
    ids: list[UUID] = Field(min_length=1, max_length=500)


__all__ = [
    "SchoolLandDonorCreate",
    "SchoolLandDonorMediaPublic",
    "SchoolLandDonorPublicRead",
    "SchoolLandDonorRead",
    "SchoolLandDonorReorderRequest",
    "SchoolLandDonorUpdate",
]
