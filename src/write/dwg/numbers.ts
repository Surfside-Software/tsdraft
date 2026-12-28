// The numbers of a drawing as the leading CAD app holds them after it reads tsdraft's DXF of it.
//
// tsdraft's DXF writer prints each number with at most 6 decimals, and the leading CAD app turns
// that text into a double with a conversion that is not always correctly rounded. toDWG stores the
// same double, so the leading CAD app holds the same drawing whichever of the two files it reads.

import { readDecimal } from "../../format.ts";
/** A number rounded to 6 decimals, as tsdraft's DXF writer prints it. */

export function round6(value: number): number {
  const rounded = Number(value.toFixed(6));

  return rounded === 0 ? 0 : rounded;
}

/**
 * The largest number under 1e100. From 1e100 up, the leading CAD app's AUDIT calls a coordinate in
 * a DWG invalid, and tsdraft's lint refuses a drawing that holds such a number.
 */
export const LARGEST_NUMBER = 9.999999999999998e99;

/**
 * A number the writer works out for itself, brought into the range the leading CAD app takes.
 * tsdraft's DXF writer does the same for the extents and the view height it works out: two
 * coordinates under 1e100 can be more than 1e100 apart.
 */
export function capped(value: number): number {
  return Math.max(-LARGEST_NUMBER, Math.min(LARGEST_NUMBER, value));
}

/** The double the leading CAD app makes of a decimal in a DXF file, as `readDecimal` works it out. */
export function dxfNumber(text: string): number {
  const held = readDecimal(text);

  if (held === undefined) throw new RangeError(`not a decimal number: ${text}`);

  return held;
}

/**
 * A number of the drawing as the leading CAD app holds it after reading tsdraft's DXF: printed with
 * 6 decimals, then converted.
 */
export function dxfDouble(value: number): number {
  return dxfNumber(String(round6(value)));
}

/** Degrees to radians the way the leading CAD app converts a DXF angle: a division by 180/pi. */
export function radians(degrees: number): number {
  return dxfDouble(degrees) / (180 / Math.PI);
}

/**
 * An arc's angle in degrees as tsdraft's DXF writer prints it: rounded to 6 decimals, and 0
 * where that gives 360, so that an arc never ends on a second name for where it starts.
 */
export function arcDegrees(degrees: number): number {
  const rounded = round6(degrees);

  return rounded >= 360 ? rounded - 360 : rounded;
}

/** An arc's angle in radians, as the leading CAD app holds it after reading tsdraft's DXF. */
export function arcRadians(degrees: number): number {
  return radians(arcDegrees(degrees));
}
