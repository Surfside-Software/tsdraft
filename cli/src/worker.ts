// Runs one drawing file in a child process of its own, so that a crash, a hang or a changed
// import cannot reach the command, and every build imports fresh code. The parent starts this
// process ahead of time and sends it a file to build; it answers once and exits.
//
// While it waits, the parent may ask it to warm up. It then loads the library ahead and runs
// it once on a drawing of its own, but only the library of the command's own package: the
// one in the folder this file's package is in, by real path. Another copy may print, count
// or loop when it is run, and a build must not differ for having waited. A build takes a
// module loaded ahead only when every file loaded ahead, every link on the way to one and
// every package.json above one is on disk as it was read. Otherwise the process answers
// `stale` and the parent builds in one that loaded nothing.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire, isBuiltin, registerHooks } from "node:module";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { types } from "node:util";
import { Worker } from "node:worker_threads";
import type {
  Block,
  CallSite,
  Diagnostic,
  DimensionPicture,
  DimensionWarning,
  DimensionStyle,
  Drawing,
  DrawingRead,
  Edit,
  EditFile,
  Entity,
  Intent,
  IntentWarning,
  Layout,
  PaperInfo,
  PaperScale,
  PaperUnit,
  ReadEntity,
  ReadPart,
  TextWarning,
  Units,
  Viewport,
  ViewportView,
  Xref,
  XrefDrawings,
  UnderlayPageSizes,
  XrefReads as GivenXrefReads,
} from "tsdraft";
import type {
  BlockSummary,
  Box,
  BuildDiagnostic,
  BuildError,
  DimensionSummary,
  DrawingSummary,
  EditSummary,
  InsertSummary,
  LayerSummary,
  LayoutSummary,
  StandardSummary,
  XrefSummary,
} from "./state.ts";
import { fitted, framed } from "./framed.ts";
import { LEFT_OUT, without } from "./omit.ts";
import { fileVersion } from "./version.ts";
import { isFunction, isNumber, isObject, isString } from "./guards.ts";
import { formatSteps, librarySteps, stripSteps, type Library as OwnLibrary } from "./warmup.ts";
import { fieldsMove, SAVED_FIELD } from "./fields-preview.ts";
import { sheetPreview, type SheetPreview } from "./sheet-preview.ts";
import { projectPlotStyles } from "./plot-styles.ts";
import { projectFontPath, standardFontFiles } from "./font-files.ts";
import { realPath, XREF_NOT_DRAWN } from "./xref-file.ts";
import { hasWorkbook, workbookViews, type WorkbookList } from "./workbooks.ts";
import {
  editXrefs,
  readShown,
  walkXrefs,
  XREFS_NOT_TAKEN,
  XREFS_READ,
  type CachedRead,
  type SheetHint,
} from "./xref-reads.ts";

export interface BuildRequest {
  readonly type: "build";
  readonly file: string;
  /** The project folder: files under it, outside node_modules, are the user's code. */
  readonly root: string;
  /** Draws the layers that do not plot too. */
  readonly drawNoPlot?: boolean;
  /** For a DXF or a DWG: the package that reads it, as `--reader` names it, from `cwd`. */
  readonly reader?: string;
  readonly cwd?: string;
  /**
   * Draws this one rectangle, of model space or of the layout named, in place of the pictures
   * of every space.
   */
  readonly view?:
    | { readonly box: readonly [number, number, number, number]; readonly layout?: string }
    | undefined;
  /** Writes the drawing of a drawing file as `toJSON` gives it, in `drawingJson`. */
  readonly drawingJson?: boolean;
  /** Writes the drawing of a drawing file as `toDXF` gives it, in `dxf`. */
  readonly dxf?: boolean;
  /** The width in pixels its PNGs are drawn at, which `picture-far-from-origin` judges by. */
  readonly width?: number;
  /** Gives the call that drew each entity and viewport, in `calls`, as `tsdraft dev` asks. */
  readonly calls?: boolean;
  /** What the text warnings of a drawing file are held to beside the drawing itself. */
  readonly textCheck?: TextCheck;
}

/**
 * For a drawing file, what `render`'s `--ratio`, `--over`, `--over-skip` and `--leader-layers`
 * give `inspectText`: the scale model space plots at, a DXF it is drawn over, by its absolute
 * path, that file's layers to leave out, and the drawing's layers whose lines are leaders.
 */
export interface TextCheck {
  readonly ratio?: number;
  readonly over?: string;
  readonly overSkip?: readonly string[];
  readonly leaderLayers?: readonly string[];
}

/**
 * Where in the drawing's code each entity and viewport was drawn, as `file:line:column`, the file
 * relative to the project when inside it, or `null` where the builder recorded none. Indexes are
 * those of the drawing's lists, the same in its pictures' `data-entity` and `data-viewport`.
 */
export interface CallTable {
  readonly entities: readonly (string | null)[];
  /** Each layout, by its index in `drawing.layouts`. */
  readonly layouts: readonly {
    readonly name: string;
    readonly entities: readonly (string | null)[];
    readonly viewports: readonly (string | null)[];
    /**
     * When the sheet's picture leaves a viewport out, the index in `viewports` of each one it
     * draws, by its `data-viewport`.
     */
    readonly drawnViewports?: readonly number[];
  }[];
  /** Each sheet's picture, by its name, with the index in `layouts` of the layout it draws. */
  readonly sheets: readonly { readonly name: string; readonly layout: number }[];
}

/** What the build of an edit file gives: its edit, as data, and the file it names. */
export interface EditPlan {
  /** Where the edit's project supplies its fonts. */
  readonly root: string;
  readonly fontFiles: readonly string[];
  /** The file the edit names, by its absolute path. */
  readonly source: string;
  /** The sheets the edit names, which show the file through an xref, by their absolute paths. */
  readonly sheets: readonly string[];
  /** The file the build read for the source: its real path, and its device and inode. */
  readonly found: { readonly real: string; readonly file: string };
  readonly edit: Edit;
  /** The call in the edit file that made each statement, its `file` an absolute path. */
  readonly calls: readonly (CallSite | null)[];
}

/**
 * Asks the process that keeps the reads to draw an edit's pictures. That process loads no
 * drawing file and no module of the user's: it is given the edit as data.
 */
export interface PreviewRequest {
  readonly type: "preview";
  readonly id: number;
  readonly plan: EditPlan;
  readonly drawNoPlot?: boolean;
  readonly view?: BuildRequest["view"];
  readonly width?: number;
  /** Whether to draw the pictures of changes now. Otherwise `ChangesRequest` asks for them. */
  readonly changes?: boolean;
  readonly reader?: string;
  readonly cwd?: string;
}

/**
 * Asks for the changed sheets of a job of `tsdraft write`: each layout of each file named, drawn as
 * it plots from the project, and again with each copy in place of its source, and the pictures of
 * those whose picture differs, or that the project could not draw.
 */
export interface SheetsRequest {
  readonly type: "sheets";
  readonly fontRoot: string;
  readonly fontFiles: readonly string[];
  readonly id: number;
  /** The files whose layouts are drawn, by their paths in the project. */
  readonly files: readonly string[];
  /**
   * Each source of the job whose copy is in place, by its path in the project: the copy's path,
   * and the blocks its edit adds, which a read of the copy keeps apart.
   */
  readonly copies: Readonly<
    Record<
      string,
      {
        readonly copy: string;
        readonly blocks: readonly string[];
        readonly hint?: SheetHint | undefined;
      }
    >
  >;
  /** Each sheet an edit names, by its path, with the sources of the edits that name it. */
  readonly shows: Readonly<Record<string, readonly string[]>>;
  readonly reader?: string;
  readonly cwd?: string;
}

/** A sheet `SheetsRequest` drew, or could not draw. */
export type DrawnSheet =
  | {
      readonly file: string;
      readonly layout: string;
      readonly svg: string;
      readonly workbooks?: WorkbookList;
      /** A workbook may need a new paste without changing the picture of the sheet. */
      readonly unchanged?: true;
    }
  | {
      readonly file: string;
      readonly layout: string | null;
      readonly problem: string;
      /** The source of the edits it is a problem of, where it is of those alone. */
      readonly source?: string;
    };

/** Asks the process that keeps the reads for the pictures of changes of the preview `id`. */
export interface ChangesRequest {
  readonly type: "changes";
  readonly id: number;
}

/**
 * Asks a waiting process to warm up, with the entry of the library to load ahead, if any, and
 * the milliseconds after which the process ends itself if the warm-up has not finished.
 */
export interface WarmRequest {
  readonly type: "warm";
  readonly library: string | null;
  readonly deadline: number;
}

/**
 * `file` is sent as each tracked file is loaded, so a build that never answers still names them.
 * `warmed` says the warming is over, also when a build cut it short, and `kept` whether this
 * process can still build: it cannot once it has loaded more than the library's own files.
 * `held` is every path it will compare with the disk before it builds, with the version it
 * holds, so the parent can tell a build it would refuse without asking it.
 * `stale` answers a build this process must not run.
 */
export type WorkerMessage =
  | { readonly type: "ready"; readonly at: number; readonly key: string }
  | { readonly type: "warmed"; readonly kept: boolean; readonly held: readonly FileVersion[] }
  | { readonly type: "stale"; readonly key: string }
  /** An edit file reads its source and xrefs, which have a read's time limit, until `read`. */
  | { readonly type: "reading"; readonly key: string }
  | { readonly type: "read"; readonly key: string }
  | { readonly type: "file"; readonly key: string; readonly file: FileVersion }
  | { readonly type: "done"; readonly key: string; readonly result: WorkerResult }
  | { readonly type: "previewed"; readonly id: number; readonly result: WorkerResult }
  | { readonly type: "sheeted"; readonly id: number; readonly sheets: readonly DrawnSheet[] }
  | {
      readonly type: "changed";
      readonly id: number;
      /** `null` when that preview is no longer the last. */
      readonly changes: WorkerResult["changes"] | null;
    };

export type FileVersion = readonly [path: string, version: string | null];

export interface WorkerResult {
  readonly ok: boolean;
  /** Files the drawing's standard names, relative to its project. */
  readonly fontFiles?: readonly string[];
  /**
   * The files the build loaded whose real path has no node_modules folder, wherever they are, the
   * drawing file first, and one it failed to find, to watch for changes. Each with its
   * `fileVersion` from just before it was read. A path read at two versions is listed twice. A
   * path through a symlink is listed beside the file it led to, and so is the linked package
   * folder in node_modules that a bare import went through.
   */
  readonly files: readonly FileVersion[];
  readonly timings: Readonly<Timings>;
  readonly drawing: DrawingSummary | null;
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly svg: string | null;
  /** The fonts of the drawing that text in the picture of model space is set in. */
  readonly fonts: readonly string[];
  /** The picture of each layout, in the order of `drawing.layouts`, with its fonts. */
  readonly layouts: readonly {
    readonly name: string;
    readonly svg: string;
    readonly fonts: readonly string[];
    /** For a sheet an edit names, its file: its name is then `<file's name>/<layout>`. */
    readonly file?: string;
    /** Whether the sheet holds nothing, no viewport and no entity, as a file's unused layout. */
    readonly blank?: true;
  }[];
  /** The picture of the rectangle the request asked for, with its fonts, or `null`. */
  readonly view: {
    readonly layout: string | null;
    readonly svg: string;
    readonly fonts: readonly string[];
  } | null;
  /** The color `toSVG` draws each layer in, by layer name. */
  readonly swatches: Readonly<Swatches>;
  readonly error: BuildError | null;
  /** True for a build that failed after `lint` reported errors, which `diagnostics` holds. */
  readonly linted?: boolean;
  /**
   * The entry of the copy of tsdraft that checked and drew the drawing, when it is the library
   * of the command's own package: what the next process may load ahead. `null` otherwise.
   */
  readonly library: string | null;
  /** The modules the build read from disk, and those it took from the ones loaded ahead. */
  readonly modules: { readonly read: number; readonly ahead: number };
  /** For an edit file, before its pictures are drawn: its edit, for the process that keeps reads. */
  readonly plan?: EditPlan;
  /** For an edit file, once drawn: its statements and where each is. */
  readonly edit?: EditSummary;
  /** For an edit file, once drawn: the pictures of what it changes, in the order of `layouts`. */
  readonly changes?: {
    readonly svg: string | null;
    readonly layouts: readonly { readonly name: string; readonly svg: string }[];
  };
  /** For an edit file drawn without them, the preview whose pictures of changes can be asked for. */
  readonly changesLater?: number;
  /**
   * For a drawing file whose build was asked for it: the drawing as `toJSON` writes it, or why
   * it is not written.
   */
  readonly drawingJson?: { readonly json: string } | { readonly error: string };
  /** For a drawing file whose build asked for them, made with a copy of tsdraft that has `callOf`. */
  readonly calls?: CallTable;
  /** For a drawing file whose build was asked for it: the drawing's DXF, or why it is not written. */
  readonly dxf?: { readonly text: string } | { readonly error: string };
}

/** How long each step of a build took, in milliseconds. */
interface Timings {
  load?: number;
  lint?: number;
  inspect?: number;
  dimensions?: number;
  intent?: number;
  svg?: number;
}

/** The fields of a layout the call table reads, as the drawing gives each. */
interface LayoutFields {
  readonly name?: unknown;
  readonly entities?: unknown;
  readonly viewports?: unknown;
}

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

/** The fields of a thrown value that the worker reads, as the file gives each. */
interface ThrownFields {
  readonly name?: unknown;
  readonly code?: unknown;
  readonly url?: unknown;
  readonly diagnostics?: unknown;
}

/** The fields of a linetype and of its marks that the worker reads, as the drawing gives each. */
interface LinetypeFields {
  readonly marks?: unknown;
}

interface MarkFields {
  readonly file?: unknown;
}

/** The fields of an image or underlay that the worker reads, as the drawing gives each. */
interface PictureEntityFields {
  readonly kind?: unknown;
  readonly path?: unknown;
  readonly pixels?: unknown;
  readonly page?: unknown;
  readonly pageSize?: unknown;
}

/** The exports of a drawing file that a build reads, each as the file gives it. */
interface DrawingModule {
  readonly default?: unknown;
  readonly xrefs?: unknown;
  readonly intent?: unknown;
  readonly standard?: unknown;
}

/** What the `xrefs` export gives for one xref: a drawing, or `{ drawing, xrefs }`. */
type GivenXref = Drawing | GivenDrawing;

interface GivenDrawing extends PictureFiles {
  readonly drawing: Drawing;
  /** What is given for the xrefs of `drawing`. */
  readonly xrefs?: GivenXrefs;
}

/** What the `xrefs` export gives: a drawing, or `{ drawing, xrefs }`, by an xref's name. */
type GivenXrefs = Readonly<Record<string, GivenXref>>;

/** The files of a drawing's images and of its underlays' pages, for the pictures. */
interface PictureFiles {
  images?: Readonly<Record<string, Uint8Array>>;
  underlays?: Readonly<Record<string, Readonly<Record<string, Uint8Array>>>>;
}

/**
 * The shape files a drawing's linetypes name, for `lint` and the pictures: as `shx`, or as
 * `shapes` to a copy of tsdraft from before the SHX names.
 */
interface ShxFiles extends OlderShxFiles {
  shx?: Readonly<Record<string, Uint8Array>>;
}

/** The names a copy of tsdraft from before the SHX names gives what `ShxNames` names. */
const OLDER_SHX = { key: "shapeFileKey", glyph: "shape", option: "shapes" } as const;

/** The option of shape files of a copy of tsdraft from before the SHX names. */
type OlderShxFiles = { [K in typeof OLDER_SHX.option]?: Readonly<Record<string, Uint8Array>> };

/** The key of a shape file in a copy of tsdraft from before the SHX names. */
type OlderShxKey = { readonly [K in typeof OLDER_SHX.key]?: (file: string) => string };

interface TextOptions {
  checkLeaderTips?: boolean;
  checkTextSize?: boolean;
  drawNoPlot?: boolean;
  xrefs?: GivenXrefs;
  scale?: PaperScale;
  over?: { read: DrawingRead; skipLayers?: readonly string[] };
  leaderLayers?: readonly string[];
}

interface LintOptions extends ShxFiles {
  standard?: unknown;
  xrefs?: GivenXrefs;
  underlays?: Readonly<Record<string, Readonly<Record<string, Uint8Array>>>>;
}

interface PictureOptions extends PictureFiles, ShxFiles {
  margin?: number;
  drawNoPlot?: boolean;
  xrefs?: GivenXrefs;
  layout?: string;
  view?: readonly [number, number, number, number];
}

interface Library extends OlderShxKey {
  /** The call that made a statement of an edit. A copy of tsdraft from before edits has none. */
  readonly statementCall?: (edit: Edit, index: number) => CallSite | undefined;
  /** The call that drew an item of a list. A copy of tsdraft from before it has none. */
  readonly callOf?: (list: readonly object[], index: number) => CallSite | undefined;
  readonly lint: (drawing: Drawing, options?: LintOptions) => Diagnostic[];
  /** A copy of tsdraft from before standards has none, and its `lint` takes no standard. */
  readonly defineStandard?: unknown;
  readonly fromPaper?: (length: number, unit: PaperUnit, scale: PaperScale) => number;
  readonly toSVG: (drawing: Drawing, options?: PictureOptions) => string;
  /** The drawing as canonical JSON, and the drawing read from it. A copy from before them has neither. */
  readonly toJSON?: (drawing: Drawing) => string;
  readonly fromJSON?: (json: string) => Drawing;
  readonly toDXF?: (drawing: Drawing) => string;
  /**
   * The key a shape file is found by. A copy of tsdraft from before the SHX names has
   * `OLDER_SHX.key` in its place, and one from before shapes has neither.
   */
  readonly shxFileKey?: (file: string) => string;
  /** Where an underlay's page goes. A copy of tsdraft from before underlays has none. */
  readonly underlayCorners?: unknown;
  /** A PDF page's size in inches. A copy of tsdraft from before it has none. */
  readonly pdfPageSize?: (
    bytes: Uint8Array,
    page: string | number,
  ) => readonly [number, number] | undefined;
  /** A raster file's pixels. A copy of tsdraft from before images has none. */
  readonly rasterSize?: (bytes: Uint8Array) => [number, number] | undefined;
  /** What is wrong with the text as it plots. A copy of tsdraft from before it has none. */
  readonly inspectText?: (drawing: Drawing, options?: TextOptions) => TextWarning[];
  /** What the dimensions measure. A copy of tsdraft from before it has none. */
  readonly inspectDimensions?: (
    drawing: Drawing,
    options?: { drawNoPlot?: boolean; xrefs?: GivenXrefs },
  ) => DimensionWarning[];
  /** Where the drawing does not hold to its intent. A copy of tsdraft from before it has none. */
  readonly checkIntent?: (drawing: Drawing, intent: Intent) => IntentWarning[];
  /** What a viewport shows, and the papers. A copy of tsdraft from before layouts has neither. */
  readonly viewportView?: (viewport: Viewport, paperUnits: PaperUnit, units: Units) => ViewportView;
  readonly PAPERS?: Readonly<Record<string, PaperInfo>>;
  /** The fonts a text style may have. A copy of tsdraft from before text styles has none. */
  readonly FONTS?: Readonly<Record<string, { readonly family: string }>>;
  readonly textFontOf?: typeof import("tsdraft").textFontOf;
  /** The layout of a name, as `toSVG` finds it. A copy of tsdraft from before it has none. */
  readonly findLayout?: (drawing: Drawing, name: string) => Layout | undefined;
  /** The block an insert of a name places. A copy of tsdraft from before blocks has none. */
  readonly findBlock?: (drawing: Drawing, name: string) => Block | undefined;
  /** The xref an insert of a name places. A copy of tsdraft from before xrefs has none. */
  readonly findXref?: (drawing: Drawing, name: string) => Xref | undefined;
  /**
   * What the pictures draw of the drawings given for the xrefs. A copy of tsdraft from before
   * attachments has none, and draws no reference of a referenced drawing.
   */
  readonly drawnXrefs?: (drawing: Drawing, xrefs: GivenXrefs) => GivenXrefs;
  /** A dimension's style and what it draws. A copy of tsdraft from before dimensions has neither. */
  readonly findDimensionStyle?: (drawing: Drawing, name: string) => DimensionStyle | undefined;
  /** An older copy throws for a kind of dimension it does not know, which the caller catches. */
  readonly dimensionPicture?: (dimension: Dimension, style: DimensionStyle) => DimensionPicture;
}

// The streams' own `write`, which a drawing file may replace on `process.stdout` and
// `process.stderr`: the process writes through these to know its output has left it.
const [writeOut, writeErr] = [process.stdout.write, process.stderr.write];

/** The streams themselves, which a drawing may replace, end or cork. */
const [stdout, stderr] = [process.stdout, process.stderr];

// The IPC send primitive, captured before the drawing file can replace it or `process.send`.
// SAFETY: a child forked with IPC has Node's private `_send`, which `process.send` itself calls,
// so this depends on Node internals. Once the channel has closed, `_send` throws Node's internal
// assertion rather than returning false as `process.send` does.
const sendProcess = (
  process as NodeJS.Process & {
    _send: (
      message: WorkerMessage,
      handle: undefined,
      options: { readonly swallowErrors: boolean },
      callback?: () => void,
    ) => boolean;
  }
)._send.bind(process);

/** The key of this process's protocol, which user code never sees sent. */
const key = randomUUID();

/** Sends the worker's own protocol message, whatever the drawing file does to `process`. */
function say(message: WorkerMessage, callback?: () => void): void {
  sendProcess(message, undefined, { swallowErrors: false }, callback);
}

// Deep enough that a drawing calling helpers several levels down still has its own frame.
Error.stackTraceLimit = 100;

// Every builder the drawing file makes records the call that draws each entity, for `call`.
Object.assign(globalThis, { TSDRAFT_RECORD_CALLS: true });

/**
 * This command's own code and the library beside it, built and as source, which are never the
 * user's code.
 */
const ownCode = ["./", "../../dist/", "../../src/"].map((folder) =>
  fileURLToPath(new URL(folder, import.meta.url)),
);

/**
 * The entries of the library of the command's own package, built and as source: the package
 * is the folder two above this file, by its real path, whatever its package.json says.
 */
const ownEntries = ["dist/index.js", "src/index.ts"].map((entry) =>
  join(realpathSync.native(fileURLToPath(new URL("../..", import.meta.url))), entry),
);

/** Each module URL the build loaded. */
const loaded = new Set<string>();

/** The files each file imported, by the importer's path. */
const imported = new Map<string, string[]>();

/** Each tracked path the build read, with every version it was read at. */
const read = new Map<string, Set<string | null>>();

/** An import of a module loaded ahead: where it led, and the link it went through, if any. */
interface AheadImport {
  readonly url: string;
  readonly path: string;
  readonly link: FileVersion | undefined;
}

/** Each module loaded ahead of the build, by its URL, with its version from before it was read. */
const ahead = new Map<
  string,
  { readonly path: string; readonly version: string | null; readonly imports: AheadImport[] }
>();

/**
 * Each path an import of a module loaded ahead named, with its version from before it was
 * followed. A version names the file the path leads to, so it covers every link on the way.
 */
const links = new Map<string, string | null>();

/** Each package.json Node may have read for a module loaded ahead, with its version before. */
const scopes = new Map<string, string | null>();

/**
 * False once something loaded ahead was reached other than by a path, such as a package or a
 * part of Node, or failed to load. What this process holds can then not be told from its files.
 */
let closed = true;

/** True from the moment a build is asked for. Before it, every load is one ahead. */
let building = false;

/**
 * The folder of the library being loaded ahead, with a separator at its end. An import that
 * leads outside it, or to a part of Node, is refused before anything of it runs.
 */
let aheadFolder: string | undefined;
const modules = { read: 0, ahead: 0 };

/** While what a kept process keeps is made, each path it reads, to tell later that it is current. */
let collecting: FileVersion[] | undefined;

/** Notes a version of a path the build depends on, and tells the parent at once. */
function track(path: string, version: string | null): void {
  if (collecting) {
    collecting.push([path, version]);

    return;
  }

  let versions = read.get(path);

  if (!versions) read.set(path, (versions = new Set()));

  if (versions.has(version)) return;
  versions.add(version);
  say({ type: "file", key, file: [path, version] });
}

/** Notes every package.json above a path, and above the file it leads to, before Node reads one. */
function scope(path: string): void {
  let real = path;

  try {
    real = realpathSync.native(path);
  } catch {
    // Missing: Node will say so.
  }

  for (const start of new Set([path, real])) {
    for (let dir = dirname(start); ; dir = dirname(dir)) {
      const manifest = join(dir, "package.json");

      if (!scopes.has(manifest)) scopes.set(manifest, fileVersion(manifest));

      if (dir === dirname(dir)) break;
    }
  }
}

// This file's own, which Node has just read.
scope(fileURLToPath(import.meta.url));

/**
 * Counts a module loaded ahead, and all it imports, as loaded by the build, with the versions
 * they were read at: the build runs them as if it had read them now.
 */
function claim(url: string): void {
  const module = ahead.get(url);

  if (!module || loaded.has(url)) return;
  loaded.add(url);
  modules.ahead++;

  if (tracked(module.path)) track(module.path, module.version);

  for (const { url: to, path, link } of module.imports) {
    if (link) track(...link);
    const list = imported.get(module.path);

    if (list) list.push(path);
    else imported.set(module.path, [path]);
    claim(to);
  }
}

/**
 * Whether a file loaded ahead, a path that led to one or a package.json above one is no
 * longer as it was read.
 */
function stale(): boolean {
  if (!closed) return true;

  for (const { path, version } of ahead.values()) if (fileVersion(path) !== version) return true;

  for (const [path, version] of links) if (fileVersion(path) !== version) return true;

  if (ahead.size === 0) return false;

  for (const [path, version] of scopes) if (fileVersion(path) !== version) return true;

  return false;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // A path through a symlink: its version names the target, so pointing it elsewhere counts.
    // A bare import goes through the package's folder in node_modules, often a workspace link.
    const parent = context.parentURL?.startsWith("file:") ? context.parentURL : undefined;
    const byPath = /^(\.{0,2}\/|file:)/.test(specifier);

    const asked = !parent
      ? undefined
      : byPath
        ? fileURLToPath(new URL(specifier, parent))
        : packageFolder(specifier, fileURLToPath(parent));

    const version = asked === undefined ? null : fileVersion(asked);

    if (!building) {
      if (parent && byPath) {
        scope(asked!);

        if (!links.has(asked!)) links.set(asked!, version);
      } else closed = false;
    }

    const result = nextResolve(specifier, context);

    if (!building && aheadFolder !== undefined && !inside(result.url, aheadFolder)) {
      closed = false;
      throw new Error(`The library imports ${specifier}, which is not one of its own files`);
    }

    if (parent && result.url.startsWith("file:")) {
      const path = fileURLToPath(result.url);

      const link: FileVersion | undefined =
        asked !== undefined && path !== asked && tracked(path) ? [asked, version] : undefined;

      if (!building) {
        ahead.get(parent)?.imports.push({ url: result.url, path, link });

        return result;
      }

      if (link) track(...link);
      // Every file a file imports, also through an alias that names no folder to watch.
      const importer = fileURLToPath(parent);
      const list = imported.get(importer);

      if (list) list.push(path);
      else imported.set(importer, [path]);
      claim(result.url);
    }

    return result;
  },
  load(url, context, nextLoad) {
    if (!building) {
      if (url.startsWith("file:")) {
        const path = fileURLToPath(url);
        scope(path);
        ahead.set(url, { path, version: fileVersion(path), imports: [] });
      } else closed = false;
    } else if (url.startsWith("file:") && !loaded.has(url)) {
      loaded.add(url);
      modules.read++;
      const path = fileURLToPath(url);

      if (tracked(path)) track(path, fileVersion(path));
    }

    return nextLoad(url, context);
  },
});

/** Whether a module's URL is a file in a folder, by its real path. */
function inside(url: string, folder: string): boolean {
  if (!url.startsWith("file:")) return false;

  try {
    return realpathSync.native(fileURLToPath(url)).startsWith(folder);
  } catch {
    return false;
  }
}

/** Where Node looks for a bare import's package: the nearest `node_modules/<name>` that exists. */
function packageFolder(specifier: string, parent: string): string | undefined {
  const name = /^((?:@[^/:]+\/)?[^/:#.][^/:]*)(?:\/|$)/.exec(specifier)?.[1];

  if (!name || isBuiltin(specifier)) return undefined;

  for (let dir = dirname(parent); ; dir = dirname(dir)) {
    const folder = join(dir, "node_modules", name);

    if (existsSync(folder)) return folder;

    if (dir === dirname(dir)) return undefined;
  }
}

const now = () => performance.timeOrigin + performance.now();

let request: BuildRequest | undefined;
let warming: Promise<void> | undefined;

/**
 * The previews asked for, one after another. A process asked for one keeps the reads and the
 * pictures for the next, and never builds a drawing file.
 */
let previews: Promise<void> | undefined;

process.on(
  "message",
  (message: BuildRequest | WarmRequest | PreviewRequest | ChangesRequest | SheetsRequest) => {
    if (message.type === "sheets") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(async () => {
        const sheets = await drawSheets(message).catch((cause: unknown): DrawnSheet[] =>
          message.files.map((file) => ({
            file,
            layout: null,
            problem: `The sheets could not be drawn: ${cause instanceof Error ? cause.message : String(cause)}`,
          })),
        );

        say({ type: "sheeted", id: message.id, sheets });
      });

      return;
    }

    if (message.type === "changes") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(() => {
        let changes: WorkerResult["changes"] | null = null;

        try {
          changes = lastChanges?.id === message.id ? lastChanges.draw() : null;
        } catch {
          // Drawn as the edited pictures were, which did not throw: none is given.
        }

        say({ type: "changed", id: message.id, changes });
      });

      return;
    }

    if (message.type === "preview") {
      if (request || warming) return;
      previews = (previews ?? Promise.resolve()).then(async () => {
        const result = await preview(message).catch((cause: unknown) =>
          readFailed(
            message.plan.source,
            {},
            `The pictures of the edit could not be drawn: ${cause instanceof Error ? cause.message : String(cause)}`,
            "PictureError",
          ),
        );

        say({ type: "previewed", id: message.id, result });
      });

      return;
    }

    if (request || previews) return;

    if (message.type === "warm") {
      warming ??= warm(message.library, message.deadline);

      return;
    }

    request = message;
    void (warming ?? Promise.resolve()).then(() => {
      building = true;

      if (stale()) {
        say({ type: "stale", key }, leave);

        return;
      }

      void build(message).then((result) => {
        say({ type: "done", key, result }, leave);
      });
    });
  },
);

/** Ends this process and, where it leads one, its process group. */
function endSelf(): void {
  try {
    if (process.platform !== "win32") process.kill(-process.pid, "SIGKILL");
  } catch {
    // Not a process group of its own: it still ends itself below.
  }

  process.kill(process.pid, "SIGKILL");
}

process.once("disconnect", endSelf);

say({ type: "ready", at: now(), key });

/**
 * Ends this process once all it wrote has left it: a build's log is whole. It then ends at
 * once, with nothing left to save. A stream the drawing ended, destroyed or corked is not
 * waited for, and the process ends within a second whatever the drawing did to its streams.
 */
function leave(): void {
  const end = () => process.kill(process.pid, "SIGKILL");
  setTimeout(end, 1_000);

  const flush = (stream: NodeJS.WriteStream, write: typeof writeOut, then: () => void): void => {
    if (stream.writableEnded || stream.destroyed || stream.writableCorked > 0) return then();

    try {
      write.call(stream, "", "utf8", () => then());
    } catch {
      then();
    }
  };

  flush(stdout, writeOut, () => flush(stderr, writeErr, end));
}

/**
 * A thread that ends this process when a warm-up has not said it is done by the deadline,
 * or when the parent is gone, however long the build then runs. It runs apart from the
 * process's own thread, which a step that never returns would hold.
 */
const WATCHDOG = `const { workerData: { state, end, ppid } } = require("node:worker_threads");
for (;;) {
  if (process.ppid !== ppid) {
    try {
      if (process.platform !== "win32") process.kill(-process.pid, "SIGKILL");
    } catch {
      // Not a process group of its own: it still ends itself below.
    }
    process.kill(process.pid, "SIGKILL");
  }

  if (Atomics.load(state, 0) === 1 && performance.now() > Number(Atomics.load(end, 0)))
    process.kill(process.pid, "SIGKILL");
  // Often while a warm-up has a deadline, and rarely otherwise, as an idle worker may wait all day.
  const armed = Atomics.load(state, 0);
  Atomics.wait(state, 0, armed, armed === 1 ? 50 : 500);
}`;

const watchdogMemory = new SharedArrayBuffer(16);
const watchdogState = new Int32Array(watchdogMemory, 0, 1);
const watchdogEnd = new BigInt64Array(watchdogMemory, 8, 1);

new Worker(WATCHDOG, {
  eval: true,
  workerData: { state: watchdogState, end: watchdogEnd, ppid: process.ppid },
  stdout: true,
  stderr: true,
}).unref();

/** Arms the watchdog for a warm-up, and gives the function that tells it the warm-up is done. */
function watch(deadline: number): () => void {
  Atomics.store(watchdogEnd, 0, BigInt(Math.ceil(performance.now() + deadline)));
  Atomics.store(watchdogState, 0, 1);
  Atomics.notify(watchdogState, 0);

  return () => {
    Atomics.store(watchdogState, 0, 0);
    Atomics.notify(watchdogState, 0);
  };
}

/**
 * Warms this process for the build to come. It stops between two steps once a build is asked
 * for, and no failure of a step matters: the build then finds less of the code compiled.
 * Nothing a step writes is kept, since a build's log is what the drawing file wrote.
 */
async function warm(library: string | null, deadline: number): Promise<void> {
  const done = watch(deadline);

  const unwritten: typeof writeOut = (...given: unknown[]): boolean => {
    const written = given.at(-1);

    if (isFunction(written)) written();

    return true;
  };

  process.stdout.write = process.stderr.write = unwritten;
  const steps = [...stripSteps];

  try {
    if (library !== null && ownEntries.includes(library)) {
      // The library is its folder: a file from elsewhere is one this process cannot answer for.
      aheadFolder = dirname(library) + sep;
      const loadedAhead: OwnLibrary = await import(pathToFileURL(library).href);
      steps.push(...librarySteps(loadedAhead));
    }
  } catch {
    closed = false;
  }

  aheadFolder = undefined;

  for (const step of [...steps, ...formatSteps]) {
    if (request) break;

    try {
      step();
    } catch {
      // A step that fails leaves the build less warm.
    }

    // Lets a request that has come be seen.
    await new Promise((resolve) => setImmediate(resolve));
  }

  [process.stdout.write, process.stderr.write] = [writeOut, writeErr];
  done();

  const held: FileVersion[] = [
    ...[...ahead.values()].map(({ path, version }): FileVersion => [path, version]),
    ...links,
    ...(ahead.size === 0 ? [] : scopes),
  ];

  say({ type: "warmed", kept: closed, held });
}

/** A file a reader reads, which the command draws as the leading CAD app shows it. */
export const READ_FILE = /\.(dxf|dwg)$/i;

async function build(request: BuildRequest): Promise<WorkerResult> {
  return READ_FILE.test(request.file) ? buildRead(request) : buildCode(request);
}

/** A process's reads, kept for its life, by the folder they are kept in on disk. */
const caches = new Map<string, InstanceType<typeof import("./read-cache.ts").ReadCache>>();

/**
 * What reads a drawing file and the files it names: the cache of the project's reads, and the
 * reader of each extension, `--reader`'s or the project's.
 */
async function readersOf(
  file: string,
  named: string | undefined,
  cwd: string | undefined,
  root?: string,
  fontFiles?: readonly string[],
) {
  const { findProject, findReaders, readerOrRefuse, ReaderRefusal } = await import("./readers.ts");

  const { cacheFolder, ReadCache } = await import("./read-cache.ts");
  const { NOT_LOADED } = await import("./read.ts");
  const at = cwd ?? process.cwd();
  const project = findProject(at, [file]);
  const folder = cacheFolder(project);
  let cache = caches.get(folder);

  if (!cache) caches.set(folder, (cache = new ReadCache(folder)));

  // Never from the drawing's own folder, or a drawing from elsewhere would pick the code that reads it.
  // A file no package reads is refused with the places looked.
  const readerOf = (extension: string) =>
    readerOrRefuse(
      findReaders({ cwd: at, inputs: [file], ...(named !== undefined && { reader: named }) }),
      extension,
    );

  // Keep font measurements out of the disk cache. Another project can read the same file
  // with other fonts, or without any of them.
  const { suppliedFaces } = await import("./fonts.ts");
  const { withTextFonts } = await import("tsdraft");
  const supplied = suppliedFaces(root ?? project ?? at, fontFiles);
  const fonts = supplied.map(({ font }) => font);

  for (const { path } of supplied) track(path, fileVersion(path));

  const measured = (read: DrawingRead) => (fonts.length ? withTextFonts(read, fonts) : read);

  return { cache, readerOf, ReaderRefusal, NOT_LOADED, measured };
}

type Readers = Awaited<ReturnType<typeof readersOf>>;

type CoreLibrary = typeof import("tsdraft") & Library;

/** What the pictures of a read file are drawn with, and what was found out on the way. */
interface ReadContext {
  /** The options of `readPicture`: the reads of the xrefs, the page sizes, images and shapes. */
  readonly options: Omit<Parameters<CoreLibrary["readPicture"]>[1] & object, "layout" | "view">;
  /** The drawing the picture of the read is made from. */
  readonly shown: Drawing;
  /** The warnings of the picture, and of the files it could not read. */
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly fontsOf: (svg: string) => string[];
  /** Each xref of the file read, by its name, with the file it was found as, by its path. */
  readonly found: ReadonlyMap<string, string>;
}

/**
 * How a read file's xrefs are read. Each is found in the project, from the path the host holds;
 * these then say what is read for it.
 */
interface XrefReads {
  /** Identify frames on the sheets of a write, including those inside attachments. */
  readonly oleObjects?: boolean;
  /** The file read for a file of the project, such as its edited copy. */
  readonly fileFor?: (path: string) => string;
  /** A read given for a file of the project, such as an edit's edited read, in place of its own. */
  readonly readFor?: (path: string) => DrawingRead | undefined;
  /** The blocks a file's read keeps apart (`ReadOptions.blocks`). */
  readonly blocksFor?: (path: string) => readonly string[] | undefined;
  readonly hintFor?: (path: string, areas: ReadPart["areas"]) => SheetHint | undefined;
  /**
   * Reads each xref of the host's model space by the areas the host's layouts show of it, and
   * leaves out one that no layout shows. An xref a layout's paper or a block inserts is read whole.
   */
  readonly byArea?: boolean;
}

/** A page or its PNG can change at either its named path or the target of a link. */
function readPageFile(at: string): Uint8Array | null {
  track(at, fileVersion(at));

  try {
    const real = realpathSync(at);

    if (real !== at) track(real, fileVersion(real));
  } catch {
    // A missing file has no file behind it.
  }

  return readNamed(at);
}

/** A relative PDF path starts at the drawing that places the page, including an attachment. */
function pageSizesOf(
  library: CoreLibrary,
  file: string,
  read: DrawingRead,
  diagnostics: BuildDiagnostic[],
) {
  const pageSizes: Record<string, Record<string, readonly [number, number]>> = Object.create(null);
  const pdfs = new Map<string, Uint8Array | null>();
  const measured = new Set<string>();

  const spaces = [
    read.model.entities,
    ...read.layouts.map((l) => l.entities),
    ...read.blocks.map((b) => b.entities),
  ];

  for (const list of spaces) {
    for (const e of list ?? []) {
      if (e.kind !== "underlay" || e.hidden || isAbsolute(e.path) || /^[A-Za-z]:/.test(e.path))
        continue;
      // Each page of a PDF is measured once, however many underlays show it.
      const sized = JSON.stringify([e.page, e.path]);

      if (measured.has(sized)) continue;
      measured.add(sized);
      const at = join(dirname(file), e.path.replaceAll("\\", "/"));
      let pdf = pdfs.get(at);

      if (pdf === undefined) pdfs.set(at, (pdf = readPageFile(at)));

      const size = pdf === null ? undefined : library.pdfPageSize(pdf, e.page);

      if (size !== undefined) (pageSizes[e.path] ??= Object.create(null))[e.page] = size;
      else
        diagnostics.push({
          rule: "underlay",
          severity: "warning",
          message: `The picture shows a missing reference because it could not read page ${e.page} of ${at}`,
        });
    }
  }

  return { pageSizes, pdfs };
}

/**
 * What the pictures of a read file are drawn with: each xref's read, found from the path the file
 * holds, from the folder of the file that holds it, or else by its name in that folder, where CAD
 * programs look next, the file's own xrefs and theirs, each given with all of them, so an xref
 * finds its own attachments; the size of each page its underlays show, read from its PDF beside
 * the file; and its images and shapes.
 */
async function readContext(
  library: CoreLibrary,
  { cache, readerOf, ReaderRefusal, NOT_LOADED, measured: inFonts }: Readers,
  file: string,
  read: DrawingRead,
  drawNoPlot: boolean,
  how: XrefReads = {},
): Promise<ReadContext> {
  // The bytes of the images of every drawing, the host's and its xrefs', count against one budget.
  const budget = { total: 0 };
  const diagnostics: BuildDiagnostic[] = [];
  const foundAs = new Map<string, string>();
  let reads = 0;
  // The host's xrefs whose warning says why they are not drawn, by name as the library keys it.
  const refused = new Set<string>();

  /** An xref's own warning of why it is not drawn; the count of the host's not given leaves it out. */
  const notDrawn = (depth: number, name: string, key: string, at: string, why: string) => {
    if (depth === 0) refused.add(key);
    diagnostics.push({
      rule: "read-picture",
      severity: "warning",
      message: `The xref ${JSON.stringify(name)}, ${at}, is not drawn: ${why}`,
    });
  };

  const xrefs = await walkXrefs<
    PictureFiles & { read: DrawingRead; pageSizes?: UnderlayPageSizes }
  >(
    file,
    read,
    library.layerKey,
    async ({ name, key, found, depth }, part) => {
      // A longer path can need more of this xref. If that read fails, the
      // smaller read no longer proves the sheet can show an edit to it.
      foundAs.delete(name);

      if (reads >= XREFS_READ) return undefined;

      // Attached, and shown by no layout: found, and nothing of it is drawn.
      if (part === null) {
        foundAs.set(name, found);

        return undefined;
      }

      const given = how.readFor?.(found);
      const actual = how.fileFor?.(found) ?? found;
      track(actual, fileVersion(actual));
      let got: { read: DrawingRead } | { skipped: string };

      if (given !== undefined) got = { read: given };
      else {
        let xrefReader;

        try {
          xrefReader = readerOf(/\.[^.]*$/.exec(actual)![0]);
        } catch (error) {
          // The xref is not drawn, and the warning says why: no reader, or two.
          if (error instanceof ReaderRefusal) notDrawn(depth, name, key, actual, error.message);

          return undefined;
        }

        reads++;
        got = await readShown(
          library,
          (options) => cache.read(actual, xrefReader, {}, options),
          {
            geometry: true,
            ...(how.oleObjects && { oleObjects: true }),
            ...(part !== undefined && { only: { areas: part } }),
          },
          how.blocksFor?.(found),
          part !== undefined ? how.hintFor?.(found, part) : undefined,
        );
      }

      if (!("read" in got)) {
        // A reader that could not be loaded says why, as `shows` does.
        if (got.skipped.startsWith(NOT_LOADED)) notDrawn(depth, name, key, actual, got.skipped);

        return undefined;
      }

      foundAs.set(name, found);

      return { read: inFonts(got.read) };
    },
    // A place looked where no file was: one that appears there is drawn.
    (at) => track(at, fileVersion(at)),
    how.byArea ? library : undefined,
  );

  // Charge the image budget once, even when a second path widened a read.
  for (const [name, held] of Object.entries(xrefs)) {
    const at = foundAs.get(name)!;

    const measured = held.read.underlays.length
      ? pageSizesOf(library, at, held.read, diagnostics)
      : undefined;

    if (measured) held.pageSizes = measured.pageSizes;

    const { drawing } = library.pictureDrawing(
      held.read,
      held.pageSizes ? { pageSizes: held.pageSizes } : {},
    );

    const rasters = rasterFiles(library, drawing, at, budget, name);

    diagnostics.push(...rasters.diagnostics);

    if (rasters.images !== undefined) held.images = rasters.images;

    if (measured) {
      const pages = pageFiles(library, drawing, at, budget, measured.pdfs);
      diagnostics.push(...pages.diagnostics);

      if (pages.underlays !== undefined) held.underlays = pages.underlays;
    }
  }

  // The fields of a title block show the file's name: an xref's fields show its host's.
  const { pageSizes, pdfs } = pageSizesOf(library, file, read, diagnostics);
  const made = library.pictureDrawing(read, { pageSizes, xrefs, file: basename(file) });
  const shown = made.drawing;
  const rasters = rasterFiles(library, shown, file, budget);
  diagnostics.push(...rasters.diagnostics);
  const pages = pageFiles(library, shown, file, budget, pdfs);
  diagnostics.push(...pages.diagnostics);
  const shx = shxFilesOf(library, shown, file);

  const options = {
    drawNoPlot,
    pageSizes,
    xrefs,
    file: basename(file),
    ...(rasters.images !== undefined && { images: rasters.images }),
    ...(pages.underlays !== undefined && { underlays: pages.underlays }),
    ...shx,
  };

  const { notes } = made;

  for (const { style, font, drawnIn } of notes.fonts) {
    diagnostics.push({
      rule: "read-picture",
      severity: "warning",
      message: `The text style ${JSON.stringify(style)} sets its text in ${JSON.stringify(font)}, which tsdraft does not have, so the pictures measure and draw it in ${drawnIn}`,
    });
  }

  for (const [kind, all] of Object.entries(notes.notDrawn)) {
    // The count of xrefs not given leaves out those with a warning of their own, unless a drawing
    // of that name came from elsewhere, as from an xref of an xref.
    const supplied = new Set(Object.keys(xrefs).map((name) => library.layerKey(name)));

    const n =
      kind === "an xref whose drawing is not given"
        ? all -
          read.xrefs.filter((x) => {
            const k = library.layerKey(x.name);

            return refused.has(k) && !supplied.has(k);
          }).length
        : all;

    if (n <= 0) continue;
    diagnostics.push({
      rule: "read-picture",
      severity: "warning",
      message: `The pictures draw nothing for ${n} of ${JSON.stringify(kind)}, which the read does not keep or the picture cannot draw`,
    });
  }

  let savedFields = 0;

  for (const [what, n] of Object.entries(notes.approximate)) {
    if (what.startsWith(SAVED_FIELD)) {
      savedFields += n;
      continue;
    }

    diagnostics.push({
      rule: "read-picture",
      severity: "warning",
      message: `The pictures draw ${n} of ${JSON.stringify(what)} only nearly as the file holds it`,
    });
  }

  if (savedFields > 0)
    diagnostics.push({
      rule: "read-picture",
      severity: "warning",
      message: `The pictures draw the saved value of ${savedFields} ${savedFields === 1 ? "field" : "fields"}, which CAD programs may work out differently`,
    });

  return {
    options,
    shown,
    diagnostics,
    fontsOf: fontsIn(library, [shown, ...xrefDrawings(made.xrefs)]),
    found: foundAs,
  };
}

/** The drawings of a picture's xrefs, theirs among them, each once. */
function xrefDrawings(xrefs: XrefDrawings): Drawing[] {
  const out = new Set<Drawing>();
  const seen = new Set<XrefDrawings>();

  const walk = (list: XrefDrawings): void => {
    if (seen.has(list)) return;
    seen.add(list);

    for (const given of Object.values(list)) {
      if ("drawing" in given) {
        out.add(given.drawing);

        if (given.xrefs !== undefined) walk(given.xrefs);
      } else out.add(given);
    }
  };

  walk(xrefs);

  return [...out];
}

/**
 * The spacing of 32-bit floats at a size, which has 24 significant bits. `Math.log2` may round up
 * to the next power of two just under one, so the power is checked against the size itself.
 */
function floatStep(size: number): number {
  if (!(size > 0) || !Number.isFinite(size)) return 0;
  let power = Math.floor(Math.log2(size));

  if (2 ** power > size) power--;
  else if (2 ** (power + 1) <= size) power++;

  return 2 ** (power - 23);
}

/** The width in pixels a picture is judged at when the request names none: the command's own. */
const PICTURE_WIDTH = 1600;

/**
 * The warning of a picture written in the drawing's own coordinates, `svg`, whose drawing reaches
 * from `min` to `max`, when single precision steps there by more than half a pixel. A renderer
 * keeps numbers in single precision, whose step at the farthest coordinate is the spacing of
 * 32-bit floats there. A pixel is the picture's width over the width its PNG is drawn, as `toPNG`
 * fits it to `width`; past half of one, lines may draw out of place and texts on top of each other.
 * `older` is a view a copy of tsdraft that writes every picture in the drawing's coordinates drew.
 */
function farFromOrigin(
  min: readonly number[],
  max: readonly number[],
  svg: string,
  width = PICTURE_WIDTH,
  older = false,
): BuildDiagnostic[] {
  const reach = Math.max(...[...min, ...max].map(Math.abs));
  const drawn = fitted(svg, width);
  const pixel = drawn.across / drawn.width;
  const step = floatStep(reach);

  if (!(step > pixel / 2)) return [];
  const far = Math.round(reach).toLocaleString("en-US");
  const size = Number(pixel.toPrecision(2));

  const why = `A renderer keeps the picture's numbers in single precision, whose step there is ${step}, more than half a pixel: its PNG is ${drawn.width} pixels across, each ${size}, so lines may draw out of place and texts on top of each other`;

  return [
    {
      rule: "picture-far-from-origin",
      severity: "warning",
      message: older
        ? `The copy of tsdraft this drawing imports writes a view in the drawing's own coordinates, and this one is ${far} from the origin. ${why}. Update it: a newer copy writes a view from its own corner`
        : `Model space reaches ${far} from the origin, and its whole picture is written in the drawing's own coordinates. ${why}. Look at a closer view of the part you need, which is written from its own corner`,
      bounds: { min: [min[0] ?? 0, min[1] ?? 0], max: [max[0] ?? 0, max[1] ?? 0] },
    },
  ];
}

/**
 * Whether a copy of tsdraft writes a view of model space from its own corner, which a copy from
 * before it does not: it draws a view of an empty drawing of its own and reads where the picture
 * starts. It reads nothing of the build's drawing, and a throw is taken as yes, so it never warns
 * where it cannot tell and never fails a build.
 */
function writesViewsNearOrigin(library: Library): boolean {
  try {
    const empty: Drawing = {
      format: 0,
      units: "ft",
      dxf: "R2018",
      layers: [{ name: "0", color: 7 }],
      entities: [],
    };

    return /viewBox="0 /.test(String(library.toSVG(empty, { view: [1, 1, 2, 2] })));
  } catch {
    return true;
  }
}

/** The summary of a read file's drawing, as the picture of its read makes it. */
function readSummary(
  library: Library,
  read: DrawingRead,
  shown: Drawing,
  extents: DrawingSummary["extents"],
  warnings: number,
): DrawingSummary {
  return {
    units: shown.units,
    dxf: shown.dxf,
    standard: null,
    extents,
    counts: {
      layers: read.layers.length,
      entities: read.model.entities?.length ?? 0,
      blocks: read.blocks.length,
      xrefs: read.xrefs.length,
      layouts: read.layouts.length,
      errors: 0,
      warnings,
    },
    layers: layerSummaries(shown),
    blocks: [],
    inserts: [],
    dimensions: [],
    xrefs: [],
    layouts: layoutSummaries(library, shown),
  };
}

/** The names of a read's layouts that have a picture: a layout the read did not read is not empty. */
function pictured(read: DrawingRead): string[] {
  const names = new Set<string>();

  for (const layout of read.layouts) if (layout.entities !== undefined) names.add(layout.name);

  return [...names];
}

/** The names of a read's layouts that hold nothing, no viewport and no entity. */
function blankLayouts(read: DrawingRead): Set<string> {
  const seen = new Set<string>();
  const blank = new Set<string>();

  // The first of a name is the one drawn, as in `pictured`.
  for (const layout of read.layouts) {
    if (layout.entities === undefined || seen.has(layout.name)) continue;
    seen.add(layout.name);

    if (layout.entities.length === 0 && layout.viewports.length === 0) blank.add(layout.name);
  }

  return blank;
}

/** A build that failed to read or draw a read file. */
function readFailed(
  file: string,
  timings: WorkerResult["timings"],
  message: string,
  name = "ReadError",
): WorkerResult {
  return {
    ok: false,
    files: readFiles(file),
    timings,
    drawing: null,
    diagnostics: [],
    svg: null,
    fonts: [],
    layouts: [],
    view: null,
    swatches: {},
    error: { name, message, code: null, file, line: null, column: null, stack: "" },
    library: null,
    modules,
  };
}

/**
 * The pictures of a drawing file a reader reads: model space and each layout, drawn from the read
 * with geometry by `readPicture`, with what it could not draw as warnings.
 */
async function buildRead({
  file,
  root,
  textCheck,
  drawNoPlot,
  view,
  width,
  reader: named,
  cwd,
}: BuildRequest): Promise<WorkerResult> {
  const timings: Timings = {};
  const failed = (message: string, name?: string) => readFailed(file, timings, message, name);
  let t = now();
  track(file, fileVersion(file));
  // SAFETY: the command's own copy of tsdraft has each function Library names.
  const library = (await import("tsdraft")) as CoreLibrary;
  const readers = await readersOf(file, named, cwd, root);
  let reader;

  try {
    reader = readers.readerOf(/\.[^.]*$/.exec(file)![0]);
  } catch (error) {
    if (error instanceof readers.ReaderRefusal) return failed(error.message);
    throw error;
  }

  const outcome = await readers.cache.read(file, reader, {}, { geometry: true, olePictures: true });
  timings.load = now() - t;

  if ("skipped" in outcome) return failed(`${file} was not read: ${outcome.skipped}`);
  const read = readers.measured(outcome.read);
  t = now();

  try {
    const { options, shown, diagnostics, fontsOf } = await readContext(
      library,
      readers,
      file,
      read,
      drawNoPlot === true,
    );

    let viewed: WorkerResult["view"] = null;
    let svg: string | null = null;
    let min: [number, number] = [0, 0];
    let max: [number, number] = [0, 0];
    let far: BuildDiagnostic[] = [];
    const sheets: { name: string; svg: string; fonts: string[]; blank?: true }[] = [];

    if (view) {
      const one = library.readPicture(read, {
        ...options,
        view: view.box,
        ...(view.layout !== undefined && { layout: view.layout }),
      }).svg;

      viewed = { layout: view.layout ?? null, svg: one, fonts: fontsOf(one) };
    } else {
      ({ svg, min, max } = framed(library.readPicture(read, { ...options, margin: 0 }).svg));
      far = farFromOrigin(min, max, svg, width);

      const blank = blankLayouts(read);

      for (const name of pictured(read)) {
        const sheet = library.readPicture(read, { ...options, layout: name }).svg;
        sheets.push({
          name,
          svg: sheet,
          fonts: fontsOf(sheet),
          ...(blank.has(name) && { blank: true }),
        });
      }
    }

    timings.svg = now() - t;

    // Only the dimension crossing check applies to the file as a whole. Its other text
    // warnings are for an edit, which names the handles it adds or moves.
    const warnings: BuildDiagnostic[] = [...diagnostics, ...far];

    if (textCheck?.ratio !== undefined) {
      try {
        const scale = { units: shown.units, ratio: textCheck.ratio };

        for (const w of library.inspectReadText(read, { ...options, scale })) {
          if (
            (w.layout === undefined && w.rule === "text-over-linework") ||
            w.rule === "text-check-capped"
          )
            warnings.push(w);
        }
      } catch (error) {
        warnings.push({
          rule: "text-check-capped",
          severity: "warning",
          message: `Could not check dimension text against lines. ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    return {
      ok: true,
      files: readFiles(file),
      timings,
      drawing: readSummary(library, read, shown, { min, max }, warnings.length),
      diagnostics: warnings,
      svg,
      fonts: svg === null ? [] : fontsOf(svg),
      layouts: sheets,
      view: viewed,
      swatches: {},
      error: null,
      library: null,
      modules,
    };
  } catch (thrown) {
    return failed(
      `${file} was read, and its pictures could not be drawn: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
      "PictureError",
    );
  }
}

async function buildCode(request: BuildRequest): Promise<WorkerResult> {
  const { file, root, drawNoPlot, view, drawingJson, dxf, width, calls, textCheck } = request;
  const timings: Timings = {};

  const fail = (error: BuildError, cause?: unknown): WorkerResult => ({
    ok: false,
    files: [...readFiles(file), ...missingFile(cause)],
    timings,
    drawing: null,
    diagnostics: drawingErrorDiagnostics(cause),
    svg: null,
    fonts: [],
    layouts: [],
    view: null,
    swatches: {},
    error,
    library: null,
    modules,
  });

  let t = now();
  let drawing: Drawing;
  let referenced: GivenXrefs;
  let intent: unknown;
  let standard: unknown;

  try {
    const module: DrawingModule = await import(pathToFileURL(file).href);
    let value = module.default;

    if (isEditFile(value)) return await buildEdit(request, value, t);

    if (isFunction(value)) value = await value();

    if (!("default" in module)) {
      return fail(
        atExport(file, "The file has no default export. End it with `export default d.build()`"),
      );
    }

    const given = drawingOf(value);

    if (isString(given)) return fail(atExport(file, given));
    const problem = notXrefs(module);

    if (problem !== undefined) return fail(atExport(file, problem));
    drawing = given;
    // SAFETY: notXrefs found the export absent, or an object that gives a Drawing, or
    // `{ drawing, xrefs }` with the same of that drawing's own xrefs, for each name.
    referenced = (module.xrefs ?? {}) as GivenXrefs;
    intent = module.intent;
    standard = module.standard;
  } catch (thrown) {
    timings.load = now() - t;

    return fail(describe(thrown, root), thrown);
  }

  timings.load = now() - t;

  try {
    const { library, entry } = await findLibrary(file);
    t = now();
    // A copy of tsdraft from before standards would take the export and check nothing of it.
    const checked = standard !== undefined && isFunction(library.defineStandard);
    // A copy that draws attachments says why a drawing the export gives is not drawn.
    // The export with one name for each xref, the first, which the pictures and lint both take.
    const exported = exportedXrefs(library, drawing, referenced);
    // A copy that draws attachments says why a drawing the export gives is not drawn.
    const chains: LintOptions = isFunction(library.drawnXrefs) ? { xrefs: exported } : {};
    // The shape files the linetypes name, read from the drawing file's folder, which lint and the
    // pictures both take.
    const shxGiven = shxFilesOf(library, drawing, file);

    const found = library.lint(
      drawing,
      checked ? { standard, ...chains, ...shxGiven } : { ...chains, ...shxGiven },
    );

    const unchecked: BuildDiagnostic[] =
      standard !== undefined && !checked
        ? [
            {
              rule: "standard-unchecked",
              severity: "warning",
              message:
                "The copy of tsdraft this drawing imports is from before standards and has no defineStandard, so the drawing was not checked against the export `standard`. Update it",
            },
          ]
        : [];

    // lint's check of a standard refuses a getter anywhere in it, so a preview is taken only
    // from a standard it checked and accepted.
    const refused = found.some((d) => d.rule === "standard" && d.severity === "error");
    const previews = checked && !refused ? titleBlockPreviews(standard) : [];

    const size = (list: readonly unknown[] | undefined): number =>
      Array.isArray(list) ? list.length : 0;

    const errorsFirst = (a: Diagnostic, b: Diagnostic) =>
      Number(a.severity === "warning") - Number(b.severity === "warning");

    // The file drawn over is read once, for whichever drawing is reported.
    const textChecked = await textCheckOptions(drawing, textCheck);

    /** The build's answer, with `shown` drawn in place of the drawing when items are left out. */
    const report = (shown: Drawing, omitted: readonly string[]): WorkerResult => {
      const given = givenDrawings(library, shown, exported, previews);
      const drawn = drawnOf(given);

      const linted = [...found, ...givenErrors(given, [])]
        .sort(errorsFirst)
        .map((d) => aboutEntity(library, shown, drawn, d));

      timings.lint ??= now() - t;
      t = now();

      const diagnostics = [
        ...linted,
        ...unchecked,
        ...("problem" in textChecked
          ? [textChecked.problem]
          : textWarnings(library, shown, drawn, drawNoPlot === true, {
              ...textChecked.options,
              checkLeaderTips: true,
              checkTextSize: standard === undefined,
            })),
      ];

      timings.inspect = now() - t;
      t = now();

      // One at a time: a drawing may give more warnings than a call takes arguments.
      for (const warning of dimensionWarnings(library, shown, drawn, drawNoPlot === true)) {
        diagnostics.push(warning);
      }

      timings.dimensions = now() - t;

      if (intent !== undefined) {
        t = now();
        // SAFETY: checkIntent checks the export as it checks a caller's in plain JavaScript, and
        // intentWarnings catches what it throws.
        diagnostics.push(...intentWarnings(library, shown, intent as Intent));
        timings.intent = now() - t;
      }

      t = now();
      // The files of the drawing's images, read once from the drawing file's folder, and of each
      // xref's from the folder of its file.
      const budget = { total: 0 };
      const rasters = rasterFiles(library, shown, file, budget);
      diagnostics.push(...rasters.diagnostics);
      const pages = pageFiles(library, shown, file, budget);
      diagnostics.push(...pages.diagnostics);

      const images: PictureFiles = {};

      if (rasters.images !== undefined) images.images = rasters.images;

      if (pages.underlays !== undefined) images.underlays = pages.underlays;

      const pictured =
        rasters.images === undefined
          ? drawn
          : drawnOf(given, dirname(file), (referenced, at, xref) => {
              const read = rasterFiles(library, referenced, at, budget, xref);
              const pages = pageFiles(library, referenced, at, budget);
              diagnostics.push(...read.diagnostics, ...pages.diagnostics);

              return {
                ...(read.images && { images: read.images }),
                ...(pages.underlays && { underlays: pages.underlays }),
              };
            });

      const fontsOf = fontsIn(library, [shown, ...drawingsOf(given)]);

      const { svg, min, max } = framed(
        library.toSVG(shown, {
          margin: 0,
          drawNoPlot: drawNoPlot === true,
          xrefs: pictured,
          ...images,
          ...shxGiven,
        }),
      );

      // A view is drawn from its own corner, so only the whole picture can draw out of place,
      // unless the copy of tsdraft is from before that, which the view's own drawing judges.
      if (!view) diagnostics.push(...farFromOrigin(min, max, svg, width));

      // Each layout's sheet. A copy of tsdraft from before layouts would draw model space for
      // each, so it draws none. Two layouts of one name are one picture, the first's.
      const drawnNames = new Set<string>();

      const sheets =
        library.viewportView === undefined || view
          ? []
          : (shown.layouts ?? []).flatMap((layout) => {
              if (drawnNames.has(layout.name)) return [];
              drawnNames.add(layout.name);

              const options = {
                layout: layout.name,
                drawNoPlot: drawNoPlot === true,
                xrefs: pictured,
                ...images,
                ...shxGiven,
              };

              const sheet = library.toSVG(shown, options);
              const blank = layout.entities.length === 0 && layout.viewports.length === 0;

              return [
                { name: layout.name, svg: sheet, fonts: fontsOf(sheet), ...(blank && { blank }) },
              ];
            });

      // The one rectangle asked for, drawn with no margin around it.
      let viewed: WorkerResult["view"] = null;

      if (view) {
        if (library.inspectText === undefined) {
          throw new Error(
            "The copy of tsdraft this drawing imports is older than --view and draws no view. Update it",
          );
        }

        const asked: PictureOptions = { view: view.box };

        if (view.layout !== undefined) asked.layout = view.layout;

        const one = library.toSVG(shown, {
          ...asked,
          drawNoPlot: drawNoPlot === true,
          xrefs: pictured,
          ...images,
          ...shxGiven,
        });

        viewed = { layout: view.layout ?? null, svg: one, fonts: fontsOf(one) };

        // A copy of tsdraft from before views were written from their corner draws one where the
        // drawing is: a view of model space is judged by its rectangle, one of a sheet by model
        // space's whole picture.
        if (!writesViewsNearOrigin(library)) {
          const [x0, y0, x1, y1] = view.box;
          const model = view.layout === undefined;

          diagnostics.push(
            ...(model
              ? farFromOrigin([x0, y0], [x1, y1], one, width, true)
              : farFromOrigin(min, max, svg, width, true)),
          );
        }
      }

      timings.svg = now() - t;
      const errors = diagnostics.filter((d) => d.severity === "error").length;

      const fontFiles =
        checked && !refused && isObject(standard) ? standardFontFiles(standard) : [];

      for (const name of fontFiles) {
        const path = projectFontPath(root, name);

        if (path) track(path, fileVersion(path));
      }

      const files = readFiles(file);

      const counted = {
        units: drawing.units,
        dxf: drawing.dxf,
        standard: standardSummary(standard, checked),
        extents: { min, max },
        counts: {
          layers: size(drawing.layers),
          entities: size(drawing.entities),
          blocks: size(drawing.blocks),
          xrefs: size(drawing.xrefs),
          layouts: size(drawing.layouts),
          errors,
          warnings: diagnostics.length - errors,
        },
      };

      const layouts = layoutSummaries(library, shown);

      const sizes =
        standard !== undefined && (!checked || refused)
          ? undefined
          : textSizes(
              library,
              shown.units,
              layouts,
              textCheck?.ratio,
              standard === undefined ? "in" : ownField(standard, "paperUnits", isString),
              standard === undefined ? 3 / 32 : ownField(standard, "minTextHeight", isNumber),
              standard === undefined ? undefined : ownField(standard, "issueSize", isString),
            );

      const listed = {
        layers: layerSummaries(shown),
        blocks: blockSummaries(library, shown),
        inserts: insertSummaries(library, shown),
        dimensions: dimensionSummaries(library, shown),
        xrefs: xrefSummaries(library, shown, given),
        layouts,
        ...(sizes !== undefined && { textSizes: sizes }),
      };

      return {
        ok: true,
        fontFiles,
        files,
        timings,
        drawing:
          omitted.length > 0 ? { ...counted, omitted, ...listed } : { ...counted, ...listed },
        diagnostics,
        svg,
        fonts: fontsOf(svg),
        layouts: sheets,
        view: viewed,
        swatches: swatches(library, shown),
        error: null,
        library: entry,
        modules,
        ...(drawingJson === true && {
          drawingJson: jsonOf(library, drawing, diagnostics, file, root),
        }),
        // From the drawing as given: a stand-in of `without` keeps the indexes, not the calls.
        ...(calls === true &&
          callTable(
            library,
            drawing,
            shown,
            sheets.map((sheet) => sheet.name),
            root,
            omitted,
          )),
        ...(dxf === true && { dxf: dxfOf(library, drawing, diagnostics) }),
      };
    };

    try {
      return report(drawing, []);
    } catch (thrown) {
      // `toSVG` cannot get past something in the drawing. When `lint` has said what, the rest
      // is drawn without it. Failing that, the build fails and `lint`'s report is kept.
      const items = new Set(
        found.flatMap((d) => (d.severity === "error" && d.item ? [d.item] : [])),
      );

      if (!found.some((d) => d.severity === "error")) throw thrown;

      try {
        if (items.size === 0) throw thrown;

        return report(without(drawing, items), [...items].sort());
      } catch {
        const diagnostics = [...[...found].sort(errorsFirst).map(withPath), ...unchecked];

        return { ...fail(describe(thrown, root)), diagnostics, linted: true };
      }
    }
  } catch (thrown) {
    // The drawing is malformed in a way `lint` cannot get past.
    return fail(describe(thrown, root), thrown);
  }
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
function callTable(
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
function jsonOf(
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
function dxfOf(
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

/** An edit file's default export, as `editDrawing` makes it. Matched by shape: tsdraft may be another copy. */
function isEditFile(value: unknown): value is EditFile {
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
async function buildEdit(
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
  say({ type: "reading", key });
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

    say({ type: "read", key });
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

/** What the process that keeps the reads holds of the last source it drew, for the next edit. */
interface KeptPreview {
  readonly read: DrawingRead;
  /** Relative references can resolve differently even for two files of the same bytes and name. */
  readonly file: string;
  readonly drawNoPlot: boolean;
  readonly context: ReadContext;
  /** The picture of model space before the edit, and of each layout, by its name. */
  readonly model: ReturnType<CoreLibrary["readPicture"]>;
  readonly layouts: ReadonlyMap<string, ReturnType<CoreLibrary["readPicture"]>>;
  /**
   * The fonts of each picture before the edit, model space's by `""`. An added label
   * can bring a style into view for the first time.
   */
  readonly fonts: ReadonlyMap<string, string[]>;
  /** Each file the context read, with its version: one changed since makes it again. */
  readonly files: readonly FileVersion[];
  /** The sheets the edit names, joined, and what each is drawn with, or why it is not. */
  readonly sheetsKey: string;
  readonly sheets: readonly KeptSheet[];
}

/** A sheet an edit names, kept for the next edit: its read, and the xrefs that are the source. */
interface KeptSheet {
  readonly file: string;
  /** What the preview names its layouts by: the file's name, or its path where two share it. */
  readonly label: string;
  readonly drawn: SheetRead | string;
}

/** A named sheet's read and what draws it, with the names of its xrefs that are the source. */
interface SheetRead {
  readonly read: DrawingRead;
  readonly context: ReadContext;
  readonly names: string[];
  readonly preview: SheetPreview | undefined;
}

let keptPreview: KeptPreview | undefined;

/** A partial edit can add a page from a PDF whose other pages only the sheet sees. */
function withPages<T>(
  held: Readonly<Record<string, Readonly<Record<string, T>>>> | undefined,
  placed: Readonly<Record<string, Readonly<Record<string, T>>>> | undefined,
) {
  const out: Record<string, Readonly<Record<string, T>>> = Object.assign(Object.create(null), held);

  for (const [path, pages] of Object.entries(placed ?? {})) out[path] = { ...out[path], ...pages };

  return out;
}

/** What draws the pictures of changes of the last preview, by its id, when asked for later. */
let lastChanges: { readonly id: number; readonly draw: () => WorkerResult["changes"] } | undefined;

/**
 * The pictures of an edit: the source's read from the cache, its pictures before the edit kept
 * as fragments, and those after it joined from them by `editedPicture`, leaving out what the edit
 * erases and drawing again only what it moves; with the pictures of what it changes, `lintEdit`'s
 * diagnostics and where each statement is.
 */
async function preview({
  id,
  plan,
  drawNoPlot = false,
  view,
  width,
  changes: changesNow = true,
  reader: named,
  cwd,
}: PreviewRequest): Promise<WorkerResult> {
  const { source, edit, calls } = plan;
  // tsdraft draws no picture of a new path for an xref: such an edit is drawn as the file is.
  const repaths = edit.statements.some((s) => s.kind === "xref");
  const sheetPaths = repaths ? [] : (plan.sheets ?? []);
  const timings: Timings = {};
  const files: FileVersion[] = [];
  collecting = files;

  try {
    let t = now();
    track(source, fileVersion(source));
    // SAFETY: the command's own copy of tsdraft has each function Library names.
    const library = (await import("tsdraft")) as CoreLibrary;
    const readers = await readersOf(source, named, cwd, plan.root, plan.fontFiles);
    let reader;

    try {
      reader = readers.readerOf(extname(source));
    } catch (error) {
      if (error instanceof readers.ReaderRefusal)
        return { ...readFailed(source, timings, error.message), files };
      throw error;
    }

    const got = await readers.cache.read(
      source,
      reader,
      {},
      { geometry: true, olePictures: true, ...(edit.only !== undefined && { only: edit.only }) },
    );

    if ("skipped" in got)
      return {
        ...readFailed(source, timings, `${source} was not read: ${got.skipped}`),
        files,
      };
    const read = readers.measured(got.read);
    let kept = keptPreview;

    const current =
      kept !== undefined &&
      kept.read === read &&
      kept.file === source &&
      kept.drawNoPlot === drawNoPlot &&
      kept.sheetsKey === sheetPaths.join("\n") &&
      kept.files.every(([path, version]) => fileVersion(path) === version);

    if (!current) {
      keptPreview = undefined;
      const own: FileVersion[] = [];
      collecting = own;
      const context = await readContext(library, readers, source, read, drawNoPlot);
      const model = library.readPicture(read, { ...context.options, margin: 0 });

      const layouts = new Map(
        pictured(read).map((name) => [
          name,
          library.readPicture(read, { ...context.options, layout: name }),
        ]),
      );

      const sheets = await keptSheets(library, readers, source, read, sheetPaths, drawNoPlot, edit);
      collecting = files;
      files.push(...own);
      const fonts = new Map([["", context.fontsOf(model.svg)]]);

      for (const [name, picture] of layouts) fonts.set(name, context.fontsOf(picture.svg));
      kept = keptPreview = {
        read,
        file: source,
        drawNoPlot,
        context,
        model,
        layouts,
        fonts,
        files: own,
        sheetsKey: sheetPaths.join("\n"),
        sheets,
      };
    } else files.push(...kept!.files);
    const { context, model, layouts, fonts, sheets: namedSheets } = kept!;
    timings.load = now() - t;

    t = now();
    const applied = read.sha256 === edit.sha256;

    const plotStyleTables =
      edit.additions &&
      projectPlotStyles(plan.root, source, read.layouts, (path) => track(path, fileVersion(path)));

    const lintDiagnostics = library.lintEdit(edit, read, plotStyleTables && { plotStyleTables });

    const placeOf = (handle: string) =>
      library.statementPlace(read, { kind: "erase", handles: [handle] });

    const diagnostics: BuildDiagnostic[] = [
      ...lintDiagnostics
        .map((d): BuildDiagnostic => {
          const call = d.statement === undefined ? undefined : calls[d.statement];
          const place = d.handle === undefined ? undefined : placeOf(d.handle);
          const sheet = place?.layouts[0];
          const box = place?.model ?? sheet?.box;

          return {
            rule: d.rule,
            severity: d.severity,
            message:
              d.rule === "edit-hash"
                ? `${d.message}: the file changed after the edit was planned, so the pictures draw it as it is, without the edit`
                : d.message,
            ...(d.statement !== undefined && { statement: d.statement }),
            ...(d.handle !== undefined && { handle: d.handle }),
            ...(call && { call }),
            ...(box && { bounds: { min: [box[0], box[1]], max: [box[2], box[3]] } }),
            ...(place?.model === undefined && sheet && { layout: sheet.layout }),
          };
        })
        .sort(errorsBefore),
      ...(repaths
        ? [{ rule: "edit-xref", severity: "warning", message: XREF_NOT_DRAWN } as const]
        : []),
    ];

    timings.lint = now() - t;

    t = now();

    const shown =
      applied && !repaths
        ? library.editPreview(read, edit)
        : {
            edited: read,
            erased: new Set<string>(),
            moved: new Set<string>(),
            added: new Set<string>(),
            drawn: read,
            blocks: new Set<string>(),
            redrawn: new Set<string>(),
            whole: false,
          };

    const after = shown.edited;
    // The cached pictures know only the files the source placed. Resolve any new
    // placements beside that source too, and track their files for the next preview.

    const attachments =
      after !== read &&
      (after.images.some((d, i) => d.images > (read.images[i]?.images ?? 0)) ||
        after.underlays.some((d, i) => d.underlays > (read.underlays[i]?.underlays ?? 0)));

    const preview = attachments
      ? await readContext(library, readers, source, after, drawNoPlot)
      : context;

    diagnostics.push(...preview.diagnostics);
    const { options, fontsOf } = preview;

    // Past the picture's work on fields, an edit can change which texts it works out: each
    // picture is then drawn whole, as a render draws it.
    const whole = shown.whole || (after !== read && fieldsMove(model, read, after));

    // The dimensions the edit adds or moves are held against what the file draws after it. The
    // file's own are never judged: a firm's drawing keeps sample dimensions that measure nothing.
    if (applied && shown.edited !== read) {
      t = now();
      // An existing dimension is judged when the edit moves a point it measures, not when it
      // changes only how it looks.

      const [was, is] = [dimensionsByHandle(read), dimensionsByHandle(after)];

      // Each dimension the edit adds, or whose points it moves, whatever the preview calls it: a
      // revision that replaces an addition keeps its handle.
      const judged = new Set(
        [...is].flatMap(([h, now]) => {
          const before = was.get(h);

          return before === undefined ||
            JSON.stringify(measuredOf(now)) !== JSON.stringify(measuredOf(before))
            ? [h]
            : [];
        }),
      );

      for (const warning of editDimensionWarnings(library, after, judged, options)) {
        diagnostics.push(warning);
      }

      timings.dimensions = now() - t;

      // The text the edit adds or moves is held against the file's and against itself; the
      // file's own text that touches is never judged.
      t = now();

      // What the edit adds or moves, and what it changes in place under the same handle, as a
      // revision that replaces an addition does.
      const changed = placedOnly(
        read,
        after,
        new Set([...shown.moved, ...changedInPlace(read, after)]),
      );

      // What the edit drew as it stands: what it adds, and what places a block it redefined.
      const drawn = new Set([...shown.added, ...ofChangedBlocks(library, read, after)]);
      const touched = new Set([...drawn, ...attributesOnly(read, after, changed)]);

      // A warning the file gave before the edit, about the same texts, is the file's own: moving a
      // line of a block, say, leaves the collisions its text already had.
      const key = (w: BuildDiagnostic) => [w.rule, w.handle, w.otherHandle, w.message].join("\n");
      // The edit's ratio, with the file's units, is the scale its text keeps clear on paper by.
      const scale = scaleOf(edit, read);

      const textOptions = {
        ...options,
        ...(scale !== undefined && { scale }),
        ...(edit.units !== undefined && { units: edit.units }),
      };

      const before = new Set(editTextWarnings(library, read, touched, drawn, textOptions).map(key));

      const checked = { ...textOptions, added: shown.added };

      for (const warning of editTextWarnings(library, after, touched, drawn, checked)) {
        if (warning.rule === "text-check-capped" || !before.has(key(warning))) {
          diagnostics.push(warning);
        }
      }

      timings.inspect = now() - t;
    }

    const changed = after !== read;

    const usedFonts = (name: string, picture: string) =>
      shown.added.size ? fontsOf(picture) : (fonts.get(name) ?? fontsOf(picture));

    const change = { erased: shown.erased, changed: shown.moved };
    const marks = { erased: shown.erased, moved: shown.moved, added: shown.added, read };
    let svg: string | null = null;
    let min: [number, number] = [0, 0];
    let max: [number, number] = [0, 0];
    let viewed: WorkerResult["view"] = null;
    const sheets: { name: string; svg: string; fonts: string[]; file?: string }[] = [];

    /** What draws the pictures of changes, from the pictures before the edit and of what it moves. */
    type Picture = typeof model;

    const toDraw: { name: string | null; before: Picture; drawn: Picture | undefined }[] = [];

    /** A named sheet's options, with the edited read in place of each xref that is the file. */
    const sheetOptions = ({ context: sheetContext, names }: SheetRead) => {
      const xrefs = { ...sheetContext.options.xrefs };

      // walkXrefs gives each attachment the same table. Point their copies at
      // this preview's table so even a nested insert sees the edited model.
      for (const [name, ref] of Object.entries(xrefs)) {
        if ("read" in ref && ref.xrefs === sheetContext.options.xrefs)
          xrefs[name] = { ...ref, xrefs };
      }

      for (const n of names) {
        const given = xrefs[n];
        const shown = given !== undefined && "read" in given ? given.read : given;

        const edited = shown === undefined || shown === read ? after : laidOver(shown, read, after);

        const held = given !== undefined && "read" in given ? given : undefined;

        if (attachments) {
          xrefs[n] = {
            ...held,
            read: edited,
            images: { ...held?.images, ...options.images },
            underlays: withPages(held?.underlays, options.underlays),
            pageSizes: withPages(held?.pageSizes, options.pageSizes),
          };
        } else xrefs[n] = held === undefined ? edited : { ...held, read: edited };
      }

      return { ...sheetContext.options, xrefs };
    };

    if (view) {
      // A layout of the file's own comes first; else a named sheet's, by the name the preview
      // gives it, `<label>/<layout>`.
      const asked = view.layout;

      /** The named sheets whose label `asked` starts with, and the layout it then names. */
      const matched =
        asked === undefined || pictured(after).includes(asked)
          ? []
          : namedSheets.flatMap(({ label, drawn }) =>
              asked.startsWith(`${label}/`)
                ? [{ label, drawn, layout: asked.slice(label.length + 1) }]
                : [],
            );

      // A sheet that draws the layout comes first, then the reason one that matched was not read.
      const sheet = matched.flatMap(({ drawn, layout }) =>
        !isString(drawn) && pictured(drawn.read).includes(layout) ? [{ drawn, layout }] : [],
      )[0];

      const unread = matched.find(({ drawn }) => isString(drawn))?.drawn;

      if (sheet === undefined && isString(unread)) throw new Error(unread);

      // A sheet that was read and lacks the layout names the layouts it has.
      const lacking = matched.flatMap(({ label, drawn, layout }) =>
        isString(drawn) ? [] : [{ label, layout, has: pictured(drawn.read) }],
      )[0];

      if (sheet === undefined && lacking !== undefined) {
        throw new Error(
          `The sheet ${lacking.label} has no layout ${JSON.stringify(lacking.layout)}; it has ${
            lacking.has.map((name) => JSON.stringify(name)).join(", ") || "none"
          }`,
        );
      }

      const one =
        sheet === undefined
          ? library.readPicture(after, {
              ...options,
              view: view.box,
              ...(view.layout !== undefined && { layout: view.layout }),
            }).svg
          : library.readPicture(sheet.drawn.read, {
              ...sheetOptions(sheet.drawn),
              view: view.box,
              layout: sheet.layout,
            }).svg;

      const fontsOfView = sheet === undefined ? fontsOf : sheet.drawn.context.fontsOf;
      viewed = { layout: view.layout ?? null, svg: one, fonts: fontsOfView(one) };
    } else {
      // Where the fields alone draw the picture after the edit whole, the picture of changes takes
      // what moved and was added from that whole picture, so the two show the same values.
      const wholeModel =
        changed && whole ? library.readPicture(after, { ...options, margin: 0 }) : undefined;

      const drawnModel =
        changed && !shown.whole
          ? (wholeModel ?? library.readPicture(shown.drawn, { ...options, margin: 0 }))
          : undefined;

      const modelSvg = !changed
        ? model.svg
        : wholeModel !== undefined
          ? wholeModel.svg
          : library.editedPicture(model, { ...change, drawn: drawnModel! });

      ({ svg, min, max } = framed(modelSvg));
      diagnostics.push(...farFromOrigin(min, max, svg, width));
      toDraw.push({ name: null, before: model, drawn: drawnModel });

      for (const [name, before] of layouts) {
        const redrawn = shown.whole || shown.redrawn.has(name);

        const wholeSheet =
          changed && (whole || redrawn)
            ? library.readPicture(after, { ...options, layout: name })
            : undefined;

        // As for model space: the whole picture where the fields alone make it whole.
        const drawn =
          changed && !redrawn
            ? (wholeSheet ?? library.readPicture(shown.drawn, { ...options, layout: name }))
            : undefined;

        const sheet = !changed
          ? before.svg
          : wholeSheet !== undefined
            ? wholeSheet.svg
            : library.editedPicture(before, { ...change, drawn: drawn! });

        sheets.push({ name, svg: sheet, fonts: usedFonts(name, sheet) });
        toDraw.push({ name, before, drawn });
      }

      // Each sheet the edit names, with the edited read in place of each xref that is the file.
      for (const named of namedSheets) {
        if (isString(named.drawn)) {
          diagnostics.push({ rule: "read-picture", severity: "warning", message: named.drawn });
          continue;
        }

        const { read: sheetRead, context: sheetContext, preview: redraw } = named.drawn;
        let sheetOwn: ReturnType<typeof sheetOptions> | undefined;

        for (const layout of pictured(sheetRead)) {
          try {
            const partial =
              whole || attachments || (edit.only !== undefined && shown.blocks.size)
                ? undefined
                : redraw?.(layout, changed ? shown : undefined);

            const svg =
              partial ??
              library.readPicture(sheetRead, {
                ...(sheetOwn ??= sheetOptions(named.drawn)),
                layout,
              }).svg;

            sheets.push({
              name: `${named.label}/${layout}`,
              svg,
              fonts: sheetContext.fontsOf(svg),
              file: named.file,
            });
          } catch (thrown) {
            diagnostics.push({
              rule: "read-picture",
              severity: "warning",
              message: `The sheet ${named.file}, layout ${JSON.stringify(layout)}, could not be drawn: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
            });
          }
        }
      }
    }

    const drawChanges = (): NonNullable<WorkerResult["changes"]> => {
      const pictures = toDraw.map(({ name, before, drawn }) => ({
        name,
        svg: library.changesPicture(before, { ...marks, ...(drawn && { drawn }) }),
      }));

      const own = pictures.find((p) => p.name === null);

      return {
        svg: own === undefined ? null : framed(own.svg).svg,
        layouts: pictures.flatMap((p) => (p.name === null ? [] : [{ name: p.name, svg: p.svg }])),
      };
    };

    // A new path is not drawn, so an edit that gives one has no picture of changes.
    const drawsChanges = !view && !repaths;
    lastChanges = drawsChanges ? { id, draw: drawChanges } : undefined;
    const changes = drawsChanges && changesNow ? drawChanges() : undefined;
    timings.svg = now() - t;

    const statements = edit.statements.map((statement, i) => {
      const place = library.statementPlace(read, statement, after);
      const box = place.model;

      return {
        kind: statement.kind,
        call: calls[i] ?? null,
        handles:
          statement.kind === "layer" || statement.kind === "xref"
            ? []
            : "handles" in statement
              ? [...statement.handles]
              : [statement.handle],
        box: box === undefined ? null : { min: [box[0], box[1]], max: [box[2], box[3]] },
        layouts: place.layouts.map(({ layout, box: [x0, y0, x1, y1] }) => ({
          name: layout,
          box: { min: [x0, y0], max: [x1, y1] },
        })),
      } satisfies EditSummary["statements"][number];
    });

    const errors = diagnostics.filter((d) => d.severity === "error").length;
    const summary = readSummary(library, after, context.shown, { min, max }, 0);

    return {
      ok: true,
      files,
      timings,
      drawing: {
        ...summary,
        counts: { ...summary.counts, errors, warnings: diagnostics.length - errors },
      },
      diagnostics,
      svg,
      fonts: svg === null ? [] : usedFonts("", svg),
      layouts: sheets,
      view: viewed,
      swatches: {},
      error: null,
      library: null,
      modules,
      edit: {
        source,
        name: edit.name,
        sha256: edit.sha256,
        read: read.sha256,
        applied,
        erased: shown.erased.size,
        moved: shown.moved.size,
        statements,
      },
      ...(changes && { changes }),
      ...(drawsChanges && !changesNow && { changesLater: id }),
    };
  } finally {
    collecting = undefined;
  }
}

/** True when a read left something of model space out past its limit. */
const pastTheLimit = (read: DrawingRead): boolean =>
  (read.model.other?.["past the limit"] ?? 0) > 0;

/**
 * The changed sheets of a job: each layout of each file, drawn from the project and again with the
 * copies in place, both read alike but for the blocks each copy's edit adds, which its read keeps
 * apart. Each xref of a host's model space is read by the areas its layouts show of it, and a file
 * that does not read whole is read by its layouts. A layout is given when its two pictures differ,
 * or when only the copies' could be drawn; one the copies cannot draw is a problem.
 */
async function drawSheets({
  files,
  fontRoot,
  fontFiles,
  copies: given,
  shows,
  reader: named,
  cwd,
}: SheetsRequest): Promise<DrawnSheet[]> {
  // SAFETY: the command's own copy of tsdraft has each function Library names.
  const library = (await import("tsdraft")) as CoreLibrary;
  // A file is known by its real path, so a reference in another case or through a link finds it.
  const copies = new Map(Object.entries(given).map(([path, copy]) => [realPath(path), copy]));
  const fileFor = (path: string): string => copies.get(realPath(path))?.copy ?? path;

  const blocksFor = (path: string): readonly string[] | undefined =>
    copies.get(realPath(path))?.blocks;

  const hintFor = (path: string): SheetHint | undefined => copies.get(realPath(path))?.hint;
  const windows = new Map<string, { host: number; hint: SheetHint }>();

  type Pictures = Map<string, { svg: string; workbooks?: WorkbookList } | string>;

  /** The sheets of one file: its pictures from the project and with the copies, drawn at once. */
  const ofFile = async (file: string, index: number): Promise<DrawnSheet[]> => {
    const out: DrawnSheet[] = [];
    const readers = await readersOf(file, named, cwd, fontRoot, fontFiles);

    /**
     * The picture of each layout of the file, from the project or with the copies, and with the
     * copies what keeps them from showing every change; or why there are none.
     */
    const draw = async (
      withCopies: boolean,
    ): Promise<
      { pictures: Pictures; problems: { problem: string; source?: string }[] } | string
    > => {
      const actual = withCopies ? fileFor(file) : file;
      let reader;

      try {
        reader = readers.readerOf(extname(actual));
      } catch (error) {
        if (error instanceof readers.ReaderRefusal) return error.message;
        throw error;
      }

      const blocks = withCopies ? blocksFor(file) : undefined;
      const cached: CachedRead = (options) => readers.cache.read(actual, reader, {}, options);
      const hint = windows.get(realPath(actual))?.hint ?? hintFor(file);
      const options = { geometry: true, oleObjects: true };
      let got = await readShown(library, cached, options, blocks, hint);

      if ("read" in got && pastTheLimit(got.read)) {
        const layouts = pictured(got.read);

        if (layouts.length > 0)
          got = await readShown(library, cached, { ...options, only: { layouts } }, blocks);
      }

      if ("skipped" in got) return `${file} was not read: ${got.skipped}`;
      const read = readers.measured(got.read);

      const context = await readContext(library, readers, file, read, false, {
        byArea: true,
        oleObjects: true,
        hintFor(path, areas) {
          const model = hintFor(path);

          if (!model || model === "whole") return model;
          // A host that needs a partial read runs in the second group itself.

          if (isObject(hintFor(file))) return undefined;

          const joint = { ...model, areas };
          const key = realPath(withCopies ? fileFor(path) : path);

          // Prefer the first host in the job, whichever read finishes first.
          if ((windows.get(key)?.host ?? Infinity) >= index)
            windows.set(key, { host: index, hint: joint });

          return joint;
        },
        ...(withCopies && { fileFor, blocksFor }),
      });

      const pictures: Pictures = new Map();
      const problems: { problem: string; source?: string }[] = [];
      let review = false;

      if (withCopies) {
        review = hasWorkbook(read);
        const past = `holds more of model space where the sheet shows it than a read keeps, so its pictures cannot show every change`;

        if (copies.has(realPath(file)) && pictured(read).length > 0 && pastTheLimit(read))
          problems.push({ problem: `${file} ${past}` });
        const seen = new Set<string>();

        for (const [name, path] of context.found) {
          const real = realPath(path);
          seen.add(real);
          const xref = context.options.xrefs?.[name];
          const xrefRead = xref !== undefined && "read" in xref ? xref.read : xref;

          if (!review && xrefRead) review = hasWorkbook(xrefRead);

          if (copies.has(real) && xrefRead !== undefined && pastTheLimit(xrefRead))
            problems.push({ problem: `${path}, as the xref ${JSON.stringify(name)}, ${past}` });
        }

        for (const source of shows[file] ?? [])
          if (!seen.has(realPath(source)))
            problems.push({
              problem: `${file} attaches no xref found as ${source}, so its pictures cannot show the edit`,
              source,
            });
      }

      for (const layout of pictured(read)) {
        try {
          const svg = library.readPicture(read, { ...context.options, layout }).svg;

          const workbooks = review
            ? workbookViews(file, context.found, library.sheetShows(read, layout, context.options))
            : undefined;

          pictures.set(layout, { svg, ...(workbooks && { workbooks }) });
        } catch (thrown) {
          pictures.set(
            layout,
            `its picture could not be drawn: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
          );
        }
      }

      return { pictures, problems };
    };

    const [drawn, was] = await Promise.all([draw(true), draw(false)]);

    if (isString(drawn)) return [{ file, layout: null, problem: drawn }];
    const after = drawn.pictures;
    const before = isString(was) ? was : was.pictures;

    for (const problem of drawn.problems) out.push({ file, layout: null, ...problem });

    for (const [layout, picture] of after) {
      if (isString(picture)) {
        out.push({ file, layout, problem: picture });
        continue;
      }

      const was = isString(before) ? undefined : before.get(layout);

      const same = was !== undefined && !isString(was) && was.svg === picture.svg;

      if (same && !picture.workbooks?.views.length && !picture.workbooks?.incomplete) continue;
      out.push({ file, layout, ...picture, ...(same && { unchanged: true as const }) });
    }

    return out;
  };

  // Let the hosts ask for the windows first, even in a job of just two drawings.
  // Return the answers in the order asked.
  const found: DrawnSheet[][] = [];
  const hosts: number[] = [];
  const partial: number[] = [];

  for (const [i, file] of files.entries()) (isObject(hintFor(file)) ? partial : hosts).push(i);

  for (const order of [hosts, partial]) {
    let next = 0;

    await Promise.all(
      Array.from({ length: Math.min(SHEETS_AT_ONCE, order.length) }, async () => {
        while (next < order.length) {
          const i = order[next++]!;
          found[i] = await ofFile(files[i]!, i);
        }
      }),
    );
  }

  return found.flat();
}

/** How many files the changed sheets' check draws at once. */
const SHEETS_AT_ONCE = 3;

/**
 * The sheets an edit names, each read whole, or by its layouts where it does not read whole, with
 * its xrefs by the areas its layouts show, and the source's read in place of each xref that is the
 * source, which a build replaces with the edited read.
 */
async function keptSheets(
  library: CoreLibrary,
  readers: Readers,
  source: string,
  read: DrawingRead,
  paths: readonly string[],
  drawNoPlot: boolean,
  edit: Edit,
): Promise<KeptSheet[]> {
  const names = new Map<string, number>();

  for (const path of paths) names.set(basename(path), (names.get(basename(path)) ?? 0) + 1);
  const out: KeptSheet[] = [];

  for (const [i, file] of paths.entries()) {
    const label =
      names.get(basename(file))! > 1
        ? (edit.sheets?.[i] ?? file).replaceAll("\\", "/")
        : basename(file);

    const drawn = await (async (): Promise<KeptSheet["drawn"]> => {
      track(file, fileVersion(file));
      let reader;

      try {
        reader = readers.readerOf(extname(file));
      } catch (error) {
        if (error instanceof readers.ReaderRefusal)
          return `The sheet ${file} is not read: ${error.message}`;
        throw error;
      }

      const cached: CachedRead = (options) => readers.cache.read(file, reader, {}, options);
      let got = await readShown(library, cached, { geometry: true });

      if ("read" in got && pastTheLimit(got.read) && pictured(got.read).length > 0)
        got = await readShown(library, cached, {
          geometry: true,
          only: { layouts: pictured(got.read) },
        });

      if ("skipped" in got) return `The sheet ${file} was not read: ${got.skipped}`;

      // A file the edit reads in part is read as the sheet shows it, and the edit laid over it.
      const context = await readContext(
        library,
        readers,
        file,
        readers.measured(got.read),
        drawNoPlot,
        {
          byArea: true,
          ...(edit.only === undefined && {
            readFor: (path: string) => (realPath(path) === realPath(source) ? read : undefined),
          }),
        },
      );

      const real = realPath(source);
      const shows = [...context.found].flatMap(([n, path]) => (realPath(path) === real ? [n] : []));

      if (shows.length === 0) return `The sheet ${file} attaches no xref of ${source}`;

      return {
        read: got.read,
        context,
        names: shows,
        preview: sheetPreview(library, got.read, context.options, shows),
      };
    })();

    out.push({ file, label, drawn });
  }

  return out;
}

/**
 * What a sheet shows of a file an edit reads in part, after the edit: the sheet's own read of the
 * file, with what the edit's read holds of model space as the edited read gives it, what it adds
 * after, and each block the edit changes or adds as the edited read gives it.
 */
function laidOver(shown: DrawingRead, read: DrawingRead, after: DrawingRead): DrawingRead {
  if (after === read) return shown;
  const inRead = new Set<string>();

  for (const e of read.model.entities ?? []) if (e.handle !== undefined) inRead.add(e.handle);
  const edited = new Map<string, ReadEntity>();

  for (const e of after.model.entities ?? []) if (e.handle !== undefined) edited.set(e.handle, e);
  const shownHandles = new Set<string>();

  for (const e of shown.model.entities ?? [])
    if (e.handle !== undefined) shownHandles.add(e.handle);

  const placed = new Set<string>();

  const entities = [
    ...(shown.model.entities ?? []).flatMap((e) => {
      if (e.handle === undefined || !inRead.has(e.handle)) return [e];
      const now = edited.get(e.handle);

      if (now === undefined) return [];
      placed.add(e.handle);

      return [now];
    }),
    // What the edit adds, and what it moves into the sheet's view from outside it.
    ...(after.model.entities ?? []).filter(
      (e) => e.handle === undefined || (!placed.has(e.handle) && !shownHandles.has(e.handle)),
    ),
  ];

  // A block the edit leaves as it was is the sheet's read of it, which may hold more of it.
  const unchanged = new Set(read.blocks);
  const shownBlocks = new Map(shown.blocks.map((b) => [b.handle, b]));

  const blocks = after.blocks.map((b) => (unchanged.has(b) ? (shownBlocks.get(b.handle) ?? b) : b));

  return { ...after, model: { ...shown.model, entities }, blocks };
}

/** Errors before warnings, each in the order found. */
const errorsBefore = (a: { severity: string }, b: { severity: string }) =>
  Number(a.severity === "warning") - Number(b.severity === "warning");

/** Adds the kind, layer and box of the entity a diagnostic is about. */
function aboutEntity(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  found: Diagnostic,
): BuildDiagnostic {
  const d = withPath(found);

  const layout =
    d.layout === undefined ? undefined : drawing.layouts?.find((l) => l.name === d.layout);

  if (d.viewport !== undefined) {
    // A viewport's box is its rectangle on the sheet.
    const rectangle = layout && viewportBox(library, drawing, layout, d.viewport)?.rectangle;

    return rectangle ? { ...d, bounds: rectangle } : d;
  }

  // An entity of a block is counted in its block, and its box is in the block's coordinates.
  // One of a layout is counted on its layout, and its box is on the sheet.
  const entities =
    d.block !== undefined
      ? (drawing.blocks?.find((b) => b.name === d.block)?.entities ?? [])
      : d.layout !== undefined
        ? (layout?.entities ?? [])
        : drawing.entities;

  const entity = d.entity === undefined ? undefined : entities[d.entity];

  if (!entity || entity === LEFT_OUT) return d;
  // toSVG works out the box, so it agrees with the drawing's extents and the picture. An entity
  // on a layer that is off, frozen or not plotted still has a box.
  const one = { ...drawing, layers: shownLayers(drawing), entities: [entity] };
  const { min, max } = framed(library.toSVG(one, { margin: 0, xrefs: referenced }));
  const bounds: Box = { min, max };

  return { ...d, kind: entity.kind, layer: entity.layer, bounds };
}

/**
 * What `inspectText` warns of in the drawing's text as it plots, each with the kind of the
 * entity that draws the text. A warning brings its own box. It is never the reason a build
 * fails: a drawing made by hand that it cannot read has no such warnings.
 */
function textWarnings(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  drawNoPlot: boolean,
  checked: Omit<TextOptions, "drawNoPlot" | "xrefs"> = {},
): BuildDiagnostic[] {
  try {
    const { over, leaderLayers, ...rest } = checked;
    const options: TextOptions = { drawNoPlot, xrefs: referenced, ...rest };
    // A copy of tsdraft from before `over` or `leaderLayers` never reads them: each given is read
    // through a getter, so one it never asks for is said to be unchecked.
    const unread = new Map<string, string>();

    for (const [name, value, flag] of [
      ["over", over, "--over"],
      ["leaderLayers", leaderLayers, "--leader-layers"],
    ] as const) {
      if (value === undefined) continue;
      unread.set(name, flag);

      Object.defineProperty(options, name, {
        enumerable: true,
        get: () => {
          unread.delete(name);

          return value;
        },
      });
    }

    const found = library.inspectText?.(drawing, options) ?? [];

    const unchecked = [...unread.values()].map((flag): BuildDiagnostic => ({
      rule: "text-check-capped",
      severity: "warning",
      message: `The copy of tsdraft this drawing imports reads no ${flag}, so the text was not held to it. Update it`,
    }));

    const warnings = found.map((warning) => {
      const entities =
        warning.layout === undefined
          ? drawing.entities
          : drawing.layouts?.find((l) => l.name === warning.layout)?.entities;

      const kind = warning.entity === undefined ? undefined : entities?.[warning.entity]?.kind;

      return withPath(kind === undefined ? warning : { ...warning, kind });
    });

    return [...warnings, ...unchecked];
  } catch (thrown) {
    // With checks asked for, a check that could not run says so.
    if (Object.keys(checked).length === 0) return [];
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return [
      {
        rule: "text-check-capped",
        severity: "warning",
        message: `inspectText stopped with an error, so the text was not checked: ${reason}`,
      },
    ];
  }
}

/**
 * What `--ratio`, `--over`, `--over-skip` and `--leader-layers` give `inspectText`, with the file
 * drawn over read with geometry by the command's own copy of tsdraft, or the one warning that
 * says why the text was not held to them: a ratio the library refuses, or a file it cannot read.
 */
async function textCheckOptions(
  drawing: Drawing,
  check: TextCheck | undefined,
): Promise<
  { readonly options: Omit<TextOptions, "drawNoPlot" | "xrefs"> } | { problem: BuildDiagnostic }
> {
  if (check === undefined) return { options: {} };
  // SAFETY: the command's own copy of tsdraft has each function Library names.
  const library = (await import("tsdraft")) as CoreLibrary;

  try {
    const scale =
      check.ratio === undefined ? undefined : { ratio: check.ratio, units: drawing.units };

    const over =
      check.over === undefined
        ? undefined
        : {
            read: await library.readDXF(readFileSync(check.over), { geometry: true }),
            ...(check.overSkip !== undefined && { skipLayers: check.overSkip }),
          };

    return {
      options: {
        ...(scale !== undefined && { scale }),
        ...(over !== undefined && { over }),
        ...(check.leaderLayers !== undefined && { leaderLayers: check.leaderLayers }),
      },
    };
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return {
      problem: {
        rule: "text-check-capped",
        severity: "warning",
        message: `The text was not checked, since --over could not be read: ${reason}`,
      },
    };
  }
}

/**
 * What `inspectDimensions` warns of in what the drawing's dimensions measure, each with the kind
 * of the dimension, on the same terms as `textWarnings`.
 */
function dimensionWarnings(
  library: Library,
  drawing: Drawing,
  referenced: GivenXrefs,
  drawNoPlot: boolean,
): BuildDiagnostic[] {
  try {
    const found = library.inspectDimensions?.(drawing, { drawNoPlot, xrefs: referenced }) ?? [];

    return found.map((warning) => {
      const entities =
        warning.layout === undefined
          ? drawing.entities
          : drawing.layouts?.find((l) => l.name === warning.layout)?.entities;

      const kind = warning.entity === undefined ? undefined : entities?.[warning.entity]?.kind;

      return withPath(kind === undefined ? warning : { ...warning, kind });
    });
  } catch {
    return [];
  }
}

/**
 * The inserts and multileaders of model space and the layouts that place a block the edit changed
 * in more than how it looks, whose text and shafts move with the block's definition.
 */
function ofChangedBlocks(library: CoreLibrary, read: DrawingRead, after: DrawingRead): string[] {
  // A block's base and its entities, each less how it looks.
  const placed = (b: DrawingRead["blocks"][number]) =>
    JSON.stringify([
      b.base,
      (b.entities ?? []).map((e) => Object.entries(e).filter(([key]) => !LOOKS.has(key))),
    ]);

  // A block's name is compared as CAD programs compare it.
  const was = new Map(read.blocks.map((b) => [library.layerKey(b.name), b]));

  const changed = new Set(
    after.blocks.flatMap((b) => {
      const before = was.get(library.layerKey(b.name));

      return before !== undefined && before !== b && placed(before) !== placed(b)
        ? [library.layerKey(b.name)]
        : [];
    }),
  );

  if (changed.size === 0) return [];

  return [after.model.entities, ...after.layouts.map((l) => l.entities)].flatMap((list) =>
    (list ?? []).flatMap((e) => {
      if (e.handle === undefined) return [];

      if (e.kind === "insert") return changed.has(library.layerKey(e.block)) ? [e.handle] : [];

      return e.kind === "multileader" &&
        e.block !== undefined &&
        changed.has(library.layerKey(e.block.name))
        ? [e.handle]
        : [];
    }),
  );
}

/** The handles of the entities of model space and the layouts that an edit changed in place. */
function changedInPlace(read: DrawingRead, after: DrawingRead): string[] {
  const byHandle = (r: DrawingRead) => {
    const out = new Map<string, ReadEntity>();

    for (const list of [r.model.entities, ...r.layouts.map((l) => l.entities)]) {
      for (const e of list ?? []) if (e.handle !== undefined) out.set(e.handle, e);
    }

    return out;
  };

  const was = byHandle(read);

  return [...byHandle(after)].flatMap(([handle, now]) => {
    const before = was.get(handle);

    return before !== undefined && before !== now && JSON.stringify(before) !== JSON.stringify(now)
      ? [handle]
      : [];
  });
}

/** What an entity holds that changes how it looks, and not where it plots or what it reads. */
// A layer is not among them: moving a text to another layer may show what was hidden.
const LOOKS = new Set([
  "color",
  "trueColor",
  "linetype",
  "linetypeScale",
  "lineweight",
  "transparency",
  "plotStyle",
]);

/**
 * The handles to judge, less those of the entities the edit changed only in how they look, as a
 * text given another color or layer: its place is the file's, and so are its collisions.
 */
function placedOnly(read: DrawingRead, after: DrawingRead, handles: Set<string>): Set<string> {
  const byHandle = (r: DrawingRead) => {
    const out = new Map<string, ReadEntity>();

    for (const list of [r.model.entities, ...r.layouts.map((l) => l.entities)]) {
      for (const e of list ?? [])
        if (e.handle !== undefined && handles.has(e.handle)) out.set(e.handle, e);
    }

    return out;
  };

  // The entity's own fields less how it looks; an attribute's look changes with its insert's.
  const placed = (e: ReadEntity) =>
    JSON.stringify(Object.entries(e).filter(([key]) => !LOOKS.has(key)));

  const [was, is] = [byHandle(read), byHandle(after)];

  return new Set(
    [...handles].filter((h) => {
      const before = was.get(h);
      const now = is.get(h);

      return before === undefined || now === undefined || placed(before) !== placed(now);
    }),
  );
}

/**
 * The handles to judge, with each insert the edit changed only in its attributes standing as the
 * attributes it changed: filling in a title block's revision moves nothing else of it.
 */
function attributesOnly(read: DrawingRead, after: DrawingRead, handles: Set<string>): Set<string> {
  const inserts = (r: DrawingRead) => {
    const out = new Map<string, ReadEntity & { readonly kind: "insert" }>();

    for (const list of [r.model.entities, ...r.layouts.map((l) => l.entities)]) {
      for (const e of list ?? [])
        if (e.kind === "insert" && e.handle !== undefined) out.set(e.handle, e);
    }

    return out;
  };

  const [was, is] = [inserts(read), inserts(after)];
  const out = new Set(handles);

  for (const handle of handles) {
    const before = was.get(handle);
    const now = is.get(handle);

    if (before === undefined || now === undefined) continue;

    const { attributes: a, ...restBefore } = before;
    const { attributes: b, ...restNow } = now;

    // Its look may change with its attributes: an insert given a color is still where it was.
    const unlooked = (rest: typeof restNow) =>
      JSON.stringify(Object.entries(rest).filter(([k]) => !LOOKS.has(k)));

    // Only an insert whose attributes are all that changed: one the edit left as it was, as an
    // insert of a block it redefined, is judged whole.
    if (unlooked(restBefore) !== unlooked(restNow)) continue;

    if (JSON.stringify(a ?? []) === JSON.stringify(b ?? [])) continue;

    out.delete(handle);
    const old = new Map((a ?? []).map((x) => [x.handle, JSON.stringify(x)]));

    for (const x of b ?? []) {
      if (x.handle !== undefined && old.get(x.handle) !== JSON.stringify(x)) out.add(x.handle);
    }
  }

  return out;
}

/** The dimensions of a read's spaces, by handle. */
function dimensionsByHandle(read: DrawingRead): Map<string, ReadEntity> {
  const out = new Map<string, ReadEntity>();

  for (const list of [read.model.entities, ...read.layouts.map((l) => l.entities)]) {
    for (const e of list ?? []) {
      if (e.handle !== undefined && /dimension/.test(e.kind)) out.set(e.handle, e);
    }
  }

  return out;
}

/** The points a read dimension measures. */
function measuredOf(e: ReadEntity): readonly unknown[] {
  switch (e.kind) {
    case "dimension":
      return [e.from, e.to];
    case "radial-dimension":
      return [e.center, e.point];
    case "angular-dimension":
      return [e.vertex, e.from, e.to, e.first, e.second];
    case "ordinate-dimension":
      return [e.feature, e.origin];
    case "arc-length-dimension":
      return [e.center, e.radius, e.startAngle, e.endAngle];
    default:
      return [];
  }
}

/**
 * What `inspectReadDimensions` warns of the dimensions an edit adds or moves, by their handles in
 * the read after the edit. A throw from it, as from a drawing it cannot read, gives no warnings.
 */
function editDimensionWarnings(
  library: CoreLibrary,
  after: DrawingRead,
  handles: ReadonlySet<string>,
  options: {
    readonly drawNoPlot?: boolean | undefined;
    readonly xrefs?: GivenXrefReads | undefined;
    readonly pageSizes?: UnderlayPageSizes | undefined;
  },
): BuildDiagnostic[] {
  try {
    return library
      .inspectReadDimensions(after, {
        handles,
        ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
        ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
        ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
      })
      .map((w): BuildDiagnostic => ({
        rule: w.rule,
        severity: w.severity,
        message: w.message,
        ...(w.handle !== undefined && { handle: w.handle }),
        ...(w.layout !== undefined && { layout: w.layout }),
        ...(w.layer !== undefined && { layer: w.layer }),
        ...(w.point !== undefined && { point: w.point }),
        ...(w.at !== undefined && { at: w.at }),
        ...(w.bounds !== undefined && { bounds: w.bounds }),
      }));
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    // A check that could not run judged nothing, and says so.
    return [
      {
        rule: "dimension-check-capped",
        severity: "warning",
        message: `inspectReadDimensions stopped with an error, so the dimensions the edit adds or moves were not judged: ${reason}`,
      },
    ];
  }
}

/** The units of `$INSUNITS` tsdraft draws in. */
const FILE_UNITS = new Map<number, Units>([
  [1, "in"],
  [2, "ft"],
  [4, "mm"],
  [5, "cm"],
  [6, "m"],
]);

/**
 * The scale an edit's text keeps clear on paper by: its ratio, with the file's units, or the
 * edit's own for a file that states none. Undefined without a ratio, or with no units.
 */
function scaleOf(edit: Edit, read: DrawingRead): PaperScale | undefined {
  const ratio: unknown = edit.ratio;

  if (!isNumber(ratio) || !Number.isFinite(ratio) || !(ratio > 0)) return undefined;
  const units = FILE_UNITS.get(read.header.insunits ?? 0) ?? edit.units;

  return units === undefined ? undefined : { ratio, units };
}

/**
 * What `inspectReadText` warns of the text an edit adds or moves, by their handles in the read
 * after the edit. A copy of tsdraft from before `inspectReadText` gives none; a throw from it
 * gives one warning that the text was not judged.
 */
function editTextWarnings(
  library: CoreLibrary,
  after: DrawingRead,
  handles: ReadonlySet<string>,
  drawn: ReadonlySet<string>,
  options: {
    readonly added?: ReadonlySet<string>;
    readonly units?: Units;
    readonly drawNoPlot?: boolean | undefined;
    readonly xrefs?: GivenXrefReads | undefined;
    readonly pageSizes?: UnderlayPageSizes | undefined;
    readonly scale?: PaperScale | undefined;
  },
): BuildDiagnostic[] {
  if (handles.size === 0 || !isFunction(library.inspectReadText)) return [];

  try {
    return library
      .inspectReadText(after, {
        handles,
        drawn,
        checkLeaderTips: true,
        ...(options.added !== undefined && { added: options.added }),
        ...(options.units !== undefined && { units: options.units }),
        ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
        ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
        ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
        ...(options.scale !== undefined && { scale: options.scale }),
      })
      .map((w): BuildDiagnostic => ({
        rule: w.rule,
        severity: w.severity,
        message: w.message,
        ...(w.handle !== undefined && { handle: w.handle }),
        ...(w.otherHandle !== undefined && { otherHandle: w.otherHandle }),
        ...(w.viewport !== undefined && { viewport: w.viewport }),
        ...(w.viewportHandle !== undefined && { viewportHandle: w.viewportHandle }),
        ...(w.layout !== undefined && { layout: w.layout }),
        ...(w.layer !== undefined && { layer: w.layer }),
        ...(w.bounds !== undefined && { bounds: w.bounds }),
      }));
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    // A check that could not run judged nothing, and says so.
    return [
      {
        rule: "text-check-capped",
        severity: "warning",
        message: `inspectReadText stopped with an error, so the text the edit adds or moves was not judged: ${reason}`,
      },
    ];
  }
}

/**
 * What `checkIntent` warns of where the drawing does not hold to the file's export `intent`,
 * each with the kind of the entity it names. A warning brings its own box. It is never the
 * reason a build fails. A copy of tsdraft from before `checkIntent`, or a throw from it, gives
 * one warning that the intent was not checked.
 */
function intentWarnings(library: Library, drawing: Drawing, intent: Intent): BuildDiagnostic[] {
  if (library.checkIntent === undefined) {
    return [
      {
        rule: "intent-unchecked",
        severity: "warning",
        message:
          "The copy of tsdraft this drawing imports has no checkIntent, so the export `intent` was not checked. Update it",
      },
    ];
  }

  try {
    return library.checkIntent(drawing, intent).map((warning) => {
      const kind =
        warning.entity === undefined ? undefined : drawing.entities?.[warning.entity]?.kind;

      return withPath(kind === undefined ? warning : { ...warning, kind });
    });
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message : String(thrown);

    return [
      {
        rule: "intent-unchecked",
        severity: "warning",
        message: `checkIntent stopped with an error, so the export \`intent\` was not checked: ${reason}`,
      },
    ];
  }
}

/** Gives the file of a diagnostic's `call` as a path, as `error.file` is: Node's stack has a URL. */
function withPath<D extends Pick<Diagnostic, "call">>(d: D): D {
  return d.call ? { ...d, call: { ...d.call, file: toPath(d.call.file) } } : d;
}

/**
 * The diagnostics of a `DrawingError`, as `toDXF` and the builder throw. Matched by shape:
 * tsdraft may be another copy.
 */
function drawingErrorDiagnostics(cause: unknown): Diagnostic[] {
  const thrown: ThrownFields | undefined = isObject(cause) ? cause : undefined;
  const diagnostics = thrown?.diagnostics;

  return cause instanceof Error && cause.name === "DrawingError" && Array.isArray(diagnostics)
    ? diagnostics.map(withPath)
    : [];
}

/** The file an import named that does not exist, so its creation can be watched. */
function missingFile(cause: unknown): FileVersion[] {
  if (!(cause instanceof Error)) return [];
  const thrown: ThrownFields = cause;

  if (thrown.code !== "ERR_MODULE_NOT_FOUND") return [];
  const { url } = thrown;
  const named = /^Cannot find module '([^']+)'/.exec(cause.message)?.[1];

  const path =
    isString(url) && url.startsWith("file:") ? fileURLToPath(url) : named && toPath(named);

  return path && isAbsolute(path) && tracked(path) ? [[path, null]] : [];
}

/**
 * Says what is wrong with an `xrefs` export, or returns undefined: it is an object that gives
 * a drawing for each xref the pictures are to draw, by the xref's name, as a Drawing or as
 * `{ drawing, xrefs }` with the drawings that drawing's own xrefs stand for.
 */
function notXrefs(module: DrawingModule): string | undefined {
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
function drawingOf(value: unknown): Drawing | string {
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

/**
 * The copy of tsdraft that checks and draws the drawing. The drawing file's own import decides,
 * since that is the version its project chose. In order:
 *
 * 1. what the drawing file itself imports that is the library by its package: the entry of a
 *    package named `tsdraft`, reached by name, as source, or through an alias;
 * 2. with none of those, what the file itself imports that exports all of `createDrawing`,
 *    `lint`, `toSVG` and `toDXF`: a copy kept under another name, or a kit that passes the
 *    library on. Two of the names would not do, since a helper of the user's may export them;
 * 3. the one copy the build loaded, when the file imports none itself and a helper did;
 * 4. the copy the file would get by importing `tsdraft` by name, which is its project's. This
 *    settles a build that loaded several copies, and one that loaded none;
 * 5. the first copy the build loaded, when it loaded several and the project has none;
 * 6. the library this command was installed with.
 */
async function findLibrary(file: string): Promise<{ library: Library; entry: string | null }> {
  const isLibrary = (path: string) =>
    /[\\/]index\.[jt]s$/.test(path) && packageName(path) === "tsdraft";

  const load = async (path: string): Promise<object> => await import(pathToFileURL(path).href);

  const found = (library: Library, path: string) => ({
    library,
    entry: ownEntries.includes(path) ? path : null,
  });

  const own = imported.get(file) ?? [];

  for (const path of own.filter(isLibrary)) {
    const library = await load(path);

    if (exportsFunctions(library, "lint", "toSVG")) return found(library, path);
  }

  for (const path of own.filter((path) => /\.m?[jt]s$/.test(path))) {
    const library = await load(path);

    if (exportsFunctions(library, "createDrawing", "lint", "toSVG", "toDXF")) {
      return found(library, path);
    }
  }

  const all = [...loaded].flatMap((url) => {
    const path = fileURLToPath(url);

    return isLibrary(path) ? [path] : [];
  });

  const named: string[] = [];

  try {
    named.push(createRequire(file).resolve("tsdraft"));
  } catch {
    // The drawing's folder has no tsdraft of its own.
  }

  for (const path of [...(all.length === 1 ? all : []), ...named, ...all]) {
    const library = await load(path);

    if (exportsFunctions(library, "lint", "toSVG")) return found(library, path);
  }

  // SAFETY: the command's own copy of tsdraft has each function Library names, and the worker
  // gives it only what it takes, as it does any copy.
  const installed = (await import("tsdraft")) as Library;

  return found(installed, fileURLToPath(import.meta.resolve("tsdraft")));
}

/**
 * Whether a module exports a function by each name, as a copy of tsdraft does. The rest of
 * `Library` is each optional, and each use checks it.
 */
function exportsFunctions(module: unknown, ...names: string[]): module is Library {
  return (
    isObject(module) &&
    names.every((name) => isFunction(Object.getOwnPropertyDescriptor(module, name)?.value))
  );
}

const packageNames = new Map<string, string | undefined>();

/** The name in the nearest package.json above a file. */
function packageName(path: string): string | undefined {
  const dir = dirname(path);

  if (packageNames.has(dir)) return packageNames.get(dir);
  let name: string | undefined;

  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

    // A package.json of `null` has no name to read, as one that cannot be read.
    if (parsed === null) throw new TypeError("The package.json is null");
    name = isObject(parsed) && "name" in parsed && isString(parsed.name) ? parsed.name : undefined;
  } catch {
    name = dir === dirname(dir) ? undefined : packageName(dir);
  }

  packageNames.set(dir, name);

  return name;
}

/** The rectangle of a viewport on its sheet and the box of model space it shows. */
function viewportBox(
  library: Library,
  drawing: Drawing,
  layout: Layout,
  index: number,
): { rectangle: Box; shows: Box } | undefined {
  const paper = library.PAPERS?.[layout.paper];
  const viewport = layout.viewports[index];

  if (!paper || !viewport || !library.viewportView) return undefined;

  try {
    const view = library.viewportView(viewport, paper.units, drawing.units);
    const [x, y] = view.paperCenter;

    return {
      rectangle: {
        min: [x - view.width / 2, y - view.height / 2],
        max: [x + view.width / 2, y + view.height / 2],
      },
      shows: { min: [view.box[0], view.box[1]], max: [view.box[2], view.box[3]] },
    };
  } catch {
    // The viewport breaks a rule, which the diagnostics say.
    return undefined;
  }
}

/**
 * Gives, for a picture, the fonts of the drawings that its text is set in: each font of a text
 * style, or of the `Standard` style, whose font family the picture has.
 */
function fontsIn(library: Library, drawings: readonly Drawing[]): (svg: string) => string[] {
  const fonts = new Set(["txt.shx"]);
  const supplied = new Map<string, string>();

  for (const drawing of drawings) {
    for (const style of Array.isArray(drawing.textStyles) ? drawing.textStyles : []) {
      if (isString(style?.font)) fonts.add(style.font);
      const face = library.textFontOf?.(style);

      if (face) supplied.set(face.family, `"${face.family}", sans-serif`);
    }
  }

  const families = [...fonts].flatMap((font) => {
    const family = library.FONTS?.[font]?.family;

    return family === undefined ? [] : [[font, family] as const];
  });

  for (const entry of supplied) families.push(entry);

  return (svg) => {
    const drawn = new Set<string>();

    for (const [, family] of svg.matchAll(/ font-family="([^"]*)"/g)) {
      drawn.add(family!.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
    }

    return families.flatMap(([font, family]) => (drawn.has(family) ? [font] : [])).sort();
  };
}

/** Each layout whose paper tsdraft knows, with each of its viewports that can be worked out. */
function layoutSummaries(library: Library, drawing: Drawing): LayoutSummary[] {
  return (drawing.layouts ?? []).flatMap((layout) => {
    const paper = library.PAPERS?.[layout.paper];

    if (!paper || !Array.isArray(layout.viewports) || !Array.isArray(layout.entities)) return [];
    // toSVG finds a viewport's layer as CAD does, whatever the case of its name, and draws
    // the border when that layer plots. So the sheet is drawn once more with nothing on it but
    // its viewports, and each border it has is one that plots.
    let borders = "";

    try {
      const bare = { ...drawing, entities: [], layouts: [{ ...layout, entities: [] }] };
      borders = library.toSVG(bare, { layout: layout.name });
    } catch {
      // A viewport breaks a rule, which the diagnostics say.
    }

    return [
      {
        name: layout.name,
        paper: layout.paper,
        paperUnits: paper.units,
        width: paper.width,
        height: paper.height,
        plotStyle: layout.plotStyle ?? "monochrome.ctb",
        entities: layout.entities.length,
        inserts: insertSummaries(library, drawing, layout.entities),
        dimensions: dimensionSummaries(library, drawing, layout.entities),
        viewports: layout.viewports.flatMap((viewport, index) => {
          const box = viewportBox(library, drawing, layout, index);

          if (!box) return [];

          return [
            {
              id: viewport.id ?? null,
              ...(viewport.view !== undefined && { view: viewport.view }),
              layer: viewport.layer,
              border: borders.includes(`data-viewport-border="${index}"`),
              rectangle: box.rectangle,
              ratio: viewport.ratio,
              center: viewport.center,
              shows: box.shows,
            },
          ];
        }),
      },
    ];
  });
}

function layerSummaries(drawing: Drawing): LayerSummary[] {
  const counts = new Map<string, number>();

  for (const e of drawing.entities) counts.set(e.layer, (counts.get(e.layer) ?? 0) + 1);

  return drawing.layers.map((l) => ({
    name: l.name,
    color: l.color,
    linetype: l.linetype ?? "Continuous",
    lineweight: l.lineweight ?? "Default",
    off: l.off === true,
    frozen: l.frozen === true,
    plot: l.plot !== false,
    entities: counts.get(l.name) ?? 0,
  }));
}

/** The entities of each layout whose list of them can be read. */
function sheetEntities(drawing: Drawing): (readonly Entity[])[] {
  return (drawing.layouts ?? []).flatMap((layout) =>
    Array.isArray(layout?.entities) ? [layout.entities] : [],
  );
}

/** The block an insert places, found as the library that checks the drawing finds it. */
function blockNamed(library: Library, drawing: Drawing, name: unknown): Block | undefined {
  // A drawing made by hand may give an insert a name of another type.
  return isString(name) ? library.findBlock?.(drawing, name) : undefined;
}

function blockSummaries(library: Library, drawing: Drawing): BlockSummary[] {
  const blocks = drawing.blocks ?? [];
  const placed = new Map<unknown, number>();

  for (const entities of [
    drawing.entities,
    ...blocks.map((b) => b.entities),
    ...sheetEntities(drawing),
  ]) {
    for (const e of entities) {
      if (e.kind !== "insert") continue;
      const block = blockNamed(library, drawing, e.block);
      placed.set(block, (placed.get(block) ?? 0) + 1);
    }
  }

  return blocks.map((b) => ({
    name: b.name,
    entities: b.entities.length,
    attributes: (b.attributes ?? []).map((a) => a.tag),
    inserts: placed.get(b) ?? 0,
  }));
}

/** The xref an insert places, found as the library that checks the drawing finds it. */
function xrefNamed(library: Library, drawing: Drawing, name: unknown): Xref | undefined {
  if (!isString(name) || blockNamed(library, drawing, name)) return undefined;

  return library.findXref?.(drawing, name);
}

/**
 * A drawing the file gives for an xref, under the name it gives it by, or the preview of a
 * title block of its standard whose border is the xref.
 */
interface Given {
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
function givenDrawings(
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
function exportedXrefs(library: Library, drawing: Drawing, referenced: GivenXrefs): GivenXrefs {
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

/** The most bytes a shape file is read to, and the shape files of a drawing all told. */
const SHX_FILE_BYTES = 4_000_000;
const SHX_BYTES = 64 << 20;

/**
 * How a copy of tsdraft names shape files: the key it finds a file by, the field of a mark that
 * holds its shape's number, and whether it takes the files as `OLDER_SHX.option`, as a copy from
 * before the SHX names does.
 */
interface ShxNames {
  readonly key: (file: string) => string;
  readonly glyph: string;
  readonly older: boolean;
}

/** How the library names shape files, or undefined for a copy of tsdraft from before shapes. */
function shxNamesOf(library: Library): ShxNames | undefined {
  const key = library.shxFileKey;

  if (isFunction(key)) return { key, glyph: "glyph", older: false };
  const older = library[OLDER_SHX.key];

  return isFunction(older) ? { key: older, glyph: OLDER_SHX.glyph, older: true } : undefined;
}

/**
 * The shape files a drawing's linetypes name, by the name a mark gives, each read once from the
 * folder of the drawing's file, where its name is found as the library's key of a shape file
 * finds it. Each is tracked where it is or would be, so `tsdraft dev` builds again when one is
 * copied there or changes. A file not there, or too long, is left out, and `lint` warns of its
 * shapes. Empty for a copy of tsdraft from before shapes.
 */
function shxFilesOf(library: Library, drawing: Drawing, file: string): ShxFiles {
  const named = shxNamesOf(library);

  if (named === undefined) return {};
  const { key, glyph } = named;
  const names: string[] = [];

  for (const linetype of Array.isArray(drawing.linetypes) ? drawing.linetypes : []) {
    // A drawing made by hand may hold anything in its lists.
    const given: LinetypeFields | null | undefined = linetype;
    const marks = given?.marks;

    for (const m of Array.isArray(marks) ? marks : []) {
      const mark: MarkFields | null | undefined = m;
      const named = mark?.file;

      if (isObject(mark) && glyph in mark && isString(named)) names.push(named);
    }
  }

  if (names.length === 0) return {};
  const folder = dirname(file);
  // The folder's shape files, each by its key, folded once.
  const found = new Map<string, string>();

  try {
    for (const entry of readdirSync(folder))
      if (/\.shx$/i.test(entry) && !found.has(key(entry))) found.set(key(entry), entry);
  } catch {
    // A folder that cannot be read has no shape files.
  }

  // A record of no prototype, so a file named `__proto__` is a name like any other.
  const files: Record<string, Uint8Array> = Object.create(null);
  // Each spelling a mark gives has an entry, and each file is read once.
  const bytesOf = new Map<string, Uint8Array | undefined>();
  const given = new Set<string>();
  let total = 0;

  for (const name of names) {
    if (given.has(key(name))) continue;
    given.add(key(name));
    const base = name.replaceAll("\\", "/").split("/").at(-1) ?? "";
    const k = key(base);

    if (base === "") continue;

    if (!bytesOf.has(k)) {
      const entry = found.get(k);
      const at = join(folder, entry ?? (/\.shx$/i.test(base) ? base : `${base}.shx`));
      track(at, fileVersion(at));
      let bytes: Uint8Array | undefined;

      if (entry !== undefined) {
        try {
          const stats = statSync(at);
          const size = stats.size;

          // A pipe or a device has no size, and could hold the build forever.
          if (stats.isFile() && size <= SHX_FILE_BYTES && total + size <= SHX_BYTES) {
            total += size;
            bytes = new Uint8Array(readFileSync(at));
          }
        } catch {
          // A file that cannot be read is left out.
        }
      }

      bytesOf.set(k, bytes);
    }

    const bytes = bytesOf.get(k);

    if (bytes !== undefined) files[name] = bytes;
  }

  return named.older ? { [OLDER_SHX.option]: files } : { shx: files };
}

/** The files of a drawing's images, by path, and what is wrong with them. */
interface RasterFiles {
  readonly images: Record<string, Uint8Array> | undefined;
  readonly diagnostics: BuildDiagnostic[];
}

/** The most bytes the files of a drawing's images are read to, all told. */
const RASTER_BYTES = 1 << 30;

/**
 * The bytes of a file a drawing names, or null when there is none. One that is not a plain file,
 * such as a pipe or a device, or is over `RASTER_BYTES`, is not read: it could hold a build
 * forever or fill its memory.
 */
function readNamed(at: string): Uint8Array | null {
  try {
    const found = statSync(at);

    return found.isFile() && found.size <= RASTER_BYTES ? new Uint8Array(readFileSync(at)) : null;
  } catch {
    return null;
  }
}

/**
 * The files of a drawing's images, by each image's path as the drawing gives it, read from the
 * folder of the drawing's file, with what is wrong with each: one that is not there, is not a PNG
 * or a JPEG, or has other pixels than its image gives it, which the picture then draws as its
 * frame and its path, as the leading CAD app draws an image whose file it cannot find. Each is
 * tracked, so `tsdraft dev` builds again when one changes. `budget` counts the bytes read for
 * every drawing of the build, and once it is spent nothing more is read. `xref` names the xref
 * the drawing stands for. Undefined for a copy of tsdraft from before images.
 */
function rasterFiles(
  library: Library,
  drawing: Drawing,
  file: string,
  budget: { total: number },
  xref?: string,
): RasterFiles {
  if (!isFunction(library.rasterSize)) return { images: undefined, diagnostics: [] };

  if (budget.total > RASTER_BYTES) return { images: {}, diagnostics: [] };
  const of = xref === undefined ? "" : ` of the xref ${JSON.stringify(xref)}`;
  const images: Record<string, Uint8Array> = {};
  const diagnostics: BuildDiagnostic[] = [];
  const seen = new Set<string>();

  const lists: unknown[] = [
    drawing.entities,
    ...(Array.isArray(drawing.layouts) ? drawing.layouts.map((l) => l?.entities) : []),
    ...(Array.isArray(drawing.blocks) ? drawing.blocks.map((b) => b?.entities) : []),
  ];

  for (const list of lists) {
    if (!Array.isArray(list)) continue;

    for (const e of list) {
      const entity: unknown = e;

      if (!isObject(entity)) continue;
      const fields: PictureEntityFields = entity;

      if (fields.kind !== "image") continue;
      const { path, pixels } = fields;

      if (!isString(path) || seen.has(path) || isAbsolute(path) || /^[A-Za-z]:/.test(path)) {
        continue;
      }

      seen.add(path);
      const at = join(dirname(file), path.replaceAll("\\", "/"));
      // A link is watched beside the file it leads to, whose change it does not see.
      track(at, fileVersion(at));

      try {
        const real = realpathSync(at);

        if (real !== at) track(real, fileVersion(real));
      } catch {
        // A missing file has no file behind it.
      }

      const bytes = readNamed(at);

      if (bytes === null) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The file of the image ${JSON.stringify(path)}${of} is not at ${at}, so the pictures draw its frame and its path, as the leading CAD app draws an image whose file it cannot find`,
        });
        continue;
      }

      budget.total += bytes.length;

      if (budget.total > RASTER_BYTES) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The files of the drawing's images come to more than ${RASTER_BYTES} bytes, so the pictures draw the image ${JSON.stringify(path)}${of} and those after it as frames`,
        });

        return { images, diagnostics };
      }

      const size = library.rasterSize(bytes);

      if (size === undefined) {
        diagnostics.push({
          rule: "image",
          severity: "warning",
          message: `The file of the image ${JSON.stringify(path)}${of} is not a PNG or a JPEG the pictures can draw, so they draw its frame and its path`,
        });
        continue;
      }

      if (!Array.isArray(pixels) || pixels[0] !== size[0] || pixels[1] !== size[1]) {
        diagnostics.push({
          rule: "image",
          severity: "error",
          message: `The file of the image ${JSON.stringify(path)}${of} is ${size[0]} by ${size[1]} pixels, and the drawing gives it ${JSON.stringify(pixels)}: the leading CAD app would plot it at the wrong size. Give it the file's pixels, which rasterSize reads`,
        });
        continue;
      }

      images[path] = bytes;
    }
  }

  return { images, diagnostics };
}

/** The pictures of a drawing's underlays' pages, by path and then page, and what is wrong. */
interface PageFiles {
  readonly underlays: Record<string, Record<string, Uint8Array>> | undefined;
  readonly diagnostics: BuildDiagnostic[];
}

/**
 * The pictures of the pages a drawing's underlays show, by each underlay's path as the drawing
 * gives it, then by its page: `<file>.page<N>.png` beside the PDF, which `pdftocairo` draws, read
 * from the folder of the drawing's file, with what is wrong with each. A page with no picture is
 * drawn as the leading CAD app draws an underlay whose file it cannot find, and the warning gives
 * the command that draws one. Where the library reads a PDF's page sizes, an underlay whose
 * `pageSize` is not its page's is an error. Each file is tracked, so `tsdraft dev` builds again
 * when one changes. Undefined for a copy of tsdraft from before underlays.
 */
function pageFiles(
  library: Library,
  drawing: Drawing,
  file: string,
  budget: { total: number },
  pdfs = new Map<string, Uint8Array | null>(),
): PageFiles {
  if (library.underlayCorners === undefined || !isFunction(library.rasterSize))
    return { underlays: undefined, diagnostics: [] };
  // Objects of no prototype, so a path or page such as `__proto__` is a key like any other.
  const underlays: Record<string, Record<string, Uint8Array>> = Object.create(null);
  const diagnostics: BuildDiagnostic[] = [];

  const lists: unknown[] = [
    drawing.entities,
    ...(Array.isArray(drawing.layouts) ? drawing.layouts.map((l) => l?.entities) : []),
    ...(Array.isArray(drawing.blocks) ? drawing.blocks.map((b) => b?.entities) : []),
  ];

  /** Each page's files, read once: its PDF's size of it, and its picture's pixels. */
  const pagesRead = new Map<
    string,
    {
      pdfAt: string;
      /** The page's size in the PDF; undefined where it cannot be read, null with no PDF. */
      size: readonly [number, number] | undefined | null;
      /** Whether the PDF is read but has no such page. */
      absent: boolean;
      picture: Uint8Array | null;
      pixels: readonly [number, number] | undefined;
      command: string;
    }
  >();

  /** The pages a placement was refused for: the pictures draw none of their placements. */
  const refused: [path: string, page: string][] = [];
  /** Whether pdfPageSize reads each PDF's first page: if so, a page it cannot read is absent. */
  const firstPages = new Map<Uint8Array, boolean>();
  const said = new Set<string>();

  const say = (severity: "warning" | "error", message: string): void => {
    if (said.has(message)) return;
    said.add(message);
    diagnostics.push({ rule: "underlay", severity, message });
  };

  for (const list of lists) {
    if (!Array.isArray(list)) continue;

    for (const e of list) {
      const entity: unknown = e;

      if (!isObject(entity)) continue;
      const fields: PictureEntityFields = entity;

      if (fields.kind !== "underlay") continue;
      const { path, page: given, pageSize } = fields;
      const page = given === undefined ? "1" : given;

      if (!isString(path) || !isString(page)) continue;

      if (isAbsolute(path) || /^[A-Za-z]:/.test(path)) continue;
      const key = `${page}|${path}`;
      let files = pagesRead.get(key);

      if (files === undefined) {
        if (budget.total > RASTER_BYTES) continue;
        const pdfAt = join(dirname(file), path.replaceAll("\\", "/"));
        let pdf = pdfs.get(pdfAt);

        if (pdf === undefined) pdfs.set(pdfAt, (pdf = readPageFile(pdfAt)));
        const sizeOf = isFunction(library.pdfPageSize) ? library.pdfPageSize : undefined;
        const size = pdf === null ? null : sizeOf?.(pdf, page);
        let readable = pdf === null ? undefined : firstPages.get(pdf);

        if (pdf !== null && readable === undefined) {
          firstPages.set(pdf, (readable = sizeOf?.(pdf, 1) !== undefined));
        }

        const absent = size === undefined && readable === true;
        const pictureAt = `${pdfAt}.page${page}.png`;
        const picture = pdf === null || absent ? null : readPageFile(pictureAt);

        if (picture !== null) budget.total += picture.length;

        const pixels =
          picture === null || picture[0] !== 0x89 ? undefined : library.rasterSize(picture);

        const command = `pdftocairo -png -transp -cropbox -r 150 -f ${page} -l ${page} -singlefile ${JSON.stringify(pdfAt)} ${JSON.stringify(`${pdfAt}.page${page}`)}`;
        pagesRead.set(key, (files = { pdfAt, size, absent, picture, pixels, command }));
      }

      const { pdfAt, size, absent, picture, pixels, command } = files;
      const pictureAt = `${pdfAt}.page${page}.png`;

      if (size === null) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} is not at ${pdfAt}, so the pictures write that it is missing, as the leading CAD app does`,
        );
        continue;
      }

      if (absent) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} has no page ${page}, so the pictures write that it is missing`,
        );
        continue;
      }

      const [w, h]: readonly unknown[] = Array.isArray(pageSize) ? pageSize : [];

      if (size === undefined && isFunction(library.pdfPageSize)) {
        say(
          "warning",
          `The file of the underlay ${JSON.stringify(path)} has no page ${page} that pdfPageSize can read, so its size is not checked`,
        );
      } else if (
        size !== undefined &&
        (!isNumber(w) ||
          !isNumber(h) ||
          !(Math.abs(w - size[0]) <= 1e-6 * Math.max(1, size[0])) ||
          !(Math.abs(h - size[1]) <= 1e-6 * Math.max(1, size[1])))
      ) {
        say(
          "error",
          `Page ${page} of the underlay ${JSON.stringify(path)} is ${size[0]} by ${size[1]} inches, and the drawing gives it ${JSON.stringify(pageSize)}: the leading CAD app would place it at another size. Give it the page's size, which pdfPageSize reads. Until then the pictures write that the file of each underlay of the page is missing`,
        );
        refused.push([path, page]);
        continue;
      }

      if (picture === null) {
        say(
          "warning",
          `Page ${page} of the underlay ${JSON.stringify(path)} has no picture at ${pictureAt}, so the pictures write that its file is missing. Draw one with: ${command}`,
        );
        continue;
      }

      if (pixels === undefined) {
        say(
          "warning",
          `The picture ${pictureAt} of page ${page} of the underlay ${JSON.stringify(path)} is not a PNG the pictures can draw, so they write that its file is missing. Draw one with: ${command}`,
        );
        continue;
      }

      // Some one resolution draws both sides of the page within a pixel of the picture's.
      const [px, py] = pixels;

      if (
        isNumber(w) &&
        isNumber(h) &&
        w > 0 &&
        h > 0 &&
        !(Math.max((px - 1) / w, (py - 1) / h) <= Math.min((px + 1) / w, (py + 1) / h))
      ) {
        say(
          "error",
          `The picture ${pictureAt} is ${px} by ${py} pixels, and page ${page} of the underlay ${JSON.stringify(path)} is ${w} by ${h} inches: the picture must have the page's shape. Draw it from the page's crop box with: ${command}. Until then the pictures write that the file of each underlay of the page is missing`,
        );
        refused.push([path, page]);
        continue;
      }

      const byPage: Record<string, Uint8Array> = (underlays[path] ??= Object.create(null));
      byPage[page] = picture;
    }
  }

  for (const [path, page] of refused) delete underlays[path]?.[page];

  return { underlays, diagnostics };
}

/**
 * What the pictures are given for the xrefs: each drawing given with no lint error, and with
 * `files`, the files of its images, read from the folder of the xref's file, which `folder`, the
 * folder of the drawing that references it, starts its path from.
 */
function drawnOf(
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
function drawingsOf(given: ReadonlyMap<Xref, Given>): Drawing[] {
  return [...given.values()].flatMap((g) =>
    g.errors.length === 0 ? [g.drawing, ...drawingsOf(g.nested)] : [],
  );
}

/** The errors of each drawing given, as problems of the chain of xrefs that leads to it. */
function givenErrors(given: ReadonlyMap<Xref, Given>, chain: readonly string[]): Diagnostic[] {
  return [...given].flatMap(([xref, g]) => {
    const here = [...chain, xref.name];

    return [...g.errors.map((d) => inGiven(here, g, d)), ...givenErrors(g.nested, here)];
  });
}

/**
 * The field `key` of `of` when it is own data that `is` accepts. A getter is never run and a
 * proxy never asked, since the export `standard` may be anything.
 */
function ownField<T>(of: unknown, key: string, is: (field: unknown) => field is T): T | undefined {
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
function titleBlockPreviews(standard: unknown): [name: string, preview: Drawing][] {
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

/** One row per scale, including the one given for model space on the command line. */
function textSizes(
  library: Library,
  units: Units,
  layouts: readonly LayoutSummary[],
  ratio: number | undefined,
  paperUnits: string | undefined,
  minimum: number | undefined,
  issueSize: string | undefined,
): DrawingSummary["textSizes"] {
  const convert = library.fromPaper;

  if (
    !convert ||
    (paperUnits !== "in" && paperUnits !== "mm") ||
    minimum === undefined ||
    !Number.isFinite(minimum) ||
    minimum <= 0
  )
    return undefined;
  const ratios = new Set<number>();

  if (ratio !== undefined) ratios.add(ratio);

  for (const layout of layouts) for (const v of layout.viewports) ratios.add(v.ratio);

  try {
    const model = [...ratios]
      .sort((a, b) => a - b)
      .map((ratio) => ({
        ratio,
        height: convert(minimum, paperUnits, { ratio, units }),
      }));

    return {
      paperUnits,
      minimum,
      model,
      ...((issueSize === "full" || issueSize === "half") && {
        issueSize,
        issuedMinimum: issueSize === "half" ? minimum / 2 : minimum,
      }),
    };
  } catch {
    // A scale or a length which cannot be written must not cost the drawing its pictures.
    return undefined;
  }
}

/** The id, version and hash of the file's export `standard`, when it holds all three. */
function standardSummary(standard: unknown, checked: boolean): StandardSummary | null {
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

/**
 * Each xref of the drawing. For a drawing drawn inside another, `referenced`, only what its
 * model space reaches is drawn, directly or through its blocks, so only those inserts count.
 */
function xrefSummaries(
  library: Library,
  drawing: Drawing,
  given: ReadonlyMap<Xref, Given>,
  referenced = false,
  counts = new Map<Drawing, Map<unknown, number>>(),
): XrefSummary[] {
  // A drawing given at many places is counted once, and each name in it looked up once: one
  // drawn inside another has passed lint, so its names are short.
  let placed = referenced ? counts.get(drawing) : undefined;

  if (!placed) {
    placed = new Map<unknown, number>();
    const named = new Map<string, Xref | undefined>();

    const xrefOf = (name: string): Xref | undefined => {
      if (!referenced) return xrefNamed(library, drawing, name);

      if (!named.has(name)) named.set(name, xrefNamed(library, drawing, name));

      return named.get(name);
    };

    const lists = referenced
      ? reached(library, drawing)
      : [
          drawing.entities,
          ...(drawing.blocks ?? []).map((b) => b.entities),
          ...sheetEntities(drawing),
        ];

    for (const entities of lists) {
      for (const e of entities) {
        if (e.kind !== "insert") continue;
        const xref = xrefOf(e.block);
        placed.set(xref, (placed.get(xref) ?? 0) + 1);
      }
    }

    if (referenced) counts.set(drawing, placed);
  }

  return (drawing.xrefs ?? []).map((x) => {
    const found = given.get(x);
    const inserts = placed.get(x) ?? 0;
    const shown = found?.errors.length === 0;

    return {
      name: x.name,
      path: x.path,
      attach: x.attach === true,
      inserts,
      shown,
      units: found?.drawing.units ?? null,
      xrefs: shown ? xrefSummaries(library, found.drawing, found.nested, true, counts) : [],
    };
  });
}

/** Model space and each block it reaches through its inserts, once each. */
function reached(library: Library, drawing: Drawing): (readonly Entity[])[] {
  const lists: (readonly Entity[])[] = [drawing.entities];
  const seen = new Set<Block>();
  // Each name is looked up once: the drawing has passed lint, so its names are short.
  const named = new Map<string, Block | undefined>();

  for (let at = 0; at < lists.length; at++) {
    for (const e of lists[at]!) {
      if (e.kind !== "insert") continue;

      if (!named.has(e.block)) named.set(e.block, blockNamed(library, drawing, e.block));
      const block = named.get(e.block);

      if (!block || seen.has(block)) continue;
      seen.add(block);
      lists.push(block.entities);
    }
  }

  return lists;
}

function insertSummaries(
  library: Library,
  drawing: Drawing,
  entities: readonly Entity[] = drawing.entities,
): InsertSummary[] {
  return entities.flatMap((e, entity): InsertSummary[] => {
    if (e.kind !== "insert") return [];
    const definitions = blockNamed(library, drawing, e.block)?.attributes ?? [];

    return [
      {
        entity,
        block: e.block,
        xref: xrefNamed(library, drawing, e.block) !== undefined,
        layer: e.layer,
        id: e.id ?? null,
        at: e.at,
        scale: e.scale ?? [1, 1],
        rotation: e.rotation ?? 0,
        attributes: Object.fromEntries(
          definitions.map((a) => [a.tag, e.attributes?.[a.tag] ?? a.value]),
        ),
      },
    ];
  });
}

/** The kind a dimension summary names for each kind of dimension. */
const SUMMARY_KINDS = {
  "linear-dimension": "linear",
  "aligned-dimension": "aligned",
  "radius-dimension": "radius",
  "diameter-dimension": "diameter",
  "jogged-radius-dimension": "jogged-radius",
  "angular-dimension": "angular",
  "arc-length-dimension": "arc-length",
  "ordinate-dimension": "ordinate",
} as const;

type Dimension = Extract<Entity, { readonly kind: `${string}-dimension` }>;

/** Whether an entity is a dimension of a kind a summary names. */
function isSummarized(e: Entity): e is Dimension {
  return Object.hasOwn(SUMMARY_KINDS, e.kind);
}

/** Each dimension among some entities, with what the library the drawing loaded says it reads. */
function dimensionSummaries(
  library: Library,
  drawing: Drawing,
  entities: readonly Entity[] = drawing.entities,
): DimensionSummary[] {
  return entities.flatMap((e, entity): DimensionSummary[] => {
    if (!isSummarized(e)) return [];
    const dimension = e;
    let read: { measurement: number; text: string } | undefined;

    try {
      const style = isString(dimension.style)
        ? library.findDimensionStyle?.(drawing, dimension.style)
        : undefined;

      const picture = style && library.dimensionPicture?.(dimension, style);

      if (picture && Number.isFinite(picture.measurement)) {
        // An angle in degrees, as every angle of a drawing is.
        const degrees = dimension.kind === "angular-dimension";
        const measurement = degrees ? (picture.measurement * 180) / Math.PI : picture.measurement;
        read = { measurement, text: picture.label.value };
      }
    } catch {
      // A dimension or a style that breaks a rule, which the diagnostics say.
    }

    return [
      {
        entity,
        id: e.id ?? null,
        layer: dimension.layer,
        kind: SUMMARY_KINDS[dimension.kind],
        style: dimension.style,
        measurement: read?.measurement ?? null,
        text: read?.text ?? null,
      },
    ];
  });
}

/** The drawing's layers, all on, thawed and plotting, so `toSVG` draws what is on each. */
function shownLayers(drawing: Drawing): Drawing["layers"] {
  return drawing.layers.map((l) => ({ ...l, off: false, frozen: false, plot: true }));
}

/** The color `toSVG` draws each layer in, by layer name. */
interface Swatches {
  [layer: string]: string;
}

/** Asks `toSVG` for each layer's color by drawing one short line on every layer. */
function swatches(library: Library, drawing: Drawing): Swatches {
  const probe: Drawing = {
    ...drawing,
    layers: shownLayers(drawing),
    entities: drawing.layers.map((l) => ({
      kind: "line",
      layer: l.name,
      from: [0, 0],
      to: [1, 0],
    })),
  };

  const out: Swatches = {};

  for (const match of library.toSVG(probe).matchAll(/stroke="([^"]+)"[^>]*data-layer="([^"]*)"/g)) {
    out[unescape(match[2]!)] = match[1]!;
  }

  return out;
}

function unescape(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

/** Every version of every tracked path the build read, the drawing file first. */
function readFiles(file: string): FileVersion[] {
  const first: FileVersion[] = [...(read.get(file) ?? [null])].map((v) => [file, v]);
  const rest = [...read].filter(([path]) => path !== file);

  return [
    ...first,
    ...rest.flatMap(([path, versions]) => [...versions].map((v): FileVersion => [path, v])),
  ];
}

/**
 * Whether a change to the file should rebuild: any file but an installed package's. A
 * workspace package linked into node_modules is tracked, as Node loads it by its real path.
 */
function tracked(path: string): boolean {
  return !path.includes(`${sep}node_modules${sep}`);
}

/** Whether the file is the user's code, to place an error in. */
function inProject(path: string, root: string): boolean {
  return path.startsWith(root + sep) && tracked(path);
}

/** An error about the default export, placed at the `export default` line when there is one. */
function atExport(file: string, message: string): BuildError {
  let line: number | null = null;

  try {
    const index = readFileSync(file, "utf8")
      .split("\n")
      .findIndex((l) => /\bexport\s+default\b/.test(l));

    if (index >= 0) line = index + 1;
  } catch {
    // Unreadable now; the message still says what to fix.
  }

  return { name: "Error", message, code: null, file, line, column: null, stack: "" };
}

/** Turns whatever the file threw into a `BuildError` that points at the user's code. */
function describe(cause: unknown, root: string): BuildError {
  if (!(cause instanceof Error)) {
    return {
      name: "Error",
      message: `The file threw ${isString(cause) ? cause : JSON.stringify(cause)}`,
      code: null,
      ...nowhere,
      stack: "",
    };
  }

  const stack = cause.stack ?? "";
  const thrown: ThrownFields = cause;
  const { code } = thrown;

  // Node reads a .ts file as CommonJS when the project's package.json says so, as `npm init`'s does.
  const commonjs =
    cause instanceof SyntaxError &&
    cause.message.startsWith("Cannot use import statement outside a module");

  return {
    name: cause.name,
    message: commonjs
      ? `${cause.message}. Set "type": "module" in the project's package.json, or name the file .mts`
      : cause.message,
    code: isString(code) ? code : null,
    ...locate(cause, stack, root),
    stack,
  };
}

const nowhere = { file: null, line: null, column: null };

function locate(
  error: Error,
  stack: string,
  root: string,
): Pick<BuildError, "file" | "line" | "column"> {
  const lines = stack.split("\n");
  // A syntax error starts its stack with "path:line", the source around it and a caret line.
  const head = /^((?:file:\/\/)?[^\s]+):(\d+)$/.exec(lines[0] ?? "");

  if (head) {
    const caret = lines.findIndex((l) => /^\s*\^+\s*$/.test(l));

    return {
      file: toPath(head[1]!),
      line: Number(head[2]),
      column: caret > 0 ? lines[caret]!.indexOf("^") + 1 : null,
    };
  }

  const frames = lines.flatMap((l) => {
    const m = /^\s+at .*?\(?((?:file:\/\/)?\/[^\s()]+):(\d+):(\d+)\)?$/.exec(l);

    return m ? [{ file: toPath(m[1]!), line: Number(m[2]), column: Number(m[3]) }] : [];
  });

  // The innermost frame of the user's code. tsdraft's frames lie outside the project or in
  // `ownCode`, as this worker's do, so a throw inside either lands on the call that led to it.
  const frame = frames.find(
    (f) => !ownCode.some((dir) => f.file.startsWith(dir)) && inProject(f.file, root),
  );

  if (frame) return frame;
  // "Cannot find module '/x/y.ts' imported from /x/drawing.ts" names the importer.
  const importer = / imported from (\S+)$/.exec(error.message);

  if (importer) return { file: toPath(importer[1]!), line: null, column: null };

  return nowhere;
}

function toPath(location: string): string {
  return location.startsWith("file://") ? fileURLToPath(location) : location;
}
