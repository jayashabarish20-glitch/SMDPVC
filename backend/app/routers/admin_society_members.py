from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.society_members import (
    SocietyMemberCreate,
    SocietyMemberRead,
    SocietyMemberReorderRequest,
    SocietyMemberUpdate,
)
from app.services import society_member_service as service

router = APIRouter(
    prefix="/society-members",
    tags=["admin-society-members"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.SocietyMemberError) -> HTTPException:
    if isinstance(exc, service.SocietyMemberNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.SocietyMemberValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.SocietyMemberPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[SocietyMemberRead])
async def list_society_members(
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SocietyMemberRead]:
    """List all Society Members ordered by display order."""
    try:
        return await service.list_members(session)
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc


@router.post(
    "",
    response_model=SocietyMemberRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_society_member(
    data: SocietyMemberCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SocietyMemberRead:
    """Create a new Society Member entry."""
    try:
        return await service.create_member(
            session,
            member_name=data.member_name,
            display_order=data.display_order,
            is_active=data.is_active,
            media_id=data.media_id,
        )
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[SocietyMemberRead])
async def reorder_society_members(
    data: SocietyMemberReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SocietyMemberRead]:
    """Reorder Society Members."""
    try:
        return await service.reorder_members(session, data.ids)
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc


@router.get("/{member_id}", response_model=SocietyMemberRead)
async def get_society_member(
    member_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> SocietyMemberRead:
    """Get a single Society Member entry."""
    try:
        return await service.get_member(session, member_id)
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc


@router.patch("/{member_id}", response_model=SocietyMemberRead)
async def update_society_member(
    member_id: UUID,
    data: SocietyMemberUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SocietyMemberRead:
    """Update a Society Member entry and clean up replaced photo media if needed."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_member(session, member_id, updates)
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_society_member(
    member_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a Society Member entry and clean up its unreferenced Cloudinary media."""
    try:
        await service.delete_member(session, member_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.SocietyMemberError as exc:
        raise _http_error(exc) from exc
