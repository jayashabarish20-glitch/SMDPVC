import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import (
    ExtracurricularActivity,
    ExtracurricularActivityPhoto,
)
from app.models.media import Media
from app.schemas.extracurricular import (
    ActivityPhotoRead,
    ExtracurricularActivityRead,
    PageScope,
)
from app.schemas.media import MediaRead
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)

VALID_PAGE_SCOPES: frozenset[str] = frozenset({"nursery", "primary"})


class ExtracurricularError(Exception):
    """Base error for Nursery & Primary extracurricular activities management."""


class ExtracurricularNotFoundError(ExtracurricularError):
    pass


class ExtracurricularConflictError(ExtracurricularError):
    pass


class ExtracurricularValidationError(ExtracurricularError):
    pass


class ExtracurricularPersistenceError(ExtracurricularError):
    pass


def _validate_page_scope(page_scope: str) -> PageScope:
    if page_scope not in VALID_PAGE_SCOPES:
        raise ExtracurricularValidationError(
            f"Unsupported page scope '{page_scope}'. Expected 'nursery' or 'primary'."
        )
    return page_scope  # type: ignore[return-value]


def _activity_query():
    return (
        select(ExtracurricularActivity)
        .options(
            selectinload(ExtracurricularActivity.cover_media),
            selectinload(ExtracurricularActivity.photos).selectinload(
                ExtracurricularActivityPhoto.media
            ),
        )
        .execution_options(populate_existing=True)
    )


def _serialize_photo(photo: ExtracurricularActivityPhoto) -> ActivityPhotoRead:
    return ActivityPhotoRead(
        id=photo.id,
        created_at=photo.created_at,
        updated_at=photo.updated_at,
        activity_id=photo.activity_id,
        media_id=photo.media_id,
        alt_text=photo.alt_text,
        display_order=photo.display_order,
        media=MediaRead.model_validate(photo.media),
    )


def _serialize_activity(
    activity: ExtracurricularActivity,
) -> ExtracurricularActivityRead:
    cover_media: MediaRead | None = None
    cover_media_id: UUID | None = None
    if activity.cover_media is not None and not activity.cover_media.deletion_pending:
        cover_media = MediaRead.model_validate(activity.cover_media)
        cover_media_id = activity.cover_media_id

    visible_photos = [
        photo
        for photo in activity.photos
        if photo.media is not None and not photo.media.deletion_pending
    ]
    visible_photos.sort(key=lambda photo: (photo.display_order, photo.created_at))

    return ExtracurricularActivityRead(
        id=activity.id,
        created_at=activity.created_at,
        updated_at=activity.updated_at,
        page_scope=_validate_page_scope(activity.page_scope),
        name=activity.name,
        description=activity.description,
        display_order=activity.display_order,
        is_active=activity.is_active,
        cover_media_id=cover_media_id,
        cover_media=cover_media,
        photos=[_serialize_photo(photo) for photo in visible_photos],
    )


async def _get_activity_orm(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    *,
    is_active_only: bool = False,
) -> ExtracurricularActivity:
    scope = _validate_page_scope(page_scope)
    query = _activity_query().where(
        ExtracurricularActivity.id == activity_id,
        ExtracurricularActivity.page_scope == scope,
    )
    if is_active_only:
        query = query.where(ExtracurricularActivity.is_active.is_(True))
    activity = await session.scalar(query)
    if activity is None:
        raise ExtracurricularNotFoundError("Extracurricular activity was not found")
    return activity


async def _validate_media_ids(session: AsyncSession, media_ids: list[UUID]) -> None:
    unique_ids = list(dict.fromkeys(media_ids))
    if not unique_ids:
        return
    rows = (
        await session.scalars(select(Media).where(Media.id.in_(unique_ids)))
    ).all()
    by_id = {media.id: media for media in rows}
    for media_id in unique_ids:
        media = by_id.get(media_id)
        if media is None:
            raise ExtracurricularNotFoundError(f"Media {media_id} was not found")
        if media.deletion_pending:
            raise ExtracurricularValidationError(
                "One or more selected media items are pending deletion"
            )
        if media.resource_type != "image":
            raise ExtracurricularValidationError(
                "Only image files can be used for extracurricular activity photos"
            )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from extracurricular activities; Cloudinary cleanup remains pending",
            media_id,
        )


async def _ensure_unique_activity_name(
    session: AsyncSession,
    page_scope: str,
    cleaned_name: str,
    *,
    exclude_id: UUID | None = None,
) -> None:
    query = select(ExtracurricularActivity.id, ExtracurricularActivity.name).where(
        ExtracurricularActivity.page_scope == page_scope
    )
    if exclude_id is not None:
        query = query.where(ExtracurricularActivity.id != exclude_id)
    rows = (await session.execute(query)).all()
    if any(existing_name.strip().lower() == cleaned_name.lower() for _, existing_name in rows):
        scope_label = "Nursery and Primary" if page_scope == "nursery" else "Primary"
        raise ExtracurricularConflictError(
            f'An extracurricular activity named "{cleaned_name}" already exists in {scope_label}'
        )


async def list_activities(
    session: AsyncSession,
    page_scope: str,
    *,
    is_active_only: bool = False,
) -> list[ExtracurricularActivityRead]:
    """List extracurricular activities strictly scoped to nursery or primary."""
    scope = _validate_page_scope(page_scope)
    try:
        query = _activity_query().where(ExtracurricularActivity.page_scope == scope)
        if is_active_only:
            query = query.where(ExtracurricularActivity.is_active.is_(True))
        query = query.order_by(
            ExtracurricularActivity.display_order.asc(),
            ExtracurricularActivity.created_at.asc(),
        )
        activities = list((await session.scalars(query)).unique().all())
        return [_serialize_activity(activity) for activity in activities]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not load extracurricular activities"
        ) from exc


async def get_activity(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    *,
    is_active_only: bool = False,
) -> ExtracurricularActivityRead:
    """Get a single extracurricular activity and its ordered gallery for one page scope."""
    try:
        activity = await _get_activity_orm(
            session,
            page_scope,
            activity_id,
            is_active_only=is_active_only,
        )
        return _serialize_activity(activity)
    except ExtracurricularError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not load extracurricular activity details"
        ) from exc


async def create_activity(
    session: AsyncSession,
    *,
    page_scope: str,
    name: str,
    description: str = "",
    display_order: int | None = None,
    is_active: bool = True,
    cover_media_id: UUID | None = None,
    cover_photo_index: int | None = None,
    photos: list[tuple[UUID, str | None]] | None = None,
) -> ExtracurricularActivityRead:
    """Create a new extracurricular activity with optional cover and gallery photos."""
    scope = _validate_page_scope(page_scope)
    cleaned_name = name.strip()
    if not cleaned_name:
        raise ExtracurricularValidationError("Activity name cannot be empty")
    await _ensure_unique_activity_name(session, scope, cleaned_name)

    photo_items = photos or []
    resolved_cover_id = cover_media_id
    if resolved_cover_id is None and cover_photo_index is not None:
        if cover_photo_index < 0 or cover_photo_index >= len(photo_items):
            raise ExtracurricularValidationError(
                "Selected cover photo index is out of range"
            )
        resolved_cover_id = photo_items[cover_photo_index][0]

    media_ids = [
        *([resolved_cover_id] if resolved_cover_id is not None else []),
        *(item_media_id for item_media_id, _ in photo_items),
    ]
    await _validate_media_ids(session, media_ids)

    try:
        resolved_order = display_order
        if resolved_order is None:
            max_order = await session.scalar(
                select(
                    func.coalesce(func.max(ExtracurricularActivity.display_order), -1)
                ).where(ExtracurricularActivity.page_scope == scope)
            )
            resolved_order = (max_order if max_order is not None else -1) + 1
        elif resolved_order < 0:
            raise ExtracurricularValidationError(
                "Display order must be zero or greater"
            )

        activity = ExtracurricularActivity(
            page_scope=scope,
            name=cleaned_name,
            description=description,
            display_order=resolved_order,
            is_active=is_active,
            cover_media_id=resolved_cover_id,
        )
        session.add(activity)
        await session.flush()

        for offset, (photo_media_id, alt_text) in enumerate(photo_items):
            session.add(
                ExtracurricularActivityPhoto(
                    activity_id=activity.id,
                    media_id=photo_media_id,
                    alt_text=(alt_text.strip() if alt_text else None),
                    display_order=offset,
                )
            )

        await session.commit()
        reloaded = await _get_activity_orm(session, scope, activity.id)
        return _serialize_activity(reloaded)
    except ExtracurricularError:
        await session.rollback()
        raise
    except IntegrityError as exc:
        await session.rollback()
        raise ExtracurricularConflictError("Activity photo display order conflict") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not create extracurricular activity"
        ) from exc


async def update_activity(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    updates: dict[str, Any],
) -> ExtracurricularActivityRead:
    """Update an activity's details, visibility, or cover photo within its page scope."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    old_cover_media_id: UUID | None = None

    if "name" in updates:
        raw_name = updates["name"]
        if raw_name is None or not str(raw_name).strip():
            raise ExtracurricularValidationError("Activity name cannot be empty")
        cleaned_name = str(raw_name).strip()
        await _ensure_unique_activity_name(
            session,
            activity.page_scope,
            cleaned_name,
            exclude_id=activity.id,
        )
        activity.name = cleaned_name

    if "description" in updates:
        raw_desc = updates["description"]
        activity.description = "" if raw_desc is None else str(raw_desc)

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise ExtracurricularValidationError(
                "Display order must be zero or greater"
            )
        activity.display_order = raw_order

    if "is_active" in updates and updates["is_active"] is not None:
        activity.is_active = bool(updates["is_active"])

    if "cover_media_id" in updates:
        new_cover_id = updates["cover_media_id"]
        if new_cover_id != activity.cover_media_id:
            if new_cover_id is not None:
                await _validate_media_ids(session, [new_cover_id])
            old_cover_media_id = activity.cover_media_id
            activity.cover_media_id = new_cover_id

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not update extracurricular activity"
        ) from exc

    if old_cover_media_id is not None:
        await _best_effort_delete_media(session, old_cover_media_id)

    reloaded = await _get_activity_orm(session, page_scope, activity_id)
    return _serialize_activity(reloaded)


async def set_activity_cover(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    cover_media_id: UUID | None,
) -> ExtracurricularActivityRead:
    """Set, change, or clear the cover photo of an extracurricular activity."""
    return await update_activity(
        session,
        page_scope,
        activity_id,
        {"cover_media_id": cover_media_id},
    )


async def delete_activity(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
) -> None:
    """Delete an activity, its gallery links, and any unreferenced media/Cloudinary assets."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    media_ids = list(
        dict.fromkeys(
            ([activity.cover_media_id] if activity.cover_media_id is not None else [])
            + [photo.media_id for photo in activity.photos]
        )
    )
    try:
        await session.delete(activity)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not delete extracurricular activity"
        ) from exc

    for media_id in media_ids:
        await _best_effort_delete_media(session, media_id)


async def reorder_activities(
    session: AsyncSession,
    page_scope: str,
    activity_ids: list[UUID],
) -> list[ExtracurricularActivityRead]:
    """Reorder all activities within one page scope without affecting the other scope."""
    scope = _validate_page_scope(page_scope)
    activities = list(
        (
            await session.scalars(
                _activity_query()
                .where(ExtracurricularActivity.page_scope == scope)
                .order_by(
                    ExtracurricularActivity.display_order.asc(),
                    ExtracurricularActivity.created_at.asc(),
                )
            )
        )
        .unique()
        .all()
    )
    if not activity_ids:
        return [_serialize_activity(activity) for activity in activities]

    by_id = {activity.id: activity for activity in activities}
    if len(set(activity_ids)) != len(activity_ids):
        raise ExtracurricularValidationError("Duplicate activity IDs in reorder list")
    if not set(activity_ids).issubset(by_id.keys()) or len(activity_ids) != len(by_id):
        raise ExtracurricularValidationError(
            "Reorder list must include all activities for this page"
        )

    try:
        for order, activity_id in enumerate(activity_ids):
            by_id[activity_id].display_order = order
        await session.commit()
        return await list_activities(session, scope)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not reorder extracurricular activities"
        ) from exc


async def add_activity_photos(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    items: list[tuple[UUID, str | None]],
) -> ExtracurricularActivityRead:
    """Attach one or more uploaded images to a specific activity's gallery."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    await _validate_media_ids(session, [media_id for media_id, _ in items])

    try:
        current_max = await session.scalar(
            select(
                func.coalesce(
                    func.max(ExtracurricularActivityPhoto.display_order), -1
                )
            ).where(ExtracurricularActivityPhoto.activity_id == activity.id)
        )
        next_order = (current_max if current_max is not None else -1) + 1
        for offset, (media_id, alt_text) in enumerate(items):
            session.add(
                ExtracurricularActivityPhoto(
                    activity_id=activity.id,
                    media_id=media_id,
                    alt_text=(alt_text.strip() if alt_text else None),
                    display_order=next_order + offset,
                )
            )
        await session.commit()
        reloaded = await _get_activity_orm(session, page_scope, activity.id)
        return _serialize_activity(reloaded)
    except IntegrityError as exc:
        await session.rollback()
        raise ExtracurricularConflictError("Activity photo display order conflict") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not attach activity gallery photos"
        ) from exc


async def update_activity_photo(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    photo_id: UUID,
    *,
    media_id: UUID | None = None,
    media_id_provided: bool = False,
    alt_text: str | None = None,
    alt_text_provided: bool = False,
) -> ActivityPhotoRead:
    """Replace an individual gallery photo and/or update its caption."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    photo = await session.scalar(
        select(ExtracurricularActivityPhoto)
        .options(selectinload(ExtracurricularActivityPhoto.media))
        .where(
            ExtracurricularActivityPhoto.id == photo_id,
            ExtracurricularActivityPhoto.activity_id == activity.id,
        )
    )
    if photo is None:
        raise ExtracurricularNotFoundError("Activity photo was not found")

    old_media_id: UUID | None = None
    if media_id_provided:
        if media_id is None:
            raise ExtracurricularValidationError("Replacement photo media_id is required")
        if media_id != photo.media_id:
            await _validate_media_ids(session, [media_id])
            old_media_id = photo.media_id
            photo.media_id = media_id

    if alt_text_provided:
        photo.alt_text = alt_text.strip() if alt_text else None

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not update activity photo"
        ) from exc

    if old_media_id is not None:
        await _best_effort_delete_media(session, old_media_id)

    reloaded = await session.scalar(
        select(ExtracurricularActivityPhoto)
        .options(selectinload(ExtracurricularActivityPhoto.media))
        .execution_options(populate_existing=True)
        .where(ExtracurricularActivityPhoto.id == photo_id)
    )
    assert reloaded is not None
    return _serialize_photo(reloaded)


async def delete_activity_photo(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    photo_id: UUID,
) -> None:
    """Delete an individual photo from an activity's gallery and clean up unreferenced media."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    photo = await session.scalar(
        select(ExtracurricularActivityPhoto).where(
            ExtracurricularActivityPhoto.id == photo_id,
            ExtracurricularActivityPhoto.activity_id == activity.id,
        )
    )
    if photo is None:
        raise ExtracurricularNotFoundError("Activity photo was not found")

    media_id = photo.media_id
    try:
        await session.delete(photo)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not delete activity photo"
        ) from exc

    await _best_effort_delete_media(session, media_id)


async def reorder_activity_photos(
    session: AsyncSession,
    page_scope: str,
    activity_id: UUID,
    photo_ids: list[UUID],
) -> ExtracurricularActivityRead:
    """Reorder all gallery photos belonging to one activity."""
    activity = await _get_activity_orm(session, page_scope, activity_id)
    if not photo_ids:
        if activity.photos:
            raise ExtracurricularValidationError(
                "Reorder list must include all photos in the activity"
            )
        return _serialize_activity(activity)

    existing_by_id = {photo.id: photo for photo in activity.photos}
    if len(set(photo_ids)) != len(photo_ids):
        raise ExtracurricularValidationError("Duplicate photo IDs in reorder list")
    if not set(photo_ids).issubset(existing_by_id.keys()):
        raise ExtracurricularValidationError(
            "One or more photos do not belong to this activity"
        )
    if len(photo_ids) != len(existing_by_id):
        raise ExtracurricularValidationError(
            "Reorder list must include all photos in the activity"
        )

    try:
        # Two-phase update avoids UniqueConstraint("activity_id", "display_order") collisions.
        base = max((p.display_order for p in existing_by_id.values()), default=0) + 1
        for offset, photo_id in enumerate(photo_ids):
            existing_by_id[photo_id].display_order = base + offset
        await session.flush()

        for position, photo_id in enumerate(photo_ids):
            existing_by_id[photo_id].display_order = position
        await session.commit()

        reloaded = await _get_activity_orm(session, page_scope, activity.id)
        return _serialize_activity(reloaded)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ExtracurricularPersistenceError(
            "Could not reorder activity photos"
        ) from exc
