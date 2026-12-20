import { useCallback, useEffect, useRef, useState } from "react";
import {
  addActivityPhotos,
  createActivity,
  deleteActivity,
  deleteActivityPhoto,
  fetchAdminActivities,
  reorderActivities,
  reorderActivityPhotos,
  replaceActivityPhoto,
  setActivityCover,
  updateActivity,
  updateActivityPhotoCaption,
  type ActivityPhoto,
  type ExtracurricularActivity,
  type ExtracurricularPageScope,
} from "../../services/extracurricularApi";
import { validateImageFile } from "../../utils/imageUpload";
import { useSingleFlight } from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface StagedImage {
  key: string;
  file: File;
  previewUrl: string;
  altText: string;
}

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function revokeStaged(items: StagedImage[]) {
  for (const item of items) {
    URL.revokeObjectURL(item.previewUrl);
  }
}

function revokeSingle(item: StagedImage | null) {
  if (item) {
    URL.revokeObjectURL(item.previewUrl);
  }
}

function stageFiles(
  fileList: FileList | null,
  existing: StagedImage[],
): { next: StagedImage[]; error: string | null } {
  if (!fileList || fileList.length === 0) {
    return { next: existing, error: null };
  }
  const added: StagedImage[] = [];
  for (const file of Array.from(fileList)) {
    const err = validateImageFile(file);
    if (err) {
      revokeStaged(added);
      return { next: existing, error: err.message };
    }
    added.push({
      key: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      altText: "",
    });
  }
  return { next: [...existing, ...added], error: null };
}

function stageSingleFile(
  file: File | undefined,
): { item: StagedImage | null; error: string | null } {
  if (!file) return { item: null, error: null };
  const err = validateImageFile(file);
  if (err) return { item: null, error: err.message };
  return {
    item: {
      key: `${file.name}-${file.size}-${Date.now()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      altText: "",
    },
    error: null,
  };
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export interface ExtracurricularActivitiesManagerProps {
  pageScope: ExtracurricularPageScope;
  badge: string;
  title: string;
  description: string;
  pageLabel: string;
}

export function ExtracurricularActivitiesManager({
  pageScope,
  badge,
  title,
  description,
  pageLabel,
}: ExtracurricularActivitiesManagerProps) {
  const [activities, setActivities] = useState<ExtracurricularActivity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);

  const busyLock = useSingleFlight();
  const isBusy = busyLock.isLocked;

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newDisplayOrder, setNewDisplayOrder] = useState("0");
  const [newIsActive, setNewIsActive] = useState(true);
  const [newCover, setNewCover] = useState<StagedImage | null>(null);
  const [newGalleryPhotos, setNewGalleryPhotos] = useState<StagedImage[]>([]);
  const [newGalleryCoverKey, setNewGalleryCoverKey] = useState<string | null>(null);
  const newCoverInputRef = useRef<HTMLInputElement>(null);
  const newGalleryInputRef = useRef<HTMLInputElement>(null);

  // Selected / Edit / Delete modal state
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDisplayOrder, setEditDisplayOrder] = useState("0");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editCover, setEditCover] = useState<StagedImage | null>(null);
  const [editClearCover, setEditClearCover] = useState(false);
  const editCoverInputRef = useRef<HTMLInputElement>(null);

  const [deleteDialogActivity, setDeleteDialogActivity] =
    useState<ExtracurricularActivity | null>(null);

  // Quick cover preview in Manage Photos workspace
  const [quickCoverPreview, setQuickCoverPreview] = useState<StagedImage | null>(null);
  const quickCoverInputRef = useRef<HTMLInputElement>(null);

  // Staged gallery uploads per activity
  const [stagedPhotosByActivity, setStagedPhotosByActivity] = useState<
    Record<string, StagedImage[]>
  >({});

  // Individual gallery photo replacement preview
  const [replaceTarget, setReplaceTarget] = useState<{
    activityId: string;
    photoId: string;
    staged: StagedImage;
  } | null>(null);
  const replacePhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingReplaceTargetRef = useRef<{
    activityId: string;
    photoId: string;
  } | null>(null);

  const selectedActivity =
    activities.find((a) => a.id === selectedActivityId) ?? null;

  const loadActivities = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await fetchAdminActivities(pageScope);
      setActivities(data);
      setLoadError(null);
    } catch (cause) {
      setLoadError(errorMessage(cause, "Failed to load extracurricular activities."));
    } finally {
      setIsLoading(false);
    }
  }, [pageScope]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  // Revoke object URLs on unmount
  const cleanupRef = useRef({
    newCover,
    newGalleryPhotos,
    editCover,
    quickCoverPreview,
    stagedPhotosByActivity,
    replaceTarget,
  });
  cleanupRef.current = {
    newCover,
    newGalleryPhotos,
    editCover,
    quickCoverPreview,
    stagedPhotosByActivity,
    replaceTarget,
  };
  useEffect(() => {
    return () => {
      revokeSingle(cleanupRef.current.newCover);
      revokeStaged(cleanupRef.current.newGalleryPhotos);
      revokeSingle(cleanupRef.current.editCover);
      revokeSingle(cleanupRef.current.quickCoverPreview);
      Object.values(cleanupRef.current.stagedPhotosByActivity).forEach(revokeStaged);
      revokeSingle(cleanupRef.current.replaceTarget?.staged ?? null);
    };
  }, []);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const openCreateForm = () => {
    setActionError(null);
    setNewName("");
    setNewDescription("");
    setNewDisplayOrder(String(activities.length));
    setNewIsActive(true);
    revokeSingle(newCover);
    setNewCover(null);
    revokeStaged(newGalleryPhotos);
    setNewGalleryPhotos([]);
    setNewGalleryCoverKey(null);
    setShowCreateForm(true);
  };

  const resetCreateForm = () => {
    revokeSingle(newCover);
    setNewCover(null);
    revokeStaged(newGalleryPhotos);
    setNewGalleryPhotos([]);
    setNewGalleryCoverKey(null);
    setShowCreateForm(false);
    setActionError(null);
  };

  // ── Create Activity ─────────────────────────────────────────────────────────

  const handleCreateActivity = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanedName = newName.trim();
    if (!cleanedName) {
      setActionError("Activity name is required.");
      return;
    }
    const parsedOrder = Number.parseInt(newDisplayOrder, 10);
    if (Number.isNaN(parsedOrder) || parsedOrder < 0) {
      setActionError("Display order must be 0 or greater.");
      return;
    }

    const coverIndex =
      !newCover && newGalleryCoverKey
        ? newGalleryPhotos.findIndex((item) => item.key === newGalleryCoverKey)
        : -1;

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        const created = await createActivity(pageScope, {
          name: cleanedName,
          description: newDescription,
          displayOrder: parsedOrder,
          isActive: newIsActive,
          coverFile: newCover?.file ?? null,
          coverPhotoIndex: coverIndex >= 0 ? coverIndex : null,
          galleryFiles: newGalleryPhotos.map((item) => ({
            file: item.file,
            altText: item.altText,
          })),
          onProgress: setProgressMessage,
        });

        revokeSingle(newCover);
        setNewCover(null);
        revokeStaged(newGalleryPhotos);
        setNewGalleryPhotos([]);
        setNewGalleryCoverKey(null);
        setNewName("");
        setNewDescription("");
        setShowCreateForm(false);

        await loadActivities();
        setSelectedActivityId(created.id);
        flashStatus(`Activity "${created.name}" created.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to create activity."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  // ── Edit Activity & Cover Photo ─────────────────────────────────────────────

  const startEditActivity = (activity: ExtracurricularActivity) => {
    setActionError(null);
    setSelectedActivityId(activity.id);
    setEditingActivityId(activity.id);
    setEditName(activity.name);
    setEditDescription(activity.description);
    setEditDisplayOrder(String(activity.displayOrder));
    setEditIsActive(activity.isActive);
    revokeSingle(editCover);
    setEditCover(null);
    setEditClearCover(false);
    revokeSingle(quickCoverPreview);
    setQuickCoverPreview(null);
  };

  const cancelEditActivity = () => {
    setEditingActivityId(null);
    revokeSingle(editCover);
    setEditCover(null);
    setEditClearCover(false);
  };

  const handleSaveEditActivity = async (activityId: string) => {
    const cleanedName = editName.trim();
    if (!cleanedName) {
      setActionError("Activity name cannot be empty.");
      return;
    }
    const parsedOrder = Number.parseInt(editDisplayOrder, 10);
    if (Number.isNaN(parsedOrder) || parsedOrder < 0) {
      setActionError("Display order must be 0 or greater.");
      return;
    }

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        const updated = await updateActivity(pageScope, activityId, {
          name: cleanedName,
          description: editDescription,
          displayOrder: parsedOrder,
          isActive: editIsActive,
          coverFile: editCover?.file,
          coverAltText: cleanedName,
          clearCover: !editCover && editClearCover,
          onProgress: setProgressMessage,
        });
        revokeSingle(editCover);
        setEditCover(null);
        setEditClearCover(false);
        setEditingActivityId(null);
        await loadActivities();
        flashStatus(`Activity "${updated.name}" updated.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update activity."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleToggleActive = async (activity: ExtracurricularActivity) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        const updated = await updateActivity(pageScope, activity.id, {
          isActive: !activity.isActive,
        });
        await loadActivities();
        flashStatus(
          updated.isActive
            ? `"${updated.name}" is now active and visible on ${pageLabel}.`
            : `"${updated.name}" deactivated and hidden from ${pageLabel}.`,
        );
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to change activity visibility."));
      }
    });
  };

  const handleSaveQuickCover = async (activity: ExtracurricularActivity) => {
    if (!quickCoverPreview) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await setActivityCover(pageScope, activity.id, {
          coverFile: quickCoverPreview.file,
          altText: activity.name,
          onProgress: setProgressMessage,
        });
        revokeSingle(quickCoverPreview);
        setQuickCoverPreview(null);
        await loadActivities();
        flashStatus(`Cover photo updated for "${activity.name}".`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update cover photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleSetGalleryPhotoAsCover = async (
    activity: ExtracurricularActivity,
    photo: ActivityPhoto,
  ) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await setActivityCover(pageScope, activity.id, {
          coverMediaId: photo.mediaId,
          onProgress: setProgressMessage,
        });
        revokeSingle(quickCoverPreview);
        setQuickCoverPreview(null);
        await loadActivities();
        flashStatus(`Cover photo set for "${activity.name}".`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to set cover photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleClearCover = async (activity: ExtracurricularActivity) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await setActivityCover(pageScope, activity.id, {
          coverMediaId: null,
          onProgress: setProgressMessage,
        });
        revokeSingle(quickCoverPreview);
        setQuickCoverPreview(null);
        await loadActivities();
        flashStatus(`Cover photo removed for "${activity.name}".`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to remove cover photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  // ── Delete & Reorder Activities ─────────────────────────────────────────────

  const handleConfirmDeleteActivity = async () => {
    const target = deleteDialogActivity;
    if (!target) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      setDeleteDialogActivity(null);
      try {
        setProgressMessage(`Deleting "${target.name}"…`);
        await deleteActivity(pageScope, target.id);
        const queued = stagedPhotosByActivity[target.id];
        if (queued) {
          revokeStaged(queued);
          setStagedPhotosByActivity((prev) => {
            const copy = { ...prev };
            delete copy[target.id];
            return copy;
          });
        }
        if (selectedActivityId === target.id) {
          setSelectedActivityId(null);
          setEditingActivityId(null);
        }
        if (replaceTarget?.activityId === target.id) {
          revokeSingle(replaceTarget.staged);
          setReplaceTarget(null);
        }
        await loadActivities();
        flashStatus(`Activity "${target.name}" deleted.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete activity."));
        await loadActivities();
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleMoveActivity = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= activities.length) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      const reordered = [...activities];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, moved);
      try {
        const updated = await reorderActivities(
          pageScope,
          reordered.map((a) => a.id),
        );
        setActivities(updated);
        flashStatus("Activity display order updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder activities."));
        await loadActivities();
      }
    });
  };

  // ── Gallery Photo Operations ────────────────────────────────────────────────

  const handleUploadActivityPhotos = async (
    activity: ExtracurricularActivity,
  ) => {
    const staged = stagedPhotosByActivity[activity.id] ?? [];
    if (staged.length === 0) return;

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await addActivityPhotos(
          pageScope,
          activity.id,
          activity.name,
          staged.map((item) => ({ file: item.file, altText: item.altText })),
          setProgressMessage,
        );
        revokeStaged(staged);
        setStagedPhotosByActivity((prev) => ({ ...prev, [activity.id]: [] }));
        await loadActivities();
        flashStatus(`Photo(s) added to "${activity.name}".`);
      } catch (cause) {
        setActionError(
          errorMessage(cause, `Failed to upload photos for ${activity.name}.`),
        );
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleTriggerPhotoReplace = (activityId: string, photoId: string) => {
    if (busyLock.inFlightRef.current) return;
    pendingReplaceTargetRef.current = { activityId, photoId };
    replacePhotoInputRef.current?.click();
  };

  const handleReplaceFileSelected = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    const target = pendingReplaceTargetRef.current;
    if (replacePhotoInputRef.current) replacePhotoInputRef.current.value = "";
    pendingReplaceTargetRef.current = null;
    if (!file || !target) return;

    const { item, error: valErr } = stageSingleFile(file);
    if (valErr || !item) {
      setActionError(valErr || "Invalid image file.");
      return;
    }

    setActionError(null);
    if (replaceTarget) revokeSingle(replaceTarget.staged);
    setReplaceTarget({
      activityId: target.activityId,
      photoId: target.photoId,
      staged: item,
    });
  };

  const handleConfirmPhotoReplace = async (
    activity: ExtracurricularActivity,
    photo: ActivityPhoto,
  ) => {
    if (
      !replaceTarget ||
      replaceTarget.activityId !== activity.id ||
      replaceTarget.photoId !== photo.id
    ) {
      return;
    }
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await replaceActivityPhoto(
          pageScope,
          activity.id,
          photo.id,
          replaceTarget.staged.file,
          photo.altText || activity.name,
          setProgressMessage,
        );
        revokeSingle(replaceTarget.staged);
        setReplaceTarget(null);
        await loadActivities();
        flashStatus("Gallery photo replaced.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to replace gallery photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleEditPhotoCaption = async (
    activityId: string,
    photoId: string,
    altText: string,
  ) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await updateActivityPhotoCaption(pageScope, activityId, photoId, altText);
        await loadActivities();
        flashStatus("Photo caption updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update photo caption."));
      }
    });
  };

  const handleDeletePhoto = async (activityId: string, photoId: string) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        setProgressMessage("Deleting gallery photo…");
        await deleteActivityPhoto(pageScope, activityId, photoId);
        if (replaceTarget?.photoId === photoId) {
          revokeSingle(replaceTarget.staged);
          setReplaceTarget(null);
        }
        await loadActivities();
        flashStatus("Gallery photo deleted.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete gallery photo."));
        await loadActivities();
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleReorderPhotos = async (
    activityId: string,
    orderedIds: string[],
  ) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await reorderActivityPhotos(pageScope, activityId, orderedIds);
        await loadActivities();
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder gallery photos."));
        await loadActivities();
      }
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader badge={badge} title={title} description={description} />

      {/* Shared hidden replace-gallery-photo input */}
      <input
        ref={replacePhotoInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        disabled={isBusy}
        onChange={handleReplaceFileSelected}
        className="hidden"
        aria-label="Select replacement activity photo"
      />

      {/* Feedback banners */}
      {(actionError || loadError) && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError ?? loadError}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700"
        >
          ✓ {statusMessage}
        </div>
      )}

      {progressMessage && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-school-gold/40 bg-school-gold/10 px-4 py-3 text-sm font-semibold text-school-navy"
        >
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-school-navy/25 border-t-school-navy" />
          <span>{progressMessage}</span>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteDialogActivity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-activity-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-xl">
            <h3
              id="delete-activity-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Delete Activity?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Are you sure you want to delete{" "}
              <strong className="text-school-navy">
                {deleteDialogActivity.name}
              </strong>
              ? This activity and its{" "}
              {deleteDialogActivity.photos.length} gallery photo
              {deleteDialogActivity.photos.length === 1 ? "" : "s"} will be
              permanently removed and will no longer appear publicly on the{" "}
              {pageLabel} page.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setDeleteDialogActivity(null)}
                className="rounded-lg border border-school-navy/20 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleConfirmDeleteActivity()}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Action Bar & Create Form */}
      {!showCreateForm ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            disabled={isBusy}
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-5 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
          >
            <Icon name="plus" className="h-4 w-4" />
            Add Activity
          </button>

          {activities.length > 0 && (
            <span className="text-xs font-semibold text-school-muted">
              {activities.length}{" "}
              {activities.length === 1 ? "Activity" : "Activities"} Configured
            </span>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleCreateActivity}
          className="space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-school-navy/10 pb-4">
            <div>
              <h3 className="font-serif text-xl font-bold text-school-navy">
                Create New {pageLabel} Activity
              </h3>
              <p className="mt-1 text-xs text-school-muted">
                Add an extracurricular activity with optional cover photo, gallery photos, display order, and visibility status.
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={resetCreateForm}
              className="rounded-lg border border-school-navy/15 px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor={`new-activity-name-${pageScope}`}
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Activity Name *
              </label>
              <input
                id={`new-activity-name-${pageScope}`}
                type="text"
                value={newName}
                disabled={isBusy}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Annual Sports Day"
                className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor={`new-activity-order-${pageScope}`}
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Display Order
              </label>
              <input
                id={`new-activity-order-${pageScope}`}
                type="number"
                min={0}
                value={newDisplayOrder}
                disabled={isBusy}
                onChange={(e) => setNewDisplayOrder(e.target.value)}
                className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`new-activity-desc-${pageScope}`}
              className="mb-1.5 block text-xs font-semibold text-school-navy"
            >
              Description (optional)
            </label>
            <textarea
              id={`new-activity-desc-${pageScope}`}
              rows={3}
              value={newDescription}
              disabled={isBusy}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Describe the activity, highlights, or student participation."
              className="w-full resize-y rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={newIsActive}
              disabled={isBusy}
              onChange={(e) => setNewIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-school-navy/25 text-school-gold focus:ring-school-gold"
            />
            <span className="text-xs font-semibold text-school-navy">
              Active (publish immediately on the {pageLabel} page)
            </span>
          </label>

          {/* Optional Cover Photo Picker + Preview */}
          <div className="space-y-3 rounded-xl border border-school-navy/10 bg-school-cream p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                  Activity Cover Photo (Optional)
                </p>
                <p className="mt-0.5 text-xs text-school-muted">
                  Upload a cover photo or select one from the gallery photos below.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => newCoverInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="image" className="h-4 w-4" />
                {newCover ? "Change Cover Photo" : "Upload Cover Photo"}
              </button>
            </div>

            <input
              ref={newCoverInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              disabled={isBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (newCoverInputRef.current) newCoverInputRef.current.value = "";
                const { item, error: err } = stageSingleFile(file);
                if (err) {
                  setActionError(err);
                  return;
                }
                if (!item) return;
                setActionError(null);
                revokeSingle(newCover);
                setNewCover(item);
                setNewGalleryCoverKey(null);
              }}
              className="hidden"
              aria-label="Select activity cover photo"
            />

            {newCover && (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-school-gold/40 bg-white p-3">
                <div className="h-24 w-36 shrink-0 overflow-hidden rounded-lg bg-school-navy/10">
                  <img
                    src={newCover.previewUrl}
                    alt="Cover photo preview"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-school-gold">
                    Cover Preview
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-school-navy">
                    {newCover.file.name}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    revokeSingle(newCover);
                    setNewCover(null);
                  }}
                  className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          {/* Multiple Gallery Photos Picker + Preview Tray */}
          <div className="space-y-3 rounded-xl border border-school-navy/10 bg-school-cream p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                  Activity Gallery Photos (Multiple Allowed)
                </p>
                <p className="mt-0.5 text-xs text-school-muted">
                  Select multiple photos to preview before saving. You can also mark any photo as the cover.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => newGalleryInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-school-navy/20 bg-white px-4 py-2 text-xs font-semibold text-school-navy transition-colors hover:border-school-gold disabled:opacity-50"
              >
                <Icon name="plus" className="h-4 w-4 text-school-gold" />
                Select Gallery Photos
              </button>
            </div>

            <input
              ref={newGalleryInputRef}
              type="file"
              multiple
              accept={ACCEPTED_TYPES}
              disabled={isBusy}
              onChange={(e) => {
                const { next, error: stageErr } = stageFiles(
                  e.target.files,
                  newGalleryPhotos,
                );
                if (newGalleryInputRef.current)
                  newGalleryInputRef.current.value = "";
                if (stageErr) {
                  setActionError(stageErr);
                  return;
                }
                setActionError(null);
                setNewGalleryPhotos(next);
              }}
              className="hidden"
              aria-label="Select gallery photos for new activity"
            />

            {newGalleryPhotos.length > 0 && (
              <StagedPhotosTray
                staged={newGalleryPhotos}
                isBusy={isBusy}
                selectedCoverKey={!newCover ? newGalleryCoverKey : null}
                onSelectAsCover={
                  !newCover
                    ? (key) =>
                        setNewGalleryCoverKey((curr) =>
                          curr === key ? null : key,
                        )
                    : undefined
                }
                onUpdateCaption={(key, altText) =>
                  setNewGalleryPhotos((prev) =>
                    prev.map((item) =>
                      item.key === key ? { ...item, altText } : item,
                    ),
                  )
                }
                onRemove={(key) => {
                  if (newGalleryCoverKey === key) setNewGalleryCoverKey(null);
                  setNewGalleryPhotos((prev) => {
                    const target = prev.find((item) => item.key === key);
                    if (target) revokeSingle(target);
                    return prev.filter((item) => item.key !== key);
                  });
                }}
                onClear={() => {
                  revokeStaged(newGalleryPhotos);
                  setNewGalleryPhotos([]);
                  setNewGalleryCoverKey(null);
                }}
              />
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={resetCreateForm}
              className="rounded-lg border border-school-navy/15 px-5 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-6 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
            >
              {isBusy && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
              )}
              {isBusy ? "Saving Activity…" : "Save Activity"}
            </button>
          </div>
        </form>
      )}

      {/* Activity Listing */}
      {isLoading && activities.length === 0 ? (
        <p className="py-12 text-center text-sm text-school-muted">
          Loading {pageLabel} extracurricular activities…
        </p>
      ) : activities.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-school-navy/15 bg-white px-6 py-14 text-center">
          <Icon
            name="image"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/50"
          />
          <p className="font-serif text-lg font-bold text-school-navy">
            No extracurricular activities created yet
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Activity&rdquo; above to create your first {pageLabel} extracurricular activity.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-school-navy/10 bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-xl font-bold text-school-navy">
                All {pageLabel} Activities ({activities.length})
              </h3>
              <p className="text-xs text-school-muted">
                Reorder with arrows, toggle visibility, or select Edit / Manage Photos.
              </p>
            </div>

            <div className="space-y-3">
              {activities.map((activity, idx) => {
                const isSelected = selectedActivityId === activity.id;
                const thumbnailUrl =
                  activity.coverImageUrl ?? activity.photos[0]?.imageUrl ?? null;

                return (
                  <div
                    key={activity.id}
                    className={`rounded-xl border p-4 transition-all ${
                      isSelected
                        ? "border-school-gold bg-school-cream shadow-sm"
                        : "border-school-navy/10 bg-white hover:border-school-gold/40"
                    }`}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                      {/* Thumbnail */}
                      <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-school-navy/10 bg-gradient-to-br from-school-navy/10 to-school-navy/5">
                        {thumbnailUrl ? (
                          <img
                            src={thumbnailUrl}
                            alt={activity.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-school-muted">
                            <Icon name="image" className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-serif text-lg font-bold text-school-navy break-words">
                            {activity.name}
                          </h4>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              activity.isActive
                                ? "bg-green-100 text-green-800"
                                : "bg-school-navy/10 text-school-muted"
                            }`}
                          >
                            {activity.isActive ? "Active" : "Inactive"}
                          </span>
                          <span className="rounded-full bg-school-navy/5 px-2.5 py-0.5 text-[11px] font-bold text-school-navy">
                            Order #{activity.displayOrder}
                          </span>
                          <span className="rounded-full bg-school-gold/15 px-2.5 py-0.5 text-[11px] font-bold text-school-navy">
                            {activity.photos.length}{" "}
                            {activity.photos.length === 1 ? "Photo" : "Photos"}
                          </span>
                        </div>
                        {activity.description ? (
                          <p className="mt-1 line-clamp-2 text-sm text-school-muted">
                            {activity.description}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-school-muted-light">
                            No description provided
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2">
                        {activities.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy || idx === 0}
                              onClick={() => void handleMoveActivity(idx, -1)}
                              aria-label={`Move ${activity.name} up`}
                              title="Move up"
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || idx === activities.length - 1}
                              onClick={() => void handleMoveActivity(idx, 1)}
                              aria-label={`Move ${activity.name} down`}
                              title="Move down"
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-40"
                            >
                              ↓
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(activity)}
                          className="rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                        >
                          {activity.isActive ? "Deactivate" : "Activate"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => startEditActivity(activity)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                        >
                          <Icon name="pencil" className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setActionError(null);
                            setEditingActivityId(null);
                            revokeSingle(quickCoverPreview);
                            setQuickCoverPreview(null);
                            setSelectedActivityId(
                              isSelected && editingActivityId !== activity.id
                                ? null
                                : activity.id,
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            isSelected && editingActivityId !== activity.id
                              ? "bg-school-navy text-white"
                              : "bg-school-gold text-school-navy hover:bg-school-gold-hover"
                          }`}
                        >
                          <Icon name="image" className="h-3.5 w-3.5" />
                          {isSelected && editingActivityId !== activity.id
                            ? "Managing"
                            : "Manage Photos"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteDialogActivity(activity)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Activity Workspace */}
          {selectedActivity && (
            <div className="space-y-6 rounded-2xl border border-school-gold/40 bg-white p-6 sm:p-8 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-school-navy/10 pb-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-school-gold">
                      Selected Activity Workspace
                    </p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        selectedActivity.isActive
                          ? "bg-green-100 text-green-800"
                          : "bg-school-navy/10 text-school-muted"
                      }`}
                    >
                      {selectedActivity.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <h3 className="mt-1 font-serif text-2xl font-bold text-school-navy break-words">
                    {selectedActivity.name}
                  </h3>
                  {selectedActivity.description && (
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-school-muted">
                      {selectedActivity.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {editingActivityId !== selectedActivity.id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEditActivity(selectedActivity)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/15 px-3.5 py-2 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                    >
                      <Icon name="pencil" className="h-3.5 w-3.5" />
                      Edit Activity
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSelectedActivityId(null);
                      cancelEditActivity();
                      revokeSingle(quickCoverPreview);
                      setQuickCoverPreview(null);
                    }}
                    className="rounded-lg border border-school-navy/15 px-3.5 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                  >
                    Close Workspace
                  </button>
                </div>
              </div>

              {/* Edit Form */}
              {editingActivityId === selectedActivity.id ? (
                <div className="space-y-4 rounded-xl border border-school-gold/40 bg-school-cream p-5">
                  <h4 className="font-serif text-lg font-bold text-school-navy">
                    Edit Activity Details &amp; Cover Photo
                  </h4>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`edit-activity-name-${selectedActivity.id}`}
                        className="mb-1 block text-xs font-semibold text-school-navy"
                      >
                        Activity Name *
                      </label>
                      <input
                        id={`edit-activity-name-${selectedActivity.id}`}
                        type="text"
                        value={editName}
                        disabled={isBusy}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-activity-order-${selectedActivity.id}`}
                        className="mb-1 block text-xs font-semibold text-school-navy"
                      >
                        Display Order
                      </label>
                      <input
                        id={`edit-activity-order-${selectedActivity.id}`}
                        type="number"
                        min={0}
                        value={editDisplayOrder}
                        disabled={isBusy}
                        onChange={(e) => setEditDisplayOrder(e.target.value)}
                        className="w-full rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`edit-activity-desc-${selectedActivity.id}`}
                      className="mb-1 block text-xs font-semibold text-school-navy"
                    >
                      Description
                    </label>
                    <textarea
                      id={`edit-activity-desc-${selectedActivity.id}`}
                      rows={3}
                      value={editDescription}
                      disabled={isBusy}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full resize-y rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={editIsActive}
                      disabled={isBusy}
                      onChange={(e) => setEditIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-school-navy/25 text-school-gold focus:ring-school-gold"
                    />
                    <span className="text-xs font-semibold text-school-navy">
                      Active (visible on public {pageLabel} page)
                    </span>
                  </label>

                  {/* Cover replacement/clear inside edit form */}
                  <div className="space-y-3 rounded-xl border border-school-navy/10 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-school-navy">
                        Cover Photo (Optional)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => editCoverInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-school-gold px-3.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
                        >
                          <Icon name="upload" className="h-3.5 w-3.5" />
                          {editCover ? "Choose Different Cover" : "Replace Cover Photo"}
                        </button>
                        {(selectedActivity.coverImageUrl || editCover) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              revokeSingle(editCover);
                              setEditCover(null);
                              setEditClearCover(true);
                            }}
                            className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            Remove Cover
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      ref={editCoverInputRef}
                      type="file"
                      accept={ACCEPTED_TYPES}
                      disabled={isBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (editCoverInputRef.current)
                          editCoverInputRef.current.value = "";
                        const { item, error: err } = stageSingleFile(file);
                        if (err) {
                          setActionError(err);
                          return;
                        }
                        if (!item) return;
                        setActionError(null);
                        revokeSingle(editCover);
                        setEditCover(item);
                        setEditClearCover(false);
                      }}
                      className="hidden"
                      aria-label="Replace activity cover photo"
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold text-school-muted">
                          {editClearCover
                            ? "Cover will be cleared on save"
                            : "Current Cover Photo"}
                        </p>
                        <div className="aspect-[16/10] overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream">
                          {!editClearCover && selectedActivity.coverImageUrl ? (
                            <img
                              src={selectedActivity.coverImageUrl}
                              alt={selectedActivity.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-school-muted">
                              <Icon name="image" className="h-8 w-8" />
                            </div>
                          )}
                        </div>
                      </div>

                      {editCover && (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <p className="text-[11px] font-semibold text-school-gold">
                              New Cover Preview (unsaved)
                            </p>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                revokeSingle(editCover);
                                setEditCover(null);
                              }}
                              className="text-[11px] font-semibold text-red-600 hover:text-red-700"
                            >
                              Undo
                            </button>
                          </div>
                          <div className="aspect-[16/10] overflow-hidden rounded-lg border-2 border-school-gold bg-school-cream">
                            <img
                              src={editCover.previewUrl}
                              alt="Replacement cover preview"
                              className="h-full w-full object-cover"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveEditActivity(selectedActivity.id)}
                      className="inline-flex items-center gap-2 rounded-lg bg-school-navy px-5 py-2 text-xs font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                    >
                      <Icon name="save" className="h-3.5 w-3.5" />
                      {isBusy ? "Saving…" : "Save Changes"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={cancelEditActivity}
                      className="rounded-lg border border-school-navy/20 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Cover Photo Management Card */
                <div className="rounded-xl border border-school-navy/10 bg-school-cream p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                        Activity Cover Photo
                      </p>
                      <p className="text-xs text-school-muted">
                        Upload a cover photo or click &ldquo;Set as Cover&rdquo; on any gallery photo below.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => quickCoverInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/20 bg-white px-3.5 py-2 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                      >
                        <Icon name="upload" className="h-3.5 w-3.5" />
                        {selectedActivity.coverImageUrl
                          ? "Replace Cover Photo"
                          : "Upload Cover Photo"}
                      </button>
                      {selectedActivity.coverMediaId && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleClearCover(selectedActivity)}
                          className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          Remove Cover
                        </button>
                      )}
                    </div>
                  </div>

                  <input
                    ref={quickCoverInputRef}
                    type="file"
                    accept={ACCEPTED_TYPES}
                    disabled={isBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (quickCoverInputRef.current)
                        quickCoverInputRef.current.value = "";
                      const { item, error: err } = stageSingleFile(file);
                      if (err) {
                        setActionError(err);
                        return;
                      }
                      if (!item) return;
                      setActionError(null);
                      revokeSingle(quickCoverPreview);
                      setQuickCoverPreview(item);
                    }}
                    className="hidden"
                    aria-label="Upload replacement cover photo"
                  />

                  <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="overflow-hidden rounded-lg border border-school-navy/10 bg-white">
                      <div className="aspect-[16/10] bg-school-navy/10">
                        {selectedActivity.coverImageUrl ? (
                          <img
                            src={selectedActivity.coverImageUrl}
                            alt={selectedActivity.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center gap-1 text-school-muted">
                            <Icon name="image" className="h-7 w-7" />
                            <span className="text-[11px]">No cover set</span>
                          </div>
                        )}
                      </div>
                      <p className="truncate px-3 py-1.5 text-[11px] font-semibold text-school-muted">
                        {selectedActivity.coverFilename ||
                          (selectedActivity.photos[0]
                            ? "Falls back to first gallery photo publicly"
                            : "Optional cover photo")}
                      </p>
                    </div>

                    {quickCoverPreview && (
                      <div className="rounded-lg border-2 border-school-gold bg-white p-2.5">
                        <div className="aspect-[16/10] overflow-hidden rounded bg-school-navy/10">
                          <img
                            src={quickCoverPreview.previewUrl}
                            alt="New cover preview"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <p className="mt-1.5 truncate text-[11px] font-semibold text-school-navy">
                          Preview: {quickCoverPreview.file.name}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveQuickCover(selectedActivity)}
                            className="flex-1 rounded bg-school-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                          >
                            Save Cover
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              revokeSingle(quickCoverPreview);
                              setQuickCoverPreview(null);
                            }}
                            className="rounded border border-school-navy/20 px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Activity Gallery Photos Management */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-xl font-bold text-school-navy">
                      Activity Gallery Photos ({selectedActivity.photos.length})
                    </h4>
                    <p className="mt-0.5 text-xs text-school-muted">
                      Select multiple photos to preview before uploading. Drag cards or use arrows to reorder.
                    </p>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-xs font-semibold text-school-navy transition-colors hover:bg-school-gold-hover">
                    <Icon name="plus" className="h-4 w-4" />
                    Add Gallery Photos
                    <input
                      type="file"
                      multiple
                      accept={ACCEPTED_TYPES}
                      disabled={isBusy}
                      onChange={(e) => {
                        const existing =
                          stagedPhotosByActivity[selectedActivity.id] ?? [];
                        const { next, error: stageErr } = stageFiles(
                          e.target.files,
                          existing,
                        );
                        e.target.value = "";
                        if (stageErr) {
                          setActionError(stageErr);
                          return;
                        }
                        setActionError(null);
                        setStagedPhotosByActivity((prev) => ({
                          ...prev,
                          [selectedActivity.id]: next,
                        }));
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {(stagedPhotosByActivity[selectedActivity.id]?.length ?? 0) > 0 && (
                  <StagedPhotosTray
                    staged={stagedPhotosByActivity[selectedActivity.id] ?? []}
                    isBusy={isBusy}
                    uploadLabel={`Upload ${
                      stagedPhotosByActivity[selectedActivity.id].length
                    } Photo${
                      stagedPhotosByActivity[selectedActivity.id].length === 1
                        ? ""
                        : "s"
                    }`}
                    onUpdateCaption={(key, altText) =>
                      setStagedPhotosByActivity((prev) => ({
                        ...prev,
                        [selectedActivity.id]: (
                          prev[selectedActivity.id] ?? []
                        ).map((item) =>
                          item.key === key ? { ...item, altText } : item,
                        ),
                      }))
                    }
                    onRemove={(key) =>
                      setStagedPhotosByActivity((prev) => {
                        const list = prev[selectedActivity.id] ?? [];
                        const target = list.find((item) => item.key === key);
                        if (target) revokeSingle(target);
                        return {
                          ...prev,
                          [selectedActivity.id]: list.filter(
                            (item) => item.key !== key,
                          ),
                        };
                      })
                    }
                    onClear={() => {
                      revokeStaged(
                        stagedPhotosByActivity[selectedActivity.id] ?? [],
                      );
                      setStagedPhotosByActivity((prev) => ({
                        ...prev,
                        [selectedActivity.id]: [],
                      }));
                    }}
                    onUpload={() => void handleUploadActivityPhotos(selectedActivity)}
                  />
                )}

                <ActivityPhotoGrid
                  activity={selectedActivity}
                  isBusy={isBusy}
                  replaceTarget={replaceTarget}
                  onSetAsCover={(photo) =>
                    handleSetGalleryPhotoAsCover(selectedActivity, photo)
                  }
                  onEditCaption={(photoId, altText) =>
                    handleEditPhotoCaption(selectedActivity.id, photoId, altText)
                  }
                  onTriggerReplace={(photoId) =>
                    handleTriggerPhotoReplace(selectedActivity.id, photoId)
                  }
                  onConfirmReplace={(photo) =>
                    handleConfirmPhotoReplace(selectedActivity, photo)
                  }
                  onCancelReplace={() => {
                    if (replaceTarget) revokeSingle(replaceTarget.staged);
                    setReplaceTarget(null);
                  }}
                  onDelete={(photoId) =>
                    handleDeletePhoto(selectedActivity.id, photoId)
                  }
                  onReorder={(orderedIds) =>
                    handleReorderPhotos(selectedActivity.id, orderedIds)
                  }
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Staged Preview Tray ──────────────────────────────────────────────────────

function StagedPhotosTray({
  staged,
  isBusy,
  uploadLabel,
  selectedCoverKey,
  onSelectAsCover,
  onUpdateCaption,
  onRemove,
  onClear,
  onUpload,
}: {
  staged: StagedImage[];
  isBusy: boolean;
  uploadLabel?: string;
  selectedCoverKey?: string | null;
  onSelectAsCover?: (key: string) => void;
  onUpdateCaption: (key: string, altText: string) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
  onUpload?: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-school-gold/40 bg-school-cream p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
          Preview Before Upload ({staged.length} selected)
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClear}
            className="rounded-lg border border-school-navy/20 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream-alt disabled:opacity-50"
          >
            Clear Selection
          </button>
          {onUpload && uploadLabel && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onUpload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-school-navy px-4 py-1.5 text-xs font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
            >
              <Icon name="upload" className="h-3.5 w-3.5" />
              {isBusy ? "Uploading…" : uploadLabel}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {staged.map((item) => {
          const isCoverSelected = selectedCoverKey === item.key;
          return (
            <div
              key={item.key}
              className={`relative rounded-xl border bg-white p-2.5 ${
                isCoverSelected
                  ? "border-2 border-school-gold"
                  : "border-school-navy/10"
              }`}
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-school-navy/10">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-full w-full object-cover"
                />
                {isCoverSelected && (
                  <span className="absolute left-2 top-2 rounded-full bg-school-gold px-2 py-0.5 text-[10px] font-bold text-school-navy">
                    Cover
                  </span>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRemove(item.key)}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute right-2 top-2 rounded-full bg-red-600 p-1 text-white shadow hover:bg-red-700 disabled:opacity-50"
                >
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-2 truncate text-[11px] font-semibold text-school-navy">
                {item.file.name}
              </p>
              <input
                type="text"
                value={item.altText}
                disabled={isBusy}
                onChange={(e) => onUpdateCaption(item.key, e.target.value)}
                placeholder="Optional caption"
                className="mt-1.5 w-full rounded border border-school-navy/15 px-2.5 py-1 text-xs text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
              {onSelectAsCover && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSelectAsCover(item.key)}
                  className={`mt-2 w-full rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                    isCoverSelected
                      ? "bg-school-gold text-school-navy"
                      : "border border-school-navy/15 bg-school-cream text-school-navy hover:border-school-gold"
                  }`}
                >
                  {isCoverSelected ? "✓ Selected as Cover" : "Use as Cover"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Saved Gallery Photo Grid ─────────────────────────────────────────────────

function ActivityPhotoGrid({
  activity,
  isBusy,
  replaceTarget,
  onSetAsCover,
  onEditCaption,
  onTriggerReplace,
  onConfirmReplace,
  onCancelReplace,
  onDelete,
  onReorder,
}: {
  activity: ExtracurricularActivity;
  isBusy: boolean;
  replaceTarget: {
    activityId: string;
    photoId: string;
    staged: StagedImage;
  } | null;
  onSetAsCover: (photo: ActivityPhoto) => Promise<void>;
  onEditCaption: (photoId: string, altText: string) => Promise<void>;
  onTriggerReplace: (photoId: string) => void;
  onConfirmReplace: (photo: ActivityPhoto) => Promise<void>;
  onCancelReplace: () => void;
  onDelete: (photoId: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const photos = activity.photos;

  if (photos.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-school-navy/15 px-6 py-12 text-center">
        <Icon
          name="image"
          className="mx-auto mb-2.5 h-9 w-9 text-school-gold/45"
        />
        <p className="text-sm text-school-muted">
          No gallery photos uploaded for {activity.name} yet. Click Add Gallery Photos to select and preview images.
        </p>
      </div>
    );
  }

  const movePhoto = (fromIndex: number, direction: -1 | 1) => {
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= photos.length) return;
    const reordered = [...photos];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    void onReorder(reordered.map((p) => p.id));
  };

  const handleDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const from = photos.findIndex((p) => p.id === draggedId);
    const to = photos.findIndex((p) => p.id === targetId);
    setDraggedId(null);
    if (from === -1 || to === -1) return;
    const reordered = [...photos];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    void onReorder(reordered.map((p) => p.id));
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map((photo, index) => {
        const isEditingCaption = editingPhotoId === photo.id;
        const isDeleting = confirmDeleteId === photo.id;
        const isCoverPhoto = activity.coverMediaId === photo.mediaId;
        const pendingReplace =
          replaceTarget?.activityId === activity.id &&
          replaceTarget.photoId === photo.id
            ? replaceTarget.staged
            : null;

        return (
          <div
            key={photo.id}
            draggable={!isBusy && !isEditingCaption && !pendingReplace}
            onDragStart={() => setDraggedId(photo.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(photo.id)}
            className={`group rounded-2xl border-2 p-3 transition-all ${
              draggedId === photo.id
                ? "border-school-gold bg-school-gold/5 opacity-50"
                : "border-school-navy/10 bg-school-cream hover:border-school-gold/40"
            }`}
          >
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep">
              {photo.imageUrl ? (
                <img
                  src={photo.imageUrl}
                  alt={photo.altText || photo.filename}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-white/50">
                  <Icon name="image" className="h-8 w-8" />
                </div>
              )}
              <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white">
                #{index + 1}
              </span>
              {isCoverPhoto && (
                <span className="absolute right-2 top-2 rounded-full bg-school-gold px-2.5 py-0.5 text-[10px] font-bold text-school-navy">
                  Cover
                </span>
              )}
            </div>

            <div className="mt-2.5 space-y-2 px-0.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-school-navy">
                  {photo.altText || photo.filename}
                </p>
                <p className="truncate text-[10px] text-school-muted">
                  {photo.filename}
                </p>
              </div>

              {pendingReplace && (
                <div className="space-y-2 rounded-lg border-2 border-school-gold bg-white p-2.5">
                  <p className="text-[11px] font-bold text-school-navy">
                    Replacement Preview
                  </p>
                  <div className="aspect-[4/3] overflow-hidden rounded bg-school-navy/10">
                    <img
                      src={pendingReplace.previewUrl}
                      alt="Replacement preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="truncate text-[10px] text-school-muted">
                    {pendingReplace.file.name}
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onConfirmReplace(photo)}
                      className="flex-1 rounded bg-school-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                    >
                      Save Replace
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onCancelReplace}
                      className="rounded border border-school-navy/20 px-2.5 py-1 text-[11px] font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {isEditingCaption && (
                <div className="space-y-1.5 rounded-lg border border-school-gold/30 bg-white p-2">
                  <input
                    type="text"
                    value={captionDraft}
                    onChange={(e) => setCaptionDraft(e.target.value)}
                    placeholder="Photo caption"
                    className="w-full rounded border border-school-navy/15 px-2 py-1 text-xs text-school-navy focus:border-school-gold focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        await onEditCaption(photo.id, captionDraft);
                        setEditingPhotoId(null);
                      }}
                      className="rounded bg-school-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setEditingPhotoId(null)}
                      className="rounded border border-school-navy/15 px-2.5 py-1 text-[11px] font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {!isCoverPhoto && !isDeleting && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onSetAsCover(photo)}
                  className="w-full rounded-lg border border-school-navy/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                >
                  Set as Cover Photo
                </button>
              )}

              {isDeleting ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold text-red-700">
                    Delete photo?
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setConfirmDeleteId(null);
                        await onDelete(photo.id);
                      }}
                      className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded border border-school-navy/20 bg-white px-2 py-1 text-[11px] font-semibold text-school-navy"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  <div className="flex items-center gap-1">
                    {photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy || index === 0}
                          onClick={() => movePhoto(index, -1)}
                          aria-label="Move photo earlier"
                          className="rounded border border-school-navy/15 bg-white px-2 py-1 text-[11px] font-semibold text-school-navy hover:border-school-gold disabled:opacity-40"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || index === photos.length - 1}
                          onClick={() => movePhoto(index, 1)}
                          aria-label="Move photo later"
                          className="rounded border border-school-navy/15 bg-white px-2 py-1 text-[11px] font-semibold text-school-navy hover:border-school-gold disabled:opacity-40"
                        >
                          →
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingPhotoId(photo.id);
                        setCaptionDraft(photo.altText);
                      }}
                      className="rounded border border-school-navy/15 bg-white px-2 py-1 text-[11px] font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onTriggerReplace(photo.id)}
                      className="rounded border border-school-navy/15 bg-white px-2 py-1 text-[11px] font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(photo.id)}
                      className="rounded bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
