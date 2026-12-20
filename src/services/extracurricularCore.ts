import { mediaUrl, type MediaRef } from "../utils/mediaUrl.ts";

export type ExtracurricularPageScope = "nursery" | "primary";

export interface ActivityPhoto {
  id: string;
  activityId: string;
  mediaId: string;
  displayOrder: number;
  imageUrl: string;
  altText: string;
  filename: string;
  updatedAt: string;
}

export interface ExtracurricularActivity {
  id: string;
  pageScope: ExtracurricularPageScope;
  name: string;
  description: string;
  displayOrder: number;
  isActive: boolean;
  coverMediaId: string | null;
  coverImageUrl: string | null;
  coverAltText: string;
  coverFilename: string;
  photos: ActivityPhoto[];
}

export interface StagedActivityPhotoUpload {
  file: File;
  altText?: string;
}

export interface MediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename: string;
  updated_at: string;
}

export interface ActivityPhotoBody {
  id: string;
  activity_id: string;
  media_id: string;
  alt_text: string | null;
  display_order: number;
  media: MediaBody;
}

export interface ExtracurricularActivityBody {
  id: string;
  page_scope: ExtracurricularPageScope;
  name: string;
  description: string;
  display_order: number;
  is_active: boolean;
  cover_media_id: string | null;
  cover_media: MediaBody | null;
  photos: ActivityPhotoBody[];
}

export interface ExtracurricularApiDeps {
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

export function parseExtracurricularErrorDetail(
  body: unknown,
  status: number,
): string {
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

export function toActivityPhoto(body: ActivityPhotoBody): ActivityPhoto {
  return {
    id: body.id,
    activityId: body.activity_id,
    mediaId: body.media_id,
    displayOrder: body.display_order,
    imageUrl: mediaUrl(body.media) || "",
    altText: body.alt_text ?? body.media.alt_text ?? "",
    filename: body.media.original_filename,
    updatedAt: body.media.updated_at,
  };
}

export function toExtracurricularActivity(
  body: ExtracurricularActivityBody,
): ExtracurricularActivity {
  return {
    id: body.id,
    pageScope: body.page_scope,
    name: body.name,
    description: body.description || "",
    displayOrder: body.display_order,
    isActive: body.is_active,
    coverMediaId: body.cover_media_id,
    coverImageUrl: mediaUrl(body.cover_media),
    coverAltText: body.cover_media?.alt_text || body.name,
    coverFilename: body.cover_media?.original_filename || "",
    photos: (body.photos || [])
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map(toActivityPhoto),
  };
}

async function rollbackMediaIds(
  deps: ExtracurricularApiDeps,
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
  deps: ExtracurricularApiDeps,
  items: StagedActivityPhotoUpload[],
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

export async function fetchPublicActivitiesWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
): Promise<ExtracurricularActivity[]> {
  const data = await deps.request<ExtracurricularActivityBody[]>(
    `/public/extracurricular-activities?page_scope=${encodeURIComponent(pageScope)}`,
  );
  return data.map(toExtracurricularActivity);
}

export async function fetchPublicActivityWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  activityId: string,
): Promise<ExtracurricularActivity> {
  const data = await deps.request<ExtracurricularActivityBody>(
    `/public/extracurricular-activities/${pageScope}/${activityId}`,
  );
  return toExtracurricularActivity(data);
}

export async function createActivityWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  input: {
    name: string;
    description: string;
    displayOrder: number;
    isActive: boolean;
    coverFile?: File | null;
    coverPhotoIndex?: number | null;
    galleryFiles: StagedActivityPhotoUpload[];
    onProgress?: (message: string) => void;
  },
): Promise<ExtracurricularActivity> {
  const hasExplicitCoverFile = Boolean(input.coverFile);
  const totalUploads = (hasExplicitCoverFile ? 1 : 0) + input.galleryFiles.length;
  const uploadedIds: string[] = [];

  try {
    let coverMediaId: string | null = null;
    if (input.coverFile) {
      input.onProgress?.(
        totalUploads > 1
          ? `Uploading cover photo (1 of ${totalUploads})…`
          : "Uploading cover photo…",
      );
      const coverMedia = await deps.uploadImage(
        input.coverFile,
        input.name.trim() || "Activity cover photo",
        deps.createIdempotencyKey(),
      );
      coverMediaId = coverMedia.id;
      uploadedIds.push(coverMedia.id);
    }

    const galleryUploaded = await uploadBatch(
      deps,
      input.galleryFiles,
      input.name.trim() || "Activity photo",
      input.onProgress,
      hasExplicitCoverFile ? 1 : 0,
      totalUploads,
    );
    for (const item of galleryUploaded) {
      uploadedIds.push(item.media_id);
    }

    input.onProgress?.("Saving activity…");
    const created = await deps.request<ExtracurricularActivityBody>(
      "/admin/extracurricular-activities",
      {
        method: "POST",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({
          page_scope: pageScope,
          name: input.name.trim(),
          description: input.description,
          display_order: input.displayOrder,
          is_active: input.isActive,
          cover_media_id: coverMediaId,
          cover_photo_index:
            coverMediaId === null && input.coverPhotoIndex !== undefined
              ? input.coverPhotoIndex
              : null,
          photos: galleryUploaded,
        }),
      },
      true,
    );
    return toExtracurricularActivity(created);
  } catch (err) {
    await rollbackMediaIds(deps, uploadedIds);
    throw err;
  }
}

export async function updateActivityWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  activityId: string,
  updates: {
    name?: string;
    description?: string;
    displayOrder?: number;
    isActive?: boolean;
    coverFile?: File;
    coverAltText?: string;
    clearCover?: boolean;
    onProgress?: (message: string) => void;
  },
): Promise<ExtracurricularActivity> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description;
  if (updates.displayOrder !== undefined) payload.display_order = updates.displayOrder;
  if (updates.isActive !== undefined) payload.is_active = updates.isActive;
  if (updates.clearCover) payload.cover_media_id = null;

  let uploadedCoverId: string | null = null;
  try {
    if (updates.coverFile) {
      updates.onProgress?.("Uploading replacement cover photo…");
      const media = await deps.uploadImage(
        updates.coverFile,
        updates.coverAltText?.trim() || updates.name?.trim() || "Activity cover photo",
        deps.createIdempotencyKey(),
      );
      uploadedCoverId = media.id;
      payload.cover_media_id = media.id;
    }

    updates.onProgress?.("Saving activity changes…");
    const data = await deps.request<ExtracurricularActivityBody>(
      `/admin/extracurricular-activities/${pageScope}/${activityId}`,
      {
        method: "PATCH",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify(payload),
      },
      true,
    );
    return toExtracurricularActivity(data);
  } catch (err) {
    if (uploadedCoverId) {
      await rollbackMediaIds(deps, [uploadedCoverId]);
    }
    throw err;
  }
}

export async function setActivityCoverWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  activityId: string,
  input: {
    coverMediaId?: string | null;
    coverFile?: File;
    altText?: string;
    onProgress?: (message: string) => void;
  },
): Promise<ExtracurricularActivity> {
  let uploadedCoverId: string | null = null;
  try {
    let resolvedCoverId = input.coverMediaId ?? null;
    if (input.coverFile) {
      input.onProgress?.("Uploading cover photo…");
      const media = await deps.uploadImage(
        input.coverFile,
        input.altText?.trim() || "Activity cover photo",
        deps.createIdempotencyKey(),
      );
      uploadedCoverId = media.id;
      resolvedCoverId = media.id;
    }

    input.onProgress?.("Updating cover photo…");
    const data = await deps.request<ExtracurricularActivityBody>(
      `/admin/extracurricular-activities/${pageScope}/${activityId}/cover`,
      {
        method: "PUT",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({ cover_media_id: resolvedCoverId }),
      },
      true,
    );
    return toExtracurricularActivity(data);
  } catch (err) {
    if (uploadedCoverId) {
      await rollbackMediaIds(deps, [uploadedCoverId]);
    }
    throw err;
  }
}

export async function addActivityPhotosWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  activityId: string,
  activityName: string,
  items: StagedActivityPhotoUpload[],
  onProgress?: (message: string) => void,
): Promise<ExtracurricularActivity> {
  const uploaded = await uploadBatch(
    deps,
    items,
    activityName,
    onProgress,
    0,
    items.length,
  );
  try {
    onProgress?.("Attaching photos to activity…");
    const data = await deps.request<ExtracurricularActivityBody>(
      `/admin/extracurricular-activities/${pageScope}/${activityId}/photos`,
      {
        method: "POST",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({ photos: uploaded }),
      },
      true,
    );
    return toExtracurricularActivity(data);
  } catch (err) {
    await rollbackMediaIds(
      deps,
      uploaded.map((entry) => entry.media_id),
    );
    throw err;
  }
}

export async function replaceActivityPhotoWithDeps(
  deps: ExtracurricularApiDeps,
  pageScope: ExtracurricularPageScope,
  activityId: string,
  photoId: string,
  file: File,
  altText: string,
  onProgress?: (message: string) => void,
): Promise<ActivityPhoto> {
  let uploadedId: string | null = null;
  try {
    onProgress?.("Uploading replacement photo…");
    const media = await deps.uploadImage(
      file,
      altText.trim() || "Activity gallery photo",
      deps.createIdempotencyKey(),
    );
    uploadedId = media.id;

    onProgress?.("Updating activity gallery…");
    const data = await deps.request<ActivityPhotoBody>(
      `/admin/extracurricular-activities/${pageScope}/${activityId}/photos/${photoId}`,
      {
        method: "PATCH",
        headers: { "X-Idempotency-Key": deps.createIdempotencyKey() },
        body: JSON.stringify({ media_id: media.id }),
      },
      true,
    );
    return toActivityPhoto(data);
  } catch (err) {
    if (uploadedId) {
      await rollbackMediaIds(deps, [uploadedId]);
    }
    throw err;
  }
}
