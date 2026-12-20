export type SchoolStatSection = "nursery" | "primary" | "higher-secondary";

export const SCHOOL_STAT_SECTIONS: ReadonlyArray<{
  key: SchoolStatSection;
  label: string;
}> = [
  { key: "nursery", label: "Nursery and Primary" },
  { key: "primary", label: "Primary" },
  { key: "higher-secondary", label: "Higher Secondary" },
];

export interface SchoolStatistics {
  schoolSection: SchoolStatSection;
  totalStudents: number;
  totalTeachers: number;
  totalClasses: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SchoolStatisticsBody {
  id?: string;
  school_section: SchoolStatSection;
  total_students: number;
  total_teachers: number;
  total_classes: number;
  created_at?: string;
  updated_at?: string;
}

export interface SchoolStatisticsApiDeps {
  request: <T>(
    endpoint: string,
    options?: RequestInit,
    authenticated?: boolean,
  ) => Promise<T>;
  createIdempotencyKey: () => string;
}

export function getSchoolStatSectionLabel(section: SchoolStatSection): string {
  return (
    SCHOOL_STAT_SECTIONS.find((entry) => entry.key === section)?.label ??
    section
  );
}

export function parseSchoolStatisticsErrorDetail(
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

/**
 * Parses a form input string as a non-negative whole number (0, 1, 2, ...).
 * Throws a user-friendly Error if blank, negative, fractional, or non-numeric.
 */
export function parseWholeNumberInput(raw: string, fieldLabel: string): number {
  const cleaned = raw.trim();
  if (!cleaned) {
    throw new Error(`${fieldLabel} is required.`);
  }
  if (!/^\d+$/.test(cleaned)) {
    throw new Error(`${fieldLabel} must be a non-negative whole number.`);
  }
  const value = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldLabel} must be a valid non-negative whole number.`);
  }
  return value;
}

export function toSchoolStatistics(
  body: SchoolStatisticsBody,
): SchoolStatistics {
  return {
    schoolSection: body.school_section,
    totalStudents: body.total_students,
    totalTeachers: body.total_teachers,
    totalClasses: body.total_classes,
    createdAt: body.created_at,
    updatedAt: body.updated_at,
  };
}

export async function fetchPublicSchoolStatisticsWithDeps(
  deps: SchoolStatisticsApiDeps,
  schoolSection: SchoolStatSection,
): Promise<SchoolStatistics | null> {
  const params = new URLSearchParams({ school_section: schoolSection });
  const data = await deps.request<SchoolStatisticsBody | null>(
    `/public/school-statistics?${params.toString()}`,
    { cache: "no-store" },
    false,
  );
  return data ? toSchoolStatistics(data) : null;
}

export async function fetchAdminSchoolStatisticsWithDeps(
  deps: SchoolStatisticsApiDeps,
  schoolSection: SchoolStatSection,
): Promise<SchoolStatistics | null> {
  const data = await deps.request<SchoolStatisticsBody | null>(
    `/admin/school-statistics/${encodeURIComponent(schoolSection)}`,
    { cache: "no-store" },
    true,
  );
  return data ? toSchoolStatistics(data) : null;
}

export async function upsertSchoolStatisticsWithDeps(
  deps: SchoolStatisticsApiDeps,
  schoolSection: SchoolStatSection,
  counts: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    idempotencyKey?: string;
  },
): Promise<SchoolStatistics> {
  const saved = await deps.request<SchoolStatisticsBody>(
    `/admin/school-statistics/${encodeURIComponent(schoolSection)}`,
    {
      method: "PUT",
      headers: counts.idempotencyKey
        ? { "X-Idempotency-Key": counts.idempotencyKey }
        : undefined,
      body: JSON.stringify({
        total_students: counts.totalStudents,
        total_teachers: counts.totalTeachers,
        total_classes: counts.totalClasses,
      }),
    },
    true,
  );
  return toSchoolStatistics(saved);
}

export async function deleteSchoolStatisticsWithDeps(
  deps: SchoolStatisticsApiDeps,
  schoolSection: SchoolStatSection,
): Promise<void> {
  await deps.request<void>(
    `/admin/school-statistics/${encodeURIComponent(schoolSection)}`,
    { method: "DELETE" },
    true,
  );
}
