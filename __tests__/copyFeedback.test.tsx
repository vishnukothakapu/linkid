import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import { ShareProfileButton } from "@/app/[username]/ShareProfileButton";
import type { Link } from "@/app/[username]/types/type";
import { LinkIdCard } from "@/app/dashboard/LinkIdCard";
import { LinkItem } from "@/app/dashboard/LinkItem";

jest.mock("react-hot-toast", () => ({
    __esModule: true,
    default: { error: jest.fn(), success: jest.fn() },
}));

const link: Link = {
    id: "link-1",
    workspaceId: "workspace-1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    position: 0,
    platform: "github",
    label: "GitHub",
    url: "https://github.com/demo",
    alias: null,
    isPublic: true,
    isGroup: false,
    clicks: 0,
};

const writeText = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
    });
});

describe.each([
    ["ShareProfileButton", <ShareProfileButton key="share" />, "Share Profile"],
    ["LinkIdCard", <LinkIdCard key="card" username="demo" />, "Copy"],
    [
        "LinkItem",
        <LinkItem
            key="item"
            link={link}
            username="demo"
            onUpdate={jest.fn()}
            onToggleVisibility={jest.fn()}
            onDelete={jest.fn()}
        />,
        "Copy GitHub link",
    ],
])("%s copy feedback", (_name, element, buttonName) => {
    it("reports success once the clipboard write resolves", async () => {
        writeText.mockResolvedValue(undefined);
        render(element);

        fireEvent.click(screen.getByRole("button", { name: buttonName }));

        await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
        expect(toast.error).not.toHaveBeenCalled();
    });

    it("reports an error instead of success when the clipboard write fails", async () => {
        writeText.mockRejectedValue(new Error("denied"));
        render(element);

        fireEvent.click(screen.getByRole("button", { name: buttonName }));

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to copy link."));
        expect(toast.success).not.toHaveBeenCalled();
    });
});
