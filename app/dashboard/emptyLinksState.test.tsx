import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { LinksSection } from "./LinksSection";

jest.mock("@dnd-kit/core", () => ({
    DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    pointerWithin: jest.fn(),
}));

jest.mock("@dnd-kit/sortable", () => ({
    SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    arrayMove: (array: unknown[], from: number, to: number) => {
        const next = [...array];
        next.splice(to, 0, next.splice(from, 1)[0]);
        return next;
    },
    useSortable: () => ({
        attributes: {},
        listeners: {},
        setNodeRef: jest.fn(),
        transform: null,
        transition: undefined,
    }),
    verticalListSortingStrategy: jest.fn(),
}));

jest.mock("@dnd-kit/utilities", () => ({
    CSS: { Transform: { toString: () => undefined } },
}));

jest.mock("../../lib/csrfClient", () => ({
    getCsrfToken: jest.fn().mockResolvedValue("test-csrf"),
}));

jest.mock("./LinkItem", () => ({ LinkItem: () => null }));
jest.mock("./GroupItem", () => ({ GroupItem: () => null }));

function renderEmptyLinksSection() {
    function Harness() {
        const [showAdd, setShowAdd] = useState(false);
        const [showGroupAdd, setShowGroupAdd] = useState(false);

        return (
            <LinksSection
                username="ada"
                links={[]}
                showAdd={showAdd}
                setShowAdd={setShowAdd}
                showGroupAdd={showGroupAdd}
                setShowGroupAdd={setShowGroupAdd}
                onExport={jest.fn()}
                onAdd={jest.fn()}
                onAddGroup={jest.fn()}
                onUpdate={jest.fn().mockResolvedValue(true)}
                onToggleVisibility={jest.fn().mockResolvedValue(undefined)}
                onDelete={jest.fn().mockResolvedValue(undefined)}
                onDeleteGroup={jest.fn().mockResolvedValue(undefined)}
                onRenameGroup={jest.fn().mockResolvedValue(undefined)}
                onReorder={jest.fn()}
            />
        );
    }

    return render(<Harness />);
}

describe("EmptyLinksState suggested platforms", () => {
    beforeAll(() => {
        Element.prototype.scrollIntoView = jest.fn();
    });

    it.each([
        { buttonName: "GitHub", expectedPlatformLabel: "GitHub", expectedPlaceholder: "Link Display Name (Optional)" },
        { buttonName: "LinkedIn", expectedPlatformLabel: "LinkedIn", expectedPlaceholder: "Link Display Name (Optional)" },
        {
            buttonName: "Portfolio",
            expectedPlatformLabel: "Personal Website / Other",
            expectedPlaceholder: "Link Display Name (Required)",
        },
        { buttonName: "YouTube", expectedPlatformLabel: "YouTube", expectedPlaceholder: "Link Display Name (Optional)" },
    ])(
        "opens AddLinkBox with $expectedPlatformLabel preselected when clicking $buttonName",
        ({ buttonName, expectedPlatformLabel, expectedPlaceholder }) => {
            renderEmptyLinksSection();

            fireEvent.click(screen.getByRole("button", { name: buttonName }));

            expect(screen.getByRole("combobox")).toHaveTextContent(expectedPlatformLabel);
            expect(screen.getByPlaceholderText(expectedPlaceholder)).toBeInTheDocument();
        }
    );

    it("opens AddLinkBox with no platform preselected when clicking Add your first link", () => {
        renderEmptyLinksSection();

        fireEvent.click(screen.getByRole("button", { name: "Add your first link" }));

        expect(screen.getByRole("combobox")).toHaveTextContent("Select a platform");
        expect(screen.getByPlaceholderText("Link Display Name")).toBeInTheDocument();
    });

    it("allows changing the preselected platform", async () => {
        renderEmptyLinksSection();

        fireEvent.click(screen.getByRole("button", { name: "GitHub" }));
        expect(screen.getByRole("combobox")).toHaveTextContent("GitHub");

        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        fireEvent.click(await screen.findByRole("option", { name: "LinkedIn" }));

        expect(screen.getByRole("combobox")).toHaveTextContent("LinkedIn");
    });

    it("clears the preselected platform after cancelling and reopening via Add Link", () => {
        renderEmptyLinksSection();

        fireEvent.click(screen.getByRole("button", { name: "Portfolio" }));
        expect(screen.getByRole("combobox")).toHaveTextContent("Personal Website / Other");

        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        fireEvent.click(screen.getByRole("button", { name: "Add Link" }));

        expect(screen.getByRole("combobox")).toHaveTextContent("Select a platform");
    });
});
