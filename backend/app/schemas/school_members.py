from uuid import UUID

from pydantic import Field, field_validator

from app.schemas.base import EntityRead, Schema


def _normalize_required_details(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Member Details cannot be empty")
    return cleaned


class SchoolMemberCreate(Schema):
    member_details: str = Field(min_length=1, max_length=500)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool = True

    @field_validator("member_details")
    @classmethod
    def _validate_member_details(cls, value: str) -> str:
        return _normalize_required_details(value)


class SchoolMemberUpdate(Schema):
    member_details: str | None = Field(default=None, min_length=1, max_length=500)
    display_order: int | None = Field(default=None, ge=0)
    is_active: bool | None = None

    @field_validator("member_details")
    @classmethod
    def _validate_member_details(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _normalize_required_details(value)


class SchoolMemberRead(EntityRead):
    member_details: str
    display_order: int
    is_active: bool


class SchoolMemberPublicRead(Schema):
    id: UUID
    member_details: str
    display_order: int


class SchoolMemberReorderRequest(Schema):
    ids: list[UUID] = Field(min_length=1)


__all__ = [
    "SchoolMemberCreate",
    "SchoolMemberPublicRead",
    "SchoolMemberRead",
    "SchoolMemberReorderRequest",
    "SchoolMemberUpdate",
]
