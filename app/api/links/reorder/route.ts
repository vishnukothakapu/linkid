import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { triggerPusherEvent } from "@/lib/pusher";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { writeThroughProfileCache } from "@/lib/profileCache";
import {
  LinkReorderError,
  parseReorderInput,
  reorderWorkspaceLinks,
} from "@/lib/linkReorder";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const workspace = await resolveActiveWorkspace(
      session.user.id,
      req.headers.get("x-workspace-id"),
    );
    if (!workspace)
      return NextResponse.json(
        { error: "Workspace not found" },
        { status: 404 },
      );
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const result = await reorderWorkspaceLinks(
      prisma,
      workspace.id,
      parseReorderInput(body),
    );
    // Side effects are post-commit and best effort: a notification outage cannot turn
    // an accepted write into a misleading failure and provoke an unsafe blind retry.
    await Promise.allSettled([
      writeThroughProfileCache(workspace.id),
      triggerPusherEvent(`private-user-${session.user.id}`, "links-updated", {
        workspaceId: workspace.id,
        revision: result.revision,
      }),
    ]);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof LinkReorderError)
      return NextResponse.json(
        {
          error: error.message,
          code:
            error.status === 409 ? "LINK_TOPOLOGY_CONFLICT" : "INVALID_REORDER",
        },
        { status: error.status },
      );
    console.error("/api/links/reorder error", error);
    return NextResponse.json({ error: "Failed to reorder" }, { status: 500 });
  }
}
