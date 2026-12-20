from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import EntityRead, Schema
from app.schemas.media import MediaRead

PageScope = Literal["nursery", "primary"]


class ActivityPhotoItemInput(Schema):
    media_id: UUID
    alt_text: str | None = Field(default=None, max_length=500)


class ActivityPhotoRead(EntityRead):
    activity_id: UUID
    media_id: UUID
    alt_text: str | None = None
    display_order: int
    media: MediaRead


class ExtracurricularActivityCreate(Schema):
    page_scope: PageScope
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True
    cover_media_id: UUID | None = None
    cover_photo_index: int | None = Field(default=None, ge=0)
    photos: list[ActivityPhotoItemInput] = Field(default_factory=list, max_length=100)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Activity name cannot be empty")
        return cleaned


class ExtracurricularActivityUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    cover_media_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Activity name cannot be empty")
        return cleaned


class ExtracurricularActivitySetCoverRequest(Schema):
    cover_media_id: UUID | None = None


class ExtracurricularActivityReorderRequest(Schema):
    page_scope: PageScope
    ids: list[UUID] = Field(min_length=1, max_length=500)


class ExtracurricularActivityAddPhotosRequest(Schema):
    photos: list[ActivityPhotoItemInput] = Field(min_length=1, max_length=100)


class ExtracurricularActivityPhotoUpdate(Schema):
    media_id: UUID | None = None
    alt_text: str | None = Field(default=None, max_length=500)


class ExtracurricularActivityReorderPhotosRequest(Schema):
    photo_ids: list[UUID]


class ExtracurricularActivityRead(EntityRead):
    page_scope: PageScope
    name: str
    description: str
    display_order: int
    is_active: bool
    cover_media_id: UUID | None = None
    cover_media: MediaRead | None = None
    photos: list[ActivityPhotoRead] = Field(default_factory=list)
