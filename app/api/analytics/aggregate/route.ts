import { NextResponse } from "next/server";

import {
    FinalizedAnalyticsDayError,
    PurgedAnalyticsDataError,
    recomputeDailyAnalyticsForDate,
} from "@/lib/analytics";
import { parseUtcDate, utcDayShift } from "@/lib/analyticsUtils";

export async function POST(req: Request) {
    const cronSecret = process.env.ANALYTICS_CRON_SECRET;

    if (!cronSecret) {
        return NextResponse.json(
            { error: "ANALYTICS_CRON_SECRET is not configured" },
            { status: 500 }
        );
    }

    const receivedSecret = req.headers.get("x-analytics-secret");
    if (!receivedSecret || receivedSecret !== cronSecret) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const rawDaysBack = body.daysBack;
    const daysBackInput =
        typeof rawDaysBack === "number" && Number.isFinite(rawDaysBack)
            ? rawDaysBack
            : 1;
    const daysBack = Math.max(1, Math.min(30, Math.floor(daysBackInput)));

    const mode = body.mode === "repair" ? "repair" : "safe";
    if (body.mode !== undefined && body.mode !== "safe" && body.mode !== "repair") {
        return NextResponse.json(
            { error: "mode must be 'safe' or 'repair'" },
            { status: 400 }
        );
    }

    const workspaceId =
        typeof body.workspaceId === "string" && body.workspaceId.trim()
            ? body.workspaceId.trim()
            : undefined;
    const skipFinalized = Boolean(body.skipFinalized);

    let dateBase = utcDayShift(new Date(), -1);
    if (typeof body.date === "string") {
        const parsed = parseUtcDate(body.date);
        if (!parsed) {
            return NextResponse.json(
                { error: "date must be in YYYY-MM-DD format" },
                { status: 400 }
            );
        }
        dateBase = parsed;
    }

    const output: Array<{
        date: string;
        rows: number;
        workspacesRecomputed: number;
        skippedFinalized: Array<{ workspaceId: string; date: string; status: string }>;
    }> = [];

    try {
        for (let i = 0; i < daysBack; i += 1) {
            const date = utcDayShift(dateBase, -i);
            const result = await recomputeDailyAnalyticsForDate(date, {
                workspaceId,
                mode,
                skipFinalized,
            });
            output.push({
                date: date.toISOString().slice(0, 10),
                rows: result.rows,
                workspacesRecomputed: result.workspacesRecomputed,
                skippedFinalized: result.skippedFinalized,
            });
        }
    } catch (error) {
        if (error instanceof PurgedAnalyticsDataError || error instanceof FinalizedAnalyticsDayError) {
            return NextResponse.json(
                {
                    error: error.message,
                    code: error.code,
                    workspaceId: error.workspaceId,
                    date: error.date,
                },
                { status: 409 }
            );
        }
        throw error;
    }

    return NextResponse.json({
        success: true,
        recomputedDays: output.length,
        dates: output,
    });
}
