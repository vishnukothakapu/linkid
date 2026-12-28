import {
  Document,
  Page,
  View,
  Image as PdfImage,
  StyleSheet,
} from "@react-pdf/renderer";
import type { Link as PrismaLink } from "@prisma/client";
import type { PublicProfileUser } from "@/lib/buildVCard";
import { cleanPdfText, graphemes, Link as PdfLink, Text } from "@/lib/pdfFonts";
import type { ResolvedPdfAvatar } from "@/lib/resolvePdfAvatar";

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontFamily: "Helvetica",
    fontSize: 11,
    color: "#1a1a1a",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
    paddingBottom: 20,
    borderBottom: "1px solid #e5e5e5",
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#1a7f5a",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  avatarImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: 16,
    objectFit: "cover",
  },
  avatarText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: 700,
  },
  headerInfo: {
    flex: 1,
  },
  name: {
    fontSize: 22,
    fontWeight: 700,
    marginBottom: 3,
  },
  email: {
    fontSize: 10,
    color: "#1a7f5a",
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 700,
    color: "#888888",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 10,
    paddingBottom: 4,
    borderBottom: "0.5px solid #e5e5e5",
  },
  aboutText: {
    fontSize: 11,
    color: "#333333",
    lineHeight: 1.6,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
    borderBottom: "0.5px solid #f0f0f0",
  },
  platformName: {
    width: 100,
    fontSize: 11,
    fontWeight: 700,
    color: "#1a1a1a",
  },
  arrow: {
    width: 20,
    fontSize: 11,
    color: "#aaaaaa",
  },
  linkUrl: {
    fontSize: 11,
    color: "#1a7f5a",
    textDecoration: "none",
  },
  footer: {
    position: "absolute",
    bottom: 30,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTop: "0.5px solid #e5e5e5",
    paddingTop: 10,
  },
  footerText: {
    fontSize: 9,
    color: "#aaaaaa",
  },
});

function getInitials(name: string): string {
  const initials = cleanPdfText(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => graphemes(part)[0])
    .join("")
    .toLocaleUpperCase();
  // Cut after uppercasing, as before: "ß test" gives "SS".
  return graphemes(initials).slice(0, 2).join("");
}

export function generateResumePDF({
  user,
  links,
  avatar = null,
}: {
  user: PublicProfileUser;
  links: PrismaLink[];
  avatar?: ResolvedPdfAvatar | null;
}) {
  const displayName = user.name ?? user.username ?? "";
  const bio = user.bio?.trim();
  const initials = getInitials(displayName);
  const generatedDate = new Date().toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/+$/, "") || "http://localhost:3000";

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {avatar ? (
            <PdfImage src={avatar} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
          )}
          <View style={styles.headerInfo}>
            <Text style={styles.name}>{displayName}</Text>
            {user.email && <Text style={styles.email}>{user.email}</Text>}
          </View>
        </View>

        {bio && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About</Text>
            <Text style={styles.aboutText}>{bio}</Text>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Profiles & Links</Text>
          {links.map((link) => (
            <View key={link.id} style={styles.linkRow}>
              <Text style={styles.platformName}>{link.platform}</Text>
              <Text style={styles.arrow}>-</Text>
              <PdfLink src={link.url} style={styles.linkUrl}>
                {link.url.replace("https://", "").replace("http://", "")}
              </PdfLink>
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {baseUrl}/{user.username}
          </Text>
          <Text style={styles.footerText}>Generated {generatedDate}</Text>
        </View>
      </Page>
    </Document>
  );
}
