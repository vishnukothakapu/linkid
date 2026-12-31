import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Link } from "@/app/[username]/types/type";
import { LinkItem } from "./LinkItem";

jest.mock("react-hot-toast", () => ({
    __esModule: true,
    default: { error: jest.fn(), success: jest.fn() },
}));

const initialLink: Link = {
    id: "link-1",
    workspaceId: "workspace-1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    position: 0,
    platform: "work-samples",
    label: "Portfolio",
    url: "https://example.com/old",
    alias: null,
    isPublic: true,
    isGroup: false,
    clicks: 0,
    startDate: null,
    endDate: null,
    pinCode: null,
    isSocialIcon: false,
};

function setup(link: Link = initialLink) {
    const onUpdate = jest.fn().mockResolvedValue(true);
    const props = {
        username: "demo",
        onUpdate,
        onToggleVisibility: jest.fn(),
        onDelete: jest.fn(),
    };
    const view = render(<LinkItem link={link} {...props} />);
    return { onUpdate, rerenderLink: (next: Link) => view.rerender(<LinkItem link={next} {...props} />) };
}

function openEditor() {
    fireEvent.click(screen.getByRole("button", { name: "Edit link" }));
}

function renameAndSave(label: string) {
    fireEvent.change(screen.getByPlaceholderText("Link Display Name"), { target: { value: label } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
}

it("preserves a refreshed destination when renaming a link after reopening the editor", async () => {
    const { onUpdate, rerenderLink } = setup();
    const refreshed = { ...initialLink, url: "https://example.com/new" };
    rerenderLink(refreshed);
    expect(screen.getByText(refreshed.url)).toBeInTheDocument();

    openEditor();
    expect(screen.getByPlaceholderText("Paste your link here...")).toHaveValue(refreshed.url);
    renameAndSave("New title");

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(
        initialLink.id, refreshed.url, "New title", "website", null, null, null, false,
    ));
});

it("opens with the latest label, platform and advanced settings", async () => {
    const { onUpdate, rerenderLink } = setup();
    const refreshed = {
        ...initialLink,
        url: "https://github.com/example",
        label: "GitHub profile",
        platform: "github",
        startDate: new Date("2030-01-01T00:00:00Z"),
        endDate: new Date("2030-02-01T00:00:00Z"),
        pinCode: "1234",
        isSocialIcon: true,
    };
    rerenderLink(refreshed);
    openEditor();

    expect(screen.getByPlaceholderText("Link Display Name")).toHaveValue(refreshed.label);
    expect(screen.getByPlaceholderText("Paste your link here...")).toHaveValue(refreshed.url);
    expect(screen.getByPlaceholderText("Leave empty to disable")).toHaveValue("1234");
    expect(screen.getByLabelText(/Display as small social icon/)).toBeChecked();
    renameAndSave("Renamed GitHub");

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(
        initialLink.id, refreshed.url, "Renamed GitHub", "github",
        refreshed.startDate, refreshed.endDate, "1234", true,
    ));
});

it("uses the latest saved data when reopening after cancel", () => {
    const { rerenderLink } = setup();
    openEditor();
    fireEvent.change(screen.getByPlaceholderText("Link Display Name"), { target: { value: "Unsaved" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel editing" }));

    const refreshed = { ...initialLink, label: "Saved elsewhere", url: "https://example.com/new" };
    rerenderLink(refreshed);
    openEditor();

    expect(screen.getByPlaceholderText("Link Display Name")).toHaveValue(refreshed.label);
    expect(screen.getByPlaceholderText("Paste your link here...")).toHaveValue(refreshed.url);
});

it("does not reset an active edit when refreshed props arrive", () => {
    const { rerenderLink } = setup();
    openEditor();
    fireEvent.change(screen.getByPlaceholderText("Link Display Name"), { target: { value: "Typing..." } });
    const refreshed = { ...initialLink, clicks: 2 };
    rerenderLink(refreshed);
    expect(screen.getByPlaceholderText("Link Display Name")).toHaveValue("Typing...");
});
