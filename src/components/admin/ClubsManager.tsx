import { useCallback, useEffect, useRef, useState } from "react";
import {
  addClubPhotos,
  createClub,
  deleteClub,
  deleteClubPhoto,
  fetchAdminClubs,
  reorderClubPhotos,
  reorderClubs,
  replaceClubPhoto,
  updateClub,
  updateClubPhotoCaption,
  type ClubItem,
  type ClubPhoto,
} from "../../services/clubsApi";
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

export function ClubsManager() {
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);

  const busyLock = useSingleFlight();
  const isBusy = busyLock.isLocked;

  // Create Club form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newDisplayOrder, setNewDisplayOrder] = useState("0");
  const [newCover, setNewCover] = useState<StagedImage | null>(null);
  const [newGalleryPhotos, setNewGalleryPhotos] = useState<StagedImage[]>([]);
  const newCoverInputRef = useRef<HTMLInputElement>(null);
  const newGalleryInputRef = useRef<HTMLInputElement>(null);

  // Selected club workspace + edit/delete states
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [editingClubId, setEditingClubId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDisplayOrder, setEditDisplayOrder] = useState("0");
  const [editCover, setEditCover] = useState<StagedImage | null>(null);
  const editCoverInputRef = useRef<HTMLInputElement>(null);

  const [confirmDeleteClubId, setConfirmDeleteClubId] = useState<string | null>(null);

  // Quick cover replacement inside Manage Photos view
  const [quickCoverPreview, setQuickCoverPreview] = useState<StagedImage | null>(null);
  const quickCoverInputRef = useRef<HTMLInputElement>(null);

  // Per-club staged gallery photos
  const [stagedClubPhotos, setStagedClubPhotos] = useState<Record<string, StagedImage[]>>({});

  // Individual gallery photo replacement preview state
  const [replaceTarget, setReplaceTarget] = useState<{
    clubId: string;
    photoId: string;
    staged: StagedImage;
  } | null>(null);
  const replacePhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingReplaceTargetRef = useRef<{ clubId: string; photoId: string } | null>(null);

  const selectedClub = clubs.find((c) => c.id === selectedClubId) ?? null;

  const loadClubs = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await fetchAdminClubs();
      setClubs(data);
      setLoadError(null);
    } catch (cause) {
      setLoadError(errorMessage(cause, "Failed to load clubs."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClubs();
  }, [loadClubs]);

  // Keep default display order synced to club count when opening create form
  const openCreateForm = () => {
    setActionError(null);
    setNewName("");
    setNewDescription("");
    setNewDisplayOrder(String(clubs.length));
    revokeSingle(newCover);
    setNewCover(null);
    revokeStaged(newGalleryPhotos);
    setNewGalleryPhotos([]);
    setShowCreateForm(true);
  };

  // Cleanup dangling object URLs on unmount
  const cleanupRef = useRef({
    newCover,
    newGalleryPhotos,
    editCover,
    quickCoverPreview,
    stagedClubPhotos,
    replaceTarget,
  });
  cleanupRef.current = {
    newCover,
    newGalleryPhotos,
    editCover,
    quickCoverPreview,
    stagedClubPhotos,
    replaceTarget,
  };
  useEffect(() => {
    return () => {
      revokeSingle(cleanupRef.current.newCover);
      revokeStaged(cleanupRef.current.newGalleryPhotos);
      revokeSingle(cleanupRef.current.editCover);
      revokeSingle(cleanupRef.current.quickCoverPreview);
      Object.values(cleanupRef.current.stagedClubPhotos).forEach(revokeStaged);
      revokeSingle(cleanupRef.current.replaceTarget?.staged ?? null);
    };
  }, []);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  // ── Create Club ─────────────────────────────────────────────────────────────

  const handleCreateClub = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanedName = newName.trim();
    if (!cleanedName) {
      setActionError("Club name is required.");
      return;
    }
    if (!newCover) {
      setActionError("Club cover photo is required.");
      return;
    }
    const parsedOrder = Number.parseInt(newDisplayOrder, 10);
    if (Number.isNaN(parsedOrder) || parsedOrder < 0) {
      setActionError("Display order must be 0 or greater.");
      return;
    }

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        const created = await createClub({
          name: cleanedName,
          description: newDescription,
          displayOrder: parsedOrder,
          coverFile: newCover.file,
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
        setNewName("");
        setNewDescription("");
        setShowCreateForm(false);

        await loadClubs();
        setSelectedClubId(created.id);
        flashStatus(`Club "${created.name}" created.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to create club."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  // ── Edit Club Details & Cover Photo ─────────────────────────────────────────

  const startEditClub = (club: ClubItem) => {
    setActionError(null);
    setSelectedClubId(club.id);
    setEditingClubId(club.id);
    setEditName(club.name);
    setEditDescription(club.description);
    setEditDisplayOrder(String(club.displayOrder));
    revokeSingle(editCover);
    setEditCover(null);
    revokeSingle(quickCoverPreview);
    setQuickCoverPreview(null);
  };

  const cancelEditClub = () => {
    setEditingClubId(null);
    revokeSingle(editCover);
    setEditCover(null);
  };

  const handleSaveEditClub = async (clubId: string) => {
    const cleanedName = editName.trim();
    if (!cleanedName) {
      setActionError("Club name cannot be empty.");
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
        const updated = await updateClub(clubId, {
          name: cleanedName,
          description: editDescription,
          displayOrder: parsedOrder,
          coverFile: editCover?.file,
          coverAltText: cleanedName,
          onProgress: setProgressMessage,
        });
        revokeSingle(editCover);
        setEditCover(null);
        setEditingClubId(null);
        await loadClubs();
        flashStatus(`Club "${updated.name}" updated.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update club."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleSaveQuickCover = async (club: ClubItem) => {
    if (!quickCoverPreview) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await updateClub(club.id, {
          coverFile: quickCoverPreview.file,
          coverAltText: club.name,
          onProgress: setProgressMessage,
        });
        revokeSingle(quickCoverPreview);
        setQuickCoverPreview(null);
        await loadClubs();
        flashStatus(`Cover photo updated for "${club.name}".`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to replace cover photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  // ── Delete & Reorder Clubs ──────────────────────────────────────────────────

  const handleDeleteClub = async (club: ClubItem) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      setConfirmDeleteClubId(null);
      try {
        setProgressMessage(`Deleting "${club.name}"…`);
        await deleteClub(club.id);
        const queued = stagedClubPhotos[club.id];
        if (queued) {
          revokeStaged(queued);
          setStagedClubPhotos((prev) => {
            const copy = { ...prev };
            delete copy[club.id];
            return copy;
          });
        }
        if (selectedClubId === club.id) {
          setSelectedClubId(null);
          setEditingClubId(null);
        }
        if (replaceTarget?.clubId === club.id) {
          revokeSingle(replaceTarget.staged);
          setReplaceTarget(null);
        }
        await loadClubs();
        flashStatus(`Club "${club.name}" deleted.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete club."));
        await loadClubs();
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleMoveClub = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= clubs.length) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      const reordered = [...clubs];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, moved);
      try {
        const updated = await reorderClubs(reordered.map((c) => c.id));
        setClubs(updated);
        flashStatus("Club order updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder clubs."));
        await loadClubs();
      }
    });
  };

  // ── Club Gallery Photo Management ───────────────────────────────────────────

  const handleUploadClubPhotos = async (club: ClubItem) => {
    const staged = stagedClubPhotos[club.id] ?? [];
    if (staged.length === 0) return;

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await addClubPhotos(
          club.id,
          club.name,
          staged.map((item) => ({ file: item.file, altText: item.altText })),
          setProgressMessage,
        );
        revokeStaged(staged);
        setStagedClubPhotos((prev) => ({ ...prev, [club.id]: [] }));
        await loadClubs();
        flashStatus(`Photo(s) added to "${club.name}".`);
      } catch (cause) {
        setActionError(
          errorMessage(cause, `Failed to upload photos for ${club.name}.`),
        );
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleTriggerPhotoReplace = (clubId: string, photoId: string) => {
    if (busyLock.inFlightRef.current) return;
    pendingReplaceTargetRef.current = { clubId, photoId };
    replacePhotoInputRef.current?.click();
  };

  const handleReplaceFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      clubId: target.clubId,
      photoId: target.photoId,
      staged: item,
    });
  };

  const handleConfirmPhotoReplace = async (club: ClubItem, photo: ClubPhoto) => {
    if (
      !replaceTarget ||
      replaceTarget.clubId !== club.id ||
      replaceTarget.photoId !== photo.id
    ) {
      return;
    }
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await replaceClubPhoto(
          club.id,
          photo.id,
          replaceTarget.staged.file,
          photo.altText || club.name,
          setProgressMessage,
        );
        revokeSingle(replaceTarget.staged);
        setReplaceTarget(null);
        await loadClubs();
        flashStatus("Gallery photo replaced.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to replace gallery photo."));
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleEditPhotoCaption = async (
    clubId: string,
    photoId: string,
    altText: string,
  ) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await updateClubPhotoCaption(clubId, photoId, altText);
        await loadClubs();
        flashStatus("Photo caption updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update photo caption."));
      }
    });
  };

  const handleDeletePhoto = async (clubId: string, photoId: string) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        setProgressMessage("Deleting gallery photo…");
        await deleteClubPhoto(clubId, photoId);
        if (replaceTarget?.photoId === photoId) {
          revokeSingle(replaceTarget.staged);
          setReplaceTarget(null);
        }
        await loadClubs();
        flashStatus("Gallery photo deleted.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete gallery photo."));
        await loadClubs();
      } finally {
        setProgressMessage(null);
      }
    });
  };

  const handleReorderPhotos = async (clubId: string, orderedIds: string[]) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await reorderClubPhotos(clubId, orderedIds);
        await loadClubs();
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder gallery photos."));
        await loadClubs();
      }
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        badge="HIGHER SECONDARY"
        title="Clubs Management"
        description="Create and manage Higher Secondary clubs, each with a cover photo, description, display order, and an independent multi-photo gallery."
      />

      {/* Shared hidden replace-gallery-photo input */}
      <input
        ref={replacePhotoInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        disabled={isBusy}
        onChange={handleReplaceFileSelected}
        className="hidden"
        aria-label="Select replacement gallery photo"
      />

      {/* Feedback alerts */}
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
            Add Club
          </button>

          {clubs.length > 0 && (
            <span className="text-xs font-semibold text-school-muted">
              {clubs.length} {clubs.length === 1 ? "Club" : "Clubs"} Configured
            </span>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleCreateClub}
          className="space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-school-navy/10 pb-4">
            <div>
              <h3 className="font-serif text-xl font-bold text-school-navy">
                Create New Club
              </h3>
              <p className="mt-1 text-xs text-school-muted">
                Add a Higher Secondary club with a required cover photo and optional gallery photos.
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                revokeSingle(newCover);
                setNewCover(null);
                revokeStaged(newGalleryPhotos);
                setNewGalleryPhotos([]);
                setShowCreateForm(false);
                setActionError(null);
              }}
              className="rounded-lg border border-school-navy/15 px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="new-club-name"
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Club Name *
              </label>
              <input
                id="new-club-name"
                type="text"
                value={newName}
                disabled={isBusy}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Science & Innovation Club"
                className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="new-club-order"
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Display Order
              </label>
              <input
                id="new-club-order"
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
              htmlFor="new-club-description"
              className="mb-1.5 block text-xs font-semibold text-school-navy"
            >
              Description (optional)
            </label>
            <textarea
              id="new-club-description"
              rows={3}
              value={newDescription}
              disabled={isBusy}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Describe the club's activities, goals, and student engagement."
              className="w-full resize-y rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* Required Cover Photo Picker + Preview */}
          <div className="space-y-3 rounded-xl border border-school-navy/10 bg-school-cream p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                  Club Cover Photo *
                </p>
                <p className="mt-0.5 text-xs text-school-muted">
                  Shown on the club card in Higher Secondary → Clubs. (JPG, PNG, or WebP, max 5 MB)
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => newCoverInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="image" className="h-4 w-4" />
                {newCover ? "Change Cover Photo" : "Select Cover Photo *"}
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
              }}
              className="hidden"
              aria-label="Select club cover photo"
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

          {/* Optional Multiple Gallery Photos Picker + Preview Tray */}
          <div className="space-y-3 rounded-xl border border-school-navy/10 bg-school-cream p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                  Club Gallery Photos (Optional)
                </p>
                <p className="mt-0.5 text-xs text-school-muted">
                  Select multiple photos for this club's gallery. You can also add or manage photos later.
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
                if (newGalleryInputRef.current) newGalleryInputRef.current.value = "";
                if (stageErr) {
                  setActionError(stageErr);
                  return;
                }
                setActionError(null);
                setNewGalleryPhotos(next);
              }}
              className="hidden"
              aria-label="Select gallery photos for new club"
            />

            {newGalleryPhotos.length > 0 && (
              <StagedPhotosTray
                staged={newGalleryPhotos}
                isBusy={isBusy}
                onUpdateCaption={(key, altText) =>
                  setNewGalleryPhotos((prev) =>
                    prev.map((item) =>
                      item.key === key ? { ...item, altText } : item,
                    ),
                  )
                }
                onRemove={(key) =>
                  setNewGalleryPhotos((prev) => {
                    const target = prev.find((item) => item.key === key);
                    if (target) revokeSingle(target);
                    return prev.filter((item) => item.key !== key);
                  })
                }
                onClear={() => {
                  revokeStaged(newGalleryPhotos);
                  setNewGalleryPhotos([]);
                }}
              />
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                revokeSingle(newCover);
                setNewCover(null);
                revokeStaged(newGalleryPhotos);
                setNewGalleryPhotos([]);
                setShowCreateForm(false);
                setActionError(null);
              }}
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
              {isBusy ? "Saving Club…" : "Save Club"}
            </button>
          </div>
        </form>
      )}

      {/* Clubs Listing */}
      {isLoading && clubs.length === 0 ? (
        <p className="py-12 text-center text-sm text-school-muted">
          Loading Higher Secondary clubs…
        </p>
      ) : clubs.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-school-navy/15 bg-white px-6 py-14 text-center">
          <Icon
            name="image"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/50"
          />
          <p className="font-serif text-lg font-bold text-school-navy">
            No clubs created yet
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Club&rdquo; above to create your first Higher Secondary club.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-school-navy/10 bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-xl font-bold text-school-navy">
                All Clubs ({clubs.length})
              </h3>
              <p className="text-xs text-school-muted">
                Use arrows to change display order, or select Edit / Manage Photos.
              </p>
            </div>

            <div className="space-y-3">
              {clubs.map((club, clubIndex) => {
                const isSelected = selectedClubId === club.id;
                const isConfirmingDelete = confirmDeleteClubId === club.id;

                return (
                  <div
                    key={club.id}
                    className={`rounded-xl border p-4 transition-all ${
                      isSelected
                        ? "border-school-gold bg-school-cream shadow-sm"
                        : "border-school-navy/10 bg-white hover:border-school-gold/40"
                    }`}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                      {/* Cover Photo Thumbnail */}
                      <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-school-navy/10 bg-gradient-to-br from-school-navy/10 to-school-navy/5">
                        {club.coverImageUrl ? (
                          <img
                            src={club.coverImageUrl}
                            alt={club.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-school-muted">
                            <Icon name="image" className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      {/* Club Info */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-serif text-lg font-bold text-school-navy break-words">
                            {club.name}
                          </h4>
                          <span className="rounded-full bg-school-navy/5 px-2.5 py-0.5 text-[11px] font-bold text-school-navy">
                            Order #{club.displayOrder}
                          </span>
                          <span className="rounded-full bg-school-gold/15 px-2.5 py-0.5 text-[11px] font-bold text-school-navy">
                            {club.photos.length}{" "}
                            {club.photos.length === 1 ? "Gallery Photo" : "Gallery Photos"}
                          </span>
                        </div>
                        {club.description ? (
                          <p className="mt-1 line-clamp-2 text-sm text-school-muted">
                            {club.description}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-school-muted-light">
                            No description provided
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2">
                        {clubs.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy || clubIndex === 0}
                              onClick={() => handleMoveClub(clubIndex, -1)}
                              aria-label={`Move ${club.name} up`}
                              title="Move up"
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || clubIndex === clubs.length - 1}
                              onClick={() => handleMoveClub(clubIndex, 1)}
                              aria-label={`Move ${club.name} down`}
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
                          onClick={() => startEditClub(club)}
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
                            setEditingClubId(null);
                            revokeSingle(quickCoverPreview);
                            setQuickCoverPreview(null);
                            setSelectedClubId(isSelected && editingClubId !== club.id ? null : club.id);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            isSelected && editingClubId !== club.id
                              ? "bg-school-navy text-white"
                              : "bg-school-gold text-school-navy hover:bg-school-gold-hover"
                          }`}
                        >
                          <Icon name="image" className="h-3.5 w-3.5" />
                          {isSelected && editingClubId !== club.id ? "Managing" : "Manage Photos"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteClubId(club.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* Delete Club Confirmation */}
                    {isConfirmingDelete && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
                        <p className="text-sm font-medium text-red-800">
                          Delete <strong>{club.name}</strong>, its cover photo, and all{" "}
                          {club.photos.length} gallery photo
                          {club.photos.length === 1 ? "" : "s"}? This cannot be undone.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteClub(club)}
                            className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteClubId(null)}
                            className="rounded-lg border border-school-navy/20 bg-white px-4 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Club Workspace: Cover Photo, Details Edit, and Gallery Photo Management */}
          {selectedClub && (
            <div className="space-y-6 rounded-2xl border border-school-gold/40 bg-white p-6 sm:p-8 shadow-sm">
              {/* Workspace Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-school-navy/10 pb-5">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-school-gold">
                    Selected Club Workspace
                  </p>
                  <h3 className="mt-1 font-serif text-2xl font-bold text-school-navy break-words">
                    {selectedClub.name}
                  </h3>
                  {selectedClub.description && (
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-school-muted">
                      {selectedClub.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {editingClubId !== selectedClub.id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEditClub(selectedClub)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/15 px-3.5 py-2 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                    >
                      <Icon name="pencil" className="h-3.5 w-3.5" />
                      Edit Club Details
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSelectedClubId(null);
                      cancelEditClub();
                      revokeSingle(quickCoverPreview);
                      setQuickCoverPreview(null);
                    }}
                    className="rounded-lg border border-school-navy/15 px-3.5 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                  >
                    Close Workspace
                  </button>
                </div>
              </div>

              {/* Edit Club Details & Cover Form */}
              {editingClubId === selectedClub.id ? (
                <div className="space-y-4 rounded-xl border border-school-gold/40 bg-school-cream p-5">
                  <h4 className="font-serif text-lg font-bold text-school-navy">
                    Edit Club Details &amp; Cover Photo
                  </h4>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`edit-club-name-${selectedClub.id}`}
                        className="mb-1 block text-xs font-semibold text-school-navy"
                      >
                        Club Name *
                      </label>
                      <input
                        id={`edit-club-name-${selectedClub.id}`}
                        type="text"
                        value={editName}
                        disabled={isBusy}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-club-order-${selectedClub.id}`}
                        className="mb-1 block text-xs font-semibold text-school-navy"
                      >
                        Display Order
                      </label>
                      <input
                        id={`edit-club-order-${selectedClub.id}`}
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
                      htmlFor={`edit-club-desc-${selectedClub.id}`}
                      className="mb-1 block text-xs font-semibold text-school-navy"
                    >
                      Description
                    </label>
                    <textarea
                      id={`edit-club-desc-${selectedClub.id}`}
                      rows={3}
                      value={editDescription}
                      disabled={isBusy}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full resize-y rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  {/* Cover photo replacement inside Edit form */}
                  <div className="space-y-3 rounded-xl border border-school-navy/10 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-school-navy">
                        Club Cover Photo
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => editCoverInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-school-gold px-3.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
                      >
                        <Icon name="upload" className="h-3.5 w-3.5" />
                        {editCover ? "Choose Different Cover" : "Replace Cover Photo"}
                      </button>
                    </div>

                    <input
                      ref={editCoverInputRef}
                      type="file"
                      accept={ACCEPTED_TYPES}
                      disabled={isBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (editCoverInputRef.current) editCoverInputRef.current.value = "";
                        const { item, error: err } = stageSingleFile(file);
                        if (err) {
                          setActionError(err);
                          return;
                        }
                        if (!item) return;
                        setActionError(null);
                        revokeSingle(editCover);
                        setEditCover(item);
                      }}
                      className="hidden"
                      aria-label="Replace club cover photo"
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold text-school-muted">
                          Current Cover Photo
                        </p>
                        <div className="aspect-[16/10] overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream">
                          {selectedClub.coverImageUrl ? (
                            <img
                              src={selectedClub.coverImageUrl}
                              alt={selectedClub.name}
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
                      onClick={() => handleSaveEditClub(selectedClub.id)}
                      className="inline-flex items-center gap-2 rounded-lg bg-school-navy px-5 py-2 text-xs font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                    >
                      <Icon name="save" className="h-3.5 w-3.5" />
                      {isBusy ? "Saving…" : "Save Changes"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={cancelEditClub}
                      className="rounded-lg border border-school-navy/20 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Cover Photo Quick Card when not in full Edit mode */
                <div className="rounded-xl border border-school-navy/10 bg-school-cream p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-school-navy">
                        Club Cover Photo
                      </p>
                      <p className="text-xs text-school-muted">
                        Displayed on the main Higher Secondary Clubs card grid.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => quickCoverInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/20 bg-white px-3.5 py-2 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                    >
                      <Icon name="upload" className="h-3.5 w-3.5" />
                      Replace Cover Photo
                    </button>
                  </div>

                  <input
                    ref={quickCoverInputRef}
                    type="file"
                    accept={ACCEPTED_TYPES}
                    disabled={isBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (quickCoverInputRef.current) quickCoverInputRef.current.value = "";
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
                    aria-label="Replace club cover photo"
                  />

                  <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="overflow-hidden rounded-lg border border-school-navy/10 bg-white">
                      <div className="aspect-[16/10] bg-school-navy/10">
                        {selectedClub.coverImageUrl ? (
                          <img
                            src={selectedClub.coverImageUrl}
                            alt={selectedClub.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-school-muted">
                            <Icon name="image" className="h-8 w-8" />
                          </div>
                        )}
                      </div>
                      <p className="truncate px-3 py-1.5 text-[11px] font-semibold text-school-muted">
                        {selectedClub.coverFilename || "Current cover"}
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
                            onClick={() => handleSaveQuickCover(selectedClub)}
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

              {/* Club Gallery Photos Management */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-xl font-bold text-school-navy">
                      Club Gallery Photos ({selectedClub.photos.length})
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
                        const existing = stagedClubPhotos[selectedClub.id] ?? [];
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
                        setStagedClubPhotos((prev) => ({
                          ...prev,
                          [selectedClub.id]: next,
                        }));
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {(stagedClubPhotos[selectedClub.id]?.length ?? 0) > 0 && (
                  <StagedPhotosTray
                    staged={stagedClubPhotos[selectedClub.id] ?? []}
                    isBusy={isBusy}
                    uploadLabel={`Upload ${stagedClubPhotos[selectedClub.id].length} Photo${
                      stagedClubPhotos[selectedClub.id].length === 1 ? "" : "s"
                    }`}
                    onUpdateCaption={(key, altText) =>
                      setStagedClubPhotos((prev) => ({
                        ...prev,
                        [selectedClub.id]: (prev[selectedClub.id] ?? []).map((item) =>
                          item.key === key ? { ...item, altText } : item,
                        ),
                      }))
                    }
                    onRemove={(key) =>
                      setStagedClubPhotos((prev) => {
                        const list = prev[selectedClub.id] ?? [];
                        const target = list.find((item) => item.key === key);
                        if (target) revokeSingle(target);
                        return {
                          ...prev,
                          [selectedClub.id]: list.filter((item) => item.key !== key),
                        };
                      })
                    }
                    onClear={() => {
                      revokeStaged(stagedClubPhotos[selectedClub.id] ?? []);
                      setStagedClubPhotos((prev) => ({
                        ...prev,
                        [selectedClub.id]: [],
                      }));
                    }}
                    onUpload={() => handleUploadClubPhotos(selectedClub)}
                  />
                )}

                <ClubPhotoGrid
                  club={selectedClub}
                  isBusy={isBusy}
                  replaceTarget={replaceTarget}
                  onEditCaption={(photoId, altText) =>
                    handleEditPhotoCaption(selectedClub.id, photoId, altText)
                  }
                  onTriggerReplace={(photoId) =>
                    handleTriggerPhotoReplace(selectedClub.id, photoId)
                  }
                  onConfirmReplace={(photo) =>
                    handleConfirmPhotoReplace(selectedClub, photo)
                  }
                  onCancelReplace={() => {
                    if (replaceTarget) revokeSingle(replaceTarget.staged);
                    setReplaceTarget(null);
                  }}
                  onDelete={(photoId) =>
                    handleDeletePhoto(selectedClub.id, photoId)
                  }
                  onReorder={(orderedIds) =>
                    handleReorderPhotos(selectedClub.id, orderedIds)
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

// ── Preview Before Upload Tray ───────────────────────────────────────────────

function StagedPhotosTray({
  staged,
  isBusy,
  uploadLabel,
  onUpdateCaption,
  onRemove,
  onClear,
  onUpload,
}: {
  staged: StagedImage[];
  isBusy: boolean;
  uploadLabel?: string;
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
        {staged.map((item) => (
          <div
            key={item.key}
            className="relative rounded-xl border border-school-navy/10 bg-white p-2.5"
          >
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-school-navy/10">
              <img
                src={item.previewUrl}
                alt={item.file.name}
                className="h-full w-full object-cover"
              />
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
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Saved Club Gallery Photo Grid ────────────────────────────────────────────

function ClubPhotoGrid({
  club,
  isBusy,
  replaceTarget,
  onEditCaption,
  onTriggerReplace,
  onConfirmReplace,
  onCancelReplace,
  onDelete,
  onReorder,
}: {
  club: ClubItem;
  isBusy: boolean;
  replaceTarget: { clubId: string; photoId: string; staged: StagedImage } | null;
  onEditCaption: (photoId: string, altText: string) => Promise<void>;
  onTriggerReplace: (photoId: string) => void;
  onConfirmReplace: (photo: ClubPhoto) => Promise<void>;
  onCancelReplace: () => void;
  onDelete: (photoId: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const photos = club.photos;

  if (photos.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-school-navy/15 px-6 py-12 text-center">
        <Icon
          name="image"
          className="mx-auto mb-2.5 h-9 w-9 text-school-gold/45"
        />
        <p className="text-sm text-school-muted">
          No gallery photos uploaded for {club.name} yet. Click Add Gallery Photos to select and preview images.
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
        const pendingReplace =
          replaceTarget?.clubId === club.id && replaceTarget.photoId === photo.id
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
                      onClick={() => onConfirmReplace(photo)}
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
