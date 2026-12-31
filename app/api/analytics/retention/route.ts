import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { getPreferredWorkspaceId } from "@/lib/preferredWorkspace";
import {
  MAX_LATE_WINDOW_HOURS,
  MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
  resolveWorkspaceRetentionPolicy,
  runAnalyticsRetentionMaintenance,
  upsertWorkspaceRetentionPolicy,
} from "@/lib/analyticsRetention";

const updateRetentionPolicySchema = z
  .object({
    enabled: z.boolean(),
    rawRetentionDays: z
      .number()
      .int()
      .min(MIN_RETENTION_DAYS)
      .max(MAX_RETENTION_DAYS)
      .nullable(),
    lateEventWindowHours: z
      .number()
      .int()
      .min(0)
      .max(MAX_LATE_WINDOW_HOURS)
      .optional(),
  })
  .refine((data) => !data.enabled || data.rawRetentionDays !== null, {
    message: "rawRetentionDays is required when retention is enabled",
    path: ["rawRetentionDays"],
  });

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await resolveActiveWorkspace(session.user.id, getPreferredWorkspaceId(request));
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const includeDryRun = request.nextUrl.searchParams.get("dryRun") === "true";

  const [policy, dayStates] = await Promise.all([
    resolveWorkspaceRetentionPolicy(prisma, workspace.id),
    prisma.analyticsDayState.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { date: "desc" },
      take: 60,
      select: {
        date: true,
        status: true,
        expectedTotalClicks: true,
        expectedUniqueClicks: true,
        expectedBotClicks: true,
        rawEventCount: true,
        deletedRawCount: true,
        finalizedAt: true,
        purgedAt: true,
      },
    }),
  ]);

  const dryRun = includeDryRun
    ? await runAnalyticsRetentionMaintenance(
        { workspaceId: workspace.id, dryRun: true },
        prisma,
      )
    : null;

  return NextResponse.json({
    policy,
    dayStates,
    ...(dryRun ? { dryRun } : {}),
  });
}

export async function PUT(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await resolveActiveWorkspace(session.user.id, getPreferredWorkspaceId(request));
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  if (workspace.role !== "OWNER") {
    return NextResponse.json(
      { error: "Only workspace owners can update retention policies" },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateRetentionPolicySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid retention policy" },
      { status: 400 },
    );
  }

  await upsertWorkspaceRetentionPolicy(prisma, workspace.id, parsed.data);
  const effectivePolicy = await resolveWorkspaceRetentionPolicy(prisma, workspace.id);

  return NextResponse.json({ policy: effectivePolicy });
}
