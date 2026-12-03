import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { FinalizedAnalyticsDayError, PurgedAnalyticsDataError } from "@/lib/analyticsRetention";

let mockRecomputeBehavior: "ok" | "finalized" | "purged" = "ok";

mock.module("@/lib/analytics", {
  namedExports: {
    FinalizedAnalyticsDayError,
    PurgedAnalyticsDataError,
    recomputeDailyAnalyticsForDate: async () => {
      if (mockRecomputeBehavior === "finalized") {
        throw new FinalizedAnalyticsDayError("ws-1", "2026-05-01", "FINALIZED");
      }
      if (mockRecomputeBehavior === "purged") {
        throw new PurgedAnalyticsDataError("ws-1", "2026-05-01", 120);
      }
      return { rows: 3, workspacesRecomputed: 1, skippedFinalized: [] };
    },
  },
});

test("POST /api/analytics/aggregate returns 409 when recomputing finalized or purged days", async () => {
  const { POST } = await import("@/app/api/analytics/aggregate/route");
  const prevSecret = process.env.ANALYTICS_CRON_SECRET;
  process.env.ANALYTICS_CRON_SECRET = "test-secret";

  try {
    mockRecomputeBehavior = "finalized";
    const res1 = await POST(
      new Request("http://localhost/api/analytics/aggregate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-analytics-secret": "test-secret",
        },
        body: JSON.stringify({ date: "2026-05-01" }),
      }),
    );
    assert.strictEqual(res1.status, 409);
    const body1 = (await res1.json()) as { code: string };
    assert.strictEqual(body1.code, "ANALYTICS_DAY_FINALIZED");

    mockRecomputeBehavior = "purged";
    const res2 = await POST(
      new Request("http://localhost/api/analytics/aggregate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-analytics-secret": "test-secret",
        },
        body: JSON.stringify({ date: "2026-05-01", mode: "repair" }),
      }),
    );
    assert.strictEqual(res2.status, 409);
    const body2 = (await res2.json()) as { code: string };
    assert.strictEqual(body2.code, "ANALYTICS_RAW_DATA_PURGED");

    mockRecomputeBehavior = "ok";
    const res3 = await POST(
      new Request("http://localhost/api/analytics/aggregate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-analytics-secret": "test-secret",
        },
        body: JSON.stringify({ date: "2026-05-01", skipFinalized: true }),
      }),
    );
    assert.strictEqual(res3.status, 200);
  } finally {
    if (prevSecret === undefined) delete process.env.ANALYTICS_CRON_SECRET;
    else process.env.ANALYTICS_CRON_SECRET = prevSecret;
  }
});
