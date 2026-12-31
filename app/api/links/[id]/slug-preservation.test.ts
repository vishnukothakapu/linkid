import assert from "node:assert/strict";
import { mock, test, before } from "node:test";

mock.module("next-auth", {
    namedExports: { getServerSession: async () => ({ user: { id: "owner-user-id" } }) },
});
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/profileCache", { namedExports: { writeThroughProfileCache: async () => {} } });
mock.module("@/lib/workspace", { namedExports: { resolveActiveWorkspace: async () => ({ id: "owner-workspace", role: "OWNER" }) } });
mock.module("@/lib/rateLimit", { namedExports: { checkRateLimit: async () => true, rateLimitResponse: () => new Response(null, { status: 429 }) } });
mock.module("@/lib/pusher", { namedExports: { triggerPusherEvent: async () => {} } });

type StoredLink = {
    id: string;
    workspaceId: string;
    label: string;
    platform: string;
    alias: string | null;
    url: string;
    isPublic: boolean;
    startDate: Date | null;
    endDate: Date | null;
    pinCode: string | null;
};
let storedLink: StoredLink | null = null;

function captureUpdate(args: { data: Partial<StoredLink> }) {
    if (storedLink) storedLink = { ...storedLink, ...args.data };
    return Promise.resolve(storedLink ?? {});
}

const mockPrisma = {
    $transaction: (cb: (tx: unknown) => unknown) => cb({
        workspace: { update: async () => ({ id: "owner-workspace" }) },
        link: {
            findFirst: async () => null,
            update: captureUpdate,
        },
    }),
    link: {
        findUnique: async () => storedLink,
        update: captureUpdate,
        // Model the redirect lookup against the record updated by the real PUT.
        findFirst: async ({ where }: { where: { workspaceId: string; isPublic: boolean; OR: Array<Partial<StoredLink>> } }) => {
            const link = storedLink;
            return link && link.workspaceId === where.workspaceId && link.isPublic === where.isPublic &&
                where.OR.some((predicate) => Object.entries(predicate).every(([key, value]) => link[key as keyof StoredLink] === value))
                ? link : null;
        },
    },
};
mock.module("@/lib/prisma", { defaultExport: mockPrisma, namedExports: { prisma: mockPrisma } });
mock.module("next/headers", { namedExports: { headers: async () => new Headers() } });
mock.module("@/lib/analytics", { namedExports: { trackLinkClick: async () => {} } });
mock.module("@/lib/userLookup", { namedExports: { resolveUserByUsername: async () => ({ user: { id: "owner-workspace" } }) } });

let PUT: typeof import("@/app/api/links/[id]/route").PUT;
let PlatformRedirect: typeof import("@/app/[username]/[platform]/page").default;

before(async () => {
    PUT = (await import("@/app/api/links/[id]/route")).PUT;
    PlatformRedirect = (await import("@/app/[username]/[platform]/page")).default;
});

function putRequest(body: unknown): Request {
    return new Request("http://localhost/api/links/test-id", {
        method: "PUT",
        headers: { "content-type": "application/json", "x-workspace-id": "owner-workspace" },
        body: JSON.stringify(body),
    });
}

function ctx() {
    return { params: Promise.resolve({ id: "test-id" }) };
}

function makeCustomLink(overrides: Partial<StoredLink> = {}): StoredLink {
    return {
        id: "test-id",
        workspaceId: "owner-workspace",
        label: "My Portfolio",
        platform: "my-portfolio",
        alias: null,
        url: "https://example.com/projects",
        isPublic: true,
        startDate: null,
        endDate: null,
        pinCode: null,
        ...overrides,
    };
}

async function assertRedirect(slug: string, destination: string) {
    await assert.rejects(
        () => PlatformRedirect({ params: Promise.resolve({ username: "test-user", platform: slug }) }),
        (error: unknown) => {
            const digest = (error as { digest?: string }).digest;
            return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;") &&
                digest.includes(";" + destination + ";");
        },
    );
}

test("PUT display-name-only edit preserves a custom link's existing public route", async () => {
    storedLink = makeCustomLink();
    try {
        await assertRedirect("my-portfolio", storedLink.url);
        const res = await PUT(putRequest({ label: "Work Samples" }), ctx());
        assert.equal(res.status, 200);
        const { link } = await res.json();
        assert.equal(link.label, "Work Samples");
        assert.equal(link.platform, "my-portfolio");
        await assertRedirect("my-portfolio", "https://example.com/projects");
    } finally {
        storedLink = null;
    }
});

test("PUT dashboard save with unchanged URL and website type keeps the slug even for a non-ASCII label", async () => {
    storedLink = makeCustomLink();
    try {
        const res = await PUT(putRequest({ url: storedLink.url, platform: "website", label: "作品" }), ctx());
        assert.equal(res.status, 200);
        const { link } = await res.json();
        assert.equal(link.label, "作品");
        assert.equal(link.platform, "my-portfolio");
        await assertRedirect("my-portfolio", "https://example.com/projects");
    } finally {
        storedLink = null;
    }
});

test("PUT custom destination edit keeps the slug and an existing explicit alias", async () => {
    storedLink = makeCustomLink({ label: "Work Samples", alias: "portfolio" });
    try {
        const res = await PUT(putRequest({ url: "https://example.org/new", platform: "website", label: "Work Samples" }), ctx());
        assert.equal(res.status, 200);
        const { link } = await res.json();
        assert.equal(link.platform, "my-portfolio");
        assert.equal(link.alias, "portfolio");
        assert.equal(link.url, "https://example.org/new");
        await assertRedirect("portfolio", "https://example.org/new");
    } finally {
        storedLink = null;
    }
});

test("PUT explicit platform change still updates the platform", async () => {
    storedLink = makeCustomLink();
    try {
        const res = await PUT(putRequest({ url: "https://github.com/test-user", platform: "github", label: "GitHub" }), ctx());
        assert.equal(res.status, 200);
        const { link } = await res.json();
        assert.equal(link.platform, "github");
        await assertRedirect("github", "https://github.com/test-user");
    } finally {
        storedLink = null;
    }
});

test("PUT converting a known platform to a custom website still generates a slug", async () => {
    storedLink = makeCustomLink({ platform: "github", label: "GitHub", url: "https://github.com/test-user" });
    try {
        const res = await PUT(putRequest({ url: "https://example.com/new", platform: "website", label: "My Site" }), ctx());
        assert.equal(res.status, 200);
        const { link } = await res.json();
        assert.equal(link.platform, "my-site");
        await assertRedirect("my-site", "https://example.com/new");
    } finally {
        storedLink = null;
    }
});

for (const submittedPlatform of ["portfolio", "website"]) {
    test(`PUT preserves a "portfolio" slug when the editor sends "${submittedPlatform}"`, async () => {
        storedLink = makeCustomLink({ label: "Portfolio", platform: "portfolio" });
        try {
            await assertRedirect("portfolio", storedLink.url);
            const res = await PUT(putRequest({ url: storedLink.url, platform: submittedPlatform, label: "Work Samples" }), ctx());
            assert.equal(res.status, 200);
            const { link } = await res.json();
            assert.equal(link.label, "Work Samples");
            assert.equal(link.platform, "portfolio");
            await assertRedirect("portfolio", "https://example.com/projects");
        } finally {
            storedLink = null;
        }
    });
}
