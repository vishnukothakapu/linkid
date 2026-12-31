import type { Link } from "@prisma/client";

/**
 * Transforms a flat list of links into a nested structure.
 * Groups (isGroup=true) get a `children` array of their child links.
 * Top-level links (parentId=null) without isGroup remain unchanged.
 *
 * A link whose parentId points at a group that is not in the list (e.g.
 * the group was filtered out of a public-profile query as private) or at
 * a non-group link is promoted to top level instead of being dropped,
 * so visible links never silently disappear.
 */
export function nestLinks(links: Link[]): (Link & { children?: Link[] })[] {
    const byId = new Map(links.map((link) => [link.id, link]));
    const childrenMap = new Map<string, Link[]>();
    const topLevel: Link[] = [];

    for (const link of links) {
        const parent = link.parentId ? byId.get(link.parentId) : undefined;
        if (parent?.isGroup) {
            const siblings = childrenMap.get(link.parentId!) || [];
            siblings.push(link);
            childrenMap.set(link.parentId!, siblings);
        } else {
            topLevel.push(link);
        }
    }

    return topLevel.map(link => {
        if (link.isGroup) {
            return { ...link, children: childrenMap.get(link.id) || [] };
        }
        return link;
    });
}
