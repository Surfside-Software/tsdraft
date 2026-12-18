// The numbers of a drawing as the leading CAD app holds them after it reads tsdraft's DXF of it.
//
// tsdraft's DXF writer prints each number with at most 6 decimals, and the leading CAD app turns
// that text into a double with a conversion that is not always correctly rounded. toDWG stores the
// same double, so the leading CAD app holds the same drawing whichever of the two files it reads.

/** A number rounded to 6 decimals, as tsdraft's DXF writer prints it. */
export function round6(value: number): number {
  const rounded = Number(value.toFixed(6));

  return rounded === 0 ? 0 : rounded;
}

/** A decimal as tsdraft prints one: digits, perhaps a point and more digits, perhaps `e+` and an exponent. */
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?(?:e\+(\d+))?$/;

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

/**
 * The double the leading CAD app makes of a decimal in a DXF file. Its conversion is not correctly
 * rounded, and every step here is a double operation of its own:
 *
 * - The digits, without the point, build up a whole number one digit at a time. Past 16
 *   digits that sum is no longer exact.
 * - The power of ten left over, the exponent less the count of decimals, is applied one bit
 *   at a time, lowest first: by 10, by 100, by 10^4 and so on, each the square of the one
 *   before. So 6 decimals divide by 10^2 and then by 10^4.
 * - Only two digits of an exponent are read. `1e+100` is read as `1e+10`.
 *
 * About one 6-decimal value in six comes out one unit in the last place away from the nearest
 * double.
 */
export function dxfNumber(text: string): number {
  const match = DECIMAL.exec(text);

  if (!match) throw new RangeError(`not a decimal number: ${text}`);
  const [, sign, whole = "", fraction = "", exponent = ""] = match;
  let v = 0;

  for (const digit of whole + fraction) v = v * 10 + (digit.charCodeAt(0) - 48);
  const power = Number(exponent.slice(0, 2)) - fraction.length;
  let step = 10;

  for (let bits = Math.abs(power); bits > 0; bits >>= 1) {
    if (bits & 1) v = power < 0 ? v / step : v * step;
    step *= step;
  }

  return sign ? -v : v;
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
