import { useCallback, useEffect, useRef, useState } from "react";
import {
  cleanupUnusedMedia,
  createSchoolLandDonor,
  deleteSchoolLandDonor,
  fetchAdminSchoolLandDonors,
  reorderSchoolLandDonors,
  updateSchoolLandDonor,
  type SchoolLandDonor,
} from "../../services/schoolLandDonorsApi";
import { validateImageFile } from "../../utils/imageUpload";
import {
  useSingleFlight,
  useUploadOnceCache,
} from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface DonorFormState {
  donorName: string;
  donorDetails: string;
  displayOrder: string;
  isActive: boolean;
  existingMediaId: string | null;
  existingImageUrl: string | null;
  pendingFile: File | null;
  pendingPreviewUrl: string | null;
  isPortraitHint: boolean;
}

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function emptyFormState(defaultOrder: number): DonorFormState {
  return {
    donorName: "",
    donorDetails: "",
    displayOrder: String(defaultOrder),
    isActive: true,
    existingMediaId: null,
    existingImageUrl: null,
    pendingFile: null,
    pendingPreviewUrl: null,
    isPortraitHint: false,
  };
}

export function SchoolLandDonorsManager() {
  const [donors, setDonors] = useState<SchoolLandDonor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDonorId, setEditingDonorId] = useState<string | null>(null);
  const [formState, setFormState] = useState<DonorFormState>(() =>
    emptyFormState(0),
  );
  const [deleteTarget, setDeleteTarget] = useState<SchoolLandDonor | null>(
    null,
  );
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const submitLock = useSingleFlight();
  const actionLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const isUploading = mediaCache.isUploadingMedia;
  const isSaving = submitLock.isLocked;
  const isActionBusy = actionLock.isLocked;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const unsavedUploadedMediaIdRef = useRef<string | null>(null);

  const revokePendingPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const cleanupOrphanedUpload = useCallback(async () => {
    const orphanId = unsavedUploadedMediaIdRef.current;
    unsavedUploadedMediaIdRef.current = null;
    if (orphanId) {
      await cleanupUnusedMedia(orphanId);
    }
  }, []);

  useEffect(() => {
    return () => {
      revokePendingPreview();
    };
  }, [revokePendingPreview]);

  const flashSuccess = useCallback((message: string) => {
    setSuccessMessage(message);
    window.setTimeout(() => {
      setSuccessMessage((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const loadDonors = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchAdminSchoolLandDonors();
      setDonors(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load School Land Donors.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDonors();
  }, [loadDonors]);

  const handleOpenCreate = () => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingDonorId(null);
    setFormState(emptyFormState(donors.length));
    setIsFormOpen(true);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenEdit = (donor: SchoolLandDonor) => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingDonorId(donor.id);
    setFormState({
      donorName: donor.donorName,
      donorDetails: donor.donorDetails,
      displayOrder: String(donor.displayOrder),
      isActive: donor.isActive,
      existingMediaId: donor.mediaId,
      existingImageUrl: donor.imageUrl,
      pendingFile: null,
      pendingPreviewUrl: null,
      isPortraitHint: false,
    });
    setIsFormOpen(true);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCancelForm = () => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setIsFormOpen(false);
    setEditingDonorId(null);
    setFormState(emptyFormState(donors.length));
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (
      !file ||
      submitLock.inFlightRef.current ||
      mediaCache.uploadingFileRef.current
    ) {
      return;
    }

    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError.message);
      return;
    }

    void cleanupOrphanedUpload();
    mediaCache.invalidateFile();
    mediaCache.resetSaveKey();
    revokePendingPreview();

    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setError(null);
    setFormState((prev) => ({
      ...prev,
      pendingFile: file,
      pendingPreviewUrl: objectUrl,
      isPortraitHint: false,
    }));
  };

  const handleSave = async () => {
    await submitLock.runExclusive(async () => {
      const cleanedName = formState.donorName.trim();
      const cleanedDetails = formState.donorDetails.trim();
      const parsedOrder = Number.parseInt(formState.displayOrder, 10);

      if (!cleanedName) {
        setError("Donor Name is required.");
        return;
      }
      if (!editingDonorId && !formState.pendingFile) {
        setError("Please upload a Donor Photo.");
        return;
      }
      if (editingDonorId && !formState.pendingFile && !formState.existingMediaId) {
        setError("Please upload a Donor Photo.");
        return;
      }
      if (!cleanedDetails) {
        setError("Donor Details are required.");
        return;
      }
      if (Number.isNaN(parsedOrder) || parsedOrder < 0) {
        setError("Display Order must be 0 or greater.");
        return;
      }

      try {
        setError(null);
        let resolvedMediaId = formState.existingMediaId;

        if (formState.pendingFile) {
          resolvedMediaId = await mediaCache.uploadOnce(
            formState.pendingFile,
            cleanedName,
          );
          unsavedUploadedMediaIdRef.current = resolvedMediaId;
        }

        const saveKey = mediaCache.getSaveKey();
        if (editingDonorId) {
          await updateSchoolLandDonor(editingDonorId, {
            donorName: cleanedName,
            donorDetails: cleanedDetails,
            displayOrder: parsedOrder,
            isActive: formState.isActive,
            mediaId: resolvedMediaId,
            idempotencyKey: saveKey,
          });
        } else {
          await createSchoolLandDonor({
            donorName: cleanedName,
            donorDetails: cleanedDetails,
            displayOrder: parsedOrder,
            isActive: formState.isActive,
            mediaId: resolvedMediaId,
            idempotencyKey: saveKey,
          });
        }

        unsavedUploadedMediaIdRef.current = null;
        mediaCache.resetAll();
        revokePendingPreview();
        setIsFormOpen(false);
        const wasEditing = Boolean(editingDonorId);
        setEditingDonorId(null);
        await loadDonors();
        setFormState(emptyFormState(donors.length));
        if (fileInputRef.current) fileInputRef.current.value = "";
        flashSuccess(
          wasEditing
            ? `Donor "${cleanedName}" updated successfully.`
            : `Donor "${cleanedName}" added successfully.`,
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save donor record.",
        );
      }
    });
  };

  const handleToggleActive = async (donor: SchoolLandDonor) => {
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        const nextActive = !donor.isActive;
        await updateSchoolLandDonor(donor.id, { isActive: nextActive });
        await loadDonors();
        flashSuccess(
          `Donor "${donor.donorName}" marked as ${nextActive ? "Active" : "Inactive"}.`,
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to update donor status.",
        );
      }
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        await deleteSchoolLandDonor(target.id);
        setDeleteTarget(null);
        if (editingDonorId === target.id) {
          void cleanupOrphanedUpload();
          mediaCache.resetAll();
          revokePendingPreview();
          setIsFormOpen(false);
          setEditingDonorId(null);
        }
        await loadDonors();
        flashSuccess(`Donor "${target.donorName}" deleted successfully.`);
      } catch (err) {
        setDeleteTarget(null);
        setError(
          err instanceof Error ? err.message : "Failed to delete donor record.",
        );
      }
    });
  };

  const persistReorder = async (reordered: SchoolLandDonor[]) => {
    await actionLock.runExclusive(async () => {
      const previous = donors;
      setDonors(reordered);
      try {
        setError(null);
        const updated = await reorderSchoolLandDonors(
          reordered.map((d) => d.id),
        );
        setDonors(updated);
        flashSuccess("Donor display order updated.");
      } catch (err) {
        setDonors(previous);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save donor display order.",
        );
      }
    });
  };

  const handleMoveOrder = (index: number, direction: "up" | "down") => {
    if (actionLock.inFlightRef.current || isSaving) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= donors.length) return;

    const reordered = [...donors];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    void persistReorder(reordered);
  };

  const handleDropOnDonor = (targetId: string) => {
    if (
      !draggedId ||
      draggedId === targetId ||
      actionLock.inFlightRef.current ||
      isSaving
    ) {
      setDraggedId(null);
      return;
    }

    const fromIndex = donors.findIndex((d) => d.id === draggedId);
    const toIndex = donors.findIndex((d) => d.id === targetId);
    setDraggedId(null);
    if (fromIndex === -1 || toIndex === -1) return;

    const reordered = [...donors];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    void persistReorder(reordered);
  };

  const previewImageUrl =
    formState.pendingPreviewUrl ?? formState.existingImageUrl;

  return (
    <div>
      <SectionHeader
        badge="HOME PAGE"
        title="School Land Donors"
        description="Manage the School Land Donors displayed on the public Home Page."
      />

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold underline hover:text-red-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-700"
        >
          ✓ {successMessage}
        </div>
      )}

      {!isFormOpen ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleOpenCreate}
            disabled={isSaving || isActionBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
          >
            <Icon name="plus" className="h-4 w-4" />
            Add Donor
          </button>
          {donors.length > 0 && (
            <span className="text-xs font-medium text-school-muted">
              {donors.length} {donors.length === 1 ? "donor" : "donors"} saved
            </span>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          noValidate
          className="mb-8 space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex items-center justify-between border-b border-school-navy/10 pb-3">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              {editingDonorId ? "Edit School Land Donor" : "Add School Land Donor"}
            </h3>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving || isUploading}
              className="text-sm font-medium text-school-muted hover:text-school-navy disabled:opacity-50"
            >
              Close
            </button>
          </div>

          {/* 1. Donor Name */}
          <div>
            <label
              htmlFor="donor-name-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Donor Name <span className="text-red-600">*</span>
            </label>
            <input
              id="donor-name-input"
              type="text"
              required
              maxLength={200}
              value={formState.donorName}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  donorName: e.target.value,
                }));
              }}
              placeholder="Enter donor's full name"
              className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* 2. Donor Photo */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-school-navy">
              Donor Photo <span className="text-red-600">*</span>
            </label>
            <p className="mb-2.5 text-xs text-school-muted">
              Upload one wide horizontal image (16:9 aspect ratio preferred) · JPG, PNG, WebP · Max 5 MB
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (
                    submitLock.inFlightRef.current ||
                    mediaCache.uploadingFileRef.current
                  ) {
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                disabled={isSaving || isUploading}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon
                  name={previewImageUrl ? "upload" : "image"}
                  className="h-4 w-4"
                />
                {isUploading
                  ? "Uploading photo..."
                  : previewImageUrl
                    ? "Replace Photo"
                    : "Choose Donor Photo"}
              </button>
              {formState.pendingFile && (
                <span className="text-xs font-medium text-school-muted">
                  Selected: {formState.pendingFile.name}
                </span>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              disabled={isSaving || isUploading}
              onChange={handleFileSelected}
              className="hidden"
              aria-label="Donor Photo file input"
            />

            {previewImageUrl && (
              <div className="mt-4 max-w-xl">
                <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-school-navy/15 bg-school-cream">
                  <img
                    src={previewImageUrl}
                    alt={formState.donorName.trim() || "Donor photo preview"}
                    onLoad={(e) => {
                      const { naturalWidth, naturalHeight } = e.currentTarget;
                      if (naturalWidth > 0 && naturalHeight > 0) {
                        const isPortrait = naturalHeight > naturalWidth;
                        setFormState((prev) =>
                          prev.isPortraitHint === isPortrait
                            ? prev
                            : { ...prev, isPortraitHint: isPortrait },
                        );
                      }
                    }}
                    className="h-full w-full object-contain"
                  />
                </div>
                {formState.isPortraitHint && (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Tip: This image is taller than it is wide. A wide horizontal (16:9) photo is recommended for best presentation.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 3. Donor Details */}
          <div>
            <label
              htmlFor="donor-details-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Donor Details <span className="text-red-600">*</span>
            </label>
            <textarea
              id="donor-details-input"
              required
              rows={6}
              maxLength={20000}
              value={formState.donorDetails}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  donorDetails: e.target.value,
                }));
              }}
              placeholder="Enter donor background, land donation details, and contribution to the school. Use blank lines to separate paragraphs."
              className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
            <p className="mt-1 text-xs text-school-muted">
              Multiple paragraphs and line breaks are preserved on the public page.
            </p>
          </div>

          {/* 4. Display Order */}
          <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
            <div>
              <label
                htmlFor="donor-display-order-input"
                className="mb-1.5 block text-sm font-semibold text-school-navy"
              >
                Display Order
              </label>
              <input
                id="donor-display-order-input"
                type="number"
                min={0}
                step={1}
                value={formState.displayOrder}
                disabled={isSaving || isUploading}
                onChange={(e) => {
                  mediaCache.resetSaveKey();
                  setFormState((prev) => ({
                    ...prev,
                    displayOrder: e.target.value,
                  }));
                }}
                className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2.5 pb-2 text-sm font-medium text-school-navy">
              <input
                type="checkbox"
                checked={formState.isActive}
                disabled={isSaving || isUploading}
                onChange={(e) => {
                  mediaCache.resetSaveKey();
                  setFormState((prev) => ({
                    ...prev,
                    isActive: e.target.checked,
                  }));
                }}
                className="h-4 w-4 rounded border-school-navy/25 text-school-gold focus:ring-school-gold"
              />
              Active (visible on public page)
            </label>
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={isSaving || isUploading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
            >
              {(isSaving || isUploading) && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
              )}
              {isUploading
                ? "Uploading Photo..."
                : isSaving
                  ? "Saving..."
                  : editingDonorId
                    ? "Save Changes"
                    : "Save Donor"}
            </button>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving || isUploading}
              className="flex-1 rounded-lg border border-school-navy/15 px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && donors.length === 0 ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading School Land Donors...
        </div>
      ) : donors.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white p-10 text-center text-school-muted">
          <Icon
            name="image"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/40"
          />
          <p className="text-base font-medium text-school-navy">
            No school land donors added yet.
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Donor&rdquo; above to add a donor name, horizontal photo, and details.
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-school-navy/10 pb-3">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Saved School Land Donors ({donors.length})
            </h3>
            <span className="text-xs text-school-muted">
              Drag rows or use arrows to reorder
            </span>
          </div>

          <div className="divide-y divide-school-navy/10">
            {donors.map((donor, index) => (
              <div
                key={donor.id}
                draggable={!isSaving && !isActionBusy}
                onDragStart={() => setDraggedId(donor.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnDonor(donor.id)}
                onDragEnd={() => setDraggedId(null)}
                className={`flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center ${
                  draggedId === donor.id ? "opacity-50" : ""
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  <div className="flex aspect-video w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream sm:w-40">
                    {donor.imageUrl ? (
                      <img
                        src={donor.imageUrl}
                        alt={donor.donorName}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Icon
                        name="image"
                        className="h-6 w-6 text-school-muted"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="break-words font-serif text-base font-bold text-school-navy sm:text-lg">
                        {donor.donorName}
                      </h4>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(donor)}
                        disabled={isActionBusy || isSaving}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          donor.isActive
                            ? "bg-green-100 text-green-800 hover:bg-green-200"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                        title="Toggle active status"
                      >
                        {donor.isActive ? "Active" : "Inactive"}
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-school-muted">
                      {donor.donorDetails}
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-school-muted/80">
                      Display Order: {donor.displayOrder}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <div className="flex items-center gap-1 rounded-lg border border-school-navy/10 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "up")}
                      disabled={index === 0 || isActionBusy || isSaving}
                      aria-label={`Move ${donor.donorName} up`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "down")}
                      disabled={
                        index === donors.length - 1 || isActionBusy || isSaving
                      }
                      aria-label={`Move ${donor.donorName} down`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4 rotate-180" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(donor)}
                    disabled={isActionBusy || isSaving}
                    className="rounded-lg bg-school-cream px-3 py-1.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold/20 disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(donor)}
                    disabled={isActionBusy || isSaving}
                    className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-donor-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="delete-donor-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Delete School Land Donor?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Are you sure you want to delete{" "}
              <strong className="text-school-navy">
                {deleteTarget.donorName}
              </strong>
              ? This donor entry and its photo will be removed from the public Home
              Page.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isActionBusy}
                className="rounded-lg border border-school-navy/15 px-4 py-2 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={isActionBusy}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isActionBusy && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                )}
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
