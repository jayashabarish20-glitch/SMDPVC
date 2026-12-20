import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cleanupUnusedMedia,
  createTeacher,
  deleteTeacher,
  fetchAdminTeachers,
  getTeacherSectionLabel,
  reorderTeachers,
  TEACHER_SECTIONS,
  updateTeacher,
  type Teacher,
  type TeacherSchoolSection,
} from "../../services/teachersApi";
import { validateImageFile } from "../../utils/imageUpload";
import {
  useSingleFlight,
  useUploadOnceCache,
} from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface TeacherFormState {
  schoolSection: TeacherSchoolSection;
  teacherName: string;
  qualification: string;
  displayOrder: string;
  isActive: boolean;
  existingMediaId: string | null;
  existingImageUrl: string | null;
  pendingFile: File | null;
  pendingPreviewUrl: string | null;
}

interface TeachersManagerProps {
  selectedSection?: TeacherSchoolSection;
  onSectionChange?: (section: TeacherSchoolSection) => void;
}

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function emptyFormState(
  schoolSection: TeacherSchoolSection,
  defaultOrder: number,
): TeacherFormState {
  return {
    schoolSection,
    teacherName: "",
    qualification: "",
    displayOrder: String(defaultOrder),
    isActive: true,
    existingMediaId: null,
    existingImageUrl: null,
    pendingFile: null,
    pendingPreviewUrl: null,
  };
}

export function TeachersManager({
  selectedSection: controlledSection,
  onSectionChange,
}: TeachersManagerProps) {
  const [internalSection, setInternalSection] =
    useState<TeacherSchoolSection>(controlledSection ?? "nursery");
  const currentSection = controlledSection ?? internalSection;

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [formState, setFormState] = useState<TeacherFormState>(() =>
    emptyFormState(currentSection, 0),
  );
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const submitLock = useSingleFlight();
  const actionLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const { resetAll: resetMediaCache } = mediaCache;
  const isUploading = mediaCache.isUploadingMedia;
  const isSaving = submitLock.isLocked;
  const isActionBusy = actionLock.isLocked;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const unsavedUploadedMediaIdRef = useRef<string | null>(null);
  const loadRequestSeqRef = useRef(0);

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

  const loadTeachers = useCallback(async (section: TeacherSchoolSection) => {
    const seq = ++loadRequestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchAdminTeachers(section);
      if (seq === loadRequestSeqRef.current) {
        setTeachers(data);
        setError(null);
      }
    } catch (err) {
      if (seq === loadRequestSeqRef.current) {
        setError(
          err instanceof Error ? err.message : "Failed to load teachers.",
        );
      }
    } finally {
      if (seq === loadRequestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void cleanupOrphanedUpload();
    resetMediaCache();
    revokePendingPreview();
    setIsFormOpen(false);
    setEditingTeacherId(null);
    setDeleteTarget(null);
    setSearchQuery("");
    setFormState(emptyFormState(currentSection, 0));
    if (fileInputRef.current) fileInputRef.current.value = "";
    void loadTeachers(currentSection);
  }, [
    cleanupOrphanedUpload,
    currentSection,
    loadTeachers,
    resetMediaCache,
    revokePendingPreview,
  ]);

  const handleSelectSectionTab = (nextSection: TeacherSchoolSection) => {
    if (
      nextSection === currentSection ||
      submitLock.inFlightRef.current ||
      mediaCache.uploadingFileRef.current ||
      actionLock.inFlightRef.current
    ) {
      return;
    }
    setInternalSection(nextSection);
    onSectionChange?.(nextSection);
  };

  const handleOpenCreate = () => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingTeacherId(null);
    setFormState(emptyFormState(currentSection, teachers.length));
    setIsFormOpen(true);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenEdit = (teacher: Teacher) => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) {
      return;
    }
    void cleanupOrphanedUpload();
    mediaCache.resetAll();
    revokePendingPreview();
    setEditingTeacherId(teacher.id);
    setFormState({
      schoolSection: teacher.schoolSection,
      teacherName: teacher.teacherName,
      qualification: teacher.qualification,
      displayOrder: String(teacher.displayOrder),
      isActive: teacher.isActive,
      existingMediaId: teacher.mediaId,
      existingImageUrl: teacher.imageUrl,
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
    setEditingTeacherId(null);
    setFormState(emptyFormState(currentSection, teachers.length));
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
      const cleanedName = formState.teacherName.trim();
      const cleanedQualification = formState.qualification.trim();
      const parsedOrder = Number.parseInt(formState.displayOrder, 10);

      if (!cleanedName) {
        setError("Teacher Name is required.");
        return;
      }
      if (!cleanedQualification) {
        setError("Degree / Qualification is required.");
        return;
      }
      if (!editingTeacherId && !formState.pendingFile) {
        setError("Please upload a Teacher Photo.");
        return;
      }
      if (
        editingTeacherId &&
        !formState.pendingFile &&
        !formState.existingMediaId
      ) {
        setError("Please upload a Teacher Photo.");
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
        const targetSection = formState.schoolSection;

        if (editingTeacherId) {
          await updateTeacher(editingTeacherId, {
            schoolSection: targetSection,
            teacherName: cleanedName,
            qualification: cleanedQualification,
            displayOrder: parsedOrder,
            isActive: formState.isActive,
            mediaId: resolvedMediaId,
            idempotencyKey: saveKey,
          });
        } else {
          await createTeacher({
            schoolSection: targetSection,
            teacherName: cleanedName,
            qualification: cleanedQualification,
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
        const wasEditing = Boolean(editingTeacherId);
        setEditingTeacherId(null);
        if (fileInputRef.current) fileInputRef.current.value = "";

        if (targetSection !== currentSection) {
          setInternalSection(targetSection);
          onSectionChange?.(targetSection);
          await loadTeachers(targetSection);
        } else {
          await loadTeachers(currentSection);
        }

        const sectionName = getTeacherSectionLabel(targetSection);
        flashSuccess(
          wasEditing
            ? `Teacher "${cleanedName}" updated in ${sectionName}.`
            : `Teacher "${cleanedName}" added to ${sectionName}.`,
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save teacher record.",
        );
      }
    });
  };

  const handleToggleActive = async (teacher: Teacher) => {
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        const nextActive = !teacher.isActive;
        await updateTeacher(teacher.id, { isActive: nextActive });
        await loadTeachers(currentSection);
        flashSuccess(
          `Teacher "${teacher.teacherName}" marked as ${nextActive ? "Active" : "Inactive"}.`,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to update teacher status.",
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
        await deleteTeacher(target.id);
        setDeleteTarget(null);
        if (editingTeacherId === target.id) {
          void cleanupOrphanedUpload();
          mediaCache.resetAll();
          revokePendingPreview();
          setIsFormOpen(false);
          setEditingTeacherId(null);
        }
        await loadTeachers(currentSection);
        flashSuccess(`Teacher "${target.teacherName}" deleted successfully.`);
      } catch (err) {
        setDeleteTarget(null);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to delete teacher record.",
        );
      }
    });
  };

  const persistReorder = async (reordered: Teacher[]) => {
    await actionLock.runExclusive(async () => {
      const previous = teachers;
      setTeachers(reordered);
      try {
        setError(null);
        const updated = await reorderTeachers(
          currentSection,
          reordered.map((t) => t.id),
        );
        setTeachers(updated);
        flashSuccess("Teacher display order updated.");
      } catch (err) {
        setTeachers(previous);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save teacher display order.",
        );
      }
    });
  };

  const handleMoveOrder = (index: number, direction: "up" | "down") => {
    if (
      actionLock.inFlightRef.current ||
      isSaving ||
      searchQuery.trim() !== ""
    ) {
      return;
    }
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= teachers.length) return;

    const reordered = [...teachers];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    void persistReorder(reordered);
  };

  const handleDropOnTeacher = (targetId: string) => {
    if (
      !draggedId ||
      draggedId === targetId ||
      actionLock.inFlightRef.current ||
      isSaving ||
      searchQuery.trim() !== ""
    ) {
      setDraggedId(null);
      return;
    }

    const fromIndex = teachers.findIndex((t) => t.id === draggedId);
    const toIndex = teachers.findIndex((t) => t.id === targetId);
    setDraggedId(null);
    if (fromIndex === -1 || toIndex === -1) return;

    const reordered = [...teachers];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    void persistReorder(reordered);
  };

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (teacher) =>
        teacher.teacherName.toLowerCase().includes(q) ||
        teacher.qualification.toLowerCase().includes(q),
    );
  }, [searchQuery, teachers]);

  const currentSectionLabel = getTeacherSectionLabel(currentSection);
  const previewImageUrl =
    formState.pendingPreviewUrl ?? formState.existingImageUrl;
  const isFiltered = searchQuery.trim() !== "";

  return (
    <div>
      <SectionHeader
        badge={currentSectionLabel.toUpperCase()}
        title="Teachers Directory"
        description={`Manage teachers, photographs, and qualifications for ${currentSectionLabel}.`}
      />

      {/* School Section Selector */}
      <div
        role="tablist"
        aria-label="School section for teachers"
        className="mb-6 flex flex-wrap gap-2 rounded-xl border border-school-navy/10 bg-white p-1.5 shadow-xs"
      >
        {TEACHER_SECTIONS.map((section) => {
          const isSelected = section.key === currentSection;
          return (
            <button
              key={section.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelectSectionTab(section.key)}
              disabled={isSaving || isUploading || isActionBusy}
              className={`flex-1 min-w-[140px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
                isSelected
                  ? "bg-school-navy text-white shadow-xs"
                  : "text-school-muted hover:bg-school-cream hover:text-school-navy"
              }`}
            >
              {section.label}
            </button>
          );
        })}
      </div>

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
            Add Teacher
          </button>
          {teachers.length > 0 && (
            <span className="text-xs font-medium text-school-muted">
              {teachers.length}{" "}
              {teachers.length === 1 ? "teacher" : "teachers"} in{" "}
              {currentSectionLabel}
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
              {editingTeacherId ? "Edit Teacher" : "Add Teacher"}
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

          {/* 1. School Section */}
          <div>
            <label
              htmlFor="teacher-section-select"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              School Section <span className="text-red-600">*</span>
            </label>
            <select
              id="teacher-section-select"
              value={formState.schoolSection}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                const nextSec = e.target.value as TeacherSchoolSection;
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  schoolSection: nextSec,
                }));
              }}
              className="w-full rounded-lg border border-school-navy/15 bg-white px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            >
              {TEACHER_SECTIONS.map((section) => (
                <option key={section.key} value={section.key}>
                  {section.label}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Teacher Name */}
          <div>
            <label
              htmlFor="teacher-name-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Teacher Name <span className="text-red-600">*</span>
            </label>
            <input
              id="teacher-name-input"
              type="text"
              required
              maxLength={200}
              value={formState.teacherName}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  teacherName: e.target.value,
                }));
              }}
              placeholder="Enter teacher's full name"
              className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* 3. Degree / Qualification */}
          <div>
            <label
              htmlFor="teacher-qualification-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Degree / Qualification <span className="text-red-600">*</span>
            </label>
            <input
              id="teacher-qualification-input"
              type="text"
              required
              maxLength={300}
              value={formState.qualification}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState((prev) => ({
                  ...prev,
                  qualification: e.target.value,
                }));
              }}
              placeholder="e.g., M.Sc., B.Ed."
              className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          {/* 4. Teacher Photo */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-school-navy">
              Teacher Photo <span className="text-red-600">*</span>
            </label>
            <p className="mb-2.5 text-xs text-school-muted">
              Portrait photo recommended · JPG, PNG, WebP · Max 5 MB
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
                    : "Choose Teacher Photo"}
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
              aria-label="Teacher Photo file input"
            />

            {previewImageUrl && (
              <div className="mt-4 w-36">
                <div className="aspect-[4/5] w-full overflow-hidden rounded-xl border border-school-navy/15 bg-school-cream">
                  <img
                    src={previewImageUrl}
                    alt={formState.teacherName.trim() || "Teacher photo preview"}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5. Display Order & Active Status */}
          <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
            <div>
              <label
                htmlFor="teacher-display-order-input"
                className="mb-1.5 block text-sm font-semibold text-school-navy"
              >
                Display Order
              </label>
              <input
                id="teacher-display-order-input"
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
                  : editingTeacherId
                    ? "Save Changes"
                    : "Save Teacher"}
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

      {loading && teachers.length === 0 ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading {currentSectionLabel} teachers...
        </div>
      ) : teachers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white p-10 text-center text-school-muted">
          <Icon
            name="user"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/40"
          />
          <p className="text-base font-medium text-school-navy">
            No teachers added for {currentSectionLabel} yet.
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Teacher&rdquo; above to add a teacher photo, name,
            and degree / qualification.
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-school-navy/10 pb-3">
            <div>
              <h3 className="font-serif text-xl font-bold text-school-navy">
                {currentSectionLabel} Teachers ({teachers.length})
              </h3>
              <p className="text-xs text-school-muted">
                {isFiltered
                  ? "Clear search to drag rows or use arrows to reorder"
                  : "Drag rows or use arrows to reorder"}
              </p>
            </div>

            <div className="w-full sm:w-64">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or qualification..."
                aria-label="Search teachers"
                className="w-full rounded-lg border border-school-navy/15 px-3 py-1.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
              />
            </div>
          </div>

          {filteredTeachers.length === 0 ? (
            <p className="py-6 text-center text-sm text-school-muted">
              No teachers matched &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-school-navy/10">
              {filteredTeachers.map((teacher, index) => (
                <div
                  key={teacher.id}
                  data-testid="admin-teacher-row"
                  draggable={!isSaving && !isActionBusy && !isFiltered}
                  onDragStart={() => setDraggedId(teacher.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnTeacher(teacher.id)}
                  onDragEnd={() => setDraggedId(null)}
                  className={`flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center ${
                    draggedId === teacher.id ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream sm:w-16">
                      {teacher.imageUrl ? (
                        <img
                          src={teacher.imageUrl}
                          alt={teacher.teacherName}
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-school-muted">
                          <Icon name="user" className="h-6 w-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="break-words font-serif text-base font-bold text-school-navy sm:text-lg">
                          {teacher.teacherName}
                        </h4>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(teacher)}
                          disabled={isActionBusy || isSaving}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            teacher.isActive
                              ? "bg-green-100 text-green-800 hover:bg-green-200"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                          }`}
                          title="Toggle active status"
                        >
                          {teacher.isActive ? "Active" : "Inactive"}
                        </button>
                      </div>
                      <p className="mt-0.5 break-words text-sm font-medium text-school-gold-hover">
                        {teacher.qualification}
                      </p>
                      <p className="mt-1 text-xs font-medium text-school-muted/80">
                        Display Order: {teacher.displayOrder}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    {!isFiltered && (
                      <div className="flex items-center gap-1 rounded-lg border border-school-navy/10 p-0.5">
                        <button
                          type="button"
                          onClick={() => handleMoveOrder(index, "up")}
                          disabled={index === 0 || isActionBusy || isSaving}
                          aria-label={`Move ${teacher.teacherName} up`}
                          className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                        >
                          <Icon name="up" className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveOrder(index, "down")}
                          disabled={
                            index === teachers.length - 1 ||
                            isActionBusy ||
                            isSaving
                          }
                          aria-label={`Move ${teacher.teacherName} down`}
                          className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                        >
                          <Icon name="up" className="h-4 w-4 rotate-180" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(teacher)}
                      disabled={isActionBusy || isSaving}
                      className="rounded-lg bg-school-cream px-3 py-1.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold/20 disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(teacher)}
                      disabled={isActionBusy || isSaving}
                      className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-teacher-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="delete-teacher-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Delete Teacher?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Are you sure you want to delete{" "}
              <strong className="text-school-navy">
                {deleteTarget.teacherName}
              </strong>{" "}
              ({deleteTarget.qualification})? This teacher record and photo will
              be removed from {getTeacherSectionLabel(deleteTarget.schoolSection)}.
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
