// What a reader of the plot would call a mistake in its text, which no rule of a file forbids:
// a text over another, a text that runs out of the outline it starts in, a text off the paper.
// `lint` holds the rules a file must meet. These are warnings about the picture.
import {
  blocksByKey,
  eachDrawn,
  mapPoint,
  referencedByKey,
  type LayerRef,
  type Matrix,
  type Referenced,
  type XrefDrawings,
} from "./blocks.ts";
import { callOf, type CallSite } from "./callsite.ts";
import { dimensionPicture, pictureTexts, isDimension } from "./dimensions.ts";
import { leaderBlock, leaderPicture } from "./leaders.ts";
import { outlineWithin } from "./leader-outline.ts";
import { leaderRepeats } from "./leader-walks.ts";
import { boxer, type Boxer } from "./extents.ts";
import { tableMeasures, tableParagraph, tablePicture, type TablePicture } from "./tables.ts";
import { tableCost } from "./table-walks.ts";
import type {
  Block,
  Drawing,
  Entity,
  Insert,
  Leader,
  LeaderStyle,
  Paragraph,
  Point,
  Table,
  TextStyle,
} from "./drawing.ts";
import { written } from "./format.ts";
import { layerKey } from "./layers.ts";
import { inStyle, measurer } from "./measure.ts";
import {
  layoutDimensionText,
  measured,
  paragraphInStyle,
  paragraphMeasurer,
} from "./paragraphs.ts";
import { paperInfo } from "./papers.ts";
import { READ_PAPER, type ReadPaperLayout } from "./picture-marks.ts";
import { shown, tableProblem } from "./rules.ts";
import { filled, Strings } from "./shape.ts";
import { visibility } from "./svg.ts";
import { isObjectOrArray, isString } from "./guards.ts";

/** The checks `inspectText` makes. `text-check-capped` says that it stopped short. */
export type TextRule =
  | "text-overlaps-text"
  | "text-leaves-boundary"
  | "text-off-paper"
  | "text-crossed-by-leader"
  | "text-check-capped";

/** What names a text, or the outline it left, among the entities of its space. */
export interface TextOccurrence {
  /** The index of the entity in its space. For what an insert draws, the insert's. */
  readonly entity: number;
  /** For the text of an insert's attribute, the attribute's tag. */
  readonly attribute?: string;
  /** The entity's `id`, when it has one. */
  readonly id?: string;
}

/** A warning about a text as it plots. */
export interface TextWarning extends Partial<TextOccurrence> {
  readonly rule: TextRule;
  readonly severity: "warning";
  readonly message: string;
  /** The layout the text is on. Missing for a text of model space. */
  readonly layout?: string;
  /** The layer the entity names. */
  readonly layer?: string;
  /**
   * The box around the text as it plots, and around the other text too when two overlap, or the
   * piece of a leader's shaft that passes through it, in the coordinates of its space: drawing
   * units in model space, paper units on a layout.
   */
  readonly bounds?: { readonly min: Point; readonly max: Point };
  /** The other text of an overlap, the closed polyline a text leaves, or the leader through it. */
  readonly other?: TextOccurrence;
  /** The call that drew the entity, when the drawing's builder recorded calls. */
  readonly call?: CallSite;
}

/** A text warning as it is made, a field at a time in the order it is given out. */
interface WarningMade {
  rule: TextRule;
  severity: "warning";
  message: string;
  layout?: string;
  entity?: number;
  attribute?: string;
  id?: string;
  layer?: string;
  bounds?: { readonly min: Point; readonly max: Point };
  other?: TextOccurrence;
  call?: CallSite;
}

export interface InspectOptions {
  /** Counts the layers whose `plot` is false too, as `toSVG` draws them with the same option. */
  readonly drawNoPlot?: boolean;
  /**
   * The drawing each xref stands for, by the xref's name, as `toSVG` takes them. The texts of the
   * drawings given for the drawing's own xrefs are checked, and not those of their attachments.
   */
  readonly xrefs?: XrefDrawings;
}

/** How far a text may reach into another, or past an outline, as a share of its height. */
const TOLERANCE = 0.1;

/**
 * The most work one drawing is checked for, counted in what the checks look at: each box the
 * grid looks at, the eight corners of two texts held against each other, each point of an
 * outline held against a text, eight times over for the four sides of its box, and `CROSSING` for
 * each piece of a leader's shaft held against a text. Each place of a leader counts its shafts'
 * points, one for each eight. The walk of an
 * insert counts `WALKED` for each block it enters and each item it reads there, and as much for
 * each 32 characters of a text it reads there, or of what a dimension's label reads, and of the
 * lines of a leader's note with their characters. Each insert
 * takes its first `FREE` of those steps free, and the walks of all of them as many more as one
 * walk of every block and xref would take.
 */
const MAX_WORK = 16_000_000;

/** What holding one piece of a leader's shaft against a text counts, against `MAX_WORK`. */
const CROSSING = 16;

/** The shortest value or list of points a call reads once, however many places share it. */
const LONG = 256;

/** What the walk of an insert counts for each step, against `MAX_WORK`. */
const WALKED = 16;

/** The steps the walk of each insert takes free of the limit. */
const FREE = 64;

/** A block that draws nothing `inspectText` looks at, which stands in for one. */
const NOTHING: Block = { name: "", entities: [] };

export type Box = readonly [minX: number, minY: number, maxX: number, maxY: number];

/** What draws a text or an outline, as `TextOccurrence` names it, with the entity's layer. */
interface Placed {
  readonly entity: number;
  readonly attribute: string | undefined;
  readonly id: string | undefined;
  readonly layer: string;
}

interface PlacedText extends Placed {
  readonly value: string;
  /** The point the text is justified to. */
  readonly at: Point;
  /** The box of its capitals: the baseline's start and end, then the top's end and start. */
  readonly corners: readonly Point[];
  /** The same box, smaller on every side by what a text may reach past an outline. */
  readonly inner: readonly Point[];
  readonly height: number;
  readonly box: Box;
  /** For a line of a leader's note, the place of that leader, as `Shaft.owner` names it. */
  readonly owner: number | undefined;
  /** Which place of an entity drew it, the same for every line of one paragraph. */
  readonly group: number;
}

/** A shaft of a leader where it is drawn: from its tip, through its bends, to its landing or note. */
interface Shaft extends Placed {
  /** Which place of a leader drew it, counted from 0 in its space. */
  readonly owner: number;
  readonly tip: Point;
  readonly end: Point;
  /**
   * Whether its end may point into a text, as the end of an old leader, which has no note of its
   * own, meets the text it names. A leader with a note or a block ends beside that.
   */
  readonly endPoints: boolean;
}

/** One straight piece of a leader's shaft. */
interface Piece {
  /** The index of its shaft. */
  readonly shaft: number;
  readonly from: Point;
  readonly to: Point;
  readonly box: Box;
}

interface Outline extends Placed {
  readonly points: readonly Point[];
  readonly area: number;
  readonly box: Box;
  /** True for a rectangle with level sides, which is its own box: most outlines are. */
  readonly upright: boolean;
}

/**
 * Looks at the text of a drawing as it plots, and warns about:
 *
 * - `text-overlaps-text`: two texts whose boxes overlap by more than a tenth of the smaller
 *   one's height. The warning is on the later text, and `other` names the earlier.
 * - `text-leaves-boundary`: a text whose point is inside a closed polyline, or on it, and
 *   whose box reaches more than a tenth of its height past the smallest such polyline, which
 *   `other` names: a note past the sheet's border, a label out of its room, a field out of
 *   its cell.
 * - `text-off-paper`: on a layout, a text whose box reaches that far past the paper.
 * - `text-crossed-by-leader`: a text that a leader's shaft passes through, from its tip through
 *   its bends to where it meets its landing or note, reaching more than a tenth of the text's
 *   height inside its box, when its tip is not within a tenth of the text's height of the box: a
 *   leader may point at a text. The box is around every line of a paragraph, so a tip anywhere in
 *   one, between its lines too, points at each line. An old leader, with no note of its own, may
 *   end at a text the same way; a leader with a note or a block ends beside it, and its end in
 *   another text is no excuse. The earliest such leader is named by `other`, and a leader never
 *   counts against its own note.
 *
 * A text's box is the one `measureText` gives: its capitals, turned and leaned as the text
 * is. A dimension's text counts as a text, where the dimension's picture puts it, and so does
 * each line of a leader's note. Only what plots counts, as in `toSVG`: nothing on a layer that is off, frozen or set not
 * to plot. Model space and each layout are looked at apart, and a layout's text is never held
 * against what a viewport shows. An insert counts for the texts, the attributes and the
 * closed polylines its block draws, where the insert puts them, and a text with no characters
 * but spaces is left out. Each text gets one warning of a rule at most.
 *
 * It never changes what `lint` reports or what `toDXF` writes. Its work is bounded: a drawing
 * with more text and outlines near each other than it checks gets one `text-check-capped`
 * warning, and the rest is not held against other texts or outlines. Like `toSVG`, it may
 * throw on a drawing `lint` reports an error for.
 */
export function inspectText(drawing: Drawing, options: InspectOptions = {}): TextWarning[] {
  return inspectWithin(drawing, options, MAX_WORK);
}

/**
 * Internal, not part of the library's interface: whether the caller wants to hear about a text or
 * a leader, by its space, `layout` undefined for model space, and by the entity as a warning names
 * it: its index in its space, with `attribute` for an insert's attribute text.
 */
export type TextConcerns = (layout: string | undefined, at: TextOccurrence) => boolean;

/**
 * Internal, not part of the library's interface: `inspectText` that makes only the warnings that
 * concern the caller. A text gets a warning for each text before it that it overlaps and each
 * leader through it, where the text or the other concerns the caller, so a warning the caller
 * wants is never hidden by another; the rules about the text alone warn only for a text that
 * concerns it.
 */
export function inspectTextConcerning(
  drawing: Drawing,
  options: InspectOptions,
  concerns: TextConcerns,
): TextWarning[] {
  return inspectWithin(drawing, options, MAX_WORK, concerns);
}

/** `inspectText` with `most` units of work, and only what `concerns` says, when it is given. */
export function inspectWithin(
  drawing: Drawing,
  options: InspectOptions,
  most: number,
  concerns?: TextConcerns,
): TextWarning[] {
  const { tablesOf, hidden, frozen, styleOf, key } = visibility(drawing, options.drawNoPlot);
  const out: TextWarning[] = [];
  let work = 0;
  let capped = false;
  /** Where the checks are, put into words only once they stop there: an entity of a space. */
  const at = { insert: false, index: 0, space: "" };
  let stopped = "";

  /** Counts the cost of a step, and says whether there is room left to take it. */
  const spend = (cost: number, where?: string): boolean => {
    if (capped) return false;
    work += cost;
    capped = work > most;

    if (capped) stopped = where ?? `${at.insert ? "insert" : "entity"} #${at.index} of ${at.space}`;

    return !capped;
  };

  const walk = (cost: number): boolean => spend(cost * WALKED);
  const { measure, again: readAgain } = measurer();
  const paragraphs = paragraphMeasurer();
  /** The paragraphs, and the layouts of long values, whose lines a place has read. */
  const expanded = new WeakSet<object>();
  /**
   * Whether each value of `LONG` characters or more holds only spaces, read once. One that took
   * the place of another, as `Strings` keeps them, is read again and paid for by its length,
   * and past the limit counts as blank, so nothing is kept of it.
   */
  const blanks = new Strings<boolean>();

  const blank = (value: string, where?: string): boolean => {
    if (value.length < LONG) return value.trim() === "";

    // Past the limit a long value is not looked up, which compares it with another.
    if (capped) return true;
    const known = blanks.get(value);

    if (known !== undefined) return known;

    if (blanks.clashes(value) && !spend(Math.floor(value.length / 32), where)) return true;
    const found = value.trim() === "";
    blanks.set(value, found);

    return found;
  };

  const allBlocks = blocksByKey(drawing.blocks);
  const referenced = referencedByKey(drawing, options.xrefs);

  const { blocks, xrefs, steps } = looked(allBlocks, referenced, hidden, frozen, (value) =>
    blank(value, "the texts of the blocks"),
  );

  /**
   * Every block of each xref the walk follows, as `toSVG` finds a leader's block in: the walk's
   * own are cut to what the checks keep, which leaves a block of linework empty.
   */
  const xrefBlocks = new Map<Referenced, ReadonlyMap<string, Block>>();

  for (const [name, cut] of xrefs) {
    const whole = referenced.get(name);

    if (whole) xrefBlocks.set(cut, whole.blocks);
  }

  /** The steps the walks have left free of the limit, besides each insert's own. */
  let pool = steps;
  /** The outline of each long list of points no insert maps, worked out once however many hold it. */
  const outlined = new WeakMap<object, Pick<Outline, "points" | "area" | "box" | "upright">>();

  const outlineOf = (
    points: readonly Point[],
  ): Pick<Outline, "points" | "area" | "box" | "upright"> => {
    const area = Math.abs(shoelace(points));
    const box = boxOf(points);
    // A polygon that fills its box is the box.
    const upright = written(area) === written(2 * (box[2] - box[0]) * (box[3] - box[1]));

    return { points, area, box, upright };
  };

  /**
   * The lines of each leader's note that hold a character, as texts where its picture puts them,
   * and its shafts, each from its tip, worked out once, with what reading them again costs.
   */
  const repeats = leaderRepeats();

  interface LeaderParts {
    readonly style: LeaderStyle;
    readonly textStyle: TextStyle | undefined;
    /** The blocks its content block was found in. */
    readonly blocks: ReadonlyMap<string, Block>;
    readonly texts: Paragraph[];
    /** Whether it draws a note or a block of its own, which its shafts end beside. */
    readonly noted: boolean;
    readonly shafts: readonly (readonly Point[])[];
    /** What reading the note again costs, as `walk` counts it. */
    readonly cost: number;
    /** How many points the shafts hold. */
    readonly points: number;
  }

  const notes = new WeakMap<Leader, LeaderParts>();

  /** The box of each block a table's cell holds, by its drawing, boxed once for the call. */
  const blockBoxes = new Map<
    Drawing,
    {
      readonly box: Boxer;
      readonly known: Map<string, readonly [number, number, number, number] | undefined>;
    }
  >();

  const blockBoxOf = (
    of: Drawing,
    name: string,
  ): readonly [number, number, number, number] | undefined => {
    let held = blockBoxes.get(of);

    if (!held) {
      held = {
        box: boxer(
          of.textStyles,
          of.blocks,
          undefined,
          undefined,
          undefined,
          of.dimensionStyles,
          of.leaderStyles,
        ),
        known: new Map(),
      };
      blockBoxes.set(of, held);
    }

    const k = key(name);

    if (held.known.has(k)) return held.known.get(k);
    const found = held.box([{ kind: "insert", layer: "0", block: name, at: [0, 0] }]);
    held.known.set(k, found);

    return found;
  };

  /** The picture of each table, worked out once, with each cell paid for as it is read. */
  const tablePictures = new WeakMap<Table, TablePicture | undefined>();

  const tableOf = (table: Table, from: Referenced | undefined): TablePicture | undefined => {
    if (tablePictures.has(table)) return tablePictures.get(table);
    tablePictures.set(table, undefined);

    // Its cells are paid for before they are read. A table or a style the rules refuse draws
    // nothing, and is not read.
    if (!isString(table.style) || !walk(tableCost(table))) return undefined;
    const tables = tablesOf(from);
    const style = tables.tableStyles.get(key(table.style));

    if (style === undefined || tableProblem(table) !== undefined) return undefined;
    const drawingOf = from?.drawing ?? drawing;

    const picture = tablePicture(
      table,
      style,
      tableMeasures(
        (name) => (name === undefined ? undefined : tables.textStyles.get(key(name))),
        (name) => blockBoxOf(drawingOf, name),
      ),
    );

    tablePictures.set(table, picture);

    return picture;
  };

  /**
   * A leader's note, as the paragraph it is laid out as, where its picture holds it, and its
   * shafts as its picture draws them, each from its tip: the arrowhead draws the stretch from
   * there to where the shaft's line starts. Its content block is found in the drawing it is in,
   * `from` or this one, as `toSVG` finds it, so its far root starts past the block's far edge.
   */
  const noteOf = (
    leader: Leader,
    style: LeaderStyle,
    textStyle: TextStyle | undefined,
    from: Referenced | undefined,
  ): LeaderParts => {
    const inner = (from && xrefBlocks.get(from)) ?? allBlocks;
    const known = notes.get(leader);

    if (known?.style === style && known.textStyle === textStyle && known.blocks === inner) {
      return known;
    }

    const findBlock = (name: string) => inner.get(key(name));
    // A leader that shares its shafts or its note with another is read again, and paid for.
    const again = repeats(leader);
    const content = leaderBlock(leader, style);
    const block = isString(content) ? findBlock(content) : undefined;

    // A block in place of the note is placed by its outline, which is paid for as it is read the
    // first time, however many blocks share what it holds.
    if (
      (again > 0 && !walk(again)) ||
      (block !== undefined && outlineWithin(block, findBlock, spend) === undefined)
    ) {
      return {
        style,
        textStyle,
        blocks: inner,
        texts: [],
        noted: false,
        shafts: [],
        cost: 0,
        points: 0,
      };
    }

    const picture = leaderPicture(leader, style, textStyle, findBlock);
    const { note } = picture;
    const texts = note.value.trim() === "" ? [] : [note];

    // The picture draws each shaft that has a tip, the far root's once it has one, in order.
    const tips = [
      ...filled(leader.shafts),
      ...(picture.farConnection === undefined ? [] : filled(leader.farShafts)),
    ].flatMap((shaft) => filled(shaft).slice(0, 1));

    let points = 0;

    const shafts = picture.shafts.map((drawn, i) => {
      const tip = tips[i];
      const start = drawn[0];
      points += drawn.length + 1;

      if (tip === undefined || start === undefined) return drawn;
      const at: Point = [written(tip[0]), written(tip[1])];

      return at[0] === start[0] && at[1] === start[1] ? drawn : [at, ...drawn];
    });

    const result: LeaderParts = {
      style,
      textStyle,
      blocks: inner,
      texts,
      noted: texts.length > 0 || picture.block !== undefined,
      shafts,
      cost: Math.floor(note.value.length / 32),
      points,
    };

    notes.set(leader, result);

    return result;
  };

  const space = (entities: readonly Entity[], layout?: string, paper?: Box): void => {
    const texts: PlacedText[] = [];
    const outlines: Outline[] = [];
    const shafts: Shaft[] = [];
    const pieces: Piece[] = [];
    /** The places of leaders kept so far. */
    let leaders = 0;
    /** The places of entities that kept texts so far. */
    let groups = 0;

    /**
     * Keeps what the rules look at: a text with something to draw, a closed polyline, or a
     * leader's shafts. `owner` is the place of the leader whose note a text is.
     */
    const keep = (
      drawn: Exclude<Entity, Insert>,
      index: number,
      matrix?: Matrix,
      from?: Referenced,
      attribute?: string,
      made?: boolean,
      owner?: number,
    ): void => {
      const { id, layer } = entities[index]!;
      const place = (p: Point): Point => (matrix ? mapPoint(matrix, p) : p);
      const group = groups++;

      const keepText = (value: string, corners: readonly Point[], anchor?: () => Point): void => {
        const placed = matrix ? corners.map(place) : corners;
        const inner = innerBox(placed);

        if (!inner) return;
        texts.push({
          entity: index,
          attribute,
          id,
          layer,
          value,
          at: anchor ? anchor() : placed[0]!,
          corners: placed,
          inner: inner.corners,
          height: inner.height,
          box: boxOf(placed),
          owner,
          group,
        });
      };

      if (drawn.kind === "leader") {
        // Each line of a leader's note is a text where its picture puts it.
        const tables = tablesOf(from);
        const style = tables.leaderStyles.get(key(drawn.style));

        if (style === undefined) return;
        const named = drawn.textStyle ?? style.textStyle;
        const textStyle = named === undefined ? undefined : tables.textStyles.get(key(named));
        const note = noteOf(drawn, style, textStyle, from);

        // The note and the shafts are read again for each place they are drawn.
        if (!walk(note.cost) || !spend(Math.floor(note.points / 8))) return;
        const placing = leaders++;

        for (const text of note.texts) {
          keep(text, index, matrix, from, attribute, undefined, placing);
        }

        for (const listed of note.shafts) {
          const points = matrix ? listed.map(place) : listed;
          const tip = points[0];
          const end = points[points.length - 1];

          if (tip === undefined || end === undefined) continue;
          const shaft = shafts.length;
          shafts.push({
            entity: index,
            attribute,
            id,
            layer,
            owner: placing,
            tip,
            end,
            endPoints: !note.noted,
          });

          for (let i = 1; i < points.length; i++) {
            const piece = { shaft, from: points[i - 1]!, to: points[i]! };
            const box = boxOf([piece.from, piece.to]);

            // A point the picture cannot place, as of a leader the rules refuse, crosses nothing.
            if (box.every((n) => Number.isFinite(n))) pieces.push({ ...piece, box });
          }
        }

        return;
      }

      if (drawn.kind === "table") {
        // Each cell's text is a paragraph where the table's picture puts it.
        const picture = tableOf(drawn, from);

        if (picture === undefined) return;

        for (const text of picture.texts)
          keep(tableParagraph(drawn, text), index, matrix, from, attribute);

        return;
      }

      if (isDimension(drawn)) {
        // A dimension's text is a text where its picture puts it.
        const style = tablesOf(from).dimensionStyles.get(key(drawn.style));

        if (style === undefined) return;

        // Its style's prefix and suffix are read for each dimension that has the style.
        const reads =
          (style.prefix?.length ?? 0) +
          (style.suffix?.length ?? 0) +
          (drawn.text?.length ?? 0) +
          (drawn.textBelow?.length ?? 0);

        if (!walk(Math.floor(reads / 32))) return;
        const tables = tablesOf(from);

        const font =
          style.textStyle === undefined ? undefined : tables.textStyles.get(key(style.textStyle));

        // Each line of its texts is a text where its block's paragraph lays it out.
        for (const text of pictureTexts(dimensionPicture(drawn, style, font), font)) {
          for (const line of measured(text, layoutDimensionText(text)).lines) {
            if (line.value.trim() === "") continue;
            keepText(line.value, line.corners);
          }
        }

        return;
      }

      if (drawn.kind === "paragraph") {
        // Each line of a paragraph that draws a character is a text where its layout puts it.
        // Only the first place of a paragraph, of a value not laid out before, is free. Any other
        // pays first: by its value's length to lay a long value out again, and by its lines to
        // read them again.
        const paragraph = paragraphInStyle(drawn, styleOf(drawn, from));
        // A value the drawing does not hold, as an uneven insert makes of an attribute, is no
        // first place of anything.
        const again = made ? paragraphs.made(paragraph) : paragraphs.again(paragraph);

        if (again > 0 && !spend(again)) return;
        const layout = paragraphs.layout(paragraph);
        const repeated = again > 0 || made === true || expanded.has(drawn) || expanded.has(layout);
        expanded.add(drawn);
        expanded.add(layout);

        if (repeated && !walk(layout.lines.length)) return;

        for (const line of measured(paragraph, layout).lines) {
          keepText(line.value, line.corners);
        }

        return;
      }

      if (drawn.kind === "text") {
        const style = styleOf(drawn, from);
        const { corners } = measure(inStyle(drawn, style));
        keepText(drawn.value, corners, () => place(drawn.at));
      } else if (drawn.kind === "polyline") {
        if (matrix && !spend(Math.floor(drawn.points.length / 8))) return;
        const long = !matrix && drawn.points.length >= LONG;
        let found = long ? outlined.get(drawn.points) : undefined;

        if (!found) {
          const listed = filled(drawn.points);
          found = outlineOf(matrix ? listed.map(place) : listed);

          if (long) outlined.set(drawn.points, found);
        }

        if (!(found.area > 0)) return;
        outlines.push({ entity: index, attribute, id, layer, ...found });
      }
    };

    // A text whose value is no string, which `lint` refuses, draws nothing.
    const wanted = (e: Exclude<Entity, Insert>): boolean =>
      e.kind === "text" || e.kind === "paragraph"
        ? isString(e.value) && !blank(e.value)
        : isDimension(e) ||
          e.kind === "leader" ||
          e.kind === "table" ||
          (e.kind === "polyline" && e.closed && Array.isArray(e.points) && e.points.length > 2);

    const where = layout === undefined ? "model space" : `layout ${shown(layout)}`;
    filled(entities).forEach((entity, index) => {
      // Once the checks have stopped, no entity is read again.
      if (capped) return;
      at.insert = entity.kind === "insert";
      at.index = index;
      at.space = where;

      // Most entities are no insert, and are looked at without the walk an insert needs. A long
      // text that took the place of another of its length is read again, and paid for; `keep`
      // pays for a paragraph's.
      if (entity.kind !== "insert") {
        const value: unknown = entity.kind === "text" ? entity.value : undefined;

        if (isString(value) && value.length >= LONG && readAgain(value)) {
          if (!spend(Math.floor(value.length / 32))) return;
        }

        if (wanted(entity) && !hidden({ name: entity.layer })) keep(entity, index);

        return;
      }

      if (frozen({ name: entity.layer })) return;
      let free = FREE;

      const step = (cost: number): boolean => {
        if (capped) return false;
        const own = Math.min(free, cost);
        free -= own;
        const pooled = Math.min(pool, cost - own);
        pool -= pooled;

        return own + pooled === cost || walk(cost - own - pooled);
      };

      eachDrawn(
        entity,
        blocks,
        frozen,
        (drawn, placement) => {
          // A text is read for each place it is drawn, blank or not, so it is paid for first.
          if (
            (drawn.kind === "text" || drawn.kind === "paragraph") &&
            isString(drawn.value) &&
            !step(Math.floor(drawn.value.length / 32))
          ) {
            return;
          }

          if (!wanted(drawn) || hidden(placement.layer)) return;
          keep(drawn, index, placement.matrix, placement.from, placement.attribute, placement.made);
        },
        xrefs,
        step,
        key,
      );
    });

    /**
     * Adds a warning. Its message quotes texts, tags and names, `quoted` characters in all, and
     * holds them, so it pays a unit for each before it is put into words. Its bounds hold the
     * text, the other text of an overlap, and the points `reach` names.
     */
    const warn = (
      rule: TextRule,
      text: PlacedText,
      message: () => string,
      quoted: number,
      other?: Placed,
      reach?: readonly Point[],
    ): void => {
      if (!spend(quoted)) return;
      let box = text.box;

      if (other && isPlacedText(other)) box = boxOf([...text.corners, ...other.corners]);
      else if (reach) box = boxOf([...text.corners, ...reach]);

      const call = callOf(entities, text.entity);
      const warning: WarningMade = { rule, severity: "warning", message: message() };

      if (layout !== undefined) warning.layout = layout;
      warning.entity = text.entity;

      if (text.attribute !== undefined) warning.attribute = text.attribute;

      if (text.id !== undefined) warning.id = text.id;
      warning.layer = text.layer;

      warning.bounds = {
        min: [written(box[0]), written(box[1])],
        max: [written(box[2]), written(box[3])],
      };

      if (other !== undefined) warning.other = occurrence(other);

      if (call !== undefined) warning.call = call;
      out.push(warning);
    };

    /**
     * Whether each text and each shaft concerns the caller, asked once each when `concerns` is
     * given, with whether any of the space does: a text that does not looks only for those that do.
     */
    const textConcerned = concerns && texts.map((t) => concerns(layout, occurrence(t)));
    const shaftConcerned = concerns && shafts.map((s) => concerns(layout, occurrence(s)));
    const anyText = textConcerned?.includes(true) ?? true;
    const anyShaft = shaftConcerned?.includes(true) ?? true;

    const nearText = grid(
      texts.map((t) => t.box),
      spend,
    );

    const nearOutline = grid(
      outlines.map((o) => o.box),
      spend,
    );

    /**
     * The texts before this one that it overlaps, in order: the earliest alone, or with `concerns`
     * each of those that concern the caller, or every one when this one does.
     */
    const overlapped = (text: PlacedText, index: number, mine: boolean): PlacedText[] => {
      const found: number[] = [];
      nearText(
        text.box,
        (other) => {
          if (
            (concerns !== undefined || found.length === 0 || other < found[0]!) &&
            (mine || textConcerned?.[other] === true) &&
            spend(8) &&
            overlap(text, texts[other]!)
          ) {
            if (concerns === undefined) found[0] = other;
            else found.push(other);
          }
        },
        index,
      );

      // The grid gives each cell's texts in order, but the cells one after another.
      return found.sort((a, b) => a - b).map((i) => texts[i]!);
    };

    const nearPiece = grid(
      pieces.map((p) => p.box),
      spend,
    );

    /**
     * For each text, the box a leader may point into it by: around every line its entity's place
     * drew, so a tip anywhere in a paragraph, between its lines too, points at all of them.
     */
    const aimed: Aimed[] = [];

    for (let first = 0; first < texts.length;) {
      const group = texts[first]!.group;
      let last = first + 1;

      while (last < texts.length && texts[last]!.group === group) last++;
      const box = around(texts, first, last);

      for (let i = first; i < last; i++) aimed.push(box);
      first = last;
    }

    /**
     * The earliest piece of a leader's shaft that passes through the text, of a leader that does
     * not point into its paragraph, nor end in it with no note of its own, and whose note it is
     * not; of a leader that concerns the caller unless the text does.
     */
    const crossing = (text: PlacedText, index: number, mine: boolean): Piece[] => {
      let by = -1;
      /** With `concerns`, the earliest piece through the text of each place of a leader. */
      const byLeader = new Map<number, number>();

      nearPiece(text.box, (other) => {
        if (by >= 0 && other > by) return;
        const piece = pieces[other]!;
        const shaft = shafts[piece.shaft]!;
        const earlier = byLeader.get(shaft.owner);

        if (earlier !== undefined && earlier < other) return;

        if (shaft.owner === text.owner || !(mine || shaftConcerned?.[piece.shaft] === true)) return;

        if (!spend(CROSSING)) return;

        const aim = aimed[index]!;
        const into = (p: Point): boolean => holds(aim.box, p) || holds(aim.grown, p);

        if (
          !into(shaft.tip) &&
          !(shaft.endPoints && into(shaft.end)) &&
          reachesInto(text.inner, piece.from, piece.to)
        ) {
          if (concerns === undefined) by = other;
          else byLeader.set(shaft.owner, other);
        }
      });

      if (concerns === undefined) return by < 0 ? [] : [pieces[by]!];

      return [...byLeader.values()].sort((a, b) => a - b).map((i) => pieces[i]!);
    };

    /** The smallest closed polyline the text's point is in, when the text runs past it. */
    const left = (text: PlacedText): Outline | undefined => {
      let around: Outline | undefined;
      nearOutline([text.at[0], text.at[1], text.at[0], text.at[1]], (other) => {
        const outline = outlines[other]!;

        if (around && around.area <= outline.area) return;

        // The grid finds an outline by its box, which settles it for a rectangle.
        if (outline.upright || (spend(outline.points.length) && inside(text.at, outline.points))) {
          around = outline;
        }
      });

      // A search cut short may have missed the smallest, so it judges nothing.
      if (!around || capped) return undefined;

      if (around.upright) return boxed(text.inner, around.box) ? undefined : around;

      return spend(8 * around.points.length) && !within(text.inner, around.points)
        ? around
        : undefined;
    };

    texts.forEach((text, index) => {
      at.insert = entities[text.entity]!.kind === "insert";
      at.index = text.entity;
      const mine = textConcerned?.[index] ?? true;
      const overs = capped || !(mine || anyText) ? [] : overlapped(text, index, mine);

      for (const over of overs) {
        warn(
          "text-overlaps-text",
          text,
          () =>
            `${named(text)} plots over ${named(over, false)}. Move one of them or make it shorter`,
          quotes(text) + quotes(over),
          over,
        );
      }

      const around = capped || !mine ? undefined : left(text);

      if (around) {
        warn(
          "text-leaves-boundary",
          text,
          () =>
            `${named(text)} starts inside a closed polyline and runs past it. Make it shorter, break it into lines that measureText says fit, or move it`,
          quotes(text),
          around,
        );
      }

      if (mine && paper && !boxed(text.inner, paper)) {
        warn(
          "text-off-paper",
          text,
          () =>
            `${named(text)} runs off the paper of layout ${shown(layout)}, which is ${paper[2]} by ${paper[3]}`,
          quotes(text) + (layout?.length ?? 0),
        );
      }

      const throughs = capped || !(mine || anyShaft) ? [] : crossing(text, index, mine);

      for (const through of throughs) {
        warn(
          "text-crossed-by-leader",
          text,
          () => `A leader passes through ${named(text, false)}. Move the text or the leader`,
          quotes(text),
          shafts[through.shaft],
          [through.from, through.to],
        );
      }
    });
  };

  if (Array.isArray(drawing.entities)) space(drawing.entities);

  for (const layout of filled(drawing.layouts)) {
    if (!Array.isArray(layout?.entities)) continue;
    // SAFETY: only the picture of a read sets `READ_PAPER`, as the layout's own paper, which
    // `toSVG` plots it on; no caller can name it.
    const own = (layout as ReadPaperLayout)[READ_PAPER];
    const paper = own ?? (isString(layout.paper) ? paperInfo(layout.paper) : undefined);
    space(layout.entities, layout.name, paper && [0, 0, paper.width, paper.height]);
  }

  if (capped) {
    out.push({
      rule: "text-check-capped",
      severity: "warning",
      message: `The drawing draws more text and closed polylines, or holds more near each other, than inspectText checks: it stopped short at ${stopped}, so a text from there on may overlap another or leave its outline with no warning`,
    });
  }

  return out;
}

/** What the walk of an insert reads, as `looked` leaves it. */
interface Looked {
  readonly blocks: ReadonlyMap<string, Block>;
  readonly xrefs: ReadonlyMap<string, Referenced>;
  /** The steps one walk of every block and every xref's model space takes. */
  readonly steps: number;
}

/**
 * The blocks and the xrefs as the walk of an insert finds them, each holding only what the
 * checks can keep: a text with something to draw, a dimension, a closed polyline, an attribute
 * definition, and an insert of a block or an xref that holds any of these, itself or through what
 * it inserts. What is on a layer of its own that is hidden is left out wherever it is placed, and
 * so is an insert on one that is frozen. A block left with nothing stands as one that draws
 * nothing. The walk then pays only for what the checks look at.
 */
function looked(
  blocks: ReadonlyMap<string, Block>,
  xrefs: ReadonlyMap<string, Referenced>,
  hidden: (layer: LayerRef) => boolean,
  frozen: (layer: LayerRef) => boolean,
  blank: (value: string) => boolean,
): Looked {
  let steps = 0;

  /** Whether the checks may keep an entity that is no insert, as `wanted` judges it. */
  const kept = (e: Exclude<Entity, Insert>): boolean => {
    switch (e.kind) {
      case "text":
      case "paragraph":
        return isString(e.value) && !blank(e.value);
      case "polyline":
        return Boolean(e.closed) && Array.isArray(e.points) && e.points.length > 2;
      case "linear-dimension":
      case "aligned-dimension":
      case "radius-dimension":
      case "diameter-dimension":
      case "jogged-radius-dimension":
      case "angular-dimension":
      case "arc-length-dimension":
      case "ordinate-dimension":
      case "leader":
      case "table":
        return true;
      default:
        return false;
    }
  };

  /** A drawing's blocks, or an xref's model space, with what the checks keep and its inserts. */
  interface Read {
    readonly entities: Entity[];
    /** The key of each insert's block, by its index in `entities`. */
    readonly inserts: Map<number, string>;
    /** Whether it holds something the checks keep, apart from its inserts. */
    draws: boolean;
  }

  const read = (list: readonly Entity[], of: Referenced | undefined): Read => {
    const out: Read = { entities: [], inserts: new Map(), draws: false };

    for (const e of filled(list)) {
      // An item that is no object, as a drawing made by hand may hold, is left for the walk to
      // read as it did.
      if (!isObjectOrArray(e)) {
        out.entities.push(e);
        continue;
      }

      // An entity on a layer of its own hides as that layer does, wherever it is placed.
      const layer: unknown = e.layer;

      const own =
        isString(layer) && layer !== "0" ? (of ? { name: layer, of } : { name: layer }) : undefined;

      if (e.kind === "insert") {
        const name: unknown = e.block;

        if (!isString(name) || (own && frozen(own))) continue;
        out.inserts.set(out.entities.length, layerKey(name));
        out.entities.push(e);
      } else if (kept(e) && !(own && hidden(own))) {
        out.draws = true;
        out.entities.push(e);
      }
    }

    return out;
  };

  /**
   * The blocks of one drawing that draw something the checks keep, given which xrefs do, with
   * each block's entities cut to those.
   */
  const settle = (
    within: ReadonlyMap<string, Block>,
    of: Referenced | undefined,
    xrefDraws: (key: string) => boolean,
  ): Map<string, Block> => {
    const reads = new Map<Block, Read>();
    // A list that many blocks share is read once, and so are the keys it inserts.
    const lists = new Map<unknown, Read>();
    const holders = new Map<Read, Block[]>();
    const insertedBy = new Map<string, Read[]>();
    const toXref = new Set<Read>();
    const defined = new Map<unknown, boolean>();
    const drawing = new Set<Block>();

    for (const block of within.values()) {
      let found = lists.get(block.entities);

      if (!found) {
        lists.set(block.entities, (found = read(block.entities, of)));
        holders.set(found, []);

        for (const key of new Set(found.inserts.values())) {
          if (!within.has(key) && xrefDraws(key)) toXref.add(found);
          const by = insertedBy.get(key);

          if (by) by.push(found);
          else insertedBy.set(key, [found]);
        }
      }

      reads.set(block, found);
      holders.get(found)!.push(block);
      let definitions = defined.get(block.attributes);

      if (definitions === undefined) {
        defined.set(block.attributes, (definitions = filled(block.attributes).length > 0));
      }

      if (found.draws || definitions || toXref.has(found)) drawing.add(block);
    }

    const keys = new Map<Block, string>();

    for (const [key, block] of within) keys.set(block, key);
    // Each list that inserts a block that draws is reached once, with every block that holds it.
    const reached = new Set<Read>();

    for (const block of drawing) {
      for (const found of insertedBy.get(keys.get(block)!) ?? []) {
        if (reached.has(found)) continue;
        reached.add(found);

        for (const by of holders.get(found)!) drawing.add(by);
      }
    }

    const draws = (key: string): boolean => {
      const block = within.get(key);

      return block ? drawing.has(block) : xrefDraws(key);
    };

    const out = new Map<string, Block>();
    const placings = new Map<Read, Entity[]>();
    // What many blocks share is walked free of the limit once.
    const counted = new Set<unknown>();

    const count = (list: readonly unknown[] | undefined, steps: () => number): number => {
      if (counted.has(list)) return 0;
      counted.add(list);

      return steps();
    };

    for (const [key, block] of within) {
      if (!drawing.has(block)) {
        out.set(key, NOTHING);
        continue;
      }

      const found = reads.get(block)!;
      let placed = placings.get(found);

      if (!placed) {
        const { entities, inserts } = found;
        placed = entities.filter((_, i) => !inserts.has(i) || draws(inserts.get(i)!));
        placings.set(found, placed);
      }

      out.set(key, { ...block, entities: placed });
      const listed = placed;
      steps +=
        1 +
        count(listed, () => listed.length + characters(listed)) +
        count(block.attributes, () => filled(block.attributes).length);
    }

    return out;
  };

  // An xref's model space, read once for each drawing given, and walked without xrefs of its own:
  // the checks read the drawings given for the drawing's own xrefs, and none they attach.
  const done = new Map<Drawing, Referenced | undefined>();
  const outXrefs = new Map<string, Referenced>();

  for (const [key, xref] of xrefs) {
    if (!done.has(xref.drawing)) {
      const entities: Entity[] = [];

      const of: Referenced = {
        name: xref.name,
        drawing: { ...xref.drawing, entities },
        blocks: xref.blocks,
        xrefs: new Map(),
      };

      const inner = settle(xref.blocks, of, () => false);
      const space = read(xref.drawing.entities, of);
      space.entities.forEach((e, i) => {
        const placed = space.inserts.get(i);

        if (placed === undefined || (inner.get(placed) ?? NOTHING) !== NOTHING) entities.push(e);
      });
      steps += 1 + entities.length + characters(entities);
      done.set(xref.drawing, entities.length > 0 ? { ...of, blocks: inner } : undefined);
    }

    const found = done.get(xref.drawing);

    if (found) outXrefs.set(key, { ...found, name: xref.name });
  }

  const out = settle(blocks, undefined, (key) => outXrefs.has(key));

  return { blocks: out, xrefs: outXrefs, steps };
}

/** The steps the walk counts for the lengths of the texts among some entities. */
function characters(entities: readonly Entity[]): number {
  let steps = 0;

  for (const e of entities) {
    if ((e?.kind === "text" || e?.kind === "paragraph") && isString(e.value)) {
      steps += Math.floor(e.value.length / 32);
    }
  }

  return steps;
}

function occurrence({ entity, attribute, id }: Placed): TextOccurrence {
  const at: TextOccurrence = attribute === undefined ? { entity } : { entity, attribute };

  return id === undefined ? at : { ...at, id };
}

function isPlacedText(placed: Placed): placed is PlacedText {
  return "corners" in placed;
}

/** The characters `named` quotes. */
function quotes(text: PlacedText): number {
  return text.value.length + (text.attribute?.length ?? 0);
}

/** A text by its value, and by its tag when it is an attribute. */
function named(text: PlacedText, first = true): string {
  const what = text.attribute === undefined ? "text" : `attribute ${shown(text.attribute)}`;

  return `${first ? what[0]!.toUpperCase() + what.slice(1) : what} ${shown(text.value)}`;
}

/**
 * A text's box made smaller on every side by what a text may reach past an outline, with the
 * text's height in the picture, or undefined for a box with no length or no height.
 */
function innerBox(
  corners: readonly Point[],
): { corners: readonly Point[]; height: number } | undefined {
  const c0 = corners[0]!;
  const c1 = corners[1]!;
  const c2 = corners[2]!;
  const c3 = corners[3]!;
  const alongX = c1[0] - c0[0];
  const alongY = c1[1] - c0[1];
  const upX = c3[0] - c0[0];
  const upY = c3[1] - c0[1];
  const length = Math.hypot(alongX, alongY);
  const side = Math.hypot(upX, upY);
  // The distance from the baseline to the top of a capital, whatever the text's lean.
  const height = Math.abs(alongX * upY - alongY * upX) / length;

  if (!(length > 0 && height > 0 && Number.isFinite(length + side))) return undefined;
  const a = Math.min(TOLERANCE * height, length / 2) / length;
  const u = Math.min(TOLERANCE, 1 / 2);
  // The part of the up side square to the baseline, as long as the height. The baseline is made a
  // unit first, so that no length is squared and a long one stays finite.
  const ex = alongX / length;
  const ey = alongY / length;
  const slide = ex * upX + ey * upY;
  const crossX = upX - slide * ex;
  const crossY = upY - slide * ey;

  const move = (p: Point, i: number, j: number): Point => [
    p[0] + i * a * alongX + j * u * crossX,
    p[1] + i * a * alongY + j * u * crossY,
  ];

  return {
    corners: [move(c0, 1, 1), move(c1, -1, 1), move(c2, -1, -1), move(c3, 1, -1)],
    height,
  };
}

function boxOf(points: readonly Point[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;

    if (p[0] < minX) minX = p[0];

    if (p[0] > maxX) maxX = p[0];

    if (p[1] < minY) minY = p[1];

    if (p[1] > maxY) maxY = p[1];
  }

  return [minX, minY, maxX, maxY];
}

/** Twice the area of a polygon, positive when its points run counterclockwise. */
function shoelace(points: readonly Point[]): number {
  let sum = 0;

  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }

  return sum;
}

/** Whether two texts' boxes overlap by more than the tolerance, along every side of both. */
function overlap(a: PlacedText, b: PlacedText): boolean {
  const tolerance = TOLERANCE * Math.min(a.height, b.height);

  // A box is a parallelogram, so two sides of each give every direction across both.
  for (let side = 0; side < 4; side++) {
    const corners = side < 2 ? a.corners : b.corners;
    const p = corners[side % 2]!;
    const q = corners[(side % 2) + 1]!;
    const nx = q[1] - p[1];
    const ny = p[0] - q[0];
    const size = Math.hypot(nx, ny);
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;

    for (let i = 0; i < 4; i++) {
      const along = (a.corners[i]![0] * nx + a.corners[i]![1] * ny) / size;

      if (along < a0) a0 = along;

      if (along > a1) a1 = along;
      const other = (b.corners[i]![0] * nx + b.corners[i]![1] * ny) / size;

      if (other < b0) b0 = other;

      if (other > b1) b1 = other;
    }

    if (!(Math.min(a1, b1) - Math.max(a0, b0) > tolerance)) return false;
  }

  return true;
}

/** Whether every point is in a box, or on its edge. */
function boxed(points: readonly Point[], box: Box): boolean {
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;

    if (p[0] < box[0] || p[0] > box[2] || p[1] < box[1] || p[1] > box[3]) return false;
  }

  return true;
}

/**
 * A point in the frame of a text's box, a parallelogram from its first corner: how far along the
 * baseline and how far up the side, each 0 to 1 inside it. Undefined for a box with no area.
 */
function framed(box: readonly Point[]): ((p: Point) => Point) | undefined {
  const o = box[0]!;
  const ux = box[1]![0] - o[0];
  const uy = box[1]![1] - o[1];
  const vx = box[3]![0] - o[0];
  const vy = box[3]![1] - o[1];
  const det = ux * vy - uy * vx;

  if (!(det !== 0 && Number.isFinite(det))) return undefined;

  return (p) => {
    const dx = p[0] - o[0];
    const dy = p[1] - o[1];

    return [(dx * vy - dy * vx) / det, (ux * dy - uy * dx) / det];
  };
}

/** Where a leader's tip points into the lines of one place of an entity: in either box. */
interface Aimed {
  /** Around every line, in the frame of the first. */
  readonly box: readonly Point[];
  /**
   * The same, larger on every side by a tenth of the height, measured as `innerBox` measures it,
   * so a lean moves no edge sideways. Its slanted sides lean less, so `box` holds what it leaves.
   */
  readonly grown: readonly Point[];
}

/**
 * The box around the texts from `first` up to `last`, the lines of one place of an entity, in the
 * frame of the first's: from the least to the most of their corners along its baseline and up its
 * side, and that box grown by what a text may reach past an outline, a tenth of its height.
 */
function around(texts: readonly PlacedText[], first: number, last: number): Aimed {
  const lead = texts[first]!;
  const frame = framed(lead.corners);

  if (!frame) return { box: lead.corners, grown: lead.corners };
  let minS = Infinity;
  let minT = Infinity;
  let maxS = -Infinity;
  let maxT = -Infinity;

  for (let i = first; i < last; i++) {
    for (const corner of texts[i]!.corners) {
      const [s, t] = frame(corner);
      minS = Math.min(minS, s);
      minT = Math.min(minT, t);
      maxS = Math.max(maxS, s);
      maxT = Math.max(maxT, t);
    }
  }

  const o = lead.corners[0]!;
  const ux = lead.corners[1]![0] - o[0];
  const uy = lead.corners[1]![1] - o[1];
  const vx = lead.corners[3]![0] - o[0];
  const vy = lead.corners[3]![1] - o[1];
  const at = (s: number, t: number): Point => [o[0] + s * ux + t * vx, o[1] + s * uy + t * vy];
  const reach = TOLERANCE * lead.height;
  // Along the baseline at the start and end, and square to it at the top and bottom, as
  // `innerBox` measures, so a lean moves no edge sideways.
  const e: Point = [ux / Math.hypot(ux, uy), uy / Math.hypot(ux, uy)];
  const slide = e[0] * vx + e[1] * vy;
  const crossX = vx - slide * e[0];
  const crossY = vy - slide * e[1];
  const cross = Math.hypot(crossX, crossY);
  const a: Point = [reach * e[0], reach * e[1]];
  const c: Point = [(reach * crossX) / cross, (reach * crossY) / cross];

  const move = (p: Point, i: number, j: number): Point => [
    p[0] + i * a[0] + j * c[0],
    p[1] + i * a[1] + j * c[1],
  ];

  const box = [at(minS, minT), at(maxS, minT), at(maxS, maxT), at(minS, maxT)];

  return {
    box,
    grown: [move(box[0]!, -1, -1), move(box[1]!, 1, -1), move(box[2]!, 1, 1), move(box[3]!, -1, 1)],
  };
}

/** Whether a point is in a text's box, or on its edge, within what the arithmetic can tell. */
function holds(box: readonly Point[], p: Point): boolean {
  const at = framed(box)?.(p);

  if (!at) return false;
  const slack = 1e-9;

  return at[0] >= -slack && at[0] <= 1 + slack && at[1] >= -slack && at[1] <= 1 + slack;
}

/** Whether the segment from `a` to `b` reaches inside a text's box, past its edges. */
function reachesInto(box: readonly Point[], a: Point, b: Point): boolean {
  const frame = framed(box);

  if (!frame) return false;
  const p = frame(a);
  const q = frame(b);
  // The share of the way from `a` to `b` where it is inside, cut down by each pair of sides.
  let enters = 0;
  let leaves = 1;

  for (let axis = 0; axis < 2; axis++) {
    const from = p[axis]!;
    const step = q[axis]! - from;

    if (step === 0) {
      if (!(from > 0 && from < 1)) return false;
      continue;
    }

    enters = Math.max(enters, ((step > 0 ? 0 : 1) - from) / step);
    leaves = Math.min(leaves, ((step > 0 ? 1 : 0) - from) / step);
  }

  return enters < leaves;
}

/** Which side of the line from `a` to `b` the point `p` is on: positive on its left. */
export function side(a: Point, b: Point, p: Point): number {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

/** Whether a point is inside a polygon. A point on its outline is. */
function inside(p: Point, polygon: readonly Point[]): boolean {
  const x = p[0];
  const y = p[1];
  let odd = false;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;

    if (
      (a[0] < b[0] ? a[0] <= x && x <= b[0] : b[0] <= x && x <= a[0]) &&
      (a[1] < b[1] ? a[1] <= y && y <= b[1] : b[1] <= y && y <= a[1])
    ) {
      // On the side itself, within what the arithmetic can tell.
      const reach = Math.hypot(b[0] - a[0], b[1] - a[1]);

      if (Math.abs(side(a, b, p)) <= 1e-9 * reach * Math.max(1, reach)) return true;
    }

    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) {
      odd = !odd;
    }
  }

  return odd;
}

/** Whether a box lies wholly in a polygon, which may be concave. Touching its outline is in. */
function within(box: readonly Point[], polygon: readonly Point[]): boolean {
  for (let j = 0; j < box.length; j++) if (!inside(box[j]!, polygon)) return false;

  // Every corner is in, so the box is out only where the outline cuts through one of its sides.
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;

    for (let j = 0; j < box.length; j++) {
      const c = box[j]!;
      const d = box[(j + 1) % box.length]!;

      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return false;
    }
  }

  return true;
}

/** The most cells one box is filed under. A larger box is held against every other. */
const MAX_CELLS = 64;

/** The most cells a grid has each way. */
const SPAN = 1024;

/**
 * Files boxes in a grid of cells about their own size, and gives a function that calls `found`
 * with the index of each box below `below` that may touch a given box, once each. It spends
 * one for each box it looks at, and stops when `spend` says there is no room left.
 */
export function grid(
  boxes: readonly Box[],
  spend: (cost: number) => boolean,
): (box: Box, found: (index: number) => void, below?: number) => void {
  if (boxes.length === 0) return () => {};

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let width = 0;
  let height = 0;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;

    if (b[0] < minX) minX = b[0];

    if (b[1] < minY) minY = b[1];

    if (b[2] > maxX) maxX = b[2];

    if (b[3] > maxY) maxY = b[3];
    width += b[2] - b[0];
    height += b[3] - b[1];
  }

  // A cell is as large as the boxes are on average, and no smaller than the grid allows over
  // the space the boxes span.
  const cellX = Math.max(width / boxes.length, (maxX - minX) / SPAN) || 1;
  const cellY = Math.max(height / boxes.length, (maxY - minY) / SPAN) || 1;

  const column = (x: number): number =>
    Math.max(0, Math.min(SPAN - 1, Math.floor((x - minX) / cellX)));

  const row = (y: number): number =>
    Math.max(0, Math.min(SPAN - 1, Math.floor((y - minY) / cellY)));

  // Each cell holds its boxes in the order of their indexes, and so does `large`.
  const cells = new Map<number, number[]>();
  const large: number[] = [];

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;
    const x0 = column(b[0]);
    const x1 = column(b[2]);
    const y0 = row(b[1]);
    const y1 = row(b[3]);

    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) {
      large.push(i);
      continue;
    }

    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const filed = cells.get(x * SPAN + y);

        if (filed) filed.push(i);
        else cells.set(x * SPAN + y, [i]);
      }
    }
  }

  // The last query that looked at each box, so that a box in two cells is found once.
  const seen = new Int32Array(boxes.length);
  let query = 0;

  return (b, found, below = boxes.length) => {
    query++;

    /** Looks at a box, and says whether there is room to go on. */
    const look = (index: number): boolean => {
      if (!spend(1)) return false;

      if (seen[index] !== query) {
        seen[index] = query;
        const o = boxes[index]!;

        if (o[0] <= b[2] && o[2] >= b[0] && o[1] <= b[3] && o[3] >= b[1]) found(index);
      }

      return true;
    };

    for (let i = 0; i < large.length && large[i]! < below; i++) if (!look(large[i]!)) return;

    // A box outside the grid touches nothing that is filed in it.
    if (b[2] < minX || b[0] > maxX || b[3] < minY || b[1] > maxY) return;
    const x0 = column(b[0]);
    const x1 = column(b[2]);
    const y0 = row(b[1]);
    const y1 = row(b[3]);

    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) {
      for (let i = 0; i < below; i++) if (!look(i)) return;

      return;
    }

    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const filed = cells.get(x * SPAN + y);

        if (!filed) continue;

        for (let i = 0; i < filed.length && filed[i]! < below; i++) if (!look(filed[i]!)) return;
      }
    }
  };
}
