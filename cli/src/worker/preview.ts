// Keeps a source's read and pictures across edits and draws the last preview's changes
// on request.
import { extname } from "node:path";
import type { DrawingRead } from "tsdraft";
import type { BuildDiagnostic, EditSummary } from "../state.ts";
import { framed } from "../framed.ts";
import { fileVersion } from "../version.ts";
import { isString } from "../guards.ts";
import { fieldsMove } from "../fields-preview.ts";
import { projectPlotStyles } from "../plot-styles.ts";
import { XREF_NOT_DRAWN } from "../xref-file.ts";
import {
  type PreviewRequest,
  type FileVersion,
  type WorkerResult,
  type Timings,
  now,
} from "./protocol.ts";
import type { CoreLibrary } from "./library.ts";
import { collect, moduleCounts, track } from "./imports.ts";
import {
  readersOf,
  type ReadContext,
  readContext,
  readSummary,
  pictured,
  readFailed,
} from "./reads.ts";
import { type KeptSheet, type SheetRead, keptSheets, laidOver } from "./sheets.ts";
import { farFromOrigin } from "./diagnostics.ts";
import {
  ofChangedBlocks,
  changedInPlace,
  placedOnly,
  attributesOnly,
  dimensionsByHandle,
  measuredOf,
  editDimensionWarnings,
  scaleOf,
  editTextWarnings,
} from "./edit-checks.ts";

/** Errors before warnings, each in the order found. */
const errorsBefore = (a: { severity: string }, b: { severity: string }) =>
  Number(a.severity === "warning") - Number(b.severity === "warning");

/** What the process that keeps the reads holds of the last source it drew, for the next edit. */
interface KeptPreview {
  readonly read: DrawingRead;
  /** Relative references can resolve differently even for two files of the same bytes and name. */
  readonly file: string;
  readonly drawNoPlot: boolean;
  readonly context: ReadContext;
  /** A view draws directly from the edited read. Only a full preview needs the originals. */
  pictures?: ReturnType<typeof picturesBefore>;
  /** Each file the context read, with its version: one changed since makes it again. */
  readonly files: readonly FileVersion[];
  /** The sheets the edit names, joined, and what each is drawn with, or why it is not. */
  readonly sheetsKey: string;
  readonly sheets: readonly KeptSheet[];
}

let keptPreview: KeptPreview | undefined;

/** Model space and each layout before the edit, with their fonts keyed by layout name. */
function picturesBefore(library: CoreLibrary, read: DrawingRead, context: ReadContext) {
  const model = library.readPicture(read, { ...context.options, margin: 0 });
  const fonts = new Map([["", context.fontsOf(model.svg)]]);
  const layouts = new Map<string, ReturnType<CoreLibrary["readPicture"]>>();

  for (const layout of pictured(read)) {
    const picture = library.readPicture(read, { ...context.options, layout });
    layouts.set(layout, picture);
    fonts.set(layout, context.fontsOf(picture.svg));
  }

  return { model, layouts, fonts };
}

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

/** The pictures of changes of the preview `id`, or null when a later preview replaced it. */
export function changesOf(id: number): WorkerResult["changes"] | null {
  return lastChanges?.id === id ? lastChanges.draw() : null;
}

/**
 * The pictures of an edit: the source's read from the cache, its pictures before the edit kept
 * as fragments, and those after it joined from them by `editedPicture`, leaving out what the edit
 * erases and drawing again only what it moves; with the pictures of what it changes, `lintEdit`'s
 * diagnostics and where each statement is.
 */
export async function preview({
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
  collect(files);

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

    if (
      !kept ||
      kept.read !== read ||
      kept.file !== source ||
      kept.drawNoPlot !== drawNoPlot ||
      kept.sheetsKey !== sheetPaths.join("\n") ||
      kept.files.some(([path, version]) => fileVersion(path) !== version)
    ) {
      keptPreview = undefined;
      const own: FileVersion[] = [];
      collect(own);
      const context = await readContext(library, readers, source, read, drawNoPlot);
      const sheets = await keptSheets(library, readers, source, read, sheetPaths, drawNoPlot, edit);
      collect(files);
      files.push(...own);
      kept = keptPreview = {
        read,
        file: source,
        drawNoPlot,
        context,
        files: own,
        sheetsKey: sheetPaths.join("\n"),
        sheets,
      };
    } else files.push(...kept.files);
    const { context, sheets: namedSheets } = kept;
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
    const change = { erased: shown.erased, changed: shown.moved };
    const marks = { erased: shown.erased, moved: shown.moved, added: shown.added, read };
    let svg: string | null = null;
    let modelFonts: string[] = [];
    let min: [number, number] = [0, 0];
    let max: [number, number] = [0, 0];
    let viewed: WorkerResult["view"] = null;
    const sheets: { name: string; svg: string; fonts: string[]; file?: string }[] = [];

    /** What draws the pictures of changes, from the pictures before the edit and of what it moves. */
    type Picture = ReturnType<CoreLibrary["readPicture"]>;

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
      const { model, layouts, fonts } = (kept.pictures ??= picturesBefore(library, read, context));

      // An added label can bring a style into view for the first time.
      const usedFonts = (name: string, picture: string) =>
        shown.added.size ? fontsOf(picture) : (fonts.get(name) ?? fontsOf(picture));

      // Past the picture's work on fields, an edit can change which texts it works out.
      const whole = shown.whole || (after !== read && fieldsMove(model, read, after));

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
      modelFonts = usedFonts("", svg);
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
      fonts: modelFonts,
      layouts: sheets,
      view: viewed,
      swatches: {},
      error: null,
      library: null,
      modules: moduleCounts(),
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
    collect(undefined);
  }
}
