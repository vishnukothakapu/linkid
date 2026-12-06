import { Prisma, type AnalyticsDayStatus, type PrismaClient } from "@prisma/client";
import {
  formatUtcDate,
  utcDayEndExclusive,
  utcDayShift,
  utcDayStart,
} from "@/lib/analyticsUtils";

export const DEFAULT_LATE_EVENT_WINDOW_HOURS = 24;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 3650;
export const MAX_LATE_WINDOW_HOURS = 720;
export const DEFAULT_PURGE_BATCH_SIZE = 500;
export const MAX_PURGE_BATCH_SIZE = 5000;
export const DEFAULT_MAX_BATCHES_PER_RUN = 20;
export const DEFAULT_MAX_DAYS_PER_RUN = 30;

export type AnalyticsDbClient = PrismaClient;

export type EffectiveRetentionPolicy = {
  enabled: boolean;
  rawRetentionDays: number | null;
  lateEventWindowHours: number;
  source: "workspace" | "env" | "override" | "default";
};

export type RetentionPolicyOverride = {
  enabled?: boolean;
  rawRetentionDays?: number | null;
  lateEventWindowHours?: number;
  forceOverride?: boolean;
};

export type UpsertRetentionPolicyInput = {
  enabled: boolean;
  rawRetentionDays: number | null;
  lateEventWindowHours?: number;
};

export type DayClickCounters = {
  linkId: string;
  workspaceId: string;
  totalClicks: number;
  uniqueClicks: number;
  botClicks: number;
};

export type DayAggregateTotals = {
  totalClicks: number;
  uniqueClicks: number;
  botClicks: number;
  rawEventCount: number;
};

export type FinalizeDayResult = {
  workspaceId: string;
  date: string;
  status: AnalyticsDayStatus;
  alreadyFinalized: boolean;
  totals: DayAggregateTotals;
};

export type PurgeDayBatchResult = {
  workspaceId: string;
  date: string;
  status: AnalyticsDayStatus;
  deletedCount: number;
  remainingCount: number;
  deletedTotalCount: number;
};

export type RetentionDayCandidate = {
  workspaceId: string;
  date: string;
  currentStatus: AnalyticsDayStatus;
  rawEventCount: number;
  aggregateTotals: {
    totalClicks: number;
    uniqueClicks: number;
    botClicks: number;
  };
  eligibleForFinalization: boolean;
  eligibleForPurge: boolean;
  reason?: string;
};

export type WorkspaceEligibleRange = {
  workspaceId: string;
  retentionDays: number;
  lateEventWindowHours: number;
  retentionCutoffDate: string;
  correctionCutoffTime: string;
  earliestEligibleDate: string | null;
  latestEligibleDate: string | null;
  eligibleDayCount: number;
  eligibleRawEventCount: number;
};

export type RetentionMaintenanceOptions = {
  now?: Date;
  workspaceId?: string;
  dryRun?: boolean;
  batchSize?: number;
  maxBatchesPerRun?: number;
  maxDaysPerRun?: number;
  policyOverride?: RetentionPolicyOverride;
  onAfterFinalize?: (ctx: { workspaceId: string; date: Date }) => Promise<void> | void;
};

export type RetentionMaintenanceReport = {
  dryRun: boolean;
  executedAt: string;
  workspacesEvaluated: number;
  eligibleRanges: WorkspaceEligibleRange[];
  days: RetentionDayCandidate[];
  summary: {
    daysFinalized: number;
    daysPurged: number;
    rawEventsDeleted: number;
    eligibleDaysCount: number;
    eligibleRawEventsCount: number;
    batchesExecuted: number;
    truncatedByBounds: boolean;
    errors: Array<{ workspaceId: string; date: string; error: string }>;
  };
};

/** Raised when an operation attempts to mutate or rebuild a finalized day without permission. */
export class FinalizedAnalyticsDayError extends Error {
  readonly code = "ANALYTICS_DAY_FINALIZED";
  readonly workspaceId: string;
  readonly date: string;
  readonly status: AnalyticsDayStatus;

  constructor(workspaceId: string, date: string, status: AnalyticsDayStatus, message?: string) {
    super(
      message ??
        `Analytics day ${date} for workspace ${workspaceId} is ${status} and cannot be overwritten without explicit repair.`,
    );
    this.name = "FinalizedAnalyticsDayError";
    this.workspaceId = workspaceId;
    this.date = date;
    this.status = status;
  }
}

/** Raised when raw ClickEvent rows for a day have already been purged. */
export class PurgedAnalyticsDataError extends Error {
  readonly code = "ANALYTICS_RAW_DATA_PURGED";
  readonly workspaceId: string;
  readonly date: string;
  readonly deletedRawCount: number;

  constructor(workspaceId: string, date: string, deletedRawCount: number, message?: string) {
    super(
      message ??
        `Raw click events for ${date} (workspace ${workspaceId}) have already been purged (${deletedRawCount} deleted); cannot rebuild from raw rows.`,
    );
    this.name = "PurgedAnalyticsDataError";
    this.workspaceId = workspaceId;
    this.date = date;
    this.deletedRawCount = deletedRawCount;
  }
}

/** Raised when a late event or backfill arrives outside the configured correction window. */
export class LateEventWindowExpiredError extends Error {
  readonly code = "LATE_EVENT_WINDOW_EXPIRED";
  readonly workspaceId: string;
  readonly date: string;
  readonly correctionDeadline: string;

  constructor(workspaceId: string, date: string, correctionDeadline: Date, message?: string) {
    super(
      message ??
        `Late click event for ${date} (workspace ${workspaceId}) arrived after correction window closed at ${correctionDeadline.toISOString()}.`,
    );
    this.name = "LateEventWindowExpiredError";
    this.workspaceId = workspaceId;
    this.date = date;
    this.correctionDeadline = correctionDeadline.toISOString();
  }
}

/** Raised when stored DailyLinkAnalytics totals do not match verified finalization invariants. */
export class AnalyticsIntegrityError extends Error {
  readonly code = "ANALYTICS_INTEGRITY_ERROR";
  readonly workspaceId: string;
  readonly date: string;

  constructor(workspaceId: string, date: string, message: string) {
    super(message);
    this.name = "AnalyticsIntegrityError";
    this.workspaceId = workspaceId;
    this.date = date;
  }
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function parsePositiveEnvInt(raw: string | undefined, min: number, max: number): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

/**
 * Validate retention policy settings. Retention is disabled unless explicitly enabled
 * with a bounded positive day count, preventing accidental silent deletion.
 */
export function validateRetentionPolicyInput(input: UpsertRetentionPolicyInput): {
  enabled: boolean;
  rawRetentionDays: number | null;
  lateEventWindowHours: number;
} {
  const lateEventWindowHours =
    input.lateEventWindowHours === undefined
      ? DEFAULT_LATE_EVENT_WINDOW_HOURS
      : Math.floor(input.lateEventWindowHours);

  if (
    !Number.isFinite(lateEventWindowHours) ||
    lateEventWindowHours < 0 ||
    lateEventWindowHours > MAX_LATE_WINDOW_HOURS
  ) {
    throw new Error(
      `lateEventWindowHours must be an integer between 0 and ${MAX_LATE_WINDOW_HOURS}`,
    );
  }

  if (input.rawRetentionDays !== null) {
    const days = Math.floor(input.rawRetentionDays);
    if (
      !Number.isFinite(input.rawRetentionDays) ||
      days !== input.rawRetentionDays ||
      days < MIN_RETENTION_DAYS ||
      days > MAX_RETENTION_DAYS
    ) {
      throw new Error(
        `rawRetentionDays must be null or an integer between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}`,
      );
    }
  }

  if (input.enabled && input.rawRetentionDays === null) {
    throw new Error("rawRetentionDays is required when retention is enabled");
  }

  return {
    enabled: Boolean(input.enabled),
    rawRetentionDays: input.rawRetentionDays,
    lateEventWindowHours,
  };
}

/**
 * Read optional environment-level defaults. When unset, retention defaults to disabled
 * so no raw clicks are ever pruned without explicit configuration.
 */
export function getGlobalDefaultRetentionPolicy(): EffectiveRetentionPolicy {
  const envDays = parsePositiveEnvInt(
    process.env.ANALYTICS_RAW_RETENTION_DAYS,
    MIN_RETENTION_DAYS,
    MAX_RETENTION_DAYS,
  );
  const envWindow =
    parsePositiveEnvInt(process.env.ANALYTICS_LATE_EVENT_WINDOW_HOURS, 0, MAX_LATE_WINDOW_HOURS) ??
    DEFAULT_LATE_EVENT_WINDOW_HOURS;

  if (envDays !== null) {
    return {
      enabled: true,
      rawRetentionDays: envDays,
      lateEventWindowHours: envWindow,
      source: "env",
    };
  }

  return {
    enabled: false,
    rawRetentionDays: null,
    lateEventWindowHours: envWindow,
    source: "default",
  };
}

export function resolvePolicyFromRecord(
  record: {
    enabled: boolean;
    rawRetentionDays: number | null;
    lateEventWindowHours: number;
  } | null,
  override?: RetentionPolicyOverride,
): EffectiveRetentionPolicy {
  if (override?.forceOverride) {
    const validated = validateRetentionPolicyInput({
      enabled: override.enabled ?? override.rawRetentionDays != null,
      rawRetentionDays: override.rawRetentionDays ?? null,
      lateEventWindowHours: override.lateEventWindowHours ?? DEFAULT_LATE_EVENT_WINDOW_HOURS,
    });
    return { ...validated, source: "override" };
  }

  if (record) {
    return {
      enabled: record.enabled && record.rawRetentionDays !== null,
      rawRetentionDays: record.rawRetentionDays,
      lateEventWindowHours: record.lateEventWindowHours,
      source: "workspace",
    };
  }

  if (override && (override.enabled !== undefined || override.rawRetentionDays !== undefined || override.lateEventWindowHours !== undefined)) {
    const validated = validateRetentionPolicyInput({
      enabled: override.enabled ?? override.rawRetentionDays != null,
      rawRetentionDays: override.rawRetentionDays ?? null,
      lateEventWindowHours: override.lateEventWindowHours ?? DEFAULT_LATE_EVENT_WINDOW_HOURS,
    });
    return { ...validated, source: "override" };
  }

  return getGlobalDefaultRetentionPolicy();
}

export async function resolveWorkspaceRetentionPolicy(
  client: AnalyticsDbClient,
  workspaceId: string,
  override?: RetentionPolicyOverride,
): Promise<EffectiveRetentionPolicy> {
  const record = await client.analyticsRetentionPolicy.findUnique({
    where: { workspaceId },
    select: {
      enabled: true,
      rawRetentionDays: true,
      lateEventWindowHours: true,
    },
  });
  return resolvePolicyFromRecord(record, override);
}

export async function upsertWorkspaceRetentionPolicy(
  client: AnalyticsDbClient,
  workspaceId: string,
  input: UpsertRetentionPolicyInput,
) {
  const validated = validateRetentionPolicyInput(input);
  return client.analyticsRetentionPolicy.upsert({
    where: { workspaceId },
    update: validated,
    create: {
      workspaceId,
      ...validated,
    },
  });
}

export function getCorrectionDeadline(dayStart: Date, lateEventWindowHours: number): Date {
  const dayEndExclusive = utcDayEndExclusive(dayStart);
  return new Date(dayEndExclusive.getTime() + lateEventWindowHours * 60 * 60 * 1000);
}

export function getRetentionCutoffStart(now: Date, rawRetentionDays: number): Date {
  return utcDayShift(utcDayStart(now), -rawRetentionDays);
}

export function isDayEligibleForRetention(params: {
  dayStart: Date;
  now: Date;
  rawRetentionDays: number;
  lateEventWindowHours: number;
}): boolean {
  const normalizedDay = utcDayStart(params.dayStart);
  const cutoffStart = getRetentionCutoffStart(params.now, params.rawRetentionDays);
  if (normalizedDay.getTime() >= cutoffStart.getTime()) {
    return false;
  }
  const correctionDeadline = getCorrectionDeadline(normalizedDay, params.lateEventWindowHours);
  return params.now.getTime() >= correctionDeadline.getTime();
}

/**
 * Acquire a per-(workspace, UTC day) PostgreSQL transaction advisory lock so concurrent
 * workers, late clicks, and recomputes serialize cleanly without cross-workspace contention.
 */
export async function lockAnalyticsDay(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  dayStart: Date,
): Promise<void> {
  const lockKey = `analytics-day:${workspaceId}:${formatUtcDate(dayStart)}`;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
}

/**
 * Aggregate raw ClickEvent rows for a single workspace and UTC day `[start, endExclusive)`.
 */
export async function aggregateRawEventsForWorkspaceDay(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  dayStart: Date,
): Promise<{ counters: Map<string, DayClickCounters>; totals: DayAggregateTotals }> {
  const start = utcDayStart(dayStart);
  const endExclusive = utcDayEndExclusive(start);

  const events = await tx.clickEvent.findMany({
    where: {
      workspaceId,
      createdAt: {
        gte: start,
        lt: endExclusive,
      },
    },
    select: {
      linkId: true,
      isBot: true,
      isUniqueVisitor: true,
    },
  });

  const counters = new Map<string, DayClickCounters>();
  let totalClicks = 0;
  let uniqueClicks = 0;
  let botClicks = 0;

  for (const event of events) {
    const current = counters.get(event.linkId) ?? {
      linkId: event.linkId,
      workspaceId,
      totalClicks: 0,
      uniqueClicks: 0,
      botClicks: 0,
    };

    if (event.isBot) {
      current.botClicks += 1;
      botClicks += 1;
    } else {
      current.totalClicks += 1;
      totalClicks += 1;
    }

    if (event.isUniqueVisitor) {
      current.uniqueClicks += 1;
      uniqueClicks += 1;
    }

    counters.set(event.linkId, current);
  }

  return {
    counters,
    totals: {
      totalClicks,
      uniqueClicks,
      botClicks,
      rawEventCount: events.length,
    },
  };
}

/**
 * Replace DailyLinkAnalytics rows for a single (workspaceId, UTC day) inside a transaction.
 */
export async function writeRebuiltDailyAnalyticsForWorkspaceDay(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  dayStart: Date,
  counters: Map<string, DayClickCounters>,
): Promise<number> {
  const start = utcDayStart(dayStart);
  const activeLinkIds = Array.from(counters.keys());

  if (activeLinkIds.length === 0) {
    await tx.dailyLinkAnalytics.deleteMany({
      where: { workspaceId, date: start },
    });
    return 0;
  }

  await tx.dailyLinkAnalytics.deleteMany({
    where: {
      workspaceId,
      date: start,
      linkId: { notIn: activeLinkIds },
    },
  });

  for (const entry of counters.values()) {
    await tx.dailyLinkAnalytics.upsert({
      where: {
        linkId_date: {
          linkId: entry.linkId,
          date: start,
        },
      },
      update: {
        workspaceId: entry.workspaceId,
        totalClicks: entry.totalClicks,
        uniqueClicks: entry.uniqueClicks,
        botClicks: entry.botClicks,
      },
      create: {
        linkId: entry.linkId,
        workspaceId: entry.workspaceId,
        date: start,
        totalClicks: entry.totalClicks,
        uniqueClicks: entry.uniqueClicks,
        botClicks: entry.botClicks,
      },
    });
  }

  return activeLinkIds.length;
}

export async function readDailyAnalyticsTotals(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  dayStart: Date,
): Promise<{ totalClicks: number; uniqueClicks: number; botClicks: number }> {
  const start = utcDayStart(dayStart);
  const agg = await tx.dailyLinkAnalytics.aggregate({
    where: { workspaceId, date: start },
    _sum: {
      totalClicks: true,
      uniqueClicks: true,
      botClicks: true,
    },
  });
  return {
    totalClicks: agg._sum.totalClicks ?? 0,
    uniqueClicks: agg._sum.uniqueClicks ?? 0,
    botClicks: agg._sum.botClicks ?? 0,
  };
}

function assertFinalizedDayIntegrity(params: {
  workspaceId: string;
  dateStr: string;
  expected: {
    expectedTotalClicks: number;
    expectedUniqueClicks: number;
    expectedBotClicks: number;
    rawEventCount: number;
    deletedRawCount: number;
  };
  actualTotals: { totalClicks: number; uniqueClicks: number; botClicks: number };
  remainingRawCount: number;
}): void {
  const { workspaceId, dateStr, expected, actualTotals, remainingRawCount } = params;

  if (
    actualTotals.totalClicks !== expected.expectedTotalClicks ||
    actualTotals.uniqueClicks !== expected.expectedUniqueClicks ||
    actualTotals.botClicks !== expected.expectedBotClicks
  ) {
    throw new AnalyticsIntegrityError(
      workspaceId,
      dateStr,
      `Aggregate verification failed for ${dateStr} (workspace ${workspaceId}): expected (${expected.expectedTotalClicks}, ${expected.expectedUniqueClicks}, ${expected.expectedBotClicks}), found (${actualTotals.totalClicks}, ${actualTotals.uniqueClicks}, ${actualTotals.botClicks}).`,
    );
  }

  if (remainingRawCount + expected.deletedRawCount !== expected.rawEventCount) {
    throw new AnalyticsIntegrityError(
      workspaceId,
      dateStr,
      `Raw click accounting mismatch for ${dateStr} (workspace ${workspaceId}): remaining (${remainingRawCount}) + deleted (${expected.deletedRawCount}) !== finalized (${expected.rawEventCount}).`,
    );
  }
}

/**
 * Rebuild and verify DailyLinkAnalytics from raw ClickEvent rows for (workspaceId, date),
 * then durably persist FINALIZED state before any raw deletion may proceed.
 */
export async function finalizeAnalyticsDay(
  params: {
    workspaceId: string;
    date: Date;
    now?: Date;
    lateEventWindowHours?: number;
    allowEarlyFinalize?: boolean;
  },
  client: AnalyticsDbClient,
): Promise<FinalizeDayResult> {
  const now = params.now ?? new Date();
  const dayStart = utcDayStart(params.date);
  const dayEndExclusive = utcDayEndExclusive(dayStart);
  const dateStr = formatUtcDate(dayStart);
  const lateEventWindowHours =
    params.lateEventWindowHours ?? DEFAULT_LATE_EVENT_WINDOW_HOURS;

  return client.$transaction(async (tx) => {
    await lockAnalyticsDay(tx, params.workspaceId, dayStart);

    const existing = await tx.analyticsDayState.findUnique({
      where: {
        workspaceId_date: {
          workspaceId: params.workspaceId,
          date: dayStart,
        },
      },
    });

    if (existing?.status === "PURGED") {
      return {
        workspaceId: params.workspaceId,
        date: dateStr,
        status: existing.status,
        alreadyFinalized: true,
        totals: {
          totalClicks: existing.expectedTotalClicks,
          uniqueClicks: existing.expectedUniqueClicks,
          botClicks: existing.expectedBotClicks,
          rawEventCount: existing.rawEventCount,
        },
      };
    }

    if (existing?.status === "FINALIZED") {
      const actualTotals = await readDailyAnalyticsTotals(tx, params.workspaceId, dayStart);
      const remainingRawCount = await tx.clickEvent.count({
        where: {
          workspaceId: params.workspaceId,
          createdAt: { gte: dayStart, lt: dayEndExclusive },
        },
      });
      assertFinalizedDayIntegrity({
        workspaceId: params.workspaceId,
        dateStr,
        expected: existing,
        actualTotals,
        remainingRawCount,
      });

      return {
        workspaceId: params.workspaceId,
        date: dateStr,
        status: existing.status,
        alreadyFinalized: true,
        totals: {
          totalClicks: existing.expectedTotalClicks,
          uniqueClicks: existing.expectedUniqueClicks,
          botClicks: existing.expectedBotClicks,
          rawEventCount: existing.rawEventCount,
        },
      };
    }

    const correctionDeadline = getCorrectionDeadline(dayStart, lateEventWindowHours);
    if (!params.allowEarlyFinalize && now.getTime() < correctionDeadline.getTime()) {
      throw new LateEventWindowExpiredError(
        params.workspaceId,
        dateStr,
        correctionDeadline,
        `Cannot finalize ${dateStr} (workspace ${params.workspaceId}) before correction window closes at ${correctionDeadline.toISOString()}.`,
      );
    }

    const { counters, totals } = await aggregateRawEventsForWorkspaceDay(
      tx,
      params.workspaceId,
      dayStart,
    );
    await writeRebuiltDailyAnalyticsForWorkspaceDay(tx, params.workspaceId, dayStart, counters);

    const verifiedTotals = await readDailyAnalyticsTotals(tx, params.workspaceId, dayStart);
    if (
      verifiedTotals.totalClicks !== totals.totalClicks ||
      verifiedTotals.uniqueClicks !== totals.uniqueClicks ||
      verifiedTotals.botClicks !== totals.botClicks ||
      totals.rawEventCount !== totals.totalClicks + totals.botClicks
    ) {
      throw new AnalyticsIntegrityError(
        params.workspaceId,
        dateStr,
        `Finalization verification mismatch for ${dateStr} (workspace ${params.workspaceId}).`,
      );
    }

    const state = await tx.analyticsDayState.upsert({
      where: {
        workspaceId_date: {
          workspaceId: params.workspaceId,
          date: dayStart,
        },
      },
      update: {
        status: "FINALIZED",
        expectedTotalClicks: totals.totalClicks,
        expectedUniqueClicks: totals.uniqueClicks,
        expectedBotClicks: totals.botClicks,
        rawEventCount: totals.rawEventCount,
        deletedRawCount: 0,
        finalizedAt: now,
        lastVerifiedAt: now,
        lastError: null,
      },
      create: {
        workspaceId: params.workspaceId,
        date: dayStart,
        status: "FINALIZED",
        expectedTotalClicks: totals.totalClicks,
        expectedUniqueClicks: totals.uniqueClicks,
        expectedBotClicks: totals.botClicks,
        rawEventCount: totals.rawEventCount,
        deletedRawCount: 0,
        finalizedAt: now,
        lastVerifiedAt: now,
        lastError: null,
      },
    });

    return {
      workspaceId: params.workspaceId,
      date: dateStr,
      status: state.status,
      alreadyFinalized: false,
      totals,
    };
  });
}

/**
 * Delete at most one bounded batch of raw ClickEvent rows for a day that is already
 * durably FINALIZED and eligible under the workspace's retention cutoff.
 */
export async function purgeFinalizedAnalyticsDayBatch(
  params: {
    workspaceId: string;
    date: Date;
    now?: Date;
    batchSize?: number;
    rawRetentionDays: number;
    lateEventWindowHours?: number;
  },
  client: AnalyticsDbClient,
): Promise<PurgeDayBatchResult> {
  const now = params.now ?? new Date();
  const dayStart = utcDayStart(params.date);
  const dayEndExclusive = utcDayEndExclusive(dayStart);
  const dateStr = formatUtcDate(dayStart);
  const batchSize = clampInt(
    params.batchSize,
    DEFAULT_PURGE_BATCH_SIZE,
    1,
    MAX_PURGE_BATCH_SIZE,
  );
  const lateEventWindowHours =
    params.lateEventWindowHours ?? DEFAULT_LATE_EVENT_WINDOW_HOURS;

  return client.$transaction(async (tx) => {
    await lockAnalyticsDay(tx, params.workspaceId, dayStart);

    const dayState = await tx.analyticsDayState.findUnique({
      where: {
        workspaceId_date: {
          workspaceId: params.workspaceId,
          date: dayStart,
        },
      },
    });

    if (!dayState || dayState.status === "OPEN") {
      throw new AnalyticsIntegrityError(
        params.workspaceId,
        dateStr,
        `Refusing raw deletion for ${dateStr} (workspace ${params.workspaceId}): day is not FINALIZED.`,
      );
    }

    if (dayState.status === "PURGED") {
      return {
        workspaceId: params.workspaceId,
        date: dateStr,
        status: "PURGED" as const,
        deletedCount: 0,
        remainingCount: 0,
        deletedTotalCount: dayState.deletedRawCount,
      };
    }

    if (
      !isDayEligibleForRetention({
        dayStart,
        now,
        rawRetentionDays: params.rawRetentionDays,
        lateEventWindowHours,
      })
    ) {
      throw new AnalyticsIntegrityError(
        params.workspaceId,
        dateStr,
        `Refusing raw deletion for ${dateStr} (workspace ${params.workspaceId}): day is within retention or late-event window.`,
      );
    }

    const actualTotals = await readDailyAnalyticsTotals(tx, params.workspaceId, dayStart);
    const remainingBefore = await tx.clickEvent.count({
      where: {
        workspaceId: params.workspaceId,
        createdAt: { gte: dayStart, lt: dayEndExclusive },
      },
    });

    try {
      assertFinalizedDayIntegrity({
        workspaceId: params.workspaceId,
        dateStr,
        expected: dayState,
        actualTotals,
        remainingRawCount: remainingBefore,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await tx.analyticsDayState.update({
        where: { id: dayState.id },
        data: { lastError: message },
      });
      throw err;
    }

    if (remainingBefore === 0) {
      const updated = await tx.analyticsDayState.update({
        where: { id: dayState.id },
        data: {
          status: "PURGED",
          purgedAt: now,
          lastVerifiedAt: now,
          lastError: null,
        },
      });
      return {
        workspaceId: params.workspaceId,
        date: dateStr,
        status: updated.status,
        deletedCount: 0,
        remainingCount: 0,
        deletedTotalCount: updated.deletedRawCount,
      };
    }

    const deletedRows = await tx.$queryRaw<Array<{ id: string }>>`
      WITH target AS (
        SELECT "id"
        FROM "ClickEvent"
        WHERE "workspaceId" = ${params.workspaceId}
          AND "createdAt" >= ${dayStart}
          AND "createdAt" < ${dayEndExclusive}
        ORDER BY "createdAt" ASC, "id" ASC
        LIMIT ${batchSize}
      )
      DELETE FROM "ClickEvent"
      WHERE "id" IN (SELECT "id" FROM target)
      RETURNING "id"
    `;

    const deletedCount = deletedRows.length;
    const remainingAfter = remainingBefore - deletedCount;
    const deletedTotalCount = dayState.deletedRawCount + deletedCount;
    const nextStatus: AnalyticsDayStatus = remainingAfter === 0 ? "PURGED" : "FINALIZED";

    await tx.analyticsDayState.update({
      where: { id: dayState.id },
      data: {
        status: nextStatus,
        deletedRawCount: deletedTotalCount,
        purgedAt: remainingAfter === 0 ? now : null,
        lastVerifiedAt: now,
        lastError: null,
      },
    });

    return {
      workspaceId: params.workspaceId,
      date: dateStr,
      status: nextStatus,
      deletedCount,
      remainingCount: remainingAfter,
      deletedTotalCount,
    };
  });
}

async function listCandidateDaysForWorkspace(
  client: AnalyticsDbClient,
  workspaceId: string,
  cutoffStart: Date,
): Promise<Array<{ dayStr: string; dayStart: Date; rawCount: number }>> {
  // Format UTC day in SQL from TIMESTAMP(3) (always stored as UTC by Prisma) so
  // JS Date parsing never shifts dates by the host OS timezone.
  const rawDays = await client.$queryRaw<Array<{ day_str: string; raw_count: bigint | number }>>`
    SELECT
      to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day_str,
      COUNT(*) AS raw_count
    FROM "ClickEvent"
    WHERE "workspaceId" = ${workspaceId}
      AND "createdAt" < ${cutoffStart}
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  const finalizedUnpurgedDays = await client.analyticsDayState.findMany({
    where: {
      workspaceId,
      status: "FINALIZED",
      date: { lt: cutoffStart },
    },
    select: { date: true },
    orderBy: { date: "asc" },
  });

  const byDate = new Map<string, { dayStr: string; dayStart: Date; rawCount: number }>();

  for (const row of rawDays) {
    const [y, m, d] = row.day_str.split("-").map((part) => Number.parseInt(part, 10));
    const dayStart = new Date(Date.UTC(y, m - 1, d));
    byDate.set(row.day_str, {
      dayStr: row.day_str,
      dayStart,
      rawCount: Number(row.raw_count),
    });
  }

  for (const state of finalizedUnpurgedDays) {
    const dayStr = formatUtcDate(state.date);
    if (!byDate.has(dayStr)) {
      byDate.set(dayStr, {
        dayStr,
        dayStart: utcDayStart(state.date),
        rawCount: 0,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.dayStr.localeCompare(b.dayStr));
}

async function listTargetWorkspaceIds(
  client: AnalyticsDbClient,
  options: RetentionMaintenanceOptions,
): Promise<string[]> {
  if (options.workspaceId) {
    return [options.workspaceId];
  }

  const globalDefault = getGlobalDefaultRetentionPolicy();
  const hasGlobalOrOverride =
    globalDefault.enabled ||
    Boolean(options.policyOverride?.enabled) ||
    options.policyOverride?.rawRetentionDays != null;

  if (hasGlobalOrOverride) {
    const workspaces = await client.workspace.findMany({
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    return workspaces.map((w) => w.id);
  }

  const configuredPolicies = await client.analyticsRetentionPolicy.findMany({
    where: {
      enabled: true,
      rawRetentionDays: { not: null },
    },
    select: { workspaceId: true },
    orderBy: { createdAt: "asc" },
  });
  return configuredPolicies.map((p) => p.workspaceId);
}

/**
 * Bounded maintenance worker for raw click retention. Supports dry-run reporting
 * and executes durable finalization before bounded-batch deletion.
 */
export async function runAnalyticsRetentionMaintenance(
  options: RetentionMaintenanceOptions = {},
  client?: AnalyticsDbClient,
): Promise<RetentionMaintenanceReport> {
  if (!client) {
    throw new Error("Prisma client is required for runAnalyticsRetentionMaintenance");
  }

  const now = options.now ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const batchSize = clampInt(
    options.batchSize,
    DEFAULT_PURGE_BATCH_SIZE,
    1,
    MAX_PURGE_BATCH_SIZE,
  );
  const maxBatchesPerRun = clampInt(
    options.maxBatchesPerRun,
    DEFAULT_MAX_BATCHES_PER_RUN,
    1,
    1000,
  );
  const maxDaysPerRun = clampInt(options.maxDaysPerRun, DEFAULT_MAX_DAYS_PER_RUN, 1, 365);

  const workspaceIds = await listTargetWorkspaceIds(client, options);
  const eligibleRanges: WorkspaceEligibleRange[] = [];
  const days: RetentionDayCandidate[] = [];
  const errors: Array<{ workspaceId: string; date: string; error: string }> = [];

  let daysFinalized = 0;
  let daysPurged = 0;
  let rawEventsDeleted = 0;
  let eligibleDaysCount = 0;
  let eligibleRawEventsCount = 0;
  let batchesExecuted = 0;
  let daysProcessed = 0;
  let truncatedByBounds = false;

  for (const workspaceId of workspaceIds) {
    const policy = await resolveWorkspaceRetentionPolicy(
      client,
      workspaceId,
      options.policyOverride,
    );

    if (!policy.enabled || policy.rawRetentionDays === null) {
      continue;
    }

    const retentionCutoffStart = getRetentionCutoffStart(now, policy.rawRetentionDays);
    const candidates = await listCandidateDaysForWorkspace(
      client,
      workspaceId,
      retentionCutoffStart,
    );

    const eligibleForWorkspace: typeof candidates = [];
    for (const candidate of candidates) {
      const correctionDeadline = getCorrectionDeadline(
        candidate.dayStart,
        policy.lateEventWindowHours,
      );
      const pastWindow = now.getTime() >= correctionDeadline.getTime();
      if (pastWindow) {
        eligibleForWorkspace.push(candidate);
      }
    }

    eligibleRanges.push({
      workspaceId,
      retentionDays: policy.rawRetentionDays,
      lateEventWindowHours: policy.lateEventWindowHours,
      retentionCutoffDate: formatUtcDate(retentionCutoffStart),
      correctionCutoffTime: new Date(
        now.getTime() - policy.lateEventWindowHours * 60 * 60 * 1000,
      ).toISOString(),
      earliestEligibleDate: eligibleForWorkspace[0]?.dayStr ?? null,
      latestEligibleDate:
        eligibleForWorkspace[eligibleForWorkspace.length - 1]?.dayStr ?? null,
      eligibleDayCount: eligibleForWorkspace.length,
      eligibleRawEventCount: eligibleForWorkspace.reduce((sum, c) => sum + c.rawCount, 0),
    });

    for (const candidate of candidates) {
      const existingState = await client.analyticsDayState.findUnique({
        where: {
          workspaceId_date: {
            workspaceId,
            date: candidate.dayStart,
          },
        },
      });
      const currentStatus: AnalyticsDayStatus = existingState?.status ?? "OPEN";
      const correctionDeadline = getCorrectionDeadline(
        candidate.dayStart,
        policy.lateEventWindowHours,
      );
      const pastWindow = now.getTime() >= correctionDeadline.getTime();

      const agg = await client.dailyLinkAnalytics.aggregate({
        where: { workspaceId, date: candidate.dayStart },
        _sum: { totalClicks: true, uniqueClicks: true, botClicks: true },
      });

      const eligibleForFinalization = currentStatus === "OPEN" && pastWindow;
      const eligibleForPurge = currentStatus !== "PURGED" && pastWindow;

      days.push({
        workspaceId,
        date: candidate.dayStr,
        currentStatus,
        rawEventCount: candidate.rawCount,
        aggregateTotals: {
          totalClicks: agg._sum.totalClicks ?? 0,
          uniqueClicks: agg._sum.uniqueClicks ?? 0,
          botClicks: agg._sum.botClicks ?? 0,
        },
        eligibleForFinalization,
        eligibleForPurge,
        reason: pastWindow
          ? undefined
          : `Inside late-event correction window until ${correctionDeadline.toISOString()}`,
      });

      if (!pastWindow || currentStatus === "PURGED") {
        continue;
      }

      eligibleDaysCount += 1;
      eligibleRawEventsCount += candidate.rawCount;

      if (dryRun) {
        continue;
      }

      if (daysProcessed >= maxDaysPerRun || batchesExecuted >= maxBatchesPerRun) {
        truncatedByBounds = true;
        continue;
      }

      daysProcessed += 1;

      try {
        const finalized = await finalizeAnalyticsDay(
          {
            workspaceId,
            date: candidate.dayStart,
            now,
            lateEventWindowHours: policy.lateEventWindowHours,
          },
          client,
        );

        if (!finalized.alreadyFinalized) {
          daysFinalized += 1;
        }

        if (options.onAfterFinalize) {
          await options.onAfterFinalize({ workspaceId, date: candidate.dayStart });
        }

        while (batchesExecuted < maxBatchesPerRun) {
          batchesExecuted += 1;
          const batchResult = await purgeFinalizedAnalyticsDayBatch(
            {
              workspaceId,
              date: candidate.dayStart,
              now,
              batchSize,
              rawRetentionDays: policy.rawRetentionDays,
              lateEventWindowHours: policy.lateEventWindowHours,
            },
            client,
          );
          rawEventsDeleted += batchResult.deletedCount;

          if (batchResult.status === "PURGED") {
            daysPurged += 1;
            break;
          }

          if (batchResult.deletedCount === 0) {
            break;
          }

          if (batchesExecuted >= maxBatchesPerRun) {
            truncatedByBounds = true;
            break;
          }
        }
      } catch (err) {
        errors.push({
          workspaceId,
          date: candidate.dayStr,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return {
    dryRun,
    executedAt: now.toISOString(),
    workspacesEvaluated: workspaceIds.length,
    eligibleRanges,
    days,
    summary: {
      daysFinalized,
      daysPurged,
      rawEventsDeleted,
      eligibleDaysCount,
      eligibleRawEventsCount,
      batchesExecuted,
      truncatedByBounds,
      errors,
    },
  };
}
