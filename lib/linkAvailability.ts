export type LinkAvailabilityStatus = "private" | "scheduled" | "active" | "expired";

export type LinkAvailabilityInput = {
    isPublic?: boolean;
    startDate?: Date | string | null;
    endDate?: Date | string | null;
};

export type LinkStatusInfo = {
    status: LinkAvailabilityStatus;
    label: string;
    description: string;
    nextBoundaryMs: number | null;
};

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
});

function parseScheduleDate(value?: Date | string | null): Date | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatScheduleDate(date: Date): string {
    return DATE_FORMATTER.format(date);
}

/**
 * Matches public profile and redirect availability rules:
 * a link is available when public (if provided), not before `startDate`,
 * and not past `endDate`.
 */
export function isLinkAvailable(
    link: LinkAvailabilityInput,
    now: Date = new Date(),
): boolean {
    if (link.isPublic === false) return false;
    const start = parseScheduleDate(link.startDate);
    const end = parseScheduleDate(link.endDate);

    if (start && start > now) return false;
    if (end && end < now) return false;
    return true;
}

/**
 * Resolves the dashboard status badge for a link.
 * Returns `null` for public links with no schedule window.
 */
export function getLinkAvailabilityStatus(
    link: LinkAvailabilityInput,
    now: Date = new Date(),
): LinkStatusInfo | null {
    const start = parseScheduleDate(link.startDate);
    const end = parseScheduleDate(link.endDate);

    if (link.isPublic === false) {
        const scheduleParts: string[] = [];
        if (start) scheduleParts.push(`Starts ${formatScheduleDate(start)}`);
        if (end) scheduleParts.push(`Ends ${formatScheduleDate(end)}`);

        return {
            status: "private",
            label: "Private",
            description:
                scheduleParts.length > 0
                    ? `Link is private (hidden from public profile). Schedule: ${scheduleParts.join(" · ")}`
                    : "Link is private and hidden from your public profile",
            nextBoundaryMs: null,
        };
    }

    if (start && start > now) {
        const description = end
            ? `Starts ${formatScheduleDate(start)} · Ends ${formatScheduleDate(end)}`
            : `Starts ${formatScheduleDate(start)}`;

        return {
            status: "scheduled",
            label: "Scheduled",
            description,
            nextBoundaryMs: start.getTime(),
        };
    }

    if (end && end < now) {
        return {
            status: "expired",
            label: "Expired",
            description: `Expired on ${formatScheduleDate(end)}`,
            nextBoundaryMs: null,
        };
    }

    if (start || end) {
        let description: string;
        if (start && end) {
            description = `Active ${formatScheduleDate(start)} – ${formatScheduleDate(end)}`;
        } else if (start) {
            description = `Active since ${formatScheduleDate(start)}`;
        } else {
            description = `Active until ${formatScheduleDate(end!)}`;
        }

        return {
            status: "active",
            label: "Active",
            description,
            nextBoundaryMs: end ? end.getTime() + 1 : null,
        };
    }

    return null;
}
