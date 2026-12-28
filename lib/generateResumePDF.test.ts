import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToBuffer } from "@react-pdf/renderer";
import { generateResumePDF } from "./generateResumePDF";

async function render(name: string, bio: string) {
  const document = generateResumePDF({
    user: { name, bio, username: "sample", image: null, email: null },
    links: [],
  });
  return (await renderToBuffer(document)).toString("latin1");
}

test("resume embeds fonts for Devanagari, Han and extended Latin", async () => {
  const pdf = await render("Łódź शर्मा 设计师", "नमस्ते, मैं एक डिज़ाइनर हूँ · 设计师 · Łódź");
  assert.match(pdf, /BaseFont [^\n]*NotoSans-Bold/);
  assert.match(pdf, /BaseFont [^\n]*NotoSansSC/);
  assert.match(pdf, /BaseFont [^\n]*NotoSans-Regular/);
});

test("a Latin-only resume does not embed the other script fonts", async () => {
  const pdf = await render("José", "Łódź");
  assert.match(pdf, /BaseFont [^\n]*NotoSans-/);
  assert.doesNotMatch(pdf, /BaseFont [^\n]*NotoSans(?:SC|Devanagari)/);
});
