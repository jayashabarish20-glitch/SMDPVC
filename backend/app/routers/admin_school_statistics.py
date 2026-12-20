from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.school_statistics import (
    SchoolStatSection,
    SchoolStatisticsRead,
    SchoolStatisticsUpsert,
)
from app.services import school_statistics_service as service

router = APIRouter(
    prefix="/school-statistics",
    tags=["admin-school-statistics"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.SchoolStatisticsError) -> HTTPException:
    if isinstance(exc, service.SchoolStatisticsNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.SchoolStatisticsValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.SchoolStatisticsPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[SchoolStatisticsRead])
async def list_school_statistics(
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SchoolStatisticsRead]:
    """List all configured school section statistics."""
    try:
        return await service.list_all_statistics(session)
    except service.SchoolStatisticsError as exc:
        raise _http_error(exc) from exc


@router.get("/{school_section}", response_model=SchoolStatisticsRead | None)
async def get_school_statistics(
    school_section: SchoolStatSection,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolStatisticsRead | None:
    """Get statistics for one school section, or null if not configured yet."""
    try:
        return await service.get_statistics(session, school_section)
    except service.SchoolStatisticsError as exc:
        raise _http_error(exc) from exc


@router.put("/{school_section}", response_model=SchoolStatisticsRead)
async def upsert_school_statistics(
    school_section: SchoolStatSection,
    data: SchoolStatisticsUpsert,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolStatisticsRead:
    """Create or update the three statistics counts for one school section."""
    try:
        return await service.upsert_statistics(
            session,
            school_section,
            total_students=data.total_students,
            total_teachers=data.total_teachers,
            total_classes=data.total_classes,
        )
    except service.SchoolStatisticsError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{school_section}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_school_statistics(
    school_section: SchoolStatSection,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Clear saved statistics for one school section."""
    try:
        await service.delete_statistics(session, school_section)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.SchoolStatisticsError as exc:
        raise _http_error(exc) from exc
