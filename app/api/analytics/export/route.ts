import { type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { renderPdfToBuffer } from "@/lib/pdfFonts";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { getUserAnalyticsSummary, parseRangeDays } from "@/lib/analytics";
import { getRangeStartDate } from "@/lib/analyticsUtils";
import { generateAnalyticsPDF } from "@/lib/generateAnalyticsPDF";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { getPreferredWorkspaceId } from "@/lib/preferredWorkspace";

// Click history is exported in bounded batches instead of a single
// unbounded findMany. A link with tens of thousands of clicks would
// otherwise force the whole table into memory and onto the wire in one
// shot. Cursor pagination on `id` keeps each query and each emitted chunk
// small regardless of how large the underlying click history has grown.
const EXPORT_BATCH_SIZE = 1000;

type ExportClick = Prisma.ClickEventGetPayload<{ include: { link: true } }>;

function escapeCSV(value: string | null | undefined): string {
    if (value == null) return "";
    const str = String(value);
    if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function clickToCSVRow(c: ExportClick): string {
    return [
        escapeCSV(c.createdAt.toISOString()),
        escapeCSV(c.link?.label ?? ""),
        escapeCSV(c.link?.url ?? ""),
        escapeCSV(c.referrer),
        escapeCSV(c.country),
        escapeCSV(c.deviceType),
        escapeCSV(c.userAgent),
    ].join(",");
}

async function* iterateClicksInBatches(
    workspaceId: string,
    start: Date | null,
): AsyncGenerator<ExportClick[]> {
    let cursor: string | undefined;

    while (true) {
        const batch: ExportClick[] = await prisma.clickEvent.findMany({
            where: {
                workspaceId,
                ...(start !== null && { createdAt: { gte: start } }),
            },
            orderBy: { id: "asc" },
            take: EXPORT_BATCH_SIZE,
            ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
            include: { link: true },
        });

        if (batch.length === 0) return;

        yield batch;

        if (batch.length < EXPORT_BATCH_SIZE) return;
        cursor = batch[batch.length - 1].id;
    }
}

export async function GET(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return new NextResponse("Unauthorized", { status: 401 });
    }

    const workspace = await resolveActiveWorkspace(session.user.id, getPreferredWorkspaceId(req));
    if (!workspace) {
        return new NextResponse("Workspace not found", { status: 404 });
    }

    const workspaceId = workspace.id;
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") ?? "csv";

    if (format === "csv") {
        const range = parseRangeDays(searchParams.get("days"));
        if ("error" in range) {
            return NextResponse.json({ error: range.error }, { status: 400 });
        }

        const start = getRangeStartDate(range.days);
        const purgedDaysCount = await prisma.analyticsDayState.count({
            where: {
                workspaceId,
                status: "PURGED",
                ...(start !== null && { date: { gte: start } }),
            },
        });
        const encoder = new TextEncoder();
        const header = "Timestamp,Link Label,URL,Referrer,Country,Device Type,User Agent\r\n";

        const stream = new ReadableStream<Uint8Array>({
            async start(controller) {
                controller.enqueue(encoder.encode(header));

                let isFirstRow = true;
                try {
                    for await (const batch of iterateClicksInBatches(workspaceId, start)) {
                        const rows = batch.map(clickToCSVRow);
                        const chunk = (isFirstRow ? "" : "\r\n") + rows.join("\r\n");
                        controller.enqueue(encoder.encode(chunk));
                        isFirstRow = false;
                    }
                    controller.close();
                } catch (error) {
                    controller.error(error);
                }
            },
        });

        return new NextResponse(stream, {
            status: 200,
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": `attachment; filename="analytics-export.csv"`,
                "X-Analytics-Raw-Purged-Days": String(purgedDaysCount),
            },
        });
    }

    // Structured aggregate exports: total/unique/bot clicks plus a per-link
    // breakdown, reusing the same source of truth as the dashboard summary.
    if (format === "json" || format === "pdf") {
        const range = parseRangeDays(searchParams.get("days"));
        if ("error" in range) {
            return NextResponse.json({ error: range.error }, { status: 400 });
        }

        const summary = await getUserAnalyticsSummary({ workspaceId, days: range.days });

        if (format === "json") {
            return NextResponse.json(
                { summary },
                {
                    headers: {
                        "Content-Disposition": `attachment; filename="analytics-export.json"`,
                    },
                }
            );
        }

        // format === "pdf"
        const displayName = workspace.name ?? workspace.username ?? "";
        const generatedDate = new Date().toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
        });

        const buffer = await renderPdfToBuffer(
            generateAnalyticsPDF({ summary, displayName, generatedDate })
        );

        return new Response(new Uint8Array(buffer), {
            status: 200,
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="analytics-export.pdf"`,
                "Cache-Control": "private, no-store, max-age=0",
                Pragma: "no-cache",
            },
        });
    }

    // Raw per-click export: cursor-paginated so a single request can't be used
    // to pull an unbounded number of rows into memory. Kept as an explicit
    // `format=raw` option for programmatic consumers that need event-level data.
    if (format === "raw") {
        const limitParam = searchParams.get("limit");
        const cursorParam = searchParams.get("cursor");

        const limit = Math.max(1, Math.min(2000, limitParam ? Number.parseInt(limitParam, 10) || 500 : 500));

        const [clicks, purgedDaysCount] = await Promise.all([
            prisma.clickEvent.findMany({
                where: { workspaceId },
                orderBy: { id: "asc" },
                take: limit + 1,
                ...(cursorParam ? { skip: 1, cursor: { id: cursorParam } } : {}),
                include: { link: true },
            }),
            prisma.analyticsDayState.count({
                where: { workspaceId, status: "PURGED" },
            }),
        ]);

        const hasMore = clicks.length > limit;
        const page = hasMore ? clicks.slice(0, limit) : clicks;
        const nextCursor = hasMore ? page[page.length - 1].id : null;

        return NextResponse.json({
            clicks: page,
            nextCursor,
            purgedDaysCount,
        });
    }

    return NextResponse.json(
        { error: "Unsupported format. Use one of: csv, json, pdf, raw." },
        { status: 400 }
    );
}
