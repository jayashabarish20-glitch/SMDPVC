from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.content import SchoolSectionStatistics
from app.schemas.school_statistics import (
    SchoolStatSection,
    SchoolStatisticsPublicRead,
    SchoolStatisticsRead,
)

VALID_SCHOOL_SECTIONS: frozenset[str] = frozenset(
    {"nursery", "primary", "higher-secondary"}
)


class SchoolStatisticsError(Exception):
    """Base error for School Section Statistics management."""


class SchoolStatisticsNotFoundError(SchoolStatisticsError):
    pass


class SchoolStatisticsValidationError(SchoolStatisticsError):
    pass


class SchoolStatisticsPersistenceError(SchoolStatisticsError):
    pass


def _validate_school_section(school_section: str) -> SchoolStatSection:
    if school_section not in VALID_SCHOOL_SECTIONS:
        raise SchoolStatisticsValidationError(
            f"Unsupported school section '{school_section}'. Expected 'nursery', 'primary', or 'higher-secondary'."
        )
    return school_section  # type: ignore[return-value]


def _validate_nonnegative_int(value: int, field_label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise SchoolStatisticsValidationError(
            f"{field_label} must be a non-negative whole number"
        )
    return value


def _serialize_admin(record: SchoolSectionStatistics) -> SchoolStatisticsRead:
    return SchoolStatisticsRead(
        id=record.id,
        created_at=record.created_at,
        updated_at=record.updated_at,
        school_section=_validate_school_section(record.school_section),
        total_students=record.total_students,
        total_teachers=record.total_teachers,
        total_classes=record.total_classes,
    )


def _serialize_public(record: SchoolSectionStatistics) -> SchoolStatisticsPublicRead:
    return SchoolStatisticsPublicRead(
        school_section=_validate_school_section(record.school_section),
        total_students=record.total_students,
        total_teachers=record.total_teachers,
        total_classes=record.total_classes,
    )


async def list_all_statistics(
    session: AsyncSession,
) -> list[SchoolStatisticsRead]:
    """List all configured school statistics records."""
    try:
        rows = list(
            (
                await session.scalars(
                    select(SchoolSectionStatistics).order_by(
                        SchoolSectionStatistics.school_section.asc()
                    )
                )
            ).all()
        )
        return [_serialize_admin(row) for row in rows]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolStatisticsPersistenceError(
            "Could not load school statistics"
        ) from exc


async def get_statistics(
    session: AsyncSession,
    school_section: str,
) -> SchoolStatisticsRead | None:
    """Get admin statistics for one school section, or None if not configured yet."""
    section = _validate_school_section(school_section)
    try:
        record = await session.scalar(
            select(SchoolSectionStatistics).where(
                SchoolSectionStatistics.school_section == section
            )
        )
        return _serialize_admin(record) if record is not None else None
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolStatisticsPersistenceError(
            "Could not load school statistics"
        ) from exc


async def get_public_statistics(
    session: AsyncSession,
    school_section: str,
) -> SchoolStatisticsPublicRead | None:
    """Get public statistics for one school section, or None if not configured yet."""
    section = _validate_school_section(school_section)
    try:
        record = await session.scalar(
            select(SchoolSectionStatistics).where(
                SchoolSectionStatistics.school_section == section
            )
        )
        return _serialize_public(record) if record is not None else None
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolStatisticsPersistenceError(
            "Could not load school statistics"
        ) from exc


async def upsert_statistics(
    session: AsyncSession,
    school_section: str,
    *,
    total_students: int,
    total_teachers: int,
    total_classes: int,
) -> SchoolStatisticsRead:
    """Create or update the three statistics counts for one school section."""
    section = _validate_school_section(school_section)
    students = _validate_nonnegative_int(total_students, "Total Students")
    teachers = _validate_nonnegative_int(total_teachers, "Total Teachers")
    classes = _validate_nonnegative_int(total_classes, "Total Classes")

    try:
        record = await session.scalar(
            select(SchoolSectionStatistics).where(
                SchoolSectionStatistics.school_section == section
            )
        )
        if record is None:
            record = SchoolSectionStatistics(
                school_section=section,
                total_students=students,
                total_teachers=teachers,
                total_classes=classes,
            )
            session.add(record)
        else:
            record.total_students = students
            record.total_teachers = teachers
            record.total_classes = classes

        await session.commit()
        await session.refresh(record)
        return _serialize_admin(record)
    except SchoolStatisticsError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolStatisticsPersistenceError(
            "Could not save school statistics"
        ) from exc


async def delete_statistics(
    session: AsyncSession,
    school_section: str,
) -> None:
    """Remove saved statistics for one school section."""
    section = _validate_school_section(school_section)
    try:
        record = await session.scalar(
            select(SchoolSectionStatistics).where(
                SchoolSectionStatistics.school_section == section
            )
        )
        if record is None:
            raise SchoolStatisticsNotFoundError(
                f"School statistics for '{section}' were not found"
            )
        await session.delete(record)
        await session.commit()
    except SchoolStatisticsError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolStatisticsPersistenceError(
            "Could not delete school statistics"
        ) from exc
