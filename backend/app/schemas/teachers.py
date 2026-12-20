from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, HttpUrl, field_validator

from app.schemas.base import EntityRead, Schema
from app.schemas.media import MediaRead

TeacherSchoolSection = Literal["nursery", "primary", "higher-secondary"]


def _normalize_required_text(value: str, field_label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} cannot be empty")
    return cleaned


class TeacherCreate(Schema):
    school_section: TeacherSchoolSection
    teacher_name: str = Field(min_length=1, max_length=200)
    qualification: str = Field(min_length=1, max_length=300)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True
    media_id: UUID | None = None

    @field_validator("teacher_name")
    @classmethod
    def _validate_teacher_name(cls, value: str) -> str:
        return _normalize_required_text(value, "Teacher name")

    @field_validator("qualification")
    @classmethod
    def _validate_qualification(cls, value: str) -> str:
        return _normalize_required_text(value, "Degree / qualification")


class TeacherUpdate(Schema):
    school_section: TeacherSchoolSection | None = None
    teacher_name: str | None = Field(default=None, min_length=1, max_length=200)
    qualification: str | None = Field(default=None, min_length=1, max_length=300)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    media_id: UUID | None = None

    @field_validator("teacher_name")
    @classmethod
    def _validate_teacher_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_text(value, "Teacher name")

    @field_validator("qualification")
    @classmethod
    def _validate_qualification(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_text(value, "Degree / qualification")


class TeacherMediaPublic(Schema):
    id: UUID
    image_url: Annotated[HttpUrl, Field(serialization_alias="imageUrl")]
    original_filename: str
    file_format: str
    width: int | None = None
    height: int | None = None
    alt_text: str
    resource_type: str = "image"


class TeacherRead(EntityRead):
    school_section: TeacherSchoolSection
    teacher_name: str
    qualification: str
    display_order: int
    is_active: bool
    media_id: UUID | None = None
    media: MediaRead | None = None


class TeacherPublicRead(Schema):
    id: UUID
    school_section: TeacherSchoolSection
    teacher_name: str
    qualification: str
    display_order: int
    media_id: UUID | None = None
    media: TeacherMediaPublic | None = None


class TeacherReorderRequest(Schema):
    school_section: TeacherSchoolSection
    ids: list[UUID] = Field(min_length=1)


__all__ = [
    "TeacherCreate",
    "TeacherMediaPublic",
    "TeacherPublicRead",
    "TeacherRead",
    "TeacherReorderRequest",
    "TeacherSchoolSection",
    "TeacherUpdate",
]
