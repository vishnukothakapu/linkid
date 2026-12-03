import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import {
  FinalizedAnalyticsDayError,
  LateEventWindowExpiredError,
  PurgedAnalyticsDataError,
  finalizeAnalyticsDay,
  runAnalyticsRetentionMaintenance,
  upsertWorkspaceRetentionPolicy,
} from "./analyticsRetention";

test(
  "PostgreSQL analytics retention: crash recovery, concurrency, late events, recompute safety, UTC boundaries, and workspace isolation",
  { skip: !process.env.ANALYTICS_RETENTION_TEST_URL },
  async () => {
    const pool = new pg.Pool({
      connectionString: process.env.ANALYTICS_RETENTION_TEST_URL,
    });
    const client = new PrismaClient({
      adapter: new PrismaPg(pool),
    });

    mock.module("@/lib/prisma", {
      defaultExport: client,
      namedExports: { prisma: client },
    });

    const {
      getWorkspaceAnalyticsSummary,
      processAnalyticsJob,
      recomputeDailyAnalyticsForDate,
    } = await import("./analytics");

    const prefix = `ret-${crypto.randomUUID().slice(0, 8)}`;

    try {
      const wsA = await client.workspace.create({
        data: { username: `${prefix}-a`, name: "Workspace A" },
      });
      const wsB = await client.workspace.create({
        data: { username: `${prefix}-b`, name: "Workspace B" },
      });

      const linkA = await client.link.create({
        data: {
          workspaceId: wsA.id,
          platform: "github",
          label: "GitHub A",
          url: "https://github.com/a",
        },
      });
      const linkB = await client.link.create({
        data: {
          workspaceId: wsB.id,
          platform: "website",
          label: "Site B",
          url: "https://b.example",
        },
      });

      await upsertWorkspaceRetentionPolicy(client, wsA.id, {
        enabled: true,
        rawRetentionDays: 30,
        lateEventWindowHours: 24,
      });
      await upsertWorkspaceRetentionPolicy(client, wsB.id, {
        enabled: true,
        rawRetentionDays: 60,
        lateEventWindowHours: 24,
      });

      const now = new Date("2026-06-15T12:00:00.000Z");
      // Cutoff for wsA (30d): 2026-05-16T00:00:00.000Z.
      // 2026-05-15 (eligible) vs 2026-05-16 (protected at UTC boundary!).
      const eligibleDay = new Date("2026-05-15T00:00:00.000Z");
      const eligibleLateInDay = new Date("2026-05-15T23:59:59.999Z");
      const boundaryProtectedDay = new Date("2026-05-16T00:00:00.000Z");
      const recentDay = new Date("2026-06-14T10:00:00.000Z");

      const seedClick = async (
        linkId: string,
        workspaceId: string,
        createdAt: Date,
        dayDate: Date,
        opts: { isBot?: boolean; isUnique?: boolean; country?: string } = {},
      ) => {
        const isBot = opts.isBot ?? false;
        const isUnique = opts.isUnique ?? !isBot;
        await client.clickEvent.create({
          data: {
            linkId,
            workspaceId,
            referrer: "https://google.com",
            country: opts.country ?? "IN",
            deviceType: "desktop",
            isBot,
            isUniqueVisitor: isUnique,
            createdAt,
          },
        });
        await client.dailyLinkAnalytics.upsert({
          where: { linkId_date: { linkId, date: dayDate } },
          update: {
            totalClicks: { increment: isBot ? 0 : 1 },
            uniqueClicks: { increment: isUnique ? 1 : 0 },
            botClicks: { increment: isBot ? 1 : 0 },
          },
          create: {
            linkId,
            workspaceId,
            date: dayDate,
            totalClicks: isBot ? 0 : 1,
            uniqueClicks: isUnique ? 1 : 0,
            botClicks: isBot ? 1 : 0,
          },
        });
      };

      // Seed 5 events for wsA on 2026-05-15 (including 23:59:59.999Z UTC boundary and 1 bot).
      await seedClick(linkA.id, wsA.id, new Date("2026-05-15T00:00:00.000Z"), eligibleDay);
      await seedClick(linkA.id, wsA.id, new Date("2026-05-15T08:00:00.000Z"), eligibleDay);
      await seedClick(linkA.id, wsA.id, new Date("2026-05-15T12:00:00.000Z"), eligibleDay, {
        isUnique: false,
      });
      await seedClick(linkA.id, wsA.id, eligibleLateInDay, eligibleDay, { isBot: true });
      await seedClick(linkA.id, wsA.id, new Date("2026-05-15T18:00:00.000Z"), eligibleDay);

      // Seed 1 event at 2026-05-16T00:00:00.000Z (at cutoff boundary -> MUST NOT be purged for wsA).
      await seedClick(linkA.id, wsA.id, boundaryProtectedDay, boundaryProtectedDay);

      // Seed 1 event on same eligible day 2026-05-15 for wsB (retention 60d -> MUST stay untouched).
      await seedClick(linkB.id, wsB.id, new Date("2026-05-15T15:00:00.000Z"), eligibleDay, {
        country: "US",
      });

      // 1. Dry-run report verification
      const dryRun = await runAnalyticsRetentionMaintenance({ now, dryRun: true }, client);
      const wsARange = dryRun.eligibleRanges.find((r) => r.workspaceId === wsA.id);
      const wsBRange = dryRun.eligibleRanges.find((r) => r.workspaceId === wsB.id);
      assert.ok(wsARange);
      assert.strictEqual(wsARange.eligibleDayCount, 1);
      assert.strictEqual(wsARange.eligibleRawEventCount, 5);
      assert.strictEqual(wsARange.earliestEligibleDate, "2026-05-15");
      assert.strictEqual(wsARange.retentionCutoffDate, "2026-05-16");
      assert.ok(wsBRange);
      assert.strictEqual(wsBRange.eligibleDayCount, 0);
      assert.strictEqual(dryRun.summary.daysFinalized, 0);
      assert.strictEqual(dryRun.summary.rawEventsDeleted, 0);

      // 2. Crash between finalization and deletion
      const crashReport = await runAnalyticsRetentionMaintenance(
        {
          now,
          workspaceId: wsA.id,
          onAfterFinalize: async () => {
            throw new Error("simulated crash after finalization");
          },
        },
        client,
      );
      assert.strictEqual(crashReport.summary.daysFinalized, 1);
      assert.strictEqual(crashReport.summary.rawEventsDeleted, 0);
      assert.strictEqual(crashReport.summary.errors.length, 1);

      const postCrashState = await client.analyticsDayState.findUniqueOrThrow({
        where: { workspaceId_date: { workspaceId: wsA.id, date: eligibleDay } },
      });
      assert.strictEqual(postCrashState.status, "FINALIZED");
      assert.strictEqual(postCrashState.expectedTotalClicks, 4);
      assert.strictEqual(postCrashState.expectedUniqueClicks, 3);
      assert.strictEqual(postCrashState.expectedBotClicks, 1);
      assert.strictEqual(postCrashState.rawEventCount, 5);
      assert.strictEqual(postCrashState.deletedRawCount, 0);

      // 3. Recompute safety & explicit repair on unpurged FINALIZED day
      await assert.rejects(
        recomputeDailyAnalyticsForDate(eligibleDay, { workspaceId: wsA.id }),
        FinalizedAnalyticsDayError,
      );

      // Simulate aggregate drift before repair; repair from intact raw rows restores exact totals.
      await client.dailyLinkAnalytics.update({
        where: { linkId_date: { linkId: linkA.id, date: eligibleDay } },
        data: { totalClicks: 999 },
      });
      await recomputeDailyAnalyticsForDate(eligibleDay, {
        workspaceId: wsA.id,
        mode: "repair",
      });
      const repairedDaily = await client.dailyLinkAnalytics.findUniqueOrThrow({
        where: { linkId_date: { linkId: linkA.id, date: eligibleDay } },
      });
      assert.strictEqual(repairedDaily.totalClicks, 4);

      // 4. Late events & correction window checks
      // Outside correction window on OPEN day (2026-05-16 at now=2026-06-15 with 24h window):
      await assert.rejects(
        processAnalyticsJob(
          {
            linkId: linkA.id,
            workspaceId: wsA.id,
            userAgent: "Mozilla/5.0",
            referrer: null,
            country: "IN",
            acceptLanguage: "en",
            ip: "203.0.113.10",
            occurredAt: "2026-05-16T10:00:00.000Z",
          },
          { now },
        ),
        LateEventWindowExpiredError,
      );

      // Within correction window on recent day (2026-06-14T10:00Z, now=2026-06-15T12:00Z <= 2026-06-16T00:00Z):
      await processAnalyticsJob(
        {
          linkId: linkA.id,
          workspaceId: wsA.id,
          userAgent: "Mozilla/5.0",
          referrer: "https://example.org",
          country: "DE",
          acceptLanguage: "en",
          ip: "203.0.113.11",
          occurredAt: recentDay.toISOString(),
        },
        { now },
      );

      // Late event targeting FINALIZED unpurged day without allowCorrection -> rejected
      await assert.rejects(
        processAnalyticsJob(
          {
            linkId: linkA.id,
            workspaceId: wsA.id,
            userAgent: "Mozilla/5.0",
            referrer: null,
            country: "IN",
            acceptLanguage: "en",
            ip: "203.0.113.12",
            occurredAt: "2026-05-15T14:00:00.000Z",
          },
          { now },
        ),
        FinalizedAnalyticsDayError,
      );

      // Explicit correction on unpurged FINALIZED day -> admitted and updates expected totals
      await processAnalyticsJob(
        {
          linkId: linkA.id,
          workspaceId: wsA.id,
          userAgent: "Mozilla/5.0",
          referrer: null,
          country: "IN",
          acceptLanguage: "en",
          ip: "203.0.113.12",
          occurredAt: "2026-05-15T14:00:00.000Z",
        },
        { now, allowCorrection: true },
      );

      const postCorrectionState = await client.analyticsDayState.findUniqueOrThrow({
        where: { workspaceId_date: { workspaceId: wsA.id, date: eligibleDay } },
      });
      assert.strictEqual(postCorrectionState.expectedTotalClicks, 5);
      assert.strictEqual(postCorrectionState.rawEventCount, 6);

      // 5. Mid-purge crash (bounded 1 batch of 2 rows), then concurrent purge workers finish remaining 4 rows!
      const partialRun = await runAnalyticsRetentionMaintenance(
        {
          now,
          workspaceId: wsA.id,
          batchSize: 2,
          maxBatchesPerRun: 1,
        },
        client,
      );
      assert.strictEqual(partialRun.summary.rawEventsDeleted, 2);
      assert.strictEqual(partialRun.summary.daysPurged, 0);
      assert.strictEqual(partialRun.summary.truncatedByBounds, true);

      // Concurrent workers racing on remaining 4 raw rows of 2026-05-15:
      const [w1, w2] = await Promise.all([
        runAnalyticsRetentionMaintenance(
          { now, workspaceId: wsA.id, batchSize: 2, maxBatchesPerRun: 10 },
          client,
        ),
        runAnalyticsRetentionMaintenance(
          { now, workspaceId: wsA.id, batchSize: 2, maxBatchesPerRun: 10 },
          client,
        ),
      ]);
      assert.strictEqual(w1.summary.errors.length, 0);
      assert.strictEqual(w2.summary.errors.length, 0);
      assert.strictEqual(w1.summary.rawEventsDeleted + w2.summary.rawEventsDeleted, 4);
      assert.strictEqual(w1.summary.daysPurged + w2.summary.daysPurged, 1);

      // Retrying purge after PURGED is a safe no-op
      const retryRun = await runAnalyticsRetentionMaintenance(
        { now, workspaceId: wsA.id },
        client,
      );
      assert.strictEqual(retryRun.summary.rawEventsDeleted, 0);
      assert.strictEqual(retryRun.summary.daysPurged, 0);

      // Confirm 2026-05-15 is PURGED, raw rows deleted, totals intact, and 2026-05-16 boundary untouched!
      const purgedState = await client.analyticsDayState.findUniqueOrThrow({
        where: { workspaceId_date: { workspaceId: wsA.id, date: eligibleDay } },
      });
      assert.strictEqual(purgedState.status, "PURGED");
      assert.strictEqual(purgedState.deletedRawCount, 6);
      assert.strictEqual(
        await client.clickEvent.count({
          where: {
            workspaceId: wsA.id,
            createdAt: { gte: eligibleDay, lt: boundaryProtectedDay },
          },
        }),
        0,
      );
      assert.strictEqual(
        await client.clickEvent.count({
          where: {
            workspaceId: wsA.id,
            createdAt: { gte: boundaryProtectedDay },
          },
        }),
        2, // 2026-05-16 boundary + 2026-06-14 recent
      );

      // Recompute (both safe and repair) AND late event (even with allowCorrection) MUST refuse on PURGED day!
      await assert.rejects(
        recomputeDailyAnalyticsForDate(eligibleDay, { workspaceId: wsA.id, mode: "safe" }),
        PurgedAnalyticsDataError,
      );
      await assert.rejects(
        recomputeDailyAnalyticsForDate(eligibleDay, { workspaceId: wsA.id, mode: "repair" }),
        PurgedAnalyticsDataError,
      );
      await assert.rejects(
        processAnalyticsJob(
          {
            linkId: linkA.id,
            workspaceId: wsA.id,
            userAgent: "Mozilla/5.0",
            referrer: null,
            country: "IN",
            acceptLanguage: "en",
            ip: "203.0.113.13",
            occurredAt: "2026-05-15T14:00:00.000Z",
          },
          { now, allowCorrection: true },
        ),
        PurgedAnalyticsDataError,
      );

      // Verify aggregate totals survived on DailyLinkAnalytics
      const finalDailyA = await client.dailyLinkAnalytics.findUniqueOrThrow({
        where: { linkId_date: { linkId: linkA.id, date: eligibleDay } },
      });
      assert.strictEqual(finalDailyA.totalClicks, 5);
      assert.strictEqual(finalDailyA.botClicks, 1);

      // 6. Workspace isolation & summary metadata verification
      assert.strictEqual(
        await client.clickEvent.count({ where: { workspaceId: wsB.id } }),
        1,
      );
      const summaryA = await getWorkspaceAnalyticsSummary({
        workspaceId: wsA.id,
        days: null,
      });
      assert.strictEqual(summaryA.totals.totalClicks, 7); // 5 (May 15) + 1 (May 16) + 1 (Jun 14)
      assert.strictEqual(summaryA.retention.purgedDaysCount, 1);
      assert.strictEqual(summaryA.retention.aggregateOnlyClicks, 5);
      assert.strictEqual(summaryA.retention.rawBackedClicks, 2);
      assert.strictEqual(summaryA.retention.detailedDimensionsExpired, true);
      assert.strictEqual(summaryA.retention.allDetailedDimensionsExpired, false);

      const summaryB = await getWorkspaceAnalyticsSummary({
        workspaceId: wsB.id,
        days: null,
      });
      assert.strictEqual(summaryB.retention.purgedDaysCount, 0);
      assert.strictEqual(summaryB.retention.detailedDimensionsComplete, true);
      assert.deepStrictEqual(summaryB.topCountries, [{ label: "US", count: 1 }]);

      // Verify finalizeAnalyticsDay refuses early finalization inside correction window
      await assert.rejects(
        finalizeAnalyticsDay(
          {
            workspaceId: wsA.id,
            date: recentDay,
            now,
            lateEventWindowHours: 24,
          },
          client,
        ),
        LateEventWindowExpiredError,
      );
    } finally {
      await client.$disconnect();
      await pool.end();
    }
  },
);
