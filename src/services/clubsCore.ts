import { mediaUrl, type MediaRef } from "../utils/mediaUrl.ts";

export interface ClubPhoto {
  id: string;
  clubId: string;
  mediaId: string;
  displayOrder: number;
  imageUrl: string;
  altText: string;
  filename: string;
  updatedAt: string;
}

export interface ClubItem {
  id: string;
  name: string;
  description: string;
  displayOrder: number;
  isActive: boolean;
  coverMediaId: string | null;
  coverImageUrl: string | null;
  coverAltText: string;
  coverFilename: string;
  photos: ClubPhoto[];
}

export interface StagedClubPhotoUpload {
  file: File;
  altText?: string;
}

export interface MediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename: string;
  updated_at: string;
}

export interface ClubPhotoBody {
  id: string;
  club_id: string;
  media_id: string;
  alt_text: string | null;
  display_order: number;
  media: MediaBody;
}

export interface ClubBody {
  id: string;
  name: string;
  description: string;
  display_order: number;
  is_active: boolean;
  media_id: string | null;
  media: MediaBody | null;
  photos: ClubPhotoBody[];
}

export interface ClubsApiDeps {
  request: <T>(
    endpoint: string,
    options?: RequestInit,
    authenticated?: boolean,
  ) => Promise<T>;
  uploadImage: (
    file: File,
    altText: string,
    idempotencyKey?: string,
  ) => Promise<{ id: string }>;
  createIdempotencyKey: () => string;
}

export function parseClubErrorDetail(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string" && detail) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        return String((first as { msg: unknown }).msg);
      }
    }
  }
  return `Request failed with status ${status}`;
}

export function toClubPhoto(body: ClubPhotoBody): ClubPhoto {
  return {
    id: body.id,
    clubId: body.club_id,
    mediaId: body.media_id,
    displayOrder: body.display_order,
    imageUrl: mediaUrl(body.media) || "",
    altText: body.alt_text ?? body.media.alt_text ?? "",
    filename: body.media.original_filename,
    updatedAt: body.media.updated_at,
  };
}

export function toClubItem(body: ClubBody): ClubItem {
  return {
    id: body.id,
    name: body.name,
    description: body.description || "",
    displayOrder: body.display_order,
    isActive: body.is_active,
    coverMediaId: body.media_id,
    coverImageUrl: mediaUrl(body.media),
    coverAltText: body.media?.alt_text || body.name,
    coverFilename: body.media?.original_filename || "",
    photos: (body.photos || [])
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map(toClubPhoto),
  };
}

async function rollbackMediaIds(
  deps: ClubsApiDeps,
  mediaIds: string[],
): Promise<void> {
  if (mediaIds.length === 0) return;
  await Promise.allSettled(
    mediaIds.map((id) =>
      deps.request(`/media/${id}`, { method: "DELETE" }, true),
    ),
  );
}

async function uploadBatch(
  deps: ClubsApiDeps,
  items: StagedClubPhotoUpload[],
  defaultAltPrefix: string,
  onProgress?: (message: string) => void,
  startCount = 0,
  totalCount = items.length,
): Promise<Array<{ media_id: string; alt_text: string | null }>> {
  const uploaded: Array<{ media_id: string; alt_text: string | null }> = [];
  try {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      onProgress?.(
        `Uploading photo ${startCount + index + 1} of ${totalCount}…`,
      );
      const caption = item.altText?.trim() || "";
      const media = await deps.uploadImage(
        item.file,
        caption || defaultAltPrefix,
        deps.createIdempotencyKey(),
      );
      uploaded.push({
        media_id: media.id,
        alt_text: caption || null,
      });
    }
    return uploaded;
  } catch (err) {
    await rollbackMediaIds(
      deps,
      uploaded.map((entry) => entry.media_id),
    );
    throw err;
  }
}

export async function fetchPublicClubsWithDeps(
  deps: ClubsApiDeps,
): Promise<ClubItem[]> {
  const data = await deps.request<ClubBody[]>("/public/clubs");
  return data.map(toClubItem);
}

export async function fetchPublicClubWithDeps(
  deps: ClubsApiDeps,
  clubId: string,
): Promise<ClubItem> {
  const data = await deps.request<ClubBody>(`/public/clubs/${clubId}`);
  return toClubItem(data);
}

export async function createClubWithDeps(
  deps: ClubsApiDeps,
  input: {
    name: string;
    description: string;
    displayOrder: number;
    coverFile: File;
    galleryFiles: StagedClubPhotoUpload[];
    onProgress?: (message: string) => void;
  },
): Promise<ClubItem> {
  const totalUploads = 1 + input.galleryFiles.length;
  const uploadedIds: string[] = [];

  try {
    input.onProgress?.(
      totalUploads > 1
        ? `Uploading cover photo (1 of ${totalUploads})…`
        : "Uploading cover photo…",
    );
    const coverMedia = await deps.uploadImage(
      input.coverFile,
      input.name.trim() || "Club cover photo",
      deps.createIdempotencyKey(),
    );
    uploadedIds.push(coverMedia.id);

    const galleryUploaded = await uploadBatch(
      deps,
      input.galleryFiles,
      input.name.trim() || "Club photo",
      input.onProgress,
      1,
      totalUploads,
    );
    for (const item of galleryUploaded) {
      uploadedIds.push(item.media_id);
    }

    input.onProgress?.("Saving club…");
    const created = await deps.request<ClubBody>(
      "/admin/clubs",
      {
        method: "POST",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({
          name: input.name.trim(),
          description: input.description,
          display_order: input.displayOrder,
          is_active: true,
          media_id: coverMedia.id,
          photos: galleryUploaded,
        }),
      },
      true,
    );
    return toClubItem(created);
  } catch (err) {
    await rollbackMediaIds(deps, uploadedIds);
    throw err;
  }
}

export async function updateClubWithDeps(
  deps: ClubsApiDeps,
  clubId: string,
  updates: {
    name?: string;
    description?: string;
    displayOrder?: number;
    isActive?: boolean;
    coverFile?: File;
    coverAltText?: string;
    onProgress?: (message: string) => void;
  },
): Promise<ClubItem> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description;
  if (updates.displayOrder !== undefined) payload.display_order = updates.displayOrder;
  if (updates.isActive !== undefined) payload.is_active = updates.isActive;

  let uploadedCoverId: string | null = null;
  try {
    if (updates.coverFile) {
      updates.onProgress?.("Uploading replacement cover photo…");
      const media = await deps.uploadImage(
        updates.coverFile,
        updates.coverAltText?.trim() || updates.name?.trim() || "Club cover photo",
        deps.createIdempotencyKey(),
      );
      uploadedCoverId = media.id;
      payload.media_id = media.id;
    }

    updates.onProgress?.("Saving club changes…");
    const data = await deps.request<ClubBody>(
      `/admin/clubs/${clubId}`,
      {
        method: "PATCH",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify(payload),
      },
      true,
    );
    return toClubItem(data);
  } catch (err) {
    if (uploadedCoverId) {
      await rollbackMediaIds(deps, [uploadedCoverId]);
    }
    throw err;
  }
}

export async function addClubPhotosWithDeps(
  deps: ClubsApiDeps,
  clubId: string,
  clubName: string,
  items: StagedClubPhotoUpload[],
  onProgress?: (message: string) => void,
): Promise<ClubItem> {
  const uploaded = await uploadBatch(
    deps,
    items,
    clubName,
    onProgress,
    0,
    items.length,
  );
  try {
    onProgress?.("Attaching photos to club…");
    const data = await deps.request<ClubBody>(
      `/admin/clubs/${clubId}/photos`,
      {
        method: "POST",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({ photos: uploaded }),
      },
      true,
    );
    return toClubItem(data);
  } catch (err) {
    await rollbackMediaIds(
      deps,
      uploaded.map((entry) => entry.media_id),
    );
    throw err;
  }
}

export async function replaceClubPhotoWithDeps(
  deps: ClubsApiDeps,
  clubId: string,
  photoId: string,
  file: File,
  altText: string,
  onProgress?: (message: string) => void,
): Promise<ClubPhoto> {
  let uploadedId: string | null = null;
  try {
    onProgress?.("Uploading replacement photo…");
    const media = await deps.uploadImage(
      file,
      altText.trim() || "Club gallery photo",
      deps.createIdempotencyKey(),
    );
    uploadedId = media.id;

    onProgress?.("Updating club gallery…");
    const data = await deps.request<ClubPhotoBody>(
      `/admin/clubs/${clubId}/photos/${photoId}`,
      {
        method: "PATCH",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({ media_id: media.id }),
      },
      true,
    );
    return toClubPhoto(data);
  } catch (err) {
    if (uploadedId) {
      await rollbackMediaIds(deps, [uploadedId]);
    }
    throw err;
  }
}
