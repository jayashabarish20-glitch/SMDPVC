import { useEffect, useRef, useState } from "react";
import { useInfrastructureGallery } from "../../hooks/useInfrastructureGallery";
import {
  addClassesPhotos,
  addLaboratoryPhotos,
  createLaboratory,
  deleteInfrastructurePhoto,
  deleteLaboratory,
  reorderClassesPhotos,
  reorderLaboratories,
  reorderLaboratoryPhotos,
  replaceInfrastructurePhotoFile,
  saveClassesSettings,
  updateInfrastructurePhotoCaption,
  updateLaboratory,
  type InfrastructureLaboratory,
  type InfrastructurePhoto,
} from "../../services/infrastructureContentApi";
import { validateImageFile } from "../../utils/imageUpload";
import { useSingleFlight } from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

type AdminTab = "classes" | "laboratory";

interface StagedFile {
  key: string;
  file: File;
  previewUrl: string;
  altText: string;
}

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function revokeStagedUrls(items: StagedFile[]) {
  for (const item of items) {
    URL.revokeObjectURL(item.previewUrl);
  }
}

function stageSelectedFiles(
  fileList: FileList | null,
  existing: StagedFile[],
): { next: StagedFile[]; error: string | null } {
  if (!fileList || fileList.length === 0) {
    return { next: existing, error: null };
  }
  const added: StagedFile[] = [];
  for (const file of Array.from(fileList)) {
    const err = validateImageFile(file);
    if (err) {
      revokeStagedUrls(added);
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

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export function InfrastructureGalleryManager() {
  const { classes, laboratories, isLoading, error, reload } =
    useInfrastructureGallery("admin");

  const [activeTab, setActiveTab] = useState<AdminTab>("classes");
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const busyLock = useSingleFlight();
  const isBusy = busyLock.isLocked;

  // Classes heading/description state
  const [classesTitle, setClassesTitle] = useState("Classes");
  const [classesDescription, setClassesDescription] = useState("");
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [classesChanged, setClassesChanged] = useState(false);

  // Staged uploads for Classes
  const [stagedClassesPhotos, setStagedClassesPhotos] = useState<StagedFile[]>([]);
  const classesFileInputRef = useRef<HTMLInputElement>(null);

  // Create Laboratory state
  const [newLabName, setNewLabName] = useState("");
  const [newLabDescription, setNewLabDescription] = useState("");
  const [stagedNewLabPhotos, setStagedNewLabPhotos] = useState<StagedFile[]>([]);
  const newLabFileInputRef = useRef<HTMLInputElement>(null);

  // Per-lab staged uploads, editing, and delete confirmation
  const [labStagedPhotos, setLabStagedPhotos] = useState<
    Record<string, StagedFile[]>
  >({});
  const [editingLabId, setEditingLabId] = useState<string | null>(null);
  const [editLabName, setEditLabName] = useState("");
  const [editLabDescription, setEditLabDescription] = useState("");
  const [confirmDeleteLabId, setConfirmDeleteLabId] = useState<string | null>(
    null,
  );

  // Shared replace-photo file input
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetMediaIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoading && !classesLoaded) {
      setClassesTitle(classes.title || "Classes");
      setClassesDescription(classes.description || "");
      setClassesLoaded(true);
    }
  }, [classes.description, classes.title, classesLoaded, isLoading]);

  // Revoke any dangling object URLs on unmount
  const stagedCleanupRef = useRef<{
    classes: StagedFile[];
    newLab: StagedFile[];
    labs: Record<string, StagedFile[]>;
  }>({ classes: [], newLab: [], labs: {} });
  stagedCleanupRef.current = {
    classes: stagedClassesPhotos,
    newLab: stagedNewLabPhotos,
    labs: labStagedPhotos,
  };
  useEffect(() => {
    return () => {
      revokeStagedUrls(stagedCleanupRef.current.classes);
      revokeStagedUrls(stagedCleanupRef.current.newLab);
      Object.values(stagedCleanupRef.current.labs).forEach(revokeStagedUrls);
    };
  }, []);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  // ── Classes handlers ───────────────────────────────────────────────────────

  const handleSaveClassesDetails = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    if (!classesTitle.trim()) {
      setActionError("Classes category heading cannot be empty.");
      return;
    }
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await saveClassesSettings(classesTitle, classesDescription);
        setClassesChanged(false);
        await reload();
        flashStatus("Classes heading and details saved.");
      } catch (cause) {
        setActionError(
          errorMessage(cause, "Failed to save Classes category details."),
        );
      }
    });
  };

  const handleUploadClassesPhotos = async () => {
    if (stagedClassesPhotos.length === 0) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await addClassesPhotos(
          stagedClassesPhotos.map((item) => ({
            file: item.file,
            altText: item.altText,
          })),
          classesTitle.trim() || "Classes",
        );
        revokeStagedUrls(stagedClassesPhotos);
        setStagedClassesPhotos([]);
        await reload();
        flashStatus("Classroom photo(s) uploaded.");
      } catch (cause) {
        setActionError(
          errorMessage(cause, "Failed to upload classroom photos."),
        );
      }
    });
  };

  const handleReorderClasses = async (orderedIds: string[]) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await reorderClassesPhotos(orderedIds);
        await reload();
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to save photo order."));
        await reload();
      }
    });
  };

  // ── Laboratory handlers ────────────────────────────────────────────────────

  const handleCreateLaboratory = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    const cleanedName = newLabName.trim();
    if (!cleanedName) {
      setActionError("Laboratory name is required.");
      return;
    }
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        const created = await createLaboratory(cleanedName, newLabDescription);
        if (stagedNewLabPhotos.length > 0) {
          await addLaboratoryPhotos(
            created.id,
            created.name,
            stagedNewLabPhotos.map((item) => ({
              file: item.file,
              altText: item.altText,
            })),
          );
          revokeStagedUrls(stagedNewLabPhotos);
          setStagedNewLabPhotos([]);
        }
        setNewLabName("");
        setNewLabDescription("");
        await reload();
        flashStatus(`Laboratory "${created.name}" created.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to create laboratory."));
        await reload();
      }
    });
  };

  const handleStartEditLab = (lab: InfrastructureLaboratory) => {
    setEditingLabId(lab.id);
    setEditLabName(lab.name);
    setEditLabDescription(lab.description);
    setActionError(null);
  };

  const handleSaveEditLab = async (labId: string) => {
    if (!editLabName.trim()) {
      setActionError("Laboratory name cannot be empty.");
      return;
    }
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await updateLaboratory(labId, {
          name: editLabName,
          description: editLabDescription,
        });
        setEditingLabId(null);
        await reload();
        flashStatus("Laboratory updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update laboratory."));
      }
    });
  };

  const handleDeleteLab = async (lab: InfrastructureLaboratory) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      setConfirmDeleteLabId(null);
      try {
        await deleteLaboratory(lab.id);
        const queued = labStagedPhotos[lab.id];
        if (queued) {
          revokeStagedUrls(queued);
          setLabStagedPhotos((prev) => {
            const copy = { ...prev };
            delete copy[lab.id];
            return copy;
          });
        }
        await reload();
        flashStatus(`Laboratory "${lab.name}" deleted.`);
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete laboratory."));
        await reload();
      }
    });
  };

  const handleMoveLab = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= laboratories.length) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      const reordered = [...laboratories];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, moved);
      try {
        await reorderLaboratories(reordered.map((l) => l.id));
        await reload();
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder laboratories."));
        await reload();
      }
    });
  };

  const handleUploadLabPhotos = async (lab: InfrastructureLaboratory) => {
    const staged = labStagedPhotos[lab.id] ?? [];
    if (staged.length === 0) return;
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await addLaboratoryPhotos(
          lab.id,
          lab.name,
          staged.map((item) => ({
            file: item.file,
            altText: item.altText,
          })),
        );
        revokeStagedUrls(staged);
        setLabStagedPhotos((prev) => ({ ...prev, [lab.id]: [] }));
        await reload();
        flashStatus(`Photo(s) added to ${lab.name}.`);
      } catch (cause) {
        setActionError(
          errorMessage(cause, `Failed to upload photos for ${lab.name}.`),
        );
      }
    });
  };

  const handleReorderLabPhotos = async (labId: string, orderedIds: string[]) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await reorderLaboratoryPhotos(labId, orderedIds);
        await reload();
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to reorder photos."));
        await reload();
      }
    });
  };

  // ── Shared photo edit/replace/delete handlers ──────────────────────────────

  const handleEditCaption = async (imageId: string, altText: string) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await updateInfrastructurePhotoCaption(imageId, altText);
        await reload();
        flashStatus("Photo details updated.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to update photo caption."));
      }
    });
  };

  const handleTriggerReplace = (mediaId: string) => {
    if (busyLock.inFlightRef.current) return;
    replaceTargetMediaIdRef.current = mediaId;
    replaceInputRef.current?.click();
  };

  const handleReplaceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    const mediaId = replaceTargetMediaIdRef.current;
    if (replaceInputRef.current) replaceInputRef.current.value = "";
    replaceTargetMediaIdRef.current = null;
    if (!file || !mediaId) return;

    const validationErr = validateImageFile(file);
    if (validationErr) {
      setActionError(validationErr.message);
      return;
    }

    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await replaceInfrastructurePhotoFile(mediaId, file);
        await reload();
        flashStatus("Photo replaced.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to replace photo."));
      }
    });
  };

  const handleDeletePhoto = async (imageId: string) => {
    await busyLock.runExclusive(async () => {
      setActionError(null);
      try {
        await deleteInfrastructurePhoto(imageId);
        await reload();
        flashStatus("Photo deleted.");
      } catch (cause) {
        setActionError(errorMessage(cause, "Failed to delete photo."));
        await reload();
      }
    });
  };

  return (
    <div>
      <SectionHeader
        badge="GROUP OF SCHOOLS"
        title="Infrastructure Management"
        description="Manage classroom galleries and dynamic laboratories shown in the Infrastructure section on the Group of Schools homepage."
      />

      {/* Shared hidden replace input */}
      <input
        ref={replaceInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        onChange={handleReplaceFileChange}
        disabled={isBusy}
        className="hidden"
        aria-label="Replace infrastructure photo"
      />

      {/* Category Tabs */}
      <div className="mb-8 flex gap-4 border-b border-school-navy/10">
        {(
          [
            { id: "classes", label: "Classes" },
            { id: "laboratory", label: "Laboratory" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setActionError(null);
            }}
            className={`border-b-2 px-6 py-3 font-semibold transition-colors ${
              activeTab === tab.id
                ? "border-school-gold text-school-navy"
                : "border-transparent text-school-muted hover:text-school-navy"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feedback alerts */}
      {(actionError || error) && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError ?? error}
        </div>
      )}
      {statusMessage && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700"
        >
          ✓ {statusMessage}
        </div>
      )}

      {/* ── CLASSES MANAGEMENT TAB ──────────────────────────────────────────── */}
      {activeTab === "classes" && (
        <div className="space-y-6">
          {/* Category Heading & Description */}
          <form
            onSubmit={handleSaveClassesDetails}
            className="space-y-4 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-serif text-xl font-bold text-school-navy">
                Classes Category Heading
              </h3>
              {classesChanged && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                  Unsaved changes
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="infra-classes-title"
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Category Heading *
              </label>
              <input
                id="infra-classes-title"
                type="text"
                value={classesTitle}
                onChange={(e) => {
                  setClassesTitle(e.target.value);
                  setClassesChanged(true);
                }}
                placeholder="e.g., Higher Secondary Classes"
                className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="infra-classes-desc"
                className="mb-1.5 block text-xs font-semibold text-school-navy"
              >
                Description (optional)
              </label>
              <textarea
                id="infra-classes-desc"
                rows={3}
                value={classesDescription}
                onChange={(e) => {
                  setClassesDescription(e.target.value);
                  setClassesChanged(true);
                }}
                placeholder="Brief overview shown in the Classes infrastructure view."
                className="w-full resize-y rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-2 rounded-lg bg-school-navy px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-school-navy-light disabled:opacity-50"
              >
                <Icon name="save" className="h-4 w-4" />
                Save Category Details
              </button>
            </div>
          </form>

          {/* Classroom Photos */}
          <div className="space-y-6 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-school-navy">
                  Classroom Photographs
                </h3>
                <p className="mt-1 text-xs text-school-muted">
                  Select multiple photos to preview before uploading. Drag cards
                  or use arrows to reorder.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => classesFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="plus" className="h-4 w-4" />
                Select Photos
              </button>
            </div>

            <input
              ref={classesFileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_TYPES}
              disabled={isBusy}
              onChange={(e) => {
                const { next, error: stageErr } = stageSelectedFiles(
                  e.target.files,
                  stagedClassesPhotos,
                );
                if (classesFileInputRef.current) {
                  classesFileInputRef.current.value = "";
                }
                if (stageErr) {
                  setActionError(stageErr);
                  return;
                }
                setActionError(null);
                setStagedClassesPhotos(next);
              }}
              className="hidden"
              aria-label="Select classroom photos"
            />

            {stagedClassesPhotos.length > 0 && (
              <StagedPhotosTray
                staged={stagedClassesPhotos}
                isBusy={isBusy}
                uploadLabel={`Upload ${stagedClassesPhotos.length} Photo${stagedClassesPhotos.length === 1 ? "" : "s"}`}
                onUpdateCaption={(key, altText) =>
                  setStagedClassesPhotos((prev) =>
                    prev.map((item) =>
                      item.key === key ? { ...item, altText } : item,
                    ),
                  )
                }
                onRemove={(key) =>
                  setStagedClassesPhotos((prev) => {
                    const target = prev.find((item) => item.key === key);
                    if (target) revokeStagedUrls([target]);
                    return prev.filter((item) => item.key !== key);
                  })
                }
                onClear={() => {
                  revokeStagedUrls(stagedClassesPhotos);
                  setStagedClassesPhotos([]);
                }}
                onUpload={handleUploadClassesPhotos}
              />
            )}

            {isLoading && classes.photos.length === 0 ? (
              <p className="py-12 text-center text-sm text-school-muted">
                Loading classroom photographs…
              </p>
            ) : (
              <InfrastructurePhotoGrid
                photos={classes.photos}
                isBusy={isBusy}
                emptyMessage="No classroom photos uploaded yet. Click Select Photos to preview and upload."
                onEditCaption={handleEditCaption}
                onReplace={handleTriggerReplace}
                onDelete={handleDeletePhoto}
                onReorder={handleReorderClasses}
              />
            )}
          </div>
        </div>
      )}

      {/* ── LABORATORY MANAGEMENT TAB ───────────────────────────────────────── */}
      {activeTab === "laboratory" && (
        <div className="space-y-8">
          {/* Create New Laboratory */}
          <form
            onSubmit={handleCreateLaboratory}
            className="space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8"
          >
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Add New Laboratory
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-lab-name"
                  className="mb-1.5 block text-xs font-semibold text-school-navy"
                >
                  Laboratory Name *
                </label>
                <input
                  id="new-lab-name"
                  type="text"
                  value={newLabName}
                  onChange={(e) => setNewLabName(e.target.value)}
                  placeholder="e.g., Physics Laboratory"
                  className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-lab-desc"
                  className="mb-1.5 block text-xs font-semibold text-school-navy"
                >
                  Description (optional)
                </label>
                <input
                  id="new-lab-desc"
                  type="text"
                  value={newLabDescription}
                  onChange={(e) => setNewLabDescription(e.target.value)}
                  placeholder="Brief note about lab equipment or focus"
                  className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => newLabFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-school-navy/20 bg-school-cream px-4 py-2 text-xs font-semibold text-school-navy transition-colors hover:border-school-gold disabled:opacity-50"
              >
                <Icon name="image" className="h-4 w-4 text-school-gold" />
                Select Lab Photos (Optional)
              </button>

              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-5 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="plus" className="h-4 w-4" />
                {isBusy ? "Saving…" : "Create Laboratory"}
              </button>
            </div>

            <input
              ref={newLabFileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_TYPES}
              disabled={isBusy}
              onChange={(e) => {
                const { next, error: stageErr } = stageSelectedFiles(
                  e.target.files,
                  stagedNewLabPhotos,
                );
                if (newLabFileInputRef.current) {
                  newLabFileInputRef.current.value = "";
                }
                if (stageErr) {
                  setActionError(stageErr);
                  return;
                }
                setActionError(null);
                setStagedNewLabPhotos(next);
              }}
              className="hidden"
              aria-label="Select photos for new laboratory"
            />

            {stagedNewLabPhotos.length > 0 && (
              <StagedPhotosTray
                staged={stagedNewLabPhotos}
                isBusy={isBusy}
                onUpdateCaption={(key, altText) =>
                  setStagedNewLabPhotos((prev) =>
                    prev.map((item) =>
                      item.key === key ? { ...item, altText } : item,
                    ),
                  )
                }
                onRemove={(key) =>
                  setStagedNewLabPhotos((prev) => {
                    const target = prev.find((item) => item.key === key);
                    if (target) revokeStagedUrls([target]);
                    return prev.filter((item) => item.key !== key);
                  })
                }
                onClear={() => {
                  revokeStagedUrls(stagedNewLabPhotos);
                  setStagedNewLabPhotos([]);
                }}
              />
            )}
          </form>

          {/* Existing Laboratories */}
          {isLoading && laboratories.length === 0 ? (
            <p className="py-12 text-center text-sm text-school-muted">
              Loading laboratories…
            </p>
          ) : laboratories.length === 0 ? (
            <div className="rounded-2xl border border-school-navy/10 bg-school-cream-alt p-8 text-center text-sm text-school-muted">
              No laboratories created yet. Use the form above to add your first
              laboratory.
            </div>
          ) : (
            <div className="space-y-6">
              {laboratories.map((lab, labIndex) => {
                const stagedForLab = labStagedPhotos[lab.id] ?? [];
                const isEditing = editingLabId === lab.id;
                const isConfirmingDelete = confirmDeleteLabId === lab.id;

                return (
                  <div
                    key={lab.id}
                    className="space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8"
                  >
                    {/* Lab Header */}
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-school-navy/10 pb-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h4 className="font-serif text-xl font-bold text-school-navy">
                            {lab.name}
                          </h4>
                          <span className="rounded-full bg-school-cream px-3 py-0.5 text-xs font-semibold text-school-muted">
                            {lab.photos.length}{" "}
                            {lab.photos.length === 1 ? "Photo" : "Photos"}
                          </span>
                        </div>
                        {lab.description && !isEditing && (
                          <p className="mt-1.5 text-sm text-school-muted">
                            {lab.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {laboratories.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy || labIndex === 0}
                              onClick={() => handleMoveLab(labIndex, -1)}
                              className="rounded-lg border border-school-navy/15 px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                              title="Move laboratory up"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={
                                isBusy || labIndex === laboratories.length - 1
                              }
                              onClick={() => handleMoveLab(labIndex, 1)}
                              className="rounded-lg border border-school-navy/15 px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                              title="Move laboratory down"
                            >
                              ↓
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStartEditLab(lab)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-school-navy/15 px-3 py-1.5 text-xs font-semibold text-school-navy hover:border-school-gold disabled:opacity-50"
                        >
                          <Icon name="pencil" className="h-3.5 w-3.5" />
                          Edit Name
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteLabId(lab.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />
                          Delete Lab
                        </button>
                      </div>
                    </div>

                    {/* Delete Lab Confirmation */}
                    {isConfirmingDelete && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
                        <p className="text-sm font-medium text-red-800">
                          Delete <strong>{lab.name}</strong> and its{" "}
                          {lab.photos.length} associated photo
                          {lab.photos.length === 1 ? "" : "s"}? This cannot be
                          undone.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteLab(lab)}
                            className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteLabId(null)}
                            className="rounded-lg border border-school-navy/20 bg-white px-4 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Edit Lab Name & Description */}
                    {isEditing && (
                      <div className="space-y-3 rounded-xl border border-school-gold/40 bg-school-cream p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-school-navy">
                              Laboratory Name *
                            </label>
                            <input
                              type="text"
                              value={editLabName}
                              onChange={(e) => setEditLabName(e.target.value)}
                              className="w-full rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-school-navy">
                              Description
                            </label>
                            <input
                              type="text"
                              value={editLabDescription}
                              onChange={(e) =>
                                setEditLabDescription(e.target.value)
                              }
                              className="w-full rounded-lg border border-school-navy/20 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveEditLab(lab.id)}
                            className="rounded-lg bg-school-navy px-4 py-1.5 text-xs font-semibold text-white hover:bg-school-navy-light disabled:opacity-50"
                          >
                            Save Changes
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setEditingLabId(null)}
                            className="rounded-lg border border-school-navy/20 bg-white px-4 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Add Multiple Photos to This Lab */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-school-muted">
                        Laboratory Photographs
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy transition-colors hover:bg-school-gold-hover">
                        <Icon name="plus" className="h-4 w-4" />
                        Add Photos
                        <input
                          type="file"
                          multiple
                          accept={ACCEPTED_TYPES}
                          disabled={isBusy}
                          onChange={(e) => {
                            const { next, error: stageErr } =
                              stageSelectedFiles(
                                e.target.files,
                                stagedForLab,
                              );
                            e.target.value = "";
                            if (stageErr) {
                              setActionError(stageErr);
                              return;
                            }
                            setActionError(null);
                            setLabStagedPhotos((prev) => ({
                              ...prev,
                              [lab.id]: next,
                            }));
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {stagedForLab.length > 0 && (
                      <StagedPhotosTray
                        staged={stagedForLab}
                        isBusy={isBusy}
                        uploadLabel={`Upload ${stagedForLab.length} Photo${stagedForLab.length === 1 ? "" : "s"}`}
                        onUpdateCaption={(key, altText) =>
                          setLabStagedPhotos((prev) => ({
                            ...prev,
                            [lab.id]: (prev[lab.id] ?? []).map((item) =>
                              item.key === key ? { ...item, altText } : item,
                            ),
                          }))
                        }
                        onRemove={(key) =>
                          setLabStagedPhotos((prev) => {
                            const list = prev[lab.id] ?? [];
                            const target = list.find((item) => item.key === key);
                            if (target) revokeStagedUrls([target]);
                            return {
                              ...prev,
                              [lab.id]: list.filter((item) => item.key !== key),
                            };
                          })
                        }
                        onClear={() => {
                          revokeStagedUrls(stagedForLab);
                          setLabStagedPhotos((prev) => ({
                            ...prev,
                            [lab.id]: [],
                          }));
                        }}
                        onUpload={() => handleUploadLabPhotos(lab)}
                      />
                    )}

                    <InfrastructurePhotoGrid
                      photos={lab.photos}
                      isBusy={isBusy}
                      emptyMessage={`No photos uploaded for ${lab.name} yet. Click Add Photos to select and preview images.`}
                      onEditCaption={handleEditCaption}
                      onReplace={handleTriggerReplace}
                      onDelete={handleDeletePhoto}
                      onReorder={(orderedIds) =>
                        handleReorderLabPhotos(lab.id, orderedIds)
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Shared Preview-Before-Upload Tray ────────────────────────────────────────

function StagedPhotosTray({
  staged,
  isBusy,
  uploadLabel,
  onUpdateCaption,
  onRemove,
  onClear,
  onUpload,
}: {
  staged: StagedFile[];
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
              onChange={(e) => onUpdateCaption(item.key, e.target.value)}
              placeholder="Optional caption"
              className="mt-1.5 w-full rounded border border-school-navy/15 px-2.5 py-1 text-xs text-school-navy focus:border-school-gold focus:outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Shared Saved Photo Grid (Edit, Replace, Reorder, Delete) ─────────────────

function InfrastructurePhotoGrid({
  photos,
  isBusy,
  emptyMessage,
  onEditCaption,
  onReplace,
  onDelete,
  onReorder,
}: {
  photos: InfrastructurePhoto[];
  isBusy: boolean;
  emptyMessage: string;
  onEditCaption: (imageId: string, altText: string) => Promise<void>;
  onReplace: (mediaId: string) => void;
  onDelete: (imageId: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (photos.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-school-navy/15 px-6 py-12 text-center">
        <Icon
          name="image"
          className="mx-auto mb-2.5 h-9 w-9 text-school-gold/45"
        />
        <p className="text-sm text-school-muted">{emptyMessage}</p>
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

        return (
          <div
            key={photo.id}
            draggable={!isBusy && !isEditingCaption}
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
                      onClick={() => onReplace(photo.mediaId)}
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
