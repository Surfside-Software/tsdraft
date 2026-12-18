// An edit's copies in a firm's DWG. Each record a copy takes, the entity, its attributes or
// vertices and its SEQEND, what it owns at any depth and a dimension's picture, is decoded with its
// schema, held to encode back byte for byte, transformed, and encoded at the handle the copy plan or
// the count after it gives, so every byte comes from code that knows its field. Each handle it
// holds is coded again against its new handle: a reference to a record the same statement copies
// names that record's copy, a reactor naming a record outside the copy is left out, an associative
// hatch whose boundaries are not all copied becomes one of none, which a boundary's copy no longer
// names, a DIMASSOC is left out of the copy's extension dictionary, and an addition's
// mark is left out.
import { copyKey, isContext, Refusals, type CopyPlan } from "../../edit/copy.ts";
import { EditError } from "../../edit/model.ts";
import { MARK_APP } from "../../read/mark.ts";
import type { Applied } from "../../edit/transform.ts";
import {
  fieldOf,
  isHandle,
  num,
  type Handle,
  type Rec,
  type Value,
} from "../../read/dwg/schema.ts";
import { isString } from "./guards.ts";
import type { Decoded, Records } from "./edit-records.ts";
import { newSeed, remapped } from "./edit-add.ts";
import { handles, one } from "./edit-move.ts";
import { inFrame, polylineFace, transformRecord } from "./edit-transform.ts";
import { TYPE } from "../../read/dwg/object-schemas.ts";
import { absolute } from "../../read/dwg/document.ts";
import { handleOf, hexOf, keyOf } from "../../read/dwg/handles.ts";
import { EXTRA_TYPE } from "../../read/dwg/schemas.ts";

/** What the copies write: new records, and the seed after them. */
export interface CopiedDwg {
  readonly records: readonly { readonly key: number; readonly bytes: Uint8Array }[];
  readonly next: bigint;
}

const keyOfHex = (h: string): number => keyOf(BigInt(`0x${h}`));

const DIMENSIONS: ReadonlySet<string> = new Set([
  "DIMENSION",
  "LARGE_RADIAL_DIMENSION",
  "ARC_DIMENSION",
]);

/** The records one copy takes, by their places in the document, in its order. */
interface Taken {
  readonly statement: number;
  readonly entity: number;
  /** The record of its dimension's picture. */
  readonly picture?: number;
  readonly records: readonly number[];
  readonly transform: Applied;
  /** The name each block record or BLOCK it copies takes, by the key of the block's record. */
  readonly renamed: ReadonlyMap<number, string>;
  /** The records of the blocks it copies, its picture's and an insert's anonymous ones. */
  readonly blocks: readonly number[];
  /** True where it copies an insert's anonymous blocks, made anew without an association. */
  readonly anew: boolean;
  /** The handle of the entity it is a copy of, which keys the records of the blocks made anew. */
  readonly of: string;
  /** The records of the blocks it makes anew. */
  readonly inBlocks: ReadonlySet<number>;
  /** What it leaves out: a DIMASSOC, and what it owns. */
  readonly left: ReadonlySet<number>;
}

/**
 * The records each copy writes into a DWG, and the file's records they change, which join
 * `changed`: the space's list of what it owns, each copied insert's block's list of inserts, and
 * the block table's list of its records. `from` is where the handles of what the read does not
 * show start.
 */
export function copyDwg(
  records: Records,
  plan: CopyPlan,
  from: bigint,
  blockControl: number | undefined,
  changed: Map<number, Decoded>,
): CopiedDwg {
  const doc = records.doc;

  const decoded = (i: number, statement: number): Decoded =>
    records.changeable(i, "The copy", statement);

  // A SEQEND holds the fields of an entity alone. One whose record holds bits past them, as the
  // leading CAD app's do where its shadow flags read 3, is encoded with its fields and shadow flags
  // 0, as `toDWG` writes one: the app refuses the copy with the 3 and without the bits.
  const decodedForCopy = (i: number, statement: number): Decoded => {
    const d = records.decoded(i);

    if (!isString(d) || records.kind(i) !== "SEQEND") return decoded(i, statement);
    const head = records.head(i);

    if (head === undefined) return decoded(i, statement);

    return { rec: { ...head, shadowFlags: 0 }, pad: 1 };
  };

  const taken: Taken[] = [];
  const refusals = new Refusals();

  for (const c of plan.copies) {
    const i = records.indexOfHex(c.of);

    if (i === undefined)
      throw new EditError(`The file holds no record of the handle ${c.of}`, c.statement);
    const top = records.decoded(i);

    if (isString(top)) {
      refusals.add(`The copy of the ${records.kind(i)} ${c.of} is refused: ${top}`, c.statement);
      continue;
    }

    const { rec } = top;
    const kind = records.kind(i);
    const queue = [i];

    if (kind === "INSERT") {
      queue.push(...handles(records, i, rec, "attributes"));
      const end = one(records, i, rec, "sequenceEnd");

      if (end !== undefined) queue.push(end);
    } else if (doc.types[i] === EXTRA_TYPE.POLYLINE_2D || doc.types[i] === EXTRA_TYPE.POLYLINE_3D) {
      queue.push(...handles(records, i, rec, "vertices"));
      const end = one(records, i, rec, "sequenceEnd");

      if (end !== undefined) queue.push(end);
    }

    let picture: number | undefined;
    const renamed = new Map<number, string>();
    const blocks: number[] = [];

    // A block it copies: its record, its BLOCK and ENDBLK, and its entities.
    const takeBlock = (b: number, name: string, into: number[]): void => {
      const block = decoded(b, c.statement).rec;
      into.push(b);
      blocks.push(b);
      renamed.set(doc.handles[b]!, name);

      for (const field of ["blockEntity", "endBlock"]) {
        const k = one(records, b, block, field);

        if (k !== undefined) into.push(k);
      }

      into.push(...handles(records, b, block, "ownedEntities"));
    };

    if (c.picture !== undefined && DIMENSIONS.has(kind)) {
      picture = one(records, i, rec, "block");

      if (picture === undefined)
        throw new EditError(`${c.of} names a picture the file holds no record of`, c.statement);
      takeBlock(picture, c.picture.name, queue);
    }

    const blockQueue: number[] = [];

    for (const b of c.blocks ?? []) {
      const k = records.indexOfHex(b.of);

      if (k === undefined)
        throw new EditError(`${c.of} shows a block the file holds no record of`, c.statement);
      takeBlock(k, b.block.name, blockQueue);
    }

    const reach = (from: number[], into: Set<number>): void => {
      for (let q = 0; q < from.length; q++) {
        const k = from[q]!;

        if (into.has(k)) continue;
        into.add(k);
        from.push(...records.children(k));
      }
    };

    const set = new Set<number>();
    reach(queue, set);
    const inBlocks = new Set<number>();
    reach(blockQueue, inBlocks);

    for (const k of set) inBlocks.delete(k);

    for (const k of inBlocks) set.add(k);

    taken.push({
      statement: c.statement,
      entity: i,
      ...(picture !== undefined && { picture }),
      renamed,
      blocks,
      anew: (c.blocks ?? []).length > 0,
      of: c.of,
      inBlocks,
      records: [...set].sort((a, b) => a - b),
      transform: c.transform,
      left: new Set(),
    });
  }

  // What each statement copies, by its source keys.
  const ofStatement = new Map<number, Set<number>>();

  for (const t of taken) {
    let set = ofStatement.get(t.statement);

    if (set === undefined) ofStatement.set(t.statement, (set = new Set()));

    for (const k of t.records) set.add(doc.handles[k]!);
  }

  // A dimension or a multileader is copied with no DIMASSOC, so not associative, and what the
  // DIMASSOC owns goes with it: the DIMASSOC has no layout tsdraft codes again, and both formats
  // copy alike.
  taken.forEach((t, n) => {
    const left = new Set<number>();

    for (const k of t.records) if (records.kind(k) === "DIMASSOC") left.add(k);

    // A dictionary of nothing but what it leaves goes too, as the leading CAD app leaves no
    // extension dictionary on the copy of an entity whose DIMASSOC it leaves.
    for (const k of t.records) {
      if (doc.types[k] !== TYPE.DICTIONARY || left.size === 0) continue;
      const entries = records.children(k);

      if (entries.length > 0 && [...entries].every((e) => left.has(e))) left.add(k);
    }

    for (let grew = left.size > 0; grew;) {
      grew = false;

      for (const k of t.records) {
        const o = records.index(doc.owners[k]!);

        if (o !== undefined && left.has(o) && !left.has(k)) {
          left.add(k);
          grew = true;
        }
      }
    }

    if (left.size > 0) taken[n] = { ...t, records: t.records.filter((k) => !left.has(k)), left };
  });

  // What only the records tell, each copy's at once: a record that does not code again, a field,
  // an annotative entity's scale context, a member of an associative network, and an object whose
  // data the file keeps apart.
  for (const t of taken) {
    const what = `${records.kind(t.entity)} ${records.hex(t.entity)}`;
    const contexts: string[] = [];

    for (const k of t.records) {
      const kind = records.kind(k);

      if (isContext(kind)) {
        contexts.push(records.hex(k));
        continue;
      }

      const d = records.decoded(k);

      if (isString(d) && kind !== "SEQEND") {
        refusals.add(
          `The copy of the ${what} takes the ${kind} ${records.hex(k)}, and ${d}`,
          t.statement,
        );
        continue;
      }

      const { rec } = decodedForCopy(k, t.statement);

      if (kind === "DICTIONARY" && (fieldOf.texts(rec, "names") ?? []).includes("ACAD_FIELD"))
        refusals.add(`The ${what} holds a field, which no copy is made of`, t.statement);

      if (num(rec, "hasDataStoreData") === 1)
        refusals.add(
          `The ${what} takes the ${kind} ${records.hex(k)}, whose data the file keeps apart, which no copy is made of`,
          t.statement,
        );

      // A copy whose anonymous blocks are made anew holds no association: what names the
      // network is a reactor, left out with every one outside the copy.
      for (const r of handles(records, k, rec, "reactors"))
        if (records.kind(r).startsWith("ACDBASSOC") && !t.anew)
          refusals.add(
            `The ${what} is held by the ${records.kind(r)} ${records.hex(r)} of an associative network, which no edit changes`,
            t.statement,
          );
    }

    if (contexts.length > 0)
      refusals.add(
        `The ${what} is annotative, and no copy is made of its scale contexts, ${contexts.join(", ")}`,
        t.statement,
      );
  }

  refusals.throwAny();

  // The hatches each statement copies as hatches of none, which a boundary's copy no longer names
  // among its reactors.
  const unbound = new Map<number, Set<number>>();

  const boundTo = (k: number, statement: number): boolean => {
    const rec = decoded(k, statement).rec;
    const own = doc.handles[k]!;

    const all = (fieldOf.records(rec, "paths") ?? []).flatMap(
      (p) => fieldOf.handles(p, "boundaries") ?? [],
    );

    return (
      all.length > 0 &&
      all.every(
        (h) => ofStatement.get(statement)?.has(absolute(h.code, h.value, own) ?? 0) ?? false,
      )
    );
  };

  for (const t of taken)
    if (
      records.kind(t.entity) === "HATCH" &&
      num(decoded(t.entity, t.statement).rec, "associative") === 1 &&
      !boundTo(t.entity, t.statement)
    ) {
      let set = unbound.get(t.statement);

      if (set === undefined) unbound.set(t.statement, (set = new Set()));
      set.add(doc.handles[t.entity]!);
    }

  // The key each record a statement copies takes.
  const newKeys = new Map<string, number>();
  let next = from;

  // The key of a record a copy takes.
  const keyOfRecord = (t: Taken, k: number): string =>
    t.inBlocks.has(k)
      ? copyKey(t.statement, records.hex(k), t.of)
      : copyKey(t.statement, records.hex(k));

  for (const t of taken)
    for (const k of t.records) {
      const key = keyOfRecord(t, k);

      if (!newKeys.has(key)) {
        const given = plan.handles.get(key);
        newKeys.set(key, given === undefined ? newSeed(next++) : keyOfHex(given));
      }
    }

  // The file's application of an addition's mark, which a copy holds none of.
  let markApp: number | undefined | null = null;

  const markAppOf = (): number | undefined => {
    if (markApp !== null) return markApp;
    markApp = undefined;

    for (let i = 0; i < doc.count && markApp === undefined; i++) {
      if (records.kind(i) !== "APPID") continue;
      const d = records.decoded(i);

      if (!isString(d) && fieldOf.text(d.rec, "name") === MARK_APP) markApp = doc.handles[i]!;
    }

    return markApp;
  };

  const out: { key: number; bytes: Uint8Array }[] = [];

  /** A record of the file to change, as decoded and changed so far. */
  const change = (i: number, why: string): Rec => {
    let d = changed.get(i);

    if (d === undefined) {
      const was = records.changeable(i, why, undefined);
      d = { rec: structuredClone(was.rec), pad: was.pad };
      changed.set(i, d);
    }

    return d.rec;
  };

  // The lists this copy has copied once and grows in place: a list copied for each item it takes
  // costs the square of its length.
  const grown = new WeakSet<Value[]>();

  const growing = <T extends Value>(
    rec: Rec,
    list: string,
    read: (r: Rec, name: string) => T[] | undefined,
  ): T[] => {
    const held = read(rec, list);

    if (held !== undefined && grown.has(held)) return held;
    const copy = [...(held ?? [])];
    grown.add(copy);
    rec[list] = copy;

    return copy;
  };

  const push = (rec: Rec, list: string, count: string | undefined, item: Handle): void => {
    const held = growing(rec, list, fieldOf.handles);
    held.push(item);

    if (count !== undefined) rec[count] = held.length;
  };

  for (const t of taken) {
    const statement = t.statement;

    // A record of a block this copy makes anew is its own; any other the statement copies is
    // the statement's.
    const keyOfSource = (k: number): number | undefined =>
      newKeys.get(copyKey(statement, hexOf(k), t.of)) ?? newKeys.get(copyKey(statement, hexOf(k)));

    const mine = new Set(t.records.map((k) => doc.handles[k]!));

    const what = `${records.kind(t.entity)} ${records.hex(t.entity)}`;

    const left = t.left;
    const leftKeys = new Set([...left].map((k) => doc.handles[k]!));

    // What the copy transforms: the entity, its attributes and vertices, and its picture's
    // entities, each in its own coordinates.
    const own = new Map<number, Applied>();

    if (!t.transform.identity) {
      own.set(t.entity, t.transform);
      const { rec } = decoded(t.entity, statement);

      if (records.kind(t.entity) === "INSERT")
        for (const a of handles(records, t.entity, rec, "attributes")) own.set(a, t.transform);
      else if (
        doc.types[t.entity] === EXTRA_TYPE.POLYLINE_2D ||
        doc.types[t.entity] === EXTRA_TYPE.POLYLINE_3D
      ) {
        const o = inFrame(t.transform, polylineFace(rec));

        for (const v of handles(records, t.entity, rec, "vertices")) own.set(v, o);
      }

      if (t.picture !== undefined) {
        const block = decoded(t.picture, statement).rec;

        for (const e of handles(records, t.picture, block, "ownedEntities")) {
          own.set(e, t.transform);
          const r = decoded(e, statement).rec;

          if (records.kind(e) === "INSERT")
            for (const a of handles(records, e, r, "attributes")) own.set(a, t.transform);
        }
      }
    }

    for (const k of t.records) {
      const was = decodedForCopy(k, statement);
      const rec = structuredClone(was.rec);
      const kind = records.kind(k);
      const type = doc.types[k]!;
      const from = doc.handles[k]!;
      const to = keyOfSource(from)!;
      const t2 = own.get(k);

      if (t2 !== undefined) {
        const why = transformRecord(rec, kind, type, t2, records.hex(k));

        if (why !== undefined)
          throw new EditError(`The copy of the ${kind} ${records.hex(k)}: ${why}`, statement);
      }

      const target = (h: Value | undefined): number | undefined =>
        isHandle(h) ? absolute(h.code, h.value, from) : undefined;

      // A reactor naming a record outside the copy, one it leaves, or a hatch copied as a hatch
      // of none, is left out.
      const reactors = fieldOf.handles(rec, "reactors");
      const unboundHere = unbound.get(statement);

      if (reactors !== undefined) {
        const kept = reactors.filter((h) => {
          const k2 = target(h);

          return (
            k2 !== undefined &&
            k2 !== 0 &&
            keyOfSource(k2) !== undefined &&
            !leftKeys.has(k2) &&
            !(unboundHere?.has(k2) ?? false)
          );
        });

        rec["reactors"] = kept;
        rec["reactorCount"] = kept.length;
      }

      // An extension dictionary the copy leaves out is no longer named.
      if (isHandle(rec["xDictionary"]) && leftKeys.has(target(rec["xDictionary"]) ?? 0)) {
        delete rec["xDictionary"];
        rec["noXDictionary"] = 1;
      }

      // A dictionary's entry of what the copy leaves out goes with it.
      if (type === TYPE.DICTIONARY && leftKeys.size > 0) {
        const names = fieldOf.texts(rec, "names") ?? [];
        const entries = fieldOf.handles(rec, "entries") ?? [];
        const keep = entries.map((h) => !leftKeys.has(target(h) ?? 0));
        const kept = entries.filter((_, n) => keep[n]);
        rec["names"] = names.filter((_, n) => keep[n]);
        rec["entries"] = kept;
        rec["entryCount"] = kept.length;
      }

      // An associative hatch stays one only where the statement copies each of its boundaries.
      if (kind === "HATCH" && (unboundHere?.has(from) ?? false)) {
        rec["associative"] = 0;

        for (const p of fieldOf.records(rec, "paths") ?? []) {
          p["boundaries"] = [];
          p["boundaryCount"] = 0;
        }
      }

      // A block it copies takes its new name in its BLOCK, and in its record where that holds
      // the number.
      const newName =
        type === TYPE.BLOCK_HEADER
          ? t.renamed.get(from)
          : kind === "BLOCK"
            ? t.renamed.get(doc.owners[k]!)
            : undefined;

      if (
        newName !== undefined &&
        (kind === "BLOCK" || /^\*[A-Za-z]\d+$/.test(fieldOf.text(rec, "name") ?? ""))
      )
        rec["name"] = newName;

      // A block's record lists the inserts this copy makes alone.
      if (type === TYPE.BLOCK_HEADER) {
        const inserts = fieldOf.handles(rec, "inserts") ?? [];
        const kept = inserts.filter((h) => mine.has(target(h) ?? 0));

        if (kept.length < inserts.length) {
          rec["inserts"] = kept;
          rec["insertMarks"] = kept.map(() => 1);
        }
      }

      const eed = fieldOf.eed(rec, "eed");

      if (eed !== undefined && eed.length > 0) {
        const app = markAppOf();

        if (app !== undefined) rec["eed"] = eed.filter((x) => target(x.app) !== app);
      }

      // A copied block's sort table names each of its entities' copies in the order the source
      // draws them, with the copies' own handles in rising order as sort handles, since the
      // copies' handles need not keep the source's order.
      if (kind === "SORTENTSTABLE") {
        const block = one(records, k, rec, "block");

        if (block !== undefined) {
          const sorts = new Map<number, bigint>();
          const sortHandles = fieldOf.handles(rec, "sortHandles") ?? [];
          (fieldOf.handles(rec, "entities") ?? []).forEach((h, n) => {
            const e = target(h);
            const s = sortHandles[n];

            if (e !== undefined && s !== undefined && !sorts.has(e))
              sorts.set(e, handleOf(s.value));
          });

          const drawn = handles(records, block, decoded(block, statement).rec, "ownedEntities")
            .map((e) => doc.handles[e]!)
            .map((e) => ({ e, by: sorts.get(e) ?? handleOf(e) }))
            .sort((x, y) => (x.by < y.by ? -1 : x.by > y.by ? 1 : 0));

          const keys = drawn
            .map((d) => handleOf(keyOfSource(d.e) ?? d.e))
            .sort((x, y) => (x < y ? -1 : 1));

          rec["entryCount"] = drawn.length;
          rec["entities"] = drawn.map((d) => ({ code: 4, value: d.e }));
          rec["sortHandles"] = keys.map((h) => ({ code: 0, value: keyOf(h) }));
        }
      }

      const made = remapped(rec, from, to, (k2) => keyOfSource(k2) ?? k2);
      made["handle"] = { code: 0, value: to };
      out.push({ key: to, bytes: records.encode(k, made, was.pad) });
    }

    // The space lists the copy last among what it owns.
    const space = records.index(doc.owners[t.entity]!);

    if (space === undefined || doc.types[space] !== TYPE.BLOCK_HEADER)
      throw new EditError(`The ${what} is in no space a copy is made in`, statement);
    push(change(space, "A copy"), "ownedEntities", "ownedCount", {
      code: 3,
      value: keyOfSource(doc.handles[t.entity]!)!,
    });

    // Each copied insert joins its block's list of inserts.
    for (const k of t.records) {
      if (records.kind(k) !== "INSERT" || left.has(k)) continue;
      const block = one(records, k, decoded(k, statement).rec, "block");

      if (block === undefined || t.records.includes(block)) continue;
      const rec = change(block, "An insert's copy");
      growing(rec, "insertMarks", fieldOf.numbers).push(1);
      push(rec, "inserts", undefined, { code: 4, value: keyOfSource(doc.handles[k]!)! });
    }

    // Each block's record it copies joins the block table.
    for (const b of t.blocks) {
      const control = blockControl === undefined ? undefined : records.index(blockControl);

      if (control === undefined) throw new EditError("The file has no table of blocks", statement);
      push(change(control, "A block's copy"), "entries", "entryCount", {
        code: 2,
        value: keyOfSource(doc.handles[b]!)!,
      });
    }
  }

  return { records: out, next };
}
