# Checks of intent

Use `checkIntent(drawing, intent)` to see whether a building footprint stays inside its property
line and clears the setbacks. It returns warnings. It leaves `lint` results and `toDXF` output
unchanged, and never throws on plain data.

Setbacks are the only intent check currently supported.

## Setbacks

```ts
import { checkIntent, createDrawing, type Intent } from "tsdraft";

const d = createDrawing({ units: "ft" });
d.layer("C-PROP", { color: 7 }, () => d.rect([0, 0], 100, 140, { id: "lot" }));
d.layer("C-BLDG", { color: 5 }, () => d.rect([25, 15], 50, 40, { id: "house" }));
const drawing = d.build();

const intent: Intent = {
  setbacks: [{ property: "lot", footprints: ["house"], distance: [25, 7.5, 20, 7.5] }],
};

checkIntent(drawing, intent);
// [{ rule: "footprint-in-setback", side: 0, required: 25, provided: 15, id: "house", … }]
```

**Expected result.** The house begins 15 ft from the front line. It needs 25 ft. The warning
identifies `house`, `side: 0` and a shortfall of 10 ft from the difference between `required` and
`provided`.

### Describe the lot

1. Give the property line and each footprint an ID. Draw each as a closed model-space polyline
   with `rect` or `polyline(points, true)`.
2. List the IDs in `property` and `footprints`. Matching ignores case. An ID repeated in one
   setback is checked once.
3. Supply `distance` in the same drawing units as the points. The `units` label does not convert
   it. Use one number for all sides or one per side in order.

### Match a distance to a side

Side 0 runs from the first point to the second. The last side closes the outline. Repeated
adjacent points and a repeated closing point make no extra side.

`rect` starts at the corner you give it and runs counterclockwise. Starting at the front left of
this lot, `[25, 7.5, 20, 7.5]` sets the front, right, rear and left setbacks in that order.

### Interpret the warnings

| Rule                     | Warns of                                                                |
| ------------------------ | ----------------------------------------------------------------------- |
| `footprint-in-setback`   | A footprint nearer a side of its property line than that side's setback |
| `footprint-off-property` | A footprint that is not wholly inside its property line                 |
| `intent-unchecked`       | Part of the intent that could not be checked, and why                   |

Both footprint warnings identify the footprint by model-space index (`entity`), `id`, `layer` and
`call`. `other` identifies the property line. For any setback warning, `item` points into the
intent, for example `setbacks[0]`.

| Rule                     | Details to inspect                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `footprint-in-setback`   | One warning per side. Compare `side`, `required` and unrounded `provided`. `bounds` encloses the two closest points, expanded on all sides by the setback.                               |
| `footprint-off-property` | `bounds` encloses the footprint. Correct the outline first. A footprint outside the lot gets no setback warnings.                                                                        |
| `intent-unchecked`       | Look for a missing field, an ID without a closed model-space polyline, a complex outline, negative or nonnumeric distances, the wrong side count or a work limit. Other checks continue. |

### What counts as inside

The entire outline has to stay inside, even on a layer that is off. It can touch or run along the
property line. A footprint that bridges a notch in an L-shaped lot fails even if all its vertices
are inside. It also fails if it encloses a corner of the lot.

Use simple outlines. Sides may meet only where one ends and the next begins. Crossings,
self-contact, returning to an earlier corner and holes make the outline uncheckable. Side
intersections are exact for the stored double-precision coordinates, so a very sharp corner still
counts.

### How clearance is measured

The check measures from the footprint outline to each finite property segment. Beyond the end of a
segment the nearest point is its corner. It uses the stored coordinates before the writers round
to six decimals and calculates relative to the first property corner to keep the numbers small.

**At the boundary.** A gap passes if it is at least the setback minus the tolerance. A point
within tolerance of the property line counts as being on it. That allows exact setbacks at any
angle and contact where the required distance is zero.

The tolerance is 2^-44 times the largest coordinate of the two outlines, capped at 0.0000005, half
a unit of the sixth decimal.

**Far from the origin.** Up to 100,000,000 drawing units, a shortfall larger than the tolerance
plus twice the spacing between representable numbers triggers a warning, even below the sixth
decimal. At that distance the spacing is 2^-26, about 0.000000015. Farther out, a shortfall just
beyond the tolerance may pass.

### Limits on a large site

Each call reads each distinct outline once and allows 4,000,000 steps. An outline over 200,000
points cannot fit. In practice a round property of about 60,000 points with one rectangular
footprint can use the whole budget. More corners or more footprints reduce that limit.

| Operation                                            | Steps                                               |
| ---------------------------------------------------- | --------------------------------------------------- |
| Read an intent list item                             | 1                                                   |
| Read, check, copy and index one outline point        | 20, keeping memory to a few tens of megabytes       |
| Consider a side or find a possible intersecting pair | 1 each                                              |
| Resolve a candidate pair exactly                     | 64                                                  |
| Check a footprint point against a property point     | 9 per pair                                          |
| Split a footprint side at the property outline       | Twice the property point count per additional piece |

A setback that exceeds the remaining budget gets one `intent-unchecked` warning. It names the
first unchecked part, counts the rest and identifies the largest cost. After 200 warnings the call
adds one final notice and stops.

## In the command

A drawing file that exports `intent` beside its drawing is checked on each build:

```ts
export default d.build();

export const intent: Intent = {
  setbacks: [{ property: "lot", footprints: ["house"], distance: [25, 7.5, 20, 7.5] }],
};
```

In `tsdraft render` and `tsdraft dev`, check `diagnostics` after the `inspectText` warnings. Each entry
includes the entity `kind`. These warnings contribute to `drawing.counts.warnings` and leave the
exit code unchanged.

In the preview, select a warning to locate the footprint. If the drawing imports an older library
without `checkIntent` or the call throws, a single `intent-unchecked` warning gives the reason or
error message.

The example sheet, [`examples/site-plan.ts`](../examples/site-plan.ts), exports the setbacks its
residence keeps out of, and has no such warning.
