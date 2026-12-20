from typing import Literal

from pydantic import Field, StrictInt

from app.schemas.base import EntityRead, Schema

SchoolStatSection = Literal["nursery", "primary", "higher-secondary"]


class SchoolStatisticsUpsert(Schema):
    total_students: StrictInt = Field(ge=0)
    total_teachers: StrictInt = Field(ge=0)
    total_classes: StrictInt = Field(ge=0)


class SchoolStatisticsRead(EntityRead):
    school_section: SchoolStatSection
    total_students: int
    total_teachers: int
    total_classes: int


class SchoolStatisticsPublicRead(Schema):
    school_section: SchoolStatSection
    total_students: int
    total_teachers: int
    total_classes: int


__all__ = [
    "SchoolStatSection",
    "SchoolStatisticsPublicRead",
    "SchoolStatisticsRead",
    "SchoolStatisticsUpsert",
]
