import assert from "node:assert/strict";
import test from "node:test";
import type { Link } from "@prisma/client";

import { nestLinks } from "./linkTree";

function makeLink(overrides: Partial<Link>): Link {
    return {
        id: "link-1",
        platform: "github",
        alias: null,
        label: "Link",
        url: "https://github.com/example",
        position: 0,
        clicks: 0,
        isPublic: true,
        isGroup: false,
        parentId: null,
        pinCode: null,
        isSocialIcon: false,
        startDate: null,
        endDate: null,
        workspaceId: "ws-1",
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

test("nestLinks nests children under their group in order", () => {
    const links = [
        makeLink({ id: "group", isGroup: true, platform: "system_group" }),
        makeLink({ id: "a", parentId: "group", position: 1 }),
        makeLink({ id: "b", parentId: "group", position: 2 }),
        makeLink({ id: "solo" }),
    ];

    const result = nestLinks(links);

    assert.deepEqual(result.map((l) => l.id), ["group", "solo"]);
    assert.deepEqual(result[0].children?.map((l) => l.id), ["a", "b"]);
    assert.equal(result[1].children, undefined);
});

test("nestLinks promotes links whose parent group is missing instead of dropping them", () => {
    const links = [
        makeLink({ id: "orphan", parentId: "ghost-group" }),
        makeLink({ id: "solo" }),
    ];

    const result = nestLinks(links);

    assert.deepEqual(result.map((l) => l.id), ["orphan", "solo"]);
});

test("nestLinks promotes links whose parent is not a group", () => {
    const links = [
        makeLink({ id: "child", parentId: "regular" }),
        makeLink({ id: "regular", isGroup: false }),
    ];

    const result = nestLinks(links);

    assert.deepEqual(result.map((l) => l.id), ["child", "regular"]);
    assert.equal(result[1].children, undefined);
});

test("nestLinks gives an empty children array to a childless group", () => {
    const result = nestLinks([makeLink({ id: "group", isGroup: true })]);

    assert.deepEqual(result[0].children, []);
});
