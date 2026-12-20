from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.teachers import (
    TeacherCreate,
    TeacherRead,
    TeacherReorderRequest,
    TeacherSchoolSection,
    TeacherUpdate,
)
from app.services import teacher_service as service

router = APIRouter(
    prefix="/teachers",
    tags=["admin-teachers"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.TeacherError) -> HTTPException:
    if isinstance(exc, service.TeacherNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.TeacherValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.TeacherPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[TeacherRead])
async def list_teachers(
    _: AdminAccess,
    session: DatabaseSession,
    school_section: Annotated[TeacherSchoolSection | None, Query()] = None,
) -> list[TeacherRead]:
    """List teachers, optionally filtered by school section."""
    try:
        return await service.list_teachers(session, school_section=school_section)
    except service.TeacherError as exc:
        raise _http_error(exc) from exc


@router.post(
    "",
    response_model=TeacherRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_teacher(
    data: TeacherCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> TeacherRead:
    """Create a new teacher entry in the selected school section."""
    try:
        return await service.create_teacher(
            session,
            school_section=data.school_section,
            teacher_name=data.teacher_name,
            qualification=data.qualification,
            display_order=data.display_order,
            is_active=data.is_active,
            media_id=data.media_id,
        )
    except service.TeacherError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[TeacherRead])
async def reorder_teachers(
    data: TeacherReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[TeacherRead]:
    """Reorder teachers within one school section."""
    try:
        return await service.reorder_teachers(
            session,
            data.school_section,
            data.ids,
        )
    except service.TeacherError as exc:
        raise _http_error(exc) from exc


@router.get("/{teacher_id}", response_model=TeacherRead)
async def get_teacher(
    teacher_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> TeacherRead:
    """Get a single teacher entry."""
    try:
        return await service.get_teacher(session, teacher_id)
    except service.TeacherError as exc:
        raise _http_error(exc) from exc


@router.patch("/{teacher_id}", response_model=TeacherRead)
async def update_teacher(
    teacher_id: UUID,
    data: TeacherUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> TeacherRead:
    """Update teacher details and clean up replaced photo media if needed."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_teacher(session, teacher_id, updates)
    except service.TeacherError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{teacher_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_teacher(
    teacher_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a teacher entry and clean up its unreferenced Cloudinary media."""
    try:
        await service.delete_teacher(session, teacher_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.TeacherError as exc:
        raise _http_error(exc) from exc
