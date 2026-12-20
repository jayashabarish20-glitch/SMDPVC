from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.extracurricular import (
    ActivityPhotoRead,
    ExtracurricularActivityAddPhotosRequest,
    ExtracurricularActivityCreate,
    ExtracurricularActivityPhotoUpdate,
    ExtracurricularActivityRead,
    ExtracurricularActivityReorderPhotosRequest,
    ExtracurricularActivityReorderRequest,
    ExtracurricularActivitySetCoverRequest,
    ExtracurricularActivityUpdate,
    PageScope,
)
from app.services import extracurricular_service as service

router = APIRouter(
    prefix="/extracurricular-activities",
    tags=["admin-extracurricular-activities"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.ExtracurricularError) -> HTTPException:
    if isinstance(exc, service.ExtracurricularNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.ExtracurricularConflictError):
        return HTTPException(status_code=409, detail=str(exc))
    if isinstance(exc, service.ExtracurricularValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.ExtracurricularPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[ExtracurricularActivityRead])
async def list_extracurricular_activities(
    _: AdminAccess,
    session: DatabaseSession,
    page_scope: Annotated[PageScope, Query()],
) -> list[ExtracurricularActivityRead]:
    """List extracurricular activities for Nursery or Primary."""
    try:
        return await service.list_activities(session, page_scope)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.post(
    "",
    response_model=ExtracurricularActivityRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_extracurricular_activity(
    data: ExtracurricularActivityCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Create a new Nursery or Primary extracurricular activity."""
    try:
        return await service.create_activity(
            session,
            page_scope=data.page_scope,
            name=data.name,
            description=data.description,
            display_order=data.display_order,
            is_active=data.is_active,
            cover_media_id=data.cover_media_id,
            cover_photo_index=data.cover_photo_index,
            photos=[(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[ExtracurricularActivityRead])
async def reorder_extracurricular_activities(
    data: ExtracurricularActivityReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[ExtracurricularActivityRead]:
    """Reorder extracurricular activities within one page scope."""
    try:
        return await service.reorder_activities(session, data.page_scope, data.ids)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.get(
    "/{page_scope}/{activity_id}",
    response_model=ExtracurricularActivityRead,
)
async def get_extracurricular_activity(
    page_scope: PageScope,
    activity_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Get one extracurricular activity and its gallery within its page scope."""
    try:
        return await service.get_activity(session, page_scope, activity_id)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.patch(
    "/{page_scope}/{activity_id}",
    response_model=ExtracurricularActivityRead,
)
async def update_extracurricular_activity(
    page_scope: PageScope,
    activity_id: UUID,
    data: ExtracurricularActivityUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Update an activity's details, status, or cover photo."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_activity(session, page_scope, activity_id, updates)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.put(
    "/{page_scope}/{activity_id}/cover",
    response_model=ExtracurricularActivityRead,
)
async def set_extracurricular_activity_cover(
    page_scope: PageScope,
    activity_id: UUID,
    data: ExtracurricularActivitySetCoverRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Set, change, or clear an activity's cover photo."""
    try:
        return await service.set_activity_cover(
            session, page_scope, activity_id, data.cover_media_id
        )
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{page_scope}/{activity_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_extracurricular_activity(
    page_scope: PageScope,
    activity_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete an activity and clean up its associated media."""
    try:
        await service.delete_activity(session, page_scope, activity_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.post(
    "/{page_scope}/{activity_id}/photos",
    response_model=ExtracurricularActivityRead,
)
async def add_extracurricular_activity_photos(
    page_scope: PageScope,
    activity_id: UUID,
    data: ExtracurricularActivityAddPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Attach one or more gallery photos to an existing activity."""
    try:
        return await service.add_activity_photos(
            session,
            page_scope,
            activity_id,
            [(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.post(
    "/{page_scope}/{activity_id}/photos/reorder",
    response_model=ExtracurricularActivityRead,
)
async def reorder_extracurricular_activity_photos(
    page_scope: PageScope,
    activity_id: UUID,
    data: ExtracurricularActivityReorderPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Reorder gallery photos within an activity."""
    try:
        return await service.reorder_activity_photos(
            session, page_scope, activity_id, data.photo_ids
        )
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.patch(
    "/{page_scope}/{activity_id}/photos/{photo_id}",
    response_model=ActivityPhotoRead,
)
async def update_extracurricular_activity_photo(
    page_scope: PageScope,
    activity_id: UUID,
    photo_id: UUID,
    data: ExtracurricularActivityPhotoUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> ActivityPhotoRead:
    """Replace an individual gallery photo or update its caption."""
    fields = data.model_fields_set
    try:
        return await service.update_activity_photo(
            session,
            page_scope,
            activity_id,
            photo_id,
            media_id=data.media_id,
            media_id_provided="media_id" in fields,
            alt_text=data.alt_text,
            alt_text_provided="alt_text" in fields,
        )
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{page_scope}/{activity_id}/photos/{photo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_extracurricular_activity_photo(
    page_scope: PageScope,
    activity_id: UUID,
    photo_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete an individual gallery photo from an activity."""
    try:
        await service.delete_activity_photo(session, page_scope, activity_id, photo_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.ExtracurricularError as exc:
        raise _http_error(exc) from exc
