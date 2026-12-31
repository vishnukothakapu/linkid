import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";
import {
  PROFILE_DEEP_LINK_SECTIONS,
  buildProfileDeepLink,
} from "@/lib/profileDeepLink";

const MAX_DEEP_LINKS_PER_WORKSPACE = 25;

const createDeepLinkSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(80, "Label is too long"),
  section: z.enum(PROFILE_DEEP_LINK_SECTIONS),
  highlight: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional()
    .or(z.literal("")),
  group: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional()
    .or(z.literal("")),
  note: z.string().trim().max(200).optional().or(z.literal("")),
  utmSource: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional()
    .or(z.literal("")),
  utmMedium: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional()
    .or(z.literal("")),
  utmCampaign: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .optional()
    .or(z.literal("")),
  expiresAt: z.string().datetime().optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const preferredWorkspaceId = req.headers.get("x-workspace-id") ?? undefined;
  const workspace = await resolveActiveWorkspace(session.user.id, preferredWorkspaceId);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const deepLinks = await prisma.profileDeepLink.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ deepLinks });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allowed = await checkRateLimit(`deeplink-mutate:${session.user.id}`, 30, 60_000);
  if (!allowed) {
    return rateLimitResponse(30, 60_000, {
      error: "Too many requests. Please slow down.",
    });
  }

  const preferredWorkspaceId = req.headers.get("x-workspace-id") ?? undefined;
  const workspace = await resolveActiveWorkspace(session.user.id, preferredWorkspaceId);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createDeepLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid deep link input" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const clean = (value?: string) => (value && value.length > 0 ? value : undefined);

  let deepLink;
  try {
    deepLink = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspace.id} FOR UPDATE`;

      const count = await tx.profileDeepLink.count({
        where: { workspaceId: workspace.id },
      });
      if (count >= MAX_DEEP_LINKS_PER_WORKSPACE) {
        throw Object.assign(new Error("DEEP_LINK_LIMIT_REACHED"), {
          code: "DEEP_LINK_LIMIT_REACHED",
        });
      }

      return tx.profileDeepLink.create({
        data: {
          workspaceId: workspace.id,
          label: data.label,
          section: data.section,
          highlight: clean(data.highlight) ?? null,
          group: clean(data.group) ?? null,
          note: clean(data.note) ?? null,
          utmSource: clean(data.utmSource) ?? null,
          utmMedium: clean(data.utmMedium) ?? null,
          utmCampaign: clean(data.utmCampaign) ?? null,
          expiresAt: clean(data.expiresAt) ? new Date(data.expiresAt!) : null,
        },
      });
    });
  } catch (err: unknown) {
    const error = err as { code?: string };
    if (error?.code === "DEEP_LINK_LIMIT_REACHED") {
      return NextResponse.json(
        { error: `You can save up to ${MAX_DEEP_LINKS_PER_WORKSPACE} deep links per workspace.` },
        { status: 400 }
      );
    }
    throw err;
  }

  const canonicalBaseUrl =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    req.nextUrl.origin;

  const url = workspace.username
    ? buildProfileDeepLink({
        username: workspace.username,
        baseUrl: canonicalBaseUrl,
        section: data.section,
        highlight: clean(data.highlight),
        group: clean(data.group),
        note: clean(data.note),
        utmSource: clean(data.utmSource),
        utmMedium: clean(data.utmMedium),
        utmCampaign: clean(data.utmCampaign),
        expiresAt: clean(data.expiresAt),
      })
    : null;

  return NextResponse.json({ deepLink, url }, { status: 201 });
}
