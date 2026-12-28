import assert from "node:assert/strict";
import test from "node:test";

import { isSafeRedirectUrl, validateUrlBackend } from "@/lib/urlValidation";

test("isSafeRedirectUrl accepts http URLs", () => {
    assert.equal(isSafeRedirectUrl("http://example.com"), true);
});

test("isSafeRedirectUrl accepts https URLs", () => {
    assert.equal(isSafeRedirectUrl("https://example.com/path?query=1"), true);
});

test("isSafeRedirectUrl rejects javascript: URIs", () => {
    assert.equal(isSafeRedirectUrl("javascript:alert(document.cookie)"), false);
});

test("isSafeRedirectUrl rejects data: URIs", () => {
    assert.equal(isSafeRedirectUrl("data:text/html,<script>alert(1)</script>"), false);
});

test("isSafeRedirectUrl rejects file: URIs", () => {
    assert.equal(isSafeRedirectUrl("file:///etc/passwd"), false);
});

test("isSafeRedirectUrl rejects scheme-less values", () => {
    assert.equal(isSafeRedirectUrl("example.com"), false);
});

test("isSafeRedirectUrl rejects empty or malformed strings", () => {
    assert.equal(isSafeRedirectUrl(""), false);
    assert.equal(isSafeRedirectUrl("not a url"), false);
});

test("isSafeRedirectUrl does not reject deceptive-looking but valid https URLs (host validation is handled at write time)", () => {
    assert.equal(isSafeRedirectUrl("https://legitimate.com.attacker.com"), true);
});

// --- validateUrlBackend trailing-slash normalization (#1016) ---

test("validateUrlBackend preserves a trailing slash at the end of the query string", () => {
    // The pathname's trailing slash is stripped, the query value's is kept.
    assert.deepEqual(validateUrlBackend("https://example.com/path/?next=/"), {
        valid: true,
        normalizedUrl: "https://example.com/path?next=/",
    });
    assert.deepEqual(validateUrlBackend("https://example.com/?next=/home/"), {
        valid: true,
        normalizedUrl: "https://example.com/?next=/home/",
    });
});

test("validateUrlBackend preserves a trailing slash at the end of the fragment", () => {
    assert.deepEqual(validateUrlBackend("https://example.com/#section/"), {
        valid: true,
        normalizedUrl: "https://example.com/#section/",
    });
});

test("validateUrlBackend still strips a redundant trailing slash from the pathname", () => {
    assert.deepEqual(validateUrlBackend("https://example.com/path/"), {
        valid: true,
        normalizedUrl: "https://example.com/path",
    });
    assert.deepEqual(validateUrlBackend("https://example.com/"), {
        valid: true,
        normalizedUrl: "https://example.com",
    });
    assert.deepEqual(validateUrlBackend("https://example.com/path/?next=/home"), {
        valid: true,
        normalizedUrl: "https://example.com/path?next=/home",
    });
});
