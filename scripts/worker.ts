import prisma from "../lib/prisma";
import { claimNextJob, processJobWithHandler, type JobPayload } from "../lib/jobs";
import {
  processAnalyticsJob,
  recomputeDailyAnalyticsForDate,
  type AnalyticsJobPayload,
} from "../lib/analytics";
import {
  runAnalyticsRetentionMaintenance,
  type RetentionMaintenanceOptions,
} from "../lib/analyticsRetention";
import { parseUtcDate } from "../lib/analyticsUtils";

import { validateWebhookUrl } from "../lib/ssrf";

const handlers: Record<string, (payload: JobPayload) => Promise<void>> = {
  "analytics-click": async (payload) => {
    const data = payload as unknown as AnalyticsJobPayload;
    await processAnalyticsJob(data);
  },
  "send-email": async (payload) => {
    console.log("[worker] send-email", payload);
  },
  "recalculate-analytics": async (payload) => {
    const data = (payload ?? {}) as Record<string, unknown>;
    if (typeof data.date === "string") {
      const parsed = parseUtcDate(data.date);
      if (!parsed) {
        throw new Error(`Invalid recalculate-analytics date: ${data.date}`);
      }
      await recomputeDailyAnalyticsForDate(parsed, {
        workspaceId: typeof data.workspaceId === "string" ? data.workspaceId : undefined,
        mode: data.mode === "repair" ? "repair" : "safe",
        skipFinalized: Boolean(data.skipFinalized),
      });
    } else {
      console.log("[worker] recalc analytics", payload);
    }
  },
  "analytics-retention": async (payload) => {
    const data = (payload ?? {}) as Record<string, unknown>;
    const options: RetentionMaintenanceOptions = {
      dryRun: Boolean(data.dryRun),
      workspaceId: typeof data.workspaceId === "string" ? data.workspaceId : undefined,
      batchSize: typeof data.batchSize === "number" ? data.batchSize : undefined,
      maxBatchesPerRun:
        typeof data.maxBatchesPerRun === "number" ? data.maxBatchesPerRun : undefined,
      maxDaysPerRun: typeof data.maxDaysPerRun === "number" ? data.maxDaysPerRun : undefined,
    };
    const report = await runAnalyticsRetentionMaintenance(options, prisma);
    console.log("[worker] analytics-retention", report.summary);
  },
  "webhook-dispatch": async (payload) => {
    const { url, signature, payload: bodyPayload } = payload as { url: string; signature: string; payload: any };
    
    // Perform SSRF validation on the destination URL before fetching
    await validateWebhookUrl(url);

    // Prevent redirects to avoid SSRF bypasses via redirection
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-linkid-signature": signature
      },
      body: JSON.stringify(bodyPayload),
      redirect: "error"
    });

    if (!res.ok) {
      throw new Error(`Webhook dispatch failed with status: ${res.status}`);
    }
  }
};

async function loop() {
  while (true) {
    try {
      const job = await claimNextJob();
      if (!job) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      console.log("[worker] claimed job", job.id, job.type);
      await processJobWithHandler(job, handlers);
    } catch (err: unknown) {
      console.error("[worker] job processing error", err);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

if (require.main === module) {
  console.log("Starting job worker...");
  loop().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
