import { useCallback, useEffect, useRef, useState } from "react";
import {
  cleanupUnusedMedia,
  createSocietyMember,
  deleteSocietyMember,
  fetchAdminSocietyMembers,
  reorderSocietyMembers,
  updateSocietyMember,
  type SocietyMember,
} from "../../services/societyMembersApi";
import { validateImageFile } from "../../utils/imageUpload";
import {
  useSingleFlight,
  useUploadOnceCache,
} from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface SocietyMemberFormState {
  memberName: string;
  displayOrder: string;
  isActive: boolean;
  existingMediaId: string | null;
  existingImageUrl: string | null;
  pendingFile: File | null;
  pendingPreviewUrl: string | null;
}

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function emptyFormState(defaultOrder: number): SocietyMemberFormState {
  return {
    memberName: "",
    displayOrder: String(defaultOrder),
    isActive: true,
    existingMediaId: null,
    existingImageUrl: null,
    pendingFile: null,
    pendingPreviewUrl: null,
  };
}

export function SocietyMembersManager() {
  const [members, setMembers] = useState<SocietyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [formState, setFormState] = useState<SocietyMemberFormState>(() =>
    emptyFormState(0),
  );
  const [deleteTarget, setDeleteTarget] = useState<SocietyMember | null>(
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

  const loadMembers = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchAdminSocietyMembers();
      setMembers(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Society Members.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleOpenCreate = () => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingMemberId(null);
    setFormState(emptyFormState(members.length));
    setIsFormOpen(true);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenEdit = (member: SocietyMember) => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingMemberId(member.id);
    setFormState({
      memberName: member.memberName,
      displayOrder: String(member.displayOrder),
      isActive: member.isActive,
      existingMediaId: member.mediaId,
      existingImageUrl: member.imageUrl,
      pendingFile: null,
      pendingPreviewUrl: null,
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
    setEditingMemberId(null);
    setFormState(emptyFormState(members.length));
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
    }));
  };

  const handleSave = async () => {
    await submitLock.runExclusive(async () => {
      const cleanedName = formState.memberName.trim();
      const parsedOrder = Number.parseInt(formState.displayOrder, 10);

      if (!cleanedName) {
        setError("Member Name is required.");
        return;
      }
      if (!editingMemberId && !formState.pendingFile) {
        setError("Please upload a Member Photograph.");
        return;
      }
      if (
        editingMemberId &&
        !formState.pendingFile &&
        !formState.existingMediaId
      ) {
        setError("Please upload a Member Photograph.");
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
        if (editingMemberId) {
          await updateSocietyMember(editingMemberId, {
            memberName: cleanedName,
            displayOrder: parsedOrder,
            isActive: formState.isActive,
            mediaId: resolvedMediaId,
            idempotencyKey: saveKey,
          });
        } else {
          await createSocietyMember({
            memberName: cleanedName,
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
        const wasEditing = Boolean(editingMemberId);
        setEditingMemberId(null);
        await loadMembers();
        setFormState(emptyFormState(members.length));
        if (fileInputRef.current) fileInputRef.current.value = "";
        flashSuccess(
          wasEditing
            ? `Society Member "${cleanedName}" updated successfully.`
            : `Society Member "${cleanedName}" added successfully.`,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save society member.",
        );
      }
    });
  };

  const handleToggleActive = async (member: SocietyMember) => {
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        const nextActive = !member.isActive;
        await updateSocietyMember(member.id, { isActive: nextActive });
        await loadMembers();
        flashSuccess(
          `Society Member "${member.memberName}" marked as ${
            nextActive ? "Active" : "Inactive"
          }.`,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to update society member status.",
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
        await deleteSocietyMember(target.id);
        setDeleteTarget(null);
        if (editingMemberId === target.id) {
          void cleanupOrphanedUpload();
          mediaCache.resetAll();
          revokePendingPreview();
          setIsFormOpen(false);
          setEditingMemberId(null);
        }
        await loadMembers();
        flashSuccess(
          `Society Member "${target.memberName}" deleted successfully.`,
        );
      } catch (err) {
        setDeleteTarget(null);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to delete society member.",
        );
      }
    });
  };

  const persistReorder = async (reordered: SocietyMember[]) => {
    await actionLock.runExclusive(async () => {
      const previous = members;
      setMembers(reordered);
      try {
        setError(null);
        const updated = await reorderSocietyMembers(
          reordered.map((m) => m.id),
        );
        setMembers(updated);
        flashSuccess("Society Members display order updated.");
      } catch (err) {
        setMembers(previous);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save display order.",
        );
      }
    });
  };

  const handleMoveOrder = (index: number, direction: "up" | "down") => {
    if (actionLock.inFlightRef.current || isSaving) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= members.length) return;

    const reordered = [...members];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    void persistReorder(reordered);
  };

  const handleDropOnMember = (targetId: string) => {
    if (
      !draggedId ||
      draggedId === targetId ||
      actionLock.inFlightRef.current ||
      isSaving
    ) {
      setDraggedId(null);
      return;
    }

    const fromIndex = members.findIndex((m) => m.id === draggedId);
    const toIndex = members.findIndex((m) => m.id === targetId);
    setDraggedId(null);
    if (fromIndex === -1 || toIndex === -1) return;

    const reordered = [...members];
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
        title="Society Members"
        description="Manage the Society Members displayed below Meet Our School Leaders on the public Home Page."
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
            Add Society Member
          </button>
          {members.length > 0 && (
            <span className="text-xs font-medium text-school-muted">
              {members.length} {members.length === 1 ? "member" : "members"} saved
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
              {editingMemberId ? "Edit Society Member" : "Add Society Member"}
            </h3>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving || isUploading}
              className="text-sm font-medium text-school-muted hover:text-school-navy disabled:opacity-50"
            >
              Cancel
            </button>
          </div>

          <div>
            <label
              htmlFor="society-member-name-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Member Name <span className="text-red-600">*</span>
            </label>
            <input
              id="society-member-name-input"
              type="text"
              required
              value={formState.memberName}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  memberName: e.target.value,
                }));
              }}
              placeholder="Enter society member's full name"
              disabled={isSaving || isUploading}
              className="w-full rounded-lg border border-school-navy/20 bg-school-cream/40 px-4 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-school-navy">
              Member Photograph <span className="text-red-600">*</span>
            </label>
            <p className="mb-3 text-xs text-school-muted">
              Upload a portrait photograph (JPG, JPEG, PNG, or WebP, max 5 MB).
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSaving || isUploading}
                className="inline-flex items-center gap-2 rounded-lg border border-school-navy/20 bg-white px-4 py-2 text-sm font-semibold text-school-navy transition-colors hover:bg-school-cream disabled:opacity-50"
              >
                <Icon name="upload" className="h-4 w-4" />
                {previewImageUrl
                  ? "Replace Photograph"
                  : "Upload Photograph"}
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
              onChange={handleFileSelected}
              className="hidden"
              aria-label="Society Member Photograph file input"
            />

            {previewImageUrl && (
              <div className="mt-4 overflow-hidden rounded-xl border border-school-navy/10 bg-school-cream w-40 aspect-[4/5]">
                <img
                  src={previewImageUrl}
                  alt={formState.memberName.trim() || "Member photo preview"}
                  className="h-full w-full object-cover object-top"
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="society-member-order-input"
                className="mb-1.5 block text-sm font-semibold text-school-navy"
              >
                Display Order
              </label>
              <input
                id="society-member-order-input"
                type="number"
                min={0}
                value={formState.displayOrder}
                onChange={(e) => {
                  mediaCache.resetSaveKey();
                  setFormState((prev) => ({
                    ...prev,
                    displayOrder: e.target.value,
                  }));
                }}
                disabled={isSaving || isUploading}
                className="w-full rounded-lg border border-school-navy/20 bg-school-cream/40 px-4 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
              />
            </div>

            <label className="flex items-center gap-2.5 self-end pb-2.5 text-sm font-medium text-school-navy">
              <input
                type="checkbox"
                checked={formState.isActive}
                onChange={(e) => {
                  mediaCache.resetSaveKey();
                  setFormState((prev) => ({
                    ...prev,
                    isActive: e.target.checked,
                  }));
                }}
                disabled={isSaving || isUploading}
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
                  : editingMemberId
                    ? "Save Changes"
                    : "Save Society Member"}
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

      {loading && members.length === 0 ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading Society Members...
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white p-10 text-center text-school-muted">
          <Icon
            name="image"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/40"
          />
          <p className="text-base font-medium text-school-navy">
            No society members added yet.
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Society Member&rdquo; above to add a member photograph and name.
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-school-navy/10 pb-3">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Saved Society Members ({members.length})
            </h3>
            <span className="text-xs text-school-muted">
              Drag rows or use arrows to reorder
            </span>
          </div>

          <div className="divide-y divide-school-navy/10">
            {members.map((member, index) => (
              <div
                key={member.id}
                draggable={!isSaving && !isActionBusy}
                onDragStart={() => setDraggedId(member.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnMember(member.id)}
                onDragEnd={() => setDraggedId(null)}
                className={`flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center ${
                  draggedId === member.id ? "opacity-50" : ""
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <div className="flex aspect-[4/5] w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream">
                    {member.imageUrl ? (
                      <img
                        src={member.imageUrl}
                        alt={member.memberName}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <Icon
                        name="user"
                        className="h-6 w-6 text-school-muted"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="break-words font-serif text-base font-bold text-school-navy sm:text-lg">
                        {member.memberName}
                      </h4>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(member)}
                        disabled={isActionBusy || isSaving}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          member.isActive
                            ? "bg-green-100 text-green-800 hover:bg-green-200"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                        }`}
                        title="Toggle active status"
                      >
                        {member.isActive ? "Active" : "Inactive"}
                      </button>
                    </div>
                    <p className="mt-1 text-xs font-medium text-school-muted/80">
                      Display Order: {member.displayOrder}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <div className="flex items-center gap-1 rounded-lg border border-school-navy/10 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "up")}
                      disabled={index === 0 || isActionBusy || isSaving}
                      aria-label={`Move ${member.memberName} up`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "down")}
                      disabled={
                        index === members.length - 1 || isActionBusy || isSaving
                      }
                      aria-label={`Move ${member.memberName} down`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4 rotate-180" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(member)}
                    disabled={isActionBusy || isSaving}
                    className="rounded-lg bg-school-cream px-3 py-1.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold/20 disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(member)}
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

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-society-member-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="delete-society-member-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Delete Society Member?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Are you sure you want to delete{" "}
              <strong className="text-school-navy">
                {deleteTarget.memberName}
              </strong>
              ? This entry and its photograph will be removed from the public Home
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
