import { uploadImage } from "./mediaUploadApi";
import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";
import {
  addActivityPhotosWithDeps,
  createActivityWithDeps,
  fetchPublicActivitiesWithDeps,
  fetchPublicActivityWithDeps,
  parseExtracurricularErrorDetail,
  replaceActivityPhotoWithDeps,
  setActivityCoverWithDeps,
  toActivityPhoto,
  toExtracurricularActivity,
  updateActivityWithDeps,
  type ActivityPhoto,
  type ActivityPhotoBody,
  type ExtracurricularActivity,
  type ExtracurricularActivityBody,
  type ExtracurricularApiDeps,
  type ExtracurricularPageScope,
  type StagedActivityPhotoUpload,
} from "./extracurricularCore";

export type {
  ActivityPhoto,
  ExtracurricularActivity,
  ExtracurricularPageScope,
  StagedActivityPhotoUpload,
};

const API_BASE = "/api";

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
      throw new Error("Please log in again to manage extracurricular activities.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseExtracurricularErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: ExtracurricularApiDeps = {
  request,
  uploadImage,
  createIdempotencyKey,
};

export async function fetchPublicActivities(
  pageScope: ExtracurricularPageScope,
): Promise<ExtracurricularActivity[]> {
  return fetchPublicActivitiesWithDeps(deps, pageScope);
}

export async function fetchPublicActivity(
  pageScope: ExtracurricularPageScope,
  activityId: string,
): Promise<ExtracurricularActivity> {
  return fetchPublicActivityWithDeps(deps, pageScope, activityId);
}

export async function fetchAdminActivities(
  pageScope: ExtracurricularPageScope,
): Promise<ExtracurricularActivity[]> {
  const data = await request<ExtracurricularActivityBody[]>(
    `/admin/extracurricular-activities?page_scope=${encodeURIComponent(pageScope)}`,
    {},
    true,
  );
  return data.map(toExtracurricularActivity);
}

export async function createActivity(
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
  return createActivityWithDeps(deps, pageScope, input);
}

export async function updateActivity(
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
  return updateActivityWithDeps(deps, pageScope, activityId, updates);
}

export async function setActivityCover(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  input: {
    coverMediaId?: string | null;
    coverFile?: File;
    altText?: string;
    onProgress?: (message: string) => void;
  },
): Promise<ExtracurricularActivity> {
  return setActivityCoverWithDeps(deps, pageScope, activityId, input);
}

export async function deleteActivity(
  pageScope: ExtracurricularPageScope,
  activityId: string,
): Promise<void> {
  await request<void>(
    `/admin/extracurricular-activities/${pageScope}/${activityId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderActivities(
  pageScope: ExtracurricularPageScope,
  ids: string[],
): Promise<ExtracurricularActivity[]> {
  const data = await request<ExtracurricularActivityBody[]>(
    "/admin/extracurricular-activities/reorder",
    {
      method: "POST",
      body: JSON.stringify({ page_scope: pageScope, ids }),
    },
    true,
  );
  return data.map(toExtracurricularActivity);
}

export async function addActivityPhotos(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  activityName: string,
  items: StagedActivityPhotoUpload[],
  onProgress?: (message: string) => void,
): Promise<ExtracurricularActivity> {
  return addActivityPhotosWithDeps(
    deps,
    pageScope,
    activityId,
    activityName,
    items,
    onProgress,
  );
}

export async function replaceActivityPhoto(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  photoId: string,
  file: File,
  altText: string,
  onProgress?: (message: string) => void,
): Promise<ActivityPhoto> {
  return replaceActivityPhotoWithDeps(
    deps,
    pageScope,
    activityId,
    photoId,
    file,
    altText,
    onProgress,
  );
}

export async function updateActivityPhotoCaption(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  photoId: string,
  altText: string,
): Promise<ActivityPhoto> {
  const data = await request<ActivityPhotoBody>(
    `/admin/extracurricular-activities/${pageScope}/${activityId}/photos/${photoId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ alt_text: altText.trim() || null }),
    },
    true,
  );
  return toActivityPhoto(data);
}

export async function deleteActivityPhoto(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  photoId: string,
): Promise<void> {
  await request<void>(
    `/admin/extracurricular-activities/${pageScope}/${activityId}/photos/${photoId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderActivityPhotos(
  pageScope: ExtracurricularPageScope,
  activityId: string,
  photoIds: string[],
): Promise<ExtracurricularActivity> {
  const data = await request<ExtracurricularActivityBody>(
    `/admin/extracurricular-activities/${pageScope}/${activityId}/photos/reorder`,
    {
      method: "POST",
      body: JSON.stringify({ photo_ids: photoIds }),
    },
    true,
  );
  return toExtracurricularActivity(data);
}
