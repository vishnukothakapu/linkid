import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ProfileDraft } from "@prisma/client";
import toast, { Toaster } from "react-hot-toast";
import { getCsrfToken } from "../../lib/csrfClient";
import { ProfileActionsCard } from "./ProfileActionsCard";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
jest.mock("../../lib/csrfClient", () => ({ getCsrfToken: jest.fn() }));

const originalFetch = global.fetch;
const fetchMock = jest.fn();

beforeAll(() => {
    // jsdom has no matchMedia; react-hot-toast reads it to draw a toast.
    window.matchMedia = () => ({ matches: false }) as MediaQueryList;
});

beforeEach(() => {
    jest.mocked(getCsrfToken).mockResolvedValue("token");
    fetchMock.mockReset();
    refresh.mockReset();
    global.fetch = fetchMock;
});

afterEach(() => {
    // The toast store is module-level and outlives a render.
    act(() => toast.remove());
    global.fetch = originalFetch;
});

function renderCard() {
    return render(
        <>
            <ProfileActionsCard hasPassword={false} profileDraft={{ name: "Ada" } as ProfileDraft} />
            <Toaster />
        </>
    );
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const actions = [
    { open: "Publish Draft", submit: "Publish", message: "Unable to publish profile" },
    { open: "Preview Draft", submit: "Generate Preview", message: "Unable to generate preview link" },
    { open: "Merge Using Code", submit: "Merge accounts", message: "Unable to complete merge" },
];

function submit({ open, submit }: (typeof actions)[number]) {
    renderCard();
    click(open);
    const code = screen.queryByPlaceholderText("Enter merge code");
    if (code) fireEvent.change(code, { target: { value: "ABC123" } });
    click(submit);
}

describe("ProfileActionsCard", () => {
    it.each(actions)("$submit: reports a network failure and can be retried", async (action) => {
        fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
        submit(action);

        expect(await screen.findByText(action.message)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: action.submit })).toBeEnabled();
    });

    it.each(actions)("$submit: reports a failed CSRF token request", async (action) => {
        jest.mocked(getCsrfToken).mockRejectedValue(new Error("Failed to fetch CSRF token"));
        submit(action);

        expect(await screen.findByText(action.message)).toBeInTheDocument();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("reports a failed copy of the preview link", async () => {
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({ previewUrl: "https://example.com/preview/1" }) });
        Object.assign(navigator, { clipboard: { writeText: jest.fn().mockRejectedValue(new Error("denied")) } });
        submit(actions[1]);
        await screen.findByDisplayValue("https://example.com/preview/1");

        click("Copy");

        expect(await screen.findByText("Unable to copy preview URL")).toBeInTheDocument();
    });

    it("keeps the success message on screen after publishing and refreshes the page data", async () => {
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
        submit(actions[0]);

        expect(await screen.findByText("Profile published successfully!")).toBeInTheDocument();
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("drops the preview link that publishing revoked", async () => {
        const previewUrl = "https://example.com/preview/1";
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({ previewUrl }) });
        submit(actions[1]);
        await screen.findByDisplayValue(previewUrl);
        fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);

        click("Publish Draft");
        click("Publish");
        await screen.findByText("Profile published successfully!");
        click("Preview Draft");

        expect(screen.queryByDisplayValue(previewUrl)).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Generate Preview" })).toBeEnabled();
    });
});
