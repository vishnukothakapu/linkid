import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  LinkReorderError,
  parseReorderInput,
} from "../../../../lib/linkReorder";
let authenticated = true,
  fail = false;
const events: string[] = [];
mock.module("next-auth", {
  namedExports: {
    getServerSession: async () =>
      authenticated ? { user: { id: "owner" } } : null,
  },
});
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/prisma", { defaultExport: {} });
mock.module("@/lib/workspace", {
  namedExports: { resolveActiveWorkspace: async () => ({ id: "workspace" }) },
});
mock.module("@/lib/pusher", {
  namedExports: {
    triggerPusherEvent: async () => {
      events.push("realtime");
    },
  },
});
mock.module("@/lib/profileCache", {
  namedExports: {
    writeThroughProfileCache: async () => {
      events.push("cache");
      throw new Error("cache offline");
    },
  },
});
mock.module("@/lib/linkReorder", {
  namedExports: {
    LinkReorderError,
    parseReorderInput,
    reorderWorkspaceLinks: async () => {
      if (fail) throw new LinkReorderError("LINK_TOPOLOGY_CONFLICT", 409);
      events.push("commit");
      return { ok: true, revision: 4, changed: 2 };
    },
  },
});

test("reorder publishes only after acceptance; stale and unauthorized requests publish nothing", async () => {
  const { POST } = await import("./route");
  const request = () =>
    new Request("http://localhost/api/links/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseRevision: 1, orderedIds: ["a", "b"] }),
    });
  const accepted = await POST(request());
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).revision, 4);
  assert.equal(events[0], "commit");
  assert.ok(events.includes("cache") && events.includes("realtime"));
  events.length = 0;
  fail = true;
  const conflict = await POST(request());
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, "LINK_TOPOLOGY_CONFLICT");
  assert.deepEqual(events, []);
  authenticated = false;
  assert.equal((await POST(request())).status, 401);
  assert.deepEqual(events, []);
});
