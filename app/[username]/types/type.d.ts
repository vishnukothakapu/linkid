import type { ParsedProfileDeepLink } from "@/lib/profileDeepLink";

export type Link = {
    label: string;
    id: string;
    createdAt: Date;
    platform: string;
    alias?: string | null;
    url: string;
    position: number;
    clicks: number;
    isPublic: boolean;
    isGroup: boolean;
    parentId?: string | null;
    pinCode?: string | null;
    children?: Link[];
    isSocialIcon?: boolean;
    startDate?: Date | null;
    endDate?: Date | null;
    updatedAt?: Date;
    workspaceId: string;
}

export type PlatformParams = {
    platform: string;
    username: string;
}

export type LayoutStyle = "LIST" | "GRID";

export type User = {
    user: {
        name: string | null;
        username: string;
        bio: string | null;
        image: string | null;
        links?: Link[];
        resumeUrl?: string | null;
        enableEmailCapture?: boolean;
        layoutStyle?: LayoutStyle | string;
        isVerified?: boolean;
    };
    username: string;
    showCTA: boolean;
}

export type ProfileCardProps = User & {
    isOwner: boolean;
    themeType?: string | null;
    deepLink?: ParsedProfileDeepLink;
    matchedItemId?: string;
    matchedGroupId?: string;
};

export type ProfileLinksProps = {
    links?: Link[];
    username: string;
    isOwner: boolean;
    layoutStyle?: LayoutStyle | string;
    matchedItemId?: string;
    matchedGroupId?: string;
};

export type ProfileHeader = {
    name: string | null;
    username: string;
    bio?: string | null;
    image?: string | null;
    isVerified?: boolean;
}

export type ProfileLinks = {
    link: Link;
    username: string;
    layoutStyle?: LayoutStyle | string;
    isHighlighted?: boolean;
}

