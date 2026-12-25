import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EditProfileCard from "./EditProfileCard";
import { clearCsrfToken } from "@/lib/csrfClient";

const FALLBACK = "Couldn't save your draft. Please try again.";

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
const token = (value: string) => reply(200, { token: value });
const saved = reply(200, { success: true });

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const onSuccess = jest.fn();
let alertSpy: jest.SpyInstance;
let consoleErrorSpy: jest.SpyInstance;

function isReload(args: unknown[]) {
    return String(args[0]).includes("Not implemented: navigation");
}

beforeEach(() => {
    clearCsrfToken();
    fetchMock.mockReset();
    onSuccess.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});

    // jsdom reports window.location.reload() through console.error; everything else still prints.
    const printError = console.error;
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation((...args) => {
        if (!isReload(args)) printError(...args);
    });
});

afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
});

function respondWith(...replies: Reply[]) {
    for (const next of replies) fetchMock.mockImplementationOnce(next);
}

const nameInput = () => screen.getByPlaceholderText("Your name");
const bioInput = () => screen.getByLabelText("Bio");
const saveButton = () => screen.getByRole("button", { name: "Save as Draft" });
const requestedUrls = () => fetchMock.mock.calls.map(([url]) => url);

function renderAndEdit() {
    render(
        <EditProfileCard
            initialName="Ada"
            initialUsername="ada"
            initialBio="old bio"
            workspaceId="workspace-1"
            onSuccess={onSuccess}
        />
    );
    fireEvent.change(nameInput(), { target: { value: " Ada Lovelace " } });
    fireEvent.change(bioInput(), { target: { value: "typed bio " } });
}

describe("EditProfileCard save", () => {
    it("sends the trimmed draft, then calls onSuccess and reloads", async () => {
        respondWith(token("first"), saved);
        renderAndEdit();

        fireEvent.click(saveButton());
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));

        expect(fetchMock.mock.calls).toEqual([
            ["/api/csrf", { cache: "no-store", credentials: "same-origin", method: "GET" }],
            [
                "/api/profile/update",
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                        "x-csrf-token": "first",
                        "x-workspace-id": "workspace-1",
                    },
                    body: JSON.stringify({ name: "Ada Lovelace", username: "ada", bio: "typed bio" }),
                },
            ],
        ]);
        const reload = consoleErrorSpy.mock.calls.findIndex(isReload);
        expect(consoleErrorSpy.mock.invocationCallOrder[reload]).toBeGreaterThan(onSuccess.mock.invocationCallOrder[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(alertSpy).not.toHaveBeenCalled();
    });

    it.each([
        ["the CSRF token request fails", [reply(500, {})], FALLBACK],
        ["the network fails", [token("first"), offline], FALLBACK],
        ["the server returns 500", [token("first"), reply(500, { error: "Internal server error" })], FALLBACK],
        ["a 502 is not JSON", [token("first"), htmlReply(502)], FALLBACK],
        ["a 409 is not JSON", [token("first"), htmlReply(409)], FALLBACK],
        ["the bio is rejected", [token("first"), reply(400, { error: "Bio cannot exceed 160 characters." })], "Bio cannot exceed 160 characters."],
        ["the username is taken", [token("first"), reply(409, { error: "Username already taken" })], "Username already taken"],
        ["a 409 has no error text", [token("first"), reply(409, { error: "" })], FALLBACK],
    ])("shows a message and keeps the typed values when %s", async (_case, replies, message) => {
        respondWith(...replies);
        renderAndEdit();

        fireEvent.click(saveButton());

        expect((await screen.findByRole("alert")).textContent).toBe(message);
        expect(saveButton()).toBeEnabled();
        expect(nameInput()).toHaveValue(" Ada Lovelace ");
        expect(bioInput()).toHaveValue("typed bio ");
        expect(onSuccess).not.toHaveBeenCalled();
        expect(alertSpy).not.toHaveBeenCalled();
    });

    it("clears the message while retrying and saves on the next click", async () => {
        let finishRetry: (response: unknown) => void = () => {};
        const retryResponse = new Promise((resolve) => {
            finishRetry = resolve;
        });
        respondWith(token("first"), offline, () => retryResponse);
        renderAndEdit();
        fireEvent.click(saveButton());
        await screen.findByRole("alert");

        fireEvent.click(saveButton());

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Saving draft..." })).toBeDisabled();
        await act(async () => finishRetry(await saved()));
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(requestedUrls()).toEqual(["/api/csrf", "/api/profile/update", "/api/profile/update"]);
    });

    it("fetches a new CSRF token when retrying after a 403", async () => {
        respondWith(token("stale"), reply(403, { error: "Invalid CSRF token" }), token("fresh"), saved);
        renderAndEdit();
        fireEvent.click(saveButton());
        expect((await screen.findByRole("alert")).textContent).toBe(FALLBACK);

        fireEvent.click(saveButton());
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));

        expect(requestedUrls()).toEqual(["/api/csrf", "/api/profile/update", "/api/csrf", "/api/profile/update"]);
        expect(fetchMock.mock.calls[3][1].headers["x-csrf-token"]).toBe("fresh");
    });

    it("keeps the CSRF token when a 403 is about workspace access", async () => {
        const forbidden = reply(403, { error: "Forbidden: Access denied to requested workspace" });
        respondWith(token("valid"), forbidden, forbidden);
        renderAndEdit();
        fireEvent.click(saveButton());
        expect((await screen.findByRole("alert")).textContent).toBe(FALLBACK);

        fireEvent.click(saveButton());
        await screen.findByRole("alert");

        expect(requestedUrls()).toEqual(["/api/csrf", "/api/profile/update", "/api/profile/update"]);
    });

    it("locks the fields while saving and unlocks them after a failure", async () => {
        let failSave: (error: Error) => void = () => {};
        respondWith(token("first"), () => new Promise((_resolve, reject) => {
            failSave = reject;
        }));
        renderAndEdit();
        const fields = [nameInput(), screen.getByDisplayValue("ada"), bioInput()];
        fields.forEach((field) => expect(field).not.toHaveAttribute("readonly"));

        fireEvent.click(saveButton());
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        fields.forEach((field) => expect(field).toHaveAttribute("readonly"));

        await act(async () => failSave(new TypeError("Failed to fetch")));
        fields.forEach((field) => expect(field).not.toHaveAttribute("readonly"));
    });

    it("shows validation errors without a browser alert or a request", () => {
        renderAndEdit();
        fireEvent.change(nameInput(), { target: { value: "A" } });

        fireEvent.click(saveButton());

        expect(screen.getByRole("alert").textContent).toBe("Name must be ≥ 2 chars.");
        expect(alertSpy).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["name", nameInput],
        ["username", () => screen.getByDisplayValue("ada")],
        ["bio", bioInput],
    ])("clears the message when the %s is edited", async (_field, input) => {
        respondWith(token("first"), reply(409, { error: "Username already taken" }));
        renderAndEdit();
        fireEvent.click(saveButton());
        await screen.findByRole("alert");

        fireEvent.change(input(), { target: { value: "grace" } });

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});
