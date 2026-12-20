import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  fetchPublicClub,
  fetchPublicClubs,
  type ClubItem,
  type ClubPhoto,
} from "../services/clubsApi";
import { Icon } from "./Icon";
import { MediaImage } from "./MediaImage";

export function ClubsGallery() {
  const shouldReduceMotion = useReducedMotion();
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [selectedClubDetail, setSelectedClubDetail] = useState<ClubItem | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const detailRequestSeq = useRef(0);

  const loadClubs = useCallback(async () => {
    try {
      setLoadingList(true);
      const data = await fetchPublicClubs();
      setClubs(data);
      setListError(null);
    } catch (cause) {
      setListError(
        cause instanceof Error ? cause.message : "Unable to load clubs right now.",
      );
      setClubs([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadClubs();
  }, [loadClubs]);

  const openClubDetail = useCallback(async (club: ClubItem) => {
    const requestId = ++detailRequestSeq.current;
    setSelectedClubId(club.id);
    setSelectedClubDetail(club);
    setDetailError(null);
    setLoadingDetail(true);
    setLightboxIndex(null);

    try {
      const fresh = await fetchPublicClub(club.id);
      if (detailRequestSeq.current !== requestId) return;
      setSelectedClubDetail(fresh);
      setClubs((prev) => prev.map((item) => (item.id === fresh.id ? fresh : item)));
    } catch (cause) {
      if (detailRequestSeq.current !== requestId) return;
      setDetailError(
        cause instanceof Error ? cause.message : "Unable to load this club's gallery.",
      );
      setSelectedClubDetail(null);
      setSelectedClubId(null);
      void loadClubs();
    } finally {
      if (detailRequestSeq.current === requestId) {
        setLoadingDetail(false);
      }
    }
  }, [loadClubs]);

  const handleBackToClubs = () => {
    detailRequestSeq.current += 1;
    setSelectedClubId(null);
    setSelectedClubDetail(null);
    setDetailError(null);
    setLightboxIndex(null);
  };

  if (loadingList) {
    return (
      <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="h-72 animate-pulse rounded-2xl border border-school-navy/8 bg-school-cream"
          />
        ))}
      </div>
    );
  }

  if (listError) {
    return (
      <div className="mt-6 rounded-2xl border border-school-navy/10 bg-school-cream p-8 text-center">
        <p className="text-sm text-school-muted">{listError}</p>
      </div>
    );
  }

  if (clubs.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-dashed border-school-navy/20 bg-white/80 px-6 py-14 text-center">
        <Icon name="sparkles" className="mx-auto h-10 w-10 text-school-gold/60" />
        <p className="mt-3 text-base font-medium text-school-muted">
          No clubs have been added yet.
        </p>
      </div>
    );
  }

  const activeClub =
    selectedClubDetail && selectedClubDetail.id === selectedClubId
      ? selectedClubDetail
      : clubs.find((c) => c.id === selectedClubId) ?? null;

  return (
    <div className="mt-6">
      <AnimatePresence mode="wait">
        {!activeClub ? (
          <motion.div
            key="clubs-listing"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="mb-6 max-w-2xl text-sm leading-relaxed text-school-muted sm:text-base">
              Select any club below to explore its activities and photo gallery.
            </p>

            <div
              className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
              role="list"
              aria-label="Higher Secondary clubs"
            >
              {clubs.map((club) => (
                <button
                  key={club.id}
                  type="button"
                  role="listitem"
                  onClick={() => void openClubDetail(club)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-school-navy/10 bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-school-gold/50 hover:shadow-md"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep">
                    <MediaImage
                      src={club.coverImageUrl}
                      alt={club.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      fallback={
                        <div className="flex h-full w-full items-center justify-center text-white/40">
                          <Icon name="image" className="h-10 w-10" />
                        </div>
                      }
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-school-navy/65 via-transparent to-transparent" />
                    {club.photos.length > 0 && (
                      <span className="absolute bottom-3 left-3 rounded-full border border-white/25 bg-school-navy/75 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-school-gold-light backdrop-blur-sm">
                        {club.photos.length}{" "}
                        {club.photos.length === 1 ? "Photo" : "Photos"}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div className="min-w-0">
                      <h3 className="font-serif text-xl font-bold text-school-navy break-words [overflow-wrap:anywhere]">
                        {club.name}
                      </h3>
                      {club.description.trim() && (
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-school-muted break-words [overflow-wrap:anywhere]">
                          {club.description}
                        </p>
                      )}
                    </div>

                    <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-school-gold-hover transition-colors group-hover:text-school-navy">
                      View Club Gallery
                      <Icon
                        name="arrow"
                        className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
                      />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`club-detail-${activeClub.id}`}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={handleBackToClubs}
                className="inline-flex items-center gap-2 rounded-full border border-school-navy/15 bg-school-cream px-4 py-2 text-xs font-bold text-school-navy transition-colors hover:border-school-gold sm:text-sm"
              >
                <Icon name="arrow" className="h-4 w-4 rotate-180" />
                Back to Clubs
              </button>

              <span className="rounded-full border border-school-navy/10 bg-school-cream px-4 py-1.5 text-xs font-bold text-school-navy">
                {activeClub.photos.length}{" "}
                {activeClub.photos.length === 1 ? "Gallery Photo" : "Gallery Photos"}
              </span>
            </div>

            {detailError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {detailError}
              </div>
            )}

            {/* Club Overview Banner */}
            <div className="overflow-hidden rounded-2xl border border-school-navy/10 bg-white shadow-sm">
              <div className="grid items-center lg:grid-cols-5">
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep lg:col-span-2 lg:h-full lg:aspect-auto lg:min-h-[15rem]">
                  <MediaImage
                    src={activeClub.coverImageUrl}
                    alt={activeClub.name}
                    className="h-full w-full object-cover"
                    fallback={
                      <div className="flex h-full min-h-[12rem] items-center justify-center text-white/40">
                        <Icon name="image" className="h-12 w-12" />
                      </div>
                    }
                  />
                </div>

                <div className="min-w-0 p-6 sm:p-8 lg:col-span-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-school-gold">
                    Higher Secondary Club
                  </p>
                  <h3 className="mt-1.5 font-serif text-2xl font-bold text-school-navy break-words [overflow-wrap:anywhere] sm:text-3xl">
                    {activeClub.name}
                  </h3>
                  {activeClub.description.trim() ? (
                    <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-school-muted [overflow-wrap:anywhere] sm:text-base">
                      {activeClub.description}
                    </p>
                  ) : (
                    <p className="mt-3 text-sm text-school-muted">
                      Explore photographs from {activeClub.name}.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Club Photos Gallery */}
            {loadingDetail && activeClub.photos.length === 0 ? (
              <p className="py-10 text-center text-sm text-school-muted">
                Loading club gallery…
              </p>
            ) : activeClub.photos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white/80 px-6 py-12 text-center">
                <Icon
                  name="image"
                  className="mx-auto h-10 w-10 text-school-gold/60"
                />
                <p className="mt-3 text-sm font-medium text-school-muted">
                  No gallery photos have been uploaded for {activeClub.name} yet.
                </p>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {activeClub.photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxIndex(index)}
                    className="group overflow-hidden rounded-2xl border border-school-navy/10 bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-school-gold/50 hover:shadow-md"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep">
                      <MediaImage
                        src={photo.imageUrl}
                        alt={photo.altText || `${activeClub.name} photo ${index + 1}`}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        fallback={
                          <div className="flex h-full items-center justify-center text-white/40">
                            <Icon name="image" className="h-10 w-10" />
                          </div>
                        }
                      />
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
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {activeClub &&
        lightboxIndex !== null &&
        activeClub.photos[lightboxIndex] && (
          <ClubPhotoLightbox
            clubName={activeClub.name}
            photos={activeClub.photos}
            activeIndex={lightboxIndex}
            onChangeIndex={setLightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
    </div>
  );
}

function ClubPhotoLightbox({
  clubName,
  photos,
  activeIndex,
  onChangeIndex,
  onClose,
}: {
  clubName: string;
  photos: ClubPhoto[];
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
      aria-label={`${clubName} photo viewer`}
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
          alt={current.altText || `${clubName} photo ${activeIndex + 1}`}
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
