// The lot, where the house stands on it, and the water service and sewer between them and the
// street. C-101 draws the routes, and P-101 sizes the pipes and works out the inverts from them.
import type { Point } from "../../../src/index.ts";

export const LOT = { width: 80 * 12, depth: 125 * 12 };

/** The house's southwest corner on the lot. */
export const HOUSE_AT: Point = [14 * 12, 30 * 12];

export const STREET = { name: "SANDPIPER COVE DRIVE", row: 50 * 12, pavement: 22 * 12 };

/** The service riser on the garage's front pier, west of the flood vent and the drains. */
export const RISER_X = 224;

/** The water meter at the street, in building inches. */
export const METER: Point = [LOT.width - 60 - HOUSE_AT[0], -18 - HOUSE_AT[1]];

/**
 * The water service in building inches: from the meter, across the front clear of the
 * eave, to the riser.
 */
export const WATER_SERVICE: readonly Point[] = [
  METER,
  [METER[0], -36],
  [RISER_X, -36],
  [RISER_X, -6],
];

const SEWER_X = 120 - HOUSE_AT[0];

/** The building sewer in building inches: from the west wall to the cleanout, then the main. */
export const SEWER = {
  toCleanout: [
    [0, 340],
    [SEWER_X, 340],
    [SEWER_X, -12 - HOUSE_AT[1]],
  ],
  main: [SEWER_X, -STREET.row / 2 - HOUSE_AT[1]],
} satisfies { toCleanout: [Point, Point, Point]; main: Point };

/** The sewer's inverts in feet, NAVD: 4" from the house to the public main, at 1/8" per ft. */
export function sewer() {
  const slope = 1 / 8 / 12; // ft per ft
  const [wall, bend, end] = SEWER.toCleanout;
  const exit = 6.0; // invert leaving the house's west stem wall, under the laundry
  const run = Math.abs(bend[0] - wall[0]) + Math.abs(end[1] - bend[1]);
  const cleanout = exit - (run / 12) * slope;
  const main = cleanout - (Math.abs(SEWER.main[1] - end[1]) / 12) * slope;

  return { exit, cleanout, main };
}
