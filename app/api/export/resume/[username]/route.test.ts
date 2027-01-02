import assert from "node:assert/strict";
import { mock, test, before } from "node:test";

let allowed = true;
const rateLimitKeys: string[] = [];
let lastLimit = 0;

mock.module("@/lib/userLookup", {
    namedExports: {
        resolveWorkspaceByUsernameOrAlias: async () => ({ workspaceId: "ws-1" }),
    },
});

const workspace = {
    id: "ws-1",
    name: "Alice",
    username: "alice",
    bio: null,
    members: [] as { user: { name: string; image: null } }[],
    links: [],
};

mock.module("@/lib/prisma", {
    defaultExport: {
        workspace: {
            findUnique: async () => workspace,
        },
    },
    namedExports: {
        prisma: {
            workspace: {
                findUnique: async () => workspace,
            },
        },
    },
});

mock.module("@/lib/generateResumePDF", {
    namedExports: {
        generateResumePDF: () => ({ type: "resume-document" }),
    },
});

mock.module("@react-pdf/renderer", {
    namedExports: {
        renderToBuffer: async () => Buffer.from("pdf-bytes"),
        Font: { register: () => {}, clear: () => {}, load: async () => {} },
    },
});

mock.module("@/lib/rateLimit", {
    namedExports: {
        checkRateLimit: async (key: string, limit: number) => {
            rateLimitKeys.push(key);
            lastLimit = limit;
            return allowed;
        },
    },
});

let GET: (
    req: Request,
    context: { params: Promise<{ username: string }> }
) => Promise<Response>;

before(async () => {
    const route = await import("@/app/api/export/resume/[username]/route");
    GET = route.GET;
});

function makeRequest(headers: Record<string, string> = {}) {
    return new Request("http://localhost/api/export/resume/alice", { headers });
}

const context = { params: Promise.resolve({ username: "alice" }) };

test("uses the trusted client IP for the export limit", async () => {
    allowed = true;
    rateLimitKeys.length = 0;
    lastLimit = 0;

    const res = await GET(
        makeRequest({
            "x-real-ip": "203.0.113.9",
            "x-forwarded-for": "198.51.100.7",
        }),
        context
    );

    assert.equal(res.status, 200);
    assert.equal(rateLimitKeys.length, 1);
    assert.equal(rateLimitKeys[0], "resume-export:203.0.113.9");
    assert.equal(lastLimit, 10);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from("pdf-bytes"));
});

test("returns 429 with Retry-After when the limiter rejects", async () => {
    allowed = false;
    rateLimitKeys.length = 0;

    const res = await GET(makeRequest({ "x-real-ip": "203.0.113.9" }), context);

    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), "60");
    assert.equal(rateLimitKeys[0], "resume-export:203.0.113.9");
});

async function dispositionFor(name: string) {
    allowed = true;
    workspace.name = name;
    workspace.members = [{ user: { name: "Old Name", image: null } }];
    const res = await GET(makeRequest(), context);
    assert.equal(res.status, 200);
    return res.headers.get("content-disposition") ?? "";
}

test("names the file after a non-Latin profile name", async () => {
    const header = await dispositionFor("देवांग शर्मा");
    const encoded = header.match(/filename\*=UTF-8''(.+)$/)?.[1] ?? "";

    assert.equal(decodeURIComponent(encoded), "देवांग_शर्मा_profile.pdf");
    assert.match(header, /^attachment; filename="alice_profile\.pdf";/);
});

test("keeps the plain header for a Latin profile name", async () => {
    assert.equal(await dispositionFor("Ada Lovelace"), 'attachment; filename="Ada_Lovelace_profile.pdf"');
});
