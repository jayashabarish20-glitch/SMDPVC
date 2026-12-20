import { uploadImage } from "./mediaUploadApi";
import { mediaUrl, type MediaRef } from "../utils/mediaUrl";
import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";

const API_BASE = "/api";

export interface InfrastructurePhoto {
  /** GalleryImage id (used for caption editing, ordering, and removal). */
  id: string;
  collectionId: string;
  /** Media id (used for file replacement in Cloudinary). */
  mediaId: string;
  displayOrder: number;
  imageUrl: string;
  altText: string;
  filename: string;
  updatedAt: string;
}

export interface InfrastructureClasses {
  id: string | null;
  title: string;
  description: string;
  photos: InfrastructurePhoto[];
}

export interface InfrastructureLaboratory {
  id: string;
  name: string;
  description: string;
  displayOrder: number;
  photos: InfrastructurePhoto[];
}

export interface InfrastructureOverview {
  classes: InfrastructureClasses;
  laboratories: InfrastructureLaboratory[];
}

interface MediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename: string;
  updated_at: string;
}

interface PhotoBody {
  id: string;
  collection_id: string;
  media_id: string;
  alt_text: string | null;
  display_order: number;
  media: MediaBody;
}

interface ClassesBody {
  id: string | null;
  title: string;
  description: string;
  photos: PhotoBody[];
}

interface LaboratoryBody {
  id: string;
  name: string;
  description: string;
  display_order: number;
  photos: PhotoBody[];
}

interface OverviewBody {
  classes: ClassesBody;
  laboratories: LaboratoryBody[];
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  authenticated = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (authenticated) {
    const token = getToken();
    if (!token) {
      throw new Error("Please log in again to manage infrastructure.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail =
      typeof body?.detail === "string"
        ? body.detail
        : `Request failed with status ${response.status}`;
    throw new Error(detail);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function toPhoto(body: PhotoBody): InfrastructurePhoto {
  return {
    id: body.id,
    collectionId: body.collection_id,
    mediaId: body.media_id,
    displayOrder: body.display_order,
    imageUrl: mediaUrl(body.media) || "",
    altText: body.alt_text ?? body.media.alt_text ?? "",
    filename: body.media.original_filename,
    updatedAt: body.media.updated_at,
  };
}

function toClasses(body: ClassesBody): InfrastructureClasses {
  return {
    id: body.id,
    title: body.title || "Classes",
    description: body.description || "",
    photos: (body.photos || [])
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map(toPhoto),
  };
}

function toLaboratory(body: LaboratoryBody): InfrastructureLaboratory {
  return {
    id: body.id,
    name: body.name,
    description: body.description || "",
    displayOrder: body.display_order,
    photos: (body.photos || [])
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map(toPhoto),
  };
}

function toOverview(body: OverviewBody): InfrastructureOverview {
  return {
    classes: toClasses(body.classes),
    laboratories: (body.laboratories || [])
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map(toLaboratory),
  };
}

export async function fetchPublicInfrastructure(): Promise<InfrastructureOverview> {
  const data = await request<OverviewBody>("/public/infrastructure");
  return toOverview(data);
}

export async function fetchAdminInfrastructure(): Promise<InfrastructureOverview> {
  const data = await request<OverviewBody>("/admin/infrastructure", {}, true);
  return toOverview(data);
}

export async function saveClassesSettings(
  title: string,
  description: string,
): Promise<InfrastructureClasses> {
  const data = await request<ClassesBody>(
    "/admin/infrastructure/classes",
    {
      method: "PUT",
      body: JSON.stringify({ title: title.trim(), description }),
    },
    true,
  );
  return toClasses(data);
}

export interface StagedPhotoUpload {
  file: File;
  altText?: string;
}

async function uploadBatchToCloudinary(
  items: StagedPhotoUpload[],
  defaultAltPrefix: string,
): Promise<Array<{ media_id: string; alt_text: string | null }>> {
  const uploaded: Array<{ media_id: string; alt_text: string | null }> = [];
  try {
    for (const item of items) {
      const caption = item.altText?.trim() || "";
      const media = await uploadImage(
        item.file,
        caption || defaultAltPrefix,
        createIdempotencyKey(),
      );
      uploaded.push({
        media_id: media.id,
        alt_text: caption || null,
      });
    }
    return uploaded;
  } catch (err) {
    await Promise.allSettled(
      uploaded.map((entry) =>
        request(`/media/${entry.media_id}`, { method: "DELETE" }, true),
      ),
    );
    throw err;
  }
}

async function attachWithRollback<T>(
  uploaded: Array<{ media_id: string; alt_text: string | null }>,
  attachFn: () => Promise<T>,
): Promise<T> {
  try {
    return await attachFn();
  } catch (err) {
    await Promise.allSettled(
      uploaded.map((entry) =>
        request(`/media/${entry.media_id}`, { method: "DELETE" }, true),
      ),
    );
    throw err;
  }
}

export async function addClassesPhotos(
  items: StagedPhotoUpload[],
  categoryTitle: string,
): Promise<InfrastructureClasses> {
  const uploaded = await uploadBatchToCloudinary(items, categoryTitle || "Classroom");
  const data = await attachWithRollback(uploaded, () =>
    request<ClassesBody>(
      "/admin/infrastructure/classes/photos",
      {
        method: "POST",
        body: JSON.stringify({ photos: uploaded }),
      },
      true,
    ),
  );
  return toClasses(data);
}

export async function reorderClassesPhotos(
  photoIds: string[],
): Promise<InfrastructureClasses> {
  const data = await request<ClassesBody>(
    "/admin/infrastructure/classes/photos/reorder",
    {
      method: "POST",
      body: JSON.stringify({ photo_ids: photoIds }),
    },
    true,
  );
  return toClasses(data);
}

export async function createLaboratory(
  name: string,
  description = "",
): Promise<InfrastructureLaboratory> {
  const data = await request<LaboratoryBody>(
    "/admin/infrastructure/laboratories",
    {
      method: "POST",
      body: JSON.stringify({ name: name.trim(), description }),
    },
    true,
  );
  return toLaboratory(data);
}

export async function updateLaboratory(
  labId: string,
  updates: { name?: string; description?: string },
): Promise<InfrastructureLaboratory> {
  const payload: Record<string, string> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description;

  const data = await request<LaboratoryBody>(
    `/admin/infrastructure/laboratories/${labId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    true,
  );
  return toLaboratory(data);
}

export async function deleteLaboratory(labId: string): Promise<void> {
  await request<void>(
    `/admin/infrastructure/laboratories/${labId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderLaboratories(
  labIds: string[],
): Promise<InfrastructureLaboratory[]> {
  const data = await request<LaboratoryBody[]>(
    "/admin/infrastructure/laboratories/reorder",
    {
      method: "POST",
      body: JSON.stringify({ lab_ids: labIds }),
    },
    true,
  );
  return data.map(toLaboratory);
}

export async function addLaboratoryPhotos(
  labId: string,
  labName: string,
  items: StagedPhotoUpload[],
): Promise<InfrastructureLaboratory> {
  const uploaded = await uploadBatchToCloudinary(items, labName);
  const data = await attachWithRollback(uploaded, () =>
    request<LaboratoryBody>(
      `/admin/infrastructure/laboratories/${labId}/photos`,
      {
        method: "POST",
        body: JSON.stringify({ photos: uploaded }),
      },
      true,
    ),
  );
  return toLaboratory(data);
}

export async function reorderLaboratoryPhotos(
  labId: string,
  photoIds: string[],
): Promise<InfrastructureLaboratory> {
  const data = await request<LaboratoryBody>(
    `/admin/infrastructure/laboratories/${labId}/photos/reorder`,
    {
      method: "POST",
      body: JSON.stringify({ photo_ids: photoIds }),
    },
    true,
  );
  return toLaboratory(data);
}

export async function updateInfrastructurePhotoCaption(
  imageId: string,
  altText: string,
): Promise<InfrastructurePhoto> {
  const data = await request<PhotoBody>(
    `/admin/infrastructure/photos/${imageId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ alt_text: altText.trim() || null }),
    },
    true,
  );
  return toPhoto(data);
}

export async function replaceInfrastructurePhotoFile(
  mediaId: string,
  file: File,
): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  await request(
    `/media/${mediaId}`,
    {
      method: "PUT",
      headers: { "X-Idempotency-Key": createIdempotencyKey() },
      body: form,
    },
    true,
  );
}

export async function deleteInfrastructurePhoto(imageId: string): Promise<void> {
  await request<void>(
    `/admin/infrastructure/photos/${imageId}`,
    { method: "DELETE" },
    true,
  );
}
