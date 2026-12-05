// The font codes a firm's file holds, which an edit's whole value may keep though `FONTS` does not
// hold their fonts. The rule is verbatim: a code is kept only as the file writes it, its letter,
// its name and its options alike. A text style's font authorizes nothing. No case is folded, and no
// folder, extension or other name is dropped or mapped.
import { LONGEST_FONT_CODE, parseParagraphIn, type FileFont } from "../paragraph-codes.ts";
import type { DrawingRead, ReadEntity } from "../read/model.ts";
import { Strings } from "../shape.ts";

/** The longest font name the scan keeps. */
const LONGEST_NAME = 255;

/**
 * The most characters of the read's long texts read for their font codes. A read that holds more,
 * which no drawing a firm keeps does, has the codes past there left out, and a refusal says so.
 */
export const MOST_READ = 64 * 1024 * 1024;

/** The font codes a file holds. */
export interface FileFonts {
  /** Each code by its letter and what stands between the letter and its `;`, as written. */
  readonly codes: ReadonlySet<string>;
  /** The first code held for each letter and name, by the letter and the name. */
  readonly names: ReadonlyMap<string, string>;
  /**
   * The first text style that names each font, by its family or font file as stored. It only tells
   * a refusal that a text in that style needs no font code.
   */
  readonly styles: ReadonlyMap<string, string>;
  /** True when the scan stopped at `MOST_READ` before it read every text. */
  readonly stopped: boolean;
}

/** The name of a font code, what stands before its first `|`. */
const nameOf = (code: string): string => code.split("|", 1)[0]!;

/** Whether a code may name a font, by the codes its file holds, or why it may not. */
export function namedIn(fonts: FileFonts): FileFont {
  return (letter, code) => {
    const name = nameOf(code);

    if (name === "") return "A font code with no name is never one the file names";

    if (name.length > LONGEST_NAME)
      return `A font code the file already holds may be kept as it is written, but the scan keeps names of ${LONGEST_NAME} characters at most, and this one has ${name.length}`;

    if (code.length > LONGEST_FONT_CODE)
      return `A font code the file already holds may be kept as it is written, but the scan keeps codes of ${LONGEST_FONT_CODE} characters at most, and this one has ${code.length}`;

    if (fonts.codes.has(letter + code)) return true;
    const other = letter === "f" ? "F" : "f";
    const near: string[] = [];
    const held = fonts.names.get(letter + name);

    if (held !== undefined)
      near.push(` It holds this name as \\${letter}${held}; with other options.`);

    if (fonts.names.has(other + name))
      near.push(` It holds this name under \\${other}, not \\${letter}.`);

    const style = fonts.styles.get(name);

    if (style !== undefined)
      near.push(
        ` The text style ${style} sets this font: a text in that style needs no font code.`,
      );

    if (fonts.stopped)
      near.push(
        ` The scan of the file's text stopped at its limit of ${MOST_READ} characters before it read every text.`,
      );

    return `A font code the file already holds may be kept as it is written, its letter, name and options alike, and the file does not hold \\${letter}${code}; as written.${near.join("")}`;
  };
}

const named = new WeakMap<DrawingRead, FileFonts>();

/**
 * The font codes the file holds, read once for each read: those the paragraph parser finds in the
 * texts the read keeps, in model space, the layouts and the blocks. A code whose name passes `LONGEST_NAME` characters, or which passes
 * `LONGEST_FONT_CODE`, is left out. A value of 256 characters or more that many places share is
 * read once, and such values only up to `MOST_READ` characters in all, checked before the value is
 * looked up, so a scan past it compares no more strings.
 */
export function fileFonts(read: DrawingRead): FileFonts {
  const kept = named.get(read);

  if (kept !== undefined) return kept;
  const codes = new Set<string>();
  const names = new Map<string, string>();
  const styles = new Map<string, string>();
  let stopped = false;

  for (const style of read.textStyles) {
    if (style.glyphFile) continue;

    for (const font of [style.family, style.font])
      if (font && !styles.has(font)) styles.set(font, style.name);
  }

  const seen = new Strings<true>();
  let left = MOST_READ;

  const record: FileFont = (letter, code) => {
    const name = nameOf(code);

    if (name !== "" && name.length <= LONGEST_NAME && code.length <= LONGEST_FONT_CODE) {
      codes.add(letter + code);

      if (!names.has(letter + name)) names.set(letter + name, code);
    }

    return true;
  };

  const add = (value: string | undefined): void => {
    if (value === undefined) return;

    // Long values only up to the most, and one many places share read once. A short value is
    // read wherever it stands, as it costs no more than the entity that holds it.
    if (value.length >= 256) {
      if (stopped || left < value.length) {
        stopped = true;

        return;
      }

      if (seen.get(value)) return;
      seen.set(value, true);
      left -= value.length;
    }

    if (/\\[fF]/.test(value)) parseParagraphIn(value, record);
  };

  const texts = (entities: readonly ReadEntity[] | undefined): void => {
    for (const e of entities ?? []) {
      switch (e.kind) {
        case "mtext":
          add(e.value);
          break;
        case "multileader":
          add(e.text);
          break;
        case "table":
          for (const cell of e.cells) add(cell.text);
          break;
        case "insert":
          for (const a of e.attributes ?? []) if (a.paragraph !== undefined) add(a.value);
          break;
        case "dimension":
        case "radial-dimension":
        case "angular-dimension":
        case "ordinate-dimension":
        case "arc-length-dimension":
          add(e.text);
          break;
        default:
      }
    }
  };

  texts(read.model.entities);

  for (const layout of read.layouts) texts(layout.entities);

  for (const block of read.blocks) {
    texts(block.entities);

    for (const d of block.attributeDefinitions) if (d.paragraph !== undefined) add(d.default);
  }

  const out: FileFonts = { codes, names, styles, stopped };
  named.set(read, out);

  return out;
}
