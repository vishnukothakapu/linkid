/**
 * Content-Disposition value for a profile export.
 * There are two names because a header cannot carry non-Latin text: `filename` is an ASCII
 * fallback, and `filename*` (RFC 6266) holds the real name.
 */
export function exportDisposition(
    user: { name?: string | null; username?: string | null },
    extension: "vcf" | "pdf",
): string {
    const cleaned = (user.name ?? "").replace(/[\s\p{Cc}"\\/]+/gu, "_");
    // The app has no name limit and file systems allow 255 bytes, so 60 characters of up to 4 bytes
    // each. Spread keeps surrogate pairs whole.
    const full = [...cleaned].slice(0, 60).join("").replace(/^[_.]+|_+$/g, "") || user.username || "profile";
    const ascii = /^\p{ASCII}*$/u.test(full) ? full.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") : "";
    const fallback = ascii || user.username || "profile";

    const header = `attachment; filename="${fallback}_profile.${extension}"`;
    if (full === fallback) return header;

    // encodeURIComponent leaves ' ( ) * as they are, and RFC 5987 does not allow them.
    const encoded = encodeURIComponent(`${full}_profile.${extension}`).replace(
        /['()*]/g,
        (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    return `${header}; filename*=UTF-8''${encoded}`;
}
