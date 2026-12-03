import { render, screen, waitFor } from "@testing-library/react";
import { AnalyticsOverview } from "./AnalyticsOverview";

jest.mock("recharts", () => {
    const Fake = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
    return {
        ResponsiveContainer: Fake,
        LineChart: Fake,
        Line: Fake,
        BarChart: Fake,
        Bar: Fake,
        PieChart: Fake,
        Pie: Fake,
        Cell: Fake,
        XAxis: Fake,
        YAxis: Fake,
        CartesianGrid: Fake,
        Tooltip: Fake,
        Legend: Fake,
    };
});

describe("AnalyticsOverview retention metadata", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("distinguishes retained aggregate totals from expired detailed dimensions", async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                summary: {
                    rangeDays: 30,
                    totals: { totalClicks: 1250, uniqueClicks: 900, botClicks: 40 },
                    links: [
                        {
                            id: "link-1",
                            platform: "github",
                            label: "GitHub",
                            url: "https://github.com/example",
                            isPublic: true,
                            totalClicks: 1250,
                            uniqueClicks: 900,
                            botClicks: 40,
                        },
                    ],
                    clicksOverTime: [],
                    platformPerformance: [{ platform: "github", totalClicks: 1250, uniqueClicks: 900, linkCount: 1 }],
                    recentActivity: null,
                    comparison: null,
                    topReferrers: [],
                    topDevices: [],
                    topCountries: [],
                    retention: {
                        policyEnabled: true,
                        rawRetentionDays: 30,
                        lateEventWindowHours: 24,
                        retainedRawFrom: "2026-05-16",
                        purgedDaysCount: 10,
                        purgedDateRange: { earliest: "2026-04-01", latest: "2026-04-10" },
                        aggregateOnlyClicks: 1250,
                        rawBackedClicks: 0,
                        detailedDimensionsComplete: false,
                        detailedDimensionsExpired: true,
                        allDetailedDimensionsExpired: true,
                    },
                },
            }),
        }) as unknown as typeof fetch;

        render(<AnalyticsOverview />);

        await waitFor(() => {
            expect(screen.getByRole("status")).toBeInTheDocument();
        });

        expect(screen.getByRole("status")).toHaveTextContent(/2026-04-01 to 2026-04-10/);
        expect(screen.getByRole("status")).toHaveTextContent(/1,250 clicks/);
        expect(
            screen.getAllByText(/Detailed breakdown expired; aggregate totals remain intact above\./i),
        ).toHaveLength(3);
        expect(
            screen.getByText(/Raw click events for this range have expired; daily aggregates remain intact\./i),
        ).toBeInTheDocument();
    });

    it("explains partial retention window when recent raw clicks coexist with purged days", async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                summary: {
                    rangeDays: 90,
                    totals: { totalClicks: 400, uniqueClicks: 300, botClicks: 10 },
                    links: [],
                    clicksOverTime: [],
                    platformPerformance: [],
                    recentActivity: null,
                    comparison: null,
                    topReferrers: [{ label: "google.com", count: 100 }],
                    topDevices: [{ label: "desktop", count: 100 }],
                    topCountries: [{ label: "IN", count: 100 }],
                    retention: {
                        policyEnabled: true,
                        rawRetentionDays: 30,
                        lateEventWindowHours: 24,
                        retainedRawFrom: "2026-05-16",
                        purgedDaysCount: 5,
                        purgedDateRange: { earliest: "2026-04-10", latest: "2026-04-14" },
                        aggregateOnlyClicks: 300,
                        rawBackedClicks: 100,
                        detailedDimensionsComplete: false,
                        detailedDimensionsExpired: true,
                        allDetailedDimensionsExpired: false,
                    },
                },
            }),
        }) as unknown as typeof fetch;

        render(<AnalyticsOverview />);

        await waitFor(() => {
            expect(screen.getByRole("status")).toBeInTheDocument();
        });

        expect(screen.getByRole("status")).toHaveTextContent(/from 2026-05-16 onward/i);
        expect(screen.getByRole("status")).toHaveTextContent(/5 older days \(300 clicks\)/i);
        expect(screen.getByText("google.com")).toBeInTheDocument();
    });
});
