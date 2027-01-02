import type { Link as PrismaLink } from "@prisma/client";

export type PublicProfileUser = {
  name: string | null;
  username: string | null;
  email: string | null;
  bio: string | null;
  image: string | null;
};

export type VCardUser = PublicProfileUser;

// RFC 6350 §3.2: vCard lines SHOULD NOT exceed 75 octets; longer lines are
// folded with CRLF + a single space. Folding must never split a multi-byte
// character, so length is measured in UTF-8 bytes per code point.
const MAX_LINE_OCTETS = 75;

export function foldVCardLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;

  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > MAX_LINE_OCTETS) {
      parts.push(current);
      current = ` ${char}`;
      currentBytes = 1 + charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join("\r\n");
}

export function buildVCard({
  user,
  links,
}: {
  user: PublicProfileUser;
  links: PrismaLink[];
}): string {
  const CRLF = "\r\n";

  const escapeText = (value: string) =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\n|\r/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  const sanitizeUri = (value: string) => value.replace(/[\r\n]/g, "").trim();

  const lines: string[] = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeText(user.name ?? user.username ?? "")}`,
    `N:${escapeText(user.name ?? user.username ?? "")};;;;`,
  ];

  if (user.email)
    lines.push(`EMAIL;TYPE=INTERNET:${escapeText(user.email)}`);
  if (user.bio) lines.push(`NOTE:${escapeText(user.bio)}`);
  if (user.image) lines.push(`PHOTO;VALUE=URI:${sanitizeUri(user.image)}`);

  for (const link of links) {
    lines.push(
      `URL;TYPE=${escapeText(link.platform.toUpperCase())}:${sanitizeUri(link.url)}`,
    );
  }

  if (user.username) {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/+$/, "") || "http://localhost:3000";
    lines.push(`URL:${sanitizeUri(`${baseUrl}/${user.username}`)}`);
  }
  lines.push("END:VCARD");

  return `${lines.map(foldVCardLine).join(CRLF)}${CRLF}`;
}
