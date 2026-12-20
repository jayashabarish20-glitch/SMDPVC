import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  fetchAdminSchoolInformationWithDeps,
  fetchPublicSchoolInformationWithDeps,
  getSchoolInfoRecordKey,
  getSchoolInfoSectionLabel,
  normalizeSchoolInformationPayload,
  saveSchoolInformationWithDeps,
  validateRuleInput,
  validateTimingInput,
  validateUniformInput,
  type SchoolInformationApiDeps,
} from "../../src/services/schoolInformationCore.ts";

function makeFakeDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
) {
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];

  const deps: SchoolInformationApiDeps = {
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

describe("School Information Core Service", () => {
  it("validates timing, uniform, and rule inputs strictly", () => {
    assert.deepEqual(validateTimingInput(" LKG & UKG ", " 8:45 AM – 2:00 PM "), {
      classLabel: "LKG & UKG",
      timings: "8:45 AM – 2:00 PM",
    });
    assert.throws(() => validateTimingInput("  ", "9 AM"), /Class name/);
    assert.throws(() => validateTimingInput("LKG", ""), /School timings/);

    assert.deepEqual(
      validateUniformInput({
        classLabel: " LKG TO V ",
        day: " MONDAY ",
        boys: [" White Shirt ", " ", "Blue belt"],
        girls: ["White Pinafore"],
      }),
      {
        classLabel: "LKG TO V",
        day: "MONDAY",
        boys: ["White Shirt", "Blue belt"],
        girls: ["White Pinafore"],
      },
    );
    assert.throws(
      () =>
        validateUniformInput({
          classLabel: "LKG",
          day: "Monday",
          boys: ["  "],
          girls: ["White Pinafore"],
        }),
      /Boys' uniform item/,
    );
    assert.throws(
      () =>
        validateUniformInput({
          classLabel: "LKG",
          day: "Monday",
          boys: ["White Shirt"],
          girls: [],
        }),
      /Girls' uniform item/,
    );

    assert.equal(validateRuleInput("  Use respectful language.  "), "Use respectful language.");
    assert.throws(() => validateRuleInput("   "), /Rule text/);
  });

  it("normalizes payloads defensively and fetches public/admin records cleanly", async () => {
    const empty = normalizeSchoolInformationPayload(null);
    assert.deepEqual(empty, {
      timings: [],
      timingsNote: "",
      uniforms: [],
      rules: [],
    });

    const { deps, calls } = makeFakeDeps((endpoint, reqOptions, authenticated) => {
      if (endpoint === "/public/content-records/school-info.nursery") {
        assert.equal(authenticated, false);
        assert.equal(reqOptions.cache, "no-store");
        return {
          id: "rec-1",
          record_key: "school-info.nursery",
          payload: {
            timings: [
              { id: "np-t-1", classLabel: "LKG & UKG", timings: "8:45 AM – 2:00 PM" },
            ],
            timingsNote: "",
            uniforms: [
              {
                id: "np-u-1",
                classLabel: "LKG TO V",
                day: "MONDAY",
                boys: ["White Shirt"],
                girls: ["White Pinafore"],
              },
            ],
            rules: [],
          },
        };
      }
      if (endpoint === "/admin/content-records/school-info.higher-secondary") {
        assert.equal(authenticated, true);
        if (reqOptions.method === "PUT") {
          const parsed = JSON.parse(String(reqOptions.body));
          return {
            id: "rec-2",
            record_key: "school-info.higher-secondary",
            payload: parsed.payload,
          };
        }
        return null;
      }
      return null;
    });

    const pub = await fetchPublicSchoolInformationWithDeps(deps, "nursery");
    assert.equal(pub.timings.length, 1);
    assert.equal(pub.timings[0].classLabel, "LKG & UKG");
    assert.equal(pub.uniforms.length, 1);
    assert.equal(pub.rules.length, 0);

    const adminInitial = await fetchAdminSchoolInformationWithDeps(
      deps,
      "higher-secondary",
    );
    assert.deepEqual(adminInitial.rules, []);

    const saved = await saveSchoolInformationWithDeps(deps, "higher-secondary", {
      timings: [{ id: "hs-t-1", classLabel: "10 & 12", timings: "7:45 AM – 5:00 PM" }],
      timingsNote: "10 & 12 will have classes on all Saturdays except 2nd Saturday.",
      uniforms: [],
      rules: [{ id: "hs-r-1", text: "Maintain discipline." }],
    });
    assert.equal(saved.rules[0].text, "Maintain discipline.");
    assert.ok(
      calls.some(
        (c) =>
          c.kind === "PUT" &&
          c.target === "/admin/content-records/school-info.higher-secondary",
      ),
    );
  });

  it("mounts School Information only in Nursery and Higher Secondary while keeping navbar & Primary untouched", () => {
    assert.equal(getSchoolInfoRecordKey("nursery"), "school-info.nursery");
    assert.equal(
      getSchoolInfoRecordKey("higher-secondary"),
      "school-info.higher-secondary",
    );
    assert.equal(getSchoolInfoSectionLabel("nursery"), "Nursery and Primary");
    assert.equal(getSchoolInfoSectionLabel("higher-secondary"), "Higher Secondary");

    const schoolPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/SchoolPage.tsx"),
      "utf8",
    );
    assert.match(
      schoolPageSrc,
      /\(isNurseryPage \|\| isHigherSecondaryPage\) && \(\s*<SchoolInformationSection/,
    );

    const schoolPageDataSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/schoolPageData.ts"),
      "utf8",
    );
    assert.doesNotMatch(schoolPageDataSrc, /school-information/);
  });
});
