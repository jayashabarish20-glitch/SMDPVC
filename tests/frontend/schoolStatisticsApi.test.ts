import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  deleteSchoolStatisticsWithDeps,
  fetchAdminSchoolStatisticsWithDeps,
  fetchPublicSchoolStatisticsWithDeps,
  getSchoolStatSectionLabel,
  parseWholeNumberInput,
  upsertSchoolStatisticsWithDeps,
  type SchoolStatisticsApiDeps,
} from "../../src/services/schoolStatisticsCore.ts";

function makeFakeDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
) {
  let keySeq = 0;
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];

  const deps: SchoolStatisticsApiDeps = {
    createIdempotencyKey() {
      keySeq += 1;
      return `key-${keySeq}`;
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

describe("School Statistics Core Service", () => {
  it("validates non-negative whole number inputs strictly", () => {
    assert.equal(parseWholeNumberInput("0", "Total Students"), 0);
    assert.equal(parseWholeNumberInput(" 450 ", "Total Students"), 450);
    assert.throws(() => parseWholeNumberInput("", "Total Students"), /required/);
    assert.throws(() => parseWholeNumberInput("   ", "Total Students"), /required/);
    assert.throws(() => parseWholeNumberInput("-5", "Total Teachers"), /non-negative whole number/);
    assert.throws(() => parseWholeNumberInput("12.5", "Total Classes"), /non-negative whole number/);
    assert.throws(() => parseWholeNumberInput("abc", "Total Classes"), /non-negative whole number/);
    assert.throws(() => parseWholeNumberInput("12px", "Total Classes"), /non-negative whole number/);
  });

  it("fetches public statistics scoped by school_section and handles null unconfigured state", async () => {
    const { deps } = makeFakeDeps((endpoint, reqOptions, authenticated) => {
      assert.equal(authenticated, false);
      assert.equal(reqOptions.cache, "no-store");
      if (endpoint === "/public/school-statistics?school_section=nursery") {
        return null;
      }
      assert.equal(endpoint, "/public/school-statistics?school_section=primary");
      return {
        school_section: "primary",
        total_students: 510,
        total_teachers: 24,
        total_classes: 16,
      };
    });

    assert.equal(await fetchPublicSchoolStatisticsWithDeps(deps, "nursery"), null);
    const primaryStats = await fetchPublicSchoolStatisticsWithDeps(deps, "primary");
    assert.deepEqual(primaryStats, {
      schoolSection: "primary",
      totalStudents: 510,
      totalTeachers: 24,
      totalClasses: 16,
      createdAt: undefined,
      updatedAt: undefined,
    });
  });

  it("upserts, fetches, and deletes admin statistics per school section", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions, authenticated) => {
      assert.equal(authenticated, true);
      if (endpoint === "/admin/school-statistics/higher-secondary" && reqOptions.method === "PUT") {
        return {
          id: "st-1",
          school_section: "higher-secondary",
          total_students: 960,
          total_teachers: 42,
          total_classes: 26,
        };
      }
      if (endpoint === "/admin/school-statistics/higher-secondary" && !reqOptions.method) {
        return {
          id: "st-1",
          school_section: "higher-secondary",
          total_students: 960,
          total_teachers: 42,
          total_classes: 26,
        };
      }
      return undefined;
    });

    const saved = await upsertSchoolStatisticsWithDeps(deps, "higher-secondary", {
      totalStudents: 960,
      totalTeachers: 42,
      totalClasses: 26,
    });
    assert.equal(saved.totalStudents, 960);
    assert.equal(saved.totalTeachers, 42);
    assert.equal(saved.totalClasses, 26);

    const fetched = await fetchAdminSchoolStatisticsWithDeps(deps, "higher-secondary");
    assert.equal(fetched?.totalStudents, 960);

    await deleteSchoolStatisticsWithDeps(deps, "higher-secondary");
    assert.ok(
      calls.some(
        (c) =>
          c.kind === "DELETE" &&
          c.target === "/admin/school-statistics/higher-secondary",
      ),
    );
  });

  it("maps section labels and renders SchoolStatisticsSection after Teachers in SchoolPage", () => {
    assert.equal(getSchoolStatSectionLabel("nursery"), "Nursery and Primary");
    assert.equal(getSchoolStatSectionLabel("primary"), "Primary");
    assert.equal(getSchoolStatSectionLabel("higher-secondary"), "Higher Secondary");

    const schoolPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/SchoolPage.tsx"),
      "utf8",
    );
    assert.match(
      schoolPageSrc,
      /page\.sections\.map\([\s\S]*?\)\}[\s\S]*?<SchoolStatisticsSection/,
    );
  });
});
