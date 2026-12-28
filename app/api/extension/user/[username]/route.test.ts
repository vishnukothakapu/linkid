import assert from "node:assert/strict";
import { mock, test, before } from "node:test";

type Workspace = {
    name: string | null;
    username: string | null;
    members: { user: { name: string | null; image: string | null } }[];
    links: { id: string; platform: string; url: string; label: string | null; pinCode: string | null }[];
};

let workspace: Workspace;

mock.module("@/lib/userLookup", {
    namedExports: {
        resolveWorkspaceByUsernameOrAlias: async () => ({ workspaceId: "ws-1" }),
    },
});

mock.module("@/lib/prisma", {
    defaultExport: {
        workspace: {
            findUnique: async () => workspace,
        },
    },
});

let GET: (
    req: Request,
    context: { params: Promise<{ username: string }> }
) => Promise<Response>;

before(async () => {
    const route = await import("@/app/api/extension/user/[username]/route");
    GET = route.GET;
});

const get = () =>
    GET(new Request("http://localhost/api/extension/user/asha"), {
        params: Promise.resolve({ username: "asha" }),
    });

const owner = (name: string | null, image: string | null = null) => [{ user: { name, image } }];

const nameCases: [string, string | null, Workspace["members"], string, (string | null)?][] = [
    ["published name wins over account name", "Asha Mehta", owner("Asha Patel"), "Asha Mehta"],
    ["never-edited profile", "Asha Patel", owner("Asha Patel"), "Asha Patel"],
    ["null workspace name", null, owner("Asha Patel"), "Asha Patel"],
    ["empty workspace name", "", owner("Asha Patel"), "Asha Patel"],
    ["blank workspace name", "   ", owner("Asha Patel"), "Asha Patel"],
    ["padded workspace name", "  Asha Mehta  ", owner("Asha Patel"), "Asha Mehta"],
    ["both names null", null, owner(null), "asha"],
    ["null workspace name, blank account name", null, owner("   "), "asha"],
    ["no owner", "Asha Mehta", [], "Asha Mehta"],
    ["no owner, null workspace name", null, [], "asha"],
    ["nothing to show", null, owner(null), "", null],
];

for (const [label, name, members, expected, username = "asha"] of nameCases) {
    test(label, async () => {
        workspace = { name, username, members, links: [] };

        const body = await (await get()).json();

        assert.equal(body.user.name, expected);
    });
}

test("keeps the rest of the response", async () => {
    workspace = {
        name: "Asha Patel",
        username: "asha",
        members: owner("Asha Patel", "https://example.com/asha.png"),
        links: [
            { id: "1", platform: "github", url: "https://github.com/asha", label: "GitHub", pinCode: null },
            { id: "2", platform: "linkedin", url: "https://linkedin.com/in/asha", label: null, pinCode: "1234" },
        ],
    };

    const res = await get();

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("access-control-allow-methods"), "GET, OPTIONS");
    assert.equal(res.headers.get("access-control-allow-headers"), "Content-Type");
    assert.deepEqual(await res.json(), {
        user: { name: "Asha Patel", username: "asha", image: "https://example.com/asha.png" },
        links: [
            { id: "1", platform: "github", url: "https://github.com/asha", label: "GitHub", locked: false },
            { id: "2", platform: "linkedin", url: null, label: null, locked: true },
        ],
    });
});
