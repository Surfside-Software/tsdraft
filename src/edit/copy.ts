// What an edit's copy statements make, as the read of the edited file holds it, and the handles
// they take. One plan serves `editedRead` and both writers. A copy takes the next handles from the
// file's seed, in a fixed order: statement by statement, each handle it names in order, the copy
// first, then its attributes, then its dimension's picture, the block's record, each of its
// entities the read shows and then its attribute definitions, then each anonymous block an
// insert's copy takes, in the order of the file's blocks, the same way. The additions' plan
// continues from there. What a copy takes that the read does not show, a SEQEND, a 2D polyline's
// vertices, an extension dictionary and what it owns, a picture's BLOCK and ENDBLK, takes its
// handles last, after the additions and the edit's record, in the same order and each in the
// file's, which the writers alone know.
import type { DrawingRead, ReadBlock, ReadEntity, ReadHatchLoop } from "../read/model.ts";
import { layerKey } from "../layers.ts";
import { handleProblem } from "./lint.ts";
import { canonicalHandle, checkEdit, EditError, type Edit } from "./model.ts";
import { movedEntity } from "./moved.ts";
import { replacement } from "./replaced.ts";
import {
  editReach,
  indexRead,
  partedLeaderNote,
  ownPicture,
  type EditSpace,
  type ReadIndex,
} from "./reach.ts";
import { inkOf } from "./mirror.ts";
import { applied, type Applied } from "./transform.ts";

/** One entity a copy statement makes. */
export interface CopiedEntity {
  readonly statement: number;
  /** The handle of the entity it is a copy of. */
  readonly of: string;
  readonly handle: string;
  /** The space of both, model space or a layout's paper. */
  readonly space: Extract<EditSpace, { kind: "model" } | { kind: "layout" }>;
  /** The copy as the read of the edited file holds it. */
  readonly entity: ReadEntity;
  /** The copy of its dimension's picture, a block of its own, as the read holds it. */
  readonly picture?: ReadBlock;
  /**
   * An insert's: the copy of each anonymous `*U` block it shows, its own and those they insert, in
   * the order of the file's blocks, with the handle of the block each is a copy of.
   */
  readonly blocks?: readonly { readonly of: string; readonly block: ReadBlock }[];
  readonly transform: Applied;
}

export interface CopyPlan {
  /** Each copy, in the order of its handle. */
  readonly copies: readonly CopiedEntity[];
  /** Each record the read shows that a copy makes, by `copyKey`, with its new handle. */
  readonly handles: ReadonlyMap<string, string>;
  /** The seed after the handles the read shows. */
  readonly next: bigint;
  /** The highest number of each letter's anonymous blocks, the copies' pictures among them. */
  readonly anonymous: ReadonlyMap<string, number>;
}

/**
 * The key of a record a statement copies: the statement's place and the record's handle, and for a
 * record of an anonymous block an insert's copy makes anew, the handle of the insert it is a copy
 * of, since each such copy makes the block anew.
 */
export const copyKey = (statement: number, handle: string, of?: string): string =>
  of === undefined
    ? `${statement}:${canonicalHandle(handle)}`
    : `${statement}:${canonicalHandle(of)}:${canonicalHandle(handle)}`;

const hexOf = (n: bigint): string => n.toString(16).toUpperCase();

/** The anonymous block names a read holds, by their letter, the highest number of each. */
export function anonymousHigh(read: DrawingRead): Map<string, number> {
  const high = new Map<string, number>();

  for (const b of read.blocks) {
    const m = /^\*([A-Za-z])(\d{1,9})$/.exec(b.name);

    if (m) {
      const letter = m[1]!.toUpperCase();
      high.set(letter, Math.max(high.get(letter) ?? 0, Number(m[2])));
    }
  }

  return high;
}

/** True for the kind of an annotative entity's scale context, `ACDB_*OBJECTCONTEXTDATA_CLASS`. */
export const isContext = (kind: string): boolean => /^ACDB_\w*OBJECTCONTEXTDATA_CLASS$/.test(kind);

/** The most refusals one error lists; the rest are counted. */
const LISTED = 20;

/** What a writer refuses of a copy, gathered so one error tells every one. */
export class Refusals {
  readonly #list: { readonly message: string; readonly statement: number }[] = [];

  add(message: string, statement: number): void {
    this.#list.push({ message, statement });
  }

  /** Throws one `EditError` that lists what was refused, if anything was. */
  throwAny(): void {
    const all = this.#list;

    if (all.length === 0) return;
    const shown = all.slice(0, LISTED).map((r) => r.message);
    const more = all.length > LISTED ? `; and ${all.length - LISTED} more` : "";

    throw new EditError(
      all.length === 1 ? shown[0]! : `The copies are refused: ${shown.join("; ")}${more}`,
      all[0]!.statement,
    );
  }
}

/** True for an anonymous block a copy of an insert of it copies: `*U` and a number. */
const copiedAnonymous = (b: ReadBlock): boolean => /^\*U\d+$/i.test(b.name);

/** The most anonymous blocks one copy makes anew. */
export const ANONYMOUS_LIMIT = 1000;

/** What the copies read of a read's blocks, once for each read. */
interface BlockLookup {
  /** Each block by its name as the file compares names. */
  readonly byKey: ReadonlyMap<string, ReadBlock>;
  /** Each block's place among the file's. */
  readonly order: ReadonlyMap<ReadBlock, number>;
  /** The anonymous blocks the copy of an insert of each block makes anew. */
  readonly reached: Map<ReadBlock, readonly ReadBlock[] | "too many">;
}

const lookups = new WeakMap<DrawingRead, BlockLookup>();

function lookupOf(read: DrawingRead): BlockLookup {
  const held = lookups.get(read);

  if (held !== undefined) return held;
  const byKey = new Map<string, ReadBlock>();

  for (const b of read.blocks) if (!byKey.has(layerKey(b.name))) byKey.set(layerKey(b.name), b);
  const made = { byKey, order: new Map(read.blocks.map((b, i) => [b, i])), reached: new Map() };
  lookups.set(read, made);

  return made;
}

/** The block an insert names: by its record's handle, or by its name as the file compares names. */
function blockOf(
  read: DrawingRead,
  e: Extract<ReadEntity, { kind: "insert" }>,
): ReadBlock | undefined {
  const h = e.blockHandle;

  return (
    (h === undefined ? undefined : indexRead(read).blocksByHandle.get(canonicalHandle(h))) ??
    lookupOf(read).byKey.get(layerKey(e.block))
  );
}

/**
 * The anonymous blocks the copy of an insert takes: the one it shows, where that is a `*U` block,
 * and each such block they insert, in the order of the file's blocks, or `"too many"` past
 * `ANONYMOUS_LIMIT`. The leading CAD app's `COPY` of an associative array makes its blocks anew,
 * so the copy shows what the insert does after the array changes; a copy here does the same for
 * every `*U` block, which leaves the picture alike.
 */
export function anonymousOf(read: DrawingRead, e: ReadEntity): readonly ReadBlock[] | "too many" {
  if (e.kind !== "insert") return [];
  const root = blockOf(read, e);

  if (root === undefined) return [];
  const { order, reached: byBlock } = lookupOf(read);
  const held = byBlock.get(root);

  if (held !== undefined) return held;
  const found = new Set<ReadBlock>();
  const stack = [root];

  while (stack.length > 0) {
    const b = stack.pop()!;

    if (!copiedAnonymous(b) || found.has(b) || b.handle === undefined) continue;

    if (found.size === ANONYMOUS_LIMIT) {
      byBlock.set(root, "too many");

      return "too many";
    }

    found.add(b);

    for (const x of b.entities)
      if (x.kind === "insert") {
        const inner = blockOf(read, x);

        if (inner !== undefined) stack.push(inner);
      }
  }

  const made = [...found].sort((a, b) => order.get(a)! - order.get(b)!);
  byBlock.set(root, made);

  return made;
}

/** The most anonymous blocks the copies of one edit make anew. */
export const EDIT_ANONYMOUS_LIMIT = 10_000;

const before = new WeakMap<Edit, WeakMap<DrawingRead, ReadonlyMap<string, number>>>();

/**
 * How many anonymous blocks the copies the plan makes before each copy an edit names make anew,
 * by `copyKey`: each statement's handles in order, past those it refuses.
 */
export function anonymousBefore(read: DrawingRead, edit: Edit): ReadonlyMap<string, number> {
  let byRead = before.get(edit);

  if (byRead === undefined) before.set(edit, (byRead = new WeakMap()));
  const held = byRead.get(read);

  if (held !== undefined) return held;
  const made = new Map<string, number>();
  let count = 0;

  if (checkEdit(edit).length === 0)
    for (const list of namedCopies(read, edit, indexRead(read), false))
      for (const { statement, handle, entity } of list ?? []) {
        made.set(copyKey(statement, handle), count);
        const blocks = anonymousOf(read, entity);

        // One past the cap is refused, and makes none.
        if (blocks !== "too many" && count + blocks.length <= EDIT_ANONYMOUS_LIMIT)
          count += blocks.length;
      }

  byRead.set(read, made);

  return made;
}

interface Named {
  readonly statement: number;
  readonly handle: string;
  readonly entity: ReadEntity;
}

/**
 * What each copy statement names that is copied, by statement: no handle it names twice, another
 * statement reaches, the edit replaces or `lintEdit` refuses, but for the cap per edit where
 * `capped` is false.
 */
function namedCopies(read: DrawingRead, edit: Edit, index: ReadIndex, capped: boolean): Named[][] {
  const reach = editReach(edit, index);
  const twice = new Set(reach.twice.map(([h]) => h));
  // An earlier addition this edit replaces goes, so no copy is made of it.
  const replaced = replacement(read, edit);
  const going = new Set([...replaced.erase, ...replaced.reuse.values()]);
  const named: Named[][] = [];

  edit.statements.forEach((s, i) => {
    if (s.kind !== "copy") return;
    const list: Named[] = [];
    const counts = new Map<string, number>();

    for (const h of s.handles.map(canonicalHandle)) counts.set(h, (counts.get(h) ?? 0) + 1);

    for (const h of new Set(s.handles.map(canonicalHandle))) {
      const at = index.byHandle.get(h);

      if (
        at?.kind !== "entity" ||
        at.space.kind === "block" ||
        counts.get(h)! > 1 ||
        twice.has(h) ||
        going.has(h) ||
        handleProblem(read, index, edit, i, h, capped)?.severity === "error" ||
        partedLeaderNote(index, reach, "copy", i, h) !== undefined
      )
        continue;
      list.push({ statement: i, handle: h, entity: at.entity });
    }

    named[i] = list;
  });

  return named;
}

/** True when an edit holds a copy statement. */
export const copies = (edit: Edit): boolean => edit.statements.some((s) => s.kind === "copy");

const plans = new WeakMap<Edit, WeakMap<DrawingRead, Map<bigint, CopyPlan>>>();

/**
 * What the edit's copy statements make in the read's file, whose seed is `seed`: each handle a
 * statement names that `lintEdit` finds nothing wrong with. A handle it refuses, or that another
 * statement reaches too, is not copied.
 */
export function copyPlan(read: DrawingRead, edit: Edit, seed: bigint): CopyPlan {
  let byRead = plans.get(edit);

  if (byRead === undefined) plans.set(edit, (byRead = new WeakMap()));
  let bySeed = byRead.get(read);

  if (bySeed === undefined) byRead.set(read, (bySeed = new Map()));
  const held = bySeed.get(seed);

  if (held !== undefined) return held;
  const made = planOf(read, edit, seed);
  bySeed.set(seed, made);

  return made;
}

function planOf(read: DrawingRead, edit: Edit, seed: bigint): CopyPlan {
  const anonymous = anonymousHigh(read);
  const handles = new Map<string, string>();
  const out: CopiedEntity[] = [];

  if (!copies(edit) || checkEdit(edit).length > 0 || read.model.entities === undefined)
    return { copies: out, handles, next: seed, anonymous };
  const index = indexRead(read);
  let next = seed;
  const take = (): string => hexOf(next++);

  // What each statement copies, by its handle, so a reference among them is to the copy.
  const named = namedCopies(read, edit, index, true);

  // A block's record, its entities with their attributes, then its attribute definitions.
  const number = (block: ReadBlock, key: (h: string) => string): void => {
    handles.set(key(block.handle!), take());

    for (const e of block.entities) {
      if (e.handle !== undefined) handles.set(key(e.handle), take());

      if (e.kind === "insert")
        for (const a of e.attributes ?? [])
          if (a.handle !== undefined) handles.set(key(a.handle), take());
    }

    for (const d of block.attributeDefinitions)
      if (d.handle !== undefined) handles.set(key(d.handle), take());
  };

  const anew = (entity: ReadEntity): readonly ReadBlock[] => {
    const found = anonymousOf(read, entity);

    return found === "too many" ? [] : found;
  };

  for (const list of named) {
    for (const { statement, handle, entity } of list ?? []) {
      const own = take();
      handles.set(copyKey(statement, handle), own);

      if (entity.kind === "insert")
        for (const a of entity.attributes ?? [])
          if (a.handle !== undefined) handles.set(copyKey(statement, a.handle), take());
      const picture = ownPicture(index, entity);
      const pictureBlock = picture === undefined ? undefined : index.blocksByHandle.get(picture);

      if (pictureBlock !== undefined) number(pictureBlock, (h) => copyKey(statement, h));

      for (const block of anew(entity)) number(block, (h) => copyKey(statement, h, handle));
    }
  }

  for (const list of named)
    for (const { statement, handle, entity } of list ?? []) {
      const s = edit.statements[statement]!;

      if (s.kind !== "copy") continue;
      const t = applied(s.transform, inkOf(read));
      const at = index.byHandle.get(handle);

      if (at?.kind !== "entity" || at.space.kind === "block") continue;

      // A record of a block this copy makes anew is its own; any other the statement copies is
      // the statement's.
      const remap = (h: string | undefined): string | undefined =>
        h === undefined
          ? undefined
          : (handles.get(copyKey(statement, h, handle)) ?? handles.get(copyKey(statement, h)));

      const picture = ownPicture(index, entity);
      const block = picture === undefined ? undefined : index.blocksByHandle.get(picture);
      let pictureCopy: ReadBlock | undefined;

      if (block !== undefined && picture !== undefined) {
        const letter = /^\*([A-Za-z])/.exec(block.name)?.[1]?.toUpperCase() ?? "D";
        const n = (anonymous.get(letter) ?? 0) + 1;
        anonymous.set(letter, n);
        pictureCopy = blockCopy(
          block,
          block.entities.map((e) => copied(e, t, remap)),
          remap,
          {
            handle: remap(picture),
            name: `*${letter}${n}`,
          },
        );
      }

      // Each anonymous block an insert's copy takes, under the next name of its letter; what they
      // insert of one another names its copy.
      const sources = anew(entity);
      const renamed = new Map<ReadBlock, { readonly handle?: string; readonly name: string }>();

      for (const b of sources) {
        const n = (anonymous.get("U") ?? 0) + 1;
        anonymous.set("U", n);
        renamed.set(b, {
          ...(remap(b.handle) !== undefined && { handle: remap(b.handle)! }),
          name: `*U${n}`,
        });
      }

      const named = (e: ReadEntity): ReadEntity => {
        const b = e.kind === "insert" ? blockOf(read, e) : undefined;
        const to = b === undefined ? undefined : renamed.get(b);

        return e.kind === "insert" && to !== undefined
          ? {
              ...e,
              block: to.name,
              ...(e.blockHandle !== undefined &&
                to.handle !== undefined && { blockHandle: to.handle }),
            }
          : e;
      };

      const identity = applied({});

      const blockCopies = sources.map((b) => ({
        of: canonicalHandle(b.handle!),
        block: blockCopy(
          b,
          b.entities.map((e) => named(copied(e, identity, remap))),
          remap,
          renamed.get(b)!,
        ),
      }));

      let entity2 = named(copied(entity, t, remap));

      if (pictureCopy !== undefined && "blockHandle" in entity2)
        entity2 = { ...entity2, block: pictureCopy.name, blockHandle: pictureCopy.handle! };
      out.push({
        statement,
        of: handle,
        handle: handles.get(copyKey(statement, handle))!,
        space: at.space,
        entity: entity2,
        ...(pictureCopy !== undefined && { picture: pictureCopy }),
        ...(blockCopies.length > 0 && { blocks: blockCopies }),
        transform: t,
      });
    }

  return { copies: out, handles, next, anonymous };
}

/** A block as its copy is: its entities as given, each handle it holds its copy's. */
function blockCopy(
  b: ReadBlock,
  entities: readonly ReadEntity[],
  remap: (h: string | undefined) => string | undefined,
  as: { readonly handle?: string | undefined; readonly name: string },
): ReadBlock {
  return {
    ...b,
    handle: as.handle,
    name: as.name,
    entities,
    attributeDefinitions: b.attributeDefinitions.map((d) => ({ ...d, handle: remap(d.handle) })),
    ...(b.drawOrder !== undefined && { drawOrder: b.drawOrder.map((h) => remap(h) ?? h) }),
  };
}

/**
 * An entity of the read as its copy is: transformed, with its handle and its attributes' the
 * copy's and no mark of an addition, an old leader's note the copy of its note, and an associative
 * hatch kept so only where the same statement copies each of its boundaries.
 */
function copied(
  e: ReadEntity,
  t: Applied,
  remap: (h: string | undefined) => string | undefined,
): ReadEntity {
  const { mark: _, ...moved } = movedEntity(e, t);
  const handle = remap(e.handle);
  const own: ReadEntity = { ...moved, handle };

  if (own.kind === "insert" && own.attributes !== undefined)
    return { ...own, attributes: own.attributes.map((a) => ({ ...a, handle: remap(a.handle) })) };

  if (own.kind === "leader" && own.note !== undefined) {
    const note = remap(own.note);
    const { note: _, ...rest } = own;

    return note === undefined ? rest : { ...rest, note };
  }

  if (own.kind === "hatch" && own.associative) {
    const bounds = own.loops.flatMap((l) => l.boundaries ?? []);
    const kept = bounds.length > 0 && bounds.every((b) => remap(b) !== undefined);

    const loops = own.loops.map((l): ReadHatchLoop => {
      const { boundaries, ...rest } = l;

      return kept && boundaries !== undefined
        ? { ...rest, boundaries: boundaries.map((b) => remap(b)!) }
        : rest;
    });

    if (kept) return { ...own, loops };
    const { associative: _, ...rest } = own;

    return { ...rest, loops };
  }

  return own;
}
