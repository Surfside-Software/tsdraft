// Where polygons and level boxes meet, which a sheet's picture and the questions asked of one share.
import { mapPoint, type Matrix } from "./blocks.ts";
import { boxOf, type Box } from "./box.ts";
import type { Point } from "./drawing.ts";

export function mapBox(m: Matrix | undefined, box: Box): Box {
  if (m === undefined) return box;
  const [x0, y0, x1, y1] = box;

  return boxOf([
    mapPoint(m, [x0, y0]),
    mapPoint(m, [x1, y0]),
    mapPoint(m, [x1, y1]),
    mapPoint(m, [x0, y1]),
  ]);
}

export const boxesMeet = (a: Box, b: Box): boolean =>
  a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** True when a point lies inside a polygon. */
export function inside(polygon: readonly Point[], [x, y]: Point): boolean {
  let within = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;

    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }

  return within;
}

/** True when two segments cross or touch. */
export function cross(p: Point, q: Point, r: Point, s: Point): boolean {
  const side = (a: Point, b: Point, c: Point) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

  const [d1, d2, d3, d4] = [side(r, s, p), side(r, s, q), side(p, q, r), side(p, q, s)];

  if (d1 !== d2 && d3 !== d4) return true;

  const on = (a: Point, b: Point, c: Point) =>
    Math.min(a[0], b[0]) <= c[0] &&
    c[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= c[1] &&
    c[1] <= Math.max(a[1], b[1]);

  return (
    (d1 === 0 && on(r, s, p)) ||
    (d2 === 0 && on(r, s, q)) ||
    (d3 === 0 && on(p, q, r)) ||
    (d4 === 0 && on(p, q, s))
  );
}

export const cornersOf = ([x0, y0, x1, y1]: Box): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** True when a side of a polygon crosses or touches a side of a box. */
function outlinesTouch(polygon: readonly Point[], box: Box): boolean {
  const corners = cornersOf(box);

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    for (let k = 0; k < 4; k++) {
      if (cross(polygon[j]!, polygon[i]!, corners[k]!, corners[(k + 1) % 4]!)) return true;
    }
  }

  return false;
}

/** True when a box and a polygon share a point. */
export function polygonMeetsBox(polygon: readonly Point[], box: Box): boolean {
  if (polygon.length < 3 || !boxesMeet(boxOf(polygon), box)) return false;
  const [x0, y0, x1, y1] = box;

  if (inside(polygon, [x0, y0])) return true;

  for (const [x, y] of polygon) if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true;

  return outlinesTouch(polygon, box);
}

/** True when a box lies wholly inside a polygon, apart from its outline. */
export function polygonHoldsBox(polygon: readonly Point[], box: Box): boolean {
  return (
    polygon.length >= 3 &&
    cornersOf(box).every((corner) => inside(polygon, corner)) &&
    !outlinesTouch(polygon, box)
  );
}
