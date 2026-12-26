import { act, fireEvent, render, screen, within } from "@testing-library/react";
import EditProfileModal from "./EditProfileModal";

jest.mock("../../lib/csrfClient", () => ({
    getCsrfToken: jest.fn().mockResolvedValue("token"),
}));

// Radix starts listening for outside clicks, and restores focus, in a zero timeout.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const nameInput = () => screen.getByPlaceholderText("Your name");
const usernameInput = () => screen.getByText("linkid.qzz.io/").nextElementSibling as HTMLElement;
const bioInput = () => screen.getByPlaceholderText("Tell something about yourself...");

const editor = () => screen.queryByRole("dialog", { name: "Edit Profile", hidden: true });
const discardPrompt = () => screen.queryByRole("alertdialog", { hidden: true });
const getDiscardPrompt = () => screen.getByRole("alertdialog", { name: "Discard unsaved changes?" });
const promptButton = (name: string) => within(getDiscardPrompt()).getByRole("button", { name });

const pressEscape = () => fireEvent.keyDown(document.activeElement!, { key: "Escape" });
const pointerDownOutside = () =>
    fireEvent.pointerDown(document.querySelector('[data-slot="dialog-overlay"]')!);
const clickClose = () => fireEvent.click(screen.getByRole("button", { name: "Close" }));

const closeActions = [
    ["Escape", pressEscape],
    ["an outside pointer-down", pointerDownOutside],
    ["the Close button", clickClose],
] as const;

async function openEditor() {
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    await settle();
}

async function renderOpenEditor() {
    render(<EditProfileModal initialName="Ada" initialUsername="ada" initialBio="hello" />);
    await openEditor();
}

function change(input: HTMLElement, value: string) {
    fireEvent.change(input, { target: { value } });
}

function editAllFields() {
    change(nameInput(), "Ada L");
    change(usernameInput(), "ada2");
    change(bioInput(), "changed");
}

function expectValues(name: string, username: string, bio: string) {
    expect(nameInput()).toHaveValue(name);
    expect(usernameInput()).toHaveValue(username);
    expect(bioInput()).toHaveValue(bio);
}

function ignoreReloadError() {
    const reportError = console.error;
    jest.spyOn(console, "error").mockImplementation((...args) => {
        // jsdom does not implement window.location.reload.
        if (!String(args[0]).includes("Not implemented: navigation")) reportError(...args);
    });
}

describe("EditProfileModal unsaved changes", () => {
    beforeEach(() => {
        global.fetch = jest.fn(() => new Promise<Response>(() => {}));
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it.each(closeActions)("asks before discarding changes on %s", async (_, close) => {
        await renderOpenEditor();
        change(nameInput(), "Ada L");

        close();
        await settle();

        expect(getDiscardPrompt()).toHaveAccessibleDescription(
            "You have unsaved changes. Closing this editor will discard them."
        );
        expect(promptButton("Continue Editing")).toBeInTheDocument();
        expect(promptButton("Discard Changes")).toBeInTheDocument();
        expect(editor()).toBeInTheDocument();
    });

    it.each(closeActions)("closes an unmodified form without asking on %s", async (_, close) => {
        await renderOpenEditor();

        close();
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });

    it("treats a reverted edit as unmodified", async () => {
        await renderOpenEditor();
        editAllFields();
        change(nameInput(), "Ada");
        change(usernameInput(), "ada");
        change(bioInput(), "hello");

        pressEscape();
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });

    it("treats a whitespace-only edit as unmodified", async () => {
        await renderOpenEditor();
        change(nameInput(), "  Ada  ");
        change(bioInput(), "hello   ");

        pressEscape();
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });

    it("keeps every value on Continue Editing", async () => {
        await renderOpenEditor();
        editAllFields();
        pressEscape();
        await settle();

        fireEvent.click(promptButton("Continue Editing"));
        await settle();

        expect(discardPrompt()).not.toBeInTheDocument();
        expect(editor()).toBeInTheDocument();
        expectValues("Ada L", "ada2", "changed");
    });

    it("closes and resets the form on Discard Changes", async () => {
        await renderOpenEditor();
        editAllFields();
        pressEscape();
        await settle();

        fireEvent.click(promptButton("Discard Changes"));
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Edit profile" })).toHaveFocus();

        await openEditor();
        expectValues("Ada", "ada", "hello");

        pressEscape();
        await settle();
        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });

    it("closes only the prompt on Escape inside it", async () => {
        await renderOpenEditor();
        editAllFields();
        pressEscape();
        await settle();
        expect(getDiscardPrompt()).toBeInTheDocument();

        pressEscape();
        await settle();

        expect(discardPrompt()).not.toBeInTheDocument();
        expect(editor()).toBeInTheDocument();
        expectValues("Ada L", "ada2", "changed");
    });

    it.each([
        ["Continue Editing", () => fireEvent.click(promptButton("Continue Editing"))],
        ["Escape", pressEscape],
    ])("moves focus to Continue Editing and back to the edited field after %s", async (_, dismiss) => {
        await renderOpenEditor();
        act(() => bioInput().focus());
        change(bioInput(), "changed");

        pressEscape();
        await settle();
        expect(promptButton("Continue Editing")).toHaveFocus();

        dismiss();
        await settle();

        expect(bioInput()).toHaveFocus();
    });

    it.each([
        ["Close", clickClose],
        ["Save as Draft", pressEscape],
    ])("returns focus to the edited field, not to the focused %s button", async (name, close) => {
        await renderOpenEditor();
        act(() => bioInput().focus());
        change(bioInput(), "changed");
        act(() => screen.getByRole("button", { name }).focus());

        close();
        await settle();
        fireEvent.click(promptButton("Continue Editing"));
        await settle();

        expect(bioInput()).toHaveFocus();
    });

    it("closes without asking after a successful save", async () => {
        ignoreReloadError();
        global.fetch = jest.fn().mockResolvedValue({ ok: true });
        await renderOpenEditor();
        change(nameInput(), "Ada L");

        fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });

    it("closes the prompt too when a save finishes while it is open", async () => {
        ignoreReloadError();
        let finishSave!: (response: Response) => void;
        global.fetch = jest.fn(() => new Promise<Response>((resolve) => { finishSave = resolve; }));
        await renderOpenEditor();
        change(nameInput(), "Ada L");
        fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));
        await settle();
        pressEscape();
        await settle();
        expect(getDiscardPrompt()).toBeInTheDocument();

        await act(async () => finishSave({ ok: true } as Response));
        await settle();

        expect(editor()).not.toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();

        await openEditor();
        expect(editor()).toBeInTheDocument();
        expect(discardPrompt()).not.toBeInTheDocument();
    });
});
