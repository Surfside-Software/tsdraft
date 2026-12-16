// Makes the optional call table, JSON and DXF of a drawing built from code.
import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { types } from "node:util";
import type { Drawing } from "tsdraft";
import type { BuildDiagnostic } from "../state.ts";
import { isFunction, isObject, isString } from "../guards.ts";
import type { CallTable, WorkerResult } from "./protocol.ts";
import type { Library } from "./library.ts";
import { toPath } from "./errors.ts";
import type { LinetypeFields, MarkFields } from "./picture-files.ts";

/** The fields of a layout the call table reads, as the drawing gives each. */
interface LayoutFields {
  readonly name?: unknown;
  readonly entities?: unknown;
  readonly viewports?: unknown;
}

/**
 * The call that drew each item of each list a picture marks, read by index up to its first empty
 * slot, with `null` for an item that is no object or whose call cannot be read. Each call's stack is
 * formatted here, when first read, which costs most of the table, so Node's own formatting is set
 * aside for a plain one of the frame alone while it is read, unless source maps or any other
 * formatter would name another place. `shown` is the drawing the pictures draw, without `omitted`:
 * a viewport left out moves the ones after it in its sheet's picture, and a layout left out moves
 * the sheets after it. Those indexes hold whether or not a call is read.
 */
export function callTable(
  library: Library,
  drawing: Drawing,
  shown: Drawing,
  sheets: readonly string[],
  root: string,
  omitted: readonly string[],
): Pick<WorkerResult, "calls"> {
  const callOf = library.callOf;

  if (callOf === undefined) return {};
  /** Each file a call names, as the table shows it. */
  const files = new Map<string, string>();

  /** The length of a list up to its first empty slot. */
  const filled = (list: readonly unknown[]): number => {
    let n = 0;

    while (n < list.length && n in list) n++;

    return n;
  };

  /** The call that drew an item, or `null`: a stack that cannot be read leaves the index. */
  const callAt = (list: readonly unknown[], index: number): string | null => {
    try {
      // SAFETY: an array; callOf reads only its own record of it, and nothing of its items.
      const call = isObject(list[index]) ? callOf(list as object[], index) : undefined;

      if (call === undefined) return null;
      let file = files.get(call.file);

      if (file === undefined) {
        const path = toPath(call.file);
        file = within(root, path) ? relative(root, path) : path;
        files.set(call.file, file);
      }

      return `${file}:${call.line}:${call.column}`;
    } catch {
      return null;
    }
  };

  const of = (list: readonly unknown[]): (string | null)[] => {
    const out: (string | null)[] = [];

    for (let index = 0, end = filled(list); index < end; index++) out.push(callAt(list, index));

    return out;
  };

  const left = new Set(omitted);
  let formatting = NODE_FORMATTER;
  let swapped = false;

  try {
    formatting = Error.prepareStackTrace;

    if (!process.sourceMapsEnabled && formatting === NODE_FORMATTER && NODE_OWN) {
      Error.prepareStackTrace = plainStack;
      swapped = Error.prepareStackTrace === plainStack;
    }
  } catch {
    // A drawing that froze `Error` or gave it a getter: read with what is in place.
  }

  // The table serves the page alone: a drawing of a shape it cannot walk leaves the build as it
  // is, without one.
  try {
    const layouts: CallTable["layouts"][number][] = [];
    /** The index in `drawing.layouts` of each layout of `shown.layouts`. */
    const kept: number[] = [];
    const listed: unknown = drawing.layouts;

    for (let i = 0, end = Array.isArray(listed) ? filled(listed) : 0; i < end; i++) {
      // SAFETY: `end` is 0 unless `listed` is an array.
      const layout: unknown = (listed as unknown[])[i];

      if (!left.has("layouts") && !left.has(`layouts[${i}]`)) kept.push(i);

      if (!isObject(layout)) {
        layouts.push({ name: "", entities: [], viewports: [] });
        continue;
      }

      const { name, entities, viewports }: LayoutFields = layout;
      const calls = of(Array.isArray(viewports) ? viewports : []);
      const at = `layouts[${i}].viewports`;

      const drawn = left.has(at)
        ? []
        : calls.flatMap((_, v) => (left.has(`${at}[${v}]`) ? [] : [v]));

      layouts.push({
        name: isString(name) ? name : "",
        entities: of(Array.isArray(entities) ? entities : []),
        viewports: calls,
        ...(drawn.length < calls.length && { drawnViewports: drawn }),
      });
    }

    // The layout each sheet's picture draws, found by its name as `toSVG` finds it.
    const drawnLayouts = shown.layouts ?? [];

    const sheetLayouts = sheets.flatMap((name) => {
      const found =
        library.findLayout?.(shown, name) ?? drawnLayouts.find((layout) => layout.name === name);

      const at = found === undefined ? -1 : drawnLayouts.indexOf(found);

      return at < 0 || kept[at] === undefined ? [] : [{ name, layout: kept[at] }];
    });

    const entities: unknown = drawing.entities;

    return {
      calls: {
        entities: of(Array.isArray(entities) ? entities : []),
        layouts,
        sheets: sheetLayouts,
      },
    };
  } catch {
    return {};
  } finally {
    try {
      if (swapped) Error.prepareStackTrace = formatting;
    } catch {
      // A formatter that cannot be put back is the drawing's doing, after its build.
    }
  }
}

/** `Error.prepareStackTrace` as it is when the worker loads, before a drawing runs. */
const NODE_FORMATTER = Error.prepareStackTrace;

/**
 * Whether that is Node's own. Only a preload of `NODE_OPTIONS` runs before the worker loads, and
 * one may replace it, or wrap it under its name, so with any preload, quoted or not, it is not
 * taken for Node's. Node takes a flag with quotes or backslashes inside its name, as
 * `--im"port"=…`, so those go before the test.
 */
const NODE_OWN =
  ![process.env["NODE_OPTIONS"] ?? "", ...process.execArgv].some((flags) =>
    /--(?:import|require|loader|experimental-loader)\b|(?:^|[\s"'])-r(?:[=\s"']|$)/.test(
      flags.replaceAll(/["\\]/g, ""),
    ),
  ) &&
  (NODE_FORMATTER === undefined ||
    (isFunction(NODE_FORMATTER) &&
      NODE_FORMATTER.name === "ErrorPrepareStackTrace" &&
      Function.prototype.toString.call(NODE_FORMATTER).includes("internalPrepareStackTrace")));

/** A stack as V8 writes it, `at file:line:column` for each frame, which `parseStack` reads. */
function plainStack(_error: Error, frames: NodeJS.CallSite[]): string {
  return frames
    .map(
      (f) => `    at ${f.getScriptNameOrSourceURL()}:${f.getLineNumber()}:${f.getColumnNumber()}`,
    )
    .join("\n");
}

/**
 * The drawing as the library's `toJSON` writes it, or why it is not written. It is written only
 * when the build reported no error and `lint` checked the whole drawing, when every value of it
 * is plain data, when every file it names is found from the drawing file's folder inside the
 * project, and when `fromJSON` reads the bytes back as a drawing `toJSON` writes as the same bytes.
 */
export function jsonOf(
  library: Library,
  drawing: Drawing,
  diagnostics: readonly BuildDiagnostic[],
  file: string,
  root: string,
): NonNullable<WorkerResult["drawingJson"]> {
  if (diagnostics.some((d) => d.severity === "error")) {
    return { error: "The build reported errors, so the drawing is not written as JSON" };
  }

  if (diagnostics.some((d) => d.rule === "check-capped")) {
    return {
      error:
        "lint stopped before the end of the drawing (check-capped), so the drawing is not written as JSON",
    };
  }

  if (library.toJSON === undefined || library.fromJSON === undefined) {
    return {
      error:
        "The copy of tsdraft this drawing imports is from before toJSON and fromJSON and cannot write the drawing as JSON. Update it",
    };
  }

  const problem = notPortable(drawing, file, root);

  if (problem !== undefined) return { error: `${problem}, so the drawing is not written as JSON` };

  try {
    const json = library.toJSON(drawing);

    if (library.toJSON(library.fromJSON(json)) !== json) {
      return {
        error:
          "The drawing's JSON reads back as another drawing, so the drawing is not written as JSON",
      };
    }

    return { json };
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return { error: `The drawing cannot be written as JSON that reads back: ${reason}` };
  }
}

/**
 * The drawing as the library's `toDXF` writes it, or why it is not written: only when the build
 * reported no error and `lint` checked the whole drawing, as `toDXF` itself refuses otherwise.
 */
export function dxfOf(
  library: Library,
  drawing: Drawing,
  diagnostics: readonly BuildDiagnostic[],
): NonNullable<WorkerResult["dxf"]> {
  if (diagnostics.some((d) => d.severity === "error")) {
    return { error: "The build reported errors, so no DXF is written" };
  }

  if (diagnostics.some((d) => d.rule === "check-capped")) {
    return {
      error: "lint stopped before the end of the drawing (check-capped), so no DXF is written",
    };
  }

  if (library.toDXF === undefined) {
    return { error: "The copy of tsdraft this drawing imports has no toDXF, so no DXF is written" };
  }

  try {
    return { text: library.toDXF(drawing) };
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return { error: `The drawing cannot be written as DXF: ${reason}` };
  }
}

/**
 * Why the drawing would not read back from its JSON as it is, or would not where it is read, or
 * `undefined`. A value that is not plain data, as a getter, a proxy, a key `Object.keys` does not
 * give, a symbol, a named field of a list or an instance of a class, is written as it reads at that
 * moment, or not at all. A file the drawing names by an absolute path, a URL or a drive, or by a
 * path that leads out of the project as written or through a link, is found only on this machine.
 * Each object is looked at once, however many times the drawing holds it.
 */
function notPortable(drawing: Drawing, file: string, root: string): string | undefined {
  const seen = new Set<object>();
  const left: { readonly value: unknown; readonly at: string }[] = [{ value: drawing, at: "" }];
  const project = realOf(root);

  const named = (path: string, at: string): string | undefined => {
    const slashed = path.replaceAll("\\", "/");
    const shown = `The drawing names ${JSON.stringify(path)} at ${at}`;

    if (slashed.startsWith("/") || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(slashed)) {
      return `${shown}, an absolute path, a URL or a drive, which is found only on this machine`;
    }

    if (
      !within(root, resolve(dirname(file), slashed)) ||
      !within(project, followed(file, slashed))
    ) {
      return `${shown}, which leads out of the project folder ${root}`;
    }

    return undefined;
  };

  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const { value, at } = next;

    if (!isObject(value) || seen.has(value)) continue;
    seen.add(value);
    const where = at || "its top";

    if (types.isProxy(value))
      return `The drawing holds a proxy at ${where}, which is not plain data`;
    const list = Array.isArray(value);
    const kind = Object.getPrototypeOf(value);

    if (list ? kind !== Array.prototype : kind !== Object.prototype && kind !== null) {
      return `The drawing holds an object that is not plain data at ${where}`;
    }

    for (const key of Reflect.ownKeys(value)) {
      if (!isString(key))
        return `The drawing holds a symbol key at ${where}, which is not plain data`;

      if (list && key === "length") continue;

      if (
        list &&
        !(String(Number(key)) === key && Number(key) >= 0 && Number(key) < value.length)
      ) {
        return `The drawing holds the list ${where} with a field ${JSON.stringify(key)}, which its JSON would not hold`;
      }

      const there = list ? `${at}[${key}]` : at === "" ? key : `${at}.${key}`;
      const field = Object.getOwnPropertyDescriptor(value, key);

      if (field === undefined || !field.enumerable || !("value" in field)) {
        return `The drawing holds ${there} as a getter or a hidden field, which its JSON would not hold as it reads`;
      }

      left.push({ value: field.value, at: there });
    }

    const problem =
      "kind" in value &&
      (value.kind === "image" || value.kind === "underlay") &&
      "path" in value &&
      isString(value.path)
        ? named(value.path, `${at}.path`)
        : undefined;

    if (problem !== undefined) return problem;
  }

  // A linetype's shape file, under any name a copy of tsdraft gives its shape: `glyph`, or
  // `OLDER_SHX.glyph` in a copy from before the SHX names.
  for (const [i, linetype] of (drawing.linetypes ?? []).entries()) {
    const given: LinetypeFields | null | undefined = linetype;
    const marks = given?.marks;

    for (const [j, m] of (Array.isArray(marks) ? marks : []).entries()) {
      const mark: MarkFields | null | undefined = m;
      const shx = mark?.file;

      const problem = isString(shx) ? named(shx, `linetypes[${i}].marks[${j}].file`) : undefined;

      if (problem !== undefined) return problem;
    }
  }

  for (const [i, xref] of (drawing.xrefs ?? []).entries()) {
    const problem = named(xref.path, `xrefs[${i}].path`);

    if (problem !== undefined) return problem;
  }

  return undefined;
}

/** Whether `path` is `folder` or inside it. */
function within(folder: string, path: string): boolean {
  const from = relative(folder, path);

  return from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from);
}

/**
 * Where `path`, with `/` between its parts, leads from the folder of `file` as the file system
 * follows it: one part at a time, each link followed before a `..` after it is taken. A part that
 * is not there is taken as it is written.
 */
function followed(file: string, path: string): string {
  let at = realOf(dirname(file));

  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    at = part === ".." ? dirname(at) : realOf(join(at, part));
  }

  return at;
}

/** The real path of `path`, or of the nearest folder above it that is there, with the rest after it. */
function realOf(path: string): string {
  const rest: string[] = [];

  for (let at = path; ; at = dirname(at)) {
    try {
      return join(realpathSync(at), ...rest);
    } catch {
      if (dirname(at) === at) return path;
      rest.unshift(basename(at));
    }
  }
}
