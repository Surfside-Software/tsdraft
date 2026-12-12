// The rules of a standard's document that are its own, each twice: as a type, so a literal
// mistake is a compile error, and as a runtime check with the same message, as `src/rules.ts`
// holds the rules of a drawing. The rules a standard shares with a drawing, such as a layer's
// name and color, are there.
import { idKey, isStandardDimensionStyle } from "../rules.ts";
import type { Section } from "./document.ts";

const PAPER_UNITS = 'paperUnits must be "in" or "mm"';
const ISSUE_SIZE = 'issueSize must be "full" or "half"';
const SHEET_FILES = 'sheetFiles must be "one-drawing" or "sheet-per-file"';

const FILLS =
  'fills must be "number", "title", "project", "date", "scale", "drawnBy" or "checkedBy"';

const SOURCE = 'source must be "attribute", "fileName", "layoutName" or "currentDate"';

const WRITING_UNITS =
  'units must be "decimal" or "architectural", which writes feet and inches with a fraction';

const STYLE_NAME_STANDARD =
  'A dimension style of a standard cannot be named "Standard" in the leading CAD app, in any case: every drawing has that app\'s own style of that name';

const LAYER_ZERO =
  'Layer "0" is in every drawing and in no standard. The leading CAD app makes it in every drawing, and an entity of a block on it draws on its insert\'s layer';

const ROLE_STANDARD =
  "A text role cannot be named standard, in any case of its letters. Its text style would be STANDARD, which the leading CAD app takes for the text style Standard that every drawing has";

const DIMENSION_STYLE_STANDARD =
  "A dimension style cannot be named standard, in any case of its letters. Its name in the leading CAD app would be STANDARD, which that app takes for the dimension style Standard that every drawing has";

const LEADER_STYLE_STANDARD =
  "A leader style cannot be named standard, in any case of its letters. Its name in the leading CAD app would be STANDARD, which is that app's own leader style";

const LEADER_ATTACHMENT_OF = 'attachment must be "first-line" or "last-line"';

const STANDARD_ID =
  "A standard's id has 1 to 128 characters, each a letter A to Z or a to z, a digit, ., -, _, @ or /";

const STANDARD_VERSION =
  "A standard's version has 1 to 64 characters, none of them a control character or a character above U+FFFF";

const SCALE_LABEL =
  "A scale's label has 1 to 64 characters, none of them a control character or a character above U+FFFF";

/** How a message names an entry of each section that a field names. */
const REFERENCES = {
  disciplines: ["Discipline", "a discipline", "disciplines"],
  pens: ["Pen", "a pen", "pens"],
  linetypes: ["Linetype", "a linetype", "linetypes or Continuous"],
  layers: ["Layer", "a layer", "layers"],
  textRoles: ["Text role", "a text role", "text roles"],
  scales: ["Scale", "a scale", "scales"],
  dimensionStyles: ["Dimension style", "a dimension style", "dimension styles"],
  leaderStyles: ["Leader style", "a leader style", "leader styles"],
  titleBlocks: ["Title block", "a title block", "title blocks"],
  sheetFormats: ["Sheet format", "a sheet format", "sheet formats"],
} as const satisfies Record<Section, readonly [string, string, string]>;

type Reference<
  S extends Section,
  V extends string,
> = `${(typeof REFERENCES)[S][0]} "${V}" is not ${(typeof REFERENCES)[S][1]} of the standard. Add it to ${S}, or name one of its ${(typeof REFERENCES)[S][2]}`;

/**
 * Resolves to `V` when it names an entry of the section `S`, whose names are `Names`, and to
 * the error message otherwise. A name that is not a literal, or a section whose names are not
 * literals, passes the compiler and is checked when the code runs, where the leading CAD app's
 * folding of case applies.
 */
export type NameIn<V, Names extends string, S extends Section> = V extends string
  ? string extends V
    ? V
    : string extends Names
      ? V
      : V extends Names
        ? V
        : Reference<S, V>
  : V;

/**
 * What is wrong with a field that names an entry of `section` the standard does not have.
 * `owner` is the section of the entry that holds the field, when that entry is the parent's.
 */
export function referenceProblem(section: Section, name: string, owner?: Section): string {
  const [what, a, plural] = REFERENCES[section];
  const parents = owner ? `, which the parent's ${REFERENCES[owner][0].toLowerCase()} names,` : "";

  return `${what} ${JSON.stringify(name)}${parents} is not ${a} of the standard. Add it to ${section}, or name one of its ${plural}`;
}

/**
 * What is wrong with a default the standard takes from its parent, `field`, when it names an
 * entry of `section` the standard removed.
 */
export function inheritedDefaultProblem(field: string, section: Section, name: string): string {
  const [what, a, plural] = REFERENCES[section];

  return `${what} ${JSON.stringify(name)}, the parent's ${field}, is not ${a} of the standard. Set ${field} to one of its ${plural}`;
}

/** Resolves to `V` when it is one of `Allowed`, and to `Message` otherwise. */
type OneOf<V, Allowed extends string, Message extends string> = V extends string
  ? string extends V
    ? V
    : V extends Allowed
      ? V
      : Message
  : V;

const oneOf =
  (allowed: readonly string[], message: string) =>
  (value: string): string | undefined =>
    allowed.includes(value) ? undefined : message;

export type PaperUnitsOf<V> = OneOf<V, "in" | "mm", typeof PAPER_UNITS>;

export const paperUnitsProblem = oneOf(["in", "mm"], PAPER_UNITS);

export type IssueSizeOf<V> = OneOf<V, "full" | "half", typeof ISSUE_SIZE>;

export const issueSizeProblem = oneOf(["full", "half"], ISSUE_SIZE);

export type SheetFilesOf<V> = OneOf<V, "one-drawing" | "sheet-per-file", typeof SHEET_FILES>;

export const sheetFilesProblem = oneOf(["one-drawing", "sheet-per-file"], SHEET_FILES);

export const FILL_KEYS = [
  "number",
  "title",
  "project",
  "date",
  "scale",
  "drawnBy",
  "checkedBy",
] as const;

export type FillOf<V> = OneOf<V, (typeof FILL_KEYS)[number], typeof FILLS>;

export const fillProblem = oneOf(FILL_KEYS, FILLS);

/** What is wrong with a field that reads a name, under `one-drawing`. */
export const READS_A_NAME =
  "Under sheetFiles \"one-drawing\" no field reads the file's name or the layout's name: the builder writes each field a sheet fills as an attribute. One drawing has one file name, and its layouts' names are its sheets' numbers, which the builder writes as attributes, so a field that read the layout's name in the title's place would plot the number there. Make the field an attribute";

export const SOURCES = ["attribute", "fileName", "layoutName", "currentDate"] as const;

export type SourceOf<V> = OneOf<V, (typeof SOURCES)[number], typeof SOURCE>;

export const sourceProblem = oneOf(SOURCES, SOURCE);

export type WritingUnitsOf<V> = OneOf<V, "decimal" | "architectural", typeof WRITING_UNITS>;

export const writingUnitsProblem = oneOf(["decimal", "architectural"], WRITING_UNITS);

/** Resolves to the message when `N` is layer `0`, and to `never` otherwise. */
export type LayerZero<N extends string> = N extends "0" ? typeof LAYER_ZERO : never;

export function layerZeroProblem(name: string): string | undefined {
  return name === "0" ? LAYER_ZERO : undefined;
}

/** The text style of a role, and the name of a dimension style: an id with a to z in capitals. */
export function capitals(id: string): string {
  return id.replace(/[a-z]+/g, (letters) => letters.toUpperCase());
}

/** Resolves to the message when the role `I` would have the text style `STANDARD`. */
export type RoleStandard<I extends string> =
  Uppercase<I> extends "STANDARD" ? typeof ROLE_STANDARD : never;

export function roleNameProblem(id: string): string | undefined {
  return capitals(id) === "STANDARD" ? ROLE_STANDARD : undefined;
}

/** Resolves to the message when the dimension style `I` would be named `STANDARD`. */
export type DimensionStyleStandard<I extends string> =
  Uppercase<I> extends "STANDARD" ? typeof DIMENSION_STYLE_STANDARD : never;

export function dimensionStyleIdProblem(id: string): string | undefined {
  return capitals(id) === "STANDARD" ? DIMENSION_STYLE_STANDARD : undefined;
}

/** Resolves to the message when the leader style `I` would be named `STANDARD`. */
export type LeaderStyleStandard<I extends string> =
  Uppercase<I> extends "STANDARD" ? typeof LEADER_STYLE_STANDARD : never;

export function leaderStyleIdProblem(id: string): string | undefined {
  return capitals(id) === "STANDARD" ? LEADER_STYLE_STANDARD : undefined;
}

/** Resolves to `V` when it is a leader style's attachment, and to the message otherwise. */
export type LeaderAttachmentOf<V> = OneOf<
  V,
  "first-line" | "last-line",
  typeof LEADER_ATTACHMENT_OF
>;

/**
 * Resolves to the message when `N` is `Standard` in any case, the name of the leading CAD app's own
 * style, which a style of a standard's `layoutName` or `scaleNames` cannot have.
 */
export type StyleNameStandard<N extends string> =
  Lowercase<N> extends "standard" ? typeof STYLE_NAME_STANDARD : never;

export function styleNameStandardProblem(name: string): string | undefined {
  return isStandardDimensionStyle(name) ? STYLE_NAME_STANDARD : undefined;
}

/**
 * The name the leading CAD app gives a dimension style of a standard: its `layoutName` on a layout,
 * or else its id in capitals, and at a scale its name in `scaleNames`, found by the scale's id in
 * any case, or else its id in capitals, a hyphen and the scale's id.
 *
 * @param scale - The id of the scale of the view a dimension in model space is drawn for, or
 *   undefined on a layout.
 */
export function styleNameAt(
  id: string,
  style: { readonly layoutName?: string; readonly scaleNames?: Readonly<Record<string, string>> },
  scale: string | undefined,
): string {
  if (scale === undefined) return style.layoutName ?? capitals(id);
  const key = idKey(scale);

  for (const [at, name] of Object.entries(style.scaleNames ?? {})) {
    if (idKey(at) === key) return name;
  }

  return `${capitals(id)}-${scale}`;
}

/** Returns what is wrong with a standard's id, or undefined. */
export function standardIdProblem(id: string): string | undefined {
  return /^[A-Za-z0-9._@/-]{1,128}$/.test(id) ? undefined : STANDARD_ID;
}

/**
 * True for a value a custom drawing property can hold, of 1 to `most` characters: no control
 * character, from U+0000 to U+001F and U+007F, and no character above U+FFFF.
 */
function propertyValue(value: string, most: number): boolean {
  if (value.length < 1 || value.length > most) return false;

  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);

    if (code < 0x20 || code === 0x7f || (code >= 0xd800 && code <= 0xdfff)) return false;
  }

  return true;
}

/** Returns what is wrong with a standard's version, or undefined. */
export function standardVersionProblem(version: string): string | undefined {
  return propertyValue(version, 64) ? undefined : STANDARD_VERSION;
}

/** Returns what is wrong with a scale's label, or undefined. */
export function scaleLabelProblem(label: string): string | undefined {
  return propertyValue(label, 64) ? undefined : SCALE_LABEL;
}
