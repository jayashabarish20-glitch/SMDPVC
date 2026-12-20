from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.school_land_donors import (
    SchoolLandDonorCreate,
    SchoolLandDonorRead,
    SchoolLandDonorReorderRequest,
    SchoolLandDonorUpdate,
)
from app.services import school_land_donor_service as service

router = APIRouter(
    prefix="/school-land-donors",
    tags=["admin-school-land-donors"],
)
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.SchoolLandDonorError) -> HTTPException:
    if isinstance(exc, service.SchoolLandDonorNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.SchoolLandDonorValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.SchoolLandDonorPersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[SchoolLandDonorRead])
async def list_school_land_donors(
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SchoolLandDonorRead]:
    """List all School Land Donors ordered by display order."""
    try:
        return await service.list_donors(session)
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc


@router.post(
    "",
    response_model=SchoolLandDonorRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_school_land_donor(
    data: SchoolLandDonorCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolLandDonorRead:
    """Create a new School Land Donor entry."""
    try:
        return await service.create_donor(
            session,
            donor_name=data.donor_name,
            donor_details=data.donor_details,
            display_order=data.display_order,
            is_active=data.is_active,
            media_id=data.media_id,
        )
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc


@router.post("/reorder", response_model=list[SchoolLandDonorRead])
async def reorder_school_land_donors(
    data: SchoolLandDonorReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[SchoolLandDonorRead]:
    """Reorder School Land Donors."""
    try:
        return await service.reorder_donors(session, data.ids)
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc


@router.get("/{donor_id}", response_model=SchoolLandDonorRead)
async def get_school_land_donor(
    donor_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolLandDonorRead:
    """Get a single School Land Donor entry."""
    try:
        return await service.get_donor(session, donor_id)
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc


@router.patch("/{donor_id}", response_model=SchoolLandDonorRead)
async def update_school_land_donor(
    donor_id: UUID,
    data: SchoolLandDonorUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> SchoolLandDonorRead:
    """Update a School Land Donor entry and clean up replaced photo media if needed."""
    updates = data.model_dump(exclude_unset=True)
    try:
        return await service.update_donor(session, donor_id, updates)
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/{donor_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_school_land_donor(
    donor_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a School Land Donor entry and clean up its unreferenced Cloudinary media."""
    try:
        await service.delete_donor(session, donor_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.SchoolLandDonorError as exc:
        raise _http_error(exc) from exc
