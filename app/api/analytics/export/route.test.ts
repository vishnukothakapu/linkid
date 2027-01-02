import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextRequest } from "next/server";
import { getRangeStartDate } from "@/lib/analyticsUtils";

type ClickRow = {
    id: string;
    workspaceId: string;
    createdAt: Date;
    referrer: string | null;
    country: string | null;
    deviceType: string | null;
    userAgent: string | null;
    link: { label: string; url: string } | null;
};

let currentSession: { user: { id: string } } | null = { user: { id: "user-1" } };
let currentWorkspace: { id: string; name: string | null; username: string | null } | null = {
    id: "ws-1",
    name: "Test Workspace",
    username: "testuser",
};
let storedClicks: ClickRow[] = [];
let purgedDays = 0;
let findManyCalls: Array<Record<string, unknown>> = [];
let countCalls: Array<Record<string, unknown>> = [];

mock.module("next-auth/next", {
    namedExports: {
        getServerSession: async () => currentSession,
    },
});

mock.module("@/lib/auth", {
    namedExports: { authOptions: {} },
});

mock.module("@/lib/workspace", {
    namedExports: {
        resolveActiveWorkspace: async (_userId: string, id?: string) =>
            id && currentWorkspace ? { ...currentWorkspace, id } : currentWorkspace,
    },
});

mock.module("@react-pdf/renderer", {
    namedExports: {
        renderToBuffer: async () => Buffer.from("pdf"),
        Font: { register: () => {}, clear: () => {}, load: async () => {} },
    },
});

mock.module("@/lib/generateAnalyticsPDF", {
    namedExports: {
        generateAnalyticsPDF: () => null,
    },
});

mock.module("@/lib/prisma", {
    defaultExport: {
        clickEvent: {
            findMany: async (args: {
                where: { workspaceId: string; createdAt?: { gte: Date } };
                take?: number;
                skip?: number;
                cursor?: { id: string };
            }) => {
                findManyCalls.push(args);
                const gte = args.where.createdAt?.gte;
                let rows = storedClicks
                    .filter((c) => c.workspaceId === args.where.workspaceId)
                    .filter((c) => (gte ? c.createdAt >= gte : true))
                    .sort((a, b) => a.id.localeCompare(b.id));

                if (args.cursor?.id) {
                    const idx = rows.findIndex((r) => r.id === args.cursor?.id);
                    rows = idx === -1 ? [] : rows.slice(idx + (args.skip ?? 0));
                }

                return typeof args.take === "number" ? rows.slice(0, args.take) : rows;
            },
        },
        analyticsDayState: {
            count: async (args: { where: Record<string, unknown> }) => {
                countCalls.push(args);
                return purgedDays;
            },
        },
    },
    namedExports: {},
});

function resetState() {
    currentSession = { user: { id: "user-1" } };
    currentWorkspace = { id: "ws-1", name: "Test Workspace", username: "testuser" };
    storedClicks = [];
    purgedDays = 0;
    findManyCalls = [];
    countCalls = [];
}

test("CSV export filters click events by days=7 and excludes older rows", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    const now = new Date();
    const start7 = getRangeStartDate(7, now)!;
    const justInside = new Date(start7.getTime());
    const justOutside = new Date(start7.getTime() - 1000);

    storedClicks = [
        {
            id: "c-1",
            workspaceId: "ws-1",
            createdAt: justOutside,
            referrer: "https://old.example",
            country: "US",
            deviceType: "desktop",
            userAgent: "Mozilla/5.0",
            link: { label: "Old Link", url: "https://example.com/old" },
        },
        {
            id: "c-2",
            workspaceId: "ws-1",
            createdAt: justInside,
            referrer: "https://new.example",
            country: "IN",
            deviceType: "mobile",
            userAgent: "Mozilla/5.0",
            link: { label: "Recent Link", url: "https://example.com/new" },
        },
        {
            id: "c-3",
            workspaceId: "ws-other",
            createdAt: now,
            referrer: null,
            country: "GB",
            deviceType: "desktop",
            userAgent: "Mozilla/5.0",
            link: { label: "Other Workspace", url: "https://example.com/other" },
        },
    ];

    const res = await GET(new NextRequest("http://localhost/api/analytics/export?format=csv&days=7"));
    assert.strictEqual(res.status, 200);
    const body = await res.text();
    const lines = body.trim().split("\r\n");

    assert.strictEqual(lines[0], "Timestamp,Link Label,URL,Referrer,Country,Device Type,User Agent");
    assert.strictEqual(lines.length, 2);
    assert.match(lines[1], /Recent Link/);
    assert.doesNotMatch(body, /Old Link/);
    assert.doesNotMatch(body, /Other Workspace/);
});

test("CSV export supports days=all without a lower date bound", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    storedClicks = [
        {
            id: "c-old",
            workspaceId: "ws-1",
            createdAt: new Date("2025-01-01T00:00:00.000Z"),
            referrer: null,
            country: "US",
            deviceType: "desktop",
            userAgent: "Mozilla/5.0",
            link: { label: "Archive Link", url: "https://example.com/archive" },
        },
    ];

    const res = await GET(new NextRequest("http://localhost/api/analytics/export?format=csv&days=all"));
    assert.strictEqual(res.status, 200);
    const body = await res.text();
    assert.match(body, /Archive Link/);
    assert.strictEqual((findManyCalls[0]?.where as { createdAt?: unknown }).createdAt, undefined);
    assert.strictEqual((countCalls[0]?.where as { date?: unknown }).date, undefined);
});

test("CSV export returns header only when no clicks match the date range", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    storedClicks = [
        {
            id: "c-old",
            workspaceId: "ws-1",
            createdAt: new Date("2025-01-01T00:00:00.000Z"),
            referrer: null,
            country: "US",
            deviceType: "desktop",
            userAgent: "Mozilla/5.0",
            link: { label: "Archive Link", url: "https://example.com/archive" },
        },
    ];

    const res = await GET(new NextRequest("http://localhost/api/analytics/export?format=csv&days=7"));
    assert.strictEqual(res.status, 200);
    const body = await res.text();
    assert.strictEqual(body, "Timestamp,Link Label,URL,Referrer,Country,Device Type,User Agent\r\n");
});

test("CSV export rejects invalid days parameter with 400", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    for (const bad of ["0", "366", "abc", "-5"]) {
        const res = await GET(
            new NextRequest(`http://localhost/api/analytics/export?format=csv&days=${bad}`),
        );
        assert.strictEqual(res.status, 400, bad);
        const data = await res.json();
        assert.strictEqual(data.error, "days must be between 1 and 365, or 'all'");
    }
});

test("CSV export preserves batched cursor pagination across >1000 rows within date range", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    const now = new Date();
    storedClicks = Array.from({ length: 1005 }, (_, i) => ({
        id: `c-${String(i).padStart(4, "0")}`,
        workspaceId: "ws-1",
        createdAt: now,
        referrer: null,
        country: "US",
        deviceType: "desktop",
        userAgent: "Mozilla/5.0",
        link: { label: `Link ${i}`, url: `https://example.com/${i}` },
    }));

    const res = await GET(new NextRequest("http://localhost/api/analytics/export?format=csv&days=30"));
    assert.strictEqual(res.status, 200);
    const body = await res.text();
    const lines = body.trim().split("\r\n");
    assert.strictEqual(lines.length, 1006); // 1 header + 1005 rows
    assert.strictEqual(findManyCalls.length, 2);
});

test("export reads the selected workspace from the header", async () => {
    resetState();
    const { GET } = await import("@/app/api/analytics/export/route");

    const res = await GET(
        new NextRequest("http://localhost/api/analytics/export?format=csv&days=all", {
            headers: { "x-workspace-id": "ws-b" },
        }),
    );
    await res.text();
    assert.strictEqual((findManyCalls[0]?.where as { workspaceId: string }).workspaceId, "ws-b");
});
