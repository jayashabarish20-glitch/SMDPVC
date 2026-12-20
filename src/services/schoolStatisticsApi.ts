import { getToken } from "../utils/storage";
import { createIdempotencyKey } from "../utils/submissionGuard";
import {
  deleteSchoolStatisticsWithDeps,
  fetchAdminSchoolStatisticsWithDeps,
  fetchPublicSchoolStatisticsWithDeps,
  getSchoolStatSectionLabel,
  parseSchoolStatisticsErrorDetail,
  parseWholeNumberInput,
  SCHOOL_STAT_SECTIONS,
  upsertSchoolStatisticsWithDeps,
  type SchoolStatistics,
  type SchoolStatisticsApiDeps,
  type SchoolStatSection,
} from "./schoolStatisticsCore";

export {
  getSchoolStatSectionLabel,
  parseWholeNumberInput,
  SCHOOL_STAT_SECTIONS,
  type SchoolStatistics,
  type SchoolStatSection,
};

const API_BASE = "/api";
const SCHOOL_STATS_UPDATED_EVENT = "smdpvc:school-statistics-updated";

export function notifySchoolStatisticsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SCHOOL_STATS_UPDATED_EVENT));
  }
}

export function subscribeSchoolStatisticsUpdated(
  listener: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(SCHOOL_STATS_UPDATED_EVENT, listener);
  return () =>
    window.removeEventListener(SCHOOL_STATS_UPDATED_EVENT, listener);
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
      throw new Error("Please log in again to manage School Statistics.");
    }
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });
  if (authenticated && (response.status === 401 || response.status === 403)) {
    throw new Error("Unauthorized - please log in again");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(parseSchoolStatisticsErrorDetail(body, response.status));
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const deps: SchoolStatisticsApiDeps = {
  request,
  createIdempotencyKey,
};

export async function fetchPublicSchoolStatistics(
  schoolSection: SchoolStatSection,
): Promise<SchoolStatistics | null> {
  return fetchPublicSchoolStatisticsWithDeps(deps, schoolSection);
}

export async function fetchAdminSchoolStatistics(
  schoolSection: SchoolStatSection,
): Promise<SchoolStatistics | null> {
  return fetchAdminSchoolStatisticsWithDeps(deps, schoolSection);
}

export async function upsertSchoolStatistics(
  schoolSection: SchoolStatSection,
  counts: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    idempotencyKey?: string;
  },
): Promise<SchoolStatistics> {
  const saved = await upsertSchoolStatisticsWithDeps(
    deps,
    schoolSection,
    counts,
  );
  notifySchoolStatisticsUpdated();
  return saved;
}

export async function deleteSchoolStatistics(
  schoolSection: SchoolStatSection,
): Promise<void> {
  await deleteSchoolStatisticsWithDeps(deps, schoolSection);
  notifySchoolStatisticsUpdated();
}
