import { useEffect, useRef, useState } from 'react';
import type { Topper } from '../../hooks/useToppers';
import { useAdminToppers } from '../../hooks/useToppers';
import { validateImageFile } from '../../utils/imageUpload';
import {
  useSingleFlight,
  useUploadOnceCache,
} from '../../utils/submissionGuard';
import {
  parsePositiveOverallRank,
  sortOverallToppers,
} from '../../utils/topperSorting';
import { Icon } from '../Icon';
import { SectionHeader } from './SectionHeader';

interface SchoolOverallToppersManagerProps {
  gradeLevel: 'nursery' | 'primary';
}

interface TopperFormState {
  student_name: string;
  rank: string;
  score: string;
  academic_year: string;
  achievement: string;
  media_id: string | null;
  imageFile: File | null;
  imagePreviewUrl: string | null;
}

const SECTION_META: Record<
  'nursery' | 'primary',
  { badge: string; title: string; description: string }
> = {
  nursery: {
    badge: 'NURSERY AND PRIMARY PAGE',
    title: 'Nursery – Overall Toppers',
    description:
      'Add, edit, and delete Nursery Overall Toppers shown below the Academic Calendar on /nursery. Multiple students may share the same rank.',
  },
  primary: {
    badge: 'PRIMARY PAGE',
    title: 'Primary – Overall Toppers',
    description:
      'Add, edit, and delete Primary Overall Toppers shown below the Academic Calendar on /primary. Multiple students may share the same rank.',
  },
};

function createEmptyFormState(): TopperFormState {
  return {
    student_name: '',
    rank: '',
    score: '',
    academic_year: new Date().getFullYear().toString(),
    achievement: '',
    media_id: null,
    imageFile: null,
    imagePreviewUrl: null,
  };
}

export function SchoolOverallToppersManager({
  gradeLevel,
}: SchoolOverallToppersManagerProps) {
  const meta = SECTION_META[gradeLevel];
  const { toppers, loading, error, addTopper, updateTopper, deleteTopper } =
    useAdminToppers(gradeLevel);

  const [showForm, setShowForm] = useState(false);
  const [editingTopperId, setEditingTopperId] = useState<string | null>(null);
  const [formData, setFormData] = useState<TopperFormState>(createEmptyFormState);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const submitLock = useSingleFlight();
  const deleteLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const isSubmitting = submitLock.isLocked || mediaCache.isUploadingMedia;
  const isBusy = isSubmitting || deleteLock.isLocked || loading;

  const revokePreviewObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokePreviewObjectUrl();
    };
  }, []);

  const overallToppers = sortOverallToppers(
    toppers.filter(
      (t) =>
        t.grade_level === gradeLevel &&
        t.rank !== null &&
        t.rank !== undefined &&
        t.subject === null,
    ),
  );

  const resetForm = () => {
    revokePreviewObjectUrl();
    mediaCache.resetAll();
    setFormData(createEmptyFormState());
    setEditingTopperId(null);
    setShowForm(false);
    setFormError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAddClick = () => {
    revokePreviewObjectUrl();
    mediaCache.resetAll();
    setFormData(createEmptyFormState());
    setEditingTopperId(null);
    setFormError(null);
    setStatusMessage(null);
    setShowForm(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleEditClick = (topper: Topper) => {
    revokePreviewObjectUrl();
    mediaCache.resetAll();
    setFormData({
      student_name: topper.student_name,
      rank:
        topper.rank !== null && topper.rank !== undefined
          ? String(topper.rank)
          : '',
      score: topper.score,
      academic_year:
        topper.academic_year || new Date().getFullYear().toString(),
      achievement: topper.achievement || '',
      media_id: topper.media_id,
      imageFile: null,
      imagePreviewUrl: topper.media?.imageUrl || null,
    });
    setEditingTopperId(topper.id);
    setFormError(null);
    setStatusMessage(null);
    setShowForm(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || submitLock.inFlightRef.current) {
      return;
    }

    const validationError = validateImageFile(file);
    if (validationError) {
      setFormError(validationError.message);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    revokePreviewObjectUrl();
    mediaCache.invalidateFile();
    mediaCache.resetSaveKey();
    const previewUrl = URL.createObjectURL(file);
    objectUrlRef.current = previewUrl;

    setFormError(null);
    setFormData((prev) => ({
      ...prev,
      imageFile: file,
      imagePreviewUrl: previewUrl,
    }));
  };

  const handleRemovePhoto = () => {
    revokePreviewObjectUrl();
    mediaCache.invalidateFile();
    mediaCache.resetSaveKey();
    setFormData((prev) => ({
      ...prev,
      imageFile: null,
      imagePreviewUrl: null,
      media_id: null,
    }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    await submitLock.runExclusive(async () => {
      setFormError(null);
      setStatusMessage(null);

      const cleanedName = formData.student_name.trim();
      const cleanedScore = formData.score.trim();
      const cleanedYear = formData.academic_year.trim();
      const cleanedDescription = formData.achievement.trim();

      if (!cleanedName || !cleanedScore || !cleanedYear) {
        setFormError(
          'Please fill in Student Name, Rank, Marks / Percentage, and Academic Year.',
        );
        return;
      }

      const parsedRank = parsePositiveOverallRank(formData.rank);
      if (parsedRank === null) {
        setFormError(
          'Please enter a valid positive whole number for Rank (e.g., 1, 2, 3, 4).',
        );
        return;
      }

      try {
        let nextMediaId = formData.media_id;
        if (formData.imageFile) {
          nextMediaId = await mediaCache.uploadOnce(
            formData.imageFile,
            cleanedName,
          );
        }

        const payload = {
          student_name: cleanedName,
          grade_level: gradeLevel,
          academic_year: cleanedYear,
          score: cleanedScore,
          stream: '',
          rank: parsedRank,
          subject: null,
          achievement: cleanedDescription ? cleanedDescription : null,
          centums_scored: 0,
          centum_subjects: [],
          media_id: nextMediaId,
          is_published: true,
        };

        const saveKey = mediaCache.getSaveKey();
        if (editingTopperId) {
          await updateTopper(editingTopperId, payload, saveKey);
          setStatusMessage('Overall topper updated successfully.');
        } else {
          await addTopper(payload, saveKey);
          setStatusMessage('Overall topper added successfully.');
        }

        resetForm();
      } catch (cause) {
        setFormError(
          cause instanceof Error
            ? cause.message
            : 'Failed to save overall topper.',
        );
      }
    });
  };

  const handleDelete = async (topper: Topper) => {
    await deleteLock.runExclusive(async () => {
      if (
        !window.confirm(
          `Delete "${topper.student_name}" (Rank ${topper.rank ?? '—'})? This will also remove their uploaded photo.`,
        )
      ) {
        return;
      }

      setFormError(null);
      setStatusMessage(null);
      try {
        await deleteTopper(topper.id);
        if (editingTopperId === topper.id) {
          resetForm();
        }
        setStatusMessage(`Deleted "${topper.student_name}".`);
      } catch (cause) {
        setFormError(
          cause instanceof Error
            ? cause.message
            : 'Failed to delete overall topper.',
        );
      }
    });
  };

  return (
    <div>
      <SectionHeader
        badge={meta.badge}
        title={meta.title}
        description={meta.description}
      />

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {formError}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {statusMessage}
        </div>
      )}

      <div className="mb-8">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={handleAddClick}
          className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-6 py-3 font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
        >
          <Icon name="plus" className="h-5 w-5" />
          Add Overall Topper
        </button>
      </div>

      {showForm && (
        <div className="mb-8 rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8">
          <h3 className="mb-6 font-serif text-xl font-bold text-school-navy">
            {editingTopperId ? 'Edit Overall Topper' : 'Add Overall Topper'}
          </h3>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="school-topper-name"
                  className="block text-sm font-semibold text-school-navy"
                >
                  Student Name *
                </label>
                <input
                  id="school-topper-name"
                  type="text"
                  required
                  value={formData.student_name}
                  onChange={(e) =>
                    setFormData({ ...formData, student_name: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-school-navy/20 px-4 py-2 text-school-navy focus:border-school-gold focus:outline-none"
                  placeholder="Enter student name"
                />
              </div>

              <div>
                <label
                  htmlFor="school-topper-rank"
                  className="block text-sm font-semibold text-school-navy"
                >
                  Rank *
                </label>
                <input
                  id="school-topper-rank"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={formData.rank}
                  onChange={(e) =>
                    setFormData({ ...formData, rank: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-school-navy/20 px-4 py-2 text-school-navy focus:border-school-gold focus:outline-none"
                  placeholder="Enter positive rank (e.g., 1, 2, 3)"
                />
              </div>

              <div>
                <label
                  htmlFor="school-topper-score"
                  className="block text-sm font-semibold text-school-navy"
                >
                  Marks / Percentage *
                </label>
                <input
                  id="school-topper-score"
                  type="text"
                  required
                  value={formData.score}
                  onChange={(e) =>
                    setFormData({ ...formData, score: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-school-navy/20 px-4 py-2 text-school-navy focus:border-school-gold focus:outline-none"
                  placeholder="e.g., 490/500 or 98%"
                />
              </div>

              <div>
                <label
                  htmlFor="school-topper-year"
                  className="block text-sm font-semibold text-school-navy"
                >
                  Academic Year *
                </label>
                <input
                  id="school-topper-year"
                  type="text"
                  required
                  value={formData.academic_year}
                  onChange={(e) =>
                    setFormData({ ...formData, academic_year: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-school-navy/20 px-4 py-2 text-school-navy focus:border-school-gold focus:outline-none"
                  placeholder="e.g., 2025-2026 or 2026"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="school-topper-description"
                className="block text-sm font-semibold text-school-navy"
              >
                Description (Optional)
              </label>
              <textarea
                id="school-topper-description"
                rows={3}
                value={formData.achievement}
                onChange={(e) =>
                  setFormData({ ...formData, achievement: e.target.value })
                }
                className="mt-2 w-full rounded-lg border border-school-navy/20 px-4 py-2 text-school-navy focus:border-school-gold focus:outline-none"
                placeholder="Optional note such as class, section, or distinction"
              />
            </div>

            <div>
              <label
                htmlFor="school-topper-photo"
                className="block text-sm font-semibold text-school-navy"
              >
                {formData.imagePreviewUrl
                  ? 'Student Photograph (Select a file to replace)'
                  : 'Student Photograph'}
              </label>
              <div className="mt-2 space-y-3">
                {formData.imagePreviewUrl && (
                  <div className="relative h-36 w-32 overflow-hidden rounded-xl border border-school-navy/20 bg-school-cream-alt">
                    <img
                      src={formData.imagePreviewUrl}
                      alt={formData.student_name || 'Student photo preview'}
                      className="h-full w-full object-cover object-top"
                    />
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleRemovePhoto}
                      className="absolute top-1.5 right-1.5 rounded-full bg-red-600 p-1 text-white hover:bg-red-700 disabled:opacity-50"
                      title="Remove photo"
                    >
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <input
                  id="school-topper-photo"
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  disabled={isSubmitting}
                  onChange={handleFileChange}
                  className="block w-full text-sm text-school-muted file:mr-3 file:rounded-lg file:border-0 file:bg-school-gold file:px-4 file:py-2 file:text-sm file:font-semibold file:text-school-navy file:cursor-pointer hover:file:bg-school-gold-hover disabled:opacity-50"
                />
                <p className="text-xs text-school-muted">
                  Accepted formats: JPG, JPEG, PNG, or WebP (max 5MB).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-school-gold px-6 py-3 font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                {isSubmitting && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
                )}
                {mediaCache.isUploadingMedia
                  ? 'Uploading photo...'
                  : submitLock.isLocked
                    ? 'Saving...'
                    : editingTopperId
                      ? 'Update Topper'
                      : 'Add Topper'}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={resetForm}
                className="rounded-lg border border-school-navy/20 bg-white px-6 py-3 font-semibold text-school-navy transition-colors hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="space-y-4">
        {loading && overallToppers.length === 0 ? (
          <div className="py-8 text-center text-school-muted">
            Loading toppers...
          </div>
        ) : overallToppers.length === 0 ? (
          <div className="rounded-2xl border border-school-navy/10 bg-school-cream-alt p-8 text-center text-school-muted">
            No overall toppers added yet. Click &ldquo;Add Overall Topper&rdquo;
            to create one.
          </div>
        ) : (
          overallToppers.map((topper) => (
            <div
              key={topper.id}
              className="rounded-2xl border border-school-navy/10 bg-white p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-1 min-w-0 gap-4">
                  {topper.media?.imageUrl ? (
                    <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-school-navy/10 bg-school-cream-alt">
                      <img
                        src={topper.media.imageUrl}
                        alt={topper.student_name}
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                  ) : (
                    <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-lg border border-school-navy/10 bg-school-cream-alt text-school-muted">
                      <Icon name="image" className="h-7 w-7" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="inline-block rounded-full bg-school-gold px-3 py-1 text-xs font-bold text-school-navy">
                        Rank {topper.rank}
                      </span>
                      {topper.academic_year && (
                        <span className="inline-block rounded-full border border-school-navy/15 bg-school-cream px-2.5 py-0.5 text-xs font-medium text-school-navy">
                          {topper.academic_year}
                        </span>
                      )}
                    </div>

                    <h4 className="font-serif text-lg font-bold text-school-navy break-words">
                      {topper.student_name}
                    </h4>

                    <p className="mt-1 text-sm text-school-muted">
                      <span className="font-semibold text-school-navy">
                        Marks / Percentage:
                      </span>{' '}
                      {topper.score}
                    </p>

                    {topper.achievement && (
                      <p className="mt-1.5 whitespace-pre-line text-sm text-school-muted break-words">
                        {topper.achievement}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleEditClick(topper)}
                    className="rounded-lg bg-school-gold/10 p-2 text-school-gold transition-colors hover:bg-school-gold/20 disabled:opacity-50"
                    title="Edit"
                    aria-label={`Edit ${topper.student_name}`}
                  >
                    <Icon name="pencil" className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(topper)}
                    className="rounded-lg bg-red-100 p-2 text-red-600 transition-colors hover:bg-red-200 disabled:opacity-50"
                    title="Delete"
                    aria-label={`Delete ${topper.student_name}`}
                  >
                    <Icon name="trash" className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
