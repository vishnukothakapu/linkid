import { Prisma, type PrismaClient } from "@prisma/client";

export class LinkReorderError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export type ReorderInput = {
  baseRevision: number;
  orderedIds: string[];
  groupOrders: Record<string, string[]>;
};
export function parseReorderInput(body: unknown): ReorderInput {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new LinkReorderError("Invalid reorder body");
  const value = body as Record<string, unknown>;
  if (
    !Number.isSafeInteger(value.baseRevision) ||
    (value.baseRevision as number) < 0
  )
    throw new LinkReorderError("baseRevision is required");
  const ids = (value: unknown): value is string[] =>
    Array.isArray(value) &&
    value.length <= 500 &&
    value.every(
      (id) => typeof id === "string" && id.length > 0 && id.length <= 100,
    );
  if (!ids(value.orderedIds)) throw new LinkReorderError("Invalid orderedIds");
  const groups = value.groupOrders ?? {};
  if (
    !groups ||
    typeof groups !== "object" ||
    Array.isArray(groups) ||
    Object.keys(groups).length > 500
  )
    throw new LinkReorderError("Invalid groupOrders");
  const groupOrders: Record<string, string[]> = Object.create(null);
  for (const [group, children] of Object.entries(groups)) {
    if (!ids(children)) throw new LinkReorderError("Invalid group children");
    groupOrders[group] = children;
  }
  const flat = [...value.orderedIds, ...Object.values(groupOrders).flat()];
  if (flat.length > 500 || new Set(flat).size !== flat.length)
    throw new LinkReorderError("Duplicate IDs or too many links");
  return {
    baseRevision: value.baseRevision as number,
    orderedIds: value.orderedIds,
    groupOrders,
  };
}

/** Take the shared topology lock before locking any individual Link row. */
export async function lockWorkspaceTopology(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  await tx.workspace.update({
    where: { id: workspaceId },
    data: { linkRevision: { increment: 0 } },
    select: { id: true },
  });
}

export async function reorderWorkspaceLinks(
  client: PrismaClient,
  workspaceId: string,
  input: ReorderInput,
) {
  try {
    return await client.$transaction(async (tx) => {
      // The workspace row is the shared lock for every topology writer (see SQL trigger).
      const cas = await tx.workspace.updateMany({
        where: { id: workspaceId, linkRevision: input.baseRevision },
        data: { linkRevision: { increment: 1 } },
      });
      if (cas.count !== 1)
        throw new LinkReorderError("LINK_TOPOLOGY_CONFLICT", 409);
      const links = await tx.link.findMany({
        where: { workspaceId },
        select: { id: true, parentId: true, position: true, isGroup: true },
      });
      const byId = new Map(links.map((link) => [link.id, link]));
      const flat = [
        ...input.orderedIds,
        ...Object.values(input.groupOrders).flat(),
      ];
      if (flat.length !== links.length)
        throw new LinkReorderError("Must reorder all links at once");
      if (flat.some((id) => !byId.has(id)))
        throw new LinkReorderError("Invalid link IDs", 403);
      for (const [group, children] of Object.entries(input.groupOrders)) {
        if (!input.orderedIds.includes(group) || !byId.get(group)?.isGroup)
          throw new LinkReorderError("Groups must be top-level group links");
        if (children.some((id) => byId.get(id)?.isGroup))
          throw new LinkReorderError("Groups cannot be nested");
      }
      let changed = 0;
      for (const [parentId, ids] of [
        [null, input.orderedIds],
        ...Object.entries(input.groupOrders),
      ] as [string | null, string[]][]) {
        for (const [index, id] of ids.entries()) {
          const old = byId.get(id)!;
          if (old.position === index + 1 && old.parentId === parentId) continue;
          const result = await tx.link.updateMany({
            where: { id, workspaceId },
            data: { position: index + 1, parentId },
          });
          if (result.count !== 1)
            throw new LinkReorderError("LINK_TOPOLOGY_CONFLICT", 409);
          changed++;
        }
      }
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { linkRevision: true },
      });
      return { ok: true, changed, revision: workspace.linkRevision };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      throw new LinkReorderError("LINK_TOPOLOGY_CONFLICT", 409);
    throw error;
  }
}
