import { useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import type { SchoolPageConfig } from "../schoolPageData";
import type { PhotoMetadata } from "../data/photoService";
import { Hero } from "./Hero";
import { useKeyedGallery, GALLERY_KEYS, CALENDAR_KEYS } from "../hooks/useKeyedGallery";
import { usePublicContentItems } from "../hooks/usePublicContentItems";
import { usePublicAboutSection } from "../hooks/usePublicAboutSection";
import { usePublicPrincipal } from "../hooks/usePublicPrincipal";
import { usePublicCourseGroups } from "../hooks/usePublicCourseGroups";
import { ContentItemCards } from "./ContentItemCards";
import { Icon } from "./Icon";
import { NurseryCalendarDownloadBlock } from "./NurseryCalendarDownloadBlock";
import { CoursesOfferedSection } from "./CoursesOfferedSection";
import { AlumniSection } from "./AlumniSection";
import { SportsCarousel } from "./SportsCarousel";
import { SportsAchievementsGallery } from "./SportsAchievementsGallery";
import { AcademicInformationSection } from "./AcademicInformationSection";
import { ClubsGallery } from "./ClubsGallery";
import { ExtracurricularActivitiesSection } from "./ExtracurricularActivitiesSection";
import { AchieversSection } from "./AchieversSection";
import { SchoolOverallToppersSection } from "./SchoolOverallToppersSection";
import { TeachersDirectorySection } from "./TeachersDirectorySection";
import { SchoolStatisticsSection } from "./SchoolStatisticsSection";
import { SchoolInformationSection } from "./SchoolInformationSection";

type SchoolPageProps = {
  page: SchoolPageConfig;
};

// Map section IDs to content item page_slug and section_key
function getContentItemMapping(
  sectionId: string,
): { page_slug: string; section_key: string } | null {
  const mapping: Record<string, { page_slug: string; section_key: string }> = {
    "nursery-classes": { page_slug: "nursery", section_key: "classes" },
    "nursery-learning": { page_slug: "nursery", section_key: "learning" },
    "primary-classes": { page_slug: "primary", section_key: "classes" },
    "primary-learning": { page_slug: "primary", section_key: "learning" },
  };
  return mapping[sectionId] || null;
}

/** One school-page gallery from SQLite, in the shape GalleryDisplay expects. */
function useSchoolGallery(configKey: string, enabled: boolean) {
  const gallery = useKeyedGallery(configKey, { mode: "public", enabled });
  return {
    photos: gallery.photos.map((photo) => ({
      id: photo.configId,
      filename: photo.filename,
      alt: photo.alt,
      updatedAt: photo.updatedAt,
      imageUrl: photo.imageUrl,
    })),
    description: gallery.description,
  };
}

/** Latest academic calendar PDF for one school, from SQLite (newest upload wins). */
function useSchoolCalendar(configKey: string, enabled: boolean) {
  const { photos } = useKeyedGallery(configKey, { mode: "public", enabled });
  const latest = photos.length > 0 ? photos[photos.length - 1] : null;
  if (!latest) return null;
  // Same fields the download blocks already read; dataUrl holds the Cloudinary URL.
  return {
    filename: latest.filename,
    dataUrl: latest.imageUrl,
    uploadedAt: latest.updatedAt,
  };
}

export function SchoolPage({ page }: SchoolPageProps) {
  const shouldReduceMotion = useReducedMotion();

  // School-page galleries are served from SQLite via the public API (not browser storage).
  const isNursery = page.title === "Nursery" || page.title === "Nursery and Primary";
  const isPrimary = page.title === "Primary";
  const isHigher = page.title === "Higher Secondary";
  const nurseryClasses = useSchoolGallery(GALLERY_KEYS.nurseryClasses, isNursery);
  const nurseryLearning = useSchoolGallery(GALLERY_KEYS.nurseryLearning, isNursery);
  const primaryClasses = useSchoolGallery(GALLERY_KEYS.primaryClasses, isPrimary);
  const primaryLearning = useSchoolGallery(GALLERY_KEYS.primaryLearning, isPrimary);
  const higherClasses = useSchoolGallery(GALLERY_KEYS.higherSecondaryClasses, isHigher);
  const higherExtracurricular = useSchoolGallery(GALLERY_KEYS.higherSecondaryExtracurricular, isHigher);

  // Gallery data by section (keyed by section.id)
  const galleryDataMap: Record<string, any> = {
    "nursery-classes": nurseryClasses,
    "nursery-learning": nurseryLearning,
    "primary-classes": primaryClasses,
    "primary-learning": primaryLearning,
    "higher-classes": higherClasses,
    "higher-extracurricular": higherExtracurricular,
  };

  const isPrimaryPage = page.title === "Primary";
  const isNurseryPage = page.title === "Nursery" || page.title === "Nursery and Primary";
  const isHigherSecondaryPage = page.title === "Higher Secondary";

  // About sections from SQLite & Cloudinary
  const { section: primaryAboutSection } = usePublicAboutSection("primary", isPrimaryPage);
  const { section: nurseryAboutSection } = usePublicAboutSection("nursery", isNurseryPage);
  const { section: higherAboutSection } = usePublicAboutSection("higher-secondary", isHigherSecondaryPage);

  // Principals from SQLite content_records & Cloudinary
  const { principal: primaryPrincipalData } = usePublicPrincipal("primary", isPrimaryPage);
  const { principal: nurseryPrincipalData } = usePublicPrincipal("nursery", isNurseryPage);
  const { principal: higherSecondaryPrincipalData } = usePublicPrincipal("higherSecondary", isHigherSecondaryPage);

  const primaryAcademicCalendarData = useSchoolCalendar(CALENDAR_KEYS.primary, isPrimaryPage);
  const nurseryAcademicCalendarData = useSchoolCalendar(CALENDAR_KEYS.nursery, isNurseryPage);
  const { groups: courseGroupsData } = usePublicCourseGroups(isHigherSecondaryPage);

  return (
    <main
      id="main-content"
      className="min-h-screen bg-school-cream text-school-navy"
    >
      <Hero
        pageHero={page.hero}
        pageTitle={page.title}
        heroPhotoKey={
          isNurseryPage
            ? "schoolPageHeroes.nursery"
            : isPrimaryPage
              ? "schoolPageHeroes.primary"
              : "schoolPageHeroes.higherSecondary"
        }
      />
      <div className="mx-auto max-w-7xl space-y-6 px-3 py-8 sm:space-y-8 sm:px-6 sm:py-12 lg:px-16 lg:py-16">
        {page.sections.map((section, index) => {
          const contentItemMapping = getContentItemMapping(section.id);
          const galleryData = galleryDataMap[section.id] ?? null;
          return (
            <SectionWithContentItems
              key={section.id}
              section={section}
              index={index}
              page={page}
              primaryAboutData={primaryAboutSection}
              nurseryAboutData={nurseryAboutSection}
              higherSecondaryAboutData={higherAboutSection}
              primaryPrincipalData={primaryPrincipalData}
              nurseryPrincipalData={nurseryPrincipalData}
              higherSecondaryPrincipalData={higherSecondaryPrincipalData}
              primaryAcademicCalendar={primaryAcademicCalendarData}
              nurseryAcademicCalendar={nurseryAcademicCalendarData}
              courseGroups={courseGroupsData}
              galleryData={galleryData}
              shouldReduceMotion={shouldReduceMotion}
              contentItemMapping={contentItemMapping}
            />
          );
        })}
        <SchoolStatisticsSection
          schoolSection={
            isNurseryPage
              ? "nursery"
              : isPrimaryPage
                ? "primary"
                : "higher-secondary"
          }
          pageTitle={page.title}
          sectionId={
            isNurseryPage
              ? "nursery-statistics"
              : isPrimaryPage
                ? "primary-statistics"
                : "higher-statistics"
          }
          sectionIndex={page.sections.length}
          shouldReduceMotion={shouldReduceMotion}
        />
        {(isNurseryPage || isHigherSecondaryPage) && (
          <SchoolInformationSection
            schoolSection={isNurseryPage ? "nursery" : "higher-secondary"}
            pageTitle={page.title}
            sectionId={
              isNurseryPage
                ? "nursery-school-information"
                : "higher-school-information"
            }
            sectionIndex={page.sections.length + 1}
            shouldReduceMotion={shouldReduceMotion}
          />
        )}
      </div>
    </main>
  );
}

// ─── Section with Content Items ──────────────────────────────────────────────

interface SectionWithContentItemsProps {
  section: SchoolPageSection;
  index: number;
  page: SchoolPageConfig;
  primaryAboutData: unknown;
  nurseryAboutData: unknown;
  higherSecondaryAboutData: unknown;
  primaryPrincipalData: unknown;
  nurseryPrincipalData: unknown;
  higherSecondaryPrincipalData: unknown;
  primaryAcademicCalendar: unknown;
  nurseryAcademicCalendar: unknown;
  courseGroups: import('../data/photoService').CourseGroup[] | null;
  galleryData: unknown;
  shouldReduceMotion: boolean | null;
  contentItemMapping: { page_slug: string; section_key: string } | null;
}

interface SchoolPageSection {
  id: string;
  title: string;
  description: string;
  subsections?: string[];
}

function SectionWithContentItems({
  section,
  index,
  page,
  primaryAboutData,
  nurseryAboutData,
  higherSecondaryAboutData,
  primaryPrincipalData,
  nurseryPrincipalData,
  higherSecondaryPrincipalData,
  primaryAcademicCalendar,
  nurseryAcademicCalendar,
  courseGroups,
  galleryData,
  shouldReduceMotion,
  contentItemMapping,
}: SectionWithContentItemsProps) {
  const { items, loading } = usePublicContentItems(
    contentItemMapping
      ? {
          pageName: contentItemMapping.page_slug,
          sectionKey: contentItemMapping.section_key,
        }
      : undefined,
  );

  return (
    <motion.section
      key={section.id}
      id={section.id}
      initial={shouldReduceMotion || false ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: 0.5,
        delay: shouldReduceMotion || false ? 0 : 0.1,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`!scroll-mt-24 sm:!scroll-mt-28 lg:!scroll-mt-44 min-w-0 max-w-full rounded-2xl border border-school-navy/8 p-4 shadow-[0_10px_35px_rgba(11,23,54,0.04)] sm:rounded-3xl sm:p-10 ${
        index % 2 === 0 ? "bg-white" : "bg-school-cream-alt"
      }`}
    >
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
        {page.title}
      </p>
      <h2 className="mt-2 font-serif text-2xl font-bold text-school-navy break-words sm:text-3xl">
        {section.title}
      </h2>

      {section.id === "primary-about" && primaryAboutData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((primaryAboutData as any).media?.imageUrl || (primaryAboutData as any).media?.image_url || (primaryAboutData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(primaryAboutData as any).media?.imageUrl || (primaryAboutData as any).media?.image_url || (primaryAboutData as any).photo?.dataUrl}
                alt={(primaryAboutData as any).media?.alt_text || (primaryAboutData as any).media?.altText || "Primary About"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          {(primaryAboutData as any).description && (
            <p className="min-w-0 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
              {(primaryAboutData as any).description}
            </p>
          )}
        </div>
      ) : section.id === "nursery-about" && nurseryAboutData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((nurseryAboutData as any).media?.imageUrl || (nurseryAboutData as any).media?.image_url || (nurseryAboutData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(nurseryAboutData as any).media?.imageUrl || (nurseryAboutData as any).media?.image_url || (nurseryAboutData as any).photo?.dataUrl}
                alt={(nurseryAboutData as any).media?.alt_text || (nurseryAboutData as any).media?.altText || "About"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          {(nurseryAboutData as any).description && (
            <p className="min-w-0 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
              {(nurseryAboutData as any).description}
            </p>
          )}
        </div>
      ) : section.id === "primary-principal" && primaryPrincipalData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((primaryPrincipalData as any).imageUrl || (primaryPrincipalData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(primaryPrincipalData as any).imageUrl || (primaryPrincipalData as any).photo?.dataUrl}
                alt={(primaryPrincipalData as any).name || "Primary Principal"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            {(primaryPrincipalData as any).name && (
              <h3 className="font-serif text-xl font-bold text-school-navy break-words sm:text-2xl">
                {(primaryPrincipalData as any).name}
              </h3>
            )}
            {(primaryPrincipalData as any).message && (
              <p className="mt-3 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
                {(primaryPrincipalData as any).message}
              </p>
            )}
          </div>
        </div>
      ) : section.id === "nursery-principal" && nurseryPrincipalData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((nurseryPrincipalData as any).imageUrl || (nurseryPrincipalData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(nurseryPrincipalData as any).imageUrl || (nurseryPrincipalData as any).photo?.dataUrl}
                alt={(nurseryPrincipalData as any).name || "Principal"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            {(nurseryPrincipalData as any).name && (
              <h3 className="font-serif text-xl font-bold text-school-navy break-words sm:text-2xl">
                {(nurseryPrincipalData as any).name}
              </h3>
            )}
            {(nurseryPrincipalData as any).message && (
              <p className="mt-3 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
                {(nurseryPrincipalData as any).message}
              </p>
            )}
          </div>
        </div>
      ) : section.id === "higher-principal" && higherSecondaryPrincipalData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((higherSecondaryPrincipalData as any).imageUrl || (higherSecondaryPrincipalData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(higherSecondaryPrincipalData as any).imageUrl || (higherSecondaryPrincipalData as any).photo?.dataUrl}
                alt={(higherSecondaryPrincipalData as any).name || "Higher Secondary Principal"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            {(higherSecondaryPrincipalData as any).name && (
              <h3 className="font-serif text-xl font-bold text-school-navy break-words sm:text-2xl">
                {(higherSecondaryPrincipalData as any).name}
              </h3>
            )}
            {(higherSecondaryPrincipalData as any).message && (
              <p className="mt-3 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
                {(higherSecondaryPrincipalData as any).message}
              </p>
            )}
          </div>
        </div>
      ) : section.id === "higher-about" && higherSecondaryAboutData ? (
        <div className="mt-6 grid items-center gap-6 lg:grid-cols-2">
          {((higherSecondaryAboutData as any).media?.imageUrl || (higherSecondaryAboutData as any).media?.image_url || (higherSecondaryAboutData as any).photo?.dataUrl) && (
            <div className="flex max-h-[28rem] min-h-48 w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl border border-school-navy/8 bg-school-cream-alt">
              <img
                src={(higherSecondaryAboutData as any).media?.imageUrl || (higherSecondaryAboutData as any).media?.image_url || (higherSecondaryAboutData as any).photo?.dataUrl}
                alt={(higherSecondaryAboutData as any).media?.alt_text || (higherSecondaryAboutData as any).media?.altText || "Higher Secondary About"}
                className="max-h-[28rem] w-full object-contain"
              />
            </div>
          )}
          {(higherSecondaryAboutData as any).description && (
            <p className="min-w-0 whitespace-pre-line text-sm font-bold leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
              {(higherSecondaryAboutData as any).description}
            </p>
          )}
        </div>
      ) : section.id === "primary-calendar" ? (
        primaryAcademicCalendar ? (
          <div className="mt-6">
            <a
              href={(primaryAcademicCalendar as any).dataUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-school-gold px-5 py-3 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover sm:w-auto sm:px-6"
            >
              <Icon name="arrow" className="h-4 w-4 shrink-0" />
              Download Academic Calendar
            </a>
          </div>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-school-muted">Academic Calendar is not available yet.</p>
        )
      ) : section.id === "nursery-calendar" ? (
        nurseryAcademicCalendar ? (
          <NurseryCalendarDownloadBlock calendar={nurseryAcademicCalendar as any} />
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-school-muted">Academic Calendar is not available yet.</p>
        )
      ) : section.id === "nursery-extracurricular" ? (
        <ExtracurricularActivitiesSection
          pageScope="nursery"
          pageLabel="Nursery and Primary"
        />
      ) : section.id === "primary-extracurricular" ? (
        <ExtracurricularActivitiesSection
          pageScope="primary"
          pageLabel="Primary"
        />
      ) : section.id === "nursery-toppers" ? (
        <SchoolOverallToppersSection gradeLevel="nursery" />
      ) : section.id === "primary-toppers" ? (
        <SchoolOverallToppersSection gradeLevel="primary" />
      ) : section.id === "nursery-teachers" ? (
        <TeachersDirectorySection schoolSection="nursery" />
      ) : section.id === "primary-teachers" ? (
        <TeachersDirectorySection schoolSection="primary" />
      ) : section.id === "higher-teachers" ? (
        <TeachersDirectorySection schoolSection="higher-secondary" />
      ) : section.id === "higher-courses" ? (
        <CoursesOfferedSection groups={courseGroups ?? []} />
      ) : section.id === "higher-alumni" ? (
        <AlumniSection />
      ) : section.id === "higher-sports" ? (
        <SportsCarousel />
      ) : section.id === "higher-sports-achievements" ? (
        <SportsAchievementsGallery />
      ) : section.id === "higher-academic-information" ? (
        <AcademicInformationSection />
      ) : section.id === "higher-clubs" ? (
        <ClubsGallery />
      ) : section.id === "higher-achievers" ? (
        <div className="mt-6">
          <div
            data-testid="achievers-motivation-intro"
            className="mb-8 rounded-2xl border border-school-navy/10 bg-white/85 px-5 py-6 text-center shadow-[0_6px_24px_rgba(11,23,54,0.04)] sm:mb-10 sm:px-8 sm:py-8"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3.5 h-0.5 w-12 rounded-full bg-school-gold"
            />
            <h3 className="mx-auto max-w-3xl font-serif text-lg font-bold tracking-wide text-school-navy sm:text-xl lg:text-2xl">
              YOUR HARD WORK WRITES YOUR SUCCESS STORY.
            </h3>
            <p className="mx-auto mt-2.5 max-w-2xl text-sm font-medium leading-relaxed text-school-muted sm:mt-3 sm:text-base">
              Every effort matters. Every challenge makes you stronger. Every achievement begins with a dream.
            </p>
          </div>
          <div className="space-y-10 sm:space-y-16">
            <div>
              <h3 className="font-serif text-xl sm:text-2xl font-bold text-school-navy mb-6 sm:mb-8 text-center">SSLC / Class 10 Achievers</h3>
              <AchieversSection gradeLevel="10" />
            </div>
            <div className="border-t border-school-navy/10 pt-10 sm:pt-16">
              <h3 className="font-serif text-xl sm:text-2xl font-bold text-school-navy mb-6 sm:mb-8 text-center">Higher Secondary / Class 12 Achievers</h3>
              <AchieversSection gradeLevel="12" />
            </div>
          </div>
        </div>
      ) : contentItemMapping && (items.length > 0 || loading) ? (
        <div className="mt-6">
          <ContentItemCards items={items} loading={loading} />
        </div>
      ) : section.description ? (
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-school-muted sm:text-base">
          {section.description}
        </p>
      ) : null}

      {section.subsections && (
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {section.subsections.map((subsection: string, subIndex: number) => (
            <motion.article
              key={subsection}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{
                duration: 0.45,
                delay: shouldReduceMotion ? 0 : 0.65 + subIndex * 0.1,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={shouldReduceMotion ? undefined : { y: -4 }}
              className="rounded-2xl border border-school-navy/8 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <h3 className="font-serif text-lg font-bold text-school-navy">
                {subsection}
              </h3>
              {section.description && (
                <p className="mt-2 text-sm leading-relaxed text-school-muted">
                  {section.description}
                </p>
              )}
            </motion.article>
          ))}
        </div>
      )}

      {/* ── Gallery Display (for all remaining gallery sections) ── */}
      {(section.id === "nursery-classes" ||
        section.id === "nursery-learning" ||
        section.id === "primary-classes" ||
        section.id === "primary-learning" ||
        section.id === "higher-classes" ||
        section.id === "higher-extracurricular") &&
        galleryData != null &&
        (galleryData as any).photos.length > 0 && (
          <GalleryDisplay
            photos={(galleryData as any).photos}
            description={(galleryData as any).description}
            shouldReduceMotion={!!shouldReduceMotion}
            fullScreen={(galleryData as any).fullScreen}
          />
        )}
    </motion.section>
  );
}

// ─── Gallery Display (reusable for all gallery sections) ────────────────────

interface GalleryDisplayProps {
  photos: PhotoMetadata[];
  description: string;
  shouldReduceMotion: boolean;
  fullScreen?: boolean;
}

function GalleryDisplay({
  photos,
  description,
  shouldReduceMotion,
  fullScreen = false,
}: GalleryDisplayProps) {
  // Carousel state
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1); // 1 = forward, -1 = backward

  // Lightbox state (tracks which photo to show in fullscreen — always the active slide)
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const total = photos.length;

  const goToNext = () => {
    setDirection(1);
    setActiveIndex((prev) => (prev + 1) % total);
  };

  const goToPrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => (prev - 1 + total) % total);
  };

  const goToDot = (index: number) => {
    setDirection(index > activeIndex ? 1 : -1);
    setActiveIndex(index);
  };

  const openLightbox = () => setLightboxOpen(true);
  const closeLightbox = () => setLightboxOpen(false);

  // Lightbox also navigates the carousel
  const lightboxNext = () => goToNext();
  const lightboxPrev = () => goToPrev();

  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? "60%" : "-60%",
      opacity: 0,
    }),
    center: { x: "0%", opacity: 1 },
    exit: (dir: number) => ({
      x: dir > 0 ? "-60%" : "60%",
      opacity: 0,
    }),
  };

  const currentPhoto = photos[activeIndex];

  return (
    <div className="mt-8">

      {/* ── Carousel container ── */}
      <div className="relative mx-auto w-full max-w-2xl select-none">

        {/* Fixed-height image stage */}
        <div className="relative h-72 sm:h-96 overflow-hidden rounded-2xl border border-school-navy/8 bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep shadow-md">

          {/* Animated slide */}
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={activeIndex}
              custom={direction}
              variants={shouldReduceMotion ? undefined : slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.38, ease: [0.32, 0, 0.67, 0] }}
              className="absolute inset-0 flex items-center justify-center"
            >
              {currentPhoto?.imageUrl ? (
                <img
                  src={currentPhoto.imageUrl}
                  alt={currentPhoto.alt || `Classes photo ${activeIndex + 1}`}
                  className="h-full w-full object-contain"
                  draggable={false}
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-white/40">
                  <Icon name="image" className="h-12 w-12" />
                  <span className="text-xs font-semibold uppercase tracking-widest">No image</span>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* ── Left arrow ── */}
          {total > 1 && (
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Previous image"
              className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-black/55 text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-school-navy/85 active:scale-95"
            >
              <Icon name="arrow" className="h-4 w-4 rotate-180" />
            </button>
          )}

          {/* ── Right arrow ── */}
          {total > 1 && (
            <button
              type="button"
              onClick={goToNext}
              aria-label="Next image"
              className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-black/55 text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-school-navy/85 active:scale-95"
            >
              <Icon name="arrow" className="h-4 w-4" />
            </button>
          )}

          {/* ── Image counter badge (top-right) ── */}
          {total > 1 && (
            <span className="absolute right-3 top-3 rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
              {activeIndex + 1} / {total}
            </span>
          )}
        </div>

        {/* ── Bottom controls row: dots + fullscreen ── */}
        <div className="mt-3 flex items-center justify-between gap-3 px-1">

          {/* Pagination dots */}
          {total > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {photos.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goToDot(i)}
                  aria-label={`Go to image ${i + 1}`}
                  aria-current={i === activeIndex ? "true" : undefined}
                  className="flex h-8 w-8 items-center justify-center rounded-full"
                >
                  <span
                    className={`rounded-full transition-all duration-300 ${
                      i === activeIndex
                        ? "h-2.5 w-2.5 bg-school-gold"
                        : "h-2 w-2 bg-school-navy/25 hover:bg-school-navy/50"
                    }`}
                  />
                </button>
              ))}
            </div>
          ) : (
            <span /> /* spacer so fullscreen stays right-aligned with 1 photo */
          )}

          {/* Fullscreen button */}
          {fullScreen && (
            <button
              type="button"
              onClick={openLightbox}
              className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy shadow-sm transition-colors hover:bg-school-cream"
            >
              <Icon name="image" className="h-3.5 w-3.5 text-school-gold" />
              View Fullscreen
            </button>
          )}
        </div>
      </div>

      {/* Gallery description */}
      {description.trim() && (
        <p className="mt-5 text-sm leading-relaxed text-school-muted">
          {description}
        </p>
      )}

      {/* ── Fullscreen Lightbox ── */}
      <AnimatePresence>
        {lightboxOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-sm"
            onClick={closeLightbox}
          >
            {/* Close */}
            <button
              type="button"
              className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              onClick={closeLightbox}
              aria-label="Close fullscreen"
            >
              <Icon name="x" className="h-5 w-5" />
            </button>

            {/* Prev */}
            {total > 1 && (
              <button
                type="button"
                className="absolute left-4 top-1/2 z-10 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                onClick={(e) => { e.stopPropagation(); lightboxPrev(); }}
                aria-label="Previous photo"
              >
                <Icon name="arrow" className="h-5 w-5 rotate-180" />
              </button>
            )}

            {/* Fullscreen image — always shows the active carousel slide */}
            <AnimatePresence mode="wait" custom={direction}>
              <motion.img
                key={activeIndex}
                custom={direction}
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                src={photos[activeIndex]?.imageUrl ?? ""}
                alt={photos[activeIndex]?.alt || `Classes photo ${activeIndex + 1}`}
                className="max-h-[88vh] max-w-[88vw] rounded-xl object-contain shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />
            </AnimatePresence>

            {/* Next */}
            {total > 1 && (
              <button
                type="button"
                className="absolute right-4 top-1/2 z-10 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                onClick={(e) => { e.stopPropagation(); lightboxNext(); }}
                aria-label="Next photo"
              >
                <Icon name="arrow" className="h-5 w-5" />
              </button>
            )}

            {/* Dot indicators inside lightbox */}
            {total > 1 && (
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2">
                {photos.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); goToDot(i); }}
                    aria-label={`Go to image ${i + 1}`}
                    className={`rounded-full transition-all duration-300 ${
                      i === activeIndex
                        ? "h-2.5 w-2.5 bg-school-gold"
                        : "h-2 w-2 bg-white/40 hover:bg-white/70"
                    }`}
                  />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
