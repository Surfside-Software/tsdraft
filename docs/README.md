# tsdraft docs

Choose what you want to draw, change or check. Each link opens a page you can also read in
`node_modules/tsdraft/docs/`.

## Start here

- [Draw with an agent](guide.md) — set up the project, build a drawing and inspect the result.
- [Run `tsdraft`](command.md) — choose `render`, `dev`, `write` or the MCP tools.
- [Read a build report](command.md#the-json) — find counts, bounds and diagnostics.
- [Save or load a `Drawing`](format.md) — use format 0, entity IDs, `toJSON` and `fromJSON`.
- [Look up a `lint` rule](rules.md) — find what triggered a warning or stopped a build.

## Drawing

| To draw or place                                            | Open                                  |
| ----------------------------------------------------------- | ------------------------------------- |
| Arcs, rounded corners, wide lines, clouds or donuts         | [Polylines](polylines.md)             |
| Elliptical arcs or a curve through survey shots             | [Ellipses and splines](curves.md)     |
| Benchmarks and survey symbols                               | [Points](points.md)                   |
| A reusable symbol with editable attributes                  | [Blocks and inserts](blocks.md)       |
| Hatches, gradients or clear space behind text               | [Fills, wipeouts and masks](fills.md) |
| An indexed or RGB color, or a block that inherits its color | [Colors](colors.md)                   |
| A partially transparent object                              | [Transparency](transparency.md)       |
| A raster image                                              | [Images](images.md)                   |
| A page from a PDF                                           | [Underlays](underlays.md)             |
| Another drawing as a reference                              | [Xrefs](xrefs.md)                     |

## Text, dimensions and tables

| Task                                                                   | Open                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Measure a label with `measureText` or find overlaps with `inspectText` | [Text](text.md)                                                           |
| Wrap notes, write a list or set columns                                | [Paragraphs](paragraphs.md)                                               |
| Show a length, radius, diameter, angle or coordinate                   | [Dimensions](dimensions.md)                                               |
| Find a dimension on blank paper with `inspectDimensions`               | [Inspect dimensions](dimensions.md#a-dimension-that-measures-blank-paper) |
| Point to a feature with a note or symbol                               | [Leaders](leaders.md)                                                     |
| Lay out a schedule or legend                                           | [Tables](tables.md)                                                       |

## Sheets

- [Layouts](layouts.md) — choose paper, place viewports and set their scale.
- [Title blocks](title-blocks.md) — fill in sheet fields or reuse a border from an xref.
- [Plotting](plotting.md) — make a sheet or set with `toPDF` or `svgToPDF`.

## Standards and checks

- [Standards](standard.md) — define layers, pens and styles with `defineStandard` and export
  `standard`.
- [Layer names](layer-names.md) — check characters and find duplicates reported by `AUDIT`.
- [Checks of intent](intent.md) — export `intent` and check setbacks with `checkIntent`.

## A firm's files

- [Read a DXF or DWG](reading.md) — inspect sheets with `readDXF` and `readDWG`.
- [Edit an existing drawing](editing.md) — change entities and check a copy with `tsdraft write`.
- [Fit notes around a crowded sheet](editing.md#callouts-placed-clear) — use `drawCallouts` or
  `placeCallouts`.

Read the same pages at [tsdraft.com/docs](https://tsdraft.com/docs).
