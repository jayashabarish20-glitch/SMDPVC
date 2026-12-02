import { useEffect, useRef, useState } from 'react';
import { leadershipApi, type LeadershipProfile } from '../../services/leadershipApi';
import { photoAdminApi } from '../../services/photoAdminApi';
import {
  createIdempotencyKey,
  useSingleFlight,
  useUploadOnceCache,
} from '../../utils/submissionGuard';
import { SectionHeader } from './SectionHeader';
import { Icon } from '../Icon';
import type { PhotoMetadata } from '../../data/photoService';
import { validateImageFile } from '../../utils/imageUpload';

interface ProfileFormState {
  name: string;
  designation: string;
  shortBio: string;
  message: string;
}

const PLACEHOLDERS: ProfileFormState = {
  name: 'Name to be added',
  designation: 'Designation to be confirmed',
  shortBio: 'Add a school-approved introduction for this leader.',
  message: 'Add an approved message from this leader here once the author and wording are confirmed.',
};

interface ProfileCardProps {
  profileKey: string;
  title: string;
  currentPhoto: PhotoMetadata | null;
  savedText: ProfileFormState;
  onSave: (
    key: string,
    text: ProfileFormState,
    resolvedMediaId: string | null | undefined,
    displayOrder?: number,
    idempotencyKey?: string,
  ) => Promise<void>;
  onDelete?: (key: string) => Promise<void>;
  displayOrder: number;
}

function ProfileCard({ profileKey, title, currentPhoto, savedText, onSave, onDelete, displayOrder }: ProfileCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<ProfileFormState>(savedText);
  const [pendingPhoto, setPendingPhoto] = useState<File | null | undefined>(undefined);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const saveLock = useSingleFlight();
  const deleteLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const isUploading = saveLock.isLocked || mediaCache.isUploadingMedia;
  const isDeleting = deleteLock.isLocked;
  const [saved, setSaved] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleField = (field: keyof ProfileFormState, value: string) => {
    mediaCache.resetSaveKey();
    setForm((prev) => ({ ...prev, [field]: value }));
    setSaved(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || saveLock.inFlightRef.current || deleteLock.inFlightRef.current) return;

    setUploadError(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setUploadError(validationError.message);
    } else {
      mediaCache.invalidateFile();
      mediaCache.resetSaveKey();
      setPendingPhoto(file);
      setPreviewUrl(URL.createObjectURL(file));
      setDeleteConfirm(false);
      setSaved(false);
    }
  };

  const handleRemovePhoto = () => {
    if (saveLock.inFlightRef.current || deleteLock.inFlightRef.current) return;
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    mediaCache.invalidateFile();
    mediaCache.resetSaveKey();
    setPendingPhoto(null);
    setPreviewUrl(null);
    setDeleteConfirm(false);
    setSaved(false);
  };

  const handleSave = async () => {
    await saveLock.runExclusive(async () => {
      setUploadError(null);
      try {
        let resolvedMediaId: string | null | undefined = undefined;
        if (pendingPhoto instanceof File) {
          resolvedMediaId = await mediaCache.uploadOnce(
            pendingPhoto,
            `${form.name} profile`,
            async (file, alt, key) => (await photoAdminApi.uploadPhoto(file, alt, key)).id,
          );
        } else if (pendingPhoto === null) {
          resolvedMediaId = null;
        }
        await onSave(
          profileKey,
          form,
          resolvedMediaId,
          displayOrder,
          mediaCache.getSaveKey(),
        );
        mediaCache.resetAll();
        setSaved(true);
        setPendingPhoto(undefined);
        setPreviewUrl(null);
      } catch (error) {
        setUploadError(
          error instanceof Error ? error.message : 'Failed to save profile.',
        );
      }
    });
  };

  const handleDelete = async () => {
    if (!deleteConfirm || !onDelete || saveLock.inFlightRef.current) return;
    await deleteLock.runExclusive(async () => {
      setUploadError(null);
      try {
        await onDelete(profileKey);
      } catch (error) {
        setUploadError(
          error instanceof Error ? error.message : 'Failed to delete profile.',
        );
      } finally {
        setDeleteConfirm(false);
      }
    });
  };

  const photoToShow =
    pendingPhoto === undefined
      ? currentPhoto?.imageUrl ?? null
      : pendingPhoto instanceof File
        ? previewUrl
        : null;
  const hasUnsavedChanges =
    form.name !== savedText.name ||
    form.designation !== savedText.designation ||
    form.shortBio !== savedText.shortBio ||
    form.message !== savedText.message ||
    pendingPhoto !== undefined;

  return (
    <div className="rounded-2xl border border-school-navy/10 bg-white p-6 sm:p-8 space-y-6">
      {/* Card Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h3 className="font-serif text-xl font-bold text-school-navy">{title}</h3>
        {hasUnsavedChanges && (
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
            Unsaved changes
          </span>
        )}
        {saved && !hasUnsavedChanges && (
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
            ✓ Saved
          </span>
        )}
      </div>

      {/* Two-column layout: photo | text fields */}
      <div className="grid gap-6 sm:grid-cols-[200px_1fr]">

        {/* ── Photo Panel ── */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-school-navy/60">
            Photograph
          </p>

          {/* Photo preview */}
          <div
            className={`relative aspect-[4/3] overflow-hidden rounded-xl border-2 border-dashed border-school-navy/20 bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep transition-colors group ${
              isUploading || isDeleting ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-school-gold/40'
            }`}
            onClick={() => {
              if (saveLock.inFlightRef.current || deleteLock.inFlightRef.current) return;
              fileInputRef.current?.click();
            }}
          >
            {photoToShow ? (
              <img
                src={photoToShow}
                alt={title}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-white/60 px-3 text-center">
                <Icon name="image" className="h-8 w-8 text-school-gold/40" />
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  Click to upload
                </span>
              </div>
            )}
            {/* Hover overlay */}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-bold text-school-navy">
                {photoToShow ? 'Replace photo' : 'Upload photo'}
              </span>
            </div>
            {/* Pending badge */}
            {pendingPhoto !== undefined && pendingPhoto !== null && (
              <span className="absolute left-2 top-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                Pending save
              </span>
            )}
          </div>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={isUploading}
            className="hidden"
            aria-label={`Upload photo for ${title}`}
          />

          {/* Upload error */}
          {uploadError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {uploadError}
            </p>
          )}

          {/* Photo action buttons */}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                if (saveLock.inFlightRef.current || deleteLock.inFlightRef.current) return;
                fileInputRef.current?.click();
              }}
              disabled={isUploading || isDeleting}
              className="w-full rounded-lg bg-school-gold px-3 py-2 text-xs font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
            >
              <Icon name="upload" className="mr-1.5 inline h-3.5 w-3.5" />
              {isUploading ? 'Uploading…' : photoToShow ? 'Replace Photo' : 'Choose Photo'}
            </button>

            {photoToShow !== null && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  deleteConfirm
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'border border-red-400/30 text-red-600 hover:bg-red-50'
                }`}
              >
                <Icon name="trash" className="mr-1.5 inline h-3.5 w-3.5" />
                {deleteConfirm ? 'Confirm Remove' : 'Remove Photo'}
              </button>
            )}
            {deleteConfirm && (
              <button
                type="button"
                onClick={() => setDeleteConfirm(false)}
                className="w-full rounded-lg border border-school-navy/20 px-3 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
          <p className="text-[10px] text-school-muted">JPG, PNG, WebP · Max 5 MB</p>
        </div>

        {/* ── Text Fields ── */}
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-school-navy/60">
            Profile Information
          </p>

          {/* Name */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-school-navy">
              Name <span className="text-school-muted font-normal">(displayed on card)</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => handleField('name', e.target.value)}
              placeholder={PLACEHOLDERS.name}
              className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors"
            />
          </div>

          {/* Designation */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-school-navy">
              Designation <span className="text-school-muted font-normal">(title / role)</span>
            </label>
            <input
              type="text"
              value={form.designation}
              onChange={(e) => handleField('designation', e.target.value)}
              placeholder={PLACEHOLDERS.designation}
              className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors"
            />
          </div>

          {/* Short Bio */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-school-navy">
              Short Biography{' '}
              <span className="text-school-muted font-normal">(2–3 sentences)</span>
            </label>
            <textarea
              value={form.shortBio}
              onChange={(e) => handleField('shortBio', e.target.value)}
              placeholder={PLACEHOLDERS.shortBio}
              rows={3}
              className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors resize-y"
            />
          </div>

          {/* Leadership Message */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-school-navy">
              Leadership Message{' '}
              <span className="text-school-muted font-normal">(quote shown on card)</span>
            </label>
            <textarea
              value={form.message}
              onChange={(e) => handleField('message', e.target.value)}
              placeholder={PLACEHOLDERS.message}
              rows={3}
              className="w-full rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors resize-y"
            />
          </div>
        </div>
      </div>

      {/* Save/Delete Buttons */}
      <div className="flex items-center justify-between gap-4 border-t border-school-navy/8 pt-4">
        <div className="flex items-center gap-4">
          {saved && !hasUnsavedChanges && (
            <p className="text-xs text-green-600">
              ✓ Changes saved and visible on the homepage.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onDelete && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting || !deleteConfirm}
              className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors ${
                deleteConfirm
                  ? 'bg-red-500 text-white hover:bg-red-600 disabled:opacity-50'
                  : 'border border-red-400/30 text-red-600 hover:bg-red-50'
              }`}
            >
              <Icon name="trash" className="h-4 w-4" />
              {isDeleting ? 'Deleting…' : deleteConfirm ? 'Confirm Delete' : 'Delete Profile'}
            </button>
          )}
          {deleteConfirm && onDelete && (
            <button
              type="button"
              onClick={() => setDeleteConfirm(false)}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 rounded-lg border border-school-navy/20 bg-school-cream px-5 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-cream-light disabled:opacity-50"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isUploading || isDeleting}
            className="inline-flex items-center gap-2 rounded-lg bg-school-navy px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-school-navy-light disabled:opacity-50"
          >
            <Icon name="save" className="h-4 w-4" />
            {isUploading ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LeadershipPhotosManager() {
  const [profiles, setProfiles] = useState<LeadershipProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const createLock = useSingleFlight();
  const creating = createLock.isLocked;
  const createKeyRef = useRef<string | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileDesignation, setNewProfileDesignation] = useState('');

  const loadProfiles = async () => {
    try {
      setLoading(true);
      const result = await leadershipApi.getAdminProfiles();
      setProfiles(result.sort((a, b) => a.display_order - b.display_order));
      setError(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Failed to load leadership profiles.';
      console.error('Failed to load admin leadership profiles:', cause);
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, []);

  const handleSave = async (
    key: string,
    text: ProfileFormState,
    resolvedMediaId: string | null | undefined,
    displayOrder: number,
    idempotencyKey?: string,
  ) => {
    setError(null);
    const previous = profiles.find((p) => p.profile_key === key);
    const mediaId =
      resolvedMediaId !== undefined ? resolvedMediaId : (previous?.media_id ?? null);

    const saved = await leadershipApi.saveProfile(
      {
        profile_key: key,
        name: text.name.trim() || 'Name to be added',
        designation: text.designation.trim(),
        category: text.designation.trim() || 'Leader',
        short_bio: text.shortBio.trim(),
        message: text.message.trim(),
        display_order: displayOrder,
        is_active: true,
        media_id: mediaId,
      },
      idempotencyKey,
    );

    setProfiles((current) => {
      const updated = current.map((p) => (p.profile_key === key ? saved : p));
      return updated.sort((a, b) => a.display_order - b.display_order);
    });

    if (previous?.media_id && previous.media_id !== saved.media_id) {
      try {
        await photoAdminApi.deletePhoto(previous.media_id);
      } catch (cleanupError) {
        console.error('Profile saved, but old photo cleanup failed:', cleanupError);
        setError('Profile saved, but the previous photo could not be removed from media storage.');
      }
    }
  };

  const handleDelete = async (key: string) => {
    setError(null);
    try {
      await leadershipApi.deleteProfile(key);
      setProfiles((current) => current.filter((p) => p.profile_key !== key));
    } catch (deleteError) {
      throw deleteError;
    }
  };

  const handleCreateProfile = async () => {
    await createLock.runExclusive(async () => {
      if (!newProfileName.trim()) {
        setError('Profile name is required');
        return;
      }

      setError(null);
      try {
        if (!createKeyRef.current) {
          createKeyRef.current = createIdempotencyKey();
        }
        const nextOrder = Math.max(...profiles.map((p) => p.display_order), 0) + 1;
        const newProfile = await leadershipApi.createProfile(
          {
            name: newProfileName.trim(),
            designation: newProfileDesignation.trim() || 'Leader',
            category: newProfileDesignation.trim() || 'Leader',
            short_bio: '',
            message: '',
            display_order: nextOrder,
            is_active: true,
            media_id: null,
          },
          createKeyRef.current,
        );
        createKeyRef.current = null;
        setProfiles((current) => [...current, newProfile].sort((a, b) => a.display_order - b.display_order));
        setNewProfileName('');
        setNewProfileDesignation('');
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Failed to create profile.';
        setError(message);
        console.error('Failed to create leadership profile:', cause);
      }
    });
  };

  return (
    <div>
      <SectionHeader
        badge="HOME PAGE"
        title="Leadership Profiles"
        description="Manage unlimited leadership profiles. Add, edit, delete, and reorder profiles displayed on the home page."
      />

      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Create New Profile Section */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleCreateProfile();
        }}
        className="mb-6 rounded-2xl border border-school-navy/10 bg-white p-8"
      >
        <h3 className="mb-4 text-lg font-semibold text-school-navy">Add New Profile</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <input
            type="text"
            value={newProfileName}
            onChange={(e) => {
              createKeyRef.current = null;
              setNewProfileName(e.target.value);
            }}
            placeholder="Leader name"
            disabled={creating}
            className="rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors disabled:opacity-50"
          />
          <input
            type="text"
            value={newProfileDesignation}
            onChange={(e) => {
              createKeyRef.current = null;
              setNewProfileDesignation(e.target.value);
            }}
            placeholder="Designation (e.g., Principal)"
            disabled={creating}
            className="rounded-lg border border-school-navy/15 bg-school-cream px-3 py-2.5 text-sm text-school-navy placeholder:text-school-muted/60 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/20 transition-colors disabled:opacity-50"
          />
        </div>
        <button
          type="submit"
          disabled={creating || !newProfileName.trim()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-light disabled:opacity-50"
        >
          <Icon name="plus" className="h-4 w-4" />
          {creating ? 'Creating…' : 'Create Profile'}
        </button>
      </form>

      {/* Profiles List */}
      {loading ? (
        <p className="py-8 text-center text-sm text-school-muted">Loading leadership profiles…</p>
      ) : (
        <div className="space-y-6">
          {profiles.length === 0 ? (
            <p className="rounded-lg bg-school-cream/50 p-4 text-center text-sm text-school-muted">
              No profiles yet. Create one above to get started.
            </p>
          ) : (
            profiles.map((profile) => {
              const currentPhoto: PhotoMetadata | null = profile.media
                ? {
                    id: profile.media_id ?? profile.media.id,
                    filename: profile.media.original_filename,
                    alt: profile.media.alt_text,
                    updatedAt: '',
                    imageUrl: (profile.media as any).image_url ?? (profile.media as any).imageUrl,
                  }
                : null;
              const savedText: ProfileFormState = {
                name: profile.name,
                designation: profile.designation,
                shortBio: profile.short_bio,
                message: profile.message,
              };
              return (
                <ProfileCard
                  key={profile.profile_key}
                  profileKey={profile.profile_key}
                  title={profile.name || 'Unnamed Profile'}
                  currentPhoto={currentPhoto}
                  savedText={savedText}
                  displayOrder={profile.display_order}
                  onSave={(key, text, resolvedMediaId, order, idempotencyKey) =>
                    handleSave(key, text, resolvedMediaId, order ?? profile.display_order, idempotencyKey)
                  }
                  onDelete={handleDelete}
                />
              );
            })
          )}
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-school-navy/10 bg-school-cream/60 p-5">
        <p className="text-sm text-school-muted">
          <strong className="text-school-navy">Storage note:</strong> Profile details and photos
          are saved to the school database and shared with public visitors.
        </p>
      </div>
    </div>
  );
}
