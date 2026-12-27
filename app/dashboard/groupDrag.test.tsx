import React from "react";
import { act, render } from "@testing-library/react";
import { DndContext, pointerWithin } from "@dnd-kit/core";
import { LinksSection } from "./LinksSection";
import type { Link } from "@/app/[username]/types/type";

jest.mock("@dnd-kit/core", () => ({
  ...jest.requireActual("@dnd-kit/core"),
  DndContext: jest.fn(({ children }) => <div>{children}</div>),
  DragOverlay: () => null,
  pointerWithin: jest.fn(),
  useDroppable: () => ({ setNodeRef: jest.fn(), isOver: false }),
}));
jest.mock("@/lib/csrfClient", () => ({ getCsrfToken: async () => "csrf" }));
jest.mock("./LinkItem", () => ({ LinkItem: () => null }));
jest.mock("./GroupItem", () => ({ GroupItem: () => null }));
jest.mock("./AddLinkBox", () => ({ __esModule: true, default: () => null }));
jest.mock("./CreateGroupDialog", () => ({
  __esModule: true,
  default: () => null,
}));

const link = (id: string, extra: Partial<Link> = {}): Link => ({
  id,
  label: id,
  platform: "website",
  url: `https://${id}.example`,
  position: 1,
  clicks: 0,
  isPublic: true,
  isGroup: false,
  workspaceId: "workspace",
  createdAt: new Date(0),
  ...extra,
});
const group = (children: Link[]) => link("g", { isGroup: true, children });

const dnd = () => (DndContext as unknown as jest.Mock).mock.calls.at(-1)[0];
const drag = async (
  active: string,
  steps: string[],
  drop: string | null | "cancel",
) => {
  const event = (over: string | null) => ({
    active: { id: active },
    over: over ? { id: over } : null,
  });
  await act(async () => dnd().onDragStart(event(null)));
  for (const over of steps) await act(async () => dnd().onDragOver(event(over)));
  await act(async () =>
    drop === "cancel" ? dnd().onDragCancel(event(null)) : dnd().onDragEnd(event(drop)),
  );
  await act(async () => {
    await jest.advanceTimersByTimeAsync(600);
  });
};
const saved = () =>
  (global.fetch as jest.Mock).mock.calls.map(([, init]) => {
    const { orderedIds, groupOrders } = JSON.parse(init.body);
    return { orderedIds, groupOrders };
  });

const show = (links: Link[]) => {
  const noop = jest.fn();
  render(
    <LinksSection
      username="owner" workspaceId="workspace" revision={1} links={links}
      showAdd={false} setShowAdd={noop} showGroupAdd={false} setShowGroupAdd={noop}
      onExport={noop} onAdd={noop} onAddGroup={noop} onUpdate={noop}
      onToggleVisibility={noop} onDelete={noop} onDeleteGroup={noop}
      onRenameGroup={noop} onReorder={noop}
    />,
  );
};

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ revision: 2 }),
  })) as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

test("a link moved into a group is saved when it is dropped on itself", async () => {
  show([link("a"), group([])]);
  await drag("a", ["group-drop-g"], "a");
  expect(saved()).toEqual([{ orderedIds: ["g"], groupOrders: { g: ["a"] } }]);
});

test("a link shown inside a group is saved when it is let go outside the list", async () => {
  show([link("a"), group([])]);
  await drag("a", ["group-drop-g"], null);
  expect(saved()).toEqual([{ orderedIds: ["g"], groupOrders: { g: ["a"] } }]);
});

test("picking a link up and putting it back does not save", async () => {
  show([link("a"), group([])]);
  await drag("a", [], "a");
  expect(saved()).toEqual([]);
});

test("cancelling a drag puts the link back and does not save", async () => {
  show([link("a"), link("b"), group([])]);
  await drag("a", ["group-drop-g"], "cancel");
  expect(saved()).toEqual([]);
  await drag("b", [], "a");
  expect(saved()).toEqual([{ orderedIds: ["b", "a", "g"], groupOrders: { g: [] } }]);
});

test("cancelling a drag drops its preview even if an earlier save finished meanwhile", async () => {
  let finish!: (response: unknown) => void;
  (global.fetch as jest.Mock).mockImplementationOnce(
    () => new Promise((resolve) => (finish = resolve)),
  );
  let parentLinks: Link[] = [];
  const noop = jest.fn();
  function Parent() {
    const [snapshot, setSnapshot] = React.useState({
      links: [link("a"), link("b"), group([])],
      revision: 1,
    });
    React.useEffect(() => {
      parentLinks = snapshot.links;
    }, [snapshot]);
    return (
      <LinksSection
        username="owner" workspaceId="workspace" {...snapshot}
        showAdd={false} setShowAdd={noop} showGroupAdd={false} setShowGroupAdd={noop}
        onExport={noop} onAdd={noop} onAddGroup={noop} onUpdate={noop}
        onToggleVisibility={noop} onDelete={noop} onDeleteGroup={noop} onRenameGroup={noop}
        onReorder={(links, revision) =>
          setSnapshot((previous) => ({ links, revision: revision ?? previous.revision }))
        }
      />
    );
  }
  render(<Parent />);
  await drag("b", [], "a");

  const active = { id: "a" };
  await act(async () => dnd().onDragStart({ active }));
  await act(async () => dnd().onDragOver({ active, over: { id: "group-drop-g" } }));
  await act(async () => finish({ ok: true, json: async () => ({ revision: 2 }) }));
  await act(async () => dnd().onDragCancel({ active }));

  expect(parentLinks.map(({ id }) => id)).toEqual(["b", "a", "g"]);
  await drag("g", [], "b");
  expect(saved()).toEqual([
    { orderedIds: ["b", "a", "g"], groupOrders: { g: [] } },
    { orderedIds: ["g", "b", "a"], groupOrders: { g: [] } },
  ]);
});

test("the last link can leave its group when there are no links outside", async () => {
  show([group([link("a")])]);
  await drag("a", ["top-level-end"], "top-level-end");
  expect(saved()).toEqual([{ orderedIds: ["g", "a"], groupOrders: { g: [] } }]);
});

test("the whole group is a drop target for links, but groups still swap places", () => {
  show([link("a"), group([link("b")])]);
  const hit = (active: string, ids: string[]) => {
    (pointerWithin as jest.Mock).mockReturnValue(ids.map((id) => ({ id })));
    return dnd()
      .collisionDetection({ active: { id: active } })
      .map((collision: { id: string }) => collision.id);
  };
  expect(hit("a", ["g", "group-drop-g"])).toEqual(["group-drop-g"]);
  expect(hit("a", ["group-drop-g", "g", "b"])).toEqual(["b"]);
  expect(hit("g", ["b", "group-drop-g", "a"])).toEqual(["a"]);
});
