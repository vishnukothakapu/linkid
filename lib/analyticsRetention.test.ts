import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  getCorrectionDeadline,
  getGlobalDefaultRetentionPolicy,
  getRetentionCutoffStart,
  isDayEligibleForRetention,
  resolvePolicyFromRecord,
  validateRetentionPolicyInput,
} from "@/lib/analyticsRetention";
import { parseRetentionCliArgs } from "@/scripts/analytics-retention";

test("validateRetentionPolicyInput rejects invalid retention and late window bounds", () => {
  assert.throws(() =>
    validateRetentionPolicyInput({
      enabled: true,
      rawRetentionDays: null,
    }),
  );
  assert.throws(() =>
    validateRetentionPolicyInput({
      enabled: true,
      rawRetentionDays: 0,
    }),
  );
  assert.throws(() =>
    validateRetentionPolicyInput({
      enabled: true,
      rawRetentionDays: 3651,
    }),
  );
  assert.throws(() =>
    validateRetentionPolicyInput({
      enabled: true,
      rawRetentionDays: 30,
      lateEventWindowHours: -1,
    }),
  );

  assert.deepStrictEqual(
    validateRetentionPolicyInput({
      enabled: true,
      rawRetentionDays: 30,
      lateEventWindowHours: 48,
    }),
    {
      enabled: true,
      rawRetentionDays: 30,
      lateEventWindowHours: 48,
    },
  );
});

test("getGlobalDefaultRetentionPolicy defaults to disabled when env is unset", () => {
  const prevDays = process.env.ANALYTICS_RAW_RETENTION_DAYS;
  const prevWindow = process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS;
  try {
    delete process.env.ANALYTICS_RAW_RETENTION_DAYS;
    delete process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS;
    assert.deepStrictEqual(getGlobalDefaultRetentionPolicy(), {
      enabled: false,
      rawRetentionDays: null,
      lateEventWindowHours: 24,
      source: "default",
    });

    process.env.ANALYTICS_RAW_RETENTION_DAYS = "90";
    process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS = "48";
    assert.deepStrictEqual(getGlobalDefaultRetentionPolicy(), {
      enabled: true,
      rawRetentionDays: 90,
      lateEventWindowHours: 48,
      source: "env",
    });
  } finally {
    if (prevDays === undefined) delete process.env.ANALYTICS_RAW_RETENTION_DAYS;
    else process.env.ANALYTICS_RAW_RETENTION_DAYS = prevDays;
    if (prevWindow === undefined) delete process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS;
    else process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS = prevWindow;
  }
});

test("resolvePolicyFromRecord lets explicit workspace opt-out override non-forced defaults", () => {
  const resolved = resolvePolicyFromRecord(
    { enabled: false, rawRetentionDays: 30, lateEventWindowHours: 24 },
    { enabled: true, rawRetentionDays: 7 },
  );
  assert.deepStrictEqual(resolved, {
    enabled: false,
    rawRetentionDays: 30,
    lateEventWindowHours: 24,
    source: "workspace",
  });
});

test("UTC cutoff and late-event correction window protect exact midnight boundaries", () => {
  const now = new Date("2026-06-15T00:00:00.000Z");
  assert.strictEqual(
    getRetentionCutoffStart(now, 30).toISOString(),
    "2026-05-16T00:00:00.000Z",
  );

  // Day 2026-05-16 is at the cutoff boundary -> NOT eligible.
  assert.strictEqual(
    isDayEligibleForRetention({
      dayStart: new Date("2026-05-16T00:00:00.000Z"),
      now,
      rawRetentionDays: 30,
      lateEventWindowHours: 24,
    }),
    false,
  );

  // Day 2026-05-15 is strictly before cutoff and past 24h window -> eligible.
  assert.strictEqual(
    isDayEligibleForRetention({
      dayStart: new Date("2026-05-15T00:00:00.000Z"),
      now,
      rawRetentionDays: 30,
      lateEventWindowHours: 24,
    }),
    true,
  );

  // Day 2026-06-13 with rawRetentionDays=1 and 48h correction window:
  // endExclusive = 2026-06-14T00:00Z, correctionDeadline = 2026-06-16T00:00Z > now -> protected.
  const day = new Date("2026-06-13T00:00:00.000Z");
  assert.strictEqual(
    getCorrectionDeadline(day, 48).toISOString(),
    "2026-06-16T00:00:00.000Z",
  );
  assert.strictEqual(
    isDayEligibleForRetention({
      dayStart: day,
      now,
      rawRetentionDays: 1,
      lateEventWindowHours: 48,
    }),
    false,
  );
});

test("parseRetentionCliArgs parses dry-run, bounded parameters, and policy fallback", () => {
  const parsed = parseRetentionCliArgs([
    "--dry-run",
    "--workspace",
    "ws-1",
    "--retention-days",
    "30",
    "--late-window-hours",
    "48",
    "--batch-size",
    "250",
    "--max-batches",
    "10",
    "--max-days",
    "5",
    "--now",
    "2026-06-15T00:00:00.000Z",
    "--json",
  ]);
  assert.strictEqual(parsed.json, true);
  assert.strictEqual(parsed.help, false);
  assert.strictEqual(parsed.options.dryRun, true);
  assert.strictEqual(parsed.options.workspaceId, "ws-1");
  assert.strictEqual(parsed.options.batchSize, 250);
  assert.strictEqual(parsed.options.maxBatchesPerRun, 10);
  assert.strictEqual(parsed.options.maxDaysPerRun, 5);
  assert.deepStrictEqual(parsed.options.policyOverride, {
    enabled: true,
    rawRetentionDays: 30,
    lateEventWindowHours: 48,
  });
  assert.strictEqual(parsed.options.now?.toISOString(), "2026-06-15T00:00:00.000Z");
});

test("recomputeDailyAnalyticsForDate refuses finalized/purged ranges and buildAnalyticsRetentionMetadata reports expiry", async () => {
  let dayStatus: "OPEN" | "FINALIZED" | "PURGED" = "FINALIZED";
  let deletedRawCount = 0;

  const fakeTx = {
    $queryRaw: async () => [{ locked: 1 }],
    analyticsDayState: {
      findUnique: async () => ({
        id: "state-1",
        workspaceId: "ws-1",
        date: new Date("2026-05-01T00:00:00.000Z"),
        status: dayStatus,
        expectedTotalClicks: 50,
        expectedUniqueClicks: 40,
        expectedBotClicks: 5,
        rawEventCount: 55,
        deletedRawCount,
      }),
      update: async () => ({}),
    },
    clickEvent: {
      findMany: async () => [],
    },
    dailyLinkAnalytics: {
      deleteMany: async () => ({ count: 0 }),
      upsert: async () => ({}),
      aggregate: async () => ({
        _sum: { totalClicks: 0, uniqueClicks: 0, botClicks: 0 },
      }),
    },
  };

  const fakePrisma = {
    analyticsDayState: {
      findMany: async () => [
        {
          id: "state-1",
          workspaceId: "ws-1",
          date: new Date("2026-05-01T00:00:00.000Z"),
          status: dayStatus,
          expectedTotalClicks: 50,
          expectedUniqueClicks: 40,
          expectedBotClicks: 5,
          rawEventCount: 55,
          deletedRawCount,
        },
      ],
    },
    clickEvent: { findMany: async () => [] },
    dailyLinkAnalytics: { findMany: async () => [] },
    $transaction: async (fn: (tx: typeof fakeTx) => Promise<unknown>) => fn(fakeTx),
  };

  mock.module("@/lib/prisma", {
    defaultExport: fakePrisma,
    namedExports: { prisma: fakePrisma },
  });

  const analytics = await import("@/lib/analytics");

  await assert.rejects(
    analytics.recomputeDailyAnalyticsForDate(new Date("2026-05-01T00:00:00.000Z"), {
      workspaceId: "ws-1",
    }),
    analytics.FinalizedAnalyticsDayError,
  );

  const skipped = await analytics.recomputeDailyAnalyticsForDate(
    new Date("2026-05-01T00:00:00.000Z"),
    { workspaceId: "ws-1", skipFinalized: true },
  );
  assert.strictEqual(skipped.skippedFinalized.length, 1);
  assert.strictEqual(skipped.workspacesRecomputed, 0);

  dayStatus = "PURGED";
  deletedRawCount = 55;

  await assert.rejects(
    analytics.recomputeDailyAnalyticsForDate(new Date("2026-05-01T00:00:00.000Z"), {
      workspaceId: "ws-1",
      mode: "repair",
    }),
    analytics.PurgedAnalyticsDataError,
  );

  const meta = analytics.buildAnalyticsRetentionMetadata({
    policy: {
      enabled: true,
      rawRetentionDays: 30,
      lateEventWindowHours: 24,
      source: "workspace",
    },
    purgedDays: [
      { date: new Date("2026-05-01T00:00:00.000Z"), expectedTotalClicks: 50 },
      { date: new Date("2026-05-02T00:00:00.000Z"), expectedTotalClicks: 30 },
    ],
    totalClicks: 100,
    rawNonBotClicks: 20,
    now: new Date("2026-06-15T00:00:00.000Z"),
  });

  assert.deepStrictEqual(meta, {
    policyEnabled: true,
    rawRetentionDays: 30,
    lateEventWindowHours: 24,
    retainedRawFrom: "2026-05-16",
    purgedDaysCount: 2,
    purgedDateRange: { earliest: "2026-05-01", latest: "2026-05-02" },
    aggregateOnlyClicks: 80,
    rawBackedClicks: 20,
    detailedDimensionsComplete: false,
    detailedDimensionsExpired: true,
    allDetailedDimensionsExpired: false,
  });
});
