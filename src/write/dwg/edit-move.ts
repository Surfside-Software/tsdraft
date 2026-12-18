// What a move, a turn or a scale reaches in a DWG, and the refusals only the records tell: an
// associative dimension or hatch moved apart from what it names, and an entity of a block's
// definition that the block's own list inserts more than once or that is a dynamic block's.
import { EditError } from "../../edit/model.ts";
import type { Applied } from "../../edit/transform.ts";
import { isString } from "./guards.ts";
import { fieldOf, type Rec } from "../../read/dwg/schema.ts";
import type { Decoded, Records } from "./edit-records.ts";
import { extensionEntry } from "./edit-change.ts";
import type { Erasure } from "./edit-erase.ts";
import { inFrame, polylineFace, transformRecord } from "./edit-transform.ts";
import { TYPE } from "../../read/dwg/object-schemas.ts";
import { EXTRA_TYPE } from "../../read/dwg/schemas.ts";

/** A record a statement moves, and the transform in its own coordinates. */
interface Moved {
  readonly statement: number;
  readonly world: Applied;
  readonly own: Applied;
}

const DIMENSIONS: ReadonlySet<string> = new Set([
  "DIMENSION",
  "LARGE_RADIAL_DIMENSION",
  "ARC_DIMENSION",
]);

/** The records a list of handles of record `i` names. */
export const handles = (records: Records, i: number, rec: Rec, field: string): number[] => {
  const out: number[] = [];
  const list = fieldOf.handles(rec, field);

  if (!list) return out;

  for (const h of list) {
    const k = records.key(i, h);
    const at = k === undefined ? undefined : records.index(k);

    if (at !== undefined) out.push(at);
  }

  return out;
};

/** The record a handle of record `i` names. */
export const one = (records: Records, i: number, rec: Rec, field: string): number | undefined => {
  const k = records.key(i, rec[field]);

  return k === undefined ? undefined : records.index(k);
};

/** The decoded record, or an `EditError` naming why the move cannot change it. */
const decodedFor = (records: Records, i: number, statement: number): Decoded =>
  records.changeable(i, "The move", statement);

/** The names a dictionary holds (spec 20.4.44), or none. */
function dictionaryNames(records: Records, i: number | undefined): string[] {
  if (i === undefined) return [];
  const d = records.decoded(i);

  return isString(d) ? [] : (fieldOf.texts(d.rec, "names") ?? []);
}

/**
 * Refuses an entity of a block's definition that the block's record lists more than one insert
 * of, or that is a dynamic block's: what the read cannot tell of a block `lintEdit` lets an edit
 * change.
 */
export function checkBlockOf(records: Records, i: number, statement: number, verb: string): void {
  const doc = records.doc;
  const owner = records.index(doc.owners[i]!);

  if (owner === undefined || doc.types[owner] !== TYPE.BLOCK_HEADER) return;
  const d = records.decoded(owner);

  if (isString(d)) return;
  const name = String(d.rec.name);

  if (/^\*(model|paper)_space/i.test(name)) return;
  const inserts = handles(records, owner, d.rec, "inserts").length;

  if (inserts > 1)
    throw new EditError(
      `The edit ${verb} ${records.hex(i)} of the block ${JSON.stringify(name)}, which the file inserts ${inserts} times: changing it would change every insert of it`,
      statement,
    );
  const dictionary = one(records, owner, d.rec, "xDictionary");

  if (dictionaryNames(records, dictionary).includes("ACAD_ENHANCEDBLOCK"))
    throw new EditError(
      `The edit ${verb} ${records.hex(i)} of the dynamic block ${JSON.stringify(name)}, whose definition no edit changes`,
      statement,
    );
}

/**
 * Moves each record `named` gives a transform for, and what moves with it: an insert's
 * attributes, a 2D polyline's vertices, a dimension's or a table's picture and a viewport's clip.
 * Each changed record goes into `changed`. Throws an `EditError` for a move it refuses.
 */
export function moves(
  records: Records,
  named: ReadonlyMap<number, { statement: number; transform: Applied }>,
  erasure: Erasure,
  changed: Map<number, Decoded>,
): void {
  if (named.size === 0) return;
  const doc = records.doc;
  const moved = new Map<number, Moved>();
  const queue: number[] = [];
  const what = (i: number) => `${records.kind(i)} ${records.hex(i)}`;

  const reach = (i: number, m: Moved): void => {
    const was = moved.get(i);

    if (was !== undefined) {
      if (was.statement !== m.statement)
        throw new EditError(
          `Statements ${was.statement} and ${m.statement} both move the ${what(i)}`,
          m.statement,
        );

      return;
    }

    if (erasure.erased[i])
      throw new EditError(
        `The ${what(i)} is moved by statement ${m.statement} and erased by statement ${erasure.statementOf[i]}`,
        m.statement,
      );
    moved.set(i, m);
    queue.push(i);
  };

  for (const [i, { statement, transform }] of named)
    reach(i, { statement, world: transform, own: transform });

  for (let n = 0; n < queue.length; n++) {
    const i = queue[n]!;
    const m = moved.get(i)!;
    const kind = records.kind(i);
    const type = doc.types[i]!;

    if (
      kind === "INSERT" ||
      type === EXTRA_TYPE.POLYLINE_2D ||
      type === EXTRA_TYPE.POLYLINE_3D ||
      DIMENSIONS.has(kind)
    ) {
      const { rec } = decodedFor(records, i, m.statement);

      if (kind === "INSERT")
        for (const a of handles(records, i, rec, "attributes")) reach(a, { ...m, own: m.world });
      else if (type === EXTRA_TYPE.POLYLINE_2D || type === EXTRA_TYPE.POLYLINE_3D) {
        const own = inFrame(m.world, polylineFace(rec));

        for (const v of handles(records, i, rec, "vertices")) reach(v, { ...m, own });
      }
    }

    if (DIMENSIONS.has(kind)) {
      // A dimension's picture is in the world's coordinates, inserted where the world's origin is.
      // A table's is in its own, and moves with it as it stands.
      const { rec } = decodedFor(records, i, m.statement);
      const b = one(records, i, rec, "block");
      const block = b === undefined ? undefined : records.decoded(b);

      if (b !== undefined && block !== undefined && !isString(block)) {
        // A picture another dimension or an insert shows too would move under it.
        const sharer = records
          .referrers(b)
          .from.find(
            (r) =>
              r !== i &&
              (DIMENSIONS.has(records.kind(r)) || records.kind(r) === "INSERT") &&
              named.get(r)?.statement !== m.statement,
          );

        if (sharer !== undefined)
          throw new EditError(
            `The ${what(i)} shares its picture, the block ${records.hex(b)}, with the ${what(sharer)}, which the move would move too`,
            m.statement,
          );

        for (const e of handles(records, b, block.rec, "ownedEntities"))
          reach(e, { ...m, own: m.world });
      }
    }

    if (kind === "VIEWPORT") {
      const { rec } = decodedFor(records, i, m.statement);

      if ((fieldOf.number(rec, "status")! & 0x10000) !== 0) {
        const clip = one(records, i, rec, "clipBoundary");

        if (clip !== undefined) reach(clip, { ...m, own: m.world });
      }
    }
  }

  const together = (other: number, m: Moved): boolean =>
    moved.get(other)?.statement === m.statement || erasure.erased[other] === 1;

  for (const [i, m] of moved) {
    const { rec } = decodedFor(records, i, m.statement);

    // What depends on it: an associative dimension or hatch among its reactors.
    for (const r of handles(records, i, rec, "reactors")) {
      const kind = records.kind(r);

      if (kind === "DIMASSOC") {
        const dictionary = records.index(doc.owners[r]!);

        const dimension =
          dictionary === undefined ? undefined : records.index(doc.owners[dictionary]!);

        if (dimension !== undefined && !together(dimension, m))
          throw new EditError(
            `The ${what(i)} is named by the associative ${what(dimension)}: move both in one statement, by a move alone, or erase the dimension`,
            m.statement,
          );
      } else if (kind === "HATCH") {
        const hatch = records.decoded(r);

        if (!isString(hatch) && hatch.rec.associative === 1 && !together(r, m))
          throw new EditError(
            `The ${what(i)} bounds the associative ${what(r)}, which the same statement does not move or the edit erase`,
            m.statement,
          );
      } else if (kind.startsWith("ACDBASSOC"))
        throw new EditError(
          `The ${what(i)} is held by the ${kind} ${records.hex(r)} of an associative network, which no edit changes`,
          m.statement,
        );
    }

    // What it depends on: an associative dimension's geometry, an associative hatch's boundary.
    const kind = records.kind(i);

    if (DIMENSIONS.has(kind)) {
      const dictionary = one(records, i, rec, "xDictionary");

      for (const a of dictionary === undefined ? [] : records.children(dictionary)) {
        if (records.kind(a) !== "DIMASSOC") continue;

        for (let k = doc.refStarts[a]!; k < doc.refStarts[a + 1]!; k++) {
          const g = records.index(doc.refHandles[k]!);

          if (g === undefined || g === i || !records.isEntity(g)) continue;

          if (!together(g, m))
            throw new EditError(
              `The associative ${what(i)} names the ${what(g)}, which the same statement does not move or the edit erase`,
              m.statement,
            );
        }
      }
    } else if (kind === "HATCH" && rec.associative === 1) {
      for (const path of fieldOf.records(rec, "paths") ?? [])
        for (const g of handles(records, i, path, "boundaries"))
          if (!together(g, m))
            throw new EditError(
              `The associative ${what(i)} is bounded by the ${what(g)}, which the same statement does not move or the edit erase`,
              m.statement,
            );
    }
  }

  for (const [i, m] of moved) {
    const was = changed.get(i) ?? decodedFor(records, i, m.statement);

    // An old leader with a note draws its hook line at its style's length, which a scale leaves.
    if (records.kind(i) === "LEADER" && m.world.scale !== 1 && was.rec.annotationType !== 3)
      throw new EditError(
        `The ${what(i)} is an old leader with a note, whose hook line keeps its style's length: a scale of it is refused`,
        m.statement,
      );

    if (
      m.world.mirror !== undefined &&
      extensionEntry(records, i, was.rec, "AcDbContextDataManager") !== undefined
    )
      throw new EditError(
        `The ${what(i)} is annotative, and no mirror is made of its scale contexts`,
        m.statement,
      );
    const rec = structuredClone(was.rec);
    const why = transformRecord(rec, records.kind(i), doc.types[i]!, m.own, records.hex(i));

    if (why !== undefined) throw new EditError(`The move of the ${what(i)}: ${why}`, m.statement);
    changed.set(i, { rec, pad: was.pad });
  }
}
