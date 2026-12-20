import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createTeacherWithDeps,
  deleteTeacherWithDeps,
  fetchAdminTeachersWithDeps,
  fetchPublicTeachersWithDeps,
  getTeacherSectionLabel,
  reorderTeachersWithDeps,
  updateTeacherWithDeps,
  type TeachersApiDeps,
} from "../../src/services/teachersCore.ts";

function makeFakeDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
  options: { uploadFail?: boolean } = {},
) {
  let seq = 0;
  let keySeq = 0;
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];

  const deps: TeachersApiDeps = {
    createIdempotencyKey() {
      keySeq += 1;
      return `key-${keySeq}`;
    },
    async uploadImage(file) {
      seq += 1;
      calls.push({ kind: "upload", target: file.name });
      if (options.uploadFail) {
        throw new Error(`Upload failed for ${file.name}`);
      }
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

describe("Teachers Directory Core Service", () => {
  it("fetches public teachers scoped by school_section and sorts by displayOrder ascending", async () => {
    const { deps } = makeFakeDeps((endpoint, reqOptions, authenticated) => {
      assert.equal(authenticated, false);
      assert.equal(reqOptions.cache, "no-store");
      assert.equal(endpoint, "/public/teachers?school_section=primary");
      return [
        {
          id: "t-2",
          school_section: "primary",
          teacher_name: "Teacher Two",
          qualification: "B.Sc., B.Ed.",
          display_order: 2,
          media_id: "m-2",
          media: {
            id: "m-2",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/t2.jpg",
            original_filename: "t2.jpg",
            alt_text: "Teacher Two",
          },
        },
        {
          id: "t-1",
          school_section: "primary",
          teacher_name: "Teacher One",
          qualification: "M.A., B.Ed.",
          display_order: 0,
          media_id: "m-1",
          media: {
            id: "m-1",
            image_url: "https://res.cloudinary.com/demo/image/upload/t1.jpg",
            original_filename: "t1.jpg",
            alt_text: "Teacher One",
          },
        },
      ];
    });

    const teachers = await fetchPublicTeachersWithDeps(deps, "primary");
    assert.deepEqual(
      teachers.map((t) => t.id),
      ["t-1", "t-2"],
    );
    assert.equal(teachers[0].teacherName, "Teacher One");
    assert.equal(teachers[0].qualification, "M.A., B.Ed.");
    assert.equal(
      teachers[0].imageUrl,
      "https://res.cloudinary.com/demo/image/upload/t1.jpg",
    );
  });

  it("supports unlimited teachers (e.g., 41 teachers) without truncation", async () => {
    const payload = Array.from({ length: 41 }, (_, idx) => ({
      id: `t-${idx + 1}`,
      school_section: "higher-secondary" as const,
      teacher_name: `Teacher ${idx + 1}`,
      qualification: "M.Sc., B.Ed.",
      display_order: idx,
      media_id: null,
      media: null,
    }));

    const { deps } = makeFakeDeps((endpoint) => {
      assert.equal(
        endpoint,
        "/public/teachers?school_section=higher-secondary",
      );
      return payload;
    });

    const teachers = await fetchPublicTeachersWithDeps(
      deps,
      "higher-secondary",
    );
    assert.equal(teachers.length, 41);
    assert.equal(teachers[40].teacherName, "Teacher 41");
  });

  it("rolls back uploaded media when teacher POST fails", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/teachers" && reqOptions.method === "POST") {
        throw new Error("Save failed");
      }
      return undefined;
    });

    const file = new File(["img"], "teacher.jpg", { type: "image/jpeg" });
    await assert.rejects(
      () =>
        createTeacherWithDeps(deps, {
          schoolSection: "nursery",
          teacherName: "Test Teacher",
          qualification: "B.Ed.",
          photoFile: file,
        }),
      /Save failed/,
    );

    assert.deepEqual(
      calls.map((c) => `${c.kind} ${c.target}`),
      [
        "upload teacher.jpg",
        "POST /admin/teachers",
        "DELETE /media/media-1",
      ],
    );
  });

  it("fetches admin teachers, updates, replaces photo, reorders, and deletes properly", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions, authenticated) => {
      assert.equal(authenticated, true);
      if (endpoint === "/admin/teachers?school_section=nursery") {
        return [];
      }
      if (endpoint === "/admin/teachers/t-1" && reqOptions.method === "PATCH") {
        return {
          id: "t-1",
          school_section: "nursery",
          teacher_name: "Updated Teacher",
          qualification: "M.Ed.",
          display_order: 0,
          is_active: true,
          media_id: "media-1",
          media: {
            id: "media-1",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/rep.jpg",
          },
        };
      }
      if (endpoint === "/admin/teachers/reorder") {
        return [
          {
            id: "t-2",
            school_section: "nursery",
            teacher_name: "Teacher Two",
            qualification: "B.Ed.",
            display_order: 0,
            is_active: true,
            media_id: null,
            media: null,
          },
          {
            id: "t-1",
            school_section: "nursery",
            teacher_name: "Updated Teacher",
            qualification: "M.Ed.",
            display_order: 1,
            is_active: true,
            media_id: "media-1",
            media: null,
          },
        ];
      }
      return undefined;
    });

    const initial = await fetchAdminTeachersWithDeps(deps, "nursery");
    assert.deepEqual(initial, []);

    const updated = await updateTeacherWithDeps(deps, "t-1", {
      teacherName: "  Updated Teacher  ",
      qualification: "  M.Ed.  ",
      photoFile: new File(["img"], "rep.jpg", { type: "image/jpeg" }),
    });
    assert.equal(updated.teacherName, "Updated Teacher");
    assert.equal(updated.qualification, "M.Ed.");

    const reordered = await reorderTeachersWithDeps(deps, "nursery", [
      "t-2",
      "t-1",
    ]);
    assert.deepEqual(
      reordered.map((t) => t.id),
      ["t-2", "t-1"],
    );

    await deleteTeacherWithDeps(deps, "t-1");
    assert.ok(
      calls.some(
        (c) => c.kind === "DELETE" && c.target === "/admin/teachers/t-1",
      ),
    );
  });

  it("maps section labels and places Teachers at the end of all three school sections", () => {
    assert.equal(getTeacherSectionLabel("nursery"), "Nursery and Primary");
    assert.equal(getTeacherSectionLabel("primary"), "Primary");
    assert.equal(getTeacherSectionLabel("higher-secondary"), "Higher Secondary");

    const source = fs.readFileSync(
      path.resolve(process.cwd(), "src/schoolPageData.ts"),
      "utf8",
    );
    assert.match(
      source,
      /\{ id: "nursery-extracurricular"[\s\S]*?\{ id: "nursery-teachers", title: "Teachers"/,
    );
    assert.match(
      source,
      /\{ id: "primary-extracurricular"[\s\S]*?\{ id: "primary-teachers", title: "Teachers"/,
    );
    assert.match(
      source,
      /\{ id: "higher-extracurricular"[\s\S]*?\{ id: "higher-teachers", title: "Teachers"/,
    );
  });
});
