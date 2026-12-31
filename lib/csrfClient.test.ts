import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { clearCsrfToken, getCsrfToken } from "./csrfClient";

function stubFetch(t: TestContext) {
    let counter = 0;
    const fetchMock = t.mock.method(
        globalThis,
        "fetch",
        async () => {
            counter += 1;
            return {
                ok: true,
                json: async () => ({ token: `tok-${counter}` }),
            } as Response;
        },
    );
    return { fetchMock, calls: () => counter };
}

test("getCsrfToken caches the token within its TTL", async (t) => {
    clearCsrfToken();
    const { calls } = stubFetch(t);

    assert.equal(await getCsrfToken(), "tok-1");
    assert.equal(await getCsrfToken(), "tok-1");
    assert.equal(calls(), 1);
});

test("getCsrfToken refetches once the cached token would outlive its cookie", async (t) => {
    clearCsrfToken();
    const { calls } = stubFetch(t);

    let now = 1_000_000;
    t.mock.method(Date, "now", () => now);

    assert.equal(await getCsrfToken(), "tok-1");

    // Still within the 50-minute cache TTL (cookie lives 60 minutes).
    now += 49 * 60 * 1000;
    assert.equal(await getCsrfToken(), "tok-1");
    assert.equal(calls(), 1);

    // Past the cache TTL: a fresh token must be fetched.
    now += 2 * 60 * 1000;
    assert.equal(await getCsrfToken(), "tok-2");
    assert.equal(calls(), 2);
});

test("clearCsrfToken forces a refetch", async (t) => {
    clearCsrfToken();
    const { calls } = stubFetch(t);

    assert.equal(await getCsrfToken(), "tok-1");
    clearCsrfToken();
    assert.equal(await getCsrfToken(), "tok-2");
    assert.equal(calls(), 2);
});
