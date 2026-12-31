"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ProfileHeader } from "./ProfileHeader";
import { ProfileLinks } from "./ProfileLinks";
import { ProfileCTA } from "./ProfileCTA";
import { ProfileCardProps } from "./types/type";
import { NewsletterSubscribeBlock } from "./NewsletterSubscribeBlock";
import { PLATFORM_ICONS } from "@/lib/platformIcons";
import { Globe } from "lucide-react";

export function ProfileCard(props: ProfileCardProps) {
    const { user, username, showCTA, isOwner, themeType, deepLink, matchedItemId, matchedGroupId } = props;

    const isSectionHighlighted = (section: string) =>
        deepLink?.status === "valid" &&
        deepLink.section === section &&
        !matchedItemId &&
        !matchedGroupId;

    const cardClassName = 
      themeType === "glassmorphism" ? "bg-white/5 border border-white/10 backdrop-blur-md text-white shadow-2xl" :
      themeType === "retro" ? "bg-black border-2 border-green-500 text-green-500 font-mono shadow-[0_0_15px_rgba(34,197,94,0.3)] hover:-translate-y-2 transition-all duration-300" :
      themeType === "cyberpunk" ? "bg-zinc-950 border border-pink-500 text-cyan-400 shadow-[0_0_20px_rgba(244,63,94,0.4)] hover:-translate-y-2 transition-all duration-300" :
      "transition-all duration-300 hover:-translate-y-2 hover:shadow-xl";

    const socialLinks = (user.links ?? []).flatMap((link) =>
        link.isGroup ? (link.children ?? []).filter((c) => c.isSocialIcon) : (link.isSocialIcon ? [link] : [])
    );

    const regularLinks = (user.links ?? []).flatMap((link) => {
        if (link.isGroup) {
            const regularChildren = (link.children ?? []).filter((c) => !c.isSocialIcon);
            if (regularChildren.length === 0) return [];
            return [{ ...link, children: regularChildren }];
        }
        
        if (link.isSocialIcon) return [];
        return [link];
    });

    return (
        <Card className={cardClassName}>
            <CardHeader
                id="deeplink-section-bio"
                className={`pb-2 ${isSectionHighlighted("bio") ? "ring-2 ring-primary ring-offset-2 rounded-lg" : ""}`}
            >
                <ProfileHeader
                    name={user.name}
                    username={username}
                    bio={user.bio}
                    image={user.image}
                    isVerified={user.isVerified}
                />
            </CardHeader>

            <CardContent className="space-y-3">
                <>
                        {socialLinks.length > 0 && (
                            <div
                                id="deeplink-section-socials"
                                className={`flex flex-wrap justify-center gap-4 pt-1 pb-3 ${
                                    isSectionHighlighted("socials")
                                        ? "ring-2 ring-primary ring-offset-2 rounded-lg"
                                        : ""
                                }`}
                            >
                                {socialLinks.map((link) => {
                                    const Icon = PLATFORM_ICONS[link.platform] ?? Globe;
                                    const isHighlighted = link.id === matchedItemId;
                                    return (
                                        <a
                                            key={link.id}
                                            id={`deeplink-item-${link.id}`}
                                            href={`/${username}/${link.alias || link.platform}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={`text-muted-foreground hover:text-foreground transition-colors hover:scale-110 ${
                                                isHighlighted
                                                    ? "ring-2 ring-primary ring-offset-2 rounded-full p-1 text-foreground"
                                                    : ""
                                            }`}
                                            aria-label={`Visit ${link.label || link.platform}`}
                                        >
                                            <Icon className="h-6 w-6" />
                                        </a>
                                    );
                                })}
                            </div>
                        )}

                        {user.enableEmailCapture && (
                            <div
                                id="deeplink-section-newsletter"
                                className={
                                    isSectionHighlighted("newsletter")
                                        ? "ring-2 ring-primary ring-offset-2 rounded-lg"
                                        : ""
                                }
                            >
                                <NewsletterSubscribeBlock username={username} />
                            </div>
                        )}

                        {(regularLinks.length > 0 || socialLinks.length === 0) && (
                            <div
                                id="deeplink-section-links"
                                className={
                                    isSectionHighlighted("links")
                                        ? "ring-2 ring-primary ring-offset-2 rounded-lg p-1"
                                        : ""
                                }
                            >
                                <ProfileLinks
                                    links={regularLinks}
                                    username={username}
                                    isOwner={isOwner}
                                    layoutStyle={user.layoutStyle}
                                    matchedItemId={matchedItemId}
                                    matchedGroupId={matchedGroupId}
                                />
                            </div>
                        )}
                    </>

                {showCTA && <ProfileCTA />}
            </CardContent>
        </Card>
    );
}
