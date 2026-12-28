// Small facts about openings and rectangles, shared by the model and the sheets.
import type { Point } from "../../../src/index.ts";
import type { Opening, Rect } from "./house.ts";

export const alongXOf = (o: Opening): boolean => o.cut[2] - o.cut[0] > o.cut[3] - o.cut[1];

export const widthOf = (o: Opening): number =>
  alongXOf(o) ? o.cut[2] - o.cut[0] : o.cut[3] - o.cut[1];

/** A rectangle moved by `by`. */
export const shift = (r: Rect, by: Point): Rect => [
  r[0] + by[0],
  r[1] + by[1],
  r[2] + by[0],
  r[3] + by[1],
];
