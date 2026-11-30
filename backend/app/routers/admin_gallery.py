from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin
from app.models.content import HomeGalleryItem
from app.schemas.content import (
    HomeGalleryItemCreate,
    HomeGalleryItemRead,
    HomeGalleryItemUpdate,
    ReorderRequest,
)
from app.services import gallery_service as service

router = APIRouter(prefix="/gallery", tags=["admin-gallery"])
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]
AdminAccess = Annotated[None, Depends(require_admin)]


@router.get("", response_model=list[HomeGalleryItemRead])
async def list_gallery_items(
    _: AdminAccess,
    session: DatabaseSession,
) -> list:
    """List all gallery items."""
    return await service.list_gallery_items(session)


@router.post("", response_model=HomeGalleryItemRead, status_code=status.HTTP_201_CREATED)
async def create_gallery_item(
    data: HomeGalleryItemCreate,
    _: AdminAccess,
    session: DatabaseSession,
) -> HomeGalleryItem:
    """Create a new gallery item."""
    return await service.create_gallery_item(
        session,
        title=data.title,
        description=data.description or "",
        display_order=data.display_order or 0,
        is_active=data.is_active,
        media_id=data.media_id,
    )


@router.get("/{item_id}", response_model=HomeGalleryItemRead)
async def get_gallery_item(
    item_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> HomeGalleryItem:
    """Get a specific gallery item."""
    item = await service.get_gallery_item(session, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Gallery item not found")
    return item


@router.patch("/{item_id}", response_model=HomeGalleryItemRead)
async def update_gallery_item(
    item_id: UUID,
    data: HomeGalleryItemUpdate,
    _: AdminAccess,
    session: DatabaseSession,
) -> HomeGalleryItem:
    """Update a gallery item."""
    updates = data.model_dump(exclude_unset=True)
    item = await service.update_gallery_item(session, item_id, **updates)
    if not item:
        raise HTTPException(status_code=404, detail="Gallery item not found")
    return item


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_gallery_item(
    item_id: UUID,
    _: AdminAccess,
    session: DatabaseSession,
) -> Response:
    """Delete a gallery item."""
    success = await service.delete_gallery_item(session, item_id)
    if not success:
        raise HTTPException(status_code=404, detail="Gallery item not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/reorder", response_model=list[HomeGalleryItemRead])
async def reorder_gallery_items(
    data: ReorderRequest,
    _: AdminAccess,
    session: DatabaseSession,
) -> list:
    """Reorder gallery items."""
    return await service.reorder_gallery_items(session, data.ids)
