import { useState, useEffect, useRef } from 'react';
import { getToken } from '../../utils/storage';
import {
  fileToDataUrl,
  validateImageFile,
  type UploadedImage,
} from '../../utils/imageUpload';
import {
  buildAdminJsonHeaders,
  useSingleFlight,
  useUploadOnceCache,
} from '../../utils/submissionGuard';
import { Icon } from '../Icon';
import { mediaUrl, type MediaRef } from '../../utils/mediaUrl';
import { SectionHeader } from './SectionHeader';

interface Club {
  id: string;
  name: string;
  description: string;
  display_order: number;
  is_active: boolean;
  media_id: string | null;
  media?: { id: string } & MediaRef | null;
}

interface ClubFormData {
  name: string;
  description: string;
  is_active: boolean;
  media_id: string | null;
  imageFile?: File;
  imagePreviewUrl?: string;
}

export function ClubsManager() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<ClubFormData>({
    name: '',
    description: '',
    is_active: true,
    media_id: null,
  });
  const submitLock = useSingleFlight();
  const actionLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const isUploading = mediaCache.isUploadingMedia;
  const isSaving = submitLock.isLocked;
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const API_BASE = '/api/admin';

  useEffect(() => {
    loadClubs();
  }, []);

  const loadClubs = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE}/clubs`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) throw new Error('Failed to load clubs');
      const data = await response.json();
      setClubs(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load clubs');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (data: ClubFormData, clubId?: string) => {
    await submitLock.runExclusive(async () => {
      if (!data.name.trim()) {
        setError('Club name is required');
        return;
      }

      try {
        setError(null);
        let mediaId = data.media_id;

        if (data.imageFile) {
          mediaId = await mediaCache.uploadOnce(
            data.imageFile,
            data.name.trim() || 'Club photo',
          );
        }

        const payload = {
          name: data.name,
          description: data.description,
          is_active: data.is_active,
          media_id: mediaId,
        };

        const url = clubId ? `${API_BASE}/clubs/${clubId}` : `${API_BASE}/clubs`;
        const method = clubId ? 'PATCH' : 'POST';

        const response = await fetch(url, {
          method,
          headers: buildAdminJsonHeaders(getToken(), mediaCache.getSaveKey()),
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error((errorData as any).detail || 'Save failed');
        }

        mediaCache.resetAll();
        await loadClubs();
        setCreateForm({
          name: '',
          description: '',
          is_active: true,
          media_id: null,
        });
        if (fileInputRef.current) fileInputRef.current.value = '';
        setCreating(false);
        setSuccessMessage('Club details saved successfully.');
        setTimeout(() => setSuccessMessage(null), 3000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Save failed');
      }
    });
  };

  const handleDelete = async (clubId: string) => {
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        const response = await fetch(`${API_BASE}/clubs/${clubId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${getToken()}` },
        });

        if (!response.ok) throw new Error('Delete failed');

        await loadClubs();
        setSuccessMessage('Club deleted successfully.');
        setTimeout(() => setSuccessMessage(null), 3000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Delete failed');
      }
    });
  };


  if (loading) return <p className="text-center text-school-muted">Loading clubs...</p>;

  return (
    <div>
      <SectionHeader
        badge="HIGHER SECONDARY"
        title="Clubs"
        description="Manage clubs with names, photos, and descriptions."
      />

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {successMessage}
        </div>
      )}

      {!creating ? (
        <button
          type="button"
          onClick={() => {
            mediaCache.resetAll();
            setCreating(true);
          }}
          className="mb-6 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-gold-hover"
        >
          <Icon name="plus" className="inline h-4 w-4 mr-2" />
          Add Club
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave(createForm);
          }}
          className="mb-6 rounded-2xl border border-school-navy/10 bg-white p-6 space-y-4"
        >
          <h3 className="font-serif text-xl font-bold text-school-navy">New Club</h3>

          <div>
            <label className="block text-sm font-semibold text-school-navy mb-1">Club Name *</label>
            <input
              type="text"
              value={createForm.name}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setCreateForm({ ...createForm, name: e.target.value });
              }}
              className="w-full rounded-lg border border-school-navy/15 px-3 py-2 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-school-navy mb-1">Description</label>
            <textarea
              value={createForm.description}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setCreateForm({ ...createForm, description: e.target.value });
              }}
              rows={3}
              className="w-full rounded-lg border border-school-navy/15 px-3 py-2 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => {
                if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) return;
                fileInputRef.current?.click();
              }}
              disabled={isUploading || isSaving}
              className="rounded-lg bg-school-gold px-3 py-2 text-sm font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
            >
              <Icon name={createForm.imageFile ? 'upload' : 'image'} className="inline h-4 w-4 mr-2" />
              {isUploading ? 'Uploading...' : createForm.imageFile ? 'Replace Photo' : 'Add Photo'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              disabled={isUploading || isSaving}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (fileInputRef.current) fileInputRef.current.value = '';
                if (!file || submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) return;
                const validationErr = validateImageFile(file);
                if (validationErr) {
                  setError(validationErr.message);
                  return;
                }
                const result = await fileToDataUrl(file);
                setError(null);
                mediaCache.invalidateFile();
                mediaCache.resetSaveKey();
                setCreateForm((prev) => ({
                  ...prev,
                  imageFile: file,
                  imagePreviewUrl: (result as UploadedImage).dataUrl,
                }));
              }}
              className="hidden"
            />
            {createForm.imagePreviewUrl && (
              <div className="mt-2 rounded-lg overflow-hidden bg-school-cream-alt">
                <img src={createForm.imagePreviewUrl} alt="Preview" className="max-h-48 object-cover" />
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isSaving || isUploading}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
            >
              {(isSaving || isUploading) && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
              )}
              {isUploading ? 'Uploading...' : isSaving ? 'Saving...' : 'Save Club'}
            </button>
            <button
              type="button"
              disabled={isSaving || isUploading}
              onClick={() => {
                if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) return;
                mediaCache.resetAll();
                setCreating(false);
                setCreateForm({
                  name: '',
                  description: '',
                  is_active: true,
                  media_id: null,
                });
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="flex-1 rounded-lg border border-school-navy/15 px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {clubs.length > 0 && (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-6 space-y-4">
          <h3 className="font-serif text-xl font-bold text-school-navy">Saved Clubs ({clubs.length})</h3>
          {clubs.map((club) => (
            <div key={club.id} className="flex gap-4 pb-4 border-b border-school-navy/10 last:pb-0 last:border-b-0">
              {mediaUrl(club.media) && (
                <img src={mediaUrl(club.media) ?? undefined} alt={club.name} className="h-16 w-16 rounded object-cover" />
              )}
              <div className="flex-1">
                <h4 className="font-semibold text-school-navy">{club.name}</h4>
                {club.description && <p className="text-sm text-school-muted mt-1">{club.description}</p>}
              </div>
              <button
                onClick={() => handleDelete(club.id)}
                className="px-3 py-2 text-sm font-semibold text-red-600 hover:text-red-700"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
