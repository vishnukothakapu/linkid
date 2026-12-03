import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import {
  runAnalyticsRetentionMaintenance,
  type RetentionMaintenanceOptions,
} from "../lib/analyticsRetention";

export type CliParseResult = {
  options: RetentionMaintenanceOptions;
  json: boolean;
  help: boolean;
};

function parsePositiveIntFlag(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flag} must be a non-negative integer`);
  }
  return Number.parseInt(raw, 10);
}

export function parseRetentionCliArgs(argv: string[]): CliParseResult {
  const options: RetentionMaintenanceOptions = {};
  let retentionDays: number | undefined;
  let lateEventWindowHours: number | undefined;
  let json = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    switch (arg) {
      case "--help":
      case "-h":
        help = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--json":
        json = true;
        break;
      case "--workspace":
        if (!next) throw new Error("--workspace requires a workspace ID");
        options.workspaceId = next;
        i += 1;
        break;
      case "--retention-days":
        if (!next) throw new Error("--retention-days requires an integer");
        retentionDays = parsePositiveIntFlag(next, "--retention-days");
        i += 1;
        break;
      case "--late-window-hours":
        if (!next) throw new Error("--late-window-hours requires an integer");
        lateEventWindowHours = parsePositiveIntFlag(next, "--late-window-hours");
        i += 1;
        break;
      case "--batch-size":
        if (!next) throw new Error("--batch-size requires an integer");
        options.batchSize = parsePositiveIntFlag(next, "--batch-size");
        i += 1;
        break;
      case "--max-batches":
        if (!next) throw new Error("--max-batches requires an integer");
        options.maxBatchesPerRun = parsePositiveIntFlag(next, "--max-batches");
        i += 1;
        break;
      case "--max-days":
        if (!next) throw new Error("--max-days requires an integer");
        options.maxDaysPerRun = parsePositiveIntFlag(next, "--max-days");
        i += 1;
        break;
      case "--now": {
        if (!next) throw new Error("--now requires an ISO timestamp");
        const parsed = new Date(next);
        if (Number.isNaN(parsed.getTime())) {
          throw new Error("--now must be a valid ISO timestamp");
        }
        options.now = parsed;
        i += 1;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (retentionDays !== undefined || lateEventWindowHours !== undefined) {
    options.policyOverride = {
      enabled: retentionDays !== undefined ? retentionDays > 0 : undefined,
      rawRetentionDays: retentionDays,
      lateEventWindowHours,
    };
  }

  return { options, json, help };
}

function printHelp() {
  console.log(
    [
      "Usage: npx tsx scripts/analytics-retention.ts [options]",
      "",
      "Options:",
      "  --dry-run                    Inspect eligible ranges/counts without modifying data",
      "  --workspace <id>             Scope to a single workspace",
      "  --retention-days <n>         Fallback retention days when workspace has no policy",
      "  --late-window-hours <n>      Fallback late-event correction window in hours",
      "  --batch-size <n>             Max raw ClickEvent rows deleted per batch (default 500)",
      "  --max-batches <n>            Max batches per run (default 20)",
      "  --max-days <n>               Max UTC days per run (default 30)",
      "  --now <iso>                  Override current timestamp (UTC)",
      "  --json                       Print JSON report",
      "  --help, -h                   Show this help text",
    ].join("\n"),
  );
}

async function main() {
  const { options, json, help } = parseRetentionCliArgs(process.argv.slice(2));
  if (help) {
    printHelp();
    return;
  }

  const connectionString =
    process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL or DIRECT_URL must be set to run analytics retention");
  }

  const pool = new pg.Pool({ connectionString });
  const client = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const report = await runAnalyticsRetentionMaintenance(options, client);
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(
        `[analytics-retention] dryRun=${report.dryRun} workspaces=${report.workspacesEvaluated} eligibleDays=${report.summary.eligibleDaysCount} eligibleRaw=${report.summary.eligibleRawEventsCount} finalized=${report.summary.daysFinalized} purged=${report.summary.daysPurged} deleted=${report.summary.rawEventsDeleted} truncated=${report.summary.truncatedByBounds}`,
      );
      for (const range of report.eligibleRanges) {
        console.log(
          `  workspace=${range.workspaceId} retentionDays=${range.retentionDays} cutoff=${range.retentionCutoffDate} range=${range.earliestEligibleDate ?? "-"}..${range.latestEligibleDate ?? "-"} eligibleDays=${range.eligibleDayCount} eligibleRaw=${range.eligibleRawEventCount}`,
        );
      }
      if (report.summary.errors.length > 0) {
        console.error("[analytics-retention] errors:", report.summary.errors);
        process.exitCode = 1;
      }
    }
  } finally {
    await client.$disconnect();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[analytics-retention] fatal:", err);
    process.exit(1);
  });
}
