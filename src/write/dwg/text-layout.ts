// Where a justified text starts. The leading CAD app draws a text of a DWG from the first point the
// file stores, and does not work that point out again from the alignment point, as it does when it
// reads a DXF. So toDWG works it out, from the widths the leading CAD app gives the characters of
// each font, which the core holds and its measureText lays a text out from.
import { FONT_METRICS, FONT_METRICS_RANGES, type FontMetrics } from "../../font-metrics.ts";
import { measureText, textStartOffset } from "../../measure.ts";
import { textFontOf } from "../../text-font.ts";
import type { Text, TextStyle } from "../../drawing.ts";

/** What places a text along and across its line: a text's, an attribute's or a definition's. */
export type Justified = Pick<Text, "value" | "align" | "valign">;

/** The font of the `Standard` style, which every drawing has. */
const STANDARD_FONT = "txt.shx";

/** Where a character's numbers are in a font's tables, or undefined when the tables lack it. */
function tableIndex(code: number): number | undefined {
  let before = 0;

  for (const [first, last] of FONT_METRICS_RANGES) {
    if (code >= first && code <= last) return before + code - first;
    before += last - first + 1;
  }

  return undefined;
}

/**
 * Where a text of height 1 and width factor 1 starts and ends to draw, from its first point. It
 * ends after the advances of its characters and what the last one adds or takes off, and starts
 * where its first character does: the leading CAD app measures an SHX text to the end of its last
 * stroke, and a TrueType text over its advances and whatever is drawn outside them. Undefined when
 * the text has a character the font's tables lack.
 */
export function textSpan(
  value: string,
  metrics: FontMetrics,
): [start: number, end: number] | undefined {
  let width = 0;
  let tail = 0;
  let head = 0;

  for (let i = 0; i < value.length; i++) {
    const index = tableIndex(value.charCodeAt(i));

    if (index === undefined) return undefined;

    if (i === 0) head = metrics.heads[index]!;
    width += metrics.advances[index]!;
    tail = metrics.tails[index]!;
  }

  return [head, width + tail];
}

/** True for a text that is not left on its baseline, so that its first point has to be worked out. */
export function isJustified(text: Justified): boolean {
  return (
    (text.align !== undefined && text.align !== "left") ||
    (text.valign !== undefined && text.valign !== "baseline")
  );
}

const isSpace = (character: string | undefined): boolean =>
  character === " " || character === "\u00a0";

/**
 * Why toDWG cannot work out where a justified text starts, or undefined when it can. A text moved
 * only up or down its line needs its font's numbers and no width. A centered or right-justified
 * text needs the width of each character, cannot hold `%%`, which the leading CAD app draws as a
 * control code, and cannot start or end with a space: the leading CAD app centers an SHX text that
 * starts with a space where this layout does not.
 */
export function layoutProblem(text: Justified, style: TextStyle | undefined): string | undefined {
  if (!isJustified(text)) return undefined;
  const font = style?.font ?? STANDARD_FONT;
  const fileFont = textFontOf(style);

  if (fileFont)
    return textStartOffset({ ...text, fileFont, height: 1 })
      ? undefined
      : `The supplied face of ${fileFont.family} cannot place this text`;
  const metrics = FONT_METRICS[font];

  if (metrics === undefined) {
    return `toDWG has no widths for the font ${JSON.stringify(font)}, so it cannot place justified text. Choose another font from FONTS for this text style, or set align to "left" and valign to "baseline".`;
  }

  if (text.align !== "center" && text.align !== "right" && text.align !== "middle")
    return undefined;

  const why =
    "The leading CAD app draws a DWG's text from where the file says it starts, and toDWG works that out from the widths of these characters only";

  if (text.value.includes("%%") || textSpan(text.value, metrics) === undefined) {
    return `a centered or right-justified text can hold only the characters U+0020 to U+007E and U+00A0 to U+00FF in a DWG, and not "%%". ${why}`;
  }

  if (isSpace(text.value[0]) || isSpace(text.value.at(-1))) {
    return "a centered or right-justified text cannot start or end with a space in a DWG. The leading CAD app does not count such a space the way it counts the characters between, and toDWG has no rule for it";
  }

  if (
    text.align === "middle" &&
    measureText({ value: text.value, align: "middle", height: 1, font }).approximate
  )
    return `Middle justification needs the ink height of the text in ${font}. Use align "center" and valign "middle" to place it by capital height.`;

  return undefined;
}

/** How far a text's point lies above where it starts, by its vertical alignment. */
function rise(valign: string | undefined, height: number, below: number): number {
  switch (valign) {
    case "top":
      return -height;
    case "middle":
      return -height / 2;
    case "bottom":
      return below * height;
    default:
      return 0;
  }
}

/**
 * How far a justified text's first point is from its alignment point, along the text and up
 * it, before the text is turned. `height` and `widthFactor` are the numbers the file holds.
 * Throws for a text `layoutProblem` refuses.
 */
export function startOffset(
  text: Justified,
  style: TextStyle | undefined,
  height: number,
  widthFactor: number,
): [along: number, up: number] {
  const problem = layoutProblem(text, style);

  if (problem !== undefined) throw new RangeError(problem);
  const fileFont = textFontOf(style);

  if (fileFont) return textStartOffset({ ...text, fileFont, height, widthFactor })!;
  const metrics = FONT_METRICS[style?.font ?? STANDARD_FONT]!;
  let along = 0;

  if (text.align === "center" || text.align === "right" || text.align === "middle") {
    // A centered text has its point half way between where it starts and ends to draw.
    const [start, end] = textSpan(text.value, metrics)!;
    along = -(text.align === "right" ? end : (start + end) / 2) * height * widthFactor;
  }

  const up =
    text.align === "middle"
      ? measureText({
          value: text.value,
          align: "middle",
          font: style?.font ?? STANDARD_FONT,
          height,
        }).corners[0][1]
      : rise(text.valign, height, metrics.below);

  return [along, up];
}
