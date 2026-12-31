import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveActiveWorkspace } from "@/lib/workspace";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allowed = await checkRateLimit(`deeplink-mutate:${session.user.id}`, 30, 60_000);
  if (!allowed) {
    return rateLimitResponse(30, 60_000, {
      error: "Too many requests. Please slow down.",
    });
  }

  const { id } = await context.params;
  const existing = await prisma.profileDeepLink.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const preferredWorkspaceId =
    req.headers.get("x-workspace-id") ?? existing.workspaceId;
  const workspace = await resolveActiveWorkspace(
    session.user.id,
    preferredWorkspaceId
  );

  if (!workspace || existing.workspaceId !== workspace.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.profileDeepLink.delete({ where: { id } });

  return NextResponse.json({ deleted: true, id });
}
