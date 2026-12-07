// Clear places for the callouts an edit adds over a firm's sheet: each note and leader held
// against what the file draws, and against each other, by the rules `inspectReadText` warns by
// under a plot scale, read from the same checks.
import {
  createDrawingInFile,
  leaderAsDrawn,
  type Drawing,
  type DrawingBuilder,
  type Entity,
  type Leader,
  type LeaderSide,
  type Point,
  type Units,
  type View,
} from "./drawing.ts";
import { fileTables, type FileTables } from "./edit/file-tables.ts";
import { additionsOf, EDIT_FORMAT, type Edit } from "./edit/model.ts";
import { editedRead } from "./edit/edited.ts";
import { placeId } from "./edit/replaced.ts";
import { editSpaceOf } from "./edit/spaces.ts";
import { isNumber, isRecord, isString } from "./guards.ts";
import {
  boxOf,
  grid,
  grown,
  inspectObstacles,
  meetingOrAlong,
  meets,
  pointApart,
  polygonsApart,
  segmentApart,
  type Box,
} from "./inspect.ts";
import { inspectReadText, readTextFrame, type ReadTextOptions } from "./inspect-read-text.ts";
import { layerKey } from "./layers.ts";
import { fromPaper, plotRatioProblem, type PaperScale } from "./paper.ts";
import type { DrawingRead } from "./read/model.ts";
import { UNITS } from "./read/picture.ts";
import { LEADER_SIDES } from "./rules.ts";
import type { Standard } from "./standard/document.ts";

/** What a callout names and how its note is drawn: every length but `reachInches` is in drawing units. */
interface CalloutFields {
  /** What names it in the result, unique among the callouts. */
  readonly id: string;
  /** The note: one line, or a list of lines from the top. */
  readonly text: string | readonly string[];
  /** A leader style, named as `d.leader` takes it: the file's, the edit's, or a standard's id. */
  readonly style: string;
  /** The note's text style, height and the width it wraps at, in place of its style's. */
  readonly textStyle?: string;
  readonly textHeight?: number;
  readonly width?: number;
  /** The leader's arrowhead, landing and gap, in place of its style's. */
  readonly arrowSize?: number;
  readonly landing?: number;
  readonly gap?: number;
  /** The side of its landing the note is on, preferred over the other: tried first at a cost. */
  readonly side?: LeaderSide;
  /**
   * The longest leader, on paper in inches: from its tip along it, through a bend, to the far end
   * of its landing. From 1/16 to 12; 3 by default, the usual guide for how far a note stands from
   * what it names. Raise it only for a callout that came back `no-room`, never for the whole call.
   */
  readonly reachInches?: number;
  /** The most lines a note of one line may be broken into between words, from 1, the default, to 4. */
  readonly maxLines?: number;
  /** Under a standard, in model space, the view the leader is read in, as `d.leader` takes it. */
  readonly view?: View;
  /** Under a standard, a text role for the note in place of its style's, as `d.leader` takes it. */
  readonly role?: string;
}

/** A note to place, and what its leader's tip touches: a point, `to`, or a path, `along`. */
export type Callout = CalloutFields &
  (
    | {
        /** The point the leader's tip touches. */
        readonly to: Point;
        readonly along?: never;
      }
    | {
        /**
         * A path the tip may touch anywhere along, such as a pipe, a wall or a property line, by
         * its points. The middle is tried first.
         */
        readonly along: readonly Point[];
        readonly to?: never;
      }
  );

export interface PlaceCalloutsOptions {
  /** How many times larger model space is than its plot, as the edit's `ratio`: 240 for 1" = 20'. */
  readonly ratio: number;
  /** The units of a file whose `$INSUNITS` states none, as the edit's `units`. */
  readonly units?: Units;
  /**
   * What the edit draws in model space so far, as `d.build()` gives it: the notes keep clear of it,
   * read as the file will hold it, and a leader or text style it defines may be named.
   */
  readonly drawing?: Drawing;
  /** The standard the edit draws to, whose leader style ids a callout may name. */
  readonly standard?: Standard;
  /** As `inspectReadText` takes them. */
  readonly xrefs?: ReadTextOptions["xrefs"];
  readonly drawNoPlot?: boolean;
  readonly pageSizes?: ReadTextOptions["pageSizes"];
}

/** `drawCallouts`'s options: the edit's `ratio` stands where none is given. */
export interface DrawCalloutsOptions extends Omit<
  PlaceCalloutsOptions,
  "ratio" | "units" | "drawing" | "standard"
> {
  readonly ratio?: number;
}

/** Where a callout's note and leader go, ready for `d.leader(text, leader)`. */
export interface CalloutPlaced<C extends Callout = Callout> {
  readonly id: string;
  readonly placed: true;
  readonly text: readonly string[];
  readonly leader: PlacedLeader<C>;
  /** The leader's length on paper in inches: tip, bend, `at`, and on to its landing's far end. */
  readonly lengthInches: number;
}

/**
 * Why a callout found no place: its own fields `d.leader` would refuse, its tip on a text, no
 * clear place within its reach, the search's limit of work, or a warning the checks still gave.
 */
export type CalloutUnplacedCode = "bad-input" | "tip-on-text" | "no-room" | "work-limit" | "warned";

/** A callout that found no clear place, and why. */
export interface CalloutUnplaced {
  readonly id: string;
  readonly placed: false;
  readonly code: CalloutUnplacedCode;
  readonly reason: string;
}

export type CalloutPlacement<C extends Callout = Callout> = CalloutPlaced<C> | CalloutUnplaced;

/** The fields of a callout `d.leader` takes as they are. */
type LeaderField =
  | "style"
  | "textStyle"
  | "textHeight"
  | "width"
  | "arrowSize"
  | "landing"
  | "gap"
  | "view"
  | "role";

/**
 * A placed callout's options for `d.leader`: the callout's own style, sizes, view and role, so
 * they suit the builder its callout suits, under a standard or none; and where it goes.
 */
export type PlacedLeader<C extends Callout = Callout> = (C extends unknown
  ? Pick<C, Extract<keyof C, LeaderField>>
  : never) & {
  readonly at: Point;
  /** The tip, or the tip and the one bend on the way to `at`. */
  readonly to: Point | readonly (readonly Point[])[];
  readonly side: LeaderSide;
  /** A short landing, or 0 for none, where the callout's style's had no room and it gave none. */
  readonly landing?: number;
};

/** What a note keeps clear past the checks' own gap, as a share of it: room for the file's rounding. */
const MARGIN = 1 / 4;

/** That gap, 1/32 in with the margin, in words. */
const GAP_WORDS = "5/128 in (1/32 in and a margin)";

/**
 * The default longest leader, on paper in inches: the usual guide for how far a note may stand from
 * what it names. Then the least and most one may be given.
 */
const REACH = 3;

const LEAST_REACH = 1 / 16;

const MOST_REACH = 12;

/** How far from its tip, on paper in inches, a straight leader's landing is tried at every spot. */
const FINE = 3 / 2;

/** A short landing, on paper in inches, tried where the style's has no room, and what it and none cost. */
const SHORT_LANDING = 1 / 16;

const SHORT_COST = 1 / 8;

const NO_LANDING_COST = 1 / 4;

/** What a tip at the far end of a path costs, on paper in inches, against one at its middle. */
const TIP_COST = 1 / 2;

/** The most points a path may hold. */
const MOST_ALONG = 1000;

/** The shortest leg to a landing, on paper in inches, or half what the reach leaves where less. */
const NEAREST = 1 / 4;

/** The spacing of the places a landing may start at, on paper in inches. */
const STEP = 1 / 8;

/** How many steps from the origin a point may lie, which keeps each step exact. */
const MOST_STEPS = 2 ** 31;

/** A shaft this near level, in degrees, would read as part of its landing, and is not tried. */
const LEVEL = 10;

/** A bend turns by this much at least, in degrees. */
const TURN = 30;

/** What a bend, the side not preferred and each line a note is broken into cost, on paper in inches. */
const BEND = 1 / 4;

const OTHER_SIDE = 1 / 2;

const BROKEN = 1 / 4;

/** The most points tried along a path. */
const ALONG = 15;

/** The directions and lengths, on paper in inches, of a bent leader's first leg. */
const BEND_TURNS = 12;

const LEGS = [1 / 4, 3 / 4, 3 / 2];

/** How many tips of a path a bent leader is tried from. */
const BENT_TIPS = 2;

/** The width of the bands of score the straight candidates are sorted in, on paper in inches. */
const BAND = 1 / 2;

/** How many of a callout's cheapest candidates say how crowded it is, which sets the order. */
const SAMPLE = 128;

/** How many times a callout that found no place goes first and the rest are placed again. */
const ROUNDS = 4;

/** How many placed callouts, the nearest, one with no place tries to swap with. */
const EVICT = 6;

/** The most callouts one call places. */
export const MOST_CALLOUTS = 1000;

/**
 * The most work one call does, in what it holds against what: each box the grids give, each place
 * of the lattice, each text, stroke, piece of a leader, callout laid or candidate looked at, and
 * each candidate sorted. Past it, the callouts not yet placed say so.
 */
const MAX_WORK = 8_000_000;

/** The layer the search measures and checks leaders on: one of its own, which plots. */
const MEASURED = "TSDRAFT-CALLOUT-MEASURE";

/** A note and its landing, worked out once for a layout of its lines and a side, from `at` at the origin. */
interface Template {
  readonly lines: readonly string[];
  readonly side: LeaderSide;
  /** What the note's layout and side cost, in drawing units. */
  readonly cost: number;
  /** The note's box, as the checks read it. */
  readonly corners: readonly Point[];
  /** The far end of its landing, and the landing's length. */
  readonly end: Point;
  readonly landing: number;
  /** The landing it was measured with, in the style's units, where not its style's own. */
  readonly setLanding?: number;
}

/** A candidate place, scored. */
interface Candidate {
  readonly score: number;
  readonly tip: Point;
  readonly bend: Point | undefined;
  /** The spot of the lattice its landing starts at. */
  readonly spot: Spot;
  readonly at: Point;
  readonly template: Template;
  /** Its leader's length, from tip through its landing. */
  readonly length: number;
}

/** A place a landing may start at, for a template, and whether its note keeps clear of the file. */
interface Spot {
  readonly template: Template;
  readonly at: Point;
  free: boolean | undefined;
}

/** What a callout laid may block: a spot's note, a bent leader's first leg by its bend, or a candidate. */
type Blocked = Spot | Point | Candidate;

/** What one callout placed adds to what the rest keep clear of. */
interface Laid {
  /** The candidate placed. */
  readonly from: Candidate;
  readonly corners: readonly Point[];
  readonly box: Box;
  /** Its path: tip, bend, `at`, the landing's end. */
  readonly path: readonly Point[];
  /** The box around all of it, grown by the gap. */
  readonly reach: Box;
}

/** Why a callout is not placed. */
interface Failure {
  readonly code: CalloutUnplacedCode;
  readonly reason: string;
}

const LIMIT: Failure = { code: "work-limit", reason: "the search reached its limit of work" };

/** A builder of an edit's additions, or one the search makes over the file's definitions. */
type Builder = DrawingBuilder<"R2018", number, undefined, string, string>;

/**
 * Finds a clear place for each callout's note and leader in model space of a file read with
 * `geometry`, plotted at `options.ratio`: each note 1/32 in on paper clear of every text, symbol and
 * line the file draws or `options.drawing` adds, as the file will hold it, and of every leader; each
 * leader clear of every text but its own note; and no leader crossing another past 1/64 in from
 * their ends. These are the rules the render of an edit with that `ratio` warns by,
 * `inspectReadText` with a `scale`, read from the same checks, and the checks are run on what is
 * placed before it is returned, so a callout placed draws none of those warnings against the file or
 * the other callouts.
 *
 * Each callout is first made as `d.leader` makes it, by its own checks: what they refuse comes back
 * with their message, `bad-input`. Its leader is straight, or else bent once, and its note level, on
 * the side of its landing away from the tip. The search tries the places a landing may start at
 * 1/8 in apart on paper, 1/4 in past 1 1/2 in from the tip and for a bent leader, holding the note
 * there against the file once. The cheapest clear straight leader wins; a bent one is taken only
 * where no straight one is clear. Its cost is its length through its landing, with 1/4 in more for
 * a bend or each line a note is broken into, and 1/2 in for the side not preferred. A curved leader
 * style of the edit or the standard is refused; one only the file holds is not detected, and is
 * placed as if straight. The callouts are placed greedily, one at a time, each clear of those before it:
 * those of one point before those that may slide along a path, and of each, the fewest clear notes
 * near its tip first. One that finds no place goes first and all are placed again, up to four times;
 * then it tries to take the place of one of the six placed nearest it, which is placed again. The
 * result is the same for the same input, and the work is bounded: a callout past the limit says so,
 * `work-limit`, and so does one the search found no room for after it stopped at its limit.
 *
 * Throws on a read without geometry, a ratio outside the plot ratios, a file of no units with none
 * given, more than `MOST_CALLOUTS`, a `drawing` the file cannot hold, and an xref model space
 * inserts with no read given in `xrefs`. An xref attached inside another needs its read given under
 * its host's, `{ CHILD: { read, xrefs: { SUB: read } } }`, or the notes are placed against nothing
 * there. What else the edit does,
 * such as an erase or a move, is not seen: the file is held as it stands, with `options.drawing`.
 */
export function placeCallouts<const C extends Callout>(
  read: DrawingRead,
  callouts: readonly C[],
  options: PlaceCalloutsOptions,
): CalloutPlacement<C>[] {
  const units = unitsOf(read, options.units);
  const tables = fileTables(read);
  const drawn = options.drawing;

  // The builder each callout is made by, over the file's definitions and the drawing's own.
  const builder = createDrawingInFile(
    { units, standard: options.standard },
    drawn === undefined ? tables : withTables(tables, drawn),
  );

  // SAFETY: each placement's leader holds its callout's own fields, as `PlacedLeader` says.
  return place(
    read,
    callouts,
    { ...options, units },
    builder,
    tables,
    drawn,
  ) as CalloutPlacement<C>[];
}

/**
 * Places the callouts as `placeCallouts` does, in model space, clear of what `d` has drawn so far
 * too, and draws each one placed as a leader of `d` on its current layer. `ratio` defaults to the
 * edit's. Returns every placement, the ones that found no place with their reasons. Throws for a
 * builder of a layout, for no ratio or one that is not the edit's, and for a builder in other units
 * than the file's.
 */
export function drawCallouts<const C extends Callout>(
  d: Builder,
  read: DrawingRead,
  callouts: readonly C[],
  options: DrawCalloutsOptions = {},
): CalloutPlacement<C>[] {
  const space = editSpaceOf(d);

  if (space?.layout !== undefined) {
    throw new Error(
      `drawCallouts places in model space, and this builder draws on layout ${JSON.stringify(space.layout)}: call it in e.model`,
    );
  }

  const ratio = options.ratio ?? space?.ratio;

  if (ratio === undefined) {
    throw new RangeError("ratio: give the edit a ratio, or give drawCallouts one");
  }

  if (space?.ratio !== undefined && ratio !== space.ratio) {
    throw new RangeError(`ratio: ${ratio} is not the edit's, ${space.ratio}`);
  }

  const file = UNITS.get(read.header.insunits ?? 0);

  if (file !== undefined && d.units !== file) {
    throw new RangeError(`units: the builder draws in ${d.units}, and the file is in ${file}`);
  }

  const placements = place(
    read,
    callouts,
    { ...options, ratio, units: d.units },
    d,
    fileTables(read),
    d.build(),
  );

  for (const p of placements) {
    if (!p.placed) continue;
    // SAFETY: these are the options `d`'s own `#leader` took, `view` and `role` among them.
    d.leader(p.text, p.leader as never);
  }

  // SAFETY: each placement's leader holds its callout's own fields, as `PlacedLeader` says.
  return placements as CalloutPlacement<C>[];
}

/** The units of model space: the file's, or those given for a file of none. */
function unitsOf(read: DrawingRead, given: Units | undefined): Units {
  const units = UNITS.get(read.header.insunits ?? 0) ?? given;

  if (units === undefined) {
    throw new RangeError(
      "units: the file states no units tsdraft draws in, so give the edit's units",
    );
  }

  return units;
}

/** The file's definitions with those a drawing adds, for a builder that names either. */
function withTables(tables: FileTables, drawn: Drawing): FileTables {
  const merged = <T extends { readonly name: string }>(
    own: readonly T[],
    more: readonly T[] | undefined,
  ): T[] => {
    const names = new Set(own.map((t) => layerKey(t.name)));

    return [...own, ...(more ?? []).filter((t) => !names.has(layerKey(t.name)))];
  };

  return {
    ...tables,
    layers: merged(tables.layers, drawn.layers),
    linetypes: merged(tables.linetypes, drawn.linetypes),
    textStyles: merged(tables.textStyles, drawn.textStyles),
    dimensionStyles: merged(tables.dimensionStyles, drawn.dimensionStyles),
    leaderStyles: merged(tables.leaderStyles, drawn.leaderStyles),
    tableStyles: merged(tables.tableStyles, drawn.tableStyles),
    blocks: merged(tables.blocks, drawn.blocks),
  };
}

/** The search itself: each callout made by `builder`, placed over the read with `drawn` added. */
function place(
  read: DrawingRead,
  callouts: readonly Callout[],
  options: Omit<PlaceCalloutsOptions, "drawing" | "standard"> & { readonly units: Units },
  builder: Builder,
  tables: FileTables,
  drawn: Drawing | undefined,
): CalloutPlacement[] {
  if (read.model.entities === undefined) {
    throw new TypeError(
      "placeCallouts needs the file read with geometry, readDXF(bytes, { geometry: true }): without it the sheet reads as empty",
    );
  }

  const ratioProblem = isNumber(options.ratio) ? plotRatioProblem(options.ratio) : "not a number";

  if (ratioProblem !== undefined) throw new RangeError(`ratio: ${ratioProblem}`);

  if (!Array.isArray(callouts) || callouts.length > MOST_CALLOUTS) {
    throw new RangeError(`callouts: a list of at most ${MOST_CALLOUTS}`);
  }

  const scale: PaperScale = { ratio: options.ratio, units: options.units };
  const paper = (inches: number): number => fromPaper(inches, "in", scale);
  // The lattice's spacing, made finer below for a reach too short for it.
  let step = paper(STEP);

  const finest = step / 8;

  // The sheet shows an xref through each insert of one: with no read of it given, the notes would
  // be placed against nothing there.
  const xrefNames = new Set(read.xrefs.map((x) => layerKey(x.name)));
  const given = new Set(Object.keys(options.xrefs ?? {}).map(layerKey));

  const missing = [
    ...new Set(
      (read.model.entities ?? []).flatMap((e) =>
        e.kind === "insert" && xrefNames.has(layerKey(e.block)) && !given.has(layerKey(e.block))
          ? [e.block]
          : [],
      ),
    ),
  ];

  if (missing.length > 0) {
    throw new RangeError(
      `xrefs: model space shows the xref ${missing.map((m) => JSON.stringify(m)).join(", ")}, and no read of it was given: pass xrefs: { name: read }, as inspectReadText takes them`,
    );
  }

  /** An edit name no edit of the file holds, for the previews. */
  const previewName = (() => {
    const taken = new Set((read.edits ?? []).map((e) => layerKey(e.name)));
    let name = "tsdraft-callouts";

    for (let k = 1; taken.has(layerKey(name)); k++) name = `tsdraft-callouts-${k}`;

    return name;
  })();

  /**
   * The read of the file with `entities` added as an edit writes them, with what defines them, and
   * the handle each takes, as the render reads the edit; undefined where the writers refuse them.
   */
  const preview = (
    entities: readonly Entity[],
    definitions: Drawing,
  ): { readonly read: DrawingRead; readonly handles: readonly string[] } | undefined => {
    let additions: Edit["additions"];

    try {
      additions = additionsOf(
        [{ key: "", name: "", built: { ...definitions, entities: [...entities] } }],
        tables,
      );
    } catch {
      return undefined;
    }

    const edit: Edit = {
      format: EDIT_FORMAT,
      file: "callouts",
      sha256: read.sha256,
      name: previewName,
      statements: [],
      additions,
    };

    const after = editedRead(read, edit);
    const record = (after.edits ?? []).find((e) => e.name === previewName);
    const byId = new Map((record?.additions ?? []).map((a) => [a.id, a.handle]));
    const handles = entities.map((e, k) => byId.get(e.id ?? placeId(undefined, k)));

    return after === read || handles.some((h) => h === undefined)
      ? undefined
      : { read: after, handles: handles.map((h) => h!) };
  };

  const inspected = {
    ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
    ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
    ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
  };

  // What the drawing adds, read as the file will hold it, as the render reads it.
  let sheet = read;

  if (drawn !== undefined && drawn.entities.length > 0) {
    const shown = preview(drawn.entities, drawn);

    if (shown === undefined) {
      throw new RangeError(
        "drawing: what it draws is not what an edit of the file can add, so the notes cannot be held clear of it; lintEdit says why",
      );
    }

    sheet = shown.read;
  }

  const frame = readTextFrame(sheet, { scale, ...inspected });
  const results: (CalloutPlacement | undefined)[] = Array.from({ length: callouts.length });

  const unplaced = (index: number, id: string, failure: Failure) => {
    results[index] = { id, placed: false, ...failure };
  };

  const done = () => results.map((r) => r!);

  // Each callout checked, and made as `d.leader` makes it.
  interface Made {
    readonly index: number;
    readonly callout: Callout;
    readonly leader: Leader;
    readonly sides: readonly LeaderSide[];
    readonly tips: readonly { readonly at: Point; readonly cost: number }[];
    readonly to: boolean;
  }

  const made: Made[] = [];
  const ids = new Set<string>();
  // A view given by the edit's builder, made again in a builder the search makes.
  const views = new Map<string, View>();

  // By index, holes too.
  for (let index = 0; index < callouts.length; index++) {
    const callout = callouts[index];
    const id = isRecord(callout) && isString(callout["id"]) ? callout["id"] : "";

    if (callout === undefined || id === "" || ids.has(id)) {
      unplaced(index, id, {
        code: "bad-input",
        reason:
          id === ""
            ? "a callout is an object with a string id"
            : `its id ${JSON.stringify(id)} is another callout's`,
      });

      continue;
    }

    ids.add(id);
    const problem = calloutProblem(callout, finest);

    if (problem !== undefined) {
      unplaced(index, id, { code: "bad-input", reason: problem });
      continue;
    }

    const tips = tipsOf(callout, step, paper(TIP_COST));
    const tip = tips[0]!.at;

    try {
      const view = callout.view === undefined ? undefined : viewIn(builder, callout.view, views);

      const given = {
        ...givenOf(callout),
        ...(view !== undefined && { view }),
        at: [tip[0] + step * 8, tip[1] + step * 8] as const,
        to: tip,
      };

      const leader = leaderAsDrawn(builder, linesOf(callout), given);

      const style = builder
        .build()
        .leaderStyles?.find((s) => layerKey(s.name) === layerKey(leader.style));

      const sides: LeaderSide[] =
        style?.direction === "vertical" ? ["above", "below"] : ["right", "left"];

      if ((leader.shaft ?? style?.shaft) === "curved") {
        unplaced(index, id, {
          code: "bad-input",
          reason: "its leader style draws curved leaders, which the search does not measure",
        });

        continue;
      }

      if (callout.side !== undefined && !sides.includes(callout.side)) {
        unplaced(index, id, {
          code: "bad-input",
          reason: `its style puts a note ${sides.join(" or ")} its landing, not ${callout.side}`,
        });

        continue;
      }

      made.push({ index, callout, leader, sides, tips, to: callout.to !== undefined });
    } catch (thrown) {
      const reason = thrown instanceof Error ? thrown.message : String(thrown);
      unplaced(index, id, { code: "bad-input", reason });
    }
  }

  // The definitions the leaders name, those finding a standard's style defined among them, and the
  // layer the search measures on, which plots.
  const built = builder.build();

  const definitions: Drawing = {
    ...built,
    layers: [...built.layers, { name: MEASURED, color: 7 }],
    entities: [],
  };

  /** What `measure` gives: each callout's templates, and whether the checks stopped or a leader curved. */
  interface Measured {
    readonly templates: Map<Made, Template[]>;
    readonly capped: boolean;
    readonly curved: ReadonlySet<Made>;
  }

  interface Ready {
    readonly index: number;
    readonly callout: Callout;
    readonly leader: Leader;
    readonly sides: readonly LeaderSide[];
    readonly tips: readonly { readonly at: Point; readonly cost: number }[];
    readonly to: boolean;
    readonly templates: readonly Template[];
    readonly reach: number;
    readonly reachInches: number;
    /** The lattice's spacing for this callout: finer for a short reach, never below `finest`. */
    readonly step: number;
  }

  /**
   * Each callout's note and landing, for each layout of its lines and each side, and for each of
   * `landings`, measured as the file will hold them: written as an edit writes them and read
   * again, one preview for all, or one each where the writers refuse one of them.
   */
  const measure = (
    of: readonly Made[],
    landingsOf: (
      m: Made,
    ) => readonly { readonly landing: number | undefined; readonly cost: number }[],
  ): Measured => {
    const leaders: Leader[] = [];

    const wanted: {
      m: Made;
      k: number;
      template: Omit<Template, "corners" | "end" | "landing">;
    }[] = [];

    for (const m of of) {
      for (const [broken, lines] of layoutsOf(m.callout).entries()) {
        for (const side of m.sides) {
          for (const { landing, cost } of landingsOf(m)) {
            const other =
              m.callout.side !== undefined && side !== m.callout.side ? paper(OTHER_SIDE) : 0;

            const tipAt: Point = [AWAY[side][0] * paper(1), AWAY[side][1] * paper(1)];
            const leader = measured(m.leader, lines, [0, 0], [tipAt], side);

            wanted.push({
              m,
              k: leaders.length,
              template: {
                lines,
                side,
                cost: cost + broken * paper(BROKEN) + other,
                ...(landing !== undefined && { setLanding: landing }),
              },
            });
            leaders.push(landing === undefined ? leader : { ...leader, landing });
          }
        }
      }
    }

    const templates = new Map<Made, Template[]>(of.map((m) => [m, []]));
    const curved = new Set<Made>();
    let capped = false;

    const read = (list: typeof wanted): boolean => {
      const shown = preview(
        list.map((w) => leaders[w.k]!),
        definitions,
      );

      if (shown === undefined) return false;
      const picture = readTextFrame(shown.read, { scale });

      const found = inspectObstacles(
        picture.drawing,
        { ...picture.given, scale },
        picture.linework,
        [0, 0, 0, 0],
      );

      capped ||= found.capped;
      const handleOf = (entity: number) => picture.handleOf(undefined, { entity });
      const at = new Map(shown.handles.map((h, k) => [h, list[k]!]));

      // A leader written curved, as its style's file record may draw it, is not measured.
      for (const e of shown.read.model.entities ?? []) {
        const w = e.handle === undefined ? undefined : at.get(e.handle);

        if (w !== undefined && e.kind === "multileader" && e.shaft === "curved") curved.add(w.m);
      }

      for (const [h, w] of at) {
        if (curved.has(w.m)) continue;
        const note = found.texts.find((t) => t.owner !== undefined && handleOf(t.entity) === h);

        const end = found.pieces
          .filter((p) => handleOf(found.shafts[p.shaft]!.entity) === h)
          .at(-1)?.to;

        if (note === undefined || end === undefined) continue;

        templates.get(w.m)!.push({
          ...w.template,
          corners: note.corners,
          end,
          landing: Math.hypot(end[0], end[1]),
        });
      }

      return true;
    };

    // One preview for all; where the writers refuse one, one for each callout.
    if (!read(wanted)) {
      for (const m of of) read(wanted.filter((w) => w.m === m));
    }

    return { templates, capped, curved };
  };

  const ready: Ready[] = [];

  /** Ready callouts of measured templates, or each one's reason. */
  const readied = (of: readonly Made[], measured: Measured): Ready[] =>
    of.flatMap((m): Ready[] => {
      const templates = measured.templates.get(m) ?? [];
      const reachInches = m.callout.reachInches ?? REACH;
      const reach = paper(reachInches);

      if (measured.capped) {
        unplaced(m.index, m.callout.id, {
          code: "work-limit",
          reason: "the text checks stopped at their limit as they measured its note",
        });

        return [];
      }

      if (measured.curved.has(m)) {
        unplaced(m.index, m.callout.id, {
          code: "bad-input",
          reason:
            "its leader is written curved, as its style draws it, which the search does not measure",
        });

        return [];
      }

      if (templates.length === 0) {
        unplaced(m.index, m.callout.id, {
          code: "bad-input",
          reason:
            "its note draws no text as an edit writes it in its style: it has no character to draw, or the writers refuse it there",
        });

        return [];
      }

      // A quarter of the shortest shaft its reach leaves, where that is finer, down to `finest`.
      let own = step;

      for (const t of templates) {
        if (reach > t.landing) own = Math.min(own, (reach - t.landing) / 4);
      }

      return [{ ...m, templates, reach, reachInches, step: Math.max(finest, own) }];
    });

  ready.push(
    ...readied(
      made,
      measure(made, () => [{ landing: undefined, cost: 0 }]),
    ),
  );

  if (ready.length === 0) return done();

  // What the sheet draws near the tips, read once by the checks, with room for a short landing's note.
  const noteMost = Math.max(...ready.flatMap((r) => r.templates.map((t) => noteReach(t))));

  const region = grown(
    boxOf(ready.flatMap((r) => r.tips.map((t) => t.at))),
    Math.max(...ready.map((r) => r.reach)) + noteMost,
  );

  const base = frame.drawing;
  const obstacles = inspectObstacles(base, { ...frame.given, scale }, frame.linework, region);

  // What the checks did not read whole, nothing is placed against.
  if (obstacles.capped) {
    for (const r of ready) {
      unplaced(r.index, r.callout.id, {
        code: "work-limit",
        reason: "the text checks stopped at their limit before they read the sheet near it",
      });
    }

    return done();
  }

  /** The shortest leg to a landing: `NEAREST`, or half what a template's landing leaves of the reach. */
  const nearest = (r: Ready, t: Template): number =>
    Math.min(paper(NEAREST), (r.reach - t.landing) / 2);

  const gap = obstacles.gap * (1 + MARGIN);
  const slack = obstacles.slack / 2;
  let work = 0;
  let stopped = false;
  /** The callout the work is done for, and what each has spent: none may take more than its share. */
  let current: Ready | undefined;
  const spent = new Map<Ready, number>();
  const share = Math.max(MAX_WORK / 8, (2 * MAX_WORK) / ready.length);

  /** Whether the work has run out, all of it or the current callout's share. */
  const halted = (): boolean =>
    stopped || (current !== undefined && (spent.get(current) ?? 0) > share);

  const spend = (cost: number): boolean => {
    work += cost;
    stopped ||= work > MAX_WORK;

    if (current !== undefined) spent.set(current, (spent.get(current) ?? 0) + cost);

    return !halted();
  };

  /** Does `work` for the callout `r`, counting what it spends as `r`'s. */
  const working = <T>(r: Ready, work: () => T): T => {
    const was = current;
    current = r;

    try {
      return work();
    } finally {
      current = was;
    }
  };

  /** Why the search stopped: its limit, or the callout's share of it. */
  const limit = (): Failure =>
    stopped
      ? LIMIT
      : { code: "work-limit", reason: "it reached its share of the search's limit of work" };

  // Cells about a quarter of the largest note each way, so a note looks at a few.
  const cell = noteMost / 4;

  const nearText = grid(
    obstacles.texts.map((t) => t.box),
    spend,
    cell,
  );

  const nearStroke = grid(
    obstacles.strokes.map((s) => s.box),
    spend,
    cell,
  );

  const nearPiece = grid(
    obstacles.pieces.map((p) => p.box),
    spend,
    cell,
  );

  /**
   * Whether a note's box keeps clear of the file's texts, linework and leaders. A level note is
   * first held by `levelApart`, and only what comes within the gap there by the checks' own
   * measure, which it equals.
   */
  const noteClearOfFile = (corners: readonly Point[]): boolean => {
    const box = grown(boxOf(corners), gap);
    const level = isLevel(corners) ? boxOf(corners) : undefined;

    const surely = (drawn: readonly Point[]) =>
      level !== undefined && levelApart(level, drawn) > gap * (1 + 1e-9);

    let clear = true;

    nearText(box, (i) => {
      const text = obstacles.texts[i]!.corners;

      if (clear && spend(1) && !surely(text) && polygonsApart(text, corners) < gap) clear = false;
    });

    if (clear) {
      nearStroke(box, (i) => {
        const stroke = obstacles.strokes[i]!;

        if (!clear || !spend(1)) return;

        if (stroke.points !== undefined && surely(stroke.points)) return;

        if (stroke.apart(corners) < gap) clear = false;
      });
    }

    if (clear) {
      nearPiece(box, (i) => {
        const p = obstacles.pieces[i]!;

        if (
          clear &&
          spend(1) &&
          !surely([p.from, p.to]) &&
          segmentApart(corners, p.from, p.to) < gap
        ) {
          clear = false;
        }
      });
    }

    return clear && !halted();
  };

  /**
   * Whether one straight piece of a leader keeps clear of the file's texts and crosses none of its
   * leaders away from the ends: `ends` are its own leader's tip and landing's end.
   */
  const pieceClearOfFile = (a: Point, b: Point, ends: readonly Point[]): boolean => {
    if (a[0] === b[0] && a[1] === b[1]) return true;
    let clear = true;

    nearText(grown(boxOf([a, b]), gap), (i) => {
      if (clear && spend(1) && segmentApart(obstacles.texts[i]!.corners, a, b) < gap) clear = false;
    });

    if (clear) {
      nearPiece(grown(boxOf([a, b]), 1e-6), (i) => {
        const p = obstacles.pieces[i]!;

        if (!clear || !spend(1)) return;
        const shaft = obstacles.shafts[p.shaft]!;

        if (crosses(a, b, p.from, p.to, [...ends, shaft.tip, shaft.end], slack)) clear = false;
      });
    }

    return clear && !halted();
  };

  /** The first callout laid that a note comes near, or undefined when it keeps clear of all. */
  const noteClearOfLaid = (corners: readonly Point[], laid: readonly Laid[]): Laid | undefined => {
    const box = grown(boxOf(corners), gap);

    for (const other of laid) {
      if (!spend(1)) return other;

      if (!meets(box, other.reach)) continue;

      if (!spend(other.path.length)) return other;

      if (meets(box, other.box) && polygonsApart(other.corners, corners) < gap) return other;

      for (let i = 1; i < other.path.length; i++) {
        const [c, d] = [other.path[i - 1]!, other.path[i]!];

        if (meets(box, boxOf([c, d])) && segmentApart(corners, c, d) < gap) return other;
      }
    }

    return undefined;
  };

  /**
   * The first callout laid whose note a piece of a leader comes near or whose leader it crosses,
   * or undefined when it keeps clear of all.
   */
  const pieceClearOfLaid = (
    a: Point,
    b: Point,
    ends: readonly Point[],
    laid: readonly Laid[],
  ): Laid | undefined => {
    if (a[0] === b[0] && a[1] === b[1]) return undefined;
    const own = boxOf([a, b]);

    for (const other of laid) {
      if (!spend(1)) return other;

      if (!meets(own, other.reach)) continue;

      if (!spend(other.path.length)) return other;

      if (meets(own, other.box) && segmentApart(other.corners, a, b) < gap) return other;
      const theirs = [...ends, other.path[0]!, other.path.at(-1)!];

      for (let i = 1; i < other.path.length; i++) {
        if (crosses(a, b, other.path[i - 1]!, other.path[i]!, theirs, slack)) return other;
      }
    }

    return undefined;
  };

  /** Whether a tip keeps clear of the file's texts. */
  const tipClearOfFile = (tip: Point): boolean => {
    let clear = true;

    nearText(grown([tip[0], tip[1], tip[0], tip[1]], gap), (i) => {
      if (clear && spend(1) && pointApart(tip, obstacles.texts[i]!.corners) < gap) clear = false;
    });

    return clear && !halted();
  };

  /** A template's note and landing placed at `at`. */
  const placedAt = (t: Template, at: Point) => ({
    corners: t.corners.map((p): Point => [p[0] + at[0], p[1] + at[1]]),
    end: [t.end[0] + at[0], t.end[1] + at[1]] as const,
  });

  /**
   * For each callout, the places on the lattice, `STEP` apart, its landing may start at for each
   * template, by column and row, made when first asked, each with whether its note and landing keep
   * clear of the file, held once it is first asked. Only the places asked for are held.
   */
  const latticeOf = new Map<Ready, Map<number, Map<number, Spot[]>>>();

  /**
   * Each spot of a callout's lattice within `radius` of `center`, for each template, and from
   * `inner` on: every one, or with `stride` 2 every other one each way. Each place looked at is
   * paid for, and the walk ends when the work runs out.
   */
  const spotsNear = (
    r: Ready,
    center: Point,
    radius: number,
    each: (spot: Spot) => void,
    stride = 1,
    inner = 0,
  ): void => {
    let columns = latticeOf.get(r);

    if (columns === undefined) {
      columns = new Map();
      latticeOf.set(r, columns);
    }

    const [cx, cy] = center;

    const step = r.step;

    for (let i = Math.ceil((cx - radius) / step); i * step <= cx + radius; i++) {
      if (!spend(1)) return;

      if (i % stride !== 0) continue;
      const dx = i * step - cx;
      const h = Math.sqrt(Math.max(0, radius * radius - dx * dx));
      // The rows strictly inside `inner`, which are passed over.
      const k = inner > Math.abs(dx) ? Math.sqrt(inner * inner - dx * dx) : -1;
      const [skipFrom, skipTo] = [Math.floor((cy - k) / step) + 1, Math.ceil((cy + k) / step) - 1];
      let rows = columns.get(i);

      for (let j = Math.ceil((cy - h) / step); j * step <= cy + h; j++) {
        if (k > 0 && j >= skipFrom && j <= skipTo) j = skipTo + 1;

        if (j * step > cy + h || j % stride !== 0) continue;

        // Each spot a place holds is paid for, one for each template.
        if (!spend(r.templates.length)) return;

        if (rows === undefined) {
          rows = new Map();
          columns.set(i, rows);
        }

        let spots = rows.get(j);

        if (spots === undefined) {
          const at: Point = [i * step, j * step];
          spots = r.templates.map((template) => ({ template, at, free: undefined }));
          rows.set(j, spots);
        }

        for (const spot of spots) each(spot);
      }
    }
  };

  /** Whether a spot's note and landing keep clear of the file. */
  const isFree = (spot: Spot): boolean => {
    if (spot.free === undefined) {
      const { corners, end } = placedAt(spot.template, spot.at);
      const free = noteClearOfFile(corners) && pieceClearOfFile(spot.at, end, [end]);

      // What the work stopped short of is not known, and not held.
      if (halted()) return false;
      spot.free = free;
    }

    return spot.free;
  };

  /** Whether a leg from `from` to `at` may lead to a note on a template's side. */
  const leads = (from: Point, at: Point, t: Template, before: Point | undefined): boolean => {
    const dx = at[0] - from[0];
    const dy = at[1] - from[1];
    const d = Math.hypot(dx, dy);

    if (!(d > 0)) return false;
    // The leg comes from the side away from the note, and is not level with its landing.
    const along = Math.sign(t.end[0]);
    const up = Math.sign(t.end[1]);

    if (along !== 0 && !(dx * along > 0)) return false;

    if (up !== 0 && !(dy * up > 0)) return false;
    const level = along !== 0 ? Math.abs(dy) / d : Math.abs(dx) / d;

    if (level < Math.sin((LEVEL * Math.PI) / 180)) return false;

    if (before === undefined) return true;
    const bx = from[0] - before[0];
    const by = from[1] - before[1];
    const l = Math.hypot(bx, by);

    return !(l > 0 && (bx * dx + by * dy) / (l * d) > Math.cos((TURN * Math.PI) / 180));
  };

  /**
   * The straight candidates of a callout from its tips clear of the file whose score is in a band,
   * `BAND` wide on paper, cheapest first.
   */
  const straightOf = (
    r: Ready,
    tips: readonly { at: Point; cost: number }[],
    band: number,
  ): Candidate[] => {
    const found: Candidate[] = [];
    const [low, high] = [band * paper(BAND), (band + 1) * paper(BAND)];
    const dearest = Math.max(...r.templates.map((t) => t.cost));

    for (const tip of tips) {
      const inner = low - tip.cost - dearest;
      const outer = Math.min(r.reach, high - tip.cost);

      if (halted()) return found;

      if (outer < inner) continue;

      spotsNear(
        r,
        tip.at,
        outer,
        (spot) => {
          const { template, at } = spot;
          const d = Math.hypot(at[0] - tip.at[0], at[1] - tip.at[1]);
          // The leader's whole length, through its landing, is held to its reach.
          const length = d + template.landing;
          const score = tip.cost + template.cost + length;

          if (score < low || score >= high || d < nearest(r, template) || length > r.reach) return;

          if (!leads(tip.at, at, template, undefined)) return;

          found.push({ score, tip: tip.at, bend: undefined, spot, at, template, length });
        },
        // Past `FINE` from the tip, every other spot each way.
        inner >= paper(FINE) ? 2 : 1,
        Math.max(0, inner),
      );
    }

    // Stable: the order made breaks a tie. Sorting is paid for by what it sorts.
    spend(found.length);

    return found.sort((a, b) => a.score - b.score);
  };

  /** The bent candidates of a callout from its first tips clear of the file, cheapest first. */
  const bentOf = (r: Ready, tips: readonly { at: Point; cost: number }[]): Candidate[] => {
    const found: Candidate[] = [];
    const near = new Set<Spot>();

    for (const tip of tips.slice(0, BENT_TIPS)) {
      // A bent leader's landing is tried at every other spot each way, a quarter of them.
      spotsNear(r, tip.at, r.reach, (spot) => near.add(spot), 2);
    }

    const free = [...near].filter((spot) => !halted() && isFree(spot));

    for (const tip of tips.slice(0, BENT_TIPS)) {
      for (const leg of LEGS) {
        if (paper(leg) >= r.reach) continue;

        for (let k = 0; k < BEND_TURNS && !halted(); k++) {
          const angle = (k * 2 * Math.PI) / BEND_TURNS;

          const bend: Point = [
            tip.at[0] + Math.cos(angle) * paper(leg),
            tip.at[1] + Math.sin(angle) * paper(leg),
          ];

          if (!pieceClearOfFile(tip.at, bend, [tip.at])) continue;

          for (const spot of free) {
            if (!spend(1)) return found;
            const { template, at } = spot;
            const d = Math.hypot(at[0] - bend[0], at[1] - bend[1]);
            const length = paper(leg) + d + template.landing;

            if (d < nearest(r, template) || length > r.reach) continue;

            if (!leads(bend, at, template, tip.at)) continue;

            found.push({
              score: tip.cost + template.cost + paper(BEND) + length,
              tip: tip.at,
              bend,
              spot,
              at,
              template,
              length,
            });
          }
        }
      }
    }

    spend(found.length);

    return found.sort((a, b) => a.score - b.score);
  };

  // Each callout's candidates, and whether each leg to its landing keeps clear of the file, worked
  // out once, when first asked.
  const tipsClear = new Map<Ready, { readonly at: Point; readonly cost: number }[]>();

  /** A callout's tips clear of the file's texts, found once. */
  const clearTips = (r: Ready) => {
    let found = tipsClear.get(r);

    if (found === undefined) {
      found = working(r, () => r.tips.filter((t) => tipClearOfFile(t.at)));
      tipsClear.set(r, found);
    }

    return found;
  };

  const lists = new Map<Ready, { straight: Map<number, Candidate[]>; bent?: Candidate[] }>();

  /** A callout's straight candidates of a band, worked out once. */
  const banded = (r: Ready, band: number): Candidate[] => {
    let listed = lists.get(r);

    if (listed === undefined) {
      listed = { straight: new Map() };
      lists.set(r, listed);
    }

    let found = listed.straight.get(band);

    if (found === undefined) {
      found = straightOf(r, clearTips(r), band);
      listed.straight.set(band, found);
    }

    return found;
  };

  /** How many bands a callout's straight candidates fill. */
  const bandsOf = (r: Ready): number => {
    const most =
      Math.max(...r.tips.map((t) => t.cost)) +
      Math.max(...r.templates.map((t) => t.cost)) +
      r.reach;

    return Math.ceil(most / paper(BAND)) + 1;
  };

  const legClear = new WeakMap<Candidate, boolean>();
  /**
   * What blocked a spot, a bend or a candidate, by the candidate laid that blocked it: it is
   * blocked whenever that one is laid, in any pass.
   */
  const blockedBy = new Map<Blocked, Candidate>();

  /** The cheapest clear candidate of a callout, against what is laid, and why none is. */
  const placeOne = (r: Ready, laid: readonly Laid[]): [Candidate, Laid] | Failure =>
    working(r, () => placeWithin(r, laid));

  const placeWithin = (r: Ready, laid: readonly Laid[]): [Candidate, Laid] | Failure => {
    const tips = clearTips(r).filter(
      (t) => spend(laid.length) && laid.every((o) => pointApart(t.at, o.corners) >= gap),
    );

    if (halted()) return limit();

    if (tips.length === 0) {
      return {
        code: "tip-on-text",
        reason: `${r.to ? "its tip is" : "every point tried along its path is"} within ${GAP_WORDS} on paper of a text`,
      };
    }

    const usable = new Set(tips.map((t) => t.at));
    const bands = bandsOf(r);
    const present = new Set(laid.map((l) => l.from));

    /** Whether what a callout laid blocks is blocked still: it is laid in this pass too. */
    const still = (what: Blocked): boolean => {
      const by = blockedBy.get(what);

      return by !== undefined && present.has(by);
    };

    for (let band = 0; band <= bands; band++) {
      const listed = lists.get(r);

      // The bent candidates come after every straight one.
      const list = band < bands ? banded(r, band) : (listed!.bent ??= bentOf(r, clearTips(r)));

      for (const c of list) {
        if (!spend(1)) return limit();

        if (!usable.has(c.tip) || still(c.spot) || still(c) || !isFree(c.spot)) continue;

        if (c.bend !== undefined && still(c.bend)) continue;
        const { corners, end } = placedAt(c.template, c.at);
        const path = c.bend === undefined ? [c.tip, c.at, end] : [c.tip, c.bend, c.at, end];
        const ends = [c.tip, end];
        // What blocks a note and its landing blocks its spot, a first leg its bend, and the rest
        // the candidate: whatever laid them, while they stay laid.
        const spotBy = noteClearOfLaid(corners, laid) ?? pieceClearOfLaid(c.at, end, ends, laid);

        if (spotBy !== undefined) {
          blockedBy.set(c.spot, spotBy.from);
          continue;
        }

        const bendBy =
          c.bend === undefined ? undefined : pieceClearOfLaid(c.tip, c.bend, [c.tip], laid);

        if (bendBy !== undefined) {
          blockedBy.set(c.bend!, bendBy.from);
          continue;
        }

        const legBy = pieceClearOfLaid(c.bend ?? c.tip, c.at, ends, laid);

        if (legBy !== undefined) {
          blockedBy.set(c, legBy.from);
          continue;
        }

        let own = legClear.get(c);

        if (own === undefined) {
          const from = c.bend ?? c.tip;
          own = pieceClearOfFile(from, c.at, ends);

          // A bent leader's first leg was held against the file's texts alone.
          if (own && c.bend !== undefined) own = pieceClearOfFile(c.tip, c.bend, ends);

          if (halted()) return limit();
          legClear.set(c, own);
        }

        if (own) {
          const box = grown(boxOf(corners), gap);

          const reach = grown(boxOf([...corners, ...path]), gap);

          return [c, { from: c, corners, box, path, reach }];
        }
      }
    }

    return halted()
      ? limit()
      : {
          code: "no-room",
          reason: `no clear place within ${r.reachInches} in on paper of its tip, along the leader through its landing, straight or bent once`,
        };
  };

  // The most crowded first: the fewest clear notes among its nearest places.
  const crowd = new Map(
    ready.map((r) =>
      working(r, () => {
        const spots = new Set<Spot>();

        for (let band = 0; band < bandsOf(r) && spots.size < SAMPLE && !halted(); band++) {
          for (const c of banded(r, band)) {
            if (spots.size >= SAMPLE || !spend(1)) break;
            spots.add(c.spot);
          }
        }

        return [r, [...spots].filter((spot) => !halted() && isFree(spot)).length] as const;
      }),
    ),
  );

  // A callout of one point goes before one that may slide along a path, which has more room.
  const slides = (r: Ready): number => (r.tips.length > 1 ? 1 : 0);

  let order = [...ready].sort((a, b) => slides(a) - slides(b) || crowd.get(a)! - crowd.get(b)!);
  let best: { placed: Map<Ready, [Candidate, Laid]>; failed: Map<Ready, Failure> } | undefined;

  for (let round = 0; round <= ROUNDS && !stopped; round++) {
    const laid: Laid[] = [];
    const placed = new Map<Ready, [Candidate, Laid]>();
    const failed = new Map<Ready, Failure>();

    for (const r of order) {
      const found = placeOne(r, laid);

      if (!Array.isArray(found)) failed.set(r, found);
      else {
        placed.set(r, found);
        laid.push(found[1]);
      }
    }

    if (best === undefined || failed.size < best.failed.size) best = { placed, failed };

    if (failed.size === 0) break;
    // What found no place goes first, in the order it had.
    order = [...order.filter((r) => failed.has(r)), ...order.filter((r) => !failed.has(r))];
  }

  // Then each callout still with no place tries to make room: it takes the place of one placed
  // near it, nearest first, which is then placed again, and the swap stands when both are placed.
  if (best !== undefined) {
    const { placed, failed } = best;

    const tipOf = (r: Ready): Point => r.tips[0]!.at;

    for (const f of failed.keys()) {
      if (!spend(placed.size * 8)) break;

      const near = [...placed.keys()]
        .map((p) => ({ p, d: Math.hypot(tipOf(p)[0] - tipOf(f)[0], tipOf(p)[1] - tipOf(f)[1]) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, EVICT);

      for (const { p } of near) {
        if (stopped) break;

        const without = [...placed].flatMap(([r, [, l]]) => (r === p ? [] : [l]));
        const mine = placeOne(f, without);

        if (!Array.isArray(mine)) continue;
        const theirs = placeOne(p, [...without, mine[1]]);

        if (!Array.isArray(theirs)) continue;
        // In the order placed, with the one moved after the one that took its place.
        const kept = [...placed].filter(([r]) => r !== p);
        placed.clear();

        for (const [r, found] of [...kept, [f, mine], [p, theirs]] as const) placed.set(r, found);
        failed.delete(f);
        break;
      }
    }
  }

  // Then each that found no room with its landing tries a short one, and then none, at a cost,
  // clear of all placed: unless it gave its own landing.
  if (best !== undefined && !stopped) {
    const { placed, failed } = best;

    const short = [...failed].flatMap(([r, f]) =>
      f.code === "no-room" && r.callout.landing === undefined && r.templates[0]!.landing > 0
        ? [r]
        : [],
    );

    if (short.length > 0) {
      // Each one's short landing and none, measured all at once.
      const again = measure(short, (m) => {
        const r = short.find((s) => s === m)!;

        const scaleOf =
          built.leaderStyles?.find((s) => layerKey(s.name) === layerKey(r.leader.style))?.scale ??
          1;

        // A sixteenth of an inch on paper, or half the style's landing where that is less.
        const landed = Math.min(paper(SHORT_LANDING), r.templates[0]!.landing / 2) / scaleOf;

        return [
          { landing: landed, cost: paper(SHORT_COST) },
          { landing: 0, cost: paper(NO_LANDING_COST) },
        ];
      });

      for (const r of short) {
        const [fallback] = readied([r], again);

        // Where the fallback cannot be measured, its first reason, no room, stands.
        if (fallback === undefined) {
          results[r.index] = undefined;
          continue;
        }

        const laid = [...placed.values()].map(([, l]) => l);
        const found = placeOne(fallback, laid);

        if (!Array.isArray(found)) continue;
        failed.delete(r);
        placed.set(fallback, found);
      }
    }
  }

  // Where the search stopped at its limit, what it found no room for may have had some.
  if (best !== undefined && stopped) {
    for (const [r, f] of best.failed) {
      if (f.code === "no-room") {
        best.failed.set(r, {
          code: "work-limit",
          reason: "the search reached its limit of work before it could make room for it",
        });
      }
    }
  }

  // The leaders placed, held to the checks themselves as the render holds them: written as an edit
  // writes them over what the drawing adds, and read again. A warning there, which the search's own
  // margin should leave none of, takes the callout out with the warning as its reason.
  const kept = new Map(best?.placed ?? []);
  const failed = new Map(best?.failed ?? []);
  const readyAt = [...kept.keys()];

  const leaders = [...kept].map(([r, [c]]) => {
    const shaft = c.bend === undefined ? [c.tip] : [c.tip, c.bend];
    const leader = measured(r.leader, c.template.lines, c.at, shaft, c.template.side);

    return c.template.setLanding === undefined
      ? leader
      : { ...leader, landing: c.template.setLanding };
  });

  const drawnEntities = drawn?.entities ?? [];

  const shown =
    leaders.length === 0 ? undefined : preview([...drawnEntities, ...leaders], definitions);

  if (leaders.length > 0 && shown === undefined) {
    for (const r of readyAt) {
      kept.delete(r);
      failed.set(r, {
        code: "bad-input",
        reason: "an edit cannot write the leaders placed in their styles; lintEdit says why",
      });
    }
  }

  if (shown !== undefined) {
    const handles = shown.handles.slice(drawnEntities.length);
    const of = new Map(handles.map((h, k) => [h, readyAt[k]!]));

    const warnings = inspectReadText(shown.read, {
      handles: new Set(handles),
      drawn: new Set(handles),
      scale,
      ...inspected,
    });

    for (const w of warnings) {
      if (w.rule === "text-check-capped") {
        for (const r of readyAt) {
          if (kept.delete(r)) failed.set(r, { code: "work-limit", reason: w.message });
        }
      }

      for (const handle of [w.handle, w.otherHandle]) {
        const r = handle === undefined ? undefined : of.get(handle);

        if (r !== undefined && kept.delete(r)) {
          failed.set(r, { code: "warned", reason: `placed, but ${w.message}` });
        }
      }
    }
  }

  // A fallback stands for the callout it was made from.
  for (const [r, placed] of kept) {
    const { callout } = r;
    const [c] = placed;

    results[r.index] = {
      id: callout.id,
      placed: true,
      text: c.template.lines,
      leader: {
        ...givenOf(callout),
        ...(c.template.setLanding !== undefined && { landing: c.template.setLanding }),
        at: c.at,
        to: c.bend === undefined ? c.tip : [[c.tip, c.bend]],
        side: c.template.side,
      },
      lengthInches: c.length / paper(1),
    };
  }

  for (const [r, failure] of failed) {
    if (results[r.index] === undefined) unplaced(r.index, r.callout.id, failure);
  }

  for (const r of ready) if (results[r.index] === undefined) unplaced(r.index, r.callout.id, LIMIT);

  return done();
}

/** A callout's lines, as given. */
function linesOf(c: Callout): readonly string[] {
  return isString(c.text) ? [c.text] : [...c.text];
}

/** What a callout gives `d.leader` of its own: its style and its sizes. */
function givenOf(c: Callout) {
  return {
    style: c.style,
    ...(c.textStyle !== undefined && { textStyle: c.textStyle }),
    ...(c.textHeight !== undefined && { textHeight: c.textHeight }),
    ...(c.width !== undefined && { width: c.width }),
    ...(c.arrowSize !== undefined && { arrowSize: c.arrowSize }),
    ...(c.landing !== undefined && { landing: c.landing }),
    ...(c.gap !== undefined && { gap: c.gap }),
    ...(c.role !== undefined && { role: c.role }),
    ...(c.view !== undefined && { view: c.view }),
  };
}

/**
 * The layouts a callout's note may take: its lines as given, then, for a note of one line that
 * `maxLines` lets break, broken between words into two lines and on up to `maxLines`, each line
 * about as long as the rest.
 */
function layoutsOf(c: Callout): (readonly string[])[] {
  const given = linesOf(c);
  const most = c.maxLines ?? 1;

  if (given.length !== 1 || most < 2) return [given];
  const words = given[0]!.split(" ").filter((w) => w !== "");
  const out: (readonly string[])[] = [given];

  for (let count = 2; count <= Math.min(most, words.length); count++) {
    const per = given[0]!.length / count;
    const lines: string[] = [];
    let line = "";

    for (const w of words) {
      if (line !== "" && line.length + 1 + w.length / 2 > per && lines.length < count - 1) {
        lines.push(line);
        line = w;
      } else line = line === "" ? w : `${line} ${w}`;
    }

    lines.push(line);

    if (lines.length === count) out.push(lines);
  }

  return out;
}

/**
 * What is wrong with the shape of a callout's own fields, or undefined; `d.leader`'s own checks
 * judge the rest. A point lies within `MOST_STEPS` steps of the origin, so each step is exact.
 */
function calloutProblem(c: Callout, step: number): string | undefined {
  const text: unknown = c.text;

  if (!isString(text) && !everyString(text)) {
    return "its text is a line, or a list of lines, each a string";
  }

  const to: unknown = c.to;
  const along: unknown = c.along;

  if ((to === undefined) === (along === undefined)) return "it gives `to` or `along`, one of them";

  const points = to === undefined ? along : [to];

  if (!Array.isArray(points) || points.length === 0 || points.length > MOST_ALONG) {
    return `\`along\` is a list of 1 to ${MOST_ALONG} points`;
  }

  for (let i = 0; i < points.length; i++) {
    const p: unknown = points[i];

    if (!isFinitePoint(p))
      return "`to` is a point, and `along` a list of points, each [x, y] of finite numbers";

    if (Math.abs(p[0]) / step >= MOST_STEPS || Math.abs(p[1]) / step >= MOST_STEPS) {
      return `a point lies more than ${MOST_STEPS} steps of 1/8 in on paper from the origin, where the search's steps are not exact`;
    }
  }

  const reach: unknown = c.reachInches;

  if (reach !== undefined && !(isNumber(reach) && reach >= LEAST_REACH && reach <= MOST_REACH)) {
    return `\`reachInches\` is a length on paper in inches, from ${LEAST_REACH} to ${MOST_REACH}`;
  }

  const lines: unknown = c.maxLines;

  if (
    lines !== undefined &&
    !(isNumber(lines) && Number.isInteger(lines) && lines >= 1 && lines <= 4)
  ) {
    return "`maxLines` is a whole number from 1 to 4";
  }

  const side: unknown = c.side;

  if (side !== undefined && !LEADER_SIDES.some((s) => s === side)) {
    return `\`side\` is one of ${LEADER_SIDES.join(", ")}`;
  }

  return undefined;
}

/** Whether a value is a list of strings with no hole. */
function everyString(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) return false;

  for (let i = 0; i < value.length; i++) if (!(i in value) || !isString(value[i])) return false;

  return true;
}

/** Whether a value is a point of two finite numbers. */
function isFinitePoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    isNumber(p[0]) &&
    isNumber(p[1]) &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1])
  );
}

/** The points a callout's tip may touch, each with its cost: the middle of a path first. */
function tipsOf(
  c: Callout,
  step: number,
  most: number,
): { readonly at: Point; readonly cost: number }[] {
  if (c.to !== undefined) return [{ at: [c.to[0], c.to[1]], cost: 0 }];
  const points = c.along;

  if (points.length === 1) return [{ at: [points[0]![0], points[0]![1]], cost: 0 }];
  let total = 0;

  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }

  // As many as fit 1/8 in on paper apart, up to `ALONG`, off the ends by half a step.
  const count = Math.max(1, Math.min(ALONG, Math.floor(total / step)));
  const tips: { at: Point; cost: number }[] = [];

  for (let k = 0; k < count; k++) {
    const t = (k + 0.5) / count;
    let left = t * total;

    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);

      if (left <= l || i === points.length - 1) {
        const s = l > 0 ? Math.min(1, left / l) : 0;
        // A tip away from the middle costs a quarter of its distance from it, up to `most`.
        const cost = Math.abs(t - 0.5) * 2 * Math.min(total / 8, most);
        tips.push({ at: [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s], cost });
        break;
      }

      left -= l;
    }
  }

  return tips.sort((a, b) => a.cost - b.cost);
}

/**
 * A callout's leader as `d.leader` made it, with other lines, at another place, on a side, and on
 * the layer the search measures on, which plots.
 */
function measured(
  made: Leader,
  lines: readonly string[],
  at: Point,
  shaft: readonly Point[],
  side: LeaderSide,
): Leader {
  return { ...made, layer: MEASURED, text: [...lines], at, shafts: [shaft], side };
}

/** Which way from `at` a template's tip lies, for each side of the note: away from it. */
const AWAY: Readonly<Record<LeaderSide, Point>> = {
  right: [-1, -1],
  left: [1, -1],
  above: [1, -1],
  below: [1, 1],
};

/** How far a note reaches from `at`, at most. */
function noteReach(t: Template): number {
  return Math.max(...[...t.corners, t.end].map((p) => Math.hypot(p[0], p[1])));
}

/**
 * Whether two pieces of leaders meet as the checks call a crossing: anywhere but within `slack` of
 * one of `ends`, or along one line for any length.
 */
function crosses(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  ends: readonly Point[],
  slack: number,
): boolean {
  const found = meetingOrAlong(a, b, c, d);

  if (found === undefined) return false;

  if (found.along !== undefined && found.along > 0) return true;
  const [x, y] = found.at;

  return !ends.some((e) => Math.hypot(e[0] - x, e[1] - y) <= slack);
}

/** Whether a box's four corners are a level rectangle, as a level note's are. */
function isLevel(c: readonly Point[]): boolean {
  return (
    c.length === 4 &&
    c[0]![1] === c[1]![1] &&
    c[1]![0] === c[2]![0] &&
    c[2]![1] === c[3]![1] &&
    c[3]![0] === c[0]![0]
  );
}

/**
 * The distance between a level rectangle, by its box, and a segment or a convex polygon by its
 * points: 0 where they meet, else the least from a point of one to the other, which is where two
 * convex shapes apart come nearest.
 */
function levelApart(box: Box, drawn: readonly Point[]): number {
  const [x0, y0, x1, y1] = box;

  const toBox = (p: Point) =>
    Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1));

  let least = Infinity;
  const sides = drawn.length > 2 ? drawn.length : 1;

  for (const p of drawn) least = Math.min(least, toBox(p));

  if (least === 0) return 0;

  for (let i = 0; i < sides; i++) {
    const a = drawn[i]!;
    const b = drawn[(i + 1) % drawn.length]!;

    if (clipped(box, a, b)) return 0;

    for (const c of [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const) {
      least = Math.min(least, toSegment(c, a, b));
    }
  }

  // A polygon around the whole box.
  if (drawn.length > 2 && around(drawn, [x0, y0])) return 0;

  return least;
}

/** Whether the segment from `a` to `b` passes through a level box. */
function clipped(box: Box, a: Point, b: Point): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];

  for (const [p, q] of [
    [-dx, a[0] - box[0]],
    [dx, box[2] - a[0]],
    [-dy, a[1] - box[1]],
    [dy, box[3] - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }

    const r = q / p;

    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);

    if (t0 > t1) return false;
  }

  return true;
}

/** The distance from a point to the segment from `a` to `b`. */
function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const square = dx * dx + dy * dy;

  const t =
    square > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / square)) : 0;

  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

/** Whether a point is inside a convex polygon. */
function around(polygon: readonly Point[], p: Point): boolean {
  let sign = 0;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const s = Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));

    if (s !== 0 && sign !== 0 && s !== sign) return false;

    if (s !== 0) sign = s;
  }

  return true;
}

/**
 * The view a callout names, in the builder the search makes the leader in: the edit's builder
 * declared it, and another builder declares it again by its id and scale.
 */
function viewIn(builder: Builder, view: View, made: Map<string, View>): View {
  const known = made.get(view.id);

  if (known !== undefined) return known;
  let own: View;

  try {
    // SAFETY: a builder of an edit takes a standard's scale ids at run time, as `d.view` does.
    own = builder.view(view.id, { scale: view.scale as never });
  } catch {
    // The builder declared it: the edit's own.
    own = view;
  }

  made.set(view.id, own);

  return own;
}
