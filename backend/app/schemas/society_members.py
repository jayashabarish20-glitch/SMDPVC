from typing import Annotated
from uuid import UUID

from pydantic import Field, HttpUrl, field_validator

from app.schemas.base import EntityRead, Schema
from app.schemas.media import MediaRead


def _normalize_required_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Member name cannot be empty")
    return cleaned


class SocietyMemberCreate(Schema):
    member_name: str = Field(min_length=1, max_length=200)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True
    media_id: UUID

    @field_validator("member_name")
    @classmethod
    def _validate_member_name(cls, value: str) -> str:
        return _normalize_required_name(value)


class SocietyMemberUpdate(Schema):
    member_name: str | None = Field(default=None, min_length=1, max_length=200)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    media_id: UUID | None = None

    @field_validator("member_name")
    @classmethod
    def _validate_member_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_name(value)


class SocietyMemberMediaPublic(Schema):
    id: UUID
    image_url: Annotated[HttpUrl, Field(serialization_alias="imageUrl")]
    original_filename: str
    file_format: str
    width: int | None = None
    height: int | None = None
    alt_text: str
    resource_type: str = "image"


class SocietyMemberRead(EntityRead):
    member_name: str
    display_order: int
    is_active: bool
    media_id: UUID | None = None
    media: MediaRead | None = None


class SocietyMemberPublicRead(Schema):
    id: UUID
    member_name: str
    display_order: int
    media_id: UUID | None = None
    media: SocietyMemberMediaPublic | None = None


class SocietyMemberReorderRequest(Schema):
    ids: list[UUID] = Field(min_length=1)


__all__ = [
    "SocietyMemberCreate",
    "SocietyMemberMediaPublic",
    "SocietyMemberPublicRead",
    "SocietyMemberRead",
    "SocietyMemberReorderRequest",
    "SocietyMemberUpdate",
]
