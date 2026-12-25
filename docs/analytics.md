# Analytics Architecture, Retention, and Exports

This document describes how LinkID collects, processes, aggregates, retains, and exports link click analytics based on the current implementation.

---

## Analytics Overview

LinkID separates **raw click events** (`ClickEvent`) from **durable daily aggregates** (`DailyLinkAnalytics`) and tracks per-day lifecycle state (`AnalyticsDayState`):

- **`ClickEvent`** stores event-level metadata (`visitorKey`, `userAgent`, `referrer`, `country`, `deviceType`, `isBot`, `isUniqueVisitor`, `createdAt`) used for 24-hour visitor deduplication, top referrer/device/country breakdowns, recent activity, and raw exports (`csv`, `raw`).
- **`DailyLinkAnalytics`** stores per-`(linkId, date)` UTC daily counters (`totalClicks`, `uniqueClicks`, `botClicks`) used for dashboard summary totals, time-series charts, per-link performance, period comparisons, and structured exports (`json`, `pdf`).
- **`AnalyticsDayState`** tracks whether each `(workspaceId, date)` UTC day is `OPEN`, `FINALIZED`, or `PURGED`, allowing old `ClickEvent` rows to be pruned without losing historical `DailyLinkAnalytics` totals.

```mermaid
flowchart TD
    Visitor["Visitor Click (Link Page / Action / POST /api/links/click)"] --> Track["trackLinkClick() in lib/analytics.ts"]
    Track --> Queue["Job Queue: analytics-click"]
    Queue --> Worker["processAnalyticsJob() (Worker / Cron)"]

    Worker --> BotCheck{"isLikelyBot(userAgent)?"}
    BotCheck -- "Yes" --> BotFields["visitorKey = null, isBot = true, isUniqueVisitor = false"]
    BotCheck -- "No" --> HashKey["getVisitorKey(ip, userAgent, acceptLanguage)"]
    HashKey --> WindowCheck{"Same linkId + visitorKey in last 24h?"}
    WindowCheck -- "No" --> UniqueTrue["isUniqueVisitor = true"]
    WindowCheck -- "Yes" --> UniqueFalse["isUniqueVisitor = false"]

    BotFields --> Tx["DB Transaction + Advisory Lock (workspaceId, UTC day)"]
    UniqueTrue --> Tx
    UniqueFalse --> Tx

    Tx --> RawTable[("ClickEvent (raw events)")]
    Tx --> DailyTable[("DailyLinkAnalytics (UTC daily totals)")]
    Tx --> LinkCounter["Link.clicks (+1 for non-bot clicks)"]

    DailyTable --> Summary["GET /api/analytics/summary & JSON/PDF Exports"]
    RawTable --> Breakdowns["Referrer / Device / Country Breakdowns & CSV/Raw Exports"]
    RawTable --> Retention["Retention Job (OPEN -> FINALIZED -> PURGED)"]
    Retention -. "Deletes old ClickEvent rows; keeps DailyLinkAnalytics" .-> RawTable
```

---

## Click Collection

Click events are recorded from three entry points, all of which call `trackLinkClick()` in `lib/analytics.ts`:

1. **Public link redirect page** (`app/[username]/[platform]/page.tsx`)
2. **Public link server action** (`app/[username]/[platform]/actions.ts`)
3. **Click tracking API** (`POST /api/links/click` in `app/api/links/click/route.ts`), which is rate-limited to **30 requests per minute per IP** and also enqueues a `webhook-dispatch` job when the workspace has `webhookUrl` and `webhookSecret` configured.

`trackLinkClick()` extracts request metadata without blocking the redirect on heavy aggregation:

- `user-agent`
- `referer` (falling back to `referrer`)
- `x-vercel-ip-country` (falling back to `cf-ipcountry`)
- `accept-language`
- Client IP via `getForwardedIp(headers)` (`x-real-ip`, or the first `x-forwarded-for` entry only when `x-real-ip` is a private/loopback IPv4 address)
- `occurredAt` (UTC ISO timestamp)

It then enqueues an `"analytics-click"` job in the background job queue (`enqueueJob`).

---

## Data Processing

Queued `"analytics-click"` jobs are consumed by `processAnalyticsJob()` in `lib/analytics.ts` (invoked by `scripts/worker.ts` or `GET/POST /api/jobs/analytics`).

Inside a PostgreSQL transaction protected by a per-`(workspaceId, eventDay)` advisory lock (`lockAnalyticsDay`):

1. **Day-state & late-event guards**:
   - Rejects clicks targeting a `PURGED` day (`PurgedAnalyticsDataError`).
   - Rejects clicks targeting a `FINALIZED` day unless `allowCorrection: true` is set (`FinalizedAnalyticsDayError`).
   - Rejects clicks arriving after `lateEventWindowHours` past the end of `eventDay` unless `allowCorrection: true` (`LateEventWindowExpiredError`).
2. **Bot & device classification** (`lib/analyticsUtils.ts`):
   - `isLikelyBot(userAgent)` returns `true` when `userAgent` is missing/empty or matches common bot/crawler/preview signatures (`bot`, `spider`, `crawler`, `bingpreview`, `slurp`, `duckduckbot`, `baiduspider`, `yandex`, `facebookexternalhit`, `twitterbot`, `whatsapp`, `telegrambot`, `discordbot`, `linkedinbot`, `headless`, `lighthouse`).
   - `detectDeviceType(userAgent)` classifies each event as `"unknown"`, `"tablet"`, `"mobile"`, or `"desktop"`.
3. **Visitor key & 24-hour uniqueness**:
   - For bots or requests missing `ip` or `userAgent`, `visitorKey` is `null`.
   - For non-bot requests with both `ip` and `userAgent`, `getVisitorKey()` computes a SHA-256 hash of `ANALYTICS_VISITOR_KEY_SALT|ip|userAgent|acceptLanguage` (defaulting `ANALYTICS_VISITOR_KEY_SALT` to `"linkid-default-analytics-salt"` when unset).
   - `isUniqueVisitor` is `true` only when `!isBot && visitorKey` and no prior non-bot `ClickEvent` exists for the same `(linkId, visitorKey)` within `[eventTime - 24h, eventTime]`.
4. **Persistence**:
   - Inserts a row into `ClickEvent`.
   - Upserts `DailyLinkAnalytics` for `(linkId, utcDayStart(eventTime))`, incrementing `totalClicks` (`0` for bots, `1` for humans), `uniqueClicks` (`1` if `isUniqueVisitor`), and `botClicks` (`1` if `isBot`).
   - Increments `Link.clicks` by `1` for non-bot clicks (`0` for bots).
   - If correcting a `FINALIZED` day with `allowCorrection: true`, increments `expectedTotalClicks`, `expectedUniqueClicks`, `expectedBotClicks`, and `rawEventCount` on `AnalyticsDayState`.

---

## Metric Definitions

Using a synthetic example of 5 incoming requests to a single link on `2026-06-15`:

| Event | Client | Within 24h of prior human click? | `isBot` | `isUniqueVisitor` | `totalClicks` | `uniqueClicks` | `botClicks` |
|---|---|---|---|---|---|---|---|
| 1 | Visitor A (Desktop Chrome) | No | `false` | `true` | +1 | +1 | +0 |
| 2 | Visitor A (Desktop Chrome) | Yes (2 hours later) | `false` | `false` | +1 | +0 | +0 |
| 3 | Visitor B (Mobile Safari) | No | `false` | `true` | +1 | +1 | +0 |
| 4 | `Twitterbot/1.0` | N/A | `true` | `false` | +0 | +0 | +1 |
| 5 | Missing `User-Agent` | N/A | `true` | `false` | +0 | +0 | +1 |
| **Day total** | | | | | **3** | **2** | **2** |

- **Total Clicks**: Sum of `DailyLinkAnalytics.totalClicks` (non-bot clicks only).
- **Unique Visitors**: Sum of `DailyLinkAnalytics.uniqueClicks` (first non-bot click per `linkId` + `visitorKey` within a rolling 24-hour window).
- **Filtered Bot Hits**: Sum of `DailyLinkAnalytics.botClicks` (excluded from Total Clicks, Unique Visitors, `Link.clicks`, and referrer/device/country breakdowns).
- **Top Referrers / Devices / Countries**: Grouped from `ClickEvent` where `isBot = false` within the selected date range. Empty/null referrers map to `"Direct / Unknown"`, empty/null devices/countries map to `"Unknown"`, and `buildTopBreakdown()` (`lib/analyticsMath.ts`) keeps the top 8 entries and rolls the remainder into `"Other"`.
- **Period Comparison**: Computed by `computePercentChange()` only when `days` is `7`, `30`, or `90`. Compares `[start, now]` against the immediately preceding window of equal length (`previousTotals`); returns `"new"` if the previous period had `0` clicks and the current period has `> 0`, or `null` if both are `0`.

### Supported Date Ranges

`parseRangeDays()` in `lib/analyticsUtils.ts` enforces:

| `days` query parameter | Behavior |
|---|---|
| Omitted (`null` / `undefined`) | Defaults to `30` days |
| `"1"` – `"365"` | Exact base-10 integer number of UTC days (`utcDayStart(now - (days - 1))` through today) |
| `"all"` | Full available history (`days: null`, no lower date bound) |
| Any other value | Rejected with HTTP `400` (`"days must be between 1 and 365, or 'all'"`) |

The dashboard UI (`app/dashboard/AnalyticsOverview.tsx`) exposes `7`, `30`, `90`, and `all` in its range selector.

---

## Aggregation and Retention

Raw `ClickEvent` rows and `DailyLinkAnalytics` aggregates serve different lifecycles:

- **Retention policy (`AnalyticsRetentionPolicy`)**: Disabled by default (`enabled: false`, `rawRetentionDays: null`, `lateEventWindowHours: 24`). Owners can configure a workspace policy via `GET/PUT /api/analytics/retention` (`rawRetentionDays` in `1..3650`, `lateEventWindowHours` in `0..720`), or defaults can be supplied via `ANALYTICS_RAW_RETENTION_DAYS` and `ANALYTICS_LATE_EVENT_WINDOW_HOURS`.
- **Day-state lifecycle (`AnalyticsDayState`)**:
  - `OPEN`: Raw events are present; late events within `lateEventWindowHours` and recomputation (`recomputeDailyAnalyticsForDate`) are permitted.
  - `FINALIZED`: Rebuilt and verified under a PostgreSQL advisory lock, recording `expectedTotalClicks`, `expectedUniqueClicks`, `expectedBotClicks`, and `rawEventCount`.
  - `PURGED`: All `ClickEvent` rows for that `(workspaceId, date)` have been deleted in bounded batches (`DEFAULT_PURGE_BATCH_SIZE = 500`, max `5000`), while `DailyLinkAnalytics` remains untouched.

### Why Raw Exports Can Have Fewer Records Than Aggregate Totals

Once a UTC day reaches `PURGED` status, its `ClickEvent` rows are deleted while its `DailyLinkAnalytics` rows are preserved. As a result:

- **Aggregate totals** (`summary.totals`, `clicksOverTime`, `links`, `platformPerformance`, and `json`/`pdf` exports) continue to include all historical clicks.
- **Raw exports and breakdowns** (`format=csv`, `format=raw`, `topReferrers`, `topDevices`, `topCountries`, and `recentActivity`) only reflect remaining `ClickEvent` rows and therefore contain fewer clicks than historical aggregate totals when purged days fall in the selected range.

LinkID surfaces this explicitly:

- `GET /api/analytics/summary` returns `summary.retention` (`purgedDaysCount`, `purgedDateRange`, `aggregateOnlyClicks`, `rawBackedClicks`, `detailedDimensionsExpired`, `allDetailedDimensionsExpired`), which `AnalyticsOverview.tsx` displays in a retention notice banner.
- `GET /api/analytics/export?format=csv` returns the `X-Analytics-Raw-Purged-Days` response header.
- `GET /api/analytics/export?format=raw` returns `purgedDaysCount` in its JSON payload.

For full safety invariants and batch-pruning internals, see [`docs/analytics-retention.md`](./analytics-retention.md).

---

## Analytics API Endpoints

| Endpoint | Method(s) | Auth | Purpose |
|---|---|---|---|
| `/api/links/click` | `POST` | Public (rate-limited 30/min/IP) | Enqueues an `analytics-click` job (and optional `webhook-dispatch` job) for `{ username, platform }`. |
| `/api/analytics/summary` | `GET` | Session (`resolveActiveWorkspace`) | Returns `summary` for `?days=7\|30\|90\|all` (or `1..365`). |
| `/api/analytics/export` | `GET` | Session (`resolveActiveWorkspace`) | Exports analytics in `csv`, `json`, `pdf`, or `raw` format. |
| `/api/analytics/retention` | `GET`, `PUT` | Session (`PUT` requires `OWNER`) | Reads/updates workspace retention policy and recent `AnalyticsDayState` rows (`?dryRun=true` supported on `GET`). |
| `/api/analytics/aggregate` | `POST` | `x-analytics-secret` header (`ANALYTICS_CRON_SECRET`) | Recomputes `DailyLinkAnalytics` from `ClickEvent` for 1–30 days (`mode: "safe" \| "repair"`, `skipFinalized`). |
| `/api/jobs/analytics` | `GET`, `POST` | `Authorization: Bearer <CRON_SECRET>` | Processes up to 50 queued `analytics-click` jobs per call (50s budget). |
| `/api/jobs/analytics/retention` | `GET`, `POST` | `Bearer <CRON_SECRET>` or `x-analytics-secret` | Runs bounded retention finalization and raw-click purge maintenance. |

---

## Export Formats

All exports are served by `GET /api/analytics/export` (`app/api/analytics/export/route.ts`):

| `format` | Source of truth | Respects `days`? | Response & behavior |
|---|---|---|---|
| `csv` (default) | `ClickEvent` (streamed in batches of `1000` via cursor pagination) | No (exports all retained raw events for the workspace) | `text/csv; charset=utf-8`, attachment `analytics-export.csv`, columns `Timestamp,Link Label,URL,Referrer,Country,Device Type,User Agent`, includes `X-Analytics-Raw-Purged-Days` header. |
| `json` | `getUserAnalyticsSummary()` (`DailyLinkAnalytics` + `ClickEvent` breakdowns) | Yes | `application/json`, attachment `analytics-export.json`, `{ summary }` payload. |
| `pdf` | `getUserAnalyticsSummary()` rendered via `@react-pdf/renderer` (`generateAnalyticsPDF`) | Yes | `application/pdf`, attachment `analytics-export.pdf`, `Cache-Control: private, no-store, max-age=0`. |
| `raw` | `ClickEvent` (cursor-paginated) | No (exports retained raw events for the workspace) | `application/json` with `{ clicks, nextCursor, purgedDaysCount }`; `limit` defaults to `500` (clamped to `1..2000`), `cursor` resumes from the last `id`. |

Any other `format` value returns HTTP `400` (`"Unsupported format. Use one of: csv, json, pdf, raw."`).

---

## Local Testing

Run the analytics and retention unit tests:

```bash
npx tsx --test --experimental-test-module-mocks lib/analytics.test.ts lib/analyticsUtils.test.ts lib/analyticsRetention.test.ts
```

To test end-to-end click processing and retention locally:

1. Start the app (`npm run dev`) and trigger clicks on a public link (`/<username>/<platform>` or `POST /api/links/click`).
2. Process queued `"analytics-click"` jobs with the background worker:
   ```bash
   npx tsx --conditions=react-server --env-file=.env scripts/worker.ts
   ```
   Or trigger `GET /api/jobs/analytics` with `Authorization: Bearer <CRON_SECRET>`.
3. Preview retention maintenance without modifying data:
   ```bash
   npx tsx scripts/analytics-retention.ts --dry-run --json
   ```

---

## Troubleshooting

- **Clicks aren't appearing in `/dashboard` analytics**: `trackLinkClick()` only enqueues an `"analytics-click"` job. Make sure either `scripts/worker.ts` is running or `/api/jobs/analytics` is being invoked with `CRON_SECRET`.
- **CSV / `raw` exports or breakdowns show fewer clicks than Total Clicks**: Check `summary.retention.purgedDaysCount` or the `X-Analytics-Raw-Purged-Days` response header — `ClickEvent` rows for purged UTC days have been deleted while `DailyLinkAnalytics` totals are preserved.
- **`POST /api/analytics/aggregate` returns `409 Conflict`**: Target dates include `FINALIZED` or `PURGED` days. Pass `skipFinalized: true` with `mode: "safe"` (the default) to skip them; in `mode: "repair"`, `PURGED` days still return `409` because raw `ClickEvent` rows are gone, so exclude purged dates from the repair request or use `safe` mode.
- **`GET /api/analytics/summary` or `export` returns `400`**: Verify `days` is `1`–`365` or `all`, and `format` is one of `csv`, `json`, `pdf`, `raw`.
- **Cron/maintenance endpoints return `500` or `401`**: Ensure `CRON_SECRET` and/or `ANALYTICS_CRON_SECRET` are configured in `.env` and sent in `Authorization: Bearer ...` or `x-analytics-secret`.
