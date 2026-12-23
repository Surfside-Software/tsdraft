// `lintEdit`: the refusals of an edit that its read can tell, and its warnings. It never throws,
// and stays bounded on any value, as `lint` does: the edit's shape is checked first, each handle is
// paid for before it is worked, and what goes past the limit is one diagnostic.
import { DIMENSION_TEXT_MOVES } from "../arrowheads.ts";
import type { CallSite } from "../callsite.ts";
import {
  dimensionDrawnProblem,
  dimensionPicture,
  dimensionUsesOutside,
  isDimension,
  linearTextOutside,
} from "../dimensions.ts";
import { nearestFont } from "../fonts.ts";
import { isString } from "../guards.ts";
import { textFontOf } from "../text-font.ts";
import { placingText } from "./text-change.ts";
import { noteSize } from "./note-change.ts";
import { layoutMtext } from "../read/mtext.ts";
import { written } from "../format.ts";
import { layerKey } from "../layers.ts";
import { fieldReachOf, OUTSIDE_THE_READ, partFilter, type PartFilter } from "../read/part.ts";
import type { DrawingRead, ReadEntity, ReadTable, ReadViewport } from "../read/model.ts";
import { viewportPaper } from "../read/picture.ts";
import { ANGULAR_TEXT_OUT, viewportOffPaperWarning } from "../rules.ts";
import { addedOf, readAdditionsFile, type Added } from "./added.ts";
import { additionSheets } from "./edited.ts";
import { checkPlotInk } from "./plot-ink.ts";
import { isStandIn } from "./file-tables.ts";
import { changedEntity, changedViewport } from "./changed.ts";
import {
  addsNothing,
  canonicalHandle,
  checkEdit,
  MADE_KINDS,
  statementCall,
  type Edit,
} from "./model.ts";
import { replacement, writesAdditions } from "./replaced.ts";
import { revisionProblems, viewportBox } from "./revision.ts";
import { movedEntity, movedViewport, NOT_MOVED, NOT_SCALED } from "./moved.ts";
import {
  editReach,
  indexRead,
  partedLeaderNote,
  ownPicture,
  type Located,
  type ReadIndex,
} from "./reach.ts";
import { looseTexts, notMirrored } from "./mirror.ts";
import { planKey, stretchPlan, transformOf } from "./stretch.ts";
import {
  ANONYMOUS_LIMIT,
  anonymousBefore,
  anonymousOf,
  copies,
  copyKey,
  EDIT_ANONYMOUS_LIMIT,
} from "./copy.ts";
import { applied } from "./transform.ts";
import { XREF_ALONE, XREF_NO_SHEETS, xrefAloneNamed, xrefChangeProblems } from "./xref.ts";
import {
  entityChangeProblems,
  layerChangeProblems,
  viewportChangeProblems,
} from "./lint-change.ts";

/**
 * True when a paragraph's codes give a run a height in drawing units, not as a factor of the
 * text's. `\\\\` is a backslash, so what follows it is text.
 */
const absoluteHeight = (value: string): boolean => {
  for (const m of value.matchAll(/\\\\|\\H[0-9.+\-eE]+(x?);/g))
    if (m[0] !== "\\\\" && m[1] === "") return true;

  return false;
};

/** What a refusal in a block calls an entity of each kind tsdraft lays out itself. */
const KIND_NAMES: Partial<Record<ReadEntity["kind"], string>> = {
  text: "a justified text",
  insert: "an insert with a justified attribute",
  mtext: "a paragraph in columns",
  multileader: "a multileader",
  dimension: "a dimension",
  "radial-dimension": "a dimension",
  "angular-dimension": "a dimension",
  "ordinate-dimension": "a dimension",
  "arc-length-dimension": "a dimension",
  table: "a table",
};

/** True when an entity holds paragraph text with a height of its own, which a scale leaves. */
function ownHeight(e: ReadEntity): boolean {
  switch (e.kind) {
    case "mtext":
      return absoluteHeight(e.value);
    case "multileader":
      return absoluteHeight(e.text);
    case "insert":
      return (e.attributes ?? []).some((a) => a.paragraph !== undefined && absoluteHeight(a.value));
    default:
      return false;
  }
}

const fieldTexts = new WeakMap<DrawingRead, ReadonlySet<string>>();

/**
 * What an entity is that no copy is made of, or undefined: an image or an underlay, whose
 * definition lists each that shows it, a table, and a text or an insert's attribute that shows a
 * field, whose fields the file's list of fields names.
 */
function notCopied(read: DrawingRead, e: ReadEntity): string | undefined {
  if (e.kind === "image") return "an image";

  if (e.kind === "underlay") return "an underlay";

  if (e.kind === "table") return "a table";
  let texts = fieldTexts.get(read);

  if (texts === undefined) {
    texts = new Set(
      read.fields.flatMap((f) =>
        f.text.handle === undefined ? [] : [canonicalHandle(f.text.handle)],
      ),
    );
    fieldTexts.set(read, texts);
  }

  const shows = (h: string | undefined): boolean =>
    h !== undefined && texts.has(canonicalHandle(h));

  if (shows(e.handle) || (e.kind === "mtext" && e.fieldText !== undefined))
    return "a text that shows a field";

  return e.kind === "insert" && (e.attributes ?? []).some((a) => shows(a.handle))
    ? "an insert whose attribute shows a field"
    : undefined;
}

/** What each statement that names a handle does to it, and to an entity of a block's definition. */
const VERBS = {
  erase: "erases",
  move: "moves",
  copy: "copies",
  change: "changes",
  stretch: "stretches",
  vertices: "sets the vertices of",
} as const;

const INSIDE = {
  erase: "erases it from",
  move: "moves it in",
  copy: "copies it in",
  change: "changes it in",
  stretch: "stretches it in",
  vertices: "sets its vertices in",
} as const;

const DIMENSIONS: ReadonlySet<string> = new Set([
  "dimension",
  "radial-dimension",
  "angular-dimension",
  "arc-length-dimension",
  "ordinate-dimension",
]);

export type EditRule =
  /** The edit is not one: its shape, its hash, its file's format, or a statement not made yet. */
  | "edit-malformed"
  | "edit-hash"
  | "edit-format"
  | "edit-not-made"
  /** A handle two statements reach. */
  | "edit-twice"
  /** A handle the read neither keeps nor lists. */
  | "edit-missing"
  /** What goes with another and is edited only with it: an attribute, or a picture's entity. */
  | "edit-part"
  /** A move out of what a read with `only` keeps, which the checks could not then see. */
  | "edit-only"
  /** An object of a kind the reader does not read. */
  | "edit-unread-object"
  /** An entity of a block's definition that no edit reaches, or one an edit reaches, a warning. */
  | "edit-block"
  | "edit-block-definition"
  /** A 3D solid, a region or a body. */
  | "edit-modeler"
  /** What a scale or a turn of a kind would change that it cannot: a dimension's measurement. */
  | "edit-transform"
  /** A copy of what no copy is made of: an entity of a block's definition, a viewport, an image. */
  | "edit-copy"
  /**
   * A mirror of what no mirror is made of: a dimension, a hatch, an xref. And a warning for a text
   * whose ink the widths of its font do not give exactly.
   */
  | "edit-mirror"
  | "edit-mirror-text"
  /** An old leader and its note, moved or erased apart. */
  | "edit-leader-note"
  /** A stretch of what it cannot stretch, or one that leaves an entity it names as it is, a warning. */
  | "edit-stretch"
  | "edit-stretch-unchanged"
  /** Vertices a polyline cannot take. */
  | "edit-vertices"
  | "edit-locked-layer"
  /** An addition the writers cannot make, or a file with no seed to number its handles from. */
  | "edit-addition"
  /** An addition on a layer that hides it or plots it too lightly, or whose screening is unknown. */
  | "edit-addition-layer"
  /** An earlier addition of the edit's name that a person changed, or erased. */
  | "edit-mark-changed"
  | "edit-mark-erased"
  /** An addition of an earlier one's id in another kind, which takes a new handle: a warning. */
  | "edit-id-kind-changed"
  /** A change of an entity it cannot make: a text not found once, a width of columns, a name the file lacks. */
  | "edit-change"
  /**
   * A multileader's note it cannot change, such as a block's in its place, or a warning that the
   * copy keeps the place the file stores for a note in a font tsdraft does not measure.
   */
  | "edit-multileader"
  /**
   * A warning, one for a statement, that its whole values of paragraph text keep font codes the file
   * holds whose fonts `FONTS` does not hold, so the pictures draw and measure them in fonts of
   * `FONTS`.
   */
  | "edit-font"
  /**
   * A warning, one for a statement, that its whole values of paragraph text keep `\p` codes the
   * text holds that tsdraft does not lay out in full, so the pictures approximate the paragraph.
   */
  | "edit-paragraph-code"
  /** A layer's change it cannot make: a layer the file holds no record of. */
  | "edit-layer"
  /** A refused viewport edit, or a warning when its new frame reaches past the paper. */
  | "edit-viewport"
  /**
   * A new path it cannot give an xref: a name the file holds as no xref of its own, a path it
   * refuses, or an edit that does anything else too.
   */
  | "edit-xref"
  /** An entity a revision changes that no cloud of the revision encloses, a warning. */
  | "edit-revision-cloud"
  | "edit-limit";

export interface EditDiagnostic {
  readonly rule: EditRule;
  readonly severity: "error" | "warning";
  readonly message: string;
  /** The place of the statement in `statements`, where one is at fault. */
  readonly statement?: number;
  readonly handle?: string;
  /** The call in the edit file that made the statement, where its builder recorded it. */
  readonly call?: CallSite;
}

export interface LintEditOptions {
  /** The project's color-dependent plot style files by file name. A project file takes precedence. */
  readonly plotStyleTables?: Readonly<Record<string, Uint8Array>>;
  /** Warn above this gray, from 0 (black) to 255 (white). Default 204, or 20% black ink. */
  readonly maxPlotGray?: number;
  /**
   * The most diagnostics listed; past them one more, `edit-limit`, says how many there were, an
   * error only when one of them is. Default 1000.
   */
  readonly most?: number;
  /**
   * The format of the bytes the edit is written into, which the writer of a format knows. Default
   * the read's `fileFormat`. A DWG stores what a DXF leaves to the program that reads it, so an
   * edit of one is refused more; with neither, nothing is refused for the format.
   */
  readonly format?: "dxf" | "dwg";
}

const parts = new WeakMap<DrawingRead, PartFilter>();

/** The filter of what a read with `only` keeps, made once for each read. */
function partOf(read: DrawingRead): PartFilter {
  let f = parts.get(read);

  if (f === undefined) parts.set(read, (f = partFilter(read, read.only!, fieldReachOf(read))));

  return f;
}

/** What the edit's read says of a handle it does not hold: that `only` or a limit left it out. */
function missingWhy(read: DrawingRead): string {
  const counts = [read.model.other, ...read.layouts.map((l) => l.other)];

  const left = counts.some(
    (c) => (c?.[OUTSIDE_THE_READ] ?? 0) > 0 || (c?.["past the limit"] ?? 0) > 0,
  );

  if (read.only !== undefined || left)
    return ", or the read leaves it out: name the layout that shows it, or its area, in the edit's only";

  // A DWG's reader counts an insert in rows and columns and does not read it.
  if (counts.some((c) => (c?.["INSERT with columns and rows"] ?? 0) > 0))
    return ", or it is an insert in rows and columns, which the read counts and does not read, so no edit reaches it";

  return "";
}

/**
 * How many times the file inserts a block, or undefined where the read cannot tell: a read that
 * leaves entities out counts the inserts of its spaces' censuses, which stay whole, and of the
 * blocks, unless a census stopped at its limit or a block's definition did.
 */
function insertsOf(read: DrawingRead, index: ReadIndex, name: string): number | undefined {
  const spaces = [read.model, ...read.layouts];

  const partial =
    read.only !== undefined ||
    spaces.some(
      (s) => (s.other?.[OUTSIDE_THE_READ] ?? 0) > 0 || (s.other?.["past the limit"] ?? 0) > 0,
    );

  const blocksWhole = read.blocks.every((b) => (b.other["past the limit"] ?? 0) === 0);

  if (!partial && blocksWhole) return index.inserts.get(name) ?? 0;

  if (!blocksWhole || spaces.some((s) => s.census.capped)) return undefined;
  let counts = wholeInserts.get(read);

  if (counts === undefined) {
    const made = new Map<string, number>();

    const count = (block: string): void => {
      made.set(layerKey(block), (made.get(layerKey(block)) ?? 0) + 1);
    };

    for (const s of spaces) for (const i of s.census.inserts) count(i.block);

    for (const b of read.blocks)
      for (const e of b.entities) if (e.kind === "insert") count(e.block);
    wholeInserts.set(read, (counts = made));
  }

  return counts.get(layerKey(name)) ?? 0;
}

const wholeInserts = new WeakMap<DrawingRead, ReadonlyMap<string, number>>();

/** How a statement's entity leaves what the edit's read keeps. */
const OUT_OF_THE_READ = {
  move: "move",
  copy: "go",
  change: "be changed",
  stretch: "move",
  vertices: "move",
} as const;

/** The entity a move, a stretch or a vertices statement leaves, or undefined where it is as it was. */
function entityAfter(
  read: DrawingRead,
  edit: Edit,
  index: ReadIndex,
  statement: number,
  h: string,
  e: ReadEntity,
): ReadEntity | undefined {
  const s = edit.statements[statement]!;

  if (s.kind === "move" || s.kind === "copy") return movedEntity(e, transformOf(s, read)!);
  const plan = stretchPlan(edit, index);
  const repointedAt = plan.repointed.get(h);

  if (repointedAt?.statement === statement) return repointedAt.entity;

  if (s.kind === "stretch" && plan.moved.get(h) === statement)
    return movedEntity(e, applied({ by: s.by }));

  return undefined;
}

/**
 * Why a statement cannot reach a handle it names, as an error, or a warning it makes, or
 * undefined. `capped` false leaves out the cap on the anonymous blocks an edit's copies make.
 */
export function handleProblem(
  read: DrawingRead,
  index: ReadIndex,
  edit: Edit,
  statement: number,
  handle: string,
  capped = true,
): { rule: EditRule; severity: "error" | "warning"; message: string } | undefined {
  const s = edit.statements[statement]!;

  if (
    s.kind !== "erase" &&
    s.kind !== "move" &&
    s.kind !== "copy" &&
    s.kind !== "change" &&
    s.kind !== "stretch" &&
    s.kind !== "vertices"
  )
    return undefined;
  const h = canonicalHandle(handle);
  const at: Located | undefined = index.byHandle.get(h);
  const verb = VERBS[s.kind];

  const error = (rule: EditRule, message: string) => ({
    rule,
    severity: "error" as const,
    message,
  });

  if (at === undefined)
    return error(
      "edit-missing",
      `The edit ${verb} ${h}, which the file does not hold${missingWhy(read)}`,
    );

  if (at.kind === "attribute")
    return error(
      "edit-part",
      s.kind === "change"
        ? `${h} is an attribute of the insert ${at.insert}: change it by its tag, in the insert's attributes`
        : `${h} is an attribute of the insert ${at.insert}, which is erased, moved and copied with it`,
    );

  if (at.kind === "picture")
    return error(
      "edit-part",
      `${h} is of the picture of ${at.of}, which is erased, moved and copied with it`,
    );

  if (at.kind === "unread") {
    if (s.kind === "erase" && at.unread.kind === "OLE2FRAME") return undefined;

    return error(
      "edit-unread-object",
      `${h} is an entity of the kind ${at.unread.kind}, which tsdraft does not read, so no edit ${verb} it${at.unread.kind === "OLE2FRAME" ? " but an erasure" : ""}`,
    );
  }

  const mirror = (s.kind === "move" || s.kind === "copy") && s.transform.mirror !== undefined;

  if (at.kind === "viewport") {
    if (mirror)
      return error(
        "edit-mirror",
        `The mirror of ${h} is refused: it is a viewport, whose view would have to turn over`,
      );

    if (s.kind === "copy")
      return error(
        "edit-copy",
        `${h} is a viewport, which this version of tsdraft does not copy: its layout's views would change`,
      );

    if (s.kind === "stretch" || s.kind === "vertices")
      return error(
        s.kind === "stretch" ? "edit-stretch" : "edit-vertices",
        `${h} is a viewport, which is only moved on its paper`,
      );

    if (s.kind === "change")
      return error("edit-viewport", `${h} is a viewport, which a viewport statement changes`);

    if (s.kind === "erase")
      return error(
        "edit-not-made",
        `The viewport ${h} cannot be erased by this version of tsdraft`,
      );

    if (s.kind === "move" && !applied(s.transform).moveOnly)
      return error(
        "edit-transform",
        `The viewport ${h} is only moved on its paper: a turn or a scale of it is refused`,
      );

    return undefined;
  }

  const e = at.entity;
  const clipped = index.clips.get(h);

  // A viewport's clip holds the viewport's box: it moves with the viewport, by a move alone. A
  // change of its pen leaves its points.
  if (
    clipped !== undefined &&
    s.kind !== "erase" &&
    s.kind !== "change" &&
    s.kind !== "copy" &&
    !(s.kind === "move" && s.handles.some((n) => canonicalHandle(n) === clipped))
  )
    return error(
      "edit-part",
      `${h} clips the viewport ${clipped}, whose box it holds: it moves with the viewport, in a move of both`,
    );

  // A dimension's picture is in the world's coordinates, and moves with it only where it is its alone.
  if (
    s.kind !== "erase" &&
    s.kind !== "change" &&
    DIMENSIONS.has(e.kind) &&
    "blockHandle" in e &&
    e.blockHandle !== undefined &&
    ownPicture(index, e) === undefined
  )
    return error(
      "edit-part",
      `${h} is a dimension whose picture block is not its alone, so no edit ${verb} it: erase it and draw it again`,
    );

  if (NOT_MOVED.has(e.kind))
    return error(
      "edit-modeler",
      `${h} is a ${e.kind}, whose modeler data no writer changes, so no edit ${verb} it`,
    );

  if (mirror) {
    const why = notMirrored(read, e);

    if (why !== undefined)
      return error("edit-mirror", `The mirror of ${h} is refused: it is ${why}`);
  }

  if (s.kind === "copy") {
    const why = notCopied(read, e);

    if (why !== undefined) return error("edit-copy", `${h} is ${why}, which no copy is made of`);

    if (at.space.kind === "block")
      return error(
        "edit-copy",
        `${h} is of the block ${JSON.stringify(at.space.name)}: only an entity of model space or of a layout's paper is copied`,
      );
    const blocks = anonymousOf(read, e);

    if (blocks === "too many")
      return error(
        "edit-copy",
        `${h} is an insert whose copy would make more than ${ANONYMOUS_LIMIT} anonymous blocks anew, which no copy makes`,
      );
    const state = blocks.find((b) => b.stateOf !== undefined);

    if (state !== undefined)
      return error(
        "edit-copy",
        `${h} shows ${JSON.stringify(state.name)}, a state of the dynamic block ${state.stateOf}, which this version of tsdraft does not copy: its copy would keep the dynamic block's data`,
      );
  }

  if (s.kind === "move" || s.kind === "copy") {
    const t = applied(s.transform);

    if (t.scale !== 1 && e.kind === "insert" && e.array !== undefined)
      return error(
        "edit-transform",
        `${h} is an insert in rows and columns: a scale would leave the spaces between them as they are, so it is refused`,
      );

    if (t.scale !== 1 && NOT_SCALED.has(e.kind))
      return error(
        "edit-transform",
        `${h} is a ${e.kind}: a scale would change ${e.kind === "table" ? "its cells" : "its measurement"}, so it is refused`,
      );

    if (t.scale !== 1 && ownHeight(e))
      return error(
        "edit-transform",
        `${h} holds paragraph text with a height of its own, \\H, which a scale would leave as it is, so a scale of it is refused: move or turn it, or set its heights as a factor of the text's, \\H2x`,
      );

    if (t.scale !== 1 && e.kind === "leader" && e.note !== undefined)
      return error(
        "edit-transform",
        `${h} is an old leader with a note, whose hook line keeps its dimension style's length, so a scale of it is refused: move it, or erase it and draw it again`,
      );

    if (t.rotate !== 0 && e.kind === "ole-frame")
      return error(
        "edit-transform",
        `${h} is an OLE frame, which stays upright, so a turn of it is refused: move or scale it`,
      );

    // `rotate` is less whole turns. An ordinate dimension's measurement would change; the leading
    // CAD app draws any other dimension's picture again when it turns one, and keeps an old
    // leader's line to its note level.
    if (t.rotate !== 0 && e.kind === "ordinate-dimension")
      return error(
        "edit-transform",
        `${h} is an ordinate dimension: a turn would change its measurement, so it is refused`,
      );

    if (t.rotate !== 0 && DIMENSIONS.has(e.kind))
      return error(
        "edit-transform",
        `${h} is a dimension, whose picture the leading CAD app draws again when it turns, so a turn of it is refused: move it, or erase it and draw it again`,
      );

    if (t.rotate !== 0 && e.kind === "leader" && e.note !== undefined)
      return error(
        "edit-transform",
        `${h} is an old leader with a note, whose line to it the leading CAD app lays out again when it turns, so a turn of it is refused: move it, or erase it and draw it again`,
      );
  }

  if (s.kind === "stretch" || s.kind === "vertices") {
    const refused = stretchPlan(edit, index).refused.get(planKey(statement, h));

    if (refused !== undefined)
      return error(
        s.kind === "stretch" ? "edit-stretch" : "edit-vertices",
        `The edit ${verb} ${h}, but ${refused}`,
      );
  }

  // What a read with `only` keeps is all the checks see of model space: a move out of it, or a
  // change that takes an entity out of it, such as a note made shorter, is planned on a read that
  // keeps where it goes.
  if (s.kind !== "erase" && at.space.kind === "model" && read.only !== undefined) {
    const made = s.kind === "change" ? changedEntity(e, s.changes, read) : undefined;

    const after =
      made === undefined
        ? entityAfter(read, edit, index, statement, h, e)
        : "problem" in made
          ? undefined
          : made;

    if (after !== undefined && !partOf(read).keeps(after))
      return error(
        "edit-only",
        `${s.kind === "copy" ? `The copy of ${h}` : h} would ${OUT_OF_THE_READ[s.kind]} out of what the edit's read keeps: name in the edit's only an area or a layout that shows where it goes`,
      );
  }

  // The cap counts the copies made before this one, so it is the last of a copy's refusals.
  if (s.kind === "copy" && capped) {
    const blocks = anonymousOf(read, e);

    if (
      blocks !== "too many" &&
      blocks.length > 0 &&
      (anonymousBefore(read, edit).get(copyKey(statement, h)) ?? 0) + blocks.length >
        EDIT_ANONYMOUS_LIMIT
    )
      return error(
        "edit-copy",
        `${h} is an insert whose copy would take the anonymous blocks this edit's copies make anew past ${EDIT_ANONYMOUS_LIMIT.toLocaleString("en-US")}, which no edit makes: copy it in another edit`,
      );
  }

  if (at.space.kind === "block") {
    const name = at.space.name;
    const block = index.blocks.get(name);
    // An xref, or a block an xref's file holds, which the leading CAD app names with its `|`.
    const xref = name.includes("|") || read.xrefs.some((x) => layerKey(x.name) === layerKey(name));
    const uses = insertsOf(read, index, name);

    if (
      block === undefined ||
      block.anonymous ||
      name.startsWith("*") ||
      xref ||
      uses === undefined ||
      uses > 1 ||
      index.insertsInBlocks.has(name)
    )
      return error(
        "edit-block",
        `${h} is of the block ${JSON.stringify(name)}, ${xref ? "an xref" : block?.anonymous || name.startsWith("*") ? "which the file names itself" : uses === undefined ? "whose inserts the read does not all list" : uses > 1 ? `which the file inserts ${uses} times` : "which another block inserts"}: changing it would change every insert of it`,
      );

    return {
      rule: "edit-block-definition",
      severity: "warning",
      message: `${h} is of the block ${JSON.stringify(name)}, which ${read.only === undefined ? "the file" : "the read"} shows inserted ${uses === 1 ? "once" : "nowhere"}: the edit ${INSIDE[s.kind]} the block's definition${s.kind === "erase" || s.kind === "change" ? "" : ", in the block's own coordinates"}`,
    };
  }

  if (mirror) {
    const loose = looseTexts(e, transformOf(s, read)!);

    if (loose.length > 0)
      return {
        rule: "edit-mirror-text",
        severity: "warning",
        message: `The mirror of ${h} places ${loose.length === 1 && loose[0] === canonicalHandle(e.handle ?? "") ? "it" : `the text ${loose.join(", ")}`} by tsdraft's widths of its font, which do not give its ink exactly: it may sit off where the leading CAD app's MIRROR puts it, by a small part of its height`,
      };
  }

  return undefined;
}

/**
 * The refusals of an edit that its read can tell, and its warnings, with the call of each
 * statement where the edit's builder recorded it. Never throws. The writers refuse what only the
 * file's records tell: a reference to an erased object without a rule, an associative dimension
 * or hatch moved apart from what it names, a dynamic block's definition.
 */
export function lintEdit(
  edit: Edit,
  read: DrawingRead,
  options: LintEditOptions = {},
): EditDiagnostic[] {
  const most = options.most ?? 1000;
  const format = options.format ?? read.fileFormat;
  const out: EditDiagnostic[] = [];
  let past = 0;
  let errorPast = false;

  const report = (d: EditDiagnostic): void => {
    if (out.length < most) {
      const call = d.statement === undefined ? undefined : statementCall(edit, d.statement);
      out.push(call === undefined ? d : { ...d, call });
    } else {
      past++;
      errorPast ||= d.severity === "error";
    }
  };

  // What goes past the limit is one diagnostic, which the list ends with: an error only when an
  // error is among them, so a full list never makes a warning refuse the edit.
  const finish = (): EditDiagnostic[] => {
    if (past > 0)
      out.push({
        rule: "edit-limit",
        severity: errorPast ? "error" : "warning",
        message: `${past} more diagnostics past the ${most} listed${errorPast ? ", an error among them" : ", all warnings"}`,
      });

    return out;
  };

  try {
    const problems = checkEdit(edit);

    if (problems.length > 0) {
      report({
        rule: "edit-malformed",
        severity: "error",
        message: `The edit is malformed: ${problems.join("; ")}`,
      });

      return finish();
    }

    if (read.sha256 !== edit.sha256)
      report({
        rule: "edit-hash",
        severity: "error",
        message: `The read is of the bytes ${read.sha256}, not the ${edit.sha256} the edit was planned on`,
      });

    if (read.version !== undefined && read.version !== "AC1032")
      report({
        rule: "edit-format",
        severity: "error",
        message: `The file is of the format ${read.version}, and an edit writes only the 2018 format, AC1032`,
      });
    edit.statements.forEach((s, i) => {
      if (!MADE_KINDS.has(s.kind))
        report({
          rule: "edit-not-made",
          severity: "error",
          statement: i,
          message: `This version of tsdraft makes no ${s.kind} statement yet`,
        });
    });

    // A new path is an edit of its own, which the check after it holds to that difference alone.
    if (edit.statements.some((s) => s.kind === "xref")) {
      const alone = (message: string, statement?: number): void =>
        report({
          rule: "edit-xref",
          severity: "error",
          message,
          ...(statement !== undefined && { statement }),
        });

      edit.statements.forEach((s, i) => {
        if (s.kind !== "xref") alone(XREF_ALONE, i);
      });

      if (!addsNothing(edit) || edit.revision !== undefined) alone(XREF_ALONE);
      else if (writesAdditions(read, edit)) alone(xrefAloneNamed(edit.name));

      if (edit.sheets !== undefined && edit.sheets.length > 0) alone(XREF_NO_SHEETS);
    }

    if (read.model.entities === undefined) {
      report({
        rule: "edit-missing",
        severity: "error",
        message: "The read has no geometry, so it holds no entity an edit can name",
      });

      return finish();
    }

    const index = indexRead(read);
    const reach = editReach(edit, index);

    const checkFrame = (
      handle: string,
      statement: number,
      at: Extract<Located, { kind: "viewport" }>,
      after: ReadViewport,
    ) => {
      const { layout, viewport } = at;

      if (
        viewport.center[0] === after.center[0] &&
        viewport.center[1] === after.center[1] &&
        viewport.width === after.width &&
        viewport.height === after.height
      )
        return;

      const paper = viewportPaper(layout);

      if (!(paper.width > 0 && paper.height > 0)) return;
      // Custom media store rounded millimetres. Allow 0.001 mm on the printed sheet,
      // converted to the same layout units as the viewport frame.
      const tolerance = (layout.paperUnits === 1 ? 0.001 : 0.001 / 25.4) / paper.scale;
      const warning = viewportOffPaperWarning(viewportBox(after), paper, tolerance);

      if (warning)
        report({
          rule: "edit-viewport",
          severity: "warning",
          statement,
          handle,
          message: `${handle} on layout ${JSON.stringify(layout.name)}: ${warning}`,
        });
    };

    for (const [h, first, second] of reach.twice) {
      const a = edit.statements[first]!.kind;
      const b = edit.statements[second]!.kind;

      const advice =
        (a === "move" && b === "change") || (a === "change" && b === "move")
          ? ". To move and change it, erase it and draw it again"
          : "";

      report({
        rule: "edit-twice",
        severity: "error",
        statement: second,
        handle: h,
        message: `Statements ${first} and ${second} both reach ${h}: one statement edits an object once${advice}`,
      });
    }

    const locked = new Set(read.layers.filter((l) => l.locked).map((l) => layerKey(l.name)));
    const kept = stretchPlan(edit, index).kept;

    edit.statements.forEach((s, i) => {
      if (
        s.kind !== "erase" &&
        s.kind !== "move" &&
        s.kind !== "copy" &&
        s.kind !== "stretch" &&
        s.kind !== "vertices"
      )
        return;

      // A copy makes one of each handle it names, so a handle named twice is refused; any other
      // statement names it once.
      if (s.kind === "copy") {
        const seen = new Set<string>();

        for (const h of s.handles.map(canonicalHandle)) {
          if (seen.has(h))
            report({
              rule: "edit-twice",
              severity: "error",
              statement: i,
              handle: h,
              message: `The copy names ${h} twice: a copy statement makes one copy of each handle it names`,
            });
          seen.add(h);
        }
      }

      for (const h of new Set(
        (s.kind === "vertices" ? [s.handle] : s.handles).map(canonicalHandle),
      )) {
        const problem = handleProblem(read, index, edit, i, h);

        if (problem !== undefined) report({ ...problem, statement: i, handle: h });
        else {
          const why = kept.get(planKey(i, h));

          if (why !== undefined)
            report({
              rule: "edit-stretch-unchanged",
              severity: "warning",
              statement: i,
              handle: h,
              message: `The edit stretches ${h}, but leaves it as it is: ${why}`,
            });
        }

        const at = index.byHandle.get(h);

        if (at?.kind === "viewport" && s.kind === "move" && !problem)
          checkFrame(h, i, at, movedViewport(at.viewport, applied(s.transform)));

        if (at?.kind !== "entity") continue;

        if (locked.has(layerKey(at.entity.layer)))
          report({
            rule: "edit-locked-layer",
            severity: "warning",
            statement: i,
            handle: h,
            message: `${h} is on the locked layer ${JSON.stringify(at.entity.layer)}: the edit ${VERBS[s.kind]} it, and the layer stays locked`,
          });

        // An old leader and its note go together: a note erased, moved or copied alone, or a leader moved or copied without it.
        const parted = partedLeaderNote(index, reach, s.kind, i, h);

        if (parted !== undefined) {
          const verb = s.kind === "copy" ? "copy" : "move";

          report({
            rule: "edit-leader-note",
            severity: "error",
            statement: i,
            handle: h,
            message: parted.isLeader
              ? `${h} is an old leader whose note is ${parted.other}: a ${verb} of it takes the note in the same statement`
              : `${h} is the note of the old leader ${parted.other}: ${s.kind === "erase" ? "it is erased only with its leader" : `it ${s.kind === "copy" ? "is copied" : "moves"} with its leader, in the same statement`}`,
          });
        }
      }
    });

    edit.statements.forEach((s, i) => {
      if (s.kind === "layer") {
        for (const p of layerChangeProblems(read, s)) report({ ...p, statement: i });

        return;
      }

      if (s.kind === "xref") {
        for (const p of xrefChangeProblems(read, s)) report({ ...p, statement: i });

        return;
      }

      if (s.kind === "viewport") {
        const problems = viewportChangeProblems(read, index, s, missingWhy(read));

        for (const p of problems) report({ ...p, statement: i });

        const h = canonicalHandle(s.handle);
        const at = index.byHandle.get(h);
        const c = s.changes;

        if (
          problems.length === 0 &&
          at?.kind === "viewport" &&
          (c.corner !== undefined || c.width !== undefined || c.height !== undefined)
        )
          checkFrame(h, i, at, changedViewport(at.viewport, c, read));

        return;
      }

      if (s.kind !== "change") return;
      const h = canonicalHandle(s.handle);
      const problem = handleProblem(read, index, edit, i, h);

      if (problem !== undefined) report({ ...problem, statement: i, handle: h });

      if (problem?.severity === "error") return;
      const at = index.byHandle.get(h);

      if (at?.kind !== "entity") return;

      for (const p of entityChangeProblems(read, at.entity, s, format))
        report({ ...p, statement: i });

      if (locked.has(layerKey(at.entity.layer)))
        report({
          rule: "edit-locked-layer",
          severity: "warning",
          statement: i,
          handle: h,
          message: `${h} is on the locked layer ${JSON.stringify(at.entity.layer)}: the edit changes it, and the layer stays locked`,
        });
    });

    // A copy's handles are counted from the file's seed, as an addition's are.
    if (copies(edit))
      try {
        readAdditionsFile(read);
      } catch (error) {
        report({
          rule: "edit-copy",
          severity: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      }

    if (writesAdditions(read, edit)) lintAdditions(edit, read, options, report);

    for (const p of revisionProblems(edit, read)) report(p);
  } catch (error) {
    report({
      rule: "edit-malformed",
      severity: "error",
      message: `The edit could not be checked: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  return finish();
}

/**
 * The refusals and warnings of an edit's additions: an earlier addition of its name a person
 * changed or erased, a file with no seed, an addition the writers cannot make, and one on a layer
 * that is off, frozen, set not to plot, `Defpoints` or `0`, or frozen in a viewport of the file.
 */
function lintAdditions(
  edit: Edit,
  read: DrawingRead,
  options: LintEditOptions,
  report: (d: EditDiagnostic) => void,
): void {
  if (read.header.handseed === undefined) {
    report({
      rule: "edit-addition",
      severity: "error",
      message: "The file states no $HANDSEED, which an addition's handle is counted from",
    });

    return;
  }

  const replaced = replacement(read, edit);

  for (const p of replaced.problems)
    report({ rule: p.rule, severity: "error", handle: p.handle, message: p.message });

  // An earlier addition this edit replaces goes, so no copy is made of it.
  const going = new Set([...replaced.erase, ...replaced.reuse.values()]);

  edit.statements.forEach((s, i) => {
    if (s.kind !== "copy") return;

    for (const h of new Set(s.handles.map(canonicalHandle)))
      if (going.has(h))
        report({
          rule: "edit-twice",
          severity: "error",
          statement: i,
          handle: h,
          message: `${h} is an addition of the edit ${edit.name} before, which this edit replaces: copy what the edit adds by its id instead`,
        });
  });

  for (const id of replaced.kindChanged)
    report({
      rule: "edit-id-kind-changed",
      severity: "warning",
      message: `The addition ${id} is of another kind than the one of its id the edit wrote before: the old one is erased, and the new one takes a new handle`,
    });
  let added: Added;

  try {
    added = addedOf(read, edit, readAdditionsFile(read));
  } catch (error) {
    report({
      rule: "edit-addition",
      severity: "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return;
  }

  const fileDimensions = new Map(read.dimensionStyles.map((s) => [layerKey(s.name), s]));

  const definitions = added.plan.spaces.map(({ drawing }) => ({
    styles: new Map(drawing.dimensionStyles?.map((s) => [layerKey(s.name), s])),
    fonts: new Map(drawing.textStyles?.map((s) => [layerKey(s.name), s])),
  }));

  for (const { space, addition, handle } of added.plan.transplants) {
    if (addition === undefined) continue;
    const mark = added.plan.marked.get(handle);
    const e = added.plan.spaces[space]!.drawing.entities[addition]!;

    if (mark === undefined || !isDimension(e)) continue;
    const { styles, fonts } = definitions[space]!;
    const key = layerKey(e.style);
    const style = fileDimensions.get(isStandIn(e.style) ? "standard" : key);

    if (style === undefined) continue;
    const justification = style.textJustification ?? 0;
    const vertical = style.textVertical ?? 0;
    const description = `The addition ${mark.id} is in the file's dimension style ${JSON.stringify(style.name)}, which`;
    let problem: string | undefined;

    if (justification !== 0)
      problem = `${description} asks for noncentered horizontal text placement (DIMJUST ${justification}); tsdraft does not draw yet`;
    else if (e.textPlacement === undefined && vertical !== 0 && vertical !== 1)
      problem = `${description} asks for vertical text placement other than centered or above (DIMTAD ${vertical}); tsdraft does not draw yet`;
    else if ((style.textInside ?? 0) === 0 && !("textAt" in e && e.textAt !== undefined)) {
      const drawn = styles.get(key);

      if (drawn === undefined) continue;
      const font = drawn.textStyle === undefined ? undefined : fonts.get(layerKey(drawn.textStyle));
      const linear = e.kind === "linear-dimension" || e.kind === "aligned-dimension";

      if (dimensionUsesOutside(e, drawn)) {
        if (linear && drawn.textGap === 0) {
          dimensionDrawnProblem(e, drawn, font, (message) =>
            report({
              rule: "edit-addition",
              severity: "warning",
              handle,
              message: `Check addition ${mark.id}. ${message}`,
            }),
          );
        }
      } else {
        const move = (linear ? e.textMove : undefined) ?? DIMENSION_TEXT_MOVES[style.textMove ?? 0];

        const outside = {
          ...drawn,
          ...(e.scale !== undefined && { scale: e.scale }),
          textFit: "outside" as const,
          textMove: move ?? "line",
        };

        const textOut = linear
          ? linearTextOutside(outside, dimensionPicture(e, outside, font))
          : (e.kind === "angular-dimension" || e.kind === "arc-length-dimension") &&
            dimensionDrawnProblem(e, outside, font) === ANGULAR_TEXT_OUT;

        // What keeps the file style's placement from this dimension, in file-tables.ts's order.
        const why =
          (linear ? move === undefined : move !== "leader") ||
          style.lineInside !== 1 ||
          (style.fitOrder ?? 3) !== 3
            ? `DIMTMOVE ${style.textMove ?? 0}, DIMTOFL ${style.lineInside ?? 0} and DIMATFIT ${style.fitOrder ?? 3}`
            : style.suppressOutsideLines === 1
              ? "DIMSOXD 1"
              : move === "leader" &&
                  (e.textPlacement ?? drawn.textPlacement) === "centered" &&
                  drawn.arrowhead === "closed-filled"
                ? "centered text (DIMTAD 0) and closed filled arrows"
                : written(drawn.arrowSize) >= 2 * written(drawn.textHeight)
                  ? "arrows (DIMASZ) at least twice the text height"
                  : "level text outside (DIMTOH 1) at this angle";

        if (textOut)
          report({
            rule: "edit-addition",
            severity: "warning",
            handle,
            message: `${description} asks to move text that does not fit between the extension lines, which tsdraft cannot place yet with ${why}, so it draws the text inside`,
          });
      }
    }

    if (problem !== undefined)
      report({ rule: "edit-addition", severity: "error", handle, message: problem });
  }

  const sheets = additionSheets(read, edit, added);
  const layers = new Map(sheets.layers.map((l) => [layerKey(l.name), l]));

  const frozenIn = new Set(
    sheets.layouts.flatMap((l) => l.viewports.flatMap((v) => v.frozenLayers.map(layerKey))),
  );

  const levelText = new Set(
    read.dimensionStyles.filter((d) => (d.textLevelInside ?? 1) === 1).map((d) => layerKey(d.name)),
  );

  // The file's styles whose font the builder does not take, so a justified text in one would
  // start where the file's font does not put it: its own Standard, which the builder measures in
  // txt.shx, and a style in a font not in FONTS, which it measures in a stand-in.
  const unmeasured = new Map(
    read.textStyles
      .filter((t) =>
        layerKey(t.name) === "standard"
          ? (t.font ?? "").toLowerCase().replace(/\.shx$/, "") !== "txt"
          : !nearestFont(t.family ?? t.font ?? "txt.shx").exact,
      )
      .map((t) => [layerKey(t.name), t.name]),
  );

  const supplied = new Map(
    read.textStyles
      .filter((t) => textFontOf(t) && layerKey(t.name) !== "standard")
      .map((t) => [layerKey(t.name), t]),
  );

  // Of those, the styles in a stand-in font, where every width the writers work out from the
  // font would be the stand-in's: what the leading CAD app lays out itself is all they take.
  const standIn = (name: string | undefined): string | undefined =>
    name === undefined || layerKey(name) === "standard"
      ? undefined
      : unmeasured.get(layerKey(name));

  // The file's styles and those the edit adds alike.
  const dimensionStyles = [...read.dimensionStyles, ...added.dimensionStyles];
  const tableStyles = [...read.tableStyles, ...added.tableStyles];

  const dimensionText = (style: string): string | undefined =>
    standIn(dimensionStyles.find((s) => layerKey(s.name) === layerKey(style))?.textStyle);

  // Of a table, the cell styles of the rows that hold text: the title's, the header's, the data's.
  const tableText = (t: ReadTable): string | undefined => {
    const s = tableStyles.find(
      (x) => t.style !== undefined && layerKey(x.name) === layerKey(t.style),
    );

    if (s === undefined) return undefined;
    const first = (t.title ? 1 : 0) + (t.header ? 1 : 0);

    const holds = (from: number, to: number): boolean =>
      t.cells.some((c) => c.row >= from && c.row < to && (c.text ?? "") !== "");

    return [
      t.title && holds(0, 1) ? s.title : undefined,
      t.header && holds(first - 1, first) ? s.header : undefined,
      holds(first, Infinity) ? s.data : undefined,
    ]
      .map((c) => standIn(c?.textStyle))
      .find((n) => n);
  };

  // A paragraph in columns and a multileader need the breaks and the ink
  // box in the real face. Keep the refusal for a glyph or format it can't place.
  const noteStyle = (
    e: Extract<ReadEntity, { kind: "multileader" | "mtext" }>,
  ): string | undefined => {
    const name = standIn(e.kind === "mtext" ? e.style : e.textStyle);

    if (name === undefined) return undefined;
    const style = supplied.get(layerKey(name));

    if (!style) return name;

    if (e.kind === "multileader") return isString(noteSize(e, style)) ? name : undefined;
    const layout = layoutMtext(e, style);

    return layout.approximate || layout.problem !== undefined ? name : undefined;
  };

  // The stand-in style a kind tsdraft lays out itself is drawn in, if any.
  const laidOutIn = (e: ReadEntity): string | undefined => {
    switch (e.kind) {
      case "insert":
        return e.attributes
          ?.filter((a) => a.alignAt !== undefined && a.paragraph === undefined)
          .map((a) => standIn(a.style))
          .find((n) => n);
      case "mtext":
        return e.columns === undefined ? undefined : noteStyle(e);
      case "multileader":
        return noteStyle(e);
      case "dimension":
      case "radial-dimension":
      case "angular-dimension":
      case "ordinate-dimension":
      case "arc-length-dimension":
        return dimensionText(e.style);
      case "table":
        return tableText(e);
      default:
        return undefined;
    }
  };

  // A block the edit defines is drawn where each insert puts it, as tsdraft laid it out.
  for (const b of added.blocks)
    for (const e of b.entities) {
      const style =
        (e.kind === "text" && e.alignAt !== undefined
          ? unmeasured.get(layerKey(e.style))
          : undefined) ?? laidOutIn(e);

      if (style !== undefined)
        report({
          rule: "edit-addition",
          severity: "error",
          ...(e.handle !== undefined && { handle: e.handle }),
          message: `The block ${b.name} the edit adds holds ${KIND_NAMES[e.kind] ?? e.kind} laid out by tsdraft in the file's text style ${style}, whose font tsdraft does not measure it in: only a text justified left and a paragraph of one column may be drawn in it`,
        });
    }

  for (const space of added.spaces)
    for (const e of space.entities) {
      const style = e.kind === "text" ? unmeasured.get(layerKey(e.style)) : undefined;
      const id = e.mark?.id ?? e.handle ?? "";

      const refuse = (message: string): void =>
        report({
          rule: "edit-addition",
          severity: "error",
          ...(e.handle !== undefined && { handle: e.handle }),
          message,
        });

      if (e.kind === "text" && e.alignAt !== undefined && style !== undefined) {
        const measured = supplied.get(layerKey(style));

        if (measured) {
          const placement = placingText(e, e.value, e.height, [measured]);

          if ("problem" in placement)
            refuse(
              `The addition ${id} cannot be placed in the file's ${style} because ${placement.problem}`,
            );
        } else
          refuse(
            `The addition ${id} is a justified text in the file's ${style}, whose font tsdraft does not measure it in: justify it left, or name another of the file's styles`,
          );
      }

      const laidOut = laidOutIn(e);

      if (
        laidOut !== undefined &&
        (e.kind === "mtext" || e.kind === "multileader") &&
        supplied.has(layerKey(laidOut))
      ) {
        refuse(
          `The addition ${id} in the file's text style ${laidOut} has a character or format whose size tsdraft can only estimate in the supplied face`,
        );
      } else if (laidOut !== undefined)
        refuse(
          `The addition ${id} is laid out by tsdraft in the file's text style ${laidOut}, whose font tsdraft does not hold: only a text justified left and a paragraph of one column may be drawn in it`,
        );

      // tsdraft draws a dimension's text along its line, which a style that keeps it level
      // draws otherwise wherever the line is not level.
      if (e.kind === "dimension" && levelText.has(layerKey(e.style))) {
        const along =
          e.type === "aligned"
            ? (Math.atan2(e.to[1] - e.from[1], e.to[0] - e.from[0]) * 180) / Math.PI
            : (e.angle ?? 0);

        const turned = Math.abs(((along % 180) + 180) % 180);

        if (Math.min(turned, 180 - turned) > 1e-9)
          report({
            rule: "edit-addition",
            severity: "error",
            ...(e.handle !== undefined && { handle: e.handle }),
            message: `The addition ${e.mark?.id ?? e.handle ?? ""} is a dimension at ${along} degrees in the style ${JSON.stringify(e.style)}, which keeps its text level, and tsdraft draws a dimension's text along its line: draw it level, or in a style that lays its text along the line`,
          });
      }

      const l = layers.get(layerKey(e.layer));

      const why =
        layerKey(e.layer) === "0"
          ? "the layer 0, which takes the layer of what inserts it"
          : layerKey(e.layer) === "defpoints"
            ? "Defpoints, which does not plot"
            : l === undefined
              ? undefined
              : !l.on
                ? "a layer that is off"
                : l.frozen
                  ? "a frozen layer"
                  : !l.plot
                    ? "a layer set not to plot"
                    : space.layout === undefined && frozenIn.has(layerKey(e.layer))
                      ? "a layer a viewport of the file freezes"
                      : undefined;

      if (why !== undefined)
        report({
          rule: "edit-addition-layer",
          severity: "warning",
          ...(e.handle !== undefined && { handle: e.handle }),
          message: `The addition ${e.mark?.id ?? e.handle ?? ""} is on ${JSON.stringify(e.layer)}, ${why}`,
        });
    }

  checkPlotInk(sheets, added, options, report);
}
