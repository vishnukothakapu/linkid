import assert from "node:assert/strict";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import {
  LinkReorderError,
  parseReorderInput,
  reorderWorkspaceLinks,
  lockWorkspaceTopology,
} from "./linkReorder";

test("reorder payload validation rejects missing revisions, duplicate and malformed ids", () => {
  for (const value of [
    null,
    {},
    { baseRevision: -1, orderedIds: [] },
    { baseRevision: 0, orderedIds: [1] },
    { baseRevision: 0, orderedIds: ["a"], groupOrders: { g: ["a"] } },
    { baseRevision: 0, orderedIds: [], groupOrders: { g: "bad" } },
  ])
    assert.throws(() => parseReorderInput(value), LinkReorderError);
});

test(
  "PostgreSQL topology revisions serialize reorder and every topology writer",
  { skip: !process.env.LINK_REORDER_TEST_URL },
  async (t) => {
    const pool = new pg.Pool({
      connectionString: process.env.LINK_REORDER_TEST_URL,
    });
    const client = new PrismaClient({ adapter: new PrismaPg(pool) });
    const workspaces: string[] = [];
    async function seed() {
      const workspace = await client.workspace.create({
        data: { name: "Reorder test" },
      });
      workspaces.push(workspace.id);
      const links = [];
      for (let i = 0; i < 3; i++)
        links.push(
          await client.link.create({
            data: {
              workspaceId: workspace.id,
              platform: "website",
              label: `Link ${i}`,
              url: `https://example.com/${i}`,
              position: i + 1,
            },
          }),
        );
      return {
        workspace,
        links,
        revision: (
          await client.workspace.findUniqueOrThrow({
            where: { id: workspace.id },
          })
        ).linkRevision,
      };
    }
    const conflict = (error: unknown) =>
      error instanceof LinkReorderError && error.status === 409;
    try {
      await t.test(
        "two simultaneous reorders from one snapshot accept exactly one",
        async () => {
          const { workspace, links, revision } = await seed();
          const input = (ids: string[]) =>
            parseReorderInput({ baseRevision: revision, orderedIds: ids });
          const results = await Promise.allSettled([
            reorderWorkspaceLinks(
              client,
              workspace.id,
              input(links.map((l) => l.id).reverse()),
            ),
            reorderWorkspaceLinks(
              client,
              workspace.id,
              input([links[1].id, links[0].id, links[2].id]),
            ),
          ]);
          assert.equal(
            results.filter((r) => r.status === "fulfilled").length,
            1,
          );
          assert.equal(
            results.filter((r) => r.status === "rejected" && conflict(r.reason))
              .length,
            1,
          );
          const accepted = results.find((r) => r.status === "fulfilled");
          assert.ok(accepted && accepted.status === "fulfilled");
          assert.ok(accepted.value.revision > revision);
          await assert.rejects(
            reorderWorkspaceLinks(
              client,
              workspace.id,
              input(links.map((l) => l.id)),
            ),
            conflict,
          );
        },
      );
      for (const mutation of ["create", "delete", "group", "move", "identity"])
        await t.test(
          `${mutation} invalidates a prior snapshot atomically`,
          async () => {
            const { workspace, links, revision } = await seed();
            if (mutation === "create")
              await client.link.create({
                data: {
                  workspaceId: workspace.id,
                  platform: "website",
                  label: "New",
                  url: "https://new.example",
                },
              });
            if (mutation === "delete")
              await client.link.delete({ where: { id: links[0].id } });
            if (mutation === "group")
              await client.link.update({
                where: { id: links[0].id },
                data: { isGroup: true },
              });
            if (mutation === "move")
              await client.link.update({
                where: { id: links[0].id },
                data: { position: 99 },
              });
            if (mutation === "identity")
              await client.link.update({
                where: { id: links[0].id },
                data: { id: `changed-${links[0].id}` },
              });
            await assert.rejects(
              reorderWorkspaceLinks(
                client,
                workspace.id,
                parseReorderInput({
                  baseRevision: revision,
                  orderedIds: links.map((l) => l.id),
                }),
              ),
              conflict,
            );
          },
        );
      await t.test(
        "invalid groups roll back revision and link writes; other workspaces remain independent",
        async () => {
          const a = await seed(),
            b = await seed();
          const before = await client.workspace.findUniqueOrThrow({
            where: { id: a.workspace.id },
          });
          await assert.rejects(
            reorderWorkspaceLinks(
              client,
              a.workspace.id,
              parseReorderInput({
                baseRevision: a.revision,
                orderedIds: [a.links[0].id, a.links[2].id],
                groupOrders: { [a.links[0].id]: [a.links[1].id] },
              }),
            ),
            /Groups must/,
          );
          assert.equal(
            (
              await client.workspace.findUniqueOrThrow({
                where: { id: a.workspace.id },
              })
            ).linkRevision,
            before.linkRevision,
          );
          await assert.rejects(
            reorderWorkspaceLinks(
              client,
              a.workspace.id,
              parseReorderInput({
                baseRevision: a.revision,
                orderedIds: b.links.map((l) => l.id),
              }),
            ),
            /Invalid link/,
          );
          const accepted = await reorderWorkspaceLinks(
            client,
            b.workspace.id,
            parseReorderInput({
              baseRevision: b.revision,
              orderedIds: b.links.map((l) => l.id).reverse(),
            }),
          );
          assert.ok(accepted.revision > b.revision);
          assert.equal(
            (
              await client.workspace.findUniqueOrThrow({
                where: { id: a.workspace.id },
              })
            ).linkRevision,
            a.revision,
          );
        },
      );
      await t.test(
        "deletion locks the workspace before link rows during a reorder",
        async () => {
          const { workspace, links, revision } = await seed();
          const results = await Promise.allSettled([
            reorderWorkspaceLinks(
              client,
              workspace.id,
              parseReorderInput({
                baseRevision: revision,
                orderedIds: links.map((link) => link.id).reverse(),
              }),
            ),
            client.$transaction(async (tx) => {
              await lockWorkspaceTopology(tx, workspace.id);
              await tx.link.delete({ where: { id: links[0].id } });
            }),
          ]);
          assert.equal(results[1].status, "fulfilled");
          assert.ok(
            results[0].status === "fulfilled" || conflict(results[0].reason),
          );
          assert.equal(
            await client.link.count({ where: { workspaceId: workspace.id } }),
            2,
          );
        },
      );
      await t.test(
        "group children and empty snapshots are supported",
        async () => {
          const { workspace, links } = await seed();
          await client.link.update({
            where: { id: links[0].id },
            data: { isGroup: true },
          });
          const revision = (
            await client.workspace.findUniqueOrThrow({
              where: { id: workspace.id },
            })
          ).linkRevision;
          await reorderWorkspaceLinks(
            client,
            workspace.id,
            parseReorderInput({
              baseRevision: revision,
              orderedIds: [links[0].id],
              groupOrders: { [links[0].id]: [links[2].id, links[1].id] },
            }),
          );
          assert.equal(
            (
              await client.link.findUniqueOrThrow({
                where: { id: links[2].id },
              })
            ).parentId,
            links[0].id,
          );
          await client.link.deleteMany({
            where: { workspaceId: workspace.id },
          });
          const empty = (
            await client.workspace.findUniqueOrThrow({
              where: { id: workspace.id },
            })
          ).linkRevision;
          assert.equal(
            (
              await reorderWorkspaceLinks(
                client,
                workspace.id,
                parseReorderInput({ baseRevision: empty, orderedIds: [] }),
              )
            ).changed,
            0,
          );
        },
      );
    } finally {
      await client.workspace.deleteMany({ where: { id: { in: workspaces } } });
      await client.$disconnect();
      await pool.end();
    }
  },
);
