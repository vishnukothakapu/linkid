"use client";

import { useState } from "react";
import {
    Dialog,
    DialogContent,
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

    return (
        <Dialog open={open} onOpenChange={setOpen}>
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

            <DialogContent className="sm:max-w-md space-y-2">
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

                <EditProfileCard
                    workspaceId={workspaceId}
                    initialName={initialName}
                    initialUsername={initialUsername}
                    initialBio={initialBio}
                    onSuccess={() => setOpen(false)}
                />
            </DialogContent>
        </Dialog>
    );
}
