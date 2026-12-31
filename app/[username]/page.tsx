import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { Toaster } from "react-hot-toast";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { ProfileCard } from "./ProfileCard";
import { ProfileFooter } from "./ProfileFooter";
import { resolveUserByUsername } from "@/lib/userLookup";
import { ShareProfileButton } from "./ShareProfileButton";
import { isLinkAvailable } from "@/lib/linkAvailability";
import { parseProfileDeepLink } from "@/lib/profileDeepLink";
import { DeepLinkBanner } from "./DeepLinkBanner";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  try {
    let { username } = await params;
    username = username?.toLowerCase();
    const resolved = await resolveUserByUsername(username);

    if (!resolved) {
      return {
        title: `${username} | LinkID`,
        description: `Check out ${username}'s LinkID profile.`,
      };
    }

    const canonicalUsername = resolved.canonicalUsername ?? username;
    const user = resolved.user;

    const defaultImage = "https://linkid.qzz.io/default-og.png";
    const profileImage = user?.image || defaultImage;

    const pageTitle = user?.seoTitle || `${canonicalUsername} | LinkID`;
    const pageDescription = user?.seoDescription || `Check out ${canonicalUsername}'s LinkID profile.`;

    return {
      title: pageTitle,
      description: pageDescription,
      openGraph: {
        title: pageTitle,
        description: pageDescription,
        images: [
          {
            url: profileImage,
            // width and height have been removed
            alt: `${canonicalUsername}'s profile picture`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: pageTitle,
        description: pageDescription,
        images: [profileImage],
      },
    };
  } catch {
    return {
      title: "LinkID",
      description: "Check out profiles on LinkID.",
    };
  }
}

export default async function PublicProfile({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  let { username } = await params;
  username = username?.toLowerCase();

  const session = await getServerSession(authOptions);

  let resolved;

  try {
    resolved = await resolveUserByUsername(username);
  } catch {
    notFound();
  }

  if (!resolved) {
    notFound();
  }

  const user = resolved.user;

    // Fetch resume URL separately (not included in links query)
    const { getPublicUserData } = await import("@/lib/userLookup");
    const publicUserData = await getPublicUserData(resolved.canonicalUsername);

    // Compare against workspace membership for the authenticated user
    let isOwner = false;
    if (session?.user?.id) {
      const { getWorkspaceMembership } = await import("@/lib/workspace");
      const role = await getWorkspaceMembership(session.user.id, user.id);
      isOwner = role !== null;
    }

    const bgStyle: React.CSSProperties = {};
    if (user.themeType === "solid") {
      bgStyle.backgroundColor = user.themeColor || "#0f172a";
    } else if (user.themeType === "gradient") {
      if (user.themeColor === "custom" && user.themeCustom) {
        const parts = user.themeCustom.split(",");
        bgStyle.backgroundImage = `linear-gradient(135deg, ${parts[0] || "#0f172a"}, ${parts[1] || "#0369a1"})`;
      } else {
        bgStyle.backgroundColor = "#0f172a";
      }
    } else if (user.themeType === "glassmorphism") {
      bgStyle.backgroundColor = "#030712";
      bgStyle.backgroundImage = "radial-gradient(ellipse at top, #1e293b, transparent)";
    } else if (user.themeType === "retro") {
      bgStyle.backgroundColor = "#000000";
      bgStyle.fontFamily = "monospace";
    } else if (user.themeType === "cyberpunk") {
      bgStyle.backgroundColor = "#050505";
      bgStyle.backgroundImage = "linear-gradient(180deg, #09090b 0%, #1e1b4b 100%)";
    }

    const now = new Date();
    const activeLinks = (user.links || [])
      .filter((link: { startDate?: Date | null; endDate?: Date | null }) =>
        isLinkAvailable(link, now),
      )
      .map((link) =>
        link.isGroup && link.children
          ? {
              ...link,
              children: link.children.filter((child) => isLinkAvailable(child, now)),
            }
          : link,
      );
    const resolvedSearchParams = searchParams ? await searchParams : {};
    const deepLink = parseProfileDeepLink(resolvedSearchParams);

    let matchedItemId: string | undefined;
    let matchedGroupId: string | undefined;

    if (deepLink.status === "valid") {
      const targetHighlight = deepLink.highlight?.toLowerCase();
      const targetGroup = deepLink.group?.toLowerCase();

      for (const link of activeLinks) {
        if (
          targetGroup &&
          link.isGroup &&
          (link.id.toLowerCase() === targetGroup ||
            link.label.toLowerCase() === targetGroup)
        ) {
          matchedGroupId = link.id;
        }

        const candidates = link.isGroup ? (link.children ?? []) : [link];
        for (const candidate of candidates) {
          if (!targetHighlight) continue;
          const matchesId = candidate.id.toLowerCase() === targetHighlight;
          const routeKey = (candidate.alias || candidate.platform).toLowerCase();
          if (matchesId || routeKey === targetHighlight) {
            matchedItemId = candidate.id;
            if (link.isGroup && !targetGroup) {
              matchedGroupId = link.id;
            }
          }
        }
      }
    }


    return (
      <main
        className={`min-h-screen relative px-4 py-16 theme-${user.theme || "default"}`}
        style={bgStyle}
      >
        <Toaster position="bottom-center" />
        {user.backgroundImage && (
          <>
            <div
              className="fixed inset-0 z-[-2]"
              style={{
                backgroundImage: `url(${user.backgroundImage})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            />
            <div className="fixed inset-0 z-[-1] bg-black/40 backdrop-blur-[2px]" />
          </>
        )}
        <ShareProfileButton />
        <div className="mx-auto max-w-md relative z-10">
          <DeepLinkBanner
            deepLink={deepLink}
            username={resolved.canonicalUsername}
            matchedItemId={matchedItemId}
            matchedGroupId={matchedGroupId}
            hasResume={Boolean(publicUserData?.resumeUrl)}
            hasNewsletter={Boolean(user.enableEmailCapture)}
          />
          <ProfileCard
            user={{
              name: user.name,
              username:
                user.username ??
                resolved.canonicalUsername,
              bio: user.bio,
              image: user.image,
              links: activeLinks,
              resumeUrl: publicUserData?.resumeUrl ?? null,
              enableEmailCapture: user.enableEmailCapture,
              layoutStyle: user.layoutStyle,
              isVerified: user.isVerified,
            }}
            username={resolved.canonicalUsername}
            showCTA={!session}
            isOwner={isOwner}
            themeType={user.themeType}
            deepLink={deepLink}
            matchedItemId={matchedItemId}
            matchedGroupId={matchedGroupId}
          />

          <div className="mt-4 flex justify-center gap-2">
            {publicUserData?.resumeUrl && (
              <a
                id="deeplink-section-resume"
                href={`/api/resume/download/${encodeURIComponent(
                  resolved.canonicalUsername
                )}`}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-muted hover:text-foreground ${
                  deepLink.status === "valid" && deepLink.section === "resume"
                    ? "ring-2 ring-primary ring-offset-2"
                    : ""
                }`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Download Resume</span>
              </a>
            )}
            <a
              id="deeplink-section-contact"
              href={`/api/export/vcard/${encodeURIComponent(
                resolved.canonicalUsername
              )}`}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-muted hover:text-foreground ${
                deepLink.status === "valid" && deepLink.section === "contact"
                  ? "ring-2 ring-primary ring-offset-2"
                  : ""
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>

              <span>Save Contact</span>
            </a>
          </div>
          <ProfileFooter />
        </div>
      </main>
    );
  }
