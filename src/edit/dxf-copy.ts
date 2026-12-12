// An edit's copies in a firm's DXF. Each record a copy takes, the entity, what follows it to its
// SEQEND, what it owns at any depth and a dimension's picture, is written again at the handle the
// copy plan or the count after it gives, each reference to a record the same statement copies made
// that record's copy's: a reactor naming a record outside the copy left out, an associative hatch
// whose boundaries are not all copied made one of none, which a boundary's copy no longer names, a
// DIMASSOC left out of the copy's extension dictionary, and an addition's mark left
// out.
import { layerKey } from "../layers.ts";
import type { DxfDocument } from "../read/document.ts";
import { CENSUS_LIMIT, GEOMETRY_ITEMS, handleKey } from "../read/model.ts";
import { refersBy } from "./additions.ts";
import { copyKey, isContext, Refusals, type CopyPlan } from "./copy.ts";
import { withCount, withListed, type AddedRecords } from "./dxf-additions.ts";
import { groupsOf, spliced, type HeldGroup } from "./dxf-groups.ts";
import { moveRecord } from "./dxf-move.ts";
import { MARK_APP } from "./marks.ts";
import { isString } from "../guards.ts";
import { canonicalHandle, EditError, handleNumber } from "./model.ts";

/** A record's bytes as a copy writes them again, and their groups. */
interface RecordView {
  readonly bytes: Uint8Array;
  readonly groups: HeldGroup[];
}

/** What the copies write: records before others, records changed, and the seed after them. */
export interface CopiedRecords extends AddedRecords {
  readonly next: bigint;
}

const hexOf = (n: bigint): string => n.toString(16).toUpperCase();

const HANDLE = /^[0-9A-Fa-f]{1,16}$/;

/** The records a copy writes for one entity it names: the source's places, in the file's order. */
interface Taken {
  readonly statement: number;
  readonly entity: number;
  /** The record of its dimension's picture. */
  readonly picture?: number;
  /** The name each block it copies takes, by the source's name as `layerKey` folds it. */
  readonly renamed: ReadonlyMap<string, string>;
  /** True where it copies an insert's anonymous blocks, made anew without an association. */
  readonly anew: boolean;
  /** The handle of the insert it is a copy of, which keys the records of the blocks made anew. */
  readonly of: string;
  /** The records of the blocks it makes anew. */
  readonly inBlocks: ReadonlySet<number>;
  readonly records: readonly number[];
  /** What it leaves out: a DIMASSOC, and what it owns. */
  readonly left: ReadonlySet<string>;
}

/**
 * The records each copy writes into a DXF of the 2018 format, and the file's records they change:
 * a block record's list of inserts and the count of the block records' table. `from` is where the
 * handles of what the read does not show start.
 */
export function copiedRecords(
  bytes: Uint8Array,
  doc: DxfDocument,
  plan: CopyPlan,
  from: bigint,
  base: ReadonlyMap<number, Uint8Array> = new Map(),
  erased: ReadonlySet<number> = new Set(),
): CopiedRecords {
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const kind = (i: number): string => doc.names[doc.kinds[i]!] ?? "";
  const section = (i: number): string => doc.names[doc.sections[i]!] ?? "";
  const first = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 64)));
  const eol = first.includes("\r\n") ? "\r\n" : "\n";
  const byHandle = new Map<string, number>();
  const twice = new Set<string>();

  for (let i = 0; i < doc.count; i++) {
    const h = doc.handle(i);

    if (h === undefined) continue;
    const k = canonicalHandle(h);

    if (byHandle.has(k)) twice.add(k);
    else byHandle.set(k, i);
  }

  const held = new Map<number, HeldGroup[]>();

  const groups = (i: number): HeldGroup[] => {
    let g = held.get(i);

    if (g === undefined) {
      const start = doc.starts[i]!;
      g = groupsOf(bytes, start, start + doc.length(i));

      if (g === undefined)
        throw new EditError(
          `The record ${doc.handle(i) ?? `at byte ${start}`} does not read as groups`,
        );
      held.set(i, g);
    }

    return g;
  };

  const text = (from: number, to: number): string => {
    try {
      return utf8.decode(bytes.subarray(from, to));
    } catch {
      throw new EditError("A record a copy takes is not UTF-8, as the 2018 format holds its text");
    }
  };

  const firstOf = (i: number, code: number): string | undefined => {
    let braces = false;

    for (const g of groups(i)) {
      if (g.code === 1001) return undefined;

      if (g.code === 102) braces = g.value.trim().startsWith("{");
      else if (!braces && g.code === code) return g.value.trim();
    }

    return undefined;
  };

  // Each record's owned records, by the owner's place, in the file's order.
  let owned: Map<number, number[]> | undefined;

  const ownedOf = (i: number): readonly number[] => {
    if (owned === undefined) {
      owned = new Map();

      for (let k = 0; k < doc.count; k++) {
        const o = doc.owner(k);
        const at = o === undefined ? undefined : byHandle.get(canonicalHandle(o));

        if (at === undefined || at === k) continue;
        const list = owned.get(at);

        if (list) list.push(k);
        else owned.set(at, [k]);
      }
    }

    return owned.get(i) ?? [];
  };

  const followers = (i: number): number[] => {
    const k = kind(i);

    if (k !== "INSERT" && k !== "POLYLINE") return [];

    if (k === "INSERT" && Number(firstOf(i, 66) ?? 0) !== 1) return [];
    const out: number[] = [];

    for (let j = i + 1; j < doc.count; j++) {
      const f = kind(j);

      if (f !== "ATTRIB" && f !== "VERTEX" && f !== "SEQEND") break;
      out.push(j);

      if (f === "SEQEND") break;
    }

    return out;
  };

  // Each block record by its name, as the leading CAD app compares names.
  let blockRecords: Map<string, number> | undefined;

  const blockRecord = (name: string): number | undefined => {
    if (blockRecords === undefined) {
      blockRecords = new Map();

      for (let i = 0; i < doc.count; i++)
        if (section(i) === "TABLES" && kind(i) === "BLOCK_RECORD") {
          const key = layerKey(firstOf(i, 2) ?? "");

          if (!blockRecords.has(key)) blockRecords.set(key, i);
        }
    }

    return blockRecords.get(layerKey(name));
  };

  // The records of each entity a copy names, with what it takes, in the file's order.
  const taken: Taken[] = [];

  for (const c of plan.copies) {
    const i = byHandle.get(c.of);

    if (i === undefined) throw new EditError(`The file holds no record ${c.of}`, c.statement);
    const set = new Set<number>();
    const queue = [i, ...followers(i)];
    const renamed = new Map<string, string>();
    let picture: number | undefined;

    if (c.picture !== undefined) {
      const name = firstOf(i, 2);
      const record = name === undefined ? undefined : blockRecord(name);

      if (record === undefined || name === undefined)
        throw new EditError(`${c.of} names a picture the file holds no record of`, c.statement);
      queue.push(record);
      picture = record;
      renamed.set(layerKey(name), c.picture.name);
    }

    const blockQueue: number[] = [];

    for (const b of c.blocks ?? []) {
      const record = byHandle.get(b.of);
      const name = record === undefined ? undefined : firstOf(record, 2);

      if (record === undefined || name === undefined)
        throw new EditError(`${c.of} shows a block the file holds no record of`, c.statement);
      blockQueue.push(record);
      renamed.set(layerKey(name), b.block.name);
    }

    const reach = (from: number[], into: Set<number>): void => {
      for (let q = 0; q < from.length; q++) {
        const k = from[q]!;

        if (into.has(k)) continue;
        into.add(k);
        from.push(...ownedOf(k));
      }
    };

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
      anew: (c.blocks ?? []).length > 0,
      of: c.of,
      inBlocks,
      records: [...set].sort((a, b) => a - b),
      left: new Set(),
    });
  }

  // What each statement copies, by its source handles.
  const ofStatement = new Map<number, Set<string>>();

  for (const t of taken) {
    let set = ofStatement.get(t.statement);

    if (set === undefined) ofStatement.set(t.statement, (set = new Set()));

    for (const k of t.records) set.add(canonicalHandle(doc.handle(k) ?? "?"));
  }

  const copiedBy = (statement: number, h: string): boolean =>
    /^[0-9A-Fa-f]{1,16}$/.test(h) && (ofStatement.get(statement)?.has(canonicalHandle(h)) ?? false);

  // A dimension or a multileader is copied with no DIMASSOC, so not associative, and what the
  // DIMASSOC owns goes with it: a DWG's DIMASSOC has no layout tsdraft codes again, and both
  // formats copy alike.
  taken.forEach((t, n) => {
    const left = new Set<string>();

    for (const k of t.records)
      if (kind(k) === "DIMASSOC") left.add(canonicalHandle(doc.handle(k)!));

    // A dictionary of nothing but what it leaves goes too, as the leading CAD app leaves no
    // extension dictionary on the copy of an entity whose DIMASSOC it leaves.
    for (const k of t.records) {
      if (kind(k) !== "DICTIONARY" || left.size === 0) continue;
      const entries = groups(k).filter((g) => g.code === 350 || g.code === 360);

      if (entries.length > 0 && entries.every((g) => left.has(canonicalHandle(g.value.trim()))))
        left.add(canonicalHandle(doc.handle(k)!));
    }

    for (let grew = left.size > 0; grew;) {
      grew = false;

      for (const k of t.records) {
        const o = doc.owner(k);
        const h = canonicalHandle(doc.handle(k) ?? "?");

        if (o !== undefined && left.has(canonicalHandle(o)) && !left.has(h)) {
          left.add(h);
          grew = true;
        }
      }
    }

    if (left.size > 0)
      taken[n] = {
        ...t,
        records: t.records.filter((k) => !left.has(canonicalHandle(doc.handle(k) ?? "?"))),
        left,
      };
  });

  // An associative hatch stays one only where the statement copies each of its boundaries.
  const hatchKept = (k: number, statement: number): boolean => {
    const bounds: string[] = [];
    let inHatch = false;

    for (const g of groups(k)) {
      if (g.code === 1001) break;

      if (g.code === 100) inHatch = g.value.trim() === "AcDbHatch";

      if (inHatch && g.code === 330) bounds.push(g.value.trim());
    }

    return bounds.length > 0 && bounds.every((h) => copiedBy(statement, h));
  };

  // The hatches each statement copies as hatches of none, which a boundary's copy no longer names
  // among its reactors.
  const unbound = new Map<number, Set<string>>();

  for (const t of taken)
    if (
      kind(t.entity) === "HATCH" &&
      Number(firstOf(t.entity, 71) ?? 0) === 1 &&
      !hatchKept(t.entity, t.statement)
    ) {
      let set = unbound.get(t.statement);

      if (set === undefined) unbound.set(t.statement, (set = new Set()));
      set.add(canonicalHandle(doc.handle(t.entity) ?? "?"));
    }

  // The key of a record a copy takes.
  const keyOf = (t: Taken, k: number, h: string): string =>
    t.inBlocks.has(k) ? copyKey(t.statement, h, t.of) : copyKey(t.statement, h);

  // The handle of each record a statement copies, by its key.
  const handles = new Map<string, string>();
  let next = from;

  for (const t of taken)
    for (const k of t.records) {
      const h = doc.handle(k);

      if (h === undefined) continue;
      const own = canonicalHandle(h);

      if (twice.has(own))
        throw new EditError(
          `The file holds ${own} in more than one record, so no copy takes it`,
          t.statement,
        );
      const key = keyOf(t, k, own);

      if (!handles.has(key)) handles.set(key, plan.handles.get(key) ?? hexOf(next++));
    }

  // A record of a block this copy makes anew is its own; any other the statement copies is the
  // statement's.
  const newOf = (t: Taken, h: string): string | undefined =>
    /^[0-9A-Fa-f]{1,16}$/.test(h)
      ? (handles.get(copyKey(t.statement, h, t.of)) ?? handles.get(copyKey(t.statement, h)))
      : undefined;

  // What the edit refuses that only the records tell, each copy's at once: a field, which the
  // file's list of fields names, a member of an associative network, and an annotative entity's
  // scale contexts, which a DWG's copy cannot code again.
  const refusals = new Refusals();

  for (const t of taken) {
    const of = canonicalHandle(doc.handle(t.entity) ?? "?");
    const contexts: string[] = [];

    for (const k of t.records) {
      const named = canonicalHandle(doc.handle(k) ?? "?");

      if (
        kind(k) === "DICTIONARY" &&
        groups(k).some((g) => g.code === 3 && g.value.trim() === "ACAD_FIELD")
      )
        refusals.add(`${of} holds a field, in ${named}, which no copy is made of`, t.statement);

      if (isContext(kind(k))) contexts.push(named);

      for (const r of doc.references(k)) {
        const j = byHandle.get(canonicalHandle(r.handle));

        // A copy whose anonymous blocks are made anew holds no association: what names the
        // network is a reactor, left out with every one outside the copy.
        if (j !== undefined && kind(j).startsWith("ACDBASSOC") && !(t.anew && r.code === 330))
          refusals.add(
            `${of} is held by the ${kind(j)} ${canonicalHandle(r.handle)} of an associative network, which no edit changes`,
            t.statement,
          );
      }
    }

    if (contexts.length > 0)
      refusals.add(
        `${of} is annotative, and no copy is made of its scale contexts, ${contexts.join(", ")}`,
        t.statement,
      );
  }

  refusals.throwAny();

  // The places new records go: the end of a section, of a table and of a block.
  const endOf = new Map<string, number>();
  const endtab = new Map<string, number>();
  const endblk = new Map<string, number>();
  let table: string | undefined;
  let block: string | undefined;

  for (let i = 0; i < doc.count; i++) {
    const k = kind(i);
    const s = section(i);

    if (k === "ENDSEC") endOf.set(section(i - 1), i);
    else if (s === "TABLES" && k === "TABLE") table = firstOf(i, 2);
    else if (s === "TABLES" && k === "ENDTAB" && table !== undefined) endtab.set(table, i);
    else if (s === "BLOCKS" && k === "BLOCK") block = canonicalHandle(firstOf(i, 330) ?? "0");
    else if (s === "BLOCKS" && k === "ENDBLK" && block !== undefined) endblk.set(block, i);
  }

  const paperSpace = (() => {
    for (let i = 0; i < doc.count; i++)
      if (section(i) === "TABLES" && kind(i) === "BLOCK_RECORD") {
        const name = layerKey(firstOf(i, 2) ?? "");

        if (name === "*paper_space") return canonicalHandle(doc.handle(i) ?? "");
      }

    return undefined;
  })();

  const before = new Map<number, string>();

  const put = (at: number | undefined, t: string, what: string): void => {
    if (at === undefined) throw new EditError(`The file has no place for ${what}`);
    before.set(at, (before.get(at) ?? "") + t);
  };

  const patched = new Map<number, string>();

  const recordText = (i: number): string => {
    const own = patched.get(i);

    if (own !== undefined) return own;
    const start = doc.starts[i]!;
    const b = base.get(i);

    return b === undefined ? text(start, start + doc.length(i)) : utf8.decode(b);
  };

  // The entries of the copy of a block's sort table `k`: each entity of the block `block`, in the
  // order the source draws them as the reader reads it, with the copies' own handles in rising
  // order as sort handles, since the copies' handles need not keep the source's order.
  let [tablesAdded, entriesAdded] = [0, 0];

  const sortedAnew = (t: Taken, k: number, block: string): string => {
    const b = byHandle.get(canonicalHandle(block));

    if (b === undefined) return "";
    tablesAdded++;
    const sorts = new Map<string, bigint>();
    const gs = groups(k);
    let inTable = false;

    for (let i = 0; i + 1 < gs.length; i++) {
      const [g, s] = [gs[i]!, gs[i + 1]!];

      if (g.code === 1001) break;

      if (g.code === 100) inTable = g.value.trim() === "AcDbSortentsTable";

      if (!inTable || g.code !== 331 || s.code !== 5) continue;
      const by = handleNumber(s.value.trim());

      if (handleNumber(g.value.trim()) !== undefined && by !== undefined)
        sorts.set(canonicalHandle(g.value.trim()), by);
    }

    const drawn = ownedOf(b)
      .filter((e) => section(e) === "BLOCKS" && kind(e) !== "BLOCK" && kind(e) !== "ENDBLK")
      .map((e) => {
        const own = canonicalHandle(doc.handle(e) ?? "0");

        return { copy: newOf(t, own) ?? own, by: sorts.get(own) ?? handleNumber(own) ?? 0n };
      })
      .sort((x, y) => (x.by < y.by ? -1 : x.by > y.by ? 1 : 0));

    const keys = drawn.map((d) => BigInt(`0x${d.copy}`)).sort((x, y) => (x < y ? -1 : 1));
    entriesAdded += drawn.length;

    return drawn
      .map((d, i) => `331${eol}${d.copy}${eol}  5${eol}${hexOf(keys[i]!)}${eol}`)
      .join("");
  };

  let pictures = 0;

  taken.forEach((t, n) => {
    const statement = t.statement;
    const renamed = t.renamed;
    const left = t.left;

    const unboundHere = unbound.get(statement);
    const mine = new Set(t.records.map((k) => canonicalHandle(doc.handle(k) ?? "?")));

    // What the copy transforms: the entity, what follows it, and its picture's entities.
    const transform = plan.copies[n]!.transform;
    const following = new Set(followers(t.entity));
    const moving = new Set([t.entity, ...following]);

    const pictureHandle =
      t.picture === undefined ? undefined : canonicalHandle(doc.handle(t.picture) ?? "?");

    if (pictureHandle !== undefined)
      for (const k of t.records) {
        const o = doc.owner(k);

        if (
          section(k) === "BLOCKS" &&
          kind(k) !== "BLOCK" &&
          kind(k) !== "ENDBLK" &&
          o !== undefined &&
          canonicalHandle(o) === pictureHandle
        )
          for (const f of [k, ...followers(k)]) moving.add(f);
      }

    // A record's bytes as the copy starts from them, moved where it moves, and their groups.
    const viewOf = (k: number): RecordView => {
      const start = doc.starts[k]!;
      const end = start + doc.length(k);
      let rec = bytes.subarray(start, end);

      if (!transform.identity && moving.has(k)) {
        const owner = kind(k) === "VERTEX" ? doc.owner(k) : undefined;
        const polyline = owner === undefined ? undefined : byHandle.get(canonicalHandle(owner));

        const made = moveRecord(
          kind(k),
          groups(k),
          transform,
          polyline === undefined ? undefined : groups(polyline),
        );

        if (isString(made))
          throw new EditError(`${canonicalHandle(doc.handle(k) ?? "?")}: ${made}`, statement);
        rec = spliced(bytes, start, end, made);
      }

      const g = groupsOf(rec, 0, rec.length);

      if (g === undefined)
        throw new EditError(
          `The copy of ${canonicalHandle(doc.handle(k) ?? "?")} does not read as groups`,
          statement,
        );

      return { bytes: rec, groups: g };
    };

    for (const k of t.records) {
      const own = canonicalHandle(doc.handle(k) ?? "?");
      const k0 = kind(k);
      const view = viewOf(k);
      const gs = view.groups;

      const text = (from: number, to: number): string => {
        try {
          return utf8.decode(view.bytes.subarray(from, to));
        } catch {
          throw new EditError(
            "A record a copy takes is not UTF-8, as the 2018 format holds its text",
            statement,
          );
        }
      };

      const assoc = k0 === "HATCH" && Number(firstOf(k, 71) ?? 0) === 1;
      const keepAssoc = assoc && hatchKept(k, statement);
      let out = "";
      let braces: string | undefined;
      let inData = false;
      let inMark = false;
      let subclass = "";
      let sorted = false;
      // The group 102 that opens a list, held until an item of it is written; a list whose every
      // item is left out is left out whole.
      let opened: string | undefined;
      let dropped = 0;

      const lineOf = (g: HeldGroup, value: string): string =>
        text(g.start, g.valueStart) + value + text(g.valueEnd, g.end);

      for (let gi = 0; gi < gs.length; gi++) {
        const g = gs[gi]!;
        const v = g.value.trim();

        if (g.code === 1001) {
          inData = true;
          inMark = v === MARK_APP;
        }

        // A copy holds no mark of an addition: it is not what the edit added.
        if (inMark) continue;

        if (g.code === 100) subclass = v;

        if (g.code === 102 && !inData) {
          if (v.startsWith("{")) {
            braces = v.toUpperCase();
            opened = text(g.start, g.end);
            dropped = 0;
            continue;
          }

          if (opened === undefined || dropped === 0) out += (opened ?? "") + text(g.start, g.end);
          braces = undefined;
          opened = undefined;
          continue;
        }

        const emit = (line: string): void => {
          if (opened !== undefined) {
            out += opened;
            opened = undefined;
          }

          out += line;
        };

        // A copied block's sort table is written anew, after the block it orders: its first 330,
        // which the reader takes for the table's block, as a malformed table may hold more.
        if (k0 === "SORTENTSTABLE" && subclass === "AcDbSortentsTable" && !inData) {
          if (g.code === 331 || g.code === 5) continue;

          if (g.code === 330) {
            emit(lineOf(g, newOf(t, v) ?? v) + (sorted ? "" : sortedAnew(t, k, v)));
            sorted = true;
            continue;
          }
        }

        if (g.code === 5 || (g.code === 105 && k0 === "DIMSTYLE")) {
          emit(lineOf(g, newOf(t, v) ?? v));
          continue;
        }

        // A dictionary's entry of what the copy leaves out goes with it: its name and its handle.
        if (k0 === "DICTIONARY" && g.code === 3 && !inData) {
          const nextGroup = gs[gi + 1];

          if (
            nextGroup !== undefined &&
            (nextGroup.code === 350 || nextGroup.code === 360) &&
            left.has(canonicalHandle(nextGroup.value.trim()))
          ) {
            gi++;
            continue;
          }
        }

        // An associative hatch made one of none: no boundary, and its count of them 0.
        if (assoc && !keepAssoc && subclass === "AcDbHatch" && !inData) {
          if (g.code === 71) {
            emit(lineOf(g, g.value.replace(/1/, "0")));
            continue;
          }

          if (g.code === 97) {
            emit(lineOf(g, g.value.replace(/\d+/, "0")));
            continue;
          }

          if (g.code === 330) continue;
        }

        // Extended data is copied as it is.
        if (refersBy(g.code) && !inData && HANDLE.test(v) && !/^0+$/.test(v)) {
          const to = newOf(t, v);

          // A reactor naming a record outside the copy is left out, and so is one of what it
          // leaves and one of a hatch copied as a hatch of none, and an insert a block's record
          // lists that this copy does not make.
          if (
            left.has(canonicalHandle(v)) ||
            (braces === "{ACAD_REACTORS" &&
              g.code === 330 &&
              (to === undefined || (unboundHere?.has(canonicalHandle(v)) ?? false))) ||
            (braces === "{BLKREFS" && g.code === 331 && !mine.has(canonicalHandle(v)))
          ) {
            dropped++;
            continue;
          }

          emit(to === undefined ? text(g.start, g.end) : lineOf(g, to));
          continue;
        }

        // The name of a block the copy takes, which its copy takes anew, where a block's record,
        // the block, an insert or the dimension names it.
        const to =
          (g.code === 2 || (g.code === 3 && k0 === "BLOCK")) &&
          (k0 === "BLOCK_RECORD" || k0 === "BLOCK" || k0 === "INSERT" || k === t.entity)
            ? renamed.get(layerKey(v))
            : undefined;

        if (to !== undefined) {
          emit(lineOf(g, to));
          continue;
        }

        emit(text(g.start, g.end));
      }

      // Where it goes: an entity of the copy's space at the end of the space, a block's record
      // at the end of its table, a picture's records at the end of the blocks, and an object at
      // the end of the objects.
      const s = section(k);

      if (k === t.entity || following.has(k)) {
        const owner = canonicalHandle(firstOf(t.entity, 330) ?? "0");
        const inEntities = section(t.entity) === "ENTITIES" || owner === paperSpace;
        put(inEntities ? endOf.get("ENTITIES") : endblk.get(owner), out, "a copy in its space");
      } else if (s === "TABLES" && k0 === "BLOCK_RECORD") {
        put(endtab.get("BLOCK_RECORD"), out, "a picture's block record");
        pictures++;
      } else if (s === "BLOCKS") put(endOf.get("BLOCKS"), out, "a picture");
      else if (s === "OBJECTS") put(endOf.get("OBJECTS"), out, "a copy's object");
      else
        throw new EditError(
          `A copy takes the ${k0} ${own}, which tsdraft does not place`,
          statement,
        );
    }
  });

  // Each copied insert joins its block's list of inserts.
  for (const t of taken)
    for (const k of t.records) {
      if (kind(k) !== "INSERT") continue;
      const name = firstOf(k, 2);

      // An insert of a block the copy takes is in the list of that block's copy.
      if (name === undefined || t.renamed.has(layerKey(name))) continue;
      const record = blockRecord(name);
      const own = newOf(t, canonicalHandle(doc.handle(k) ?? "?"));

      if (record === undefined || own === undefined) continue;
      const was = recordText(record);
      const listed = withListed(was, "{BLKREFS", 331, own, eol);

      if (listed !== was) patched.set(record, listed);
    }

  if (pictures > 0) {
    let at: number | undefined;

    for (let i = 0; i < doc.count && at === undefined; i++)
      if (section(i) === "TABLES" && kind(i) === "TABLE" && firstOf(i, 2) === "BLOCK_RECORD")
        at = i;

    if (at === undefined) throw new EditError("The file has no table of block records");
    patched.set(at, withCount(recordText(at), pictures, eol));
  }

  // A read keeps sort tables and their entries only up to its limits, past which the copies'
  // tables would read otherwise than they are written. This is the reader's rule, mirrored for
  // the records as the edit writes them.
  if (tablesAdded > 0) {
    const blockRecords = new Set<string>();

    for (let i = 0; i < doc.count; i++) {
      if (erased.has(i) || section(i) !== "TABLES" || kind(i) !== "BLOCK_RECORD") continue;

      // Its first raw group 5, or its 105 where that is no handle, as the reader takes a table
      // record's handle.
      const raw = (c: number) => groups(i).find((g) => g.code === c)?.value;
      const handle = handleKey(raw(5)) ?? handleKey(raw(105));

      if (handle !== undefined) blockRecords.add(handle);
    }

    const owners = new Set<string>();
    let entries = entriesAdded;

    for (let i = 0; i < doc.count; i++) {
      if (erased.has(i) || section(i) !== "OBJECTS" || kind(i) !== "SORTENTSTABLE") continue;
      const patchedTable = base.get(i);

      const gs =
        patchedTable === undefined ? groups(i) : groupsOf(patchedTable, 0, patchedTable.length);

      if (gs === undefined)
        throw new EditError(
          `The record ${doc.handle(i) ?? `at byte ${doc.starts[i]}`} does not read as groups`,
        );

      let inTable = false;
      let ownerSeen = false;
      let owner: string | undefined;
      let before: HeldGroup | undefined;
      let held = 0;

      for (const g of gs) {
        if (g.code === 100) {
          inTable = g.value === "AcDbSortentsTable";
          continue;
        }

        if (!inTable) continue;

        if (!ownerSeen && g.code === 330) {
          ownerSeen = true;
          owner = handleKey(g.value.trim());
        }

        if (before?.code === 331 && g.code === 5) {
          const [entity, sort] = [before.value.trim(), g.value.trim()];

          if (HANDLE.test(entity) && HANDLE.test(sort)) held++;
        }

        before = g;
      }

      if (owner === undefined || !blockRecords.has(owner)) continue;
      owners.add(owner);
      entries += held;
    }

    const tables = tablesAdded + owners.size;

    if (tables > CENSUS_LIMIT || entries > GEOMETRY_ITEMS)
      throw new EditError(
        `The copies would leave the file ${tables} sort tables of ${entries} entries, more than a read keeps: ${CENSUS_LIMIT} tables and ${GEOMETRY_ITEMS} entries`,
      );
  }

  return { before, patched, next };
}
