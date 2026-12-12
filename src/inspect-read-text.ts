// `inspectText` for a file a reader read: what an edit adds or moves is held against the firm's
// text and against itself, as the file's picture draws both.
import type { Entity, Units } from "./drawing.ts";
import {
  inspectTextConcerning,
  inspectTextWith,
  type TextOccurrence,
  type TextWarning,
} from "./inspect.ts";
import type { PaperScale } from "./paper.ts";
import type { DrawingRead } from "./read/model.ts";
import { pictureDrawing, UNITS, type UnderlayPageSizes, type XrefReads } from "./read/picture.ts";

/** The kinds of read entity that are dimensions, whose picture is an insert of lines. */
const DIMENSIONS: ReadonlySet<string> = new Set([
  "dimension",
  "radial-dimension",
  "angular-dimension",
  "ordinate-dimension",
  "arc-length-dimension",
]);

export interface ReadTextOptions {
  /** Judge the tips of the leaders in `handles`, or all leaders if omitted. */
  readonly checkLeaderTips?: boolean;
  /** Maximum gap in inches on paper. Defaults to 0.05. */
  readonly leaderTipTolerance?: number;
  /** Also warn when a paper multileader's mask screens linework in a viewport. */
  readonly warnOnScreening?: boolean;
  /**
   * The handles of the entities to judge, such as those an edit adds or moves. A warning is kept
   * when its text, the other text of an overlap or the leader that passes through it is one of
   * them. Missing, every text of model space and of each layout is judged.
   */
  readonly handles?: ReadonlySet<string>;
  /**
   * Of `handles`, the inserts that were drawn as they stand, such as those an edit adds: the
   * collisions inside one of them, between its block's texts, leaders and outlines, are theirs.
   * Inside any other insert of `handles`, as one an edit moves, they are its block's own layout,
   * and only an attribute `handles` names itself takes part in them.
   */
  readonly drawn?: ReadonlySet<string>;
  /**
   * New entities whose printed text should reach 3/32 in, including in each
   * viewport that shows it. Also compare new notes with the file's other
   * notes in that space. An insert includes its attributes. With `handles`,
   * only additions among those handles are judged.
   */
  readonly added?: ReadonlySet<string>;
  /** The read each xref stands for, by the xref's name, as `pictureDrawing` takes them. */
  readonly xrefs?: XrefReads;
  /** Counts the layers whose `plot` is false too. */
  readonly drawNoPlot?: boolean;
  /** The size of each page the underlays show, as `pictureDrawing` takes them. */
  readonly pageSizes?: UnderlayPageSizes;
  /**
   * The scale model space plots at, with the file's units, as `inspectText` takes it: with it,
   * model space's text keeps 1/32 in on paper clear. A dimension's lines are then linework too.
   */
  readonly scale?: PaperScale;
  /** Fallback model units if neither the file nor `scale` gives them. */
  readonly units?: Units;
}

/**
 * A warning about a text of a read file. `handle` names the entity whose text it is, and
 * `otherHandle` the other text of an overlap, the leader through it or the outline it leaves, when
 * the read gave them handles.
 */
export interface ReadTextWarning extends TextWarning {
  /** The viewport showing the model entity named by `otherHandle`. */
  readonly viewportHandle?: string;
  readonly handle?: string;
  readonly otherHandle?: string;
}

/**
 * `inspectText` for a file a reader read with `geometry`: each text of the read as its picture
 * draws it, a paragraph, an attribute, a dimension's label and a multileader's note among them,
 * is held against the others, against the outline it starts in and against the leaders, a
 * multileader's and an old leader's alike. Only the warnings about a text or a leader `handles`
 * names are kept, so an edit hears of the text it adds or moves landing on the firm's, and of a
 * leader it draws through the firm's text, and never of the firm's own, whose sheets often hold
 * text that touches. With `handles` it also warns of a text they name laid over linework, the
 * file's lines, polylines, arcs and circles and what its inserts draw, `text-over-linework`, and
 * of two leaders that cross where one of them is theirs. On a layout, the text keeps 1/32 in
 * clear of linework drawn on the layout itself. With `scale`, model space's text keeps 1/32 in
 * on paper clear of all of these, an insert by its symbol's box, and an old leader's note is the
 * text it names. A paper multileader's note is checked against model text and linework
 * through a viewport at that viewport's scale, even without `scale`.
 */
export function inspectReadText(
  read: DrawingRead,
  options: ReadTextOptions = {},
): ReadTextWarning[] {
  return inspectReadTextWith(read, options);
}

/**
 * Internal, not part of the library's interface: `inspectReadText` with the lines and open
 * polylines model space holds on `leaderLayers` read as leaders, of those whose handle `lineLeader`
 * holds, as `placeCallouts` checks a note over the leaders a drawing drew as lines. `own` gives, by
 * a text's handle in model space, the handle of linework that is its own, as a note's path is: the
 * checks pass over it before they pick what the text lies over.
 */
export function inspectReadTextWith(
  read: DrawingRead,
  options: ReadTextOptions,
  lines?: { readonly leaderLayers: readonly string[]; readonly lineLeader: ReadonlySet<string> },
  own?: ReadonlyMap<string, string>,
): ReadTextWarning[] {
  const {
    drawing: scaled,
    given,
    linework,
    noteOf,
    handleOf,
    viewportHandleOf,
    named,
    notes,
    root,
    inserts,
    owner,
  } = readTextFrame(read, options);

  /** Whether a handle is an attribute that `handles` names itself, as one an edit changed. */
  const changedAttribute = (handle: string | undefined): boolean =>
    handle !== undefined && owner.has(handle) && options.handles?.has(handle) === true;

  const leaders = lines && {
    lineLeader: (entity: number) => lines.lineLeader.has(handleOf(undefined, { entity }) ?? ""),
  };

  const checked = lines === undefined ? given : { ...given, leaderLayers: lines.leaderLayers };

  const added = options.added;
  const tipHandle = (layout: string | undefined, entity: number) => handleOf(layout, { entity });

  const sizes = added !== undefined &&
    added.size > 0 && {
      editSize: (layout: string | undefined, at: TextOccurrence) => {
        const handle = handleOf(layout, at);

        return {
          added: handle !== undefined && (added.has(handle) || added.has(root(handle)!)),
          note: handle !== undefined && notes.has(handle),
        };
      },
    };

  const owned =
    own === undefined
      ? linework
      : {
          ...linework,
          own: (layout: string | undefined, text: TextOccurrence, by: TextOccurrence) => {
            const mine = layout === undefined ? own.get(handleOf(layout, text) ?? "") : undefined;

            return (
              linework.own(layout, text, by) ||
              (mine !== undefined && mine === handleOf(layout, by))
            );
          },
        };

  const found =
    options.handles === undefined
      ? inspectTextWith(scaled, checked, {
          tipHandle,
          ...sizes,
          noteOf,
          dimension: (at) => linework.lines(undefined, at),
          ...leaders,
        })
      : inspectTextConcerning(scaled, checked, (layout, at) => named(handleOf(layout, at)), {
          tipHandle,
          ...sizes,
          ...(options.scale !== undefined && { linework: owned }),
          layoutLinework: owned,
          noteOf,
          ...leaders,
        });

  return found.flatMap((w): ReadTextWarning[] => {
    const handle = handleOf(w.layout, w);
    const otherHandle = handleOf(w.viewport === undefined ? w.layout : undefined, w.other);
    const viewportHandle = viewportHandleOf(w.layout, w.viewport);

    // A collision inside one insert, of two of its texts, a text and its leader or a text and its
    // outline, is laid out by its block. It is the edit's when the edit drew the insert, or named
    // one of the texts itself, as an attribute it changed; otherwise it is the block's.
    // Two lines of one paragraph share its handle too, but a paragraph is not an insert.
    const inside =
      root(handle) !== undefined &&
      root(handle) === root(otherHandle) &&
      inserts.has(root(handle) ?? "");

    // A text over its own insert's linework, as a tag's number over its bubble, is the edit's only
    // when it drew the insert: changing the number leaves the block's layout as it was.
    const changed =
      w.rule !== "text-over-linework" &&
      (changedAttribute(handle) || changedAttribute(otherHandle));

    if (
      options.handles !== undefined &&
      inside &&
      !options.drawn?.has(root(handle) ?? "") &&
      !changed
    ) {
      return [];
    }

    return [
      {
        ...w,
        ...(viewportHandle !== undefined && { viewportHandle }),
        ...(handle !== undefined && { handle }),
        ...(otherHandle !== undefined && { otherHandle }),
      },
    ];
  });
}

/**
 * Internal, not part of the library's interface: the drawing `inspectReadText` judges for a read,
 * what it gives the checks, and how it names what they find, for `placeCallouts` too.
 */
export function readTextFrame(read: DrawingRead, options: ReadTextOptions) {
  // Resolve a unitless model before converting its raw viewport scales.
  // Changing the units afterwards would turn a 1:240 view in feet into 1:20.
  const fallback = options.scale?.units ?? options.units;

  const insunits =
    fallback !== undefined && !UNITS.has(read.header.insunits ?? 0)
      ? [...UNITS].find(([, unit]) => unit === fallback)?.[0]
      : undefined;

  const sheet = insunits === undefined ? read : { ...read, header: { ...read.header, insunits } };

  const picture = pictureDrawing(sheet, {
    ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
    ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
  });

  const { drawing, handles } = picture;

  // Each layout's entities by its name, looked up once, not once a warning.
  const layouts = new Map((drawing.layouts ?? []).map((l) => [l.name, l]));

  // pictureDrawing names a visible viewport vp followed by its handle. Off viewports
  // have no place in the picture, so the index in the original file can differ.
  const viewportHandleOf = (layout?: string, index?: number) =>
    layout === undefined || index === undefined
      ? undefined
      : layouts.get(layout)?.viewports[index]?.id?.slice(2);

  /** The entities of the space a warning names: a layout's, or model space's. */
  const space = (layout: string | undefined): readonly Entity[] =>
    layout === undefined ? drawing.entities : (layouts.get(layout)?.entities ?? []);

  /** The handle of the read entity an occurrence's text was drawn from. */
  const handleOf = (layout: string | undefined, at: Partial<TextOccurrence> | undefined) => {
    const entity = at?.entity === undefined ? undefined : space(layout)[at.entity];

    return entity === undefined ? undefined : handles.get(entity);
  };

  // An attribute is drawn as a text of its own, with its own handle: it is judged with its insert,
  // which is what an edit adds or moves.
  const owner = new Map<string, string>();
  const inserts = new Set<string>();

  for (const list of [read.model.entities, ...read.layouts.map((l) => l.entities)]) {
    for (const e of list ?? []) {
      if (e.kind !== "insert" || e.handle === undefined) continue;
      inserts.add(e.handle);

      for (const a of e.attributes ?? []) if (a.handle !== undefined) owner.set(a.handle, e.handle);
    }
  }

  /** Whether `handles` names the entity of a handle, or the insert of its attribute. */
  const named = (handle: string | undefined): boolean =>
    handle !== undefined &&
    (options.handles === undefined ||
      options.handles.has(handle) ||
      options.handles.has(owner.get(handle) ?? ""));

  /** The insert a handle's text belongs to, or the handle's own entity. */
  const root = (handle: string | undefined) =>
    handle === undefined ? undefined : (owner.get(handle) ?? handle);

  const given = {
    ...(options.checkLeaderTips !== undefined && { checkLeaderTips: options.checkLeaderTips }),
    ...(options.leaderTipTolerance !== undefined && {
      leaderTipTolerance: options.leaderTipTolerance,
    }),
    ...(options.warnOnScreening !== undefined && { warnOnScreening: options.warnOnScreening }),
    ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
    ...(options.scale !== undefined && { scale: options.scale }),
    xrefs: picture.xrefs,
  };

  // With handles, the check itself picks each text's partner among those that concern the edit,
  // so a collision the firm's sheet already has never hides the edit's.
  /** Whether two entities of a space are one insert, or its attribute and the insert. */
  const together = (layout: string | undefined, a: TextOccurrence, b: TextOccurrence) => {
    const of = root(handleOf(layout, a));

    return of !== undefined && of === root(handleOf(layout, b)) && inserts.has(of);
  };

  // A dimension's picture and a table's are drawn as inserts of lines, which are not linework a
  // text may not lie on: their own texts are judged against the text instead. Under a plot scale a
  // dimension's lines are linework, read as lines and never as a symbol; a table's grid stays none.
  const dimensions = new Set<string>();
  const tables = new Set<string>();
  const notes = new Set<string>();

  for (const list of [read.model.entities, ...read.layouts.map((l) => l.entities)]) {
    for (const e of list ?? []) {
      if (e.handle === undefined) continue;

      if (DIMENSIONS.has(e.kind)) dimensions.add(e.handle);
      else if (e.kind === "table") tables.add(e.handle);
      else if (
        options.added?.size &&
        (e.kind === "text" || e.kind === "mtext" || e.kind === "multileader")
      )
        notes.add(e.handle);
    }
  }

  const linework = {
    counts: (layout: string | undefined, at: TextOccurrence) => {
      const handle = handleOf(layout, at) ?? "";

      // Only a model-space plot scale includes dimension lines.
      const scaled = options.scale !== undefined && layout === undefined;

      return !tables.has(handle) && (scaled || !dimensions.has(handle));
    },
    own: together,
    lines: (layout: string | undefined, at: TextOccurrence) =>
      dimensions.has(handleOf(layout, at) ?? ""),
  };

  // The note each old leader names, by the leader's handle, and each entity of a space by its
  // handle, worked out when a leader asks.
  const leaderNotes = new Map<string, string>();

  for (const list of [read.model.entities, ...read.layouts.map((l) => l.entities)]) {
    for (const e of list ?? []) {
      // Group 340 names the note whatever group 73 says, as a sheet reads an old leader.
      const note = e.kind === "leader" ? (e.note ?? e.annotation) : undefined;

      if (e.handle !== undefined && note !== undefined) leaderNotes.set(e.handle, note);
    }
  }

  const indexes = new Map<string | undefined, Map<string, number>>();

  const indexOf = (layout: string | undefined, handle: string): number | undefined => {
    let found = indexes.get(layout);

    if (!found) {
      found = new Map();
      indexes.set(layout, found);

      space(layout).forEach((e, i) => {
        const h = handles.get(e);

        if (h !== undefined && !found!.has(h)) found!.set(h, i);
      });
    }

    return found.get(handle);
  };

  // A note it names is its note only where it is a text or a paragraph text; else, as with none,
  // its note is found by its end.
  const noteOf = (layout: string | undefined, leader: TextOccurrence) => {
    const note = leaderNotes.get(handleOf(layout, leader) ?? "");
    const entity = note === undefined ? undefined : indexOf(layout, note);
    const kind = entity === undefined ? undefined : space(layout)[entity]?.kind;

    return kind === "text" || kind === "paragraph" ? { entity: entity! } : undefined;
  };

  return {
    drawing,
    given,
    linework,
    noteOf,
    handleOf,
    viewportHandleOf,
    named,
    notes,
    root,
    inserts,
    owner,
  };
}
