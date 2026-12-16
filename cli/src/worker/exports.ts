// Checks the drawing module's exports and resolves the drawings given for its xrefs,
// including previews supplied by the standard.
import { dirname, isAbsolute, join } from "node:path";
import { types } from "node:util";
import type { Block, Diagnostic, Drawing, Xref } from "tsdraft";
import type { StandardSummary } from "../state.ts";
import { isFunction, isObject, isString } from "../guards.ts";
import type { GivenXref, GivenXrefs, PictureFiles, Library } from "./library.ts";

/** The fields of a value given as a drawing that the worker reads first, as the file gives each. */
interface DrawingFields {
  readonly layers?: unknown;
  readonly entities?: unknown;
  readonly units?: unknown;
  readonly build?: unknown;
}

/** A value of the `xrefs` export that holds `drawing`, with each field as the file gives it. */
interface XrefFields {
  readonly drawing: unknown;
  readonly xrefs?: unknown;
}

/** The exports of a drawing file that a build reads, each as the file gives it. */
export interface DrawingModule {
  readonly default?: unknown;
  readonly xrefs?: unknown;
  readonly intent?: unknown;
  readonly standard?: unknown;
}

/**
 * Says what is wrong with an `xrefs` export, or returns undefined: it is an object that gives
 * a drawing for each xref the pictures are to draw, by the xref's name, as a Drawing or as
 * `{ drawing, xrefs }` with the drawings that drawing's own xrefs stand for.
 */
export function notXrefs(module: DrawingModule): string | undefined {
  if (module.xrefs === undefined) return undefined;

  const expected =
    "The export `xrefs` must be an object that gives a Drawing, or { drawing, xrefs } with the drawings of that drawing's own xrefs, for an xref's name, such as `export const xrefs = { BASE: base }`";

  // Each object given is checked once, so a circle of them ends.
  const seen = new Set<object>();
  const open: [xrefs: unknown, at: string][] = [[module.xrefs, ""]];

  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const [xrefs, at] = next;

    if (!isObject(xrefs) || Array.isArray(xrefs)) {
      return at === "" ? expected : `${expected}. Its ${at} is not an object`;
    }

    if (seen.has(xrefs)) continue;
    seen.add(xrefs);

    for (const [name, given] of Object.entries(xrefs)) {
      const here = `${at}${at === "" ? "" : " > "}${JSON.stringify(name)}`;
      const nested: unknown = given;
      const pair: XrefFields | undefined = isPair(nested) ? nested : undefined;
      const drawing = pair === undefined ? nested : pair.drawing;
      const inner = pair?.xrefs;

      if (isString(drawingOf(drawing))) return `${expected}. Its ${here} is not a Drawing`;

      if (inner !== undefined) open.push([inner, `xrefs of ${here}`]);
    }
  }

  return undefined;
}

/** Whether a value of the `xrefs` export is `{ drawing, xrefs }` rather than a drawing. */
function isPair(value: unknown): value is XrefFields {
  return isObject(value) && "drawing" in value;
}

/** The drawing a value of the `xrefs` export gives, and what it gives for that drawing's xrefs. */
function givenOf(value: GivenXref): {
  readonly drawing: Drawing;
  readonly xrefs: GivenXrefs | undefined;
} {
  // An export made by hand may give a value that is no object, which holds no `drawing`.
  return isObject(value) && "drawing" in value
    ? { drawing: value.drawing, xrefs: value.xrefs }
    : { drawing: value, xrefs: undefined };
}

/** Whether a value is a Drawing as far as the worker reads one first: its two lists and units. */
function isDrawing(value: unknown): value is Drawing {
  if (!isObject(value)) return false;
  const fields: DrawingFields = value;

  return Array.isArray(fields.layers) && Array.isArray(fields.entities) && isString(fields.units);
}

/** A value given as a drawing, when it is a Drawing, or else what is wrong with it. */
export function drawingOf(value: unknown): Drawing | string {
  if (isDrawing(value)) return value;

  return isBuilder(value)
    ? "The default export is the builder, not the drawing. Export `d.build()` instead"
    : "The default export must be a Drawing, or a function that returns one";
}

/** Whether a default export is the builder, exported in place of what it builds. */
function isBuilder(value: unknown): value is { readonly build: () => Drawing } {
  if (!isObject(value)) return false;
  const fields: DrawingFields = value;

  return isFunction(fields.build);
}

/** The block an insert places, found as the library that checks the drawing finds it. */
export function blockNamed(library: Library, drawing: Drawing, name: unknown): Block | undefined {
  // A drawing made by hand may give an insert a name of another type.
  return isString(name) ? library.findBlock?.(drawing, name) : undefined;
}

/** The xref an insert places, found as the library that checks the drawing finds it. */
export function xrefNamed(library: Library, drawing: Drawing, name: unknown): Xref | undefined {
  if (!isString(name) || blockNamed(library, drawing, name)) return undefined;

  return library.findXref?.(drawing, name);
}

/**
 * A drawing the file gives for an xref, under the name it gives it by, or the preview of a
 * title block of its standard whose border is the xref.
 */
export interface Given {
  readonly name: string;
  readonly drawing: Drawing;
  readonly preview: boolean;
  /** The errors `lint` finds in it. A drawing with any is not drawn. */
  readonly errors: readonly Diagnostic[];
  /** What the file gives for each attachment of `drawing` that the pictures draw. */
  readonly nested: ReadonlyMap<Xref, Given>;
}

/**
 * The drawing given for each xref of the drawing, checked by the library that checks the
 * drawing. A preview stands for an xref the file's `xrefs` gives no drawing for. Below them, each
 * drawing the library's `drawnXrefs` says the pictures draw. Each drawing is linted once.
 */
export function givenDrawings(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  previews: readonly (readonly [name: string, preview: Drawing])[],
): Map<Xref, Given> {
  const linted = new Map<Drawing, readonly Diagnostic[]>();

  const errorsOf = (other: Drawing): readonly Diagnostic[] => {
    let found = linted.get(other);

    if (!found) {
      found = library.lint(other).filter((d) => d.severity === "error");
      linted.set(other, found);
    }

    return found;
  };

  // The file's own drawings for the xrefs come first, and a preview stands for one it does not
  // give.
  const exported = new Set<Xref>();
  const taken = new Set<Xref>();
  // An xref may be named `__proto__`, which an object with a prototype would not keep.
  const offered: Record<string, GivenXref> = Object.create(null);

  for (const [name, value, own] of [
    ...Object.entries(referenced).map(([name, value]) => [name, value, true] as const),
    ...previews.map(([name, preview]) => [name, preview, false] as const),
  ]) {
    const xref = xrefNamed(library, drawing, name);

    if (!xref || taken.has(xref)) continue;
    taken.add(xref);

    if (own) exported.add(xref);
    offered[name] = value;
  }

  /** What is given for the xrefs of `of`, as the library draws it. */
  const read = (of: Drawing, tree: GivenXrefs, top: boolean): Map<Xref, Given> => {
    const out = new Map<Xref, Given>();

    for (const [name, value] of Object.entries(tree)) {
      const xref = xrefNamed(library, of, name);

      if (!xref || out.has(xref)) continue;
      const { drawing: other, xrefs } = givenOf(value);
      const errors = errorsOf(other);

      const below =
        errors.length > 0 || xrefs === undefined ? new Map() : read(other, xrefs, false);

      const preview = top && !exported.has(xref);
      out.set(xref, { name, drawing: other, preview, errors, nested: below });
    }

    return out;
  };

  const drawn = library.drawnXrefs?.(drawing, offered) ?? flatOf(library, drawing, offered);

  return read(drawing, drawn, true);
}

/** The export `xrefs` with the first of its names for each xref of the drawing, and no other. */
export function exportedXrefs(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
): GivenXrefs {
  const taken = new Set<Xref>();
  const out: Record<string, GivenXref> = Object.create(null);

  for (const [name, value] of Object.entries(referenced)) {
    const xref = xrefNamed(library, drawing, name);

    if (!xref || taken.has(xref)) continue;
    taken.add(xref);
    out[name] = value;
  }

  return out;
}

/** What a copy of tsdraft from before attachments draws: each drawing given alone, as given. */
function flatOf(library: Library, drawing: Drawing, offered: GivenXrefs): GivenXrefs {
  return Object.fromEntries(
    Object.entries(offered).flatMap(([name, value]) => {
      const { drawing: other } = givenOf(value);

      return xrefNamed(library, drawing, name) && other !== drawing ? [[name, other]] : [];
    }),
  );
}

/**
 * What the pictures are given for the xrefs: each drawing given with no lint error, and with
 * `files`, the files of its images, read from the folder of the xref's file, which `folder`, the
 * folder of the drawing that references it, starts its path from.
 */
export function drawnOf(
  given: ReadonlyMap<Xref, Given>,
  folder = "",
  files?: (drawing: Drawing, file: string, xref: string) => PictureFiles,
): GivenXrefs {
  return Object.fromEntries(
    [...given].flatMap(([xref, g]): [string, GivenXref][] => {
      if (g.errors.length > 0) return [];
      const path = isString(xref.path) ? xref.path.replaceAll("\\", "/") : "";
      const at = isAbsolute(path) ? path : join(folder, path);
      // A path with a drive, which lint refuses, names no folder here.
      const found = path !== "" && !/^[A-Za-z]:/.test(path);
      const resolved = files && !g.preview && found ? files(g.drawing, at, g.name) : undefined;
      const nested = g.nested.size > 0 ? drawnOf(g.nested, dirname(at), files) : undefined;

      if (resolved === undefined && nested === undefined) return [[g.name, g.drawing]];

      return [[g.name, { drawing: g.drawing, ...resolved, ...(nested && { xrefs: nested }) }]];
    }),
  );
}

/** Every drawing the pictures are given for an xref, at any depth. */
export function drawingsOf(given: ReadonlyMap<Xref, Given>): Drawing[] {
  return [...given.values()].flatMap((g) =>
    g.errors.length === 0 ? [g.drawing, ...drawingsOf(g.nested)] : [],
  );
}

/** The errors of each drawing given, as problems of the chain of xrefs that leads to it. */
export function givenErrors(
  given: ReadonlyMap<Xref, Given>,
  chain: readonly string[],
): Diagnostic[] {
  return [...given].flatMap(([xref, g]) => {
    const here = [...chain, xref.name];

    return [...g.errors.map((d) => inGiven(here, g, d)), ...givenErrors(g.nested, here)];
  });
}

/**
 * The field `key` of `of` when it is own data that `is` accepts. A getter is never run and a
 * proxy never asked, since the export `standard` may be anything.
 */
export function ownField<T>(
  of: unknown,
  key: string,
  is: (field: unknown) => field is T,
): T | undefined {
  if (!isObject(of) || types.isProxy(of)) return undefined;
  const field = Object.getOwnPropertyDescriptor(of, key);

  if (field === undefined || !("value" in field)) return undefined;
  const value: unknown = field.value;

  return is(value) ? value : undefined;
}

/**
 * Each title block of a standard whose border is an xref and that has a `preview`, as the
 * xref's name and the preview. Only own data is read, and anything else gives nothing.
 */
export function titleBlockPreviews(standard: unknown): [name: string, preview: Drawing][] {
  try {
    const blocks = ownField(standard, "titleBlocks", isObject);

    if (blocks === undefined) return [];

    return Object.keys(blocks).flatMap((key): [name: string, preview: Drawing][] => {
      const block = ownField(blocks, key, isObject);
      const name = ownField(ownField(block, "xref", isObject), "name", isString);
      const preview = ownField(block, "preview", isObject);

      if (
        name === undefined ||
        preview === undefined ||
        ownField(preview, "layers", Array.isArray) === undefined ||
        ownField(preview, "entities", Array.isArray) === undefined ||
        ownField(preview, "units", isString) === undefined
      ) {
        return [];
      }

      // SAFETY: the preview's layers and entities are own arrays and its units an own string,
      // which is what the worker reads first of a drawing, as of the default export.
      return [[name, preview as Drawing]];
    });
  } catch {
    return [];
  }
}

/** The id, version and hash of the file's export `standard`, when it holds all three. */
export function standardSummary(standard: unknown, checked: boolean): StandardSummary | null {
  try {
    const [id, version, hash] = ["id", "version", "hash"].map((key) =>
      ownField(standard, key, isString),
    );

    return id !== undefined && version !== undefined && hash !== undefined
      ? { id, version, hash, checked }
      : null;
  } catch {
    return null;
  }
}

/**
 * A problem in the drawing given for an xref, as a problem of the xref. It keeps the rule, the
 * id and the call, and leaves out the entity's index, which counts another drawing's entities.
 * `chain` runs from the xref of the drawing down to the xref the drawing is given for.
 */
function inGiven(chain: readonly string[], given: Given, found: Diagnostic): Diagnostic {
  const what = given.preview ? "its title block's preview" : "the drawing given for it";

  const problem: Diagnostic = {
    rule: found.rule,
    severity: found.severity,
    message: `Xref ${chain.map((name) => JSON.stringify(name)).join(" > ")}: ${what} has an error, so it is not drawn. ${found.message}`,
    xref: chain[0]!,
  };

  const withId = found.id === undefined ? problem : { ...problem, id: found.id };

  return found.call === undefined ? withId : { ...withId, call: found.call };
}
