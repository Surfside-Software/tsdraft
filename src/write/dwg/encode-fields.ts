// Encode a record's named fields in the data, text and handle streams (spec 20.1).
import { BitWriter } from "./bits.ts";
import {
  holds,
  isScalarType,
  R2018,
  TOP,
  type Cmc,
  type Eed,
  type Enc,
  type Field,
  type FieldContext,
  type Handle,
  type Rec,
  type ScalarType,
  type Value,
} from "../../read/dwg/schema.ts";

export interface Streams {
  data: BitWriter;
  text: BitWriter;
  handles: BitWriter;
}

export function newStreams(): Streams {
  return { data: new BitWriter(), text: new BitWriter(), handles: new BitWriter() };
}

export function encodeFields(
  fields: readonly Field[],
  rec: Rec,
  s: Streams,
  ctx: FieldContext = TOP,
): void {
  for (const f of fields) {
    if (!holds(f, R2018)) continue;

    if (f.when && !f.when(rec, ctx)) {
      if (rec[f.name] !== undefined) throw new TypeError(`field ${f.name} is set but not written`);
      continue;
    }

    const v = rec[f.name];
    const type = f.type;

    if (v === undefined) throw new TypeError(`field ${f.name} is missing`);

    if (f.endsWith) {
      // SAFETY: a field that ends with bytes is a list of "RC" numbers.
      const bytes = v as number[];

      if (
        !Array.isArray(v) ||
        !f.endsWith.some((end) => end.every((b, i) => bytes[bytes.length - end.length + i] === b))
      )
        throw new TypeError(`field ${f.name} needs bytes that end as it ends`);

      for (const b of bytes) encodeScalar(f, "RC", b, rec, s, ctx);
    } else if (f.zeroEnded && !isScalarType(type)) {
      const lead = type[0]!;
      // SAFETY: a zero-ended field of fields is a list of records.
      const items = v as Rec[];

      if (!Array.isArray(v) || items.some((item) => item[lead.name] === 0))
        throw new TypeError(`field ${f.name} needs items whose ${lead.name} is not 0`);
      items.forEach((item, i) => {
        encodeFields(type, item, s, {
          parent: rec,
          index: i,
          prev: items[i - 1],
        });
      });
      encodeFields([lead], { [lead.name]: 0 }, s, {
        parent: rec,
        index: v.length,
        prev: undefined,
      });
    } else if (f.zeroEnded) {
      if (!Array.isArray(v) || !isScalarType(type) || v.some((item) => item === 0))
        throw new TypeError(`field ${f.name} needs an array of non-zero numbers`);

      // SAFETY: a zero-ended field of one encoding is a list of numbers.
      for (const item of [...(v as number[]), 0]) {
        encodeScalar(f, type, item, rec, s, ctx);
      }
    } else if (f.count) {
      const n = f.count(rec, ctx);

      if (!Array.isArray(v) || v.length !== n)
        throw new TypeError(`field ${f.name} needs an array of ${n}`);
      // SAFETY: a field with a count is a list of values of its type, records for a field of
      // fields.
      const items = v as Value[];

      for (let i = 0; i < n; i++) {
        const item = items[i]!;

        const c: FieldContext = {
          parent: rec,
          index: i,
          // SAFETY: only the fields of a record read `prev`, and their items are records.
          prev: i > 0 ? (items[i - 1] as Rec) : undefined,
        };

        if (isScalarType(type)) encodeScalar(f, type, item, rec, s, c);
        else {
          // SAFETY: an item of a field of fields is a record.
          encodeFields(type, item as Rec, s, c);
        }
      }
    } else if (isScalarType(type)) encodeScalar(f, type, v, rec, s, ctx);
    else {
      // SAFETY: a field of fields holds a record.
      encodeFields(type, v as Rec, s, { parent: rec, index: 0, prev: undefined });
    }
  }
}

// The writer builds each record from the schema it is encoded with, so a field holds the value
// its encoding names: a number, a point, a text, a handle, a color or extended data.
function encodeScalar(f: Field, type: ScalarType, v: Value, rec: Rec, s: Streams, c: FieldContext) {
  const d = s.data;
  // SAFETY: the encodings that read `n` are of one number.
  const n = v as number;
  // SAFETY: the encodings that read `p` are of points.
  const p = v as number[];

  switch (type) {
    case "B":
      return d.bit(n);
    case "BB":
      return d.bb(n);
    case "BS":
      return d.bs(n);
    case "BL":
      return d.bl(n);
    case "BLL":
      // SAFETY: a "BLL" field holds a bigint.
      return d.bll(v as bigint);
    case "BD":
      return d.bd(n);
    case "RC":
      return d.rc(n);
    case "RS":
      return d.rs(n);
    case "RL":
      return d.rl(n);
    case "RD":
      return d.rd(n);
    case "2RD":
    case "3RD":
      for (const x of p) d.rd(x);

      return;
    case "2BD":
    case "3BD":
      for (const x of p) d.bd(x);

      return;
    case "BE":
      return d.be(p[0]!, p[1]!, p[2]!);
    case "BT":
      return d.bt(n);
    case "DD":
      if (!f.def) throw new TypeError(`field ${f.name} needs a default`);

      return d.dd(n, f.def(rec, c));
    case "TV":
    case "TS":
      // SAFETY: a "TV" or "TS" field holds a text.
      return s.text.tu(v as string);
    case "H": {
      // SAFETY: an "H" field holds a handle.
      const h = v as Handle;

      return s.handles.handle(h.code, h.value);
    }

    case "XH": {
      // SAFETY: an "XH" field holds a handle.
      const h = v as Handle;

      return d.handle(h.code, h.value);
    }

    case "OT":
      return d.ot(n);
    case "CMC":
    case "CMCFULL": {
      // SAFETY: a color field holds a color of that form.
      const col = v as Cmc;
      d.bs(col.index);
      d.bl(col.rgb);
      d.rc(col.flags);

      if (col.flags & 1) s.text.tu(col.name ?? "");

      if (col.flags & 2) s.text.tu(col.book ?? "");

      return;
    }

    case "ENC": {
      // SAFETY: an "ENC" field holds a color of that form.
      const col = v as Enc;
      d.bs(col.raw);

      if (col.raw & 0x8000 && !(col.raw & 0x4000)) d.bl(col.rgb ?? 0);

      if (col.raw & 0x2000) d.bl(col.transparency ?? 0);

      return;
    }

    case "EED":
      // SAFETY: an "EED" field holds blocks of extended data.
      for (const e of v as Eed[]) {
        d.bs(e.data.length);
        d.handle(e.app.code, e.app.value);

        for (const b of e.data) d.rc(b);
      }

      return d.bs(0);
  }
}
