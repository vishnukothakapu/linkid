import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { validateUsername } from "@/lib/validations/username";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { lockProfileUsername, lockProfileWorkspace } from "@/lib/profileWorkflow";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { revalidateTag } from "next/cache";
import {
    invalidateProfileUsername,
    writeThroughProfileCache,
} from "@/lib/profileCache";

export async function POST(req: NextRequest) {
  try {
    const forwarded = req.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : (req.headers.get("x-real-ip") || "unknown");
    const allowed = await checkRateLimit(`username-create:${ip}`, 10, 60_000);

    if (!allowed) {
      return rateLimitResponse(10, 60_000, { error: "Too many requests. Please try again later." });
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const explicitWorkspaceId =
      req.headers.get("x-workspace-id")?.trim() ||
      req.nextUrl?.searchParams?.get("workspaceId")?.trim() ||
      (typeof body?.workspaceId === "string" ? body.workspaceId.trim() : "") ||
      undefined;
    const cookieWorkspaceId =
      req.cookies?.get?.("activeWorkspaceId")?.value?.trim() ||
      req.cookies?.get?.("workspaceId")?.value?.trim() ||
      undefined;
    const preferredWorkspaceId = explicitWorkspaceId || cookieWorkspaceId;

    const workspace = await resolveActiveWorkspace(session.user.id, preferredWorkspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    if (explicitWorkspaceId && workspace.id !== explicitWorkspaceId) {
      return NextResponse.json(
        { error: "Forbidden: Access denied to requested workspace" },
        { status: 403 }
      );
    }

    let { username } = body;
    username = username?.toLowerCase();

    const validation = validateUsername(username);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { updatedWorkspace, previousUsername, changed } = await prisma.$transaction(async (tx) => {
      // Serialize claims for this workspace first (matching lib/profileWorkflow.ts
      // lock order to avoid deadlocks), then lock the requested username.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${`workspace:${workspace.id}`}, 0))
      `;
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${username}, 0))
      `;

      // Re-read current workspace state inside the transaction after acquiring the lock.
      const currentWorkspace = await tx.workspace.findUnique({
        where: { id: workspace.id },
        select: { id: true, username: true },
      });

      if (!currentWorkspace) {
        throw new Error("Workspace not found");
      }

      if (currentWorkspace.username === username) {
        return {
          updatedWorkspace: currentWorkspace,
          previousUsername: null as string | null,
          changed: false,
        };
      }

      const [existingWorkspace, existingAlias] = await Promise.all([
        tx.workspace.findUnique({ where: { username } }),
        tx.workspaceAlias.findUnique({ where: { username } }),
      ]);

      if (existingWorkspace || existingAlias) {
        throw new Error("Username already taken");
      }

      if (currentWorkspace.username) {
        await tx.workspaceAlias.upsert({
          where: { username: currentWorkspace.username },
          update: { workspaceId: currentWorkspace.id },
          create: { username: currentWorkspace.username, workspaceId: currentWorkspace.id },
        });
      }

      const saved = await tx.workspace.update({
        where: { id: currentWorkspace.id },
        data: { username },
        select: { id: true, username: true },
      });

      return {
        updatedWorkspace: saved,
        previousUsername: currentWorkspace.username,
        changed: true,
      };
    });

    if (changed) {
      // Claiming a username publishes the profile - eagerly purge and repopulate the
      // Redis payload and refresh the sitemap-backed Next data cache. Clear any stale index.
      await invalidateProfileUsername(username);
      if (previousUsername) {
        await invalidateProfileUsername(previousUsername);
      }
      await writeThroughProfileCache(workspace.id);
      revalidateTag("public-profile", "default");
    }

    return NextResponse.json({ success: true, workspace: updatedWorkspace }, { status: 200 });

    } catch (error: unknown) {
    const err = error as { code?: string; message?: string; meta?: { target?: string[] } };

    if (err.message === "Workspace not found") {
      return NextResponse.json(
        { error: "Workspace not found" },
        { status: 404 }
      );
    }

    if (
      err.message === "Username already taken" ||
      (err.code === "P2002" && err.meta?.target?.includes("username"))
    ) {
      return NextResponse.json(
        { error: "Username already taken" },
        { status: 409 }
      );
    }
    console.error("Username creation failed:", error);

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}