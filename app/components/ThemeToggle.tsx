"use client";

import { useTheme } from "next-themes";
import { Moon, Sun, Laptop } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import clsx from "clsx";

const THEME_OPTIONS = [
    { value: "light", label: "Use light theme", Icon: Sun },
    { value: "dark", label: "Use dark theme", Icon: Moon },
    { value: "system", label: "Use system theme", Icon: Laptop },
] as const;

const BUTTON_BASE_CLASS =
    "h-8 w-8 rounded-lg transition-all duration-200 ease-out hover:scale-105 active:scale-95";

const BUTTON_ACTIVE_CLASS =
    "scale-105 bg-violet-100 text-violet-700 dark:bg-white/10 dark:text-violet-200";

export function ThemeToggle() {
    const { theme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMounted(true);
    }, []);

    if (!mounted) return null;

    return (
        <div className="flex items-center gap-1 rounded-xl border border-violet-200/60 bg-white/65 p-1 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]">
            {THEME_OPTIONS.map(({ value, label, Icon }) => {
                const isActive = theme === value;

                return (
                    <Button
                        key={value}
                        size="icon"
                        variant={isActive ? "secondary" : "ghost"}
                        onClick={() => setTheme(value)}
                        aria-label={label}
                        className={clsx(BUTTON_BASE_CLASS, isActive && BUTTON_ACTIVE_CLASS)}
                    >
                        <Icon className="h-4 w-4" />
                    </Button>
                );
            })}
        </div>
    );
}
