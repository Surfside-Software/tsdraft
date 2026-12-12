# A guide for agents

tsdraft writes 2D CAD drawings from TypeScript. You write a drawing file, a program that calls a
builder; tsdraft checks it against the rules CAD programs enforce, shows it to you as pictures in
under a second, and writes it as DXF. This page is what every drawing needs. Read the page the
table below names only when the task needs it. The pages are beside this one, in
`node_modules/tsdraft/docs/`, and at [tsdraft.com/docs](https://tsdraft.com/docs).

## Start with the task

| Task                                                      | Start with                                                                                              | Page                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A sheet: border, title block, viewports, notes            | [`examples/site-plan.ts`](https://github.com/Surfside-Software/tsdraft/blob/main/examples/site-plan.ts) | [Sheets](#a-sheet), [layouts.md](layouts.md), [title-blocks.md](title-blocks.md) |
| A firm's layers, pens, text roles, scales                 | `defineStandard({ extends: BUILT_IN_STANDARD, ... })`                                                   | [standard.md](standard.md)                                                       |
| Notes of more than one line, lists, columns               | `d.paragraph`, `list`, `measureParagraph`                                                               | [paragraphs.md](paragraphs.md)                                                   |
| Text that must fit a box or a cell                        | `measureText`                                                                                           | [text.md](text.md)                                                               |
| Dimensions                                                | `d.dimensionStyle`, then `d.linearDimension`                                                            | [dimensions.md](dimensions.md)                                                   |
| Callouts that point at something                          | `d.leaderStyle`, then `d.leader`                                                                        | [leaders.md](leaders.md)                                                         |
| A schedule or a legend                                    | `d.tableStyle`, then `d.table`                                                                          | [tables.md](tables.md)                                                           |
| A symbol that repeats, attributes                         | `d.block`, `d.attribute`, `d.insert`                                                                    | [blocks.md](blocks.md)                                                           |
| Arcs in a polyline, wide or rounded lines, clouds, donuts | `d.polyline(points, closed, { bulges, width, radius })`, `d.cloud`                                      | [polylines.md](polylines.md)                                                     |
| Ellipses, splines, points                                 | `d.ellipse`, `d.spline`, `d.point`                                                                      | [curves.md](curves.md), [points.md](points.md)                                   |
| Hatches, gradients, wipeouts, masks                       | `d.hatch`, `d.wipeout`                                                                                  | [fills.md](fills.md)                                                             |
| Lettered linetypes, such as a water line                  | `parseLinetypes(text)`                                                                                  | [layouts.md](layouts.md#linetypes-on-a-sheet)                                    |
| Colors, transparency                                      | `color`, `transparency` options                                                                         | [colors.md](colors.md), [transparency.md](transparency.md)                       |
| Raster images, a PDF page under the drawing               | `d.image`, `d.underlay`                                                                                 | [images.md](images.md), [underlays.md](underlays.md)                             |
| Another drawing's DWG as a reference                      | `d.xref`, then `d.insert`                                                                               | [xrefs.md](xrefs.md)                                                             |
| A building kept out of its setbacks                       | `export const intent`                                                                                   | [intent.md](intent.md)                                                           |
| Read a firm's DXF or DWG, or what a sheet shows           | `tsdraft shows <file> --sheet <layout>`, `readDXF`                                                      | [reading.md](reading.md)                                                         |
| Change a firm's drawing                                   | An edit file and `tsdraft write`                                                                        | [editing.md](editing.md)                                                         |
| Plot to PDF                                               | `render` with `pdf`                                                                                     | [plotting.md](plotting.md)                                                       |
| Every rule `lint` holds                                   | The diagnostic's `rule`                                                                                 | [rules.md](rules.md)                                                             |
| The command, the MCP tools and the JSON in full           | `tsdraft --help`                                                                                        | [command.md](command.md)                                                         |

## Setup

The command needs Node 22.18 or later, which runs the drawing file by stripping its types. It has
been run on Linux only.

```sh
npm init -y
npm pkg set type=module
npm i -D tsdraft typescript @types/node
```

`npm init` writes `"type": "commonjs"`, and Node then refuses the file's `import`, so the second
line matters; a file named `.mts` works without it. Save this `tsconfig.json`, so `tsc` checks
the rules tsdraft holds as types:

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

Use only TypeScript that can be erased: no enums, namespaces or parameter properties. Import your
own files with their `.ts` extension.

With MCP, connect the server from the project's folder; paths in its tools are from there. In
Claude Code: `claude mcp add tsdraft -- npx tsdraft mcp`. It serves this page as the skill
`draw`. Without MCP, the command runs the same loop from the shell.

## A drawing file

A drawing file is a TypeScript module whose default export is a drawing, or a function that
returns one. Save this as `plan.ts`:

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

- Coordinates are in drawing units, Y up. Angles are degrees counterclockwise from +X. A color is
  an index from 1 to 255, a lineweight is in millimetres.
- What is drawn inside a `layer()` callback goes on that layer.
- An `id` names an entity you will want to find again: 1 to 64 letters, digits, `.`, `-` and `_`,
  once in a drawing. A diagnostic about the entity carries it.
- A point is `readonly [x, y]`. Written into a call, `[0, 0]` is one; held in a variable it becomes
  `number[]`, which the compiler refuses. Hold a point `as const`, and options with
  `satisfies TableOptions` (or the type they go to), never a cast.
- Size every text height, symbol, gap and the linetype scale in model space with `fromPaper` from
  one `view`, never as a bare number of drawing units, so annotation keeps its plotted size when
  the scale changes. On a layout, lengths are on the paper already.
- Under a standard, one view can be shown by several viewports, such as a plan split across
  sheets. Annotation drawn for the view shows in each of them.
- Never guess how long a text is: `measureText({ value, height, font }).length` gives the length it
  plots at. A capital of `txt.shx`, the font of the `Standard` style, is far wider than most screen
  fonts, so a note sized by eye runs long. A note of more than one line is one `d.paragraph`,
  which wraps at its width; never break it into texts of one line. Space the lines of a column of
  texts one and a half text heights apart or more.
- Draw a dimension, a leader, a table and a repeated symbol as that object, never from lines and
  text: a drafter who opens the file must be able to edit it as one.

## The builder's calls

Each row is a call that builds, in order, for a drawing in feet with no standard. Under a
standard, a text's `role` takes the place of `height` and `style`, a view's the place of `ratio`, a
sheet format's the place of `paper`, and the style calls are refused, as
[standard.md](standard.md#what-the-builder-refuses) says. Each call returns the builder, but
`d.build()`, which returns the drawing, and `d.view()`, which returns the view to name. An option
a call takes is a key of the type named in the call's declaration, in
`node_modules/tsdraft/dist/drawing.d.ts`. One the type lacks is ignored when the file runs, so run
`render` with `check` after a new call.

| Call                                                                                                                                                                                                                      | Draws                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `d.layer("C-ROAD", { color: 1, linetype: DASHED }, () => d.line([0, 0], [40, 0], { id: "cl" }))`                                                                                                                          | a layer, and what its callback draws on it                            |
| `d.polyline([[0, 5], [10, 5], [10, 15]], false, { bulges: [0.4, 0], width: 0.2 })`                                                                                                                                        | `closed` second, true or false; options third                         |
| `d.rect([0, 20], 20, 10, { radius: 1 })`                                                                                                                                                                                  | a closed rectangle from its lower-left corner                         |
| `d.circle([30, 25], 2)`                                                                                                                                                                                                   |                                                                       |
| `d.arc([30, 25], 4, 0, 90)`                                                                                                                                                                                               | counterclockwise from the start angle. An end of 360 is stored as 0   |
| `d.ellipse([45, 25], [4, 0], 0.5)`                                                                                                                                                                                        | by the end of its major axis and the ratio                            |
| `d.spline([[0, 40], [5, 43], [10, 40]])`, `d.controlSpline([[0, 45], [3, 48], [7, 48], [10, 45]])`                                                                                                                        | through fit points, or by control points                              |
| `d.point([12, 40])`, `d.donut([14, 40], 0.5)`                                                                                                                                                                             |                                                                       |
| `d.cloud([[20, 40], [30, 40], [30, 46], [20, 46]], { arc: 1 })`                                                                                                                                                           | a revision cloud around an outline                                    |
| `d.hatch([[35, 40], [45, 40], [45, 46]])`, `d.wipeout([[50, 40], [55, 40], [55, 44]])`                                                                                                                                    | a fill, drawn before the lines over it; a mask                        |
| `d.text([0, 50], "LOT 12", { height: 0.9375 })`                                                                                                                                                                           | one line of text                                                      |
| `d.paragraph("VERIFY ALL DIMENSIONS IN THE FIELD.", { at: [0, 60], width: 12, height: 0.9375 })`                                                                                                                          | notes that wrap, from the upper-left corner                           |
| `d.textStyle({ name: "NOTES", font: "Arial" })`                                                                                                                                                                           | a text style; `style: "NOTES"` uses it                                |
| `d.linetype({ name: "FENCE", pattern: [1, -0.5] })`                                                                                                                                                                       | a linetype: hold the definition in a `const`, give that as `linetype` |
| `d.block("TREE", {}, () => { d.circle([0, 0], 1); d.attribute("TAG", [0, 1.2], { value: "T-0", height: 0.3 }); })`                                                                                                        | a symbol, in its own coordinates                                      |
| `d.insert("TREE", [60, 5], { scale: 5, attributes: { TAG: "T-1" } })`                                                                                                                                                     | a block placed                                                        |
| `d.xref("BASE", "base.dwg")`, then `d.insert("BASE", [0, 0])`                                                                                                                                                             | another DWG, placed as a block                                        |
| `d.dimensionStyle({ name: "PLAN", textHeight: 3 / 32, arrowSize: 1 / 16, extensionOffset: 1 / 16, extensionBeyond: 1 / 8, textGap: 1 / 16, precision: 1, scale: 10 })`                                                    | sizes on paper, times `scale`, here `fromPaper(1, "in", view)`        |
| `d.linearDimension([0, 20], [20, 20], [0, 17], { style: "PLAN" })`                                                                                                                                                        | the third point is on the dimension line                              |
| `d.alignedDimension([0, 20], [20, 30], 3, { style: "PLAN" })`                                                                                                                                                             | along the two points, `offset` away                                   |
| `d.radiusDimension([30, 25], [32, 25], { style: "PLAN" })`, `d.diameterDimension([30, 25], [32, 25], { style: "PLAN" })`                                                                                                  |                                                                       |
| `d.joggedRadiusDimension([0, 0], [30, 40], [20, 20], [24, 30], { style: "PLAN" })`                                                                                                                                        |                                                                       |
| `d.angularDimension([0, 0], [10, 0], [0, 10], [5, 5], { style: "PLAN" })`                                                                                                                                                 | at `vertex`, its arc through the last point                           |
| `d.arcLengthDimension([30, 25], 4, 0, 90, [34, 29], { style: "PLAN" })`                                                                                                                                                   |                                                                       |
| `d.ordinateDimension([10, 5], [10, -5], { style: "PLAN", axis: "x" })`                                                                                                                                                    | the X or Y of a point from `origin`                                   |
| `d.leaderStyle({ name: "NOTE", textHeight: 3 / 32, arrowSize: 1 / 8, landing: 1 / 8, gap: 1 / 16, scale: 10 })`                                                                                                           | as for a dimension style                                              |
| `d.leader(["EXISTING TREE", "TO REMAIN"], { style: "NOTE", at: [70, 20], to: [60, 5] })`                                                                                                                                  | a note pointing at `to`; shafts meet at `at`                          |
| `d.tableStyle({ name: "SCHEDULE", textHeight: 0.1 })`                                                                                                                                                                     |                                                                       |
| `d.layout("A-101", { paper: "ARCH D" }, (sheet) => { d.table({ style: "SCHEDULE", at: [28, 22], columns: [0.6, 2], rows: [["D1", "SOLID CORE"]] }); sheet.viewport([1, 2], 26, 21, { center: [30, 30], ratio: 120 }); })` | a sheet, in inches, and what it holds                                 |
| `d.build()`                                                                                                                                                                                                               | the drawing, which the file exports                                   |

Under a standard, `d.view(id, { scale })`, `sheet.zone(name)` and `sheet.titleBlock(fields)` lay
out a sheet, as [A sheet](#a-sheet) says. `d.image(path, at, options)` and `d.underlay(path, at,
options)` place a file, and `d.patterns(text)` reads the firm's pattern file: see their pages in
the first table.

## The loop

Write and edit the drawing file with your own file tools, then:

1. Check and build it in one call, and read the brief.

   | With MCP                                                                     | Without MCP                                                 |
   | ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
   | the `render` tool, `{ "file": "plan.ts", "check": true, "dxf": "plan.dxf" }` | `npx tsdraft render plan.ts --brief --check --dxf plan.dxf` |
   | the first pictures come as images                                            | open each PNG at its path in `pictures`                     |

   `check` runs the project's `tsc` beside the build. tsdraft holds the rules CAD programs enforce
   as types, so a wrong argument or a misspelt option is a compile error there, with the type it
   expects; the build only strips the types, and drops an option the type lacks. `dxf` writes the
   DXF when the build has no lint errors, even with a `tsc` error: read `typescript.ok` too. For
   the file above the brief is this:

   ```json
   {
     "ok": true,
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
     "pictures": [{ "shows": "model", "svg": "out/plan.svg", "png": "out/plan.png" }],
     "dxf": "plan.dxf",
     "typescript": { "ok": true, "diagnostics": [], "more": 0 }
   }
   ```

   `code` is 0 when it built with no errors, 2 when `lint` or `tsc` reported errors, and 1 when
   the build failed, with `error.at` the line to fix; the command exits with it. `ok` false means
   the file gave no drawing to read. Fix the errors first, each at the call or line its `at`
   names. `rules` counts every diagnostic and `more` says how many the brief leaves out. The end
   of what the drawing file printed, a check of your own with `console.warn` among it, comes as
   `log`, which the brief leaves out when the file printed nothing.

2. Look at the pictures. Each sheet that holds something comes before model space. The brief
   says whether the drawing breaks a rule; only the picture shows whether it is the drawing you
   meant. On a sheet, look for text the viewport frame cuts, upside-down labels (see
   [`uprightTurns`](editing.md#upright-labels)), and additions that clash with what the viewport
   shows.
3. Look closer. A whole ARCH D sheet at 1600 pixels draws 3/32" text 4 pixels high, too small to
   read. Build again with `view` (`--view x0,y0,x1,y1`), the rectangle from its lower-left to its
   upper-right corner, a diagnostic's `bounds` a little larger, and `layout` (`--layout`) for a
   rectangle of a sheet in paper units. Read the title block and the notes this way. A diagnostic
   inside a block has its bounds in the block's own coordinates, which no view draws.
4. Repeat.

The pictures are the drawing as it plots, on a dark background: a layer that is off, frozen or
set not to plot is left out, and `drawNoPlot` draws the ones set not to plot. A text is as long and its capitals as
tall in the PNG as on the plot, so a text that runs past a line there runs past it on paper; only
the letters' shapes differ, since an SHX font is drawn in a typeface of the renderer's.

With MCP, `execute` runs a JavaScript program over builds and answers with only what it returns.
Use it for what the brief leaves out, such as each insert, dimension or viewport, and to run a
whole turn of the loop in one call when you know the change:

```js
edit({ file: "plan.ts", find: "d.line([50, 30], [50, 30]", replace: "d.line([50, 30], [50, 25]" });
const types = await check();
if (!types.ok) return types.diagnostics;
const s = await render("plan.ts", { pngs: 1, dxf: "plan.dxf" });
show(s.outputs.layouts[0]?.png ?? s.outputs.png);
return brief(s);
```

Without MCP, `npx tsdraft render plan.ts` with no `--brief` prints the whole build as JSON, which
[command.md](command.md#the-json) describes; read it with a program rather than by eye.

## Check each change

| The change                 | Check it with                                                                     | What the check does not establish                                   |
| -------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| A new call or new options  | `check`                                                                           | That the value is the one you meant                                 |
| Any edit                   | The brief: `code`, then each diagnostic                                           | That the drawing is the one meant: a clean build is only valid      |
| Geometry, sizes, positions | The brief's `extents`, and the picture                                            | A measurement: read it from the code or with `execute`, not by eye  |
| Text, notes, a title block | The `text-` warnings, then a `view` of each at full size                          | That the wording is right                                           |
| A sheet                    | The sheet's picture (step 2 above) and each viewport's `shows` in the whole build | That linetypes look right in model space: judge dashes on the sheet |
| What the drawing holds     | `execute` (MCP) or the whole JSON: inserts, attributes, dimensions, layouts       |                                                                     |
| The DXF you hand over      | Writing it: `toDXF` refuses a drawing with lint errors                            | How a CAD program draws it beyond the rules tsdraft holds           |

A `text-` warning is about a text as it plots: it lies over another text, a leader passes
through it, it runs past the border, cell or room it starts in, or it runs off the paper. Fit it
with `measureText`. The render of an edit file gives these for what the edit adds or moves,
against the firm's text and leaders and its own, and never for the firm's own; give the edit's
source the sheet's `ratio`, as 240 for 1" = 20', and they hold each note and leader 1/32 in on
paper clear of text, leaders and linework, as [editing.md](editing.md) says. On a crowded sheet,
let `drawCallouts` place the notes clear by those rules
([editing.md](editing.md#callouts-placed-clear)). Keep its default reach of 3 in on paper, and
raise `reachInches` only for a callout that comes back `no-room`, never for the whole call. A
callout that comes back `work-limit` needs a call with fewer callouts, or a reach raised only for
the ones that need it. A `footprint-`
warning says a building crosses a setback. When the model is small and far from the origin, the
build warns `picture-far-from-origin`: look at it with `view`, which draws true anywhere.

## A sheet

A drawing has two spaces, and each thing goes in one of them:

- **Model space** holds what is real, at its real size: the site, the building, and the
  annotation read in the plan, such as dimensions and labels, sized with `fromPaper` for the
  ratio of the viewport that shows it.
- **A layout** is a sheet of paper, in inches: the border, the title block, the notes, the legend,
  each view's title, the north arrow and the graphic scale, each at the size it plots.

Never draw the sheet in model space, scaled up around the plan: a drafter who opens the file finds
the notes many times their size, and no sheet to plot. Start a sheet from
[`examples/site-plan.ts`](https://github.com/Surfside-Software/tsdraft/blob/main/examples/site-plan.ts)
in the tsdraft repository, `../examples/site-plan.ts` from this page in a copy of the repository,
and change its import `"../src/index.ts"` to `"tsdraft"`. It is drawn
to a standard: a text names a `role`, which gives its style and height; each drawing on the sheet
is a view, `d.view("plan", { scale: "1in-10ft" })`, that its annotation names; its layout takes a
`sheetFormat`, and `sheet.titleBlock()` places the border and the title block. Under a standard a
layer, role or scale the standard lacks is a compile error: add it to `defineStandard`, never draw
around it.

- `sheet.viewport(corner, width, height, { center, ratio })` shows model space on the paper;
  `ratio` is the one `fromPaper` takes, 120 for 1" = 10'. Put it on a layer that does not plot
  unless its border should plot.
- Each drawing on a sheet is a view of its own, in a part of model space of its own, far enough
  from the others that no viewport takes in another's drawing.
- In a drawing with a layout, `linetypeScale` is a length of paper.
- Keep a border inside the paper.

[layouts.md](layouts.md) has papers, viewports and the page setup, and
[standard.md](standard.md) the standard.

## Hand it over

- **The DXF:** `npx tsdraft render plan.ts --dxf plan.dxf`, or `dxf` in the `render` tool, writes it
  when the build has no lint errors. In a script, `writeFileSync("plan.dxf", toDXF(drawing))`;
  `toDXF` throws a `DrawingError` that lists the errors.
- **The sheets as PDF:** `pdf: true` (`--pdf`) writes the set as `plan.pdf`, a page for each layout
  in order, and each sheet as `plan.layout-<layout>.pdf`, with its TrueType fonts embedded.
- **A change to a firm's drawing:** an edit file, in the same loop: `dxf` writes the edited copy of
  a DXF once `tsdraft write`'s checks pass, and replaces only a copy tsdraft made, which
  `.tsdraft-write.json` in the path's folder lists, never the firm's file.
  `npx tsdraft write rev-1.edit.ts` writes a DWG's copy, and `--in-place` writes into the firm's
  file and keeps the old one as `<name>.bak`. See [editing.md](editing.md).
- **A person watching:** run `npx tsdraft dev plan.ts` in the background and give them the address
  it prints, `http://127.0.0.1:4610` unless the port is taken. The page redraws on each save. A
  line they paste from it is a reference: `plan.ts:42:7 entities[12]` names the call that drew
  what they clicked, which is the line to edit, and `view [x0, y0, x1, y1]`, with
  `layout "<name>"` on a sheet, is a box to give render's `view` and `layout`.

Say what you made, which checks ran and what they showed, and what no check covered.

## What tsdraft cannot draw yet

- A block read from another file. An xref references a whole DWG, and the pictures draw it only
  from a drawing the file exports as `xrefs`: see [xrefs.md](xrefs.md).
- Attributes that are hidden or constant.
- A viewport that is not a rectangle.
- A paper other than `ARCH A`–`E` and `ANSI A`–`D`, landscape; a paper in portrait; a page setup
  for another plotter.
- The spacing of characters in a paragraph, `\T`, and an overline, `\O`.
- A color of a color book.
- DWG files: tsdraft writes DXF. It reads a DWG only through a reader package installed beside it.
- A new drawing drawn over a read one: the drawing takes nothing from the read, and its pictures do
  not show it. `drawCallouts` places its notes clear of the read
  ([editing.md](editing.md#notes-over-a-file-you-do-not-deliver)), and
  `tsdraft render plan.ts --ratio 480 --over survey.dxf` holds its text clear of it, as
  [command.md](command.md#the-json) says. To change a firm's DXF, write an edit file.

When a drawing needs one of these, say so. Do not imitate it with something that will mislead
whoever opens the file.

When the user has turned on [agent feedback](command.md#agent-feedback), report where tsdraft got
in your way with the `feedback` tool or `tsdraft feedback`, and tell the user the report's id.
