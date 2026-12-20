import { mediaUrl, type MediaRef } from "../utils/mediaUrl.ts";

export interface SocietyMember {
  id: string;
  memberName: string;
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

export interface SocietyMemberMediaBody extends MediaRef {
  id: string;
  alt_text?: string;
  original_filename?: string;
  width?: number | null;
  height?: number | null;
  updated_at?: string;
}

export interface SocietyMemberBody {
  id: string;
  member_name: string;
  display_order: number;
  is_active?: boolean;
  media_id: string | null;
  media: SocietyMemberMediaBody | null;
  created_at?: string;
  updated_at?: string;
}

export interface SocietyMembersApiDeps {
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

export function toSocietyMember(body: SocietyMemberBody): SocietyMember {
  return {
    id: body.id,
    memberName: body.member_name,
    displayOrder: body.display_order,
    isActive: body.is_active ?? true,
    mediaId: body.media_id,
    imageUrl: mediaUrl(body.media),
    imageAlt: body.media?.alt_text || body.member_name,
    imageWidth: body.media?.width ?? null,
    imageHeight: body.media?.height ?? null,
    filename: body.media?.original_filename || "",
    createdAt: body.created_at,
    updatedAt: body.updated_at,
  };
}

export function sortSocietyMembers(
  members: SocietyMember[],
): SocietyMember[] {
  return members.slice().sort((a, b) => a.displayOrder - b.displayOrder);
}

async function rollbackMediaId(
  deps: SocietyMembersApiDeps,
  mediaId: string | null,
): Promise<void> {
  if (!mediaId) return;
  await deps
    .request(`/media/${mediaId}`, { method: "DELETE" }, true)
    .catch(() => undefined);
}

export async function fetchPublicSocietyMembersWithDeps(
  deps: SocietyMembersApiDeps,
): Promise<SocietyMember[]> {
  const data = await deps.request<SocietyMemberBody[]>(
    "/public/society-members",
    { cache: "no-store" },
    false,
  );
  return sortSocietyMembers(data.map(toSocietyMember));
}

export async function fetchAdminSocietyMembersWithDeps(
  deps: SocietyMembersApiDeps,
): Promise<SocietyMember[]> {
  const data = await deps.request<SocietyMemberBody[]>(
    "/admin/society-members",
    { cache: "no-store" },
    true,
  );
  return sortSocietyMembers(data.map(toSocietyMember));
}

export async function createSocietyMemberWithDeps(
  deps: SocietyMembersApiDeps,
  input: {
    memberName: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<SocietyMember> {
  let resolvedMediaId = input.mediaId ?? null;
  let uploadedHereId: string | null = null;

  if (input.photoFile && !resolvedMediaId) {
    const uploaded = await deps.uploadImage(
      input.photoFile,
      input.memberName.trim() || "Society Member",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  try {
    const created = await deps.request<SocietyMemberBody>(
      "/admin/society-members",
      {
        method: "POST",
        headers: input.idempotencyKey
          ? { "X-Idempotency-Key": input.idempotencyKey }
          : undefined,
        body: JSON.stringify({
          member_name: input.memberName.trim(),
          display_order: input.displayOrder,
          is_active: input.isActive ?? true,
          media_id: resolvedMediaId,
        }),
      },
      true,
    );
    return toSocietyMember(created);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function updateSocietyMemberWithDeps(
  deps: SocietyMembersApiDeps,
  memberId: string,
  updates: {
    memberName?: string;
    displayOrder?: number;
    isActive?: boolean;
    mediaId?: string | null;
    photoFile?: File;
    idempotencyKey?: string;
  },
): Promise<SocietyMember> {
  let resolvedMediaId = updates.mediaId;
  let uploadedHereId: string | null = null;

  if (updates.photoFile && resolvedMediaId === undefined) {
    const uploaded = await deps.uploadImage(
      updates.photoFile,
      updates.memberName?.trim() || "Society Member",
      deps.createIdempotencyKey(),
    );
    resolvedMediaId = uploaded.id;
    uploadedHereId = uploaded.id;
  }

  const payload: Record<string, unknown> = {};
  if (updates.memberName !== undefined) {
    payload.member_name = updates.memberName.trim();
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
    const updated = await deps.request<SocietyMemberBody>(
      `/admin/society-members/${memberId}`,
      {
        method: "PATCH",
        headers: updates.idempotencyKey
          ? { "X-Idempotency-Key": updates.idempotencyKey }
          : undefined,
        body: JSON.stringify(payload),
      },
      true,
    );
    return toSocietyMember(updated);
  } catch (error) {
    if (uploadedHereId) {
      await rollbackMediaId(deps, uploadedHereId);
    }
    throw error;
  }
}

export async function deleteSocietyMemberWithDeps(
  deps: SocietyMembersApiDeps,
  memberId: string,
): Promise<void> {
  await deps.request<void>(
    `/admin/society-members/${memberId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderSocietyMembersWithDeps(
  deps: SocietyMembersApiDeps,
  memberIds: string[],
): Promise<SocietyMember[]> {
  const data = await deps.request<SocietyMemberBody[]>(
    "/admin/society-members/reorder",
    {
      method: "POST",
      body: JSON.stringify({ ids: memberIds }),
    },
    true,
  );
  return sortSocietyMembers(data.map(toSocietyMember));
}
