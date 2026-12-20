export interface SchoolMember {
  id: string;
  memberDetails: string;
  displayOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SchoolMemberBody {
  id: string;
  member_details: string;
  display_order: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SchoolMembersApiDeps {
  request: <T>(
    endpoint: string,
    options?: RequestInit,
    authenticated?: boolean,
  ) => Promise<T>;
}

export function toSchoolMember(body: SchoolMemberBody): SchoolMember {
  return {
    id: body.id,
    memberDetails: body.member_details,
    displayOrder: body.display_order,
    isActive: body.is_active ?? true,
    createdAt: body.created_at,
    updatedAt: body.updated_at,
  };
}

export function sortSchoolMembers(members: SchoolMember[]): SchoolMember[] {
  return members.slice().sort((a, b) => a.displayOrder - b.displayOrder);
}

/**
 * Splits a combined Member Details entry into prominent name and readable
 * qualification parts for single-line presentation while keeping the full
 * combined string stored and rendered intact.
 */
export function splitMemberDisplay(details: string): {
  name: string;
  separator: string;
  qualification: string;
} {
  const trimmed = details.trim();
  if (!trimmed) {
    return { name: "", separator: "", qualification: "" };
  }

  const dashMatch = /\s*[—–]\s*|\s+-\s+/.exec(trimmed);
  if (dashMatch && dashMatch.index > 0) {
    const name = trimmed.slice(0, dashMatch.index);
    const separator = dashMatch[0];
    const qualification = trimmed.slice(dashMatch.index + separator.length);
    if (name.trim() && qualification.trim()) {
      return { name, separator, qualification };
    }
  }

  const commaMatch = /,\s+/.exec(trimmed);
  if (commaMatch && commaMatch.index > 0) {
    const name = trimmed.slice(0, commaMatch.index);
    const separator = commaMatch[0];
    const qualification = trimmed.slice(commaMatch.index + separator.length);
    if (name.trim() && qualification.trim()) {
      return { name, separator, qualification };
    }
  }

  return { name: trimmed, separator: "", qualification: "" };
}

export async function fetchPublicSchoolMembersWithDeps(
  deps: SchoolMembersApiDeps,
): Promise<SchoolMember[]> {
  const data = await deps.request<SchoolMemberBody[]>(
    "/public/members",
    { cache: "no-store" },
    false,
  );
  return sortSchoolMembers(data.map(toSchoolMember));
}

export async function fetchAdminSchoolMembersWithDeps(
  deps: SchoolMembersApiDeps,
): Promise<SchoolMember[]> {
  const data = await deps.request<SchoolMemberBody[]>(
    "/admin/members",
    { cache: "no-store" },
    true,
  );
  return sortSchoolMembers(data.map(toSchoolMember));
}

export async function createSchoolMemberWithDeps(
  deps: SchoolMembersApiDeps,
  input: {
    memberDetails: string;
    displayOrder?: number;
    isActive?: boolean;
    idempotencyKey?: string;
  },
): Promise<SchoolMember> {
  const created = await deps.request<SchoolMemberBody>(
    "/admin/members",
    {
      method: "POST",
      headers: input.idempotencyKey
        ? { "X-Idempotency-Key": input.idempotencyKey }
        : undefined,
      body: JSON.stringify({
        member_details: input.memberDetails.trim(),
        display_order: input.displayOrder,
        is_active: input.isActive ?? true,
      }),
    },
    true,
  );
  return toSchoolMember(created);
}

export async function updateSchoolMemberWithDeps(
  deps: SchoolMembersApiDeps,
  memberId: string,
  updates: {
    memberDetails?: string;
    displayOrder?: number;
    isActive?: boolean;
    idempotencyKey?: string;
  },
): Promise<SchoolMember> {
  const payload: Record<string, unknown> = {};
  if (updates.memberDetails !== undefined) {
    payload.member_details = updates.memberDetails.trim();
  }
  if (updates.displayOrder !== undefined) {
    payload.display_order = updates.displayOrder;
  }
  if (updates.isActive !== undefined) {
    payload.is_active = updates.isActive;
  }

  const updated = await deps.request<SchoolMemberBody>(
    `/admin/members/${memberId}`,
    {
      method: "PATCH",
      headers: updates.idempotencyKey
        ? { "X-Idempotency-Key": updates.idempotencyKey }
        : undefined,
      body: JSON.stringify(payload),
    },
    true,
  );
  return toSchoolMember(updated);
}

export async function deleteSchoolMemberWithDeps(
  deps: SchoolMembersApiDeps,
  memberId: string,
): Promise<void> {
  await deps.request<void>(
    `/admin/members/${memberId}`,
    { method: "DELETE" },
    true,
  );
}

export async function reorderSchoolMembersWithDeps(
  deps: SchoolMembersApiDeps,
  memberIds: string[],
): Promise<SchoolMember[]> {
  const data = await deps.request<SchoolMemberBody[]>(
    "/admin/members/reorder",
    {
      method: "POST",
      body: JSON.stringify({ ids: memberIds }),
    },
    true,
  );
  return sortSchoolMembers(data.map(toSchoolMember));
}
