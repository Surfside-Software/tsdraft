# The `tsdraft` command

Use `tsdraft` to preview a drawing, check it or write a file. Install the package in your project
and run the commands from there.

| I want to                           | Start with                                                            |
| ----------------------------------- | --------------------------------------------------------------------- |
| Build once and see the checks       | [`tsdraft render`](#render-a-drawing)                                 |
| See each change as I save           | [`tsdraft dev`](#start-a-live-preview)                                |
| Find what appears on one sheet      | [`tsdraft shows`](#inspect-a-sheet)                                   |
| Write an edited copy                | [`tsdraft write`](#writing-an-edited-copy)                            |
| Connect an agent                    | [`tsdraft mcp`](#the-mcp-server) and the [guide for agents](guide.md) |
| Look up a builder call offline      | [`tsdraft docs`](#look-up-a-call)                                     |
| Parse a build or diagnose a failure | [The JSON](#the-json)                                                 |

## Before you run a file

**Only build files you trust.** Each build starts a new child process with your permissions and
environment. This isolates crashes and reloads the current code. It does not sandbox that code.

- Use Node.js 22.18 or later for the CLI. Node strips the types from the drawing file. Older
  versions report the requirement. The library itself runs on Node 22.
- Use `"type": "module"` in `package.json` for a `.ts` drawing. If `npm init` set the type to
  `"commonjs"`, use `.mts` or change the type so Node accepts `import`.
- The CLI has been tested only on Linux.

Run `tsdraft` to list commands, `tsdraft render --help` for options and `tsdraft docs command` for
this page offline.

## A drawing file

Save this example as `plan.ts` in a module project. The default export can be a `Drawing` or a
synchronous or asynchronous function that returns one. The same example is in
[`cli/examples/lot.ts`](../cli/examples/lot.ts).

```ts
import { createDrawing, PHANTOM } from "tsdraft";
const d = createDrawing({ units: "ft", linetypeScale: 4 });
d.layer("C-PROP", { color: 7, linetype: PHANTOM, lineweight: 0.35 }, () =>
  d.rect([0, 0], 100, 140),
);
export default d.build();
```

In the same folder, install the command and build the file. Start the preview to see each change
as you save, without opening a CAD program.

```sh
npm i -D tsdraft
npx tsdraft render plan.ts
npx tsdraft dev plan.ts
```

Two optional exports add checks to every build.

- [`intent`](intent.md) describes constraints such as the setbacks around a footprint.
- [`standard`](standard.md#the-command) names the firm's drawing standard.

A build that exceeds `--timeout` fails. The default is 10 seconds and the maximum is 2147483647
ms.

## Commands

### Look up a call

`tsdraft docs` works offline and prints Markdown. You need neither a drawing nor an installed copy
of TypeScript.

| Command                                                            | Result                                             |
| ------------------------------------------------------------------ | -------------------------------------------------- |
| `tsdraft docs`                                                     | Guide sections and builder calls                   |
| `tsdraft docs setup`                                               | One section of the installed guide                 |
| `tsdraft docs guide`                                               | The whole guide                                    |
| `tsdraft docs linearDimension` or `tsdraft docs d.linearDimension` | Arguments and options, including inherited options |
| `tsdraft docs sheet.viewport`                                      | The same information for a sheet method            |

The tables use this build's R2018 types and comments. A dash means the column forbids the option.
“Required” means the type requires it. Other options depend on the drawing. Under a standard, for
instance, a dimension in model space needs a view. A dimension on paper takes none.

If the builder reports `unknown-option`, check the top-level keys, even in objects passed through
a variable. The error names the command for that call's table. Check your particular call with the
project's type checker and `render`.

### Find the model height for a printed note

For a 3/32 in note at the built-in scales, run `tsdraft docs text-sizes`. To use your drawing's
scales and minimum instead, follow these steps.

1. Save the full report with `tsdraft render plan.ts > report.json`.
2. Run `tsdraft docs text-sizes report.json`. It reads `drawing.textSizes` without rebuilding.
3. Use the largest ratio that shows the text. Each viewport ratio and any `--ratio` value appears
   once.

| Condition                 | Which minimum applies                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Checked standard          | `minTextHeight` in the standard's paper units, at full size. A role can set its own minimum.                                    |
| Standard with `issueSize` | `issuedMinimum` gives the printed general minimum. Half-size printing halves it. Model heights stay the same.                   |
| No standard               | `render` warns if letters from a drawing script print below 3/32 in on a layout, in a viewport that shows them or at `--ratio`. |

A read or edit has no table. Neither does a build with an invalid or unchecked standard, or a
library too old to convert a paper length.

### Render a drawing

`tsdraft render <file>` builds once. It runs `lint` with any exported `standard`, checks text with
`inspectText` and runs `checkIntent` when the file exports `intent`. It writes pictures and prints
one JSON object.

| Option                                      | What changes                                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--out <dir>`                               | Write pictures here instead of `out/` beside the input file.                                                                                                       |
| `--width <px>`                              | Change the PNG width from 1600 px.                                                                                                                                 |
| `--draw-no-plot`                            | Include layers marked not to plot. Also works with `dev`.                                                                                                          |
| `--view x0,y0,x1,y1`                        | Write just [one rectangle](#a-closer-look) of the drawing.                                                                                                         |
| `--layout <name>`                           | Use sheet coordinates for `--view`.                                                                                                                                |
| `--reader <package or dir>`                 | Select a DWG reader for [an existing file](#open-a-dxf-or-dwg).                                                                                                    |
| `--timeout <ms>`                            | Set the build time limit, normally 10000 ms.                                                                                                                       |
| `--pdf`                                     | [Plot the sheets](#plot-pdf-files) and the set.                                                                                                                    |
| `--drawing-json`                            | [Save the complete drawing as data](#save-the-drawing-as-json).                                                                                                    |
| `--dxf <path>`                              | [Write a DXF](#write-a-dxf) or an [edited copy](#write-an-edited-dxf).                                                                                             |
| `--brief`                                   | Print [a shorter report](#read-a-brief-report).                                                                                                                    |
| `--check`                                   | [Type-check the project](#check-types) alongside the build.                                                                                                        |
| `--ratio <n>`                               | Check text at this [viewport ratio](#find-the-model-height-for-a-printed-note).                                                                                    |
| `--over <file.dxf>`, `--over-skip <layers>` | [Check annotations over another drawing](editing.md#notes-over-a-file-you-do-not-deliver). Use `--over-skip` only with `--over`, with comma-separated layer names. |
| `--leader-layers <layers>`                  | Treat lines on these comma-separated layers as leaders.                                                                                                            |

#### Find the current pictures

Read the paths in `outputs`. By default, `plan.ts` produces `out/plan.svg` and `out/plan.png`. For
a DXF or DWG, the name keeps its extension if another drawing file, DXF or DWG shares the base
name in that folder. For example, `plan.ts` and `plan.dxf` produce `plan.svg` and `plan.dxf.svg`.

The command writes each picture to a temporary file beside the destination, then renames it.
Readers get a complete file. A link at the destination gets replaced.

| Output location              | What happens to a picture skipped on this run                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| Default `out/`               | The command removes stale pictures, including after a failed build or a missing PNG renderer. |
| Default `out/` with `--view` | Only the previous view is removed. The whole pictures stay.                                   |
| A folder set with `--out`    | Files stay untouched. Check `outputs` for `null`.                                             |

Pictures use plot colors. Dark pens can look faint against the dark preview. Layers that are off,
frozen or set not to plot are normally absent.

#### Exit codes and streams

| Code | Meaning                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------ |
| `0`  | The drawing built without lint errors.                                                           |
| `1`  | The build failed before lint could report, or a picture or standard output could not be written. |
| `2`  | The checks reported errors. Inspect the diagnostics and, with `--check`, the TypeScript result.  |
| `64` | Wrong usage. The message and help hint go to standard error.                                     |

Standard output stays available for JSON. The command waits for its output to finish. A write
failure such as a full disk goes to standard error. If a reader such as `head` closes the pipe
early, `render` ends quietly with its own exit code. Failure of standard error alone has the same
effect.

`tsdraft dev` normally serves until you stop it. If its log reader closes the pipe, it exits 0
without writing more to standard error. Other failures on standard output end the server with code
1 and a message on standard error. Failure of standard error alone leaves it serving.

### Open a DXF or DWG

Pass the file directly to `render` or `dev`. Both read geometry within the
[reader limits](#reading-drawing-files) and draw
[model space and each layout](reading.md#the-picture-of-a-read-file). They look for images,
underlay pages and shape files relative to the input file's own folder.

Use `--reader <package or folder>` to select a DWG reader. A `read-picture` warning identifies a
difference between the preview and the file. The build gets at least 150 seconds for the read.

### Preview an edit

Pass a file that exports `editDrawing(...)` as its default. Both `render` and `dev` use
`editedRead` to show model space and each layout as they will plot after the edit.

**Check the hash first.** If the source SHA-256 differs, the picture shows the unchanged source
and the report includes `edit-hash`. Diagnostics from `lintEdit` appear first in `diagnostics`.
Its errors give exit code 2.

#### Read the change picture

| Item                        | Appearance                                                     |
| --------------------------- | -------------------------------------------------------------- |
| Unchanged                   | Faint                                                          |
| Erased                      | Red dashes at the old position                                 |
| Moved, stretched or changed | Amber dashes at the old position, full strength at the new one |
| Copied or added             | Full strength                                                  |

Find these files in `outputs.changes`. Model space uses `<name>.changes.svg` and `.png`. Each of
the file's own sheets uses `<name>.layout-<layout>.changes.svg` and `.png`.

For an edit to a model file, `sheets` can name other sheets that reference it. Each preview
substitutes the edited read for the xref. In `outputs.layouts` look for
`<sheet's file name>/<layout>` and the sheet's `file`. Use that same name with `--view` and
`--layout`.

#### Files and time limits

- The [read cache](#the-read-cache) respects the edit's `only`. The picture uses the file's own
  pens and the xrefs, images and pages beside it.
- A third parameter on the edit function receives the xref reads. This also works in `write`.
  Another file format needs its reader to preview an edit.
- The reads get the same allowance as a build of the source file, at least 150 seconds. The rest
  of the build has the usual `--timeout`. In [`write`](editing.md#tsdraft-write), reads share the
  edit process's time instead.

See the [edit preview](editing.md#the-preview) for the full workflow.

### Plot PDF files

Use `--pdf` on a drawing with layouts. It cannot be combined with `--view` or `--draw-no-plot`.
Without `--pdf`, every PDF field is `null`.

| What to open                      | Filename                     | Report field            |
| --------------------------------- | ---------------------------- | ----------------------- |
| One sheet                         | `<name>.layout-<layout>.pdf` | `outputs.layouts[].pdf` |
| Set, one page per layout in order | `<name>.pdf`                 | `outputs.pdf`           |

Each PDF uses the same sheet picture as the PNG. The plotter embeds just the letters used from
each TrueType file. See [Plotting](plotting.md).

- `pdfFonts` lists each face by its PostScript name, such as `ArialMT` or `LiberationSans`. For
  SHX or a missing TrueType file, it lists `Helvetica`, `Times-Roman` or `Courier`. These faces
  are not embedded.
- `pdfMissing` lists characters those faces lack. They print as `?`.
- A sheet that fails to plot has a `null` PDF and a reason in `pdfError`. The set is skipped.
  Processing continues with the same exit code.

The command skips plotting when `drawing.omitted` lists objects rejected by `lint`. Plots run one
at a time, each in its own process with a two-minute limit.

### Save the drawing as JSON

**Check the contents before sharing.** Even with `--view`, `--drawing-json` saves the whole
drawing, including file paths, notes and title block fields.

Use `outputs.drawingJson` to find `<name>.drawing.json`. It contains the default export as data,
without its source code. The same drawing produces the same bytes, so you can store it, compare
builds or pass it to another converter.

The copy of tsdraft imported by the drawing uses `toJSON` to write canonical JSON. The command
writes a temporary file beside the destination, then renames it. `fromJSON` reads it back as the
same drawing.

#### Conditions for a reusable file

The command saves a drawing only if all four conditions hold.

1. The build has no errors and `lint` checked the whole drawing without `check-capped`.
2. The drawing contains only plain data. It has no getter, proxy, symbol key, class instance,
   field missing from `Object.keys` or extra property on a list. JSON could lose these or capture
   just one reading.
3. Every image, underlay, xref and linetype shape file stays inside the project, both as written
   and through every link. This applies whatever the imported library calls a mark's shape.
4. The drawing's copy of tsdraft reads the bytes with `fromJSON` and writes them back unchanged
   with `toJSON`.

Resolve paths from the drawing file's folder. The project root is the nearest enclosing folder
with a `package.json`, or the drawing file's folder if none exists. Absolute paths, drives and
URLs such as `file:` and `https:` are refused.

#### Missing JSON and cleanup

- For a failed condition, DXF, DWG, edit file or failed build, `outputs.drawingJson` is `null`.
  Read `outputs.drawingJsonError`. The build's exit code stands unless the file cannot be written,
  which exits 1.
- **With the flag**, a run that writes no JSON removes an earlier `<name>.drawing.json`, even in a
  custom `--out` folder.
- **Without the flag**, both fields are absent and cleanup touches only the default `out/` folder.

Use the version of tsdraft that wrote the file or a later version that still reads its format.
Since 0.6.0, `fromJSON` refuses the old `shape` key of a linetype mark. The current key is
`glyph`.

### Write a DXF

**Use a dedicated output path.** When a drawing builds but reports an error, the command removes
the file at that path to prevent stale output. If the build fails outright, it leaves the path
alone.

Pass `--dxf <path>` relative to the working folder. Use a `.dxf` extension and a destination that
cannot lead back to the drawing file. A DXF or DWG input cannot be converted this way.

| Result                                     | What to check                                                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Error-free build with complete lint checks | `outputs.dxf` names the file. The imported library writes it with `toDXF`, first to a temporary name, then by renaming it. |
| No DXF written                             | `outputs.dxf` is `null`. Read `outputs.dxfError`. A run that would exit 0 exits 1 instead.                                 |
| Write failure                              | Exit 1. Otherwise the build determines the exit code.                                                                      |
| No `--dxf` flag                            | Both fields are absent.                                                                                                    |

### Write an edited DXF

For an edit file, `--dxf <path>` uses the same checks and writes the same bytes as
[`tsdraft write`](#writing-an-edited-copy). The build must report no error and finish writing its
other outputs first. The changed-sheet previews used for checking are discarded. Use the change
picture to inspect the edit.

#### When replacement is allowed

The destination folder's `.tsdraft-write.json` must list the existing copy with its current bytes.
Both commands record their copies there, so either can replace the other's unchanged output. A
render leaves any earlier pictures from `tsdraft write --out` alone.

The command refuses to replace an unlisted or unreadable file, a modified copy, a link, the source
or a sheet named by the edit. A link or other non-record at the record path also prevents writing.

#### If the copy fails

1. Read `outputs.dxfError`. A refusal exits 1. The source, SHA-256 and edit on **every** load must
   match the build. The source path must still lead to the same file.
2. If no copy was written, the destination is unchanged. If the copy succeeded but saving its
   record failed, the file remains and a later write will refuse to replace it.
3. For a DWG edit, use the command in `outputs.dxfError`. The copy keeps the source format. It
   goes into an output folder beside the edit file. Use `--out <another folder>` if the
   destination would be the source.

`tsdraft write` also accepts multiple edits as one job. Its explicit `--in-place` mode writes into
the firm's file.

### Read a brief report

`--brief` prints the [MCP render brief](#the-mcp-server) with paths relative to the working
folder. It gives the build result, exit code, counts, totals by rule, the first 12 diagnostics and
each picture's path. It changes neither the exit code nor the files written.

### Check types

`--check` runs the project's own `tsc --noEmit` alongside the build. It searches from the
drawing's folder up to the nearest `package.json` for the closest `tsconfig.json`.

**Check the whole project.** An error in another file counts. A TypeScript error changes an
otherwise successful exit from 0 to 2. Type checking also catches unsupported options that a
runtime call can ignore.

| Field                    | Meaning                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `typescript.ok`          | Whether type checking passed                                                                           |
| `typescript.diagnostics` | All diagnostics with absolute file paths, or the first 12 in the brief with `at` as `file:line:column` |
| `typescript.more`        | Count omitted from the brief                                                                           |
| `typescript.error`       | Why the check could not run, such as a missing TypeScript install or `tsconfig.json`                   |

### Start a live preview

Run `tsdraft dev <file> [--port <n>]`. Open the printed address. The default is
`http://127.0.0.1:4610` or the next free port.

| When you save                                                                                  | Rebuild? |
| ---------------------------------------------------------------------------------------------- | -------- |
| The drawing or an imported file, even outside the project                                      | Yes      |
| A missing import you just created                                                              | Yes      |
| A linked workspace package under `node_modules` or a symlink's target, including package links | Yes      |
| An installed package under `node_modules` or a file read with `fs`                             | No       |

While a build runs, the status reads “building N…”. On failure, the page dims the last good
drawing and shows the error.

#### Find the call behind a mark

- Pan, zoom and toggle layers. The page marks layers that are off, frozen or set not to plot.
  Their entities are normally hidden.
- Click a diagnostic to locate its entity and the call that drew it.
- Click an entity or viewport border to copy its reference. If the browser blocks copying, select
  the line the page shows.
- Shift-drag to copy `view [x0, y0, x1, y1]` for `render --view`. On a sheet, the box uses paper
  units and includes `layout "<name>"` for `--layout`. Otherwise it uses drawing units.

For example, `plan.ts:42:7 entities[12] id "wall-n" layer A-WALL` names the call, its path (the
diagnostic's `item`) and the ID and layer. A reference can also include a block. Clicking inside
an insert selects the insert. On a sheet, model entities name their viewport, such as
`in layouts[0].viewports[1]`.

The page uses `toSVG` linetypes, pen weights and text styles. Text has its plotted length. The
browser selects a typeface, using the style's font when available, so letter height is
approximate. Use the [PNG](#fonts-in-a-png) for exact heights.

#### Read the preview without a browser

| Path                                 | What it is                                                                |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `/state.json`                        | The same JSON `render` prints, for the latest finished build              |
| `/state.json?after=<n>`              | The same, once a build newer than `n` has finished and none is due        |
| `/drawing.svg?session=<s>&build=<n>` | The drawing on screen; 409 when build `n` of session `s` is not on screen |
| `/drawing.png?width=<px>`            | The same, as a PNG, rasterized only when asked for                        |
| `/drawing.svg?layout=<name>`         | The sheet of a layout as it plots. The PNG takes `layout` too             |
| `/drawing.pdf`                       | The set: a page for each layout, in order, made when asked for            |
| `/drawing.pdf?layout=<name>`         | The sheet of that layout alone, as a PDF                                  |
| `/drawing.svg?changes=1`             | For an edit file, the picture of changes, drawn when asked for            |
| `/calls.json?session=<s>&build=<n>`  | The call that drew each entity and viewport of the drawing on screen      |
| `/events`                            | Server-Sent Events: `hello`, then `start` and `build` per build           |

#### Decode `/calls.json`

| Field            | Contents                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `entities`       | A `file:line:column` or `null` for each model-space entity                                                  |
| `layouts`        | Each `name`, `entities` and `viewports` in `drawing.layouts` order, with the same reference format          |
| `drawnViewports` | When `drawing.omitted` lists a skipped viewport, map each drawn `data-viewport` to its index in `viewports` |
| `sheets`         | The picture's `name` and the `layout` index into `layouts`                                                  |

Project files use project-relative paths. A DXF, DWG, edit file or library without `callOf`
supplies no calls. A reference then starts at the path. For example, `layout "<name>" entities[3]`
refers to a sheet entity.

Each response includes `x-tsdraft-session`. State and picture responses also name their build in
`x-tsdraft-build`. PNG requests stop at 16 million pixels. If the server narrows a request,
`x-tsdraft-width` gives the actual width.

The page links the current sheet and set PDFs. Their URLs are in `/state.json` under
`outputs.layouts[].pdf` and `outputs.pdf`.

### Inspect a sheet

`tsdraft shows <drawing file>` reads a DXF, DWG or another format with an installed reader. It
prints [what the drawing shows](reading.md#what-a-sheet-shows) as JSON.

| Option                                      | Scope                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| Neither `--sheet` nor `--layout`            | Model space                                                                          |
| `--sheet <layout>`                          | Paper plus the model space visible in each enabled viewport, with boxes on the paper |
| `--layout <layout>`                         | Paper alone                                                                          |
| `--near <x,y>` with optional `--within <d>` | Entities within the distance, nearest first, with `distance`                         |
| `--xref <name>=<file>`                      | Follow this reference by name at any depth. Repeat for other names.                  |
| `--reader <package>`                        | Select a reader.                                                                     |

**Check for partial results.** Only explicitly supplied xrefs are followed. Inside an xref only
attachments load. Overlays stop there. Each attachment site counts toward the 64-read limit. Depth
stops at 16. Beyond either limit the JSON reports `xrefsCapped`.

The answer gives the file, reader, xrefs followed, `entities` and `capped`. Look at `from`
(`memory`, `disk` or `file`) for the read source and `skipped` for an unreadable xref. For an OLE
frame, `object.kind` identifies a workbook, picture or other object. The command reports a linked
path in `object.source` without opening it.

Exit 0 means an answer. Exit 1 means an unreadable file or missing layout. Exit 64 means wrong
usage, such as a second input file or a flag from another command.

The first example includes the referenced floor plan. The second narrows it to a point.

```sh
tsdraft shows A-102.dwg --sheet A-102 --xref "FLOOR PLAN=../1_Model/FLOOR PLAN.dwg"
tsdraft shows A-102.dwg --sheet A-102 --near 12.5,8 --within 0.25 --xref "FLOOR PLAN=../1_Model/FLOOR PLAN.dwg"
```

## The MCP server

Start `tsdraft mcp` from the project folder. Both [MCP](https://modelcontextprotocol.io) tools
resolve paths from that folder. The client communicates over standard input and output. To
register it in Claude Code, run this command.

```sh
claude mcp add tsdraft -- npx tsdraft mcp
```

Closing standard input lets the server finish sending its last answers. If the client leaves
standard output unread, the server waits for it to read or close the stream. Closing that stream
ends the server immediately.

### Build once with `render`

This tool writes the same pictures to `out/` as `tsdraft render`. It returns a JSON brief plus
images. A brief usually takes hundreds to a few thousand characters. The full JSON for a set can
exceed 100,000.

Set `images` to 0–8. The default is 2. The server returns pictures in this order.

1. The requested view.
2. An edit's change pictures.
3. Each layout with content.
4. Model space.
5. Empty sheets marked `blank`, including unused DXF layouts.

Only those first pictures get a PNG. Each remaining picture has an SVG, `png: null` and a
`pngError` in the full `BuildState` explaining the skip.

The tool accepts `view`, `layout`, `pdf`, `drawingJson`, `dxf`, `check`, `drawNoPlot`, `width`,
`timeout` and `reader` with the same rules as the CLI flags.

#### Fields in the brief

| Field         | What it is                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `ok`, `code`  | Whether the file built, and the exit code `render` would give: 0, 2 for lint errors, 1                                               |
| `error`       | Why the build failed, with `at`, the line to fix, as `file:line:column`                                                              |
| `counts`      | `drawing.counts`, with `units` and `extents` beside it                                                                               |
| `layouts`     | Each layout, its paper and its number of viewports                                                                                   |
| `rules`       | Every diagnostic, counted by its rule                                                                                                |
| `diagnostics` | The first 12, errors first, each with `at`, the call that made it, `where` and `bounds`                                              |
| `more`        | How many diagnostics `diagnostics` leaves out                                                                                        |
| `pictures`    | Each picture, what it `shows`, its `svg` and `png` paths, `attached` when it is an image, and `blank` for a sheet that holds nothing |
| `pdf`, `log`  | The set's PDF, with `pdf`, and the end of what the drawing file printed                                                              |
| `drawingJson` | The drawing's JSON, with `drawingJson`, or `drawingJsonError`, why it was not written                                                |
| `dxf`         | The drawing's DXF, with `dxf`, or `dxfError`, why it was not written                                                                 |
| `typescript`  | With `check`, `ok`, tsc's first 12 diagnostics, each `at` its line, and `more`, or `error`, why tsc could not run                    |

### Combine steps with `execute`

**Only enable this server for an agent you already trust to run code.** The program runs with the
server user's permissions, just like a drawing file.

Pass JavaScript as the body of an async function. One program can edit a file, type-check it,
build the drawing and zoom in on diagnostics. Only its return value, logs and selected images go
back to the agent. A large set stays out of context unless you return it.

| Inside the program              | What it does                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `render(file, options)`         | Return the full [`BuildState`](#the-json). Set `pngs` to draw that many of the first pictures as PNGs. The default is none. |
| `brief(state)`                  | Summarize a state returned by `render`.                                                                                     |
| `shows(file, options)`          | Get the JSON from `tsdraft shows`. Options are `sheet`, `layout`, `near`, `within`, `xrefs` and `reader`.                   |
| `check()`                       | Run the project's `tsc --noEmit` with the server folder's `tsconfig.json`. This call never searches above that folder.      |
| `edit({ file, find, replace })` | Replace exactly one match. Zero or multiple matches throw.                                                                  |
| `show(png)`                     | Attach a PNG to the answer. Limit 8.                                                                                        |
| `tsdraft`                       | Use the library directly.                                                                                                   |

`check()` returns `{ ok, typescript, diagnostics }`. Each diagnostic has `severity`, `code` and
`message`. A file diagnostic also has `file`, `line` and `column`. The compiler stops when the
program ends or after one minute.

#### Results and limits

- On success, `ok` is true. Read `value` for the result and `logs` for printed text.
- On failure, `ok` is false. Check `error.kind`, `message`, `line` and `column`. Kinds are
  `SyntaxError`, `Uncaught`, `NotJSON`, `TooLarge`, `Timeout` and `Exit`. A failed program or
  build sets `isError`.
- A result over 40,000 JSON characters is refused in full. The error describes the contents.
  Return only the fields you need.
- Each program runs in its own process for up to two minutes by default. `timeout` can raise this
  to ten minutes. When the process answers, timers stop and queued renders from that program never
  start. Globals do not carry over.

#### Return a picture and a summary

```js
const s = await render("plan.ts", { pngs: 1 });
show(s.outputs.layouts[0].png);
return s.drawing.layouts.map((l) => ({ name: l.name, scales: l.viewports.map((v) => v.ratio) }));
```

```js
edit({ file: "plan.ts", find: "d.circle([10, 5], 2)", replace: "d.circle([10, 5], 3)" });
const types = await check();
if (!types.ok) return types.diagnostics;
const s = await render("plan.ts", { pngs: 1 });
show(s.outputs.layouts[0]?.png ?? s.outputs.png);
// A diagnostic in a block has its bounds in the block's own coordinates, which no view draws.
for (const d of s.diagnostics.filter((d) => d.bounds && !d.block).slice(0, 3)) {
  const { min, max } = d.bounds;
  const view = [min[0] - 1, min[1] - 1, max[0] + 1, max[1] + 1];
  const close = await render("plan.ts", { view, layout: d.layout, pngs: 1 });
  show(close.outputs.view.png);
}
return brief(s);
```

Builds run one at a time. The server keeps a process waiting with the library loaded between
calls, as `tsdraft dev` does, and ends with its input.

While [agent feedback](#agent-feedback) is on, the server lists a third tool, `feedback`, and its
instructions say when to call it.

### Load the drawing skill

The [MCP skills extension](https://modelcontextprotocol.io/extensions/skills/overview) exposes
`draw`. Its `SKILL.md` is [the guide](guide.md) with frontmatter. The other pages keep their
names, such as `dimensions.md`, so relative links work.

Clients that load server skills offer it alongside their own. For example, Claude Code calls it
`tsdraft:draw` if the server is named `tsdraft`.

| Client version                       | How to read the skill                                                 |
| ------------------------------------ | --------------------------------------------------------------------- |
| MCP 2026-07-28                       | Use the skills extension. This version has no `initialize`.           |
| 2025-11-25, 2025-06-18 or 2024-11-05 | Read the same files as resources starting at `skill://draw/SKILL.md`. |

## Agent feedback

**Feedback is off by default.** If enabled, agents can report confusing rules or messages,
misleading docs, missing capabilities, bugs and workarounds.

Only four fields can leave the machine. Reports exclude the agent's prose and information about
your firm, project and drawings. The built-in endpoint is not available yet, so reports currently
stay local.

### What leaves the machine

| Field     | What it is                                                                                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | A new random UUID for each report, so reports cannot be tied to a machine or to each other                                                                                                     |
| `kind`    | `bug`, `confusing`, `missing_capability`, `wrong_docs` or `other`                                                                                                                              |
| `subject` | A command (`render`, `dev`, `shows`, `write`, `mcp`, `feedback`), a tool (`execute`), a part of the library (`lint`, `toSVG`, `toDXF`, `standard`, `edit`, `read`, `measureText`) or `general` |
| `tsdraft` | tsdraft's version as `major.minor.patch`, such as `0.6.0`, with any suffix such as `-beta.1` stripped; `unknown` unless it starts with three numbers of at most three digits each              |

Every payload contains exactly these four fields. One function constructs and validates them. It
rejects extra fields, unlisted kinds or subjects and IDs that tsdraft did not generate. The ID is
created when the report is filed. Saved copies are never posted.

The payload contains no stable ID, runtime, operating system, client, machine name or username. A
send has no cookie, authorization or header identifying the machine. The receiving server can see
the connection's IP address.

### What stays on the machine

A report may also hold `expected`, `actual` and `workaround`, up to 300 characters each, in the
agent's own words. They are never sent. They are kept, as written, in the report's copy on the
machine, for the user to read, or for a maintainer to collect from their own machines. Any other
field the agent gives is dropped.

The command saves `<id>.json` before sending. It uses `TSDRAFT_FEEDBACK_DIR` first, then
`$XDG_STATE_HOME/tsdraft/feedback`, then the platform default.

| Platform | Default folder                                   |
| -------- | ------------------------------------------------ |
| macOS    | `~/Library/Application Support/tsdraft/feedback` |
| Windows  | `%LOCALAPPDATA%\tsdraft\feedback`                |
| Other    | `~/.local/state/tsdraft/feedback`                |

Run `tsdraft feedback list` to list copies or `tsdraft feedback list --json` to see each one in
full. Each records the time, whether the command or server filed it, and the `status`. For
`not sent` or `failed`, read `reason`. A successful send records `sent`.

### Modes

| Mode  | What happens                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `off` | The default. The `feedback` tool is not listed, the server's instructions do not mention it, nothing of it is loaded, and `tsdraft feedback` says how to turn it on and exits 1 |
| `on`  | `tsdraft feedback` and the `feedback` tool save each report and send its four fields                                                                                            |

Use `tsdraft feedback mode on` or `tsdraft feedback mode off`. These commands write
`feedback.json` to `$XDG_CONFIG_HOME/tsdraft` if set. Otherwise they use the platform default.

- macOS uses `~/Library/Application Support/tsdraft`.
- Windows uses `%APPDATA%\tsdraft`.
- Other platforms use `~/.config/tsdraft`.

`TSDRAFT_FEEDBACK=on` or `TSDRAFT_FEEDBACK=off` overrides the file. Other values count as off. The server
reads the mode at startup and rechecks the mode and opt-outs before posting. Switch it off during
a session to keep subsequent reports as `not sent`.

#### Opt-outs and limits

These conditions prevent sending. Reports still save locally.

- `DO_NOT_TRACK` has a value other than empty, `0` or `false`.
- `TSDRAFT_TELEMETRY=0`.
- The process runs in CI, for example with `CI` set to a value other than empty, `false` or `0`.

A command run or server session files at most three reports. A machine files about ten per hour.
The timestamps stay in tsdraft's state folder under the user's home regardless of environment
overrides. Concurrent runs can exceed the hourly count because the file is read and replaced
without a lock.

### Sending

After saving, tsdraft attempts one JSON POST without retrying. Until the built-in endpoint exists,
the receipt says `not sent` and explains why.

For tests, `TSDRAFT_FEEDBACK_URL` accepts only `http://127.0.0.1` or `http://[::1]`, optionally
with a port and path. It refuses user information, queries, fragments, `localhost`, HTTPS and all
other addresses.

The request goes directly to that address with a ten-second timeout. It ignores proxies and
follows no redirects. A failed request records `failed` and the error in the saved copy.

```sh
tsdraft feedback mode on
tsdraft feedback --kind confusing --subject lint --expected "..." --actual "..."
tsdraft feedback list
```

## A closer look

A 3/32 in note on an ARCH D sheet is only 4 px high in a 1600 px preview. Use `--view` to draw a
smaller rectangle at full width. For a diagnostic, start just outside its `bounds`. For a title
block or notes, give the layout name too.

```sh
tsdraft render plan.ts --view 20,30,80,70                  # model space, in drawing units
tsdraft render plan.ts --layout C-101 --view 29,0.5,35.5,3.5   # a sheet, in paper units
```

Use `x0,y0,x1,y1` from the lower-left to the upper-right corner. If the first number is negative,
write `--view=-5,0,10,10`.

| Input                    | Coordinates and contents                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `--view` alone           | Model space, in drawing units                                                                                          |
| `--view` with `--layout` | Sheet in paper units. Only the visible parts of viewports appear. Miss every viewport and you see only sheet entities. |
| Unknown layout           | Build fails with exit code 1.                                                                                          |

### Find the cropped output

The run writes `<name>.view.svg` and `<name>.view.png` without a margin. Find the paths, `layout`
and `box` in `outputs.view`. If a rectangle is too thin for a PNG within 16 million pixels, use
the SVG. The report gives `png: null` and a reason in `pngError`.

No other picture is drawn. `outputs.svg` and `outputs.png` are `null` and `outputs.layouts` is
empty. Earlier whole pictures remain in the default `out/` folder. A later run without `--view`
removes the view files.

Only the pictures change. The rest of the JSON, `--drawing-json` and `--dxf` still describe the
whole drawing. In `tsdraft dev`, pan and zoom instead of passing `--view`.

### Convert picture coordinates

`outputs.view.box` and diagnostic `bounds` stay in the original drawing coordinates or the
layout's paper units.

- A model SVG starts at `box.min`. For a drawing point `x,y`, use `x - box.min[0], y - box.min[1]`
  in the SVG.
- A sheet SVG keeps paper units. Inside a viewport, model space starts at the view's center.

### Fix a picture far from the origin

If lines shift or text overlaps in a small drawing with large coordinates, use `--view`. Current
versions draw each view from its own corner, so views and sheets work at any distance. If the view
also gets `picture-far-from-origin`, update the copy the drawing imports. Older versions kept
drawing coordinates even for a view.

The CLI and browser renderers use single precision. The gap between adjacent 32-bit numbers grows
with distance. It reaches 1/16 at 1,000,000 and 4 near 37,000,000. A whole model picture uses the
original coordinates, so a large site usually draws correctly even on state plane coordinates.

The warning appears if the gap at the farthest coordinate exceeds half a PNG pixel. Divide the
picture width including its margin by the actual pixel width. This is `--width` unless the
renderer narrowed a tall picture to stay within 16 million pixels.

| Drawing                        | Gap  | Pixel  | Warning |
| ------------------------------ | ---- | ------ | ------- |
| 10 ft at 900,000               | 1/16 | 0.0065 | Yes     |
| 600 × 450 ft site at 1,300,000 | 1/8  | 0.39   | No      |

## Images

Previews and PDFs read external images and underlay pictures once per build. `tsdraft dev`
rebuilds when an image, PDF or page picture changes.

### Raster images

Resolve each [image path](images.md#plotting) from the drawing file's folder. Both `\` and `/`
work. For xrefs, resolve the xref path from the drawing, then its images from its own folder. The
combined read limit is 1 GB per build.

| Symptom                                | What to check                            |
| -------------------------------------- | ---------------------------------------- |
| Frame and path with an `image` warning | File missing or neither PNG nor JPEG     |
| Same frame with an `image` error       | Pixel dimensions differ from the drawing |

### PDF underlays

Put `<file>.page<N>.png` beside the PDF. See [Plotting underlays](underlays.md#plotting).

- An `underlay` warning means the PDF or page picture is missing. For a missing picture the
  warning gives the `pdftocairo` command to create it. The preview marks the missing file.
- An `underlay` error means `pageSize` differs from the PDF page size or the picture has the wrong
  aspect ratio.

## The JSON

Read `ok` first. If it is false, check `error` before trusting a picture. The preview can still
show an earlier build.

The full report follows `BuildState` in [`cli/src/state.ts`](../cli/src/state.ts). Its `schema`
is 3. That number increases when a field disappears or changes meaning. With `--brief`, use the
[shorter field list](#fields-in-the-brief).

### Identify a failed build

In this excerpt, build 4 failed at line 36. The preview still shows build 3.

```json
{
  "ok": false,
  "build": 4,
  "shownBuild": 3,
  "error": {
    "name": "SyntaxError",
    "message": "Expected ',', got ';'",
    "file": "/work/lot.ts",
    "line": 36,
    "column": 24
  }
}
```

### Find a field in a successful build

| What you need                             | Full report                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Units and opposite corners of the drawing | `drawing.units`, `drawing.extents.min`, `drawing.extents.max`                                                 |
| Totals                                    | `drawing.counts` with `layers`, `entities`, `blocks`, `xrefs`, `layouts`, `errors` and `warnings`             |
| Layer settings                            | `drawing.layers`                                                                                              |
| Standard                                  | `drawing.standard` gives `id`, `version`, `hash` and `checked`. It is `null` if the file exports no standard. |
| Reusable geometry and placements          | [`drawing.blocks` and `drawing.inserts`](#blocks-and-inserts)                                                 |
| Measurements                              | [`drawing.dimensions`](#measurements)                                                                         |
| External references                       | [`drawing.xrefs`](#references-in-the-preview)                                                                 |
| Sheets, viewports and title blocks        | [`drawing.layouts`](#sheets-and-viewports)                                                                    |
| Model-space pictures                      | `outputs.svg` and `outputs.png`, even if the drawing has layouts                                              |
| Sheet pictures                            | [`outputs.layouts`](#sheet-pictures)                                                                          |
| What to fix                               | [`diagnostics`](#locate-a-diagnostic)                                                                         |

#### Blocks and inserts

`drawing.blocks` gives each block's name, entity count, attribute tags and number of inserts. Look
up a particular placement in `drawing.inserts`.

Each model-space insert has its `entity` index, `block`, `layer`, `id`, `at`, `scale`, `rotation`
and the value shown for each attribute. When `xref` is true, the insert places an external
reference.

#### Measurements

Look in `drawing.dimensions` for model space or a layout's `dimensions` for paper space.

| Field                            | How to read it                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `entity`, `id`, `layer`, `style` | Index, identifier, layer and dimension style                                                      |
| `kind`                           | `linear`, `aligned`, `radius`, `diameter`, `jogged-radius`, `angular`, `arc-length` or `ordinate` |
| `measurement`                    | Length in drawing units or an angular measurement in degrees                                      |
| `text`                           | String the leading CAD app draws                                                                  |

If the drawing does not define the dimension's style, both `measurement` and `text` are `null`.

### References in the preview

**`shown` describes the picture.** The command cannot verify that a supplied drawing matches the
file at `path` or what a CAD program will load.

Each entry in `drawing.xrefs` gives `name`, `path`, whether it is an attachment (`attach`) or
overlay, `inserts`, `shown`, `units` and nested `xrefs`.

| To show                             | Supply in your TypeScript file                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| One reference called `BASE`         | `export const xrefs = { BASE: base }`                                           |
| `MODEL` and its attachment `SURVEY` | `export const xrefs = { MODEL: { drawing: model, xrefs: { SURVEY: survey } } }` |

The object maps names to a `Drawing` or to `{ drawing, xrefs }`. Each nested drawing loads its own
attachments and skips overlays. `lint` warns about a supplied drawing skipped because it is a
nested overlay, a circular reference or past `XREF_DEPTH` (16 drawings). The warning identifies
the parent `xref`.

#### Why a reference is missing

1. Check `shown`. An unshown reference contributes neither a picture nor bounds to
   `drawing.extents`. Its nested `xrefs` list is empty.
2. Check `diagnostics`. The command runs `lint` on supplied drawings at every depth it draws.
   Errors prevent drawing that reference, set `shown` to false and count in `counts.errors`. Each
   diagnostic gives the parent `xref` and names the chain in its message.
3. Check `units`. It is `null` when no drawing was shown. For different units, each insert needs a
   scale factor to convert between them.

**Title block exception.** If a checked, error-free standard specifies a title block border and no
drawing was supplied for its xref, the picture uses the title block's `preview`. That also sets
`shown` to true.

At the top level, `inserts` counts placements in model space, blocks and layouts. Inside a shown
reference it counts only placements reachable from model space, directly or through blocks. A CAD
program draws only those placements.

### Sheets and viewports

Each entry in `drawing.layouts` gives `name`, `paper`, `paperUnits`, `width`, `height`,
`plotStyle`, the count of sheet `entities` and the viewports.

| Viewport field          | What to check                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `id`, `layer`, `border` | Which viewport this is and whether its frame plots                                          |
| `rectangle`             | Where it sits on the sheet                                                                  |
| `ratio`, `center`       | Scale and center of the model view                                                          |
| `shows`                 | Model-space box inside the frame. Compare with `drawing.extents` to find what gets clipped. |
| `view`                  | The view ID for a viewport showing a named view under a standard                            |

To read a title block, find its insert in the layout's `inserts` and look up each tag in
`attributes`. The structure matches `drawing.inserts`, but `entity` counts within the sheet and
`at` uses paper units.

#### Sheet pictures

Look up a sheet by `name` in `outputs.layouts`. `render` writes `<name>.layout-<layout>.svg` and
`.png` beside the other pictures. Characters forbidden in filenames become `_`. If a PNG is
missing, `pngError` says why. Otherwise it is `null`.

`tsdraft dev` opens the first layout, with tabs for each layout and model space. A sheet picture
uses paper units and plotted lineweights. The PNG widens all lines proportionally only when the
default pen would be narrower than one pixel.

A layout with a lint error still draws if readable, just like model space. For exceptions, inspect
`item` and `drawing.omitted`.

### Find open space on a sheet

If the layout has a PNG, `outputs.layouts[].coverage` estimates how much paper contains ink. Use
it to find areas worth inspecting. Fine lines and small gaps can change with PNG width. Missing
references may leave space that the finished plot will fill.

| Field             | What it measures                                                  |
| ----------------- | ----------------------------------------------------------------- |
| `columns`, `rows` | A grid of nearly square cells, up to 48 on the long side          |
| `occupiedPercent` | Share of cells touched by ink, including borders and title blocks |
| `empty`           | Up to three clear rectangles, largest first                       |

One pixel with any red, green or blue value below 245 marks a cell occupied. A line crossing it
counts as much as a solid fill.

For each clear rectangle, `min` and `max` are corners in paper units from the lower left.
`percent` is its share of the whole sheet. For example,
`{"min":[18,0],"max":[36,24],"percent":50}` is the right half of an ARCH D sheet.

Each choice takes the largest rectangle without reusing cells already taken. It covers at least 3%
of the sheet and spans three cells in each direction, or the whole span when fewer are available.

### Locate a diagnostic

`diagnostics` starts with the results of `lint`, errors first. Each has a `rule`, `severity` and
`message`. A layer issue names its `layer`.

| Where the problem is | How to interpret it                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| Model space          | `entity` is the index. Check `kind`, `layer`, optional `id` and the `bounds` box in drawing units. |
| Inside a block       | `block` identifies it. Both the `entity` index and `bounds` are local to that block.               |
| On a sheet           | `layout` identifies the sheet. Read its `entity` or `viewport` index and `bounds` in paper units.  |

For a drawing script, look for `call`. Its absolute path, line and column point to the code that
drew the entity. The command enables `recordCalls` automatically.

#### Standards and picture warnings

When the file exports `standard`, `lint` applies [its rules](rules.md#a-drawings-standard). An
error exits 2. These additional warnings do not change the exit code.

- `standard-unchecked` means the imported library predates `defineStandard`. The drawing was never
  checked against the exported standard. Look for `drawing.standard.checked` set to false.
- `picture-far-from-origin` means a small model far from the origin can appear misplaced. Use
  [`--view`](#a-closer-look) with its `bounds`. For a whole picture that box is the model extents.
  A view gets the warning only with a library that writes views in drawing coordinates, using the
  requested rectangle.

#### Text and leader warnings

After lint, `inspectText` checks the plotted text. See [Text](text.md#text-as-it-plots) for each
rule.

| What to inspect         | Rules                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| Printed height          | `text-too-small` for scripts without a standard. Under a standard, `lint` checks heights. |
| Text collisions and fit | `text-overlaps-text`, `text-leaves-boundary`, `text-off-paper`, `text-over-linework`      |
| Leaders                 | `text-crossed-by-leader`, `leader-crosses-leader`, `leader-tip-off-target`                |

On scripts and edits, an arrow should land within 0.05 in on paper of visible geometry. For a
particular target, pass `target` to `d.leader`. Use an ID within the drawing or a handle in a file
you edit or draw over.

The check needs a viewport showing the model tip, a model ratio or a tip in paper space.

#### Check an edit's plot style

[`edit-addition-layer`](editing.md#will-the-addition-plot-too-lightly) flags additions that would
be too faint on paper or explains why the plot style table could not be checked.

For each layout, the command looks up the `.ctb` filename without regard to case. Put the table
beside the drawing first, or at the project root. Otherwise use a single file with that name in
the project.

The search descends four levels from both locations, skipping hidden folders, links and
`node_modules`. It inspects up to 4,096 entries and reads at most 1 MiB per file and 16 MiB in
total.

#### Locate a text collision

Text warnings count toward `drawing.counts.warnings` and leave the exit code unchanged. A library
from before `inspectText` supplies none.

| Field                     | How to find the objects                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `bounds`                  | Box of the rotated, justified text as plotted, or both texts in an overlap. Use model coordinates unless a `layout` names the sheet. |
| `entity`, `kind`, `layer` | Index in that space, type and layer of the object drawing the text                                                                   |
| `attribute`               | Attribute tag when applicable. For block text, `entity` names the insert and `block` is unset, so placements stay distinct.          |
| `other`                   | The other text, the closed polyline the text leaves or the leader that crosses it, using the same fields                             |
| `viewport`                | For a paper multileader over model text or linework, the warning names the leader and the viewport showing the model entity.         |

For an edit, `inspectReadText` checks new or moved text against both the original and the edit.
Objects are identified by `handle`. It also reports an added leader through existing text and
crossing leaders when one belongs to the edit. Existing collisions within the original alone are
left out.

An edit checks the [height of new text](text.md#text-as-it-plots) on paper, in each viewport that
shows it and at the edit's `ratio` if given. A new text below 3/32 in gets `text-too-small`. A new
note smaller than the usual notes already there gets `text-smaller-than-notes`. Moving an existing
note does not give it a size warning.

#### Check clearance at plot scale

In an edit, set `ratio` on the source. For example, 240 means 1 in = 20 ft. Using the file's
units, `inspectReadText` applies [paper clearances](text.md#clear-on-paper-under-a-plot-scale) in
model space.

- Keep added or moved text and leaders 1/32 in clear on paper. Warnings give the shortfall on
  paper. The check counts leaders crossing by more than 1/64 in.
- With `ratio`, `text-over-linework` also checks the file's lines, polylines, arcs, circles,
  splines, ellipses, dimension lines, inserted symbols and the edit's own linework. Masks hide
  nothing from the check. Without `ratio`, an edit gets no such warning.

For a drawing script, supply the scale and background file as `render` flags. These affect the
checks and leave the exit code unchanged.

```sh
tsdraft render plan.ts --ratio 480 --over inputs/survey.dxf --over-skip TOPO-1FT,TOPO-5FT \
  --leader-layers C-SSWR-LEAD
```

On a drawing or a reopened DXF, `--ratio` also reports `text-over-linework` for a model-space line
or polyline through a dimension figure. Break the stroke around the figure to clear it.

| Option            | What the check sees                                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ratio`         | The `fromPaper` ratio in drawing units, such as 480 for 1 in = 40 ft. Model text needs 1/32 in of paper clearance.                                               |
| `--over`          | A background DXF, such as a survey, that the drawing does not include. Check against its text and leaders. With `--ratio`, include its linework and symbols too. |
| `--over-skip`     | Comma-separated background layers to ignore entirely, such as contours                                                                                           |
| `--leader-layers` | Drawing layers whose lines and open, unbulged polylines of up to 64 points count as leaders                                                                      |

A background never warns about collisions with itself. `overHandle` replaces `other` to identify a
background entity. A warning for a drawing leader near background text identifies the line that
starts the leader.

The check chains segments where exactly two ends meet. Its note is the nearest text or paragraph
within one text height of an end. It warns for proximity to other text (`text-crossed-by-leader`)
and crossings with another leader.

**If checks are missing**, look for `text-check-capped`. An unreadable background or a ratio
refused by `inspectText` gives one warning with the reason and no text warnings. An older imported
library gives a warning for each unsupported `--over` or `--leader-layers` option.

The background and leader-layer flags have no effect for an edit, DXF or DWG. Edit files supply
`ratio` in the source.

#### Dimension and intent warnings

These checks run after text inspection. They add to `drawing.counts.warnings` without changing the
exit code.

**Dimensions.** [`inspectDimensions`](dimensions.md#a-dimension-that-measures-blank-paper) reports
`dimension-off-geometry`, `dimension-check-capped` or `dimension-not-judged`.

- Find the dimension by `entity` in its space, with `kind`, `layer`, `id` and `call`.
- Look at `point` for the field that missed its target and `at` for its location. `bounds`
  encloses the points with extra space in picture coordinates.
- For edits, `inspectReadDimensions` checks only added or moved dimensions and names them by
  `handle`. A raw DXF or DWG gets no dimension warnings. Neither does a drawing using a library
  from before `inspectDimensions`.

**Intent.** If the file exports `intent`, [`checkIntent`](intent.md) can report
`footprint-in-setback`, `footprint-off-property` or `intent-unchecked`. A missing or throwing
`checkIntent` gives one `intent-unchecked` warning with the reason.

| Field                          | Meaning for an intent warning                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `entity`                       | Model-space index of the footprint or entity named by the ID. Includes `kind`, `layer`, `id` and `call`. |
| `other`                        | Property line                                                                                            |
| `item`                         | Path in the intent, such as `setbacks[0]`. A lint error uses a path in the drawing instead.              |
| `bounds`                       | Footprint warning box in drawing units                                                                   |
| `side`, `required`, `provided` | Side and clearances for `footprint-in-setback`                                                           |

### Find missing geometry

For an unknown entity kind or a field of the wrong type, `item` identifies the containing object.
A list with an empty slot is identified as a whole. A layout with paper outside `PAPERS` and a
viewport whose size or ratio gives it no view also get an `item` path.

| Path                                                              | Where to look                    |
| ----------------------------------------------------------------- | -------------------------------- |
| `entities[3]`                                                     | Model-space entity               |
| `blocks[0]`, `blocks[0].attributes[1]`                            | Block or one of its attributes   |
| `layouts[0]`, `layouts[0].viewports[1]`, `layouts[0].entities[2]` | Layout, viewport or sheet entity |
| `xrefs`                                                           | Entire reference list            |

If the command cannot draw an item, it tries to draw the rest. `drawing.omitted` lists the paths
missing from the pictures, `drawing.extents` and the lists of layers, blocks, inserts, dimensions,
xrefs and layouts. **`drawing.counts` still counts the original drawing.** No `omitted` field
means nothing was omitted.

- An unreadable layout loses its picture in `outputs.layouts` too.
- An unreadable viewport or entity drops out alone. Other entities keep their indexes.
- A problem with an omitted entity, even one omitted with its block or list, lacks `kind`, `layer`
  and `bounds`. Other entity problems have all three whether or not they have an `item`.

If the rest cannot be drawn, `ok` is false, `drawing` is `null` and `diagnostics` contains the
lint findings. The command exits 2.

### Trace a warning to the source

This example identifies the line named `walk`. Its two corners are identical. Open the path and
line in `call`.

```json
{
  "rule": "zero-length",
  "severity": "warning",
  "message": "line #1: the line has no length",
  "entity": 1,
  "id": "walk",
  "call": { "file": "/home/you/site/lot.ts", "line": 31, "column": 5 },
  "kind": "line",
  "layer": "C-PAVE",
  "bounds": { "min": [30, 40], "max": [30, 40] }
}
```

When a builder call breaks a rule, the build fails, and `diagnostics` holds that one problem with
its `rule` and the `call` that threw.

`error.file` and `error.line` point at the innermost line of your project's code in the stack: the
line of a helper when the helper threw, and your call when tsdraft threw. A diagnostic's `call`
does not skip to your project's code. It is the line that called the builder method, which is
inside a helper function or a package when one of those drew the entity.

### Read an edit report

For an edit file, start with `edit.applied`. A mismatch between the expected `sha256` and the
file's current digest (`read`) leaves the edit unapplied. Both counts are then zero.

| Field under `edit` | Meaning                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `source`, `name`   | Original file and edit name                                                                                         |
| `erased`           | Original top-level model or sheet entities removed                                                                  |
| `moved`            | Original entities moved, stretched or otherwise changed. Changing seven strings counts as 7 even if nothing moves.  |
| `statements`       | Each operation's `kind`, originating `call`, affected `handles` and `box` in model space and on sheets in `layouts` |

Use the box with `--view`. For a move it shows the old and new positions. For a change it
describes the original entity. The change picture marks previous positions in amber only for
entities visible before the edit. An entity on an off layer gets no mark.

`lintEdit` rules start with `edit-`. Look for `statement`, `call`, `handle` and `bounds` where the
entity draws. Changing an xref path produces no picture in `outputs.changes`. Other drawing files
have no `edit` and `outputs.changes` is `null`.

### Track a preview build

In `tsdraft dev`, `session` changes each time the server starts, and `pending` is the number of
the build that is queued or running, or `null` when the state is the latest.

## The loop without MCP

Use this sequence from the shell. With MCP, use the [agent loop](guide.md#the-loop).

1. Record `build` and `session` from the last state.
2. Save the drawing file or an import.
3. Fetch `/state.json?after=<build>&session=<session>` from `tsdraft dev`. Wait for a build
   started after the save to finish with no other build due.
4. If `ok` is false, fix `error.file` at `error.line`. Work through `diagnostics`, errors first.
   For `text-` warnings, inspect each `bounds` with `tsdraft render --view`.
5. Open `outputs.png` and check the drawing by eye. Its URL names the session and build. A
   mismatched picture is refused, including after a restart. Repeat from step 1.

### If the preview still shows an old build

A plain `/state.json` request can return the previous build with `pending` set just after a save.
Use `?after=` to wait for the build timeout plus 5 seconds. Set `&timeout=<ms>` to change that
wait, up to 120 seconds.

| HTTP 202 with   | Next action                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `pending` set   | A build is due or running. Ask again.                                                                           |
| `pending: null` | The server saw no watched change. Check for a file read with `fs` or an installed package under `node_modules`. |

### If no preview server is running

Run `tsdraft render`. Use `--brief` for `error.at`, each diagnostic's `at` and the PNG paths in
`pictures`. Add `--check` for `tsc --noEmit` and `--dxf <path>` to write a DXF or an edited DXF
copy in the same run.

## Supplying a project's fonts

When a drawing already has a text style whose font tsdraft lacks, put the regular `.ttf` file in
the project's `fonts/` folder. For example, if the style names `notes.ttf`, keep that file name.
The first usable regular file for a family wins. The command looks in the following order.

1. The project's `fonts/` folder.
2. The [standard](standard.md#the-document)'s `fontFiles`, in order. A drawing script exports
   `standard`. An edit passes it to `editDrawing` in the source options. When a job writes several
   edits, the files named by their standards apply to the whole job in edit order.
3. `TSDRAFT_FONTS`, a file or folder, or a list of them separated as for `PATH`.

For example, keep the office's fonts under `assets/lettering/` and name the regular face in the
standard.

```ts
import { BUILT_IN_STANDARD, defineStandard } from "tsdraft";

export const standard = defineStandard({
  id: "office",
  version: "1",
  extends: BUILT_IN_STANDARD,
  fontFiles: ["assets/lettering/notes.ttf"],
});
```

`render`, `dev` and `write` use those measurements to place labels, wrap paragraphs and position
multileader notes in the file's style. The PNG and the PDF of a changed sheet use the same files.
The PDF embeds just the glyphs it needs. Use files licensed for this. The drawing keeps the style
name. It carries no font file.

The folder search reads regular files only, down four folder levels, up to 4,096 entries and 64
MiB of font data. It skips links, collections, variable fonts and files that forbid embedding or
subsetting. A path inside a drawing never tells the command where to open a font. Check `pngFonts`
and `pdfFonts` for the faces used. See [text measurements](text.md#using-a-truetype-file) for what
still needs a substitute.

## Fonts in a PNG

`toSVG` holds each text to the length it plots at, whatever typeface draws it, and sets it in a
font family for its style's font. A browser that shows the SVG draws it in that font when the
machine has it. The PNG renderer reads no font the system knows by name. It has one typeface of
its own, JetBrains Mono, and it looks in the machine's font folders for a file to set each
TrueType font in:

- the font's own file, such as `arial.ttf`, or
- a font made to its widths, whose letters each take the room of the font's own: Liberation Sans
  for Arial, Liberation Serif for Times New Roman and Liberation Mono for Courier New.

Beside each, it looks for the file of its bold, such as `arialbd.ttf`, the name `FONTS` gives it,
or `LiberationSans-Bold.ttf`, for the bold runs of paragraphs, and a PDF embeds it too.

A file counts only when the family name inside it is the one expected. An SHX font, and a TrueType
font the machine has neither file for, is set in JetBrains Mono.

The PNG preserves the plotted start, end, spaces and capital height. The renderer reads the
typeface's cap height from its file and scales each text accordingly. If a note runs past a line
in the PNG, it also runs past it on paper.

A substitute can change individual letter shapes and shift a letter within the text by a fraction
of a character.

`outputs.pngFonts` says which typeface the PNG of model space sets each font of its text in, and
each entry of `outputs.layouts`, and `outputs.view`, has a `pngFonts` of its own:

```json
"pngFonts": [
  { "font": "Arial", "face": "Liberation Sans" },
  { "font": "romans.shx", "face": "JetBrains Mono" }
]
```

`font` is a font of the drawing, as a text style names it, or of a drawing given for an xref.
`face` is the family name of the typeface the PNG sets it in, taken from the font files the
renderer is given for that picture. Two SHX fonts that `toSVG` sets in one font family are both
listed when either is drawn. The command looks for the files once, when it starts.

## Without the PNG renderer

The PNG is drawn by `@resvg/resvg-js`, an optional dependency of tsdraft that npm installs by
default. It is the package's only dependency, and `tsdraft`, the library, never loads it: only the
command and `toPNG` from `tsdraft/png` do. It is missing after an install with `--omit=optional`,
and on a machine it has no build for. Then:

- `tsdraft render` still writes the SVG and prints the JSON, with `"png": null` in `outputs` and
  the reason in `outputs.pngError`. `ok` stays true and the exit code is the one the drawing
  earns, 0 or 2, because the drawing built. It also prints the reason to stderr.
- `toPNG` rejects with a `PngUnavailable` whose message is the reason.
- `tsdraft dev` prints the reason to stderr when it starts, still serves the page, the state and
  the SVG, gives the same `outputs`, and answers `/drawing.png` with 501 and the reason.

The reason says which it is: the renderer is not installed, with the command that installs it, or
it is installed and has no build that loads on this platform.

`npm i -D @resvg/resvg-js` in the project adds the renderer. When it is installed, `pngError` is
`null`. A PNG that could not be written for another reason, such as a folder that cannot be
written to, is a failure as before: `ok` is false, `error.name` is `Output`, and the exit code
is 1.

## When the renderer stops on a picture

The renderer draws in a process of its own, which the command starts and `tsdraft dev` keeps. Its
heap is capped at 4096 MB, and on Linux the kernel ends it before the command when memory runs
short. A picture it has not finished in two minutes ends the process, and counts as one it stopped
on. A fault in the renderer ends that process and not the command:

- `tsdraft render` keeps the SVG, the other pictures, diagnostics and exit code. The affected
  picture has `png: null`. Look in `outputs.pngError` for model space or the layout's `pngError`
  in `outputs.layouts`. The message reports the stoppage or the renderer's reason for refusing the
  picture. It also goes to standard error.
- `tsdraft dev` answers `/drawing.png` for that picture with 500 and the reason, and draws the
  next picture in a new process.
- `toPNG` from `tsdraft/png` draws in such a process too, and rejects with a `RendererCrashed` for
  that picture. The next call draws in a new process.

When the renderer's process cannot start at all, each picture has a `pngError` that says so, and
the rest is the same.

## Which copy of the library builds a drawing

A drawing is checked and drawn by the copy of tsdraft its own file imports. The command looks at
what the drawing file itself imports, in two passes:

1. An import that is the library by its package: the entry of a package named `tsdraft`, reached
   by name, as source, or through an import alias. By name, that is the copy in the project's
   `node_modules`.
2. With none of those, an import that exports all of `createDrawing`, `lint`, `toSVG` and `toDXF`.
   That is a copy kept under another name, such as an alias to `./source/index.js`, or a kit that
   passes the library on.

A module of your own that exports a `lint` or a `toSVG` is never taken for the library, and
neither is a package that carries a copy of its own and loads it first.

In a project that installed tsdraft, the copy its drawing imports is also the copy the command
came from. Run from another install, such as a global one, the command still uses the project's
copy for `lint` and `toSVG`, so the drawing is held to the rules of the version the project chose.

A drawing file that imports `tsdraft` in a project with no copy fails, because Node cannot find
the import. When neither pass finds the library among the file's own imports, the command takes,
in order:

1. the one copy the build loaded, when a helper the file imports built the drawing;
2. the project's copy, the one the file would get by importing `tsdraft` by name. This settles a
   build that loaded several copies, and one that loaded none;
3. the first copy the build loaded, when it loaded several and the project has none;
4. the library the command was installed with.

## Writing an edited copy

`tsdraft write <edit file>...` checks each planned change and writes the edited copies only when
the job passes.

**Use `--in-place` only when you intend to replace the originals.** It keeps the prior files as
`<name>.bak` and writes every file of the job or none.

The other options are `--out <dir>`, `--root <dir>`, `--reader <package>` and `--timeout <ms>`. A
flag from another command exits 64. See [Writing an edit](editing.md#tsdraft-write) for
destinations and limits.

- Check each file's `diagnostics` for `lintEdit` results, errors first. Errors block the write.
  Warnings leave the exit code unchanged.
- Inspect the last check's `sheets` list. For each changed picture, it writes a PNG and PDF beside
  the copies.
- Other formats use the editor named by the reader package selected below, if it provides one.

When a sheet shows a workbook, see each edit's [`workbooks`](editing.md#workbook-review) in the
JSON. Check for unanswered frames and use each stale frame's labelled PNG and note to update the
sheet. A workbook may need a new paste even on a sheet whose picture stayed the same.

## Reading drawing files

The command always reads DXF with `readDXF`. For DWG it uses an installed reader when available
and otherwise uses [`readDWG`](reading.md#dwg). You can query and preview a DWG offline with
tsdraft alone. To save changes to a DWG, `tsdraft write` needs a package with an editor.
[Reader packages](reading.md#readers-of-other-formats) can add other formats.

### Which reader

Use `--reader <package>` to choose a package resolved from the project, or give its folder path.
Without a project, as with a global install, use a path. The package must support the requested
format, including DWG. DXF always uses the built-in reader.

#### Automatic selection

The command never searches an input file's folder just because that file lives there. It checks
two locations in order.

**1. The project.** Starting in the working folder, walk upward to the nearest `package.json`
listing `tsdraft` in `dependencies` or `devDependencies`. In a pnpm or npm workspace, this is the
workspace package. Skip any folder within a path given to the command to read.

Node must resolve `tsdraft` to the running copy by real path. A listing that resolves to a
different copy or none ends the search with no project. Otherwise, check the project's
dependencies and dev dependencies for readers that name this extension and provide a module inside
the package.

**2. Beside the running library.** For an extension with no project reader, check packages listed
by the folder that ended the first search and by the project where the running tsdraft is
installed. Node resolves from the running package's own folder, following links.

For an unscoped name, the command can also try a same-named sibling folder, as in a workspace. It
must meet all these conditions.

- Its real path is directly under the parent of the running tsdraft and outside the input paths.
- Its `package.json` has the expected name.
- Its own `tsdraft` resolves to the running copy.

This can find a reader beside the running copy even when the first search found a different
tsdraft. The command consults only the manifests on the two upward walks, the packages they list
and the explicit `--reader`.

#### Resolve a missing or ambiguous reader

| Result                  | Next step                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| One match               | The first location with a reader wins.                                                              |
| Several in one location | Choose one with `--reader`. The message names them and includes folders for matches beside tsdraft. |
| No match for DWG        | Use the built-in reader.                                                                            |
| Other unknown extension | The message lists the places searched. Supply `--reader`.                                           |

When a file is skipped, `shows` gives the reason, including load failures. It exits 1 for the
requested file and 0 for a skipped xref alone. For a missing direct xref of the host, inspect the
picture warning.

The command does not generally determine which tsdraft a selected reader would import. The reading
process can access the running package, the reader and its link to that package. See
[What the limits do not enforce](#what-the-limits-do-not-enforce).

Each file read gives the reader's package name and version, or tsdraft's for a built-in read.

### The limits of a read

Each file is read in a Node process of its own, which gets the file's bytes on its stdin and its
name without folders, never its path, and ends when it has answered. At most two run at once. Of
the command's environment it gets only `PATH`, `PATHEXT`, `SYSTEMROOT`, `WINDIR`, `TZ`, `LANG`,
`LANGUAGE` and `LC_*`, so no token, key, proxy or `NODE_OPTIONS` reaches a reader.

| Limit                                         | Default |
| --------------------------------------------- | ------- |
| The file's size, checked before it is read    | 1 GB    |
| The process's heap, as `--max-old-space-size` | 2048 MB |
| The time until it answers                     | 120 s   |
| The size of its answer, as JSON               | 128 MB  |

Where available, `prlimit --core=1:1 --cpu=<seconds> --` prevents a core dump and stops a lost
reader after its time limit plus 30 seconds of CPU. Without `prlimit`, as on macOS, a lost reader
stuck in a loop may need to be stopped manually. On SIGINT or SIGTERM the command ends its readers
first.

Returned objects have no prototype, like the maps from `readDXF`. The command checks plain data
with `checkDrawingRead` and compares `bytes` and `sha256` to the file. A limit violation, thrown
error, terminated process or malformed response skips the file with a reason. Reading continues
with the next file.

### The read cache

A read is reused for the same file SHA-256, reader and version, tsdraft version and requested
contents.

| Cache  | Where and how long                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Memory | Until the command ends                                                                                                          |
| Disk   | `node_modules/.cache/tsdraft/reads` in the project, otherwise the user's cache. Keeps up to 64 recently used reads within 2 GB. |

A second command can use the disk copy. A change in file size, time or inode triggers hashing
again. A save within two seconds of a read also triggers it, since a clock tick may hide the
change.

To detect local patches and linked packages, the cache compares code file sizes and times too.

- For a reader it checks the reader folder, excluding dependencies.
- For tsdraft it checks the built library and CLI, `package.json` and standard files.

Cached answers receive the same `checkDrawingRead`, size and hash checks. A failing entry is
removed and the file is read again.

### What the limits do not enforce

The heap's limit holds what JavaScript holds, not what native code allocates. Where Node has its
permission model, the process runs under it, with read access to tsdraft's package and the
reader's alone:

| Node   | The reading process may not                                                                  |
| ------ | -------------------------------------------------------------------------------------------- |
| 22, 24 | write a file, start a process or a worker, load a native addon, or read outside the packages |
| 26     | do any of those, or reach the network                                                        |

**Install only trusted readers.** The command uses readers declared by project dependencies
without asking. On Node 22 and 24, a reader can send data over the network. Node's permissions
help limit mistakes in trusted code.

Readers should bundle dependencies. They can import only their own files and tsdraft. If a reader
fails to load, use the path in the error to check its installation.

| Message                                                                                                                     | What to inspect                                                            |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| “the reader could not be loaded: it was denied reading `<path>`, which is outside its own folder and the running tsdraft's” | A required file or an intermediate link leads outside the allowed folders. |
| “Link the reader's tsdraft directly to the running tsdraft's folder”                                                        | The denied path is in `node_modules/tsdraft`. Check that link.             |
| Other load failure                                                                                                          | Node's message gives the cause, including a denied write.                  |

## Speed

In a checkout of the repository, `pnpm bench` measures the loop: from writing the file to the
benchmark receiving the server's `build` event with the new SVG, not to the page painting it. It
prints where the time of a build went, and the machine's load average.

### Why a second build can be faster

Each build gets a separate process. While waiting for a save, `tsdraft dev` keeps two ready.

- The first loads the usual library and exercises two small drawings, including one using
  `defineStandard` with the built-in standard. It has not read your drawing yet.
- The second starts without preloading code.

On save, the command checks that the preloaded library files still match the copies on disk. If
they do, only your file and its imports need to run. A library change or a drawing that imports
another copy always selects a process with nothing preloaded.

The two waiting processes hold about 180 MB between them, as `ps` counts it, for as long as
`tsdraft dev` runs.

### Interpret the timings

`pnpm bench` reports load average and core count for each drawing. On a machine with load at most
half the core count, both pictures of `examples/site-plan.ts` should arrive well under 100 ms for
spaced saves and under 150 ms for a save immediately after the last build.

On a busy 16-core machine the sheet took 85–90 ms with saves apart, short of the first goal. It
stayed under 150 ms back to back. Each pair below compares a waiting process with the library
loaded against a fresh process at the same load, as for the first build.

| Load average | Sheet, saves apart | Sheet, back to back | `examples/lot.ts`, saves apart |
| ------------ | ------------------ | ------------------- | ------------------------------ |
| 13 to 15     | 90 and 181 ms      | 126 and 167 ms      | 38 and 87 ms                   |
| about 9      | 85 and 181 ms      | 104 and 165 ms      | 36 and 83 ms                   |

For 3,000 entities, where drawing takes most of the time, the two are about 165 and 190 ms at a
load of 9. The first build, the first after the library changed, and every build with another copy
of tsdraft are the second number.

`render` builds once, in a new process, and takes about 330 ms from start to exit on
`examples/lot.ts`, PNG included.

The bench's generated drawing has 5,000 entities, a fifth of them texts, so it takes longer than
the 3,000 above. `timings` in the JSON says where a build's time went: `inspect`, the look at the
text as it plots, takes about as long as `lint` does, and `intent`, the check of the file's export
`intent`, is there when the file has one.
