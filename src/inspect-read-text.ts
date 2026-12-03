// `inspectText` for a file a reader read: what an edit adds or moves is held against the firm's
// text and against itself, as the file's picture draws both.
import type { Entity } from "./drawing.ts";
import {
  inspectText,
  inspectTextConcerning,
  type TextOccurrence,
  type TextWarning,
} from "./inspect.ts";
import type { DrawingRead } from "./read/model.ts";
import { pictureDrawing, type UnderlayPageSizes, type XrefReads } from "./read/picture.ts";

export interface ReadTextOptions {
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
  /** The read each xref stands for, by the xref's name, as `pictureDrawing` takes them. */
  readonly xrefs?: XrefReads;
  /** Counts the layers whose `plot` is false too. */
  readonly drawNoPlot?: boolean;
  /** The size of each page the underlays show, as `pictureDrawing` takes them. */
  readonly pageSizes?: UnderlayPageSizes;
}

/**
 * A warning about a text of a read file. `handle` names the entity whose text it is, and
 * `otherHandle` the other text of an overlap, the leader through it or the outline it leaves, when
 * the read gave them handles.
 */
export interface ReadTextWarning extends TextWarning {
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
 * text that touches.
 */
export function inspectReadText(
  read: DrawingRead,
  options: ReadTextOptions = {},
): ReadTextWarning[] {
  const picture = pictureDrawing(read, {
    ...(options.xrefs !== undefined && { xrefs: options.xrefs }),
    ...(options.pageSizes !== undefined && { pageSizes: options.pageSizes }),
  });

  const { drawing, handles } = picture;

  // Each layout's entities by its name, looked up once, not once a warning.
  const layouts = new Map((drawing.layouts ?? []).map((l) => [l.name, l.entities]));

  /** The entities of the space a warning names: a layout's, or model space's. */
  const space = (layout: string | undefined): readonly Entity[] =>
    layout === undefined ? drawing.entities : (layouts.get(layout) ?? []);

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

  /** Whether a handle is an attribute that `handles` names itself, as one an edit changed. */
  const changedAttribute = (handle: string | undefined): boolean =>
    handle !== undefined && owner.has(handle) && options.handles?.has(handle) === true;

  /** The insert a handle's text belongs to, or the handle's own entity. */
  const root = (handle: string | undefined) =>
    handle === undefined ? undefined : (owner.get(handle) ?? handle);

  const given = {
    ...(options.drawNoPlot !== undefined && { drawNoPlot: options.drawNoPlot }),
    xrefs: picture.xrefs,
  };

  // With handles, the check itself picks each text's partner among those that concern the edit,
  // so a collision the firm's sheet already has never hides the edit's.
  const found =
    options.handles === undefined
      ? inspectText(drawing, given)
      : inspectTextConcerning(drawing, given, (layout, at) => named(handleOf(layout, at)));

  return found.flatMap((w): ReadTextWarning[] => {
    const handle = handleOf(w.layout, w);
    const otherHandle = handleOf(w.layout, w.other);

    // A collision inside one insert, of two of its texts, a text and its leader or a text and its
    // outline, is laid out by its block. It is the edit's when the edit drew the insert, or named
    // one of the texts itself, as an attribute it changed; otherwise it is the block's.
    // Two lines of one paragraph share its handle too, but a paragraph is not an insert.
    const inside =
      root(handle) !== undefined &&
      root(handle) === root(otherHandle) &&
      inserts.has(root(handle) ?? "");

    if (
      options.handles !== undefined &&
      inside &&
      !options.drawn?.has(root(handle) ?? "") &&
      !changedAttribute(handle) &&
      !changedAttribute(otherHandle)
    ) {
      return [];
    }

    return [
      {
        ...w,
        ...(handle !== undefined && { handle }),
        ...(otherHandle !== undefined && { otherHandle }),
      },
    ];
  });
}
