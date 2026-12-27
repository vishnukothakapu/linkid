"use client";
import { PLATFORMS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Plus, Github, Linkedin, Globe, Youtube } from "lucide-react";

export function EmptyLinksState({ onAdd }: { onAdd: (platform?: string) => void }) {
    return (
        <div className="rounded-xl border border-dashed p-10 text-center space-y-4">
            <h3 className="text-lg font-semibold">Add your first link</h3>

            <p className="text-sm text-muted-foreground">
                Start building your LinkID by adding your most important profile.
            </p>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
                <PlatformChip icon={Github} label="GitHub" onClick={() => onAdd(PLATFORMS.GITHUB)} />
                <PlatformChip icon={Linkedin} label="LinkedIn" onClick={() => onAdd(PLATFORMS.LINKEDIN)} />
                <PlatformChip icon={Globe} label="Portfolio" onClick={() => onAdd(PLATFORMS.WEBSITE)} />
                <PlatformChip icon={Youtube} label="YouTube" onClick={() => onAdd(PLATFORMS.YOUTUBE)} />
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
        <button type="button" onClick={onClick} className="hover:bg-muted focus-visible:ring-2 flex items-center gap-2 rounded-lg border px-4 py-2 text-sm text-muted-foreground">
            <Icon className="h-4 w-4" />
            {label}
        </button>
    );
}
