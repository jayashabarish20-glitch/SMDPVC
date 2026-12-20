import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import SocietyMember
from app.models.media import Media
from app.schemas.media import MediaRead
from app.schemas.society_members import (
    SocietyMemberMediaPublic,
    SocietyMemberPublicRead,
    SocietyMemberRead,
)
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)


class SocietyMemberError(Exception):
    """Base error for Society Members management."""


class SocietyMemberNotFoundError(SocietyMemberError):
    pass


class SocietyMemberValidationError(SocietyMemberError):
    pass


class SocietyMemberPersistenceError(SocietyMemberError):
    pass


def _member_query():
    return (
        select(SocietyMember)
        .options(selectinload(SocietyMember.media))
        .execution_options(populate_existing=True)
    )


def _visible_media(member: SocietyMember) -> Media | None:
    if member.media is not None and not member.media.deletion_pending:
        return member.media
    return None


def _serialize_admin(member: SocietyMember) -> SocietyMemberRead:
    media = _visible_media(member)
    return SocietyMemberRead(
        id=member.id,
        created_at=member.created_at,
        updated_at=member.updated_at,
        member_name=member.member_name,
        display_order=member.display_order,
        is_active=member.is_active,
        media_id=member.media_id if media is not None else None,
        media=MediaRead.model_validate(media) if media is not None else None,
    )


def _serialize_public(member: SocietyMember) -> SocietyMemberPublicRead:
    media = _visible_media(member)
    return SocietyMemberPublicRead(
        id=member.id,
        member_name=member.member_name,
        display_order=member.display_order,
        media_id=member.media_id if media is not None else None,
        media=(
            SocietyMemberMediaPublic.model_validate(media, from_attributes=True)
            if media is not None
            else None
        ),
    )


async def _get_member_orm(
    session: AsyncSession,
    member_id: UUID,
    *,
    is_active_only: bool = False,
) -> SocietyMember:
    query = _member_query().where(SocietyMember.id == member_id)
    if is_active_only:
        query = query.where(SocietyMember.is_active.is_(True))
    member = await session.scalar(query)
    if member is None:
        raise SocietyMemberNotFoundError("Society member was not found")
    return member


async def _validate_media_id(session: AsyncSession, media_id: UUID) -> None:
    media = await session.scalar(select(Media).where(Media.id == media_id))
    if media is None:
        raise SocietyMemberNotFoundError(f"Media {media_id} was not found")
    if media.deletion_pending:
        raise SocietyMemberValidationError(
            "Selected member photograph is pending deletion"
        )
    if media.resource_type != "image":
        raise SocietyMemberValidationError(
            "Only image files can be used for society member photographs"
        )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from society members; Cloudinary cleanup remains pending",
            media_id,
        )


async def list_members(
    session: AsyncSession,
    *,
    is_active_only: bool = False,
) -> list[SocietyMemberRead]:
    """List society member records sorted by display_order then creation timestamp."""
    try:
        query = _member_query()
        if is_active_only:
            query = query.where(SocietyMember.is_active.is_(True))
        query = query.order_by(
            SocietyMember.display_order.asc(),
            SocietyMember.created_at.asc(),
        )
        members = list((await session.scalars(query)).unique().all())
        return [_serialize_admin(member) for member in members]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not load society members"
        ) from exc


async def list_public_members(
    session: AsyncSession,
) -> list[SocietyMemberPublicRead]:
    """List active society member records for the public Home Page."""
    try:
        query = (
            _member_query()
            .where(SocietyMember.is_active.is_(True))
            .order_by(
                SocietyMember.display_order.asc(),
                SocietyMember.created_at.asc(),
            )
        )
        members = list((await session.scalars(query)).unique().all())
        return [_serialize_public(member) for member in members]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not load society members"
        ) from exc


async def get_member(
    session: AsyncSession,
    member_id: UUID,
    *,
    is_active_only: bool = False,
) -> SocietyMemberRead:
    """Get a single society member record by ID."""
    try:
        member = await _get_member_orm(
            session,
            member_id,
            is_active_only=is_active_only,
        )
        return _serialize_admin(member)
    except SocietyMemberError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not load society member details"
        ) from exc


async def create_member(
    session: AsyncSession,
    *,
    member_name: str,
    media_id: UUID,
    display_order: int | None = None,
    is_active: bool = True,
) -> SocietyMemberRead:
    """Create a new Society Member record."""
    cleaned_name = member_name.strip()
    if not cleaned_name:
        raise SocietyMemberValidationError("Member name cannot be empty")

    await _validate_media_id(session, media_id)

    try:
        resolved_order = display_order
        if resolved_order is None:
            max_order = await session.scalar(
                select(func.coalesce(func.max(SocietyMember.display_order), -1))
            )
            resolved_order = (max_order if max_order is not None else -1) + 1
        elif resolved_order < 0:
            raise SocietyMemberValidationError(
                "Display order must be zero or greater"
            )

        member = SocietyMember(
            member_name=cleaned_name,
            display_order=resolved_order,
            is_active=is_active,
            media_id=media_id,
        )
        session.add(member)
        await session.commit()
        reloaded = await _get_member_orm(session, member.id)
        return _serialize_admin(reloaded)
    except SocietyMemberError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not create society member"
        ) from exc


async def update_member(
    session: AsyncSession,
    member_id: UUID,
    updates: dict[str, Any],
) -> SocietyMemberRead:
    """Update a society member record and clean up replaced photo media if unreferenced."""
    member = await _get_member_orm(session, member_id)
    old_media_id: UUID | None = None

    if "member_name" in updates:
        raw_name = updates["member_name"]
        if raw_name is None or not str(raw_name).strip():
            raise SocietyMemberValidationError("Member name cannot be empty")
        member.member_name = str(raw_name).strip()

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise SocietyMemberValidationError(
                "Display order must be zero or greater"
            )
        member.display_order = raw_order

    if "is_active" in updates and updates["is_active"] is not None:
        member.is_active = bool(updates["is_active"])

    if "media_id" in updates:
        new_media_id = updates["media_id"]
        if new_media_id is None:
            raise SocietyMemberValidationError("Member photograph is required")
        if new_media_id != member.media_id:
            await _validate_media_id(session, new_media_id)
            old_media_id = member.media_id
            member.media_id = new_media_id

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not update society member"
        ) from exc

    if old_media_id is not None:
        await _best_effort_delete_media(session, old_media_id)

    reloaded = await _get_member_orm(session, member_id)
    return _serialize_admin(reloaded)


async def delete_member(session: AsyncSession, member_id: UUID) -> None:
    """Delete a society member record and clean up its unreferenced media/Cloudinary asset."""
    member = await _get_member_orm(session, member_id)
    media_id = member.media_id
    try:
        await session.delete(member)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not delete society member"
        ) from exc

    if media_id is not None:
        await _best_effort_delete_media(session, media_id)


async def reorder_members(
    session: AsyncSession,
    member_ids: list[UUID],
) -> list[SocietyMemberRead]:
    """Reorder all society members according to the provided ordered list of IDs."""
    members = list(
        (
            await session.scalars(
                _member_query().order_by(
                    SocietyMember.display_order.asc(),
                    SocietyMember.created_at.asc(),
                )
            )
        )
        .unique()
        .all()
    )
    if not member_ids:
        return [_serialize_admin(member) for member in members]

    by_id = {member.id: member for member in members}
    if len(set(member_ids)) != len(member_ids):
        raise SocietyMemberValidationError("Duplicate member IDs in reorder list")
    if not set(member_ids).issubset(by_id.keys()) or len(member_ids) != len(by_id):
        raise SocietyMemberValidationError(
            "Reorder list must include all society members"
        )

    try:
        for order, member_id in enumerate(member_ids):
            by_id[member_id].display_order = order
        await session.commit()
        return await list_members(session)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SocietyMemberPersistenceError(
            "Could not reorder society members"
        ) from exc
