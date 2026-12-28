// lib/deeplink.ts

import { PLATFORMS } from "@/lib/constants";

export type Platform =
    | "instagram"
    | "youtube"
    | "x"
    | "twitter"
    | "github"
    | "linkedin"
    | "facebook"
    | "twitch"
    | "discord"
    | "tiktok";

/**
 * Detects if a User-Agent string belongs to Android or iOS environments.
 */
export function getMobileOS(userAgent: string): "android" | "ios" | "unknown" {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  return "unknown";
}

/**
 * Given a web URL and a target platform, compiles custom native app deep-link URIs
 * for Android and iOS devices. Returns null if unsupported.
 */
export function getDeepLink(
    platform: string,
    webUrl: string
): { android: string | null; ios: string | null } {
  try {
    // Ensure protocol safety during instantiation
    let safeUrl = webUrl.trim();
    if (!/^https?:/i.test(safeUrl)) safeUrl = "https://" + safeUrl;

    const url = new URL(safeUrl);
    const cleanPath = url.pathname.replace(/^\/|\/$/g, "");

    // Splitting paths through filter(Boolean) eliminates empty structural indices
    const segments = cleanPath.split("/").filter(Boolean);
    const searchParams = url.search; // Retains parameters like tracking markers, analytics, etc.

    switch (platform.toLowerCase()) {
      case PLATFORMS.INSTAGRAM: {
        const firstSegment = segments[0];

        // Process profile requests safely while preserving explicit query parameters
        if (firstSegment && firstSegment !== "p" && firstSegment !== "reel" && firstSegment !== "reels" && firstSegment !== "stories") {
          const querySuffix = searchParams ? `&${searchParams.substring(1)}` : "";
          const appLink = `instagram://user?username=${firstSegment}${querySuffix}`;
          return { android: appLink, ios: appLink };
        }

        // Parse shortcode routes securely to avoid single specific numeric ID breakdowns
        if (firstSegment === "p" || firstSegment === "reel" || firstSegment === "reels") {
          const shortcode = segments[1];
          if (shortcode) {
            const pathType = firstSegment.startsWith("reel") ? "reel" : "p";
            return {
              android: `instagram://${pathType}/${shortcode}`,
              ios: `instagram://${pathType}/${shortcode}`
            };
          }
        }

        const genericLink = safeUrl.replace(/^https?:\/\/(www\.)?instagram\.com/i, "instagram://");
        return { android: genericLink, ios: genericLink };
      }

      case PLATFORMS.YOUTUBE: {
        const formatVideoLinks = (videoId: string) => {
          const extraParams = new URLSearchParams(url.searchParams);
          extraParams.delete("v");
          const extraQuery = extraParams.toString();
          return {
            android: `vnd.youtube://${videoId}${extraQuery ? `?${extraQuery}` : ""}`,
            ios: `https://www.youtube.com/watch?v=${videoId}${extraQuery ? `&${extraQuery}` : ""}`,
          };
        };

        if (url.hostname.includes("youtu.be")) {
          return formatVideoLinks(segments[0]);
        }

        if (segments[0] === "shorts" && segments[1]) {
          const shortVideoId = segments[1];
          return {
            android: `vnd.youtube://${shortVideoId}${searchParams}`,
            ios: `https://www.youtube.com/shorts/${shortVideoId}${searchParams}`
          };
        }

        const videoId = url.searchParams.get("v");
        if (videoId) {
          return formatVideoLinks(videoId);
        }

        return {
          android: `vnd.youtube://www.youtube.com/${cleanPath}${searchParams}`,
          ios: safeUrl,
        };
      }

      case PLATFORMS.X:
      case PLATFORMS.TWITTER: {
        const handle = segments[0];
        if (handle && handle !== "home" && handle !== "explore") {
          if (segments[1] === "status") {
            const genericX = safeUrl.replace(/^https?:\/\/(www\.)?(x|twitter)\.com/i, "twitter://");
            return { android: genericX, ios: genericX };
          }
          const appLink = `twitter://user?screen_name=${handle}`;
          return { android: appLink, ios: appLink };
        }
        return { android: "twitter://", ios: "twitter://" };
      }

      case PLATFORMS.LINKEDIN: {
        return {
          android: `intent://www.linkedin.com/${cleanPath}${searchParams}#Intent;package=com.linkedin.android;scheme=https;end`,
          ios: safeUrl,
        };
      }

      case PLATFORMS.FACEBOOK: {
        // Utilizing facewebmodal uniformly resolves both alphanumeric handles and tracking suffixes safely
        const fbScheme = `fb://facewebmodal/f?href=${encodeURIComponent(safeUrl)}`;
        return {
          android: fbScheme,
          ios: fbScheme,
        };
      }

      case PLATFORMS.TWITCH: {
        const channel = segments[0];
        if (channel) {
          const appLink = `twitch://stream/${channel}`;
          return { android: appLink, ios: appLink };
        }
        return { android: null, ios: null };
      }

      case PLATFORMS.TIKTOK: {
        if (/(vt|vm)\.tiktok\.com/i.test(url.hostname)) {
          return { android: null, ios: null };
        }

        const username = segments[0]?.replace(/^@/, "");
        if (username && username !== "share") {
          return {
            android: `snssdk1128://user/profile/${username}${searchParams}`,
            ios: `snssdk1233://user/profile/${username}${searchParams}`
          };
        }
        return { android: null, ios: null };
      }

      case PLATFORMS.DISCORD: {
        if (url.hostname.includes("discord.gg")) {
          const inviteCode = segments[0];
          return {
            android: `discord://discord.com/invite/${inviteCode}`,
            ios: `discord://discord.com/invite/${inviteCode}`
          };
        }
        const discordScheme = safeUrl.replace(/^https?:\/\//i, "discord://");
        return { android: discordScheme, ios: discordScheme };
      }

      case PLATFORMS.GITHUB: {
        const githubScheme = safeUrl.replace(/^https?:\/\//i, "github://");
        return { android: githubScheme, ios: githubScheme };
      }

      default:
        return { android: null, ios: null };
    }
  } catch {
    return { android: null, ios: null };
  }
}