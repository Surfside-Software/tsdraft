// What a title block's fields show for the sheet that draws it: the host's file name and the
// layout drawn, worked out as CAD programs plot them, for the few codes whose plot is known. Every
// other field draws the value the file saved.
import { parseParagraphIn } from "../paragraph-codes.ts";
import { isNumber, isPlainRecord, isString } from "../guards.ts";
import type { ReadFieldText, ReadMtext } from "./model.ts";

/** The most fields one text is made of. */
export const FIELD_PARTS = 64;

/** The longest template, field code or saved value a text of fields keeps. */
export const FIELD_STRING = 4096;

/**
 * All the characters of fields' saved values one read holds, and of the texts of fields it gives,
 * each charged for each `MTEXT` it is given to. A code is held within `FIELD_STRING` and not
 * charged, so the census is the same whatever this holds.
 */
export const FIELD_CHARS = 4_000_000;

/** What a reader finds of the text of an `MTEXT`'s fields, and the work it took. */
export interface FieldTextFound {
  /** None where it shows none, `"not kept"` where the reader cannot keep it. */
  readonly text: ReadFieldText | "not kept" | undefined;
  readonly work: number;
  /** True where `FIELD_CHARS` ran out first. */
  readonly spent?: boolean;
}

/** Gives an `MTEXT` the reader made the text of its fields, before the read is given out. */
export function setFieldText(e: ReadMtext, text: ReadFieldText | "not kept"): void {
  // SAFETY: the reader made the entity, and finishes it here before the read is given out.
  (e as { fieldText?: ReadFieldText | "not kept" }).fieldText = text;
}

/** The longest file or layout name a field shows. */
export const FIELD_NAME = 255;

/** How many times longer a name is as paragraph text, at most: `%` is written `\U+0025`. */
const ESCAPED = 7;

/**
 * All the work one picture does on fields, in characters: the checks of each text and what it
 * builds, for the host and all its xrefs together.
 */
export const FIELD_DRAWN = 4_000_000;

/** The note of a field drawn as saved, for a reason that holds on every layout. */
export const FIELD_SAVED = "a field drawn as saved";

/** The note of a field drawn as saved because the picture's work on fields ran out. */
export const FIELD_SPENT = "a field drawn as saved past the picture's limit";

/** What a field's code shows, where it is worked out. */
type PartKind = "file" | "capitals" | "layout" | "date";

/** The placeholder of the n-th field in a template. */
const PLACEHOLDER = /%<\\_FldIdx (\d{1,2})>%/g;

/**
 * What a field shows, from its code and its evaluation options: the host's file name, in
 * capitals, the layout's name, or a date that plots as saved. Undefined for any other.
 */
export function partKind(code: string, evaluation: number): PartKind | undefined {
  const c = code.trim();

  if (evaluation === 32) return /^\\AcVar\s+Date\b/i.test(c) ? "date" : undefined;

  if (evaluation !== 63) return undefined;

  const file = /^\\AcVar\s+Filename\s+\\f\s+"(%tc1)?%fn2"$/i.exec(c);

  if (file) return file[1] === undefined ? "file" : "capitals";

  if (
    /^\\AcVar\s+ctab$/i.test(c) ||
    /^\\AcDiesel\s+\$\(\s*getvar\s*,\s*ctab\s*\)$/i.test(c) ||
    /^\\AcDiesel\s+\$\(\s*substr\s*,\s*\$\(\s*getvar\s*,\s*ctab\s*\)\s*,\s*1\s*\)$/i.test(c)
  )
    return "layout";

  return undefined;
}

/** A name as literal paragraph text: `\`, `{` and `}` escaped, and each `%` as `\U+0025`. */
export function literal(name: string): string {
  return name.replace(/[\\{}%]/g, (c) => (c === "%" ? "\\U+0025" : `\\${c}`));
}

/** True for a name a field may show: at most `FIELD_NAME` characters, and no control character. */
const usableName = (name: string): boolean =>
  name.length <= FIELD_NAME &&
  ![...name].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

/**
 * The file name a picture's fields show, from the name given, or undefined where none may be: a
 * name with folders, of more than 255 characters, or with a control character.
 */
export function fieldFile(file: string | undefined): string | undefined {
  if (!isString(file) || file === "" || /[/\\]/.test(file) || !usableName(file)) return undefined;

  return file;
}

/** A file's name as `%fn2` gives it: without its part from the last dot. */
const baseName = (file: string): string => {
  const dot = file.lastIndexOf(".");

  return dot > 0 ? file.slice(0, dot) : file;
};

/** What each kind of field shows, from the host's file name and the layout drawn. */
const SHOWN: Readonly<Record<Span["kind"], (file: string, layout: string) => string>> = {
  file: (file) => baseName(file),
  // `%tc1` puts its ASCII letters in capitals.
  capitals: (file) => baseName(file).replace(/[a-z]+/g, (w) => w.toUpperCase()),
  layout: (_, layout) => layout,
};

/** Where a part of a text shows, and what it shows once worked out. */
interface Span {
  readonly start: number;
  readonly end: number;
  readonly kind: "file" | "capitals" | "layout";
}

/** What a picture makes of a text of fields, the same on every layout. */
type Decision =
  | { readonly saved: true; readonly note?: typeof FIELD_SAVED | typeof FIELD_SPENT }
  | { readonly saved: false; readonly spans: readonly Span[]; readonly note?: typeof FIELD_SAVED };

/**
 * The fields of one picture: the host's file name, the layout drawn, and what is decided and built
 * for each text, shared by the host and every xref it converts.
 */
export class PictureFields {
  /** A text in this picture or one of its attachments could show a layout's own value. */
  hasFields = false;

  readonly #file: string | undefined;
  readonly #layout: string | undefined;
  /**
   * What is decided and built for each text, apart for a text of the host's own read and one of an
   * xref's, since one read may be both: each is charged and counted for each.
   */
  readonly #decided = [new WeakMap<ReadMtext, Decision>(), new WeakMap<ReadMtext, Decision>()];
  readonly #built = [new WeakMap<ReadMtext, string>(), new WeakMap<ReadMtext, string>()];
  #left = FIELD_DRAWN;
  /** The notes, each text counted once. */
  readonly notes: Record<string, number> = Object.create(null);

  /** `file` as `fieldFile` takes it; `layout` the name of the layout drawn, as the read spells it. */
  constructor(file: string | undefined, layout: string | undefined, most = FIELD_DRAWN) {
    this.#file = fieldFile(file);
    this.#layout = layout;
    this.#left = most;
  }

  /**
   * The text a read `MTEXT` shows in this picture: its fields worked out where they can be, and
   * otherwise its value. `host` is true for a text of the host's own read, not an xref's.
   */
  shown(e: ReadMtext, host: boolean): string {
    const held: unknown = e.fieldText;

    if (held === undefined) return e.value;
    this.hasFields = true;
    const decided = this.#decided[host ? 0 : 1]!;
    let decision = decided.get(e);

    if (decision === undefined) {
      decision = this.#decide(e, host);
      decided.set(e, decision);

      if (decision.note !== undefined)
        this.notes[decision.note] = (this.notes[decision.note] ?? 0) + 1;
    }

    if (decision.saved) return e.value;
    const layout = this.#layout;

    // A picture of model space, or a layout whose name a field cannot show, draws the saved text.
    if (layout === undefined) return e.value;

    if (decision.spans.some((s) => s.kind === "layout") && !usableName(layout)) return e.value;
    const builds = this.#built[host ? 0 : 1]!;
    let built = builds.get(e);

    if (built === undefined) {
      const file = this.#file ?? "";
      let out = "";
      let at = 0;

      for (const s of decision.spans) {
        out += e.value.slice(at, s.start);

        out += literal(SHOWN[s.kind](file, layout));

        at = s.end;
      }

      built = out + e.value.slice(at);
      builds.set(e, built);
    }

    return built;
  }

  /** True once the picture's work on fields ran out. */
  get spent(): boolean {
    return (this.notes[FIELD_SPENT] ?? 0) > 0;
  }

  #decide(e: ReadMtext, host: boolean): Decision {
    const counted = { saved: true, note: FIELD_SAVED } as const;
    const held: unknown = e.fieldText;
    const value: unknown = e.value;

    if (!isPlainRecord(held) || !isString(value)) return counted;
    const { template, parts } = held;

    if (!isString(template) || !Array.isArray(parts)) return counted;

    if (parts.length < 1 || parts.length > FIELD_PARTS || template.length > FIELD_STRING)
      return counted;
    // SAFETY: `checkDrawingRead` holds a read's `fieldText` to its type, and the reads a picture
    // draws pass it; a part of the wrong shape is refused below all the same.
    const list = parts as ReadFieldText["parts"];
    // What the checks scan and what a worked-out text may build, from lengths alone: the value,
    // the template and each part's strings, and each part's name at its longest, escaped.
    let cost = value.length + template.length;
    let values = 0;

    for (const p of list) {
      if (
        !isPlainRecord(p) ||
        !isString(p.code) ||
        !isString(p.value) ||
        !isNumber(p.evaluation) ||
        p.code.length > FIELD_STRING ||
        p.value.length > FIELD_STRING
      )
        return counted;
      cost += p.code.length + p.value.length + FIELD_NAME * ESCAPED;
      values += p.value.length;
    }

    // A text longer than its template with every saved value in it is not that text, and is
    // refused from lengths, before it costs the picture anything.
    if (value.length > template.length + values) return counted;
    cost += value.length;

    if (cost > this.#left) {
      this.#left = 0;

      return { saved: true, note: FIELD_SPENT };
    }

    this.#left -= cost;
    // Where each part's saved value sits in the text: the template with each in its place.
    const placed = placedParts(template, list, value);

    if (placed === undefined) return counted;
    const spans: Span[] = [];
    let note = false;

    for (const [index, start] of placed) {
      const part = list[index]!;
      const kind = partKind(part.code, part.evaluation);

      if (kind === "date") continue;

      // A field of the host's own, one of a kind not worked out, and the file's name where the
      // picture has none or `%tc1` would capitalize a letter outside ASCII, draw as saved.
      if (
        kind === undefined ||
        host ||
        (kind !== "layout" && this.#file === undefined) ||
        (kind === "capitals" && /[^\p{ASCII}]/u.test(this.#file!))
      ) {
        note = true;
        continue;
      }

      spans.push({ start, end: start + part.value.length, kind });
    }

    if (spans.length > 0 && !inLiteralText(value, spans)) return counted;

    return note ? { saved: false, spans, note: FIELD_SAVED } : { saved: false, spans };
  }
}

/**
 * Each part's index and where its saved value starts in `value`, in the order of the template, or
 * undefined unless every placeholder names a part, each part once, and the template with each saved
 * value in its place is `value`.
 */
export function placedParts(
  template: string,
  parts: readonly { readonly value: string }[],
  value: string,
): (readonly [number, number])[] | undefined {
  const seen = new Set<number>();
  const placed: [number, number][] = [];
  let from = 0;
  let at = 0;

  for (const m of template.matchAll(PLACEHOLDER)) {
    const index = Number(m[1]);
    const part = parts[index];

    if (part === undefined || seen.has(index)) return undefined;
    seen.add(index);
    const before = template.slice(from, m.index);

    if (!value.startsWith(before, at)) return undefined;
    at += before.length;

    if (!value.startsWith(part.value, at)) return undefined;
    placed.push([index, at]);
    at += part.value.length;
    from = m.index + m[0].length;
  }

  const rest = template.slice(from);

  // Every field is named, so no field of the text goes unchecked.
  return seen.size === parts.length && value.length === at + rest.length && value.endsWith(rest)
    ? placed
    : undefined;
}

/**
 * True when the text before a value, back to `from`, could join with the value's first characters
 * into a code: an
 * escape `\U+XXXX` or `\M+NXXXX` with fewer digits than it needs, which the parser read as text
 * and which digits put after it would finish, a backslash not itself escaped, or a `%`, which a
 * value's `%d` could make a degree sign. A code that ends, as `\pxqc;` or `\P` does, cannot.
 */
function unfinished(value: string, at: number, from: number): boolean {
  if (at > from && value[at - 1] === "%") return true;
  const before = value.slice(Math.max(from, at - ESCAPED), at);

  const code =
    /\\[Uu](\+[0-9A-Fa-f]{0,3})?$/.exec(before) ??
    /\\[Mm](\+([1-5][0-9A-Fa-f]{0,3})?)?$/.exec(before) ??
    /\\$/.exec(before);

  // Only a backslash that starts a code: one after an even run of them, counted in the whole
  // text, is not itself escaped.
  return code !== null && unescapedAt(value, at - before.length + code.index, from);
}

/**
 * True when the backslash at `at` starts a code: an even number of backslashes stand before it,
 * back to `from`, where a worked-out value ends, whose escaped name ends no code.
 */
function unescapedAt(value: string, at: number, from: number): boolean {
  let run = 0;

  for (let k = at - 1; k >= from && value[k] === "\\"; k--) run++;

  return run % 2 === 0;
}

/**
 * True when every span stands in literal text, where a value put in it can form no code with what
 * is around it: the paragraph parser reaches each between its codes, the text is well formed, no
 * unfinished escape, lone backslash or `%` stands right before a span.
 */
function inLiteralText(value: string, spans: readonly Span[]): boolean {
  // What stands before each span is read back to the end of the span before it, whose saved
  // value the drawn text holds in its place as a name that ends no code.
  for (const [k, s] of spans.entries())
    if (unfinished(value, s.start, k === 0 ? 0 : spans[k - 1]!.end)) return false;

  // The spans in the order of the text; two may start together where a saved value is empty.
  let next = 0;
  let reached = 0;

  const parsed = parseParagraphIn(value, undefined, undefined, (at) => {
    while (next < spans.length && spans[next]!.start < at) next++;
    let length = 0;

    for (; next < spans.length && spans[next]!.start === at; next++) {
      reached++;
      length += spans[next]!.end - spans[next]!.start;
    }

    return length;
  });

  // An empty saved value at the very end stands where the parser ends, in literal text when the
  // text is well formed.
  for (; next < spans.length && spans[next]!.start === value.length; next++) reached++;

  return !parsed.malformed && reached === spans.length;
}
