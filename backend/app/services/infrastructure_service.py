import logging
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import GalleryCollection, GalleryImage
from app.models.media import Media
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)

CLASSES_COLLECTION_KEY = "infrastructure.classes"
CLASSES_PAGE_SLUG = "infrastructure-classes"
LAB_PAGE_SLUG = "infrastructure-laboratory"


class InfrastructureError(Exception):
    """Base error for infrastructure management."""


class InfrastructureNotFoundError(InfrastructureError):
    pass


class InfrastructureConflictError(InfrastructureError):
    pass


class InfrastructureValidationError(InfrastructureError):
    pass


class InfrastructurePersistenceError(InfrastructureError):
    pass


def _collection_query():
    return (
        select(GalleryCollection)
        .options(
            selectinload(GalleryCollection.images).selectinload(GalleryImage.media)
        )
        .execution_options(populate_existing=True)
    )


def _filter_visible_images(collection: GalleryCollection) -> list[GalleryImage]:
    images = [
        img
        for img in collection.images
        if img.media is not None and not img.media.deletion_pending
    ]
    return sorted(images, key=lambda img: (img.display_order, img.created_at))


def _serialize_photo(image: GalleryImage) -> dict:
    return {
        "id": image.id,
        "created_at": image.created_at,
        "updated_at": image.updated_at,
        "collection_id": image.collection_id,
        "media_id": image.media_id,
        "alt_text": image.alt_text,
        "display_order": image.display_order,
        "media": image.media,
    }


def serialize_classes(collection: GalleryCollection | None) -> dict:
    if collection is None:
        return {
            "id": None,
            "title": "Classes",
            "description": "",
            "photos": [],
        }
    return {
        "id": collection.id,
        "title": collection.title,
        "description": collection.description,
        "photos": [_serialize_photo(img) for img in _filter_visible_images(collection)],
    }


def serialize_laboratory(collection: GalleryCollection) -> dict:
    return {
        "id": collection.id,
        "created_at": collection.created_at,
        "updated_at": collection.updated_at,
        "name": collection.title,
        "description": collection.description,
        "display_order": collection.display_order,
        "photos": [_serialize_photo(img) for img in _filter_visible_images(collection)],
    }


async def _get_classes_collection(
    session: AsyncSession,
    *,
    create_if_missing: bool = False,
) -> GalleryCollection | None:
    collection = await session.scalar(
        _collection_query().where(
            GalleryCollection.collection_key == CLASSES_COLLECTION_KEY
        )
    )
    if collection is not None or not create_if_missing:
        return collection

    collection = GalleryCollection(
        collection_key=CLASSES_COLLECTION_KEY,
        title="Classes",
        description="",
        page_slug=CLASSES_PAGE_SLUG,
        display_order=0,
        is_published=True,
    )
    session.add(collection)
    await session.flush()
    reloaded = await session.scalar(
        _collection_query().where(GalleryCollection.id == collection.id)
    )
    return reloaded or collection


async def _get_laboratory(
    session: AsyncSession,
    lab_id: UUID,
) -> GalleryCollection:
    lab = await session.scalar(
        _collection_query().where(
            GalleryCollection.id == lab_id,
            GalleryCollection.page_slug == LAB_PAGE_SLUG,
        )
    )
    if lab is None:
        raise InfrastructureNotFoundError("Laboratory was not found")
    return lab


async def _validate_media_ids(session: AsyncSession, media_ids: list[UUID]) -> None:
    unique_ids = list(dict.fromkeys(media_ids))
    if not unique_ids:
        return
    rows = (
        await session.scalars(select(Media).where(Media.id.in_(unique_ids)))
    ).all()
    by_id = {media.id: media for media in rows}
    for media_id in unique_ids:
        media = by_id.get(media_id)
        if media is None:
            raise InfrastructureNotFoundError(f"Media {media_id} was not found")
        if media.deletion_pending:
            raise InfrastructureValidationError(
                "One or more selected media items are pending deletion"
            )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from infrastructure; Cloudinary cleanup remains pending",
            media_id,
        )


async def get_infrastructure_overview(
    session: AsyncSession,
    *,
    public: bool = False,
) -> dict:
    try:
        query = _collection_query().where(
            GalleryCollection.page_slug.in_([CLASSES_PAGE_SLUG, LAB_PAGE_SLUG])
        )
        if public:
            query = query.where(GalleryCollection.is_published.is_(True))
        query = query.order_by(
            GalleryCollection.display_order.asc(),
            GalleryCollection.created_at.asc(),
        )
        collections = list((await session.scalars(query)).unique().all())
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not load infrastructure data") from exc

    classes_collection: GalleryCollection | None = None
    laboratories: list[GalleryCollection] = []

    for collection in collections:
        if collection.collection_key == CLASSES_COLLECTION_KEY:
            classes_collection = collection
        elif collection.page_slug == LAB_PAGE_SLUG:
            laboratories.append(collection)

    return {
        "classes": serialize_classes(classes_collection),
        "laboratories": [serialize_laboratory(lab) for lab in laboratories],
    }


async def upsert_classes_settings(
    session: AsyncSession,
    *,
    title: str,
    description: str = "",
) -> dict:
    try:
        collection = await _get_classes_collection(session, create_if_missing=True)
        assert collection is not None
        collection.title = title.strip()
        collection.description = description
        collection.page_slug = CLASSES_PAGE_SLUG
        collection.is_published = True
        await session.commit()
        reloaded = await _get_classes_collection(session)
        return serialize_classes(reloaded)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not save Classes settings") from exc


async def add_photos_to_collection(
    session: AsyncSession,
    collection: GalleryCollection,
    items: list[tuple[UUID, str | None]],
) -> GalleryCollection:
    await _validate_media_ids(session, [media_id for media_id, _ in items])

    try:
        current_max = await session.scalar(
            select(func.coalesce(func.max(GalleryImage.display_order), -1)).where(
                GalleryImage.collection_id == collection.id
            )
        )
        next_order = (current_max if current_max is not None else -1) + 1
        for offset, (media_id, alt_text) in enumerate(items):
            session.add(
                GalleryImage(
                    collection_id=collection.id,
                    media_id=media_id,
                    alt_text=(alt_text.strip() if alt_text else None),
                    display_order=next_order + offset,
                )
            )
        await session.commit()
        reloaded = await session.scalar(
            _collection_query().where(GalleryCollection.id == collection.id)
        )
        assert reloaded is not None
        return reloaded
    except IntegrityError as exc:
        await session.rollback()
        raise InfrastructureConflictError("Photo display order conflict") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not attach infrastructure photos") from exc


async def add_classes_photos(
    session: AsyncSession,
    items: list[tuple[UUID, str | None]],
) -> dict:
    try:
        collection = await _get_classes_collection(session, create_if_missing=True)
        assert collection is not None
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not access Classes gallery") from exc
    updated = await add_photos_to_collection(session, collection, items)
    return serialize_classes(updated)


async def add_laboratory_photos(
    session: AsyncSession,
    lab_id: UUID,
    items: list[tuple[UUID, str | None]],
) -> dict:
    lab = await _get_laboratory(session, lab_id)
    updated = await add_photos_to_collection(session, lab, items)
    return serialize_laboratory(updated)


async def reorder_collection_photos(
    session: AsyncSession,
    collection_id: UUID,
    photo_ids: list[UUID],
) -> GalleryCollection:
    collection = await session.scalar(
        _collection_query().where(GalleryCollection.id == collection_id)
    )
    if collection is None:
        raise InfrastructureNotFoundError("Infrastructure collection was not found")

    if not photo_ids:
        return collection

    existing_by_id = {img.id: img for img in collection.images}
    if len(set(photo_ids)) != len(photo_ids):
        raise InfrastructureValidationError("Duplicate photo IDs in reorder list")
    if not set(photo_ids).issubset(existing_by_id.keys()):
        raise InfrastructureValidationError("One or more photos do not belong to this gallery")
    if len(photo_ids) != len(existing_by_id):
        raise InfrastructureValidationError("Reorder list must include all photos in the gallery")

    try:
        # Two-phase update avoids UniqueConstraint("collection_id", "display_order") collisions.
        base = max((img.display_order for img in existing_by_id.values()), default=0) + 1
        for offset, image_id in enumerate(photo_ids):
            existing_by_id[image_id].display_order = base + offset
        await session.flush()

        for position, image_id in enumerate(photo_ids):
            existing_by_id[image_id].display_order = position
        await session.commit()

        reloaded = await session.scalar(
            _collection_query().where(GalleryCollection.id == collection_id)
        )
        assert reloaded is not None
        return reloaded
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not reorder gallery photos") from exc


async def reorder_classes_photos(
    session: AsyncSession,
    photo_ids: list[UUID],
) -> dict:
    collection = await _get_classes_collection(session, create_if_missing=False)
    if collection is None:
        if not photo_ids:
            return serialize_classes(None)
        raise InfrastructureNotFoundError("Classes gallery was not found")
    updated = await reorder_collection_photos(session, collection.id, photo_ids)
    return serialize_classes(updated)


async def reorder_laboratory_photos(
    session: AsyncSession,
    lab_id: UUID,
    photo_ids: list[UUID],
) -> dict:
    lab = await _get_laboratory(session, lab_id)
    updated = await reorder_collection_photos(session, lab.id, photo_ids)
    return serialize_laboratory(updated)


async def update_infrastructure_photo(
    session: AsyncSession,
    image_id: UUID,
    *,
    alt_text: str | None = None,
) -> dict:
    image = await session.scalar(
        select(GalleryImage)
        .join(GalleryImage.collection)
        .options(selectinload(GalleryImage.media))
        .where(
            GalleryImage.id == image_id,
            GalleryCollection.page_slug.in_([CLASSES_PAGE_SLUG, LAB_PAGE_SLUG]),
        )
    )
    if image is None:
        raise InfrastructureNotFoundError("Infrastructure photo was not found")

    try:
        image.alt_text = alt_text.strip() if alt_text else None
        await session.commit()
        await session.refresh(image)
        await session.refresh(image, ["media"])
        return _serialize_photo(image)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not update photo details") from exc


async def delete_infrastructure_photo(
    session: AsyncSession,
    image_id: UUID,
) -> None:
    image = await session.scalar(
        select(GalleryImage)
        .join(GalleryImage.collection)
        .where(
            GalleryImage.id == image_id,
            GalleryCollection.page_slug.in_([CLASSES_PAGE_SLUG, LAB_PAGE_SLUG]),
        )
    )
    if image is None:
        raise InfrastructureNotFoundError("Infrastructure photo was not found")

    media_id = image.media_id
    try:
        await session.delete(image)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not delete infrastructure photo") from exc

    await _best_effort_delete_media(session, media_id)


async def create_laboratory(
    session: AsyncSession,
    *,
    name: str,
    description: str = "",
) -> dict:
    cleaned_name = name.strip()
    existing = await session.scalars(
        select(GalleryCollection).where(GalleryCollection.page_slug == LAB_PAGE_SLUG)
    )
    if any(lab.title.strip().lower() == cleaned_name.lower() for lab in existing.all()):
        raise InfrastructureConflictError(
            f'A laboratory named "{cleaned_name}" already exists'
        )

    try:
        max_order = await session.scalar(
            select(func.coalesce(func.max(GalleryCollection.display_order), -1)).where(
                GalleryCollection.page_slug == LAB_PAGE_SLUG
            )
        )
        lab = GalleryCollection(
            collection_key=f"infrastructure.lab.{uuid4()}",
            title=cleaned_name,
            description=description,
            page_slug=LAB_PAGE_SLUG,
            display_order=(max_order if max_order is not None else -1) + 1,
            is_published=True,
        )
        session.add(lab)
        await session.commit()
        reloaded = await _get_laboratory(session, lab.id)
        return serialize_laboratory(reloaded)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not create laboratory") from exc


async def update_laboratory(
    session: AsyncSession,
    lab_id: UUID,
    *,
    name: str | None = None,
    description: str | None = None,
) -> dict:
    lab = await _get_laboratory(session, lab_id)
    if name is not None:
        cleaned_name = name.strip()
        others = await session.scalars(
            select(GalleryCollection).where(
                GalleryCollection.page_slug == LAB_PAGE_SLUG,
                GalleryCollection.id != lab_id,
            )
        )
        if any(other.title.strip().lower() == cleaned_name.lower() for other in others.all()):
            raise InfrastructureConflictError(
                f'A laboratory named "{cleaned_name}" already exists'
            )
        lab.title = cleaned_name

    if description is not None:
        lab.description = description

    try:
        await session.commit()
        reloaded = await _get_laboratory(session, lab_id)
        return serialize_laboratory(reloaded)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not update laboratory") from exc


async def _list_laboratories(session: AsyncSession) -> list[GalleryCollection]:
    return list(
        (
            await session.scalars(
                _collection_query()
                .where(GalleryCollection.page_slug == LAB_PAGE_SLUG)
                .order_by(
                    GalleryCollection.display_order.asc(),
                    GalleryCollection.created_at.asc(),
                )
            )
        )
        .unique()
        .all()
    )


async def reorder_laboratories(
    session: AsyncSession,
    lab_ids: list[UUID],
) -> list[dict]:
    labs = await _list_laboratories(session)
    if not lab_ids:
        return [serialize_laboratory(lab) for lab in labs]

    by_id = {lab.id: lab for lab in labs}
    if len(set(lab_ids)) != len(lab_ids):
        raise InfrastructureValidationError("Duplicate laboratory IDs in reorder list")
    if not set(lab_ids).issubset(by_id.keys()) or len(lab_ids) != len(by_id):
        raise InfrastructureValidationError("Reorder list must include all laboratories")

    try:
        for order, lab_id in enumerate(lab_ids):
            by_id[lab_id].display_order = order
        await session.commit()
        reloaded = await _list_laboratories(session)
        return [serialize_laboratory(lab) for lab in reloaded]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not reorder laboratories") from exc


async def delete_laboratory(
    session: AsyncSession,
    lab_id: UUID,
) -> None:
    lab = await _get_laboratory(session, lab_id)
    media_ids = list(dict.fromkeys(img.media_id for img in lab.images))
    try:
        await session.delete(lab)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise InfrastructurePersistenceError("Could not delete laboratory") from exc

    for media_id in media_ids:
        await _best_effort_delete_media(session, media_id)
