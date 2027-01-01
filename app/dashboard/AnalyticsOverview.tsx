"use client";

import { AlertCircle, ChevronDown, Download, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import type { BreakdownEntry } from "@/lib/analyticsMath";
import { toPng } from "html-to-image";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

type LinkAnalytics = {
    id: string;
    platform: string;
    label: string;
    url: string;
    isPublic: boolean;
    totalClicks: number;
    uniqueClicks: number;
    botClicks: number;
};

type ClicksOverTimePoint = {
    date: string;
    totalClicks: number;
    uniqueClicks: number;
    botClicks: number;
};

type PlatformPerformanceEntry = {
    platform: string;
    totalClicks: number;
    uniqueClicks: number;
    linkCount: number;
};

type RecentActivity = {
    id: string;
    linkId: string;
    platform: string;
    label: string;
    country: string | null;
    deviceType: string | null;
    isBot: boolean;
    createdAt: string;
} | null;

type PeriodComparison = {
    previousTotals: {
        totalClicks: number;
        uniqueClicks: number;
    };
    totalClicksChangePercent: number | "new" | null;
    uniqueClicksChangePercent: number | "new" | null;
} | null;

type AnalyticsRetention = {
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

type AnalyticsSummary = {
    rangeDays: number | null;
    totals: {
        totalClicks: number;
        uniqueClicks: number;
        botClicks: number;
    };
    links: LinkAnalytics[];
    clicksOverTime: ClicksOverTimePoint[];
    platformPerformance: PlatformPerformanceEntry[];
    recentActivity: RecentActivity;
    comparison: PeriodComparison;
    topReferrers: BreakdownEntry[];
    topDevices: BreakdownEntry[];
    topCountries: BreakdownEntry[];
    retention?: AnalyticsRetention;
};

const PIE_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ec4899", "#06b6d4", "#a855f7", "#ef4444"];

function formatTrend(change: number | "new" | null | undefined) {
    if (change === null || change === undefined) return null;
    if (change === "new") {
        return { text: "New", className: "text-muted-foreground" };
    }
    const rounded = Math.round(change);
    if (rounded > 0) return { text: `+${rounded}%`, className: "text-green-600" };
    if (rounded < 0) return { text: `${rounded}%`, className: "text-red-600" };
    return { text: "0%", className: "text-muted-foreground" };
}

function BreakdownList({
    entries,
    expiredOnly = false,
}: {
    entries: BreakdownEntry[];
    expiredOnly?: boolean;
}) {
    if (entries.length === 0) {
        if (expiredOnly) {
            return (
                <p className="text-sm text-muted-foreground">
                    Detailed breakdown expired; aggregate totals remain intact above.
                </p>
            );
        }
        return <p className="text-sm text-muted-foreground">No data yet.</p>;
    }

    const max = Math.max(...entries.map((e) => e.count));

    return (
        <div className="space-y-2">
            {entries.map((entry) => (
                <div key={entry.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                        <span className="truncate pr-2 font-medium">{entry.label}</span>
                        <span className="shrink-0 text-muted-foreground">
                            {entry.count.toLocaleString()}
                        </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted">
                        <div
                            className="h-1.5 rounded-full bg-indigo-500"
                            style={{ width: `${max > 0 ? (entry.count / max) * 100 : 0}%` }}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function AnalyticsOverview({ workspaceId }: { workspaceId: string }) {
    const [days, setDays] = useState<"7" | "30" | "90" | "all">("30");
    const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [retryCount, setRetryCount] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const controller = new AbortController();

        setLoading(true);
        setError(null);
        setSummary(null);

        async function loadSummary() {
            try {
                const response = await fetch(`/api/analytics/summary?days=${days}`, {
                    signal: controller.signal,
                    headers: { "x-workspace-id": workspaceId },
                });

                if (!response.ok) {
                    let message = `Failed to load analytics (HTTP ${response.status}).`;
                    try {
                        const errBody = (await response.json()) as { error?: unknown };
                        if (typeof errBody?.error === "string" && errBody.error.trim()) {
                            message = errBody.error;
                        }
                    } catch {
                        // Ignore non-JSON error bodies and keep status fallback message.
                    }
                    throw new Error(message);
                }

                const payload = (await response.json()) as { summary?: AnalyticsSummary };
                if (
                    !payload ||
                    typeof payload !== "object" ||
                    !payload.summary ||
                    typeof payload.summary.totals?.totalClicks !== "number"
                ) {
                    throw new Error("Received invalid analytics data.");
                }

                if (!cancelled) {
                    setSummary(payload.summary);
                }
            } catch (err) {
                if (
                    cancelled ||
                    controller.signal.aborted ||
                    (err instanceof Error && err.name === "AbortError")
                ) {
                    return;
                }

                setSummary(null);
                setError(
                    err instanceof Error && err.message
                        ? err.message
                        : "Unable to load analytics. Please try again."
                );
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadSummary();

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [days, retryCount, workspaceId]);

    const downloadExport = async (url: string, filename: string) => {
        const res = await fetch(url, { headers: { "x-workspace-id": workspaceId } });
        if (!res.ok) return;
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        URL.revokeObjectURL(objectUrl);
        document.body.removeChild(link);
    };

    const exportToCSV = () =>
        downloadExport(
            `/api/analytics/export?format=csv&days=${days}`,
            "analytics-export.csv"
        );

    const exportToJSON = () =>
        downloadExport(
            `/api/analytics/export?format=json&days=${days}`,
            "analytics-export.json"
        );

    const exportToPDF = () =>
        downloadExport(
            `/api/analytics/export?format=pdf&days=${days}`,
            "analytics-export.pdf"
        );

    const cards = useMemo(() => {
        if (!summary) {
            return [
                { label: "Total Clicks", value: 0, change: null },
                { label: "Unique Visitors", value: 0, change: null },
                { label: "Filtered Bot Hits", value: 0, change: null },
            ];
        }

        return [
            {
                label: "Total Clicks",
                value: summary.totals.totalClicks,
                change: summary.comparison?.totalClicksChangePercent ?? null,
            },
            {
                label: "Unique Visitors",
                value: summary.totals.uniqueClicks,
                change: summary.comparison?.uniqueClicksChangePercent ?? null,
            },
            { label: "Filtered Bot Hits", value: summary.totals.botClicks, change: null },
        ];
    }, [summary]);

    const topLink = summary?.links?.[0] ?? null;

    const clicksOverTimeData = useMemo(() => {
        if (!summary) return [];

        return summary.clicksOverTime.map((point) => ({
            ...point,
            label: new Date(point.date).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            }),
        }));
    }, [summary]);

    const clicksPerLinkData = useMemo(() => {
        if (!summary) return [];

        return summary.links.map((link) => ({
            label: link.label.length > 18 ? `${link.label.slice(0, 18)}…` : link.label,
            totalClicks: link.totalClicks,
            uniqueClicks: link.uniqueClicks,
        }));
    }, [summary]);

    const chartRef = useRef<HTMLDivElement>(null);
    const platformChartRef = useRef<HTMLDivElement>(null);
    const clicksPerLinkChartRef = useRef<HTMLDivElement>(null);

    const handleDownloadChart = async (
        ref: React.RefObject<HTMLDivElement | null>,
        filename: string
    ) => {
        if (!ref.current) return;

        try {
            const dataUrl = await toPng(ref.current, {
                pixelRatio: 2,
                cacheBust: true,
            });

            const link = document.createElement("a");
                link.download = filename;
                link.href = dataUrl;
                link.click();
            } catch (error) {
                console.error("Failed to download analytics chart:", error);
            }
        };
    const recentActivityLabel = summary?.recentActivity
        ? new Date(summary.recentActivity.createdAt).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
          })
        : null;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Analytics Overview</h2>
                <div className="flex items-center gap-2">
                    <Select value={days} onValueChange={(v) => setDays(v as typeof days)}>
                        <SelectTrigger className="w-[130px]">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="7">Last 7 days</SelectItem>
                            <SelectItem value="30">Last 30 days</SelectItem>
                            <SelectItem value="90">Last 90 days</SelectItem>
                            <SelectItem value="all">All time</SelectItem>
                        </SelectContent>
                    </Select>
                    {!loading && !error && summary && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" size="sm" className="gap-1">
                                    <Download className="h-4 w-4" />
                                    Export
                                    <ChevronDown className="h-3 w-3" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={exportToCSV}>
                                    Export CSV
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={exportToJSON}>
                                    Export JSON
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={exportToPDF}>
                                    Export PDF
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </div>

            {error ? (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Failed to load analytics</AlertTitle>
                    <AlertDescription className="gap-3">
                        <p>{error}</p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setRetryCount((count) => count + 1)}
                            className="gap-1.5"
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Retry
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : (
                <>
            <div className="grid gap-4 md:grid-cols-4">
                {cards.map((card) => {
                    const trend = loading ? null : formatTrend(card.change);
                    return (
                        <Card key={card.label}>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium text-muted-foreground">
                                    {card.label}
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="flex items-baseline gap-2">
                                    <p className="text-2xl font-bold">
                                        {loading ? "—" : card.value.toLocaleString()}
                                    </p>
                                    {trend && (
                                        <span className={`text-xs font-medium ${trend.className}`}>
                                            {trend.text}
                                        </span>
                                    )}
                                </div>
                                {trend && days !== "all" && (
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        vs. previous {`${days} days`}
                                    </p>
                                )}
                            </CardContent>
                        </Card>
                    );
                })}
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Top Performing Link
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-2xl font-bold">—</p>
                        ) : topLink ? (
                            <>
                                <p className="truncate text-2xl font-bold">{topLink.label}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    {topLink.platform} · {topLink.totalClicks.toLocaleString()} clicks
                                </p>
                            </>
                        ) : (
                            <p className="text-2xl font-bold">—</p>
                        )}
                    </CardContent>
                </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Clicks Over Time
                        </CardTitle>

                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                                handleDownloadChart(chartRef, "linkid-growth-chart.png")
                            }
                            disabled={loading || clicksOverTimeData.length === 0}
                            aria-label="Download clicks over time chart"
                            title="Download chart"
                        >
                            <Download className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : clicksOverTimeData.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No click data yet.</p>
                        ) : (
                            <div ref={chartRef} className="bg-background p-2">
                                <ResponsiveContainer width="100%" height={280}>
                                    <LineChart data={clicksOverTimeData}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="label" fontSize={12} />
                                        <YAxis allowDecimals={false} fontSize={12} />
                                        <Tooltip />
                                        <Legend />
                                        <Line
                                            type="monotone"
                                            dataKey="totalClicks"
                                            name="Total Clicks"
                                            stroke="#6366f1"
                                            strokeWidth={2}
                                            dot={false}
                                        />
                                        <Line
                                            type="monotone"
                                            dataKey="uniqueClicks"
                                            name="Unique Clicks"
                                            stroke="#22c55e"
                                            strokeWidth={2}
                                            dot={false}
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Platform Performance
                        </CardTitle>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                                handleDownloadChart(
                                    platformChartRef,
                                    "linkid-platform-performance.png"
                                )
                            }
                            disabled={
                                loading ||
                                !summary ||
                                summary.platformPerformance.length === 0
                            }
                            aria-label="Download platform performance chart"
                            title="Download chart"
                        >
                        <Download className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : !summary || summary.platformPerformance.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No platform data yet.</p>
                        ) : (
                            <div ref={platformChartRef} className="bg-background p-2">
                                <ResponsiveContainer width="100%" height={280}>
                                    <PieChart>
                                        <Pie
                                            data={summary.platformPerformance}
                                            dataKey="totalClicks"
                                            nameKey="platform"
                                            cx="50%"
                                            cy="50%"
                                            outerRadius={90}
                                            label={(entry) => String(entry.name ?? "")}
                                        >
                                            {summary.platformPerformance.map((entry, index) => (
                                                <Cell
                                                    key={entry.platform}
                                                    fill={PIE_COLORS[index % PIE_COLORS.length]}
                                                />
                                            ))}
                                        </Pie>
                                        <Tooltip />
                                        <Legend />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                        Clicks Per Link
                    </CardTitle>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                            handleDownloadChart(
                                clicksPerLinkChartRef,
                                "linkid-clicks-per-link.png"
                            )
                        }
                        disabled={loading || clicksPerLinkData.length === 0}
                        aria-label="Download clicks per link chart"
                        title="Download chart"
                    >
                        <Download className="h-4 w-4" />
                    </Button>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <p className="text-sm text-muted-foreground">Loading…</p>
                    ) : clicksPerLinkData.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No links yet.</p>
                    ) : (
                        <div ref={clicksPerLinkChartRef} className="bg-background p-2">
                            <ResponsiveContainer
                                width="100%"
                                height={Math.max(240, clicksPerLinkData.length * 40)}
                            >
                                <BarChart data={clicksPerLinkData} layout="vertical">
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis type="number" allowDecimals={false} fontSize={12} />
                                    <YAxis
                                        type="category"
                                        dataKey="label"
                                        width={140}
                                        fontSize={12}
                                    />
                                    <Tooltip />
                                    <Legend />
                                    <Bar dataKey="totalClicks" name="Total Clicks" fill="#6366f1" />
                                    <Bar dataKey="uniqueClicks" name="Unique Clicks" fill="#22c55e" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </CardContent>
            </Card>

            {!loading && summary?.retention?.detailedDimensionsExpired && (
                <div
                    role="status"
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-foreground"
                >
                    {summary.retention.allDetailedDimensionsExpired ? (
                        <p>
                            Detailed dimensions (referrers, devices, countries) have expired after
                            raw-click retention
                            {summary.retention.purgedDateRange.earliest &&
                            summary.retention.purgedDateRange.latest
                                ? ` (${summary.retention.purgedDateRange.earliest} to ${summary.retention.purgedDateRange.latest})`
                                : ""}
                            . Daily aggregate totals (
                            {summary.totals.totalClicks.toLocaleString()} clicks) remain intact.
                        </p>
                    ) : (
                        <p>
                            Detailed breakdowns cover unpurged raw clicks
                            {summary.retention.retainedRawFrom
                                ? ` from ${summary.retention.retainedRawFrom} onward`
                                : ""}
                            . {summary.retention.purgedDaysCount} older{" "}
                            {summary.retention.purgedDaysCount === 1 ? "day" : "days"} (
                            {summary.retention.aggregateOnlyClicks.toLocaleString()} clicks) are
                            retained in daily aggregate totals only.
                        </p>
                    )}
                </div>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Top Referrers
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : (
                            <BreakdownList
                                entries={summary?.topReferrers ?? []}
                                expiredOnly={summary?.retention?.allDetailedDimensionsExpired}
                            />
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Top Devices
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : (
                            <BreakdownList
                                entries={summary?.topDevices ?? []}
                                expiredOnly={summary?.retention?.allDetailedDimensionsExpired}
                            />
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                            Top Countries
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {loading ? (
                            <p className="text-sm text-muted-foreground">Loading…</p>
                        ) : (
                            <BreakdownList
                                entries={summary?.topCountries ?? []}
                                expiredOnly={summary?.retention?.allDetailedDimensionsExpired}
                            />
                        )}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                        Recent Activity
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <p className="text-sm text-muted-foreground">Loading…</p>
                    ) : !summary?.recentActivity ? (
                        <p className="text-sm text-muted-foreground">
                            {summary?.retention?.allDetailedDimensionsExpired
                                ? "Raw click events for this range have expired; daily aggregates remain intact."
                                : "No recent activity."}
                        </p>
                    ) : (
                        <div className="flex items-center justify-between text-sm">
                            <div>
                                <p className="font-medium">
                                    {summary.recentActivity.label}{" "}
                                    <span className="text-muted-foreground">
                                        ({summary.recentActivity.platform})
                                    </span>
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    {summary.recentActivity.country ?? "Unknown location"} ·{" "}
                                    {summary.recentActivity.deviceType ?? "Unknown device"}
                                    {summary.recentActivity.isBot ? " · Bot" : ""}
                                </p>
                            </div>
                            <span className="text-xs text-muted-foreground">
                                {recentActivityLabel}
                            </span>
                        </div>
                    )}
                </CardContent>
            </Card>
                </>
            )}
        </div>
    );
}