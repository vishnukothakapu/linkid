import assert from "node:assert/strict";
import test from "node:test";

import { buildProfileDeepLink, parseProfileDeepLink } from "@/lib/profileDeepLink";

test("buildProfileDeepLink builds a URL with section, highlight, and UTM params", () => {
    const url = buildProfileDeepLink({
        username: "Vishnu",
        baseUrl: "https://linkid.qzz.io",
        section: "links",
        highlight: "github",
        utmSource: "linkedin",
        utmMedium: "bio",
    });

    assert.equal(
        url,
        "https://linkid.qzz.io/vishnu?section=links&highlight=github&utm_source=linkedin&utm_medium=bio"
    );
});

test("parseProfileDeepLink returns none when no deep link params exist", () => {
    assert.deepEqual(parseProfileDeepLink({}), { status: "none" });
});

test("parseProfileDeepLink parses valid section, highlight, note, and UTM params", () => {
    const result = parseProfileDeepLink({
        section: "links",
        highlight: "github",
        note: "Check out my repos",
        utm_source: "twitter",
    });

    assert.equal(result.status, "valid");
    if (result.status === "valid") {
        assert.equal(result.section, "links");
        assert.equal(result.highlight, "github");
        assert.equal(result.note, "Check out my repos");
        assert.equal(result.utm.source, "twitter");
    }
});

test("parseProfileDeepLink returns invalid for unknown section", () => {
    const result = parseProfileDeepLink({ section: "nonexistent" });
    assert.equal(result.status, "invalid");
});

test("parseProfileDeepLink returns expired when expires is in the past", () => {
    const now = new Date("2026-12-30T12:00:00.000Z");
    const result = parseProfileDeepLink(
        { section: "resume", expires: "2026-12-29T12:00:00.000Z" },
        now
    );
    assert.equal(result.status, "expired");
});