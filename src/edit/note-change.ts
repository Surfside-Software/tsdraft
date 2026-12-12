// A multileader's note changed in place: its value, its text height and the width it wraps at, and
// where the note and its content base go after, as the leading CAD app places a note it changes.
// `changedEntity` gives the note's new place, and both writers move the content base by the same
// shift.
import { nearestFont } from "../fonts.ts";
import { textFontOf } from "../text-font.ts";
import { isString } from "../guards.ts";
import { layoutParagraph, paragraphInStyle } from "../paragraphs.ts";
import type { DrawingRead, ReadMultileader, ReadTextStyle } from "../read/model.ts";
import type { EntityChanges } from "./model.ts";
import { fileFonts } from "./file-fonts.ts";
import { changedParagraphIn, MOST_STORED_TEXT, paragraphReads, styleOf } from "./text-change.ts";

/** The most characters a note holds: a DWG counts a text's characters in 16 bits, less one. */
export const MOST_NOTE = MOST_STORED_TEXT;

/**
 * The most characters a line of a note holds, between two `\P`: the leading CAD app stops when it
 * opens a file with a line of 5,500, whatever its height, and opens one of 5,400.
 */
export const MOST_NOTE_LINE = 5000;

/** The attachment `underline-all`, which underlines every line with a `\L` at the note's start. */
const UNDERLINE_ALL = 8;

/** The side of its landing a note is on: right or left of it, or above or below it. */
function sideOf(e: ReadMultileader): "right" | "left" | "above" | "below" {
  const east = e.direction[0] >= 0;

  if (e.vertical === true) return east ? "above" : "below";

  return east ? "right" : "left";
}

/** The attachment of the side its landing meets: the note's left side for a note on the right. */
const attachmentOf = (e: ReadMultileader): number =>
  sideOf(e) === "right" ? e.attachments.left : e.attachments.right;

/**
 * Why a multileader's note cannot be changed, or undefined: one whose content is a block, with its
 * attributes or not, or with no note; one with landings on both sides of its note, whose far
 * landing would move with the note's width; and one whose landing, and so its note, is turned.
 */
export function noteProblem(e: ReadMultileader): string | undefined {
  if (e.block !== undefined)
    return "its content is a block, whose attributes and text a note change does not reach";

  if (e.text === "") return "it holds no note";

  if (e.roots.length > 1)
    return "it has landings on both sides of its note, whose far landing tsdraft does not move with the note yet";

  // A note turns with its landing, and both writers refuse a turned one.
  if (e.roots.length === 1 && Math.abs(e.direction[1]) > 1e-9)
    return "its note is turned with its landing, which a change of it is not placed for";

  return undefined;
}

/**
 * A multileader after a change of its note's value, its text height or the width it wraps at, or
 * why it cannot be made. A whole value is taken with its codes and refused where a paragraph's is;
 * one for a note underlined line by line starts with its `\L`, as the leading CAD app holds it. Its
 * note's place moves by what `notePlacement` gives, and its box is fitted to its text.
 */
export function changedNote(
  e: ReadMultileader,
  c: EntityChanges,
  read: DrawingRead,
): ReadMultileader | { problem: string } {
  const problem = noteProblem(e);

  if (problem !== undefined) return { problem: `its note is not changed: ${problem}` };
  let text = e.text;

  if (c.text !== undefined) {
    const made = changedParagraphIn(e.text, c.text, fileFonts(read));

    if (!isString(made)) return made;
    text =
      isString(c.text) && attachmentOf(e) === UNDERLINE_ALL && !made.startsWith("\\L")
        ? `\\L${made}`
        : made;
  }

  if (text === "") return { problem: "a note is not left empty: erase the multileader instead" };

  if (text.length > MOST_NOTE)
    return {
      problem: `its note would hold ${text.length} characters, past the most, ${MOST_NOTE}`,
    };

  const longest = paragraphReads(text)
    .split("\n")
    .reduce((most, line) => Math.max(most, line.length), 0);

  if (longest > MOST_NOTE_LINE)
    return {
      problem: `a line of its note would hold ${longest} characters, past the most, ${MOST_NOTE_LINE}: break it with \\P`,
    };
  const { boxHeight: _, ...rest } = e;

  const after: ReadMultileader = {
    ...rest,
    text,
    textHeight: c.height ?? e.textHeight,
    width: c.width ?? e.width,
  };

  const place = notePlacement(e, after, read);

  if (isString(place)) return after;

  return { ...after, textAt: [e.textAt[0] + place.shift[0], e.textAt[1] + place.shift[1]] };
}

/** What a note's place is worked out from: how wide it is, its box's bottom, and its lines. */
interface NoteSize {
  /** Its widest line's ink. */
  readonly wide: number;
  /** Its box's bottom, below its top. */
  readonly bottom: number;
  /** How far the top of the note is above its landing, by each side attachment, 0 to 8. */
  readonly above: readonly number[];
}

/** How a note lies in its font, or why tsdraft does not know: its font, or a code it estimates. */
export function noteSize(e: ReadMultileader, style: ReadTextStyle | undefined): NoteSize | string {
  const font = nearestFont(style?.family ?? style?.font ?? "");
  const fileFont = textFontOf(style);

  if (style === undefined || (!font.exact && !fileFont))
    return `its note's font, ${JSON.stringify(style?.family ?? style?.font ?? e.textStyle)}, is not one tsdraft measures`;
  const h = e.textHeight;

  const layout = layoutParagraph(
    paragraphInStyle(
      {
        value: e.text,
        height: h,
        ...(e.width > 0 && { width: e.width }),
        at: [0, 0],
        ...(fileFont && { fileFont }),
      },
      { font: font.font, widthFactor: style.widthFactor ?? 1, obliqueAngle: style.oblique ?? 0 },
    ),
  );

  if (layout.approximate || layout.problem !== undefined)
    return "its note holds a code or a character whose size tsdraft estimates";
  const bottom = layout.frame[1];
  let wide = 0;

  for (const line of layout.lines) wide = Math.max(wide, line.end - line.start);
  const lastBaseline = layout.lines.at(-1)?.baseline ?? -h;
  // The height the leading CAD app takes a line to have: its capitals, and how far the last line's
  // letters reach below its baseline.
  const line = h + Math.max(0, lastBaseline - bottom);

  // As `leaderPicture` sets a note by its attachment, in the order of `LEADER_ATTACHMENTS`.
  const above = [
    0,
    line / 2,
    -bottom / 2,
    -bottom - line / 2,
    -bottom,
    -lastBaseline + 0.2 * h,
    1.2 * h,
    line,
    1.2 * h,
  ];

  return { wide, bottom, above };
}

/** How far a changed note's place and its content base move. */
export interface NotePlacement {
  /** The move of the note's place, the point its attachment names. */
  readonly shift: readonly [number, number];
  /** The move of the content base, the context's own point the note is drawn from. */
  readonly baseShift: readonly [number, number];
}

/**
 * How far a note's place and its content base move when its value, height or width changes, as
 * the leading CAD app moves them: by the difference of the two notes' sizes in tsdraft's layout,
 * so what the file stored before is kept where the layout and the app differ. A note on the right
 * keeps its left side and on the left its right side, and moves up or down by its attachment; one
 * above or below keeps its middle and the side its landing meets. A note with no leader lines keeps
 * its place. A string says why the place is not worked out, and the copy keeps the one the file
 * stores.
 */
export function notePlacement(
  before: ReadMultileader,
  after: ReadMultileader,
  read: DrawingRead,
): NotePlacement | string {
  if (
    after.text === before.text &&
    after.textHeight === before.textHeight &&
    after.width === before.width
  )
    return { shift: [0, 0], baseShift: [0, 0] };

  // A note with no leader lines, as a firm's general notes are, has no landing to keep its side
  // at: the read takes its place for its `at`, and the copy keeps both.
  if (before.roots.length === 0) return { shift: [0, 0], baseShift: [0, 0] };
  const side = sideOf(before);
  const HELD = { right: 1, left: 3, above: undefined, below: undefined } as const;
  const held = HELD[side];

  if (held !== undefined && before.textAttachment !== held)
    return `its note on the ${side} is held by its attachment point ${before.textAttachment}, by which tsdraft does not place one yet`;

  if (held === undefined && before.textAttachment !== 1 && before.textAttachment !== 2)
    return `its note ${side} its landing is held by its attachment point ${before.textAttachment}, by which tsdraft does not place one yet`;
  const attachment = attachmentOf(before);

  if (held !== undefined && !(Number.isInteger(attachment) && attachment >= 0 && attachment <= 8))
    return `its landing meets its note at ${attachment}, which tsdraft does not place a note by`;
  const was = noteSize(before, styleOf(read.textStyles, before.textStyle));

  if (isString(was)) return was;
  const now = noteSize(after, styleOf(read.textStyles, after.textStyle));

  if (isString(now)) return now;
  const wider = now.wide - was.wide;
  const lower = now.bottom - was.bottom;

  const moves = (): NotePlacement => {
    switch (side) {
      case "right":
        return { shift: [0, now.above[attachment]! - was.above[attachment]!], baseShift: [0, 0] };
      case "left":
        return {
          shift: [0, now.above[attachment]! - was.above[attachment]!],
          baseShift: [-wider, 0],
        };
      case "above":
        return {
          shift: [before.textAttachment === 1 ? -wider / 2 : 0, -lower],
          baseShift: [0, 0],
        };
      default:
        return {
          shift: [before.textAttachment === 1 ? -wider / 2 : 0, 0],
          baseShift: [0, lower],
        };
    }
  };

  const made = moves();

  return [...made.shift, ...made.baseShift].every(Number.isFinite)
    ? made
    : "its note's place would not be a number";
}
