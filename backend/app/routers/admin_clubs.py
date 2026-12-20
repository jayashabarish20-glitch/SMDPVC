from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.content import (
    ClubAddPhotosRequest,
    ClubCreate,
    ClubPhotoRead,
    ClubPhotoUpdate,
    ClubRead,
    ClubReorderPhotosRequest,
    ClubReorderRequest,
    ClubUpdate,
)
from app.services import clubs_service as service

router = APIRouter(prefix="/clubs", tags=["admin-clubs"])
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.ClubError) -> HTTPException:
    if isinstance(exc, service.ClubNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.ClubConflictError):
        return HTTPException(status_code=409, detail=str(exc))
    if isinstance(exc, service.ClubValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.ClubPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[ClubRead])
async def list_clubs(
    _: AdminAccess,
    session: DatabaseSession,
) -> list[ClubRead]:
    """List all clubs with cover and gallery photos."""
    try:
        return await service.list_clubs(session)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.post("", response_model=ClubRead, status_code=status.HTTP_201_CREATED)
async def create_club(
    data: ClubCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubRead:
    """Create a new club with required cover photo and optional gallery photos."""
    try:
        return await service.create_club(
            session,
            name=data.name,
            description=data.description,
            display_order=data.display_order,
            is_active=data.is_active,
            media_id=data.media_id,
            photos=[(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[ClubRead])
async def reorder_clubs(
    data: ClubReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[ClubRead]:
    """Reorder clubs."""
    try:
        return await service.reorder_clubs(session, data.ids)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.get("/{club_id}", response_model=ClubRead)
async def get_club(
    club_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubRead:
    """Get a specific club with its gallery."""
    try:
        return await service.get_club(session, club_id)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.patch("/{club_id}", response_model=ClubRead)
async def update_club(
    club_id: UUID,
    data: ClubUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubRead:
    """Update a club's details or replace its cover photo."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_club(session, club_id, updates)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.delete("/{club_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_club(
    club_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a club and clean up its associated media."""
    try:
        await service.delete_club(session, club_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.post("/{club_id}/photos", response_model=ClubRead)
async def add_club_photos(
    club_id: UUID,
    data: ClubAddPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubRead:
    """Add one or more gallery photos to an existing club."""
    try:
        return await service.add_club_photos(
            session,
            club_id,
            [(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.post("/{club_id}/photos/reorder", response_model=ClubRead)
async def reorder_club_photos(
    club_id: UUID,
    data: ClubReorderPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubRead:
    """Reorder gallery photos within a club."""
    try:
        return await service.reorder_club_photos(session, club_id, data.photo_ids)
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.patch("/{club_id}/photos/{photo_id}", response_model=ClubPhotoRead)
async def update_club_photo(
    club_id: UUID,
    photo_id: UUID,
    data: ClubPhotoUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ClubPhotoRead:
    """Replace an individual gallery photo or update its caption."""
    fields = data.model_fields_set
    try:
        return await service.update_club_photo(
            session,
            club_id,
            photo_id,
            media_id=data.media_id,
            media_id_provided="media_id" in fields,
            alt_text=data.alt_text,
            alt_text_provided="alt_text" in fields,
        )
    except service.ClubError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{club_id}/photos/{photo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_club_photo(
    club_id: UUID,
    photo_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete an individual gallery photo from a club."""
    try:
        await service.delete_club_photo(session, club_id, photo_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.ClubError as exc:
        raise _http_error(exc) from exc
