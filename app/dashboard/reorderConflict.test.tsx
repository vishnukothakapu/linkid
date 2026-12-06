import React from "react";
import { act, render } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import toast from "react-hot-toast";
import { LinksSection } from "./LinksSection";
import type { Link } from "@/app/[username]/types/type";

jest.mock("@dnd-kit/core", () => ({
  DndContext: jest.fn(({ children }) => <div>{children}</div>),
  DragOverlay: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  pointerWithin: jest.fn(),
}));
jest.mock("@dnd-kit/sortable", () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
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
}));
jest.mock("@dnd-kit/utilities", () => ({
  CSS: { Transform: { toString: () => undefined } },
}));
jest.mock("@/lib/csrfClient", () => ({
  getCsrfToken: async () => "local-csrf",
}));
jest.mock("react-hot-toast", () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));
jest.mock("./LinkItem", () => ({
  LinkItem: ({ link }: { link: Link }) => <span>{link.label}</span>,
}));
jest.mock("./GroupItem", () => ({ GroupItem: () => null }));
jest.mock("./AddLinkBox", () => ({ __esModule: true, default: () => null }));
jest.mock("./CreateGroupDialog", () => ({
  __esModule: true,
  default: () => null,
}));

const links: Link[] = ["a", "b", "c"].map((id, index) => ({
  id,
  label: id,
  platform: "website",
  url: `https://${id}.example`,
  position: index + 1,
  clicks: 0,
  isPublic: true,
  isGroup: false,
  workspaceId: "workspace",
  createdAt: new Date(),
}));
const handlers = () =>
  (DndContext as unknown as jest.Mock).mock.calls.at(-1)[0];

test("conflicts discard queued drags and require a new intent against the refreshed revision", async () => {
  jest.useFakeTimers();
  let finish!: (response: unknown) => void;
  const pending = new Promise((resolve) => (finish = resolve));
  const refreshLinks = [links[2], links[1], links[0]];
  const request = jest
    .fn()
    .mockImplementationOnce(() => pending)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ links: refreshLinks, revision: 12 }),
    })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ revision: 15 }) });
  global.fetch = request;
  const onReorder = jest.fn();
  const noop = jest.fn();
  try {
    function Parent() {
      const [parentLinks, setParentLinks] = React.useState(links);
      const [parentRevision, setParentRevision] = React.useState(7);
      return (
        <LinksSection
          username="owner"
          workspaceId="workspace"
          revision={parentRevision}
          links={parentLinks}
          showAdd={false}
          setShowAdd={noop}
          showGroupAdd={false}
          setShowGroupAdd={noop}
          onExport={noop}
          onAdd={noop}
          onAddGroup={noop}
          onUpdate={noop}
          onToggleVisibility={noop}
          onDelete={noop}
          onDeleteGroup={noop}
          onRenameGroup={noop}
          onReorder={(updated, revision) => {
            onReorder(updated, revision);
            setParentLinks(updated);
            if (revision !== undefined) setParentRevision(revision);
          }}
        />
      );
    }
    render(<Parent />);
    await act(async () => {
      handlers().onDragEnd({ active: { id: "a" }, over: { id: "b" } });
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    assertRequest(0, 7);
    await act(async () => {
      handlers().onDragEnd({ active: { id: "b" }, over: { id: "c" } });
    });
    await act(async () => {
      finish({ ok: false, status: 409 });
      await Promise.resolve();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });
    expect(
      request.mock.calls.filter((call) => call[1]?.method === "POST"),
    ).toHaveLength(1);
    expect(onReorder).toHaveBeenLastCalledWith(refreshLinks, 12);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining("another tab"),
    );
    await act(async () => {
      handlers().onDragEnd({ active: { id: "c" }, over: { id: "b" } });
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    assertRequest(2, 12);
  } finally {
    jest.useRealTimers();
  }
  function assertRequest(index: number, revision: number) {
    expect(JSON.parse(request.mock.calls[index][1].body).baseRevision).toBe(
      revision,
    );
    expect(request.mock.calls[index][1].headers["x-workspace-id"]).toBe(
      "workspace",
    );
  }
});
