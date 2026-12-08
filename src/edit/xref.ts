// A new path for an xref of the file: the xref it names, and the refusals the read can tell.
import { layerKey } from "../layers.ts";
import { canonicalHandle, type DrawingRead, type ReadXref } from "../read/model.ts";
import { xrefPathProblem } from "../rules.ts";
import type { ChangeProblem } from "./lint-change.ts";
import type { Edit, EditStatement } from "./model.ts";

/** The most characters a handle has: 16 hex digits, 64 bits. */
const LONGEST_HANDLE = 16;

/**
 * A read's xrefs and blocks by their names' keys, and how many of them each block record's handle
 * names, made once for each read.
 */
interface XrefIndex {
  readonly xrefs: ReadonlyMap<string, readonly ReadXref[]>;
  readonly blocks: ReadonlySet<string>;
  readonly records: ReadonlyMap<string, number>;
}

const indexes = new WeakMap<DrawingRead, XrefIndex>();

function xrefIndex(read: DrawingRead): XrefIndex {
  const held = indexes.get(read);

  if (held !== undefined) return held;
  const xrefs = new Map<string, ReadXref[]>();
  const records = new Map<string, number>();

  const count = (handle: string | undefined): void => {
    if (handle === undefined || handle.length > LONGEST_HANDLE) return;
    const h = canonicalHandle(handle);
    records.set(h, (records.get(h) ?? 0) + 1);
  };

  for (const x of read.xrefs) {
    const key = layerKey(x.name);
    const list = xrefs.get(key);

    if (list) list.push(x);
    else xrefs.set(key, [x]);
    count(x.handle);
  }

  for (const b of read.blocks) count(b.handle);
  const index = { xrefs, blocks: new Set(read.blocks.map((b) => layerKey(b.name))), records };
  indexes.set(read, index);

  return index;
}

/** Each xref of the file named `name`, compared as the leading CAD app compares block names. */
export function xrefsNamed(read: DrawingRead, name: string): readonly ReadXref[] {
  return xrefIndex(read).xrefs.get(layerKey(name)) ?? [];
}

/** The one xref a statement names, when the file holds it once and its own, or undefined. */
export function xrefOf(
  read: DrawingRead,
  statement: Extract<EditStatement, { kind: "xref" }>,
): ReadXref | undefined {
  const found = xrefsNamed(read, statement.name);

  return found.length === 1 && !found[0]!.name.includes("|") ? found[0] : undefined;
}

/**
 * What is wrong with a path an edit gives an xref, or undefined: the rules of an xref's path in a
 * drawing, but for an absolute path, which a firm's own file may hold, and two of the editor's own.
 * It writes only a path that ends in `.dwg`, the file it names, and none that starts or ends with
 * a space, which the leading CAD app loads but which is most likely a slip.
 */
export function xrefPathChangeProblem(path: string): string | undefined {
  const problem = xrefPathProblem(path, { absolute: true });

  if (problem !== undefined) return problem;

  if (!/\.dwg$/i.test(path))
    return "The path does not end in .dwg. The leading CAD app's own change of a path adds .dwg to one that does not, and so does a load of the file, so the edit writes the path with it";

  if (path.trim() !== path)
    return "The path starts or ends with a space. The leading CAD app loads such a path, but the edit writes none, as the space is most likely a slip";

  return undefined;
}

/** The refusal of anything else in an edit that gives an xref a new path. */
export const XREF_ALONE =
  "An edit that gives an xref a new path holds nothing else: put the new paths in an edit of their own, and the other changes in another";

/** The refusal of sheets named by an edit that gives an xref a new path. */
export const XREF_NO_SHEETS =
  "An edit that gives an xref a new path names no sheets: the new path is checked in the file's bytes, and tsdraft draws no picture for it. Render the written copy to look at it";

/** The refusal of an edit that gives an xref a new path under the name of an earlier edit with additions. */
export const xrefAloneNamed = (name: string): string =>
  `The file holds the additions of an earlier edit named ${JSON.stringify(name)}, which an edit of that name replaces, and an edit that gives an xref a new path holds nothing else: give it a name of its own`;

/** The refusal of an xref whose BLOCK states more than one path, in `lintEdit` and the writer. */
export const xrefPathsMessage = (name: string, paths: number): string =>
  `The BLOCK of the xref ${JSON.stringify(name)} states ${paths} paths, so the edit cannot tell which one CAD programs load`;

/** The problems of a new path for an xref. */
export function xrefChangeProblems(
  read: DrawingRead,
  statement: Extract<EditStatement, { kind: "xref" }>,
): ChangeProblem[] {
  const error = (message: string): ChangeProblem => ({
    rule: "edit-xref",
    severity: "error",
    message,
  });

  const name = JSON.stringify(statement.name);
  const index = xrefIndex(read);
  const found = xrefsNamed(read, statement.name);

  if (found.length === 0) {
    const block = index.blocks.has(layerKey(statement.name));

    return [
      error(
        block ? `${name} is a block of the file, not an xref` : `The file holds no xref ${name}`,
      ),
    ];
  }

  if (found.length > 1) return [error(`The file holds ${found.length} xrefs named ${name}`)];
  const xref = found[0]!;

  if (xref.name.includes("|"))
    return [
      error(
        `${name} is an xref nested in ${JSON.stringify(xref.name.slice(0, xref.name.indexOf("|")))}: its path belongs to the file that attaches it, so edit that file`,
      ),
    ];

  if (xref.handle === undefined) return [error(`The file holds no record of the xref ${name}`)];

  if (xref.handle.length > LONGEST_HANDLE)
    return [error(`The file names the record of the xref ${name} by no handle a file can hold`)];

  // The editors find the xref's records by its block record's handle, which must be its own.
  if ((index.records.get(canonicalHandle(xref.handle)) ?? 0) > 1)
    return [
      error(
        `The xref ${name} has the block record ${xref.handle}, and so does another xref or block of the file, so the edit cannot tell its records apart from the other's`,
      ),
    ];

  if (xref.path === "")
    return [
      error(
        `The file holds no path for the xref ${name}: an edit replaces the path a file holds, and adds none`,
      ),
    ];

  if (xref.paths !== undefined && xref.paths > 1)
    return [error(xrefPathsMessage(xref.name, xref.paths))];
  const problem = xrefPathChangeProblem(statement.changes.path);

  return problem === undefined ? [] : [error(`${name}: ${problem}`)];
}

/**
 * True when an edit holds only `e.xref`, and each names the path its xref already holds: the writers
 * then give the source's bytes as they are.
 */
export const xrefPathsHeld = (read: DrawingRead, edit: Edit): boolean =>
  edit.statements.length > 0 &&
  edit.statements.every((s) => s.kind === "xref" && xrefOf(read, s)?.path === s.changes.path);
