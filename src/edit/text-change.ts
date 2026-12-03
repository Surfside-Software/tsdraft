// A text changed in place: the value a `TextChange` makes of a single-line text's value or a
// paragraph's, keeping every code it does not replace, and where a justified text starts after its
// value or its height changes. `lintEdit`, `editedRead` and both writers make the same value.
import { nearestFont } from "../fonts.ts";
import { isString } from "../guards.ts";
import { layerKey } from "../layers.ts";
import { layoutText } from "../measure.ts";
import {
  parseParagraphIn,
  PERCENT_CODES,
  stackEnd,
  type FileProperty,
} from "../paragraph-codes.ts";
import type { Point } from "../drawing.ts";
import type { ReadTextPlacement, ReadTextStyle } from "../read/model.ts";
import { namedIn, type FileFonts } from "./file-fonts.ts";
import type { TextChange } from "./model.ts";

/** A piece of a paragraph's value: characters as it reads, or a code that draws none. */
interface Token {
  /** What it reads as: a character, a stack's parts, or empty for a code. */
  readonly text: string;
  readonly start: number;
  readonly end: number;
  /**
   * For a code: a brace, a code that changes the characters after it until its group ends, or a
   * character from U+0000 to U+001F but a tab, or U+007F, the value holds as itself; a line feed
   * is one, though it reads as a line's end.
   */
  readonly code?: "open" | "close" | "lasting" | "control";
}

/** A character from U+0000 to U+001F but a tab, or U+007F, which a paragraph draws as nothing. */
const isControl = (c: string): boolean => (c < " " && c !== "\t") || c === "\u007f";

/** The codes that change the characters after them until their group ends. */
const LASTING = new Set([
  "f",
  "F",
  "H",
  "C",
  "c",
  "Q",
  "W",
  "T",
  "A",
  "p",
  "L",
  "l",
  "O",
  "o",
  "K",
  "k",
]);

/** The codes of these letters end at a `;`. */
const ENDED = new Set(["f", "F", "H", "C", "c", "Q", "W", "T", "A", "p"]);

/**
 * A paragraph's value as it reads, piece by piece: each character with where it is held, `\P`,
 * `\N` and a line feed held as itself each as a line's end, a stack as its parts with its
 * separator, and the codes that draw nothing between.
 */
function tokens(value: string): Token[] {
  const out: Token[] = [];
  const n = value.length;
  let i = 0;

  while (i < n) {
    const c = value[i]!;

    if (c === "{" || c === "}") {
      out.push({ text: "", start: i, end: i + 1, code: c === "{" ? "open" : "close" });
      i++;
      continue;
    }

    // A `%%` code reads as what it draws.
    const drawn =
      c === "%" && value[i + 1] === "%" ? PERCENT_CODES.get(value[i + 2] ?? "") : undefined;

    if (drawn !== undefined) {
      out.push({ text: drawn, start: i, end: i + 3 });
      i += 3;
      continue;
    }

    if (isControl(c)) {
      out.push({ text: c === "\n" ? "\n" : "", start: i, end: i + 1, code: "control" });
      i++;
      continue;
    }

    if (c !== "\\" || i + 1 >= n) {
      out.push({ text: c, start: i, end: i + 1 });
      i++;
      continue;
    }

    const letter = value[i + 1]!;

    if (letter === "P" || letter === "N") {
      out.push({ text: "\n", start: i, end: i + 2 });
      i += 2;
    } else if (letter === "~") {
      out.push({ text: " ", start: i, end: i + 2 });
      i += 2;
    } else if (letter === "\\" || letter === "{" || letter === "}") {
      out.push({ text: letter, start: i, end: i + 2 });
      i += 2;
    } else if (
      (letter === "U" || letter === "u") &&
      value[i + 2] === "+" &&
      /^[0-9A-Fa-f]{4}$/.test(value.slice(i + 3, i + 7))
    ) {
      out.push({
        text: String.fromCharCode(Number.parseInt(value.slice(i + 3, i + 7), 16)),
        start: i,
        end: i + 7,
      });
      i += 7;
    } else if (letter === "S") {
      // A stack reads as its two parts with its separator, and is replaced whole or not at all.
      const end = stackEnd(value, i + 2);
      const stop = end < 0 ? n : end;
      let k = i + 2;
      let text = "";

      // A character from U+0000 to U+001F but a tab, or U+007F, reads as nothing in it, a line feed
      // too, as the layout reads it.
      while (k < stop) {
        const taken = value[k] === "\\" && k + 1 < n ? value[++k]! : value[k]!;
        k++;

        if (!isControl(taken)) text += taken;
      }

      out.push({ text, start: i, end: Math.min(n, k + 1) });
      i = Math.min(n, k + 1);
    } else if (ENDED.has(letter)) {
      const end = value.indexOf(";", i + 2);
      const stop = end < 0 ? n : end + 1;
      out.push({ text: "", start: i, end: stop, code: "lasting" });
      i = stop;
    } else if (LASTING.has(letter)) {
      out.push({ text: "", start: i, end: i + 2, code: "lasting" });
      i += 2;
    } else {
      out.push({ text: "", start: i, end: i + 2 });
      i += 2;
    }
  }

  return out;
}

/** Whether a token of `value` is a column break, `\N`. */
const isColumnBreak = (value: string, t: Token): boolean =>
  t.end === t.start + 2 && value.startsWith("\\N", t.start);

/** Whether a paragraph holds a column break, `\N`. */
export function breaksColumn(value: string): boolean {
  return tokens(value).some((t) => isColumnBreak(value, t));
}

/**
 * How a paragraph reads, codes left out and each `\P` a line's end, as is a line feed the value
 * holds as itself. Any other character from U+0000 to U+001F but a tab, or U+007F, reads as
 * nothing, as the paragraph draws it, and so does one in a stack.
 */
export function paragraphReads(value: string): string {
  return tokens(value)
    .map((t) => t.text)
    .join("");
}

/** Every place `from` is in `text`, up to two. */
function places(text: string, from: string): number[] {
  const out: number[] = [];
  let at = text.indexOf(from);

  while (at >= 0 && out.length < 2) {
    out.push(at);
    at = text.indexOf(from, at + 1);
  }

  return out;
}

/** A replacement as a paragraph holds it: `\`, `{` and `}` escaped, and each line's end `\P`. */
export const paragraphText = (to: string): string =>
  to.replaceAll("\\", "\\\\").replaceAll("{", "\\{").replaceAll("}", "\\}").replaceAll("\n", "\\P");

/**
 * A character from U+0000 to U+001F but a tab, U+007F, or half of a pair of surrogates, which no
 * file's encoding writes.
 */
const UNHELD =
  /[\u0000-\u0008\u000a-\u001f\u007f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** The names of the control characters a value most often holds by mistake. */
const CONTROL_NAMES: ReadonlyMap<number, string> = new Map([
  [0x0a, ", a line feed"],
  [0x0c, ", a form feed"],
  [0x0d, ", a carriage return"],
]);

/** A character by its code point, as U+000A. */
const codePoint = (c: number): string => `U+${c.toString(16).toUpperCase().padStart(4, "0")}`;

/**
 * Why a value a change gives holds a character no text may, `what` it is called, or undefined. A
 * line's end in a paragraph is `\P`, and a form feed is most often a `\f` in a string that does
 * not escape it.
 */
function unheld(value: string, what: string, paragraph: boolean): string | undefined {
  const found = UNHELD.exec(value);

  if (found === null) return undefined;
  const c = found[0].charCodeAt(0);
  const where = paragraph ? "a paragraph's value" : "a single-line text";

  if (c >= 0xd800)
    return `${what} holds half of a pair of surrogates, ${codePoint(c)}, at ${found.index}, which ${where} cannot hold`;

  const hint =
    c === 0x0c
      ? ": a string that does not escape \\f gives one, so write \\\\f where a font code was meant"
      : paragraph && (c === 0x0a || c === 0x0d)
        ? ": write \\P for a line's end"
        : "";

  return `${what} holds the control character ${codePoint(c)}${CONTROL_NAMES.get(c) ?? ""}, at ${found.index}, which ${where} cannot hold${hint}`;
}

/** Why a replacement may not take the stored characters from `start` to `end`, or undefined. */
function removedProblem(value: string, start: number, end: number): string | undefined {
  for (let k = start; k < end; k++)
    if (isControl(value[k]!))
      return `the replaced part holds the control character ${codePoint(value.charCodeAt(k))}${CONTROL_NAMES.get(value.charCodeAt(k)) ?? ""}, which the text holds as itself and an edit keeps: replace the characters on each side of it`;

  return splitsPair(value, start) || splitsPair(value, end)
    ? "the replacement would split a pair of surrogates"
    : undefined;
}

/** Whether a cut of `value` at `at` falls between the two halves of a pair of surrogates. */
const splitsPair = (value: string, at: number): boolean => {
  const before = value.charCodeAt(at - 1);
  const after = value.charCodeAt(at);

  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
};

/**
 * The value a change makes of a single-line text's value, `%%` codes as written, or why it cannot:
 * `from` is found once and only once.
 */
export function changedLine(value: string, change: TextChange): string | { problem: string } {
  const wrong = isString(change)
    ? unheld(change, "the new value", false)
    : unheld(change.replace[1], "the replacement", false);

  if (wrong !== undefined) return { problem: wrong };

  if (isString(change)) return change;
  const [from, to] = change.replace;
  const found = places(value, from);

  if (found.length !== 1)
    return {
      problem: `${JSON.stringify(from.slice(0, 64))} is found ${found.length === 0 ? "nowhere" : "more than once"} in ${JSON.stringify(value.slice(0, 64))}: a replacement is made in one place`,
    };

  const [start, end] = [found[0]!, found[0]! + from.length];

  // The value keeps what it holds outside the replaced part.
  const problem = removedProblem(value, start, end);

  return problem === undefined ? value.slice(0, start) + to + value.slice(end) : { problem };
}

/**
 * The longest `\p` code, what stands between `\p` and its `;`, that a whole value may keep because
 * the text holds it: a longer one is refused as a new text's is.
 */
export const LONGEST_KEPT_PROPERTY = 256;

/**
 * The `\p` codes a paragraph's value holds that tsdraft does not lay out, as a whole value of an
 * edit may keep them: each as written, in the paragraph of the same number, and none longer than
 * `LONGEST_KEPT_PROPERTY`, so the codes are compared in time in proportion to the value.
 */
export function heldProperties(value: string): FileProperty {
  const held = new Map<string, Set<number>>();

  parseParagraphIn(value, undefined, (code, paragraph) => {
    if (code.length > LONGEST_KEPT_PROPERTY) return true;
    let at = held.get(code);

    if (at === undefined) held.set(code, (at = new Set()));
    at.add(paragraph);

    return true;
  });

  return (code, paragraph) => {
    if (code.length > LONGEST_KEPT_PROPERTY)
      return `A whole value keeps such a code only where the text holds it, and none longer than ${LONGEST_KEPT_PROPERTY} characters`;

    const at = held.get(code);

    if (at?.has(paragraph) === true) return true;

    return at === undefined
      ? "A whole value keeps such a code only where the text holds it, in the same paragraph"
      : `The text holds ${JSON.stringify(`\\p${code.slice(0, 64)};`)} in another paragraph: a whole value keeps such a code only in the same paragraph`;
  };
}

/**
 * The value a change makes of a paragraph's value, or why it cannot. A whole value is taken with
 * its codes, and refused where `parseParagraph` does not lay it out, but for a `\p` code the text
 * holds in the same paragraph. A replacement finds `from` in
 * the characters as the paragraph reads, once and only once; `to` takes the format in force at the
 * first character it replaces. A code that opens and closes inside the replaced part goes with it,
 * and one that would change the characters after it is refused, as is a stored character from
 * U+0000 to U+001F but a tab, or U+007F, and a column break, `\N`.
 */
export function changedParagraph(value: string, change: TextChange): string | { problem: string } {
  return changedParagraphIn(value, change);
}

/**
 * `changedParagraph` in an edit of a file, whose whole value may keep a font code of `fonts`, the
 * codes the file holds, as written.
 */
export function changedParagraphIn(
  value: string,
  change: TextChange,
  fonts?: FileFonts,
): string | { problem: string } {
  if (isString(change)) {
    const wrong = unheld(change, "the new value", true);

    if (wrong !== undefined) return { problem: wrong };

    const problem = parseParagraphIn(
      change,
      fonts && namedIn(fonts),
      heldProperties(value),
    ).problem;

    return problem === undefined ? change : { problem: `the new value: ${problem}` };
  }

  const [from, to] = change.replace;
  // The replacement as it will be written, so a line's end it holds is `\P`.
  const written = paragraphText(to);
  const wrong = unheld(written, "the replacement as written", true);

  if (wrong !== undefined) return { problem: wrong };
  const list = tokens(value);
  const reads = list.map((t) => t.text).join("");
  const found = places(reads, from);

  if (found.length !== 1)
    return {
      problem: `${JSON.stringify(from.slice(0, 64))} is found ${found.length === 0 ? "nowhere" : "more than once"} in the paragraph as it reads: a replacement is made in one place`,
    };
  const first = found[0]!;
  const last = first + from.length;
  // The tokens the replaced characters are in, by where each one's text starts.
  let at = 0;
  let a = -1;
  let b = -1;

  for (let k = 0; k < list.length; k++) {
    const t = list[k]!;

    if (t.text === "") continue;
    const end = at + t.text.length;

    if (a < 0 && end > first) {
      if (at !== first)
        return {
          problem: "the replacement starts inside a stacked fraction: replace the stack whole",
        };
      a = k;
    }

    if (a >= 0 && end >= last) {
      if (end !== last)
        return {
          problem: "the replacement ends inside a stacked fraction: replace the stack whole",
        };
      b = k;
      break;
    }

    at = end;
  }

  // The codes between: a brace opened inside closes inside, and a lasting code is inside a group.
  let depth = 0;

  for (let k = a; k <= b; k++) {
    const code = list[k]!.code;

    if (isColumnBreak(value, list[k]!))
      return {
        problem:
          "the replaced part holds a column break, \\N, which a replacement would remove: replace the characters on each side of it",
      };

    if (code === "open") depth++;
    else if (code === "close") {
      if (depth === 0)
        return { problem: "the replacement takes a } that closes a group opened before it" };
      depth--;
    } else if (code === "lasting" && depth === 0)
      return {
        problem: `the replaced part holds the code ${JSON.stringify(value.slice(list[k]!.start, Math.min(list[k]!.end, list[k]!.start + 16)))}, which changes the characters after it`,
      };
  }

  // The braces right after it that close the groups it opened go with it.
  let close = b;

  while (depth > 0 && list[close + 1]?.text === "" && list[close + 1]?.code === "close") {
    close++;
    depth--;
  }

  if (depth !== 0) return { problem: "the replacement takes a { whose group goes on after it" };
  const start = list[a]!.start;
  const end = list[close]!.end;

  // What it removes is checked as stored, codes and stacks included.
  const problem = removedProblem(value, start, end);

  if (problem !== undefined) return { problem };
  const made = value.slice(0, start) + written + value.slice(end);

  // A `%%` code the replacement holds, or makes where it joins the rest, reads as what it draws.
  return paragraphReads(made) === reads.slice(0, first) + to + reads.slice(last)
    ? made
    : { problem: "the paragraph would not read as the replacement: it would make a %% code" };
}

/** A text's placement as a change leaves it: its first point, its height and its width factor. */
export interface Placed {
  readonly stored: Point;
  readonly height: number;
  readonly widthFactor: number;
}

/** The text style of a read by its name, as the leading CAD app compares names. */
export function styleOf(styles: readonly ReadTextStyle[], name: string): ReadTextStyle | undefined {
  const key = layerKey(name);

  return styles.find((s) => layerKey(s.name) === key);
}

/**
 * Where a single-line text starts after its value or its height changes, with the height of an
 * aligned one and the width factor of a fitted one, worked out from the widths of the font of
 * `FONTS` its style names, or undefined where tsdraft does not work it out: `placingText` without
 * the reason. A text on the left of its baseline keeps its point.
 */
export function placedText(
  text: ReadTextPlacement,
  value: string,
  height: number,
  styles: readonly ReadTextStyle[],
): Placed | undefined {
  const placed = placingText(text, value, height, styles);

  return "problem" in placed ? undefined : placed;
}

/**
 * Where a single-line text starts after its value or its height changes, with the height of an
 * aligned one and the width factor of a fitted one, or why tsdraft does not work it out: from the
 * widths of the font of `FONTS` its style names, by its family or else its file, as `layoutText`
 * lays it out. A style whose font is not one of `FONTS` gives none.
 */
export function placingText(
  text: ReadTextPlacement,
  value: string,
  height: number,
  styles: readonly ReadTextStyle[],
): Placed | { readonly problem: string } {
  const widthFactor = text.widthFactor ?? 1;
  const { align = "left", valign = "baseline" } = text;

  if (align === "left" && valign === "baseline")
    return { stored: text.stored, height, widthFactor };

  if (text.backward === true || text.upsideDown === true)
    return {
      problem: `it is drawn ${text.backward === true ? "backward" : "upside down"}, which places its start by a rule tsdraft does not hold`,
    };

  if (text.alignAt === undefined) return { problem: "the read holds no alignment point for it" };
  const style = styleOf(styles, text.style);

  if (style === undefined)
    return { problem: "the file holds no such style, so tsdraft does not know its font" };
  const named = style.family ?? style.font ?? "";
  const font = nearestFont(named);

  if (!font.exact) return { problem: `tsdraft does not measure the font ${JSON.stringify(named)}` };
  const uncovered = `its value holds "%%" or a character the widths of ${font.font} do not cover`;
  const turn = (text.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];

  if (align === "aligned" || align === "fit") {
    // Between its first point, which it keeps, and its alignment point.
    const unit = layoutText({
      value,
      height: 1,
      font: font.font,
      widthFactor: 1,
      align: "left",
      valign: "baseline",
    });

    if (unit.approximate) return { problem: uncovered };
    const length = Math.hypot(text.alignAt[0] - text.stored[0], text.alignAt[1] - text.stored[1]);

    const made =
      align === "aligned"
        ? { stored: text.stored, height: length / (unit.advance * widthFactor), widthFactor }
        : { stored: text.stored, height, widthFactor: length / (unit.advance * height) };

    // A text whose two points are one, or of no height or width, has no size to take.
    return made.height > 0 &&
      Number.isFinite(made.height) &&
      made.widthFactor > 0 &&
      Number.isFinite(made.widthFactor)
      ? made
      : { problem: "its two points or its value give it no size" };
  }

  // Middle, in an SHX font, is centered both ways as middle-center is; a TrueType font's sits by its ink.
  if (align === "middle" && !font.font.endsWith(".shx"))
    return {
      problem: `it is justified Middle in the TrueType font ${font.font}, which centers it on its ink, whose extent tsdraft does not measure`,
    };
  const laid = align === "middle" ? "center" : align;
  const middle = align === "middle" ? "middle" : valign;

  const layout = layoutText({
    value,
    height,
    font: font.font,
    widthFactor,
    align: laid,
    valign: middle,
  });

  if (layout.approximate)
    return {
      problem:
        laid !== "left" && /^[ \u00a0]|[ \u00a0]$/.test(value)
          ? "its value starts or ends with a space, which tsdraft does not place a centered or right-justified text by"
          : uncovered,
    };
  const [along, up] = [layout.end - layout.advance, layout.baseline];

  const stored: Point = [
    text.alignAt[0] + along * cos - up * sin,
    text.alignAt[1] + along * sin + up * cos,
  ];

  return Number.isFinite(stored[0]) && Number.isFinite(stored[1])
    ? { stored, height, widthFactor }
    : { problem: "its start would not be a finite point" };
}

/** What a DWG stores of a text that a change of its value works out again, and how a message names it. */
const HELD = {
  aligned: ["an aligned text whose height", "the height"],
  fit: ["a fitted text whose width factor", "the width factor"],
  start: ["a justified text whose start", "the start"],
} as const;

/** A single-line text or attribute as a change finds it: its placement and its value. */
export type LineText = ReadTextPlacement & { readonly value: string };

/**
 * Why a DWG cannot take a change of a single-line text's or an attribute's value or height, or
 * undefined when it can: a DWG stores where a justified text starts, which the leading CAD app
 * draws it from, and the height of an aligned text and the width factor of a fitted one, so the
 * copy writes them only where `placingText` works them out from the widths of the font of `FONTS`
 * the style names. Undefined where neither the value nor the height changes. `what` names the text
 * in the message, and `attribute` says it is an insert's attribute, which an edit erases only with
 * it.
 */
export function storedStartProblem(
  what: string,
  attribute: boolean,
  before: LineText,
  after: { readonly value: string; readonly height: number },
  styles: readonly ReadTextStyle[],
): string | undefined {
  if (after.value === before.value && after.height === before.height) return undefined;
  const placed = placingText(before, after.value, after.height, styles);

  if (!("problem" in placed)) return undefined;

  const [whose, stores] =
    HELD[before.align === "aligned" || before.align === "fit" ? before.align : "start"];

  const style = styleOf(styles, before.style);

  const named =
    style === undefined
      ? `the style ${JSON.stringify(before.style)}`
      : `the style ${JSON.stringify(style.name)}, in the font ${JSON.stringify(style.family ?? style.font ?? "")}`;

  const change = [
    after.value !== before.value && "value",
    after.height !== before.height && "height",
  ]
    .filter(Boolean)
    .join(" and ");

  const instead = attribute
    ? "An edit cannot change this attribute so in a DWG: it erases an attribute only with its insert"
    : "To change it, erase it and add a text justified left in its place, which the app draws from the point the edit gives";

  return `${what}, in ${named}, is ${whose} tsdraft does not work out for its new ${change}: ${placed.problem}. A DWG stores ${stores}, which the leading CAD app draws the text by. ${instead}`;
}

/**
 * The most characters a DWG holds in one text, as it stores them: it counts them in 16 bits, and
 * the leading CAD app refuses a file with a text of 65,535.
 */
export const MOST_STORED_TEXT = 0xfffe;

/** A backslash that starts a multibyte escape, `\\M+` and a digit and four hexadecimal digits. */
const MULTIBYTE_START = /\\(?=[Mm]\+[1-5][0-9A-Fa-f]{4})/g;

/**
 * How many characters a DWG stores a text's value in: a backslash that starts a multibyte escape
 * is stored as an escape of its own, 8 characters, so the leading CAD app does not decode it.
 */
export function storedLength(value: string): number {
  return value.length + 7 * (value.match(MULTIBYTE_START)?.length ?? 0);
}
