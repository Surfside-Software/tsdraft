// AECC_POINT has three coordinate triples. A dragged label can move the first point, and the
// middle triple may hold a source coordinate or add an elevation. Locate the repeated plan
// coordinate at the last triple. The length of the inline text varies by version, so a fixed
// offset from the end would miss it. Refuse a record that leaves more than one possible position.
import { type ReadEntity } from "../model.ts";
import type { Rec } from "./schema.ts";
import type { Names, Reading } from "./entities.ts";
import { baseOf } from "./entities.ts";
import { BitReader, Malformed } from "./bits.ts";
import { GROWTH_WORDS, RECORD_WORDS, type DecodeBudget } from "./decode.ts";

/** Limit the scan for coordinate triples in custom data, in bits. */
const MAX_CUSTOM_BITS = 0x10000;

/**
 * Bounds for a plan coordinate read from the repeating structure. Misaligned bit scans can make
 * repeated fragments look like tiny or astronomical coordinates, so a value outside these wide
 * limits is not evidence of the point's layout. A point genuinely outside them stays unread
 * rather than being guessed.
 */
const MIN_COORDINATE = 1e-6;
const MAX_COORDINATE = 1e9;

interface Triple {
  readonly at: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Every plausible three-bit-double coordinate triple in the custom data, charged to `budget`. */
function triplesIn(data: Uint8Array, start: number, end: number, budget?: DecodeBudget): Triple[] {
  const triples: Triple[] = [];

  for (let at = start; at + 6 <= end; at++) {
    try {
      const bits = new BitReader(data, at, end);
      const xAt = bits.pos;
      const x = bits.bd();
      const xBits = bits.pos - xAt;
      const yAt = bits.pos;
      const y = bits.bd();
      const yBits = bits.pos - yAt;
      const z = bits.bd();

      // The structural copies write ordinary plan coordinates as full doubles. Short forms are
      // instead plentiful in misaligned bit noise, as are tiny and astronomically large values.
      if (xBits !== 66 || yBits !== 66) continue;

      if (![x, y, z].every(Number.isFinite)) continue;

      const plan =
        Math.abs(x) >= MIN_COORDINATE &&
        Math.abs(x) <= MAX_COORDINATE &&
        Math.abs(y) >= MIN_COORDINATE &&
        Math.abs(y) <= MAX_COORDINATE;

      if (plan) {
        budget?.take(RECORD_WORDS + GROWTH_WORDS, "triples");
        triples.push({ at, x, y, z });
      }
    } catch (e) {
      if (!(e instanceof Malformed)) throw e;
    }
  }

  return triples;
}

/**
 * What an AECC_POINT reads as, or why it does not read. `data` is the record's whole stream;
 * `customStart` and `customEnd` bound the custom data that follows the common entity fields.
 */
export function aeccPointOf(
  rec: Rec,
  own: number,
  names: Names,
  data: Uint8Array,
  customStart: number,
  customEnd: number,
  budget?: DecodeBudget,
): Reading {
  if (customStart < 0 || customEnd < customStart || customEnd > data.length * 8)
    return { malformed: "AECC_POINT whose record ends before its custom data" };

  if (customEnd - customStart > MAX_CUSTOM_BITS)
    return { malformed: "AECC_POINT with custom data past the limit" };

  const groups = new Map<string, Triple[]>();

  for (const triple of triplesIn(data, customStart, customEnd, budget)) {
    const key = `${triple.x},${triple.y}`;
    const group = groups.get(key) ?? [];
    group.push(triple);
    groups.set(key, group);
  }

  // One plan position is repeated by the coordinate triples. A dragged label's first triple is
  // unique, and any single shifted-copy artifact is either unique or outside the wide coordinate
  // sanity limits. More than one repeated coordinate means the layout was not understood.
  const repeated = [...groups.values()].filter(
    (group) => group.length > 1 && group.some((triple) => triple.z === 0),
  );

  if (repeated.length !== 1) return { malformed: "AECC_POINT whose position cannot be told" };

  const planar = repeated[0]!.filter((triple) => triple.z === 0);
  const position = planar.at(-1);

  if (!position) return { malformed: "AECC_POINT whose position cannot be told" };

  const entity: ReadEntity = {
    ...baseOf(rec, own, names),
    kind: "point",
    at: [position.x, position.y],
  };

  return { entity };
}
