# Checks of intent

Use `checkIntent(drawing, intent)` to check whether a building footprint stays inside its property
line and clears the setbacks. Setbacks are the only supported intent check.

The function returns warnings without changing `lint` results or `toDXF` output. It never throws on
plain data.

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

The warning identifies `house` and `side: 0`, the front line. Subtract `provided` (15 ft) from
`required` (25 ft) to see the 10 ft shortfall.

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

| Rule                     | What to check                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `footprint-in-setback`   | The footprint is too close to a side. Expect one warning per affected side. Compare `side`, `required` and unrounded `provided`. |
| `footprint-off-property` | Part of the footprint lies outside the lot. Correct the outline first. The check skips setbacks for this footprint.              |
| `intent-unchecked`       | The message explains which part the check skipped and why. Other checks continue.                                                |

Both footprint warnings give the footprint's model-space index (`entity`), `id`, `layer` and `call`.
Look in `other` for the property line and `item` for the intent path, such as `setbacks[0]`.

For a setback violation, `bounds` encloses the two closest points with the setback added on every
side. For an off-property warning, it encloses the footprint.

For `intent-unchecked`, look for these causes.

- A required field is missing or an ID doesn't identify a closed model-space polyline.
- An outline is too complex.
- A distance is negative or nonnumeric, or the number of distances doesn't match the side count.
- The check reached a [work limit](#limits-on-a-large-site).

### What counts as inside

The entire footprint outline must stay inside, even on a layer that's off. It may touch or run along
the property line.

Checking vertices alone can miss a violation. A footprint fails if it bridges a notch in an L-shaped
lot or encloses a lot corner, even with every vertex inside.

Use simple outlines. Sides may meet only where one ends and the next begins. Crossings,
self-contact, returning to an earlier corner and holes prevent the check.

Side intersections are exact for the stored double-precision coordinates, so even a very sharp
corner counts.

### How clearance is measured

The check measures from the footprint outline to each finite property segment. Beyond a segment's
end, the nearest point is its corner.

To keep numbers small, the check calculates relative to the first property corner. It uses stored
coordinates before the writers round to six decimals.

#### At the boundary

A gap passes if it measures at least the setback minus the tolerance. This allows exact setbacks at
any angle.

A point within tolerance of the property line counts as being on it. Contact passes when the
required distance is zero.

The tolerance is 2^-44 times the largest coordinate of the two outlines, capped at 0.0000005, half a
unit of the sixth decimal.

#### Far from the origin

Up to 100,000,000 drawing units, compare the shortfall with the tolerance plus twice the spacing
between representable numbers. A larger shortfall triggers a warning even below the sixth decimal.

At that distance, the spacing is 2^-26, about 0.000000015. Farther out, a shortfall just beyond the
tolerance may pass.

### Limits on a large site

Each call reads each distinct outline once and allows 4,000,000 steps. An outline with more than
200,000 points cannot fit.

A round property with about 60,000 points and one rectangular footprint can use the whole budget.
More corners or more footprints reduce that limit.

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

Export `intent` beside the drawing to run the check on each build.

```ts
export default d.build();

export const intent: Intent = {
  setbacks: [{ property: "lot", footprints: ["house"], distance: [25, 7.5, 20, 7.5] }],
};
```

In `tsdraft render` and `tsdraft dev`, check `diagnostics` after the `inspectText` warnings. Each
entry
includes the entity `kind`. These warnings contribute to `drawing.counts.warnings` and leave the
exit code unchanged.

In the preview, select a warning to locate the footprint. If the drawing imports an older library
without `checkIntent` or the call throws, a single `intent-unchecked` warning gives the reason or
error message.

In [`examples/site-plan.ts`](../examples/site-plan.ts), the residence clears all the exported
setbacks and produces no warning.
