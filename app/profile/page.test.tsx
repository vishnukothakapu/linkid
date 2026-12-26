import { act, render, screen, fireEvent } from "@testing-library/react";
import toast from "react-hot-toast";
import ProfilePage from "./page";

jest.mock("next-auth", () => ({ getServerSession: jest.fn().mockResolvedValue({ user: { id: "u1" } }) }));
jest.mock("next/navigation", () => ({ redirect: jest.fn(), useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("../../lib/csrfClient", () => ({ getCsrfToken: jest.fn().mockRejectedValue(new Error("offline")) }));
jest.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
jest.mock("../../lib/auth", () => ({ authOptions: {} }));
jest.mock("../../lib/workspace", () => ({ resolveActiveWorkspace: jest.fn().mockResolvedValue({ id: "w1" }) }));
jest.mock("../../lib/prisma", () => ({
    __esModule: true,
    default: {
        workspace: { findUnique: jest.fn().mockResolvedValue({ id: "w1", members: [], resumeUrl: null, resumeDownloadCount: 0, profileDraft: { name: "Ada" } }) },
        user: { findUnique: jest.fn().mockResolvedValue(null) },
    },
}));
jest.mock("../components/DashboardNavbar", () => ({ DashboardNavbar: () => null }));
jest.mock("./ProfileHeaderCard", () => ({ ProfileHeaderCard: () => null }));
jest.mock("./AccountInfoCard", () => ({ AccountInfoCard: () => null }));
jest.mock("./TwoFactorCard", () => ({ TwoFactorCard: () => null }));
jest.mock("./ThemeBuilderCard", () => ({ ThemeBuilderCard: () => null }));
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

    it("exposes a toast to assistive tech while a dialog is open, and clicking it keeps the dialog", async () => {
        render(await ProfilePage());
        fireEvent.click(screen.getByRole("button", { name: "Publish Draft" }));
        // Radix starts listening for outside clicks in a zero timeout.
        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
        fireEvent.click(screen.getByRole("button", { name: "Publish" }));

        const message = await screen.findByText("Unable to publish profile");
        expect(screen.getByRole("status")).toContainElement(message);

        fireEvent.pointerDown(message);
        fireEvent.click(message);
        expect(screen.getByRole("dialog", { name: "Publish Draft" })).toBeInTheDocument();
    });
});
