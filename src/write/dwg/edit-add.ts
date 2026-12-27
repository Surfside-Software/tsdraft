// An edit's additions in a firm's DWG, by the plan the DXF writer follows too. Each space's
// additions are written by `toDWG` as a drawing of their own, which numbers its handles as the
// core's DXF writer does, so each record the plan takes is the drawing's record of the same handle:
// decoded with its schema, its handles and the numbers of its classes made the file's, its mark
// added as extended data, and encoded at the handle the plan gives it. The plan takes no table
// record or object that `toDWG` leaves out of the drawing, as `drawn.ts` says. The file's own
// records that name the additions take them in their lists: a space's owned entities, a block's
// inserts, a table's entries, a dictionary's entries and a style's reactors.
import type { Drawing } from "../../drawing.ts";
import { addedOf } from "../../edit/added.ts";
import { EditError, type Edit } from "../../edit/model.ts";
import { MARK_FORMAT } from "../../edit/marks.ts";
import { planRecord, type AdditionsFile } from "../../edit/additions.ts";
import { layoutNameKey } from "../../layers.ts";
import type { DrawingRead, ReadMark } from "../../read/model.ts";
import { isRecord, isString } from "./guards.ts";
import { Records, type Decoded } from "./edit-records.ts";
import { encodeObject } from "./object-frame.ts";
import { DICTIONARY_FIELDS, object } from "../../read/dwg/object-schemas.ts";
import { BitReader } from "../../read/dwg/bits.ts";
import type { DecodeBudget } from "../../read/dwg/decode.ts";
import { absolute, type DwgDocument } from "../../read/dwg/document.ts";
import { handleOf, hexOf, keyOf } from "../../read/dwg/handles.ts";
import { decodeObject, readRawObject } from "../../read/dwg/objects.ts";
import { BLOCK_FIELDS, ENDBLK_FIELDS, schemaFor } from "../../read/dwg/schemas.ts";
import { entityHead } from "./database.ts";
import { readClasses, readHeader } from "../../read/dwg/sections.ts";
import {
  f,
  fieldOf,
  isHandle,
  num,
  type Eed,
  type Handle,
  type Rec,
  type Value,
} from "../../read/dwg/schema.ts";
import { encodeClassesSection, encodeHeaderSection } from "./sections.ts";
import { drawnDwg, handlesOf } from "./drawn.ts";

/** An XRECORD (spec 20.4.104) whose data holds no handle, as the edit's record is. */
export const XRECORD_FIELDS = object(
  f("size", "BL"),
  f("data", "RC", { count: (r) => num(r, "size") }),
  f("cloning", "BS"),
);

const TYPE = { BLOCK: 4, ENDBLK: 5, DICTIONARY: 0x2a, XRECORD: 0x4f } as const;

/** The variable of the header that names each table's control object. */
const CONTROL = new Map([
  ["BLOCK_RECORD", "blockControl"],
  ["LAYER", "layerControl"],
  ["STYLE", "styleControl"],
  ["LTYPE", "linetypeControl"],
  ["VIEW", "viewControl"],
  ["UCS", "ucsControl"],
  ["VPORT", "vportControl"],
  ["APPID", "appidControl"],
  ["DIMSTYLE", "dimstyleControl"],
]);

/** What the additions write into a copy: new records, and sections made again. */
export interface AddedRecords {
  readonly records: readonly { readonly key: number; readonly bytes: Uint8Array }[];
  readonly sections: ReadonlyMap<string, Uint8Array>;
  /** The bytes of the file's own records written again whole, by their place in the document. */
  readonly rewritten: ReadonlyMap<number, Uint8Array>;
}

const keyOfHex = (h: string): number => keyOf(BigInt(`0x${h}`));

/** A reference to `target` as a record of key `own` holds it, in the form `like` holds it. */
function reference(like: Handle, own: number, target: number): Handle {
  if (like.code >= 2 && like.code <= 5) return { code: like.code, value: target };

  if (own >= 0 && target >= 0) {
    if (target === own + 1) return { code: 6, value: 0 };

    if (target === own - 1) return { code: 8, value: 0 };

    if (target > own) return { code: 0xa, value: target - own };
  }

  return { code: 4, value: target };
}

/** A record with each handle it holds made the file's, its own handle `ownTo`. */
export function remapped(
  rec: Rec,
  ownFrom: number,
  ownTo: number,
  map: (key: number) => number,
): Rec {
  const handle = (h: Handle): Handle => {
    const k = absolute(h.code, h.value, ownFrom);

    if (k === undefined || k === 0) return h.code >= 6 ? { code: 4, value: 0 } : h;

    return reference(h, ownTo, map(k));
  };

  const value = (v: Value): Value => {
    if (isHandle(v)) return handle(v);

    if (Array.isArray(v)) {
      // SAFETY: a list of a field other than extended data holds values.
      return (v as Value[]).map(value);
    }

    if (isRecord(v)) {
      // SAFETY: a field's object that is not a handle is a record of fields.
      return fields(v as Rec);
    }

    return v;
  };

  const fields = (r: Rec): Rec => {
    const out: Rec = {};

    for (const [k, v] of Object.entries(r)) {
      if (k === "handle") out[k] = v;
      else if (k === "eed" && Array.isArray(v)) {
        // SAFETY: a record's extended data is a list of `Eed`.
        out[k] = (v as Eed[]).map((e) => ({ app: handle(e.app), data: [...e.data] }));
      } else out[k] = value(v);
    }

    return out;
  };

  return fields(rec);
}

/**
 * A space's list with each addition written over an earlier one put back where the earlier one
 * was: after the entities that were before it in the file's list and are still there.
 */
export function inPlace(
  held: readonly Handle[],
  was: readonly Handle[],
  back: ReadonlySet<number>,
): Handle[] {
  const at = new Map<number, number>();
  was.forEach((h, k) => {
    if (!at.has(h.value)) at.set(h.value, k);
  });

  const rest = held.filter((h) => !back.has(h.value));

  const kept = rest
    .flatMap((h, k) => {
      const a = at.get(h.value);

      return a === undefined ? [] : [{ a, k }];
    })
    .sort((x, y) => x.a - y.a);

  // Each addition after the last entity still listed that was before it, in the order they were.
  const after = new Map<number, Handle[]>();
  let last = -1;
  let j = 0;

  for (const value of [...back].sort((x, y) => (at.get(x) ?? -1) - (at.get(y) ?? -1))) {
    const a = at.get(value) ?? -1;

    for (; j < kept.length && kept[j]!.a < a; j++) last = Math.max(last, kept[j]!.k);
    let list = after.get(last);

    if (!list) after.set(last, (list = []));
    list.push({ code: 3, value });
  }

  const out: Handle[] = [...(after.get(-1) ?? [])];

  rest.forEach((h, k) => {
    out.push(h);

    for (const a of after.get(k) ?? []) out.push(a);
  });

  return out;
}

/** A mark as extended data: each string an item of code 1000 as R2007 and later hold it. */
function markData(mark: ReadMark): number[] {
  const data: number[] = [];

  for (const s of [mark.format, mark.name, mark.id, mark.handle, mark.hash]) {
    data.push(0, s.length & 0xff, (s.length >> 8) & 0xff);

    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      data.push(c & 0xff, c >> 8);
    }
  }

  return data;
}

/** An XRECORD's data of the edit's record: its format, then each id and handle. */
function recordData(
  additions: readonly { readonly id: string; readonly handle: string }[],
): number[] {
  const data: number[] = [70, 0, Number(MARK_FORMAT) & 0xff, 0];

  const text = (code: number, s: string): void => {
    data.push(code, 0, s.length & 0xff, (s.length >> 8) & 0xff);

    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      data.push(c & 0xff, c >> 8);
    }
  };

  for (const a of additions) {
    text(1, a.id);
    text(2, a.handle);
  }

  return data;
}

/** The file's own records as the plan asks of them, from the document. */
export function dwgAdditionsFile(
  records: Records,
  vars: Rec,
): AdditionsFile & {
  readonly control: (table: string) => number | undefined;
  readonly paperSpace: number | undefined;
  readonly layerZero: number | undefined;
  /** A space's drawing as `toDWG` writes it, written once. */
  readonly drawn: (drawing: Drawing) => Records;
} {
  const written = new WeakMap<Drawing, Records>();

  const drawn = (drawing: Drawing): Records => {
    let w = written.get(drawing);

    if (w === undefined) written.set(drawing, (w = drawnDwg(drawing)));

    return w;
  };

  const doc = records.doc;
  const names = new Map<string, Map<string, string>>();
  const unread = new Set<string>();
  const layouts = new Map<string, string>();
  let modelSpace: string | undefined;

  const handleVar = (name: string): number | undefined => {
    const v = vars[name];

    return isHandle(v) && v.value !== 0 ? v.value : undefined;
  };

  for (let i = 0; i < doc.count; i++) {
    const kind = records.kind(i);

    if (CONTROL.has(kind) || kind === "LAYOUT") {
      const d = records.decoded(i);

      if (isString(d)) {
        if (kind !== "LAYOUT") unread.add(kind);
        continue;
      }

      const name = fieldOf.text(d.rec, "name") ?? "";

      if (kind === "LAYOUT") {
        const block = d.rec["blockRecord"];

        if (isHandle(block)) {
          const k = absolute(block.code, block.value, doc.handles[i]!);

          if (k !== undefined && k !== 0) layouts.set(layoutNameKey(name), hexOf(k));
        }

        continue;
      }

      let table = names.get(kind);

      if (!table) names.set(kind, (table = new Map()));
      const key = name.toLowerCase();

      if (!table.has(key)) table.set(key, records.hex(i));

      if (kind === "BLOCK_RECORD" && key === "*model_space") modelSpace = records.hex(i);
    }
  }

  const seed = vars["HANDSEED"];
  const handseed = isHandle(seed) ? handleOf(seed.value) : 0n;
  const root = handleVar("namedObjectsDictionary");
  const blockControl = handleVar("blockControl");
  let paperSpace: number | undefined;

  if (blockControl !== undefined) {
    const i = records.index(blockControl);
    const d = i === undefined ? undefined : records.decoded(i);
    const p = d === undefined || isString(d) ? undefined : d.rec["paperSpace"];

    if (isHandle(p)) paperSpace = p.value;
  }

  return {
    handseed,
    record(table, name) {
      if (name === "") {
        const name = CONTROL.get(table);
        const v = name === undefined ? undefined : handleVar(name);

        return v === undefined ? undefined : hexOf(v);
      }

      const found = names.get(table)?.get(name.toLowerCase());

      if (found === undefined && unread.has(table))
        throw new EditError(
          `A record of the file's table ${table} does not read, so a name the additions define may be its own`,
        );

      return found;
    },
    space: (layout) => (layout === undefined ? modelSpace : layouts.get(layoutNameKey(layout))),
    root: root === undefined ? undefined : hexOf(root),
    entries(dictionary) {
      const i = records.indexOfHex(dictionary);

      if (i === undefined) return undefined;
      const kind = records.kind(i);

      if (kind !== "DICTIONARY" && kind !== "ACDBDICTIONARYWDFLT") return undefined;
      const d = records.decoded(i);

      if (isString(d)) return undefined;
      const out = new Map<string, string>();
      const list = fieldOf.handles(d.rec, "entries") ?? [];
      const own = doc.handles[i]!;
      (fieldOf.texts(d.rec, "names") ?? []).forEach((name, k) => {
        const h = list[k];
        const key = isHandle(h) ? absolute(h.code, h.value, own) : undefined;

        if (key !== undefined && key !== 0) out.set(name, hexOf(key));
      });

      return out;
    },
    classes: new Set(doc.classNames.values()),
    control: (table) => {
      const name = CONTROL.get(table);

      return name === undefined ? undefined : handleVar(name);
    },
    paperSpace,
    layerZero: ((h) => (h === undefined ? undefined : keyOfHex(h)))(names.get("LAYER")?.get("0")),
    writes: (drawing) => handlesOf(drawn(drawing)),
    drawn,
  };
}

/** A section's data, by name, from the document. */
export const sectionOf = (doc: DwgDocument, name: string): Uint8Array | undefined =>
  doc.container.sections.find((s) => s.name === name && s.problem === undefined)?.data;

/** The plan of an edit's additions in a DWG, worked out before anything is written. */
export interface DwgAdditions {
  readonly file: ReturnType<typeof dwgAdditionsFile>;
  readonly added: ReturnType<typeof addedOf>;
  readonly record: ReturnType<typeof planRecord>;
}

/** The plan of an edit's additions in the document's file. */
export function planDwgAdditions(records: Records, read: DrawingRead, edit: Edit): DwgAdditions {
  const headerData = sectionOf(records.doc, "AcDb:Header");

  if (headerData === undefined) throw new EditError("The file's header does not read");

  const file = dwgAdditionsFile(
    records,
    readHeader(headerData, records.doc.format, records.budget).vars,
  );

  const added = addedOf(read, edit, file);

  return { file, added, record: planRecord(added.plan, file, edit.name) };
}

/** The most a handle the reader keeps reaches: 2^54, past which a new record takes none. */
const HANDLE_LIMIT = 2n ** 54n;

/** The key of a handle an edit's new record takes, or an `EditError` past the reader's limit. */
export function newSeed(handle: bigint): number {
  if (handle >= HANDLE_LIMIT)
    throw new EditError(
      `The edit's new records would take handles from ${HANDLE_LIMIT.toString(16).toUpperCase()} on, past the highest the reader keeps`,
    );

  return keyOf(handle);
}

/**
 * The header with its seed `seed`, and the auxiliary header with its low half, made again: the
 * sections an edit that writes new records changes.
 */
export function seedSections(
  doc: DwgDocument,
  seed: bigint,
  budget: DecodeBudget,
): Map<string, Uint8Array> {
  newSeed(seed);
  const headerData = sectionOf(doc, "AcDb:Header");

  if (headerData === undefined) throw new EditError("The file's header does not read");
  const header = readHeader(headerData, doc.format, budget);
  const tail = new BitReader(headerData, header.layout.handleEnd, header.layout.end);
  const shorts = [tail.bs(), tail.bs(), tail.bs(), tail.bs()].map((v) => v & 0xffff);
  const vars: Rec = { ...header.vars, HANDSEED: { code: 0, value: keyOf(seed) } };

  const sections = new Map<string, Uint8Array>([
    ["AcDb:Header", encodeHeaderSection(vars, shorts)],
  ]);

  const aux = sectionOf(doc, "AcDb:AuxHeader");

  if (aux !== undefined && aux.length >= 0x59) {
    const copy = aux.slice();
    new DataView(copy.buffer).setUint32(0x55, Number(seed & 0xffffffffn), true);
    sections.set("AcDb:AuxHeader", copy);
  }

  return sections;
}

/**
 * The records an edit's additions write into a copy of a DWG, and the file's records they change,
 * which join `changed`; and the class list made again where a class is added. The header's seed
 * is the caller's to write, after every new record.
 */
export function addDwg(
  records: Records,
  planned: DwgAdditions,
  edit: Edit,
  changed: Map<number, Decoded>,
): AddedRecords {
  const doc = records.doc;
  const classData = sectionOf(doc, "AcDb:Classes");

  if (classData === undefined) throw new EditError("The file's class list does not read");
  const { file, added, record } = planned;
  const plan = added.plan;
  const out: { key: number; bytes: Uint8Array }[] = [];

  /** A record of the file to change, as decoded and changed so far. */
  const change = (key: number, why: string): Rec => {
    const i = records.index(key);

    if (i === undefined)
      throw new EditError(`The file holds no record ${hexOf(key)} the additions name`);
    let d = changed.get(i);

    if (d === undefined) {
      const was = records.changeable(i, why, undefined);
      d = { rec: structuredClone(was.rec), pad: was.pad };
      changed.set(i, d);
    }

    return d.rec;
  };

  /**
   * A dictionary's new entry, before its first empty one where it holds one: a reader of a list
   * reads it to its first empty slot, as tsdraft's does.
   */
  const entry = (rec: Rec, name: string, key: number): void => {
    const names = fieldOf.texts(rec, "names") ?? [];
    const held = fieldOf.handles(rec, "entries") ?? [];
    let at = held.findIndex((h, k) => h.value === 0 || names[k] === "");

    if (at < 0) at = held.length;
    rec["names"] = [...names.slice(0, at), name, ...names.slice(at)];
    rec["entries"] = [...held.slice(0, at), { code: 2, value: key }, ...held.slice(at)];
    rec["entryCount"] = held.length + 1;
  };

  // The dictionaries the additions make, which take the entries other spaces add before written.
  const made = new Set(plan.transplants.map((t) => keyOfHex(t.handle)));

  // The lists this edit has copied once and grows in place: a list copied for each item it takes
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

  // A block record's list of its inserts, with the insert at its end.
  const listInsert = (rec: Rec, insert: number): void => {
    growing(rec, "insertMarks", fieldOf.numbers).push(1);
    push(rec, "inserts", undefined, { code: 4, value: insert });
  };

  // The additions written over earlier ones, by the space whose list takes each back in place.
  const putBack = new Map<number, Set<number>>();

  // The patches of the records the additions make, by each record's key.
  const entriesOf = new Map<number, { name: string; handle: number }[]>();
  const insertsOf = new Map<number, number[]>();
  const reactorsOf = new Map<number, number[]>();

  for (const p of plan.patches) {
    if (p.kind === "entry") {
      const key = keyOfHex(p.dictionary);
      let list = entriesOf.get(key);

      if (!list) entriesOf.set(key, (list = []));
      list.push({ name: p.name, handle: keyOfHex(p.handle) });
    } else if (p.kind === "list" && (p.list === "{BLKREFS" || p.list === "{ACAD_REACTORS")) {
      const key = keyOfHex(p.record);
      const byRecord = p.list === "{BLKREFS" ? insertsOf : reactorsOf;
      let list = byRecord.get(key);

      if (!list) byRecord.set(key, (list = []));
      list.push(keyOfHex(p.handle));
    }
  }

  // The class list: the file's, with each class the additions use that it lacks at its end.
  const classes = readClasses(classData, doc.format, records.budget).classes.map((c) => ({ ...c }));
  const classNumber = new Map<string, number>();

  for (const c of classes) classNumber.set(String(c["dxfName"]), num(c, "classNumber"));
  let classesChanged = false;

  // The table each new record joins, by the control's key.
  const entries = new Map<number, { table: string; key: number }[]>();

  plan.spaces.forEach((space, s) => {
    const w = file.drawn(space.drawing);
    const wClasses = readClasses(sectionOf(w.doc, "AcDb:Classes")!, w.doc.format, w.budget).classes;
    const target = file.space(space.layout);

    if (target === undefined) throw new EditError(`The file has no layout ${space.layout}`);
    const targetKey = keyOfHex(target);

    const map = (k: number): number => {
      const own = space.handles.get(hexOf(k));

      if (own === undefined)
        throw new EditError(
          `An addition names the record ${hexOf(k)} of its drawing, which the plan gives no handle`,
        );

      return keyOfHex(own);
    };

    // Each new block's BLOCK and ENDBLK, by its record's handle in the file: `toDWG` writes none,
    // and a block of the leading CAD app's holds both, its BLOCK with the block's name.
    const ends = new Map<number, { block?: number; end?: number; name?: string }>();

    for (const t of plan.transplants) {
      if (t.space !== s || (t.record.kind !== "BLOCK" && t.record.kind !== "ENDBLK")) continue;

      const owner = t.record.groups
        .find(([c]) => c === 330)?.[1]
        .trim()
        .toUpperCase();

      const record = owner === undefined ? undefined : space.handles.get(owner);

      if (record === undefined) continue;
      const held = ends.get(keyOfHex(record)) ?? {};

      if (t.record.kind === "BLOCK") {
        held.block = keyOfHex(t.handle);
        const name = t.record.groups.find(([c]) => c === 2)?.[1].trim();

        if (name !== undefined) held.name = space.names.get(name.toLowerCase()) ?? name;
      } else held.end = keyOfHex(t.handle);
      ends.set(keyOfHex(record), held);
    }

    // Each BLOCK and ENDBLK the additions make, by its own key: the key of its block's record.
    const recordOfEnd = new Map<number, number>();

    for (const [record, e] of ends) {
      if (e.block !== undefined && !recordOfEnd.has(e.block)) recordOfEnd.set(e.block, record);

      if (e.end !== undefined && !recordOfEnd.has(e.end)) recordOfEnd.set(e.end, record);
    }

    const layerZero = file.layerZero;

    for (const t of plan.transplants) {
      if (t.space !== s) continue;
      const i = w.indexOfHex(t.record.handle ?? "");

      if (i === undefined && (t.record.kind === "BLOCK" || t.record.kind === "ENDBLK")) {
        const own = keyOfHex(t.handle);
        const record = recordOfEnd.get(own);

        if (record === undefined || layerZero === undefined)
          throw new EditError(`An addition's ${t.record.kind} has no block record or layer 0`);
        const head = entityHead(own, layerZero, { flags: 0 }, 29, record);

        if (t.record.kind === "BLOCK")
          out.push({
            key: own,
            bytes: encodeObject(TYPE.BLOCK, BLOCK_FIELDS, {
              ...head,
              name: ends.get(record)?.name ?? "",
            }),
          });
        else out.push({ key: own, bytes: encodeObject(TYPE.ENDBLK, ENDBLK_FIELDS, head) });
        continue;
      }

      if (i === undefined)
        throw new EditError(
          `The DWG of the additions holds no record ${t.record.handle}, the ${t.record.kind} its DXF holds`,
        );
      const d = w.decoded(i);

      if (isString(d)) throw new EditError(`An addition's ${w.kind(i)}: ${d}`);
      const own = keyOfHex(t.handle);
      const rec = remapped(d.rec, w.doc.handles[i]!, own, map);
      rec["handle"] = { code: 0, value: own };
      const kind = w.kind(i);
      const drawnName = t.record.groups.find(([c]) => c === 2)?.[1].trim();

      // A block's record takes the name of its DXF, an anonymous one's anew, as `toDWG` writes
      // an anonymous name with no number.
      if (kind === "BLOCK_RECORD" && drawnName !== undefined) {
        const end = ends.get(own);
        const anonymous = /^\*([A-Za-z])\d+$/.exec(drawnName);
        // An anonymous block's record holds its letter alone, and the anonymous flag; its BLOCK
        // holds its number, as the leading CAD app writes one.
        rec["name"] = anonymous ? `*${anonymous[1]!.toUpperCase()}` : drawnName;

        if (anonymous) rec["anonymous"] = 1;

        if (end?.block !== undefined) rec["blockEntity"] = { code: 3, value: end.block };

        if (end?.end !== undefined) rec["endBlock"] = { code: 3, value: end.end };
      }

      // A layer names the plot style its DXF does, which `toDWG` leaves to the leading CAD app,
      // where the file holds it: a file `toDWG` wrote holds none, and its layers name none.
      const style = t.record.groups
        .find(([c]) => c === 390)?.[1]
        .trim()
        .toUpperCase();

      const fileStyle = style === undefined ? undefined : space.handles.get(style);
      const plotStyle = rec["plotStyle"];

      if (
        kind === "LAYER" &&
        fileStyle !== undefined &&
        isHandle(plotStyle) &&
        plotStyle.value === 0
      )
        rec["plotStyle"] = { code: 5, value: keyOfHex(fileStyle) };

      // An entity of a layout: on the paper the file opens, or owned by the layout's block.
      if (t.phase === "entity" && space.layout !== undefined && num(rec, "entityMode") === 2) {
        if (targetKey === file.paperSpace) rec["entityMode"] = 1;
        else {
          rec["entityMode"] = 0;
          rec["owner"] = { code: 4, value: targetKey };
        }
      }

      const mark = added.marks.get(t.handle);

      if (mark !== undefined) {
        const app = keyOfHex(record.appid);
        // SAFETY: a record's extended data is a list of `Eed`.
        const eed = (Array.isArray(rec["eed"]) ? rec["eed"] : []) as Eed[];
        rec["eed"] = [...eed, { app: { code: 5, value: app }, data: markData(mark) }];
      }

      // A class-based kind takes the file's number of its class, or a new one at the end.
      let type = w.doc.types[i]!;
      const className = w.doc.classNames.get(type);

      if (className !== undefined) {
        let n = classNumber.get(className);

        if (n === undefined) {
          const like = wClasses.find((c) => c["dxfName"] === className);

          if (like === undefined)
            throw new EditError(`The DWG of the additions lacks the class ${className}`);
          n = Math.max(499, ...classNumber.values()) + 1;
          classes.push({ ...like, classNumber: n });
          classNumber.set(className, n);
          classesChanged = true;
        }

        type = n;
      }

      for (const p of entriesOf.get(own) ?? []) entry(rec, p.name, p.handle);

      for (const insert of insertsOf.get(own) ?? []) listInsert(rec, insert);

      for (const reactor of reactorsOf.get(own) ?? [])
        push(rec, "reactors", "reactorCount", { code: 4, value: reactor });

      const fields = schemaFor(type, className);

      if (!fields) throw new EditError(`tsdraft has no layout for the kind ${kind}`);
      out.push({ key: own, bytes: encodeObject(type, fields, rec, d.pad) });

      // What the file's records list of it.
      if (t.phase === "entity" && kind !== "ATTRIB" && kind !== "SEQEND" && kind !== "VERTEX") {
        const rec = change(targetKey, "An addition");

        if (t.replaces === undefined)
          push(rec, "ownedEntities", "ownedCount", { code: 3, value: own });
        else {
          let back = putBack.get(targetKey);

          if (!back) putBack.set(targetKey, (back = new Set()));
          back.add(own);
        }
      }

      if (CONTROL.has(kind)) {
        const control = file.control(kind);

        if (control === undefined) throw new EditError(`The file has no table of ${kind}`);
        let list = entries.get(control);

        if (!list) entries.set(control, (list = []));
        list.push({ table: kind, key: own });
      }
    }
  });

  for (const [key, back] of putBack) {
    const rec = change(key, "An addition");
    const source = records.decoded(records.index(key)!);
    const was = isString(source) ? [] : (fieldOf.handles(source.rec, "ownedEntities") ?? []);
    const list = inPlace(fieldOf.handles(rec, "ownedEntities") ?? [], was, back);
    rec["ownedEntities"] = list;
    rec["ownedCount"] = list.length;
  }

  for (const p of plan.patches) {
    if (p.kind === "entry") {
      if (made.has(keyOfHex(p.dictionary))) continue;
      const rec = change(keyOfHex(p.dictionary), "An addition");
      entry(rec, p.name, keyOfHex(p.handle));
    } else if (p.kind === "list" && p.list === "{BLKREFS") {
      if (!made.has(keyOfHex(p.record)))
        listInsert(change(keyOfHex(p.record), "An insert of a block"), keyOfHex(p.handle));
    } else if (p.kind === "list" && p.list === "{ACAD_REACTORS") {
      if (made.has(keyOfHex(p.record))) continue;
      push(change(keyOfHex(p.record), "An addition"), "reactors", "reactorCount", {
        code: 4,
        value: keyOfHex(p.handle),
      });
    }
  }

  // The record of the edit: the mark's application, the dictionary TSDRAFT and the XRECORD.
  if (record.appidNew) {
    const acad = file.record("APPID", "acad");
    const i = acad === undefined ? undefined : records.indexOfHex(acad);

    if (i === undefined)
      throw new EditError("The file has no application ACAD to make TSDRAFT's like");
    const like = records.changeable(i, "The mark's application", undefined).rec;
    const own = keyOfHex(record.appid);
    const rec = remapped(like, records.doc.handles[i]!, own, (k) => k);
    rec["handle"] = { code: 0, value: own };
    rec["name"] = "TSDRAFT";
    rec["eed"] = [];
    const type = records.doc.types[i]!;
    out.push({ key: own, bytes: encodeObject(type, schemaFor(type, undefined)!, rec, 1) });
    const control = file.control("APPID")!;
    let list = entries.get(control);

    if (!list) entries.set(control, (list = []));
    list.push({ table: "APPID", key: own });
  }

  const root = file.root === undefined ? undefined : keyOfHex(file.root);
  const dictionary = keyOfHex(record.dictionary);
  const xrecord = keyOfHex(record.xrecord);

  if (root === undefined) throw new EditError("The file has no named object dictionary");

  if (record.dictionaryNew) {
    out.push({
      key: dictionary,
      bytes: encodeObject(TYPE.DICTIONARY, DICTIONARY_FIELDS, {
        handle: { code: 0, value: dictionary },
        eed: [],
        reactorCount: 1,
        noXDictionary: 1,
        hasDataStoreData: 0,
        owner: { code: 4, value: root },
        reactors: [{ code: 4, value: root }],
        entryCount: 1,
        cloning: 1,
        hardOwner: 0,
        names: [edit.name],
        entries: [{ code: 2, value: xrecord }],
      }),
    });
    const rec = change(root, "The edits' dictionary");
    entry(rec, "TSDRAFT", dictionary);
  } else if (record.xrecordNew) {
    const rec = change(dictionary, "The edit's record");
    entry(rec, edit.name, xrecord);
  }

  const data = recordData(added.record);

  const xrec: Rec = {
    handle: { code: 0, value: xrecord },
    eed: [],
    reactorCount: 1,
    noXDictionary: 1,
    hasDataStoreData: 0,
    owner: { code: 4, value: dictionary },
    reactors: [{ code: 4, value: dictionary }],
    size: data.length,
    data,
    cloning: 1,
  };

  if (!record.xrecordNew) {
    // The edit's record of an earlier edit of its name is written again in its place.
    const i = records.index(xrecord);

    if (i === undefined) throw new EditError(`The file has no record ${record.xrecord}`);

    const raw = readRawObject(
      doc.objects,
      { handle: doc.handles[i]!, offset: doc.offsets[i]! },
      doc.format,
    );

    const was = decodeObject(raw, doc.classNames, XRECORD_FIELDS, true, records.budget);

    if (!was.rec) throw new EditError(`The edit's record ${record.xrecord} does not read`);
    Object.assign(xrec, { ...was.rec, size: data.length, data });
  }

  const encoded = encodeObject(TYPE.XRECORD, XRECORD_FIELDS, xrec);
  const rewritten = new Map<number, Uint8Array>();
  const held = record.xrecordNew ? undefined : records.index(xrecord);

  if (held === undefined) out.push({ key: xrecord, bytes: encoded });
  else rewritten.set(held, encoded);

  // Each table's new records, in its control's list.
  for (const [control, list] of entries) {
    const rec = change(control, "A table's new record");

    for (const { table, key } of list) {
      push(rec, "entries", "entryCount", { code: 2, value: key });

      if (table === "DIMSTYLE") push(rec, "pointers", "pointerCount", { code: 5, value: key });
    }
  }

  const sections = new Map<string, Uint8Array>();

  if (classesChanged) sections.set("AcDb:Classes", encodeClassesSection(classes));

  return { records: out, sections, rewritten };
}
