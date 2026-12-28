import dns from "node:dns/promises";
import ipaddr from "ipaddr.js";

export type ResolvedPdfAvatar = {
  data: Buffer;
  format: "png" | "jpg";
};

export type ResolvePdfAvatarDeps = {
  fetchFn?: typeof fetch;
  lookupFn?: (
    hostname: string,
    options: { all: true },
  ) => Promise<Array<{ address: string; family: number }>>;
  timeoutMs?: number;
  maxBytes?: number;
};

export const AVATAR_FETCH_TIMEOUT_MS = 3000;
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

const TRUSTED_AVATAR_HOSTS = new Set([
  "res.cloudinary.com",
  "avatars.githubusercontent.com",
]);

const TRUSTED_AVATAR_HOST_SUFFIXES = [".googleusercontent.com"];

const BLOCKED_IP_RANGES = new Set([
  "unspecified",
  "broadcast",
  "multicast",
  "linkLocal",
  "loopback",
  "private",
  "carrierGradeNat",
  "uniqueLocal",
  "ipv4Mapped",
  "rfc6145",
  "rfc6052",
  "6to4",
  "teredo",
]);

const SUPPORTED_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
]);

function isTrustedAvatarHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.+$/, "");
  if (!normalized) return false;
  if (TRUSTED_AVATAR_HOSTS.has(normalized)) return true;

  return TRUSTED_AVATAR_HOST_SUFFIXES.some(
    (suffix) =>
      normalized.length > suffix.length && normalized.endsWith(suffix),
  );
}

/**
 * Validates and normalizes an avatar URL for server-side PDF rendering.
 * Returns null for relative paths (such as built-in SVG presets), non-HTTPS
 * URLs, SVG files, and untrusted hosts. For Cloudinary URLs, injects `f_png`
 * so WebP or other uploads are delivered in a format supported by react-pdf.
 */
export function normalizePdfAvatarUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!isTrustedAvatarHost(url.hostname)) return null;
  if (url.pathname.toLowerCase().endsWith(".svg")) return null;

  if (
    url.hostname.toLowerCase() === "res.cloudinary.com" &&
    url.pathname.includes("/image/upload/")
  ) {
    const marker = "/image/upload/";
    const idx = url.pathname.indexOf(marker);
    const prefix = url.pathname.slice(0, idx + marker.length);
    const rest = url.pathname.slice(idx + marker.length);
    if (!/^f_(png|jpg)(,|\/)/i.test(rest)) {
      url.pathname = `${prefix}f_png/${rest}`;
    }
  }

  return url;
}

async function isPublicHostname(
  hostname: string,
  lookupFn: NonNullable<ResolvePdfAvatarDeps["lookupFn"]>,
): Promise<boolean> {
  const addresses = await lookupFn(hostname, { all: true });
  if (!addresses || addresses.length === 0) return false;

  for (const { address } of addresses) {
    if (!ipaddr.isValid(address)) return false;
    if (address === "169.254.169.254") return false;

    const ip = ipaddr.parse(address);
    if (BLOCKED_IP_RANGES.has(ip.range())) return false;
  }

  return true;
}

function isSupportedContentType(headerValue: string | null): boolean {
  if (!headerValue) return false;
  const mimeType = headerValue.split(";")[0]?.trim().toLowerCase();
  return SUPPORTED_CONTENT_TYPES.has(mimeType);
}

function detectRasterFormat(buf: Buffer): "png" | "jpg" | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "png";
  }

  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return "jpg";
  }

  return null;
}

async function readBodyWithinLimit(
  res: Response,
  maxBytes: number,
): Promise<Buffer | null> {
  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return null;
    }
  }

  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.byteLength <= maxBytes ? buf : null;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes);
}

/**
 * Resolves a user's avatar URL into a PNG/JPEG buffer for `@react-pdf/renderer`.
 * Returns `null` on missing, untrusted, unsupported, oversized, timed-out, or
 * failed responses so callers can cleanly fall back to initials.
 */
export async function resolvePdfAvatar(
  imageUrl: string | null | undefined,
  deps: ResolvePdfAvatarDeps = {},
): Promise<ResolvedPdfAvatar | null> {
  if (!imageUrl) return null;

  const targetUrl = normalizePdfAvatarUrl(imageUrl);
  if (!targetUrl) return null;

  const fetchFn = deps.fetchFn ?? fetch;
  const lookupFn =
    deps.lookupFn ??
    ((hostname, options) => dns.lookup(hostname, options));
  const timeoutMs = deps.timeoutMs ?? AVATAR_FETCH_TIMEOUT_MS;
  const maxBytes = deps.maxBytes ?? MAX_AVATAR_BYTES;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const safeHost = await isPublicHostname(targetUrl.hostname, lookupFn);
    if (!safeHost) return null;

    const res = await fetchFn(targetUrl.toString(), {
      method: "GET",
      signal: controller.signal,
      redirect: "manual",
      headers: {
        Accept: "image/png, image/jpeg",
      },
    });

    if (!res.ok) return null;
    if (!isSupportedContentType(res.headers.get("content-type"))) return null;

    const data = await readBodyWithinLimit(res, maxBytes);
    if (!data) return null;

    const format = detectRasterFormat(data);
    if (!format) return null;

    return { data, format };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
