import prisma from "@/lib/prisma";
import { renderPdfToBuffer } from "@/lib/pdfFonts";
import { getForwardedIp } from "@/lib/analyticsUtils";
import { exportDisposition } from "@/lib/exportFilename";
import { generateResumePDF } from "@/lib/generateResumePDF";
import { resolvePdfAvatar } from "@/lib/resolvePdfAvatar";
import { checkRateLimit } from "@/lib/rateLimit";
import { resolveWorkspaceByUsernameOrAlias } from "@/lib/userLookup";

const RESUME_EXPORT_LIMIT = 10;
const RESUME_EXPORT_WINDOW_MS = 60 * 1000;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  try {
    const ip = getForwardedIp(req.headers) ?? "unknown";
    const allowed = await checkRateLimit(
      `resume-export:${ip}`,
      RESUME_EXPORT_LIMIT,
      RESUME_EXPORT_WINDOW_MS,
    );

    if (!allowed) {
      return new Response("Too many requests", {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil(RESUME_EXPORT_WINDOW_MS / 1000)),
        },
      });
    }

    const { username } = await params;
    const resolved = await resolveWorkspaceByUsernameOrAlias(username);
    if (!resolved) return new Response("Not found", { status: 404 });

    const workspace = await prisma.workspace.findUnique({
      where: { id: resolved.workspaceId },
      include: {
        members: {
          where: { role: "OWNER" },
          include: { user: { select: { name: true, image: true } } },
          take: 1,
        },
        links: {
          where: { isPublic: true },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (!workspace) return new Response("Not found", { status: 404 });

    const owner = workspace.members[0]?.user;
    const user = {
      name: workspace.name?.trim() || owner?.name?.trim() || workspace.username || "",
      username: workspace.username ?? null,
      image: owner?.image ?? null,
      bio: workspace.bio ?? null,
      email: null,
    };

    const avatar = await resolvePdfAvatar(user.image);

    const buffer = await renderPdfToBuffer(
      generateResumePDF({
        user,
        links: workspace.links,
        avatar,
      }),
    );
    const uint8 = new Uint8Array(buffer);

    return new Response(uint8, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": exportDisposition(user, "pdf"),
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      },
    });
  } catch (error) {
    console.error("Public resume export error:", error);
    return new Response("Internal server error", { status: 500 });
  }
}
