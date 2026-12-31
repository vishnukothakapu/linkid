import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextRequest } from "next/server";

let preferred: string | null | undefined;
let queried: string | undefined;

mock.module("next-auth", {
    namedExports: { getServerSession: async () => ({ user: { id: "user-1" } }) },
});
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/workspace", {
    namedExports: {
        resolveActiveWorkspace: async (_userId: string, id?: string) => {
            preferred = id;
            return { id: id ?? "ws-first" };
        },
    },
});
mock.module("@/lib/analytics", {
    namedExports: {
        parseRangeDays: () => ({ days: 7 }),
        getUserAnalyticsSummary: async ({ workspaceId }: { workspaceId: string }) => {
            queried = workspaceId;
            return {};
        },
    },
});

const cases: [string, Record<string, string>, string | undefined][] = [
    ["header", { "x-workspace-id": "ws-b" }, "ws-b"],
    ["cookie", { cookie: "activeWorkspaceId=ws-b" }, "ws-b"],
    ["legacy cookie", { cookie: "workspaceId=ws-b" }, "ws-b"],
    ["header over cookie", { "x-workspace-id": "ws-b", cookie: "activeWorkspaceId=ws-a" }, "ws-b"],
    ["nothing selected", {}, undefined],
];

for (const [name, headers, expected] of cases) {
    test(`summary uses the selected workspace: ${name}`, async () => {
        const { GET } = await import("@/app/api/analytics/summary/route");
        const res = await GET(new NextRequest("http://localhost/api/analytics/summary?days=7", { headers }));
        assert.strictEqual(res.status, 200);
        assert.strictEqual(preferred, expected);
        assert.strictEqual(queried, expected ?? "ws-first");
    });
}
