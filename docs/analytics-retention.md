# Bounded Raw-Click Retention & Daily Aggregate Finalization

## Overview

`ClickEvent` rows store detailed per-click dimensions (`referrer`, `country`, `deviceType`, `userAgent`, `visitorKey`), while `DailyLinkAnalytics` stores durable per-link UTC daily totals (`totalClicks`, `uniqueClicks`, `botClicks`).

To allow pruning old raw `ClickEvent` rows without risking silent loss or corruption of historical totals:

1. **Explicit, opt-in retention policy (`AnalyticsRetentionPolicy`)**:
   - Disabled by default (`enabled = false`, `rawRetentionDays = null`) until configured per workspace (`GET/PUT /api/analytics/retention`) or via environment (`ANALYTICS_RAW_RETENTION_DAYS`, `ANALYTICS_LATE_EVENT_WINDOW_HOURS`).
   - Enforces a configurable `lateEventWindowHours` (default `24`) correction window after each UTC day ends.

2. **Durable per-(workspace, UTC day) watermark (`AnalyticsDayState`)**:
   - `OPEN`: Raw events are retained and mutable; late events within the correction window and `recomputeDailyAnalyticsForDate` may update `DailyLinkAnalytics`.
   - `FINALIZED`: Rebuilt and verified inside a transaction under a PostgreSQL advisory lock (`analytics-day:<workspaceId>:<YYYY-MM-DD>`). Expected totals (`expectedTotalClicks`, `expectedUniqueClicks`, `expectedBotClicks`, `rawEventCount`) are durably recorded before any deletion begins.
   - `PURGED`: All raw `ClickEvent` rows for that `(workspaceId, date)` have been deleted in bounded batches while `DailyLinkAnalytics` remains intact.

3. **Safety invariants**:
   - Raw deletion only runs for `FINALIZED` days strictly older than `retentionCutoffStart` and past `lateEventWindowHours`, after verifying `DailyLinkAnalytics` sums match `AnalyticsDayState` expected totals and `remaining + deletedRawCount === rawEventCount`.
   - Crashes after finalization or mid-purge resume safely without recomputing from partial raw rows.
   - Concurrent workers serialize cleanly per `(workspaceId, date)` via `pg_advisory_xact_lock`.
   - `recomputeDailyAnalyticsForDate` refuses `FINALIZED` and `PURGED` ranges in `safe` mode (`FinalizedAnalyticsDayError` / `PurgedAnalyticsDataError`), and even `repair` mode refuses `PURGED` ranges where raw data is missing.
   - Late clicks past `lateEventWindowHours` or targeting `FINALIZED`/`PURGED` days are rejected unless `allowCorrection: true` targets an unpurged day.

4. **Maintenance worker, CLI & APIs**:
   - CLI: `npx tsx scripts/analytics-retention.ts [--dry-run] [--workspace <id>] [--retention-days <n>] [--batch-size <n>] [--max-batches <n>] [--max-days <n>] [--json]`
   - Worker job handler: `"analytics-retention"` in `scripts/worker.ts`
   - Cron endpoint: `GET/POST /api/jobs/analytics/retention`
   - Workspace policy endpoint: `GET/PUT /api/analytics/retention`
   - Analytics summary (`getWorkspaceAnalyticsSummary`) includes `retention` metadata so `AnalyticsOverview` clearly distinguishes retained daily totals from expired detailed dimensions.
