# Ellipses and splines

Use R2018 to keep each curve editable as one `ELLIPSE` or `SPLINE` in CAD. The builder and `lint`
reject these curves in R12.

Choose the call that matches your data.

| Starting data                                   | Call                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| Center, long axis and radius ratio              | [`ellipse`](#ellipses) for the whole ellipse or one arc                    |
| Survey shots along a bank, tree line or contour | [`spline`](#splines-through-fit-points) to pass through the points         |
| Control points from another program             | [`controlSpline`](#splines-by-their-control-points) to reproduce the curve |

## Ellipses

In `ellipse(center, majorAxis, ratio)`, `majorAxis` is the vector from the center to one end of
the long axis. It sets direction and major radius. Divide the minor radius by the major radius to
get `ratio`, greater than 0 and at most 1.

```ts
d.ellipse([10, 5], [4, 0], 0.5); // 8 across, 4 high
d.ellipse([10, 5], [0, 3], 0.6, { startParameter: 0, endParameter: 180 }); // the left half
```

### Draw only part of an ellipse

For a counterclockwise arc, pass both `startParameter` and `endParameter` in degrees. Omit both for
a full ellipse.

The builder normalizes parameters to at least 0° and less than 360°. For example, −90° becomes 270°.

**Check the angle.** On an ellipse with `ratio: 0.5`, parameter 45 gives a point about 26.6° from
the center. Parameter and angle agree at multiples of 90°.

At parameter `t` the position is `center + cos(t) * majorAxis + sin(t) * ratio * minor`. Here
`minor` is `majorAxis` turned 90° counterclockwise. To compute a position with `ellipsePoint`,
pass the parameter in **radians**.

## Splines through fit points

`spline(fitPoints)` draws the cubic CAD programs' `SPLINE` fits through the points, with its knots
spaced by the chords between them:

```ts
d.spline([
  [-34, 146],
  [-28, 124],
  [-35, 98],
  [-27, 72],
]);
d.spline(
  [
    [0, 0],
    [10, 4],
    [20, 2],
  ],
  { startTangent: [0, 1], endTangent: [1, 0] },
);
d.spline(
  [
    [0, 10],
    [5, 14],
    [10, 10],
    [5, 6],
  ],
  { closed: true },
);
```

| Goal                                      | Setting                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| Choose the departure or arrival direction | Set `startTangent` or `endTangent`. The curve infers any missing direction from the points. |
| Connect two points with a straight line   | Omit both tangents.                                                                         |
| Close the curve smoothly                  | Set `closed` and omit both tangents. The curve returns through the first point.             |

`fitSpline` computes the cubic's knots and control points for the writers, pictures and extents.
The file keeps those values alongside the fit points. A closed spline repeats the first point at
the end and uses its direction for both tangents.

## Splines by their control points

`controlSpline(controlPoints)` draws a B-spline of `degree`, 3 unless given, from 1 to 11:

```ts
d.controlSpline([
  [0, 0],
  [5, 8],
  [10, 0],
  [15, 8],
]);
// A quarter circle, as a rational quadratic.
d.controlSpline(
  [
    [0, 0],
    [0, 5],
    [5, 5],
  ],
  { degree: 2, weights: [1, Math.SQRT1_2, 1] },
);
d.controlSpline(
  [
    [0, 0],
    [5, 8],
    [10, 0],
    [15, 8],
  ],
  { closed: true },
);
```

### Choose knots and weights

- **`knots`** must be nondecreasing. Supply `controlPoints.length + degree + 1` values.
- **`weights`** make the spline rational, allowing exact circles and ellipses. Give each control
  point one positive weight.
- **`closed`** makes the join smooth and periodic. Without custom knots, the first `degree`
  control points repeat at the end and the knots are uniform.

For an open spline, omitting `knots` gives a uniform clamped sequence. It starts with `degree + 1`
zeros, counts up from 1, then repeats the final value for `degree + 1` entries. The curve hits the
first and last control points.

CAD files clamp the knots at the ends of the drawn interval. For an unclamped curve, including a
closed one, the writer uses the equivalent clamped curve. `clamped` returns that form.

## How it plots

| Curve                               | How `toSVG` and `toPDF` draw it                          |
| ----------------------------------- | -------------------------------------------------------- |
| Ellipse or elliptical arc           | Exact, even through a scaled, rotated or mirrored insert |
| Nonrational spline of degree 1 to 3 | Exact lines or cubic pieces                              |
| Rational or higher-degree spline    | 32 straight steps for each knot span                     |

Extents follow the curve itself. They are exact for an ellipse and within a ten-millionth of a
unit for a spline, always enclosing it.

### Dashes

The pattern runs along the entire curve. A curve shorter than one pattern is solid.

- **Open curve.** Fit complete patterns as for a line. Each end dash gets half of the first dash
  plus half the unused length.
- **Closed curve.** Stretch the nearest whole number of patterns evenly around it. Start with a
  dash at ellipse parameter 0 or the spline's start.

## Checks

For a `geometry` error from the builder or `lint`, check the values **after rounding for the
file**.

### Ellipse

- Keep the ratio above 0 and at most 1. The major axis must remain different from `[0, 0]`.
- Give both arc parameters or neither. They must be distinct and in the range from 0 up to 360.

### Fit points

- Use at least two points, or three when closed. Consecutive points must differ, including the
  last and first of a closed curve.
- Remove `[0, 0]` tangents. On a closed curve, remove all tangents.
- Keep computed control points below the 1e100 limit.

### Control points

- Use a whole degree from 1 through `SPLINE_DEGREE_MOST` (11) and at least `degree + 1` control
  points.
- Check the [count and order of knots](#choose-knots-and-weights). The drawn interval must retain
  positive length.
- Supply exactly one positive weight per control point when using weights.

### File and compiler limits

A 16-bit count limits a spline to `SPLINE_ITEMS` (32,767) knots. A fit spline needs six more knots
than fit points, or seven more when closed.

TypeScript also rejects invalid literals for ratios and degrees, fewer than two fit points,
adjacent identical points, zero tangents and tangents on closed splines. It checks for too few
control points, wrong counts of knots or weights and nonpositive weights.

## Reading

Use `readDXF` with `geometry`. See [Reading a DXF](reading.md) for the full result.

| Entity    | Returned fields                                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ellipse` | `center`, `majorAxis`, `ratio` and, for arcs, `startParameter` and `endParameter` in degrees                                        |
| `spline`  | `degree`, `knots`, `controlPoints`, `weights`, `closed` and `periodic` as stored, plus any `fitPoints`, tangents and `fitTolerance` |
