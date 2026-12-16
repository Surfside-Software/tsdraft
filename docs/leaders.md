# Leaders

Use `d.leader` to point a note at one or more features. The arrow tips go in `to`. The shafts meet
at `at`, where a short horizontal line called the landing leads to the note.

The first note below points to one wall. The second shares a note between two arrows. Each stays
editable as one CAD multileader. Use R2018.

```ts
const d = createDrawing({ units: "ft" });
d.layer("A-WALL", { color: 7 });
d.layer("A-ANNO-NOTE", { color: 2, lineweight: 0.18 });
d.textStyle({ name: "NOTES", font: "Arial" });

d.leaderStyle({
  name: "NOTE-10",
  textStyle: "NOTES",
  textHeight: 3 / 32,
  arrowSize: 1 / 8,
  landing: 1 / 8,
  gap: 1 / 16,
  scale: fromPaper(1, "in", { ratio: 120, units: "ft" }),
});

d.layer("A-WALL", {}, () => d.rect([0, 0], 52, 30));
d.layer("A-ANNO-NOTE", {}, () => {
  d.leader("WALL", { style: "NOTE-10", at: [62, 38], to: [52, 26] });
  d.leader(["EXISTING", "WALLS TO", "REMAIN"], {
    style: "NOTE-10",
    at: [-10, 40],
    to: [
      [0, 24],
      [12, 30],
    ],
  });
});
```

## A leader style

Every leader names a leader style, which says how it is drawn. `d.leaderStyle(definition)` defines
one. A style is defined once, under a name no other style has, and before the first leader that
names it.

| Field                | What it sets                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `name`               | The style's name, held to the rules of a dimension style's name.                                  |
| `textStyle`          | The text style of the note. `"Standard"` unless given.                                            |
| `textHeight`         | The height of the note's capitals. Greater than 0.                                                |
| `arrowhead`          | `"closed-filled"`, the default, `"open"`, `"dot"` or `"none"`. `LEADER_ARROWHEADS` lists them.    |
| `arrowSize`          | The length of an arrowhead. 0 draws none.                                                         |
| `landing`            | The length of the level line from where the shafts meet toward the note. 0 draws none.            |
| `gap`                | The gap between the end of the landing and the note.                                              |
| `attachment`         | Where the landing meets the side of the note: one of `LEADER_ATTACHMENTS`, below.                 |
| `direction`          | `"horizontal"`, the default, or `"vertical"`: the landing meets the note's top or bottom.         |
| `verticalAttachment` | Where it meets a note above or below: `"center"`, the default, or `"line"`, with a line under it. |
| `frame`              | `true` for a frame around each note, one gap outside it. `false` unless given.                    |
| `shaft`              | `"straight"`, the default, or `"curved"`: each shaft a curve through its points.                  |
| `block`              | A block of the drawing its leaders hold in place of a note.                                       |
| `blockConnection`    | How the block meets the landing: `"extents"`, the default, or `"insertion"`.                      |
| `blockScale`         | What the block is scaled by, times `scale`. 1 unless given.                                       |
| `scale`              | What every size above is multiplied by. 1 unless given.                                           |

### Attach the landing

Choose the line the landing meets. `LEADER_ATTACHMENTS` lists these values in order.

| `attachment`             | Landing position               |
| ------------------------ | ------------------------------ |
| `"top-of-first"`         | Top of the note                |
| `"first-line"` (default) | Middle of the first line       |
| `"middle"`               | Middle of the note             |
| `"last-line"`            | Middle of the last line        |
| `"bottom-of-last"`       | Bottom of the note             |
| `"underline-last"`       | Continues under the last line  |
| `"underline-first"`      | Continues under the first line |
| `"bottom-of-first"`      | Bottom of the first line       |
| `"underline-all"`        | Underlines every line          |

### Set sizes for paper or model space

Give the plotted sizes as for a [dimension style](dimensions.md#sizes-and-the-scale).

- On a layout, omit `scale`.
- In a viewport at ratio 120, use `scale: fromPaper(1, "in", { ratio: 120, units: "ft" })` for a
  model in feet.

The file stores each size multiplied by the scale and sets the stored scale to 1.

## A leader

For `d.leader(text, options)`, pass a string for one line or an array of paragraphs from top to
bottom. Set `width` to wrap them. For a tag or keynote bubble, use `{ block, attributes }`
instead, overriding attribute defaults by tag.

```ts
d.leader(
  { block: "KEYNOTE", attributes: { NUM: "7" } },
  { style: "KEYNOTES", at: [62, 38], to: [52, 26] },
);
```

### Position the tips and note

| Option  | Meaning                                                                                                                                                           |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `style` | Leader style name                                                                                                                                                 |
| `at`    | Point where the shafts meet and the landing starts                                                                                                                |
| `to`    | A point for one straight shaft, or a list with one entry per shaft. For bends, give a list of points starting at the tip and ending at the last bend before `at`. |
| `side`  | Note position relative to `at`. Use `"left"` or `"right"` for horizontal styles, `"above"` or `"below"` for vertical.                                             |
| `id`    | Unique [entity ID](format.md#ids)                                                                                                                                 |

By default the note extends away from the first shaft. Compare `at` with the last point before it.
A horizontal style goes right when `at` is at or to the right of that point. A vertical one goes
above when `at` is at or above it.

For a second set of shafts, supply `toFarSide` in the same form as `to`. The second root mirrors
the distance to the note on the opposite side, including above or below. Both roots follow when a
drafter moves the note.

### Override one style

- `attachment`, `verticalAttachment`, `frame` and `shaft` replace their style settings.
- `width` sets a positive wrap width multiplied by the style scale.
- `mask: true` clears the background. For `{ color, offsetFactor }` use index 1–255 or 256 for the
  layer, with a factor from 1 to 5, default 1.5.
- `textStyle`, `textHeight`, `arrowSize`, `landing` and `gap` override style values. Sizes use the
  style scale. The file keeps overrides when a drafter edits the style.

Draw leaders in model space or on a [layout](layouts.md). They use the current layer's color by
default and its lineweight. They cannot go in a block or set a linetype or lineweight of their
own.

### How a leader is drawn

#### Shafts and arrowheads

Each shaft runs from tip through bends to `at`. The arrow points along the first segment. The
shaft reaches the tip, with the arrowhead drawing its final arrow length when present.

| Arrowhead     | Shape                                                       |
| ------------- | ----------------------------------------------------------- |
| Closed filled | Triangle of length `arrowSize` and one third that width     |
| Open          | Two long sides of that triangle                             |
| Dot           | Filled disk centered on the tip with radius `arrowSize / 2` |
| `"none"`      | Shaft alone                                                 |

A curved shaft follows a cubic through the arrowhead base, bends and landing end. It meets the end
horizontally without a separate landing. If the first stretch is shorter than the arrowhead, the
curve extends to the tip without an arrowhead.

#### Notes and frames

- **Horizontal.** The landing runs from `at` toward the note by `landing`. Leave `gap` beyond it.
  Right-side notes align left. Left-side notes align right.
- **Vertical.** Center the note one gap above or below `at`, without a landing. `"line"` draws a
  note-width line through `at`.
- **Attachment.** Lines use [paragraph layout](paragraphs.md) and wrap at `width`. For
  `"first-line"`, the midpoint of the first line aligns with `at`. Its height includes the
  capitals and the last line's descent.
- **Underline.** Continue the landing beneath the selected line to the note edge, stopping before
  any frame.
- **Frame and mask.** The frame sits one gap outside the note. The mask draws first, extending by
  `(offsetFactor - 1) × text height` on each side.

A block stays level with `at`. With `"extents"` the box edge meets the landing end. With
`"insertion"` the block slides along the line through `at` until its outline meets the landing
end.

#### Inspect the result

| Call                                      | Result                                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| `leaderPicture(leader, style, textStyle)` | Shafts, arrowheads, landing, placed paragraph, underlines, frame, mask and saved numbers |
| `leaderSizes(leader, style)`              | Effective sizes                                                                          |
| `findLeaderStyle(drawing, name)`          | Named style                                                                              |

## Under a standard

Choose a style ID from `leaderStyles` or omit `style` to use `defaultLeaderStyle`. The built-in
default, `notes`, uses the `note` role, a 1/8 in closed filled arrowhead, a 1/8 in landing and a
1/16 in gap. The landing meets the middle of the first line.

A standard style requires `role` for text style and height, plus paper sizes for `arrowSize`,
`landing` and `gap`. Optional settings include `arrowhead`, `attachment`, `direction`,
`verticalAttachment`, `frame` and `shaft`.

```ts
const standard = defineStandard({
  id: "my-firm",
  version: "1",
  extends: BUILT_IN_STANDARD,
  leaderStyles: { notes: { role: "note", arrowSize: 1 / 8, landing: 1 / 8, gap: 1 / 16 } },
  defaultLeaderStyle: "notes",
});
const d = createDrawing({ units: "ft", standard });
const plan = d.view("plan", { scale: "1in-10ft" });
d.layer("C-ANNO-TEXT", () =>
  d.leader(["EXISTING OAK", "TO REMAIN"], { view: plan, at: [35, 20], to: [30, 14] }),
);
```

The builder defines the style's leader style on first use: `NOTES-1in-10ft` for the style `notes`
in a view at `1in-10ft`, with a scale of `view.paper(1)`, and `NOTES` on a layout. A drawing under
a standard defines no leader style of its own. `role` gives one leader the text style and height
of another role, and a size of its own is a length on paper.

## The preview

`toSVG` includes leaders in model space, viewports and layouts. Extents include notes, frames and
masks.

| SVG attribute                                         | Where to look                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `data-layer`, `data-entity`, `data-id`, `data-leader` | Leader group `<g>`. The note has a line break between lines.                         |
| `data-part`                                           | Child marked `mask`, `shaft`, `landing`, `arrowhead`, `underline`, `frame` or `text` |
| `data-mask="background"`                              | Background mask filled white, available for viewers with another background          |

`inspectText` takes each line of a leader's note for a text where the picture puts it, so it warns
of a note that plots over another text.

## What lint reports

The builder and `lint` report invalid leaders as `leader-style`, `duplicate-leader-style`,
`undefined-leader-style` or `leader`. Check the definition before changing a placed note.

### Names and sizes

- A style's name follows the rules of a dimension style's name, and no two styles have names the
  leading CAD app takes for one.
- `Standard` is not defined and not named. Every drawing with a leader style has that style, with
  the leading CAD app's own values, and that app skips a second style of the name.
- A style's text style, and a leader's own, is one the drawing defines. Each holds it by its
  handle, which would lead to no style.
- A text height is greater than 0. The arrow size, the landing and the gap are 0 or more, and the
  scale is greater than 0.

### Note content and options

- A leader whose content is a block names a block of the drawing, and sets none of `text`,
  `attachment`, `verticalAttachment`, `width`, `frame`, `mask`, `textStyle` and `textHeight`. Its
  attributes are strings.
- An arrowhead is one of `LEADER_ARROWHEADS`, an attachment one of `LEADER_ATTACHMENTS`, a side
  one of `LEADER_SIDES`, a direction one of `LEADER_DIRECTIONS`, a vertical attachment one of
  `LEADER_VERTICAL_ATTACHMENTS`, a frame `true` or `false`, a width greater than 0 and a mask as
  above.
- Every paragraph of a note is text with none of `\`, `{` and `}`, which the leading CAD app reads
  as the formatting of the note. One is not empty or all spaces.

### Geometry and placement

- A leader has a shaft, and each shaft starts with its tip. Its tip and the point after it, or
  `at` for a straight shaft, are not one point once they are written with 6 decimals: CAD would
  have no direction to point the arrowhead in.
- Every number a leader draws is under 1e100: each size of its style and its own times the scale,
  and each point of its picture. A text height, and an arrow size other than 0, times the scale is
  not written as 0.
- A leader names a style the drawing defines.
- A leader is not in a block. tsdraft writes a leader in model space or on a layout, where a
  drafter moves it as one.
- No block is named `_Open`, `_Dot` or `_None`, in any case of their letters. The leading CAD app
  draws the arrowheads of a leader with the blocks of those names.
- An R12 drawing has no leaders.

`lint` warns of a line of a note with `%%`, which the leading CAD app reads as the start of a
control code, as it does in any text.

### Standard diagnostics

| Rule                                       | What to check                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `leader-style-outside-standard`            | The style belongs to the standard.                                                      |
| `leader-style-differs-from-standard`       | Compare text style, sizes, arrowhead, attachment and scale with the standard.           |
| `leader-off-scale`                         | Match viewport ratio to style scale. Avoid model-space styles on a layout.              |
| `height-off-role`, `height-below-standard` | At the intended scale, check each line against its role height and minimum text height. |
| `text-style-outside-standard`              | Use a text style that belongs to a role.                                                |

## Handles

These handle functions return stable values across edits and versions.

| Call                                | Object                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `leaderStyleHandle(name)`           | Style by name, A–Z lowercased                                               |
| `leaderStyleDictionaryHandle()`     | Style dictionary                                                            |
| `idHandle(id)`                      | Leader with an ID                                                           |
| `leaderArrowheadHandles(arrowhead)` | Record and strokes of an open, dot or no-arrowhead block, based on its name |

## What a file holds

With a leader style, the file includes the `ACAD_MLEADERSTYLE` dictionary with `Standard` and the
drawing's styles. Arrowhead blocks are `_Open`, `_Dot` and `_None`.

CAD draws each multileader from its records. There is no saved picture.

- A root where the shafts meet and a second root for far-side shafts.
- A line per shaft.
- Multiline text with width, mask and placement, or a placed block with attributes saved as
  multileader labels.

## What is not drawn yet

A block in place of the note draws its attributes centered by their ink, where CAD programs center
a label of a multileader's block by its advances: 0.0055 inch apart for a `1` 0.1 inch high.
