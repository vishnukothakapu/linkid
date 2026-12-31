"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy, Check, Trash2, Sparkles, ExternalLink, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { getCsrfToken } from "@/lib/csrfClient";
import {
  PROFILE_DEEP_LINK_SECTIONS,
  buildProfileDeepLink,
  type ProfileDeepLinkSection,
} from "@/lib/profileDeepLink";
import type { Link as ProfileLink } from "@/app/[username]/types/type";

const SECTION_LABELS: Record<ProfileDeepLinkSection, string> = {
  bio: "Profile & Bio",
  socials: "Social Icons",
  newsletter: "Newsletter Signup",
  links: "Links",
  resume: "Download Resume",
  contact: "Save Contact (vCard)",
};

export type SavedDeepLink = {
  id: string;
  label: string;
  section: ProfileDeepLinkSection;
  highlight: string | null;
  group: string | null;
  note: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  expiresAt: string | null;
  clicks: number;
  createdAt: string;
};

type DeepLinkDialogProps = {
  username: string;
  workspaceId: string;
  links: ProfileLink[];
};

export function DeepLinkDialog({ username, workspaceId, links }: DeepLinkDialogProps) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<ProfileDeepLinkSection>("links");
  const [highlight, setHighlight] = useState("");
  const [group, setGroup] = useState("");
  const [note, setNote] = useState("");
  const [utmSource, setUtmSource] = useState("");
  const [utmMedium, setUtmMedium] = useState("");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [expiresLocal, setExpiresLocal] = useState("");
  const [label, setLabel] = useState("");

  const [copiedPreview, setCopiedPreview] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedLinks, setSavedLinks] = useState<SavedDeepLink[]>([]);
  const listVersionRef = useRef(0);

  const linkGroups = useMemo(
    () => links.filter((item) => item.isGroup),
    [links]
  );

  const selectableLinks = useMemo(() => {
    const flat: ProfileLink[] = [];
    for (const item of links) {
      if (item.isGroup) {
        for (const child of item.children ?? []) {
          flat.push(child);
        }
      } else {
        flat.push(item);
      }
    }
    return flat;
  }, [links]);

  const baseUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_BASE_URL ?? "https://linkid.qzz.io");

  const expiresIso = useMemo(() => {
    if (!expiresLocal) return undefined;
    const date = new Date(expiresLocal);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }, [expiresLocal]);

  const previewUrl = useMemo(() => {
    try {
      return buildProfileDeepLink({
        username,
        baseUrl,
        section,
        highlight: highlight.trim() || undefined,
        group: group.trim() || undefined,
        note: note.trim() || undefined,
        utmSource: utmSource.trim() || undefined,
        utmMedium: utmMedium.trim() || undefined,
        utmCampaign: utmCampaign.trim() || undefined,
        expiresAt: expiresIso,
      });
    } catch {
      return "";
    }
  }, [
    username,
    baseUrl,
    section,
    highlight,
    group,
    note,
    utmSource,
    utmMedium,
    utmCampaign,
    expiresIso,
  ]);

  const fetchSavedLinks = useCallback(async () => {
    const requestVersion = ++listVersionRef.current;
    setLoadingSaved(true);
    try {
      const res = await fetch("/api/deeplinks", {
        headers: { "x-workspace-id": workspaceId },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (requestVersion !== listVersionRef.current) return;
      setSavedLinks(Array.isArray(data.deepLinks) ? data.deepLinks : []);
    } catch {
      // Non-blocking: builder still works even if saved list fails to load
    } finally {
      if (requestVersion === listVersionRef.current) {
        setLoadingSaved(false);
      }
    }
  }, [workspaceId]);

  useEffect(() => {
    if (open) {
      fetchSavedLinks();
    }
  }, [open, fetchSavedLinks]);

  async function handleCopyPreview() {
    if (!previewUrl) {
      toast.error("Please fix invalid parameters before copying.");
      return;
    }
    try {
      await navigator.clipboard.writeText(previewUrl);
      setCopiedPreview(true);
      toast.success("Deep link copied!");
      setTimeout(() => setCopiedPreview(false), 1500);
    } catch {
      toast.error("Failed to copy deep link.");
    }
  }

  async function handleSave() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      toast.error("Enter a label to save this deep link.");
      return;
    }
    if (!previewUrl) {
      toast.error("Please check your deep link parameters.");
      return;
    }

    setSaving(true);
    try {
      const csrfToken = await getCsrfToken();
      const res = await fetch("/api/deeplinks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
          "x-workspace-id": workspaceId,
        },
        body: JSON.stringify({
          label: trimmedLabel,
          section,
          highlight: highlight.trim() || undefined,
          group: group.trim() || undefined,
          note: note.trim() || undefined,
          utmSource: utmSource.trim() || undefined,
          utmMedium: utmMedium.trim() || undefined,
          utmCampaign: utmCampaign.trim() || undefined,
          expiresAt: expiresIso,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Failed to save deep link.");
        return;
      }

      listVersionRef.current += 1;
      setSavedLinks((prev) => [data.deepLink, ...prev]);
      setLabel("");
      toast.success("Deep link saved!");
    } catch {
      toast.error("Failed to save deep link.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const csrfToken = await getCsrfToken();
      const res = await fetch(`/api/deeplinks/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: {
          "x-csrf-token": csrfToken,
          "x-workspace-id": workspaceId,
        },
      });
      if (!res.ok) {
        toast.error("Failed to delete deep link.");
        return;
      }
      listVersionRef.current += 1;
      setSavedLinks((prev) => prev.filter((item) => item.id !== id));
      toast.success("Deep link deleted.");
    } catch {
      toast.error("Failed to delete deep link.");
    }
  }

  function buildSavedUrl(item: SavedDeepLink): string {
    try {
      return buildProfileDeepLink({
        username,
        baseUrl,
        section: item.section,
        highlight: item.highlight ?? undefined,
        group: item.group ?? undefined,
        note: item.note ?? undefined,
        utmSource: item.utmSource ?? undefined,
        utmMedium: item.utmMedium ?? undefined,
        utmCampaign: item.utmCampaign ?? undefined,
        expiresAt: item.expiresAt ?? undefined,
      });
    } catch {
      return `${baseUrl}/${username}`;
    }
  }

  async function handleCopySaved(item: SavedDeepLink) {
    try {
      await navigator.clipboard.writeText(buildSavedUrl(item));
      setCopiedId(item.id);
      toast.success(`Copied "${item.label}"!`);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error("Failed to copy deep link.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5 shrink-0">
          <Sparkles className="h-4 w-4 text-primary" />
          Create Deep Link
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Deep Link</DialogTitle>
          <DialogDescription>
            Link visitors directly to a specific section, group, or link on your profile with optional UTM tracking.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Section picker */}
          <div className="space-y-1.5">
            <Label htmlFor="deeplink-section">Target Section</Label>
            <select
              id="deeplink-section"
              value={section}
              onChange={(e) => {
                setSection(e.target.value as ProfileDeepLinkSection);
                setHighlight("");
                setGroup("");
              }}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              {PROFILE_DEEP_LINK_SECTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {SECTION_LABELS[sec]}
                </option>
              ))}
            </select>
          </div>

          {/* Optional link & group selectors when targeting links/socials */}
          {(section === "links" || section === "socials") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="deeplink-highlight">Highlight Link (optional)</Label>
                <select
                  id="deeplink-highlight"
                  value={highlight}
                  onChange={(e) => setHighlight(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">None</option>
                  {selectableLinks.map((link) => (
                    <option key={link.id} value={link.alias || link.platform}>
                      {link.label || link.platform}
                    </option>
                  ))}
                </select>
              </div>

              {section === "links" && linkGroups.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="deeplink-group">Target Group (optional)</Label>
                  <select
                    id="deeplink-group"
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="">None</option>
                    {linkGroups.map((grp) => (
                      <option key={grp.id} value={grp.id}>
                        {grp.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Optional context note */}
          <div className="space-y-1.5">
            <Label htmlFor="deeplink-note">Context Note (optional)</Label>
            <Input
              id="deeplink-note"
              placeholder="e.g. Check out my React projects"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {/* Optional UTM params */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="deeplink-utm-source" className="text-xs">UTM Source</Label>
              <Input
                id="deeplink-utm-source"
                placeholder="linkedin"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="deeplink-utm-medium" className="text-xs">UTM Medium</Label>
              <Input
                id="deeplink-utm-medium"
                placeholder="bio"
                value={utmMedium}
                onChange={(e) => setUtmMedium(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="deeplink-utm-campaign" className="text-xs">UTM Campaign</Label>
              <Input
                id="deeplink-utm-campaign"
                placeholder="hiring_2026"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
              />
            </div>
          </div>

          {/* Optional expiry */}
          <div className="space-y-1.5">
            <Label htmlFor="deeplink-expires">Expires At (optional)</Label>
            <Input
              id="deeplink-expires"
              type="datetime-local"
              value={expiresLocal}
              onChange={(e) => setExpiresLocal(e.target.value)}
            />
          </div>

          {/* Live URL Preview */}
          <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Generated Deep Link</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleCopyPreview}
                disabled={!previewUrl}
                className="h-7 gap-1.5 px-2 text-xs"
              >
                {copiedPreview ? (
                  <Check className="h-3.5 w-3.5 text-green-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </Button>
            </div>
            <p className="break-all font-mono text-xs text-foreground">
              {previewUrl || "Enter valid alphanumeric UTM / slug values to generate a URL."}
            </p>
          </div>

          {/* Save preset */}
          <div className="flex gap-2">
            <Input
              placeholder="Label to save (e.g. LinkedIn Resume Link)"
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || !previewUrl}
              className="gap-1.5 shrink-0"
            >
              <Plus className="h-4 w-4" />
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>

          {/* Saved Deep Links List */}
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Saved Deep Links ({savedLinks.length})
            </p>
            {loadingSaved ? (
              <p className="text-xs text-muted-foreground">Loading saved deep links…</p>
            ) : savedLinks.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No saved deep links yet. Save one above for quick sharing.
              </p>
            ) : (
              <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {savedLinks.map((item) => {
                  const url = buildSavedUrl(item);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate">{item.label}</p>
                        <p className="text-muted-foreground truncate">
                          {SECTION_LABELS[item.section] ?? item.section}
                          {item.highlight ? ` · ${item.highlight}` : ""}
                          {item.utmSource ? ` · utm:${item.utmSource}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCopySaved(item)}
                          aria-label={`Copy ${item.label}`}
                          className="h-7 w-7 p-0"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-green-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          asChild
                          aria-label={`Open ${item.label}`}
                          className="h-7 w-7 p-0"
                        >
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(item.id)}
                          aria-label={`Delete ${item.label}`}
                          className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
