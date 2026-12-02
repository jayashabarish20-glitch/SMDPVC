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

export interface GalleryItem {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_active: boolean;
  media_id: string | null;
  media?: ({ id: string } & MediaRef) | null;
}

interface GalleryFormData {
  title: string;
  description: string;
  is_active: boolean;
  media_id: string | null;
  imageFile?: File;
  imagePreviewUrl?: string;
}

export function ImageGalleryManager() {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<GalleryFormData>({
    title: '',
    description: '',
    is_active: true,
    media_id: null,
  });

  const submitLock = useSingleFlight();
  const actionLock = useSingleFlight();
  const mediaCache = useUploadOnceCache();
  const isUploading = mediaCache.isUploadingMedia;
  const isSaving = submitLock.isLocked;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const token = getToken();
  const API_BASE = '/api/admin';

  useEffect(() => {
    loadGalleryItems();
  }, []);

  const loadGalleryItems = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE}/gallery`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) throw new Error('Failed to load gallery items');
      const data = await response.json();
      setItems(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load gallery items');
    } finally {
      setLoading(false);
    }
  };

  const handleStartCreate = () => {
    mediaCache.resetAll();
    setEditingId(null);
    setFormState({
      title: '',
      description: '',
      is_active: true,
      media_id: null,
    });
    setIsFormOpen(true);
    setError(null);
  };

  const handleStartEdit = (item: GalleryItem) => {
    mediaCache.resetAll();
    setEditingId(item.id);
    setFormState({
      title: item.title,
      description: item.description,
      is_active: item.is_active,
      media_id: item.media_id,
      imagePreviewUrl: mediaUrl(item.media) || undefined,
    });
    setIsFormOpen(true);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelForm = () => {
    if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) return;
    mediaCache.resetAll();
    setIsFormOpen(false);
    setEditingId(null);
    setFormState({
      title: '',
      description: '',
      is_active: true,
      media_id: null,
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSave = async () => {
    await submitLock.runExclusive(async () => {
      if (!formState.title.trim()) {
        setError('Image title is required');
        return;
      }

      try {
        setError(null);
        let mediaId = formState.media_id;

        if (formState.imageFile) {
          mediaId = await mediaCache.uploadOnce(
            formState.imageFile,
            formState.title.trim() || 'Cultural fest image',
          );
        }

        const payload = {
          title: formState.title.trim(),
          description: formState.description.trim(),
          is_active: formState.is_active,
          media_id: mediaId,
        };

        const url = editingId ? `${API_BASE}/gallery/${editingId}` : `${API_BASE}/gallery`;
        const method = editingId ? 'PATCH' : 'POST';

        const response = await fetch(url, {
          method,
          headers: buildAdminJsonHeaders(getToken(), mediaCache.getSaveKey()),
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error((errorData as any).detail || 'Save failed');
        }

        const wasEditing = Boolean(editingId);
        mediaCache.resetAll();
        await loadGalleryItems();
        setIsFormOpen(false);
        setEditingId(null);
        setFormState({
          title: '',
          description: '',
          is_active: true,
          media_id: null,
        });
        if (fileInputRef.current) fileInputRef.current.value = '';
        setSuccessMessage(wasEditing ? 'Image details updated successfully.' : 'New image saved successfully.');
        setTimeout(() => setSuccessMessage(null), 3500);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Save failed');
      }
    });
  };

  const handleToggleActive = async (item: GalleryItem) => {
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        const response = await fetch(`${API_BASE}/gallery/${item.id}`, {
          method: 'PATCH',
          headers: buildAdminJsonHeaders(token),
          body: JSON.stringify({ is_active: !item.is_active }),
        });

        if (!response.ok) throw new Error('Failed to update status');

        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, is_active: !item.is_active } : i))
        );
        setSuccessMessage(`Image "${item.title}" ${!item.is_active ? 'activated' : 'deactivated'}.`);
        setTimeout(() => setSuccessMessage(null), 3000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update status');
      }
    });
  };

  const handleDelete = async (item: GalleryItem) => {
    await actionLock.runExclusive(async () => {
      if (!window.confirm(`Are you sure you want to delete "${item.title}"?`)) {
        return;
      }

      try {
        setError(null);
        const response = await fetch(`${API_BASE}/gallery/${item.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${getToken()}` },
        });

        if (!response.ok) throw new Error('Delete failed');

        await loadGalleryItems();
        if (editingId === item.id) {
          mediaCache.resetAll();
          setIsFormOpen(false);
          setEditingId(null);
          setFormState({
            title: '',
            description: '',
            is_active: true,
            media_id: null,
          });
        }
        setSuccessMessage('Cultural fest image deleted successfully.');
        setTimeout(() => setSuccessMessage(null), 3000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Delete failed');
      }
    });
  };

  const handleMoveOrder = async (index: number, direction: 'up' | 'down') => {
    await actionLock.runExclusive(async () => {
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= items.length) return;

      const newItems = [...items];
      const [moved] = newItems.splice(index, 1);
      newItems.splice(targetIndex, 0, moved);

      setItems(newItems);

      try {
        const response = await fetch(`${API_BASE}/gallery/reorder`, {
          method: 'POST',
          headers: buildAdminJsonHeaders(getToken()),
          body: JSON.stringify({ ids: newItems.map((i) => i.id) }),
        });

        if (!response.ok) throw new Error('Failed to reorder images');
        const updated = await response.json();
        setItems(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reorder images');
        await loadGalleryItems();
      }
    });
  };

  if (loading && items.length === 0) {
    return <p className="text-center text-school-muted py-8">Loading cultural fest images...</p>;
  }

  return (
    <div>
      <SectionHeader
        badge="HOME PAGE"
        title="Cultural Fest"
        description="Manage the dynamic cultural fest images displayed below School Sections on the public Home Page."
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

      {!isFormOpen ? (
        <button
          type="button"
          onClick={handleStartCreate}
          className="mb-6 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-gold-hover transition-colors"
        >
          <Icon name="plus" className="inline h-4 w-4 mr-2" />
          Add Image
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="mb-6 rounded-2xl border border-school-navy/10 bg-white p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between pb-2 border-b border-school-navy/10">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              {editingId ? 'Edit Cultural Fest Image' : 'New Cultural Fest Image'}
            </h3>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving || isUploading}
              className="text-sm text-school-muted hover:text-school-navy disabled:opacity-50"
            >
              Close
            </button>
          </div>

          <div>
            <label className="block text-sm font-semibold text-school-navy mb-1">
              Image Title *
            </label>
            <input
              type="text"
              value={formState.title}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState({ ...formState, title: e.target.value });
              }}
              placeholder="e.g. Science Exhibition, Annual Sports Meet, Art Display"
              className="w-full rounded-lg border border-school-navy/15 px-3 py-2 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-school-navy mb-1">
              Description
            </label>
            <textarea
              value={formState.description}
              disabled={isSaving || isUploading}
              onChange={(e) => {
                mediaCache.resetSaveKey();
                setFormState({ ...formState, description: e.target.value });
              }}
              rows={3}
              placeholder="Brief description of the event or campus highlight..."
              className="w-full rounded-lg border border-school-navy/15 px-3 py-2 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-school-navy mb-1">
              Photo
            </label>
            <button
              type="button"
              onClick={() => {
                if (submitLock.inFlightRef.current || mediaCache.uploadingFileRef.current) return;
                fileInputRef.current?.click();
              }}
              disabled={isUploading || isSaving}
              className="rounded-lg bg-school-gold px-3 py-2 text-sm font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50 transition-colors"
            >
              <Icon
                name={formState.imagePreviewUrl ? 'upload' : 'image'}
                className="inline h-4 w-4 mr-2"
              />
              {isUploading
                ? 'Uploading...'
                : formState.imagePreviewUrl
                ? 'Replace Photo'
                : 'Add Photo'}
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
                setFormState((prev) => ({
                  ...prev,
                  imageFile: file,
                  imagePreviewUrl: (result as UploadedImage).dataUrl,
                }));
              }}
              className="hidden"
            />
            {formState.imagePreviewUrl && (
              <div className="mt-3 rounded-xl overflow-hidden border border-school-navy/10 bg-school-cream-alt inline-block max-w-sm">
                <img
                  src={formState.imagePreviewUrl}
                  alt="Preview"
                  className="max-h-48 w-full object-cover"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-school-navy cursor-pointer">
              <input
                type="checkbox"
                checked={formState.is_active}
                disabled={isSaving || isUploading}
                onChange={(e) => {
                  mediaCache.resetSaveKey();
                  setFormState({ ...formState, is_active: e.target.checked });
                }}
                className="h-4 w-4 rounded border-school-navy/20 text-school-gold focus:ring-school-gold"
              />
              Visible on Public Home Page (Active)
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={isSaving || isUploading}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50 transition-colors"
            >
              {(isSaving || isUploading) && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
              )}
              {isUploading ? 'Uploading...' : isSaving ? 'Saving...' : editingId ? 'Update Image' : 'Save Image'}
            </button>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving || isUploading}
              className="flex-1 rounded-lg border border-school-navy/15 px-4 py-2.5 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {items.length > 0 ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-school-navy/10">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Saved Cultural Fest Images ({items.length})
            </h3>
            <span className="text-xs text-school-muted">
              Use arrows to adjust display order
            </span>
          </div>

          <div className="divide-y divide-school-navy/10">
            {items.map((item, index) => {
              const preview = mediaUrl(item.media);
              return (
                <div
                  key={item.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between"
                >
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="h-16 w-20 shrink-0 rounded-lg overflow-hidden bg-school-navy/5 border border-school-navy/10 flex items-center justify-center">
                      {preview ? (
                        <img
                          src={preview}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Icon name="image" className="h-6 w-6 text-school-muted" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-semibold text-school-navy text-base truncate">
                          {item.title}
                        </h4>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(item)}
                          className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors ${
                            item.is_active
                              ? 'bg-green-100 text-green-800 hover:bg-green-200'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                          title="Click to toggle visibility"
                        >
                          {item.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </div>
                      {item.description && (
                        <p className="text-sm text-school-muted mt-1 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                      <p className="text-xs text-school-muted/70 mt-1">
                        Order #{index + 1}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <div className="flex items-center gap-1 border border-school-navy/10 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveOrder(index, 'up')}
                        disabled={index === 0}
                        aria-label="Move Up"
                        className="p-1 rounded text-school-navy hover:bg-school-cream disabled:opacity-30"
                      >
                        <Icon name="up" className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveOrder(index, 'down')}
                        disabled={index === items.length - 1}
                        aria-label="Move Down"
                        className="p-1 rounded text-school-navy hover:bg-school-cream disabled:opacity-30"
                      >
                        <Icon name="up" className="h-4 w-4 rotate-180" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStartEdit(item)}
                      className="px-3 py-1.5 text-sm font-semibold rounded-lg text-school-navy bg-school-cream hover:bg-school-gold/20 transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="px-3 py-1.5 text-sm font-semibold rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white p-8 text-center text-school-muted">
          <Icon name="image" className="mx-auto h-10 w-10 text-school-muted/50 mb-2" />
          <p className="text-base font-medium">No cultural fest images added yet.</p>
          <p className="text-sm text-school-muted/70 mt-1">
            Click "Add Image" above to add your first photo to the Home Page Cultural Fest section.
          </p>
        </div>
      )}
    </div>
  );
}
