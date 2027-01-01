import assert from "node:assert/strict";
import { mock, test } from "node:test";

const resolvedAvatar = {
  data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  format: "png" as const,
};

let avatarToReturn: typeof resolvedAvatar | null = resolvedAvatar;
let capturedArgs: Array<{ user: { image: string | null }; avatar?: unknown }> = [];

mock.module("next-auth", {
  namedExports: { getServerSession: async () => ({ user: { id: "user-1" } }) },
});
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/workspace", {
  namedExports: { resolveActiveWorkspace: async () => ({ id: "ws-1" }) },
});
mock.module("@/lib/userLookup", {
  namedExports: {
    resolveWorkspaceByUsernameOrAlias: async () => ({ workspaceId: "ws-1" }),
  },
});
mock.module("@/lib/rateLimit", {
  namedExports: { checkRateLimit: async () => true },
});
mock.module("@/lib/prisma", {
  defaultExport: {
    workspace: {
      findUnique: async () => ({
        id: "ws-1",
        name: "Ada Lovelace",
        username: "ada",
        bio: null,
        members: [
          {
            user: {
              name: "Ada Lovelace",
              image: "https://res.cloudinary.com/demo/image/upload/ada.png",
            },
          },
        ],
        links: [],
      }),
    },
  },
});
mock.module("@/lib/resolvePdfAvatar", {
  namedExports: {
    resolvePdfAvatar: async () => avatarToReturn,
  },
});
mock.module("@/lib/generateResumePDF", {
  namedExports: {
    generateResumePDF: (args: { user: { image: string | null }; avatar?: unknown }) => {
      capturedArgs.push(args);
      return { type: "resume-document" };
    },
  },
});
mock.module("@react-pdf/renderer", {
  namedExports: {
    renderToBuffer: async () => Buffer.from("pdf-bytes"),
    Font: { register: () => {}, clear: () => {}, load: async () => {} },
  },
});

test("both resume export routes pass resolved avatar to generateResumePDF", async () => {
  const loggedInRoute = await import("@/app/api/export/resume/route");
  const publicRoute = await import("@/app/api/export/resume/[username]/route");

  capturedArgs = [];
  avatarToReturn = resolvedAvatar;

  const res1 = await loggedInRoute.GET();
  assert.equal(res1.status, 200);

  const res2 = await publicRoute.GET(
    new Request("http://localhost/api/export/resume/ada"),
    { params: Promise.resolve({ username: "ada" }) },
  );
  assert.equal(res2.status, 200);

  assert.equal(capturedArgs.length, 2);
  assert.deepEqual(capturedArgs[0].avatar, resolvedAvatar);
  assert.deepEqual(capturedArgs[1].avatar, resolvedAvatar);
});

test("both resume export routes still succeed when avatar resolution returns null", async () => {
  const loggedInRoute = await import("@/app/api/export/resume/route");
  const publicRoute = await import("@/app/api/export/resume/[username]/route");

  capturedArgs = [];
  avatarToReturn = null;

  const res1 = await loggedInRoute.GET();
  assert.equal(res1.status, 200);

  const res2 = await publicRoute.GET(
    new Request("http://localhost/api/export/resume/ada"),
    { params: Promise.resolve({ username: "ada" }) },
  );
  assert.equal(res2.status, 200);

  assert.equal(capturedArgs.length, 2);
  assert.equal(capturedArgs[0].avatar, null);
  assert.equal(capturedArgs[1].avatar, null);
});
