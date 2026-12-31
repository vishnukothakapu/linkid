"use client";

let cachedCsrfToken: string | null = null;
let cachedCsrfTokenExpiresAt: number | null = null;
let csrfTokenPromise: Promise<string> | null = null;

// The csrf_token cookie lives for 60 minutes (see getCsrfCookieOptions in
// lib/csrf.ts). Cache the token for slightly less than that so the client
// refetches before the cookie expires instead of sending a token the
// server can no longer match against a cookie.
const CSRF_TOKEN_CACHE_TTL_MS = 50 * 60 * 1000;

export async function getCsrfToken(): Promise<string> {
    if (
        cachedCsrfToken &&
        cachedCsrfTokenExpiresAt !== null &&
        Date.now() < cachedCsrfTokenExpiresAt
    ) {
        return cachedCsrfToken;
    }

    if (!csrfTokenPromise) {
        csrfTokenPromise = fetch("/api/csrf", {
            cache: "no-store",
            credentials: "same-origin",
            method: "GET",
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error("Failed to fetch CSRF token");
                }

                const data = await response.json() as { token?: string };

                if (!data.token) {
                    throw new Error("Missing CSRF token");
                }

                cachedCsrfToken = data.token;
                cachedCsrfTokenExpiresAt = Date.now() + CSRF_TOKEN_CACHE_TTL_MS;

                return data.token;
            })
            .finally(() => {
                csrfTokenPromise = null;
            });
    }

    return csrfTokenPromise;
}

export function clearCsrfToken(): void {
    cachedCsrfToken = null;
    cachedCsrfTokenExpiresAt = null;
    csrfTokenPromise = null;
}
