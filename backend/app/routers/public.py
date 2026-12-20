from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.database import get_db
from app.models.content import ContentItem, LeadershipProfile, AboutSection, Topper, Achievement, Alumni, Sport, SportsAchievementPhoto, AcademicInformation, Club, HomeGalleryItem
from app.models.content_record import ContentRecord
from app.models.media import Media, PhotoConfiguration
from app.schemas.content import ContentItemRead, LeadershipProfileRead, AboutSectionRead, TopperRead, AchievementRead, AlumniRead, SportRead, SportsAchievementPhotoRead, AcademicInformationRead, ClubRead, HomeGalleryItemRead
from app.schemas.content_record import ContentRecordRead
from app.schemas.extracurricular import ExtracurricularActivityRead, PageScope
from app.schemas.infrastructure import InfrastructureOverviewRead
from app.schemas.media import PhotoConfigurationRead
from app.schemas.school_land_donors import SchoolLandDonorPublicRead
from app.schemas.school_members import SchoolMemberPublicRead
from app.schemas.school_statistics import SchoolStatSection, SchoolStatisticsPublicRead
from app.schemas.society_members import SocietyMemberPublicRead
from app.schemas.teachers import TeacherPublicRead, TeacherSchoolSection
from app.services import clubs_service, content_item_service, content_record_service, extracurricular_service, infrastructure_service, school_land_donor_service, school_member_service, school_statistics_service, society_member_service, teacher_service, topper_service

router = APIRouter(prefix="/public", tags=["public"])
DatabaseSession = Annotated[AsyncSession, Depends(get_db)]


@router.get("/photos", response_model=list[PhotoConfigurationRead])
async def list_public_photos(session: DatabaseSession) -> list[PhotoConfiguration]:
    result = await session.scalars(
        select(PhotoConfiguration)
        .join(PhotoConfiguration.media)
        .options(joinedload(PhotoConfiguration.media))
        .where(Media.deletion_pending.is_(False))
        .order_by(
            PhotoConfiguration.config_key,
            PhotoConfiguration.display_order,
        )
    )
    return list(result.all())


@router.get(
    "/leadership-profiles",
    response_model=list[LeadershipProfileRead],
)
async def list_public_leadership_profiles(
    session: DatabaseSession,
) -> list[LeadershipProfile]:
    result = await session.scalars(
        select(LeadershipProfile)
        .options(joinedload(LeadershipProfile.media))
        .where(LeadershipProfile.is_active.is_(True))
        .order_by(
            LeadershipProfile.display_order,
            LeadershipProfile.profile_key,
        )
    )
    profiles = list(result.unique().all())
    for profile in profiles:
        if profile.media is not None and profile.media.deletion_pending:
            profile.media = None
            profile.media_id = None
    session.expunge_all()
    return profiles


@router.get("/content-items", response_model=list[ContentItemRead])
async def list_public_content_items(
    session: DatabaseSession,
    page: Annotated[str | None, Query(max_length=80)] = None,
    section: Annotated[str | None, Query(max_length=80)] = None,
) -> list[ContentItem]:
    try:
        return await content_item_service.list_items(
            session, page, section, active_only=True
        )
    except Exception:
        return []


@router.get("/about-sections", response_model=list[AboutSectionRead])
async def list_public_about_sections(
    session: DatabaseSession,
) -> list[AboutSection]:
    result = await session.scalars(
        select(AboutSection)
        .options(joinedload(AboutSection.media))
    )
    return list(result.unique().all())


@router.get("/about-sections/{section_key}", response_model=AboutSectionRead | None)
async def get_public_about_section(
    section_key: str,
    session: DatabaseSession,
) -> AboutSection | None:
    result = await session.scalar(
        select(AboutSection)
        .where(AboutSection.section_key == section_key)
        .options(joinedload(AboutSection.media))
    )
    return result


@router.get(
    "/content-records/{record_key}",
    response_model=ContentRecordRead | None,
)
async def get_public_content_record(
    record_key: str,
    response: Response,
    session: DatabaseSession,
) -> ContentRecord | None:
    response.headers["Cache-Control"] = "no-store"
    return await content_record_service.get_record(session, record_key, public=True)


@router.get("/toppers", response_model=list[TopperRead])
async def list_public_toppers(
    session: DatabaseSession,
    grade_level: Annotated[str | None, Query(max_length=32)] = None,
) -> list[Topper]:
    return await topper_service.list_toppers(
        session,
        grade_level=grade_level,
        published_only=True,
    )


@router.get("/achievements", response_model=list[AchievementRead])
async def list_public_achievements(
    session: DatabaseSession,
    category: Annotated[str | None, Query(max_length=20)] = None,
) -> list[Achievement]:
    """List published achievements, optionally filtered by category (academic, sports)."""
    query = select(Achievement).where(Achievement.is_published.is_(True))
    if category:
        query = query.where(Achievement.category == category)
    query = query.order_by(
        Achievement.display_order,
        Achievement.created_at.desc(),
    )
    result = await session.scalars(query)
    return list(result.all())


@router.get("/alumni", response_model=list[AlumniRead])
async def list_public_alumni(
    session: DatabaseSession,
) -> list[Alumni]:
    """List published alumni profiles."""
    query = select(Alumni).options(joinedload(Alumni.media)).where(Alumni.is_published.is_(True))
    query = query.order_by(
        Alumni.display_order,
        Alumni.created_at.desc(),
    )
    result = await session.scalars(query)
    alumni_list = list(result.unique().all())
    # Clean up deletion pending media
    for alum in alumni_list:
        if alum.media is not None and alum.media.deletion_pending:
            alum.media = None
            alum.media_id = None
    session.expunge_all()
    return alumni_list


@router.get("/sports", response_model=list[SportRead])
async def list_public_sports(
    session: DatabaseSession,
) -> list[Sport]:
    """List active sports."""
    query = select(Sport).options(joinedload(Sport.media)).where(Sport.is_active.is_(True))
    query = query.order_by(Sport.display_order, Sport.created_at.desc())
    result = await session.scalars(query)
    sports_list = list(result.unique().all())
    # Clean up deletion pending media
    for sport in sports_list:
        if sport.media is not None and sport.media.deletion_pending:
            sport.media = None
            sport.media_id = None
    session.expunge_all()
    return sports_list


@router.get("/sports-achievements", response_model=list[SportsAchievementPhotoRead])
async def list_public_sports_achievements(
    session: DatabaseSession,
) -> list[SportsAchievementPhoto]:
    """List active sports achievement photos."""
    query = select(SportsAchievementPhoto).options(joinedload(SportsAchievementPhoto.media)).where(SportsAchievementPhoto.is_active.is_(True))
    query = query.order_by(SportsAchievementPhoto.display_order, SportsAchievementPhoto.created_at.desc())
    result = await session.scalars(query)
    achievements_list = list(result.unique().all())
    # Clean up deletion pending media
    for achievement in achievements_list:
        if achievement.media is not None and achievement.media.deletion_pending:
            achievement.media = None
            achievement.media_id = None
    session.expunge_all()
    return achievements_list


@router.get("/academic-information", response_model=list[AcademicInformationRead])
async def list_public_academic_information(
    session: DatabaseSession,
) -> list[AcademicInformation]:
    """List active academic information records."""
    query = select(AcademicInformation).options(joinedload(AcademicInformation.media)).where(AcademicInformation.is_active.is_(True))
    query = query.order_by(AcademicInformation.display_order, AcademicInformation.created_at.desc())
    result = await session.scalars(query)
    info_list = list(result.unique().all())
    # Clean up deletion pending media
    for info in info_list:
        if info.media is not None and info.media.deletion_pending:
            info.media = None
            info.media_id = None
    session.expunge_all()
    return info_list


@router.get("/clubs", response_model=list[ClubRead])
async def list_public_clubs(
    session: DatabaseSession,
) -> list[ClubRead]:
    """List active clubs with cover and gallery photos."""
    return await clubs_service.list_clubs(session, is_active_only=True)


@router.get("/clubs/{club_id}", response_model=ClubRead)
async def get_public_club(
    club_id: UUID,
    session: DatabaseSession,
) -> ClubRead:
    """Get a specific active club and its ordered gallery photos."""
    try:
        return await clubs_service.get_club(session, club_id, is_active_only=True)
    except clubs_service.ClubNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/gallery", response_model=list[HomeGalleryItemRead])
async def list_public_gallery(
    session: DatabaseSession,
) -> list[HomeGalleryItem]:
    """List active home gallery items ordered by display_order."""
    query = (
        select(HomeGalleryItem)
        .options(joinedload(HomeGalleryItem.media))
        .where(HomeGalleryItem.is_active.is_(True))
        .order_by(HomeGalleryItem.display_order.asc(), HomeGalleryItem.created_at.desc())
    )
    result = await session.scalars(query)
    items_list = list(result.unique().all())
    for item in items_list:
        if item.media is not None and item.media.deletion_pending:
            item.media = None
            item.media_id = None
    session.expunge_all()
    return items_list


@router.get("/infrastructure", response_model=InfrastructureOverviewRead)
async def get_public_infrastructure(
    session: DatabaseSession,
) -> dict:
    """Return Infrastructure Classes and Laboratories with ordered photos."""
    return await infrastructure_service.get_infrastructure_overview(
        session,
        public=True,
    )


@router.get(
    "/extracurricular-activities",
    response_model=list[ExtracurricularActivityRead],
)
async def list_public_extracurricular_activities(
    session: DatabaseSession,
    page_scope: Annotated[PageScope, Query()],
) -> list[ExtracurricularActivityRead]:
    """List active extracurricular activities for Nursery or Primary."""
    return await extracurricular_service.list_activities(
        session,
        page_scope,
        is_active_only=True,
    )


@router.get(
    "/extracurricular-activities/{page_scope}/{activity_id}",
    response_model=ExtracurricularActivityRead,
)
async def get_public_extracurricular_activity(
    page_scope: PageScope,
    activity_id: UUID,
    session: DatabaseSession,
) -> ExtracurricularActivityRead:
    """Get a single active Nursery or Primary extracurricular activity and its gallery."""
    try:
        return await extracurricular_service.get_activity(
            session,
            page_scope,
            activity_id,
            is_active_only=True,
        )
    except extracurricular_service.ExtracurricularNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get(
    "/school-land-donors",
    response_model=list[SchoolLandDonorPublicRead],
)
async def list_public_school_land_donors(
    response: Response,
    session: DatabaseSession,
) -> list[SchoolLandDonorPublicRead]:
    """List active School Land Donors ordered by Admin-saved display order."""
    response.headers["Cache-Control"] = "no-store"
    return await school_land_donor_service.list_public_donors(session)


@router.get(
    "/teachers",
    response_model=list[TeacherPublicRead],
)
async def list_public_teachers(
    response: Response,
    session: DatabaseSession,
    school_section: Annotated[TeacherSchoolSection, Query()],
) -> list[TeacherPublicRead]:
    """List active teachers scoped to Nursery and Primary, Primary, or Higher Secondary."""
    response.headers["Cache-Control"] = "no-store"
    return await teacher_service.list_public_teachers(session, school_section)


@router.get(
    "/school-statistics",
    response_model=SchoolStatisticsPublicRead | None,
)
async def get_public_school_statistics(
    response: Response,
    session: DatabaseSession,
    school_section: Annotated[SchoolStatSection, Query()],
) -> SchoolStatisticsPublicRead | None:
    """Get configured statistics for Nursery and Primary, Primary, or Higher Secondary."""
    response.headers["Cache-Control"] = "no-store"
    return await school_statistics_service.get_public_statistics(session, school_section)


@router.get(
    "/society-members",
    response_model=list[SocietyMemberPublicRead],
)
async def list_public_society_members(
    response: Response,
    session: DatabaseSession,
) -> list[SocietyMemberPublicRead]:
    """List active Society Members ordered by Admin-saved display order."""
    response.headers["Cache-Control"] = "no-store"
    return await society_member_service.list_public_members(session)


@router.get(
    "/members",
    response_model=list[SchoolMemberPublicRead],
)
async def list_public_members(
    response: Response,
    session: DatabaseSession,
) -> list[SchoolMemberPublicRead]:
    """List active Members ordered by Admin-saved display order."""
    response.headers["Cache-Control"] = "no-store"
    return await school_member_service.list_public_members(session)

