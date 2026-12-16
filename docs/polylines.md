# Polylines

Use a polyline for connected sides that a drafter should select, move and edit together. Closing
it adds the side from the last point to the first. The R2018 file stores one `LWPOLYLINE`.

Choose [arcs](#arcs) for curved sides, [a radius](#round-the-corners) for rounded corners,
[a cloud](#revision-clouds) to mark a revision or [widths](#widths) for filled strokes. Arcs and
widths require R2018. The builder and `lint` reject them in R12.

## Arcs

Give `bulges` one value per side. An open polyline has one fewer side than points. A closed
polyline has as many sides as points.

| Bulge    | Side from the current point to the next                                 |
| -------- | ----------------------------------------------------------------------- |
| `0`      | Straight                                                                |
| `1`      | Counterclockwise semicircle                                             |
| Positive | Counterclockwise arc, bulging to the right as you travel along the side |
| Negative | Clockwise arc, bulging to the left                                      |

The bulge is the tangent of a quarter of the arc's turning angle.

```ts
// A straight side, then a half circle that bulges below its chord.
d.polyline(
  [
    [0, 0],
    [10, 0],
    [20, 0],
  ],
  false,
  { bulges: [0, 1] },
);
```

### Pass through a known point

Use `bulgeThrough(from, through, to)` when you know a third point on the arc. It returns the bulge
for the side from `from` to `to` through that point.

```ts
const bulge = bulgeThrough([0, 0], [5, 2], [10, 0]);
d.polyline(
  [
    [0, 0],
    [10, 0],
  ],
  false,
  { bulges: [bulge] },
);
```

### Round the corners

Set `radius` to replace each corner with the ends of a tangent arc. An open polyline keeps both
endpoints.

- For a polyline, use a positive radius.
- For `rect`, use a positive radius to round the corners or 0 to keep them square.
- If the arcs need more length than a side provides, reduce the radius.

```ts
// A bar's hook: a leg, the bend, and the tail, as one polyline as wide as the bar.
d.polyline(
  [
    [0, 0],
    [0, 12],
    [4, 12],
  ],
  false,
  { radius: 1.5, width: 0.625 },
);
d.rect([0, 0], 24, 12, { radius: 2 });
```

## Revision clouds

`cloud(outline, { arc })` outlines a change with one closed polyline. Supply the corners of a
rectangle or another closed outline with at least three points and nonzero area.

Choose `arc` in drawing units. In model space under a standard, use `view.paper(3 / 8)` for arcs
about 3/8 in long on paper.

```ts
d.cloud(
  [
    [40, -15],
    [85, -15],
    [85, 28],
    [40, 28],
  ],
  { arc: plan.paper(3 / 8) },
);
```

Each side gets its length divided by `arc`, rounded to at least one arc. Each arc turns 110° and
bulges out. It stays alongside its own stretch of the side so the cloud clears the enclosed
content at corners.

**If a cloud fails in a narrow notch**, shorten `arc`. No arc may reach the opposite wall. Arcs on
opposite walls can overlap as long as neither crosses the outline.

A cloud can contain at most 10,000 arcs.

## Widths

Use `width` for a uniform stroke in drawing units. To taper a side, use `widths` with a start and
end width pair for each side. Choose one option per polyline.

```ts
// A duct heavier than any pen.
d.polyline(
  [
    [0, 0],
    [30, 0],
    [30, 20],
  ],
  false,
  { width: 2 },
);
// An arrowhead: one side that widens from nothing at its tip.
d.polyline(
  [
    [0, 0],
    [0, -1],
  ],
  false,
  { widths: [[0, 0.3]] },
);
```

### Draw a ring or filled dot

`donut(center, outside, { inside })` draws a closed polyline of two wide semicircles. Both sizes
are diameters. Omit `inside` for a solid dot, such as a bar cut in section.

## How it plots

`toSVG`, `toPDF` and `tsdraft render` follow the leading CAD app's rules for each side.

- With zero width at both ends, the side uses its pen.
- With width at either end, the side fills to the specified width regardless of the pen.

Width varies along straight and curved sides. Inserts and viewports scale it with the drawing.

### Joins and dashes

Wide sides end square unless they form a join.

| Sides meeting | Join                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Two lines     | Miter to the intersection of the edges. Above 151.04° the tip would extend more than twice the width, so both ends stay square. |
| Line and arc  | Along the radius through the join unless the tangent of the turn exceeds 4                                                      |
| Two arcs      | Each ends square on its own radius                                                                                              |

Dashes are filled and square at both ends, with no joins. A wide arc fits the dash pattern along
the outside edge at the larger of its two widths.

`polylineBox(e)` is the box a polyline covers: its points, the arcs of its sides and its wide
sides with their joins. The extents and the view a file opens on take it.

## Checks

A `format` error means `bulges` or `widths` has the wrong shape. Supply a list of numbers for
bulges and a list of number pairs for widths.

For a `geometry` error, check these conditions.

- Count one entry per side, including the closing side when present.
- Use finite bulges and widths below the 1e100 limit.
- Keep widths nonnegative. The leading CAD app treats a negative constant width as 0 but can keep
  a negative per-side width without an `AUDIT` error.
- Choose either `width` or `widths` and use R2018 for arcs or widths.

`checkIntent` takes only outlines of straight sides, and leaves a property line or a footprint
with an arc unchecked, with an `intent-unchecked` warning.
