import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import Teacher
from app.models.media import Media
from app.schemas.media import MediaRead
from app.schemas.teachers import (
    TeacherMediaPublic,
    TeacherPublicRead,
    TeacherRead,
    TeacherSchoolSection,
)
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)

VALID_SCHOOL_SECTIONS: frozenset[str] = frozenset(
    {"nursery", "primary", "higher-secondary"}
)


class TeacherError(Exception):
    """Base error for Teacher Directory management."""


class TeacherNotFoundError(TeacherError):
    pass


class TeacherValidationError(TeacherError):
    pass


class TeacherPersistenceError(TeacherError):
    pass


def _validate_school_section(school_section: str) -> TeacherSchoolSection:
    if school_section not in VALID_SCHOOL_SECTIONS:
        raise TeacherValidationError(
            f"Unsupported school section '{school_section}'. Expected 'nursery', 'primary', or 'higher-secondary'."
        )
    return school_section  # type: ignore[return-value]


def _teacher_query():
    return (
        select(Teacher)
        .options(selectinload(Teacher.media))
        .execution_options(populate_existing=True)
    )


def _visible_media(teacher: Teacher) -> Media | None:
    if teacher.media is not None and not teacher.media.deletion_pending:
        return teacher.media
    return None


def _serialize_admin(teacher: Teacher) -> TeacherRead:
    media = _visible_media(teacher)
    return TeacherRead(
        id=teacher.id,
        created_at=teacher.created_at,
        updated_at=teacher.updated_at,
        school_section=_validate_school_section(teacher.school_section),
        teacher_name=teacher.teacher_name,
        qualification=teacher.qualification,
        display_order=teacher.display_order,
        is_active=teacher.is_active,
        media_id=teacher.media_id if media is not None else None,
        media=MediaRead.model_validate(media) if media is not None else None,
    )


def _serialize_public(teacher: Teacher) -> TeacherPublicRead:
    media = _visible_media(teacher)
    return TeacherPublicRead(
        id=teacher.id,
        school_section=_validate_school_section(teacher.school_section),
        teacher_name=teacher.teacher_name,
        qualification=teacher.qualification,
        display_order=teacher.display_order,
        media_id=teacher.media_id if media is not None else None,
        media=(
            TeacherMediaPublic.model_validate(media, from_attributes=True)
            if media is not None
            else None
        ),
    )


async def _get_teacher_orm(
    session: AsyncSession,
    teacher_id: UUID,
    *,
    is_active_only: bool = False,
) -> Teacher:
    query = _teacher_query().where(Teacher.id == teacher_id)
    if is_active_only:
        query = query.where(Teacher.is_active.is_(True))
    teacher = await session.scalar(query)
    if teacher is None:
        raise TeacherNotFoundError("Teacher was not found")
    return teacher


async def _validate_media_id(session: AsyncSession, media_id: UUID) -> None:
    media = await session.scalar(select(Media).where(Media.id == media_id))
    if media is None:
        raise TeacherNotFoundError(f"Media {media_id} was not found")
    if media.deletion_pending:
        raise TeacherValidationError("Selected teacher photo is pending deletion")
    if media.resource_type != "image":
        raise TeacherValidationError(
            "Only image files can be used for teacher photographs"
        )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from teachers; Cloudinary cleanup remains pending",
            media_id,
        )


async def _next_display_order(session: AsyncSession, school_section: str) -> int:
    max_order = await session.scalar(
        select(func.coalesce(func.max(Teacher.display_order), -1)).where(
            Teacher.school_section == school_section
        )
    )
    return (max_order if max_order is not None else -1) + 1


async def list_teachers(
    session: AsyncSession,
    *,
    school_section: str | None = None,
    is_active_only: bool = False,
) -> list[TeacherRead]:
    """List teacher records, optionally filtered to one school section."""
    validated_section = (
        _validate_school_section(school_section)
        if school_section is not None
        else None
    )
    try:
        query = _teacher_query()
        if validated_section is not None:
            query = query.where(Teacher.school_section == validated_section)
        if is_active_only:
            query = query.where(Teacher.is_active.is_(True))
        query = query.order_by(
            Teacher.display_order.asc(),
            Teacher.created_at.asc(),
        )
        teachers = list((await session.scalars(query)).unique().all())
        return [_serialize_admin(teacher) for teacher in teachers]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not load teachers") from exc


async def list_public_teachers(
    session: AsyncSession,
    school_section: str,
) -> list[TeacherPublicRead]:
    """List active teachers strictly scoped to one school section."""
    validated_section = _validate_school_section(school_section)
    try:
        query = (
            _teacher_query()
            .where(
                Teacher.school_section == validated_section,
                Teacher.is_active.is_(True),
            )
            .order_by(
                Teacher.display_order.asc(),
                Teacher.created_at.asc(),
            )
        )
        teachers = list((await session.scalars(query)).unique().all())
        return [_serialize_public(teacher) for teacher in teachers]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not load teachers") from exc


async def get_teacher(
    session: AsyncSession,
    teacher_id: UUID,
    *,
    is_active_only: bool = False,
) -> TeacherRead:
    """Get a single teacher record by ID."""
    try:
        teacher = await _get_teacher_orm(
            session,
            teacher_id,
            is_active_only=is_active_only,
        )
        return _serialize_admin(teacher)
    except TeacherError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not load teacher details") from exc


async def create_teacher(
    session: AsyncSession,
    *,
    school_section: str,
    teacher_name: str,
    qualification: str,
    display_order: int | None = None,
    is_active: bool = True,
    media_id: UUID | None = None,
) -> TeacherRead:
    """Create a new Teacher record in the selected school section."""
    validated_section = _validate_school_section(school_section)
    cleaned_name = teacher_name.strip()
    if not cleaned_name:
        raise TeacherValidationError("Teacher name cannot be empty")
    cleaned_qualification = qualification.strip()
    if not cleaned_qualification:
        raise TeacherValidationError("Degree / qualification cannot be empty")

    if media_id is not None:
        await _validate_media_id(session, media_id)

    try:
        resolved_order = display_order
        if resolved_order is None:
            resolved_order = await _next_display_order(session, validated_section)
        elif resolved_order < 0:
            raise TeacherValidationError("Display order must be zero or greater")

        teacher = Teacher(
            school_section=validated_section,
            teacher_name=cleaned_name,
            qualification=cleaned_qualification,
            display_order=resolved_order,
            is_active=is_active,
            media_id=media_id,
        )
        session.add(teacher)
        await session.commit()
        reloaded = await _get_teacher_orm(session, teacher.id)
        return _serialize_admin(reloaded)
    except TeacherError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not create teacher") from exc


async def update_teacher(
    session: AsyncSession,
    teacher_id: UUID,
    updates: dict[str, Any],
) -> TeacherRead:
    """Update a teacher record and clean up replaced photo media if unreferenced."""
    teacher = await _get_teacher_orm(session, teacher_id)
    old_media_id: UUID | None = None
    section_changed = False

    if "school_section" in updates:
        raw_section = updates["school_section"]
        if raw_section is None:
            raise TeacherValidationError("School section cannot be empty")
        next_section = _validate_school_section(str(raw_section))
        if next_section != teacher.school_section:
            teacher.school_section = next_section
            section_changed = True

    if "teacher_name" in updates:
        raw_name = updates["teacher_name"]
        if raw_name is None or not str(raw_name).strip():
            raise TeacherValidationError("Teacher name cannot be empty")
        teacher.teacher_name = str(raw_name).strip()

    if "qualification" in updates:
        raw_qual = updates["qualification"]
        if raw_qual is None or not str(raw_qual).strip():
            raise TeacherValidationError("Degree / qualification cannot be empty")
        teacher.qualification = str(raw_qual).strip()

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise TeacherValidationError("Display order must be zero or greater")
        teacher.display_order = raw_order
    elif section_changed:
        teacher.display_order = await _next_display_order(
            session, teacher.school_section
        )

    if "is_active" in updates and updates["is_active"] is not None:
        teacher.is_active = bool(updates["is_active"])

    if "media_id" in updates:
        new_media_id = updates["media_id"]
        if new_media_id != teacher.media_id:
            if new_media_id is not None:
                await _validate_media_id(session, new_media_id)
            old_media_id = teacher.media_id
            teacher.media_id = new_media_id

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not update teacher") from exc

    if old_media_id is not None:
        await _best_effort_delete_media(session, old_media_id)

    reloaded = await _get_teacher_orm(session, teacher_id)
    return _serialize_admin(reloaded)


async def delete_teacher(session: AsyncSession, teacher_id: UUID) -> None:
    """Delete a teacher record and clean up its unreferenced media/Cloudinary asset."""
    teacher = await _get_teacher_orm(session, teacher_id)
    media_id = teacher.media_id
    try:
        await session.delete(teacher)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not delete teacher") from exc

    if media_id is not None:
        await _best_effort_delete_media(session, media_id)


async def reorder_teachers(
    session: AsyncSession,
    school_section: str,
    teacher_ids: list[UUID],
) -> list[TeacherRead]:
    """Reorder all teachers within one school section."""
    validated_section = _validate_school_section(school_section)
    teachers = list(
        (
            await session.scalars(
                _teacher_query()
                .where(Teacher.school_section == validated_section)
                .order_by(
                    Teacher.display_order.asc(),
                    Teacher.created_at.asc(),
                )
            )
        )
        .unique()
        .all()
    )
    if not teacher_ids:
        return [_serialize_admin(teacher) for teacher in teachers]

    by_id = {teacher.id: teacher for teacher in teachers}
    if len(set(teacher_ids)) != len(teacher_ids):
        raise TeacherValidationError("Duplicate teacher IDs in reorder list")
    if not set(teacher_ids).issubset(by_id.keys()) or len(teacher_ids) != len(by_id):
        raise TeacherValidationError(
            "Reorder list must include all teachers in the selected school section"
        )

    try:
        for order, teacher_id in enumerate(teacher_ids):
            by_id[teacher_id].display_order = order
        await session.commit()
        return await list_teachers(session, school_section=validated_section)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise TeacherPersistenceError("Could not reorder teachers") from exc
