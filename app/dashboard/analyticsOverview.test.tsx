import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

        render(<AnalyticsOverview workspaceId="ws-1" />);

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

        render(<AnalyticsOverview workspaceId="ws-1" />);

        await waitFor(() => {
            expect(screen.getByRole("status")).toBeInTheDocument();
        });

        expect(screen.getByRole("status")).toHaveTextContent(/from 2026-05-16 onward/i);
        expect(screen.getByRole("status")).toHaveTextContent(/5 older days \(300 clicks\)/i);
        expect(screen.getByText("google.com")).toBeInTheDocument();
    });

    it("shows an error state with retry when the summary API fails and recovers on retry", async () => {
        const fetchMock = jest
            .fn()
            .mockResolvedValueOnce({
                ok: false,
                status: 500,
                json: async () => ({ error: "Database unavailable" }),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    summary: {
                        rangeDays: 30,
                        totals: { totalClicks: 42, uniqueClicks: 30, botClicks: 2 },
                        links: [],
                        clicksOverTime: [],
                        platformPerformance: [],
                        recentActivity: null,
                        comparison: null,
                        topReferrers: [],
                        topDevices: [],
                        topCountries: [],
                    },
                }),
            });

        global.fetch = fetchMock as unknown as typeof fetch;

        render(<AnalyticsOverview workspaceId="ws-1" />);

        await waitFor(() => {
            expect(screen.getByRole("alert")).toBeInTheDocument();
        });

        expect(screen.getByRole("alert")).toHaveTextContent(/Database unavailable/);
        expect(screen.queryByText("Total Clicks")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

        await waitFor(() => {
            expect(screen.getByText("42")).toBeInTheDocument();
        });

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows an error state on network failure or invalid response payload", async () => {
        global.fetch = jest
            .fn()
            .mockRejectedValueOnce(new Error("Network down"))
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ unexpected: true }),
            }) as unknown as typeof fetch;

        render(<AnalyticsOverview workspaceId="ws-1" />);

        await waitFor(() => {
            expect(screen.getByRole("alert")).toHaveTextContent(/Network down/);
        });

        fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

        await waitFor(() => {
            expect(screen.getByRole("alert")).toHaveTextContent(/Received invalid analytics data\./);
        });
    });

    it("ignores stale responses when changing date ranges rapidly", async () => {
        Element.prototype.scrollIntoView = jest.fn();
        let resolveFirst!: (value: unknown) => void;
        let resolveSecond!: (value: unknown) => void;

        const firstPromise = new Promise((resolve) => {
            resolveFirst = resolve;
        });
        const secondPromise = new Promise((resolve) => {
            resolveSecond = resolve;
        });

        const fetchMock = jest
            .fn()
            .mockReturnValueOnce(firstPromise)
            .mockReturnValueOnce(secondPromise);

        global.fetch = fetchMock as unknown as typeof fetch;

        render(<AnalyticsOverview workspaceId="ws-1" />);

        // Open Radix Select via keyboard and choose "Last 7 days" while 30-day is pending.
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        fireEvent.click(await screen.findByRole("option", { name: "Last 7 days" }));

        // Resolve the newer 7-day request first.
        resolveSecond({
            ok: true,
            json: async () => ({
                summary: {
                    rangeDays: 7,
                    totals: { totalClicks: 15, uniqueClicks: 12, botClicks: 1 },
                    links: [],
                    clicksOverTime: [],
                    platformPerformance: [],
                    recentActivity: null,
                    comparison: null,
                    topReferrers: [],
                    topDevices: [],
                    topCountries: [],
                },
            }),
        });

        await waitFor(() => {
            expect(screen.getByText("15")).toBeInTheDocument();
        });

        // Resolve the older 30-day request afterwards — it must not overwrite the 7-day state.
        resolveFirst({
            ok: true,
            json: async () => ({
                summary: {
                    rangeDays: 30,
                    totals: { totalClicks: 999, uniqueClicks: 800, botClicks: 10 },
                    links: [],
                    clicksOverTime: [],
                    platformPerformance: [],
                    recentActivity: null,
                    comparison: null,
                    topReferrers: [],
                    topDevices: [],
                    topCountries: [],
                },
            }),
        });

        await waitFor(() => {
            expect(screen.getByText("15")).toBeInTheDocument();
        });
        expect(screen.queryByText("999")).not.toBeInTheDocument();
    });
});
