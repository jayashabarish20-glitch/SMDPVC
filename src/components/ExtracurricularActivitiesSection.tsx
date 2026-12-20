import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { MediaImage } from "./MediaImage";
import {
  fetchPublicActivities,
  fetchPublicActivity,
  type ActivityPhoto,
  type ExtracurricularActivity,
  type ExtracurricularPageScope,
} from "../services/extracurricularApi";

interface ExtracurricularActivitiesSectionProps {
  pageScope: ExtracurricularPageScope;
  pageLabel: string;
}

interface ActivityPhotoLightboxProps {
  photos: ActivityPhoto[];
  currentIndex: number;
  activityName: string;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
}

function ActivityPhotoLightbox({
  photos,
  currentIndex,
  activityName,
  onClose,
  onChangeIndex,
}: ActivityPhotoLightboxProps) {
  const current = photos[currentIndex];
  const canNavigate = photos.length > 1;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowLeft" && canNavigate) {
        onChangeIndex((currentIndex - 1 + photos.length) % photos.length);
      } else if (event.key === "ArrowRight" && canNavigate) {
        onChangeIndex((currentIndex + 1) % photos.length);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [canNavigate, currentIndex, onChangeIndex, onClose, photos.length]);

  if (!current) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-school-deep/95 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={`${activityName} gallery photo ${currentIndex + 1} of ${photos.length}`}
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-5xl flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex w-full items-center justify-between text-white">
          <div className="min-w-0">
            <p className="truncate font-serif text-base font-bold sm:text-lg">
              {activityName}
            </p>
            <p className="text-xs text-white/70">
              Photo {currentIndex + 1} of {photos.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo viewer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40">
          <MediaImage
            src={current.imageUrl}
            alt={current.altText || `${activityName} photo ${currentIndex + 1}`}
            className="max-h-[72vh] w-auto max-w-full object-contain"
          />

          {canNavigate && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChangeIndex((currentIndex - 1 + photos.length) % photos.length)
                }
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-school-navy/80 text-white shadow-lg transition hover:bg-school-navy"
              >
                <span aria-hidden="true" className="text-lg font-bold">
                  &lsaquo;
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeIndex((currentIndex + 1) % photos.length)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-school-navy/80 text-white shadow-lg transition hover:bg-school-navy"
              >
                <span aria-hidden="true" className="text-lg font-bold">
                  &rsaquo;
                </span>
              </button>
            </>
          )}
        </div>

        {current.altText && (
          <p className="mt-3 max-w-3xl text-center text-sm text-white/85">
            {current.altText}
          </p>
        )}
      </div>
    </div>
  );
}

export function ExtracurricularActivitiesSection({
  pageScope,
  pageLabel,
}: ExtracurricularActivitiesSectionProps) {
  const [activities, setActivities] = useState<ExtracurricularActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [selectedActivityDetail, setSelectedActivityDetail] =
    useState<ExtracurricularActivity | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const listRequestSeq = useRef(0);
  const detailRequestSeq = useRef(0);

  const loadActivities = useCallback(async () => {
    const seq = ++listRequestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicActivities(pageScope);
      if (seq === listRequestSeq.current) {
        setActivities(data);
      }
    } catch (err) {
      if (seq === listRequestSeq.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load extracurricular activities at this moment."
        );
        setActivities([]);
      }
    } finally {
      if (seq === listRequestSeq.current) {
        setLoading(false);
      }
    }
  }, [pageScope]);

  useEffect(() => {
    detailRequestSeq.current += 1;
    setSelectedActivityId(null);
    setSelectedActivityDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    setLightboxIndex(null);
    void loadActivities();
  }, [loadActivities]);

  const handleOpenActivity = useCallback(
    async (activity: ExtracurricularActivity) => {
      const seq = ++detailRequestSeq.current;
      setSelectedActivityId(activity.id);
      setSelectedActivityDetail(activity);
      setDetailLoading(true);
      setDetailError(null);
      setLightboxIndex(null);

      try {
        const fresh = await fetchPublicActivity(pageScope, activity.id);
        if (seq === detailRequestSeq.current) {
          setSelectedActivityDetail(fresh);
        }
      } catch (err) {
        if (seq !== detailRequestSeq.current) {
          return;
        }
        const status =
          err && typeof err === "object" && "status" in err
            ? (err as { status?: unknown }).status
            : undefined;
        if (status === 404) {
          setSelectedActivityId(null);
          setSelectedActivityDetail(null);
          void loadActivities();
        } else {
          setDetailError(
            err instanceof Error
              ? err.message
              : "Failed to load this activity's gallery."
          );
        }
      } finally {
        if (seq === detailRequestSeq.current) {
          setDetailLoading(false);
        }
      }
    },
    [loadActivities, pageScope]
  );

  const handleBackToActivities = () => {
    detailRequestSeq.current += 1;
    setSelectedActivityId(null);
    setSelectedActivityDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    setLightboxIndex(null);
    void loadActivities();
  };

  if (loading && activities.length === 0) {
    return (
      <div
        className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
        aria-busy="true"
        aria-label="Loading extracurricular activities"
      >
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="animate-pulse overflow-hidden rounded-2xl border border-school-navy/10 bg-white p-4 shadow-sm"
          >
            <div className="aspect-[4/3] w-full rounded-xl bg-school-cream-alt" />
            <div className="mt-4 h-5 w-2/3 rounded bg-school-cream-alt" />
            <div className="mt-2 h-4 w-full rounded bg-school-cream-alt" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="mt-8 rounded-2xl border border-red-200 bg-red-50/70 p-6 text-sm text-red-900">
        <p className="font-semibold">Unable to load extracurricular activities</p>
        <p className="mt-1 text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => void loadActivities()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-school-navy-light"
        >
          Retry
        </button>
      </div>
    );
  }

  if (selectedActivityId) {
    const activeActivity =
      selectedActivityDetail ??
      activities.find((item) => item.id === selectedActivityId) ??
      null;

    if (!activeActivity) {
      return null;
    }

    const photos = activeActivity.photos ?? [];
    const activeCoverUrl = activeActivity.coverImageUrl || null;

    return (
      <div className="mt-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackToActivities}
            className="inline-flex items-center gap-2 rounded-full border border-school-navy/15 bg-white px-4 py-2 text-sm font-semibold text-school-navy shadow-sm transition hover:border-school-gold hover:bg-school-cream"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Back to Activities</span>
          </button>

          {detailLoading && (
            <span className="text-xs font-medium text-school-muted">
              Refreshing activity gallery...
            </span>
          )}
        </div>

        {detailError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {detailError}
          </div>
        )}

        <div className="overflow-hidden rounded-3xl border border-school-navy/10 bg-white shadow-sm">
          <div
            className={
              activeCoverUrl
                ? "grid gap-6 md:grid-cols-[minmax(0,320px)_1fr] md:items-stretch"
                : "block"
            }
          >
            {activeCoverUrl && (
              <div className="relative aspect-[4/3] w-full bg-school-cream-alt md:aspect-auto md:min-h-[220px]">
                <MediaImage
                  src={activeCoverUrl}
                  alt={activeActivity.coverAltText || activeActivity.name}
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="flex flex-col justify-center p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-school-gold">
                {pageLabel} Extracurricular Activity
              </p>
              <h3 className="mt-2 font-serif text-2xl font-bold text-school-navy sm:text-3xl">
                {activeActivity.name}
              </h3>

              {activeActivity.description && (
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-school-muted sm:text-base">
                  {activeActivity.description}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3 text-xs font-semibold text-school-navy/80">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-school-cream-alt px-3 py-1">
                  <Icon name="image" className="h-3.5 w-3.5 text-school-gold" />
                  {photos.length === 0
                    ? "No gallery photos yet"
                    : photos.length === 1
                    ? "1 Gallery Photo"
                    : `${photos.length} Gallery Photos`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {photos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-school-navy/15 bg-white/80 p-10 text-center">
            <Icon name="image" className="mx-auto h-9 w-9 text-school-muted-light" />
            <p className="mt-3 font-medium text-school-navy">
              No gallery photos have been uploaded for this activity yet.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setLightboxIndex(index)}
                className="group overflow-hidden rounded-2xl border border-school-navy/10 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-school-gold/60 hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-school-cream-alt">
                  <MediaImage
                    src={photo.imageUrl}
                    alt={photo.altText || `${activeActivity.name} photo ${index + 1}`}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>
                {photo.altText && (
                  <div className="px-4 py-3">
                    <p className="line-clamp-2 text-xs font-medium text-school-muted">
                      {photo.altText}
                    </p>
                  </div>
                )}
              </button>
            ))}
          </div>
        )}

        {lightboxIndex !== null && (
          <ActivityPhotoLightbox
            photos={photos}
            currentIndex={lightboxIndex}
            activityName={activeActivity.name}
            onClose={() => setLightboxIndex(null)}
            onChangeIndex={setLightboxIndex}
          />
        )}
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="mt-8 rounded-2xl border border-dashed border-school-navy/15 bg-white/80 p-10 text-center">
        <Icon name="sparkles" className="mx-auto h-10 w-10 text-school-gold" />
        <p className="mt-3 font-serif text-lg font-semibold text-school-navy">
          No extracurricular activities have been added yet.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {activities.map((activity) => {
        const thumbnailUrl =
          activity.coverImageUrl || activity.photos[0]?.imageUrl || null;
        const photoCount = activity.photos.length;

        return (
          <button
            key={activity.id}
            type="button"
            onClick={() => void handleOpenActivity(activity)}
            className="group flex h-full flex-col overflow-hidden rounded-2xl border border-school-navy/10 bg-white text-left shadow-sm transition duration-200 hover:-translate-y-1 hover:border-school-gold/60 hover:shadow-md"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-school-cream-alt">
              <MediaImage
                src={thumbnailUrl}
                alt={activity.coverAltText || activity.name}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                fallback={
                  <div className="flex h-full w-full items-center justify-center bg-school-cream-alt text-school-gold/70">
                    <Icon name="sparkles" className="h-10 w-10" />
                  </div>
                }
              />

              {photoCount > 0 && (
                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-school-navy/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                  <Icon name="image" className="h-3 w-3 text-school-gold-light" />
                  {photoCount === 1 ? "1 Photo" : `${photoCount} Photos`}
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col p-5">
              <h3 className="font-serif text-lg font-bold text-school-navy transition-colors group-hover:text-school-gold">
                {activity.name}
              </h3>

              {activity.description && (
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-school-muted">
                  {activity.description}
                </p>
              )}

              <div className="mt-auto pt-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-school-navy transition-colors group-hover:text-school-gold">
                  <span>View Activity Gallery</span>
                  <Icon
                    name="arrow"
                    className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
