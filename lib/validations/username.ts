export const usernameRegex = /^[a-zA-Z0-9-]+$/;

// Top-level static route segments under app/. A username equal to one of
// these is shadowed by the static route (e.g. /dashboard always serves the
// dashboard, never the public profile at /[username]), so it can never be
// claimed. Keep in sync with the folders in app/.
export const RESERVED_USERNAMES = new Set([
  "about",
  "account-deleted",
  "api",
  "components",
  "contact-us",
  "dashboard",
  "documentation",
  "domain",
  "extension-auth",
  "forgot-password",
  "login",
  "preview",
  "privacy",
  "privacy-policy",
  "profile",
  "register",
  "status",
  "terms",
]);

export function validateUsername(username: string): { valid: boolean; error?: string } {
  if (!username || username.trim().length === 0) {
    return { valid: false, error: "Username is required" };
  }
  if (!usernameRegex.test(username)) {
    return {
      valid: false,
      error: "Username can only contain letters, numbers, and hyphens.",
    };
  }
  if (username.length < 3) {
    return { valid: false, error: "Username must be at least 3 characters" };
  }
  if (username.length > 30) {
    return { valid: false, error: "Username must be under 30 characters" };
  }
  if (username.startsWith("-") || username.endsWith("-")) {
    return {
      valid: false,
      error: "Username cannot start or end with a hyphen.",
    };
  }
  if (username.includes("--")) {
    return {
      valid: false,
      error: "Username cannot contain consecutive hyphens.",
    };
  }
  if (RESERVED_USERNAMES.has(username.toLowerCase())) {
    return { valid: false, error: "This username is reserved and cannot be used." };
  }
  return { valid: true };
}
