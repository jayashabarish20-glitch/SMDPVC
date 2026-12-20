from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.content import SchoolMember
from app.schemas.school_members import SchoolMemberPublicRead, SchoolMemberRead


class SchoolMemberError(Exception):
    """Base error for Members management."""


class SchoolMemberNotFoundError(SchoolMemberError):
    pass


class SchoolMemberValidationError(SchoolMemberError):
    pass


class SchoolMemberPersistenceError(SchoolMemberError):
    pass


def _member_query():
    return select(SchoolMember).execution_options(populate_existing=True)


def _serialize_admin(member: SchoolMember) -> SchoolMemberRead:
    return SchoolMemberRead(
        id=member.id,
        created_at=member.created_at,
        updated_at=member.updated_at,
        member_details=member.member_details,
        display_order=member.display_order,
        is_active=member.is_active,
    )


def _serialize_public(member: SchoolMember) -> SchoolMemberPublicRead:
    return SchoolMemberPublicRead(
        id=member.id,
        member_details=member.member_details,
        display_order=member.display_order,
    )


async def _get_member_orm(
    session: AsyncSession,
    member_id: UUID,
    *,
    is_active_only: bool = False,
) -> SchoolMember:
    query = _member_query().where(SchoolMember.id == member_id)
    if is_active_only:
        query = query.where(SchoolMember.is_active.is_(True))
    member = await session.scalar(query)
    if member is None:
        raise SchoolMemberNotFoundError("Member was not found")
    return member


async def list_members(
    session: AsyncSession,
    *,
    is_active_only: bool = False,
) -> list[SchoolMemberRead]:
    """List member records sorted by display_order then creation timestamp."""
    try:
        query = _member_query()
        if is_active_only:
            query = query.where(SchoolMember.is_active.is_(True))
        query = query.order_by(
            SchoolMember.display_order.asc(),
            SchoolMember.created_at.asc(),
        )
        members = list((await session.scalars(query)).all())
        return [_serialize_admin(member) for member in members]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not load members") from exc


async def list_public_members(
    session: AsyncSession,
) -> list[SchoolMemberPublicRead]:
    """List active member records for the public Home Page."""
    try:
        query = (
            _member_query()
            .where(SchoolMember.is_active.is_(True))
            .order_by(
                SchoolMember.display_order.asc(),
                SchoolMember.created_at.asc(),
            )
        )
        members = list((await session.scalars(query)).all())
        return [_serialize_public(member) for member in members]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not load members") from exc


async def get_member(
    session: AsyncSession,
    member_id: UUID,
    *,
    is_active_only: bool = False,
) -> SchoolMemberRead:
    """Get a single member record by ID."""
    try:
        member = await _get_member_orm(
            session,
            member_id,
            is_active_only=is_active_only,
        )
        return _serialize_admin(member)
    except SchoolMemberError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not load member details") from exc


async def create_member(
    session: AsyncSession,
    *,
    member_details: str,
    display_order: int | None = None,
    is_active: bool = True,
) -> SchoolMemberRead:
    """Create a new Member record."""
    cleaned_details = member_details.strip()
    if not cleaned_details:
        raise SchoolMemberValidationError("Member Details cannot be empty")

    try:
        resolved_order = display_order
        if resolved_order is None:
            max_order = await session.scalar(
                select(func.coalesce(func.max(SchoolMember.display_order), -1))
            )
            resolved_order = (max_order if max_order is not None else -1) + 1
        elif resolved_order < 0:
            raise SchoolMemberValidationError(
                "Display order must be zero or greater"
            )

        member = SchoolMember(
            member_details=cleaned_details,
            display_order=resolved_order,
            is_active=is_active,
        )
        session.add(member)
        await session.commit()
        reloaded = await _get_member_orm(session, member.id)
        return _serialize_admin(reloaded)
    except SchoolMemberError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not create member") from exc


async def update_member(
    session: AsyncSession,
    member_id: UUID,
    updates: dict[str, Any],
) -> SchoolMemberRead:
    """Update a member record."""
    member = await _get_member_orm(session, member_id)

    if "member_details" in updates:
        raw_details = updates["member_details"]
        if raw_details is None or not str(raw_details).strip():
            raise SchoolMemberValidationError("Member Details cannot be empty")
        member.member_details = str(raw_details).strip()

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise SchoolMemberValidationError(
                "Display order must be zero or greater"
            )
        member.display_order = raw_order

    if "is_active" in updates and updates["is_active"] is not None:
        member.is_active = bool(updates["is_active"])

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not update member") from exc

    reloaded = await _get_member_orm(session, member_id)
    return _serialize_admin(reloaded)


async def delete_member(session: AsyncSession, member_id: UUID) -> None:
    """Delete a member record."""
    member = await _get_member_orm(session, member_id)
    try:
        await session.delete(member)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not delete member") from exc


async def reorder_members(
    session: AsyncSession,
    member_ids: list[UUID],
) -> list[SchoolMemberRead]:
    """Reorder all members according to the provided ordered list of IDs."""
    members = list(
        (
            await session.scalars(
                _member_query().order_by(
                    SchoolMember.display_order.asc(),
                    SchoolMember.created_at.asc(),
                )
            )
        ).all()
    )
    if not member_ids:
        return [_serialize_admin(member) for member in members]

    by_id = {member.id: member for member in members}
    if len(set(member_ids)) != len(member_ids):
        raise SchoolMemberValidationError("Duplicate member IDs in reorder list")
    if not set(member_ids).issubset(by_id.keys()) or len(member_ids) != len(by_id):
        raise SchoolMemberValidationError("Reorder list must include all members")

    try:
        for order, member_id in enumerate(member_ids):
            by_id[member_id].display_order = order
        await session.commit()
        return await list_members(session)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolMemberPersistenceError("Could not reorder members") from exc
