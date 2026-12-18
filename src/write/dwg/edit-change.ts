// The changes of a DWG: each change of an entity, of a layer and of a viewport made in the records
// it reaches, decoded through their schemas and encoded again. Each value is the one the core's
// `changedEntity` gives, so the copy reads as `editedRead` says. A whole value takes the fields of
// its text out, which the erasure makes.
import { attributeNamed } from "../../edit/lint-change.ts";
import {
  canonicalHandle,
  EditError,
  type Edit,
  type EntityChanges,
  type LayerChanges,
  type TextChange,
} from "../../edit/model.ts";
import { changedEntity, changedViewport, layerNamed, linetypeNamed } from "../../edit/changed.ts";
import { indexRead } from "../../edit/reach.ts";
import { LINEWEIGHTS } from "../../linetypes.ts";
import { matchedIndex } from "../../colors.ts";
import { notePlacement } from "../../edit/note-change.ts";
import { storedLength, storedStartProblem } from "../../edit/text-change.ts";
import type {
  DrawingRead,
  ReadAttribute,
  ReadEntity,
  ReadMultileader,
  ReadTextPlacement,
} from "../../read/model.ts";
import { xrefOf } from "../../edit/xref.ts";
import { isString } from "./guards.ts";
import type { Decoded, Records } from "./edit-records.ts";
import { checkBlockOf } from "./edit-move.ts";
import { fieldOf, type Rec } from "../../read/dwg/schema.ts";
import { TYPE } from "../../read/dwg/object-schemas.ts";
import { EXTRA_TYPE } from "../../read/dwg/schemas.ts";
import { facing } from "../../read/dwg/entities.ts";
import { dwgText } from "./text.ts";
import { MAX_TEXT_LENGTH } from "./writer.ts";

const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/**
 * A lineweight as a DWG stores it: its place in the app's list, 29 ByLayer, 30 ByBlock, 31 Default.
 */
function lineweightIndex(w: number | "ByLayer" | "ByBlock" | "Default"): number {
  if (w === "ByLayer") return 29;

  if (w === "ByBlock") return 30;

  if (w === "Default" || w === -3) return 31;
  const at = LINEWEIGHTS.findIndex((mm) => Math.round(mm * 100) === w);

  return at < 0 ? 31 : at;
}

/** The record of a handle the read gives, or an `EditError`. */
function recordOf(records: Records, handle: string, statement: number): number {
  const i = records.indexOfHex(handle);

  if (i === undefined)
    throw new EditError(`The file holds no record of the handle ${handle}`, statement);

  return i;
}

/** The key of a handle the read gives, for a reference to its record. */
function keyOf(records: Records, handle: string, statement: number): number {
  return records.doc.handles[recordOf(records, handle, statement)]!;
}

/** Sets an entity's pen in its decoded record. */
function setPen(
  records: Records,
  rec: Rec,
  c: EntityChanges,
  read: DrawingRead,
  statement: number,
): void {
  if (c.layer !== undefined) {
    const layer = layerNamed(read, c.layer);

    if (layer?.handle === undefined)
      throw new EditError(`The file holds no layer ${JSON.stringify(c.layer)}`, statement);
    rec.layer = { code: 5, value: keyOf(records, layer.handle, statement) };
  }

  if (c.color !== undefined || c.trueColor !== undefined) {
    const was = fieldOf.enc(rec, "color");
    const faded = (was?.raw ?? 0) & 0x2000;
    const transparency = faded ? { transparency: was?.transparency ?? 0 } : {};

    rec.color =
      c.trueColor !== undefined
        ? {
            raw: 0x8000 | faded | matchedIndex(rgbOf(c.trueColor)),
            rgb: (0xc2000000 | c.trueColor) >>> 0,
            ...transparency,
          }
        : { raw: c.color! | faded, ...transparency };
    delete rec.colorBook;
  }

  if (c.linetype !== undefined) {
    const name = linetypeNamed(read, c.linetype);

    if (name === "ByLayer") {
      rec.linetypeFlags = 0;
      delete rec.linetype;
    } else if (name === "ByBlock") {
      rec.linetypeFlags = 1;
      delete rec.linetype;
    } else if (name !== undefined && /^continuous$/i.test(name)) {
      rec.linetypeFlags = 2;
      delete rec.linetype;
    } else {
      const handle = read.linetypes.find((l) => l.name === name)?.handle;

      if (handle === undefined)
        throw new EditError(`The file holds no linetype ${JSON.stringify(c.linetype)}`, statement);
      rec.linetypeFlags = 3;
      rec.linetype = { code: 5, value: keyOf(records, handle, statement) };
    }
  }

  if (c.lineweight !== undefined) rec.lineweight = lineweightIndex(c.lineweight);

  if (c.linetypeScale !== undefined) rec.linetypeScale = c.linetypeScale;
}

/**
 * A text's new value as a DWG stores it, with `dwgText`'s escape, so the leading CAD app holds it
 * as the read does; one that would take more characters than a DWG holds is refused.
 */
function stored(value: string, what: string, statement: number): string {
  const length = storedLength(value);

  if (length > MAX_TEXT_LENGTH)
    throw new EditError(
      `${what}: its new text takes ${length} characters in a DWG, which holds at most ${MAX_TEXT_LENGTH}`,
      statement,
    );

  return dwgText(value);
}

/** Sets a single-line text's value and placement in its decoded record, from the read after the change. */
function setLine(
  rec: Rec,
  before: ReadTextPlacement & { value: string },
  after: ReadTextPlacement & { value: string },
  read: DrawingRead,
  what: string,
  attribute: boolean,
  statement: number,
): void {
  // The app draws a DWG's text from the start and the size it stores, which tsdraft must give exactly.
  const why =
    after.value !== before.value || after.height !== before.height
      ? storedStartProblem(what, attribute, before, after, read.textStyles)
      : undefined;

  if (why !== undefined) throw new EditError(why, statement);

  const placedAgain =
    after.stored[0] !== before.stored[0] ||
    after.stored[1] !== before.stored[1] ||
    (after.widthFactor ?? 1) !== (before.widthFactor ?? 1);

  // A justified text seen from below places its start in its own coordinates by a rule the
  // widths of the read do not hold.
  if (
    placedAgain &&
    facing(rec.extrusionIsDefault === 0 ? fieldOf.numbers(rec, "extrusion") : undefined) !== 1
  )
    throw new EditError(
      `${what} is a justified text seen from below, whose start a change of it is not placed again for`,
      statement,
    );

  if (after.value !== before.value) rec.text = stored(after.value, what, statement);
  rec.height = after.height;

  if (after.stored[0] !== before.stored[0] || after.stored[1] !== before.stored[1]) {
    const z = fieldOf.numbers(rec, "insertion")?.[2];
    rec.insertion =
      z === undefined ? [after.stored[0], after.stored[1]] : [after.stored[0], after.stored[1], z];
  }

  const factor = after.widthFactor ?? 1;

  if (factor !== (before.widthFactor ?? 1)) {
    const flags = fieldOf.number(rec, "dataFlags")!;

    if (factor === 1) {
      rec.dataFlags = flags | 0x10;
      delete rec.widthFactor;
    } else {
      rec.dataFlags = flags & ~0x10;
      rec.widthFactor = factor;
    }
  }
}

/** Sets a paragraph's value, height and width in its decoded data. */
function setParagraph(
  rec: Rec,
  value: string | undefined,
  height: number | undefined,
  width: number | undefined,
  what: string,
  statement: number,
): void {
  if (value !== undefined) rec.text = stored(value, what, statement);

  if (height !== undefined) rec.textHeight = height;

  if (width !== undefined) {
    rec.rectWidth = width;

    if ("rectWidthAgain" in rec) rec.rectWidthAgain = width;

    // A dynamic column's width is the paragraph's.
    if ("columnWidth" in rec) rec.columnWidth = width;
  }
}

/** The bit of a multileader's own properties for its text height. */
const OWN_TEXT_HEIGHT = 1 << 16;

/**
 * Sets a multileader's note in its decoded record, from the read after the change: its value, its
 * text height, which it then holds as its own, its width, its place and its content base, moved as
 * `notePlacement` says, and its box, fitted to its text. The picture the leading CAD app saved with
 * it would show the note as it was, and goes. A note that is annotative, in columns, turned, or of
 * a line spacing other than 1 is refused.
 */
function setNote(
  records: Records,
  i: number,
  rec: Rec,
  before: ReadMultileader,
  after: ReadMultileader,
  read: DrawingRead,
  what: string,
  statement: number,
): void {
  const context = fieldOf.record(rec, "context");

  if (records.kind(i) !== "MULTILEADER" || context === undefined)
    throw new EditError(`${what} holds no note`, statement);

  if (
    fieldOf.number(rec, "annotative") === 1 ||
    extensionEntry(records, i, rec, "AcDbContextDataManager") !== undefined
  )
    throw new EditError(`${what} is annotative, with a note for each scale`, statement);

  if (fieldOf.number(context, "hasText") !== 1)
    throw new EditError(`${what} holds no note`, statement);

  if ((fieldOf.number(context, "columnType") ?? 0) !== 0)
    throw new EditError(
      `${what}: its note is in columns, which a change of it is not made for`,
      statement,
    );
  const direction = fieldOf.numbers(context, "direction") ?? [];

  if (!((direction[0] ?? 0) > 0) || Math.abs(direction[1] ?? 0) > 1e-9)
    throw new EditError(
      `${what}: its note is turned, which a change of it is not placed for`,
      statement,
    );

  if ((fieldOf.number(context, "lineSpacingFactor") ?? 1) !== 1)
    throw new EditError(
      `${what}: its note's line spacing is not 1, which a change of it is not placed for`,
      statement,
    );

  if (after.text !== before.text) context.text = stored(after.text, what, statement);

  if (after.textHeight !== before.textHeight) {
    context.textHeight = after.textHeight;
    rec.overrides = (fieldOf.number(rec, "overrides") ?? 0) | OWN_TEXT_HEIGHT;
  }

  if (after.width !== before.width) context.boundaryWidth = after.width;

  if ((fieldOf.number(context, "boundaryHeight") ?? 0) !== 0) context.boundaryHeight = 0;
  const placed = notePlacement(before, after, read);

  if (!isString(placed)) {
    const at = fieldOf.numbers(context, "location") ?? [];
    context.location = [after.textAt[0], after.textAt[1], at[2] ?? 0];
    const base = fieldOf.numbers(context, "contentBase") ?? [];

    if (placed.baseShift[0] !== 0 || placed.baseShift[1] !== 0)
      context.contentBase = [
        (base[0] ?? 0) + placed.baseShift[0],
        (base[1] ?? 0) + placed.baseShift[1],
        base[2] ?? 0,
      ];
  }

  rec.hasGraphics = 0;
  delete rec.graphicsSize;
  delete rec.graphics;
}

/** The names a dictionary holds, by their entries' keys. */
function dictionaryEntry(records: Records, i: number, name: string): number | undefined {
  const d = records.decoded(i);

  if (isString(d)) return undefined;
  const names = fieldOf.texts(d.rec, "names") ?? [];
  const entries = fieldOf.handles(d.rec, "entries") ?? [];
  const at = names.indexOf(name);
  const key = at < 0 ? undefined : records.key(i, entries[at]);

  return key === undefined ? undefined : records.index(key);
}

/** The record its extension dictionary names `name`, or undefined. */
export function extensionEntry(
  records: Records,
  i: number,
  rec: Rec,
  name: string,
): number | undefined {
  const k = records.key(i, rec.xDictionary);
  const x = k === undefined ? undefined : records.index(k);

  return x === undefined ? undefined : dictionaryEntry(records, x, name);
}

/** The dictionary of a text's fields, its extension dictionary's `ACAD_FIELD`, or undefined. */
const fieldsOf = (records: Records, i: number, rec: Rec): number | undefined =>
  extensionEntry(records, i, rec, "ACAD_FIELD");

/**
 * The records the edit's whole values take out with their fields, by the statement, for the
 * erasure; a replacement in a text that shows a field is refused.
 */
export function fieldErasures(
  records: Records,
  edit: Edit,
  read: DrawingRead,
): Map<number, number> {
  const out = new Map<number, number>();
  let index: ReturnType<typeof indexRead> | undefined;

  const field = (handle: string, change: TextChange, statement: number): void => {
    const i = recordOf(records, handle, statement);
    const d = records.decoded(i);

    if (isString(d)) return;
    const f = fieldsOf(records, i, d.rec);

    if (f === undefined) return;

    if (!isString(change))
      throw new EditError(
        `${handle} shows a field, which writes its own value back over a part of it: give it a whole value, which takes the field out`,
        statement,
      );
    out.set(f, statement);
  };

  edit.statements.forEach((s, statement) => {
    if (s.kind !== "change") return;

    if (s.changes.text !== undefined) field(canonicalHandle(s.handle), s.changes.text, statement);
    const tags = s.changes.attributes;

    if (tags === undefined) return;
    index ??= indexRead(read);
    const at = index.byHandle.get(canonicalHandle(s.handle));

    if (at?.kind !== "entity" || at.entity.kind !== "insert") return;

    for (const tag in tags)
      for (const a of at.entity.attributes ?? [])
        if (a.handle !== undefined && a.tag.toUpperCase() === tag.toUpperCase())
          field(a.handle, tags[tag]!, statement);
  });

  return out;
}

/** The bits a host's AcXRefLayerPropertyOverride sets for each property of an xref's layer. */
const OVERRIDES = {
  on: 1,
  frozen: 2,
  locked: 4,
  plot: 8,
  linetype: 32,
  lineweight: 64,
  color: 0x110,
} as const;

/** Sets the bits of an xref layer's AcXRefLayerPropertyOverride, in its extended data. */
function setOverrides(
  records: Records,
  i: number,
  rec: Rec,
  c: LayerChanges,
  statement: number,
): void {
  let bits = 0;

  for (const key of ["on", "frozen", "locked", "plot", "linetype", "lineweight"] as const)
    if (c[key] !== undefined) bits |= OVERRIDES[key];

  if (c.color !== undefined || c.trueColor !== undefined) bits |= OVERRIDES.color;

  const eed = fieldOf.eed(rec, "eed") ?? [];

  for (const e of eed) {
    const key = records.key(i, e.app);
    const app = key === undefined ? undefined : records.index(key);
    const d = app === undefined ? undefined : records.decoded(app);

    if (d === undefined || isString(d) || d.rec.name !== "AcXRefLayerPropertyOverride") continue;

    // A 1071 is the byte 71 and four of a little-endian long.
    if (e.data.length !== 5 || e.data[0] !== 71)
      throw new EditError(
        `The xref's layer ${records.hex(i)} holds an AcXRefLayerPropertyOverride that is not one long, which a host's change of it sets`,
        statement,
      );
    const was = e.data[1]! | (e.data[2]! << 8) | (e.data[3]! << 16) | (e.data[4]! << 24);
    const next = was | bits;
    e.data = [71, next & 255, (next >>> 8) & 255, (next >>> 16) & 255, (next >>> 24) & 255];

    return;
  }

  // A layer that holds none takes it, where the file registers the application.
  const doc = records.doc;

  for (let k = 0; k < doc.count; k++) {
    if (doc.types[k] !== TYPE.APPID) continue;
    const d = records.decoded(k);

    if (isString(d) || d.rec.name !== "AcXRefLayerPropertyOverride") continue;
    rec.eed = [
      ...eed,
      {
        app: { code: 5, value: doc.handles[k]! },
        data: [71, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255],
      },
    ];

    return;
  }

  throw new EditError(
    `The xref's layer ${records.hex(i)} holds no AcXRefLayerPropertyOverride, which a host's change of it sets, and the file registers no such application`,
    statement,
  );
}

/** A changed record: decoded once, and its changes made in a copy. */
function decodedCopy(
  records: Records,
  changed: Map<number, Decoded>,
  i: number,
  statement: number,
): Decoded {
  const was = changed.get(i) ?? records.changeable(i, "The change", statement);
  const copy = { rec: structuredClone(was.rec), pad: was.pad };
  changed.set(i, copy);

  return copy;
}

/** Makes each change of the edit in the records it reaches, into `changed`. */
export function changes(
  records: Records,
  edit: Edit,
  read: DrawingRead,
  changed: Map<number, Decoded>,
): void {
  let index: ReturnType<typeof indexRead> | undefined;

  edit.statements.forEach((s, statement) => {
    if (s.kind === "xref") {
      // The path is the xref's block record's own.
      const x = xrefOf(read, s);

      if (x?.handle === undefined)
        throw new EditError(
          `The file holds no record of the xref ${JSON.stringify(s.name)}`,
          statement,
        );
      const i = recordOf(records, x.handle, statement);
      const { rec } = decodedCopy(records, changed, i, statement);

      if (records.kind(i) !== "BLOCK_RECORD" || fieldOf.number(rec, "isXref") !== 1)
        throw new EditError(
          `The record ${records.hex(i)} is not the xref ${JSON.stringify(s.name)}`,
          statement,
        );

      // A path the file already holds is no change: the record stays as it is.
      if (x.path !== s.changes.path) rec.xrefPath = dwgText(s.changes.path);

      return;
    }

    if (s.kind === "change") {
      index ??= indexRead(read);
      const h = canonicalHandle(s.handle);
      const at = index.byHandle.get(h);

      if (at?.kind !== "entity")
        throw new EditError(`${h} is not an entity the read keeps`, statement);
      const i = recordOf(records, h, statement);
      checkBlockOf(records, i, statement, "changes");
      const c = s.changes;
      const before: ReadEntity = at.entity;
      const after = changedEntity(before, c, read);

      if ("problem" in after) throw new EditError(`${h}: ${after.problem}`, statement);
      const { rec } = decodedCopy(records, changed, i, statement);
      setPen(records, rec, c, read, statement);

      const pen =
        c.layer !== undefined ||
        c.color !== undefined ||
        c.trueColor !== undefined ||
        c.linetype !== undefined ||
        c.lineweight !== undefined ||
        c.linetypeScale !== undefined;

      // A heavy polyline's vertices and its SEQEND, and an insert's SEQEND, take its pen.
      if (pen) {
        const type = records.doc.types[i]!;

        const follow = [
          ...(type === EXTRA_TYPE.POLYLINE_2D || type === EXTRA_TYPE.POLYLINE_3D
            ? (fieldOf.handles(rec, "vertices") ?? [])
            : []),
          ...(type === TYPE.INSERT ||
          type === EXTRA_TYPE.POLYLINE_2D ||
          type === EXTRA_TYPE.POLYLINE_3D
            ? [rec.sequenceEnd]
            : []),
        ];

        for (const ref of follow) {
          const key = records.key(i, ref);
          const k = key === undefined ? undefined : records.index(key);

          // A SEQEND draws nothing: one whose record does not decode keeps its pen.
          if (k === undefined || (records.kind(k) === "SEQEND" && isString(records.decoded(k))))
            continue;
          setPen(records, decodedCopy(records, changed, k, statement).rec, c, read, statement);
        }
      }

      if (before.kind === "text" && after.kind === "text")
        setLine(rec, before, after, read, h, false, statement);
      else if (before.kind === "mtext" && after.kind === "mtext")
        setParagraph(
          rec,
          c.text === undefined ? undefined : after.value,
          c.height === undefined ? undefined : after.height,
          c.width === undefined ? undefined : after.width,
          h,
          statement,
        );

      if (before.kind === "multileader" && after.kind === "multileader")
        if (c.text !== undefined || c.height !== undefined || c.width !== undefined)
          setNote(records, i, rec, before, after, read, h, statement);

      // A note box fitted to its text, as the leading CAD app writes a new note that does not wrap.
      if (c.boxHeight !== undefined) {
        const context = fieldOf.record(rec, "context");

        if (records.kind(i) !== "MULTILEADER" || context === undefined)
          throw new EditError(`${h} holds no note box`, statement);

        if (
          fieldOf.number(rec, "annotative") === 1 ||
          extensionEntry(records, i, rec, "AcDbContextDataManager") !== undefined
        )
          throw new EditError(`${h} is annotative, with a note box for each scale`, statement);

        if (fieldOf.number(context, "hasText") !== 1)
          throw new EditError(`${h} holds no note box`, statement);

        if ((fieldOf.number(context, "columnType") ?? 0) !== 0)
          throw new EditError(
            `${h}: its note is in columns, whose box a fit to the text is not made for`,
            statement,
          );
        context.boundaryHeight = 0;
      }

      if (c.attributes !== undefined && before.kind === "insert" && after.kind === "insert") {
        const list = before.attributes ?? [];

        for (const tag in c.attributes) {
          const k = list.findIndex((a) => a.tag.toUpperCase() === tag.toUpperCase());
          const a: ReadAttribute | undefined = list[k];
          const b = after.attributes?.[k];

          if (a?.handle === undefined || b === undefined)
            throw new EditError(`${h} holds no attribute ${JSON.stringify(tag)}`, statement);
          const j = recordOf(records, a.handle, statement);
          const arec = decodedCopy(records, changed, j, statement).rec;
          const what = attributeNamed(a.tag, h);

          if (a.paragraph !== undefined) {
            const p = fieldOf.record(arec, "paragraph");

            if (p === undefined)
              throw new EditError(`The attribute ${a.handle} holds no paragraph`, statement);
            setParagraph(p, b.value, undefined, undefined, what, statement);
          } else setLine(arec, a, b, read, what, true, statement);
        }
      }

      return;
    }

    if (s.kind === "layer") {
      const layer = layerNamed(read, s.name);

      if (layer?.handle === undefined)
        throw new EditError(
          `The file holds no record of the layer ${JSON.stringify(s.name)}`,
          statement,
        );
      const i = recordOf(records, layer.handle, statement);
      const { rec } = decodedCopy(records, changed, i, statement);
      const c = s.changes;
      let v = fieldOf.number(rec, "values")!;

      const bit = (on: boolean | undefined, mask: number): void => {
        if (on !== undefined) v = on ? v | mask : v & ~mask;
      };

      bit(c.frozen, 1);
      bit(c.on === undefined ? undefined : !c.on, 2);
      bit(c.locked, 8);
      bit(c.plot, 16);

      if (c.lineweight !== undefined) v = (v & ~(0x1f << 5)) | (lineweightIndex(c.lineweight) << 5);
      rec.values = v;

      if (c.color !== undefined)
        rec.color = { index: 0, rgb: (0xc3000000 | c.color) >>> 0, flags: 0 };

      if (c.trueColor !== undefined)
        rec.color = { index: 0, rgb: (0xc2000000 | c.trueColor) >>> 0, flags: 0 };

      if (c.linetype !== undefined) {
        const name = linetypeNamed(read, c.linetype);
        const handle = read.linetypes.find((l) => l.name === name)?.handle;

        if (handle === undefined)
          throw new EditError(
            `The file holds no linetype ${JSON.stringify(c.linetype)}`,
            statement,
          );
        rec.linetype = { code: 5, value: keyOf(records, handle, statement) };
      }

      if (layer.xref) setOverrides(records, i, rec, c, statement);

      return;
    }

    if (s.kind !== "viewport") return;
    index ??= indexRead(read);
    const h = canonicalHandle(s.handle);
    const at = index.byHandle.get(h);

    if (at?.kind !== "viewport")
      throw new EditError(`${h} is not a viewport the read keeps`, statement);
    const i = recordOf(records, h, statement);
    const { rec } = decodedCopy(records, changed, i, statement);
    const c = s.changes;
    const after = changedViewport(at.viewport, c, read);

    if (c.center !== undefined || c.twist !== undefined) {
      // The view's center in the coordinates of its display, which turn with its twist from its target.
      const [tx = 0, ty = 0] = fieldOf.numbers(rec, "viewTarget") ?? [];
      const t = (after.twist * Math.PI) / 180;
      const [dx, dy] = [after.viewCenter[0] - tx, after.viewCenter[1] - ty];
      rec.viewCenter = [dx * Math.cos(t) - dy * Math.sin(t), dx * Math.sin(t) + dy * Math.cos(t)];
    }

    if (c.twist !== undefined) rec.viewTwist = (after.twist * Math.PI) / 180;

    if (c.ratio !== undefined) rec.viewHeight = after.viewHeight;

    if (c.corner !== undefined || c.width !== undefined || c.height !== undefined) {
      const [, , z = 0] = fieldOf.numbers(rec, "center") ?? [];
      rec.center = [after.center[0], after.center[1], z];
      rec.width = after.width;
      rec.height = after.height;
      rec.viewHeight = after.viewHeight;
    }

    if (c.on !== undefined) {
      const status = fieldOf.number(rec, "status")!;
      rec.status = c.on ? status & ~0x20000 : status | 0x20000;
    }

    if (c.freeze !== undefined || c.thaw !== undefined) {
      const keyOfName = (name: string): number => {
        const handle = layerNamed(read, name)?.handle;

        if (handle === undefined)
          throw new EditError(`The file holds no layer ${JSON.stringify(name)}`, statement);

        return keyOf(records, handle, statement);
      };

      const thaw = new Set((c.thaw ?? []).map(keyOfName));

      const held = (fieldOf.handles(rec, "frozenLayers") ?? []).filter(
        (r) => !thaw.has(records.key(i, r) ?? -1),
      );

      const keys = new Set(held.map((r) => records.key(i, r)));

      for (const name of c.freeze ?? []) {
        const k = keyOfName(name);

        if (!keys.has(k)) {
          held.push({ code: 4, value: k });
          keys.add(k);
        }
      }

      rec.frozenLayers = held;
      rec.frozenLayerCount = held.length;
    }
  });
}
