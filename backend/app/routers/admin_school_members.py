from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.school_members import (
    SchoolMemberCreate,
    SchoolMemberRead,
    SchoolMemberReorderRequest,
    SchoolMemberUpdate,
)
from app.services import school_member_service as service

router = APIRouter(
    prefix="/members",
    tags=["admin-members"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.SchoolMemberError) -> HTTPException:
    if isinstance(exc, service.SchoolMemberNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.SchoolMemberValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.SchoolMemberPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[SchoolMemberRead])
async def list_members(
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SchoolMemberRead]:
    """List all Members ordered by display order."""
    try:
        return await service.list_members(session)
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc


@router.post(
    "",
    response_model=SchoolMemberRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_member(
    data: SchoolMemberCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolMemberRead:
    """Create a new Member entry."""
    try:
        return await service.create_member(
            session,
            member_details=data.member_details,
            display_order=data.display_order,
            is_active=data.is_active,
        )
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[SchoolMemberRead])
async def reorder_members(
    data: SchoolMemberReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SchoolMemberRead]:
    """Reorder Members."""
    try:
        return await service.reorder_members(session, data.ids)
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc


@router.get("/{member_id}", response_model=SchoolMemberRead)
async def get_member(
    member_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolMemberRead:
    """Get a single Member entry."""
    try:
        return await service.get_member(session, member_id)
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc


@router.patch("/{member_id}", response_model=SchoolMemberRead)
async def update_member(
    member_id: UUID,
    data: SchoolMemberUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolMemberRead:
    """Update a Member entry."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_member(session, member_id, updates)
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_member(
    member_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a Member entry."""
    try:
        await service.delete_member(session, member_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.SchoolMemberError as exc:
        raise _http_error(exc) from exc
