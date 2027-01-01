import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mail, BadgeCheckIcon } from "lucide-react";
import { ConnectedAccounts } from "./ConnectedAccounts";

type AccountInfoCardProps = {
    user: {
        name?: string | null;
        email: string;
        image?: string | null;
        accounts?: { provider: string }[];
    };
};

export function AccountInfoCard({ user }: AccountInfoCardProps) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">
                    Account Information
                </CardTitle>
            </CardHeader>

            <CardContent className="space-y-6">
                <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <Mail className="shrink-0 h-4 w-4 text-muted-foreground" />
                        <span className="min-w-0 text-sm wrap-anywhere">{user.email}</span>
                    </div>

                    <Badge variant="secondary" className="flex items-center gap-1">
                        <BadgeCheckIcon className="h-3 w-3" />
                        Verified
                    </Badge>
                </div>

                <div>
                    <h3 className="mb-2 text-sm font-medium">
                        Connected Accounts
                    </h3>

                    <ConnectedAccounts accounts={user.accounts ?? []} />
                </div>
            </CardContent>
        </Card>
    );
}
 