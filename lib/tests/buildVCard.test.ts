import assert from "node:assert/strict";
import test from "node:test";

import { buildVCard, foldVCardLine } from "@/lib/buildVCard";

const mockUser = {
  username: "testuser",
  name: "Test User",
  email: "test@example.com",
  bio: "Software Developer",
  image: "https://example.com/avatar.png",
} as any;

const mockLinks = [
  {
    platform: "github",
    url: "https://github.com/testuser",
  },
] as any;

test("buildVCard generates valid vCard structure", () => {
  const card = buildVCard({
    user: mockUser,
    links: mockLinks,
  });

  assert.match(card, /BEGIN:VCARD/);
  assert.match(card, /VERSION:3\.0/);
  assert.match(card, /FN:Test User/);
  assert.match(card, /END:VCARD/);
});

test("buildVCard includes optional fields when provided", () => {
  const card = buildVCard({
    user: mockUser,
    links: mockLinks,
  });

  assert.match(card, /EMAIL;TYPE=INTERNET:test@example\.com/);
  assert.match(card, /NOTE:Software Developer/);
  assert.match(card, /PHOTO;VALUE=URI:https:\/\/example\.com\/avatar\.png/);
  assert.match(card, /URL;TYPE=GITHUB:https:\/\/github\.com\/testuser/);
});

test("buildVCard omits optional fields when missing", () => {
  const card = buildVCard({
    user: {
      username: "testuser",
      name: "Test User",
    } as any,
    links: [],
  });

  assert.ok(!card.includes("EMAIL;TYPE=INTERNET"));
  assert.ok(!card.includes("NOTE:"));
  assert.ok(!card.includes("PHOTO;VALUE=URI"));
});

test("buildVCard handles special characters safely", () => {
  const card = buildVCard({
    user: {
      username: "testuser",
      name: "John;Doe, Jr",
      bio: "Developer; Engineer, Builder",
      email: "john@example.com",
    } as any,
    links: [],
  });

  assert.ok(card.includes("John"));
  assert.ok(card.includes("Developer"));
});

test("buildVCard includes multiple social links", () => {
  const card = buildVCard({
    user: mockUser,
    links: [
      {
        platform: "github",
        url: "https://github.com/testuser",
      },
      {
        platform: "linkedin",
        url: "https://linkedin.com/in/testuser",
      },
    ] as any,
  });

  assert.match(
    card,
    /URL;TYPE=GITHUB:https:\/\/github\.com\/testuser/,
  );

  assert.match(
    card,
    /URL;TYPE=LINKEDIN:https:\/\/linkedin\.com\/in\/testuser/,
  );
});

test("foldVCardLine folds lines over 75 octets and round-trips through unfolding", () => {
  const long = `NOTE:${"bio ".repeat(40)}`;
  const folded = foldVCardLine(long);

  for (const physical of folded.split("\r\n")) {
    assert.ok(Buffer.byteLength(physical) <= 75, physical);
  }
  assert.equal(folded.replaceAll("\r\n ", ""), long);
  // Short lines are untouched.
  assert.equal(foldVCardLine("FN:Test User"), "FN:Test User");
});

test("buildVCard folds long lines without splitting multi-byte characters", () => {
  const bio = "नमस्ते दुनिया, मैं एक डिज़ाइनर हूँ। ".repeat(6);
  const card = buildVCard({
    user: { username: "ada", name: "Ada", bio, email: null, image: null },
    links: [],
  });

  for (const physical of card.split("\r\n")) {
    assert.ok(Buffer.byteLength(physical) <= 75, physical);
    assert.ok(!physical.includes("�"), "line split inside a multi-byte character");
  }
  const escapedBio = bio.replaceAll(",", "\\,").replaceAll("\n", "\\n");
  assert.ok(card.replaceAll("\r\n ", "").includes(`NOTE:${escapedBio}`));
});

test("buildVCard handles empty optional values", () => {
  const card = buildVCard({
    user: {
      username: "testuser",
      name: "Test User",
      email: "",
      bio: "",
      image: "",
    } as any,
    links: [],
  });

  assert.ok(!card.includes("EMAIL;TYPE=INTERNET:"));
  assert.ok(!card.includes("NOTE:"));
  assert.ok(!card.includes("PHOTO;VALUE=URI:"));
});