// Lib/platforms.ts

import { PLATFORMS } from "@/lib/constants";

export type Platform =
    | "github"
    | "hackerrank"
    | "substack"
    | "behance"
    | "stackoverflow"
    | "gitlab"
    | "linkedin"
    | "leetcode"
    | "youtube"
    | "x"
    | "facebook"
    | "instagram"
    | "discord"
    | "twitch"
    | "hashnode"
    | "devto"
    | "medium"
    | "dribbble"
    | "codeforces"
    | "codechef"
    | "kaggle"
    | "geeksforgeeks"
    | "huggingface"
    | "website";


// ─── URL Validation Patterns ─────────────────────────────────────────────────

const PLATFORM_PATTERNS: Record<Platform, RegExp> = {
    github: /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,

    hackerrank: /^https?:\/\/(www\.)?hackerrank\.com\/(profile\/[A-Za-z0-9_.-]+|(?!profile\/?(\?|$))[A-Za-z0-9_.-]+)\/?(\?.*)?$/i,
    substack: /^https?:\/\/([A-Za-z0-9-]+\.substack\.com|(www\.)?substack\.com\/@?[A-Za-z0-9_-]+)\/?(\?.*)?$/i,
    behance: /^https?:\/\/(www\.)?behance\.net\/[A-Za-z0-9_-]+\/?(\?.*)?$/i,
    stackoverflow: /^https?:\/\/(www\.)?stackoverflow\.com\/users\/\d+(\/[A-Za-z0-9_.-]+)?\/?(\?.*)?$/i,
    gitlab: /^https?:\/\/(www\.)?gitlab\.com\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,

    // Catch-all domain suffixes force immediate platform identification for paths like /feed or /jobs,
    // stopping links from bypassing validation filters as generic website URLs.
    linkedin: /^https?:\/\/(www\.)?linkedin\.com\/.*$/i,

    leetcode: /^https?:\/\/(www\.)?leetcode\.com\/(u\/)?[A-Za-z0-9_-]+\/?(\?.*)?$/i,
    youtube: /^https?:\/\/(www\.)?(youtube\.com\/(@[A-Za-z0-9_.-]+|channel\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9_.-]+|shorts\/[A-Za-z0-9_-]+|watch|playlist)|youtu\.be\/[A-Za-z0-9_-]+\/?)\/?(\?.*)?$/i,
    x: /^https?:\/\/(www\.)?(x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/?(\?.*)?$/i,

    // Generic domain catching ensures subpaths like /groups or /marketplace map to Facebook before validation.
    facebook: /^https?:\/\/(www\.)?facebook\.com\/.*$/i,

    instagram: /^https?:\/\/(www\.)?instagram\.com\/(?:[A-Za-z0-9._]{1,30}|p\/[A-Za-z0-9_-]+|reel\/[A-Za-z0-9_-]+|reels\/[A-Za-z0-9_-]+)\/?(\?.*)?$/i,
    discord: /^https?:\/\/(www\.)?(discord\.com\/(users\/\d+|invite\/[A-Za-z0-9_-]+)|discord\.gg\/[A-Za-z0-9_-]+)\/?(\?.*)?$/i,
    twitch: /^https?:\/\/(www\.)?twitch\.tv\/[A-Za-z0-9_]{4,25}\/?(\?.*)?$/i,
    hashnode: /^https?:\/\/([A-Za-z0-9_-]+\.hashnode\.(com|dev)|hashnode\.(com|dev)\/[A-Za-z0-9_@-]+)\/?(\?.*)?$/i,
    devto: /^https?:\/\/(www\.)?dev\.to\/[A-Za-z0-9_-]+\/?(\?.*)?$/i,
    medium: /^https?:\/\/(www\.)?medium\.com\/@?[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    dribbble: /^https?:\/\/(www\.)?dribbble\.com\/[A-Za-z0-9_-]+\/?(\?.*)?$/i,
    codechef: /^https?:\/\/(www\.)?codechef\.com\/users\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    codeforces: /^https?:\/\/(www\.)?codeforces\.com\/profile\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    kaggle: /^https?:\/\/(www\.)?kaggle\.com\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    geeksforgeeks: /^https?:\/\/(www\.|auth\.)?geeksforgeeks\.org\/user\/[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    // Single-segment profile/org URLs only; reserved site sections (models, datasets, spaces, ...) are excluded.
    huggingface: /^https?:\/\/(www\.)?huggingface\.co\/(?!(models|datasets|spaces|docs|blog|papers|collections|tasks|join|login|settings|pricing|chat|posts|learn|organizations|enterprise|new|api|welcome)(\/|\?|$))[A-Za-z0-9_.-]+\/?(\?.*)?$/i,
    website: /^https?:\/\/.+/i,
};

// ─── Platform Blocklists ─────────────────────────────────────────────────────
// Defence-in-depth: catches internal app views even if the main pattern is ever loosened.
const PLATFORM_BLOCKLIST: Partial<Record<Platform, RegExp>> = {
    linkedin: /\/(messaging|feed|jobs|notifications|search|mynetwork|learning)\b/i,
    facebook: /\/(messaging|messages|feed|groups|events|marketplace|gaming|watch)\b/i,
    youtube: /\/results\b/i,
    instagram: /\/(explore|stories)\b/i,
};

export type DeepLinkResult = { android: string | null; ios: string | null };

// ─── Exported Utilities ───────────────────────────────────────────────────────

/**
 * Normalizes input strings into a consistent URL format by ensuring protocols
 * and removing dangling trailing slashes.
 */
export function normalizeUrl(url: string): string {
    let u = url.trim();
    if (!/^https?:/i.test(u)) u = "https://" + u;

    try {
        const parsed = new URL(u);
        let path = parsed.pathname;
        if (path.length > 1 && path.endsWith("/")) {
            path = path.slice(0, -1);
        }
        return `${parsed.protocol}//${parsed.hostname}${path}${parsed.search}`;
    } catch {
        return u.replace(/\/$/, "");
    }
}

/**
 * Evaluates standard regex platform rules to classify which ecosystem the URL belongs to.
 */
export function detectPlatform(url: string): Platform {
    const normalized = normalizeUrl(url);

    for (const [platform, regex] of Object.entries(PLATFORM_PATTERNS) as [Platform, RegExp][]) {
        if (platform === PLATFORMS.WEBSITE) continue;
        if (regex.test(normalized)) return platform;
    }

    return PLATFORMS.WEBSITE;
}

export function isKnownPlatform(p: string): p is Platform {
    return Object.prototype.hasOwnProperty.call(PLATFORM_PATTERNS, p);
}

export function validatePlatformUrl(
    platform: Platform,
    url: string
): boolean {
    const normalized = normalizeUrl(url);
    const targetPlatform = platform.toLowerCase() as Platform;

    if (/\/(messaging|feed)\b/i.test(normalized)) return false;

    const pattern = PLATFORM_PATTERNS[targetPlatform];
    if (!pattern || !pattern.test(normalized)) return false;

    if (targetPlatform === PLATFORMS.FACEBOOK) {
        try {
            const parsed = new URL(normalized);
            if (parsed.pathname === "/profile.php") {
                if (!parsed.searchParams.has("id")) {
                    return false;
                }
            }
        } catch {
            return false;
        }
    }

    const blocklist = PLATFORM_BLOCKLIST[targetPlatform];
    if (blocklist?.test(normalized)) return false;

    return true;
}

/**
 * Inspects system request strings to identify incoming mobile architectures.
 */
export function getMobileOS(userAgent: string): "android" | "ios" | "unknown" {
    if (/android/i.test(userAgent)) return "android";
    if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
    return "unknown";
}

// Lazy-loaded import helper to resolve native deep-link schemes without code duplication
import { getDeepLink as resolveDeepLink } from "./deeplink";

/**
 * Maps standard network addresses into custom deep link application tracking URIs.
 */
export function getDeepLink(platform: string, webUrl: string): DeepLinkResult {
    return resolveDeepLink(platform, webUrl);
}

export function slugifyPlatform(label: string | null | undefined): string {
    if (!label) return "";
    return label
        .toLowerCase()
        // Decompose accented letters (é -> e + combining accent) and drop the
        // combining marks, so "Café" becomes "cafe" instead of "caf".
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "")
        // "My -- Blog" must not become "my----blog", and a slug must not
        // start or end with a hyphen.
        .replace(/-+/g, "-")
        .replace(/^-+|-+$/g, "");
}