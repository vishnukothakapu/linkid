import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { isValidElement, type ReactNode } from "react";
import { Font } from "@react-pdf/renderer";
import { generateAnalyticsPDF } from "./generateAnalyticsPDF";
import { generateResumePDF } from "./generateResumePDF";
import { renderPdfToBuffer } from "./pdfFonts";

const HINDI = "नमस्ते, मैं एक डिज़ाइनर हूँ";
const ISSUE = `${HINDI} · 设计师 · Łódź`;

type Link = Parameters<typeof generateResumePDF>[0]["links"][number];
const link = (fields: Partial<Link> = {}) =>
  ({ id: "1", platform: "github", url: "https://github.com/ada", ...fields }) as Link;

const resume = (name: string, bio: string | null = null, links: Link[] = []) =>
  generateResumePDF({ user: { name, username: "ada", email: null, image: null, bio }, links });

const analytics = (displayName: string, fields: Record<string, string> = {}) =>
  generateAnalyticsPDF({
    displayName,
    generatedDate: "July 1, 2026",
    summary: {
      rangeDays: 30,
      totals: { totalClicks: 1, uniqueClicks: 1, botClicks: 0 },
      links: [{ ...link(), label: "Code", totalClicks: 1, uniqueClicks: 1, botClicks: 0, ...fields }],
    } as unknown as Parameters<typeof generateAnalyticsPDF>[0]["summary"],
  });

const render = async (document: Parameters<typeof renderPdfToBuffer>[0]) =>
  (await renderPdfToBuffer(document)).toString("latin1");

const embedded = (pdf: string) =>
  [...new Set(Array.from(pdf.matchAll(/\/BaseFont \/(?:[A-Z]{6}\+)?([\w-]+)/g), (m) => m[1]))].sort().join(" ");

const streams = (pdf: string) =>
  Array.from(pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g), (m) =>
    inflateSync(Buffer.from(m[1], "latin1")).toString("latin1"),
  );

function textNodes(node: ReactNode): string[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(textNodes);
  if (isValidElement<{ children?: ReactNode }>(node)) return textNodes(node.props.children);
  return [];
}

// A new process has nothing cached. `fontRoot` moves it away from the repo's assets/fonts.
const CHILD = `
  const root = process.cwd();
  if (process.env.FONT_ROOT) process.chdir(process.env.FONT_ROOT);
  const { renderPdfToBuffer } = require(root + "/lib/pdfFonts");
  const { generateResumePDF } = require(root + "/lib/generateResumePDF");
  const { generateAnalyticsPDF } = require(root + "/lib/generateAnalyticsPDF");
  (async () => {
    let pdf;
    for (const bio of JSON.parse(process.env.BIOS)) {
      const user = { name: "Ada", username: "ada", email: null, image: null, bio };
      pdf = await renderPdfToBuffer(generateResumePDF({ user, links: [] }));
    }
    const summary = { rangeDays: 30, totals: {}, links: [] };
    const report = await renderPdfToBuffer(generateAnalyticsPDF({ summary, displayName: "Ada", generatedDate: "today" }));
    process.stdout.write(JSON.stringify([pdf.toString("latin1"), report.toString("latin1")]));
  })().catch((error) => { console.error(error.message); process.exit(1); });
`;

function renderInNewProcess(bios: string[], fontRoot = ""): [string, string] {
  const env = { ...process.env, BIOS: JSON.stringify(bios), FONT_ROOT: fontRoot };
  return JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "-e", CHILD], { env, encoding: "utf8", stdio: "pipe", maxBuffer: 1 << 26 }),
  );
}

test("the text from the issue embeds Noto fonts in both PDFs", async () => {
  for (const pdf of [await render(resume("Ada", ISSUE)), await render(analytics(ISSUE))]) {
    for (const family of ["NotoSans-", "NotoSansDevanagari-", "NotoSansSC-"]) {
      assert.ok(embedded(pdf).includes(family), `${family} missing, embedded: ${embedded(pdf)}`);
    }
  }
});

test("English needs no font file, Hindi does not need the Chinese one", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pdf-fonts-"));
  try {
    for (const pdf of renderInNewProcess(["Plain English bio"], root)) {
      assert.doesNotMatch(embedded(pdf), /Noto/);
    }
    assert.throws(() => renderInNewProcess([HINDI], root), "Hindi should need the font files");

    mkdirSync(path.join(root, "assets", "fonts"), { recursive: true });
    for (const name of ["NotoSans-Regular", "NotoSans-Bold", "NotoSansDevanagari-Regular", "NotoSansDevanagari-Bold"]) {
      symlinkSync(path.resolve("assets/fonts", `${name}.ttf`), path.join(root, "assets", "fonts", `${name}.ttf`));
    }
    const [pdf] = renderInNewProcess([HINDI], root);
    assert.match(embedded(pdf), /NotoSansDevanagari/);
    assert.doesNotMatch(embedded(pdf), /NotoSansSC/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an earlier export does not change how the next one is shaped", () => {
  const [alone] = renderInNewProcess([HINDI]);
  const [after] = renderInNewProcess(["प्रोग्रामर और लेखक", HINDI]);
  assert.match(embedded(alone), /NotoSansDevanagari/);
  assert.deepEqual(streams(after), streams(alone));
});

test("a long Chinese bio wraps inside the page", async () => {
  const bio = "我是一名软件开发者，喜欢开源项目和自由软件。".repeat(8).slice(0, 160);
  const pdf = await render(resume("Ada", bio));
  // Glyphs in each run drawn at 11pt; a line of Chinese is one run of 4-digit glyph ids.
  const runs = streams(pdf).flatMap((stream) =>
    Array.from(stream.matchAll(/ 11 Tf\n\[([^\]]*)\] TJ/g), ([, run]) =>
      Array.from(run.matchAll(/<([0-9a-f]+)>/g)).reduce((sum, m) => sum + m[1].length / 4, 0),
    ),
  );
  assert.match(embedded(pdf), /NotoSansSC/);
  assert.ok(runs.reduce((sum, run) => sum + run) >= 160, "the whole bio is drawn");
  // A4 minus padding is 515pt, and a Chinese glyph is as wide as the font size.
  assert.ok(Math.max(...runs) * 11 <= 515, `longest line: ${Math.max(...runs)} glyphs`);
});

test("every character let through has a glyph in the fonts chosen for it, regular and bold", async () => {
  const { PDF_FONT_DIR, PDF_FONT_FILES, pdfFontFamily, SUPPORTED } = await import("./pdfFonts");
  const files = Object.values(PDF_FONT_FILES).flat();
  assert.equal(new Set(files).size, 5);
  for (const file of files) assert.ok(existsSync(path.join(PDF_FONT_DIR, file)), file);

  for (const fontWeight of [400, 700]) {
    const fonts = new Map();
    for (const fontFamily of ["Helvetica", ...Object.keys(PDF_FONT_FILES)]) {
      await Font.load({ fontFamily, fontWeight });
      fonts.set(fontFamily, Font.getFont({ fontFamily, fontWeight })!.data!);
    }
    const missing = [];
    for (let code = 0x20; code < 0x30000; code++) {
      const char = String.fromCodePoint(code);
      if (SUPPORTED.test(char) && !pdfFontFamily(char).some((family) => fonts.get(family).hasGlyphForCodePoint(code))) {
        missing.push(code.toString(16));
      }
    }
    assert.deepEqual(missing, []);
  }
});

test("characters Helvetica prints are left alone", async () => {
  const { cleanPdfText, pdfFontFamily } = await import("./pdfFonts");
  await Font.load({ fontFamily: "Helvetica" });
  const helvetica = Font.getFont({ fontFamily: "Helvetica" })!.data!;
  let text = "\t\n\r";
  for (let code = 0; code < 0x3000; code++) {
    if (helvetica.hasGlyphForCodePoint(code)) text += String.fromCodePoint(code);
  }
  for (const char of "é ñ ü ß € “ ” – — • … ™\u00A0\u00AD") assert.ok(text.includes(char), char);
  assert.equal(cleanPdfText(text), text);
  assert.deepEqual(pdfFontFamily(text), ["Helvetica"]);
});

test("unsupported and invisible characters are cleaned", async () => {
  const { cleanPdfText } = await import("./pdfFonts");
  for (const [input, expected] of [
    ["e\u0301", "é"],
    ["©\uFE0F", "©"],
    ["👨\u200D👩\u200D👧\u200D👦", "\uFFFD"],
    ["🇮🇳", "\uFFFD"],
    ["1\uFE0F\u20E3", "\uFFFD"],
    ["서울 x", "\uFFFD\uFFFD x"],
    ["a\u200Bb\u2060c\uFEFFd\u200Fe\u200Df\u200Cg", "abcdefg"],
    ["10\u2009km \u22125\u2003x", "10\u2009km \u22125\u2003x"],
    ["one\u2028two\u2029three", "one\ntwo\nthree"],
    ["আমি।", "\uFFFD\uFFFD।"],
    ["क्\u200Dष क्\u200Cष", "क्\u200Dष क्\u200Cष"],
    ["Łódź Привет Ωμέγα हिन्दी 中文 タナカ。！₹", "Łódź Привет Ωμέγα हिन्दी 中文 タナカ。！₹"],
  ]) {
    assert.equal(cleanPdfText(input), expected, JSON.stringify(input));
  }
});

test("only the fonts a text needs are asked for, with Helvetica last", async () => {
  const { pdfFontFamily } = await import("./pdfFonts");
  assert.deepEqual(pdfFontFamily("Plain"), ["Helvetica"]);
  assert.deepEqual(pdfFontFamily("Łódź, Привет \uFFFD"), ["NotoSans", "Helvetica"]);
  assert.deepEqual(pdfFontFamily("हिन्दी"), ["NotoSansDevanagari", "NotoSans", "Helvetica"]);
  assert.deepEqual(pdfFontFamily("中"), ["NotoSans", "NotoSansSC", "Helvetica"]);
  assert.deepEqual(pdfFontFamily("हिन्दी タナカ"), ["NotoSansDevanagari", "NotoSans", "NotoSansSC", "Helvetica"]);
});

test("initials are whole characters, and unchanged for Latin names", () => {
  const initials = (name: string) => textNodes(resume(name))[0];
  const before = (name: string) =>
    name.split(/\s+/).filter(Boolean).map((part) => part[0].toUpperCase()).join("").toLocaleUpperCase().slice(0, 2);
  for (const name of ["Ada Lovelace", "Cher", "ß test", "a ß", "  mary   jane watson ", "łukasz őze", "Émile Zola", "o'neil-smith x", "123 go"]) {
    assert.equal(initials(name), before(name), name);
  }
  assert.equal(initials("किरण श्रीवास्तव"), "किश्री");
  assert.equal(initials("😀 Test"), "\uFFFDT");
  assert.equal(initials("王小明"), "王");
});

test("link names, addresses and analytics link fields are covered", async () => {
  for (const [field, document] of [
    ["resume platform", resume("Ada", null, [link({ platform: "中文" })])],
    ["resume url", resume("Ada", null, [link({ url: "https://example.com/भारत" })])],
    ["analytics label", analytics("Ada", { label: "कोड" })],
    ["analytics platform", analytics("Ada", { label: "", platform: "Łódź" })],
    ["analytics url", analytics("Ada", { url: "https://example.com/中文" })],
  ] as const) {
    assert.match(embedded(await render(document)), /Noto/, field);
  }
  const pdf = await render(resume("Ada", null, [link()]));
  assert.ok(pdf.includes("/URI (https://github.com/ada)"), "link target");
});
