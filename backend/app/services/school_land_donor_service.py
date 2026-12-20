import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.content import SchoolLandDonor
from app.models.media import Media
from app.schemas.media import MediaRead
from app.schemas.school_land_donors import (
    SchoolLandDonorMediaPublic,
    SchoolLandDonorPublicRead,
    SchoolLandDonorRead,
)
from app.services.cloudinary_service import CloudinaryStorageError
from app.services.media_service import (
    MediaCleanupError,
    MediaInUseError,
    MediaNotFoundError,
    delete_media,
)

logger = logging.getLogger(__name__)


class SchoolLandDonorError(Exception):
    """Base error for School Land Donors management."""


class SchoolLandDonorNotFoundError(SchoolLandDonorError):
    pass


class SchoolLandDonorValidationError(SchoolLandDonorError):
    pass


class SchoolLandDonorPersistenceError(SchoolLandDonorError):
    pass


def _donor_query():
    return (
        select(SchoolLandDonor)
        .options(selectinload(SchoolLandDonor.media))
        .execution_options(populate_existing=True)
    )


def _visible_media(donor: SchoolLandDonor) -> Media | None:
    if donor.media is not None and not donor.media.deletion_pending:
        return donor.media
    return None


def _serialize_admin(donor: SchoolLandDonor) -> SchoolLandDonorRead:
    media = _visible_media(donor)
    return SchoolLandDonorRead(
        id=donor.id,
        created_at=donor.created_at,
        updated_at=donor.updated_at,
        donor_name=donor.donor_name,
        donor_details=donor.donor_details,
        display_order=donor.display_order,
        is_active=donor.is_active,
        media_id=donor.media_id if media is not None else None,
        media=MediaRead.model_validate(media) if media is not None else None,
    )


def _serialize_public(donor: SchoolLandDonor) -> SchoolLandDonorPublicRead:
    media = _visible_media(donor)
    return SchoolLandDonorPublicRead(
        id=donor.id,
        donor_name=donor.donor_name,
        donor_details=donor.donor_details,
        display_order=donor.display_order,
        media_id=donor.media_id if media is not None else None,
        media=(
            SchoolLandDonorMediaPublic.model_validate(media, from_attributes=True)
            if media is not None
            else None
        ),
    )


async def _get_donor_orm(
    session: AsyncSession,
    donor_id: UUID,
    *,
    is_active_only: bool = False,
) -> SchoolLandDonor:
    query = _donor_query().where(SchoolLandDonor.id == donor_id)
    if is_active_only:
        query = query.where(SchoolLandDonor.is_active.is_(True))
    donor = await session.scalar(query)
    if donor is None:
        raise SchoolLandDonorNotFoundError("School land donor was not found")
    return donor


async def _validate_media_id(session: AsyncSession, media_id: UUID) -> None:
    media = await session.scalar(select(Media).where(Media.id == media_id))
    if media is None:
        raise SchoolLandDonorNotFoundError(f"Media {media_id} was not found")
    if media.deletion_pending:
        raise SchoolLandDonorValidationError(
            "Selected donor photo is pending deletion"
        )
    if media.resource_type != "image":
        raise SchoolLandDonorValidationError(
            "Only image files can be used for donor photos"
        )


async def _best_effort_delete_media(session: AsyncSession, media_id: UUID) -> None:
    """Remove an unreferenced Media record and its Cloudinary asset if no longer used."""
    try:
        await delete_media(session, media_id)
    except (MediaInUseError, MediaNotFoundError):
        return
    except (MediaCleanupError, CloudinaryStorageError):
        logger.warning(
            "Media %s unlinked from school land donors; Cloudinary cleanup remains pending",
            media_id,
        )


async def list_donors(
    session: AsyncSession,
    *,
    is_active_only: bool = False,
) -> list[SchoolLandDonorRead]:
    """List donor records sorted by display_order then creation timestamp."""
    try:
        query = _donor_query()
        if is_active_only:
            query = query.where(SchoolLandDonor.is_active.is_(True))
        query = query.order_by(
            SchoolLandDonor.display_order.asc(),
            SchoolLandDonor.created_at.asc(),
        )
        donors = list((await session.scalars(query)).unique().all())
        return [_serialize_admin(donor) for donor in donors]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not load school land donors"
        ) from exc


async def list_public_donors(session: AsyncSession) -> list[SchoolLandDonorPublicRead]:
    """List active donor records for the public Group of Schools page."""
    try:
        query = (
            _donor_query()
            .where(SchoolLandDonor.is_active.is_(True))
            .order_by(
                SchoolLandDonor.display_order.asc(),
                SchoolLandDonor.created_at.asc(),
            )
        )
        donors = list((await session.scalars(query)).unique().all())
        return [_serialize_public(donor) for donor in donors]
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not load school land donors"
        ) from exc


async def get_donor(
    session: AsyncSession,
    donor_id: UUID,
    *,
    is_active_only: bool = False,
) -> SchoolLandDonorRead:
    """Get a single donor record by ID."""
    try:
        donor = await _get_donor_orm(
            session,
            donor_id,
            is_active_only=is_active_only,
        )
        return _serialize_admin(donor)
    except SchoolLandDonorError:
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not load school land donor details"
        ) from exc


async def create_donor(
    session: AsyncSession,
    *,
    donor_name: str,
    donor_details: str,
    display_order: int | None = None,
    is_active: bool = True,
    media_id: UUID | None = None,
) -> SchoolLandDonorRead:
    """Create a new School Land Donor record."""
    cleaned_name = donor_name.strip()
    if not cleaned_name:
        raise SchoolLandDonorValidationError("Donor name cannot be empty")
    cleaned_details = donor_details.strip()
    if not cleaned_details:
        raise SchoolLandDonorValidationError("Donor details cannot be empty")

    if media_id is not None:
        await _validate_media_id(session, media_id)

    try:
        resolved_order = display_order
        if resolved_order is None:
            max_order = await session.scalar(
                select(func.coalesce(func.max(SchoolLandDonor.display_order), -1))
            )
            resolved_order = (max_order if max_order is not None else -1) + 1
        elif resolved_order < 0:
            raise SchoolLandDonorValidationError(
                "Display order must be zero or greater"
            )

        donor = SchoolLandDonor(
            donor_name=cleaned_name,
            donor_details=cleaned_details,
            display_order=resolved_order,
            is_active=is_active,
            media_id=media_id,
        )
        session.add(donor)
        await session.commit()
        reloaded = await _get_donor_orm(session, donor.id)
        return _serialize_admin(reloaded)
    except SchoolLandDonorError:
        await session.rollback()
        raise
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not create school land donor"
        ) from exc


async def update_donor(
    session: AsyncSession,
    donor_id: UUID,
    updates: dict[str, Any],
) -> SchoolLandDonorRead:
    """Update a donor record and clean up replaced photo media if unreferenced."""
    donor = await _get_donor_orm(session, donor_id)
    old_media_id: UUID | None = None

    if "donor_name" in updates:
        raw_name = updates["donor_name"]
        if raw_name is None or not str(raw_name).strip():
            raise SchoolLandDonorValidationError("Donor name cannot be empty")
        donor.donor_name = str(raw_name).strip()

    if "donor_details" in updates:
        raw_details = updates["donor_details"]
        if raw_details is None or not str(raw_details).strip():
            raise SchoolLandDonorValidationError("Donor details cannot be empty")
        donor.donor_details = str(raw_details).strip()

    if "display_order" in updates:
        raw_order = updates["display_order"]
        if raw_order is None or raw_order < 0:
            raise SchoolLandDonorValidationError(
                "Display order must be zero or greater"
            )
        donor.display_order = raw_order

    if "is_active" in updates and updates["is_active"] is not None:
        donor.is_active = bool(updates["is_active"])

    if "media_id" in updates:
        new_media_id = updates["media_id"]
        if new_media_id != donor.media_id:
            if new_media_id is not None:
                await _validate_media_id(session, new_media_id)
            old_media_id = donor.media_id
            donor.media_id = new_media_id

    try:
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not update school land donor"
        ) from exc

    if old_media_id is not None:
        await _best_effort_delete_media(session, old_media_id)

    reloaded = await _get_donor_orm(session, donor_id)
    return _serialize_admin(reloaded)


async def delete_donor(session: AsyncSession, donor_id: UUID) -> None:
    """Delete a donor record and clean up its unreferenced media/Cloudinary asset."""
    donor = await _get_donor_orm(session, donor_id)
    media_id = donor.media_id
    try:
        await session.delete(donor)
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not delete school land donor"
        ) from exc

    if media_id is not None:
        await _best_effort_delete_media(session, media_id)


async def reorder_donors(
    session: AsyncSession,
    donor_ids: list[UUID],
) -> list[SchoolLandDonorRead]:
    """Reorder all donors according to the provided ordered list of IDs."""
    donors = list(
        (
            await session.scalars(
                _donor_query().order_by(
                    SchoolLandDonor.display_order.asc(),
                    SchoolLandDonor.created_at.asc(),
                )
            )
        )
        .unique()
        .all()
    )
    if not donor_ids:
        return [_serialize_admin(donor) for donor in donors]

    by_id = {donor.id: donor for donor in donors}
    if len(set(donor_ids)) != len(donor_ids):
        raise SchoolLandDonorValidationError("Duplicate donor IDs in reorder list")
    if not set(donor_ids).issubset(by_id.keys()) or len(donor_ids) != len(by_id):
        raise SchoolLandDonorValidationError("Reorder list must include all donors")

    try:
        for order, donor_id in enumerate(donor_ids):
            by_id[donor_id].display_order = order
        await session.commit()
        return await list_donors(session)
    except SQLAlchemyError as exc:
        await session.rollback()
        raise SchoolLandDonorPersistenceError(
            "Could not reorder school land donors"
        ) from exc
