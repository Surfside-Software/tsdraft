// A Civil point of the AECC_COGO_POINT class, whose layout the ODA's DWG specification does not
// describe. Its own custom data is small; the visible marker and label are held as proxy graphics.
// Those graphics are a display list of little-endian records, each with its byte size and type.
// Type 6 is a polyline. One point style draws the point itself as two equal axis-aligned segments
// crossing at their midpoints, in a list with no transform or text records. Only that strict
// pattern proves the object's plan position; other styles may place labels away from it, so they
// stay unread rather than being guessed.
import { type ReadEntity } from "../model.ts";
import { fieldOf, type Rec } from "./schema.ts";
import type { Names, Reading } from "./entities.ts";
import { baseOf } from "./entities.ts";

type PlanPoint = readonly [number, number, number];

type Segment = readonly [PlanPoint, PlanPoint];

/**
 * The record types that move what follows or draw text: text (10, 11), Unicode text (36, 38) and
 * the model transforms (29 and 30 push one, 31 pops it). A list that holds any of them is not a
 * plain marker.
 */
const NOT_PLAIN: ReadonlySet<number> = new Set([10, 11, 29, 30, 31, 36, 38]);

const u32 = (view: DataView, at: number): number => view.getUint32(at, true);
const f64 = (view: DataView, at: number): number => view.getFloat64(at, true);

const middle = ([from, to]: Segment): PlanPoint => [
  (from[0] + to[0]) / 2,
  (from[1] + to[1]) / 2,
  (from[2] + to[2]) / 2,
];

const length = ([from, to]: Segment): number =>
  Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);

/** The two segments as horizontal and vertical, or undefined when they are not those. */
const axes = (a: Segment, b: Segment): [Segment, Segment] | undefined => {
  const horizontal = (segment: Segment): boolean => {
    const [from, to] = segment;
    const size = length(segment);

    return size > 0 && Math.abs(to[1] - from[1]) <= size * 1e-9;
  };

  const vertical = (segment: Segment): boolean => {
    const [from, to] = segment;
    const size = length(segment);

    return size > 0 && Math.abs(to[0] - from[0]) <= size * 1e-9;
  };

  if (horizontal(a) && vertical(b)) return [a, b];

  if (vertical(a) && horizontal(b)) return [b, a];

  return undefined;
};

/** What an AECC_COGO_POINT reads as, or why it does not read. */
export function cogoPointOf(rec: Rec, own: number, names: Names): Reading {
  const held = fieldOf.numbers(rec, "graphics");

  if (held === undefined) return { malformed: "AECC_COGO_POINT with no proxy graphics" };
  const bytes = Uint8Array.from(held);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frame = { malformed: "AECC_COGO_POINT whose proxy graphics do not read" } as const;

  if (bytes.length < 8 || u32(view, 0) !== bytes.length) return frame;
  const count = u32(view, 4);

  if (count === 0 || count > (bytes.length - 8) / 8) return frame;

  const segments: Segment[] = [];
  let polylines = 0;
  let plain = true;
  let at = 8;

  for (let i = 0; i < count; i++) {
    if (at + 8 > bytes.length) return frame;
    const size = u32(view, at);
    const type = u32(view, at + 4);

    if (size < 8 || at + size > bytes.length) return frame;

    if (NOT_PLAIN.has(type)) plain = false;

    if (type === 6) {
      if (size < 12 || (size - 12) % 24 !== 0) return frame;
      const n = Math.floor((size - 12) / 24);

      if (u32(view, at + 8) !== n) return frame;
      polylines++;

      if (n === 2) {
        const points: PlanPoint[] = [];

        for (let j = 0; j < 2; j++) {
          points.push([
            f64(view, at + 12 + j * 24),
            f64(view, at + 20 + j * 24),
            f64(view, at + 28 + j * 24),
          ]);
        }

        segments.push([points[0]!, points[1]!]);
      }
    }

    at += size;
  }

  if (at !== bytes.length) return frame;

  if (!plain || polylines !== 2 || segments.length !== 2) {
    return { malformed: "AECC_COGO_POINT whose position cannot be told" };
  }

  const pair = axes(segments[0]!, segments[1]!);

  if (pair === undefined) return { malformed: "AECC_COGO_POINT whose position cannot be told" };
  const [horizontal, vertical] = pair;
  const across = length(horizontal);
  const down = length(vertical);

  if (!(across > 0) || Math.abs(across - down) > Math.max(1, across) * 1e-7)
    return { malformed: "AECC_COGO_POINT whose position cannot be told" };

  const center = middle(horizontal);
  const other = middle(vertical);
  const values = [...horizontal.flat(), ...vertical.flat()];

  if (
    !values.every(Number.isFinite) ||
    Math.abs(center[2]) > 1e-9 ||
    Math.abs(other[2]) > 1e-9 ||
    Math.hypot(center[0] - other[0], center[1] - other[1], center[2] - other[2]) > 1e-7
  )
    return { malformed: "AECC_COGO_POINT whose position cannot be told" };

  const entity: ReadEntity = {
    ...baseOf(rec, own, names),
    kind: "point",
    at: [center[0], center[1]],
  };

  return { entity };
}
