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

const listed = reply(200, { versions: [version("v2", "Bruno"), version("v1", "Alice")] });
const originalFetch = global.fetch;
let list: Reply;
let csrf: Reply;
let rollback: Reply;
const fetchMock = jest.fn((url: string) => {
    if (url === "/api/csrf") return csrf();
    if (url.endsWith("/rollback")) return rollback();
    return list();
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
    list = listed;
    csrf = token;
    rollback = restored;
    global.fetch = fetchMock as unknown as typeof fetch;
    window.confirm = jest.fn(() => true);
    const printError = console.error;
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation((...args) => {
        if (!isReload(args) && args[0] !== "Rollback error:" && args[0] !== "Failed to load versions:") printError(...args);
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

const EMPTY = /No past profile versions saved yet/;
const retryButton = () => screen.getByRole("button", { name: /Retry/ });
const badJson: Reply = async () => ({ ok: true, status: 200, json: async () => JSON.parse("<html>Sign in</html>") });

async function renderFailed(response: Reply) {
    list = response;
    render(<VersionHistory />);
    await screen.findByRole("alert");
}

it.each<[string, Reply]>([
    ["HTTP 500", reply(500, { error: "Failed to get versions" })],
    ["HTTP 401", reply(401, { error: "Unauthorized" })],
    ["an HTML 502", htmlReply(502)],
    ["a network failure", offline],
    ["a 200 with invalid JSON", badJson],
    ["a 200 without versions", reply(200, {})],
    ["a 200 with null versions", reply(200, { versions: null })],
    ["a 200 with versions that are not a list", reply(200, { versions: {} })],
])("shows a load error, not an empty history, after %s", async (_case, response) => {
    await renderFailed(response);

    expect(retryButton()).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByText(/Failed to get versions|Unauthorized|Unexpected token/)).toBeNull();
});

it("says there are no versions when the list really is empty", async () => {
    list = reply(200, { versions: [] });
    render(<VersionHistory />);

    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
});

it("lists the versions when Retry succeeds", async () => {
    await renderFailed(offline);

    list = listed;
    fireEvent.click(retryButton());

    expect(await screen.findByText("Alice")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the error after a failed Retry, which can be retried again", async () => {
    await renderFailed(reply(500, {}));

    await act(async () => {
        fireEvent.click(retryButton());
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(calls("/versions")).toBe(2);

    list = listed;
    await act(async () => {
        fireEvent.click(retryButton());
    });
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(calls("/versions")).toBe(3);
});

it("keeps focus on Retry while it is pending, and sends one request", async () => {
    await renderFailed(reply(500, {}));
    const button = retryButton();
    button.focus();

    let finish = () => {};
    list = () => new Promise((resolve) => {
        finish = () => resolve(reply(500, {})());
    });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "Retrying..." })).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button).toHaveProperty("disabled", false);
    expect(document.activeElement).toBe(button);
    expect(calls("/versions")).toBe(2);
    expect(screen.queryByText(EMPTY)).toBeNull();

    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Retry" })).toBe(button);
    expect(button.getAttribute("aria-disabled")).not.toBe("true");
    expect(document.activeElement).toBe(button);
});
