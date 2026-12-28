import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizePdfAvatarUrl,
  resolvePdfAvatar,
} from "@/lib/resolvePdfAvatar";

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

test("normalizePdfAvatarUrl rewrites Cloudinary upload URLs to f_png", () => {
  const url = normalizePdfAvatarUrl(
    "https://res.cloudinary.com/demo/image/upload/v1700000000/linkid/avatars/user.webp",
  );
  assert.equal(
    url?.toString(),
    "https://res.cloudinary.com/demo/image/upload/f_png/v1700000000/linkid/avatars/user.webp",
  );
});

test("normalizePdfAvatarUrl rejects relative SVG presets, non-HTTPS, and untrusted hosts", () => {
  assert.equal(normalizePdfAvatarUrl("/avatars/sun.svg"), null);
  assert.equal(
    normalizePdfAvatarUrl("https://res.cloudinary.com/demo/image/upload/avatar.svg"),
    null,
  );
  assert.equal(
    normalizePdfAvatarUrl("http://res.cloudinary.com/demo/image/upload/avatar.png"),
    null,
  );
  assert.equal(
    normalizePdfAvatarUrl("https://evil.example.com/avatar.png"),
    null,
  );
});

test("resolvePdfAvatar returns PNG buffer for valid Cloudinary image", async () => {
  let requestedUrl = "";
  const result = await resolvePdfAvatar(
    "https://res.cloudinary.com/demo/image/upload/v1/linkid/avatars/a.webp",
    {
      lookupFn: publicLookup,
      fetchFn: async (input) => {
        requestedUrl = String(input);
        return new Response(PNG_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      },
    },
  );

  assert.equal(
    requestedUrl,
    "https://res.cloudinary.com/demo/image/upload/f_png/v1/linkid/avatars/a.webp",
  );
  assert.deepEqual(result, { data: PNG_BYTES, format: "png" });
});

test("resolvePdfAvatar returns JPG buffer for valid trusted OAuth avatar", async () => {
  const result = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/12345?v=4",
    {
      lookupFn: publicLookup,
      fetchFn: async () =>
        new Response(JPEG_BYTES, {
          status: 200,
          headers: { "content-type": "image/jpeg; charset=utf-8" },
        }),
    },
  );

  assert.deepEqual(result, { data: JPEG_BYTES, format: "jpg" });
});

test("resolvePdfAvatar returns null for missing or SVG avatars without fetching", async () => {
  let fetchCalled = false;
  const fetchFn = async () => {
    fetchCalled = true;
    return new Response(PNG_BYTES, { status: 200 });
  };

  assert.equal(await resolvePdfAvatar(null, { fetchFn }), null);
  assert.equal(await resolvePdfAvatar(undefined, { fetchFn }), null);
  assert.equal(await resolvePdfAvatar("", { fetchFn }), null);
  assert.equal(await resolvePdfAvatar("/avatars/fox.svg", { fetchFn }), null);
  assert.equal(fetchCalled, false);
});

test("resolvePdfAvatar blocks private IP resolution (SSRF protection)", async () => {
  let fetchCalled = false;
  const result = await resolvePdfAvatar(
    "https://lh3.googleusercontent.com/a/avatar",
    {
      lookupFn: async () => [{ address: "127.0.0.1", family: 4 }],
      fetchFn: async () => {
        fetchCalled = true;
        return new Response(PNG_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      },
    },
  );

  assert.equal(result, null);
  assert.equal(fetchCalled, false);
});

test("resolvePdfAvatar returns null on failed fetch or redirect", async () => {
  const notFound = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      fetchFn: async () => new Response("Not Found", { status: 404 }),
    },
  );
  assert.equal(notFound, null);

  const networkError = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      fetchFn: async () => {
        throw new Error("ECONNRESET");
      },
    },
  );
  assert.equal(networkError, null);
});

test("resolvePdfAvatar returns null on fetch timeout", async () => {
  const result = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      timeoutMs: 20,
      fetchFn: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    },
  );

  assert.equal(result, null);
});

test("resolvePdfAvatar rejects unsupported content types and mismatched magic bytes", async () => {
  const unsupportedType = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      fetchFn: async () =>
        new Response(WEBP_BYTES, {
          status: 200,
          headers: { "content-type": "image/webp" },
        }),
    },
  );
  assert.equal(unsupportedType, null);

  const mismatchedBytes = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      fetchFn: async () =>
        new Response(WEBP_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    },
  );
  assert.equal(mismatchedBytes, null);
});

test("resolvePdfAvatar rejects oversized responses by header and by streamed body", async () => {
  const byHeader = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      maxBytes: 100,
      fetchFn: async () =>
        new Response(PNG_BYTES, {
          status: 200,
          headers: {
            "content-type": "image/png",
            "content-length": "500",
          },
        }),
    },
  );
  assert.equal(byHeader, null);

  const oversizedBuffer = Buffer.concat([PNG_BYTES, Buffer.alloc(150, 0xaa)]);
  const byBody = await resolvePdfAvatar(
    "https://avatars.githubusercontent.com/u/1",
    {
      lookupFn: publicLookup,
      maxBytes: 100,
      fetchFn: async () =>
        new Response(oversizedBuffer, {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    },
  );
  assert.equal(byBody, null);
});
