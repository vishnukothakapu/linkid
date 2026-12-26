import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import toast from "react-hot-toast";
import DashboardClient from "./DashboardClient";
import { RESTORE_SUCCESS_KEY } from "../../components/dashboard/VersionHistory";

jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("../components/DashboardNavbar", () => ({ DashboardNavbar: () => null }));
jest.mock("./LinkIdCard", () => ({ LinkIdCard: () => null }));
jest.mock("./AnalyticsOverview", () => ({ AnalyticsOverview: () => null }));
jest.mock("./LinksSection", () => ({ LinksSection: () => null }));
jest.mock("../../components/dashboard/LivePreview", () => ({ LivePreview: () => null }));

const MESSAGE = "Profile restored successfully!";

beforeAll(() => {
    // react-hot-toast reads it; jsdom does not implement it.
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});

beforeEach(() => sessionStorage.clear());

afterEach(() => act(() => toast.remove()));

const renderDashboard = () =>
    render(
        <StrictMode>
            <DashboardClient workspaceId="workspace-1" username="ada" initialLinks={[]} />
        </StrictMode>
    );

it("shows the restore message once after the reload and removes the marker", () => {
    sessionStorage.setItem(RESTORE_SUCCESS_KEY, "1");
    renderDashboard();

    expect(screen.getAllByText(MESSAGE)).toHaveLength(1);
    expect(sessionStorage.length).toBe(0);
});

it("shows no restore message without the marker", () => {
    renderDashboard();

    expect(screen.queryByText(MESSAGE)).toBeNull();
});

it("still renders when the browser blocks storage", () => {
    const getItem = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new DOMException("denied", "SecurityError");
    });

    try {
        expect(renderDashboard).not.toThrow();
        expect(screen.queryByText(MESSAGE)).toBeNull();
    } finally {
        getItem.mockRestore();
    }
});
