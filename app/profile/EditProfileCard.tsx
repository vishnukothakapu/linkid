"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { clearCsrfToken, getCsrfToken } from "@/lib/csrfClient";
import { Check, X } from "lucide-react";

const USERNAME_REGEX = /^[a-zA-Z0-9-]+$/;

const bioSegmenter = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
});

function getBioCharacterCount(value: string): number {
    return Array.from(bioSegmenter.segment(value)).length;
}

export default function EditProfileCard({
    initialName,
    initialUsername,
    initialBio,
    workspaceId,
    onSuccess,
    onDirtyChange,
}: {
    initialName: string;
    initialUsername: string;
    initialBio?: string | null;
    workspaceId?: string;
    onSuccess?: () => void;
    onDirtyChange?: (isDirty: boolean) => void;
}) {
    const [name, setName] = useState(initialName);
    const [username, setUsername] = useState(initialUsername);
    const [bio, setBio] = useState(initialBio || "");
    const [available, setAvailable] = useState<boolean | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [checking, setChecking] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    const bioCharacterCount = getBioCharacterCount(bio);

    function checkUsername(value: string) {
        const normalizedValue = value.toLowerCase();
        if (normalizedValue === username) {
            return;
        }

        setUsername(normalizedValue);
        setAvailable(null);
        setErrorMsg(null);
        setChecking(false);
    }

    useEffect(() => {
        const abortController = new AbortController();

        const timer = setTimeout(async () => {
            if (username.length < 3 || username === initialUsername) {
                setAvailable(null);
                setErrorMsg(null);
                setChecking(false);
                return;
            }

            setChecking(true);

            try {
                const res = await fetch(`/api/username/check?username=${encodeURIComponent(username)}`, {
                    signal: abortController.signal,
                });
                const data: { available?: boolean; error?: string } = await res.json();

                if (abortController.signal.aborted) return;

                setAvailable(data.available ?? null);
                setErrorMsg(data.error || null);
            } catch (error) {
                if (abortController.signal.aborted || (error instanceof Error && error.name === "AbortError")) return;

                console.error("Username check failed:", error);
                setAvailable(null);
                setErrorMsg(null);
            } finally {
                if (!abortController.signal.aborted) {
                    setChecking(false);
                }
            }
        }, 400);

        return () => {
            clearTimeout(timer);
            abortController.abort();
        };
    }, [username, initialUsername]);

    function validate(): string | null {
        if (!name.trim())
            return "Name cannot be empty.";
        if (name.trim().length < 2)
            return "Name must be ≥ 2 chars.";
        if (username.trim().length < 3)
            return "Username must be ≥ 3 chars.";
        if (!USERNAME_REGEX.test(username.trim()))
            return "Letters, numbers, and hyphens only.";
        if (getBioCharacterCount(bio.trim()) > 160)
            return "Bio max 160 characters.";
        return null;
    }

    async function saveChanges() {
        const err = validate();
        setSaveError(err);
        if (err) return;
        setLoading(true);
        let message = "Couldn't save your draft. Please try again.";

        try {
            const csrfToken = await getCsrfToken();

            const res = await fetch("/api/profile/update", {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    "x-csrf-token": csrfToken,
                    ...(workspaceId ? { "x-workspace-id": workspaceId } : {}),
                },
                body: JSON.stringify({
                    name: name.trim(),
                    username: username.trim(),
                    bio: bio.trim(),
                }),
            });

            if (res.ok) {
                if (onSuccess) onSuccess();
                window.location.reload();
                return;
            }

            const data: { error?: unknown } = await res.json();

            // The cached token can outlive its cookie. A 403 for workspace access must not replace a valid
            // token, because the cookie is shared with other tabs.
            if (res.status === 403 && data.error === "Invalid CSRF token") clearCsrfToken();

            if ((res.status === 400 || res.status === 409) && typeof data.error === "string" && data.error) {
                message = data.error;
            }
            setSaveError(message);
        } catch {
            setSaveError(message);
        } finally {
            setLoading(false);
        }
    }

    const isDirty =
        name.trim() !== initialName.trim() ||
        username.trim() !== initialUsername.trim() ||
        bio.trim() !== (initialBio || "").trim();

    useEffect(() => {
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Edit Profile</CardTitle>
            </CardHeader>

            <CardContent className="space-y-5" onChange={() => setSaveError(null)}>
                {/* NAME */}
                <div className="space-y-1">
                    <Label>Name</Label>
                    <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        readOnly={loading}
                    />
                </div>

                {/* USERNAME */}
                <div className="space-y-1">
                    <Label>LinkID</Label>

                    <div className="flex items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                        <span className="px-3 text-sm text-muted-foreground select-none">
                            linkid.qzz.io/
                        </span>

                        <Input
                            className="border-0 focus-visible:ring-0"
                            value={username}
                            onChange={(e) => checkUsername(e.target.value)}
                            readOnly={loading}
                        />
                    </div>

                    {username !== initialUsername && (
                        <div className="rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800">
                            ⚠️ <strong>Heads up:</strong> Changing your username may affect existing shared links. Old links will automatically redirect to your new username.
                        </div>
                    )}

                    <div role="status" aria-live="polite" aria-atomic="true">
                        {checking && (
                            <p className="text-sm text-muted-foreground">
                                Checking availability...
                            </p>
                        )}

                        {available === true && (
                            <p className="flex items-center gap-1 text-sm text-green-600">
                                <Check className="h-4 w-4" /> Username available
                            </p>
                        )}

                        {!checking && available === false && (
                            <p className="flex items-center gap-1 text-sm text-red-600">
                                <X className="h-4 w-4" /> {errorMsg || "Username already taken"}
                            </p>
                        )}
                    </div>
                </div>

                <div className="space-y-1">
                    <Label htmlFor="profile-bio">Bio</Label>
                    <textarea
                        id="profile-bio"
                        className="w-full rounded-md border border-input bg-background p-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        value={bio}
                        onChange={(e) => {
                            const nextBio = e.target.value;

                            if (getBioCharacterCount(nextBio) <= 160) {
                                setBio(nextBio);
                            }
                        }}
                        placeholder="Tell something about yourself..."
                        readOnly={loading}
                        aria-describedby="bio-character-count"
                    />
                    <p
                        id="bio-character-count"
                        className={`text-right text-xs ${bioCharacterCount > 140
                                ? "font-medium text-red-600 dark:text-red-400"
                                : "text-muted-foreground"
                            }`}
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        {bioCharacterCount}/160 characters
                    </p>
                </div>

                {saveError && (
                    <Alert variant="destructive">
                        <AlertDescription>{saveError}</AlertDescription>
                    </Alert>
                )}

                <Button
                    onClick={saveChanges}
                    disabled={
                        loading ||
                        checking ||
                        !isDirty ||
                        username.length < 3 ||
                        !USERNAME_REGEX.test(username) ||
                        (!available && username !== initialUsername)
                    }
                >
                    {loading ? "Saving draft..." : "Save as Draft"}
                </Button>

                <p className="text-xs text-muted-foreground">
                    Changes are saved as a draft. Go to{" "}
                    <strong>Actions → Publish Draft</strong> to make them live on your public profile.
                </p>
            </CardContent>
        </Card>
    );
}
