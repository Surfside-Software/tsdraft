// Where each handle an edit can name is in a read, and what each statement reaches: its handles
// and what they take with them, an insert's attributes, a dimension's or a table's picture and a
// viewport's clip. `lintEdit`, `editedRead` and the preview read the same index.
import type {
  DrawingRead,
  ReadBlock,
  ReadEntity,
  ReadLayout,
  ReadUnreadEntity,
  ReadViewport,
} from "../read/model.ts";
import { isString } from "../guards.ts";
import { layerKey } from "../layers.ts";
import { canonicalHandle, type Edit, type EditStatement } from "./model.ts";

/** Where an entity is: model space, a layout's paper by its name, or a block by its name. */
export type EditSpace =
  | { readonly kind: "model" }
  | { readonly kind: "layout"; readonly name: string }
  | { readonly kind: "block"; readonly name: string };

/** A handle the read holds, and what it is. */
export type Located =
  | { readonly kind: "entity"; readonly space: EditSpace; readonly entity: ReadEntity }
  | { readonly kind: "attribute"; readonly space: EditSpace; readonly insert: string }
  | { readonly kind: "viewport"; readonly layout: ReadLayout; readonly viewport: ReadViewport }
  | { readonly kind: "unread"; readonly space: EditSpace; readonly unread: ReadUnreadEntity }
  | { readonly kind: "picture"; readonly block: string; readonly of: string };

export interface ReadIndex {
  readonly byHandle: ReadonlyMap<string, Located>;
  /** Each block by its name as the file holds it. */
  readonly blocks: ReadonlyMap<string, ReadBlock>;
  /** Each block's record by its handle. */
  readonly blocksByHandle: ReadonlyMap<string, ReadBlock>;
  /** How many inserts of each block the read's spaces and blocks hold, by the block's name. */
  readonly inserts: ReadonlyMap<string, number>;
  /** The blocks another block's definition inserts, by name. */
  readonly insertsInBlocks: ReadonlySet<string>;
  /** Each viewport's clip entity, by the clip's handle, and the viewport's. */
  readonly clips: ReadonlyMap<string, string>;
  /**
   * Each picture block by its handle, with the handle of the dimension or table whose own it is: a
   * block of the name the leading CAD app gives a picture, which no other record names.
   */
  readonly pictures: ReadonlyMap<string, string>;
}

const indexes = new WeakMap<DrawingRead, ReadIndex>();

const handleOf = (h: string | undefined): string | undefined =>
  h === undefined ? undefined : canonicalHandle(h);

/** The picture block of a dimension or a table, by the handle of its record. */
const pictureOf = (e: ReadEntity): string | undefined =>
  "blockHandle" in e && isString(e.blockHandle) && e.kind !== "insert" ? e.blockHandle : undefined;

/** The handle of the picture block a dimension or a table holds as its own, or undefined. */
export function ownPicture(index: ReadIndex, e: ReadEntity): string | undefined {
  const picture = handleOf(pictureOf(e));

  return picture !== undefined &&
    e.handle !== undefined &&
    index.pictures.get(picture) === canonicalHandle(e.handle)
    ? picture
    : undefined;
}

/** The index of a read's handles, made once for each read. */
export function indexRead(read: DrawingRead): ReadIndex {
  const held = indexes.get(read);

  if (held) return held;
  const byHandle = new Map<string, Located>();
  const blocks = new Map<string, ReadBlock>();
  const blocksByHandle = new Map<string, ReadBlock>();
  const inserts = new Map<string, number>();
  const insertsInBlocks = new Set<string>();
  const clips = new Map<string, string>();

  const set = (h: string | undefined, at: Located): void => {
    const key = handleOf(h);

    if (key !== undefined && !byHandle.has(key)) byHandle.set(key, at);
  };

  const entities = (list: readonly ReadEntity[] | undefined, space: EditSpace): void => {
    for (const entity of list ?? []) {
      set(entity.handle, { kind: "entity", space, entity });

      if (entity.kind === "insert") {
        inserts.set(entity.block, (inserts.get(entity.block) ?? 0) + 1);

        if (space.kind === "block") insertsInBlocks.add(entity.block);
        const insert = handleOf(entity.handle);

        if (insert !== undefined)
          for (const a of entity.attributes ?? [])
            set(a.handle, { kind: "attribute", space, insert });
      }
    }
  };

  const unread = (list: readonly ReadUnreadEntity[] | undefined, space: EditSpace): void => {
    for (const u of list ?? []) set(u.handle, { kind: "unread", space, unread: u });
  };

  entities(read.model.entities, { kind: "model" });
  unread(read.model.unread, { kind: "model" });

  for (const layout of read.layouts) {
    const space: EditSpace = { kind: "layout", name: layout.name };
    entities(layout.entities, space);
    unread(layout.unread, space);

    for (const viewport of layout.viewports) {
      set(viewport.handle, { kind: "viewport", layout, viewport });
      const h = handleOf(viewport.handle);

      if (h !== undefined && viewport.clipBy !== undefined)
        clips.set(canonicalHandle(viewport.clipBy), h);
    }
  }

  for (const block of read.blocks) {
    blocks.set(block.name, block);
    const h = handleOf(block.handle);

    if (h !== undefined) blocksByHandle.set(h, block);
  }

  // A picture's entities are its dimension's or its table's, where it alone names the picture;
  // any other block's are its own.
  const pictures = new Map<string, string>();
  const sharedPictures = new Set<string>();
  const inserted = new Set<string>();

  const named = (e: ReadEntity): void => {
    if (e.kind === "insert") inserted.add(layerKey(e.block));
    const picture = handleOf(pictureOf(e));
    const of = handleOf(e.handle);

    if (picture === undefined || of === undefined) return;

    if (pictures.has(picture)) sharedPictures.add(picture);
    else pictures.set(picture, of);
  };

  for (const at of byHandle.values()) if (at.kind === "entity") named(at.entity);

  for (const block of read.blocks) for (const e of block.entities) named(e);

  for (const block of read.blocks) {
    const h = handleOf(block.handle);

    if (
      h !== undefined &&
      pictures.has(h) &&
      (inserted.has(layerKey(block.name)) || !/^\*[DT]/i.test(block.name))
    )
      sharedPictures.add(h);
  }

  for (const h of sharedPictures) pictures.delete(h);

  for (const block of read.blocks) {
    const h = handleOf(block.handle);
    const of = h === undefined ? undefined : pictures.get(h);

    if (of === undefined) entities(block.entities, { kind: "block", name: block.name });
    else
      for (const e of block.entities) {
        set(e.handle, { kind: "picture", block: block.name, of });

        // An arrowhead's block, which a dimension's picture inserts.
        if (e.kind === "insert") {
          inserts.set(e.block, (inserts.get(e.block) ?? 0) + 1);
          insertsInBlocks.add(e.block);
        }
      }
  }

  const index = { byHandle, blocks, blocksByHandle, inserts, insertsInBlocks, clips, pictures };
  indexes.set(read, index);

  return index;
}

/**
 * The handles a statement names and what each takes with it, in the order it names them: a
 * change reaches its entity and the attributes it names, a viewport's change the viewport, and a
 * layer's change its layer, as `layer:` and its name's key, and an xref's new path its xref, as
 * `xref:` and its name's key. A handle `reached` holds takes nothing
 * with it, for it is reached twice already.
 */
export function reachOf(
  index: ReadIndex,
  statement: EditStatement,
  reached: (handle: string) => boolean = () => false,
): string[] {
  if (statement.kind === "layer") return [`layer:${layerKey(statement.name)}`];

  if (statement.kind === "xref") return [`xref:${layerKey(statement.name)}`];

  if (statement.kind === "viewport") return [canonicalHandle(statement.handle)];

  if (statement.kind === "change") {
    const h = canonicalHandle(statement.handle);
    const at = index.byHandle.get(h);
    const tags = statement.changes.attributes;

    if (tags === undefined || at?.kind !== "entity" || at.entity.kind !== "insert") return [h];
    const named = new Set(Object.keys(tags).map((t) => t.toUpperCase()));

    return [
      h,
      ...(at.entity.attributes ?? []).flatMap((a) =>
        a.handle !== undefined && named.has(a.tag.toUpperCase()) ? [canonicalHandle(a.handle)] : [],
      ),
    ];
  }

  const out: string[] = [];
  const names = statement.kind === "vertices" ? [statement.handle] : statement.handles;

  // A handle named twice is reached once, and what it takes with it once.
  for (const handle of new Set(names.map(canonicalHandle))) {
    out.push(handle);

    if (reached(handle)) continue;
    const at = index.byHandle.get(handle);

    if (at?.kind === "entity") {
      const e = at.entity;

      if (e.kind === "insert")
        for (const a of e.attributes ?? []) if (a.handle) out.push(canonicalHandle(a.handle));

      // A table's picture is in the table's own coordinates, and moves with it as it stands; a
      // dimension's is in the world's.
      const picture =
        statement.kind !== "erase" && e.kind === "table" ? undefined : ownPicture(index, e);

      const block = picture === undefined ? undefined : index.blocksByHandle.get(picture);

      for (const p of block?.entities ?? []) if (p.handle) out.push(canonicalHandle(p.handle));
    } else if (at?.kind === "viewport" && at.viewport.clipBy !== undefined) {
      out.push(canonicalHandle(at.viewport.clipBy));
    }
  }

  return out;
}

/** What an edit erases, moves and changes, by handle, with each statement's place. */
export interface EditReach {
  /** Each erased handle, what an erasure takes with it among them, by its statement. */
  readonly erased: ReadonlyMap<string, number>;
  /** Each handle moved or given new points, what moves with it among them, by its statement. */
  readonly moved: ReadonlyMap<string, number>;
  /** Each handle copied, what a copy takes with it among them, by its statement. */
  readonly copied: ReadonlyMap<string, number>;
  /**
   * Each handle a change or a viewport's change reaches, the attributes it names among them, and
   * each layer a layer's change reaches as `layer:` and its name's key, and each xref a new path
   * reaches as `xref:` and its name's key, by its statement.
   */
  readonly changed: ReadonlyMap<string, number>;
  /** Each handle two statements reach, with the two. */
  readonly twice: readonly (readonly [handle: string, first: number, second: number])[];
}

export function editReach(edit: Edit, index: ReadIndex): EditReach {
  const erased = new Map<string, number>();
  const moved = new Map<string, number>();
  const changed = new Map<string, number>();
  const copied = new Map<string, number>();
  const twice: [string, number, number][] = [];

  const reached = (h: string): boolean =>
    erased.has(h) || moved.has(h) || changed.has(h) || copied.has(h);

  edit.statements.forEach((statement, i) => {
    let into = changed;

    if (statement.kind === "erase") into = erased;
    else if (statement.kind === "copy") into = copied;
    else if (
      statement.kind === "move" ||
      statement.kind === "stretch" ||
      statement.kind === "vertices"
    )
      into = moved;

    for (const h of new Set(reachOf(index, statement, reached))) {
      const first = erased.get(h) ?? moved.get(h) ?? changed.get(h) ?? copied.get(h);

      if (first !== undefined) twice.push([h, first, i]);
      else into.set(h, i);
    }
  });

  return { erased, moved, changed, copied, twice };
}

const leadersOf = new WeakMap<ReadIndex, ReadonlyMap<string, string>>();

/** Each old leader's note, by the note's handle, and the leader that names it. */
function leaderOf(index: ReadIndex): ReadonlyMap<string, string> {
  const held = leadersOf.get(index);

  if (held !== undefined) return held;
  const made = new Map<string, string>();

  for (const at of index.byHandle.values())
    if (at.kind === "entity" && at.entity.kind === "leader" && at.entity.note && at.entity.handle)
      made.set(canonicalHandle(at.entity.note), canonicalHandle(at.entity.handle));
  leadersOf.set(index, made);

  return made;
}

/** The other half of an old leader and its note a statement parts. */
export interface PartedLeaderNote {
  /** True where the handle is the leader's, and `other` its note; false where it is the note's. */
  readonly isLeader: boolean;
  /** The other half's handle. */
  readonly other: string;
}

/**
 * The other half of the old leader or note `handle` is of when the statement parts them:
 * a note erased, moved or copied alone, or a leader moved or copied without it.
 */
export function partedLeaderNote(
  index: ReadIndex,
  reach: EditReach,
  kind: "erase" | "move" | "copy" | "stretch" | "vertices",
  statement: number,
  handle: string,
): PartedLeaderNote | undefined {
  const h = canonicalHandle(handle);
  const at = index.byHandle.get(h);

  if (at?.kind !== "entity") return undefined;

  const note =
    at.entity.kind === "leader" && at.entity.note ? canonicalHandle(at.entity.note) : undefined;

  const leader = note === undefined ? leaderOf(index).get(h) : undefined;
  const other = note ?? leader;

  if (other === undefined || !index.byHandle.has(other)) return undefined;

  const together =
    (kind === "copy"
      ? reach.copied.get(other)
      : (reach.erased.get(other) ?? reach.moved.get(other))) === statement;

  const apart =
    note !== undefined
      ? (kind === "move" || kind === "copy") && !together
      : kind === "erase"
        ? !reach.erased.has(other)
        : !together;

  if (!apart) return undefined;

  return { isLeader: note !== undefined, other };
}
