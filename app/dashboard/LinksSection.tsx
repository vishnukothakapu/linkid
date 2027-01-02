"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, FolderPlus, Search, X } from "lucide-react";
import { EmptyLinksState } from "./EmptyLinksState";
import { BulkVisibility } from "./BulkVisibility";
import { LinkItem } from "./LinkItem";
import { GroupItem } from "./GroupItem";
import AddLinkBox from "./AddLinkBox";
import CreateGroupDialog from "./CreateGroupDialog";
import type { Link as ProfileLink } from "@/app/[username]/types/type";
import React from "react";

// dnd-kit
import { CollisionDetection, DndContext, DragEndEvent, DragOverEvent, DraggableAttributes, DragOverlay, DragStartEvent, pointerWithin, useDroppable } from "@dnd-kit/core";
import type { SyntheticListenerMap } from "@dnd-kit/core/dist/hooks/utilities";
import {
    SortableContext,
    arrayMove,
    verticalListSortingStrategy,
    useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import useDebounce from "@/hooks/useDebounce";
import toast from "react-hot-toast";
import { getCsrfToken } from "@/lib/csrfClient";
import type { PlatformValue } from "@/lib/constants";
import { filterLinksBySearch } from "./linkSearch";

type LinksSectionProps = {
    onSaveVisibility?: React.ComponentProps<typeof BulkVisibility>["save"];
    username: string;
    workspaceId?: string;
    revision?: number;
    links: ProfileLink[];
    showAdd: boolean;
    setShowAdd: React.Dispatch<React.SetStateAction<boolean>>;
    showGroupAdd: boolean;
    setShowGroupAdd: React.Dispatch<React.SetStateAction<boolean>>;
    onExport: () => void;
    onAdd: (link: ProfileLink) => void | Promise<void>;
    onAddGroup: (group: ProfileLink) => void | Promise<void>;
    onUpdate: (id: string, url: string, label?: string, platform?: string, startDate?: Date | null, endDate?: Date | null, pinCode?: string | null, isSocialIcon?: boolean) => Promise<boolean>;
    onToggleVisibility: (id: string, isPublic: boolean) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onDeleteGroup: (groupId: string, deleteChildren: boolean) => Promise<void>;
    onRenameGroup: (groupId: string, newName: string) => Promise<void>;
    onReorder: (links: ProfileLink[], revision?: number) => void;
};

function SortableLinkWrapper({
    link,
    children,
    disabled = false,
}: {
    link: ProfileLink;
    children: React.ReactNode;
    disabled?: boolean;
}) {
    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
        id: link.id,
        disabled,
    });

    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            data-testid="link-item"
            data-link-id={link.id}
        >
            {React.isValidElement(children)
                ? React.cloneElement(children as React.ReactElement<{ dragAttributes?: DraggableAttributes; dragListeners?: SyntheticListenerMap }>, {
                      dragListeners: listeners,
                      dragAttributes: attributes,
                  })
                : children}
        </div>
    );
}

function SortableGroupWrapper({
    group,
    children,
    disabled = false,
}: {
    group: ProfileLink;
    children: React.ReactNode;
    disabled?: boolean;
}) {
    const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
        id: group.id,
        disabled,
    });

    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            data-testid="group-item"
            data-group-id={group.id}
        >
            {React.isValidElement(children)
                ? React.cloneElement(children as React.ReactElement<{ dragAttributes?: DraggableAttributes; dragListeners?: SyntheticListenerMap }>, {
                      dragListeners: listeners,
                      dragAttributes: attributes,
                  })
                : children}
        </div>
    );
}

const TOP_LEVEL_END_ID = "top-level-end";

/** Lets a link leave its group even when there is no link outside to drop it next to. */
function TopLevelEndDropZone() {
    const { setNodeRef, isOver } = useDroppable({ id: TOP_LEVEL_END_ID });

    return (
        <p
            ref={setNodeRef}
            className={`rounded-xl border border-dashed p-3 text-center text-xs italic text-muted-foreground ${isOver ? "border-primary bg-primary/5" : ""}`}
        >
            Drop here to keep the link outside groups
        </p>
    );
}

/**
 * Flatten the nested link structure to get all IDs for reorder payload
 */
function buildReorderPayload(links: ProfileLink[]) {
    const orderedIds: string[] = [];
    const groupOrders: Record<string, string[]> = {};

    for (const item of links) {
        orderedIds.push(item.id);
        if (item.isGroup && item.children) {
            groupOrders[item.id] = item.children.map((c) => c.id);
        }
    }

    return { orderedIds, groupOrders };
}

/**
 * Find a link by ID in the nested structure
 */
function findLinkById(links: ProfileLink[], id: string): { link: ProfileLink; parentId: string | null } | null {
    for (const item of links) {
        if (item.id === id) return { link: item, parentId: null };
        if (item.isGroup && item.children) {
            for (const child of item.children) {
                if (child.id === id) return { link: child, parentId: item.id };
            }
        }
    }
    return null;
}

export function LinksSection({
    onSaveVisibility,
    username,
    workspaceId = "",
    revision = 0,
    links,
    showAdd,
    setShowAdd,
    showGroupAdd,
    setShowGroupAdd,
    onExport,
    onAdd,
    onAddGroup,
    onUpdate,
    onToggleVisibility,
    onDelete,
    onDeleteGroup,
    onRenameGroup,
    onReorder,
}: LinksSectionProps) {
    const [localLinks, setLocalLinks] = React.useState<ProfileLink[]>(links);
    const localLinksRef = React.useRef(localLinks);
    const [isSaving, setIsSaving] = React.useState(false);
    const [activeId, setActiveId] = React.useState<string | null>(null);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [initialPlatform, setInitialPlatform] = React.useState<PlatformValue | undefined>(undefined);

    const handleOpenAdd = React.useCallback((platform?: PlatformValue) => {
        setInitialPlatform(platform);
        setShowAdd(true);
        setShowGroupAdd(false);
    }, [setShowAdd, setShowGroupAdd]);

    const updateLocalLinks = React.useCallback((newLinks: ProfileLink[] | ((prev: ProfileLink[]) => ProfileLink[])) => {
        setLocalLinks(prev => {
            const next = typeof newLinks === "function" ? newLinks(prev) : newLinks;
            localLinksRef.current = next;
            return next;
        });
    }, []);

    const revisionRef = React.useRef(revision);
    const mountedRef = React.useRef(true);
    React.useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; pendingPayloadRef.current = null; }; }, []);
    const isReorderingRef = React.useRef(false);
    // The list as it was before the active drag, without the drag's live preview.
    const dragStartLinksRef = React.useRef<ProfileLink[] | null>(null);
    const inFlightRef = React.useRef(false);
    const pendingPayloadRef = React.useRef<{ baseRevision: number; orderedIds: string[]; groupOrders: Record<string, string[]> } | null>(null);

    React.useEffect(() => {
        if (!isReorderingRef.current) {
            revisionRef.current = revision;
            if (JSON.stringify(links) !== JSON.stringify(localLinksRef.current)) {
                localLinksRef.current = links;
                setLocalLinks(links);
            }
        }
    }, [links, revision]);

    const saveOrder = React.useCallback(async () => {
        if (inFlightRef.current || !mountedRef.current) return;
        inFlightRef.current = true;
        isReorderingRef.current = true;
        setIsSaving(true);
        try {
            while (pendingPayloadRef.current && mountedRef.current) {
                const payload = pendingPayloadRef.current;
                pendingPayloadRef.current = null;
                const token = await getCsrfToken();
                const res = await fetch("/api/links/reorder", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "x-csrf-token": token, "x-workspace-id": workspaceId },
                    body: JSON.stringify(payload),
                });
                if (!mountedRef.current) return;
                if (!res.ok) throw new Error(res.status === 409 ? "The link order changed in another tab. Review the refreshed links and drag again." : "The order could not be saved. Review the refreshed links and drag again.");
                const accepted = await res.json();
                if (!Number.isSafeInteger(accepted.revision)) throw new Error("The server returned an invalid order revision. Reload before trying again.");
                revisionRef.current = accepted.revision;
                onReorder(localLinksRef.current, accepted.revision);
                // A later drag includes our accepted changes; it may follow this known
                // commit, but must still conflict with any intervening remote writer.
                const queued = pendingPayloadRef.current as (ReturnType<typeof buildReorderPayload> & { baseRevision: number }) | null;
                if (queued) queued.baseRevision = accepted.revision;
            }
        } catch (error) {
            // Never replay a queued intent from a stale or uncertain snapshot.
            pendingPayloadRef.current = null;
            if (!mountedRef.current) return;
            toast.error(error instanceof Error ? error.message : "Could not save the order.");
            try {
                const refresh = await fetch("/api/links", { cache: "no-store", headers: { "x-workspace-id": workspaceId } });
                if (!refresh.ok) throw new Error("Refresh failed");
                const data = await refresh.json();
                if (!Number.isSafeInteger(data.revision)) throw new Error("Invalid revision");
                if (!mountedRef.current) return;
                revisionRef.current = data.revision;
                updateLocalLinks(data.links || []);
                if (dragStartLinksRef.current) dragStartLinksRef.current = data.links || [];
                onReorder(data.links || [], data.revision);
            } catch {
                toast.error("Could not refresh the link order. Reload this page before dragging again.");
                revisionRef.current = -1;
            }
            pendingPayloadRef.current = null;
        } finally {
            inFlightRef.current = false;
            isReorderingRef.current = false;
            if (mountedRef.current) setIsSaving(false);
        }
    }, [updateLocalLinks, onReorder, workspaceId]);

    const debouncedSave = useDebounce(() => saveOrder(), 500);

    const triggerReorder = React.useCallback((newList: ProfileLink[]) => {
        if (revisionRef.current < 0) { toast.error("Reload this page before dragging again."); return; }
        updateLocalLinks(newList);
        onReorder(newList);
        isReorderingRef.current = true;
        pendingPayloadRef.current = { ...buildReorderPayload(newList), baseRevision: revisionRef.current };
        debouncedSave();
    }, [debouncedSave, onReorder, updateLocalLinks]);

    // For links the whole group is one drop target. If the group's own sortable item also
    // reacted to links, it would slide away to swap places with the link being dropped on it.
    const detectCollisions = React.useCallback<CollisionDetection>((args) => {
        const current = localLinksRef.current;
        const find = (id: string | number) => findLinkById(current, String(id));
        const hits = pointerWithin(args);

        if (find(args.active.id)?.link.isGroup) {
            return hits.filter(({ id }) => find(id)?.parentId === null);
        }
        const targets = hits.filter(({ id }) => !find(id)?.link.isGroup);
        const linkTargets = targets.filter(({ id }) => find(id));
        return linkTargets.length > 0 ? linkTargets : targets;
    }, []);

    const handleDragStart = React.useCallback((event: DragStartEvent) => {
        if (searchQuery.trim()) return;
        dragStartLinksRef.current = localLinksRef.current;
        setActiveId(String(event.active.id));
    }, [searchQuery]);

    const handleDragOver = React.useCallback((event: DragOverEvent) => {
        if (searchQuery.trim()) return;
        const { active, over } = event;
        if (!over) return;

        const activeIdStr = String(active.id);
        const overIdStr = String(over.id);

        const activeFound = findLinkById(localLinks, activeIdStr);
        if (!activeFound) return;
        if (activeFound.link.isGroup) return; // Don't allow groups into groups

        let targetParentId: string | null = null;
        if (overIdStr.startsWith("group-drop-")) {
            targetParentId = overIdStr.replace("group-drop-", "");
        } else {
            const overFound = findLinkById(localLinks, overIdStr);
            if (overFound) {
                targetParentId = overFound.parentId;
            }
        }

        if (activeFound.parentId !== targetParentId) {
            const newLinks = [...localLinks];
            
            // Remove from old location
            let movingLink: ProfileLink | null = null;
            if (activeFound.parentId === null) {
                const idx = newLinks.findIndex(l => l.id === activeIdStr);
                if (idx !== -1) {
                    movingLink = { ...newLinks[idx] };
                    newLinks.splice(idx, 1);
                }
            } else {
                const groupIdx = newLinks.findIndex(l => l.id === activeFound.parentId);
                if (groupIdx !== -1 && newLinks[groupIdx].children) {
                    const group = { ...newLinks[groupIdx] };
                    const children = [...(group.children || [])];
                    const childIdx = children.findIndex(c => c.id === activeIdStr);
                    if (childIdx !== -1) {
                        movingLink = { ...children[childIdx] };
                        children.splice(childIdx, 1);
                        group.children = children;
                        newLinks[groupIdx] = group;
                    }
                }
            }

            if (!movingLink) return;
            movingLink.parentId = targetParentId;

            // Insert into new location
            if (targetParentId === null) {
                const overIdx = newLinks.findIndex(l => l.id === overIdStr);
                if (overIdx !== -1) {
                    newLinks.splice(overIdx, 0, movingLink);
                } else {
                    newLinks.push(movingLink);
                }
            } else {
                const groupIdx = newLinks.findIndex(l => l.id === targetParentId);
                if (groupIdx !== -1) {
                    const group = { ...newLinks[groupIdx] };
                    const children = [...(group.children || [])];
                    
                    if (overIdStr.startsWith("group-drop-")) {
                        children.push(movingLink);
                    } else {
                        const overIdx = children.findIndex(c => c.id === overIdStr);
                        if (overIdx !== -1) {
                            children.splice(overIdx, 0, movingLink);
                        } else {
                            children.push(movingLink);
                        }
                    }
                    group.children = children;
                    newLinks[groupIdx] = group;
                }
            }
            updateLocalLinks(newLinks);
        }
    }, [localLinks, updateLocalLinks, searchQuery]);

    const handleDragCancel = React.useCallback(() => {
        setActiveId(null);
        const linksBeforeDrag = dragStartLinksRef.current;
        dragStartLinksRef.current = null;
        if (!linksBeforeDrag) return;
        updateLocalLinks(linksBeforeDrag);
        // An earlier save that finished during this drag may have given the parent the preview.
        onReorder(linksBeforeDrag);
    }, [onReorder, updateLocalLinks]);

    const handleDragEnd = React.useCallback(
        (event: DragEndEvent) => {
            setActiveId(null);
            const linksBeforeDrag = dragStartLinksRef.current;
            dragStartLinksRef.current = null;
            if (searchQuery.trim()) return;

            const activeIdStr = String(event.active.id);
            const overIdStr = event.over ? String(event.over.id) : null;
            const activeFound = findLinkById(localLinks, activeIdStr);
            const overFound = overIdStr ? findLinkById(localLinks, overIdStr) : null;
            if (!activeFound) return;

            const moveToOver = (items: ProfileLink[]) => arrayMove(
                items,
                items.findIndex((item) => item.id === activeIdStr),
                items.findIndex((item) => item.id === overIdStr),
            );

            // Moves into and out of groups were already applied by handleDragOver.
            let newList = localLinks;
            if (overFound && overFound.parentId === activeFound.parentId) {
                newList = activeFound.parentId === null
                    ? moveToOver(localLinks)
                    : localLinks.map((item) => item.id === activeFound.parentId && item.children
                        ? { ...item, children: moveToOver(item.children) }
                        : item);
            } else if (overIdStr === TOP_LEVEL_END_ID && activeFound.parentId === null) {
                newList = [...localLinks.filter((item) => item.id !== activeIdStr), activeFound.link];
            }

            // Compare with the order at the start of the drag. A link that just moved into a group
            // sits under the pointer, so "dropped on itself" does not mean that nothing changed.
            const orderOf = (items: ProfileLink[] | null) => items && JSON.stringify(buildReorderPayload(items));
            if (orderOf(newList) !== orderOf(linksBeforeDrag)) {
                triggerReorder(newList);
            }
        },
        [localLinks, triggerReorder, searchQuery]
    );

    // Filter links by title or URL without mutating the saved link list.
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
    const displayedLinks = filterLinksBySearch(localLinks, searchQuery);

    // Reordering is paused while filtered so hidden links cannot be accidentally moved.
    const topLevelIds = displayedLinks.map(l => l.id);
    const isDraggingLink = activeId !== null && findLinkById(localLinks, activeId)?.link.isGroup === false;

    return (
        <Card>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle>Your Links</CardTitle>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:justify-end">
                    <div className="relative w-full sm:max-w-xs">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            aria-label="Search links by title or URL"
                            placeholder="Search links..."
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            className="pl-9 pr-9"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                aria-label="Clear search"
                                onClick={() => setSearchQuery("")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2 sm:shrink-0 sm:flex-nowrap">
                    <Button size="sm" variant="outline" onClick={onExport}>
                        Export CSV
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setShowGroupAdd((v) => !v); setShowAdd(false); }}>
                        <FolderPlus className="mr-2 h-4 w-4" />
                        Add Group
                    </Button>
                    <Button size="sm" onClick={() => { setInitialPlatform(undefined); setShowAdd((v) => !v); setShowGroupAdd(false); }}>
                        <Plus className="mr-2 h-4 w-4" />
                        Add Link
                    </Button>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="space-y-4">
                {onSaveVisibility && <BulkVisibility links={links} save={onSaveVisibility} />}
                {showAdd && (
                    <AddLinkBox
                        initialPlatform={initialPlatform}
                        onAdded={(link) => {
                            setInitialPlatform(undefined);
                            return onAdd(link);
                        }}
                        onCancel={() => {
                            setShowAdd(false);
                            setInitialPlatform(undefined);
                        }}
                    />
                )}
                {showGroupAdd && <CreateGroupDialog onCreated={onAddGroup} onCancel={() => setShowGroupAdd(false)} />}

                {localLinks.length === 0 && !showAdd && !showGroupAdd && !normalizedQuery && (
                    <EmptyLinksState onAdd={handleOpenAdd} />
                )}
                {normalizedQuery && displayedLinks.length === 0 && (
                    <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                        No results found
                    </p>
                )}

                <DndContext
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDragEnd={handleDragEnd}
                    onDragCancel={handleDragCancel}
                    collisionDetection={detectCollisions}
                >
                    <SortableContext items={topLevelIds} strategy={verticalListSortingStrategy}>
                        <div className="space-y-4">
                            {displayedLinks.map((item) => {
                                if (item.isGroup) {
                                    return (
                                        <SortableGroupWrapper key={item.id} group={item} disabled={Boolean(normalizedQuery)}>
                                            <GroupItem
                                                group={localLinks.find((link) => link.id === item.id) || item}
                                                displayedChildren={normalizedQuery ? item.children || [] : undefined}
                                                isSearching={Boolean(normalizedQuery)}
                                                username={username}
                                                onUpdate={onUpdate}
                                                onToggleVisibility={onToggleVisibility}
                                                onDeleteLink={onDelete}
                                                onDeleteGroup={onDeleteGroup}
                                                onRenameGroup={onRenameGroup}
                                            />
                                        </SortableGroupWrapper>
                                    );
                                }
                                return (
                                    <SortableLinkWrapper key={item.id} link={item} disabled={Boolean(normalizedQuery)}>
                                        <LinkItem
                                            link={item}
                                            username={username}
                                            onUpdate={onUpdate}
                                            onToggleVisibility={onToggleVisibility}
                                            onDelete={onDelete}
                                        />
                                    </SortableLinkWrapper>
                                );
                            })}
                            {isDraggingLink && !normalizedQuery && localLinks.some((item) => item.isGroup) && <TopLevelEndDropZone />}
                        </div>
                    </SortableContext>

                    <DragOverlay>
                        {activeId && !normalizedQuery ? (
                            <div className="opacity-70 pointer-events-none bg-background rounded-md border p-4 shadow-lg">
                                {(() => {
                                    const found = findLinkById(localLinks, activeId);
                                    return found ? <span className="font-medium text-sm">{found.link.label || found.link.platform}</span> : null;
                                })()}
                            </div>
                        ) : null}
                    </DragOverlay>
                </DndContext>

                {isSaving && <p className="mt-4 text-sm text-gray-500">Saving order...</p>}
            </CardContent>
        </Card>
    );
}
