import { test } from "node:test";
import assert from "node:assert/strict";

import { validateUsername } from "./username";

test("accepts ordinary usernames", () => {
  for (const username of ["vishnu", "john-doe", "dev123", "a-b-c", "blog"]) {
    assert.equal(validateUsername(username).valid, true, username);
  }
});

test("rejects reserved static route names", () => {
  for (const username of [
    "dashboard",
    "login",
    "register",
    "api",
    "profile",
    "about",
    "contact-us",
    "documentation",
    "privacy",
    "privacy-policy",
    "terms",
    "status",
    "preview",
    "domain",
    "extension-auth",
    "forgot-password",
    "account-deleted",
    "Dashboard",
    "LOGIN",
  ]) {
    const result = validateUsername(username);
    assert.equal(result.valid, false, username);
    assert.match(result.error ?? "", /reserved/i, username);
  }
});

test("rejects leading, trailing, consecutive, and hyphen-only names", () => {
  for (const username of ["-abc", "abc-", "---", "a--b", "--ab", "ab--"]) {
    assert.equal(validateUsername(username).valid, false, username);
  }
});

test("still rejects empty, too short, too long, and invalid characters", () => {
  assert.equal(validateUsername("").valid, false);
  assert.equal(validateUsername("ab").valid, false);
  assert.equal(validateUsername("a".repeat(31)).valid, false);
  assert.equal(validateUsername("john_doe").valid, false);
  assert.equal(validateUsername("john doe").valid, false);
});
