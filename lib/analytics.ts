import {
    detectDeviceType,
    formatUtcDate,
    getForwardedIp,
    getVisitorKey,
    isLikelyBot,
    utcDayEndExclusive,
    utcDayShift,
    utcDayStart,
} from "@/lib/analyticsUtils";
import { enqueueJob } from "@/lib/jobs";
import prisma from "@/lib/prisma";
import { computePercentChange, buildTopBreakdown } from "@/lib/analyticsMath";
import {
    FinalizedAnalyticsDayError,
    LateEventWindowExpiredError,
    PurgedAnalyticsDataError,
    aggregateRawEventsForWorkspaceDay,
    getCorrectionDeadline,
    lockAnalyticsDay,
    readDailyAnalyticsTotals,
    resolveWorkspaceRetentionPolicy,
    writeRebuiltDailyAnalyticsForWorkspaceDay,
    type EffectiveRetentionPolicy,
} from "@/lib/analyticsRetention";
import type { AnalyticsDayStatus } from "@prisma/client";


const UNIQUE_VISITOR_WINDOW_HOURS = 24;

type PeriodComparison = {
    previousTotals: {
        totalClicks: number;
        uniqueClicks: number;
    };
    totalClicksChangePercent: number | "new" | null;
    uniqueClicksChangePercent: number | "new" | null;
};




type TrackClickInput = {
    linkId: string;
    workspaceId: string;
    headers: Headers;
};

export type AnalyticsJobPayload = {
    linkId: string;
    workspaceId?: string;
    userId?: string;
    userAgent: string | null;
    referrer: string | null;
    country: string | null;
    acceptLanguage: string | null;
    ip: string | null;
    occurredAt?: string | null;
};

export type ProcessAnalyticsJobOptions = {
    now?: Date;
    allowCorrection?: boolean;
    lateEventWindowHours?: number;
};

export async function trackLinkClick(input: TrackClickInput): Promise<void> {
    const { linkId, workspaceId, headers } = input;

    const userAgent = headers.get("user-agent");
    const referrer = headers.get("referer") ?? headers.get("referrer");
    const country = headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry");
    const acceptLanguage = headers.get("accept-language");
    const ip = getForwardedIp(headers);

    const jobPayload: AnalyticsJobPayload = {
        linkId,
        workspaceId,
        userAgent,
        referrer,
        country,
        acceptLanguage,
        ip,
        occurredAt: new Date().toISOString(),
    };

    await enqueueJob("analytics-click", jobPayload);
}

export async function processAnalyticsJob(
    payload: AnalyticsJobPayload,
    options?: ProcessAnalyticsJobOptions,
): Promise<void> {
    const { linkId, userAgent, referrer, country, acceptLanguage, ip } = payload;
    const now = options?.now ?? new Date();
    const parsedOccurredAt = payload.occurredAt ? new Date(payload.occurredAt) : now;
    const eventTime = Number.isNaN(parsedOccurredAt.getTime()) ? now : parsedOccurredAt;

    let effectiveWorkspaceId = payload.workspaceId;
    if (!effectiveWorkspaceId) {
        const link = await prisma.link.findUnique({
            where: { id: linkId },
            select: { workspaceId: true },
        });
        effectiveWorkspaceId = link?.workspaceId;
    }

    if (!effectiveWorkspaceId) {
        console.error(`processAnalyticsJob: Could not resolve workspaceId for link ${linkId}`);
        return;
    }

    const workspaceId = effectiveWorkspaceId;

    const isBot = isLikelyBot(userAgent);
    const deviceType = detectDeviceType(userAgent);
    const visitorKey = isBot
        ? null
        : getVisitorKey({
              ip,
              userAgent,
              acceptLanguage,
          });

    const uniqueWindowStart = new Date(
        eventTime.getTime() - UNIQUE_VISITOR_WINDOW_HOURS * 60 * 60 * 1000,
    );
    const eventDay = utcDayStart(eventTime);
    const eventDayStr = formatUtcDate(eventDay);
    const policy = await resolveWorkspaceRetentionPolicy(prisma, workspaceId);
    const lateEventWindowHours =
        options?.lateEventWindowHours ?? policy.lateEventWindowHours;

    await prisma.$transaction(async (tx) => {
        await lockAnalyticsDay(tx, workspaceId, eventDay);

        const dayState = await tx.analyticsDayState.findUnique({
            where: {
                workspaceId_date: {
                    workspaceId,
                    date: eventDay,
                },
            },
        });

        if (dayState?.status === "PURGED" || (dayState && dayState.deletedRawCount > 0)) {
            throw new PurgedAnalyticsDataError(
                workspaceId,
                eventDayStr,
                dayState.deletedRawCount,
                `Cannot admit late click for ${eventDayStr} (workspace ${workspaceId}): raw events for that day have already been purged.`,
            );
        }

        if (dayState?.status === "FINALIZED" && !options?.allowCorrection) {
            throw new FinalizedAnalyticsDayError(
                workspaceId,
                eventDayStr,
                dayState.status,
                `Cannot admit late click for ${eventDayStr} (workspace ${workspaceId}): day is already finalized.`,
            );
        }

        const correctionDeadline = getCorrectionDeadline(eventDay, lateEventWindowHours);
        if (now.getTime() > correctionDeadline.getTime() && !options?.allowCorrection) {
            throw new LateEventWindowExpiredError(workspaceId, eventDayStr, correctionDeadline);
        }

        const existingRecentClick =
            !isBot && visitorKey
                ? await tx.clickEvent.findFirst({
                      where: {
                          linkId,
                          visitorKey,
                          isBot: false,
                          createdAt: {
                              gte: uniqueWindowStart,
                              lte: eventTime,
                          },
                      },
                      select: { id: true },
                  })
                : null;

        const isUniqueVisitor = Boolean(!isBot && visitorKey && !existingRecentClick);

        await tx.clickEvent.create({
            data: {
                linkId,
                workspaceId,
                visitorKey,
                userAgent,
                referrer,
                country,
                deviceType,
                isBot,
                isUniqueVisitor,
                createdAt: eventTime,
            },
        });

        await tx.dailyLinkAnalytics.upsert({
            where: {
                linkId_date: {
                    linkId,
                    date: eventDay,
                },
            },
            update: {
                totalClicks: { increment: isBot ? 0 : 1 },
                uniqueClicks: { increment: isUniqueVisitor ? 1 : 0 },
                botClicks: { increment: isBot ? 1 : 0 },
            },
            create: {
                linkId,
                workspaceId,
                date: eventDay,
                totalClicks: isBot ? 0 : 1,
                uniqueClicks: isUniqueVisitor ? 1 : 0,
                botClicks: isBot ? 1 : 0,
            },
        });

        await tx.link.update({
            where: { id: linkId },
            data: { clicks: { increment: isBot ? 0 : 1 } },
        });

        if (dayState?.status === "FINALIZED" && options?.allowCorrection) {
            await tx.analyticsDayState.update({
                where: { id: dayState.id },
                data: {
                    expectedTotalClicks: { increment: isBot ? 0 : 1 },
                    expectedUniqueClicks: { increment: isUniqueVisitor ? 1 : 0 },
                    expectedBotClicks: { increment: isBot ? 1 : 0 },
                    rawEventCount: { increment: 1 },
                    lastVerifiedAt: now,
                },
            });
        }
    });
}

export type RecomputeDailyAnalyticsOptions = {
    workspaceId?: string;
    mode?: "safe" | "repair";
    skipFinalized?: boolean;
};

export type RecomputeDailyAnalyticsResult = {
    rows: number;
    workspacesRecomputed: number;
    skippedFinalized: Array<{
        workspaceId: string;
        date: string;
        status: AnalyticsDayStatus;
    }>;
};

export async function recomputeDailyAnalyticsForDate(
    date: Date,
    options: RecomputeDailyAnalyticsOptions = {},
): Promise<RecomputeDailyAnalyticsResult> {
    const start = utcDayStart(date);
    const endExclusive = utcDayEndExclusive(start);
    const dateStr = formatUtcDate(start);
    const mode = options.mode ?? "safe";
    const skipFinalized = Boolean(options.skipFinalized);

    let targetWorkspaceIds: string[];
    if (options.workspaceId) {
        targetWorkspaceIds = [options.workspaceId];
    } else {
        const [eventWorkspaces, dailyWorkspaces, stateWorkspaces] = await Promise.all([
            prisma.clickEvent.findMany({
                where: { createdAt: { gte: start, lt: endExclusive } },
                distinct: ["workspaceId"],
                select: { workspaceId: true },
            }),
            prisma.dailyLinkAnalytics.findMany({
                where: { date: start },
                distinct: ["workspaceId"],
                select: { workspaceId: true },
            }),
            prisma.analyticsDayState.findMany({
                where: { date: start },
                distinct: ["workspaceId"],
                select: { workspaceId: true },
            }),
        ]);

        const set = new Set<string>();
        for (const row of eventWorkspaces) set.add(row.workspaceId);
        for (const row of dailyWorkspaces) set.add(row.workspaceId);
        for (const row of stateWorkspaces) set.add(row.workspaceId);
        targetWorkspaceIds = Array.from(set).sort();
    }

    // Fail fast before mutating any workspace if safe mode forbids finalized/purged ranges.
    if (!skipFinalized && targetWorkspaceIds.length > 0) {
        const states = await prisma.analyticsDayState.findMany({
            where: {
                workspaceId: { in: targetWorkspaceIds },
                date: start,
            },
        });

        for (const state of states) {
            if (state.status === "PURGED" || state.deletedRawCount > 0) {
                throw new PurgedAnalyticsDataError(state.workspaceId, dateStr, state.deletedRawCount);
            }
            if (state.status === "FINALIZED" && mode !== "repair") {
                throw new FinalizedAnalyticsDayError(state.workspaceId, dateStr, state.status);
            }
        }
    }

    let rows = 0;
    let workspacesRecomputed = 0;
    const skippedFinalized: RecomputeDailyAnalyticsResult["skippedFinalized"] = [];

    for (const workspaceId of targetWorkspaceIds) {
        const outcome = await prisma.$transaction(async (tx) => {
            await lockAnalyticsDay(tx, workspaceId, start);

            const dayState = await tx.analyticsDayState.findUnique({
                where: {
                    workspaceId_date: {
                        workspaceId,
                        date: start,
                    },
                },
            });

            if (dayState?.status === "PURGED" || (dayState && dayState.deletedRawCount > 0)) {
                if (skipFinalized && mode !== "repair") {
                    return { skipped: dayState.status, updatedRows: 0 };
                }
                throw new PurgedAnalyticsDataError(workspaceId, dateStr, dayState.deletedRawCount);
            }

            if (dayState?.status === "FINALIZED" && mode !== "repair") {
                if (skipFinalized) {
                    return { skipped: dayState.status, updatedRows: 0 };
                }
                throw new FinalizedAnalyticsDayError(workspaceId, dateStr, dayState.status);
            }

            const { counters, totals } = await aggregateRawEventsForWorkspaceDay(
                tx,
                workspaceId,
                start,
            );
            const updatedRows = await writeRebuiltDailyAnalyticsForWorkspaceDay(
                tx,
                workspaceId,
                start,
                counters,
            );

            if (dayState?.status === "FINALIZED" && mode === "repair") {
                const verifiedTotals = await readDailyAnalyticsTotals(tx, workspaceId, start);
                await tx.analyticsDayState.update({
                    where: { id: dayState.id },
                    data: {
                        expectedTotalClicks: verifiedTotals.totalClicks,
                        expectedUniqueClicks: verifiedTotals.uniqueClicks,
                        expectedBotClicks: verifiedTotals.botClicks,
                        rawEventCount: totals.rawEventCount,
                        lastVerifiedAt: new Date(),
                        lastError: null,
                    },
                });
            }

            return { skipped: null, updatedRows };
        });

        if (outcome.skipped) {
            skippedFinalized.push({
                workspaceId,
                date: dateStr,
                status: outcome.skipped,
            });
        } else {
            rows += outcome.updatedRows;
            workspacesRecomputed += 1;
        }
    }

    return { rows, workspacesRecomputed, skippedFinalized };
}

export type AnalyticsRetentionMetadata = {
    policyEnabled: boolean;
    rawRetentionDays: number | null;
    lateEventWindowHours: number;
    retainedRawFrom: string | null;
    purgedDaysCount: number;
    purgedDateRange: {
        earliest: string | null;
        latest: string | null;
    };
    aggregateOnlyClicks: number;
    rawBackedClicks: number;
    detailedDimensionsComplete: boolean;
    detailedDimensionsExpired: boolean;
    allDetailedDimensionsExpired: boolean;
};

export function buildAnalyticsRetentionMetadata(params: {
    policy: EffectiveRetentionPolicy;
    purgedDays: Array<{ date: Date; expectedTotalClicks: number }>;
    totalClicks: number;
    rawNonBotClicks: number;
    now?: Date;
}): AnalyticsRetentionMetadata {
    const now = params.now ?? new Date();
    const purgedDaysCount = params.purgedDays.length;
    const earliest = purgedDaysCount > 0 ? formatUtcDate(params.purgedDays[0].date) : null;
    const latest =
        purgedDaysCount > 0
            ? formatUtcDate(params.purgedDays[purgedDaysCount - 1].date)
            : null;
    const aggregateOnlyClicks = params.purgedDays.reduce(
        (sum, day) => sum + day.expectedTotalClicks,
        0,
    );
    const retainedRawFrom =
        params.policy.enabled && params.policy.rawRetentionDays !== null
            ? formatUtcDate(utcDayShift(utcDayStart(now), -params.policy.rawRetentionDays))
            : null;

    return {
        policyEnabled: params.policy.enabled,
        rawRetentionDays: params.policy.rawRetentionDays,
        lateEventWindowHours: params.policy.lateEventWindowHours,
        retainedRawFrom,
        purgedDaysCount,
        purgedDateRange: {
            earliest,
            latest,
        },
        aggregateOnlyClicks,
        rawBackedClicks: params.rawNonBotClicks,
        detailedDimensionsComplete: purgedDaysCount === 0,
        detailedDimensionsExpired: purgedDaysCount > 0,
        allDetailedDimensionsExpired:
            purgedDaysCount > 0 && params.rawNonBotClicks === 0 && params.totalClicks > 0,
    };
}

export type WorkspaceAnalyticsSummary = Awaited<ReturnType<typeof getWorkspaceAnalyticsSummary>>;
export type UserAnalyticsSummary = WorkspaceAnalyticsSummary;

export async function getWorkspaceAnalyticsSummary(input: {
    workspaceId: string;
    days: number | null;
}) {
    const rangeDays = input.days === null
        ? null
        : Math.max(1, Math.min(365, input.days));

    const start = rangeDays === null
        ? null
        : utcDayStart(new Date(Date.now() - (rangeDays - 1) * 24 * 60 * 60 * 1000));

    const previousStart = rangeDays === null || start === null
        ? null
        : utcDayStart(new Date(start.getTime() - rangeDays * 24 * 60 * 60 * 1000));

    const allowedComparison = rangeDays === 7 || rangeDays === 30 || rangeDays === 90;

    const [
        totals,
        perLink,
        clicksOverTimeRaw,
        recentActivityEvent,
        previousTotals,
        referrerGroups,
        deviceGroups,
        countryGroups,
        retentionPolicy,
        purgedDays,
    ] = await Promise.all([
        prisma.dailyLinkAnalytics.aggregate({
            where: {
                workspaceId: input.workspaceId,
                ...(start !== null && { date: { gte: start } }),
            },
            _sum: {
                totalClicks: true,
                uniqueClicks: true,
                botClicks: true,
            },
        }),
        prisma.dailyLinkAnalytics.groupBy({
            by: ["linkId"],
            where: {
                workspaceId: input.workspaceId,
                ...(start !== null && { date: { gte: start } }),
            },
            _sum: {
                totalClicks: true,
                uniqueClicks: true,
                botClicks: true,
            },
        }),
        prisma.dailyLinkAnalytics.groupBy({
            by: ["date"],
            where: {
                workspaceId: input.workspaceId,
                ...(start !== null && { date: { gte: start } }),
            },
            _sum: {
                totalClicks: true,
                uniqueClicks: true,
                botClicks: true,
            },
            orderBy: { date: "asc" },
        }),
        prisma.clickEvent.findFirst({
            where: {
                workspaceId: input.workspaceId,
                ...(start !== null && { createdAt: { gte: start } }),
            },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                linkId: true,
                country: true,
                deviceType: true,
                isBot: true,
                createdAt: true,
                link: {
                    select: { platform: true, label: true },
                },
            },
        }),
        previousStart !== null && start !== null && allowedComparison
            ? prisma.dailyLinkAnalytics.aggregate({
                  where: {
                      workspaceId: input.workspaceId,
                      date: { gte: previousStart, lt: start },
                  },
                  _sum: { totalClicks: true, uniqueClicks: true },
              })
            : Promise.resolve(null),
        prisma.clickEvent.groupBy({
            by: ["referrer"],
            where: {
                workspaceId: input.workspaceId,
                isBot: false,
                ...(start !== null && { createdAt: { gte: start } }),
            },
            _count: { _all: true },
        }),
        prisma.clickEvent.groupBy({
            by: ["deviceType"],
            where: {
                workspaceId: input.workspaceId,
                isBot: false,
                ...(start !== null && { createdAt: { gte: start } }),
            },
            _count: { _all: true },
        }),
        prisma.clickEvent.groupBy({
            by: ["country"],
            where: {
                workspaceId: input.workspaceId,
                isBot: false,
                ...(start !== null && { createdAt: { gte: start } }),
            },
            _count: { _all: true },
        }),
        resolveWorkspaceRetentionPolicy(prisma, input.workspaceId),
        prisma.analyticsDayState.findMany({
            where: {
                workspaceId: input.workspaceId,
                status: "PURGED",
                ...(start !== null && { date: { gte: start } }),
            },
            orderBy: { date: "asc" },
            select: {
                date: true,
                expectedTotalClicks: true,
            },
        }),
    ]);

    const clicksOverTime = clicksOverTimeRaw.map((entry) => ({
        date: entry.date,
        totalClicks: entry._sum.totalClicks ?? 0,
        uniqueClicks: entry._sum.uniqueClicks ?? 0,
        botClicks: entry._sum.botClicks ?? 0,
    }));

    const recentActivity = recentActivityEvent
        ? {
              id: recentActivityEvent.id,
              linkId: recentActivityEvent.linkId,
              platform: recentActivityEvent.link.platform,
              label: recentActivityEvent.link.label,
              country: recentActivityEvent.country,
              deviceType: recentActivityEvent.deviceType,
              isBot: recentActivityEvent.isBot,
              createdAt: recentActivityEvent.createdAt,
          }
        : null;

    const comparison: PeriodComparison | null = previousTotals
        ? {
              previousTotals: {
                  totalClicks: previousTotals._sum.totalClicks ?? 0,
                  uniqueClicks: previousTotals._sum.uniqueClicks ?? 0,
              },
              totalClicksChangePercent: computePercentChange(
                  totals._sum.totalClicks ?? 0,
                  previousTotals._sum.totalClicks ?? 0
              ),
              uniqueClicksChangePercent: computePercentChange(
                  totals._sum.uniqueClicks ?? 0,
                  previousTotals._sum.uniqueClicks ?? 0
              ),
          }
        : null;

    const topReferrers = buildTopBreakdown(
        referrerGroups.map((g) => ({ key: g.referrer, count: g._count._all })),
        "Direct / Unknown"
    );

    const topDevices = buildTopBreakdown(
        deviceGroups.map((g) => ({ key: g.deviceType, count: g._count._all })),
        "Unknown"
    );

    const topCountries = buildTopBreakdown(
        countryGroups.map((g) => ({ key: g.country, count: g._count._all })),
        "Unknown"
    );

    const rawNonBotClicks = referrerGroups.reduce((sum, g) => sum + g._count._all, 0);
    const totalClicks = totals._sum.totalClicks ?? 0;
    const retention = buildAnalyticsRetentionMetadata({
        policy: retentionPolicy,
        purgedDays,
        totalClicks,
        rawNonBotClicks,
    });

    if (perLink.length === 0) {
        return {
            rangeDays,
            totals: {
                totalClicks: 0,
                uniqueClicks: 0,
                botClicks: 0,
            },
            links: [],
            clicksOverTime: [],
            platformPerformance: [],
            recentActivity: null,
            comparison,
            topReferrers,
            topDevices,
            topCountries,
            retention,
        };
    }

    const links = await prisma.link.findMany({
        where: {
            id: {
                in: perLink.map((entry) => entry.linkId),
            },
        },
        select: {
            id: true,
            platform: true,
            label: true,
            url: true,
            isPublic: true,
        },
    });

    const linksById = new Map(links.map((link) => [link.id, link]));

    const resolvedLinks = perLink
        .map((entry) => {
            const link = linksById.get(entry.linkId);
            if (!link) return null;

            return {
                id: link.id,
                platform: link.platform,
                label: link.label,
                url: link.url,
                isPublic: link.isPublic,
                totalClicks: entry._sum.totalClicks ?? 0,
                uniqueClicks: entry._sum.uniqueClicks ?? 0,
                botClicks: entry._sum.botClicks ?? 0,
            };
        })
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
        .sort((a, b) => b.totalClicks - a.totalClicks);

    const platformPerformanceMap = new Map<
        string,
        { platform: string; totalClicks: number; uniqueClicks: number; linkCount: number }
    >();

    for (const link of resolvedLinks) {
        const current = platformPerformanceMap.get(link.platform) ?? {
            platform: link.platform,
            totalClicks: 0,
            uniqueClicks: 0,
            linkCount: 0,
        };

        current.totalClicks += link.totalClicks;
        current.uniqueClicks += link.uniqueClicks;
        current.linkCount += 1;

        platformPerformanceMap.set(link.platform, current);
    }

    const platformPerformance = Array.from(platformPerformanceMap.values()).sort(
        (a, b) => b.totalClicks - a.totalClicks
    );

    return {
        rangeDays,
        totals: {
            totalClicks: totals._sum.totalClicks ?? 0,
            uniqueClicks: totals._sum.uniqueClicks ?? 0,
            botClicks: totals._sum.botClicks ?? 0,
        },
        links: resolvedLinks,
        clicksOverTime,
        platformPerformance,
        recentActivity,
        comparison,
        topReferrers,
        topDevices,
        topCountries,
        retention,
    };
}

export const getUserAnalyticsSummary = getWorkspaceAnalyticsSummary;

export { parseRangeDays, type ParsedRangeDays } from "@/lib/analyticsUtils";
export {
    FinalizedAnalyticsDayError,
    PurgedAnalyticsDataError,
    LateEventWindowExpiredError,
    AnalyticsIntegrityError,
    type RetentionMaintenanceOptions,
    type RetentionMaintenanceReport,
} from "@/lib/analyticsRetention";
