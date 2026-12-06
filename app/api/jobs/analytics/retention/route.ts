import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  runAnalyticsRetentionMaintenance,
  type RetentionMaintenanceOptions,
} from "@/lib/analyticsRetention";

function isAuthorized(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  const cronSecret = process.env.CRON_SECRET;
  const analyticsSecret = process.env.ANALYTICS_CRON_SECRET;

  if (!cronSecret && !analyticsSecret) {
    return {
      ok: false,
      status: 500,
      error: "CRON_SECRET or ANALYTICS_CRON_SECRET is not configured",
    };
  }

  const authHeader = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-analytics-secret");

  if (
    (cronSecret && authHeader === `Bearer ${cronSecret}`) ||
    (analyticsSecret && headerSecret === analyticsSecret)
  ) {
    return { ok: true };
  }

  return { ok: false, status: 401, error: "Unauthorized" };
}

async function handleMaintenance(req: Request) {
  const auth = isAuthorized(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    const rawText = await req.text();
    if (rawText.trim()) {
      try {
        body = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
    }
  } else {
    const url = new URL(req.url);
    body = {
      dryRun: url.searchParams.get("dryRun") === "true",
      workspaceId: url.searchParams.get("workspaceId") ?? undefined,
    };
  }

  const options: RetentionMaintenanceOptions = {
    dryRun: Boolean(body.dryRun),
    workspaceId:
      typeof body.workspaceId === "string" && body.workspaceId.trim()
        ? body.workspaceId.trim()
        : undefined,
    batchSize: typeof body.batchSize === "number" ? body.batchSize : undefined,
    maxBatchesPerRun:
      typeof body.maxBatchesPerRun === "number" ? body.maxBatchesPerRun : undefined,
    maxDaysPerRun:
      typeof body.maxDaysPerRun === "number" ? body.maxDaysPerRun : undefined,
  };

  const report = await runAnalyticsRetentionMaintenance(options, prisma);
  return NextResponse.json({ success: true, report });
}

export async function POST(req: Request) {
  return handleMaintenance(req);
}

export async function GET(req: Request) {
  return handleMaintenance(req);
}
