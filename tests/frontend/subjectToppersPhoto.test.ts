import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { validateImageFile } from "../../src/utils/imageUpload.ts";
import { mediaUrl } from "../../src/utils/mediaUrl.ts";

async function loadBundledModule(entryPoint: string) {
  const result = await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: "esm",
    jsx: "automatic",
    plugins: [
      {
        name: "external-react",
        setup(build) {
          build.onResolve({ filter: /^react(\/.*)?$/ }, (args) => {
            const target =
              args.path === "react"
                ? "react/index.js"
                : "react/jsx-runtime.js";
            return {
              path: pathToFileURL(path.resolve("node_modules", target)).href,
              external: true,
            };
          });
        },
      },
    ],
  });

  const code = result.outputFiles[0].text;
  return import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
}

describe("Subject-wise Topper Photo Upload Validation & URL Resolution", () => {
  it("accepts valid JPG, JPEG, PNG, and WebP files within 5MB", () => {
    const validFiles = [
      new File(["img"], "topper.jpg", { type: "image/jpeg" }),
      new File(["img"], "topper.jpeg", { type: "image/jpeg" }),
      new File(["img"], "topper.png", { type: "image/png" }),
      new File(["img"], "topper.webp", { type: "image/webp" }),
    ];

    for (const file of validFiles) {
      assert.equal(validateImageFile(file), null);
    }
  });

  it("rejects unsupported image/document file types", () => {
    const invalidPdf = new File(["%PDF-1.4"], "doc.pdf", {
      type: "application/pdf",
    });
    const invalidText = new File(["hello"], "notes.txt", {
      type: "text/plain",
    });
    const invalidSvg = new File(["<svg/>"], "avatar.svg", {
      type: "image/svg+xml",
    });

    assert.equal(validateImageFile(invalidPdf)?.type, "invalid-type");
    assert.equal(validateImageFile(invalidText)?.type, "invalid-type");
    assert.equal(validateImageFile(invalidSvg)?.type, "invalid-type");
  });

  it("rejects files larger than 5MB", () => {
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.jpg", {
      type: "image/jpeg",
    });
    assert.equal(validateImageFile(oversized)?.type, "file-too-large");
  });

  it("resolves valid topper media URLs and safely ignores missing or unsafe URLs", () => {
    assert.equal(
      mediaUrl({
        imageUrl: "https://res.cloudinary.com/demo/image/upload/subject_topper.jpg",
      }),
      "https://res.cloudinary.com/demo/image/upload/subject_topper.jpg",
    );
    assert.equal(mediaUrl(null), null);
    assert.equal(mediaUrl({ imageUrl: "" }), null);
    assert.equal(mediaUrl({ imageUrl: "blob:http://localhost:5173/temp" }), null);
  });
});

describe("Subject-wise Topper API Payload Serialization", () => {
  it("serializes media_id on create, replace, and explicit null removal", async () => {
    const mod = await esbuild.build({
      stdin: {
        contents: `
          export * from "./src/services/toppersApi.ts";
          export * from "./src/utils/storage.ts";
        `,
        resolveDir: process.cwd(),
        loader: "ts",
      },
      bundle: true,
      write: false,
      format: "esm",
    });
    const apiMod = await import(
      `data:text/javascript;base64,${Buffer.from(mod.outputFiles[0].text).toString("base64")}`
    );

    const requests: Array<{ url: string; method: string; body: string | null }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: init?.body ? String(init.body) : null,
      });
      return new Response(
        JSON.stringify({
          id: "t-1",
          student_name: "Ananya S",
          grade_level: "10",
          academic_year: "2026",
          score: "100/100",
          stream: "",
          subject: "Mathematics",
          class_name: "X",
          section: "A",
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          display_order: 0,
          is_published: true,
          media_id: "m-1",
          media: { id: "m-1", imageUrl: "https://res.cloudinary.com/demo/a.jpg", alt: "Ananya S" },
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      apiMod.setToken("test-token");
      await apiMod.createTopper(
        {
          student_name: "Ananya S",
          grade_level: "10",
          academic_year: "2026",
          score: "100/100",
          stream: "",
          subject: "Mathematics",
          class_name: "X",
          section: "A",
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          media_id: "m-1",
          is_published: true,
        },
        "idem-create",
      );

      await apiMod.updateTopper("t-1", { media_id: "m-2" }, "idem-replace");
      await apiMod.updateTopper("t-1", { media_id: null }, "idem-remove");

      assert.equal(requests.length, 3);
      assert.equal(JSON.parse(requests[0].body!).media_id, "m-1");
      assert.equal(JSON.parse(requests[1].body!).media_id, "m-2");
      assert.equal(Object.hasOwn(JSON.parse(requests[2].body!), "media_id"), true);
      assert.equal(JSON.parse(requests[2].body!).media_id, null);
    } finally {
      apiMod.clearToken();
      globalThis.fetch = originalFetch;
    }
  });
});

describe("SubjectWiseCard Compact Thumbnail Display", () => {
  it("renders a compact horizontal thumbnail beside SSLC topper details when photo exists", async () => {
    const { SubjectWiseCard } = await loadBundledModule(
      "src/components/AchieversSection.tsx",
    );

    const html = renderToStaticMarkup(
      React.createElement(SubjectWiseCard, {
        gradeLevel: "10",
        topper: {
          id: "sslc-1",
          student_name: "Karthik R",
          grade_level: "10",
          academic_year: "2026",
          score: "100/100",
          stream: "Ignored for 10th",
          subject: "Science",
          class_name: "SSLC / X",
          section: "A",
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          display_order: 0,
          is_published: true,
          media_id: "m-10",
          media: {
            id: "m-10",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/karthik.jpg",
            alt: "Karthik R",
          },
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        },
      }),
    );

    assert.match(html, /flex items-start gap-3/);
    assert.match(
      html,
      /<img[^>]+src="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/karthik\.jpg"[^>]+alt="Karthik R"/,
    );
    assert.match(html, /h-14 w-12 sm:h-16 sm:w-14/);
    assert.match(html, /object-cover object-top/);
    assert.match(html, /Science/);
    assert.match(html, /100\/100/);
    assert.doesNotMatch(html, /Ignored for 10th/);
  });

  it("renders compact thumbnail and stream for HSC topper details", async () => {
    const { SubjectWiseCard } = await loadBundledModule(
      "src/components/AchieversSection.tsx",
    );

    const html = renderToStaticMarkup(
      React.createElement(SubjectWiseCard, {
        gradeLevel: "12",
        topper: {
          id: "hsc-1",
          student_name: "Divya M",
          grade_level: "12",
          academic_year: "2026",
          score: "99/100",
          stream: "Computer Science",
          subject: "Physics",
          class_name: "HSC / XII",
          section: "B",
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          display_order: 0,
          is_published: true,
          media_id: "m-12",
          media: {
            id: "m-12",
            imageUrl: "https://res.cloudinary.com/demo/image/upload/divya.jpg",
            alt: "Divya M",
          },
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        },
      }),
    );

    assert.match(html, /flex items-start gap-3/);
    assert.match(
      html,
      /<img[^>]+src="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/divya\.jpg"/,
    );
    assert.match(html, /Computer Science/);
    assert.match(html, /Physics/);
    assert.match(html, /99\/100/);
  });

  it("renders details normally without fake/placeholder images when photo is missing or unsafe", async () => {
    const { SubjectWiseCard } = await loadBundledModule(
      "src/components/AchieversSection.tsx",
    );

    const noPhotoHtml = renderToStaticMarkup(
      React.createElement(SubjectWiseCard, {
        gradeLevel: "12",
        topper: {
          id: "hsc-2",
          student_name: "M Keerthi",
          grade_level: "12",
          academic_year: "2026",
          score: "98/100",
          stream: "",
          subject: "Tamil",
          class_name: null,
          section: null,
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          display_order: 1,
          is_published: true,
          media_id: null,
          media: null,
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        },
      }),
    );

    assert.doesNotMatch(noPhotoHtml, /<img/);
    assert.doesNotMatch(noPhotoHtml, /flex items-start gap-3/);
    assert.match(noPhotoHtml, /M Keerthi/);
    assert.match(noPhotoHtml, /Tamil/);
    assert.match(noPhotoHtml, /98\/100/);

    const unsafeHtml = renderToStaticMarkup(
      React.createElement(SubjectWiseCard, {
        gradeLevel: "10",
        topper: {
          id: "sslc-unsafe",
          student_name: "Unsafe Test",
          grade_level: "10",
          academic_year: "2026",
          score: "97/100",
          stream: "",
          subject: "Maths",
          class_name: null,
          section: null,
          rank: null,
          achievement: null,
          centums_scored: 0,
          centum_subjects: [],
          display_order: 2,
          is_published: true,
          media_id: "m-bad",
          media: {
            id: "m-bad",
            imageUrl: "javascript:alert(1)",
            alt: "bad",
          },
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        },
      }),
    );

    assert.doesNotMatch(unsafeHtml, /<img/);
  });
});
