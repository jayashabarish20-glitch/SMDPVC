import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import Club, ClubPhoto
from app.models.media import Media
from app.schemas.content import ClubPhotoRead, ClubRead
from app.schemas.media import MediaRead
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)


class ClubError(Exception):
    """Base error for Higher Secondary clubs management."""


class ClubNotFoundError(ClubError):
    pass


class ClubConflictError(ClubError):
    pass


class ClubValidationError(ClubError):
    pass


class ClubPersistenceError(ClubError):
    pass


def _club_query():
    return (
        select(Club)
        .options(
            selectinload(Club.media),
            selectinload(Club.photos).selectinload(ClubPhoto.media),
        )
        .execution_options(populate_existing=True)
    )


def _serialize_photo(photo: ClubPhoto) -> ClubPhotoRead:
    return ClubPhotoRead(
        id=photo.id,
        created_at=photo.created_at,
        updated_at=photo.updated_at,
        club_id=photo.club_id,
        media_id=photo.media_id,
        alt_text=photo.alt_text,
        display_order=photo.display_order,
        media=MediaRead.model_validate(photo.media),
    )


def _serialize_club(club: Club) -> ClubRead:
    cover_media: MediaRead | None = None
    cover_media_id: UUID | None = None
    if club.media is not None and not club.media.deletion_pending:
        cover_media = MediaRead.model_validate(club.media)
        cover_media_id = club.media_id

    visible_photos = [
        photo
        for photo in club.photos
        if photo.media is not None and not photo.media.deletion_pending
    ]
    visible_photos.sort(key=lambda photo: (photo.display_order, photo.created_at))

    return ClubRead(
        id=club.id,
        created_at=club.created_at,
        updated_at=club.updated_at,
        name=club.name,
        description=club.description,
        display_order=club.display_order,
        is_active=club.is_active,
        media_id=cover_media_id,
        media=cover_media,
        photos=[_serialize_photo(photo) for photo in visible_photos],
    )


async def _get_club_orm(
    session: AsyncSession,
    club_id: UUID,
    *,
    is_active_only: bool = False,
) -> Club:
    query = _club_query().where(Club.id == club_id)
    if is_active_only:
        query = query.where(Club.is_active.is_(True))
    club = await session.scalar(query)
    if club is None:
        raise ClubNotFoundError("Club was not found")
    return club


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
            raise ClubNotFoundError(f"Media {media_id} was not found")
        if media.deletion_pending:
            raise ClubValidationError(
                "One or more selected media items are pending deletion"
            )
        if media.resource_type != "image":
            raise ClubValidationError(
                "Only image files can be used for club cover and gallery photos"
            )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from clubs; Cloudinary cleanup remains pending",
            media_id,
        )


async def list_clubs(
    session: AsyncSession,
    is_active_only: bool = False,
) -> list[ClubRead]:
    """List club records with ordered cover and gallery photos."""
    try:
        query = _club_query()
        if is_active_only:
            query = query.where(Club.is_active.is_(True))
        query = query.order_by(Club.display_order.asc(), Club.created_at.asc())
        clubs = list((await session.scalars(query)).unique().all())
        return [_serialize_club(club) for club in clubs]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not load clubs") from exc


async def get_club(
    session: AsyncSession,
    club_id: UUID,
    *,
    is_active_only: bool = False,
) -> ClubRead:
    """Get a single club record and its ordered gallery photos."""
    try:
        club = await _get_club_orm(session, club_id, is_active_only=is_active_only)
        return _serialize_club(club)
    except ClubError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not load club details") from exc


async def create_club(
    session: AsyncSession,
    *,
    name: str,
    description: str = "",
    display_order: int | None = None,
    is_active: bool = True,
    media_id: UUID,
    photos: list[tuple[UUID, str | None]] | None = None,
) -> ClubRead:
    """Create a new club with required cover photo and optional gallery photos."""
    cleaned_name = name.strip()
    if not cleaned_name:
        raise ClubValidationError("Club name cannot be empty")

    photo_items = photos or []
    all_media_ids = [media_id, *(item_media_id for item_media_id, _ in photo_items)]
    await _validate_media_ids(session, all_media_ids)

    try:
        resolved_order = display_order
        if resolved_order is None:
            max_order = await session.scalar(
                select(func.coalesce(func.max(Club.display_order), -1))
            )
            resolved_order = (max_order if max_order is not None else -1) + 1
        elif resolved_order < 0:
            raise ClubValidationError("Display order must be zero or greater")

        club = Club(
            name=cleaned_name,
            description=description,
            display_order=resolved_order,
            is_active=is_active,
            media_id=media_id,
        )
        session.add(club)
        await session.flush()

        for offset, (photo_media_id, alt_text) in enumerate(photo_items):
            session.add(
                ClubPhoto(
                    club_id=club.id,
                    media_id=photo_media_id,
                    alt_text=(alt_text.strip() if alt_text else None),
                    display_order=offset,
                )
            )

        await session.commit()
        reloaded = await _get_club_orm(session, club.id)
        return _serialize_club(reloaded)
    except ClubError:
        await session.rollback()
        raise
    except IntegrityError as exc:
        await session.rollback()
        raise ClubConflictError("Club display order conflict") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not create club") from exc


async def update_club(
    session: AsyncSession,
    club_id: UUID,
    updates: dict[str, Any],
) -> ClubRead:
    """Update a club's details or replace its cover photo."""
    club = await _get_club_orm(session, club_id)
    old_cover_media_id: UUID | None = None

    if "name" in updates:
        raw_name = updates["name"]
        if raw_name is None or not str(raw_name).strip():
            raise ClubValidationError("Club name cannot be empty")
        club.name = str(raw_name).strip()

    if "description" in updates:
        raw_desc = updates["description"]
        club.description = "" if raw_desc is None else str(raw_desc)

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise ClubValidationError("Display order must be zero or greater")
        club.display_order = raw_order

    if "is_active" in updates and updates["is_active"] is not None:
        club.is_active = bool(updates["is_active"])

    if "media_id" in updates:
        new_media_id = updates["media_id"]
        if new_media_id is None:
            raise ClubValidationError("Club cover photo is required")
        if new_media_id != club.media_id:
            await _validate_media_ids(session, [new_media_id])
            old_cover_media_id = club.media_id
            club.media_id = new_media_id

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not update club") from exc

    if old_cover_media_id is not None:
        await _best_effort_delete_media(session, old_cover_media_id)

    reloaded = await _get_club_orm(session, club_id)
    return _serialize_club(reloaded)


async def delete_club(session: AsyncSession, club_id: UUID) -> None:
    """Delete a club, its gallery links, and any unreferenced media/Cloudinary assets."""
    club = await _get_club_orm(session, club_id)
    media_ids = list(
        dict.fromkeys(
            ([club.media_id] if club.media_id is not None else [])
            + [photo.media_id for photo in club.photos]
        )
    )
    try:
        await session.delete(club)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not delete club") from exc

    for media_id in media_ids:
        await _best_effort_delete_media(session, media_id)


async def reorder_clubs(
    session: AsyncSession,
    club_ids: list[UUID],
) -> list[ClubRead]:
    """Reorder clubs according to the provided ordered list of IDs."""
    clubs = list(
        (
            await session.scalars(
                _club_query().order_by(Club.display_order.asc(), Club.created_at.asc())
            )
        )
        .unique()
        .all()
    )
    if not club_ids:
        return [_serialize_club(club) for club in clubs]

    by_id = {club.id: club for club in clubs}
    if len(set(club_ids)) != len(club_ids):
        raise ClubValidationError("Duplicate club IDs in reorder list")
    if not set(club_ids).issubset(by_id.keys()) or len(club_ids) != len(by_id):
        raise ClubValidationError("Reorder list must include all clubs")

    try:
        for order, club_id in enumerate(club_ids):
            by_id[club_id].display_order = order
        await session.commit()
        return await list_clubs(session)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not reorder clubs") from exc


async def add_club_photos(
    session: AsyncSession,
    club_id: UUID,
    items: list[tuple[UUID, str | None]],
) -> ClubRead:
    """Attach one or more uploaded images to a specific club's gallery."""
    club = await _get_club_orm(session, club_id)
    await _validate_media_ids(session, [media_id for media_id, _ in items])

    try:
        current_max = await session.scalar(
            select(func.coalesce(func.max(ClubPhoto.display_order), -1)).where(
                ClubPhoto.club_id == club.id
            )
        )
        next_order = (current_max if current_max is not None else -1) + 1
        for offset, (media_id, alt_text) in enumerate(items):
            session.add(
                ClubPhoto(
                    club_id=club.id,
                    media_id=media_id,
                    alt_text=(alt_text.strip() if alt_text else None),
                    display_order=next_order + offset,
                )
            )
        await session.commit()
        reloaded = await _get_club_orm(session, club.id)
        return _serialize_club(reloaded)
    except IntegrityError as exc:
        await session.rollback()
        raise ClubConflictError("Club photo display order conflict") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not attach club gallery photos") from exc


async def update_club_photo(
    session: AsyncSession,
    club_id: UUID,
    photo_id: UUID,
    *,
    media_id: UUID | None = None,
    media_id_provided: bool = False,
    alt_text: str | None = None,
    alt_text_provided: bool = False,
) -> ClubPhotoRead:
    """Replace a club gallery photo's media asset and/or update its caption."""
    photo = await session.scalar(
        select(ClubPhoto)
        .options(selectinload(ClubPhoto.media))
        .where(ClubPhoto.id == photo_id, ClubPhoto.club_id == club_id)
    )
    if photo is None:
        raise ClubNotFoundError("Club photo was not found")

    old_media_id: UUID | None = None
    if media_id_provided:
        if media_id is None:
            raise ClubValidationError("Replacement photo media_id is required")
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
        raise ClubPersistenceError("Could not update club photo") from exc

    if old_media_id is not None:
        await _best_effort_delete_media(session, old_media_id)

    reloaded = await session.scalar(
        select(ClubPhoto)
        .options(selectinload(ClubPhoto.media))
        .execution_options(populate_existing=True)
        .where(ClubPhoto.id == photo_id)
    )
    assert reloaded is not None
    return _serialize_photo(reloaded)


async def delete_club_photo(
    session: AsyncSession,
    club_id: UUID,
    photo_id: UUID,
) -> None:
    """Delete an individual photo from a club's gallery and clean up unreferenced media."""
    photo = await session.scalar(
        select(ClubPhoto).where(ClubPhoto.id == photo_id, ClubPhoto.club_id == club_id)
    )
    if photo is None:
        raise ClubNotFoundError("Club photo was not found")

    media_id = photo.media_id
    try:
        await session.delete(photo)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not delete club photo") from exc

    await _best_effort_delete_media(session, media_id)


async def reorder_club_photos(
    session: AsyncSession,
    club_id: UUID,
    photo_ids: list[UUID],
) -> ClubRead:
    """Reorder all gallery photos belonging to one club."""
    club = await _get_club_orm(session, club_id)
    if not photo_ids:
        if club.photos:
            raise ClubValidationError("Reorder list must include all photos in the club")
        return _serialize_club(club)

    existing_by_id = {photo.id: photo for photo in club.photos}
    if len(set(photo_ids)) != len(photo_ids):
        raise ClubValidationError("Duplicate photo IDs in reorder list")
    if not set(photo_ids).issubset(existing_by_id.keys()):
        raise ClubValidationError("One or more photos do not belong to this club")
    if len(photo_ids) != len(existing_by_id):
        raise ClubValidationError("Reorder list must include all photos in the club")

    try:
        # Two-phase update avoids UniqueConstraint("club_id", "display_order") collisions.
        base = max((p.display_order for p in existing_by_id.values()), default=0) + 1
        for offset, photo_id in enumerate(photo_ids):
            existing_by_id[photo_id].display_order = base + offset
        await session.flush()

        for position, photo_id in enumerate(photo_ids):
            existing_by_id[photo_id].display_order = position
        await session.commit()

        reloaded = await _get_club_orm(session, club_id)
        return _serialize_club(reloaded)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise ClubPersistenceError("Could not reorder club photos") from exc
