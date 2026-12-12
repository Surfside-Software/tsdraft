import type { Point } from "./drawing.ts";

/** An axis-aligned box in drawing units. */
export type Box = readonly [minX: number, minY: number, maxX: number, maxY: number];

/** The smallest axis-aligned box around a nonempty list of points. */
export function boxOf(points: readonly Point[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;

    if (p[0] < minX) minX = p[0];

    if (p[0] > maxX) maxX = p[0];

    if (p[1] < minY) minY = p[1];

    if (p[1] > maxY) maxY = p[1];
  }

  return [minX, minY, maxX, maxY];
}
