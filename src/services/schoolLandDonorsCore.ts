import { mediaUrl, type MediaRef } from "../utils/mediaUrl.ts";

export interface SchoolLandDonor {
  id: string;
  donorName: string;
  donorDetails: string;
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

export interface DonorMediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename?: string;
  width?: number | null;
  height?: number | null;
  updated_at?: string;
}

export interface SchoolLandDonorBody {
  id: string;
  donor_name: string;
  donor_details: string;
  display_order: number;
  is_active?: boolean;
  media_id: string | null;
  media: DonorMediaBody | null;
  created_at?: string;
  updated_at?: string;
}

export interface SchoolLandDonorsApiDeps {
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

export function parseSchoolLandDonorErrorDetail(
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

export function toSchoolLandDonor(body: SchoolLandDonorBody): SchoolLandDonor {
  return {
    id: body.id,
    donorName: body.donor_name,
    donorDetails: body.donor_details || "",
    displayOrder: body.display_order,
    isActive: body.is_active ?? true,
    mediaId: body.media_id,
    imageUrl: mediaUrl(body.media),
    imageAlt: body.media?.alt_text || body.donor_name,
    imageWidth: body.media?.width ?? null,
    imageHeight: body.media?.height ?? null,
    filename: body.media?.original_filename || "",
    createdAt: body.created_at,
    updatedAt: body.updated_at,
  };
}

/**
 * Splits multiline donor details into paragraphs while keeping single
 * line breaks inside each paragraph intact.
 */
export function splitDonorParagraphs(details: string): string[] {
  const normalized = details.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  return normalized
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

export function sortSchoolLandDonors(
  donors: SchoolLandDonor[],
): SchoolLandDonor[] {
  return donors.slice().sort((a, b) => a.displayOrder - b.displayOrder);
}

async function rollbackMediaId(
  deps: SchoolLandDonorsApiDeps,
  mediaId: string | null,
): Promise<void> {
  if (!mediaId) return;
  await deps
    .request(`/media/${mediaId}`, { method: "DELETE" }, true)
    .catch(() => undefined);
}

export async function fetchPublicSchoolLandDonorsWithDeps(
  deps: SchoolLandDonorsApiDeps,
): Promise<SchoolLandDonor[]> {
  const data = await deps.request<SchoolLandDonorBody[]>(
    "/public/school-land-donors",
    { cache: "no-store" },
    false,
  );
  return sortSchoolLandDonors(data.map(toSchoolLandDonor));
}

export async function fetchAdminSchoolLandDonorsWithDeps(
  deps: SchoolLandDonorsApiDeps,
): Promise<SchoolLandDonor[]> {
  const data = await deps.request<SchoolLandDonorBody[]>(
    "/admin/school-land-donors",
    { cache: "no-store" },
    true,
  );
  return sortSchoolLandDonors(data.map(toSchoolLandDonor));
}

export async function createSchoolLandDonorWithDeps(
  deps: SchoolLandDonorsApiDeps,
  input: {
    donorName: string;
    donorDetails: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<SchoolLandDonor> {
  let resolvedMediaId = input.mediaId ?? null;
  let uploadedHereId: string | null = null;

  if (input.photoFile && !resolvedMediaId) {
    const uploaded = await deps.uploadImage(
      input.photoFile,
      input.donorName.trim() || "School Land Donor",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  try {
    const created = await deps.request<SchoolLandDonorBody>(
      "/admin/school-land-donors",
      {
        method: "POST",
        headers: input.idempotencyKey
          ? { "X-Idempotency-Key": input.idempotencyKey }
          : undefined,
        body: JSON.stringify({
          donor_name: input.donorName.trim(),
          donor_details: input.donorDetails.trim(),
          display_order: input.displayOrder,
          is_active: input.isActive ?? true,
          media_id: resolvedMediaId,
        }),
      },
      true,
    );
    return toSchoolLandDonor(created);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function updateSchoolLandDonorWithDeps(
  deps: SchoolLandDonorsApiDeps,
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
  let resolvedMediaId = updates.mediaId;
  let uploadedHereId: string | null = null;

  if (updates.photoFile && resolvedMediaId === undefined) {
    const uploaded = await deps.uploadImage(
      updates.photoFile,
      updates.donorName?.trim() || "School Land Donor",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  const payload: Record<string, unknown> = {};
  if (updates.donorName !== undefined) {
    payload.donor_name = updates.donorName.trim();
  }
  if (updates.donorDetails !== undefined) {
    payload.donor_details = updates.donorDetails.trim();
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
    const updated = await deps.request<SchoolLandDonorBody>(
      `/admin/school-land-donors/${donorId}`,
      {
        method: "PATCH",
        headers: updates.idempotencyKey
          ? { "X-Idempotency-Key": updates.idempotencyKey }
          : undefined,
        body: JSON.stringify(payload),
      },
      true,
    );
    return toSchoolLandDonor(updated);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function deleteSchoolLandDonorWithDeps(
  deps: SchoolLandDonorsApiDeps,
  donorId: string,
): Promise<void> {
  await deps.request<void>(
    `/admin/school-land-donors/${donorId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderSchoolLandDonorsWithDeps(
  deps: SchoolLandDonorsApiDeps,
  donorIds: string[],
): Promise<SchoolLandDonor[]> {
  const data = await deps.request<SchoolLandDonorBody[]>(
    "/admin/school-land-donors/reorder",
    {
      method: "POST",
      body: JSON.stringify({ ids: donorIds }),
    },
    true,
  );
  return sortSchoolLandDonors(data.map(toSchoolLandDonor));
}
