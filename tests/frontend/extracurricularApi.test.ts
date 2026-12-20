import assert from "node:assert/strict";
import test from "node:test";

import {
  addActivityPhotosWithDeps,
  createActivityWithDeps,
  fetchPublicActivitiesWithDeps,
  fetchPublicActivityWithDeps,
  replaceActivityPhotoWithDeps,
  setActivityCoverWithDeps,
  toExtracurricularActivity,
  updateActivityWithDeps,
  type ActivityPhotoBody,
  type ExtracurricularActivityBody,
  type ExtracurricularApiDeps,
} from "../../src/services/extracurricularCore.ts";

function makeMediaBody(id: string, filename: string) {
  return {
    id,
    image_url: `https://res.cloudinary.com/demo/image/upload/v1/${filename}`,
    original_filename: filename,
    alt_text: filename,
    updated_at: "2026-12-06T00:00:00Z",
  };
}

function makePhotoBody(id: string, activityId: string, mediaId: string, order: number, filename: string): ActivityPhotoBody {
  return {
    id,
    activity_id: activityId,
    media_id: mediaId,
    alt_text: `Caption ${order}`,
    display_order: order,
    media: makeMediaBody(mediaId, filename),
  };
}

function makeActivityBody(
  id: string,
  pageScope: "nursery" | "primary",
  coverMediaId: string | null = "m-cover",
): ExtracurricularActivityBody {
  return {
    id,
    page_scope: pageScope,
    name: `${pageScope} activity ${id}`,
    description: "Hands-on activity description",
    display_order: 0,
    is_active: true,
    cover_media_id: coverMediaId,
    cover_media: coverMediaId ? makeMediaBody(coverMediaId, "cover.jpg") : null,
    photos: [
      makePhotoBody("p-1", id, "m-1", 0, "photo-1.jpg"),
      makePhotoBody("p-2", id, "m-2", 1, "photo-2.jpg"),
    ],
  };
}

test("fetchPublicActivitiesWithDeps and fetchPublicActivityWithDeps map backend scope and fields", async () => {
  const calls: string[] = [];
  const deps: ExtracurricularApiDeps = {
    createIdempotencyKey: () => "key-1",
    uploadImage: async () => ({ id: "unused" }),
    request: async <T,>(endpoint: string) => {
      calls.push(endpoint);
      if (endpoint.includes("?page_scope=nursery")) {
        return [makeActivityBody("act-1", "nursery", null)] as T;
      }
      return makeActivityBody("act-2", "primary", "m-cover") as T;
    },
  };

  const nurseryList = await fetchPublicActivitiesWithDeps(deps, "nursery");
  assert.equal(nurseryList.length, 1);
  assert.equal(nurseryList[0].pageScope, "nursery");
  assert.equal(nurseryList[0].coverImageUrl, null);
  assert.equal(nurseryList[0].photos.length, 2);

  const primaryDetail = await fetchPublicActivityWithDeps(deps, "primary", "act-2");
  assert.equal(primaryDetail.pageScope, "primary");
  assert.match(primaryDetail.coverImageUrl ?? "", /cover\.jpg/);
  assert.deepEqual(calls, [
    "/public/extracurricular-activities?page_scope=nursery",
    "/public/extracurricular-activities/primary/act-2",
  ]);
});

test("createActivityWithDeps uploads cover + gallery or uses coverPhotoIndex", async () => {
  const uploads: string[] = [];
  let postPayload: Record<string, unknown> | null = null;
  let seq = 0;

  const deps: ExtracurricularApiDeps = {
    createIdempotencyKey: () => `k-${++seq}`,
    uploadImage: async (file) => {
      const id = `media-${uploads.length + 1}`;
      uploads.push(`${file.name}:${id}`);
      return { id };
    },
    request: async <T,>(_endpoint: string, options?: RequestInit) => {
      postPayload = JSON.parse(String(options?.body ?? "{}")) as Record<string, unknown>;
      return makeActivityBody("act-created", "nursery") as T;
    },
  };

  const coverFile = new File(["cover"], "cover.jpg", { type: "image/jpeg" });
  const photo1 = new File(["p1"], "p1.jpg", { type: "image/jpeg" });
  const photo2 = new File(["p2"], "p2.jpg", { type: "image/jpeg" });

  await createActivityWithDeps(deps, "nursery", {
    name: "Art Studio",
    description: "Painting & collage",
    displayOrder: 1,
    isActive: true,
    coverFile,
    galleryFiles: [
      { file: photo1, altText: "Easels" },
      { file: photo2, altText: "Paintings" },
    ],
  });

  assert.equal(uploads.length, 3);
  assert.equal(postPayload?.["cover_media_id"], "media-1");
  assert.equal(postPayload?.["cover_photo_index"], null);

  // Without explicit coverFile, coverPhotoIndex selects from gallery without extra cover upload
  uploads.length = 0;
  postPayload = null;
  await createActivityWithDeps(deps, "primary", {
    name: "Science Club",
    description: "",
    displayOrder: 0,
    isActive: true,
    coverPhotoIndex: 1,
    galleryFiles: [
      { file: photo1 },
      { file: photo2 },
    ],
  });
  assert.equal(uploads.length, 2);
  assert.equal(postPayload?.["cover_media_id"], null);
  assert.equal(postPayload?.["cover_photo_index"], 1);
});

test("createActivityWithDeps rolls back all uploaded media on backend POST failure", async () => {
  const deletedUrls: string[] = [];
  let count = 0;
  const deps: ExtracurricularApiDeps = {
    createIdempotencyKey: () => `k-${++count}`,
    uploadImage: async () => ({ id: `uploaded-${++count}` }),
    request: async <T,>(endpoint: string, options?: RequestInit) => {
      if (options?.method === "DELETE") {
        deletedUrls.push(endpoint);
        return undefined as T;
      }
      throw new Error("Simulated save failure");
    },
  };

  await assert.rejects(
    createActivityWithDeps(deps, "nursery", {
      name: "Clay Modeling",
      description: "",
      displayOrder: 0,
      isActive: true,
      coverFile: new File(["c"], "c.jpg", { type: "image/jpeg" }),
      galleryFiles: [{ file: new File(["g1"], "g1.jpg", { type: "image/jpeg" }) }],
    }),
    /Simulated save failure/,
  );

  assert.equal(deletedUrls.length, 2);
  assert.ok(deletedUrls.every((url) => url.startsWith("/media/uploaded-")));
});

test("updateActivityWithDeps, setActivityCoverWithDeps, addActivityPhotosWithDeps, and replaceActivityPhotoWithDeps handle cover/photos and rollback", async () => {
  const deletedUrls: string[] = [];
  let uploadCount = 0;
  let shouldFailRequest = false;
  let lastRequest: { endpoint: string; method: string; body: Record<string, unknown> } | null = null;

  const deps: ExtracurricularApiDeps = {
    createIdempotencyKey: () => `k-${++uploadCount}`,
    uploadImage: async () => ({ id: `m-new-${++uploadCount}` }),
    request: async <T,>(endpoint: string, options?: RequestInit) => {
      if (options?.method === "DELETE") {
        deletedUrls.push(endpoint);
        return undefined as T;
      }
      if (shouldFailRequest) {
        throw new Error("Mutation rejected");
      }
      lastRequest = {
        endpoint,
        method: options?.method ?? "GET",
        body: options?.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {},
      };
      if (endpoint.includes("/photos/p-1")) {
        return makePhotoBody("p-1", "act-1", "m-new-1", 0, "replaced.jpg") as T;
      }
      return makeActivityBody("act-1", "primary") as T;
    },
  };

  // Clear cover without uploading
  await updateActivityWithDeps(deps, "primary", "act-1", { clearCover: true });
  assert.equal(lastRequest?.method, "PATCH");
  assert.equal(lastRequest?.body["cover_media_id"], null);

  // Set cover from gallery photo without uploading
  await setActivityCoverWithDeps(deps, "primary", "act-1", { coverMediaId: "m-2" });
  assert.equal(lastRequest?.endpoint, "/admin/extracurricular-activities/primary/act-1/cover");
  assert.equal(lastRequest?.method, "PUT");
  assert.equal(lastRequest?.body["cover_media_id"], "m-2");

  // Failed photo replacement rolls back newly uploaded media
  shouldFailRequest = true;
  await assert.rejects(
    replaceActivityPhotoWithDeps(
      deps,
      "primary",
      "act-1",
      "p-1",
      new File(["x"], "x.jpg", { type: "image/jpeg" }),
      "Replacement",
    ),
    /Mutation rejected/,
  );
  assert.equal(deletedUrls.length, 1);

  // Failed batch upload rolls back batch
  deletedUrls.length = 0;
  await assert.rejects(
    addActivityPhotosWithDeps(deps, "nursery", "act-1", "Music", [
      { file: new File(["1"], "1.jpg", { type: "image/jpeg" }) },
      { file: new File(["2"], "2.jpg", { type: "image/jpeg" }) },
    ]),
    /Mutation rejected/,
  );
  assert.equal(deletedUrls.length, 2);

  // toExtracurricularActivity maps empty array cleanly
  const mapped = toExtracurricularActivity({
    ...makeActivityBody("act-empty", "nursery", null),
    photos: [],
  });
  assert.deepEqual(mapped.photos, []);
  assert.equal(mapped.coverMediaId, null);
});
