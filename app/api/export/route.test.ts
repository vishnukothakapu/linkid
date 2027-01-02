import assert from "node:assert/strict";
import { mock, test } from "node:test";

let profileName = "";

mock.module("next-auth", {
    namedExports: { getServerSession: async () => ({ user: { id: "user-1" } }) },
});
mock.module("@/lib/auth", { namedExports: { authOptions: {} } });
mock.module("@/lib/workspace", {
    namedExports: { resolveActiveWorkspace: async () => ({ id: "ws-1" }) },
});
mock.module("@/lib/userLookup", {
    namedExports: { resolveWorkspaceByUsernameOrAlias: async () => ({ workspaceId: "ws-1" }) },
});
mock.module("@/lib/prisma", {
    defaultExport: {
        workspace: {
            findUnique: async () => ({
                id: "ws-1",
                name: profileName,
                username: "alice",
                bio: null,
                members: [{ user: { name: "Old Name", image: null, email: null } }],
                links: [],
            }),
        },
    },
});
mock.module("@/lib/generateResumePDF", {
    namedExports: { generateResumePDF: () => ({ type: "resume-document" }) },
});
mock.module("@react-pdf/renderer", {
    namedExports: {
        renderToBuffer: async () => Buffer.from("pdf-bytes"),
        Font: { register: () => {}, clear: () => {}, load: async () => {} },
    },
});

const routes: [string, "vcf" | "pdf", () => Promise<Response>][] = [
    ["logged-in vCard", "vcf", async () => (await import("@/app/api/export/vcard/route")).GET()],
    [
        "public vCard",
        "vcf",
        async () =>
            (await import("@/app/api/export/vcard/[username]/route")).GET(
                new Request("http://localhost/api/export/vcard/alice"),
                { params: Promise.resolve({ username: "alice" }) },
            ),
    ],
    ["logged-in resume", "pdf", async () => (await import("@/app/api/export/resume/route")).GET()],
];

for (const [route, extension, get] of routes) {
    test(`${route} names the file after a non-Latin profile name`, async () => {
        profileName = "देवांग शर्मा";
        const res = await get();
        assert.equal(res.status, 200);

        const header = res.headers.get("content-disposition") ?? "";
        const encoded = header.match(/filename\*=UTF-8''(.+)$/)?.[1] ?? "";
        assert.equal(decodeURIComponent(encoded), `देवांग_शर्मा_profile.${extension}`);
        assert.ok(header.startsWith(`attachment; filename="alice_profile.${extension}";`), header);
    });

    test(`${route} keeps the plain header for a Latin profile name`, async () => {
        profileName = "Ada Lovelace";
        const res = await get();
        assert.equal(res.status, 200);
        assert.equal(
            res.headers.get("content-disposition"),
            `attachment; filename="Ada_Lovelace_profile.${extension}"`,
        );
    });
}
