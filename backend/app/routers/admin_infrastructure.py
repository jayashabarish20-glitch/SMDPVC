from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.schemas.infrastructure import (
    InfrastructureAddPhotosRequest,
    InfrastructureClassesRead,
    InfrastructureClassesUpdate,
    InfrastructureLaboratoryRead,
    InfrastructureOverviewRead,
    InfrastructurePhotoRead,
    InfrastructurePhotoUpdate,
    InfrastructureReorderPhotosRequest,
    LaboratoryCreate,
    LaboratoryReorderRequest,
    LaboratoryUpdate,
)
from app.services import infrastructure_service as service

router = APIRouter(prefix="/infrastructure", tags=["admin-infrastructure"])
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


def _http_error(exc: service.InfrastructureError) -> HTTPException:
    if isinstance(exc, service.InfrastructureNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, service.InfrastructureConflictError):
        return HTTPException(status_code=409, detail=str(exc))
    if isinstance(exc, service.InfrastructureValidationError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, service.InfrastructurePersistenceError):
        return HTTPException(status_code=500, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=InfrastructureOverviewRead)
async def get_infrastructure(
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.get_infrastructure_overview(session, public=False)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.put("/classes", response_model=InfrastructureClassesRead)
async def update_classes_settings(
    data: InfrastructureClassesUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.upsert_classes_settings(
            session,
            title=data.title,
            description=data.description,
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post("/classes/photos", response_model=InfrastructureClassesRead)
async def add_classes_photos(
    data: InfrastructureAddPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.add_classes_photos(
            session,
            [(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post("/classes/photos/reorder", response_model=InfrastructureClassesRead)
async def reorder_classes_photos(
    data: InfrastructureReorderPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.reorder_classes_photos(session, data.photo_ids)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post(
    "/laboratories",
    response_model=InfrastructureLaboratoryRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_laboratory(
    data: LaboratoryCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.create_laboratory(
            session,
            name=data.name,
            description=data.description,
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.patch("/laboratories/{lab_id}", response_model=InfrastructureLaboratoryRead)
async def update_laboratory(
    lab_id: UUID,
    data: LaboratoryUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.update_laboratory(
            session,
            lab_id,
            name=data.name,
            description=data.description,
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/laboratories/{lab_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_laboratory(
    lab_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    try:
        await service.delete_laboratory(session, lab_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post("/laboratories/reorder", response_model=list[InfrastructureLaboratoryRead])
async def reorder_laboratories(
    data: LaboratoryReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list[dict]:
    try:
        return await service.reorder_laboratories(session, data.lab_ids)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post("/laboratories/{lab_id}/photos", response_model=InfrastructureLaboratoryRead)
async def add_laboratory_photos(
    lab_id: UUID,
    data: InfrastructureAddPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.add_laboratory_photos(
            session,
            lab_id,
            [(item.media_id, item.alt_text) for item in data.photos],
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.post(
    "/laboratories/{lab_id}/photos/reorder",
    response_model=InfrastructureLaboratoryRead,
)
async def reorder_laboratory_photos(
    lab_id: UUID,
    data: InfrastructureReorderPhotosRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.reorder_laboratory_photos(session, lab_id, data.photo_ids)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.patch("/photos/{image_id}", response_model=InfrastructurePhotoRead)
async def update_infrastructure_photo(
    image_id: UUID,
    data: InfrastructurePhotoUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> dict:
    try:
        return await service.update_infrastructure_photo(
            session,
            image_id,
            alt_text=data.alt_text,
        )
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc


@router.delete(
    "/photos/{image_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_infrastructure_photo(
    image_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    try:
        await service.delete_infrastructure_photo(session, image_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except service.InfrastructureError as exc:
        raise _http_error(exc) from exc
