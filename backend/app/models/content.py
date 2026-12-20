from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKey


class LeadershipProfile(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "leadership_profiles"
    __table_args__ = (
        Index(
            "ix_leadership_profiles_active_order",
            "is_active",
            "display_order",
        ),
        CheckConstraint("display_order >= 0", name="nonnegative_display_order"),
    )

    profile_key: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    designation: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    short_bio: Mapped[str] = mapped_column(Text, nullable=False, default="")
    message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(
        back_populates="leadership_profiles",
    )


class AboutSection(UUIDPrimaryKey, TimestampMixin, Base):
    """Admin-managed About section (photo, description) for Primary and Nursery pages."""

    __tablename__ = "about_sections"
    __table_args__ = (
        UniqueConstraint("section_key", name="unique_about_section_key"),
    )

    section_key: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="about_sections")


class ContentItem(UUIDPrimaryKey, TimestampMixin, Base):
    """Admin-managed card (photo, title, description) for a page section."""

    __tablename__ = "content_items"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_display_order"),
        Index(
            "ix_content_items_section_order",
            "page_slug",
            "section_key",
            "is_active",
            "display_order",
        ),
    )

    page_slug: Mapped[str] = mapped_column(String(80), nullable=False)
    section_key: Mapped[str] = mapped_column(String(80), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="content_items")


class SchoolSection(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "school_sections"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_display_order"),
        Index("ix_school_sections_active_order", "is_active", "display_order"),
    )

    slug: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    href: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    category: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    image_alt: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    card_media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    card_media: Mapped["Media | None"] = relationship(back_populates="school_sections")


class GalleryCollection(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "gallery_collections"

    collection_key: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        unique=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    page_slug: Mapped[str | None] = mapped_column(String(80))
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )

    images: Mapped[list["GalleryImage"]] = relationship(
        back_populates="collection",
        cascade="all, delete-orphan",
        order_by="GalleryImage.display_order",
    )


class GalleryImage(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "gallery_images"
    __table_args__ = (
        UniqueConstraint("collection_id", "display_order"),
        CheckConstraint("display_order >= 0", name="nonnegative_display_order"),
        Index("ix_gallery_images_media_id", "media_id"),
    )

    collection_id: Mapped[UUID] = mapped_column(
        ForeignKey("gallery_collections.id", ondelete="CASCADE"),
        nullable=False,
    )
    media_id: Mapped[UUID] = mapped_column(
        ForeignKey("media.id", ondelete="RESTRICT"),
        nullable=False,
    )
    alt_text: Mapped[str | None] = mapped_column(String(500))
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    collection: Mapped[GalleryCollection] = relationship(back_populates="images")
    media: Mapped["Media"] = relationship(back_populates="gallery_images")


class Achievement(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "achievements"
    __table_args__ = (
        CheckConstraint(
            "category IN ('academic', 'sports')",
            name="valid_category",
        ),
        CheckConstraint("display_order >= 0", name="nonnegative_display_order"),
        Index(
            "ix_achievements_published_order",
            "is_published",
            "display_order",
        ),
    )

    category: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    sport: Mapped[str | None] = mapped_column(String(120))
    level: Mapped[str | None] = mapped_column(String(80))
    academic_year: Mapped[str | None] = mapped_column(String(20))
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )


class Topper(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "toppers"
    __table_args__ = (
        CheckConstraint("rank IS NULL OR rank > 0", name="ck_toppers_positive_rank"),
        CheckConstraint("centums_scored >= 0", name="ck_toppers_nonnegative_centums"),
        CheckConstraint("display_order >= 0", name="ck_toppers_nonnegative_display_order"),
        Index(
            "ix_toppers_published_grade_order",
            "is_published",
            "grade_level",
            "display_order",
        ),
    )

    student_name: Mapped[str] = mapped_column(String(160), nullable=False)
    grade_level: Mapped[str] = mapped_column(String(32), nullable=False)
    academic_year: Mapped[str | None] = mapped_column(String(20))
    score: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    stream: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    subject: Mapped[str | None] = mapped_column(String(120))
    class_name: Mapped[str | None] = mapped_column(String(50), nullable=True, default=None)
    section: Mapped[str | None] = mapped_column(String(10), nullable=True, default=None)
    rank: Mapped[int | None] = mapped_column(Integer)
    achievement: Mapped[str | None] = mapped_column(Text)
    centums_scored: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    centum_subjects: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
        server_default="[]",
    )
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="toppers")


class Announcement(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "announcements"
    __table_args__ = (
        Index(
            "ix_announcements_published_at",
            "is_published",
            "published_at",
        ),
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WebsiteSetting(UUIDPrimaryKey, TimestampMixin, Base):
    __tablename__ = "website_settings"

    key: Mapped[str] = mapped_column(String(160), nullable=False, unique=True)
    value: Mapped[Any] = mapped_column(JSON, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_public: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )


class Alumni(UUIDPrimaryKey, TimestampMixin, Base):
    """Higher Secondary alumni profiles with photo and biographical info."""
    __tablename__ = "alumni"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_alumni_display_order"),
        Index(
            "ix_alumni_published_order",
            "is_published",
            "display_order",
        ),
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    batch_year: Mapped[str] = mapped_column(String(20), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="alumni")


class Sport(UUIDPrimaryKey, TimestampMixin, Base):
    """Higher Secondary sports categories with photo and description."""
    __tablename__ = "sports"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_sports_display_order"),
        Index(
            "ix_sports_display_order",
            "display_order",
        ),
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="sports")


class SportsAchievementPhoto(UUIDPrimaryKey, TimestampMixin, Base):
    """Higher Secondary sports achievement photos collection."""
    __tablename__ = "sports_achievement_photos"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_achievement_display_order"),
        Index("ix_sports_achievement_display_order", "display_order"),
    )

    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="sports_achievements")


class AcademicInformation(UUIDPrimaryKey, TimestampMixin, Base):
    """Higher Secondary academic information with PDF files."""
    __tablename__ = "academic_information"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_academic_info_display_order"),
        Index("ix_academic_info_display_order", "display_order"),
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="academic_information")


class Club(UUIDPrimaryKey, TimestampMixin, Base):
    """Higher Secondary clubs with photo and description."""
    __tablename__ = "clubs"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_clubs_display_order"),
        Index("ix_clubs_display_order", "display_order"),
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="clubs")
    photos: Mapped[list["ClubPhoto"]] = relationship(
        back_populates="club",
        cascade="all, delete-orphan",
        order_by="ClubPhoto.display_order",
    )


class ClubPhoto(UUIDPrimaryKey, TimestampMixin, Base):
    """Gallery photos belonging to a Higher Secondary club."""

    __tablename__ = "club_photos"
    __table_args__ = (
        UniqueConstraint("club_id", "display_order", name="uq_club_photos_club_order"),
        CheckConstraint("display_order >= 0", name="nonnegative_club_photo_display_order"),
        Index("ix_club_photos_club_id", "club_id"),
        Index("ix_club_photos_media_id", "media_id"),
    )

    club_id: Mapped[UUID] = mapped_column(
        ForeignKey("clubs.id", ondelete="CASCADE"),
        nullable=False,
    )
    media_id: Mapped[UUID] = mapped_column(
        ForeignKey("media.id", ondelete="RESTRICT"),
        nullable=False,
    )
    alt_text: Mapped[str | None] = mapped_column(String(500))
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    club: Mapped[Club] = relationship(back_populates="photos")
    media: Mapped["Media"] = relationship(back_populates="club_photos")


class ExtracurricularActivity(UUIDPrimaryKey, TimestampMixin, Base):
    """Admin-managed Extracurricular Activity scoped to Nursery or Primary."""

    __tablename__ = "extracurricular_activities"
    __table_args__ = (
        CheckConstraint(
            "page_scope IN ('nursery', 'primary')",
            name="ck_extracurricular_activities_valid_page_scope",
        ),
        CheckConstraint(
            "display_order >= 0",
            name="ck_extracurricular_activities_nonnegative_order",
        ),
        Index(
            "ix_extracurricular_activities_scope_active_order",
            "page_scope",
            "is_active",
            "display_order",
        ),
        Index(
            "ix_extracurricular_activities_cover_media_id",
            "cover_media_id",
        ),
    )

    page_scope: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    cover_media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
        nullable=True,
    )
    cover_media: Mapped["Media | None"] = relationship(
        back_populates="extracurricular_activity_covers",
    )
    photos: Mapped[list["ExtracurricularActivityPhoto"]] = relationship(
        back_populates="activity",
        cascade="all, delete-orphan",
        order_by="ExtracurricularActivityPhoto.display_order",
    )


class ExtracurricularActivityPhoto(UUIDPrimaryKey, TimestampMixin, Base):
    """Gallery photos belonging to one Nursery or Primary extracurricular activity."""

    __tablename__ = "extracurricular_activity_photos"
    __table_args__ = (
        UniqueConstraint(
            "activity_id",
            "display_order",
            name="uq_extracurricular_activity_photos_order",
        ),
        CheckConstraint(
            "display_order >= 0",
            name="ck_extracurricular_activity_photos_nonnegative_order",
        ),
        Index("ix_extracurricular_activity_photos_activity_id", "activity_id"),
        Index("ix_extracurricular_activity_photos_media_id", "media_id"),
    )

    activity_id: Mapped[UUID] = mapped_column(
        ForeignKey("extracurricular_activities.id", ondelete="CASCADE"),
        nullable=False,
    )
    media_id: Mapped[UUID] = mapped_column(
        ForeignKey("media.id", ondelete="RESTRICT"),
        nullable=False,
    )
    alt_text: Mapped[str | None] = mapped_column(String(500), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    activity: Mapped[ExtracurricularActivity] = relationship(back_populates="photos")
    media: Mapped["Media"] = relationship(
        back_populates="extracurricular_activity_photos",
    )


class HomeGalleryItem(UUIDPrimaryKey, TimestampMixin, Base):
    """Home Page dynamic image gallery items with photo, title, and description."""
    __tablename__ = "home_gallery_items"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="nonnegative_home_gallery_display_order"),
        Index("ix_home_gallery_items_display_order", "display_order"),
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
    )
    media: Mapped["Media | None"] = relationship(back_populates="home_gallery_items")


class SchoolLandDonor(UUIDPrimaryKey, TimestampMixin, Base):
    """Group of Schools land donors with photo, details, and admin-controlled display order."""

    __tablename__ = "school_land_donors"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="ck_school_land_donors_nonnegative_order"),
        Index("ix_school_land_donors_active_order", "is_active", "display_order"),
        Index("ix_school_land_donors_media_id", "media_id"),
    )

    donor_name: Mapped[str] = mapped_column(String(200), nullable=False)
    donor_details: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
        nullable=True,
    )
    media: Mapped["Media | None"] = relationship(back_populates="school_land_donors")


class SocietyMember(UUIDPrimaryKey, TimestampMixin, Base):
    """Home Page society members with photograph, full name, and admin-controlled order."""

    __tablename__ = "society_members"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="ck_society_members_nonnegative_order"),
        Index("ix_society_members_active_order", "is_active", "display_order"),
        Index("ix_society_members_media_id", "media_id"),
    )

    member_name: Mapped[str] = mapped_column(String(200), nullable=False)
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
        nullable=True,
    )
    media: Mapped["Media | None"] = relationship(back_populates="society_members")


class SchoolMember(UUIDPrimaryKey, TimestampMixin, Base):
    """Home Page members with combined name and qualification details."""

    __tablename__ = "school_members"
    __table_args__ = (
        CheckConstraint("display_order >= 0", name="ck_school_members_nonnegative_order"),
        Index("ix_school_members_active_order", "is_active", "display_order"),
    )

    member_details: Mapped[str] = mapped_column(String(500), nullable=False)
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )


class Teacher(UUIDPrimaryKey, TimestampMixin, Base):
    """Faculty / teacher directory entries scoped to a school section."""

    __tablename__ = "teachers"
    __table_args__ = (
        CheckConstraint(
            "school_section IN ('nursery', 'primary', 'higher-secondary')",
            name="ck_teachers_valid_school_section",
        ),
        CheckConstraint("display_order >= 0", name="ck_teachers_nonnegative_order"),
        Index(
            "ix_teachers_section_active_order",
            "school_section",
            "is_active",
            "display_order",
        ),
        Index("ix_teachers_media_id", "media_id"),
    )

    school_section: Mapped[str] = mapped_column(String(32), nullable=False)
    teacher_name: Mapped[str] = mapped_column(String(200), nullable=False)
    qualification: Mapped[str] = mapped_column(String(300), nullable=False)
    display_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    media_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("media.id", ondelete="SET NULL"),
        nullable=True,
    )
    media: Mapped["Media | None"] = relationship(back_populates="teachers")


class SchoolSectionStatistics(UUIDPrimaryKey, TimestampMixin, Base):
    """Admin-managed statistics counts per school section."""

    __tablename__ = "school_section_statistics"
    __table_args__ = (
        CheckConstraint(
            "school_section IN ('nursery', 'primary', 'higher-secondary')",
            name="ck_school_stats_valid_section",
        ),
        CheckConstraint(
            "total_students >= 0",
            name="ck_school_stats_nonnegative_students",
        ),
        CheckConstraint(
            "total_teachers >= 0",
            name="ck_school_stats_nonnegative_teachers",
        ),
        CheckConstraint(
            "total_classes >= 0",
            name="ck_school_stats_nonnegative_classes",
        ),
    )

    school_section: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    total_students: Mapped[int] = mapped_column(Integer, nullable=False)
    total_teachers: Mapped[int] = mapped_column(Integer, nullable=False)
    total_classes: Mapped[int] = mapped_column(Integer, nullable=False)

