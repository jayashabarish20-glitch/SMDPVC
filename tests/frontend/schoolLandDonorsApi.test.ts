import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createSchoolLandDonorWithDeps,
  deleteSchoolLandDonorWithDeps,
  fetchPublicSchoolLandDonorsWithDeps,
  reorderSchoolLandDonorsWithDeps,
  splitDonorParagraphs,
  updateSchoolLandDonorWithDeps,
  type SchoolLandDonorsApiDeps,
} from "../../src/services/schoolLandDonorsCore.ts";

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

  const deps: SchoolLandDonorsApiDeps = {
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

describe("School Land Donors Core Service", () => {
  it("fetches public donors and sorts by displayOrder ascending", async () => {
    const { deps } = makeFakeDeps((endpoint) => {
      assert.equal(endpoint, "/public/school-land-donors");
      return [
        {
          id: "d-2",
          donor_name: "Second Donor",
          donor_details: "Details two",
          display_order: 2,
          media_id: "m-2",
          media: {
            id: "m-2",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/d2.jpg",
            original_filename: "d2.jpg",
            alt_text: "Second Donor",
          },
        },
        {
          id: "d-1",
          donor_name: "First Donor",
          donor_details: "Details one",
          display_order: 0,
          media_id: "m-1",
          media: {
            id: "m-1",
            image_url: "https://res.cloudinary.com/demo/image/upload/d1.jpg",
            original_filename: "d1.jpg",
            alt_text: "First Donor",
          },
        },
      ];
    });

    const donors = await fetchPublicSchoolLandDonorsWithDeps(deps);
    assert.deepEqual(
      donors.map((d) => d.id),
      ["d-1", "d-2"],
    );
    assert.equal(
      donors[0].imageUrl,
      "https://res.cloudinary.com/demo/image/upload/d1.jpg",
    );
    assert.equal(
      donors[1].imageUrl,
      "https://res.cloudinary.com/demo/image/upload/d2.jpg",
    );
  });

  it("splits multiline donor details into paragraphs while keeping single line breaks", () => {
    const details = "Line 1a\nLine 1b\r\n\r\nParagraph 2\n\n\nParagraph 3";
    assert.deepEqual(splitDonorParagraphs(details), [
      "Line 1a\nLine 1b",
      "Paragraph 2",
      "Paragraph 3",
    ]);
    assert.deepEqual(splitDonorParagraphs("   "), []);
  });

  it("rolls back uploaded media when donor POST fails", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/school-land-donors" && reqOptions.method === "POST") {
        throw new Error("Save failed");
      }
      return undefined;
    });

    const file = new File(["img"], "donor.jpg", { type: "image/jpeg" });
    await assert.rejects(
      () =>
        createSchoolLandDonorWithDeps(deps, {
          donorName: "Test Donor",
          donorDetails: "Test details",
          photoFile: file,
        }),
      /Save failed/,
    );

    assert.deepEqual(
      calls.map((c) => `${c.kind} ${c.target}`),
      [
        "upload donor.jpg",
        "POST /admin/school-land-donors",
        "DELETE /media/media-1",
      ],
    );
  });

  it("updates, reorders, and deletes donors with proper endpoints", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/school-land-donors/d-1" && reqOptions.method === "PATCH") {
        return {
          id: "d-1",
          donor_name: "Updated Donor",
          donor_details: "Updated Details",
          display_order: 1,
          is_active: true,
          media_id: "media-1",
          media: {
            id: "media-1",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/rep.jpg",
          },
        };
      }
      if (endpoint === "/admin/school-land-donors/reorder") {
        return [
          {
            id: "d-2",
            donor_name: "Donor Two",
            donor_details: "D2",
            display_order: 0,
            is_active: true,
            media_id: null,
            media: null,
          },
          {
            id: "d-1",
            donor_name: "Updated Donor",
            donor_details: "Updated Details",
            display_order: 1,
            is_active: true,
            media_id: "media-1",
            media: null,
          },
        ];
      }
      return undefined;
    });

    const updated = await updateSchoolLandDonorWithDeps(deps, "d-1", {
      donorName: "  Updated Donor  ",
      donorDetails: "  Updated Details  ",
      photoFile: new File(["img"], "rep.jpg", { type: "image/jpeg" }),
    });
    assert.equal(updated.donorName, "Updated Donor");

    const reordered = await reorderSchoolLandDonorsWithDeps(deps, ["d-2", "d-1"]);
    assert.deepEqual(
      reordered.map((d) => d.id),
      ["d-2", "d-1"],
    );

    await deleteSchoolLandDonorWithDeps(deps, "d-1");
    assert.ok(
      calls.some(
        (c) => c.kind === "DELETE" && c.target === "/admin/school-land-donors/d-1",
      ),
    );
  });
});
