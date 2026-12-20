import { createIdempotencyKey } from "../utils/submissionGuard";
import { uploadImage } from "./mediaUploadApi";
import { createApiRequester, createWindowEventChannel } from "./membersRequest";
import {
  createSocietyMemberWithDeps,
  deleteSocietyMemberWithDeps,
  fetchAdminSocietyMembersWithDeps,
  fetchPublicSocietyMembersWithDeps,
  reorderSocietyMembersWithDeps,
  updateSocietyMemberWithDeps,
  type SocietyMember,
  type SocietyMembersApiDeps,
} from "./societyMembersCore";

export type { SocietyMember };

const events = createWindowEventChannel("smdpvc:society-members-updated");
export const notifySocietyMembersUpdated = events.notify;
export const subscribeSocietyMembersUpdated = events.subscribe;

const request = createApiRequester(
  "Please log in again to manage Society Members.",
);

const deps: SocietyMembersApiDeps = {
  request,
  uploadImage,
  createIdempotencyKey,
};

export async function fetchPublicSocietyMembers(): Promise<SocietyMember[]> {
  return fetchPublicSocietyMembersWithDeps(deps);
}

export async function fetchAdminSocietyMembers(): Promise<SocietyMember[]> {
  return fetchAdminSocietyMembersWithDeps(deps);
}

export async function createSocietyMember(input: {
  memberName: string;
  displayOrder?: number;
  isActive?: boolean;
  mediaId?: string | null;
  photoFile?: File;
  idempotencyKey?: string;
}): Promise<SocietyMember> {
  const created = await createSocietyMemberWithDeps(deps, input);
  notifySocietyMembersUpdated();
  return created;
}

export async function updateSocietyMember(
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
  const updated = await updateSocietyMemberWithDeps(deps, memberId, updates);
  notifySocietyMembersUpdated();
  return updated;
}

export async function deleteSocietyMember(memberId: string): Promise<void> {
  await deleteSocietyMemberWithDeps(deps, memberId);
  notifySocietyMembersUpdated();
}

export async function reorderSocietyMembers(
  memberIds: string[],
): Promise<SocietyMember[]> {
  const reordered = await reorderSocietyMembersWithDeps(deps, memberIds);
  notifySocietyMembersUpdated();
  return reordered;
}

export async function cleanupUnusedMedia(mediaId: string): Promise<void> {
  await request<void>(`/media/${mediaId}`, { method: "DELETE" }, true).catch(
    () => undefined,
  );
}
