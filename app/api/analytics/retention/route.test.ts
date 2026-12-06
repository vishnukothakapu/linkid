import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextRequest } from "next/server";

let currentSession: { user: { id: string } } | null = { user: { id: "user-1" } };
let currentWorkspace: { id: string; role: "OWNER" | "EDITOR" } | null = {
  id: "ws-1",
  role: "OWNER",
};
let storedPolicy: {
  enabled: boolean;
  rawRetentionDays: number | null;
  lateEventWindowHours: number;
} | null = null;

mock.module("next-auth", {
  namedExports: {
    getServerSession: async () => currentSession,
  },
});

mock.module("@/lib/auth", {
  namedExports: { authOptions: {} },
});

mock.module("@/lib/workspace", {
  namedExports: {
    resolveActiveWorkspace: async () => currentWorkspace,
  },
});

mock.module("@/lib/prisma", {
  defaultExport: {
    analyticsRetentionPolicy: {
      findUnique: async () => storedPolicy,
      upsert: async ({ update }: { update: typeof storedPolicy }) => {
        storedPolicy = update;
        return storedPolicy;
      },
    },
    analyticsDayState: {
      findMany: async () => [],
    },
  },
  namedExports: {},
});

test("GET /api/analytics/retention returns 401 when unauthenticated", async () => {
  const { GET } = await import("@/app/api/analytics/retention/route");
  currentSession = null;
  const res = await GET(new NextRequest("http://localhost/api/analytics/retention"));
  assert.strictEqual(res.status, 401);
});

test("PUT /api/analytics/retention enforces OWNER role and validates policy", async () => {
  const { PUT } = await import("@/app/api/analytics/retention/route");
  currentSession = { user: { id: "user-1" } };
  currentWorkspace = { id: "ws-1", role: "EDITOR" };

  const forbidden = await PUT(
    new NextRequest("http://localhost/api/analytics/retention", {
      method: "PUT",
      body: JSON.stringify({ enabled: true, rawRetentionDays: 30 }),
    }),
  );
  assert.strictEqual(forbidden.status, 403);

  currentWorkspace = { id: "ws-1", role: "OWNER" };

  const badReq = await PUT(
    new NextRequest("http://localhost/api/analytics/retention", {
      method: "PUT",
      body: JSON.stringify({ enabled: true, rawRetentionDays: null }),
    }),
  );
  assert.strictEqual(badReq.status, 400);

  const okRes = await PUT(
    new NextRequest("http://localhost/api/analytics/retention", {
      method: "PUT",
      body: JSON.stringify({
        enabled: true,
        rawRetentionDays: 45,
        lateEventWindowHours: 36,
      }),
    }),
  );
  assert.strictEqual(okRes.status, 200);
  const body = (await okRes.json()) as {
    policy: { enabled: boolean; rawRetentionDays: number; lateEventWindowHours: number };
  };
  assert.strictEqual(body.policy.enabled, true);
  assert.strictEqual(body.policy.rawRetentionDays, 45);
  assert.strictEqual(body.policy.lateEventWindowHours, 36);
});
