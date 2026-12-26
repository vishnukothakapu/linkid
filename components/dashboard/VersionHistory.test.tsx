import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast, { Toaster } from "react-hot-toast";
import { RESTORE_SUCCESS_KEY, VersionHistory } from "./VersionHistory";
import { clearCsrfToken } from "@/lib/csrfClient";

const FALLBACK = "Failed to restore this version. Please try again.";
const UNCONFIRMED = "Couldn't confirm the restore. Refresh the page to check before trying again.";

type Reply = () => Promise<unknown>;

const reply = (status: number, body: unknown): Reply => async () => ({
    ok: status < 400,
    status,
    json: async () => body,
});
const htmlReply = (status: number): Reply => async () => ({
    ok: false,
    status,
    json: async () => JSON.parse("<html>Bad gateway</html>"),
});
const offline: Reply = async () => {
    throw new TypeError("Failed to fetch");
};
const token = reply(200, { token: "token-1" });
const restored = reply(200, { message: "Profile rolled back successfully" });

const version = (id: string, name: string) => ({
    id,
    snapshot: { name },
    changeType: "publish",
    diff: {},
    createdAt: "2026-01-01T00:00:00.000Z",
});

const originalFetch = global.fetch;
let csrf: Reply;
let rollback: Reply;
const fetchMock = jest.fn((url: string) => {
    if (url === "/api/csrf") return csrf();
    if (url.endsWith("/rollback")) return rollback();
    return reply(200, { versions: [version("v2", "Bruno"), version("v1", "Alice")] })();
});
let consoleErrorSpy: jest.SpyInstance;

// jsdom cannot mock window.location.reload(); it reports the call through console.error instead.
const isReload = (args: unknown[]) => String(args[0]).includes("Not implemented: navigation");
const reloads = () => consoleErrorSpy.mock.calls.filter(isReload).length;
const calls = (suffix: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(suffix)).length;

beforeAll(() => {
    // react-hot-toast reads it; jsdom does not implement it.
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
    clearCsrfToken();
    sessionStorage.clear();
    fetchMock.mockClear();
    csrf = token;
    rollback = restored;
    global.fetch = fetchMock as unknown as typeof fetch;
    window.confirm = jest.fn(() => true);
    const printError = console.error;
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation((...args) => {
        if (!isReload(args) && args[0] !== "Rollback error:") printError(...args);
    });
});

afterEach(() => {
    act(() => toast.remove());
    global.fetch = originalFetch;
    jest.restoreAllMocks();
});

const buttons = () => screen.getAllByRole("button", { name: "Restore" });

async function renderHistory() {
    render(
        <>
            <Toaster />
            <VersionHistory />
        </>
    );
    await screen.findByText("Alice");
}

async function restore() {
    await act(async () => {
        fireEvent.click(buttons()[1]);
    });
}

async function expectFailure(message: string) {
    expect(await screen.findByText(message)).toBeTruthy();
    await waitFor(() => buttons().forEach((button) => expect(button).toHaveProperty("disabled", false)));
    expect(reloads()).toBe(0);
    expect(sessionStorage.length).toBe(0);
}

it("recovers when the CSRF token request fails, and the next click sends the restore", async () => {
    csrf = reply(500, {});
    await renderHistory();
    await restore();

    await expectFailure(FALLBACK);
    expect(calls("/rollback")).toBe(0);

    csrf = token;
    await restore();
    expect(calls("/rollback")).toBe(1);
});

it("says the restore is unconfirmed when no reply arrives", async () => {
    rollback = offline;
    await renderHistory();
    await restore();

    await expectFailure(UNCONFIRMED);
    expect(screen.queryByText("Failed to fetch")).toBeNull();
});

it("says the restore is unconfirmed, without parser text, for a non-JSON error body", async () => {
    rollback = htmlReply(502);
    await renderHistory();
    await restore();

    await expectFailure(UNCONFIRMED);
    expect(screen.queryByText(/Unexpected token/)).toBeNull();
});

it("shows the error the server sends", async () => {
    const message = "The username in this profile version is no longer available.";
    rollback = reply(409, { error: message });
    await renderHistory();
    await restore();

    await expectFailure(message);
});

it("drops the cached token after an invalid CSRF token response", async () => {
    rollback = reply(403, { error: "Invalid CSRF token" });
    await renderHistory();
    await restore();

    await expectFailure(FALLBACK);
    expect(screen.queryByText("Invalid CSRF token")).toBeNull();

    await restore();
    expect(calls("/api/csrf")).toBe(2);
});

it("keeps the cached token after any other 403", async () => {
    rollback = reply(403, { error: "Access denied" });
    await renderHistory();
    await restore();

    await expectFailure("Access denied");

    await restore();
    expect(calls("/api/csrf")).toBe(1);
});

it("leaves a marker for the reloaded page and keeps the buttons disabled", async () => {
    await renderHistory();
    await restore();

    await waitFor(() => expect(reloads()).toBe(1));
    expect(sessionStorage.getItem(RESTORE_SUCCESS_KEY)).not.toBeNull();
    buttons().forEach((button) => expect(button).toHaveProperty("disabled", true));
    expect(screen.queryByRole("status")).toBeNull();
});

it("still reloads when the browser refuses to store the marker", async () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("denied", "SecurityError");
    });
    await renderHistory();
    await restore();

    await waitFor(() => expect(reloads()).toBe(1));
    buttons().forEach((button) => expect(button).toHaveProperty("disabled", true));
    expect(screen.queryByRole("status")).toBeNull();
});

it("asks for a refresh when the reload is interrupted", async () => {
    await renderHistory();
    jest.useFakeTimers();
    try {
        await restore();
        expect(reloads()).toBe(1);
        expect(screen.queryByRole("status")).toBeNull();

        act(() => jest.advanceTimersByTime(10_000));
        expect(screen.getByText("Profile restored. Refresh the page to see it.")).toBeTruthy();
    } finally {
        jest.useRealTimers();
    }
});
