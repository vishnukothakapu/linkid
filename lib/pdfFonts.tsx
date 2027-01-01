import path from "path";
import { Children, type ReactNode } from "react";
import { Font, Link as PdfLink, Text as PdfText, renderToBuffer, type LinkProps, type TextProps } from "@react-pdf/renderer";

export const PDF_FONT_DIR = path.join(process.cwd(), "assets", "fonts");

export const PDF_FONT_FILES = {
  NotoSansDevanagari: ["NotoSansDevanagari-Regular.ttf", "NotoSansDevanagari-Bold.ttf"],
  NotoSans: ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"],
  // No bold file: Chinese in bold prints regular.
  NotoSansSC: ["NotoSansSC-Regular.otf", "NotoSansSC-Regular.otf"],
};

function registerNotoFamilies() {
  for (const [family, [regular, bold]] of Object.entries(PDF_FONT_FILES)) {
    Font.register({
      family,
      // Italic reuses the upright files: italic text throws without an entry.
      fonts: (["normal", "italic"] as const).flatMap((fontStyle) => [
        { src: path.join(PDF_FONT_DIR, regular), fontStyle, fontWeight: 400 },
        { src: path.join(PDF_FONT_DIR, bold), fontStyle, fontWeight: 700 },
      ]),
    });
  }
}

// The standard families @react-pdf/font registers in its FontStore
// constructor. Font.clear() removes them too, so a reset must restore them.
function registerStandardFamilies() {
  const standard = (family: string, normal: string, bold: string, oblique: string, boldOblique: string) =>
    Font.register({
      family,
      fonts: [
        { src: normal, fontStyle: "normal", fontWeight: 400 },
        { src: bold, fontStyle: "normal", fontWeight: 700 },
        { src: oblique, fontStyle: "italic", fontWeight: 400 },
        { src: boldOblique, fontStyle: "italic", fontWeight: 700 },
      ],
    });
  standard("Helvetica", "Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique");
  standard("Courier", "Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique");
  standard("Times-Roman", "Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic");
  for (const name of [
    "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique",
    "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique",
    "Times-Bold", "Times-Italic", "Times-BoldItalic",
  ]) {
    Font.register({ family: name, src: name });
  }
}

registerNotoFamilies();

// react-pdf fontkit shaping/subsetting state is process-wide: glyphs from
// earlier documents leak into later PDFs (bigger files, wrong glyphs, and a
// cmap revealing previous users' text). Fonts must therefore be reset to a
// fresh registration before every render, and renders serialized so a reset
// cannot happen mid-document in a concurrent request.
export function resetPdfFonts() {
  Font.clear();
  registerStandardFamilies();
  registerNotoFamilies();
}

let renderQueue: Promise<unknown> = Promise.resolve();

// Font embedding order in the output depends on which async font loads
// finish first, so preload every registered face before rendering; with
// all loads settled, embed order is driven by the document alone.
async function preloadPdfFonts() {
  const descriptors: { fontFamily: string; fontWeight: number; fontStyle: "normal" | "italic" }[] = [];
  for (const family of ["Helvetica", "Courier", "Times-Roman"]) {
    for (const fontWeight of [400, 700]) {
      for (const fontStyle of ["normal", "italic"] as const) {
        descriptors.push({ fontFamily: family, fontWeight, fontStyle });
      }
    }
  }
  for (const family of Object.keys(PDF_FONT_FILES)) {
    for (const fontWeight of [400, 700]) {
      for (const fontStyle of ["normal", "italic"] as const) {
        descriptors.push({ fontFamily: family, fontWeight, fontStyle });
      }
    }
  }
  // Best-effort: a document that never uses a family must not fail because
  // that family's files are missing; rendering will surface the error if a
  // used family cannot load.
  await Promise.allSettled(descriptors.map((descriptor) => Font.load(descriptor)));
}

export function renderPdfToBuffer(document: Parameters<typeof renderToBuffer>[0]): Promise<Buffer> {
  const run = renderQueue.then(async () => {
    resetPdfFonts();
    await preloadPdfFonts();
    return renderToBuffer(document);
  });
  renderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// What the built-in Helvetica prints.
const HELVETICA = String.raw`\t\n\r\x20-\x7E\x80\x82-\x8C\x8E\x91-\x9C\x9E-\xFF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2010\u2011\u2013\u2014\u2018-\u201A\u201C-\u201E\u2020-\u2022\u2026\u202F\u2030\u2039\u203A\u20AC\u2122`;
const DEVANAGARI = String.raw`\u0900-\u097F\uA8E0-\uA8FF`;
// Latin, combining marks, Greek, Cyrillic, punctuation, currency, letterlike symbols, Devanagari, joiners, U+FFFD.
const NOTO = String.raw`\u0100-\u036F\u0370-\u0377\u037A-\u037F\u0384-\u038A\u038C\u038E-\u03A1\u03A3-\u03E1\u03F0-\u052F\u1E00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FC4\u1FC6-\u1FD3\u1FD6-\u1FDB\u1FDD-\u1FEF\u1FF2-\u1FF4\u1FF6-\u1FFE\u2000-\u200A\u2012\u2015-\u2017\u201B\u201F\u2023-\u2025\u2027\u2031-\u2038\u203B-\u205F\u20A0-\u20C0\u2100-\u214F\u2212${DEVANAGARI}\u200C\u200D\uFFFD`;
// CJK punctuation, kana, Han, fullwidth forms.
const SC = String.raw`\u3000-\u303F\u3041-\u3096\u3099-\u30FF\u3400-\u4DB5\u4E00-\u9FEF\uFA0E\uFA0F\uFA11\uFA13\uFA14\uFA1F\uFA21\uFA23\uFA24\uFA27-\uFA29\uFF01-\uFF9F\uFFE0-\uFFE6\uFFE8-\uFFEE`;

export const SUPPORTED = new RegExp(`^[${HELVETICA}${NOTO}${SC}]*$`, "u");
const HELVETICA_ONLY = new RegExp(`^[${HELVETICA}]*$`, "u");
// By range: the danda and a few other marks do not count as Script=Devanagari.
const NEEDS_DEVANAGARI = new RegExp(`[${DEVANAGARI}]`, "u");
const NEEDS_SC = new RegExp(`[${SC}]`, "u");
// Variation selectors, zero-width and direction marks. The soft hyphen is Helvetica's.
const INVISIBLE = /(?!\xAD)\p{Default_Ignorable_Code_Point}/gu;
const INVISIBLE_BUT_JOINERS = /(?![\xAD\u200C\u200D])\p{Default_Ignorable_Code_Point}/gu;

const segmenter = new Intl.Segmenter();
export const graphemes = (value: string) => Array.from(segmenter.segment(value), (part) => part.segment);

// A character no font has would print as a wrong one, so each becomes one U+FFFD.
export function cleanPdfText(value: string): string {
  return graphemes(value.normalize("NFC").replace(/[\u2028\u2029]/g, "\n"))
    .map((grapheme) => {
      // Devanagari needs its joiners to pick half forms.
      const invisible = /\p{Script=Devanagari}/u.test(grapheme) ? INVISIBLE_BUT_JOINERS : INVISIBLE;
      const shown = grapheme.replace(invisible, "");
      return SUPPORTED.test(shown) ? shown : "\uFFFD";
    })
    .join("");
}

export function pdfFontFamily(text: string): string[] {
  if (HELVETICA_ONLY.test(text)) return ["Helvetica"];
  // Helvetica last: switching fonts inside a word can put a stray hyphen at the end of a line.
  // Devanagari first: Noto Sans would take the joiners from it.
  return [
    ...(NEEDS_DEVANAGARI.test(text) ? ["NotoSansDevanagari"] : []),
    "NotoSans",
    ...(NEEDS_SC.test(text) ? ["NotoSansSC"] : []),
    "Helvetica",
  ];
}

// react-pdf's Text and Link for string and number children: cleaned, in the fonts that text needs.
function cleaned({ children, style }: { children?: ReactNode; style?: TextProps["style"] }) {
  const text = cleanPdfText(Children.toArray(children).join(""));
  return { children: text, style: [style ?? [], { fontFamily: pdfFontFamily(text) }].flat() };
}

export function Text(props: TextProps & { children?: ReactNode }) {
  return <PdfText {...props} {...cleaned(props)} />;
}

export function Link(props: LinkProps & { children?: ReactNode }) {
  return <PdfLink {...props} {...cleaned(props)} />;
}
