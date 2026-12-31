import { z } from "zod";

export const PROFILE_DEEP_LINK_SECTIONS = [
    "bio",
    "socials",
    "newsletter",
    "links",
    "resume",
    "contact",
] as const;

export type ProfileDeepLinkSection = (typeof PROFILE_DEEP_LINK_SECTIONS)[number];

const safeSlugSchema = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/, "Only letters, numbers, dots, underscores, and hyphens are allowed");

const utmValueSchema = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/);

export const profileDeepLinkInputSchema = z.object({
    username: z.string().trim().min(1),
    baseUrl: z.string().trim().url().optional(),
    section: z.enum(PROFILE_DEEP_LINK_SECTIONS),
    highlight: safeSlugSchema.optional(),
    group: safeSlugSchema.optional(),
    note: z.string().trim().min(1).max(200).optional(),
    utmSource: utmValueSchema.optional(),
    utmMedium: utmValueSchema.optional(),
    utmCampaign: utmValueSchema.optional(),
    expiresAt: z.string().datetime().optional(),
});

export type ProfileDeepLinkInput = z.infer<typeof profileDeepLinkInputSchema>;

export type ParsedProfileDeepLink =
    | { status: "none" }
    | {
        status: "valid";
        section: ProfileDeepLinkSection;
        highlight?: string;
        group?: string;
        note?: string;
        utm: { source?: string; medium?: string; campaign?: string };
        expiresAt?: string;
    }
    | { status: "invalid"; reason: string }
    | { status: "expired"; expiredAt: string };

/**
 * Builds a validated, shareable LinkID profile deep link URL.
 */
export function buildProfileDeepLink(input: ProfileDeepLinkInput): string {
    const parsed = profileDeepLinkInputSchema.parse(input);
    const origin = (parsed.baseUrl ?? process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    const url = new URL(`/${encodeURIComponent(parsed.username.toLowerCase())}`, origin);

    url.searchParams.set("section", parsed.section);
    if (parsed.highlight) url.searchParams.set("highlight", parsed.highlight);
    if (parsed.group) url.searchParams.set("group", parsed.group);
    if (parsed.note) url.searchParams.set("note", parsed.note);
    if (parsed.utmSource) url.searchParams.set("utm_source", parsed.utmSource);
    if (parsed.utmMedium) url.searchParams.set("utm_medium", parsed.utmMedium);
    if (parsed.utmCampaign) url.searchParams.set("utm_campaign", parsed.utmCampaign);
    if (parsed.expiresAt) url.searchParams.set("expires", parsed.expiresAt);

    return url.toString();
}

function pickFirst(value: string | string[] | undefined): string | undefined {
    if (Array.isArray(value)) return value[0];
    return value;
}

/**
 * Parses and validates incoming Next.js searchParams for a profile deep link.
 */
export function parseProfileDeepLink(
    searchParams: Record<string, string | string[] | undefined>,
    now: Date = new Date()
): ParsedProfileDeepLink {
    const rawSection = pickFirst(searchParams.section)?.trim().toLowerCase();
    const rawHighlight = pickFirst(searchParams.highlight)?.trim();
    const rawGroup = pickFirst(searchParams.group)?.trim();
    const rawNote = pickFirst(searchParams.note)?.trim();
    const rawExpires = pickFirst(searchParams.expires)?.trim();

    // No deep link params present at all -> normal profile visit
    if (!rawSection && !rawHighlight && !rawGroup && !rawNote && !rawExpires) {
        return { status: "none" };
    }

    // Check expiration first
    if (rawExpires) {
        const expiresDate = new Date(rawExpires);
        if (Number.isNaN(expiresDate.getTime())) {
            return { status: "invalid", reason: "The deep link expiration timestamp is invalid." };
        }
        if (expiresDate.getTime() <= now.getTime()) {
            return { status: "expired", expiredAt: expiresDate.toISOString() };
        }
    }

    // Default section to "links" if highlight/group is given without an explicit section
    const resolvedSection = rawSection ?? (rawHighlight || rawGroup ? "links" : undefined);
    const sectionCheck = z.enum(PROFILE_DEEP_LINK_SECTIONS).safeParse(resolvedSection);

    if (!sectionCheck.success) {
        return {
            status: "invalid",
            reason: `Unknown profile section "${rawSection ?? ""}".`,
        };
    }

    if (rawHighlight && !safeSlugSchema.safeParse(rawHighlight).success) {
        return { status: "invalid", reason: "The highlighted target parameter is invalid." };
    }

    if (rawGroup && !safeSlugSchema.safeParse(rawGroup).success) {
        return { status: "invalid", reason: "The group parameter is invalid." };
    }

    const utmSource = pickFirst(searchParams.utm_source)?.trim();
    const utmMedium = pickFirst(searchParams.utm_medium)?.trim();
    const utmCampaign = pickFirst(searchParams.utm_campaign)?.trim();

    return {
        status: "valid",
        section: sectionCheck.data,
        highlight: rawHighlight || undefined,
        group: rawGroup || undefined,
        note: rawNote ? rawNote.slice(0, 200) : undefined,
        utm: {
            source: utmSource && utmValueSchema.safeParse(utmSource).success ? utmSource : undefined,
            medium: utmMedium && utmValueSchema.safeParse(utmMedium).success ? utmMedium : undefined,
            campaign: utmCampaign && utmValueSchema.safeParse(utmCampaign).success ? utmCampaign : undefined,
        },
        expiresAt: rawExpires ? new Date(rawExpires).toISOString() : undefined,
    };
}