import { mediaUrl, type MediaRef } from "../utils/mediaUrl.ts";

export type TeacherSchoolSection = "nursery" | "primary" | "higher-secondary";

export const TEACHER_SECTIONS: ReadonlyArray<{
  key: TeacherSchoolSection;
  label: string;
}> = [
  { key: "nursery", label: "Nursery and Primary" },
  { key: "primary", label: "Primary" },
  { key: "higher-secondary", label: "Higher Secondary" },
];

export interface Teacher {
  id: string;
  schoolSection: TeacherSchoolSection;
  teacherName: string;
  qualification: string;
  displayOrder: number;
  isActive: boolean;
  mediaId: string | null;
  imageUrl: string | null;
  imageAlt: string;
  imageWidth: number | null;
  imageHeight: number | null;
  filename: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TeacherMediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename?: string;
  width?: number | null;
  height?: number | null;
  updated_at?: string;
}

export interface TeacherBody {
  id: string;
  school_section: TeacherSchoolSection;
  teacher_name: string;
  qualification: string;
  display_order: number;
  is_active?: boolean;
  media_id: string | null;
  media: TeacherMediaBody | null;
  created_at?: string;
  updated_at?: string;
}

export interface TeachersApiDeps {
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

export function getTeacherSectionLabel(section: TeacherSchoolSection): string {
  return (
    TEACHER_SECTIONS.find((entry) => entry.key === section)?.label ?? section
  );
}

export function parseTeacherErrorDetail(body: unknown, status: number): string {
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

export function toTeacher(body: TeacherBody): Teacher {
  return {
    id: body.id,
    schoolSection: body.school_section,
    teacherName: body.teacher_name,
    qualification: body.qualification,
    displayOrder: body.display_order,
    isActive: body.is_active ?? true,
    mediaId: body.media_id,
    imageUrl: mediaUrl(body.media),
    imageAlt: body.media?.alt_text || body.teacher_name,
    imageWidth: body.media?.width ?? null,
    imageHeight: body.media?.height ?? null,
    filename: body.media?.original_filename || "",
    createdAt: body.created_at,
    updatedAt: body.updated_at,
  };
}

export function sortTeachers(teachers: Teacher[]): Teacher[] {
  return teachers.slice().sort((a, b) => a.displayOrder - b.displayOrder);
}

async function rollbackMediaId(
  deps: TeachersApiDeps,
  mediaId: string | null,
): Promise<void> {
  if (!mediaId) return;
  await deps
    .request(`/media/${mediaId}`, { method: "DELETE" }, true)
    .catch(() => undefined);
}

export async function fetchPublicTeachersWithDeps(
  deps: TeachersApiDeps,
  schoolSection: TeacherSchoolSection,
): Promise<Teacher[]> {
  const params = new URLSearchParams({ school_section: schoolSection });
  const data = await deps.request<TeacherBody[]>(
    `/public/teachers?${params.toString()}`,
    { cache: "no-store" },
    false,
  );
  return sortTeachers(data.map(toTeacher));
}

export async function fetchAdminTeachersWithDeps(
  deps: TeachersApiDeps,
  schoolSection?: TeacherSchoolSection,
): Promise<Teacher[]> {
  const query = schoolSection
    ? `?${new URLSearchParams({ school_section: schoolSection }).toString()}`
    : "";
  const data = await deps.request<TeacherBody[]>(
    `/admin/teachers${query}`,
    { cache: "no-store" },
    true,
  );
  return sortTeachers(data.map(toTeacher));
}

export async function createTeacherWithDeps(
  deps: TeachersApiDeps,
  input: {
    schoolSection: TeacherSchoolSection;
    teacherName: string;
    qualification: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<Teacher> {
  let resolvedMediaId = input.mediaId ?? null;
  let uploadedHereId: string | null = null;

  if (input.photoFile && !resolvedMediaId) {
    const uploaded = await deps.uploadImage(
      input.photoFile,
      input.teacherName.trim() || "Teacher",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  try {
    const created = await deps.request<TeacherBody>(
      "/admin/teachers",
      {
        method: "POST",
        headers: input.idempotencyKey
          ? { "X-Idempotency-Key": input.idempotencyKey }
          : undefined,
        body: JSON.stringify({
          school_section: input.schoolSection,
          teacher_name: input.teacherName.trim(),
          qualification: input.qualification.trim(),
          display_order: input.displayOrder,
          is_active: input.isActive ?? true,
          media_id: resolvedMediaId,
        }),
      },
      true,
    );
    return toTeacher(created);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function updateTeacherWithDeps(
  deps: TeachersApiDeps,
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
  let resolvedMediaId = updates.mediaId;
  let uploadedHereId: string | null = null;

  if (updates.photoFile && resolvedMediaId === undefined) {
    const uploaded = await deps.uploadImage(
      updates.photoFile,
      updates.teacherName?.trim() || "Teacher",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  const payload: Record<string, unknown> = {};
  if (updates.schoolSection !== undefined) {
    payload.school_section = updates.schoolSection;
  }
  if (updates.teacherName !== undefined) {
    payload.teacher_name = updates.teacherName.trim();
  }
  if (updates.qualification !== undefined) {
    payload.qualification = updates.qualification.trim();
  }
  if (updates.displayOrder !== undefined) {
    payload.display_order = updates.displayOrder;
  }
  if (updates.isActive !== undefined) {
    payload.is_active = updates.isActive;
  }
  if (resolvedMediaId !== undefined) {
    payload.media_id = resolvedMediaId;
  }

  try {
    const updated = await deps.request<TeacherBody>(
      `/admin/teachers/${teacherId}`,
      {
        method: "PATCH",
        headers: updates.idempotencyKey
          ? { "X-Idempotency-Key": updates.idempotencyKey }
          : undefined,
        body: JSON.stringify(payload),
      },
      true,
    );
    return toTeacher(updated);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function deleteTeacherWithDeps(
  deps: TeachersApiDeps,
  teacherId: string,
): Promise<void> {
  await deps.request<void>(
    `/admin/teachers/${teacherId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderTeachersWithDeps(
  deps: TeachersApiDeps,
  schoolSection: TeacherSchoolSection,
  teacherIds: string[],
): Promise<Teacher[]> {
  const data = await deps.request<TeacherBody[]>(
    "/admin/teachers/reorder",
    {
      method: "POST",
      body: JSON.stringify({
        school_section: schoolSection,
        ids: teacherIds,
      }),
    },
    true,
  );
  return sortTeachers(data.map(toTeacher));
}
