"use client";
import { Button } from "@/components/ui/button";
import { PLATFORMS, type PlatformValue } from "@/lib/constants";
import { Plus, Github, Linkedin, Globe, Youtube } from "lucide-react";

const SUGGESTED_PLATFORMS: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    platform: PlatformValue;
}[] = [
    { icon: Github, label: "GitHub", platform: PLATFORMS.GITHUB },
    { icon: Linkedin, label: "LinkedIn", platform: PLATFORMS.LINKEDIN },
    { icon: Globe, label: "Portfolio", platform: PLATFORMS.WEBSITE },
    { icon: Youtube, label: "YouTube", platform: PLATFORMS.YOUTUBE },
];

export function EmptyLinksState({ onAdd }: { onAdd: (platform?: PlatformValue) => void }) {
    return (
        <div className="rounded-xl border border-dashed p-10 text-center space-y-4">
            <h3 className="text-lg font-semibold">Add your first link</h3>

            <p className="text-sm text-muted-foreground">
                Start building your LinkID by adding your most important profile.
            </p>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
                {SUGGESTED_PLATFORMS.map(({ icon, label, platform }) => (
                    <PlatformChip
                        key={platform}
                        icon={icon}
                        label={label}
                        onClick={() => onAdd(platform)}
                    />
                ))}
            </div>

            <Button className="mt-4" onClick={() => onAdd()}>
                <Plus className="mr-2 h-4 w-4" />
                Add your first link
            </Button>
        </div>
    );
}

function PlatformChip({
    icon: Icon,
    label,
    onClick,
}: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
        </button>
    );
}
