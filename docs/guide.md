# A guide for agents

tsdraft writes 2D CAD drawings from TypeScript.

Your drawing file calls a builder. tsdraft checks the drawing against CAD rules, previews it in
under a second and writes a DXF.

Start here for every drawing. Use the tables below to open only the references you need. The same
pages ship in `node_modules/tsdraft/docs/` and appear at
[tsdraft.com/docs](https://tsdraft.com/docs).

## Start with the task

### Sheets, standards and annotation

| Task                                           | Start with                                                                                              | Page                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A sheet: border, title block, viewports, notes | [`examples/site-plan.ts`](https://github.com/Surfside-Software/tsdraft/blob/main/examples/site-plan.ts) | [Sheets](#a-sheet), [layouts.md](layouts.md), [title-blocks.md](title-blocks.md) |
| A firm's layers, pens, text roles, scales      | `defineStandard({ extends: BUILT_IN_STANDARD, ... })`                                                   | [standard.md](standard.md)                                                       |
| Notes of more than one line, lists, columns    | `d.paragraph`, `list`, `measureParagraph`                                                               | [paragraphs.md](paragraphs.md)                                                   |
| Text that must fit a box or a cell             | `measureText`                                                                                           | [text.md](text.md)                                                               |
| Dimensions                                     | `d.dimensionStyle`, then `d.linearDimension`                                                            | [dimensions.md](dimensions.md)                                                   |
| Callouts that point at something               | `d.leaderStyle`, then `d.leader`                                                                        | [leaders.md](leaders.md)                                                         |
| A schedule or a legend                         | `d.tableStyle`, then `d.table`                                                                          | [tables.md](tables.md)                                                           |

### Geometry and appearance

| Task                                                      | Start with                                                         | Page                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------- |
| A symbol that repeats, attributes                         | `d.block`, `d.attribute`, `d.insert`                               | [blocks.md](blocks.md)                                     |
| Arcs in a polyline, wide or rounded lines, clouds, donuts | `d.polyline(points, closed, { bulges, width, radius })`, `d.cloud` | [polylines.md](polylines.md)                               |
| Ellipses, splines, points                                 | `d.ellipse`, `d.spline`, `d.point`                                 | [curves.md](curves.md), [points.md](points.md)             |
| Hatches, gradients, wipeouts, masks                       | `d.hatch`, `d.wipeout`                                             | [fills.md](fills.md)                                       |
| Lettered linetypes, such as a water line                  | `parseLinetypes(text)`                                             | [layouts.md](layouts.md#linetypes-on-a-sheet)              |
| Colors, transparency                                      | `color`, `transparency` options                                    | [colors.md](colors.md), [transparency.md](transparency.md) |

### Files, output and checks

| Task                                            | Start with                                                    | Page                                                 |
| ----------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| Raster images, a PDF page under the drawing     | `d.image`, `d.underlay`                                       | [images.md](images.md), [underlays.md](underlays.md) |
| Another drawing's DWG as a reference            | `d.xref`, then `d.insert`                                     | [xrefs.md](xrefs.md)                                 |
| A building kept out of its setbacks             | `export const intent`                                         | [intent.md](intent.md)                               |
| Read a firm's DXF or DWG, or what a sheet shows | `tsdraft shows <file> --sheet <layout>`, `readDXF`, `readDWG` | [reading.md](reading.md)                             |
| Change a firm's drawing                         | An edit file and `tsdraft write`                              | [editing.md](editing.md)                             |
| Plot to PDF                                     | `render` with `pdf`                                           | [plotting.md](plotting.md)                           |
| Every rule `lint` holds                         | The diagnostic's `rule`                                       | [rules.md](rules.md)                                 |
| The command, the MCP tools and the JSON in full | `tsdraft docs command`                                        | [command.md](command.md)                             |

## Setup

The command needs Node 22.18 or later, which runs the drawing file by stripping its types. It has
been run on Linux only.

```sh
npm init -y
npm pkg set type=module
npm i -D tsdraft typescript @types/node
```

`npm init` can set `"type": "commonjs"`. Set `type=module` so Node accepts the drawing's `import`.
A file named `.mts` works without that setting.

Save this `tsconfig.json` so `tsc` checks the CAD rules tsdraft encodes as types.

```json
{
  "compilerOptions": {
    "module": "nodenext",
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "types": ["node"]
  },
  "include": ["*.ts"]
}
```

Use only erasable TypeScript. Never use enums, namespaces or parameter properties. Import your
own files with their `.ts` extension.

### Connect the MCP server

Connect from your project folder so the MCP tools resolve paths from there. In Claude Code, run
`claude mcp add tsdraft -- npx tsdraft mcp`.

The server provides this page as the skill `draw`. Without MCP, run the same loop from the shell.

## A drawing file

Export a drawing or a function that returns one as the TypeScript module's default export. Save this
example as `plan.ts`.

```ts
import { createDrawing, DASHED, fromPaper } from "tsdraft";

// The plan plots at 1" = 10', a ratio of 120, and the drawing is in feet.
const view = { ratio: 120, units: "ft" } as const;
const note = fromPaper(3 / 32, "in", view); // text 3/32" high on paper

const d = createDrawing({ units: "ft", linetypeScale: fromPaper(1 / 2, "in", view) });

d.layer("C-PROP", { color: 7, lineweight: 0.5 }, () => {
  d.rect([0, 0], 100, 140, { id: "lot" });
  d.text([2, -3], "LOT 12", { height: note });
});
d.layer("C-SETB", { color: 8, linetype: DASHED }, () => {
  d.rect([7.5, 25], 85, 95, { id: "setbacks" });
});
d.layer("A-BLDG", { color: 4, lineweight: 0.7 }, () => {
  d.polyline(
    [
      [24, 30],
      [76, 30],
      [76, 74],
      [24, 74],
    ],
    true,
    { id: "house" },
  );
  d.line([50, 30], [50, 30], { id: "walk" });
});

export default d.build();
```

### Coordinates, layers and IDs

Use drawing units with Y up. Measure angles in degrees counterclockwise from +X. Use color indices
1–255 and lineweights in millimetres.

Everything you draw inside a `layer()` callback goes on that layer.

Give entities you need to find again a unique `id` within the drawing. Use 1–64 letters, digits,
`.`, `-` or `_`. Diagnostics include the entity's ID.

A point is a `readonly [x, y]`. Pass `[0, 0]` directly in a call. In a variable, TypeScript infers
`number[]` by default and rejects the call.

Store points with `as const` and options with `satisfies TableOptions` (or the appropriate type).
Never cast them.

### Size the annotation

In model space, use `fromPaper` with one `view` for every text height, symbol, gap and linetype
scale. Never hardcode drawing units. This keeps plotted sizes constant across scale changes.

On a layout, lengths are already in paper units.

Under a standard, several viewports can show one view, as in a plan split across sheets. Its
annotation appears in each viewport.

- Measure plotted length with `measureText({ value, height, font }).length`. Never guess. The
  `Standard` font, `txt.shx`, has wider capitals than most screen fonts, so notes sized by eye run
  long.
- Use one `d.paragraph` per multiline note. It wraps at its width. Never split it into separate
  single-line text objects.
- Space lines in a column of texts at least one and a half text heights apart.
- Draw dimensions, leaders, tables and repeated symbols as editable objects. Never assemble them
  from lines and text. A drafter must be able to edit each as one.

## The builder's calls

The rows build one drawing in feet without a standard. Run them in order.

Under a [standard](standard.md#what-the-builder-refuses), a text role (`role`) replaces `height`
and `style`, a view replaces `ratio`, and a sheet format replaces `paper`. The builder refuses
style calls.

Each call returns the builder except `d.build()`, which returns the drawing, and `d.view()`, which
returns the view to name.

Find the available options in the type named by each call's declaration in
`node_modules/tsdraft/dist/drawing.d.ts`. The builder refuses unknown top-level options. Run
`render` with `check` after a new call.

### Geometry and fills

| Call                                                                                               | Draws                                                               |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `d.layer("C-ROAD", { color: 1, linetype: DASHED }, () => d.line([0, 0], [40, 0], { id: "cl" }))`   | a layer, and what its callback draws on it                          |
| `d.polyline([[0, 5], [10, 5], [10, 15]], false, { bulges: [0.4, 0], width: 0.2 })`                 | `closed` second, true or false; options third                       |
| `d.rect([0, 20], 20, 10, { radius: 1 })`                                                           | a closed rectangle from its lower-left corner                       |
| `d.circle([30, 25], 2)`                                                                            |                                                                     |
| `d.arc([30, 25], 4, 0, 90)`                                                                        | counterclockwise from the start angle. An end of 360 is stored as 0 |
| `d.ellipse([45, 25], [4, 0], 0.5)`                                                                 | by the end of its major axis and the ratio                          |
| `d.spline([[0, 40], [5, 43], [10, 40]])`, `d.controlSpline([[0, 45], [3, 48], [7, 48], [10, 45]])` | through fit points, or by control points                            |
| `d.point([12, 40])`, `d.donut([14, 40], 0.5)`                                                      |                                                                     |
| `d.cloud([[20, 40], [30, 40], [30, 46], [20, 46]], { arc: 1 })`                                    | a revision cloud around an outline                                  |
| `d.hatch([[35, 40], [45, 40], [45, 46]])`, `d.wipeout([[50, 40], [55, 40], [55, 44]])`             | a fill, drawn before the lines over it; a mask                      |

### Text, linetypes and blocks

| Call                                                                                                               | Draws                                                                 |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `d.text([0, 50], "LOT 12", { height: 0.9375 })`                                                                    | one line of text                                                      |
| `d.paragraph("VERIFY ALL DIMENSIONS IN THE FIELD.", { at: [0, 60], width: 12, height: 0.9375 })`                   | notes that wrap, from the upper-left corner                           |
| `d.textStyle({ name: "NOTES", font: "Arial" })`                                                                    | a text style; `style: "NOTES"` uses it                                |
| `d.linetype({ name: "FENCE", pattern: [1, -0.5] })`                                                                | a linetype: hold the definition in a `const`, give that as `linetype` |
| `d.block("TREE", {}, () => { d.circle([0, 0], 1); d.attribute("TAG", [0, 1.2], { value: "T-0", height: 0.3 }); })` | a symbol, in its own coordinates                                      |
| `d.insert("TREE", [60, 5], { scale: 5, attributes: { TAG: "T-1" } })`                                              | a block placed                                                        |
| `d.xref("BASE", "base.dwg")`, then `d.insert("BASE", [0, 0])`                                                      | another DWG, placed as a block                                        |

### Dimensions

| Call                                                                                                                     | Draws                                                      |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `const marks = { arrowSize: 1 / 16, extensionOffset: 1 / 16, extensionBeyond: 1 / 8 }`                                   | mark sizes on paper                                        |
| `d.dimensionStyle({ name: "PLAN", ...marks, textHeight: 3 / 32, textGap: 1 / 16, precision: 1, scale: 10 })`             | paper sizes times `scale`, here `fromPaper(1, "in", view)` |
| `d.linearDimension([0, 20], [20, 20], [0, 17], { style: "PLAN" })`                                                       | the third point is on the dimension line                   |
| `d.alignedDimension([0, 20], [20, 30], 3, { style: "PLAN" })`                                                            | along the two points, `offset` away                        |
| `d.radiusDimension([30, 25], [32, 25], { style: "PLAN" })`, `d.diameterDimension([30, 25], [32, 25], { style: "PLAN" })` |                                                            |
| `d.joggedRadiusDimension([0, 0], [30, 40], [20, 20], [24, 30], { style: "PLAN" })`                                       |                                                            |
| `d.angularDimension([0, 0], [10, 0], [0, 10], [5, 5], { style: "PLAN" })`                                                | at `vertex`, its arc through the last point                |
| `d.arcLengthDimension([30, 25], 4, 0, 90, [34, 29], { style: "PLAN" })`                                                  |                                                            |
| `d.ordinateDimension([10, 5], [10, -5], { style: "PLAN", axis: "x" })`                                                   | the X or Y of a point from `origin`                        |

### Leaders, tables and sheets

| Call                                                                                                                                       | Draws                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `d.leaderStyle({ name: "NOTE", textHeight: 3 / 32, arrowSize: 1 / 8, landing: 1 / 8, gap: 1 / 16, scale: 10 })`                            | as for a dimension style                     |
| `d.leader(["EXISTING TREE", "TO REMAIN"], { style: "NOTE", at: [70, 20], to: [60, 5] })`                                                   | a note pointing at `to`; shafts meet at `at` |
| `d.tableStyle({ name: "SCHEDULE", textHeight: 0.1 })`                                                                                      |                                              |
| `const drawSchedule = () => d.table({ style: "SCHEDULE", at: [28, 22], columns: [0.6, 2], rows: [["D1", "SOLID CORE"]] })`                 | table position and contents                  |
| `d.layout("A-101", { paper: "ARCH D" }, (sheet) => { drawSchedule(); sheet.viewport([1, 2], 26, 21, { center: [30, 30], ratio: 120 }); })` | a sheet in inches with a table and viewport  |
| `d.build()`                                                                                                                                | the drawing, which the file exports          |

Under a standard, lay out [a sheet](#a-sheet) with `d.view(id, { scale })`, `sheet.zone(name)` and
`sheet.titleBlock(fields)`.

Use `d.image(path, at, options)` and `d.underlay(path, at, options)` to place files. Read the firm's
pattern file with `d.patterns(text)`. See the pages in [Start with the task](#start-with-the-task).

## The loop

Write and edit the drawing file with your own file tools.

### 1. Check, build and read the brief

Check and build in one call.

| With MCP                                                                     | Without MCP                                                 |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
| the `render` tool, `{ "file": "plan.ts", "check": true, "dxf": "plan.dxf" }` | `npx tsdraft render plan.ts --brief --check --dxf plan.dxf` |
| the first pictures come as images                                            | open each PNG at its path in `pictures`                     |

`check` runs the project's `tsc` alongside the build. It flags wrong arguments and misspelt options
and shows the expected type. The build alone strips types.

**Check `success` before handing over files.** A drawing can build (`ok: true`) and write a DXF
even when `tsc` reports an error (`typescript.ok: false`). In that case `success` is false.

For the example above, expect this brief.

```json
{
  "ok": true,
  "success": true,
  "code": 0,
  "file": "plan.ts",
  "ms": 939.5,
  "units": "ft",
  "extents": { "min": [0, -3.3125], "max": [100, 140] },
  "counts": {
    "layers": 4,
    "entities": 5,
    "blocks": 0,
    "xrefs": 0,
    "layouts": 0,
    "errors": 0,
    "warnings": 1
  },
  "rules": { "zero-length": 1 },
  "diagnostics": [
    {
      "severity": "warning",
      "rule": "zero-length",
      "message": "line #4: the line has no length",
      "at": "plan.ts:27:5",
      "where": "entity 4 (line), id walk, layer A-BLDG",
      "bounds": [50, 30, 50, 30]
    }
  ],
  "more": 0,
  "pictures": [
    {
      "shows": "model",
      "svg": "out/plan.svg",
      "png": "out/plan.png",
      "width": 1600,
      "height": 2255
    }
  ],
  "dxf": "plan.dxf",
  "typescript": { "ok": true, "diagnostics": [], "more": 0 }
}
```

The command exits with the brief's `code`.

| Code | Meaning                                                                                  |
| ---- | ---------------------------------------------------------------------------------------- |
| 0    | Built with no errors. The example has one warning for the zero-length line named `walk`. |
| 1    | Build failed. Check the line at `error.at`.                                              |
| 2    | `lint` or `tsc` reported errors.                                                         |

If `ok` is false, there is no drawing to inspect. Fix errors first at the call or line named by
`at`.

`rules` counts all diagnostics. `more` counts those omitted from the brief. If the file printed
anything, including `console.warn` checks, `log` shows the end of that output.

### 2. Look at the pictures

Inspect each nonempty sheet before model space, in the order shown. The brief reports rule
violations. Only the pictures show whether you drew what you meant.

On each sheet, look for text cut by the viewport frame, upside-down labels (see
[`uprightTurns`](editing.md#upright-labels)) and additions that clash with the viewport contents.

### 3. Look closer

At 1600 pixels wide an ARCH D sheet shows 3/32" text just 4 pixels high. Zoom in to read the
title block and notes.

- Build again with `view` (`--view x0,y0,x1,y1`). Give the lower-left and upper-right corners of a
  rectangle slightly larger than the diagnostic's `bounds`.
- For a sheet, also set `layout` (`--layout`) and give the rectangle in paper units.
- Inside a block, the diagnostic uses local coordinates. No view draws those bounds directly.

### 4. Repeat

After each edit, check the brief and pictures again.

Pictures show the plot on a dark background. They omit off, frozen and nonplotting layers. Use
`drawNoPlot` to include nonplotting layers.

Text length and capital height match the plot. If text crosses a line in the PNG, it crosses it on
paper.

Only letter shapes differ because the renderer substitutes its own typeface for SHX fonts.

### Inspect a build with `execute`

With MCP, `execute` runs JavaScript over builds and sends back only the return value. Use it to
inspect individual inserts, dimensions or viewports omitted from the brief.

When you know the change, run a whole turn of the loop in one call.

```js
edit({ file: "plan.ts", find: "d.line([50, 30], [50, 30]", replace: "d.line([50, 30], [50, 25]" });
const types = await check();
if (!types.ok) return types.diagnostics;
const s = await render("plan.ts", { pngs: 1, dxf: "plan.dxf" });
show(s.outputs.layouts[0]?.png ?? s.outputs.png);
return brief(s);
```

Without MCP, run `npx tsdraft render plan.ts` without `--brief`. Read the full
[JSON build](command.md#the-json) with a program.

## Check each change

| Change                     | Check                                                                                       | Limits                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| New call or options        | `check`                                                                                     | Confirm the value yourself.                                                          |
| Any edit                   | Read the brief's `success`, then each diagnostic.                                           | A clean build only establishes validity. Check that the drawing matches your intent. |
| Geometry, sizes, positions | The brief's `extents` and the picture                                                       | Read measurements from code or with `execute`. Never measure by eye.                 |
| Text, notes, title block   | `text-` warnings, then a full-size `view` of each                                           | Check wording yourself.                                                              |
| A sheet                    | Inspect the sheet (step 2) and each viewport's `shows` in the whole build.                  | Judge dashes on the sheet. Linetypes can look different in model space.              |
| Drawing contents           | Inspect inserts, attributes, dimensions and layouts with `execute` (MCP) or the whole JSON. |                                                                                      |
| Final DXF                  | Write it. `toDXF` refuses drawings with lint errors.                                        | CAD programs can draw it differently beyond the rules tsdraft checks.                |

### Read the warnings

A `text-` warning flags a problem with plotted text. Use `measureText` to fit it.

- Text overlaps other text or a leader crosses it.
- Text runs beyond its starting border, cell or room, or off the paper.

For an edit, the render checks new and moved text against existing text and leaders and the edit's
own content. It skips conflicts among unchanged objects.

Set the edit source's `ratio` to the plot scale, such as 240 for 1" = 20'. This checks 1/32 in of
clearance on paper around notes and leaders.

See [editing.md](editing.md) for checks against text, leaders and linework.

On a crowded sheet, use [`drawCallouts`](editing.md#callouts-placed-clear) to place notes clear of
obstacles by those rules. Keep the default reach of 3 in on paper.

Only raise `reachInches` for an individual callout that returns `no-room`. Never raise it for the
whole call.

For `work-limit`, retry with fewer callouts or increase reach only for those that need it.

A `footprint-` warning says a building crosses a setback.

For small models far from the origin, the build warns `picture-far-from-origin`. Inspect with
`view`, which draws accurately anywhere.

## A sheet

Draw the site and building at real size in **model space**. Keep plan annotation there too,
including dimensions and labels. Size it with `fromPaper` for the viewport's ratio.

Draw the **layout** at plotted size in `sheet.units` (inches for ARCH and ANSI, millimetres for ISO).
Include the border, title block, notes, legend, each view's title, north arrow and graphic scale.

Never scale up a sheet around the plan in model space. A drafter would find oversized notes and no
sheet to plot.

Start from
[`examples/site-plan.ts`](https://github.com/Surfside-Software/tsdraft/blob/main/examples/site-plan.ts)
in the tsdraft repository (`../examples/site-plan.ts` relative to this page). Change its import from
`"../src/index.ts"` to `"tsdraft"`.

The example uses a standard.

- Give text a `role` for its style and height.
- Declare each drawing as a view with `d.view("plan", { scale: "1in-10ft" })`. Name that view in its
  annotation.
- Give the layout a `sheetFormat`. Place the border and title block with `sheet.titleBlock()`.

Missing layers, roles or scales cause compile errors under a standard. Add them to `defineStandard`.
Never work around them.

Use `sheet.viewport(corner, width, height, { center, ratio })` to show model space on paper. Use the
same `ratio` as `fromPaper`, such as 120 for 1" = 10'.

- Put the viewport on a nonplotting layer unless its border should plot.
- Give each view its own area of model space. Space the drawings far enough apart that no viewport
  includes another drawing.
- With a layout, `linetypeScale` is a length on paper.
- Keep the border inside the paper.

See [layouts.md](layouts.md) for papers, viewports and page setup, and [standard.md](standard.md)
for the standard. To make a callout go to another sheet in the PDF, use
[`sheet.link(at, { layout })`](plotting.md#links-between-sheets).

## Hand it over

### DXF

Run `npx tsdraft render plan.ts --dxf plan.dxf` or set `dxf` in the `render` tool. Both write the
file when the build has no lint errors.

In a script, use `writeFileSync("plan.dxf", toDXF(drawing))`. On lint errors, `toDXF` throws a
`DrawingError` listing them.

### DWG

In a script, use `writeFileSync("plan.dwg", toDWG(drawing))` for a DWG of the 2018 format.
`lintDWG(drawing)` lists what `toDWG` would refuse. On errors, `toDWG` throws a `DrawingError`
listing them.

### PDF sheets

Set `pdf: true` (`--pdf`) for `plan.pdf`, one page per layout in order. You also get each sheet as
`plan.layout-<layout>.pdf` with its TrueType fonts embedded.

### A firm's drawing

Use an edit file in the same loop. Once the `tsdraft write` checks pass, `dxf` writes an edited DXF
copy.

It only replaces copies tsdraft made and listed in `.tsdraft-write.json` in the destination folder.
It never replaces the firm's file by default.

For a DWG, run `npx tsdraft write rev-1.edit.ts` for the DWG copy.

**`--in-place` overwrites the original** and saves it as `<name>.bak`. See [editing.md](editing.md).

### A person watching

Run `npx tsdraft dev plan.ts` in the background. Share the address it prints
(`http://127.0.0.1:4610` unless the port is taken). The page redraws on each save.

Use any reference they paste from the page.

| Reference                   | What to do                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `plan.ts:42:7 entities[12]` | Edit the call at that line. It drew what they clicked.                               |
| `view [x0, y0, x1, y1]`     | Give the box to render's `view`. On a sheet, pass `layout "<name>"` to `layout` too. |

### Report the result

Say what you made, which checks ran, what they showed and what no check covered.

## What tsdraft cannot draw yet

- A block read from another file. An xref references a whole DWG. To show the xref in pictures,
  export its drawing in `xrefs` (see [xrefs.md](xrefs.md)).
- Hidden or constant attributes.
- Nonrectangular viewports.
- Paper outside [`PAPERS`](layouts.md#paper) or page setup for another plotter.
- Paragraph character spacing (`\T`) and overlines (`\O`).
- Color book colors.
- A new drawing over a read file. It imports nothing from that file and its pictures omit the file.

To keep notes clear of a read file, use
[`drawCallouts`](editing.md#notes-over-a-file-you-do-not-deliver). For text clearance, use
[`tsdraft render plan.ts --ratio 480 --over survey.dxf`](command.md#the-json).

To change a firm's DXF or DWG, write an edit file.

If a drawing needs an unsupported feature, say so. Do not imitate it with something that will
mislead
whoever opens the file.

If the user enabled [agent feedback](command.md#agent-feedback), report where tsdraft got in your
way with the `feedback` tool or `tsdraft feedback`. Tell the user the report's ID.
