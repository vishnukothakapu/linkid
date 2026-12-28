import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { resolveWorkspaceByUsernameOrAlias } from "@/lib/userLookup";

export async function GET(
    req: Request,
    { params }: { params: Promise<{ username: string }> }
) {
    try {
        const { username } = await params;
        const normalizedUsername = username.toLowerCase();
        const resolved = await resolveWorkspaceByUsernameOrAlias(normalizedUsername);
        if (!resolved) {
            return NextResponse.json(
                { error: "User not found" },
                { status: 404 }
            );
        }

        const workspace = await prisma.workspace.findUnique({
            where: { id: resolved.workspaceId },
            include: {
                members: {
                    where: { role: "OWNER" },
                    include: { user: true },
                    take: 1,
                },
                links: {
                    where: { isPublic: true },
                    select: {
                        id: true,
                        platform: true,
                        url: true,
                        label: true,
                        pinCode: true,
                    },
                    orderBy: { position: 'asc' },
                },
            },
        });

        if (!workspace) {
            return NextResponse.json(
                { error: "User not found" },
                { status: 404 }
            );
        }

        const owner = workspace.members[0]?.user;

        return NextResponse.json({
            user: {
                name: workspace.name?.trim() || owner?.name?.trim() || workspace.username || "",
                username: workspace.username ?? null,
                image: owner?.image ?? null,
            },
            // PIN-locked links must not expose their destination here (same as
            // the public profile, which hides it behind PIN verification).
            links: workspace.links.map(({ pinCode, url, ...link }) => ({
                ...link,
                url: pinCode ? null : url,
                locked: Boolean(pinCode),
            }))
        }, {
            // Allow CORS for the chrome extension
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
            }
        });

    } catch (error) {
        console.error("Extension API Error:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}

export async function OPTIONS(req: Request) {
    return NextResponse.json({}, {
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
        }
    });
}
