import { act, render, screen, fireEvent } from "@testing-library/react";
import toast from "react-hot-toast";
import ProfilePage from "./page";

jest.mock("next-auth", () => ({ getServerSession: jest.fn().mockResolvedValue({ user: { id: "u1" } }) }));
jest.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
jest.mock("../../lib/auth", () => ({ authOptions: {} }));
jest.mock("../../lib/workspace", () => ({ resolveActiveWorkspace: jest.fn().mockResolvedValue({ id: "w1" }) }));
jest.mock("../../lib/prisma", () => ({
    __esModule: true,
    default: {
        workspace: { findUnique: jest.fn().mockResolvedValue({ id: "w1", members: [], resumeUrl: null, resumeDownloadCount: 0 }) },
        user: { findUnique: jest.fn().mockResolvedValue(null) },
    },
}));
jest.mock("../components/DashboardNavbar", () => ({ DashboardNavbar: () => null }));
jest.mock("./ProfileHeaderCard", () => ({ ProfileHeaderCard: () => null }));
jest.mock("./AccountInfoCard", () => ({ AccountInfoCard: () => null }));
jest.mock("./TwoFactorCard", () => ({ TwoFactorCard: () => null }));
jest.mock("./ThemeBuilderCard", () => ({ ThemeBuilderCard: () => null }));
jest.mock("./ProfileActionsCard", () => ({ ProfileActionsCard: () => null }));
jest.mock("./DangerZoneCard", () => ({ DangerZoneCard: () => null }));

beforeAll(() => {
    // jsdom has no matchMedia; react-hot-toast reads it to draw a toast.
    window.matchMedia = () => ({ matches: false }) as MediaQueryList;
});

// The toast store is module-level and outlives a render.
afterEach(() => act(() => toast.remove()));

describe("ProfilePage toasts", () => {
    it("shows a card's toast on the page, once", async () => {
        render(await ProfilePage());

        fireEvent.change(screen.getByRole("textbox", { name: "Resume URL" }), { target: { value: "https://example.com/x" } });
        fireEvent.click(screen.getByRole("button", { name: "Save Resume URL" }));

        expect(await screen.findAllByText("Please enter a valid URL (must end with .pdf, .doc, or .docx)")).toHaveLength(1);
    });
});
