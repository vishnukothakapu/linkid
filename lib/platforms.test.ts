import assert from "node:assert/strict";
import test from "node:test";

import { validatePlatformUrl, isKnownPlatform, detectPlatform, slugifyPlatform } from "@/lib/platforms";
import { PLATFORMS } from "@/lib/constants";

// --- isKnownPlatform ---

test("isKnownPlatform returns true for every declared platform", () => {
    const known = [
        PLATFORMS.GITHUB, PLATFORMS.LINKEDIN, "leetcode", PLATFORMS.YOUTUBE, "x",
        PLATFORMS.FACEBOOK, PLATFORMS.INSTAGRAM, "discord", "twitch", PLATFORMS.HUGGINGFACE,
        "hashnode", "devto", PLATFORMS.MEDIUM, "dribbble", PLATFORMS.WEBSITE,
        "codeforces", "codechef", PLATFORMS.KAGGLE, PLATFORMS.GEEKSFORGEEKS,
        PLATFORMS.HACKERRANK,
    ];
    for (const p of known) {
        assert.equal(isKnownPlatform(p), true, `expected true for "${p}"`);
    }
});

test("isKnownPlatform returns false for unknown and custom labels", () => {
    for (const p of ["twitter", "tiktok", "custom", "GITHUB", "", "mysite"]) {
        assert.equal(isKnownPlatform(p), false, `expected false for "${p}"`);
    }
});

test("isKnownPlatform is not fooled by prototype keys", () => {
    assert.equal(isKnownPlatform("__proto__"), false);
    assert.equal(isKnownPlatform("constructor"), false);
    assert.equal(isKnownPlatform("toString"), false);
});

test("validatePlatformUrl accepts Hugging Face user and org URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://www.huggingface.co/user.name-1/"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "huggingface.co/some_org"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://github.com/username"), false);
});

test("validatePlatformUrl rejects Hugging Face non-profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/models"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/spaces?sort=trending"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/DATASETS"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.HUGGINGFACE, "https://huggingface.co/username/model-name"), false);
});

test("detectPlatform identifies Hugging Face URLs", () => {
    assert.equal(detectPlatform("https://huggingface.co/username"), "huggingface");
    assert.equal(detectPlatform("https://huggingface.co/models"), "website");
});

// --- validatePlatformUrl ---

test("validatePlatformUrl accepts valid URLs for each platform", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "https://github.com/octocat"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "http://github.com/octocat"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "https://www.github.com/octocat"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "github.com/octocat"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://linkedin.com/in/john-doe"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://www.linkedin.com/company/acme"), true);
    assert.equal(validatePlatformUrl("leetcode", "https://leetcode.com/jsmith"), true);
    assert.equal(validatePlatformUrl("leetcode", "https://www.leetcode.com/jsmith"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@channel"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://www.youtube.com/c/channelname"), true);
    assert.equal(validatePlatformUrl("x", "https://x.com/username"), true);
    assert.equal(validatePlatformUrl("x", "https://www.x.com/username"), true);
    assert.equal(validatePlatformUrl("x", "https://twitter.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.FACEBOOK, "https://facebook.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.FACEBOOK, "https://www.facebook.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.INSTAGRAM, "https://instagram.com/username"), true);
    assert.equal(validatePlatformUrl("discord", "https://discord.com/users/123456789"), true);
    assert.equal(validatePlatformUrl("twitch", "https://twitch.tv/streamer"), true);
    assert.equal(validatePlatformUrl("hashnode", "https://hashnode.com/@user"), true);
    assert.equal(validatePlatformUrl("hashnode", "https://user.hashnode.dev"), true);
    assert.equal(validatePlatformUrl("devto", "https://dev.to/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.MEDIUM, "https://medium.com/@author"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.MEDIUM, "https://medium.com/publication"), true);
    assert.equal(validatePlatformUrl("dribbble", "https://dribbble.com/designer"), true);
    assert.equal(validatePlatformUrl("codeforces", "https://codeforces.com/profile/tourist"), true);
    assert.equal(validatePlatformUrl("codechef", "https://www.codechef.com/users/tourist"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.KAGGLE, "https://kaggle.com/alexisbcook"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.KAGGLE, "https://www.kaggle.com/alexisbcook"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GEEKSFORGEEKS, "https://geeksforgeeks.org/user/gfguser"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GEEKSFORGEEKS, "https://www.geeksforgeeks.org/user/gfguser"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GEEKSFORGEEKS, "https://auth.geeksforgeeks.org/user/gfguser"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.WEBSITE, "https://my-portfolio.com"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.WEBSITE, "https://blog.example.com/posts"), true);
});

test("validatePlatformUrl rejects URLs that don't match the platform", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "https://gitlab.com/octocat"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "https://github.io/octocat"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://vimeo.com/channel"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.INSTAGRAM, "https://threads.net/user"), false);
    assert.equal(validatePlatformUrl("twitch", "https://youtube.com/@streamer"), false);
    assert.equal(validatePlatformUrl("codeforces", "https://codechef.com/users/tourist"), false);
    assert.equal(validatePlatformUrl("codechef", "https://codeforces.com/profile/tourist"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.KAGGLE, "https://geeksforgeeks.org/user/gfguser"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.GEEKSFORGEEKS, "https://kaggle.com/alexisbcook"), false);
});

test("validatePlatformUrl rejects cross-platform URL swaps", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.GITHUB, "https://linkedin.com/in/octocat"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://github.com/john"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://glassdoor.com/john"), false);
    assert.equal(validatePlatformUrl("leetcode", "https://hackerrank.com/jsmith"), false);
    assert.equal(validatePlatformUrl("leetcode", "https://github.com/jsmith"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://twitch.tv/channel"), false);
    assert.equal(validatePlatformUrl("x", "https://facebook.com/username"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.FACEBOOK, "https://instagram.com/username"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.FACEBOOK, "https://x.com/username"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.INSTAGRAM, "https://facebook.com/user"), false);
    assert.equal(validatePlatformUrl("discord", "https://slack.com/users/123"), false);
    assert.equal(validatePlatformUrl("twitch", "https://kick.com/streamer"), false);
    assert.equal(validatePlatformUrl("hashnode", "https://medium.com/@user"), false);
    assert.equal(validatePlatformUrl("devto", "https://medium.com/@user"), false);
    assert.equal(validatePlatformUrl("devto", "https://hashnode.com/@user"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.MEDIUM, "https://dev.to/username"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.MEDIUM, "https://substack.com/@author"), false);
    assert.equal(validatePlatformUrl("dribbble", "https://behance.net/designer"), false);
    assert.equal(validatePlatformUrl("dribbble", "https://figma.com/@designer"), false);
    assert.equal(validatePlatformUrl("codeforces", "https://codechef.com/users/tourist"), false);
    assert.equal(validatePlatformUrl("codechef", "https://codeforces.com/profile/tourist"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.KAGGLE, "https://leetcode.com/jsmith"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.GEEKSFORGEEKS, "https://codeforces.com/profile/tourist"), false);
});

test("validatePlatformUrl rejects LinkedIn /messaging/ and /feed/ paths", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://linkedin.com/messaging/thread/123"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.LINKEDIN, "https://www.linkedin.com/feed/"), false);

});

test("validatePlatformUrl rejects /messaging/ and /feed/ paths on any platform", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.WEBSITE, "https://example.com/messaging/inbox"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.WEBSITE, "https://example.com/feed/update"), false);
});

// --- Discord invite links (issue #1000) ---

test("validatePlatformUrl accepts short and long Discord invite links", () => {
    assert.equal(validatePlatformUrl("discord", "https://discord.gg/Ng4q6quFcq"), true);
    assert.equal(validatePlatformUrl("discord", "discord.gg/Ng4q6quFcq"), true);
    assert.equal(validatePlatformUrl("discord", "https://discord.gg/my-server/"), true);
    assert.equal(validatePlatformUrl("discord", "https://discord.gg/Ng4q6quFcq?event=123"), true);
    assert.equal(validatePlatformUrl("discord", "https://discord.com/invite/Ng4q6quFcq"), true);
});

test("validatePlatformUrl rejects invalid discord.gg links", () => {
    // No invite code
    assert.equal(validatePlatformUrl("discord", "https://discord.gg/"), false);
    // Extra path after the invite code
    assert.equal(validatePlatformUrl("discord", "https://discord.gg/invite/Ng4q6quFcq"), false);
    // Lookalike domains
    assert.equal(validatePlatformUrl("discord", "https://notdiscord.gg/Ng4q6quFcq"), false);
    assert.equal(validatePlatformUrl("discord", "https://discord.gg.example.com/Ng4q6quFcq"), false);
});

test("detectPlatform identifies short Discord invite links", () => {
    assert.equal(detectPlatform("https://discord.gg/Ng4q6quFcq"), "discord");
});

// --- YouTube handle / URL validation (issue #546) ---

test("validatePlatformUrl accepts YouTube @handles with dots and dashes", () => {
    // Dots in handle — the exact case reported in #546
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@user.name.dev"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://www.youtube.com/@user.name"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@some-channel"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@some_channel.official"), true);
    // Multiple consecutive dots / mixed separators
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@a.b.c.d"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@a-b.c_d"), true);
});

test("validatePlatformUrl accepts YouTube c/ custom URLs with dots", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/c/user.name.dev"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://www.youtube.com/c/my.channel"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/c/channel-name"), true);
});

test("validatePlatformUrl still accepts standard YouTube URL formats", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/channel/UC1234567890abcdef"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/shorts/hW9_8k8Gjks"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtu.be/dQw4w9WgXcQ"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/watch?v=dQw4w9WgXcQ"), true);
});

test("validatePlatformUrl rejects invalid YouTube URLs", () => {
    // /results is explicitly blocklisted
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/results?search_query=test"), false);
    // Wrong domain
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://vimeo.com/@user.name"), false);
    // Bare @ with no handle name
    assert.equal(validatePlatformUrl(PLATFORMS.YOUTUBE, "https://youtube.com/@"), false);
});



test("validatePlatformUrl accepts Substack profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.SUBSTACK, "https://author.substack.com"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.SUBSTACK, "https://substack.com/@author"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.SUBSTACK, "https://github.com/author"), false);
});

test("detectPlatform identifies Substack URLs", () => {
    assert.equal(detectPlatform("https://author.substack.com"), "substack");
});

test("validatePlatformUrl accepts Behance profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.BEHANCE, "https://behance.net/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.BEHANCE, "https://github.com/username"), false);
});

test("detectPlatform identifies Behance URLs", () => {
    assert.equal(detectPlatform("https://behance.net/username"), "behance");
});

test("validatePlatformUrl accepts Stack Overflow profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.STACKOVERFLOW, "https://stackoverflow.com/users/123456/jane"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.STACKOVERFLOW, "stackoverflow.com/users/123456"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.STACKOVERFLOW, "https://stackoverflow.com/questions/1"), false);
});

test("detectPlatform identifies Stack Overflow URLs", () => {
    assert.equal(detectPlatform("https://stackoverflow.com/users/123456/jane"), "stackoverflow");
});

test("validatePlatformUrl accepts GitLab profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.GITLAB, "https://gitlab.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GITLAB, "gitlab.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.GITLAB, "https://github.com/username"), false);
});

test("detectPlatform identifies GitLab URLs", () => {
    assert.equal(detectPlatform("https://gitlab.com/username"), "gitlab");
});

test("validatePlatformUrl accepts HackerRank profile URLs", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "https://www.hackerrank.com/profile/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "https://hackerrank.com/username"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "hackerrank.com/profile/user.name_1"), true);
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "https://github.com/username"), false);
});

test("validatePlatformUrl rejects HackerRank URLs without a username", () => {
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "https://www.hackerrank.com/"), false);
    assert.equal(validatePlatformUrl(PLATFORMS.HACKERRANK, "https://www.hackerrank.com/profile/"), false);
});

test("detectPlatform identifies HackerRank URLs", () => {
    assert.equal(detectPlatform("https://www.hackerrank.com/profile/username"), "hackerrank");
    assert.equal(detectPlatform("https://hackerrank.com/username"), "hackerrank");
});

// --- slugifyPlatform (#1017) ---

test("slugifyPlatform collapses repeated hyphens and trims edge hyphens", () => {
    assert.equal(slugifyPlatform("My -- Blog"), "my-blog");
    assert.equal(slugifyPlatform("--x--"), "x");
    assert.equal(slugifyPlatform("  Hello   World  "), "hello-world");
    assert.equal(slugifyPlatform("C++ & Rust"), "c-rust");
});

test("slugifyPlatform preserves accented letters instead of dropping them", () => {
    assert.equal(slugifyPlatform("Café"), "cafe");
    assert.equal(slugifyPlatform("Café Déjà"), "cafe-deja");
    assert.equal(slugifyPlatform("Naïve Résumé"), "naive-resume");
});

test("slugifyPlatform returns empty string for empty or symbol-only labels", () => {
    assert.equal(slugifyPlatform(""), "");
    assert.equal(slugifyPlatform(null), "");
    assert.equal(slugifyPlatform(undefined), "");
    assert.equal(slugifyPlatform("!!!"), "");
});
