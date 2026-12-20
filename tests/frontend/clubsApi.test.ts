import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addClubPhotosWithDeps,
  createClubWithDeps,
  fetchPublicClubWithDeps,
  fetchPublicClubsWithDeps,
  replaceClubPhotoWithDeps,
  type ClubsApiDeps,
} from "../../src/services/clubsCore.ts";

function makeFakeDeps(
  handler: (
    endpoint: string,
    options: RequestInit,
    authenticated: boolean,
  ) => unknown,
  options: { uploadFailAt?: number } = {},
) {
  let seq = 0;
  let keySeq = 0;
  const calls: Array<{ kind: string; target: string; body?: unknown }> = [];

  const deps: ClubsApiDeps = {
    createIdempotencyKey() {
      keySeq += 1;
      return `key-${keySeq}`;
    },
    async uploadImage(file) {
      seq += 1;
      calls.push({ kind: "upload", target: file.name });
      if (options.uploadFailAt === seq) {
        throw new Error(`Upload failed on ${file.name}`);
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

describe("Higher Secondary Clubs API Orchestration", () => {
  it("maps public clubs and sorts gallery photos by display_order", async () => {
    const { deps } = makeFakeDeps((endpoint) => {
      assert.equal(endpoint, "/public/clubs");
      return [
        {
          id: "club-1",
          name: "Robotics Club",
          description: "Autonomous bots",
          display_order: 0,
          is_active: true,
          media_id: "m-cover",
          media: {
            id: "m-cover",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/cover.jpg",
            original_filename: "cover.jpg",
            alt_text: "Robotics Cover",
            updated_at: "2026-12-06T00:00:00Z",
          },
          photos: [
            {
              id: "p-2",
              club_id: "club-1",
              media_id: "m-2",
              alt_text: "Second",
              display_order: 1,
              media: {
                id: "m-2",
                imageUrl: "https://res.cloudinary.com/demo/image/upload/p2.jpg",
                original_filename: "p2.jpg",
                updated_at: "2026-12-06T00:00:00Z",
              },
            },
            {
              id: "p-1",
              club_id: "club-1",
              media_id: "m-1",
              alt_text: "First",
              display_order: 0,
              media: {
                id: "m-1",
                imageUrl: "https://res.cloudinary.com/demo/image/upload/p1.jpg",
                original_filename: "p1.jpg",
                updated_at: "2026-12-06T00:00:00Z",
              },
            },
          ],
        },
      ];
    });

    const clubs = await fetchPublicClubsWithDeps(deps);
    assert.equal(clubs.length, 1);
    assert.equal(
      clubs[0].coverImageUrl,
      "https://res.cloudinary.com/demo/image/upload/cover.jpg",
    );
    assert.deepEqual(
      clubs[0].photos.map((p) => p.id),
      ["p-1", "p-2"],
    );
  });

  it("uploads cover and multiple gallery photos before creating club", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      assert.equal(endpoint, "/admin/clubs");
      assert.equal(reqOptions.method, "POST");
      const parsed = JSON.parse(String(reqOptions.body));
      assert.equal(parsed.media_id, "media-1");
      assert.equal(parsed.photos.length, 2);
      assert.equal(parsed.photos[0].media_id, "media-2");
      assert.equal(parsed.photos[1].media_id, "media-3");
      return {
        id: "club-new",
        name: parsed.name,
        description: parsed.description,
        display_order: parsed.display_order,
        is_active: true,
        media_id: "media-1",
        media: {
          id: "media-1",
          imageUrl: "https://res.cloudinary.com/demo/image/upload/m1.jpg",
          original_filename: "cover.jpg",
          updated_at: "2026-12-06T00:00:00Z",
        },
        photos: [],
      };
    });

    const progress: string[] = [];
    const created = await createClubWithDeps(deps, {
      name: "Eco Club",
      description: "Green campus",
      displayOrder: 2,
      coverFile: new File(["c"], "cover.jpg", { type: "image/jpeg" }),
      galleryFiles: [
        { file: new File(["1"], "g1.jpg", { type: "image/jpeg" }), altText: "Garden" },
        { file: new File(["2"], "g2.jpg", { type: "image/jpeg" }), altText: "Solar" },
      ],
      onProgress: (msg) => progress.push(msg),
    });

    assert.equal(created.id, "club-new");
    assert.equal(calls.filter((c) => c.kind === "upload").length, 3);
    assert.ok(progress.length >= 3);
  });

  it("rolls back all uploaded media when backend club creation fails", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/clubs" && reqOptions.method === "POST") {
        throw new Error("Simulated server failure");
      }
      return undefined;
    });

    await assert.rejects(
      () =>
        createClubWithDeps(deps, {
          name: "Failed Club",
          description: "",
          displayOrder: 0,
          coverFile: new File(["c"], "cover.jpg", { type: "image/jpeg" }),
          galleryFiles: [{ file: new File(["1"], "g1.jpg", { type: "image/jpeg" }) }],
        }),
      /Simulated server failure/,
    );

    const deleted = calls
      .filter((c) => c.kind === "DELETE")
      .map((c) => c.target)
      .sort();
    assert.deepEqual(deleted, ["/media/media-1", "/media/media-2"]);
  });

  it("rolls back newly uploaded photo when replacement PATCH fails", async () => {
    const { deps, calls } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/admin/clubs/c1/photos/p1" && reqOptions.method === "PATCH") {
        throw new Error("Photo not found");
      }
      return undefined;
    });

    await assert.rejects(
      () =>
        replaceClubPhotoWithDeps(
          deps,
          "c1",
          "p1",
          new File(["r"], "rep.jpg", { type: "image/jpeg" }),
          "Replacement",
        ),
      /Photo not found/,
    );

    assert.deepEqual(
      calls.filter((c) => c.kind === "DELETE").map((c) => c.target),
      ["/media/media-1"],
    );
  });

  it("fetches single club gallery and attaches additional photos", async () => {
    const { deps } = makeFakeDeps((endpoint, reqOptions) => {
      if (endpoint === "/public/clubs/club-9") {
        return {
          id: "club-9",
          name: "Arts Club",
          description: "Painting and sculpture",
          display_order: 0,
          is_active: true,
          media_id: "mc",
          media: {
            id: "mc",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/mc.jpg",
            original_filename: "mc.jpg",
            updated_at: "2026-12-06T00:00:00Z",
          },
          photos: [],
        };
      }
      if (endpoint === "/admin/clubs/club-9/photos" && reqOptions.method === "POST") {
        return {
          id: "club-9",
          name: "Arts Club",
          description: "Painting and sculpture",
          display_order: 0,
          is_active: true,
          media_id: "mc",
          media: {
            id: "mc",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/mc.jpg",
            original_filename: "mc.jpg",
            updated_at: "2026-12-06T00:00:00Z",
          },
          photos: [
            {
              id: "cp-1",
              club_id: "club-9",
              media_id: "media-1",
              alt_text: "Canvas",
              display_order: 0,
              media: {
                id: "media-1",
                imageUrl: "https://res.cloudinary.com/demo/image/upload/added.jpg",
                original_filename: "added.jpg",
                updated_at: "2026-12-06T00:00:00Z",
              },
            },
          ],
        };
      }
      throw new Error(`Unexpected call: ${endpoint}`);
    });

    const club = await fetchPublicClubWithDeps(deps, "club-9");
    assert.equal(club.name, "Arts Club");

    const updated = await addClubPhotosWithDeps(deps, "club-9", "Arts Club", [
      { file: new File(["a"], "a.jpg", { type: "image/jpeg" }), altText: "Canvas" },
    ]);
    assert.equal(updated.photos.length, 1);
    assert.equal(updated.photos[0].altText, "Canvas");
  });
});
