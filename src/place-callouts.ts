// Clear places for the callouts an edit adds over a firm's sheet: each note and leader held
// against what the file draws, and against each other, by the rules `inspectReadText` warns by
// under a plot scale, read from the same checks.
import {
  createDrawingInFile,
  drawNoteAsParagraph,
  leaderAsDrawn,
  type Block,
  type Drawing,
  type DrawingBuilder,
  type Entity,
  type Leader,
  type LeaderSide,
  type Paragraph,
  type Point,
  type TableCell,
  type TableCellStyle,
  type TableStyle,
  type Units,
  type View,
} from "./drawing.ts";
import { isDimension } from "./dimensions.ts";
import { changedLayer } from "./edit/changed.ts";
import { fileTables, type FileTables } from "./edit/file-tables.ts";
import { additionsOf, EDIT_FORMAT, type Edit } from "./edit/model.ts";
import { editedRead } from "./edit/edited.ts";
import { placeId } from "./edit/replaced.ts";
import { editSpaceOf } from "./edit/spaces.ts";
import { STANDARD_FONT, STANDARD_TEXT_STYLE } from "./fonts.ts";
import { written } from "./format.ts";
import { isBoolean, isNumber, isObjectOrArray, isRecord, isString } from "./guards.ts";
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
import { inspectReadTextWith, readTextFrame, type ReadTextOptions } from "./inspect-read-text.ts";
import { layerAuditKey, layerKey } from "./layers.ts";
import { fromPaper, plotRatioProblem, type PaperScale } from "./paper.ts";
import type { DrawingRead, ReadMultileader } from "./read/model.ts";
import { drawnName, UNITS, type XrefReads } from "./read/picture.ts";
import { LEADER_SIDES, XREF_DEPTH } from "./rules.ts";
import type { Standard } from "./standard/document.ts";

/** What a callout names and how its note is drawn: every length but `reachInches` is in drawing units. */
interface CalloutFields {
  readonly kind?: never;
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
        /**
         * How far from `to` the tip may land, in drawing units, as a drafter nudges a tip off a
         * text: `to` is tried first, then points around it at a cost. From 0, the default, to 1 in
         * on paper.
         */
        readonly within?: number;
        readonly along?: never;
      }
    | {
        /**
         * A path the tip may touch anywhere along, such as a pipe, a wall or a property line, by
         * its points. The middle is tried first.
         */
        readonly along: readonly Point[];
        readonly to?: never;
        readonly within?: never;
      }
  );

/** A label's own fields: every length is in drawing units. */
interface LabelFields {
  readonly kind: "label";
  /** What names it in the result, unique among the callouts and labels. */
  readonly id: string;
  /** Its lines, from the top. */
  readonly text: string | readonly string[];
  readonly textHeight: number;
  /** A text style of the file or the drawing, where not `Standard`. */
  readonly textStyle?: string;
  /** How far from `near` its box, or from `along` the middle of its box, may lie: up to 2 in on paper. */
  readonly within: number;
  /** The layer `drawCallouts` draws it on, where not the current one. */
  readonly layer?: string;
  /**
   * The most lines a label of one line may be broken into between words, from 1, the default, to
   * 4: each line more costs 1/4 in on paper.
   */
  readonly maxLines?: number;
}

/**
 * A text placed with no leader, as a run's label or a station: near a point, its box within
 * `within` of it, or along a path, the middle of its box within `within` of it. It keeps the
 * clearances a note keeps, and the leaders of the call keep clear of it.
 */
export type Label = LabelFields &
  (
    | {
        readonly near: Point;
        /** Degrees counterclockwise; 0 by default. */
        readonly rotation?: number;
        readonly along?: never;
        readonly turn?: never;
        readonly nearest?: never;
        readonly onPath?: never;
      }
    | {
        /** The path, by its points. */
        readonly along: readonly Point[];
        /**
         * `"along"` turns it along the piece of the path nearest its middle, never upside down;
         * `"level"` keeps it level; `"either"`, the default, tries both.
         */
        readonly turn?: "level" | "along" | "either";
        /** Its middle nearer its own path than any other label's `along` in the call. */
        readonly nearest?: boolean;
        /**
         * It may sit on its own path, as a run's label on its pipe: the lines along the path may
         * come nearer than 1/32 in, and pass into its box by 1/128 in on paper in all. Other lines
         * may not.
         */
        readonly onPath?: boolean;
        readonly near?: never;
        readonly rotation?: never;
      }
  );

/** What one call places: callouts on leaders, and labels with none. */
export type Placeable = Callout | Label;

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
  /**
   * Layers of `drawing` whose lines and open polylines are leaders, as `inspectText` reads them:
   * a new leader crosses none of them, and they keep clear of texts but their note's.
   */
  readonly leaderLayers?: readonly string[];
  /**
   * Whether a callout left with no room, that gave no `reachInches`, is tried again at 6 in and then
   * 8 in on paper: alone, then all placed again, keeping the result that places more. Off by
   * default, so such a callout comes back `no-room` and its reach stays the call's to choose.
   */
  readonly tryLongerReaches?: boolean;
  /** As `inspectReadText` takes them. */
  readonly xrefs?: ReadTextOptions["xrefs"];
  readonly drawNoPlot?: boolean;
  readonly pageSizes?: ReadTextOptions["pageSizes"];
}

/**
 * `drawCallouts`'s options: the edit's `ratio` stands where none is given. `as: "lines"` draws each
 * callout as a paragraph text and an open polyline, the polyline on `leaderLayer` if given, which
 * is then one of `leaderLayers` too, so a later call keeps clear of these leaders.
 */
export type DrawCalloutsOptions = Omit<
  PlaceCalloutsOptions,
  "ratio" | "units" | "drawing" | "standard"
> & {
  readonly ratio?: number;
} & (
    | { readonly as?: "multileader"; readonly leaderLayer?: never }
    | { readonly as: "lines"; readonly leaderLayer?: string }
  );

/** A placed note as a paragraph text holds it: the multileader's note, drawn on its own. */
export interface PlacedNote {
  /** Its lines, joined by `\P`. */
  readonly value: string;
  /** The point of its box `align` names, at the top. */
  readonly at: Point;
  readonly align: "left" | "center" | "right";
  readonly height: number;
  /** The width it wraps at, where it wraps. */
  readonly width?: number;
  /** Its text style, where not `Standard`. */
  readonly style?: string;
  /** A label's: `"middle"`, where `at` is the middle of its box. */
  readonly valign?: "middle";
  /** A label's turn in degrees counterclockwise, where not 0. */
  readonly rotation?: number;
  /** Its box as the checks read it, `[left, bottom, right, top]`, around it as turned. */
  readonly box: readonly [number, number, number, number];
}

/** Where a label goes: a paragraph text, its note, centred on `note.at`. */
export interface LabelPlaced {
  readonly id: string;
  readonly kind: "label";
  readonly placed: true;
  readonly text: readonly string[];
  readonly note: PlacedNote;
  /** Its box's corners as the checks read it. */
  readonly corners: readonly Point[];
}

/** Where a callout's note and leader go, ready for `d.leader(text, leader)`, or to draw by hand. */
export interface CalloutPlaced<C extends Callout = Callout> {
  readonly kind?: never;
  readonly id: string;
  readonly placed: true;
  readonly text: readonly string[];
  readonly leader: PlacedLeader<C>;
  /** The leader's length on paper in inches: tip, bend, `at`, and on to its landing's far end. */
  readonly lengthInches: number;
  /** The note as a paragraph text of its own. */
  readonly note: PlacedNote;
  /** The leader as plain lines: its tip, its bend if any, `at`, and its landing's far end if any. */
  readonly path: readonly Point[];
  /**
   * The reach it was placed at, where the search lengthened it: it gave none, and the default left
   * it, or another, no room.
   */
  readonly reachInches?: number;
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

export type CalloutPlacement<C extends Placeable = Callout> =
  | (C extends Label ? LabelPlaced : C extends Callout ? CalloutPlaced<C> : never)
  | CalloutUnplaced;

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
  /** The tip, or the tip and the bends, up to 3, on the way to `at`. */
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

/** The most a tip may move from `to`, on paper in inches. */
const MOST_WITHIN = 1;

/**
 * The rings of tips tried around `to`, as shares of `within`, and how many on each, evenly turned.
 * A moved tip costs twice its offset, more than it can shorten a leader to the same landing.
 */
const RINGS = [1 / 2, 1];

const RING_TIPS = 12;

const OFFSET_COST = 2;

/** How far, on paper in inches, the nearest point clear of the texts is looked for, and its steps. */
const CLEAR_SEARCH = 1;

const CLEAR_STEPS = 64;

const CLEAR_TURNS = 16;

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

/**
 * The longer reaches, on paper in inches, a callout that gave none is tried at with
 * `tryLongerReaches` where the default leaves it no room: alone against those placed, then all
 * placed again. Longer is not always more:
 * one greedy leader's long reach can take another's only room.
 */
const LONGER_REACHES = [6, 8];

/** The spacing, on paper in inches, of the places a label is tried at, and the most it is tried at. */
const LABEL_STEP = 1 / 32;

const MOST_LABEL_PLACES = 20_000;

/** The most a label's box may lie from its point or path, on paper in inches. */
const MOST_LABEL_WITHIN = 2;

/** What a level label along a path costs against one turned along it, on paper in inches. */
const LEVEL_COST = 1 / 8;

/**
 * The spacing, on paper in inches, of the lattice a leader is routed on where neither a straight
 * leader nor one bent once has room, the most places it spans each way from the tip, past which its
 * spacing grows, and the most bends a routed leader takes.
 */
const ROUTE_STEP = 1 / 32;

const ROUTE_CELLS = 96;

const ROUTE_BENDS = 3;

/** The eight ways a leg of a routed leader goes, a quarter turn apart by pairs, counterclockwise. */
const WAYS: readonly Point[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/** The most callouts one call places. */
export const MOST_CALLOUTS = 1000;

/** The most lines a note or a label is given as. */
const MOST_LINES = 64;

/**
 * The most work one search does, in what it holds against what: each box the grids give, each place
 * of the lattice, each text, stroke, piece of a leader, callout laid or candidate looked at, and
 * each candidate sorted. Past it, the callouts not yet placed say so. A call searches once, again
 * at each of `LONGER_REACHES` where callouts are still left with no room, and once more as it routes
 * those still left: four times at most.
 */
const MAX_WORK = 8_000_000;

/**
 * How many times the work its first round spent a search must have left to hold a round's notes
 * clear of the tips still to be placed. A held round has cost from about as much as the first to
 * three times it on crowded grids; at twice, more of them ran out of work in a held round.
 */
const HOLD_ROOM = 3;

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
  /** A routed leader's bends, from the tip, up to `ROUTE_BENDS`, in place of `bend`. */
  readonly route?: readonly Point[];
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

/** A layout of a label's lines, measured: its box about its middle, level, and what it costs. */
interface LabelLayout {
  readonly lines: readonly string[];
  readonly cost: number;
  /** Its box's corners as the checks read it, level, with the middle of its box at the origin. */
  readonly corners: readonly Point[];
  /** Where its paragraph's point lies from the middle of its box, level. */
  readonly offset: Point;
  /** How far its box reaches from its middle. */
  readonly half: number;
}

/** A label's place: the middle of its box, its turn, its box's corners and its paragraph's point. */
interface LabelCandidate {
  readonly score: number;
  readonly lines: readonly string[];
  readonly middle: Point;
  readonly rotation: number;
  readonly corners: readonly Point[];
  readonly at: Point;
}

/**
 * A path a label may sit on, the entities of the lines found along it, and whether each stroke, by
 * its index, lies along it, held once.
 */
interface OwnPath {
  readonly path: readonly Point[];
  readonly entities: Set<number>;
  readonly along: Map<number, boolean>;
}

/** What one callout or label placed adds to what the rest keep clear of. */
interface Laid {
  /** The candidate placed. */
  readonly from: Candidate | LabelCandidate;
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
 * the other callouts. Of two placed that the checks warn of together, the later in the list is
 * taken out, `warned`, and the earlier kept.
 *
 * Each callout is first made as `d.leader` makes it, by its own checks: what they refuse comes back
 * with their message, `bad-input`. Its leader is straight, or else bent once, or routed with up to
 * three bends where neither has room, and its note level, on the side of its landing away from the
 * tip. The search tries the places a landing may start at
 * 1/8 in apart on paper, 1/4 in past 1 1/2 in from the tip and for a bent leader, holding the note
 * there against the file once. The cheapest clear straight leader wins; a bent one is taken only
 * where no straight one is clear. Its cost is its length through its landing, with 1/4 in more for
 * a bend or each line a note is broken into, 1/2 in for the side not preferred, and twice the tip's
 * offset from `to` for a tip moved `within` it, on two rings of 12 at half and all of `within`. A
 * curved leader style is refused, the edit's, the standard's or the file's. The callouts are placed greedily, one at a time, each clear of those before it:
 * those of one point before those that may slide along a path, and of each, the fewest clear notes
 * near its tip first. One that finds no place goes first and all are placed again, up to four times,
 * each note then clear of the tip of each still to be placed whose tip has only one place while
 * the work left is three times what the first round took;
 * then it tries to take the place of one of the six placed nearest it, which is placed again. With
 * `tryLongerReaches`, one still with no room that gave no `reachInches` is tried alone at 6 in and
 * then 8 in; where some are still left with no room, all are placed again, each that gave no reach at
 * 6 in and then at 8 in, each time within a limit of work of its own, and the result that places
 * more, or as many at less cost, stands. A callout given its own `reachInches` keeps it. Then each
 * still with no room is routed, within a limit of work of its own, at the longest reach it may take:
 * on a lattice 1/32 in apart on paper, or wider where its reach spans more than 96 places each way,
 * its legs along eight ways and up to three bends, each bend costing 1/4 in, its landing tried every
 * 1/8 in or so, against the file and all placed, so the cheapest route clear of both is found. The
 * result is the same for the same input, and the work is bounded: a callout past the limit says so,
 * `work-limit`, and so does one the search found no room for after it stopped at its limit.
 *
 * A label, `kind: "label"`, is a text with no leader, placed before the callouts, which keep clear of
 * it: near a point, its box within `within` of it, or along a path, the middle of its box within
 * `within` of it, turned along the piece it is beside or level. It holds the clearances a note
 * holds, and keeps clear of the callouts' points. With `nearest`, its middle is nearer its own path
 * than any other the call's labels name; with `onPath`, the lines along its own path may come near
 * it, and pass into its box by 1/128 in on paper in all, and the checks' warning of that line alone
 * is let pass. Each place is tried in order of its distance from the point or path, a turned one
 * before a level one, then each line it is broken into; the labels are placed greedily, those near a
 * point first, and one that finds none goes first and all are placed again, up to four times.
 *
 * Throws on a read without geometry, a ratio outside the plot ratios, a file of no units with none
 * given, more than `MOST_CALLOUTS`, a `drawing` the file cannot hold, and an xref model space shows
 * with no read given in `xrefs`: one it inserts, itself or in a block, and one attached inside an
 * xref given, whose read goes under its host's, `{ CHILD: { read, xrefs: { SUB: read } } }`. An
 * xref's overlays are not shown inside it, so they need none. For an xref whose file cannot be
 * found, give the read of an empty drawing under its name. What else the edit does,
 * such as an erase or a move, is not seen: the file is held as it stands, with `options.drawing`.
 */
export function placeCallouts<const C extends Placeable>(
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
 * too, and draws each one placed on `d`'s current layer: as a multileader, or with `as: "lines"` as
 * its note, a paragraph text, and its path, an open polyline, on `leaderLayer` if given; each label
 * as a paragraph text centred on its box, on its `layer` if it gives one. `d` is an
 * edit's builder, or one of a new drawing drawn over `read`, which it does not include. `ratio`
 * defaults to the edit's; a new drawing gives it. Returns every placement, the ones that found no
 * place with their reasons. A layer change made after the call is not seen. Throws for a builder
 * of a layout, for no ratio or one that is not the edit's, and for a builder in other units than
 * the file's.
 */
export function drawCallouts<const C extends Placeable, Z extends Standard | undefined = undefined>(
  drawing: DrawingBuilder<"R2018", number, Z, string, string>,
  read: DrawingRead,
  callouts: readonly C[],
  options: DrawCalloutsOptions = {},
): CalloutPlacement<C>[] {
  // SAFETY: a standard's names are checked at run time, as in an edit's builder.
  const d: Builder = drawing as never;
  const as: unknown = options.as;
  const leaderLayer: unknown = options.leaderLayer;

  if (as !== undefined && as !== "multileader" && as !== "lines") {
    throw new TypeError('as: "multileader", the default, or "lines"');
  }

  if (leaderLayer !== undefined && (as !== "lines" || !isString(leaderLayer))) {
    throw new TypeError('leaderLayer: a layer name, with as: "lines"');
  }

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

  const leaderLayers = [
    ...(options.leaderLayers ?? []),
    ...(isString(leaderLayer) ? [leaderLayer] : []),
  ];

  // The edit's layer changes so far are what the render draws by, though the file's row says otherwise.
  const stated =
    space === undefined || space.layers.size === 0
      ? read
      : {
          ...read,
          layers: read.layers.map((layer) => {
            const changes = space.layers.get(layerKey(layer.name));

            if (changes === undefined) return layer;
            let out = layer;

            for (const change of changes) out = changedLayer(out, change, read);

            return out;
          }),
        };

  const placements = place(
    stated,
    callouts,
    {
      ...options,
      ratio,
      units: d.units,
      leaderLayers,
      newDrawing: space === undefined,
      asLines: as === "lines",
      callers: true,
    },
    d,
    fileTables(read),
    d.build(),
  );

  // Each layer drawn on is defined before anything is drawn, so a name the builder refuses leaves
  // no note drawn without its leader, and no callout drawn of the rest.
  const layers = placements.flatMap((p, k) => {
    if (!p.placed) return [];
    const given = callouts[k];

    if (p.kind === "label")
      return given !== undefined && isLabel(given) && given.layer !== undefined
        ? [given.layer]
        : [];

    return as === "lines" && isString(leaderLayer) ? [leaderLayer] : [];
  });

  for (const layer of new Set(layers)) {
    // SAFETY: a name is checked at run time, as `d.layer` checks every name.
    d.layer(layer as never);
  }

  for (const [k, p] of placements.entries()) {
    if (!p.placed) continue;

    if (p.kind === "label") {
      const given = callouts[k];
      drawLabel(d, p, given !== undefined && isLabel(given) ? given.layer : undefined);
      continue;
    }

    if (as === "lines") {
      drawAsLines(d, p, options.leaderLayer);
      continue;
    }

    // SAFETY: these are the options `d`'s own `#leader` took, `view` and `role` among them.
    d.leader(p.text, p.leader as never);
  }

  // SAFETY: each placement's leader holds its callout's own fields, as `PlacedLeader` says.
  return placements as CalloutPlacement<C>[];
}

/** A placed callout drawn as its note, a paragraph text, and its path, an open polyline. */
function drawAsLines(d: Builder, p: CalloutPlaced, leaderLayer: string | undefined): void {
  const { note } = p;

  drawNoteAsParagraph(d, {
    at: note.at,
    value: note.value,
    height: note.height,
    rotation: 0,
    align: note.align,
    ...(note.width !== undefined && { width: note.width }),
    ...(note.style !== undefined && { style: note.style }),
  });

  const line = () => d.polyline(p.path);

  if (leaderLayer === undefined) line();
  else d.layer(leaderLayer, line);
}

/** A placed label drawn as a paragraph text, on its layer if given. */
function drawLabel(d: Builder, p: LabelPlaced, layer: string | undefined): void {
  const { note } = p;

  const draw = () =>
    drawNoteAsParagraph(
      d,
      {
        at: note.at,
        value: note.value,
        height: note.height,
        rotation: note.rotation ?? 0,
        align: "center",
        valign: "middle",
        ...(note.style !== undefined && { style: note.style }),
      },
      true,
    );

  if (layer === undefined) draw();
  else d.layer(layer, draw);
}

/** How a note's attachment, its top center or top right, aligns it; else top left. */
const ALIGNS = new Map<number, PlacedNote["align"]>([
  [2, "center"],
  [3, "right"],
]);

/** The note of a multileader as written and read again, as a paragraph text holds it. */
function noteOf(
  e: ReadMultileader,
  corners: readonly Point[],
  styleOf: (name: string) => string,
): PlacedNote {
  const [left, bottom, right, top] = boxOf(corners);
  const style = styleOf(e.textStyle);

  return {
    value: e.text,
    at: e.textAt,
    align: ALIGNS.get(e.textAttachment) ?? "left",
    height: e.textHeight,
    ...(e.width > 0 && { width: e.width }),
    ...(layerKey(style) !== layerKey(STANDARD_TEXT_STYLE) && { style }),
    box: [left, bottom, right, top],
  };
}

/** A leader's path without a point repeated, as where it has no landing. */
function pathOf(path: readonly Point[]): Point[] {
  return path.filter((p, k) => k === 0 || p[0] !== path[k - 1]![0] || p[1] !== path[k - 1]![1]);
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

/** The most reads of xrefs `xrefsMissing` follows, as many as a picture converts. */
const XREFS_FOLLOWED = 256;

/**
 * Each xref model space shows with no read given for it, by the names of the xrefs it is shown
 * through, as the render loads them: shown by an insert of it in model space, or in a block
 * inserted there however deep, and inside each xref given, by the reads given for its own
 * attachments, `XREF_DEPTH` drawings down. An xref's overlays are not loaded inside it, so they
 * are not followed, and in model space an insert on a frozen layer, or on one that does not plot
 * unless `drawNoPlot`, draws nothing, so it is not either. Inside an xref the render judges a
 * layer by its host's state of it and layer 0 by the host insert's, so every insert there is
 * followed. A value given that is no object is no read.
 * Each read given is followed once, which also cuts a cycle, and at most `XREFS_FOLLOWED` of them.
 */
function xrefsMissing(
  read: DrawingRead,
  xrefs: XrefReads | undefined,
  drawNoPlot: boolean | undefined,
): string[][] {
  const missing: string[][] = [];
  const followed = new Set<object>();

  const queue: { read: DrawingRead; xrefs: XrefReads | undefined; path: readonly string[] }[] = [
    { read, xrefs, path: [] },
  ];

  for (let k = 0; k < queue.length; k++) {
    const { read: of, xrefs: given, path } = queue[k]!;

    // The render draws a chain of xrefs `XREF_DEPTH` drawings down and no further.
    if (path.length >= XREF_DEPTH) continue;
    const listed: unknown = of.xrefs;
    const model: unknown = of.model;
    const entities = isRecord(model) ? model["entities"] : undefined;

    if (!Array.isArray(listed) || !Array.isArray(entities)) continue;
    const names = new Map<string, string>();

    for (const x of listed) {
      if (isRecord(x) && isString(x["name"]) && (path.length === 0 || x["overlay"] !== true))
        names.set(layerKey(x["name"]), x["name"]);
    }

    if (names.size === 0) continue;
    const blocks = new Map<string, unknown>();
    const held: unknown = of.blocks;

    for (const b of Array.isArray(held) ? held : []) {
      if (isRecord(b) && isString(b["name"]) && !blocks.has(layerKey(b["name"])))
        blocks.set(layerKey(b["name"]), b["entities"]);
    }

    // The layers on which an insert draws nothing, as the render judges them: the host's alone,
    // by the name its picture holds, and the last row of a name, as `byName` takes it.
    const frozen = new Set<string>();
    const layers: unknown = path.length === 0 ? of.layers : undefined;
    const keyOf = (name: string): string => layerKey(drawnName(name));

    for (const l of Array.isArray(layers) ? layers : []) {
      if (!isRecord(l) || !isString(l["name"])) continue;

      if (l["frozen"] === true || (drawNoPlot !== true && l["plot"] === false))
        frozen.add(keyOf(l["name"]));
      else frozen.delete(keyOf(l["name"]));
    }

    // The xrefs shown, in the order first met, through each block once. An insert on layer 0 in
    // a block is on its own insert's layer, which is not frozen, or the block would not be walked.
    const shown = new Set<string>();
    const walked = new Set<string>();

    const lists: { readonly list: unknown; readonly top: boolean }[] = [
      { list: entities, top: true },
    ];

    while (lists.length > 0) {
      const { list, top } = lists.pop()!;

      if (!Array.isArray(list)) continue;

      for (const e of list) {
        if (!isRecord(e) || e["kind"] !== "insert" || !isString(e["block"])) continue;
        const layer = e["layer"];

        // Layer 0 in a block is its insert's, as the render's `layerOf` in `eachDrawn` takes it:
        // keep the two matched.
        if (isString(layer) && (top || layer !== "0") && frozen.has(keyOf(layer))) continue;
        const key = layerKey(e["block"]);

        if (names.has(key)) shown.add(key);
        else if (!walked.has(key)) {
          walked.add(key);
          lists.push({ list: blocks.get(key), top: false });
        }
      }
    }

    const byName = new Map(Object.entries(given ?? {}).map(([n, x]) => [layerKey(n), x] as const));

    for (const key of shown) {
      const name = names.get(key)!;
      const x = byName.get(key);

      // The render draws nothing for a value that is no read, such as null or an empty object.
      const wrapped =
        isObjectOrArray(x) && "read" in x && isObjectOrArray(x.read) && "format" in x.read;

      const direct = isObjectOrArray(x) && "format" in x;

      if (!isObjectOrArray(x) || (!wrapped && !direct)) {
        missing.push([...path, name]);
        continue;
      }

      if (followed.has(x) || followed.size >= XREFS_FOLLOWED) continue;
      followed.add(x);

      // SAFETY: an xref given with no `read` of its own is given as its read alone, as the
      // picture takes it; `wrapped` and `direct` have found one of the two shapes.
      const { read: below, xrefs: inside } = wrapped
        ? x
        : { read: x as DrawingRead, xrefs: undefined };

      queue.push({ read: below, xrefs: inside, path: [...path, name] });
    }
  }

  return missing;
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

/**
 * The search itself: each callout made by `builder`, placed over the read with `drawn` added. With
 * `newDrawing`, `drawn` is a drawing of its own over the file, not an edit of it, so a text style
 * both define is measured as the drawing defines it, and a label names one of the drawing's. With
 * `asLines`, the callouts are drawn as paragraphs and polylines, and checked so too.
 */
function place(
  read: DrawingRead,
  callouts: readonly Placeable[],
  options: Omit<PlaceCalloutsOptions, "drawing" | "standard"> & {
    readonly units: Units;
    readonly newDrawing?: boolean;
    readonly asLines?: boolean;
    /** Whether `builder` is the caller's own, as `drawCallouts` gives it. */
    readonly callers?: boolean;
  },
  builder: Builder,
  tables: FileTables,
  drawn: Drawing | undefined,
): CalloutPlacement<Placeable>[] {
  if (read.model.entities === undefined) {
    throw new TypeError(
      "placeCallouts needs the file read with geometry, readDXF(bytes, { geometry: true }): without it the sheet reads as empty",
    );
  }

  const leaderLayers: unknown = options.leaderLayers;

  if (leaderLayers !== undefined && !everyString(leaderLayers)) {
    throw new TypeError("leaderLayers: a list of layer names");
  }

  const tryLonger: unknown = options.tryLongerReaches;

  if (tryLonger !== undefined && !isBoolean(tryLonger)) {
    throw new TypeError("tryLongerReaches: true or false");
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

  // With no read of an xref the sheet shows, the notes would be placed against nothing there.
  const missing = xrefsMissing(read, options.xrefs, options.drawNoPlot);

  if (missing.length > 0) {
    // A name cut to its first 255 characters, so that a long one keeps the message short.
    let cut = false;

    const quoted = (name: string): string => {
      let kept = "";
      let n = 0;

      // By code points, so that no pair of surrogates is split.
      for (const c of name) {
        if (n++ === 255) {
          cut = true;

          return JSON.stringify(`${kept}…`);
        }

        kept += c;
      }

      return JSON.stringify(name);
    };

    // Each from the xref missing out to the one model space inserts, the first few alone.
    const listed = missing
      .slice(0, 3)
      .map((path) => [...path].reverse().map(quoted).join(" inside "));

    const shown =
      missing.length > 3
        ? `${listed.join(", ")}, and ${missing.length - 3} more`
        : listed.join(", ");

    const nested = missing.find((path) => path.length > 1);

    const way =
      nested === undefined
        ? "xrefs: { name: read }"
        : `the read of one inside another under its host's, xrefs: ${nested.reduceRight(
            (inner, name) =>
              inner === ""
                ? `{ ${quoted(name)}: read }`
                : `{ ${quoted(name)}: { read, xrefs: ${inner} } }`,
            "",
          )}`;

    throw new RangeError(
      `xrefs: model space shows the xref ${shown}, and no read of it was given: pass ${way}, as inspectReadText takes them. Where its file cannot be found, give under its name the read of an empty drawing, await readDXF(toDXF(createDrawing({ units: "in" }).build()), { geometry: true }), and the notes are placed as if it drew nothing${cut ? `. A name longer than 255 characters is cut here, at "…": give its read under its full name` : ""}`,
    );
  }

  /** An edit name no edit of the file holds, for the previews. */
  const previewName = (() => {
    const taken = new Set((read.edits ?? []).map((e) => layerKey(e.name)));
    let name = "tsdraft-callouts";

    for (let k = 1; taken.has(layerKey(name)); k++) name = `tsdraft-callouts-${k}`;

    return name;
  })();

  // A new drawing's styles as the previews write them, worked out once for each definitions given
  // to a preview, so a style the builder made on first use is among them.
  const restyledBy = new Map<Drawing, Restyled>();

  // The drawing's layers the file holds too, under names of their own in every preview.
  const layerAliases =
    options.newDrawing === true && drawn !== undefined
      ? layerAliasesFor(drawn, tables, read)
      : new Map<string, string>();

  /** Layers of the drawing read as leaders, under the names the previews write them. */
  const leaderLayersIn = (names: readonly string[]): readonly string[] => [
    ...names,
    ...names.flatMap((n) => {
      const alias = layerAliases.get(layerKey(n));

      return alias === undefined ? [] : [alias];
    }),
  ];

  const restyledOf = (d: Drawing): Restyled | undefined => {
    if (options.newDrawing !== true) return undefined;
    let found = restyledBy.get(d);

    if (found === undefined)
      restyledBy.set(d, (found = restyledFor(d, tables, read, layerAliases)));

    return found;
  };

  /**
   * The read of the file with `entities` added as an edit writes them, with what defines them, and
   * the handle each takes, as the render reads the edit; undefined where the writers refuse them.
   */
  const preview = (
    entities: readonly Entity[],
    definitions: Drawing,
  ): { readonly read: DrawingRead; readonly handles: readonly string[] } | undefined => {
    let additions: Edit["additions"];
    const restyled = restyledOf(definitions);

    const built: Drawing =
      restyled === undefined
        ? { ...definitions, entities: [...entities] }
        : { ...restyled.drawing, entities: entities.map(restyled.restyle) };

    try {
      additions = additionsOf([{ key: "", name: "", built }], tables);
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

  // The last row of layer 0 says whether it is frozen, as the table does. A preview writes layer
  // 0 as the current layer, so it cannot hold it frozen even when the file's current layer is another.
  let zeroFrozen = false;

  for (const layer of read.layers)
    if (layerKey(layer.name) === "0") zeroFrozen = layer.frozen === true;

  const zeroFrozenReason =
    'layer "0" is frozen in the file, and the preview cannot be written: tsdraft writes layer "0" as the current layer, which is never frozen';

  const inspected = {
    ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
    ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
    ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
  };

  // What the drawing adds, read as the file will hold it, as the render reads it, and the handles
  // of its lines that may be leaders, those on `leaderLayers`.
  let sheet = read;
  let lineLeaders: ReadonlySet<string> = new Set();
  let sheetHandles: readonly string[] = [];

  if (drawn !== undefined && drawn.entities.length > 0) {
    const shown = preview(drawn.entities, drawn);

    if (shown === undefined) {
      throw new RangeError(
        "drawing: what it draws cannot be written over the file as an edit writes it, so the notes cannot be held clear of it: lintEdit says why in an edit, and lint in a new drawing",
      );
    }

    sheet = shown.read;
    sheetHandles = shown.handles;
    lineLeaders = new Set(shown.handles);
  }

  const lines =
    leaderLayers === undefined || leaderLayers.length === 0 || lineLeaders.size === 0
      ? undefined
      : { leaderLayers: leaderLayersIn(leaderLayers), lineLeader: lineLeaders };

  const frame = readTextFrame(sheet, { scale, ...inspected });

  const results: (CalloutPlacement<Placeable> | undefined)[] = Array.from({
    length: callouts.length,
  });

  /** A label checked, by its place in the list. */
  interface LabelMade {
    readonly index: number;
    readonly label: Label;
  }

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

  // How each leader style of the file draws its shafts, under the name the builder holds it by: an
  // edit's leader in one draws as the file's record says. A name the file holds twice is its first
  // style's, as the builder takes it. A new drawing writes its own styles.
  const fileShafts = new Map<string, "straight" | "curved" | "none" | undefined>();

  if (options.newDrawing !== true) {
    for (const s of read.leaderStyles ?? []) {
      const key =
        layerKey(s.name) === "standard"
          ? layerKey(tables.aliases.get("leaderStyles:standard") ?? s.name)
          : layerKey(s.name);

      if (!fileShafts.has(key)) fileShafts.set(key, s.shaft);
    }
  }

  const made: Made[] = [];
  const labels: LabelMade[] = [];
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

    if (isLabel(callout)) {
      const problem =
        labelProblem(callout, finest, paper(MOST_LABEL_WITHIN)) ??
        (options.newDrawing === true ? styleProblem(callout.textStyle, drawn) : undefined);

      if (problem !== undefined) unplaced(index, id, { code: "bad-input", reason: problem });
      else labels.push({ index, label: callout });

      continue;
    }

    const problem = calloutProblem(callout, finest, paper(MOST_WITHIN));

    if (problem !== undefined) {
      unplaced(index, id, { code: "bad-input", reason: problem });
      continue;
    }

    const tips = tipsOf(callout, step, paper(TIP_COST));
    const tip = tips[0]!.at;

    try {
      // The caller's own builder declared its views, and refuses one it did not.
      const view =
        callout.view === undefined || options.callers === true
          ? undefined
          : viewIn(builder, callout.view, views);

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

      const shaft = leader.shaft ?? style?.shaft ?? fileShafts.get(layerKey(leader.style));

      if (shaft === "curved" || shaft === "none") {
        unplaced(index, id, {
          code: "bad-input",
          reason:
            shaft === "curved"
              ? "its leader style draws curved leaders, which the search does not measure: name a style with straight leaders, or draw this note with `d.leader`"
              : 'its leader style draws no leader lines, which the search would place as if it drew them: name a style that draws them, or place the note as a label, `kind: "label"`',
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

  /** The drawing's name of a text style read from a preview of `definitions`. */
  const styleOut = restyledOf(definitions)?.styleOut ?? ((name: string) => name);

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

      // Each leader's note, its first text, and the end of its last piece, by its handle.
      const notes = new Map<string, (typeof found.texts)[number]>();
      const ends = new Map<string, Point>();

      for (const t of found.texts) {
        const h = t.owner === undefined ? undefined : handleOf(t.entity);

        if (h !== undefined && !notes.has(h)) notes.set(h, t);
      }

      for (const p of found.pieces) {
        const h = handleOf(found.shafts[p.shaft]!.entity);

        if (h !== undefined) ends.set(h, p.to);
      }

      for (const [h, w] of at) {
        if (curved.has(w.m)) continue;
        const note = notes.get(h);
        const end = ends.get(h);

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

  /** A label measured: for each layout of its lines, its box about its middle, level. */
  interface LabelReady extends LabelMade {
    readonly layouts: readonly LabelLayout[];
    /** How far its box reaches from its middle, at most. */
    readonly half: number;
  }

  /**
   * Each label's box, measured as the file will hold it: written as an edit writes its paragraph
   * and read again, one preview for all, or one each where the writers refuse one of them.
   */
  const measureLabels = (of: readonly LabelMade[]): LabelReady[] => {
    const found = new Map<LabelMade, LabelLayout[]>();
    let capped = false;

    const read = (made: readonly LabelMade[]): boolean => {
      const list = made.flatMap((l) =>
        layoutsOf(l.label).map((lines, broken) => ({ l, lines, broken })),
      );

      const shown = preview(
        list.map(({ l, lines }) => paragraphOf(l.label, lines, [0, 0], 0, MEASURED)),
        definitions,
      );

      if (shown === undefined) return false;
      const picture = readTextFrame(shown.read, { scale });

      const texts = inspectObstacles(
        picture.drawing,
        { ...picture.given, scale },
        picture.linework,
        [0, 0, 0, 0],
      );

      capped ||= texts.capped;

      const byHandle = new Map<string, (typeof texts.texts)[number]>();

      for (const t of texts.texts) {
        const h = picture.handleOf(undefined, { entity: t.entity });

        if (h !== undefined && !byHandle.has(h)) byHandle.set(h, t);
      }

      for (const [k, h] of shown.handles.entries()) {
        const text = byHandle.get(h);

        if (text === undefined) continue;
        const [x0, y0, x1, y1] = boxOf(text.corners);
        const middle: Point = [(x0 + x1) / 2, (y0 + y1) / 2];
        const about = text.corners.map((p): Point => [p[0] - middle[0], p[1] - middle[1]]);

        const { l, lines, broken } = list[k]!;
        const layouts = found.get(l) ?? [];
        found.set(l, layouts);

        layouts.push({
          lines,
          cost: broken * paper(BROKEN),
          corners: about,
          offset: [-middle[0], -middle[1]],
          half: Math.max(...about.map((p) => Math.hypot(p[0], p[1]))),
        });
      }

      return true;
    };

    if (of.length > 0 && !read(of)) for (const l of of) read([l]);

    return of.flatMap((l) => {
      const measured = found.get(l);

      if (capped || measured === undefined) {
        unplaced(
          l.index,
          l.label.id,
          capped
            ? {
                code: "work-limit",
                reason: "the text checks stopped at their limit as they measured it",
              }
            : {
                code: "bad-input",
                reason: zeroFrozen
                  ? zeroFrozenReason
                  : "it draws no text as an edit writes it: it has no character to draw, or the writers refuse its style",
              },
        );

        return [];
      }

      return [{ ...l, layouts: measured, half: Math.max(...measured.map((m) => m.half)) }];
    });
  };

  const ready: Ready[] = [];

  /** The lattice's spacing for a reach: a quarter of the shortest shaft it leaves, down to `finest`. */
  const stepFor = (templates: readonly Template[], reach: number): number => {
    let own = step;

    for (const t of templates) {
      if (reach > t.landing) own = Math.min(own, (reach - t.landing) / 4);
    }

    return Math.max(finest, own);
  };

  /** Ready callouts of measured templates at their reach, or each one's reason. */
  const readied = (
    of: readonly Made[],
    measured: Measured,
    reachOf: (m: Made) => number = (m) => m.callout.reachInches ?? REACH,
  ): Ready[] =>
    of.flatMap((m): Ready[] => {
      const templates = measured.templates.get(m) ?? [];
      const reachInches = reachOf(m);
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
            "its leader is written curved, as its style draws it, which the search does not measure: name a style with straight leaders, or draw this note with `d.leader`",
        });

        return [];
      }

      if (templates.length === 0) {
        unplaced(m.index, m.callout.id, {
          code: "bad-input",
          reason: zeroFrozen
            ? zeroFrozenReason
            : "its note draws no text as an edit writes it in its style: it has no character to draw, or the writers refuse it there",
        });

        return [];
      }

      return [{ ...m, templates, reach, reachInches, step: stepFor(templates, reach) }];
    });

  /**
   * A callout made ready again at a longer reach, once for each: its candidates its own, its tips
   * and lattice shared.
   */
  const longerOf = new Map<Ready, Map<number, Ready>>();

  const lengthened = (r: Ready, reachInches: number): Ready => {
    let of = longerOf.get(r);

    if (of === undefined) {
      of = new Map();
      longerOf.set(r, of);
    }

    let found = of.get(reachInches);

    if (found === undefined) {
      const reach = paper(reachInches);
      found = { ...r, reach, reachInches, step: stepFor(r.templates, reach) };
      of.set(reachInches, found);
    }

    return found;
  };

  /** Whether the search may lengthen a callout's reach: the call asks, and it gave none. */
  const stretches = (r: Ready): boolean =>
    tryLonger === true && r.callout.reachInches === undefined;

  const longer = LONGER_REACHES.filter((inches) => inches > REACH);

  ready.push(
    ...readied(
      made,
      measure(made, () => [{ landing: undefined, cost: 0 }]),
    ),
  );

  const labelsReady = measureLabels(labels);

  if (ready.length === 0 && labelsReady.length === 0) return done();

  // What the sheet draws near the tips and the labels, read once by the checks, with room for a
  // short landing's note and for the longest reach the search may give.
  const noteMost = Math.max(
    0,
    ...ready.flatMap((r) => r.templates.map((t) => noteReach(t))),
    ...labelsReady.map((l) => l.half),
  );

  const region = boxOf([
    ...(ready.length === 0
      ? []
      : boxCorners(
          grown(
            boxOf(ready.flatMap((r) => r.tips.map((t) => t.at))),
            Math.max(
              ...ready.map((r) => (stretches(r) ? paper(Math.max(REACH, ...longer)) : r.reach)),
            ) + noteMost,
          ),
        )),
    ...labelsReady.flatMap((l) =>
      boxCorners(
        grown(boxOf(l.label.near ? [l.label.near] : l.label.along), l.label.within + l.half),
      ),
    ),
  ]);

  const base = frame.drawing;

  const obstacles = inspectObstacles(
    base,
    { ...frame.given, scale, ...(lines && { leaderLayers: lines.leaderLayers }) },
    frame.linework,
    region,
    lines && ((entity) => lines.lineLeader.has(frame.handleOf(undefined, { entity }) ?? "")),
  );

  // What the checks did not read whole, nothing is placed against.
  if (obstacles.capped) {
    for (const r of [
      ...ready.map((r) => ({ index: r.index, id: r.callout.id })),
      ...labelsReady.map((l) => ({ index: l.index, id: l.label.id })),
    ]) {
      unplaced(r.index, r.id, {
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
  const noteClearOfFile = (corners: readonly Point[], own?: OwnPath): boolean => {
    const box = grown(boxOf(corners), gap);
    const level = isLevel(corners) ? boxOf(corners) : undefined;

    const surely = (drawn: readonly Point[]) =>
      level !== undefined && levelApart(level, drawn) > gap * (1 + 1e-9);

    let clear = true;
    // How much of the lines along its own path runs inside the box, which `own` allows up to `slack`.
    let inside = 0;

    nearText(box, (i) => {
      const text = obstacles.texts[i]!.corners;

      if (clear && spend(1) && !surely(text) && polygonsApart(text, corners) < gap) clear = false;
    });

    if (clear) {
      nearStroke(box, (i) => {
        const stroke = obstacles.strokes[i]!;

        if (!clear || !spend(1)) return;

        if (stroke.points !== undefined && surely(stroke.points)) return;

        const two = stroke.points?.length === 2 ? stroke.points : undefined;

        if (own !== undefined && two !== undefined) {
          let onOwn = own.along.get(i);

          // Each stroke is read along the whole path once, and paid for by its length.
          if (onOwn === undefined) {
            if (!spend(own.path.length)) return;
            onOwn = alongPath(two, own.path, slack);
            own.along.set(i, onOwn);
          }

          if (onOwn) {
            own.entities.add(stroke.entity);
            inside += insideLength(corners, two[0]!, two[1]!);

            if (inside > slack) clear = false;

            return;
          }
        }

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

  // Drawn as lines, the ends of the leaders the checks read from the lines the drawing drew on
  // `leaderLayers` already, as written: a tip at one would join its leader to them, as one laid in
  // this call would. So are the bends between their pieces: a third end where two lines of one
  // meet parts it in two.
  const drawnEnds = new Set<string>();

  if (options.asLines === true) {
    for (const s of obstacles.shafts) {
      if (s.either) drawnEnds.add(writtenKey(s.tip)).add(writtenKey(s.end));
    }

    for (const p of obstacles.pieces) {
      if (obstacles.shafts[p.shaft]?.either === true) {
        drawnEnds.add(writtenKey(p.from)).add(writtenKey(p.to));
      }
    }
  }

  /**
   * Drawn as lines, whether a point is where a leader laid ends, as written: a leader with its tip
   * there would meet that one end to end, and the checks join two leaders that meet so as one.
   */
  const endsAt = (p: Point, laid: readonly Laid[]): boolean =>
    options.asLines === true &&
    (drawnEnds.has(writtenKey(p)) ||
      (spend(laid.length) &&
        laid.some((o) => {
          const first = o.path[0];
          const last = o.path.at(-1);

          return (
            (first !== undefined && sameWritten(p, first)) ||
            (last !== undefined && sameWritten(p, last))
          );
        })));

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
   * clear of the file, held once it is first asked. Only the places asked for are held. A callout
   * made ready again at a longer reach shares them, by its templates and spacing.
   */
  const latticeOf = new Map<readonly Template[], Map<number, Map<number, Map<number, Spot[]>>>>();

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
    let bySpacing = latticeOf.get(r.templates);

    if (bySpacing === undefined) {
      bySpacing = new Map();
      latticeOf.set(r.templates, bySpacing);
    }

    let columns = bySpacing.get(r.step);

    if (columns === undefined) {
      columns = new Map();
      bySpacing.set(r.step, columns);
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
  const tipsClear = new Map<Ready["tips"], { readonly at: Point; readonly cost: number }[]>();

  /** A callout's tips clear of the file's texts, found once. */
  const clearTips = (r: Ready) => {
    let found = tipsClear.get(r.tips);

    if (found === undefined) {
      found = working(r, () => r.tips.filter((t) => tipClearOfFile(t.at)));
      tipsClear.set(r.tips, found);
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
  const blockedBy = new Map<Blocked, Candidate | LabelCandidate>();

  /**
   * How far from a callout's `to` the nearest point clear of the texts and the notes laid lies, in
   * words, as far as `CLEAR_SEARCH` on paper: what `within` would reach it.
   */
  const nearestClear = (r: Ready, laid: readonly Laid[]): string => {
    const [x, y] = r.tips[0]!.at;
    const each = paper(CLEAR_SEARCH) / CLEAR_STEPS;

    for (let i = 1; i <= CLEAR_STEPS; i++) {
      for (let k = 0; k < CLEAR_TURNS; k++) {
        const angle = (k * 2 * Math.PI) / CLEAR_TURNS;
        const at: Point = [x + Math.cos(angle) * i * each, y + Math.sin(angle) * i * each];

        if (!spend(laid.length)) return "";
        const clear = tipClearOfFile(at) && laid.every((o) => pointApart(at, o.corners) >= gap);

        if (halted()) return "";

        if (clear) {
          const away = Math.ceil(i * each * 100) / 100;
          const inches = Math.ceil((i * 1000) / CLEAR_STEPS) / 1000;

          return `; the nearest point clear of them is about ${away} drawing units away, ${inches} in on paper: \`within\` that or more may place it`;
        }
      }
    }

    return `; no point within ${CLEAR_SEARCH} in on paper of it is clear of them`;
  };

  /** Why a callout found no clear place at its reach. */
  const noRoom = (r: Ready): Failure => {
    const within = r.to && (r.callout.within ?? 0) === 0 ? "`within`, " : "";

    return {
      code: "no-room",
      reason:
        stretches(r) && r.reachInches > REACH
          ? `no clear place within ${r.reachInches} in on paper of its tip, along the leader through its landing, straight, bent once or routed with up to 3 bends, at a reach the search lengthened by itself: try it again with ${within}\`maxLines\` or its note split`
          : `no clear place within ${r.reachInches} in on paper of its tip, along the leader through its landing, straight, bent once or routed with up to 3 bends: try it again with a longer \`reachInches\`, ${within}\`maxLines\` or its note split`,
    };
  };

  /**
   * The cheapest clear candidate of a callout, against what is laid, and why none is: its note held
   * clear of `later`, the tips of callouts still to be placed that have only one.
   */
  const placeOne = (
    r: Ready,
    laid: readonly Laid[],
    later: readonly Point[] = [],
  ): [Candidate, Laid] | Failure => working(r, () => placeWithin(r, laid, later));

  const placeWithin = (
    r: Ready,
    laid: readonly Laid[],
    later: readonly Point[],
  ): [Candidate, Laid] | Failure => {
    const tips = clearTips(r).filter(
      (t) => spend(laid.length) && laid.every((o) => pointApart(t.at, o.corners) >= gap),
    );

    if (halted()) return limit();

    if (tips.length === 0) {
      const tried = !r.to
        ? "every point tried along its path is"
        : r.tips.length > 1
          ? "its tip, and every point tried within `within` of it, is"
          : "its tip is";

      return {
        code: "tip-on-text",
        reason: `${tried} within ${GAP_WORDS} on paper of a text${r.to ? nearestClear(r, laid) : ""}`,
      };
    }

    // Drawn as lines, a tip where another leader ends would join the two into one leader.
    const unshared = tips.filter((t) => !endsAt(t.at, laid));

    if (halted()) return limit();

    if (unshared.length === 0) {
      return {
        code: "no-room",
        reason: `${r.tips.length > 1 ? "its tip, and every point tried for it, is" : "its tip is"} where another leader drawn as lines ends, which would join the two as one leader: give it \`within\`, or draw the callouts as multileaders`,
      };
    }

    const usable = new Set(unshared.map((t) => t.at));
    const bands = bandsOf(r);

    if (later.length > 0 && !spend(later.length)) return limit();
    // The later tips a note of this callout can come near: within its reach and its note's size.
    const [ox, oy] = r.tips[0]!.at;

    const far =
      Math.max(...r.tips.map((t) => Math.hypot(t.at[0] - ox, t.at[1] - oy))) +
      r.reach +
      Math.max(...r.templates.flatMap((t) => t.corners.map((p) => Math.hypot(p[0], p[1])))) +
      gap;

    const near = later.filter((p) => Math.hypot(p[0] - ox, p[1] - oy) <= far);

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

        if (near.length > 0) {
          if (!spend(near.length)) return limit();

          if (near.some((p) => pointApart(p, corners) < gap)) continue;
        }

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

    if (halted()) return limit();

    return noRoom(r);
  };

  /**
   * For each tip, and each spacing and span of the lattice, which number its steps, whether each
   * step keeps clear of the file, held once.
   */
  const stepsClear = new Map<Point, Map<string, Map<number, boolean>>>();
  /** For each template, the spots of routed leaders, by the place of the lattice. */
  const routeSpots = new Map<Template, Map<string, Spot>>();

  /**
   * The cheapest leader routed on a lattice from one of a callout's first tips, as a drafter bends
   * a leader around what is in the way: a route of up to `ROUTE_BENDS` bends, each leg along one of
   * eight ways, ending at a landing whose note and landing keep clear, held against the file and
   * against what is laid as a straight leader is. Its cost is its length, a bend's cost for each
   * bend, and its template's, so it is found in order of cost and the first clear one is the
   * cheapest. Each place looked at is paid for.
   */
  const routeOf = (
    r: Ready,
    tips: readonly { readonly at: Point; readonly cost: number }[],
    laid: readonly Laid[],
  ): [Candidate, Laid] | undefined => {
    let best: [Candidate, Laid] | undefined;

    for (const tip of tips.slice(0, BENT_TIPS)) {
      const found = routeFrom(r, tip, laid);

      if (halted()) return undefined;

      if (found !== undefined && (best === undefined || found[0].score < best[0].score))
        best = found;
    }

    return best;
  };

  const routeFrom = (
    r: Ready,
    tip: { readonly at: Point; readonly cost: number },
    laid: readonly Laid[],
  ): [Candidate, Laid] | undefined => {
    const least = Math.min(...r.templates.map((t) => t.landing));
    const room = r.reach - least;

    if (!(room > 0)) return undefined;
    // Where no note within its reach keeps clear of the file, on every other place of the lattice
    // a bent leader's landing is tried at, no route is looked for.
    let anyFree = false;

    spotsNear(
      r,
      tip.at,
      r.reach,
      (spot) => {
        anyFree ||= !halted() && isFree(spot);
      },
      2,
    );

    if (!anyFree) return undefined;
    const each = Math.max(paper(ROUTE_STEP), room / ROUTE_CELLS);
    const most = Math.ceil(room / each);
    const width = 2 * most + 1;
    const [tx, ty] = tip.at;
    const pointOf = (i: number, j: number): Point => [tx + i * each, ty + j * each];
    const bend = paper(BEND);
    const landEvery = Math.max(1, Math.round(paper(STEP) / each));

    let byTip = stepsClear.get(tip.at);

    if (byTip === undefined) {
      byTip = new Map();
      stepsClear.set(tip.at, byTip);
    }

    const lattice = `${each} ${most}`;
    let fileSteps = byTip.get(lattice);

    if (fileSteps === undefined) {
      fileSteps = new Map();
      byTip.set(lattice, fileSteps);
    }

    const laidSteps = new Map<number, boolean>();

    /** Whether the step from a place one way keeps clear of the file and of what is laid. */
    const stepClear = (i: number, j: number, way: number): boolean => {
      const key = ((i + most) * width + (j + most)) * 8 + way;
      const a = pointOf(i, j);
      const b = pointOf(i + WAYS[way]![0], j + WAYS[way]![1]);
      let file = fileSteps.get(key);

      if (file === undefined) {
        file = pieceClearOfFile(a, b, [tip.at]);

        if (halted()) return false;
        fileSteps.set(key, file);
      }

      if (!file) return false;
      let clear = laidSteps.get(key);

      if (clear === undefined) {
        clear = pieceClearOfLaid(a, b, [tip.at], laid) === undefined;
        laidSteps.set(key, clear);
      }

      return clear;
    };

    /** A template's spot at a place of the lattice, made once. */
    const spotAt = (t: Template, at: Point): Spot => {
      let spots = routeSpots.get(t);

      if (spots === undefined) {
        spots = new Map();
        routeSpots.set(t, spots);
      }

      const key = `${at[0]},${at[1]}`;
      let spot = spots.get(key);

      if (spot === undefined) {
        spot = { template: t, at, free: undefined };
        spots.set(key, spot);
      }

      return spot;
    };

    // A state is a place, the way its last leg went and how many bends it has made; an entry of
    // the queue is a state to go on from, or with a template a landing to try there.
    const stateOf = (i: number, j: number, way: number, bends: number): number =>
      (((i + most) * width + (j + most)) * 8 + way) * (ROUTE_BENDS + 1) + bends;

    const costs = new Map<number, number>();
    const lengths = new Map<number, number>();
    const parents = new Map<number, number>();
    const queue = new Queue<{ readonly state: number; readonly template?: Template }>();

    const go = (
      from: number | undefined,
      i: number,
      j: number,
      way: number,
      bends: number,
      cost: number,
      length: number,
    ) => {
      if (length > room || Math.abs(i) > most || Math.abs(j) > most) return;
      const state = stateOf(i, j, way, bends);

      for (let b = 0; b <= bends; b++) {
        const known = costs.get(stateOf(i, j, way, b));

        if (known !== undefined && known <= cost) return;
      }

      costs.set(state, cost);
      lengths.set(state, length);

      if (from !== undefined) parents.set(state, from);
      else parents.delete(state);
      queue.push(cost, { state });
    };

    for (let way = 0; way < 8; way++) {
      const step = Math.hypot(WAYS[way]![0], WAYS[way]![1]) * each;

      if (stepClear(0, 0, way)) go(undefined, WAYS[way]![0], WAYS[way]![1], way, 0, step, step);
    }

    while (queue.size > 0) {
      if (!spend(1)) return undefined;
      const [cost, entry] = queue.pop()!;
      const { state } = entry;

      if (entry.template === undefined && costs.get(state)! < cost) continue;
      const bends = state % (ROUTE_BENDS + 1);
      const way = Math.floor(state / (ROUTE_BENDS + 1)) % 8;
      const place = Math.floor(state / (ROUTE_BENDS + 1) / 8);
      const i = Math.floor(place / width) - most;
      const j = (place % width) - most;
      const at = pointOf(i, j);
      const length = lengths.get(state)!;

      if (entry.template !== undefined) {
        const t = entry.template;
        const spot = spotAt(t, at);

        if (!isFree(spot)) continue;
        const { corners, end } = placedAt(t, at);
        const ends = [tip.at, end];

        if (noteClearOfLaid(corners, laid) !== undefined) continue;

        if (pieceClearOfLaid(at, end, ends, laid) !== undefined) continue;
        // The places where the way changes are the bends, from the tip.
        const route: Point[] = [];
        let later = way;

        for (let s = parents.get(state); s !== undefined; s = parents.get(s)) {
          const w = Math.floor(s / (ROUTE_BENDS + 1)) % 8;
          const p = Math.floor(s / (ROUTE_BENDS + 1) / 8);

          if (w !== later) route.unshift(pointOf(Math.floor(p / width) - most, (p % width) - most));
          later = w;
        }

        // No leg but the last comes near its own note.
        const legs = [tip.at, ...route];

        if (legs.slice(1).some((p, k) => segmentApart(corners, legs[k]!, p) < gap)) continue;

        const candidate: Candidate = {
          score: cost,
          tip: tip.at,
          bend: undefined,
          route,
          spot,
          at,
          template: t,
          length: length + t.landing,
        };

        const path = [tip.at, ...route, at, end];
        const box = grown(boxOf(corners), gap);

        return [
          candidate,
          { from: candidate, corners, box, path, reach: grown(boxOf([...corners, ...path]), gap) },
        ];
      }

      // A landing at this place, for each template the last leg leads to.
      const from: Point = pointOf(i - WAYS[way]![0], j - WAYS[way]![1]);

      // Landings are tried every `STEP` or so, as for a straight leader, not at every place.
      if (bends > 0 && i % landEvery === 0 && j % landEvery === 0) {
        for (const t of r.templates) {
          if (length + t.landing > r.reach || !leads(from, at, t, undefined)) continue;
          queue.push(cost + tip.cost + t.cost + t.landing, { state, template: t });
        }
      }

      for (let next = 0; next < 8; next++) {
        // No leg turns back on the last.
        if (next === (way + 4) % 8) continue;
        const turned = next === way ? 0 : 1;

        if (bends + turned > ROUTE_BENDS || !stepClear(i, j, next)) continue;
        const step = Math.hypot(WAYS[next]![0], WAYS[next]![1]) * each;
        go(
          state,
          i + WAYS[next]![0],
          j + WAYS[next]![1],
          next,
          bends + turned,
          cost + step + turned * bend,
          length + step,
        );
      }
    }

    return undefined;
  };

  // The most crowded first: the fewest clear notes among its nearest places, counted once each.
  const crowd = new Map<Ready, number>();

  const crowdOf = (r: Ready): number => {
    let found = crowd.get(r);

    if (found === undefined) {
      found = working(r, () => {
        const spots = new Set<Spot>();

        for (let band = 0; band < bandsOf(r) && spots.size < SAMPLE && !halted(); band++) {
          for (const c of banded(r, band)) {
            if (spots.size >= SAMPLE || !spend(1)) break;
            spots.add(c.spot);
          }
        }

        return [...spots].filter((spot) => !halted() && isFree(spot)).length;
      });

      crowd.set(r, found);
    }

    return found;
  };

  // A callout at a point, even one nudged `within`, goes before one that may slide along a path.
  const slides = (r: Ready): number => (!r.to && r.tips.length > 1 ? 1 : 0);

  /** What one search gives: each callout placed, in the order placed, and each that found no place. */
  interface Found {
    readonly placed: Map<Ready, [Candidate, Laid]>;
    readonly failed: Map<Ready, Failure>;
  }

  /** The callouts placed greedily, then each with no place tried first, by a swap and a short landing. */
  const search = (list: readonly Ready[]): Found | undefined => {
    for (const r of list) crowdOf(r);
    let order = [...list].sort((a, b) => slides(a) - slides(b) || crowdOf(a) - crowdOf(b));
    let best: Found | undefined;

    // The work the first round spent.
    let first = 0;

    for (let round = 0; round <= ROUNDS && !stopped; round++) {
      const before = work;

      // From the second round on, while the work left is `HOLD_ROOM` times the first round's, each
      // one's tip where it has only one, clear of the file, by its place in the order: the notes
      // before it keep clear. Held, a callout whose tip an earlier note covers searches in full
      // where it would fail at once, so a crowded call would run out of work.
      const hold = round > 0 && MAX_WORK - work >= HOLD_ROOM * first;
      const heldAt: Point[] = [];
      const heldPlace: number[] = [];

      for (const [k, r] of hold ? order.entries() : []) {
        if (r.tips.length === 1 && clearTips(r).length === 1) {
          heldAt.push(r.tips[0]!.at);
          heldPlace.push(k);
        }
      }

      const laid: Laid[] = [...labelsLaid];
      const placed = new Map<Ready, [Candidate, Laid]>();
      const failed = new Map<Ready, Failure>();
      let next = 0;

      for (const [k, r] of order.entries()) {
        while (next < heldPlace.length && heldPlace[next]! <= k) next++;
        const found = placeOne(r, laid, heldAt.slice(next));

        if (!Array.isArray(found)) failed.set(r, found);
        else {
          placed.set(r, found);
          laid.push(found[1]);
        }
      }

      if (round === 0) first = work - before;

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

          const without = [
            ...labelsLaid,
            ...[...placed].flatMap(([r, [, l]]) => (r === p ? [] : [l])),
          ];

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
    // clear of all placed, at its reach: unless it gave its own landing.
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
          const [fallback] = readied([r], again, () => r.reachInches);

          // Where the fallback cannot be measured, its first reason, no room, stands.
          if (fallback === undefined) {
            results[r.index] = undefined;
            continue;
          }

          const laid = [...labelsLaid, ...[...placed.values()].map(([, l]) => l)];
          const found = placeOne(fallback, laid);

          if (!Array.isArray(found)) continue;
          failed.delete(r);
          placed.set(fallback, found);
        }
      }
    }

    return best;
  };

  /** Whether one search's result beats another's: more placed, or as many at less cost. */
  const beats = (a: Found, b: Found): boolean => {
    if (a.placed.size !== b.placed.size) return a.placed.size > b.placed.size;
    const cost = (f: Found) => [...f.placed.values()].reduce((sum, [c]) => sum + c.score, 0);

    return cost(a) < cost(b);
  };

  /** Whether a result leaves a callout with no room that a longer reach may help. */
  const roomless = (f: Found): boolean =>
    [...f.failed.values()].some((failure) => failure.code === "no-room");

  /** The points the callouts' tips touch first, which a label keeps clear of. */
  const calloutTips = ready.flatMap((r) => (r.to ? [r.tips[0]!.at] : []));

  /** Each label's paths: its own, and those the other labels of the call name. */
  const paths = labelsReady.flatMap((l) => (l.label.along === undefined ? [] : [l.label.along]));

  /** A label's candidates, cheapest first, made once. */
  const labelCandidates = new Map<LabelReady, LabelCandidate[]>();

  const candidatesOf = (l: LabelReady): LabelCandidate[] => {
    const known = labelCandidates.get(l);

    if (known !== undefined) return known;
    const found: LabelCandidate[] = [];
    const { label } = l;
    const within = label.within;
    // The places tried, shared among its layouts.
    const most = MOST_LABEL_PLACES / l.layouts.length;

    for (const layout of l.layouts) {
      const turnedBy = new Map<number, Point[]>();

      const turned = (rotation: number): Point[] => {
        let out = turnedBy.get(rotation);

        if (out === undefined) {
          out = layout.corners.map((p) => rotate(p, rotation));
          turnedBy.set(rotation, out);
        }

        return out;
      };

      const add = (middle: Point, rotation: number, score: number) => {
        const at = rotate(layout.offset, rotation);

        found.push({
          score: score + layout.cost,
          lines: layout.lines,
          middle,
          rotation,
          corners: turned(rotation).map((p): Point => [p[0] + middle[0], p[1] + middle[1]]),
          at: [middle[0] + at[0], middle[1] + at[1]],
        });
      };

      if (label.near !== undefined) {
        const [nx, ny] = label.near;
        const rotation = label.rotation ?? 0;
        const radius = within + layout.half;
        const each = Math.max(paper(LABEL_STEP), (2 * radius) / Math.sqrt(most));
        const count = Math.ceil(radius / each);

        for (let i = -count; i <= count && spend(2 * count + 1); i++) {
          for (let j = -count; j <= count; j++) {
            const middle: Point = [nx + i * each, ny + j * each];

            const corners = turned(rotation).map((p): Point => [
              p[0] + middle[0],
              p[1] + middle[1],
            ]);

            const apart = pointApart(label.near, corners);

            if (apart <= within) add(middle, rotation, apart + Math.hypot(i * each, j * each) / 4);
          }
        }

        continue;
      }

      const path = label.along;
      const others = paths.filter((p) => p !== path);
      const turn = label.turn ?? "either";
      const total = pathLength(path);
      const turns = turn === "either" ? 2 : 1;

      const each = Math.max(
        paper(LABEL_STEP),
        Math.sqrt((total * (2 * within + paper(LABEL_STEP)) * turns) / most),
      );

      const offsets = Math.floor(within / each);

      // What measuring a place's distance to its path, and to the others, reads.
      const reads =
        path.length + (label.nearest === true ? others.reduce((n, p) => n + p.length, 0) : 0);

      let before = 0;

      for (let k = 1; k < path.length; k++) {
        const [a, b] = [path[k - 1]!, path[k]!];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

        if (!(length > 0)) continue;
        const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const n: Point = [-u[1], u[0]];
        const along = readable((Math.atan2(u[1], u[0]) * 180) / Math.PI);

        // A piece shorter than the spacing is tried at its middle.
        for (
          let t = Math.min(each, length) / 2;
          t < length && spend((2 * offsets + 1) * reads);
          t += each
        ) {
          for (let o = -offsets; o <= offsets; o++) {
            const middle: Point = [
              a[0] + u[0] * t + n[0] * o * each,
              a[1] + u[1] * t + n[1] * o * each,
            ];

            const own = toPath(middle, path);

            if (own > within) continue;

            // Its middle nearer its own path than any other the call names, as a reader finds it.
            if (label.nearest === true && others.some((p) => toPath(middle, p) <= own + slack)) {
              continue;
            }

            const score = own + Math.abs(before + t - total / 2) / 8;

            if (turn !== "level") add(middle, along, score);

            if (turn !== "along")
              add(middle, 0, score + (turn === "either" ? paper(LEVEL_COST) : 0));
          }
        }

        before += length;
      }
    }

    spend(found.length);
    found.sort((a, b) => a.score - b.score);
    labelCandidates.set(l, found);

    return found;
  };

  /** Whether a label's place keeps clear of the file, held once, and the lines of its own path. */
  const labelFileClear = new WeakMap<LabelCandidate, boolean>();
  const ownPaths = new Map<LabelReady, OwnPath>();

  /** The first clear place of a label against those laid, or why none is. */
  const placeLabel = (l: LabelReady, laid: readonly Laid[]): [LabelCandidate, Laid] | Failure => {
    const own =
      l.label.onPath === true && l.label.along !== undefined
        ? (ownPaths.get(l) ?? {
            path: l.label.along,
            entities: new Set<number>(),
            along: new Map(),
          })
        : undefined;

    if (own !== undefined) ownPaths.set(l, own);

    for (const c of candidatesOf(l)) {
      if (!spend(1 + calloutTips.length)) return LIMIT;

      if (calloutTips.some((t) => pointApart(t, c.corners) < gap)) continue;
      let file = labelFileClear.get(c);

      if (file === undefined) {
        file = noteClearOfFile(c.corners, own);

        if (halted()) return LIMIT;
        labelFileClear.set(c, file);
      }

      if (!file || noteClearOfLaid(c.corners, laid) !== undefined) continue;
      const box = grown(boxOf(c.corners), gap);

      return [c, { from: c, corners: c.corners, box, path: [], reach: box }];
    }

    if (halted()) return LIMIT;

    return {
      code: "no-room",
      reason: `no place with its box within ${Number(l.label.within.toPrecision(6))} drawing units of its ${l.label.near === undefined ? "path" : "point"} keeps clear${l.label.nearest === true ? " and nearest its own path" : ""}: give it a larger \`within\`, or split or shorten its text`,
    };
  };

  /**
   * The labels placed greedily, those near a point before those along a path, each clear of the file
   * and of those before it; one that found no place goes first and all are placed again, up to
   * `ROUNDS` times.
   */
  const placeLabels = (): {
    readonly placed: Map<LabelReady, [LabelCandidate, Laid]>;
    readonly failed: Map<LabelReady, Failure>;
  } => {
    let order = [...labelsReady].sort(
      (a, b) => (a.label.near === undefined ? 1 : 0) - (b.label.near === undefined ? 1 : 0),
    );

    let best: ReturnType<typeof placeLabels> | undefined;

    for (let round = 0; round <= ROUNDS && !stopped; round++) {
      const laid: Laid[] = [];
      const placed = new Map<LabelReady, [LabelCandidate, Laid]>();
      const failed = new Map<LabelReady, Failure>();

      for (const l of order) {
        const found = placeLabel(l, laid);

        if (!Array.isArray(found)) failed.set(l, found);
        else {
          placed.set(l, found);
          laid.push(found[1]);
        }
      }

      if (best === undefined || failed.size < best.failed.size) best = { placed, failed };

      if (failed.size === 0) break;
      order = [...order.filter((l) => failed.has(l)), ...order.filter((l) => !failed.has(l))];
    }

    return best ?? { placed: new Map(), failed: new Map() };
  };

  // The labels first, which have the least room, and then the callouts, clear of them.
  const labelled = placeLabels();
  const labelsLaid = [...labelled.placed.values()].map(([, l]) => l);

  let best = search(ready);

  // Then each with no room that gave no reach of its own is tried at each longer reach, alone,
  // against all placed, within what is left of the work. Where the work runs out first, its last
  // reason stands.
  if (best !== undefined && !stopped && ready.some(stretches)) {
    const { placed, failed } = best;

    // An entry deleted, or set again, as it is visited leaves the rest of the walk as it was.
    for (const [r, failure] of failed) {
      if (failure.code !== "no-room" || !stretches(r)) continue;

      for (const inches of longer) {
        const far = lengthened(r, inches);
        const laid = [...labelsLaid, ...[...placed.values()].map(([, l]) => l)];
        const found = placeOne(far, laid);

        if (Array.isArray(found)) {
          failed.delete(r);
          placed.set(far, found);
          break;
        }

        if (found.code !== "work-limit") failed.set(r, found);
      }
    }

    // Then, where some are still with no room, all are placed again, each that gave no reach at
    // each longer reach in turn, each time within a limit of work of its own, as large as the
    // first's. The result that places more, or as many at less cost, stands, and one the work cut
    // short does not.
    for (const inches of longer) {
      if (stopped || !roomless(best)) break;
      work = 0;
      spent.clear();
      const again = search(ready.map((r) => (stretches(r) ? lengthened(r, inches) : r)));

      if (again !== undefined && !stopped && beats(again, best)) best = again;
    }
  }

  // Whether the search, at the default reach or a longer one, stopped at its limit.
  const searchStopped = stopped;

  // Then each still with no room, or whose share of the work ran out, is routed on the lattice
  // around what is in the way, against all placed, within a limit of work of its own.
  if (best !== undefined) {
    const { placed, failed } = best;

    const routed = [...failed.entries()].flatMap(([r, f]) =>
      f.code === "no-room" || (f.code === "work-limit" && f !== LIMIT) ? [r] : [],
    );

    if (routed.length > 0) {
      work = 0;
      stopped = false;
      spent.clear();
    }

    for (const given of routed) {
      // At the longest reach the search may give it.
      const r = stretches(given) && longer.length > 0 ? lengthened(given, longer.at(-1)!) : given;
      const laid = [...labelsLaid, ...[...placed.values()].map(([, l]) => l)];

      const tips = working(r, () =>
        clearTips(r).filter(
          (t) =>
            spend(laid.length) &&
            laid.every((o) => pointApart(t.at, o.corners) >= gap) &&
            !endsAt(t.at, laid),
        ),
      );

      const found = tips.length === 0 ? undefined : working(r, () => routeOf(r, tips, laid));

      if (found !== undefined) {
        failed.delete(given);
        placed.set(r, found);
      } else if (stopped || (spent.get(r) ?? 0) > share) {
        // The routing ran out first, of all the work or of this callout's share.
        failed.set(given, limit());
      } else if (r !== given && tips.length > 0 && failed.get(given)?.code === "no-room") {
        // Routed at a longer reach than the search's reason names, from a tip it could take.
        failed.set(given, noRoom(r));
      }
    }
  }

  // Where the search or the routing stopped at its limit, what it found no room for may have had some.
  if (best !== undefined && (searchStopped || stopped)) {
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
    const shaft = shaftOf(c);
    const leader = measured(r.leader, c.template.lines, c.at, shaft, c.template.side);

    return c.template.setLanding === undefined
      ? leader
      : { ...leader, landing: c.template.setLanding };
  });

  const labelKept = new Map(labelled.placed);
  const labelFailed = new Map(labelled.failed);
  const labelAt = [...labelKept.keys()];

  const paragraphs = [...labelKept].map(([l, [c]]) =>
    paragraphOf(l.label, c.lines, c.at, c.rotation, MEASURED),
  );

  const drawnEntities = drawn?.entities ?? [];
  // Each multileader placed, as written and read again.
  const readBack = new Map<Ready, ReadMultileader>();
  const additions = [...leaders, ...paragraphs];

  const shown =
    additions.length === 0 ? undefined : preview([...drawnEntities, ...additions], definitions);

  if (additions.length > 0 && shown === undefined) {
    for (const r of readyAt) {
      kept.delete(r);
      failed.set(r, {
        code: "bad-input",
        reason:
          "the leaders placed cannot be written in their styles over the file as an edit writes them: lintEdit says why in an edit, and lint in a new drawing",
      });
    }

    for (const l of labelAt) {
      labelKept.delete(l);
      labelFailed.set(l, {
        code: "bad-input",
        reason:
          "the labels placed cannot be written in their styles over the file as an edit writes them: lintEdit says why in an edit, and lint in a new drawing",
      });
    }
  }

  /**
   * Holds the additions of a preview to the checks, `of` and `labelOf` naming the callout or label
   * each handle draws, and takes away each the checks warn of, as `lineLeader` reads the lines and
   * with the linework `own` pairs with each note its own.
   */
  const judge = (
    after: NonNullable<typeof shown>,
    of: ReadonlyMap<string, Ready>,
    labelOf: ReadonlyMap<string, LabelReady>,
    lineLeaders:
      | { readonly leaderLayers: readonly string[]; readonly lineLeader: ReadonlySet<string> }
      | undefined,
    own?: ReadonlyMap<string, string>,
  ): void => {
    const handles = after.handles.slice(drawnEntities.length);

    // What the file and the drawing hold has the handle the search read it by, or the drawing's
    // own, by its place, in this read.
    const handleNow = new Map(sheetHandles.map((h, k) => [h, after.handles[k]!]));

    /** For each label on its own path, the handles of the lines along it. */
    const exempt = new Map(
      [...ownPaths].map(([l, { entities }]) => [
        l,
        new Set(
          [...entities].map((entity) => {
            const h = frame.handleOf(undefined, { entity }) ?? "";

            return handleNow.get(h) ?? h;
          }),
        ),
      ]),
    );

    const warnings = inspectReadTextWith(
      after.read,
      { handles: new Set(handles), drawn: new Set(handles), scale, ...inspected },
      lineLeaders,
      own,
    );

    const isLabelReady = (x: Ready | LabelReady): x is LabelReady => "label" in x;

    const placedStill = (x: Ready | LabelReady): boolean =>
      isLabelReady(x) ? labelKept.has(x) : kept.has(x);

    const drop = (x: Ready | LabelReady, message: string): void => {
      const warned: Failure = { code: "warned", reason: `placed, but ${message}` };

      if (isLabelReady(x)) {
        if (labelKept.delete(x)) labelFailed.set(x, warned);
      } else if (kept.delete(x)) failed.set(x, warned);
    };

    const between: {
      readonly first: Ready | LabelReady;
      readonly second: Ready | LabelReady;
      readonly message: string;
    }[] = [];

    for (const w of warnings) {
      if (w.rule === "text-check-capped") {
        for (const r of readyAt) {
          if (kept.delete(r)) failed.set(r, { code: "work-limit", reason: w.message });
        }

        for (const l of labelAt) {
          if (labelKept.delete(l)) labelFailed.set(l, { code: "work-limit", reason: w.message });
        }
      }

      const named = new Set<Ready | LabelReady>();

      for (const handle of [w.handle, w.otherHandle]) {
        const r = handle === undefined ? undefined : of.get(handle);

        if (r !== undefined) named.add(r);
        const l = handle === undefined ? undefined : labelOf.get(handle);

        // A label on its own path may come near the lines along it: the search held the rest.
        if (
          l !== undefined &&
          !(w.rule === "text-over-linework" && exempt.get(l)?.has(w.otherHandle ?? "") === true)
        ) {
          named.add(l);
        }
      }

      const [first, second] = [...named].sort((a, b) => a.index - b.index);

      if (second !== undefined) between.push({ first: first!, second, message: w.message });
      else if (first !== undefined) drop(first, w.message);
    }

    // Of two placed that warn of each other, the later in the list is taken out, unless the
    // earlier one already is.
    between.sort((a, b) => a.second.index - b.second.index);

    for (const { first, second, message } of between) {
      if (placedStill(first) && placedStill(second)) drop(second, message);
    }
  };

  if (shown !== undefined) {
    const handles = shown.handles.slice(drawnEntities.length);
    const of = new Map(handles.slice(0, leaders.length).map((h, k) => [h, readyAt[k]!]));

    for (const e of shown.read.model.entities ?? []) {
      const r = e.handle === undefined ? undefined : of.get(e.handle);

      if (r !== undefined && e.kind === "multileader") readBack.set(r, e);
    }

    judge(
      shown,
      of,
      new Map(handles.slice(leaders.length).map((h, k) => [h, labelAt[k]!])),
      lines && { ...lines, lineLeader: new Set(shown.handles.slice(0, drawnEntities.length)) },
    );
  }

  // Drawn as lines, each note is a paragraph and each leader a polyline, which the checks read as
  // a leader where exactly two ends meet: they are held to the checks so too, the polylines as
  // leaders, beside the lines the drawing drew on `leaderLayers`.
  if (options.asLines === true && shown !== undefined && kept.size + labelKept.size > 0) {
    const callouts = [...kept.keys()].filter((r) => readBack.has(r));
    const labels = [...labelKept.keys()];

    const drawnAsLines = callouts.flatMap((r): Entity[] => {
      const [, laid] = kept.get(r)!;
      const note = noteOf(readBack.get(r)!, laid.corners, styleOut);

      return [
        {
          kind: "paragraph",
          layer: MEASURED,
          at: note.at,
          value: note.value,
          height: note.height,
          rotation: 0,
          align: note.align,
          ...(note.width !== undefined && { width: note.width }),
          ...(note.style !== undefined && { style: note.style }),
        },
        { kind: "polyline", layer: MEASURED, points: pathOf(laid.path), closed: false },
      ];
    });

    const labelled = labels.map((l) => {
      const [c] = labelKept.get(l)!;

      return paragraphOf(l.label, c.lines, c.at, c.rotation, MEASURED);
    });

    const after = preview([...drawnEntities, ...drawnAsLines, ...labelled], definitions);

    if (after === undefined) {
      // Unchecked as drawn, neither the callouts nor the labels are placed.
      const unwritten: Failure = {
        code: "bad-input",
        reason:
          "the notes, leaders and labels placed cannot be written as lines over the file as an edit writes them: lintEdit says why in an edit, and lint in a new drawing",
      };

      for (const r of callouts) {
        kept.delete(r);
        failed.set(r, unwritten);
      }

      for (const l of labels) {
        labelKept.delete(l);
        labelFailed.set(l, unwritten);
      }
    } else {
      const handles = after.handles.slice(drawnEntities.length);
      const paths = handles.slice(0, drawnAsLines.length).filter((_, k) => k % 2 === 1);
      // A note's own leader is no linework to it: its landing ends at the note.
      const own = new Map(paths.map((path, k) => [handles[2 * k]!, path]));

      judge(
        after,
        new Map(handles.slice(0, drawnAsLines.length).map((h, k) => [h, callouts[k >> 1]!])),
        new Map(handles.slice(drawnAsLines.length).map((h, k) => [h, labels[k]!])),
        {
          leaderLayers: [...leaderLayersIn(leaderLayers ?? []), MEASURED],
          lineLeader: new Set([...after.handles.slice(0, drawnEntities.length), ...paths]),
        },
        own,
      );
    }
  }

  for (const [l, [c]] of labelKept) {
    const [x0, y0, x1, y1] = boxOf(c.corners);

    results[l.index] = {
      id: l.label.id,
      kind: "label",
      placed: true,
      text: c.lines,
      note: {
        value: c.lines.join("\\P"),
        at: c.at,
        align: "center",
        valign: "middle",
        height: l.label.textHeight,
        ...(l.label.textStyle !== undefined && { style: l.label.textStyle }),
        ...(c.rotation !== 0 && { rotation: c.rotation }),
        box: [x0, y0, x1, y1],
      },
      corners: c.corners,
    };
  }

  for (const [l, failure] of labelFailed) {
    if (results[l.index] === undefined) unplaced(l.index, l.label.id, failure);
  }

  for (const l of labelsReady) {
    if (results[l.index] === undefined) unplaced(l.index, l.label.id, LIMIT);
  }

  // A fallback stands for the callout it was made from.
  for (const [r, placed] of kept) {
    const { callout } = r;
    const [c, laid] = placed;
    const back = readBack.get(r);

    if (back === undefined) {
      failed.set(r, { code: "bad-input", reason: "its multileader was not read again as written" });
      continue;
    }

    results[r.index] = {
      id: callout.id,
      placed: true,
      text: c.template.lines,
      leader: {
        ...givenOf(callout),
        ...(c.template.setLanding !== undefined && { landing: c.template.setLanding }),
        at: c.at,
        to: shaftOf(c).length === 1 ? c.tip : [shaftOf(c)],
        side: c.template.side,
      },
      lengthInches: c.length / paper(1),
      note: noteOf(back, laid.corners, styleOut),
      path: pathOf(laid.path),
      ...(r.reachInches !== (callout.reachInches ?? REACH) && { reachInches: r.reachInches }),
    };
  }

  for (const [r, failure] of failed) {
    if (results[r.index] === undefined) unplaced(r.index, r.callout.id, failure);
  }

  for (const r of ready) if (results[r.index] === undefined) unplaced(r.index, r.callout.id, LIMIT);

  return done();
}

/**
 * Why a new drawing cannot draw a label in its text style: one the drawing does not define, which
 * `toDXF` refuses, though the file drawn over may hold it.
 */
function styleProblem(style: string | undefined, drawn: Drawing | undefined): string | undefined {
  if (style === undefined || !isString(style) || layerKey(style) === layerKey("Standard")) {
    return undefined;
  }

  return (drawn?.textStyles ?? []).some((t) => layerKey(t.name) === layerKey(style))
    ? undefined
    : `its text style ${JSON.stringify(style)} is not one the drawing defines, and a new drawing draws no text in a style of the file it is drawn over: define it with d.textStyle()`;
}

/** A new drawing's definitions as the previews write them, with what they do to its names. */
interface Restyled {
  /** The definitions, with no entities, each style the file names too under a name of its own. */
  readonly drawing: Drawing;
  /** An entity with the styles it names as the previews write them. */
  readonly restyle: (e: Entity) => Entity;
  /** The drawing's name of a text style read from a preview. */
  readonly styleOut: (name: string) => string;
}

/**
 * A new drawing's definitions `d` as the previews write them over the file of `tables`: each style
 * of a name the file holds too is the drawing's own, which an edit of the file would not write, so
 * the previews write it under a name of its own, which no reader sees. So is its `Standard` text
 * style, txt.shx at its own width, which the file's `Standard` may not be.
 */
function restyledFor(
  d: Drawing,
  tables: FileTables,
  read: DrawingRead,
  layerAliases: ReadonlyMap<string, string>,
): Restyled {
  /**
   * Each style of `own` that the file names too, and each of `also`, under a name neither holds.
   * The file's names are those of `file` and of `raw`, its table as read, which holds the styles
   * `file` leaves out, such as a text style of shapes.
   */
  const renamed = <T extends { readonly name: string }>(
    file: readonly T[],
    raw: readonly { readonly name: string }[],
    own: readonly T[] | undefined,
    base: string,
    also: readonly T[] = [],
  ): Map<string, T> => {
    const into = new Map<string, T>();
    const names = [...file, ...raw].map((t) => t.name);
    const held = new Set(names.map(layerKey));
    // AUDIT's duplicates too: a name it takes for one of these is refused beside it.
    const taken = new Set([...names, ...(own ?? []).map((t) => t.name)].map(layerAuditKey));
    let k = 0;

    const name = (): string => {
      for (; ; k++) {
        const next = k === 0 ? base : `${base}-${k}`;

        if (!taken.has(layerAuditKey(next))) {
          k++;

          return next;
        }
      }
    };

    for (const style of also) into.set(layerKey(style.name), { ...style, name: name() });

    for (const style of own ?? []) {
      if (held.has(layerKey(style.name))) {
        into.set(layerKey(style.name), { ...style, name: name() });
      }
    }

    return into;
  };

  const restyled = renamed(tables.textStyles, read.textStyles, d.textStyles, "TSDRAFT-STYLE", [
    { name: STANDARD_TEXT_STYLE, font: STANDARD_FONT },
  ]);

  const releadered = renamed(
    tables.leaderStyles,
    read.leaderStyles ?? [],
    d.leaderStyles,
    "TSDRAFT-LEADER",
  );

  const redimensioned = renamed(
    tables.dimensionStyles,
    read.dimensionStyles,
    d.dimensionStyles,
    "TSDRAFT-DIMENSION",
  );

  const retabled = renamed(tables.tableStyles, read.tableStyles, d.tableStyles, "TSDRAFT-TABLE");
  const reblocked = renamed(tables.blocks, read.blocks, d.blocks, "TSDRAFT-BLOCK");

  /** The name a text style is written under; missing, `Standard`'s. */
  const styleIn = (name: string | undefined): string => {
    const named = name ?? STANDARD_TEXT_STYLE;

    return restyled.get(layerKey(named))?.name ?? named;
  };

  /** A style that names a text style, with that one as written. */
  const textStyleIn = <S extends { readonly textStyle?: string }>(s: S): S => ({
    ...s,
    textStyle: styleIn(s.textStyle),
  });

  /** A table style with its cells' text styles as written. */
  const tableStyleIn = (s: TableStyle): TableStyle => {
    const cell = (c: TableCellStyle): TableCellStyle =>
      c.textStyle === undefined ? c : textStyleIn(c);

    return {
      ...textStyleIn(s),
      ...(s.title !== undefined && { title: cell(s.title) }),
      ...(s.header !== undefined && { header: cell(s.header) }),
      ...(s.data !== undefined && { data: cell(s.data) }),
    };
  };

  /** The name of a style of `renamed`'s table as written. */
  const nameIn = (renamed: ReadonlyMap<string, { readonly name: string }>, name: string) =>
    renamed.get(layerKey(name))?.name ?? name;

  /** A table cell with the drawing's block under the name it takes in the preview. */
  const cellIn = (cell: TableCell): TableCell => {
    if (isString(cell) || cell.block === undefined) return cell;
    const alias = reblocked.get(layerKey(cell.block));

    return alias === undefined ? cell : { ...cell, block: alias.name };
  };

  const rowIn = (row: readonly (TableCell | null)[]) =>
    row.map((cell) => (cell === null ? null : cellIn(cell)));

  /** An entity with the styles, block and layer it names as written. */
  const restyle = (e: Entity): Entity => {
    const named = restyleOnly(e);

    return { ...named, layer: layerIn(named.layer) };
  };

  /** The name a layer is written under: in a block, layer 0 keeps its name, its insert's layer. */
  const layerIn = (name: string, inBlock = false): string =>
    inBlock && layerKey(name) === layerKey("0") ? name : (layerAliases.get(layerKey(name)) ?? name);

  /** An entity of a block, as `restyle` gives one of model space. */
  const restyleInBlock = (e: Entity): Entity => {
    const named = restyleOnly(e);

    return { ...named, layer: layerIn(named.layer, true) };
  };

  const restyleOnly = (e: Entity): Entity => {
    if (e.kind === "text" || e.kind === "paragraph") return { ...e, style: styleIn(e.style) };

    if (e.kind === "leader") {
      return {
        ...e,
        style: nameIn(releadered, e.style),
        ...(e.textStyle !== undefined && { textStyle: styleIn(e.textStyle) }),
        ...(e.block !== undefined && { block: nameIn(reblocked, e.block) }),
      };
    }

    if (e.kind === "table") {
      const style = nameIn(retabled, e.style);

      if (reblocked.size === 0) return { ...e, style };

      return {
        ...e,
        style,
        ...(e.title !== undefined && { title: cellIn(e.title) }),
        ...(e.header !== undefined && { header: rowIn(e.header) }),
        rows: e.rows.map(rowIn),
      };
    }

    if (e.kind === "insert") return { ...e, block: nameIn(reblocked, e.block) };

    return isDimension(e) ? { ...e, style: nameIn(redimensioned, e.style) } : e;
  };

  /** A block with the styles its entities and attribute definitions name, as written. */
  const reblock = (b: Block): Block => ({
    ...b,
    name: nameIn(reblocked, b.name),
    entities: b.entities.map(restyleInBlock),
    ...(b.attributes !== undefined && {
      attributes: b.attributes.map((a) => ({
        ...a,
        style: styleIn(a.style),
        layer: layerIn(a.layer, true),
      })),
    }),
  });

  const original = new Map(
    [...(d.textStyles ?? []), { name: STANDARD_TEXT_STYLE }].flatMap((t) => {
      const alias = restyled.get(layerKey(t.name));

      return alias === undefined ? [] : [[layerKey(alias.name), t.name] as const];
    }),
  );

  return {
    drawing: {
      ...d,
      textStyles: [...(d.textStyles ?? []), ...restyled.values()],
      leaderStyles: [...(d.leaderStyles ?? []), ...releadered.values()].map((s) => ({
        ...textStyleIn(s),
        ...(s.block !== undefined && { block: nameIn(reblocked, s.block) }),
      })),
      layers: [
        ...d.layers,
        ...d.layers.flatMap((l) => {
          const alias = layerAliases.get(layerKey(l.name));

          return alias === undefined ? [] : [{ ...l, name: alias }];
        }),
      ],
      dimensionStyles: [...(d.dimensionStyles ?? []), ...redimensioned.values()].map(textStyleIn),
      tableStyles: [...(d.tableStyles ?? []), ...retabled.values()].map(tableStyleIn),
      ...(d.blocks !== undefined && { blocks: d.blocks.map(reblock) }),
      entities: [],
    },
    restyle,
    styleOut: (name) => original.get(layerKey(name)) ?? name,
  };
}

/**
 * The name each layer of a new drawing `d` that the file holds too is written under in the
 * previews, by its `layerKey`: one neither holds, so the layer keeps the drawing's own state, where
 * an edit of the file would draw on the file's. `Defpoints` keeps its name, and so does layer 0
 * inside a block, where it is its insert's layer.
 */
function layerAliasesFor(d: Drawing, tables: FileTables, read: DrawingRead): Map<string, string> {
  const aliases = new Map<string, string>();
  const names = [...tables.layers, ...read.layers].map((l) => l.name);
  const held = new Set(names.map(layerKey));
  const kept = new Set([layerKey("Defpoints")]);
  const taken = new Set([...names, ...d.layers.map((l) => l.name)].map(layerAuditKey));
  let k = 0;

  for (const layer of d.layers) {
    const key = layerKey(layer.name);

    if (!held.has(key) || kept.has(key) || aliases.has(key)) continue;

    for (; ; k++) {
      const next = k === 0 ? "TSDRAFT-LAYER" : `TSDRAFT-LAYER-${k}`;

      if (!taken.has(layerAuditKey(next))) {
        aliases.set(key, next);
        k++;
        break;
      }
    }
  }

  return aliases;
}

/** A point as the writers write it, as a key. */
function writtenKey(p: Point): string {
  return `${written(p[0])},${written(p[1])}`;
}

/** Whether two points are one as the writers write them. */
function sameWritten(a: Point, b: Point): boolean {
  return written(a[0]) === written(b[0]) && written(a[1]) === written(b[1]);
}

/** Whether an entry of the list is a label: one with `kind: "label"`. */
function isLabel(c: Placeable): c is Label {
  return isRecord(c) && c["kind"] === "label";
}

/**
 * What is wrong with a label's fields, or undefined. A point lies within `MOST_STEPS` steps of the
 * origin, so each step is exact.
 */
function labelProblem(l: Label, step: number, mostWithin: number): string | undefined {
  const text: unknown = l.text;
  const lines = isString(text) ? [text] : text;

  if (!linesWithin(lines) || !everyString(lines) || lines.every((line) => line.trim() === "")) {
    return `its text is a line, or a list of at most ${MOST_LINES} lines, each a string, with a character to draw`;
  }

  if (lines.some((line) => /[\\{}\n]/.test(line))) {
    return "its text holds no backslash, brace or line feed, which a paragraph text reads as codes: give its lines as a list";
  }

  const height: unknown = l.textHeight;

  if (!(isNumber(height) && Number.isFinite(height) && height > 0)) {
    return "`textHeight` is a height in drawing units, more than 0";
  }

  const style: unknown = l.textStyle;

  if (style !== undefined && !isString(style)) return "`textStyle` is a text style's name";
  const layer: unknown = l.layer;

  if (layer !== undefined && !isString(layer)) return "`layer` is a layer's name";
  const within: unknown = l.within;

  if (!(isNumber(within) && within >= 0 && within <= mostWithin)) {
    return `\`within\` is a distance in drawing units, from 0 to ${Number(mostWithin.toPrecision(6))}, ${MOST_LABEL_WITHIN} in on paper`;
  }

  const near: unknown = l.near;
  const along: unknown = l.along;

  if ((near === undefined) === (along === undefined))
    return "it gives `near` or `along`, one of them";

  const points = near === undefined ? along : [near];

  if (
    !Array.isArray(points) ||
    points.length > MOST_ALONG ||
    (near === undefined && points.length < 2)
  ) {
    return `\`along\` is a list of 2 to ${MOST_ALONG} points`;
  }

  for (const p of points) {
    if (!isFinitePoint(p)) {
      return "`near` is a point, and `along` a list of points, each [x, y] of finite numbers";
    }

    if (Math.abs(p[0]) / step >= MOST_STEPS || Math.abs(p[1]) / step >= MOST_STEPS) {
      return `a point lies more than ${MOST_STEPS} steps of 1/64 in on paper from the origin, where the search's steps are not exact`;
    }
  }

  if (near === undefined && pathLength(points) === 0) {
    return "`along` has a length";
  }

  const rotation: unknown = l.rotation;

  if (rotation !== undefined && !(isNumber(rotation) && Number.isFinite(rotation))) {
    return "`rotation` is in degrees";
  }

  const turn: unknown = l.turn;

  if (turn !== undefined && turn !== "level" && turn !== "along" && turn !== "either") {
    return '`turn` is "level", "along" or "either"';
  }

  for (const [name, flag] of [
    ["nearest", l.nearest],
    ["onPath", l.onPath],
  ] as const) {
    const value: unknown = flag;

    if (value !== undefined && value !== true && value !== false)
      return `\`${name}\` is true or false`;
  }

  if (
    near !== undefined &&
    (turn !== undefined || l.nearest !== undefined || l.onPath !== undefined)
  ) {
    return "`turn`, `nearest` and `onPath` are given with `along`, not `near`";
  }

  if (along !== undefined && rotation !== undefined)
    return "`rotation` is given with `near`, not `along`";
  const most: unknown = l.maxLines;

  if (most !== undefined && !(isNumber(most) && Number.isInteger(most) && most >= 1 && most <= 4)) {
    return "`maxLines` is a whole number from 1 to 4";
  }

  return undefined;
}

/** A label's paragraph, centred on `at`, on a layer. */
function paragraphOf(
  l: Label,
  lines: readonly string[],
  at: Point,
  rotation: number,
  layer: string,
): Paragraph {
  return {
    kind: "paragraph",
    layer,
    at,
    height: l.textHeight,
    value: lines.join("\\P"),
    rotation,
    align: "center",
    valign: "middle",
    ...(l.textStyle !== undefined && { style: l.textStyle }),
  };
}

/** A point turned about the origin, by degrees counterclockwise. */
function rotate(p: Point, degrees: number): Point {
  if (degrees === 0) return [p[0], p[1]];
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];

  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}

/** A turn, in degrees, that reads left to right or upward: from more than -90 to 90. */
function readable(degrees: number): number {
  let d = degrees;

  while (d > 90) d -= 180;

  while (d <= -90) d += 180;

  return d === 0 ? 0 : d;
}

/** A path's length. */
function pathLength(path: readonly Point[]): number {
  let total = 0;

  for (let k = 1; k < path.length; k++) {
    total += Math.hypot(path[k]![0] - path[k - 1]![0], path[k]![1] - path[k - 1]![1]);
  }

  return total;
}

/** The distance from a point to a path. */
function toPath(p: Point, path: readonly Point[]): number {
  if (path.length === 1) return Math.hypot(p[0] - path[0]![0], p[1] - path[0]![1]);
  let least = Infinity;

  for (let k = 1; k < path.length; k++)
    least = Math.min(least, toSegment(p, path[k - 1]!, path[k]!));

  return least;
}

/** Whether a straight piece lies along a path: its ends and middle within `tolerance` of it. */
function alongPath(piece: readonly Point[], path: readonly Point[], tolerance: number): boolean {
  const [a, b] = [piece[0]!, piece[1]!];
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  return [a, b, middle].every((p) => toPath(p, path) <= tolerance);
}

/** How long a part of the segment from `a` to `b` lies inside a convex polygon. */
function insideLength(polygon: readonly Point[], a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let area = 0;

  for (let i = 0; i < polygon.length; i++) {
    const [p, q] = [polygon[i]!, polygon[(i + 1) % polygon.length]!];
    area += p[0] * q[1] - q[0] * p[1];
  }

  const sign = area >= 0 ? 1 : -1;
  let [t0, t1] = [0, 1];

  for (let i = 0; i < polygon.length; i++) {
    const [p, q] = [polygon[i]!, polygon[(i + 1) % polygon.length]!];
    // Inside lies to the left of each side, for a polygon counterclockwise.
    const nx = -(q[1] - p[1]) * sign;
    const ny = (q[0] - p[0]) * sign;
    const at = nx * (a[0] - p[0]) + ny * (a[1] - p[1]);
    const toward = nx * dx + ny * dy;

    if (toward === 0) {
      if (at < 0) return 0;
      continue;
    }

    const t = -at / toward;

    if (toward > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);

    if (t0 >= t1) return 0;
  }

  return (t1 - t0) * Math.hypot(dx, dy);
}

/** A box's four corners. */
function boxCorners(box: Box): Point[] {
  return [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
  ];
}

/** A queue of entries by cost, the least first; of a tie, the first pushed. */
class Queue<T> {
  readonly #costs: number[] = [];
  readonly #orders: number[] = [];
  readonly #items: T[] = [];
  #pushed = 0;

  get size(): number {
    return this.#items.length;
  }

  push(cost: number, item: T): void {
    this.#costs.push(cost);
    this.#orders.push(this.#pushed++);
    this.#items.push(item);
    let k = this.#items.length - 1;

    while (k > 0) {
      const up = (k - 1) >> 1;

      if (!this.#before(k, up)) break;
      this.#swap(k, up);
      k = up;
    }
  }

  pop(): [number, T] | undefined {
    if (this.#items.length === 0) return undefined;
    const top: [number, T] = [this.#costs[0]!, this.#items[0]!];
    const last = this.#items.length - 1;
    this.#swap(0, last);
    this.#costs.pop();
    this.#orders.pop();
    this.#items.pop();
    let k = 0;

    for (;;) {
      const [l, r] = [2 * k + 1, 2 * k + 2];
      let least = k;

      if (l < this.#items.length && this.#before(l, least)) least = l;

      if (r < this.#items.length && this.#before(r, least)) least = r;

      if (least === k) break;
      this.#swap(k, least);
      k = least;
    }

    return top;
  }

  #before(a: number, b: number): boolean {
    const [ca, cb] = [this.#costs[a]!, this.#costs[b]!];

    return ca < cb || (ca === cb && this.#orders[a]! < this.#orders[b]!);
  }

  #swap(a: number, b: number): void {
    [this.#costs[a], this.#costs[b]] = [this.#costs[b]!, this.#costs[a]!];
    [this.#orders[a], this.#orders[b]] = [this.#orders[b]!, this.#orders[a]!];
    [this.#items[a], this.#items[b]] = [this.#items[b]!, this.#items[a]!];
  }
}

/** A candidate's shaft: its tip, then each bend. */
function shaftOf(c: Candidate): Point[] {
  return [c.tip, ...(c.route ?? (c.bend === undefined ? [] : [c.bend]))];
}

/** A callout's lines, as given. */
function linesOf(c: Pick<Callout, "text">): readonly string[] {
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
function layoutsOf(c: Pick<Callout, "text" | "maxLines">): (readonly string[])[] {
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
function calloutProblem(c: Callout, step: number, mostWithin: number): string | undefined {
  const text: unknown = c.text;

  if (!isString(text) && !(linesWithin(text) && everyString(text))) {
    return `its text is a line, or a list of at most ${MOST_LINES} lines, each a string`;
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

  const within: unknown = c.within;

  if (within !== undefined && to === undefined) return "`within` is given with `to`, not `along`";

  if (within !== undefined && !(isNumber(within) && within >= 0 && within <= mostWithin)) {
    return `\`within\` is a distance in drawing units, from 0 to ${Number(mostWithin.toPrecision(6))}, ${MOST_WITHIN} in on paper`;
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

/** Whether a value is a list of no more lines than a note holds, read before its lines are. */
function linesWithin(value: unknown): value is readonly unknown[] {
  return Array.isArray(value) && value.length <= MOST_LINES;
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
  if (c.to !== undefined) {
    const [x, y] = c.to;
    const within = c.within ?? 0;
    const tips: { at: Point; cost: number }[] = [{ at: [x, y], cost: 0 }];

    if (within > 0) {
      for (const [ring, share] of RINGS.entries()) {
        for (let k = 0; k < RING_TIPS; k++) {
          // Each ring turned half a step from the last, so the tips do not line up.
          const angle = ((k + ring / 2) * 2 * Math.PI) / RING_TIPS;
          const r = within * share;
          tips.push({
            at: [x + Math.cos(angle) * r, y + Math.sin(angle) * r],
            cost: OFFSET_COST * r,
          });
        }
      }
    }

    return tips;
  }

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
    // The search's builder refuses to declare it: the view as given, which the leader's own checks
    // then judge.
    own = view;
  }

  made.set(view.id, own);

  return own;
}
