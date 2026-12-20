import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useInfrastructureGallery } from "../hooks/useInfrastructureGallery";
import type {
  InfrastructureLaboratory,
  InfrastructurePhoto,
} from "../services/infrastructureContentApi";
import { Icon } from "./Icon";

type ActiveView = "categories" | "classes" | "laboratory";

export function Infrastructure() {
  const shouldReduceMotion = useReducedMotion();
  const { classes, laboratories, isLoading, error } =
    useInfrastructureGallery("public");

  const [view, setView] = useState<ActiveView>("categories");
  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [lightboxPhotos, setLightboxPhotos] = useState<InfrastructurePhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const selectedLab: InfrastructureLaboratory | null =
    laboratories.find((lab) => lab.id === selectedLabId) ?? null;

  useEffect(() => {
    if (selectedLabId && !laboratories.some((lab) => lab.id === selectedLabId)) {
      setSelectedLabId(null);
    }
  }, [laboratories, selectedLabId]);

  const firstLabCover =
    laboratories.find((lab) => lab.photos.length > 0)?.photos[0] ?? null;

  const openLightbox = (photos: InfrastructurePhoto[], index: number) => {
    setLightboxPhotos(photos);
    setLightboxIndex(index);
  };

  const closeLightbox = () => {
    setLightboxIndex(null);
    setLightboxPhotos([]);
  };

  return (
    <section
      id="infrastructure"
      className="scroll-mt-20 bg-white py-24 lg:py-36"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-16">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mb-14 max-w-3xl text-center"
        >
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-school-gold">
            Our Facilities
          </p>
          <h2 className="mt-3 font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl">
            World-Class Infrastructure
          </h2>
          <p className="mt-4 text-base leading-relaxed text-school-muted">
            Explore our classrooms and specialised laboratories designed to
            support engaging, hands-on learning.
          </p>
          {error && (
            <p role="status" className="mt-3 text-sm text-school-muted">
              Infrastructure details are temporarily unavailable.
            </p>
          )}
        </motion.div>

        {isLoading ? (
          <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-3xl border border-school-navy/8 bg-school-cream"
              />
            ))}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {view === "categories" && (
              <motion.div
                key="categories"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2"
              >
                {/* Classes Category Tile */}
                <CategoryCard
                  title={classes.title || "Classes"}
                  description={
                    classes.description ||
                    "Explore our classroom spaces and learning environments."
                  }
                  badge={
                    classes.photos.length > 0
                      ? `${classes.photos.length} ${classes.photos.length === 1 ? "Photo" : "Photos"}`
                      : "Classroom Spaces"
                  }
                  ctaLabel={`View ${classes.title || "Classes"}`}
                  coverUrl={classes.photos[0]?.imageUrl ?? null}
                  coverAlt={classes.photos[0]?.altText || classes.title}
                  iconName="book"
                  emptyCoverLabel="Classroom Gallery"
                  shouldReduceMotion={!!shouldReduceMotion}
                  onClick={() => setView("classes")}
                />

                {/* Laboratory Category Tile */}
                <CategoryCard
                  title="Laboratory"
                  description="Explore our specialised laboratories equipped for practical discovery and experimentation."
                  badge={`${laboratories.length} ${laboratories.length === 1 ? "Laboratory" : "Laboratories"}`}
                  ctaLabel="Explore Laboratories"
                  coverUrl={firstLabCover?.imageUrl ?? null}
                  coverAlt={firstLabCover?.altText || "School Laboratory"}
                  iconName="microscope"
                  emptyCoverLabel="Laboratory Facilities"
                  shouldReduceMotion={!!shouldReduceMotion}
                  onClick={() => setView("laboratory")}
                />
              </motion.div>
            )}

            {view === "classes" && (
              <motion.div
                key="classes"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-8"
              >
                <SectionDrillHeader
                  activeView={view}
                  classesLabel={classes.title || "Classes"}
                  onBack={() => setView("categories")}
                  onSwitchView={(next) => {
                    setView(next);
                    if (next === "classes") setSelectedLabId(null);
                  }}
                />

                <div className="rounded-3xl border border-school-navy/8 bg-school-cream p-6 shadow-[0_12px_35px_rgba(11,23,54,0.06)] sm:p-10">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-school-navy/10 pb-6">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
                        Infrastructure Category
                      </p>
                      <h3 className="mt-1.5 font-serif text-2xl font-bold text-school-navy sm:text-3xl">
                        {classes.title || "Classes"}
                      </h3>
                      {classes.description && (
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-school-muted sm:text-base">
                          {classes.description}
                        </p>
                      )}
                    </div>
                    <span className="rounded-full border border-school-navy/10 bg-white px-4 py-1.5 text-xs font-bold text-school-navy shadow-xs">
                      {classes.photos.length}{" "}
                      {classes.photos.length === 1 ? "Photo" : "Photos"}
                    </span>
                  </div>

                  <div className="mt-8">
                    <PhotoGalleryGrid
                      photos={classes.photos}
                      emptyMessage="No classroom photographs have been uploaded yet."
                      onSelectPhoto={(index) => openLightbox(classes.photos, index)}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {view === "laboratory" && (
              <motion.div
                key="laboratory"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-8"
              >
                <SectionDrillHeader
                  activeView={view}
                  classesLabel={classes.title || "Classes"}
                  onBack={() => {
                    setSelectedLabId(null);
                    setView("categories");
                  }}
                  onSwitchView={(next) => {
                    if (next === "classes") setSelectedLabId(null);
                    setView(next);
                  }}
                />

                <div className="rounded-3xl border border-school-navy/8 bg-school-cream p-6 shadow-[0_12px_35px_rgba(11,23,54,0.06)] sm:p-10">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-school-navy/10 pb-6">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
                        Infrastructure Category
                      </p>
                      <h3 className="mt-1.5 font-serif text-2xl font-bold text-school-navy sm:text-3xl">
                        Laboratories
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-school-muted sm:text-base">
                        Select a laboratory below to view its photographs.
                      </p>
                    </div>
                    <span className="rounded-full border border-school-navy/10 bg-white px-4 py-1.5 text-xs font-bold text-school-navy shadow-xs">
                      {laboratories.length}{" "}
                      {laboratories.length === 1 ? "Laboratory" : "Laboratories"}
                    </span>
                  </div>

                  {laboratories.length === 0 ? (
                    <div className="mt-8 rounded-2xl border border-dashed border-school-navy/20 bg-white/80 px-6 py-14 text-center">
                      <Icon
                        name="microscope"
                        className="mx-auto h-10 w-10 text-school-gold/60"
                      />
                      <p className="mt-3 text-sm font-medium text-school-muted">
                        No laboratories have been added yet.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div
                        className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        role="list"
                        aria-label="School laboratories"
                      >
                        {laboratories.map((lab) => {
                          const isSelected = selectedLab?.id === lab.id;
                          return (
                            <button
                              key={lab.id}
                              type="button"
                              onClick={() => setSelectedLabId(lab.id)}
                              aria-pressed={isSelected}
                              className={`group flex flex-col items-start justify-between rounded-2xl border p-5 text-left transition-all duration-200 ${
                                isSelected
                                  ? "border-school-gold bg-school-navy text-white shadow-lg ring-2 ring-school-gold/30"
                                  : "border-school-navy/10 bg-white text-school-navy shadow-xs hover:-translate-y-0.5 hover:border-school-gold/50 hover:shadow-md"
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-3">
                                <span
                                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    isSelected
                                      ? "bg-school-gold text-school-navy"
                                      : "bg-school-gold/15 text-school-gold group-hover:bg-school-gold group-hover:text-school-navy"
                                  }`}
                                >
                                  <Icon name="flask" className="h-5 w-5" />
                                </span>
                                <span
                                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                                    isSelected
                                      ? "bg-white/15 text-school-gold-light"
                                      : "bg-school-cream text-school-muted"
                                  }`}
                                >
                                  {lab.photos.length}{" "}
                                  {lab.photos.length === 1 ? "Photo" : "Photos"}
                                </span>
                              </div>
                              <h4 className="mt-4 font-serif text-lg font-bold tracking-tight break-words">
                                {lab.name}
                              </h4>
                              <span
                                className={`mt-3 inline-flex items-center gap-1.5 text-xs font-bold ${
                                  isSelected
                                    ? "text-school-gold-light"
                                    : "text-school-gold-hover group-hover:text-school-navy"
                                }`}
                              >
                                {isSelected ? "Viewing gallery" : "View photos"}
                                <Icon name="arrow" className="h-3.5 w-3.5" />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {selectedLab ? (
                        <div className="mt-8 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm sm:p-8">
                          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-school-navy/10 pb-5">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-school-gold">
                                Selected Laboratory
                              </p>
                              <h4 className="mt-1 font-serif text-2xl font-bold text-school-navy">
                                {selectedLab.name}
                              </h4>
                              {selectedLab.description && (
                                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-school-muted">
                                  {selectedLab.description}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedLabId(null)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-school-navy/15 bg-school-cream px-4 py-2 text-xs font-bold text-school-navy transition-colors hover:border-school-gold"
                            >
                              Close Selection
                            </button>
                          </div>

                          <div className="mt-6">
                            <PhotoGalleryGrid
                              photos={selectedLab.photos}
                              emptyMessage={`No photographs have been uploaded for ${selectedLab.name} yet.`}
                              onSelectPhoto={(index) =>
                                openLightbox(selectedLab.photos, index)
                              }
                            />
                          </div>
                        </div>
                      ) : (
                        <p className="mt-6 text-center text-sm text-school-muted">
                          Select any laboratory card above to view its photographs.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {lightboxIndex !== null && lightboxPhotos[lightboxIndex] && (
        <PhotoLightbox
          photos={lightboxPhotos}
          activeIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={closeLightbox}
        />
      )}
    </section>
  );
}

interface CategoryCardProps {
  title: string;
  description: string;
  badge: string;
  ctaLabel: string;
  coverUrl: string | null;
  coverAlt: string;
  iconName: "book" | "microscope";
  emptyCoverLabel: string;
  shouldReduceMotion: boolean;
  onClick: () => void;
}

function CategoryCard({
  title,
  description,
  badge,
  ctaLabel,
  coverUrl,
  coverAlt,
  iconName,
  emptyCoverLabel,
  shouldReduceMotion,
  onClick,
}: CategoryCardProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={shouldReduceMotion ? undefined : { y: -6 }}
      whileTap={{ scale: 0.99 }}
      className="group flex flex-col overflow-hidden rounded-3xl border border-school-navy/8 bg-school-cream text-left shadow-[0_12px_35px_rgba(11,23,54,0.08)] transition-shadow duration-300 hover:border-school-gold/50 hover:shadow-[0_22px_48px_rgba(11,23,54,0.14)]"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-school-navy">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={coverAlt}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_top_right,_var(--color-school-navy-light),_var(--color-school-deep)_72%)] text-school-gold"
          >
            <Icon name={iconName} className="h-10 w-10 opacity-85" />
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">
              {emptyCoverLabel}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-school-navy/85 via-school-navy/15 to-transparent" />
        <span className="absolute bottom-5 left-6 rounded-full border border-white/25 bg-school-navy/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-school-gold-light backdrop-blur-sm">
          {badge}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-6 sm:p-8">
        <div>
          <h3 className="font-serif text-2xl font-bold tracking-tight text-school-navy">
            {title}
          </h3>
          <p className="mt-2.5 text-sm leading-relaxed text-school-muted">
            {description}
          </p>
        </div>
        <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-school-gold-hover transition-colors group-hover:text-school-navy">
          {ctaLabel}
          <Icon
            name="arrow"
            className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5"
          />
        </span>
      </div>
    </motion.button>
  );
}

function SectionDrillHeader({
  activeView,
  classesLabel,
  onBack,
  onSwitchView,
}: {
  activeView: "classes" | "laboratory";
  classesLabel: string;
  onBack: () => void;
  onSwitchView: (view: "classes" | "laboratory") => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-full border border-school-navy/15 bg-school-cream px-4 py-2 text-xs font-bold text-school-navy transition-colors hover:border-school-gold sm:text-sm"
      >
        <Icon name="arrow" className="h-4 w-4 rotate-180" />
        Back to Infrastructure
      </button>

      <div className="inline-flex rounded-full border border-school-navy/10 bg-school-cream p-1">
        <button
          type="button"
          onClick={() => onSwitchView("classes")}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors sm:text-sm ${
            activeView === "classes"
              ? "bg-school-navy text-white shadow-sm"
              : "text-school-muted hover:text-school-navy"
          }`}
        >
          {classesLabel}
        </button>
        <button
          type="button"
          onClick={() => onSwitchView("laboratory")}
          className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors sm:text-sm ${
            activeView === "laboratory"
              ? "bg-school-navy text-white shadow-sm"
              : "text-school-muted hover:text-school-navy"
          }`}
        >
          Laboratory
        </button>
      </div>
    </div>
  );
}

function PhotoGalleryGrid({
  photos,
  emptyMessage,
  onSelectPhoto,
}: {
  photos: InfrastructurePhoto[];
  emptyMessage: string;
  onSelectPhoto: (index: number) => void;
}) {
  if (photos.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white/80 px-6 py-14 text-center">
        <Icon name="image" className="mx-auto h-10 w-10 text-school-gold/60" />
        <p className="mt-3 text-sm font-medium text-school-muted">
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map((photo, index) => (
        <button
          key={photo.id}
          type="button"
          onClick={() => onSelectPhoto(index)}
          className="group overflow-hidden rounded-2xl border border-school-navy/10 bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-school-gold/50 hover:shadow-md"
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep">
            {photo.imageUrl ? (
              <img
                src={photo.imageUrl}
                alt={photo.altText || `Infrastructure photo ${index + 1}`}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-white/40">
                <Icon name="image" className="h-10 w-10" />
              </div>
            )}
          </div>
          {photo.altText && (
            <div className="px-4 py-3">
              <p className="truncate text-xs font-semibold text-school-navy sm:text-sm">
                {photo.altText}
              </p>
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

function PhotoLightbox({
  photos,
  activeIndex,
  onChangeIndex,
  onClose,
}: {
  photos: InfrastructurePhoto[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}) {
  const total = photos.length;
  const current = photos[activeIndex];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight" && total > 1) {
        onChangeIndex((activeIndex + 1) % total);
      } else if (event.key === "ArrowLeft" && total > 1) {
        onChangeIndex((activeIndex - 1 + total) % total);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeIndex, onChangeIndex, onClose, total]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Infrastructure photo viewer"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close fullscreen"
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
      >
        <Icon name="x" className="h-6 w-6" />
      </button>

      <div
        className="relative flex max-h-[90vh] max-w-[92vw] flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={current.imageUrl}
          alt={current.altText || `Photo ${activeIndex + 1}`}
          className="max-h-[82vh] max-w-[88vw] rounded-xl object-contain"
        />
        {(current.altText || total > 1) && (
          <div className="mt-3 flex items-center gap-4 text-xs font-semibold text-white/85 sm:text-sm">
            {current.altText && <span>{current.altText}</span>}
            {total > 1 && (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs">
                {activeIndex + 1} / {total}
              </span>
            )}
          </div>
        )}
      </div>

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex - 1 + total) % total);
            }}
            aria-label="Previous image"
            className="absolute left-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Icon name="arrow" className="h-6 w-6 rotate-180" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex + 1) % total);
            }}
            aria-label="Next image"
            className="absolute right-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Icon name="arrow" className="h-6 w-6" />
          </button>
        </>
      )}
    </div>
  );
}
