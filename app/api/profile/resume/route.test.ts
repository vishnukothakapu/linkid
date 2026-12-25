import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { NextRequest } from "next/server";

let storedUrl: string | null = null;

mock.module("next-auth", {
    namedExports: { getServerSession: async () => ({ user: { id: "user-id" } }) },
});
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/workspace", {
    namedExports: { resolveActiveWorkspace: async () => ({ id: "workspace-id" }) },
});
mock.module("@/lib/profileCache", {
    namedExports: { invalidateProfileCache: async () => {}, writeThroughProfileCache: async () => {} },
});
mock.module("@/lib/prisma", {
    defaultExport: {
        workspace: {
            update: async ({ data }: { data: { resumeUrl: string | null } }) => {
                storedUrl = data.resumeUrl;
                return data;
            },
        },
    },
});

let PATCH: (req: NextRequest) => Promise<Response>;

before(async () => {
    ({ PATCH } = await import("./route"));
});

beforeEach(() => {
    storedUrl = "https://example.com/old.pdf";
});

function patch(resumeUrl: string | null) {
    return PATCH(
        new Request("http://localhost/api/profile/resume", {
            method: "PATCH",
            body: JSON.stringify({ resumeUrl }),
        }) as NextRequest
    );
}

test("PATCH returns the normalized URL it stored", async () => {
    const response = await patch("example.com:443/cv.pdf");

    assert.equal(response.status, 200);
    assert.equal(storedUrl, "https://example.com/cv.pdf");
    assert.deepEqual(await response.json(), { success: true, resumeUrl: "https://example.com/cv.pdf" });
});

test("PATCH returns null after the resume is removed", async () => {
    const response = await patch(null);

    assert.equal(response.status, 200);
    assert.equal(storedUrl, null);
    assert.deepEqual(await response.json(), { success: true, resumeUrl: null });
});
