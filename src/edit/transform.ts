// A move, a turn and a scale as the writers and `editedRead` apply them: each point scaled about
// `about`, then turned about it, then moved by `by`, in three steps and in that order, so a value
// comes out as a scale, a rotation and a move made one after another make it. A mirror reflects
// each point across its line, then moves it by `by`.
import type { Point } from "../drawing.ts";
import type { Transform } from "./model.ts";

/**
 * Where a single-line text's ink lies, from its first point along its baseline and up from it, for
 * the text as it is, before it is drawn backward or upside down. Each `exact` is false where the
 * widths of its font do not give that ink as the leading CAD app finds it.
 */
export interface Ink {
  readonly along: readonly [from: number, to: number];
  readonly up: readonly [from: number, to: number];
  readonly exactAlong: boolean;
  readonly exactUp: boolean;
  /**
   * Where the text starts to draw, in the world's coordinates, as the read gives it: the file's
   * first point, or where the widths put the start of a justified text whose file stores its
   * alignment point there.
   */
  readonly start: Point;
}

/** What a mirror needs beyond its reflection. */
export interface Mirror {
  /** The two points of its line. */
  readonly line: readonly [Point, Point];
  /** The ink of the single-line text or attribute of a handle the edit's read holds. */
  readonly ink: (handle: string | undefined) => Ink | undefined;
}

/** A transform made ready to apply, in the world's coordinates. */
export interface Applied {
  /** True when it moves nothing, turns nothing and scales nothing. */
  readonly identity: boolean;
  /** True when it only moves. */
  readonly moveOnly: boolean;
  readonly scale: number;
  /** Degrees counterclockwise, less whole turns. */
  readonly rotate: number;
  /** The turn's cosine and sine, exact for a quarter turn. */
  readonly cos: number;
  readonly sin: number;
  readonly about: Point;
  readonly by: Point;
  point(p: Point): Point;
  /** A direction or a vector: turned and scaled, not moved. */
  vector(v: Point): Point;
  /** A direction of length one: turned only. */
  direction(v: Point): Point;
  /** An angle in degrees, turned. */
  degrees(a: number): number;
  /** An angle in radians, turned. */
  radians(a: number): number;
  /** A size: scaled. */
  size(s: number): number;
  /**
   * Set for a mirror, whose line runs through `about` at half of `rotate`: `cos` and `sin` are then
   * those of twice the line's angle, and `point`, `vector`, `direction`, `degrees` and `radians`
   * reflect. A kind the mirror does not know is refused, never moved by the turn.
   */
  readonly mirror?: Mirror;
}

/** The cosine and sine of a turn in degrees, exact at each quarter turn. */
export function turn(degrees: number): [cos: number, sin: number] {
  const quarter = degrees / 90;

  if (Number.isInteger(quarter)) {
    switch (((quarter % 4) + 4) % 4) {
      case 0:
        return [1, 0];
      case 1:
        return [0, 1];
      case 2:
        return [-1, 0];
      default:
        return [0, -1];
    }
  }

  const r = (degrees * Math.PI) / 180;

  return [Math.cos(r), Math.sin(r)];
}

/** The transform ready to apply. A mirror finds the ink of each text it places by `ink`. */
export function applied(t: Transform, ink: Mirror["ink"] = () => undefined): Applied {
  if (t.mirror !== undefined) return reflection(t.by ?? [0, 0], { line: t.mirror, ink });
  const scale = t.scale ?? 1;
  // The turn less whole turns, which `%` gives exactly, so a point and an angle turn alike.
  const rotate = (t.rotate ?? 0) % 360;
  const about: Point = t.about ?? [0, 0];
  const by: Point = t.by ?? [0, 0];
  const [cos, sin] = turn(rotate);
  const scales = scale !== 1;
  const turns = rotate !== 0;
  const moves = by[0] !== 0 || by[1] !== 0;
  const radians = (rotate * Math.PI) / 180;

  const point = (p: Point): Point => {
    let x = p[0];
    let y = p[1];

    if (scales) {
      x = about[0] + (x - about[0]) * scale;
      y = about[1] + (y - about[1]) * scale;
    }

    if (turns) {
      const dx = x - about[0];
      const dy = y - about[1];
      x = about[0] + (dx * cos - dy * sin);
      y = about[1] + (dx * sin + dy * cos);
    }

    if (moves) {
      x += by[0];
      y += by[1];
    }

    return [x, y];
  };

  const direction = (v: Point): Point =>
    turns ? [v[0] * cos - v[1] * sin, v[0] * sin + v[1] * cos] : [v[0], v[1]];

  return {
    identity: !scales && !turns && !moves,
    moveOnly: !scales && !turns,
    scale,
    rotate,
    cos,
    sin,
    about,
    by,
    point,
    vector: (v) => {
      const d = direction(v);

      return scales ? [d[0] * scale, d[1] * scale] : d;
    },
    direction,
    degrees: (a) => (turns ? a + rotate : a),
    radians: (a) => (turns ? a + radians : a),
    size: (s) => (scales ? s * scale : s),
  };
}

/**
 * The reflection across the line through `a` and `b`, then a move by `by`: twice the line's angle
 * from the cosine and sine of the line's own, so a line along an axis or at a half of a quarter
 * reflects to the last digit.
 */
function reflection(by: Point, mirror: Mirror): Applied {
  const [a, b] = mirror.line;
  // Divided by the larger part, so two points very close still give a unit direction.
  const most = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  const dx = (b[0] - a[0]) / most;
  const dy = (b[1] - a[1]) / most;
  const length = dx * dx + dy * dy;
  const cos = dx === 0 ? -1 : dy === 0 ? 1 : (dx * dx - dy * dy) / length;
  const sin = dx === 0 || dy === 0 ? 0 : (2 * dx * dy) / length;
  const exact = sin === 0 ? (cos > 0 ? 0 : 180) : cos === 0 ? (sin > 0 ? 90 : 270) : undefined;
  const rotate = exact ?? degreesOf(Math.atan2(sin, cos));
  const radians = (rotate * Math.PI) / 180;
  const moves = by[0] !== 0 || by[1] !== 0;

  const direction = (v: Point): Point => [v[0] * cos + v[1] * sin, v[0] * sin - v[1] * cos];

  return {
    identity: false,
    moveOnly: false,
    scale: 1,
    rotate,
    cos,
    sin,
    about: a,
    by,
    point: (p) => {
      const [x, y] = direction([p[0] - a[0], p[1] - a[1]]);

      return moves ? [a[0] + x + by[0], a[1] + y + by[1]] : [a[0] + x, a[1] + y];
    },
    vector: direction,
    direction,
    degrees: (d) => rotate - d,
    radians: (r) => radians - r,
    size: (s) => s,
    mirror,
  };
}

/** Radians as degrees from 0 up to 360. */
function degreesOf(r: number): number {
  const d = (r * 180) / Math.PI;

  return d < 0 ? d + 360 : d;
}

/**
 * The transform in the coordinates of an entity seen from below, whose X runs the world's -X: a
 * mirror's line and its move seen so, any other transform as `inFrame` in the DWG writer takes it.
 */
export function seenFromBelow(t: Applied): Applied {
  if (t.mirror !== undefined) {
    const [a, b] = t.mirror.line;

    return reflection([-t.by[0], t.by[1]], {
      ...t.mirror,
      line: [
        [-a[0], a[1]],
        [-b[0], b[1]],
      ],
    });
  }

  return applied({
    by: [-t.by[0], t.by[1]],
    about: [-t.about[0], t.about[1]],
    rotate: -t.rotate,
    scale: t.scale,
  });
}

/**
 * What a scale does to the knots of a spline by fit points, which the readers fit again from its
 * points: knots spaced by chord scale with it, by the square root of the chord with its root.
 */
export function knotScale(spacing: string | undefined, scale: number): number {
  switch (spacing) {
    case "chord":
      return scale;
    case "square-root":
      return Math.sqrt(scale);
    default:
      return 1;
  }
}
