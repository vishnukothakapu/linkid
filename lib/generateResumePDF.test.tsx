import assert from "node:assert/strict";
import { test } from "node:test";
import { Image as PdfImage, renderToBuffer } from "@react-pdf/renderer";
import { Text } from "@/lib/pdfFonts";
import { generateResumePDF } from "@/lib/generateResumePDF";
import { resolvePdfAvatar } from "@/lib/resolvePdfAvatar";

// Valid 1x1 PNG and JPEG fixtures for real PDF rendering verification.
const REAL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const REAL_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

const baseUser = {
  name: "Ada Lovelace",
  username: "ada",
  email: "ada@example.com",
  bio: "Mathematician",
  image: "https://res.cloudinary.com/demo/image/upload/ada.png",
};

function findElementsByType(node: unknown, targetType: unknown): unknown[] {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElementsByType(child, targetType));
  }
  const el = node as { type?: unknown; props?: { children?: unknown } };
  const matches = el.type === targetType ? [el] : [];
  if (el.props?.children !== undefined) {
    return [...matches, ...findElementsByType(el.props.children, targetType)];
  }
  return matches;
}

test("generateResumePDF renders PdfImage when resolved avatar is provided", () => {
  const avatar = {
    data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    format: "png" as const,
  };

  const doc = generateResumePDF({
    user: baseUser,
    links: [],
    avatar,
  });

  const images = findElementsByType(doc, PdfImage) as Array<{
    props: { src: unknown };
  }>;
  assert.equal(images.length, 1);
  assert.deepEqual(images[0].props.src, avatar);
});

test("generateResumePDF falls back to initials when avatar is null", () => {
  const doc = generateResumePDF({
    user: baseUser,
    links: [],
    avatar: null,
  });

  const images = findElementsByType(doc, PdfImage);
  assert.equal(images.length, 0);

  const texts = findElementsByType(doc, Text) as Array<{
    props: { children: unknown };
  }>;
  assert.ok(texts.some((t) => t.props.children === "AL"));
});

test("renderToBuffer produces valid PDFs with embedded PNG/JPEG avatars and safe fallbacks", async () => {
  const pngPdf = await renderToBuffer(
    generateResumePDF({
      user: baseUser,
      links: [],
      avatar: { data: REAL_PNG, format: "png" },
    }),
  );
  assert.equal(pngPdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pngPdf.includes("/Subtype /Image"));

  const jpgPdf = await renderToBuffer(
    generateResumePDF({
      user: baseUser,
      links: [],
      avatar: { data: REAL_JPEG, format: "jpg" },
    }),
  );
  assert.equal(jpgPdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(jpgPdf.includes("/Subtype /Image"));

  const nullPdf = await renderToBuffer(
    generateResumePDF({
      user: baseUser,
      links: [],
      avatar: null,
    }),
  );
  assert.equal(nullPdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(nullPdf.includes("/Subtype /Image"), false);

  const svgAvatar = await resolvePdfAvatar("/avatars/sun.svg");
  const svgPdf = await renderToBuffer(
    generateResumePDF({ user: baseUser, links: [], avatar: svgAvatar }),
  );
  assert.equal(svgPdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(svgPdf.includes("/Subtype /Image"), false);

  const unreachableAvatar = await resolvePdfAvatar(
    "https://res.cloudinary.com/demo/image/upload/v1/missing.png",
    {
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFn: async () => {
        throw new Error("ECONNREFUSED");
      },
    },
  );
  const unreachablePdf = await renderToBuffer(
    generateResumePDF({ user: baseUser, links: [], avatar: unreachableAvatar }),
  );
  assert.equal(unreachablePdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(unreachablePdf.includes("/Subtype /Image"), false);
});
