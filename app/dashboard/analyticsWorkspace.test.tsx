import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnalyticsOverview } from "./AnalyticsOverview";

jest.mock("recharts", () => {
    const Fake = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
    return Object.fromEntries(
        ["ResponsiveContainer", "LineChart", "Line", "BarChart", "Bar", "PieChart", "Pie",
            "Cell", "XAxis", "YAxis", "CartesianGrid", "Tooltip", "Legend"].map((name) => [name, Fake]),
    );
});

const summaryResponse = (totalClicks: number) => ({
    ok: true,
    json: async () => ({
        summary: {
            rangeDays: 30,
            totals: { totalClicks, uniqueClicks: 1, botClicks: 0 },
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

const workspaceHeader = (id: string) =>
    expect.objectContaining({ headers: { "x-workspace-id": id } });

describe("AnalyticsOverview workspace selection", () => {
    it("reloads for a new workspace and ignores the old response", async () => {
        let resolveOld!: (value: unknown) => void;
        const fetchMock = jest
            .fn()
            .mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)))
            .mockResolvedValueOnce(summaryResponse(15));
        global.fetch = fetchMock as unknown as typeof fetch;

        const { rerender } = render(<AnalyticsOverview workspaceId="ws-1" />);
        rerender(<AnalyticsOverview workspaceId="ws-2" />);

        await waitFor(() => expect(screen.getByText("15")).toBeInTheDocument());
        expect(fetchMock).toHaveBeenNthCalledWith(1, expect.any(String), workspaceHeader("ws-1"));
        expect(fetchMock).toHaveBeenNthCalledWith(2, expect.any(String), workspaceHeader("ws-2"));

        await act(async () => resolveOld(summaryResponse(999)));
        expect(screen.queryByText("999")).not.toBeInTheDocument();
    });

    it("sends the selected workspace with exports", async () => {
        const fetchMock = jest
            .fn()
            .mockResolvedValueOnce(summaryResponse(15))
            .mockResolvedValueOnce({ ok: false });
        global.fetch = fetchMock as unknown as typeof fetch;

        render(<AnalyticsOverview workspaceId="ws-2" />);

        fireEvent.keyDown(await screen.findByRole("button", { name: /Export/i }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Export CSV" }));

        expect(fetchMock).toHaveBeenLastCalledWith(
            "/api/analytics/export?format=csv&days=30",
            workspaceHeader("ws-2"),
        );
    });
});
