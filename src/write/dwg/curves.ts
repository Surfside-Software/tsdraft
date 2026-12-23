// Ellipses and splines as toDWG writes them: the numbers the leading CAD app holds after it reads
// the core's DXF of each.
import { ellipseBox, fitSpline, splineBox } from "../../curves.ts";
import { isFitSpline, type Ellipse, type Point, type Spline } from "../../drawing.ts";
import { dxfDouble } from "./numbers.ts";
import type { Rec } from "../../read/dwg/schema.ts";

const TAU = 2 * Math.PI;

/** How close a spline's box keeps to the curve: as near as the core's extents keep it. */
function boxTolerance(points: readonly (readonly number[])[]): number {
  let reach = 0;

  for (const [x, y] of points) reach = Math.max(reach, Math.abs(x!), Math.abs(y!));

  return 1e-7 + reach * 2 ** -44;
}

/**
 * How the leading CAD app reads a number of the core's DXF: `dxfDouble`, or as is for a number it
 * read already.
 */
type Read = (value: number) => number;

/**
 * The fields of an ellipse. The leading CAD app keeps the major axis as a direction and a length,
 * so the axis, the ratio and the extrusion come back from those in the last bits; the end of an arc
 * is held above its start, a turn more where it is below.
 */
export function ellipseData(e: Ellipse, read: Read = dxfDouble): Rec {
  const [mx, my] = [read(e.majorAxis[0]), read(e.majorAxis[1])];
  const length = Math.sqrt(mx * mx + my * my);
  const k = 1 / length;
  const [ux, uy] = [mx * k, my * k];
  const [start, end] = parameters(e, read);

  return {
    center: [read(e.center[0]), read(e.center[1]), 0],
    majorAxis: [ux * length, uy * length, 0],
    extrusion: [0, 0, ux * ux + uy * uy],
    ratio: (read(e.ratio) * length) / length,
    startParameter: start,
    endParameter: end,
  };
}

/** An ellipse's parameters as the file holds them: 0 and a turn for a whole one. */
function parameters(e: Ellipse, read: Read): [number, number] {
  if (e.startParameter === undefined || e.endParameter === undefined) return [0, TAU];
  // The core's DXF writes the radians of each parameter as written, in 15 digits, which the leading
  // CAD app reads back as written; a whole ellipse's turn it reads as a turn.
  const digits = (t: number) => Number(t.toPrecision(15));
  const start = (read(e.startParameter) * Math.PI) / 180;
  const end = (read(e.endParameter) * Math.PI) / 180;

  return [digits(start), digits(end <= start ? end + TAU : end)];
}

/** A direction as a unit vector, as the core's DXF writes it, with 15 digits. */
function unit(v: Point): number[] {
  const l = Math.hypot(v[0], v[1]);
  const digits = (x: number) => Number(x.toPrecision(15));

  return [digits(v[0] / l), digits(v[1] / l), 0];
}

const NO_TANGENT = [0, 0, 0];

/** Inserts the knot `u` once into a B-spline in homogeneous coordinates (Boehm). */
function insertKnot(degree: number, knots: number[], points: number[][], u: number): void {
  let k = degree;

  while (k + 1 < knots.length - degree - 1 && knots[k + 1]! <= u) k++;
  const next: number[][] = [];

  for (let i = 0; i <= points.length; i++) {
    if (i <= k - degree) next.push(points[i]!);
    else if (i > k) next.push(points[i - 1]!);
    else {
      const a = (u - knots[i]!) / (knots[i + degree]! - knots[i]!);
      next.push(points[i]!.map((c, d) => (1 - a) * points[i - 1]![d]! + a * c));
    }
  }

  knots.splice(k + 1, 0, u);
  points.splice(0, points.length, ...next);
}

/** A spline's knots and control points. */
export interface ClampedSpline {
  knots: number[];
  points: number[][];
}

/**
 * A B-spline clamped at the ends of what it draws, `knots[degree]` and `knots[count]`: each knot
 * inserted until it is there `degree + 1` times, and what lies outside cut off. The leading CAD app
 * holds a spline it reads with knots that are not clamped so.
 */
export function clamped(
  degree: number,
  knots: readonly number[],
  points: readonly (readonly number[])[],
): ClampedSpline {
  const u = [...knots];
  const p = points.map((q) => [...q]);
  const [a, b] = [knots[degree]!, knots[knots.length - 1 - degree]!];
  const times = (x: number): number => u.filter((v) => v === x).length;

  // A NaN end is never found among the knots, and would be inserted without end.
  if (!(Number.isFinite(a) && Number.isFinite(b) && a < b))
    throw new RangeError("a spline whose knots run over no span cannot be clamped");

  // Each insertion adds a knot, so the loops end within 2 * degree steps.
  while (times(a) < degree + 1) insertKnot(degree, u, p, a);

  while (times(b) < degree + 1) insertKnot(degree, u, p, b);
  const first = u.indexOf(a);
  const last = u.lastIndexOf(b);

  return { knots: u.slice(first, last + 1), points: p.slice(first, last - degree) };
}

/**
 * The fields of a spline. One through fit points holds its points, chord spacing and the
 * tangents a drafter gave, or 0, 0, 0; a closed one its first point again at the end, with the
 * tangent where it joins at both ends. One by control points holds its knots clamped, and a
 * weight for each point when it has weights.
 */
export function splineData(e: Spline, read: Read = dxfDouble): Rec {
  if (isFitSpline(e)) {
    const points = e.fitPoints.map((p) => [read(p[0]), read(p[1]), 0]);
    let [start, end] = [NO_TANGENT, NO_TANGENT];

    if (e.closed === true) {
      const join = fitSpline(
        points.map((p): Point => [p[0]!, p[1]!]),
        "chord",
        undefined,
        undefined,
        true,
      ).tangent;

      if (join === undefined) throw new TypeError("a closed spline fitted without its tangent");
      start = end = unit(join);
      points.push(points[0]!);
    } else {
      if (e.startTangent !== undefined) start = unit(e.startTangent);

      if (e.endTangent !== undefined) end = unit(e.endTangent);
    }

    return {
      scenario: 1,
      // 1: by fit points. 8: the knot parameter is used.
      splineFlags: 9,
      knotParameter: 0,
      degree: 3,
      fitTolerance: 1e-10,
      startTangent: start,
      endTangent: end,
      fitCount: points.length,
      fitPoints: points,
    };
  }

  const rational = e.weights !== undefined;
  const weights = e.weights?.map(read) ?? e.controlPoints.map(() => 1);

  // The core's DXF writes knots with 16 digits, and below a millionth with 20 decimals.
  const sixteen = (k: number) => {
    const kept = Number(k.toPrecision(16));

    return Math.abs(kept) < 1e-6 ? Number(kept.toFixed(20)) : kept;
  };

  let knots = e.knots.map(sixteen);
  let points = e.controlPoints.map((p, i) => [read(p[0]), read(p[1]), weights[i]!]);
  const ends = [knots[e.degree]!, knots[knots.length - 1 - e.degree]!];

  if (
    knots.slice(0, e.degree).some((u) => u !== ends[0]) ||
    knots.slice(-e.degree).some((u) => u !== ends[1])
  ) {
    // Clamped in homogeneous coordinates, then back.
    const homogeneous = points.map(([x, y, w]) => [x! * w!, y! * w!, w!]);
    const done = clamped(e.degree, knots, homogeneous);
    knots = done.knots;
    points = done.points.map(([x, y, w]) => (rational ? [x! / w!, y! / w!, w!] : [x!, y!, 1]));
  }

  return {
    scenario: 1,
    splineFlags: 0,
    knotParameter: 15,
    degree: e.degree,
    rational: rational ? 1 : 0,
    closed: e.closed === true ? 1 : 0,
    periodic: 0,
    knotTolerance: 1e-9,
    controlTolerance: 1e-10,
    knotCount: knots.length,
    controlCount: points.length,
    weighted: rational ? 1 : 0,
    knots,
    controls: points.map(([x, y, w]) =>
      rational ? { point: [x!, y!, 0], weight: w! } : { point: [x!, y!, 0] },
    ),
  };
}

/**
 * The box of what an ellipse or a spline draws: of its numbers as written where `written`, or as
 * the drawing has them.
 */
export function curveBox(e: Ellipse | Spline, written: boolean): [number, number, number, number] {
  const n = written ? dxfDouble : (v: number) => v;
  const xy = (p: Point): Point => [n(p[0]), n(p[1])];

  if (e.kind === "ellipse") {
    const whole = e.startParameter === undefined || e.endParameter === undefined;

    return ellipseBox(
      xy(e.center),
      xy(e.majorAxis),
      n(e.ratio),
      whole ? undefined : (e.startParameter! * Math.PI) / 180,
      whole ? undefined : (e.endParameter! * Math.PI) / 180,
    );
  }

  if (isFitSpline(e)) {
    const closed = e.closed === true;

    const fit = fitSpline(
      e.fitPoints.map((p) => xy([dxfDouble(p[0]), dxfDouble(p[1])])),
      "chord",
      closed ? undefined : e.startTangent,
      closed ? undefined : e.endTangent,
      closed,
    );

    return (
      splineBox(3, fit.knots, fit.controlPoints, undefined, boxTolerance(fit.controlPoints)) ??
      box(e.fitPoints)
    );
  }

  return (
    splineBox(
      e.degree,
      e.knots,
      e.controlPoints.map(xy),
      e.weights,
      boxTolerance(e.controlPoints),
    ) ?? box(e.controlPoints)
  );
}

/** The box of points. */
function box(points: readonly Point[]): [number, number, number, number] {
  const out: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];

  for (const [x, y] of points) {
    out[0] = Math.min(out[0], x);
    out[1] = Math.min(out[1], y);
    out[2] = Math.max(out[2], x);
    out[3] = Math.max(out[3], y);
  }

  return out;
}
