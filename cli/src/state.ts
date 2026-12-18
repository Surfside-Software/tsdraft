// The JSON that `tsdraft render` prints and `tsdraft dev` serves as /state.json. Agents program
// against it, so a change here is a change to the interface.
import type {
  CallSite,
  Diagnostic,
  DimensionWarning,
  DxfVersion,
  EditRule,
  EditStatement,
  Entity,
  IntentWarning,
  PaperUnit,
  TextWarning,
  Units,
} from "tsdraft";

/** The result of one build of a drawing file. */
export interface BuildState {
  /** The shape of this object. It goes up when a field changes meaning or goes away. */
  readonly schema: 3;
  /**
   * Whether the file ran and its default export gave a drawing. Lint errors do not make it false.
   * `render` also reports false when it could not write the SVG or PNG, with `error.name`
   * `Output`; then `drawing` and `diagnostics` still describe the drawing.
   */
  readonly ok: boolean;
  /**
   * Counts builds since the command started. `render` always reports 1. In `tsdraft dev` a number
   * can be skipped: a build that read a file changed while it ran is thrown away and run again.
   */
  readonly build: number;
  /**
   * Changes each time the command starts, so a `build` number from before a restart is not
   * mistaken for one after it.
   */
  readonly session: string;
  /**
   * In `tsdraft dev`, the number the next build will have while one is queued or running, which
   * means this state is about to be replaced; `null` when this is the latest. Always `null` from
   * `render`.
   */
  readonly pending: number | null;
  /**
   * The build whose drawing `outputs` point at. Equal to `build` when `ok`. After a failed build
   * in `tsdraft dev`, it is the last build that worked, whose drawing stays on screen; `null`
   * when none has.
   */
  readonly shownBuild: number | null;
  /** Absolute path of the drawing file, with symlinks resolved. */
  readonly file: string;
  /** When the build finished, as an ISO 8601 time. */
  readonly finishedAt: string;
  /** Milliseconds from the start of the build to the SVG being ready, or to the failure. */
  readonly ms: number;
  /** Where those milliseconds went. Missing steps did not run. */
  readonly timings: Timings;
  /** What the drawing holds. `null` when the build failed. */
  readonly drawing: DrawingSummary | null;
  /**
   * What `lint` reports for the drawing, errors first, held to the file's export `standard` when
   * it has one, and after it what `inspectText` warns of
   * in the text as it plots: a rule that starts with `text-`, and what `inspectDimensions` warns
   * of in the dimensions: a rule that starts with `dimension-`. Then, when the file has an export
   * `intent`, what `checkIntent` warns of where the drawing does not hold to it. When the file
   * threw a `DrawingError`, as `toDXF` and the builder do, its diagnostics, without `kind` and
   * `bounds`. When the build failed because the drawing could not be drawn even without what
   * `lint` reported, what `lint` reported, without `kind` and `bounds`. Otherwise empty when
   * the build failed.
   */
  readonly diagnostics: readonly BuildDiagnostic[];
  /** Why the build failed. `null` when `ok`. */
  readonly error: BuildError | null;
  /**
   * The pictures. `render` gives file paths. `dev` gives URLs of the drawing on screen, which
   * after a failed build is the last good one, naming its session and build so that a picture
   * from another is refused. `null` when there is none. `pngError` says why there is no PNG
   * beside an SVG: the PNG renderer is an optional dependency, and it is not installed or has no
   * build for this machine, or the renderer stopped on this picture or could not draw it. The build is
   * still `ok`, and the other pictures are made. Otherwise `pngError` is `null`.
   *
   * `svg` and `png` are model space. `layouts` has a picture of each layout as it plots, in the
   * order of `drawing.layouts`, and is empty for a drawing with none.
   *
   * `pngFonts` says which typeface the PNG sets each font of the picture in. In any typeface a
   * text is as long in the pictures as it plots, and in the PNG its capitals are as tall.
   *
   * `view` is the one picture of a `render --view` run, which writes no other: `svg`, `png`
   * and `layouts` are then `null` and empty. It is `null` in every other run.
   *
   * `pdf` is the plot of the set: one page for each layout, in the order of `layouts`, made from
   * the pictures of the layouts. `render` writes it with `--pdf`, and `dev` makes it when it is
   * asked for. It is `null` for a drawing with no layout, and from `render` without `--pdf`.
   * `pdfError` says why there is no PDF where one was asked for, and is otherwise `null`.
   *
   * `drawingJson` is the drawing as `toJSON` writes it, which `render --drawing-json` writes, and
   * `drawingJsonError` says why it is `null`. Both are missing from every other run.
   *
   * `dxf` is the path `render --dxf` wrote the drawing's DXF to, as `toDXF` writes it, and
   * `dxfError` says why it is `null`. Both are missing from every other run.
   */
  readonly outputs: {
    readonly svg: string | null;
    readonly png: string | null;
    readonly pngError: string | null;
    readonly pngFonts: readonly PngFont[];
    readonly layouts: readonly LayoutOutput[];
    readonly view: ViewOutput | null;
    readonly pdf: string | null;
    readonly pdfError: string | null;
    readonly drawingJson?: string | null;
    readonly drawingJsonError?: string | null;
    readonly dxf?: string | null;
    readonly dxfError?: string | null;
    /**
     * For an edit file, the pictures of what its edit changes; `null` for any other, and for an
     * edit that gives an xref a new path, which is not drawn.
     */
    readonly changes: ChangesOutput | null;
  };
  /**
   * For an edit file, whose default export is `editDrawing(...)`: the file it edits and each of
   * its statements, with where it is. Missing for any other drawing file.
   */
  readonly edit?: EditSummary;
  /**
   * With `render --check`: what the project's own TypeScript reports, run as `tsc --noEmit` in the
   * working folder beside the build, or why it could not run. Missing from every other run.
   */
  readonly typescript?: TypescriptCheck;
  /** What the drawing file printed to stdout and stderr, cut to its last 8,000 characters. */
  readonly log: string;
}

/** The project check included by render with --check. */
export type TypescriptCheck =
  | { readonly ok: boolean; readonly diagnostics: readonly TypescriptDiagnostic[] }
  | { readonly ok: false; readonly error: string };

/** One diagnostic from the project compiler. */
export interface TypescriptDiagnostic {
  /** The file, by its absolute path. None for the project as a whole. */
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly severity: string;
  /** Such as `TS2353`. */
  readonly code: string;
  readonly message: string;
}

/**
 * What an edit file edits, and where. Its pictures are the file as it will plot after the edit,
 * drawn from the read the file will hold, and `outputs.changes` draws what the edit changes.
 */
export interface EditSummary {
  /** The file the edit names, by its absolute path. */
  readonly source: string;
  /** The name that scopes the edit's marks. */
  readonly name: string;
  /** The SHA-256 of the bytes the edit was planned on. */
  readonly sha256: string;
  /** The SHA-256 of the file's bytes as they are now. */
  readonly read: string;
  /**
   * False when the two differ: the pictures then draw the file as it is, without the edit, and
   * an `edit-hash` error says so.
   */
  readonly applied: boolean;
  /**
   * How many of the file's own entities at the top of model space or a layout the edit erases, and
   * how many it moves, stretches or changes in any other way, such as a text's value: a change that
   * moves nothing counts in `moved`. Both are 0 when the edit is not applied. The picture of
   * changes, when drawn, marks in amber where each was that the picture before the edit shows. The
   * next bump of `schema` renames `moved`.
   */
  readonly erased: number;
  readonly moved: number;
  /** Each statement, in the order the edit file made them. */
  readonly statements: readonly EditStatementSummary[];
}

/** One statement of an edit. */
export interface EditStatementSummary {
  readonly kind: EditStatement["kind"];
  /** The call in the edit file that made it, its `file` an absolute path, or `null`. */
  readonly call: CallSite | null;
  /** The handles it names, as the edit file gives them. */
  readonly handles: readonly string[];
  /**
   * The box of what it reaches in model space, where it was and, for a move, where it goes, in
   * drawing units: pass it to `render --view`. `null` when it reaches nothing that model space
   * draws.
   */
  readonly box: Box | null;
  /**
   * Its box on each sheet that shows it, in paper units, by the layout's name: of the layout's
   * paper, and of model space through each viewport that shows it. Pass it to `render --view`
   * with `--layout`.
   */
  readonly layouts: readonly { readonly name: string; readonly box: Box }[];
}

/**
 * The pictures of what an edit changes: every entity it does not reach faint, each it erases
 * dashed in red where it was, each it moves or stretches dashed in amber where it was and at full
 * strength where it goes, and each it copies or adds at full strength. Model space, and each
 * layout's sheet in the order of
 * `outputs.layouts`.
 */
export interface ChangesOutput {
  readonly svg: string | null;
  readonly png: string | null;
  readonly pngError: string | null;
  readonly layouts: readonly {
    readonly name: string;
    readonly svg: string;
    readonly png: string | null;
    readonly pngError: string | null;
  }[];
}

/** An estimate of how full a sheet is, from the ink in the layout PNG. */
export interface SheetCoverage {
  readonly columns: number;
  readonly rows: number;
  /** The percentage of grid cells touched by ink, including borders and title blocks. */
  readonly occupiedPercent: number;
  /** Up to three clear rectangles, in paper units from the lower left, largest first. */
  readonly empty: readonly {
    readonly min: readonly [number, number];
    readonly max: readonly [number, number];
    /** This rectangle's share of the whole sheet, as a percentage. */
    readonly percent: number;
  }[];
}

/** The pictures of one layout: its sheet as it plots, in paper units. */
export interface LayoutOutput {
  /**
   * The layout's name, as `drawing.layouts` has it. A sheet an edit names, drawn with the edited
   * file in place of its xref, is `<sheet file's name>/<layout>`, or the sheet's path as the edit
   * gives it in place of its name where two of its sheets share one.
   */
  readonly name: string;
  /** For a sheet an edit names, the sheet's file, by its absolute path. */
  readonly file?: string;
  /**
   * `true` when the sheet holds nothing, no viewport and no entity, as the unused layout a DXF
   * file carries. Absent otherwise. Its picture is a blank page.
   */
  readonly blank?: true;
  readonly svg: string;
  /** `null` when there is no PNG, for the reason `pngError` gives. */
  readonly png: string | null;
  /**
   * Why this sheet has no PNG: the reason `outputs.pngError` gives for every picture, or that
   * the renderer stopped on this one. `null` when it has a PNG.
   */
  readonly pngError: string | null;
  /** The typeface this sheet's PNG sets each of its fonts in. */
  readonly pngFonts: readonly PngFont[];
  /** Present when the whole sheet was drawn as a PNG. */
  readonly coverage?: SheetCoverage;
  /** The plot of this sheet alone, as `outputs.pdf` is of the set, and `null` when it is. */
  readonly pdf: string | null;
  readonly pdfError: string | null;
  /**
   * The face the PDF sets each font of this sheet in. For a TrueType font the machine has a file
   * for, the file's own font, which the PDF embeds cut to the letters it uses, by its PostScript
   * name, such as `ArialMT`, or `LiberationSans` for a font made to Arial's widths. Otherwise
   * `Helvetica`, `Times-Roman` or `Courier`, which no PDF embeds: Arial, Times New Roman and
   * Courier New are set in the face with their widths, and any other font in the face of its
   * kind, stretched to its length. Every SHX font is set in one of those three.
   */
  readonly pdfFonts: readonly PngFont[];
  /**
   * The characters of this sheet's texts that the PDF's faces lack, which it sets as `?`, from
   * `render --pdf`: empty when there are none, and `null` when this run made no PDF of it. An
   * embedded font lacks a character it has no glyph for, and a standard face one outside
   * Windows-1252.
   */
  readonly pdfMissing: string | null;
}

/** The picture of one rectangle of model space or of a layout, which `render --view` asks for. */
export interface ViewOutput {
  /** The layout the rectangle is on, or `null` for one of model space. */
  readonly layout: string | null;
  /** The rectangle: in drawing units in model space, in paper units on a layout. */
  readonly box: Box;
  readonly svg: string;
  /** `null` when there is no PNG, for the reason `pngError` gives. */
  readonly png: string | null;
  readonly pngError: string | null;
  readonly pngFonts: readonly PngFont[];
}

/**
 * The typeface a PNG sets a font in. The PNG renderer has one typeface of its own, a
 * monospaced one, and reads the machine's font folders for more: a TrueType font is set in
 * its own file when the machine has it, or in a font made to its widths, such as Liberation
 * Sans for Arial. An SHX font, and a TrueType font the machine has neither for, is set in the
 * renderer's own. Whatever the typeface, a text is as long in the PNG as it plots and its
 * capitals are as tall: only the shapes of its letters differ.
 */
export interface PngFont {
  /**
   * A font of the drawing, as a text style names it, that text in the picture is set in. Two
   * SHX fonts that `toSVG` sets in one font family are both listed when either is drawn.
   */
  readonly font: string;
  /** The family name of the typeface the PNG sets it in. */
  readonly face: string;
}

/**
 * A lint diagnostic. For an entity problem, `layer` is the layer the entity names, `kind` and
 * `bounds` say what and where it is, `id` is the entity's id when it has one, and `call` is the
 * call in the drawing's code that drew it. For a problem the builder threw, `call` is the call
 * that threw. The `file` of a `call` is an absolute path, as `error.file` is.
 *
 * With `block`, the problem is in that block: `entity` then counts the block's entities, and
 * `bounds` is in the block's own coordinates.
 *
 * With `item`, the problem is the shape of a value, such as a field of the wrong type, and
 * `item` is the path of the item that holds it. A problem of an entity that `drawing.omitted`
 * leaves out, by itself or with its block or list, has no `kind`, `layer` or `bounds`, since
 * the entity was not drawn.
 *
 * With `xref`, the problem is in that xref, or in the drawing the file gives for it or for an
 * attachment inside that drawing: an error `lint` finds there is reported once for each place,
 * with its rule and the chain of xrefs in its message, and that drawing is not drawn there. A
 * warning with `xref` may say why a drawing the file gives is not drawn: an overlay inside a
 * referenced drawing, a circular reference, or a chain deeper than the pictures follow.
 *
 * With `layout`, the problem is on that layout: `entity` then counts the layout's entities,
 * `viewport` its viewports, and `bounds` is on the sheet, in paper units. A viewport has no
 * `kind`.
 *
 * A warning of `inspectText` has a rule that starts with `text-`. Its `entity` is the entity of
 * model space, or of `layout`, that draws the text: the text itself, the dimension whose text it
 * is, or the insert whose block holds it, with the tag in `attribute` when it is one of the
 * insert's attributes. `kind` and
 * `layer` are that entity's, and `block` is never set. `bounds` is the box of the text as it
 * plots, turned and justified, and of both texts when two overlap, in the coordinates of its
 * picture: pass it to `render --view`. `other` names the other text of an overlap, or the
 * closed polyline the text runs past, the same way. With `--over`, a warning about the file drawn
 * over has `overHandle` in place of `other`, and one of the drawing's leader near the file's text
 * is the leader's.
 *
 * A warning of `checkIntent` has the rule `footprint-in-setback`, `footprint-off-property` or
 * `intent-unchecked`, and `item`, the path in the export `intent` of what it is about, such as
 * `setbacks[0]`, where lint's `item` is a path in the drawing. Its `entity` is the footprint,
 * or the entity an id names, in model space, with that entity's `kind`, `layer`, `id` and
 * `call`, and `other` is the property line. A footprint warning has
 * `bounds` in drawing units: for `footprint-in-setback`, the box of the two points of the side
 * and the footprint nearest each other, larger on every side by the setback, and for
 * `footprint-off-property` the footprint's box. `footprint-in-setback` also gives `side`,
 * `required` and `provided`.
 *
 * `read-picture` is a warning of the command's own about a drawing file a reader reads, a DXF or
 * a DWG: a text style whose font tsdraft does not have and the font its text is drawn in, or what
 * the pictures draw as nothing, or only nearly, counted by kind.
 *
 * A diagnostic whose rule starts with `edit-` is `lintEdit`'s, about an edit file's edit: its
 * `statement` and the `call` that made it, the `handle` it is about, and `bounds` in model space,
 * or on the sheet of `layout`, where the handle's entity draws. An error is a statement
 * `tsdraft write` refuses, and the pictures leave it out.
 *
 * `standard-unchecked` is a warning of the command's own, among lint's: the file exports a
 * standard, and the copy of tsdraft the drawing loaded is from before standards, so `lint` held
 * the drawing to none of it.
 *
 * `picture-far-from-origin` is a warning of the command's own: model space lies so far from the
 * origin for its size that its whole picture, in the drawing's own coordinates, may draw wrong in a
 * renderer that keeps numbers in single precision, whose step at the farthest coordinate is more
 * than half a pixel of the PNG as it is drawn. `bounds` is model space's extents. A `--view` is drawn from its own corner and draws
 * true, unless the drawing's copy of tsdraft is from before that: it then gets the warning too,
 * with the view's rectangle as `bounds`.
 */
export interface BuildDiagnostic extends Omit<Diagnostic, "rule"> {
  readonly rule:
    | Diagnostic["rule"]
    | TextWarning["rule"]
    | DimensionWarning["rule"]
    | IntentWarning["rule"]
    | "standard-unchecked"
    | "read-picture"
    | "picture-far-from-origin"
    | EditRule;
  /** For a diagnostic of `lintEdit`, the place of its statement in the edit, counted from 0. */
  readonly statement?: number;
  /**
   * For a diagnostic of `lintEdit`, the handle it is about; for a warning of an edit's render, the
   * handle of the dimension or text it is about.
   */
  readonly handle?: string;
  /**
   * For a text warning of an edit's render, the handle of the other text of an overlap, of the
   * leader through the text, or of the outline it leaves.
   */
  readonly otherHandle?: string;
  /** For a paper note over model content, the viewport through which it shows. */
  readonly viewportHandle?: string;
  /**
   * For a text warning of a render with `--over`, the handle of the entity of that file the
   * drawing's text or leader comes near: its text, linework or symbol.
   */
  readonly overHandle?: string;
  readonly kind?: Entity["kind"];
  /** The box around the entity, in drawing units, worked out as `extents` is. */
  readonly bounds?: Box;
  readonly other?: TextWarning["other"];
  /** For `dimension-off-geometry`, the field of the dimension whose point missed. */
  readonly point?: DimensionWarning["point"];
  /** For `dimension-off-geometry`, where that point is. */
  readonly at?: DimensionWarning["at"];
  /** The side of the property line, counted from 0 in the order of its points. */
  readonly side?: number;
  /** The setback of that side, in drawing units. */
  readonly required?: number;
  /** The least distance from that side to the footprint, in drawing units, as measured. */
  readonly provided?: number;
}

/** Lower left and upper right corners in drawing or paper units. */
export interface Box {
  readonly min: readonly [x: number, y: number];
  readonly max: readonly [x: number, y: number];
}

/** Elapsed milliseconds by build step. */
export interface Timings {
  /** Starting the child process that runs the file, up to its first line of work. */
  readonly start?: number;
  /** Importing the drawing file and calling its default export. */
  readonly load?: number;
  readonly lint?: number;
  /** Looking at the text as it plots, for the warnings whose rule starts with `text-`. */
  readonly inspect?: number;
  /** Looking at what the dimensions measure, for the warnings whose rule starts with `dimension-`. */
  readonly dimensions?: number;
  /** Checking the drawing against the file's export `intent`, when it has one. */
  readonly intent?: number;
  readonly svg?: number;
  /** Rasterizing the PNG, when one was asked for. Not counted in `ms`. */
  readonly png?: number;
}

/** Contents and measurements of the drawing that built. */
export interface DrawingSummary {
  readonly units: Units;
  readonly dxf: DxfVersion;
  /** The standard the drawing file exports as `standard`, or `null` when it exports none. */
  readonly standard: StandardSummary | null;
  /** The minimum full-size paper height and its model heights for this drawing's scales.
   * For a drawing script checked against a standard, the minimum is the standard's.
   * Without one this is a recommendation of 3/32 in. Missing on a failed standard check,
   * a read file or an older library without fromPaper. */
  readonly textSizes?: {
    readonly paperUnits: PaperUnit;
    readonly minimum: number;
    /** The issue size the standard names, if any, and the same minimum as printed at that size. */
    readonly issueSize?: "full" | "half";
    readonly issuedMinimum?: number;
    readonly model: readonly { readonly ratio: number; readonly height: number }[];
  };
  /**
   * The smallest box around the entities on layers that are on, thawed and set to plot, in
   * drawing units, as `toSVG` works it out. A build that draws the layers that do not plot
   * counts their entities too. It is approximate: an arc counts as its whole circle. A text
   * counts for the box `measureText` gives it, and for what its font draws below the baseline.
   */
  readonly extents: Box;
  /** Counted in the drawing as it is, whatever `omitted` leaves out of the lists and pictures. */
  readonly counts: {
    readonly layers: number;
    /** The entities of model space. An insert is one entity, whatever its block holds. */
    readonly entities: number;
    readonly blocks: number;
    readonly xrefs: number;
    readonly layouts: number;
    readonly errors: number;
    readonly warnings: number;
  };
  /**
   * The paths of what the pictures, the extents and the lists below leave out, because `lint`
   * reported that it cannot be read and `toSVG` could not draw the drawing with it: an entity,
   * such as `entities[3]` or `blocks[0].entities[1]`, an entry of another list, such as
   * `blocks[0]` or `layouts[0]`, a viewport or an entity of a layout, such as
   * `layouts[0].viewports[1]`, or a whole list, such as `xrefs`. Each is the `item` of a
   * diagnostic. Missing when nothing is left out.
   */
  readonly omitted?: readonly string[];
  /** Each layer in the drawing's order, with the number of entities that name it exactly. */
  readonly layers: readonly LayerSummary[];
  /** Each block in the drawing's order. Empty for a drawing with none. */
  readonly blocks: readonly BlockSummary[];
  /** Each insert in model space, in the drawing's order. Empty for a drawing with none. */
  readonly inserts: readonly InsertSummary[];
  /**
   * Each dimension in model space, in the drawing's order, with what it measures and the text
   * it is drawn with. Empty for a drawing with none.
   */
  readonly dimensions: readonly DimensionSummary[];
  /** Each xref in the drawing's order. Empty for a drawing with none. */
  readonly xrefs: readonly XrefSummary[];
  /** Each layout in the order of its tab. Empty for a drawing with none. */
  readonly layouts: readonly LayoutSummary[];
}

/**
 * A firm's standard, as `defineStandard` returns it, that the drawing file exports beside its
 * drawing with `export { standard }`. An export that does not hold a string `id`, `version` and
 * `hash` is no standard: `drawing.standard` is then `null`, and when `lint` was given it, its
 * `standard` error says what is wrong with it.
 */
export interface StandardSummary {
  readonly id: string;
  readonly version: string;
  /** The SHA-256 of what the standard states, as the export holds it. */
  readonly hash: string;
  /**
   * Whether `lint` held the drawing to the standard. False when the copy of tsdraft the drawing
   * loaded is from before standards, which a `standard-unchecked` warning says.
   */
  readonly checked: boolean;
}

/** A layout: a sheet of paper, with what is drawn on it and the viewports that show the model. */
export interface LayoutSummary {
  readonly name: string;
  /** The paper's name, such as `ARCH D`. */
  readonly paper: string;
  /** The units of the paper and of everything on the sheet. */
  readonly paperUnits: PaperUnit;
  /** The sheet's size in paper units. Its lower-left corner is 0, 0. */
  readonly width: number;
  readonly height: number;
  /** The plot style table the layout plots with. */
  readonly plotStyle: string;
  /** How many entities are drawn on the sheet. An insert is one entity. */
  readonly entities: number;
  readonly viewports: readonly ViewportSummary[];
  /**
   * Each insert on the sheet, in order, with the value of each attribute: a title block's
   * fields are here. `entity` is the insert's index in the layout's entities, and `at` is on
   * the sheet, in paper units.
   */
  readonly inserts: readonly InsertSummary[];
  /** Each dimension on the sheet, in order. What one measures is in paper units. */
  readonly dimensions: readonly DimensionSummary[];
}

/** A dimension: what it measures between its two points, and the text it is drawn with. */
export interface DimensionSummary {
  /**
   * The dimension's index among the entities of its space, model space's or its layout's,
   * which its group in that picture's SVG has in `data-entity`.
   */
  readonly entity: number;
  /** The dimension's id, or `null`. */
  readonly id: string | null;
  readonly layer: string;
  /**
   * `linear` measures along one direction, `aligned` from point to point, `radius`, `diameter`
   * and `jogged-radius` a circle or an arc, `angular` the angle between two lines, `arc-length`
   * the length of an arc, and `ordinate` the X or the Y of a point from an origin.
   */
  readonly kind:
    | "linear"
    | "aligned"
    | "radius"
    | "diameter"
    | "jogged-radius"
    | "angular"
    | "arc-length"
    | "ordinate";
  /** The dimension style as the dimension names it. */
  readonly style: string;
  /**
   * The length it measures, in the units of its space, before its style's measurement scale, or
   * an angular dimension's angle in degrees.
   * `null` when it cannot be worked out: its style is not defined, or the copy of tsdraft
   * the drawing loaded is from before dimensions.
   */
  readonly measurement: number | null;
  /**
   * The text CAD draws for it: the measurement as its style writes it, with its prefix and
   * suffix, or the dimension's own text. `null` where `measurement` is.
   */
  readonly text: string | null;
}

/** A viewport: a rectangle on a sheet that shows model space at a scale. */
export interface ViewportSummary {
  /** The viewport's id, or `null`. */
  readonly id: string | null;
  /** Under a standard, the id of the view the viewport shows, when it has one. */
  readonly view?: string;
  /** The layer of its border. */
  readonly layer: string;
  /** Whether the border plots: its layer is on, thawed and set to plot. The view plots either way. */
  readonly border: boolean;
  /** The rectangle on the sheet, in paper units. */
  readonly rectangle: Box;
  /** How many times larger the model is than its plot: 120 is 1" = 10'. */
  readonly ratio: number;
  /** The point of model space at the middle of the rectangle, in drawing units. */
  readonly center: readonly [x: number, y: number];
  /**
   * The box of model space the viewport shows, in drawing units. What lies outside it is cut
   * off: compare it with `drawing.extents`.
   */
  readonly shows: Box;
}

/** An xref: another drawing's DWG file, which CAD loads and draws where each insert puts it. */
export interface XrefSummary {
  readonly name: string;
  /** The path of the DWG file, from the folder of the file this drawing is written to. */
  readonly path: string;
  /**
   * True for an attachment, which a drawing that references this one draws too, and false for
   * an overlay, which it does not.
   */
  readonly attach: boolean;
  /**
   * How many inserts place the xref, in model space, in blocks and on layouts. For an xref of a
   * drawing given for another, only those its model space reaches, directly or through its
   * blocks: CAD draws nothing else of a referenced drawing.
   */
  readonly inserts: number;
  /**
   * Whether the pictures draw a drawing for the xref. The command opens no DWG file: it draws
   * the drawing that the drawing file's `xrefs` export gives under the xref's name, when that
   * drawing has no lint error. When it gives none, and a title block of the file's export
   * `standard` has the xref as its border and a `preview`, it draws the preview. It cannot tell
   * whether that drawing is what the file at `path` holds, so `true` says what the pictures
   * drew and not what CAD will load. When this is false, the pictures and the extents have
   * nothing of the xref, and CAD will still draw it, unless it is an overlay of a drawing given
   * for another, which CAD does not draw either. It means the same at every depth: the pictures
   * draw the drawing at each insert that draws, so one with no `inserts`, or only on a layer
   * that is frozen or does not plot, draws nothing.
   */
  readonly shown: boolean;
  /**
   * The units of the drawing given for the xref, or of the preview drawn for it, or `null` when
   * there is neither. CAD draws an
   * insert at the scale it has, whatever the units, so where these differ from
   * `drawing.units` each insert needs the scale between the two.
   */
  readonly units: Units | null;
  /**
   * The xrefs of the drawing given for this one, when `shown`, each as this one is: the file's
   * `xrefs` export gives their drawings as `{ drawing, xrefs }`. The pictures draw an attachment
   * among them, and never an overlay, as CAD loads them. Empty when it is not shown.
   */
  readonly xrefs: readonly XrefSummary[];
}

/** A block definition and how often the drawing uses it. */
export interface BlockSummary {
  readonly name: string;
  /** How many entities the block holds. An insert of another block is one of them. */
  readonly entities: number;
  /** The tag of each attribute definition, in order. */
  readonly attributes: readonly string[];
  /** How many inserts place the block, in model space, in other blocks and on layouts. */
  readonly inserts: number;
}

/** A placement of a block or an external reference. */
export interface InsertSummary {
  /**
   * The insert's index among the entities of its space, model space's or its layout's, which
   * its group in that picture's SVG has in `data-entity`.
   */
  readonly entity: number;
  /** The block or the xref as the insert names it. */
  readonly block: string;
  /** True when the insert places an xref, which `drawing.xrefs` lists, and not a block. */
  readonly xref: boolean;
  readonly layer: string;
  /** The insert's id, or `null`. */
  readonly id: string | null;
  /** Where the block's base point is. */
  readonly at: readonly [x: number, y: number];
  readonly scale: readonly [x: number, y: number];
  /** Degrees counterclockwise. */
  readonly rotation: number;
  /**
   * The value the insert shows for each attribute of its block, by tag: its own, or the
   * definition's default. Empty when the block has no attributes or is not defined.
   */
  readonly attributes: Readonly<Record<string, string>>;
}

/** A layer and the entities that use it. */
export interface LayerSummary {
  readonly name: string;
  /** A number in the color index CAD programs share. */
  readonly color: number;
  /** The linetype its entities draw with ByLayer. */
  readonly linetype: string;
  /** The lineweight its entities draw with ByLayer, in millimetres. */
  readonly lineweight: number | "Default";
  /** An off or frozen layer's entities are left out of the pictures and the extents. */
  readonly off: boolean;
  readonly frozen: boolean;
  /**
   * False for a layer that does not plot. Its entities are left out too, unless the build was
   * asked to draw such layers.
   */
  readonly plot: boolean;
  readonly entities: number;
}

/** Why a build or output write failed. */
export interface BuildError {
  /**
   * `Error`, `SyntaxError`, `Timeout` when the file ran too long, `Exit` when its process died,
   * `Output` when `render` could not write a picture.
   */
  readonly name: string;
  readonly message: string;
  /** Node's error code, such as `ERR_INVALID_TYPESCRIPT_SYNTAX`, when it has one. */
  readonly code: string | null;
  /**
   * Where to fix it: the innermost line of the stack that is in a file of the project, outside
   * node_modules. A throw inside tsdraft lands on the call that led to it. `null` when the error
   * points at no file of the project.
   */
  readonly file: string | null;
  readonly line: number | null;
  readonly column: number | null;
  /** The error's stack as Node printed it, or `""`. */
  readonly stack: string;
}
