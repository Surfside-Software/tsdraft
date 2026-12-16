# Dimensions

Use a dimension to keep a measurement editable in CAD. When a drafter moves the defining points,
CAD can recalculate the label. Dimensions require R2018.

| What to measure                                                  | Method                                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Horizontal, vertical or projected distance                       | [`linearDimension`](#linear-and-aligned)                                                                |
| Direct distance between points                                   | [`alignedDimension`](#linear-and-aligned)                                                               |
| Circle or arc radius, diameter or a radius with a distant center | [`radiusDimension`, `diameterDimension` or `joggedRadiusDimension`](#radius-diameter-and-jogged-radius) |
| Angle between rays                                               | [`angularDimension`](#angular)                                                                          |
| Distance along a curve of constant radius                        | [`arcLengthDimension`](#arc-length)                                                                     |
| An X or Y distance from a datum                                  | [`ordinateDimension`](#ordinate)                                                                        |

## Dimension a rectangle

Draw a 52 × 30 ft rectangle. Label the width below it, the height on its right and the diagonal
parallel to the line between opposite corners.

```ts
const d = createDrawing({ units: "ft" });
d.layer("A-WALL", { color: 7 });
d.layer("A-ANNO-DIMS", { color: 1, lineweight: 0.18 });
d.textStyle({ name: "NOTES", font: "Arial" });

d.dimensionStyle({
  name: "PLAN-10",
  textStyle: "NOTES",
  textHeight: 3 / 32,
  arrowhead: "architectural-tick",
  arrowSize: 1 / 16,
  extensionOffset: 1 / 16,
  extensionBeyond: 1 / 8,
  textGap: 1 / 16,
  scale: fromPaper(1, "in", { ratio: 120, units: "ft" }),
  precision: 1,
  suffix: "'",
});

d.layer("A-WALL", {}, () => d.rect([0, 0], 52, 30, { id: "walls" }));
d.layer("A-ANNO-DIMS", {}, () => {
  d.linearDimension([0, 0], [52, 0], [0, -10], { style: "PLAN-10", id: "width" }); // 52.0'
  d.linearDimension([52, 0], [52, 30], [62, 0], { style: "PLAN-10", along: "y" }); // 30.0'
  d.alignedDimension([0, 0], [52, 30], 12, { style: "PLAN-10", text: "<> DIAG" }); // 60.0' DIAG
});
```

**Check the three labels.** Expect `52.0'`, `30.0'` and `60.0' DIAG`. Only the diagonal uses the
direct distance. The other two use projections.

## A dimension style

Call `d.dimensionStyle(definition)` once under a unique name before using that name on a
dimension. Use `scale` to **size the marks and text** and `measurementScale` to **convert the
number**.

### Names, text and marks

| Field             | What it sets                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `name`            | The style's name, held to the rules of a layer's name, and at most 255 characters.              |
| `textStyle`       | Text style for the label. Defaults to `"Standard"`.                                             |
| `textHeight`      | The height of the text. Greater than 0.                                                         |
| `arrowhead`       | `"closed-filled"`, the default, `"architectural-tick"` or `"oblique"`. `ARROWHEADS` lists them. |
| `arrowSize`       | The length of an arrowhead. 0 draws none.                                                       |
| `extensionOffset` | How far from its point an extension line starts.                                                |
| `extensionBeyond` | How far an extension line runs past the dimension line.                                         |
| `textGap`         | The gap between the dimension line and the text above it.                                       |
| `scale`           | What every size above is multiplied by. 1 unless given.                                         |

### Measurement and precision

| Field              | What it sets                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `units`            | `"decimal"`, the default, or `"architectural"`, which writes feet and inches: `4'-1 7/16"`.    |
| `precision`        | A whole number from 0 to 8: the decimals, or in feet and inches the least fraction, 1/2^n.     |
| `prefix`, `suffix` | Written before and after each measurement.                                                     |
| `suppressZeros`    | Decimal units: `"leading"` writes 0.5 as `.5`, `"trailing"` 52.50 as `52.5`, `"both"` both.    |
| `feetInchZeros`    | Feet and inches: which zeros are written. `"inches"` unless given: see below.                  |
| `measurementScale` | What a length is multiplied by before it is written: 12 writes feet as inches. 1 unless given. |
| `fraction`         | Feet and inches: `"inline"`, the default, as `4'-1 7/16"`, `"stacked"` or `"diagonal"`.        |
| `fractionScale`    | A stacked fraction's height as a share of the text's, from 0.25 to 1. 1 unless given.          |

### Placement and lineweights

| Field                 | What it sets                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `textPlacement`       | `"above"` the dimension line, the default, or `"centered"` in a break of it.             |
| `textFit`             | Keep tight text `"inside"` the extension lines (default), or let it move `"outside"`.    |
| `textMove`            | Extend the `"line"` (default), draw a `"leader"`, or move the text `"free"` of the line. |
| `dimensionLineweight` | The lineweight of the dimension line, its arrowheads and a leader, in millimetres.       |
| `extensionLineweight` | The lineweight of the extension lines, in millimetres.                                   |

### Sizes and the scale

Enter sizes as they should appear on paper. CAD stores those sizes and the scale separately and
multiplies them when drawing.

**Example at 1" = 10'.** A 1:120 viewport in a drawing in feet needs
`scale: fromPaper(1, "in", { ratio: 120, units: "ft" })`.

1. One paper inch corresponds to 10 model feet.
2. Multiply 3/32 by 10 to get a model text height of **0.9375 ft**.
3. At the specified viewport scale the printed height is **3/32 in**.

For two viewport ratios, define a style per scale. For a layout, omit the scale because the
dimension is already in paper units.

### How a dimension is drawn

Set `textPlacement` on a single dimension to override its style. For example,
`d.linearDimension([0, 0], [12, 0], [0, 2], { style: "PLAN", textPlacement: "centered" })` breaks
the line for just that measurement.

| Placement    | Position                                                       | `overrides.textVertical` on read |
| ------------ | -------------------------------------------------------------- | -------------------------------- |
| `"above"`    | Text box one gap above the line. Required for a jogged radius. | 1                                |
| `"centered"` | Box centered in the line with a gap on each side               | 0                                |

Without an override the style applies. The same limits hold either way. Read the label from the
bottom or right of the sheet. Its box runs from the tallest letter or stack to the lowest letter.

#### Lines and arrowheads

- **Closed filled arrow.** The tip sits on the extension line. Length is `arrowSize`, width one
  third of that. The dimension line spans the extension lines.
- **Ticks.** Architectural ticks are heavy strokes at 45°. Oblique ticks have the dimension line's
  weight. Both extend the line one arrow size beyond each extension line.
- **Weights.** `dimensionLineweight` applies to the line, arrowheads and leader.
  `extensionLineweight` applies to extensions. Both inherit the dimension layer's weight by
  default.
- **Label.** Center the measurement between extensions. `measurementScale` converts it to the
  chosen units. `fraction` controls whether architectural fractions stack.

### What a dimension needs room for

At 1" = 10' with the example sizes and **closed filled arrows**, `6.0'` fits and `3.8'` fails.
Ticks or zero-size arrows remove the minimum arrow clearance.

For `textFit: "inside"` or text moving out on a leader, `lint` rejects a closed-arrow span at or
below this limit.

```text
text above the line:     max(2 × arrowSize, text) + 2 × textGap
text centered in a break: text + 2 × arrowSize + 2 × textGap
text = widths × textHeight × widthFactor + lean
```

Scale each size by the style's `scale`. Use the wider of the lines above and below the dimension.
Count a stacked fraction by its longer part and a diagonal fraction by both parts plus the slash.

#### Calculate the allowance

`widths` adds these conservative widths across `FONTS`. The font's actual layout wins if wider, so
a narrow face cannot squeeze a diagonal stack's gap.

| Character                                                      | Width |
| -------------------------------------------------------------- | ----- |
| Digit other than 9, point, apostrophe, quotation mark or space | 1.1   |
| `9`                                                            | 1.104 |
| Hyphen or slash                                                | 1.239 |
| Other character                                                | 2     |

Use the text style's `widthFactor`. For slanted text, `lean` equals
`textHeight × |tan(obliqueAngle)|`.

**Ticks turn outward** when the label above exceeds the line length minus two gaps. For centered
text the limit is the text plus two arrow sizes. The dimension line then breaks at each tick.

### A text that does not fit

Set `textFit: "outside"` on a linear or aligned dimension's style to let the measurement move when
the text and two gaps do not fit between the extension lines. Long dimensions keep their text
between the ends. Choose how a tight one moves with `textMove`.

- `"line"` extends the line past the **second** point, even when the dimension runs right to left.
  Text above the line has a stroke under it. Centered text follows the stroke.
- `"leader"` moves the text away from the measured points and draws a leader from the middle of
  the line if its elbow clears the marks and extension lines. Text above the line stands a gap
  above the landing. Centered text follows a landing two gaps long.
- `"free"` lifts the text away from the measured points over the middle of the line, without a
  leader.

`textFit: "leader"` is shorthand for `textFit: "outside", textMove: "leader"`. An explicit
`textMove` takes precedence. With the default `textFit: "inside"`, setting `textMove` alone leaves
automatic text inside.

With a small gap the text can move out without a leader. At zero gap, `lint` warns if the elbow
has exactly the clearance a leader needs. Rounding can change whether a CAD program draws the
leader. Give the style a positive `textGap`, or give this dimension a `textAt` point and use
`textMove: "free"`.

#### When marks turn outward

For outside fit with `"line"` or `"free"`, closed arrows can turn outward. If centered text and
arrows each fit separately, the wider stays inside. With text outside, ticks turn out only on a
line shorter than two gaps at six decimals.

`lint` rejects words below text that moves out, arrowheads at least twice the text height in an
outside-fit style, and a leader with centered text and closed filled arrows.

### Placing the text yourself

Give a linear or aligned dimension `textAt` to put its measurement at a point you choose. For
example, on a crowded plan, pass `{ style: "DIMS", textAt: [3, 2], textMove: "free" }` to put the
middle of the measurement at `[3, 2]`. The two points it measures stay put.

A dimension's own `textMove` overrides its style for this dimension alone, even when you omit
`textAt`. With a point, the movement decides what follows it.

- `"free"` keeps the dimension line in place and centers the text at the point. The line can break
  around text that lies on it.
- `"leader"` also keeps the line in place. Put the point well clear of the line for a leader from
  its middle. The point marks the near end of the text at the landing. Closer to the line the
  leader can disappear.
- `"line"` moves the dimension line through the point. Past either end, the text leaves room for
  the mark and a gap. An above-line style still puts the text above the line.

Omit `textAt` to let the style fit the text. A placed linear or aligned measurement cannot also
have `textBelow`. An [ordinate](#ordinate) can have both.

## The kinds

### Linear and aligned

| Method                                          | What it measures                                                                                 | Where to put the line                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `d.linearDimension(from, to, line, options)`    | Projection along X by default. Set `options.along` to `"y"` or a counterclockwise angle from +X. | Through `line`, with an extension from each point                                                                           |
| `d.alignedDimension(from, to, offset, options)` | Direct distance                                                                                  | Parallel to the two points. Positive `offset` lies to the left looking from `from` toward `to`. Negative lies to the right. |

Give angles from −360° to 360°. Equivalent directions normalize to one turn, so −90° and 270° give
the same result.

Both methods require a named `style`. These options control the label.

- `text`, a text to draw in place of the measurement. `<>` in it stands for the measurement as the
  style writes it, so `"<> TYP"` adds to it and `"VARIES"` replaces it. Only the first `<>` is the
  measurement. Never write feet and inches here: a style's `units: "architectural"` writes them,
  and a written length stays as it is when a drafter stretches the dimension.
- `textAt` and `textMove` for [placing the text](#placing-the-text-yourself).
- `textBelow`, words under the dimension line, opposite the text:
  `{ textBelow: "WINDOW HEAD HT." }` writes the measurement over the line and the words under it.
  The first `<>` of `text` and `textBelow` together is the measurement. With words below, a
  centered text stands a gap above the line too, and the line breaks for the wider of the two.
- `id`, as any entity takes one: see [Ids](format.md#ids).

Dimensions use the current layer's color and lineweight. You can override [`color`](colors.md).
Individual linetypes and lineweights are unavailable. Place dimensions in model space or on a
[layout](layouts.md). Blocks cannot contain them.

### Radius, diameter and jogged radius

| Method                                                        | Result                                                                                                                                                                     |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `d.radiusDimension(center, point, options)`                   | Distance from center to point. `"<> TYP."` includes the R, as in `R2.50 TYP.`. The line always reaches the center.                                                         |
| `d.diameterDimension(center, point, options)`                 | Twice the radius, as in `∅5.00`. Arrows at both ends of a line through the center. Text at the `point` end.                                                                |
| `d.joggedRadiusDimension(center, point, start, jog, options)` | Radius when the real center is too far away to show. Draw from `start` through a bend centered on `jog`. Text sits inside on the last segment with the arrow pointing out. |

#### Place a radial label

Normally a radius or diameter label sits beyond the circle with the arrow pointing inward. Set
`options.textFromCenter` to place its middle along the line. A negative value takes it past the
center. Inside the circle, the arrow points out and the line runs from beyond the text to the
circle.

CAD reserves two arrow sizes plus a gap from the circle. The following settings affect only radial
dimensions.

- `radialText: "aligned"` follows the line by default. `radialText: "horizontal"` uses a short level landing
  outside the circle or breaks a jogged line around the label.
- `jogAngle` takes 5°–90° and defaults to 45°.

**If refused**, remove any `prefix` that could replace the R or diameter sign. Use a positive
radius, aligned above-line text for a placed label and above-line text for a jogged radius.

### Angular

Use `d.angularDimension(vertex, from, to, at, options)` for the angle between two rays. **`at`
selects the angle** and sets the arc radius. Swapping `from` and `to` makes no difference.

```ts
d.angularDimension([0, 0], [10, 0], [0, 10], [6, 6], { style: "DIMS" }); // 90°
d.angularDimension([0, 0], [10, 0], [0, 10], [-6, -6], { style: "DIMS" }); // 270°
```

With the same two rays, `[6, 6]` picks 90° and `[-6, -6]` picks the remaining 270°.

#### Read the arc

- Extension lines start at the style's offset and end the set distance past the arc. They point
  inward when the arc lies nearer the vertex than the defining point.
- The arc spans ticks or arrowheads whose chords equal the arrow size. The upright label follows
  the midpoint, above a gap or centered in a break. Words below form a second line, for example
  `90°` over `MIN.`.
- When centered text and gaps crowd the marks, the marks turn out with tails one arrow size long.
  The arc runs whole beneath the label. Closed arrows also turn out for `"leader"` fit. Above-line
  text and marks stay put on short arcs.

#### Set angle units and precision

- `angleUnits`: `"degrees"`, the default, as `45.5°`; `"degrees-minutes-seconds"`, as `45°30'`;
  `"grads"`, as `50.56g`; or `"radians"`, as `0.79r`.
- `anglePrecision` takes 0–8 decimals, default 0. For degrees, minutes and seconds, the value
  selects the parts to include. Zeros stay visible.

| `anglePrecision` | Display for 123.456705888° |
| ---------------- | -------------------------- |
| 0                | `123°`                     |
| 1–2              | `123°27'`                  |
| 3–4              | `123°27'24"`               |
| 5                | `123°27'24.1"`             |
| 8                | `123°27'24.1412"`          |

For decimal angles, `suppressAngleZeros` works like `suppressZeros`. Starting with 0.50°,
`"leading"` gives `.50°`, `"trailing"` gives `0.5°` and `"both"` gives `.5°`.

Rounding is half up with carry. At precision 5, 45.99999° becomes `46°0'0.0"`. Prefix and suffix
apply. `measurementScale` has no effect.

#### Fix a rejected angle

1. Move points away from the vertex. Keep the rays distinct. Choose an arc point off both lines
   and an arc that misses both defining points so rounding cannot reverse a choice.
2. Leave space on either side of centered text. Outside fit still needs room for the text on the
   arc. Shorten closed arrows that span the diameter.
3. Avoid nearly complete turns whose endpoints coincide at six decimals. Remove words below
   centered text.

### Arc length

Use `d.arcLengthDimension(center, radius, startAngle, endAngle, at, options)` for a
counterclockwise arc in degrees, like `d.arc`. The dimension arc goes through `at`. Its label uses
the style's length units.

```ts
d.arc([0, 0], 10, 30, 120);
d.arcLengthDimension([0, 0], 10, 30, 120, [0, 13], { style: "DIMS" }); // ⌒15.71
```

A quarter circle of radius 10 measures `5π`, which rounds to **15.71**. The extension lines depend
on the sweep.

| Sweep       | Extensions               | Placement                                                                      |
| ----------- | ------------------------ | ------------------------------------------------------------------------------ |
| 90° or more | Along radii              | Through `at` about the same center                                             |
| Below 90°   | Parallel to the bisector | Put `at` outside the measured arc. Inside, CAD may stop short of an extension. |

Use the angular rules for marks and breaks, with text on the bisector. `arcSymbol` defaults to
`"before"` (a semicircle one text height tall). Choose `"above"` or `"none"` to change it. For
centered text, allow the leading symbol's width on both sides. The break extends past the symbol.

**If refused**, check for a positive radius and nonzero sweep, `at` away from the center and
measured arc, room on both sides of centered text and the length digit limit. Remove the arc
symbol to use words below.

### Ordinate

Use `d.ordinateDimension(feature, leaderEnd, options)` to label the unsigned distance along
`options.axis` (`"x"` or `"y"`). Measure from `options.origin` or `[0, 0]` by default. Either side
gives the same distance. A feature at the origin reads 0.

```ts
const datum = { style: "DIMS", origin: [4, 16] } as const;
d.ordinateDimension([7, 13], [7, 17.5], { ...datum, axis: "x" }); // 3.00
d.ordinateDimension([7, 7.5], [2.5, 8.25], { ...datum, axis: "y" }); // 8.50
```

The X value is `7 − 4 = 3`. The Y value is `|7.5 − 16| = 8.5`. Each leader runs perpendicular to
its measurement axis.

#### Move the label

Set `textAt` when drawing or editing. For example,
`{ ...datum, axis: "x", textAt: [6.5, 19], textMove: "free" }` moves the label clear while the
leader stops at `leaderEnd`.

- `"line"` and `"leader"` carry the leader with the label, even across the feature. The new end is
  saved in the file.
- With `textBelow`, `textAt` falls between the two lines.
- An ordinary label sits a gap beyond the end and a gap above the line, with any second line
  below. A centered label sits on the line and the leader stops at its end.

#### Read a jog

The leader uses `extensionLineweight` without an arrowhead. It starts one extension offset from
the feature. Unless centered or moved free, it continues under the label.

An offset end creates a jog. Start the jog two arrow sizes along or four sizes short of the end,
whichever is farther along. Finish two sizes from the end. An end level with the feature sends the
line back, down or left.

#### When a small jog disappears

CAD draws a single straight segment if the sideways offset is at most `1e-10` times the magnitude
of the feature's X or Y coordinate for that axis. Use the stored coordinate before subtracting
`origin`.

Near the threshold, the difference between the two numbers read by CAD matters. Rounding the
decimals can put apparently equal cases on opposite sides.

| Feature coordinate | Offset            | Result   |
| ------------------ | ----------------- | -------- |
| 100,000            | 0.000001          | Straight |
| 100,000            | 0.00001           | Jog      |
| 70,000             | 0.000007          | Jog      |
| 1,000,000          | 0.00001 or 0.0001 | Straight |
| 30,000             | 0.000003          | Straight |

CAD can also read 1,000,000,000,000 and 1,000,000,000,000.0001 as one value. If the end is that
close along the leader it runs back. If it is also that close across it, no leader remains.
tsdraft uses those same coordinates.

**Check the axis.** `lint` rejects an invalid axis, a leader ending on its feature or too many
digits. A leader that runs farther across than along warns that you may have chosen the other
axis.

## How a measurement is written

Start with the points as stored at six decimals. Multiply the length by `measurementScale` and
round half up to `precision`. Apply `suppressZeros` and add the `prefix` and `suffix`.

| Measured   | At one decimal |
| ---------- | -------------- |
| 2.25       | `2.3`          |
| 52.15      | `52.2`         |
| 1234567.15 | `1234567.2`    |
| 5000000.05 | `5000000.1`    |

### Why a half can round up

Binary arithmetic can put a number just below halfway. Below 1, tsdraft accepts a difference of a
ten-billionth of the value. From 1 up, it allows one ten-billionth plus 1.5 units in the 16th
significant digit. CAD arithmetic can still differ by a few last-place units near the threshold.

### Feet and inches

Set `units: "architectural"` and convert the length to inches. For an inch drawing, keep
`measurementScale: 1`. For feet, set it to 12.

Round half up to `1 / 2^precision` inches and reduce the fraction. At precision 4, 49.4375 inches
reads `4'-1 7/16"`. At precision 0 it reads `4'-1"`.

Use `fraction: "stacked"` for a horizontal bar or `"diagonal"` for a slash immediately after the
inches. `fractionScale` sets the fraction's height relative to the label. Placement follows ink
bounds, so 7 over 16 sits slightly lower than 1 over 16.

Choose which zeros to keep with `feetInchZeros`.

| `feetInchZeros`      | 48      | 6       | 0.5         |
| -------------------- | ------- | ------- | ----------- |
| `"inches"` (default) | `4'-0"` | `6"`    | `1/2"`      |
| `"feet"`             | `4'`    | `0'-6"` | `0'-0 1/2"` |
| `"both"`             | `4'-0"` | `0'-6"` | `0'-0 1/2"` |
| `"neither"`          | `4'`    | `6"`    | `1/2"`      |

A fraction keeps the zero before it when feet are present. For example, 48.5 inches reads
`4'-0 1/2"`. Use `"<> CLR."` for a label such as `3'-6" CLR.` that updates when a drafter moves a
defining point.

### Inspect a calculated label

1. Get the style with `findDimensionStyle(drawing, name)`.
2. Call `dimensionPicture(dimension, style)`. Compare `measurement` in drawing units with the
   formatted `label.value`.
3. Inspect the label position and rotation, extension lines, dimension line, arrowheads and the
   entities used to draw them.

The file, preview and command share the stored picture string. CAD recalculates it after the
points move.

## The preview

`toSVG` includes dimensions in model space, viewports and sheets. Extents include the labels. Use
the following fields to locate the parts.

| SVG element       | What to inspect                                                                     |
| ----------------- | ----------------------------------------------------------------------------------- |
| Dimension `<g>`   | `data-layer`, `data-entity`, `data-id` and the displayed string in `data-dimension` |
| Child `data-part` | `extension-line`, `dimension-line`, `leader`, `arrowhead` or `text`                 |
| Text              | [Paragraph groups](paragraphs.md) including stacks                                  |

`inspectText` checks each line of the label for collisions. The `tsdraft` command lists the ID,
measured number and displayed string in [the JSON](command.md#the-json).

## A dimension that measures blank paper

A wall dimension can look convincing even when a typo puts its endpoint in empty space. Run
`inspectDimensions(drawing)` to find each miss.

| Warning                  | Next step                                                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dimension-off-geometry` | Look up the missed field in `point` (such as `"from"` or `"to"`) and coordinates in `at`. Zoom to `bounds`. Use the exact coordinates that drew the corner instead of repeating the calculation. |
| `dimension-not-judged`   | Read the reason. Check for a missing xref, unlocated file object or a partial read too close to an edge.                                                                                         |
| `dimension-check-capped` | The check stopped early. The affected space and later spaces remain unverified.                                                                                                                  |

These checks are separate from `lint`. The command lists the warnings after those from
`inspectText`. Both inspectors take `drawNoPlot` and `xrefs`.

### Which points must land

| Dimension                  | Points checked       |
| -------------------------- | -------------------- |
| Linear, aligned or angular | `from` and `to`      |
| Radius or diameter         | `center` and `point` |
| Jogged radius              | `point`              |
| Arc length                 | Both arc endpoints   |
| Ordinate                   | `feature`            |

**Default tolerance.** A point may land within half the label height of a line, polyline, arc,
circle, ellipse, spline, hatch or wipeout edge, point, circle or arc center, or insert base point.

**Visibility.** The check normally skips dimensions on off, frozen or nonplotting layers. A
nonplotting construction line can still be measured. Only off or frozen layers hide the measured
geometry.

**Inserts and sheets.** Count block geometry at its inserted position and model geometry shown
through sheet viewports. Points inside an image or underlay clip get no miss warning.

### Extension gaps and rounded corners

Linear, aligned and ordinate points can stop short along the extension line away from the
dimension line. Allow two text heights, or the opposite endpoint's gap plus two, up to 200
heights.

- Look for an endpoint, corner, midpoint, center of an opening across the extension or a side
  running along it.
- A side between the defining point and dimension line also counts with the same gap allowance.
- For a round under half a turn, the sharp corner where its end tangents meet still counts.

### Inspect an existing file

Read with `geometry` and pass `handles` to `inspectReadDimensions(read, options)`. Warnings
identify the dimension by `handle`. The picture block's plotted text height sets tolerance. A ray,
construction line, insert array or multiline can be a target.

The command skips a file's own dimensions because templates can hold unattached sample dimensions.
An edit render checks dimensions added or moved by the edit.

#### When a space cannot be checked

- Supply referenced drawings and the page sizes of underlays. A missing reference can leave a
  space unjudged.
- A proxy with no known position can hide a possible target, even in a placed block. Sheets depend
  on a checkable model space.
- In a partial read, include enough geometry to test the entire possible extension gap, up to 200
  text heights.

## What lint reports

The builder and `lint` check the same constraints. Use the rule name to decide where to look.

### Name and style errors

The `DIMSTYLE` command enforces the 255-character limit. The leading CAD app can discard a
drawing with a forbidden character in a style name. It keeps the first case variant and can
report other duplicate spellings in `AUDIT`.

| Rule                        | What to check                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `dimension-style`           | Use a valid layer-style name of at most 255 characters, reserve `Standard` for CAD and name an existing text style. |
| `duplicate-dimension-style` | Choose a unique name under CAD comparison. Case changes and variants such as `strasse` and `straße` can collide.    |
| `undefined-dimension-style` | Define the style before use. A missing style can cause CAD to discard the drawing.                                  |
| `dimension`                 | Check points, label, direction and available space.                                                                 |

### Size and unit errors

- Use positive `textHeight`, `scale` and `measurementScale`. A zero scale can ask CAD to infer one
  from a viewport. A negative measurement scale can apply only on a layout.
- Keep arrow size, extension lengths and gap nonnegative. CAD can draw a box around the text for a
  negative gap.
- Choose integer precision 0–8. Pair `"decimal"` with `suppressZeros` and `"architectural"` with
  `feetInchZeros`. Reserve stacking for architectural units and `fractionScale` (0.25–1) for a
  stacked fraction.
- Select from `DIMENSION_FRACTIONS`, `DIMENSION_TEXT_PLACEMENTS`, `DIMENSION_TEXT_FITS`,
  `DIMENSION_TEXT_MOVES`, `LINEWEIGHTS` and `ARROWHEADS`.

### Label and geometry errors

- Keep prefix, suffix and text on one line without `\`, `{` or `}`. Remove `<>` from a prefix.
  Avoid blank text and `[]` alongside `<>`, which repeats the number in alternate units. A `%%`
  control sequence warns.
- Recheck at six decimals. A nonzero span must survive rounding. Keep scaled text and nonzero
  arrow sizes above zero. Keep every scaled size and picture coordinate under 1e100.
- Use linear angles from −360° to 360°. Allow room for inside arrows and centered text plus two
  gaps unless the text can move. See [A text that does not fit](#a-text-that-does-not-fit).
- Use R2018 and keep dimensions out of blocks, where CAD can hide them. Reserve `_ArchTick` and
  `_Oblique` in every case for tick geometry.

#### After rounding, count the digits

Stay under 100,000,000 and at most 15 digits **after** rounding. At precision 8,
9,999,999.9999999982 becomes `10000000.00000000`, which has 16 digits. CAD may drop decimals at
larger magnitudes or calculate the final digit differently. For example, 99,999,999.5 can appear
as `99999999.50000002`.

## Handles

| Find a handle for                     | Helper                                           | What keeps it stable                              |
| ------------------------------------- | ------------------------------------------------ | ------------------------------------------------- |
| Style                                 | `dimensionStyleHandle(name)`                     | Style name with ASCII capitals lowercased         |
| Dimension with an ID                  | `idHandle(id)`                                   | Entity `id`                                       |
| Architectural tick record and stroke  | `arrowheadHandles("architectural-tick")`         | Block name                                        |
| Picture block, lines, arrows and text | `dimensionPictureHandles({ id, layout, index })` | ID if present. Otherwise layout and entity index. |

Use an ID if surrounding edits might reorder entities. Handle collisions from different names or
IDs are rejected. The helper results are stable across tsdraft versions.

## What a file holds

Every R2018 drawing includes the `Standard` dimension style linked to the `Standard` text style.
Without the text style, a dimension added in CAD can appear without a label. A drawing with no
custom style needs no other dimension records.

For a dimension, the file stores its points, style, text, measured result and a block containing
its picture. tsdraft writes the styles to the dimension style table and includes the tick blocks
when needed.

### Why the picture travels with the file

The picture contains extension lines, one or more dimension line segments, any leader, filled
triangles or `_ArchTick` or `_Oblique` inserts, and paragraph text on the dimension layer in its
color. A label with words below uses a single value such as `<>\XWINDOW HEAD HT.`.

- **Open or attach.** CAD displays the stored picture, including when the file is an xref or block
  insert. Readers that only draw the picture block see it too.
- **Change points or style.** CAD rebuilds the picture.
- **Without a picture.** CAD may defer drawing until the first view or plot of a layout. Inserted
  drawings, xrefs and readers that rely entirely on blocks can show no dimension.

## What is not drawn yet

| Kind       | Unsupported behavior                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Ordinate   | Rotated coordinate system                                                                       |
| Arc length | Partial arc, leader or inside placement on a sweep under 90°                                    |
| Angular    | Definition by two lines, horizontal text or manually positioned text                            |
| Radial     | Center marks or level text placed along the line                                                |
| Formatting | Tolerances, alternate units and formats beyond decimal or feet and inches                       |
| Fit        | Moving arrows first and other fit modes. Words below a manually placed linear or aligned label. |

**Association.** The code supplies defining points. A dimension updates when those points change
in CAD. It does not follow a separate entity that moves.
