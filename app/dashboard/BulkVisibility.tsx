"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Link } from "@/app/[username]/types/type";

export function BulkVisibility({ links, save }: {
    links: Link[];
    save: (id: string, visible: boolean, signal: AbortSignal) => Promise<void>;
}) {
    const [selected, setSelected] = useState<string[]>([]);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const pending = useRef<AbortController | null>(null);
    useEffect(() => () => pending.current?.abort(), []);

    const rows = links.flatMap(link => link.isGroup ? link.children ?? [] : [link]);
    if (rows.length < 1) return null;
    const chosen = rows.filter(row => selected.includes(row.id));
    const toPublish = chosen.filter(row => !row.isPublic);
    const toHide = chosen.filter(row => row.isPublic);

    async function apply(visible: boolean) {
        if (pending.current) return;
        const targets = visible ? toPublish : toHide;
        if (visible && !window.confirm(`Make ${targets.length} selected link(s) public?`)) return;
        const controller = new AbortController();
        pending.current = controller;
        setBusy(true);
        const failed: string[] = [];
        // Keep requests sequential to avoid flooding the per-link update endpoint.
        for (const [index, row] of targets.entries()) {
            setMessage(`Updating ${index + 1} of ${targets.length}…`);
            try {
                await save(row.id, visible, controller.signal);
            } catch {
                failed.push(row.id);
            }
            if (controller.signal.aborted) return;
        }
        setSelected(failed);
        setMessage(failed.length
            ? `${failed.length} failed. Only failed links remain selected for retry.`
            : `Updated ${targets.length} link(s).`);
        pending.current = null;
        setBusy(false);
    }

    return (
        <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Manage link visibility ({chosen.length} selected)</summary>
            <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3">
                <legend className="sr-only">Select links to update</legend>
                <div className="max-h-64 overflow-y-auto">
                    {rows.map(row => (
                        <label key={row.id} className="flex cursor-pointer items-center gap-3 rounded p-2 hover:bg-muted">
                            <input type="checkbox" checked={selected.includes(row.id)} onChange={() => {
                                setMessage("");
                                setSelected(ids => ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids, row.id]);
                            }} />
                            <span className="min-w-0 flex-1 wrap-anywhere">{row.label || row.platform}
                                <span className="block truncate text-xs text-muted-foreground">{row.url}</span>
                            </span>
                            {row.isPublic ? "Public" : "Private"}
                        </label>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" disabled={!toHide.length} onClick={() => apply(false)}>Make private ({toHide.length})</Button>
                    <Button type="button" size="sm" variant="outline" disabled={!toPublish.length} onClick={() => apply(true)}>Make public ({toPublish.length})</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setSelected([]); setMessage(""); }}>Clear selection</Button>
                </div>
            </fieldset>
            <p role="status">{message}</p>
        </details>
    );
}
