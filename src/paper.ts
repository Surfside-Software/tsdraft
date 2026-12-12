import type { Units } from "./drawing.ts";
import { paperLengthProblem, type PaperLength, type Ratio } from "./rules.ts";
import { isPaperUnit, isUnits, modelLength } from "./units.ts";
import { isNumber } from "./guards.ts";
import { written } from "./format.ts";

/** A unit paper lengths are given in. */
export type PaperUnit = "in" | "mm";

/** The view a paper length is converted for. */
export interface PaperScale<R extends number = number> {
  /**
   * How many times larger the model is than its plot, as a plain number: 96
   * for 1/8" = 1'-0", 240 for 1" = 20', 50 for 1:50.
   */
  readonly ratio: Ratio<R>;
  /** The drawing's units, as given to `createDrawing`. */
  readonly units: Units;
}

/**
 * Turns a length on paper into drawing units, for text, symbols and dashes
 * that are sized by how large they plot. A 3/32 inch note on a sheet at
 * 1/8" = 1'-0" is 9 inches in the model, which is 0.75 in a drawing in feet:
 *
 * ```ts
 * fromPaper(3 / 32, "in", { ratio: 96, units: "ft" }); // 0.75
 * ```
 *
 * A negative length or a ratio of 0 or less is a compile error when it is a literal.
 *
 * @param length - The length as it plots, 0 or more.
 * @param unit - The unit of `length`: `"in"` or `"mm"`.
 * @param view - The ratio the length plots at, and the drawing's units.
 * @returns The length in drawing units, or 0 if the writers would round it to 0.
 * @throws When an argument is not one of the above or the result is 1e100 or more.
 */
export function fromPaper<L extends number, R extends number>(
  length: PaperLength<L>,
  unit: PaperUnit,
  view: PaperScale<R>,
): number {
  // The arguments are read as unknown, because a parameter that failed its type is a message.
  const paper: unknown = length;
  const { ratio, units }: { ratio: unknown; units: unknown } = view;

  if (!isPaperUnit(unit)) {
    throw new Error(`The paper unit must be "in" or "mm", not ${JSON.stringify(unit)}`);
  }

  if (!isUnits(units)) throw new Error(`Unknown units: ${JSON.stringify(units)}`);

  if (!isNumber(paper) || !Number.isFinite(paper)) {
    throw new Error("The paper length must be a finite number");
  }

  if (!isNumber(ratio) || !Number.isFinite(ratio)) {
    throw new Error("The ratio must be a finite number");
  }

  const result = modelLength(paper, unit, ratio, units);
  const problem = paperLengthProblem(paper, ratio, result);

  if (problem) throw new Error(problem);

  return written(result) === 0 ? 0 : result;
}

/** The plot ratios a check of clearance on paper takes: from 100:1 to 1:1,000,000. */
export const PLOT_RATIOS = { least: 0.01, most: 1_000_000 } as const;

/**
 * What is wrong with a plot ratio, as an edit file's `ratio` or a check's `scale` gives it, or
 * undefined for none. In that range 1/64 in on paper is a length every unit writes.
 */
export function plotRatioProblem(ratio: number): string | undefined {
  return isNumber(ratio) &&
    Number.isFinite(ratio) &&
    ratio >= PLOT_RATIOS.least &&
    ratio <= PLOT_RATIOS.most
    ? undefined
    : isNumber(ratio)
      ? `${ratio} is not a plot ratio from ${PLOT_RATIOS.least} to ${PLOT_RATIOS.most}, such as 240 for 1" = 20'`
      : "it is not a number";
}
