"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Clock, Sparkles } from "lucide-react";
import type { ParsedProfileDeepLink } from "@/lib/profileDeepLink";

type DeepLinkBannerProps = {
    deepLink: ParsedProfileDeepLink;
    username: string;
    matchedItemId?: string;
    matchedGroupId?: string;
    hasResume: boolean;
    hasNewsletter: boolean;
};

export function DeepLinkBanner({
    deepLink,
    username,
    matchedItemId,
    matchedGroupId,
    hasResume,
    hasNewsletter,
}: DeepLinkBannerProps) {
    const [missingTargetId, setMissingTargetId] = useState<string | null>(null);

    const targetId =
        deepLink.status === "valid"
            ? matchedItemId
                ? `deeplink-item-${matchedItemId}`
                : matchedGroupId
                    ? `deeplink-group-${matchedGroupId}`
                    : `deeplink-section-${deepLink.section}`
            : null;

    useEffect(() => {
        if (!targetId) return;

        const frameId = window.requestAnimationFrame(() => {
            const element = document.getElementById(targetId);
            if (element) {
                setMissingTargetId(null);
                element.scrollIntoView({ behavior: "smooth", block: "center" });
            } else {
                setMissingTargetId(targetId);
            }
        });

        return () => window.cancelAnimationFrame(frameId);
    }, [targetId]);

    const targetMissing = Boolean(targetId && missingTargetId === targetId);

    if (deepLink.status === "none") return null;

    if (deepLink.status === "expired") {
        return (
            <div
                role="status"
                className="mb-4 flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground"
            >
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-medium">This deep link has expired.</p>
                    <p className="text-xs text-muted-foreground">
                        You&apos;re viewing {username}&apos;s full profile instead.{" "}
                        <Link href={`/${username}`} className="underline hover:text-foreground">
                            Clear link parameters
                        </Link>
                    </p>
                </div>
            </div>
        );
    }

    if (deepLink.status === "invalid") {
        return (
            <div
                role="status"
                className="mb-4 flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground"
            >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-medium">Invalid deep link</p>
                    <p className="text-xs text-muted-foreground">
                        {deepLink.reason} Showing {username}&apos;s full profile instead.{" "}
                        <Link href={`/${username}`} className="underline hover:text-foreground">
                            View clean profile
                        </Link>
                    </p>
                </div>
            </div>
        );
    }

    // Valid deep link, but requested section/item isn't available on this profile
    const missingResume = deepLink.section === "resume" && !hasResume;
    const missingNewsletter = deepLink.section === "newsletter" && !hasNewsletter;
    const missingHighlight = Boolean(deepLink.highlight && !matchedItemId);
    const missingGroup = Boolean(deepLink.group && !matchedGroupId);

    if (missingResume || missingNewsletter || missingHighlight || missingGroup || targetMissing) {
        return (
            <div
                role="status"
                className="mb-4 flex items-start gap-3 rounded-lg border border-border bg-background/90 p-3 text-sm text-foreground"
            >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-medium">Requested section or link wasn&apos;t found.</p>
                    <p className="text-xs text-muted-foreground">
                        Showing {username}&apos;s full profile instead.{" "}
                        <Link href={`/${username}`} className="underline hover:text-foreground">
                            View clean profile
                        </Link>
                    </p>
                </div>
            </div>
        );
    }

    if (!deepLink.note) return null;

    return (
        <div
            role="status"
            className="mb-4 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm text-foreground"
        >
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 wrap-anywhere">{deepLink.note}</p>
        </div>
    );
}