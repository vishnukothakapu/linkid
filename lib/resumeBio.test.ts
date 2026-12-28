import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidElement, type ReactNode } from "react";
import { generateResumePDF } from "./generateResumePDF";

// Inspect the text in document order, independent of PDF compression and font encoding.
function textNodes(node: ReactNode): string[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(textNodes);
  if (isValidElement<{ children?: ReactNode }>(node)) return textNodes(node.props.children);
  return [];
}

function resumeText(bio: string | null) {
  return textNodes(generateResumePDF({
    user: { name: "Ada", username: "ada", email: "ada@example.com", image: null, bio },
    links: [],
  }));
}

test("the full bio appears once in About, after the header contact details", () => {
  const bio = "I build accessible websites.\nI also teach design.";
  const text = resumeText(bio);
  assert.equal(text.filter(value => value === bio).length, 1);
  assert.deepEqual(text.slice(text.indexOf("Ada"), text.indexOf("Profiles & Links")),
    ["Ada", "ada@example.com", "About", bio]);
});

test("an absent or blank bio leaves no empty About section", () => {
  for (const bio of [null, "", "  \n\t"]) {
    const text = resumeText(bio);
    assert.ok(!text.includes("About"));
    assert.ok(text.includes("Profiles & Links"));
  }
});
