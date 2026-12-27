import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import { ResumeCard } from "./ResumeCard";

jest.mock("../../lib/csrfClient", () => ({ getCsrfToken: jest.fn().mockResolvedValue("token") }));
jest.mock("react-hot-toast", () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

const SAVED_URL = "https://example.com/resume.pdf";
const NEW_URL = "https://example.com/new-resume.pdf";
const originalFetch = global.fetch;

afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
});

function renderCard(initialResumeUrl: string | null) {
    render(<ResumeCard initialResumeUrl={initialResumeUrl} initialDownloadCount={0} />);
}

function queryPreview() {
    return screen.queryByRole("link", { name: "Preview Resume" });
}

function typeUrl(url: string) {
    fireEvent.change(screen.getByRole("textbox", { name: "Resume URL" }), { target: { value: url } });
}

function mockResponse(ok: boolean, resumeUrl: string | null = null) {
    global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => ({ resumeUrl }) });
}

describe("ResumeCard preview link", () => {
    it("opens the saved URL in a new tab", () => {
        renderCard(SAVED_URL);

        expect(queryPreview()).toHaveAttribute("href", SAVED_URL);
        expect(queryPreview()).toHaveAttribute("target", "_blank");
        expect(queryPreview()).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("is absent when nothing is saved", () => {
        renderCard(null);

        expect(queryPreview()).not.toBeInTheDocument();
    });

    it.each(["javascript:alert(1)", "example.com/resume.pdf", "ftp://example.com/resume.pdf"])(
        "is absent for the saved value %s",
        (url) => {
            renderCard(url);

            expect(screen.getByText(/Current Resume/)).toBeInTheDocument();
            expect(queryPreview()).not.toBeInTheDocument();
        }
    );

    it("keeps the saved URL while the input is edited", () => {
        renderCard(SAVED_URL);

        typeUrl(NEW_URL);

        expect(queryPreview()).toHaveAttribute("href", SAVED_URL);
    });

    it("is absent for an unsaved URL", () => {
        renderCard(null);

        typeUrl(NEW_URL);

        expect(queryPreview()).not.toBeInTheDocument();
    });

    it("uses the new URL after a successful save", async () => {
        mockResponse(true, NEW_URL);
        renderCard(SAVED_URL);

        typeUrl(NEW_URL);
        fireEvent.click(screen.getByRole("button", { name: "Save Resume URL" }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(queryPreview()).toHaveAttribute("href", NEW_URL);
    });

    it("uses the URL the server stored, not the text that was typed", async () => {
        mockResponse(true, "https://example.com/cv.pdf");
        renderCard(null);

        typeUrl("example.com:443/cv.pdf");
        fireEvent.click(screen.getByRole("button", { name: "Save Resume URL" }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(queryPreview()).toHaveAttribute("href", "https://example.com/cv.pdf");
        expect(screen.getByRole("textbox", { name: "Resume URL" })).toHaveValue("https://example.com/cv.pdf");
    });

    it("keeps edits made while a save is in progress", async () => {
        mockResponse(true, NEW_URL);
        renderCard(SAVED_URL);

        typeUrl(NEW_URL);
        fireEvent.click(screen.getByRole("button", { name: "Save Resume URL" }));
        typeUrl("https://example.com/later.pdf");

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(queryPreview()).toHaveAttribute("href", NEW_URL);
        expect(screen.getByRole("textbox", { name: "Resume URL" })).toHaveValue("https://example.com/later.pdf");
    });

    it.each([
        ["Save Resume URL", "Remove Resume"],
        ["Remove Resume", "Save Resume URL"],
    ])("blocks the other action while %s is in progress", async (clicked, blocked) => {
        mockResponse(true, NEW_URL);
        renderCard(SAVED_URL);
        typeUrl(NEW_URL);
        expect(screen.getByRole("button", { name: blocked })).toBeEnabled();

        fireEvent.click(screen.getByRole("button", { name: clicked }));

        expect(screen.getByRole("button", { name: blocked })).toBeDisabled();
        await waitFor(() => expect(toast.success).toHaveBeenCalled());
    });

    it("keeps the old URL after a failed save", async () => {
        mockResponse(false);
        renderCard(SAVED_URL);

        typeUrl(NEW_URL);
        fireEvent.click(screen.getByRole("button", { name: "Save Resume URL" }));

        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(queryPreview()).toHaveAttribute("href", SAVED_URL);
    });

    it("disappears after the resume is removed", async () => {
        mockResponse(true);
        renderCard(SAVED_URL);
        expect(queryPreview()).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Remove Resume" }));

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(queryPreview()).not.toBeInTheDocument();
    });
});

describe("ResumeCard when the page data refreshes", () => {
    const urlInput = () => screen.getByRole("textbox", { name: "Resume URL" });

    it.each([
        ["only the download count changed", SAVED_URL],
        ["the saved URL changed", "https://example.com/other.pdf"],
    ])("keeps an unsaved edit when %s", (_case, refreshedUrl) => {
        const { rerender } = render(<ResumeCard initialResumeUrl={SAVED_URL} initialDownloadCount={0} />);
        typeUrl(NEW_URL);

        rerender(<ResumeCard initialResumeUrl={refreshedUrl} initialDownloadCount={5} />);

        expect(urlInput()).toHaveValue(NEW_URL);
        expect(queryPreview()).toHaveAttribute("href", refreshedUrl);
        expect(screen.getByText(/5/)).toBeInTheDocument();
    });

    it("shows the refreshed URL when nothing was edited", () => {
        const { rerender } = render(<ResumeCard initialResumeUrl={SAVED_URL} initialDownloadCount={0} />);

        rerender(<ResumeCard initialResumeUrl={NEW_URL} initialDownloadCount={0} />);

        expect(urlInput()).toHaveValue(NEW_URL);
    });
});

it("only enables saving a changed resume URL", () => {
    renderCard(null);
    const save = screen.getByRole("button", { name: "Save Resume URL" });
    expect(save).toBeDisabled();
    typeUrl("   ");
    expect(save).toBeDisabled();
    typeUrl(NEW_URL);
    expect(save).toBeEnabled();
    typeUrl("");
    expect(save).toBeDisabled();
});

it("allows clearing an existing resume", () => {
    renderCard(SAVED_URL);
    const save = screen.getByRole("button", { name: "Save Resume URL" });
    expect(save).toBeDisabled();
    typeUrl("");
    expect(save).toBeEnabled();
});
