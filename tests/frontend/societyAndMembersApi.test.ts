import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createSocietyMemberWithDeps,
  deleteSocietyMemberWithDeps,
  fetchPublicSocietyMembersWithDeps,
  reorderSocietyMembersWithDeps,
  updateSocietyMemberWithDeps,
  type SocietyMembersApiDeps,
} from "../../src/services/societyMembersCore.ts";
import {
  createSchoolMemberWithDeps,
  deleteSchoolMemberWithDeps,
  fetchPublicSchoolMembersWithDeps,
  reorderSchoolMembersWithDeps,
  splitMemberDisplay,
  updateSchoolMemberWithDeps,
  type SchoolMembersApiDeps,
} from "../../src/services/schoolMembersCore.ts";

function makeSocietyDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
) {
  let seq = 0;
  let keySeq = 0;
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];

  const deps: SocietyMembersApiDeps = {
    createIdempotencyKey() {
      keySeq += 1;
      return `key-${keySeq}`;
    },
    async uploadImage(file) {
      seq += 1;
      calls.push({ kind: "upload", target: file.name });
      return { id: `media-${seq}` };
    },
    async request<T>(
      endpoint: string,
      reqOptions: RequestInit = {},
      authenticated = false,
    ): Promise<T> {
      calls.push({
        kind: reqOptions.method ?? "GET",
        target: endpoint,
        body: reqOptions.body ? JSON.parse(String(reqOptions.body)) : undefined,
      });
      return handler(endpoint, reqOptions, authenticated) as T;
    },
  };

  return { deps, calls };
}

function makeMemberDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
): { deps: SchoolMembersApiDeps; calls: Array<{ kind: string; target: string; body?: unknown }> } {
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];
  const deps: SchoolMembersApiDeps = {
    async request<T>(
      endpoint: string,
      reqOptions: RequestInit = {},
      authenticated = false,
    ): Promise<T> {
      calls.push({
        kind: reqOptions.method ?? "GET",
        target: endpoint,
        body: reqOptions.body ? JSON.parse(String(reqOptions.body)) : undefined,
      });
      return handler(endpoint, reqOptions, authenticated) as T;
    },
  };
  return { deps, calls };
}

describe("Society Members Core Service", () => {
  it("fetches public society members sorted by displayOrder ascending", async () => {
    const { deps } = makeSocietyDeps((endpoint) => {
      assert.equal(endpoint, "/public/society-members");
      return [
        {
          id: "sm-2",
          member_name: "Member Two",
          display_order: 2,
          media_id: "m-2",
          media: {
            id: "m-2",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/sm2.jpg",
            original_filename: "sm2.jpg",
            alt_text: "Member Two",
          },
        },
        {
          id: "sm-1",
          member_name: "Member One",
          display_order: 0,
          media_id: "m-1",
          media: {
            id: "m-1",
            image_url: "https://res.cloudinary.com/demo/image/upload/sm1.jpg",
            original_filename: "sm1.jpg",
            alt_text: "Member One",
          },
        },
      ];
    });

    const members = await fetchPublicSocietyMembersWithDeps(deps);
    assert.deepEqual(
      members.map((m) => m.id),
      ["sm-1", "sm-2"],
    );
    assert.equal(members[0].memberName, "Member One");
    assert.equal(
      members[0].imageUrl,
      "https://res.cloudinary.com/demo/image/upload/sm1.jpg",
    );
  });

  it("rolls back uploaded media if society member POST fails, and supports update/reorder/delete", async () => {
    const { deps, calls } = makeSocietyDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/society-members" && reqOptions.method === "POST") {
        throw new Error("Save failed");
      }
      if (endpoint === "/media/media-1" && reqOptions.method === "DELETE") {
        return undefined;
      }
      if (endpoint === "/admin/society-members/sm-1" && reqOptions.method === "PATCH") {
        return {
          id: "sm-1",
          member_name: "Updated Name",
          display_order: 0,
          is_active: true,
          media_id: "m-1",
          media: null,
        };
      }
      if (endpoint === "/admin/society-members/reorder") {
        return [
          { id: "sm-2", member_name: "Two", display_order: 0, media_id: "m-2", media: null },
          { id: "sm-1", member_name: "One", display_order: 1, media_id: "m-1", media: null },
        ];
      }
      return undefined;
    });

    const photo = new File(["img"], "member.jpg", { type: "image/jpeg" });
    await assert.rejects(
      () =>
        createSocietyMemberWithDeps(deps, {
          memberName: "Test Member",
          photoFile: photo,
        }),
      /Save failed/,
    );
    assert.ok(calls.some((c) => c.kind === "DELETE" && c.target === "/media/media-1"));

    const updated = await updateSocietyMemberWithDeps(deps, "sm-1", {
      memberName: "Updated Name",
    });
    assert.equal(updated.memberName, "Updated Name");

    const reordered = await reorderSocietyMembersWithDeps(deps, ["sm-2", "sm-1"]);
    assert.deepEqual(
      reordered.map((m) => m.id),
      ["sm-2", "sm-1"],
    );

    await deleteSocietyMemberWithDeps(deps, "sm-1");
    assert.ok(
      calls.some((c) => c.kind === "DELETE" && c.target === "/admin/society-members/sm-1"),
    );
  });
});

describe("Members Core Service & UI Constraints", () => {
  it("fetches public members sorted by displayOrder ascending", async () => {
    const { deps } = makeMemberDeps((endpoint) => {
      assert.equal(endpoint, "/public/members");
      return [
        { id: "m-2", member_details: "Mrs. Priya — M.A., B.Ed.", display_order: 2 },
        { id: "m-1", member_details: "Dr. Rajesh Kumar — M.Sc., B.Ed.", display_order: 0 },
      ];
    });

    const members = await fetchPublicSchoolMembersWithDeps(deps);
    assert.deepEqual(
      members.map((m) => m.id),
      ["m-1", "m-2"],
    );
    assert.equal(members[0].memberDetails, "Dr. Rajesh Kumar — M.Sc., B.Ed.");
  });

  it("splits combined member details cleanly for prominent name and readable qualification", () => {
    assert.deepEqual(splitMemberDisplay("Dr. Rajesh Kumar — M.Sc., B.Ed."), {
      name: "Dr. Rajesh Kumar",
      separator: " — ",
      qualification: "M.Sc., B.Ed.",
    });
    assert.deepEqual(splitMemberDisplay("Mrs. Priya - M.A., B.Ed."), {
      name: "Mrs. Priya",
      separator: " - ",
      qualification: "M.A., B.Ed.",
    });
    assert.deepEqual(splitMemberDisplay("Dr. Mary-Ann — M.Sc."), {
      name: "Dr. Mary-Ann",
      separator: " — ",
      qualification: "M.Sc.",
    });
    assert.deepEqual(splitMemberDisplay("Shri M. Sundaram"), {
      name: "Shri M. Sundaram",
      separator: "",
      qualification: "",
    });
  });

  it("creates, updates, reorders, and deletes members via single member_details field", async () => {
    const { deps, calls } = makeMemberDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/members" && reqOptions.method === "POST") {
        return {
          id: "m-1",
          member_details: "Dr. Rajesh Kumar — M.Sc., B.Ed.",
          display_order: 0,
          is_active: true,
        };
      }
      if (endpoint === "/admin/members/m-1" && reqOptions.method === "PATCH") {
        return {
          id: "m-1",
          member_details: "Dr. Rajesh Kumar — M.Sc., Ph.D.",
          display_order: 0,
          is_active: true,
        };
      }
      if (endpoint === "/admin/members/reorder") {
        return [
          { id: "m-2", member_details: "Mrs. Priya — M.A., B.Ed.", display_order: 0 },
          { id: "m-1", member_details: "Dr. Rajesh Kumar — M.Sc., Ph.D.", display_order: 1 },
        ];
      }
      return undefined;
    });

    const created = await createSchoolMemberWithDeps(deps, {
      memberDetails: "  Dr. Rajesh Kumar — M.Sc., B.Ed.  ",
    });
    assert.equal(created.memberDetails, "Dr. Rajesh Kumar — M.Sc., B.Ed.");

    const updated = await updateSchoolMemberWithDeps(deps, "m-1", {
      memberDetails: "Dr. Rajesh Kumar — M.Sc., Ph.D.",
    });
    assert.equal(updated.memberDetails, "Dr. Rajesh Kumar — M.Sc., Ph.D.");

    const reordered = await reorderSchoolMembersWithDeps(deps, ["m-2", "m-1"]);
    assert.deepEqual(
      reordered.map((m) => m.id),
      ["m-2", "m-1"],
    );

    await deleteSchoolMemberWithDeps(deps, "m-1");
    assert.ok(calls.some((c) => c.kind === "DELETE" && c.target === "/admin/members/m-1"));
  });

  it("never contains 'Normal Member' wording and uses one Member Details input in AdminPanel/MembersManager", () => {
    const filesToCheck = [
      "src/App.tsx",
      "src/pages/AdminPanel.tsx",
      "src/components/SocietyMembersSection.tsx",
      "src/components/MembersSection.tsx",
      "src/components/admin/SocietyMembersManager.tsx",
      "src/components/admin/MembersManager.tsx",
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(rel), "utf8");
      assert.equal(
        /normal\s*members?/i.test(content),
        false,
        `${rel} must not contain "Normal Member" or "Normal Members"`,
      );
    }

    const membersManager = fs.readFileSync(
      path.resolve("src/components/admin/MembersManager.tsx"),
      "utf8",
    );
    const inputCount = (membersManager.match(/<input\b/g) || []).length;
    assert.equal(inputCount, 1, "MembersManager must have exactly one input field");
    assert.ok(membersManager.includes("Member Details"));
    assert.ok(membersManager.includes("required"));

    const appSource = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
    const leadershipIdx = appSource.indexOf("<Leadership />");
    const societyIdx = appSource.indexOf("<SocietyMembersSection />");
    const membersIdx = appSource.indexOf("<MembersSection />");
    const factsIdx = appSource.indexOf("<ImportantFacts />");
    assert.ok(leadershipIdx !== -1 && societyIdx > leadershipIdx);
    assert.ok(membersIdx > societyIdx);
    assert.ok(factsIdx > membersIdx);
  });
});
