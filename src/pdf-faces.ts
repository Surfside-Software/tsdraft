// The faces of a PDF, shared with the command's report of the fonts it can embed.
import { FONTS, fontInfo, type Font } from "./fonts.ts";
import { isString } from "./guards.ts";
import { readTrueType, type TrueType } from "./truetype.ts";

/** One of the three faces every PDF reader has without a file, as a font of the page. */
export interface Face {
  readonly name:
    | "Helvetica"
    | "Times-Roman"
    | "Courier"
    | "Helvetica-Bold"
    | "Times-Bold"
    | "Courier-Bold";
  /** The font whose metrics it is given. */
  readonly widthsOf: Font;
  /** True for the font's bold face, whose own advances it is given. */
  readonly bold?: boolean;
  /** The height of a capital as a share of the size, as the font it has the widths of has it. */
  readonly capHeight: number;
  /** The height of the face's own capitals, which sets the size of a text in another font. */
  readonly ownCapHeight: number;
  readonly flags: number;
  readonly box: string;
  readonly ascent: number;
  readonly descent: number;
  readonly stem: number;
}

const FACES = {
  sans: {
    name: "Helvetica",
    widthsOf: "Arial",
    capHeight: FONTS.Arial.capHeight,
    ownCapHeight: 0.718,
    flags: 32,
    box: "-166 -225 1000 931",
    ascent: 718,
    descent: -207,
    stem: 88,
  },
  serif: {
    name: "Times-Roman",
    widthsOf: "Times New Roman",
    capHeight: FONTS["Times New Roman"].capHeight,
    ownCapHeight: 0.662,
    flags: 34,
    box: "-168 -218 1000 898",
    ascent: 683,
    descent: -217,
    stem: 84,
  },
  mono: {
    name: "Courier",
    widthsOf: "Courier New",
    capHeight: FONTS["Courier New"].capHeight,
    ownCapHeight: 0.571,
    flags: 33,
    box: "-23 -250 715 805",
    ascent: 629,
    descent: -157,
    stem: 51,
  },
  sansBold: {
    bold: true,
    name: "Helvetica-Bold",
    widthsOf: "Arial",
    capHeight: FONTS.Arial.capHeight,
    ownCapHeight: 0.718,
    flags: 262176,
    box: "-170 -228 1003 962",
    ascent: 718,
    descent: -207,
    stem: 140,
  },
  serifBold: {
    bold: true,
    name: "Times-Bold",
    widthsOf: "Times New Roman",
    capHeight: FONTS["Times New Roman"].bold.capHeight,
    ownCapHeight: 0.676,
    flags: 262178,
    box: "-168 -218 1000 935",
    ascent: 683,
    descent: -217,
    stem: 139,
  },
  monoBold: {
    bold: true,
    name: "Courier-Bold",
    widthsOf: "Courier New",
    capHeight: FONTS["Courier New"].bold.capHeight,
    ownCapHeight: 0.562,
    flags: 262177,
    box: "-113 -250 749 801",
    ascent: 629,
    descent: -157,
    stem: 106,
  },
} as const satisfies Record<string, Face>;

/**
 * The face a text in each font of `FONTS` is set in: the one with the same advances for Arial,
 * Times New Roman and Courier New, and the one of the font's generic family for any other.
 */
const FACE_OF_FONT: ReadonlyMap<string, Face> = new Map(
  Object.entries(FONTS).map(([font, info]) => {
    const generic = info.family.split(",").at(-1)!.trim();

    const face =
      font === "Arial"
        ? FACES.sans
        : font === "Times New Roman"
          ? FACES.serif
          : font === "Courier New"
            ? FACES.mono
            : generic === "serif"
              ? FACES.serif
              : generic === "monospace"
                ? FACES.mono
                : FACES.sans;

    return [font, face];
  }),
);

/** The bold face of each standard face. */
const BOLD_OF: ReadonlyMap<Face, Face> = new Map<Face, Face>([
  [FACES.sans, FACES.sansBold],
  [FACES.serif, FACES.serifBold],
  [FACES.mono, FACES.monoBold],
]);

/** The key in `fonts` of the bold face of a font: its name and ` Bold`, such as `Arial Bold`. */
export function boldFontKey(font: string): string {
  return `${font} Bold`;
}

/**
 * The face a PDF of tsdraft's sets a text in, for the font its style names, or its bold face for a
 * run of a paragraph a code sets in bold. With `file`, the
 * TrueType file given for the font in `fonts`, it is the PostScript name of the file's font,
 * which the PDF embeds, when the font is a TrueType font of `FONTS` and the file one the PDF can
 * embed. Otherwise it is `Helvetica`, `Times-Roman` or `Courier`, which no PDF embeds: Arial,
 * Times New Roman and Courier New are set in the face with their widths, and every other font in
 * the face of its kind, stretched to the length the text plots. A font that is not one of
 * `FONTS` is set in Courier, as the picture draws it in the font of `Standard`.
 */
export function pdfFace(font: string, file?: Uint8Array, bold = false): string {
  const read = file === undefined ? undefined : embeddable(font, file);

  return read === undefined ? standIn(font, bold).name : read.name;
}

/** The standard face a font is set in when it is not embedded, in bold or not. */
export function standIn(font: string | undefined, bold = false): Face {
  const face =
    (isString(font) && Object.hasOwn(FONTS, font) ? FACE_OF_FONT.get(font) : undefined) ??
    FACES.mono;

  return bold ? BOLD_OF.get(face)! : face;
}

/** A font the PDF can embed for a built-in typeface or a supplied regular face. */
export function embeddable(font: string, file: Uint8Array): TrueType | undefined {
  // A caller in plain JavaScript may give a file that is no bytes.
  if (!isString(font) || font.length > 127 || !(file instanceof Uint8Array)) return undefined;
  const info = fontInfo(font);

  if (info && info.capHeight === undefined) return undefined;
  const read = readTrueType(file);

  if (isString(read) || (!info && (read.family !== font || !read.regular))) return undefined;

  return read;
}
