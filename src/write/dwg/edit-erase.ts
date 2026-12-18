// What an erasure takes out of a DWG, and how each record that refers to it changes. What it takes
// out is left out, not decoded; every reference to it from a record that stays must be one this
// module has a rule for, in a list of that record's own, and the record must encode back through
// its schema.
import { EditError } from "../../edit/model.ts";
import { isObjectOrArray, isString } from "./guards.ts";
import { fieldOf, isHandle, type Rec, type Value } from "../../read/dwg/schema.ts";
import { HELD, RECORD, unreadOf } from "../../read/dwg/document.ts";
import { HANDLE_DIGITS, handleOf } from "../../read/dwg/handles.ts";
import type { Decoded, Records } from "./edit-records.ts";
import { TYPE } from "../../read/dwg/object-schemas.ts";
import { EXTRA_TYPE } from "../../read/dwg/schemas.ts";

/** The types of the tables' control objects, which list their records (spec 20.4.53 and on). */
const CONTROLS: ReadonlySet<number> = new Set([
  TYPE.BLOCK_CONTROL,
  TYPE.LAYER_CONTROL,
  TYPE.STYLE_CONTROL,
  TYPE.LTYPE_CONTROL,
  TYPE.VIEW_CONTROL,
  TYPE.UCS_CONTROL,
  TYPE.VPORT_CONTROL,
  TYPE.APPID_CONTROL,
  TYPE.DIMSTYLE_CONTROL,
]);

/** The kinds whose picture is a block of their own, which goes with them. */
const PICTURED: ReadonlySet<string> = new Set([
  "DIMENSION",
  "LARGE_RADIAL_DIMENSION",
  "ARC_DIMENSION",
  "ACAD_TABLE",
]);

/** A list field of a record and the count before it, and the lists kept beside it by place. */
interface ListRule {
  readonly list: string;
  readonly count?: string;
  readonly beside?: readonly string[];
}

/** The lists of a record an erasure takes an object out of, by the record's type or class. */
function listsOf(records: Records, i: number): readonly ListRule[] {
  const type = records.doc.types[i]!;
  const rules: ListRule[] = [{ list: "reactors", count: "reactorCount" }];

  if (type === TYPE.BLOCK_HEADER)
    rules.push(
      { list: "ownedEntities", count: "ownedCount" },
      { list: "inserts", beside: ["insertMarks"] },
    );
  else if (CONTROLS.has(type)) rules.push({ list: "entries", count: "entryCount" });
  else if (type === EXTRA_TYPE.GROUP) rules.push({ list: "entities", count: "entityCount" });
  // A dictionary's entry, its name beside its object, as a field's goes from its text's.
  else if (type === TYPE.DICTIONARY)
    rules.push({ list: "entries", count: "entryCount", beside: ["names"] });
  else {
    const name = records.doc.classNames.get(type);

    if (name === "SORTENTSTABLE")
      rules.push({ list: "entities", count: "entryCount", beside: ["sortHandles"] });
    else if (name === "FIELDLIST") rules.push({ list: "fields", count: "fieldCount" });
  }

  return rules;
}

/** The first handle of a decoded record, at any depth, whose key `gone` holds, with its field. */
function heldHandle(
  records: Records,
  i: number,
  rec: Rec,
  gone: (key: number) => boolean,
): string | undefined {
  const stack: [Value, string][] = Object.entries(rec).map(([k, v]) => [v, k]);

  while (stack.length > 0) {
    const [v, path] = stack.pop()!;

    if (!isObjectOrArray(v)) continue;

    if (isHandle(v)) {
      const key = records.key(i, v);

      if (key !== undefined && gone(key)) return path;
      continue;
    }

    if (path === "eed") continue;

    for (const [k, x] of Object.entries(v))
      // SAFETY: each item of a decoded list, and each field of a decoded record or color, is a value.
      stack.push([x as Value, `${path}.${k}`]);
  }

  return undefined;
}

export interface Erasure {
  /** One for each record the erasure takes out. */
  readonly erased: Uint8Array;
  /** The statement that takes out each record, or -1. */
  readonly statementOf: Int32Array;
}

/**
 * What an erasure of `named`, records by the statement that names each, takes out, and the records
 * it changes, decoded and changed, in `changed`. Throws an `EditError` for an erasure this module
 * has no rule for.
 */
export function erasure(
  records: Records,
  named: ReadonlyMap<number, number>,
  changed: Map<number, Decoded>,
): Erasure {
  const doc = records.doc;
  const erased = new Uint8Array(doc.count);
  const statementOf = new Int32Array(doc.count).fill(-1);

  if (named.size === 0) return { erased, statementOf };
  const queue: number[] = [];

  const take = (i: number, statement: number): void => {
    if (erased[i]) return;
    erased[i] = 1;
    statementOf[i] = statement;
    queue.push(i);
  };

  for (const [i, s] of named) take(i, s);
  const what = (i: number) => `${records.kind(i)} ${records.hex(i)}`;
  const unread = (i: number) => unreadOf(doc, i, records.isEntity(i), records.budget);

  // Each record and what it owns: an insert's attributes and SEQEND, a polyline's vertices, an
  // extension dictionary and its entries, an image's reactor, a field's children, and a picture's
  // block with its entities.
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n]!;
    const s = statementOf[i]!;

    if (doc.flags[i]! & (RECORD.anything | RECORD.broken))
      throw new EditError(
        `The erasure takes out the ${what(i)}, whose references do not all read (${doc.flags[i]! & RECORD.anything ? unread(i).why : "its record does not read"}), so what refers to it cannot be told`,
        s,
      );

    if (records.head(i)?.hasDataStoreData === 1)
      throw new EditError(
        `The erasure takes out the ${what(i)}, whose data the file's data storage holds, which no edit changes`,
        s,
      );

    for (const c of records.children(i)) take(c, s);

    if (PICTURED.has(records.kind(i))) {
      const d = records.decoded(i);
      const block = isString(d) ? undefined : records.key(i, d.rec.block);
      const b = block === undefined ? undefined : records.index(block);

      if (b !== undefined && pictureAlone(records, b, i)) take(b, s);
    }
  }

  // Every reference to what goes, from a record that stays, the header's among them.
  for (const h of doc.headerRefs) {
    const i = records.index(h);

    if (i !== undefined && erased[i])
      throw new EditError(
        `The erasure takes out the ${what(i)}, which the file's header names`,
        statementOf[i],
      );
  }

  const touched = new Map<number, number>();

  for (let n = 0; n < queue.length; n++) {
    const e = queue[n]!;
    const { from, at } = records.referrers(e);

    for (let k = 0; k < from.length; k++) {
      const r = from[k]!;

      if (erased[r]) continue;

      if (doc.refHeld[at[k]!] !== HELD.handles)
        throw new EditError(
          `The erasure takes out the ${what(e)}, which the ${what(r)} names in its ${doc.refHeld[at[k]!] === HELD.data ? "data" : "extended data"}`,
          statementOf[e],
        );

      if (!touched.has(r)) touched.set(r, statementOf[e]!);
    }
  }

  // A record whose references do not all read may refer to what goes, but for an XRECORD whose
  // data alone does not read and holds none of the handles of what goes as `HandleSearch` finds
  // them.
  let search: HandleSearch | undefined;

  for (let i = 0; i < doc.count; i++) {
    if (erased[i] || doc.flags[i]! & RECORD.replaced || !(doc.flags[i]! & RECORD.anything))
      continue;
    const { why, data } = unread(i);

    if (data === undefined)
      throw new EditError(
        `The ${what(i)}'s references do not all read (${why}), so it may refer to what the erasure takes out, and the erasure is refused. An edit may still move or change what it would take out`,
        named.values().next().value,
      );
    search ??= new HandleSearch(queue.map((e) => handleOf(doc.handles[e]!)));
    const found = search.find(data);

    if (found !== undefined) {
      const e = queue[found.handle]!;

      throw new EditError(
        `The erasure takes out the ${what(e)}, whose handle the ${what(i)}'s data holds at byte ${found.at} as ${found.as}, and ${why}, so it may refer to the ${what(e)}, and the erasure is refused. An edit may still move or change it`,
        statementOf[e],
      );
    }
  }

  const gone = (key: number): boolean => {
    const i = records.index(key);

    return i !== undefined && erased[i] === 1;
  };

  for (const [r, s] of touched) {
    const was = changed.get(r) ?? records.changeable(r, "The erasure", s);
    const rec: Rec = { ...was.rec };

    for (const rule of listsOf(records, r)) {
      const list = fieldOf.handles(rec, rule.list);

      if (!list) continue;
      const keep = list.map((h) => !gone(records.key(r, h) ?? 0));

      if (keep.every(Boolean)) continue;
      const kept = list.filter((_, k) => keep[k]);
      rec[rule.list] = kept;

      for (const name of rule.beside ?? []) {
        const beside = rec[name];

        // SAFETY: a list kept beside another by place is a list in the schema, as that one is.
        rec[name] = (beside as Value[]).filter((_, k) => keep[k]);
      }

      if (rule.count !== undefined) rec[rule.count] = kept.length;
    }

    const left = heldHandle(records, r, rec, gone);

    if (left !== undefined)
      throw new EditError(
        `The erasure takes out what the ${what(r)} names by its ${left}, which no rule takes out of it, so it is refused`,
        s,
      );
    changed.set(r, { rec, pad: was.pad });
  }

  return { erased, statementOf };
}

/** Where a search of data found a handle, the handle's place among those searched, and how. */
export interface Found {
  readonly at: number;
  readonly handle: number;
  readonly as: string;
}

/** A hexadecimal digit's character code in capitals, or undefined for another code. */
const digitOf = (c: number): number | undefined =>
  (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46)
    ? c
    : c >= 0x61 && c <= 0x66
      ? c - 0x20
      : undefined;

/**
 * The handles an erasure takes out, looked for in the data of an XRECORD that does not read to its
 * end. Past where it stops, the groups cannot be told apart, so one rule holds for the whole data:
 * 8 bytes equal to a handle, lowest or highest byte first, at any byte, as a handle's group code
 * and extended data hold one; and a handle's digits, in its shortest form and either case,
 * anywhere among hexadecimal digits of 8-bit text or of UTF-16 text lowest byte first, whatever is
 * beside them, as a group 1005 holds one. Text stored highest byte first is not looked for. The
 * search refuses more than the data forbids, since a short handle's digits can occur by chance in
 * binary data. Each byte costs at most 32 lookups, whatever the handles.
 */
export class HandleSearch {
  #probes = 0;
  /** Each handle's place by its low 32 bits, then its high 32. */
  readonly #words = new Map<number, Map<number, number>>();
  /** Each handle's place by its hexadecimal digits, in capitals and with no leading zero. */
  readonly #texts = new Map<string, number>();

  constructor(handles: readonly bigint[]) {
    handles.forEach((h, k) => {
      const low = Number(h & 0xffffffffn);
      let high = this.#words.get(low);

      if (!high) this.#words.set(low, (high = new Map()));

      if (!high.has(Number(h >> 32n))) high.set(Number(h >> 32n), k);
      const text = h.toString(16).toUpperCase();

      if (!this.#texts.has(text)) this.#texts.set(text, k);
    });
  }

  /** How many lookups the searches have made. */
  get probes(): number {
    return this.#probes;
  }

  /** The first place `data` holds one of the handles, in bytes and then in text, or undefined. */
  find(data: Uint8Array): Found | undefined {
    return (
      this.#bytes(data) ??
      this.#text(data, 1, 0) ??
      this.#text(data, 2, 0) ??
      this.#text(data, 2, 1)
    );
  }

  #word(low: number, high: number): number | undefined {
    this.#probes++;
    const highs = this.#words.get(low);

    if (!highs) return undefined;
    this.#probes++;

    return highs.get(high);
  }

  #bytes(data: Uint8Array): Found | undefined {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

    for (let at = 0; at + 8 <= data.length; at++) {
      const first = this.#word(view.getUint32(at, true), view.getUint32(at + 4, true));

      if (first !== undefined) return { at, handle: first, as: "8 bytes lowest first" };
      const last = this.#word(view.getUint32(at + 4, false), view.getUint32(at, false));

      if (last !== undefined) return { at, handle: last, as: "8 bytes highest first" };
    }

    return undefined;
  }

  /**
   * The digits of `width` bytes each from every place `from`, `from + width` and on, up to
   * `HANDLE_DIGITS` of them, each prefix looked up.
   */
  #text(data: Uint8Array, width: 1 | 2, from: number): Found | undefined {
    const digit = (p: number): number | undefined =>
      p + width <= data.length && (width === 1 || data[p + 1] === 0)
        ? digitOf(data[p]!)
        : undefined;

    const as = width === 1 ? "text" : "UTF-16 text, lowest byte first";

    for (let at = from; at + width <= data.length; at += width) {
      let digits = "";

      for (let p = at; digits.length < HANDLE_DIGITS; p += width) {
        const d = digit(p);

        if (d === undefined) break;
        digits += String.fromCharCode(d);
        this.#probes++;
        const k = this.#texts.get(digits);

        if (k !== undefined) return { at, handle: k, as };
      }
    }

    return undefined;
  }
}

/**
 * True when a picture's block record names `*D` or `*T` and nothing refers to it but the table's
 * control object, what it owns and the entity `of`.
 */
function pictureAlone(records: Records, b: number, of: number): boolean {
  const doc = records.doc;

  if (doc.types[b] !== TYPE.BLOCK_HEADER) return false;
  const d = records.decoded(b);

  if (isString(d) || !/^\*[DT]/i.test(String(d.rec.name))) return false;
  // What the block record owns, and what that owns, such as the sort table of its dictionary.
  const own = new Set<number>([b]);
  const queue = [b];

  for (let n = 0; n < queue.length; n++)
    for (const c of records.children(queue[n]!))
      if (!own.has(c)) {
        own.add(c);
        queue.push(c);
      }

  const { from } = records.referrers(b);

  for (const r of from) if (r !== of && !own.has(r) && !CONTROLS.has(doc.types[r]!)) return false;

  return true;
}
