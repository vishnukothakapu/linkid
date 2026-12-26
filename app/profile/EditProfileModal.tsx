"use client";

import { useRef, useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Pencil, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import EditProfileCard from "./EditProfileCard";

export default function EditProfileModal({
    initialName,
    initialUsername,
    initialBio,
    workspaceId,
}: {
    initialName: string;
    initialUsername: string;
    initialBio?: string | null;
    workspaceId?: string;
}) {
    const [open, setOpen] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const lastFocusedFieldRef = useRef<HTMLElement | null>(null);

    function handleOpenChange(nextOpen: boolean) {
        if (!nextOpen && isDirty) {
            setConfirmOpen(true);
            return;
        }
        setOpen(nextOpen);
    }

    function closeEditor() {
        setConfirmOpen(false);
        setOpen(false);
    }

    return (
        <>
            <Dialog open={open} onOpenChange={handleOpenChange}>
                <DialogTrigger asChild>
                    <Button
                        size="sm"
                        variant="outline"
                        className="absolute right-4 top-4 sm:static sm:ml-auto sm:shrink-0"
                        aria-label="Edit profile"
                    >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" />
                        Edit profile
                    </Button>
                </DialogTrigger>

                <DialogContent
                    className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md space-y-2"
                    // Otherwise the browser's mousedown takes focus off the confirmation.
                    onPointerDownOutside={(event) => event.detail.originalEvent.preventDefault()}
                >
                    <DialogHeader>
                        <DialogTitle>Edit Profile</DialogTitle>
                    </DialogHeader>

                
                    {initialUsername && (
                        <Alert className="border-yellow-500/30 bg-yellow-500/10">
                            <AlertTriangle className="h-4 w-4 text-yellow-600" />
                            <AlertTitle className="text-yellow-700">
                                Changing your username
                            </AlertTitle>
                            <AlertDescription className="text-sm text-yellow-700">
                                If you change your username, your previous LinkID URLs will stop
                                working.
                                <br />
                                <span className="font-mono">
                                    linkid.qzz.io/{initialUsername}/...
                                </span>
                            </AlertDescription>
                        </Alert>
                    )}

                    <div
                        onFocus={(event) => {
                            // Save is disabled while a save runs, so it cannot take focus back.
                            if (!(event.target instanceof HTMLButtonElement)) {
                                lastFocusedFieldRef.current = event.target;
                            }
                        }}
                    >
                        <EditProfileCard
                            workspaceId={workspaceId}
                            initialName={initialName}
                            initialUsername={initialUsername}
                            initialBio={initialBio}
                            onSuccess={closeEditor}
                            onDirtyChange={setIsDirty}
                        />
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent
                    role="alertdialog"
                    showCloseButton={false}
                    className="sm:max-w-md"
                    onCloseAutoFocus={(event) => {
                        // There is no trigger to return to, so go back to the field being edited.
                        event.preventDefault();
                        lastFocusedFieldRef.current?.focus();
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Discard unsaved changes?</DialogTitle>
                        <DialogDescription>
                            You have unsaved changes. Closing this editor will discard them.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                            Continue Editing
                        </Button>
                        <Button variant="destructive" onClick={closeEditor}>
                            Discard Changes
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
