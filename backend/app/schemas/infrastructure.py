from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import EntityRead, Schema
from app.schemas.media import MediaRead


class InfrastructurePhotoRead(EntityRead):
    collection_id: UUID
    media_id: UUID
    alt_text: str | None
    display_order: int
    media: MediaRead


class InfrastructureClassesRead(Schema):
    id: UUID | None = None
    title: str = "Classes"
    description: str = ""
    photos: list[InfrastructurePhotoRead] = Field(default_factory=list)


class InfrastructureLaboratoryRead(EntityRead):
    name: str
    description: str
    display_order: int
    photos: list[InfrastructurePhotoRead] = Field(default_factory=list)


class InfrastructureOverviewRead(Schema):
    classes: InfrastructureClassesRead
    laboratories: list[InfrastructureLaboratoryRead] = Field(default_factory=list)


class InfrastructureClassesUpdate(Schema):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Category heading cannot be empty")
        return cleaned


class InfrastructurePhotoItemInput(Schema):
    media_id: UUID
    alt_text: str | None = Field(default=None, max_length=500)


class InfrastructureAddPhotosRequest(Schema):
    photos: list[InfrastructurePhotoItemInput] = Field(min_length=1, max_length=50)


class InfrastructurePhotoUpdate(Schema):
    alt_text: str | None = Field(default=None, max_length=500)


class InfrastructureReorderPhotosRequest(Schema):
    photo_ids: list[UUID]


class LaboratoryCreate(Schema):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Laboratory name cannot be empty")
        return cleaned


class LaboratoryUpdate(Schema):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=4000)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Laboratory name cannot be empty")
        return cleaned


class LaboratoryReorderRequest(Schema):
    lab_ids: list[UUID]
