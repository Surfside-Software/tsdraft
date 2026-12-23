# Colors

Leave `color` unset to follow the layer. To keep a sidewalk gray on a monochrome sheet, give it a
true color such as `[128, 128, 128]`. An indexed gray would plot black.

```ts
const d = createDrawing({ units: "ft" });
d.layer("C-PAVE", { color: 7 }, () => {
  d.line([0, 0], [100, 0]);
  // The existing sidewalk, gray among the black.
  d.line([0, -5], [100, -5], { color: [128, 128, 128] });
});
```

## Choose a color

| Value                | Result                                                        |
| -------------------- | ------------------------------------------------------------- |
| `"ByLayer"`          | Follows the layer. This default is omitted from the drawing.  |
| `1` to `255`         | CAD color index. Index 7 is black on paper.                   |
| `"ByBlock"`          | Follows the insert that places the block.                     |
| `[red, green, blue]` | True color. Use whole numbers from 0 to 255 for each channel. |

Use R2018 for overrides. The builder and `lint` allow only `"ByLayer"` in R12. For opacity, see
[Transparency](transparency.md).

Use `as const` on a palette to keep each RGB triple as a tuple. You can pass a choice of
colors directly to an entity. TypeScript checks the channels of every choice.

```ts
const pens = { existing: [128, 128, 128], proposed: [0, 0, 255] } as const;
for (const y of [0, 5]) {
  const color = y === 0 ? pens.existing : pens.proposed;
  d.line([0, y], [100, y], { color });
}
```

### Which parts change

- A dimension or leader uses the color for all parts, including text and arrowheads.
- A wipeout applies it to the frame. The mask stays paper-colored.
- For a table, set colors in the style or cells. The builder and `lint` reject a color on the
  table itself. All other entities accept `color`.

## How a color plots

The plot style controls indexed colors. A true color keeps its RGB value under all three styles in
the leading CAD app.

| Plot style       | Indexed colors           | `[128, 128, 128]` |
| ---------------- | ------------------------ | ----------------- |
| `monochrome.ctb` | Black, including index 8 | Gray              |
| `Grayscale.ctb`  | A gray for each index    | Gray              |
| `acad.ctb`       | Each index's own color   | Gray              |

## ByBlock

Give the circle in `VALVE` a `"ByBlock"` color. The first insert below takes its layer's blue. The
second sets its own red.

```ts
d.block("VALVE", {}, () => {
  d.layer("0", {}, () => d.circle([0, 0], 0.5, { color: "ByBlock" }));
});
d.layer("C-WATR", { color: 5 }, () => {
  d.insert("VALVE", [10, 10]); // blue, its layer's color
  d.insert("VALVE", [20, 10], { color: 1 }); // red
});
```

When inserts nest, `"ByBlock"` follows the enclosing insert until it reaches a color or a layer.
Outside a block it resolves to index 7.

A `"ByLayer"` entity on layer `"0"` inside a block takes the insert layer's color even when the
insert has its own override.

## In a paragraph

Use uppercase `\C` for an index and lowercase `\c` for a true color encoded as a number, blue byte
first. Each code colors the characters that follow.

| Inline code                         | Result                                           |
| ----------------------------------- | ------------------------------------------------ |
| `\C1;`                              | Indexed red                                      |
| `\C0;`                              | ByBlock                                          |
| `\C256;`                            | ByLayer, even if the paragraph has its own color |
| `\c255;`, `\c65280;`, `\c16711680;` | True red, green and blue, respectively           |

```ts
d.paragraph("EXISTING {\\C1;TO BE REMOVED}", { at: [0, 0], height: 0.125 });
```

## In the file

DXF stores an index in group 62 (0 for ByBlock). A true color adds `0xRRGGBB` in group 420 and keeps
the leading CAD app's matching index in group 62.

[Reading](reading.md) returns both the true color and its index.
