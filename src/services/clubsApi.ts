import { uploadImage } from "./mediaUploadApi";
import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";
import {
  addClubPhotosWithDeps,
  createClubWithDeps,
  fetchPublicClubsWithDeps,
  fetchPublicClubWithDeps,
  parseClubErrorDetail,
  replaceClubPhotoWithDeps,
  toClubItem,
  toClubPhoto,
  updateClubWithDeps,
  type ClubBody,
  type ClubItem,
  type ClubPhoto,
  type ClubPhotoBody,
  type ClubsApiDeps,
  type StagedClubPhotoUpload,
} from "./clubsCore";

export type { ClubItem, ClubPhoto, StagedClubPhotoUpload };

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
      throw new Error("Please log in again to manage clubs.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseClubErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: ClubsApiDeps = {
  request,
  uploadImage,
  createIdempotencyKey,
};

export async function fetchPublicClubs(): Promise<ClubItem[]> {
  return fetchPublicClubsWithDeps(deps);
}

export async function fetchPublicClub(clubId: string): Promise<ClubItem> {
  return fetchPublicClubWithDeps(deps, clubId);
}

export async function fetchAdminClubs(): Promise<ClubItem[]> {
  const data = await request<ClubBody[]>("/admin/clubs", {}, true);
  return data.map(toClubItem);
}

export async function createClub(input: {
  name: string;
  description: string;
  displayOrder: number;
  coverFile: File;
  galleryFiles: StagedClubPhotoUpload[];
  onProgress?: (message: string) => void;
}): Promise<ClubItem> {
  return createClubWithDeps(deps, input);
}

export async function updateClub(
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
  return updateClubWithDeps(deps, clubId, updates);
}

export async function deleteClub(clubId: string): Promise<void> {
  await request<void>(`/admin/clubs/${clubId}`, { method: "DELETE" }, true);
}

export async function reorderClubs(clubIds: string[]): Promise<ClubItem[]> {
  const data = await request<ClubBody[]>(
    "/admin/clubs/reorder",
    {
      method: "POST",
      body: JSON.stringify({ ids: clubIds }),
    },
    true,
  );
  return data.map(toClubItem);
}

export async function addClubPhotos(
  clubId: string,
  clubName: string,
  items: StagedClubPhotoUpload[],
  onProgress?: (message: string) => void,
): Promise<ClubItem> {
  return addClubPhotosWithDeps(deps, clubId, clubName, items, onProgress);
}

export async function replaceClubPhoto(
  clubId: string,
  photoId: string,
  file: File,
  altText: string,
  onProgress?: (message: string) => void,
): Promise<ClubPhoto> {
  return replaceClubPhotoWithDeps(deps, clubId, photoId, file, altText, onProgress);
}

export async function updateClubPhotoCaption(
  clubId: string,
  photoId: string,
  altText: string,
): Promise<ClubPhoto> {
  const data = await request<ClubPhotoBody>(
    `/admin/clubs/${clubId}/photos/${photoId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ alt_text: altText.trim() || null }),
    },
    true,
  );
  return toClubPhoto(data);
}

export async function deleteClubPhoto(
  clubId: string,
  photoId: string,
): Promise<void> {
  await request<void>(
    `/admin/clubs/${clubId}/photos/${photoId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderClubPhotos(
  clubId: string,
  photoIds: string[],
): Promise<ClubItem> {
  const data = await request<ClubBody>(
    `/admin/clubs/${clubId}/photos/reorder`,
    {
      method: "POST",
      body: JSON.stringify({ photo_ids: photoIds }),
    },
    true,
  );
  return toClubItem(data);
}
