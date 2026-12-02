from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models.content import HomeGalleryItem
from uuid import UUID


async def list_gallery_items(
    session: AsyncSession,
    is_active_only: bool = False,
) -> list[HomeGalleryItem]:
    """List gallery item records, optionally filtered by active status."""
    query = select(HomeGalleryItem).options(selectinload(HomeGalleryItem.media))

    if is_active_only:
        query = query.where(HomeGalleryItem.is_active == True)

    query = query.order_by(HomeGalleryItem.display_order.asc(), HomeGalleryItem.created_at.desc())

    result = await session.execute(query)
    return list(result.scalars().all())


async def get_gallery_item(session: AsyncSession, item_id: UUID | str) -> HomeGalleryItem | None:
    """Get a single gallery item record by ID."""
    if isinstance(item_id, str):
        item_id = UUID(item_id)
    query = select(HomeGalleryItem).options(selectinload(HomeGalleryItem.media)).where(HomeGalleryItem.id == item_id)
    result = await session.execute(query)
    return result.scalar_one_or_none()


async def create_gallery_item(
    session: AsyncSession,
    title: str,
    description: str = "",
    display_order: int = 0,
    is_active: bool = True,
    media_id: UUID | None = None,
) -> HomeGalleryItem:
    """Create a new gallery item record."""
    item = HomeGalleryItem(
        title=title,
        description=description,
        display_order=display_order,
        is_active=is_active,
        media_id=media_id,
    )
    session.add(item)
    await session.commit()
    item_id = item.id
    reloaded = await get_gallery_item(session, item_id)
    return reloaded or item


async def update_gallery_item(
    session: AsyncSession,
    item_id: UUID,
    **updates
) -> HomeGalleryItem | None:
    """Update a gallery item record."""
    item = await get_gallery_item(session, item_id)
    if not item:
        return None

    for key, value in updates.items():
        if value is not None and hasattr(item, key):
            setattr(item, key, value)

    await session.commit()
    return await get_gallery_item(session, item_id)


async def delete_gallery_item(session: AsyncSession, item_id: UUID | str) -> bool:
    """Delete a gallery item record."""
    if isinstance(item_id, str):
        item_id = UUID(item_id)
    item = await get_gallery_item(session, item_id)
    if not item:
        return False

    await session.delete(item)
    await session.commit()
    return True


async def reorder_gallery_items(
    session: AsyncSession,
    ids: list[UUID] | list[str],
) -> list[HomeGalleryItem]:
    """Reorder gallery items based on the provided list of IDs."""
    for index, raw_id in enumerate(ids):
        item_id = UUID(str(raw_id)) if not isinstance(raw_id, UUID) else raw_id
        item = await get_gallery_item(session, item_id)
        if item:
            item.display_order = index
    await session.commit()
    return await list_gallery_items(session)
