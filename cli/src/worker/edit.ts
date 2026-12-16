// Builds an edit file into a plan. The preview process receives the plan as data.
import { realpathSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import type { CallSite, DrawingRead, Edit, EditFile, XrefReads as GivenXrefReads } from "tsdraft";
import type { BuildError } from "../state.ts";
import { fileVersion } from "../version.ts";
import { isFunction, isObject, isString } from "../guards.ts";
import { standardFontFiles } from "../font-files.ts";
import { editXrefs, XREFS_NOT_TAKEN } from "../xref-reads.ts";
import {
  type BuildRequest,
  type EditPlan,
  type WorkerResult,
  type Timings,
  now,
} from "./protocol.ts";
import type { CoreLibrary } from "./library.ts";
import { track, reportRead, findLibrary } from "./imports.ts";
import { READ_FILE, readersOf, type Readers, readFailed } from "./reads.ts";
import { atExport, describe, toPath } from "./errors.ts";

/** An edit file's default export, as `editDrawing` makes it. Matched by shape: tsdraft may be another copy. */
export function isEditFile(value: unknown): value is EditFile {
  if (!isObject(value) || !("build" in value) || !isFunction(value.build)) return false;
  const source = "source" in value ? value.source : undefined;

  return (
    isObject(source) &&
    "file" in source &&
    isString(source.file) &&
    "sha256" in source &&
    isString(source.sha256)
  );
}

/**
 * The build of an edit file: its source found beside it and its edit built, with the read of the
 * source when the edit file asks for it. The pictures are drawn by the process that keeps the
 * reads, from the edit as data, so this answers with the edit and no picture.
 */
export async function buildEdit(
  { file, root, reader: named, cwd }: BuildRequest,
  editFile: EditFile,
  started: number,
): Promise<WorkerResult> {
  const timings: Timings = {};

  const failed = (error: BuildError): WorkerResult => ({
    ...readFailed(file, timings, error.message, error.name),
    error,
  });

  const source = resolve(dirname(file), editFile.source.file);
  track(source, fileVersion(source));

  if (!READ_FILE.test(source))
    return failed(
      atExport(file, `The edit names ${editFile.source.file}, which is not a DXF or a DWG`),
    );
  reportRead("reading");
  const fontFiles = standardFontFiles(editFile.source.standard);
  const readers = await readersOf(source, named, cwd, root, fontFiles);
  let reader;

  try {
    reader = readers.readerOf(extname(source));
  } catch (error) {
    if (error instanceof readers.ReaderRefusal) return failed(atExport(file, error.message));
    throw error;
  }

  const only = editFile.source.only;

  const kept = await readers.cache.keep(
    source,
    reader,
    {},
    { geometry: true, ...(only !== undefined && { only }) },
  );

  if ("skipped" in kept) return failed(atExport(file, `${source} was not read: ${kept.skipped}`));
  let found: EditPlan["found"];

  try {
    const real = realpathSync.native(source);
    const { dev, ino } = statSync(real, { bigint: true });
    found = { real, file: `${dev}:${ino}` };
  } catch (error) {
    return failed(
      atExport(
        file,
        `${source} was not read: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
  }

  let edit: Edit;

  try {
    // Only a function that names the xrefs is given them, as the render reads them.
    const xrefs =
      editFile.takesXrefs === true
        ? await xrefsOfSource(source, kept.read(), readers)
        : XREFS_NOT_TAKEN;

    reportRead("read");
    edit = editFile.build(() => readers.measured(kept.read()), xrefs);
  } catch (thrown) {
    timings.load = now() - started;

    return failed(describe(thrown, root));
  }

  timings.load = now() - started;
  const { library, entry } = await findLibrary(file);

  const calls = edit.statements.map((_, i): CallSite | null => {
    const call = library.statementCall?.(edit, i);

    return call === undefined ? null : { ...call, file: toPath(call.file) };
  });

  return {
    ...readFailed(file, timings, ""),
    ok: true,
    error: null,
    library: entry,
    // SAFETY: an Edit is plain data, so its copy through JSON is the same Edit.
    plan: {
      root,
      fontFiles,
      source,
      sheets: (editFile.source.sheets ?? []).map((sheet) => resolve(dirname(file), sheet)),
      found,
      edit: JSON.parse(JSON.stringify(edit)) as Edit,
      calls,
    },
  };
}

/**
 * The reads of an edit's source's xrefs, as `editXrefs` gives them, by the command's own copy of
 * tsdraft, which reads them for the pictures, each file read watched.
 */
async function xrefsOfSource(
  source: string,
  read: DrawingRead,
  readers: Readers,
): Promise<GivenXrefReads> {
  // SAFETY: the command's own copy of tsdraft has each function Library names.
  const library = (await import("tsdraft")) as CoreLibrary;

  return editXrefs(library, source, read, readers, (path) => track(path, fileVersion(path)));
}
