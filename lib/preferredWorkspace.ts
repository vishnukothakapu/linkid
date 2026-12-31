import type { NextRequest } from "next/server";

/**
 * The workspace a request asks for. Membership is NOT checked here:
 * always pass the result to resolveActiveWorkspace.
 */
export function getPreferredWorkspaceId(req: NextRequest): string | undefined {
    return (
        req.headers.get("x-workspace-id") ||
        req.nextUrl.searchParams.get("workspaceId") ||
        req.cookies.get("activeWorkspaceId")?.value ||
        req.cookies.get("workspaceId")?.value ||
        undefined
    );
}
