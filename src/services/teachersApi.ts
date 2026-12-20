import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";
import { uploadImage } from "./mediaUploadApi";
import {
  createTeacherWithDeps,
  deleteTeacherWithDeps,
  fetchAdminTeachersWithDeps,
  fetchPublicTeachersWithDeps,
  getTeacherSectionLabel,
  parseTeacherErrorDetail,
  reorderTeachersWithDeps,
  TEACHER_SECTIONS,
  updateTeacherWithDeps,
  type Teacher,
  type TeacherSchoolSection,
  type TeachersApiDeps,
} from "./teachersCore";

export {
  getTeacherSectionLabel,
  TEACHER_SECTIONS,
  type Teacher,
  type TeacherSchoolSection,
};

const API_BASE = "/api";
const TEACHERS_UPDATED_EVENT = "smdpvc:teachers-updated";

export function notifyTeachersUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TEACHERS_UPDATED_EVENT));
  }
}

export function subscribeTeachersUpdated(listener: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(TEACHERS_UPDATED_EVENT, listener);
  return () => window.removeEventListener(TEACHERS_UPDATED_EVENT, listener);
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
      throw new Error("Please log in again to manage Teachers.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseTeacherErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: TeachersApiDeps = {
  request,
  uploadImage,
  createIdempotencyKey,
};

export async function fetchPublicTeachers(
  schoolSection: TeacherSchoolSection,
): Promise<Teacher[]> {
  return fetchPublicTeachersWithDeps(deps, schoolSection);
}

export async function fetchAdminTeachers(
  schoolSection?: TeacherSchoolSection,
): Promise<Teacher[]> {
  return fetchAdminTeachersWithDeps(deps, schoolSection);
}

export async function createTeacher(input: {
  schoolSection: TeacherSchoolSection;
  teacherName: string;
  qualification: string;
  displayOrder?: number;
  isActive?: boolean;
  mediaId?: string | null;
  photoFile?: File;
  idempotencyKey?: string;
}): Promise<Teacher> {
  const created = await createTeacherWithDeps(deps, input);
  notifyTeachersUpdated();
  return created;
}

export async function updateTeacher(
  teacherId: string,
  updates: {
    schoolSection?: TeacherSchoolSection;
    teacherName?: string;
    qualification?: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<Teacher> {
  const updated = await updateTeacherWithDeps(deps, teacherId, updates);
  notifyTeachersUpdated();
  return updated;
}

export async function deleteTeacher(teacherId: string): Promise<void> {
  await deleteTeacherWithDeps(deps, teacherId);
  notifyTeachersUpdated();
}

export async function reorderTeachers(
  schoolSection: TeacherSchoolSection,
  teacherIds: string[],
): Promise<Teacher[]> {
  const reordered = await reorderTeachersWithDeps(
    deps,
    schoolSection,
    teacherIds,
  );
  notifyTeachersUpdated();
  return reordered;
}

export async function cleanupUnusedMedia(mediaId: string): Promise<void> {
  await request<void>(`/media/${mediaId}`, { method: "DELETE" }, true).catch(
    () => undefined,
  );
}
