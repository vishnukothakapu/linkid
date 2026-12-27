import assert from "node:assert/strict";
import { test } from "node:test";
import { getLinkAvailabilityStatus, isLinkAvailable } from "./linkAvailability";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const PAST = new Date("2026-06-10T12:00:00.000Z");
const FUTURE = new Date("2026-06-20T12:00:00.000Z");

test("returns null for unscheduled public links", () => {
    assert.equal(getLinkAvailabilityStatus({ isPublic: true }, NOW), null);
    assert.equal(isLinkAvailable({ isPublic: true }, NOW), true);
});

test("private takes precedence over scheduled, active, and expired windows", () => {
    for (const window of [
        { startDate: FUTURE },
        { startDate: PAST, endDate: FUTURE },
        { endDate: PAST },
        {},
    ]) {
        const result = getLinkAvailabilityStatus({ isPublic: false, ...window }, NOW);
        assert.equal(result?.status, "private");
        assert.equal(result?.label, "Private");
        assert.equal(result?.nextBoundaryMs, null);
        assert.equal(isLinkAvailable({ isPublic: false, ...window }, NOW), false);
    }
});

test("scheduled when startDate is in the future", () => {
    const result = getLinkAvailabilityStatus(
        { isPublic: true, startDate: FUTURE, endDate: null },
        NOW,
    );
    assert.equal(result?.status, "scheduled");
    assert.equal(result?.label, "Scheduled");
    assert.equal(result?.nextBoundaryMs, FUTURE.getTime());
    assert.match(result?.description ?? "", /^Starts /);
    assert.equal(isLinkAvailable({ isPublic: true, startDate: FUTURE }, NOW), false);
});

test("expired when endDate has passed", () => {
    const result = getLinkAvailabilityStatus(
        { isPublic: true, startDate: null, endDate: PAST },
        NOW,
    );
    assert.equal(result?.status, "expired");
    assert.equal(result?.label, "Expired");
    assert.equal(result?.nextBoundaryMs, null);
    assert.match(result?.description ?? "", /^Expired on /);
    assert.equal(isLinkAvailable({ isPublic: true, endDate: PAST }, NOW), false);
});

test("active for start-only, end-only, and bounded windows covering now", () => {
    const startOnly = getLinkAvailabilityStatus({ isPublic: true, startDate: PAST }, NOW);
    assert.equal(startOnly?.status, "active");
    assert.equal(startOnly?.nextBoundaryMs, null);
    assert.match(startOnly?.description ?? "", /^Active since /);

    const endOnly = getLinkAvailabilityStatus({ isPublic: true, endDate: FUTURE }, NOW);
    assert.equal(endOnly?.status, "active");
    assert.equal(endOnly?.nextBoundaryMs, FUTURE.getTime() + 1);
    assert.match(endOnly?.description ?? "", /^Active until /);

    const bounded = getLinkAvailabilityStatus(
        { isPublic: true, startDate: PAST, endDate: FUTURE },
        NOW,
    );
    assert.equal(bounded?.status, "active");
    assert.equal(bounded?.nextBoundaryMs, FUTURE.getTime() + 1);
    assert.match(bounded?.description ?? "", /^Active .+ – /);
    assert.equal(isLinkAvailable({ isPublic: true, startDate: PAST, endDate: FUTURE }, NOW), true);
});
