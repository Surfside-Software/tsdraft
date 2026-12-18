// The records of a document as an edit reads and changes them: each decoded with its schema, held
// to encode back byte for byte before it is changed, and the records that refer to each, found once
// for all.
import { EditError } from "../../edit/model.ts";
import { encodeObject } from "./object-frame.ts";
import { object } from "../../read/dwg/object-schemas.ts";
import { isString } from "./guards.ts";
import { fieldOf, isHandle, type Rec, type Value } from "../../read/dwg/schema.ts";
import { absolute, isEntityType, RECORD, type DwgDocument } from "../../read/dwg/document.ts";
import type { DecodeBudget } from "../../read/dwg/decode.ts";
import { decodeBudgetOf, FIXED_KINDS } from "../../read/dwg/reader.ts";
import { hexOf, keyOf } from "../../read/dwg/handles.ts";
import { decodeObject, paddingOf, readRawObject, schemaFor } from "../../read/dwg/objects.ts";
import { ENTITY_COMMON } from "../../read/dwg/schemas.ts";
import { readClasses } from "../../read/dwg/sections.ts";

const OBJECT_COMMON = object();

/** A record decoded with its schema, and the pad bit its bytes end with. */
export interface Decoded {
  readonly rec: Rec;
  readonly pad: 0 | 1;
}

/** The records that refer to one, and the place of each reference among the referrer's. */
export interface Referrers {
  readonly from: Uint32Array;
  readonly at: Uint32Array;
}

export class Records {
  readonly doc: DwgDocument;
  /** What decoding the edit's records may build: as much as a read of the file may. */
  readonly budget: DecodeBudget;
  readonly #decoded = new Map<number, Decoded | string>();
  readonly #entityClasses = new Set<number>();
  #referrers: { starts: Uint32Array; from: Uint32Array; at: Uint32Array } | undefined;
  #children: { starts: Uint32Array; list: Uint32Array } | undefined;

  constructor(doc: DwgDocument) {
    this.doc = doc;
    this.budget = decodeBudgetOf(doc.file.length);
    const classes = doc.container.sections.find((s) => s.name === "AcDb:Classes");

    if (classes && classes.problem === undefined)
      for (const k of readClasses(classes.data, undefined, this.budget).classes)
        if (k["itemClassId"] === 0x1f2) this.#entityClasses.add(fieldOf.number(k, "classNumber")!);
  }

  /** The DXF name of record `i`'s kind. */
  kind(i: number): string {
    const type = this.doc.types[i]!;

    return this.doc.classNames.get(type) ?? FIXED_KINDS[type] ?? `type ${type}`;
  }

  isEntity(i: number): boolean {
    const type = this.doc.types[i]!;

    return type >= 500 ? this.#entityClasses.has(type) : isEntityType(type);
  }

  /** The record that holds a handle's key, or undefined. */
  index(key: number): number | undefined {
    return this.doc.byHandle.get(key);
  }

  /** The record of a handle as the read gives it, in hexadecimal digits. */
  indexOfHex(handle: string): number | undefined {
    return /^[0-9A-Fa-f]{1,16}$/.test(handle)
      ? this.doc.byHandle.get(keyOf(BigInt(`0x${handle}`)))
      : undefined;
  }

  hex(i: number): string {
    return hexOf(this.doc.handles[i]!);
  }

  /** The key a handle field names, as `absolute` gives it, or undefined for a field of no handle. */
  key(i: number, h: Value | undefined): number | undefined {
    if (!isHandle(h)) return undefined;
    const k = absolute(h.code, h.value, this.doc.handles[i]!);

    return k === 0 ? undefined : k;
  }

  #raw(i: number) {
    const d = this.doc;

    return readRawObject(d.objects, { handle: d.handles[i]!, offset: d.offsets[i]! }, d.format);
  }

  /**
   * Record `i` decoded with its schema, where its bytes encode back unchanged, or why it cannot be
   * changed.
   */
  decoded(i: number): Decoded | string {
    const held = this.#decoded.get(i);

    if (held !== undefined) return held;
    let out: Decoded | string;
    const flags = this.doc.flags[i]!;

    if (flags & (RECORD.broken | RECORD.crc | RECORD.anything))
      out = `its record does not read whole`;
    else {
      const raw = this.#raw(i);
      const fields = schemaFor(raw.type, this.doc.classNames.get(raw.type));

      if (!fields) out = `tsdraft has no layout for the kind ${this.kind(i)}`;
      else {
        const d = decodeObject(raw, this.doc.classNames, fields, true, this.budget);

        if (d.problem !== undefined || !d.rec) out = `its record does not decode: ${d.problem}`;
        else {
          const pad = paddingOf(d);
          const again = encodeObject(raw.type, fields, d.rec, pad);
          out = sameBytes(again, raw.bytes)
            ? { rec: d.rec, pad }
            : "its record does not encode back to its bytes";
        }
      }
    }

    this.#decoded.set(i, out);

    return out;
  }

  /** Record `i` decoded, or an `EditError` naming why it cannot be changed. */
  changeable(i: number, why: string, statement: number | undefined): Decoded {
    const d = this.decoded(i);

    if (isString(d))
      throw new EditError(
        `${why} changes the ${this.kind(i)} ${this.hex(i)}, and ${d}, so it is refused`,
        statement,
      );

    return d;
  }

  /** Record `i` encoded from `rec`, with its own pad bit. */
  encode(i: number, rec: Rec, pad: 0 | 1): Uint8Array {
    const type = this.doc.types[i]!;
    const fields = schemaFor(type, this.doc.classNames.get(type))!;

    return encodeObject(type, fields, rec, pad);
  }

  /** The common start of record `i`, as far as its handles, or undefined where it does not read. */
  head(i: number): Rec | undefined {
    if (this.doc.flags[i]! & RECORD.broken) return undefined;

    const d = decodeObject(
      this.#raw(i),
      this.doc.classNames,
      this.isEntity(i) ? ENTITY_COMMON : OBJECT_COMMON,
      false,
      this.budget,
    );

    return d.problem === undefined ? d.rec : undefined;
  }

  /** The records whose owner is record `i`, in the order of the file. */
  children(i: number): Uint32Array {
    if (!this.#children) {
      const d = this.doc;
      const counts = new Uint32Array(d.count + 1);
      const ownerOf = new Int32Array(d.count).fill(-1);

      for (let k = 0; k < d.count; k++) {
        if (d.flags[k]! & RECORD.replaced || d.owners[k] === 0) continue;
        const o = d.byHandle.get(d.owners[k]!);

        if (o === undefined || o === k) continue;
        ownerOf[k] = o;
        counts[o + 1]!++;
      }

      for (let k = 0; k < d.count; k++) counts[k + 1]! += counts[k]!;
      const list = new Uint32Array(counts[d.count]!);
      const fill = counts.slice(0, d.count);

      for (let k = 0; k < d.count; k++) if (ownerOf[k]! >= 0) list[fill[ownerOf[k]!]!++] = k;
      this.#children = { starts: counts, list };
    }

    const c = this.#children;

    return c.list.subarray(c.starts[i]!, c.starts[i + 1]!);
  }

  /**
   * Each reference to record `i` from another record: the record that holds it, and the place of
   * the reference in the document's lists.
   */
  referrers(i: number): Referrers {
    if (!this.#referrers) {
      const d = this.doc;
      const targets = new Int32Array(d.refHandles.length).fill(-1);
      const counts = new Uint32Array(d.count + 1);

      for (let k = 0; k < d.count; k++) {
        if (d.flags[k]! & RECORD.replaced) continue;

        for (let r = d.refStarts[k]!; r < d.refStarts[k + 1]!; r++) {
          const t = d.byHandle.get(d.refHandles[r]!);

          if (t === undefined || t === k) continue;
          targets[r] = t;
          counts[t + 1]!++;
        }
      }

      for (let k = 0; k < d.count; k++) counts[k + 1]! += counts[k]!;
      const from = new Uint32Array(counts[d.count]!);
      const at = new Uint32Array(counts[d.count]!);
      const fill = counts.slice(0, d.count);

      for (let k = 0; k < d.count; k++)
        for (let r = d.refStarts[k]!; r < d.refStarts[k + 1]!; r++) {
          const t = targets[r]!;

          if (t < 0) continue;
          from[fill[t]!] = k;
          at[fill[t]!++] = r;
        }

      this.#referrers = { starts: counts, from, at };
    }

    const x = this.#referrers;

    return {
      from: x.from.subarray(x.starts[i]!, x.starts[i + 1]!),
      at: x.at.subarray(x.starts[i]!, x.starts[i + 1]!),
    };
  }
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;

  return true;
}
