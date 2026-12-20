import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";
import { uploadImage } from "./mediaUploadApi";
import {
  createSchoolLandDonorWithDeps,
  deleteSchoolLandDonorWithDeps,
  fetchAdminSchoolLandDonorsWithDeps,
  fetchPublicSchoolLandDonorsWithDeps,
  parseSchoolLandDonorErrorDetail,
  reorderSchoolLandDonorsWithDeps,
  updateSchoolLandDonorWithDeps,
  type SchoolLandDonor,
  type SchoolLandDonorsApiDeps,
} from "./schoolLandDonorsCore";

export type { SchoolLandDonor };

const API_BASE = "/api";
const DONORS_UPDATED_EVENT = "smdpvc:school-land-donors-updated";

export function notifySchoolLandDonorsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DONORS_UPDATED_EVENT));
  }
}

export function subscribeSchoolLandDonorsUpdated(
  listener: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(DONORS_UPDATED_EVENT, listener);
  return () => window.removeEventListener(DONORS_UPDATED_EVENT, listener);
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
      throw new Error("Please log in again to manage School Land Donors.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseSchoolLandDonorErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: SchoolLandDonorsApiDeps = {
  request,
  uploadImage,
  createIdempotencyKey,
};

export async function fetchPublicSchoolLandDonors(): Promise<
  SchoolLandDonor[]
> {
  return fetchPublicSchoolLandDonorsWithDeps(deps);
}

export async function fetchAdminSchoolLandDonors(): Promise<
  SchoolLandDonor[]
> {
  return fetchAdminSchoolLandDonorsWithDeps(deps);
}

export async function createSchoolLandDonor(input: {
  donorName: string;
  donorDetails: string;
  displayOrder?: number;
  isActive?: boolean;
  mediaId?: string | null;
  photoFile?: File;
  idempotencyKey?: string;
}): Promise<SchoolLandDonor> {
  const created = await createSchoolLandDonorWithDeps(deps, input);
  notifySchoolLandDonorsUpdated();
  return created;
}

export async function updateSchoolLandDonor(
  donorId: string,
  updates: {
    donorName?: string;
    donorDetails?: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<SchoolLandDonor> {
  const updated = await updateSchoolLandDonorWithDeps(deps, donorId, updates);
  notifySchoolLandDonorsUpdated();
  return updated;
}

export async function deleteSchoolLandDonor(donorId: string): Promise<void> {
  await deleteSchoolLandDonorWithDeps(deps, donorId);
  notifySchoolLandDonorsUpdated();
}

export async function reorderSchoolLandDonors(
  donorIds: string[],
): Promise<SchoolLandDonor[]> {
  const reordered = await reorderSchoolLandDonorsWithDeps(deps, donorIds);
  notifySchoolLandDonorsUpdated();
  return reordered;
}

export async function cleanupUnusedMedia(mediaId: string): Promise<void> {
  await request<void>(`/media/${mediaId}`, { method: "DELETE" }, true).catch(
    () => undefined,
  );
}
