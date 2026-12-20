import { createApiRequester, createWindowEventChannel } from "./membersRequest";
import {
  createSchoolMemberWithDeps,
  deleteSchoolMemberWithDeps,
  fetchAdminSchoolMembersWithDeps,
  fetchPublicSchoolMembersWithDeps,
  reorderSchoolMembersWithDeps,
  splitMemberDisplay,
  updateSchoolMemberWithDeps,
  type SchoolMember,
  type SchoolMembersApiDeps,
} from "./schoolMembersCore";

export type { SchoolMember };
export { splitMemberDisplay };

const events = createWindowEventChannel("smdpvc:school-members-updated");
export const notifySchoolMembersUpdated = events.notify;
export const subscribeSchoolMembersUpdated = events.subscribe;

const request = createApiRequester("Please log in again to manage Members.");

const deps: SchoolMembersApiDeps = {
  request,
};

export async function fetchPublicSchoolMembers(): Promise<SchoolMember[]> {
  return fetchPublicSchoolMembersWithDeps(deps);
}

export async function fetchAdminSchoolMembers(): Promise<SchoolMember[]> {
  return fetchAdminSchoolMembersWithDeps(deps);
}

export async function createSchoolMember(input: {
  memberDetails: string;
  displayOrder?: number;
  isActive?: boolean;
  idempotencyKey?: string;
}): Promise<SchoolMember> {
  const created = await createSchoolMemberWithDeps(deps, input);
  notifySchoolMembersUpdated();
  return created;
}

export async function updateSchoolMember(
  memberId: string,
  updates: {
    memberDetails?: string;
    displayOrder?: number;
    isActive?: boolean;
    idempotencyKey?: string;
  },
): Promise<SchoolMember> {
  const updated = await updateSchoolMemberWithDeps(deps, memberId, updates);
  notifySchoolMembersUpdated();
  return updated;
}

export async function deleteSchoolMember(memberId: string): Promise<void> {
  await deleteSchoolMemberWithDeps(deps, memberId);
  notifySchoolMembersUpdated();
}

export async function reorderSchoolMembers(
  memberIds: string[],
): Promise<SchoolMember[]> {
  const reordered = await reorderSchoolMembersWithDeps(deps, memberIds);
  notifySchoolMembersUpdated();
  return reordered;
}
