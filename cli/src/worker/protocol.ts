// Requests from the command and replies from the build and preview processes, and the clock
// their timings are taken by.
import type { CallSite, Edit } from "tsdraft";
import type { BuildDiagnostic, BuildError, DrawingSummary, EditSummary } from "../state.ts";
import type { WorkbookList } from "../workbooks.ts";
import type { SheetHint } from "../xref-reads.ts";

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
export interface Timings {
  load?: number;
  lint?: number;
  inspect?: number;
  dimensions?: number;
  intent?: number;
  svg?: number;
}

/** The color `toSVG` draws each layer in, by layer name. */
export interface Swatches {
  [layer: string]: string;
}

export const now = () => performance.timeOrigin + performance.now();
