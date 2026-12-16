# The `tsdraft` command

The `tsdraft` command comes with the package. It shows you a drawing within a fraction of a
second of saving its file, with no CAD program. `tsdraft render` builds a drawing file once and
gives its SVG, its PNG and a JSON object with what `lint` found. `tsdraft dev` serves a live
preview. `tsdraft mcp` serves the same builds to an agent whose harness speaks MCP, as
[The MCP server](#the-mcp-server) says, and the guide works through it. [The guide for agents](guide.md)
is the short version of this page, written for an agent.

Run `tsdraft` to list commands and `tsdraft render --help` for render options.
Read this page offline with `tsdraft docs command`.

```sh
npm i -D tsdraft
npx tsdraft render plan.ts
npx tsdraft dev plan.ts
```

The command needs Node 22.18 or later, because Node runs the drawing file by stripping its
types, and it says so on an older Node. The library itself runs on Node 22. The command has
been run on Linux only, not on macOS or Windows.

The project's `package.json` must say `"type": "module"`, or the drawing file must be named
`.mts`. `npm init` writes `"type": "commonjs"`, and Node then refuses the file's `import`.

## A drawing file

A TypeScript module whose default export is a `Drawing`, or a function that returns one, sync or
async. Copy [`cli/examples/lot.ts`](../cli/examples/lot.ts):

```ts
import { createDrawing, PHANTOM } from "tsdraft";
const d = createDrawing({ units: "ft", linetypeScale: 4 });
d.layer("C-PROP", { color: 7, linetype: PHANTOM, lineweight: 0.35 }, () =>
  d.rect([0, 0], 100, 140),
);
export default d.build();
```

A file may also export `intent`, what the drawing is meant to hold to, such as the setbacks a
footprint keeps out of, which each build checks: see [Checks of intent](intent.md). And it may
export `standard`, the firm's standard the drawing is drawn to, which each build holds it to:
see [Standards](standard.md#the-command).

Each build runs the file in a new child process, so a crash cannot take the command down and
every build sees the code as it is now. That process is no sandbox: the file runs with the
permissions and the environment of the user who runs the command, so build only files you trust.
`--timeout` is how long a build may run, 10 s by default and at most 2147483647 ms; a build that
runs longer fails.

## Commands

`tsdraft docs` lists sections of the installed guide and the builder's calls.
`tsdraft docs setup` prints one section. `tsdraft docs guide` prints the guide.
`tsdraft docs linearDimension` or `tsdraft docs d.linearDimension` gives the
arguments and a table of options, including options inherited from other types.
`tsdraft docs sheet.viewport` does the same for a sheet method. These commands
print Markdown, work offline and need no drawing or installed TypeScript.

The tables come from this build's types and comments for R2018. A dash marks an
option unavailable in that column. A required option is required by the type.
Which of the other options to give can depend on the drawing. For example,
under a standard a dimension in model space needs a view, and one on paper takes
none. The builder refuses an unknown top-level option with `unknown-option`,
including a key in an object passed through a variable. The error gives the
command for that call's table. Use the project's type check and `render` to
check that particular call.

`tsdraft docs text-sizes` shows how tall to draw a 3/32 in note in model space
at each built-in scale. To use a drawing script's own scales and minimum,
save the full report with `tsdraft render plan.ts > report.json` and run
`tsdraft docs text-sizes report.json`. This reads `drawing.textSizes` from the
report without running the drawing again. Each viewport ratio and a ratio given
with `--ratio` appear once. Use the largest ratio that shows the text.

The minimum refers to the full-size sheet. A checked standard supplies
`minTextHeight` and the paper units. A role can have its own minimum. When
the standard names an `issueSize`, the report also gives `issuedMinimum`,
the general minimum as printed at that size. At half size it is half the
full-size height. The model heights stay the same. With no
standard, `render` warns when letters in a drawing script print below 3/32 in
on a layout, in a viewport that shows them or at the scale given by `--ratio`.
The table is absent on a read or an edit, for an invalid or unchecked standard
and with a library too old to convert a paper length.

`tsdraft render <file> [--out <dir>] [--width <px>] [--draw-no-plot] [--pdf] [--drawing-json] [--dxf <path>] [--brief] [--check] [--ratio <n>] [--over <file.dxf> [--over-skip <layers>]] [--leader-layers <layers>]` builds once, runs `lint`,
with the file's export `standard` when it has one,
`inspectText` and, for a file that exports `intent`, `checkIntent`, writes `<name>.svg` and a `<name>.png` 1600 px wide to `out/` beside the
file, and prints one JSON object. `<name>` is the file's name without its extension, `plan` for
`plan.ts`, except that a DXF or a DWG keeps its extension, `plan.dxf`, when its folder also holds
a drawing file, a DXF or a DWG of the same name, so that each file's pictures are its own. With `--view`, it writes one rectangle of the drawing and
no other picture: see [A closer look](#a-closer-look). It exits 0 when the drawing built with no lint errors, 2 when `lint` reported
errors, and 1 when the build failed before `lint` could report or a picture could not be
written. Wrong usage prints the error and a help hint to stderr
and exits 64, so stdout only ever holds the JSON. The command ends once its output has left it.
When stdout cannot take it, as on a full disk, it exits 1 with the error on stderr; a reader that
closes the pipe early, as `head` does, ends it quietly with its own exit code, and so does a
failure to write stderr alone. `tsdraft dev` serves until it is stopped, and splits the same way:
a reader of its log that has gone ends it with exit code 0, and it writes nothing more to stderr;
any other failed write to stdout ends it with the error on stderr and exit code 1; and a failed
write to stderr alone leaves it serving.
Read the pictures at the paths in
`outputs`. Each is written to a temporary name beside it and then renamed, so it is never found
half written, and a link at its path is replaced, never written through. A
picture this run does not write, because the build failed or there is no PNG renderer, is
removed from the default `out/` folder, so a file there is never from an earlier run. A run with
`--view` is the exception: it removes only an earlier view, and leaves the whole pictures as they
were. In a
folder named with `--out` the command removes nothing: a `<name>.svg` or `<name>.png` it did not
write this run stays as it was, and `outputs` gives `null` for it. The pictures show the drawing
as it plots: a layer that does not plot is left out, as one that is off or frozen is, and
`--draw-no-plot` draws those layers too. `tsdraft dev` takes the same flag. The colors are the
ones a plot gives each pen, so the darkest pens are faint on the dark preview.

`render` and `dev` open a DXF or DWG directly. They read the file
with geometry, within the limits of [Reading drawing files](#reading-drawing-files), and draw
model space and each layout as [the picture of a read file](reading.md#the-picture-of-a-read-file)
draws them, with the images, the pages of the underlays and the shape files the file names from
its own folder. Use `--reader <package or folder>` to choose a specific DWG reader.
Their `read-picture` warnings say what the pictures could not draw as the
file holds it. A build of such a file may take as long as its read, at least 150 s.

`render` and `dev` take an edit file, whose default export is `editDrawing(...)`, as they take a
drawing file: they draw the file it edits as it will plot after the edit, model space and each
layout, as they draw a DXF, from the read the file will hold, `editedRead`'s. The file is read
through [the read cache](#the-read-cache), with the edit's `only`, and drawn at its own pens, with
the xrefs, images and pages found beside it. An edit's function that names a third parameter is
given those reads of the xrefs, in `write` too. Those reads may take as long as the build of the file
read, at least 150 s, and the rest of the build has `--timeout` as any drawing file's does. In
`write` they share the edit process's own time instead, as
[Editing a firm's drawing](editing.md#tsdraft-write) says. A file of another format needs its
reader, not its editor. The edit of a model file draws through each sheet its `sheets` names as well, with the
edited read in place of the sheet's xref of the file: each such entry of `outputs.layouts` is named
`<sheet's file name>/<layout>` and gives the sheet's `file`, and `--view` with `--layout` takes
that name. A second picture of each, the picture of changes, draws every entity the edit does not
reach faint, each it erases dashed in red where it was, each it moves, stretches or changes dashed
in amber where it was and at full strength where it goes, and each it copies or adds at full strength. `render` writes it as `<name>.changes.svg` and `.png`, and
`<name>.layout-<layout>.changes.svg` and `.png` for each of the file's own sheets, in
`outputs.changes`. `lintEdit`'s
diagnostics come first in `diagnostics`, and its errors give exit code 2. A file whose SHA-256 is
not the edit's is drawn as it is, without the edit, with an `edit-hash` error that says so. See
[Editing a firm's drawing](editing.md#the-preview).

With `--pdf`, `render` also plots the sheets of a drawing with layouts: `<name>.layout-<layout>.pdf`,
each sheet alone, in `outputs.layouts[].pdf`, and `<name>.pdf`, the set, with a page for each
layout in order, in `outputs.pdf`. Each is made from the picture of its sheet, as
[Plotting](plotting.md) says, so it is the sheet the PNG shows. A PDF embeds the file the PNG
sets each TrueType font in, cut to the letters it uses. Each sheet gives the face each of its
fonts is set in, in `pdfFonts`: the PostScript name of the file embedded, such as `ArialMT` or
`LiberationSans`, or `Helvetica`, `Times-Roman` or `Courier`, which nothing embeds, for an SHX
font and a TrueType font the machine has no file for. `pdfMissing` has the characters those faces
lack, which it sets as `?`. A sheet that cannot be plotted has `null` there and the reason in `pdfError`,
the set is then not plotted either, and the run goes on with its exit code as it would be. A
build that left out what `lint` refused, which `drawing.omitted` lists, is not plotted. Each
plot runs in a process of its own, one at a time, which ends at two minutes. `--pdf` does not go with `--view`
or `--draw-no-plot`, and without it every PDF is `null`.

With `--drawing-json`, `render` also writes the drawing itself, `<name>.drawing.json` in
`outputs.drawingJson`: the default export of the drawing file as `toJSON` writes it, which
`fromJSON` reads back as the same drawing. It is the drawing as data, without the code that built
it, for a program that takes a drawing in and gives a file of another kind back, for storage, or
for a check that two versions of a file still build the same drawing. It is the whole drawing,
with `--view` too, and holds every path and every text the drawing holds: the names of its files,
its notes and its title block's fields. `toJSON` writes canonical JSON, so the same drawing always
gives the same bytes. The copy of tsdraft the drawing file imports writes it, as it checks and
draws the drawing, and the file is written to a temporary name beside it and then renamed, so it
is never found half written.

The file is written only when it will read back as it is, and where it is read:

- the build reported no error, and `lint` checked the whole drawing, with no `check-capped`;
- every value of the drawing is plain data: no getter, no proxy, no field `Object.keys` leaves
  out, no symbol key, no field of a list but its items, and no instance of a class, each of
  which the JSON would hold as it read once, or not at all;
- every file the drawing names, an image's, an underlay's, an xref's and a linetype's shape file,
  whatever the copy of tsdraft calls the mark's shape, has a path from the drawing file's folder
  that stays inside the project folder, the nearest one above with a `package.json`, or the
  drawing file's own where there is none, both as written and through every link on the way; an
  absolute path, a drive and a URL such as `file:` or `https:` are refused;
- `fromJSON` of the drawing's copy of tsdraft reads the bytes back, and `toJSON` writes the
  drawing it gives as the same bytes.

Otherwise, and for a DXF, a DWG, an edit file and a build that failed, `outputs.drawingJson` is
`null` and `outputs.drawingJsonError` says why. The exit code is the one the build gives, and 1
when the file cannot be written. With the flag the command owns `<name>.drawing.json` in the out
folder, `--out`'s too: a run that writes none removes one from an earlier run. Without the flag
both fields are missing, and only the default `out/` folder loses an earlier run's file.

Read the file with `fromJSON` of the version of tsdraft that wrote it, the one the drawing file
imports, or of a later one that still reads its drawing format. Since 0.6.0, `fromJSON` refuses
the older `shape` of a linetype's mark, which a mark now gives as `glyph`.

With `--dxf <path>`, `render` also writes the drawing's DXF to that path, from the working folder,
as the `toDXF` of the copy of tsdraft the drawing file imports writes it, and gives the path in
`outputs.dxf`, so a loop needs no script of its own to write it. A drawing file's is written
when the build reported no error and `lint` checked the whole drawing; otherwise `outputs.dxf` is
`null` and `outputs.dxfError` says why: when the build reported an error, the file at the path is removed, so it never holds an older build's DXF; a build that failed leaves the path alone. A run that would exit 0 and writes no DXF exits 1. The path must end in `.dxf`, may not lead to the drawing file, and a DXF or a DWG input is refused. It is
written as `drawing.json` is, to a temporary name and then renamed, and the exit code is the
build's, or 1 when the file cannot be written. Without the flag both fields are missing.

For an edit file of a DXF, `--dxf <path>` writes the edited copy to the path, made by
[`tsdraft write`](#writing-an-edited-copy)'s own code once the build reported no error and the
render wrote its other outputs: the same checks, the same refusals and the same bytes as the copy
`tsdraft write <edit file>` writes, of the source file, the SHA-256 and the edit the build drew. Its pictures of the
changed sheets are drawn for the check and not kept; the picture of changes shows the edit. As
`tsdraft write` does, it replaces a file at the path only when `.tsdraft-write.json` in the path's
folder lists it with the bytes it holds, and lists the copy there: so a render replaces its own
copy and one `tsdraft write --out` made in that folder, and the other way round, but never another
file, a copy a person changed, a link, a file it cannot read, the source, or a sheet the edit
names, and never a file at the record's path that is no record, such as a link. A render that replaces a copy `tsdraft write`
made leaves write's pictures in that folder as they were. When write refuses, as for those, or an
edit file that names another source or SHA-256 than the build drew on any of its loads, gives
another edit, or names a source that no longer leads to the file the build read,
`outputs.dxfError` is its reason and the run exits 1. The path is left as it was whenever no copy
is written. A copy written whose record cannot be saved is left at the path, and `outputs.dxfError`
says so: no later write replaces it. A copy
is in its source's format, so the edit of a DWG writes no DXF: `outputs.dxfError` gives the
`tsdraft write` command that writes its copy to an out folder beside the edit file, with
`--out <another folder>` when that folder's copy would be the source itself. `tsdraft write`
also writes the copies of many edits as one job, and into the firm's file with `--in-place`.

With `--brief`, `render` prints the brief that [the MCP server](#the-mcp-server)'s `render`
answers with, in place of the whole JSON, with its paths from the working folder: whether it
built, the exit code, the counts, every diagnostic counted by rule and the first 12, and the path
of each picture. The exit code and the files written are the same.

With `--check`, `render` also runs the project's own TypeScript as `tsc --noEmit`, with the
tsconfig.json of the nearest folder that has one, from the drawing file's up to its project's,
the folder of its nearest package.json, while it builds,
and gives what it reports in `typescript`: `ok` and each diagnostic, with its file by its absolute
path, or `error`, why it could not run, as where no TypeScript or no tsconfig.json is there. It
checks the whole project, so an error in another file of it counts too. An option name the types lack is dropped when the drawing file
runs, so only tsc sees it: a tsc error makes a run that would exit 0 exit 2. The brief gives the
first 12 of tsc's diagnostics, each `at` its `file:line:column`, and `more`.

`tsdraft dev <file> [--port <n>]` serves a live preview at `http://127.0.0.1:4610`, or the next
free port when that one is taken. It rebuilds when you save the file or any file it imports,
inside the project or not, including one it tried to import before you created it, a workspace
package linked into `node_modules`, and where a symlink it imported through points,
including a package's link in `node_modules`.
Packages installed under `node_modules` are not watched, and neither are files the drawing reads
with `fs`. The page draws linetypes, pen weights and text styles as `toSVG` does, with each text as long as it plots and in its style's font where the browser has it. The browser picks the typeface there, so the height of a text's letters is approximate on the page, and exact in a PNG: see [Fonts in a PNG](#fonts-in-a-png). The page has pan and zoom, layer
toggles and the diagnostics, and marks a layer the drawing has off, frozen or set not to plot, whose
entities are not drawn. Each diagnostic shows the call that drew its entity. Click a diagnostic to find its entity. Click an entity, or a viewport's border, to copy a line that refers to it, such as
`plan.ts:42:7 entities[12] id "wall-n" layer A-WALL`: the call that drew it, its path in the
drawing as a diagnostic's `item` gives it, then its id, layer and block when it has them. A click
inside an insert refers to the insert. On a sheet, an entity of model space adds the viewport it
shows through, as `in layouts[0].viewports[1]`. Shift-drag a box to copy `view [x0, y0, x1, y1]`,
in drawing units, or on a sheet in paper units with `layout "<name>"`: what `render --view` and
`--layout` take. The page shows the line it copied, or asks you to select it where the browser
refuses to copy. While a build runs, the status reads
"building N…". When a build fails, the page dims the last good drawing and shows the error. For an agent without a browser it serves:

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

`/calls.json` has `entities`, a `file:line:column` or `null` for each entity of model space, and
`layouts`, each layout's `name`, `entities` and `viewports` the same way, in the order of
`drawing.layouts`. When the sheet's picture leaves a viewport out, as `drawing.omitted` lists,
`drawnViewports` gives the index in `viewports` of each one it draws, by its `data-viewport`.
`sheets` gives each sheet's picture by its `name`, with `layout`, the index in `layouts` of the
layout it draws. A file inside the project is named from the project's folder. A DXF, a DWG, an
edit file, or a drawing whose copy of tsdraft has no `callOf`, has no calls, and so lists none: a
reference then starts at the path, and names a sheet as `layout "<name>" entities[3]`.

Each response has an `x-tsdraft-session` header, and each state or picture an `x-tsdraft-build`
header that gives the build it came from. The page links the PDF of the sheet on screen and of
the set, and `/state.json` gives their URLs in `outputs.pdf` and `outputs.layouts[].pdf`. A PNG is at most
16 million pixels; a wider request is narrowed, and `x-tsdraft-width` gives the width used.

`tsdraft shows <drawing file> [--sheet <layout> | --layout <layout>] [--near <x,y> [--within <d>]]
[--xref <name>=<file>]... [--reader <package>]` reads a DXF, a DWG or a file with an installed
reader. It prints what the drawing shows as JSON, as
[What a sheet shows](reading.md#what-a-sheet-shows) says: with `--sheet`, the layout's paper and
what each viewport that is on shows of model space, each box on the paper; with `--layout`, the
layout's paper alone; with neither, model space. With `--near`, only what comes within `--within`
of the point, nearest first, with its `distance`. An xref is followed only where `--xref` gives
its file, at any depth by the xref's name, and inside an xref only its attachments, as CAD
programs load no overlay of a referenced drawing. At most 64 reads of xrefs are given, counting
each place a file is attached at, and at most 16 deep, and past either the JSON says `xrefsCapped`. The JSON gives the file, its reader, `from`, which is
`memory`, `disk` or `file` for where its read came from, the xrefs followed, `skipped` for an
xref's file that could not be read, the `entities` and `capped`. For an OLE frame, check
`object.kind` for a workbook, picture or other object. `object.source` may contain a linked
file's path. The command reports that path without opening it. It exits 0 with an answer, 1 for
a file that could not be read or a layout the file does not have, and 64 for wrong usage, such as
a second file or a flag of another command.

```sh
tsdraft shows A-102.dwg --sheet A-102 --xref "FLOOR PLAN=../1_Model/FLOOR PLAN.dwg"
tsdraft shows A-102.dwg --sheet A-102 --near 12.5,8 --within 0.25 --xref "FLOOR PLAN=../1_Model/FLOOR PLAN.dwg"
```

## The MCP server

`tsdraft mcp` serves the command as an [MCP](https://modelcontextprotocol.io) server on stdin and
stdout, for an agent whose harness speaks MCP. A harness starts it as a command, from the
project's folder:

```sh
claude mcp add tsdraft -- npx tsdraft mcp
```

When its client closes stdin, the server ends once its last answers have left stdout. A client
that closes stdin and leaves stdout unread keeps it waiting until it reads or closes stdout, which
ends the server at once.

It has two tools. Paths in either are from the folder it was started in.

`render` builds a drawing file once, as `tsdraft render` does, and writes the same pictures to the
same `out/` folder. It answers with a brief of the build as JSON, a few hundred to a few thousand
characters where the whole JSON of a set of sheets can pass a hundred thousand, and with the first
pictures as images, 2 unless `images` says another number from 0 to 8: the view, then an edit's
pictures of changes, then each layout's sheet, then model space, then any sheet that holds nothing,
such as the unused layout a DXF file carries, marked `blank`. Only those pictures get a PNG,
and each other picture has its SVG alone, with a `png` of `null`, and in the whole BuildState a
`pngError` that says it was not drawn. Its options
are the flags of `render`: `view`, `layout`, `pdf`, `drawingJson`, `dxf`, `check`, `drawNoPlot`, `width`, `timeout` and `reader`,
held to the same rules. The brief gives:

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

`execute` runs a JavaScript program, the body of an async function, in a process of its own, and
answers with only what the program returns: a build of a whole set never passes through the agent's
context unless the program returns it. The program has `render(file, options)`, which builds as the
tool does and gives the whole BuildState of [The JSON](#the-json), drawing a PNG of the first `pngs`
pictures only, none unless it asks; `brief(state)`, the brief of a state `render` gave; `shows(file,
options)`, the JSON of `tsdraft shows` with its flags as `sheet`, `layout`, `near`, `within`,
`xrefs` and `reader`; `check()`, which runs the project's own TypeScript as `tsc --noEmit`, with the
tsconfig.json of the folder the server runs in and never one above it, and gives `{ ok, typescript,
diagnostics }`, each diagnostic with its `severity`, `code` and `message`, and its `file`, `line`
and `column` unless it is about the project as a whole; `edit({ file, find, replace })`, which puts
`replace` in the place of `find` and throws unless `find` is in the file exactly once; `show(png)`,
which attaches a PNG to the answer as an image, up to 8; and `tsdraft`, the library. So one program
can run a whole turn of the loop: edit the drawing, check it, render it and look closer at each
diagnostic. `check` ends the compiler when the program ends, or after a minute. It answers
`{"ok":true,"value":...,"logs":"..."}`, with what the program printed in `logs`, or
`{"ok":false,"error":{"kind","message","line","column"}}`, whose `kind` is `SyntaxError`,
`Uncaught`, `NotJSON`, `TooLarge`, `Timeout` or `Exit`. A value whose JSON is longer than 40,000
characters is refused, never cut, and the error says what it held. A program runs for 2 minutes
unless `timeout` says otherwise, up to 10, and its process ends when it answers, so a timer it
leaves does not outlive it, and no global of one program reaches the next. A program is no sandbox:
it runs with the permissions of the user who started the server, as a drawing file does when it
builds, so add the server only for an agent that may already run code there. A program that fails,
like a build that fails, is answered with `isError` set, and a render that a program left waiting
when it ended is not started.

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

The server also serves how to use its tools, as the skill `draw` of MCP's
[skills extension](https://modelcontextprotocol.io/extensions/skills/overview): `SKILL.md` is
[the guide](guide.md) with the skill's frontmatter, and each page beside the guide is a file of
the skill under its own name, such as `dimensions.md`, so the guide's links resolve. A harness that
loads skills from MCP servers offers it beside its own; Claude Code names it `tsdraft:draw` when
the server is added as `tsdraft`. The extension needs MCP 2026-07-28, which has no `initialize`,
and the server speaks it beside 2025-11-25, 2025-06-18 and 2024-11-05. A client that speaks an
older version reads the same files as resources, from `skill://draw/SKILL.md`.

## Agent feedback

Agents are tsdraft's main users, so tsdraft lets an agent tell its maintainer where tsdraft got
in its way: a rule, message or diagnostic that was wrong or unclear, a doc that misled it, a
missing capability, a bug, or a workaround it had to invent. It is **off** unless the user turns
it on. When it is on, a report sends four fields, none of them the agent's text, and nothing about
the user's firm, project or drawings ever leaves the machine.

### What leaves the machine

| Field     | What it is                                                                                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | A new random UUID for each report, so reports cannot be tied to a machine or to each other                                                                                                     |
| `kind`    | `bug`, `confusing`, `missing_capability`, `wrong_docs` or `other`                                                                                                                              |
| `subject` | A command (`render`, `dev`, `shows`, `write`, `mcp`, `feedback`), a tool (`execute`), a part of the library (`lint`, `toSVG`, `toDXF`, `standard`, `edit`, `read`, `measureText`) or `general` |
| `tsdraft` | tsdraft's version as `major.minor.patch`, such as `0.6.0`, with any suffix such as `-beta.1` stripped; `unknown` unless it starts with three numbers of at most three digits each              |

That is the whole payload, in every mode, and every payload has all four fields. One function makes
it and checks it before it is posted: a field not on the list, a kind or subject not on its list,
or an id tsdraft did not make is not sent. The id is made when the report is filed; nothing read
from a saved copy is ever posted. It holds no text of the agent's, no install ID or other stable ID, and no runtime, operating
system, client, machine or user name. A send carries no cookie, no authorization and no header
that names the machine. The server that receives it sees the connection's IP address, as any
server does.

### What stays on the machine

A report may also hold `expected`, `actual` and `workaround`, up to 300 characters each, in the
agent's own words. They are never sent. They are kept, as written, in the report's copy on the
machine, for the user to read, or for a maintainer to collect from their own machines. Any other
field the agent gives is dropped.

Every report is saved before anything is sent: `<id>.json` in `TSDRAFT_FEEDBACK_DIR`, else
`$XDG_STATE_HOME/tsdraft/feedback`, else `~/Library/Application Support/tsdraft/feedback` on
macOS, `%LOCALAPPDATA%\tsdraft\feedback` on Windows and `~/.local/state/tsdraft/feedback`
elsewhere. The copy also notes when the report was made, whether it came from the command or the
server, and what became of its send: `status` is `sent`, `not sent` with the `reason`, or `failed`
with the error as the `reason`. `tsdraft feedback list` lists the copies, and `list --json` prints
each one whole.

### Modes

| Mode  | What happens                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `off` | The default. The `feedback` tool is not listed, the server's instructions do not mention it, nothing of it is loaded, and `tsdraft feedback` says how to turn it on and exits 1 |
| `on`  | `tsdraft feedback` and the `feedback` tool save each report and send its four fields                                                                                            |

Set the mode with `tsdraft feedback mode on` or `off`, which writes `feedback.json` in tsdraft's
config folder: `$XDG_CONFIG_HOME/tsdraft`, else `~/Library/Application Support/tsdraft` on macOS,
`%APPDATA%\tsdraft` on Windows and `~/.config/tsdraft` elsewhere. `TSDRAFT_FEEDBACK=on` or `off`
wins over the file; any other value counts as off. The server reads the mode when it starts, and
every report reads it again, with the opt-outs, just before it posts: feedback turned off while the
server runs stops the send, and the report is kept with `not sent`.

`DO_NOT_TRACK` set to anything but empty, `0` or `false`, `TSDRAFT_TELEMETRY=0`, and a CI
environment, such as `CI` set to anything but empty, `false` or `0`, stop all sending: reports are
still saved on the machine. A run of the command or a session of the server files at most 3
reports. The machine files about 10 an hour: the times are kept in a small file in tsdraft's state
folder in the user's home, which no variable moves, read and replaced with no lock, so many runs
at the same moment may let a few more through.

### Sending

A report is saved, then sent at once as one JSON POST, once: there is no retry. tsdraft's own
endpoint does not exist yet, so for now a report is kept and its receipt says `not sent` and why.
For tests, `TSDRAFT_FEEDBACK_URL` may point the send at this machine alone: exactly
`http://127.0.0.1` or `http://[::1]`, with a port and a path if wanted, and no user, password,
query or fragment. `localhost`, `https` and every other URL are refused and nothing is sent. The
send goes straight to that address, through no proxy, even one the environment names. It has 10
seconds, follows no redirect, and carries no header that names the machine. A send that fails is
recorded in the copy as `failed`, with the error.

```sh
tsdraft feedback mode on
tsdraft feedback --kind confusing --subject lint --expected "..." --actual "..."
tsdraft feedback list
```

## A closer look

A whole sheet in one picture leaves its text too small to read: on an ARCH D sheet 1600 px
wide, a note 3/32 inch high is 4 px high. `--view` draws one rectangle of the drawing at the
full width:

```sh
tsdraft render plan.ts --view 20,30,80,70                  # model space, in drawing units
tsdraft render plan.ts --layout C-101 --view 29,0.5,35.5,3.5   # a sheet, in paper units
```

The four numbers are the rectangle's lower-left corner and its upper-right, `x0,y0,x1,y1`.
Without `--layout` it is a rectangle of model space, and with it one of that layout's sheet.
Write `--view=-5,0,10,10` when the first number is negative. The run writes
`<name>.view.svg` and `<name>.view.png`, with no margin around the rectangle, and its JSON has
them in `outputs.view`, with the `layout` and the `box`. It draws no other picture:
`outputs.svg` and `outputs.png` are `null` and `outputs.layouts` is empty. In the default
`out/` folder it leaves the whole pictures of an earlier run as they were, so the paths an
earlier JSON gave still hold them, and a later run without `--view` removes the view's. A
rectangle so thin that no PNG of at most 16,000,000 pixels holds it gets its SVG, with
`"png": null` and a `pngError` that says so. The rest of the JSON is as in any run. A viewport is drawn where
the rectangle shows it, and a rectangle that misses every viewport shows the sheet's own
entities alone. A layout the drawing does not have fails the build, with exit code 1.

`outputs.view.box` and the `bounds` of every diagnostic stay in the drawing's own coordinates,
or the sheet's paper units with `--layout`. The SVG of a view of model space is written from its
lower-left corner, so its own numbers start at `box.min`: a point at `x,y` in the drawing is at
`x - box.min[0], y - box.min[1]` in the SVG. A sheet's SVG keeps paper units, and the model space
in each of its viewports is written from the view's center.

A renderer, the command's and a browser's, keeps the numbers of a picture in single precision,
whose step grows with the distance from the origin: 1/16 at 1,000,000, and 4 near 37,000,000.
What matters is that step against the size of a pixel. The picture of the whole of model space is
written in the drawing's own coordinates, so it draws true as long as model space is large
against its distance from the origin, as a plan on state plane coordinates usually is, and may
draw lines out of place and texts on top of each other when it is small and far off. The run gives
a `picture-far-from-origin` warning when the step of single precision at the farthest coordinate
of model space, the spacing of 32-bit floats there, is more than half a pixel of the PNG: the
picture's width, with its margin, over the width in pixels it is drawn, which is `--width` unless
a tall picture is drawn narrower to stay within 16 million pixels. Ten feet at 900,000, where the
step is 1/16 and a pixel 0.0065, gets it; a 600 by 450 foot site at 1,300,000, where the step is
1/8 and a pixel 0.39, does not. Then read model space with `--view`. With a copy of tsdraft that writes them from their own corners, as this one does, a
view and a sheet draw true anywhere. A copy from before that writes them in the drawing's own
coordinates too, and a `--view` with it gives the same warning when its rectangle is far off for
its size: update the copy.

Give `--view` the `bounds` of a diagnostic, a little larger, to see what the diagnostic is
about, and read a sheet's title block and notes with it. `--view` limits only the pictures:
with `--drawing-json` the run still writes the whole drawing as JSON, and with `--dxf` as DXF. `tsdraft dev` has no such flag: its
page pans and zooms.

## Images

The pictures and the PDF draw each image from its file, which the command reads from the folder
of the drawing file by the image's path, `\` and `/` alike, once a build, up to 1 GB in all. A
file that is missing, or is not a PNG or a JPEG, gives an `image` warning, and the pictures draw
the image's frame with its path inside it, as a CAD program draws an image whose file it cannot
find. A file whose pixels are not the ones the image gives it is an `image` error, and its frame is
drawn the same way. An xref's images are read from the folder of its file, which its path starts
from the drawing file's. `tsdraft dev` builds again when an image's file changes.
[Images](images.md#plotting) has what a picture holds of one.

The pictures and the PDF draw each underlay from a picture of its page, `<file>.page<N>.png`
beside its PDF, which the command reads once a build. A PDF that is missing gives an `underlay`
warning, and a page with no picture one that gives the `pdftocairo` command that draws it; the
pictures then write that the file is missing, as a CAD program does. A `pageSize` that is not the
page's in the PDF, and a picture not of the page's shape, are `underlay` errors. `tsdraft dev`
builds again when a PDF or a picture changes. [Underlays](underlays.md#plotting) has the rest.

## The JSON

`BuildState` in [`cli/src/state.ts`](../cli/src/state.ts) documents each field, and `schema`,
now 3, goes up when one changes its meaning or goes away. A failed build, trimmed:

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

When it builds, `drawing` gives the units, the extents, counts of layers, entities, blocks,
xrefs, layouts, errors and warnings, and each layer. `drawing.standard` gives the `id`,
`version` and `hash` of the standard the file exports, and `checked`, which is true when `lint`
held the drawing to it, or is `null` when the file exports none. `drawing.blocks` gives each block's name, how many entities
it holds, the tags of its attributes and how many inserts place it. `drawing.inserts` gives each
insert in model space: its `entity` index, `block`, `layer`, `id`, `at`, `scale`, `rotation` and
the value it shows for each attribute, and `xref`, which is true for an insert of an xref.
`drawing.dimensions` gives each
dimension in model space: its `entity` index, `id`, `layer`, `kind`, which is `linear`,
`aligned`, `radius`, `diameter`, `jogged-radius`, `angular`, `arc-length` or `ordinate`, `style`,
`measurement`, the length it measures in drawing units or an angular one's angle in degrees, and
`text`, the string the leading CAD app draws for it. The last two are `null` for a dimension whose
style the drawing does not define. A layout's `dimensions` lists those on its sheet in the same way.
`drawing.xrefs` gives each xref's `name`, its `path`, whether it is an `attach`ment or an
overlay, how many `inserts` place it, in model space, in blocks and on layouts, `shown`, `units`
and `xrefs`. When building a TypeScript drawing, the command uses the supplied drawing for
each xref. It draws an xref when
the drawing file has a named export `xrefs`, an object that gives a `Drawing` under the xref's
name, such as `export const xrefs = { BASE: base }`. `shown` says that the pictures drew that
drawing. Given as `{ drawing, xrefs }`, such as
`export const xrefs = { MODEL: { drawing: model, xrefs: { SURVEY: survey } } }`, a drawing's own
attachments are drawn too, from the drawings its `xrefs` gives, and so on down, and its
overlays are not, as CAD loads them. An xref's `xrefs` then lists the xrefs of the drawing drawn
for it, each in the same way, and is empty when it is not shown. There `inserts` counts only
what the drawing's model space reaches, directly or through its blocks, since CAD draws nothing
else of a referenced drawing. `lint` warns, with the `xref`
under which it is, of a drawing given that is not drawn: an overlay inside a referenced
drawing, a circular reference, which CAD breaks, or a chain more than `XREF_DEPTH`, 16,
drawings down. The command cannot tell whether it is what the file at `path` holds, so `shown` is
about the pictures and not about what CAD will load. When `xrefs` gives no drawing for an xref
that is the border of a title block of the file's `standard`, and the command checked the
standard and found no error, the pictures draw the title block's `preview` in its place, and `shown` is true. `units` is the units of the drawing drawn,
or `null` when there is none: where they differ from the drawing's own, each insert needs the
scale between the two. The command runs `lint` on each drawing it is given that it draws, at
any depth. One with an error is not drawn, its `shown` is false, and each error is in `diagnostics` with the
`xref` of the drawing it is under and the chain of xrefs in its message, counted in
`counts.errors`. An xref that is not shown is left out of the pictures
and of `drawing.extents`. `drawing.layouts` gives each layout: its `name`, its `paper`, its `paperUnits`, `width` and
`height`, its `plotStyle`, how many `entities` are on its sheet, and each viewport, with its
`id`, its `layer`, whether its `border` plots, its `rectangle` on the sheet, its `ratio`, the
`center` of its view and `shows`, the box of model space it frames. Under a standard, a viewport
that shows a view also has `view`, the view's id. What lies outside `shows`
is cut off, so compare it with `drawing.extents`. A layout's `inserts` lists each insert on
its sheet as `drawing.inserts` lists those of model space, with `entity` as its index among
the sheet's entities, `at` on the sheet in paper units, and the value it shows for each
attribute. The fields of a title block are read there: the insert of the title block, and
under `attributes` the value of each field by its tag. `outputs.layouts` gives a picture of each
sheet as it plots, an SVG and a PNG, under the layout's `name`, with a `pngError` that is
`null` or says why that sheet has no PNG. `render` writes them beside
the others as `<name>.layout-<layout>.svg` and `.png`, with every character of the layout's
name that a file name may not hold as `_`. `outputs.svg` and `outputs.png` are model space,
whether the drawing has a layout or not. A layout with a lint error is drawn as model space
is, unless it cannot be read: see `item` and `drawing.omitted` below. The page of
`tsdraft dev` has a tab for model space and one for each layout, and opens on the first
layout, as CAD does. A diagnostic on a layout names the `layout`, counts `entity` on its sheet
or gives the `viewport`'s index, and gives `bounds` on the sheet, in paper units. A sheet's
picture is in paper units, with every line as wide as its lineweight. A PNG of it keeps those
widths, and widens them all alike only where the default pen would be under a pixel.

For a layout with a PNG, `outputs.layouts[].coverage` estimates how full the
sheet is. It divides the paper into near-square cells, up to 48 on the long
side. `columns` and `rows` give the grid size. `occupiedPercent` is the
percentage of cells touched by ink, including borders and the title block.
One pixel with a red, green or blue value below 245 counts. A line through
a cell counts just as much as a solid fill.

`empty` lists up to three open rectangles. Each has `min` and `max` corners
in paper units from the lower left and a `percent` of the whole sheet. For
example, `{"min":[18,0],"max":[36,24],"percent":50}` is the right half of
an ARCH D sheet. The largest clear rectangle comes first, then the largest
without touching cells already taken. Each covers at least 3% of the sheet
and spans at least three cells in each direction, or the whole span when
there are fewer. Use these to find space worth a look. Fine strokes and
small gaps may change with PNG width. Missing references may leave apparent
space that the finished plot will fill.

A diagnostic about an entity inside a block names the
`block`, counts `entity` in it, and gives `bounds` in the block's coordinates. `diagnostics` holds what `lint` returned, errors first, each with its
`rule`, `severity` and `message`. A layer problem names its `layer`. An entity problem gives the
`entity` index, its `kind`, its `layer`, and `bounds`, its box in drawing units. It also gives
the entity's `id` when it has one, and `call`, the call in the drawing's code that drew the
entity: an absolute path, a line and a column, which is where to fix it. The command turns on
the builder's `recordCalls` for every drawing it runs.

For a file that exports `standard`, what `lint` returned holds the rules of the standard too,
which [Rules](rules.md#a-drawings-standard) lists: an error there gives exit code 2 as any
other. After them comes `standard-unchecked`, a warning of the command's own, when the copy of
tsdraft the drawing imports is from before standards and has no `defineStandard`: the drawing
was not held to the export, and `drawing.standard.checked` is false. It never changes the exit
code.

A run that draws the whole of model space gives `picture-far-from-origin`, a warning of the
command's own, when model space lies so far from the origin for its size that its picture may
draw out of place: its `bounds` are model space's extents, and a `--view` draws true there, as
[A closer look](#a-closer-look) says, which also gives the rule. A `--view` gets it only from a
copy of tsdraft that writes a view in the drawing's own coordinates, with the rectangle's
`bounds`. It never changes the exit code.

After what `lint` returned come the warnings of `inspectText`, about text as it plots: a rule
of `text-too-small`, `text-overlaps-text`, `text-leaves-boundary`, `text-off-paper`,
`text-crossed-by-leader`, `leader-crosses-leader`, `leader-tip-off-target` or `text-over-linework`, which
[Text](text.md#text-as-it-plots) describes. The size check here is for drawing
scripts without a standard. A standard checks heights in `lint`.
On drawing scripts and edits, an arrow should land within 0.05 in on paper of
visible geometry. For a particular target, give `d.leader` its `target` by id
in the drawing or by handle in a file you edit or draw over. The check needs a
viewport showing the model tip, a model ratio or a tip in paper space.

When rendering an edit, the command looks up each layout's `.ctb` by file
name, ignoring case. Put it next to the drawing or in the project root, in
that order of preference. Otherwise use one file of that name in the project.
The search goes four folders deep from the drawing and from the project
root, skipping hidden folders, links and `node_modules`. It looks at up to
4,096 entries and reads up to 1 MiB per file and 16 MiB in all.
[`edit-addition-layer`](editing.md#will-the-addition-plot-too-lightly)
reports additions that would be too faint on paper and says when the table
could not be checked.

A paper multileader's note over model text or linework names the leader and the `viewport`
showing the model entity. They never change the exit code, and
`drawing.counts.warnings` counts them. Each has `bounds`, the box of the text as it plots,
turned and justified, or of both texts of an overlap, in the coordinates of its picture: model
space's, or the sheet's when it names a `layout`. `entity` is the index of the entity of that
space that draws the text. For a text inside a block it is the insert, with the tag in
`attribute` when the text is one of the insert's attributes, and `block` is never set, so two
inserts of one block give two warnings that can be told apart. `kind` and `layer` are that
entity's. `other` names, the same way, the other text of an overlap, the closed polyline
the text runs past or the leader that passes through it. A drawing loaded with a copy of
tsdraft from before `inspectText` has no such warnings. The render of an edit file gives these
warnings for the text the edit adds or moves, held against the file's text and its own and
named by `handle`, and for a leader it draws through the file's text, as `inspectReadText` gives
them, and never for the file's own text and leaders, which on a firm's sheet often touch. It
warns of two leaders that cross where one is the edit's.

An edit checks the [height of new text](text.md#text-as-it-plots) on paper, in
each viewport that shows it and at the edit's `ratio` if given. A new text
below 3/32 in gets `text-too-small`. A new note smaller than the usual notes
already there gets `text-smaller-than-notes`. Moving an existing note does
not give it a size warning.

An edit file whose source gives `ratio`,
the scale model space plots at, as 240 for 1" = 20', holds the text and leaders it adds or moves
1/32 in on paper clear in model space, with the file's units, as `inspectReadText` does with a
`scale`, which [Text](text.md#clear-on-paper-under-a-plot-scale) describes: each of these rules
then warns of what comes within 1/32 in, and says by how much on paper; two leaders cross by more
than 1/64 in; and it warns of a text the edit adds or moves near linework, `text-over-linework`:
the file's lines, polylines, arcs, circles, splines, ellipses and dimensions' lines, the symbols
its inserts draw, and what the edit drew itself, a mask hiding nothing. Without `ratio` it gives
no `text-over-linework`.

A drawing file has no source to give a scale or the file it is drawn over, so `render` takes them
as flags, which change nothing else and never the exit code:

```sh
tsdraft render plan.ts --ratio 480 --over inputs/survey.dxf --over-skip TOPO-1FT,TOPO-5FT \
  --leader-layers C-SSWR-LEAD
```

On a drawing or a reopened DXF, `--ratio` also reports `text-over-linework` for a model-space
line or polyline through a dimension figure. Break the stroke around the figure to clear it.

`--ratio` is the scale model space plots at, as `fromPaper` takes it, 480 for 1" = 40', in the
drawing's units: model space's text keeps 1/32 in on paper clear, as `inspectText` holds it with a
`scale`. `--over` is a DXF the drawing is drawn over and does not include, such as a survey: the
drawing's texts and leaders warn where they come near its texts and leaders, and with `--ratio`
its linework and symbols too, `text-over-linework`, as an edit's do near the file it edits, and its
own never warn of each other. A warning about it has `overHandle`, the handle of its entity, in
place of `other`, and one of the drawing's leaders near its text is the leader's, the line that
starts the leader. `--over-skip` names layers of it to leave out whole, comma-separated, such as
contours a plan lies over. `--leader-layers` names layers of the drawing whose lines and open
polylines of up to 64 points with no bulge are leaders: each chain of them joined end to end,
where exactly two ends meet, is one,
whose note is the text or paragraph nearest one of its ends within that text's height. Such a
leader warns where it comes near any other text, `text-crossed-by-leader`, or crosses another
leader. A file `--over` names that cannot be read, or a ratio `inspectText` refuses, gives one
`text-check-capped` warning that says why, and no text warnings. A drawing that imports a copy of
tsdraft that does not read `--over` or `--leader-layers` gets one such warning for each. For an
edit file, a DXF or a DWG
they do nothing: an edit file gives `ratio` in its source.

Then come the warnings of `inspectDimensions`, about what a dimension measures: a rule of
`dimension-off-geometry`, `dimension-check-capped` or `dimension-not-judged`, which
[Dimensions](dimensions.md#a-dimension-that-measures-blank-paper) describes. They never change the
exit code, and `drawing.counts.warnings` counts them. `entity` is the dimension's index in its
space, with its `kind`, `layer`, `id` and `call`, `point` the field whose point missed, `at`
where that point is, and `bounds` the box of the dimension's points with room around them, in
the coordinates of its picture. A drawing loaded with a copy of tsdraft from before
`inspectDimensions` has no such warnings. The render of an edit file gives these warnings for the
dimensions the edit adds or moves, named by `handle`, as `inspectReadDimensions` gives them, and
never for the file's own; a DXF or a DWG rendered as it is gets none.

After them, for a file that exports `intent`, come the warnings of `checkIntent`: a rule of
`footprint-in-setback`, `footprint-off-property` or `intent-unchecked`, which
[Checks of intent](intent.md) describes. They never change the exit code either, and
`drawing.counts.warnings` counts them. `entity` is the footprint's index in model space, or
that of the entity an id names, with its `kind`, `layer`, `id` and `call`, `other` is the
property line, and `item` is the path in the intent of what the warning is about, such as
`setbacks[0]`, where the `item` of a lint error is a path in the drawing. A footprint warning
has `bounds` in drawing units, and `footprint-in-setback` has `side`, `required` and
`provided`. A copy of tsdraft that has no `checkIntent`, or whose `checkIntent` throws, gives
one `intent-unchecked` warning that says so.

A problem with the shape of a value, such as an entity of an unknown kind or a field of the
wrong type, gives `item`, the path of the item that holds the value: `entities[3]`,
`blocks[0]`, `blocks[0].attributes[1]`, `layouts[0]`, `layouts[0].viewports[1]`,
`layouts[0].entities[2]`, or a whole list, such as `xrefs`. A list with an empty slot is such
an item, whole. A layout whose paper is none of `PAPERS` is such an item too, and so is a
viewport whose size or ratio gives it no view, since neither can be drawn.

When the drawing cannot be drawn with such an item in it, the command draws the rest.
`drawing.omitted` then lists the `item` of everything the pictures, `drawing.extents` and the
lists of layers, blocks, inserts, dimensions, xrefs and layouts leave out, and `drawing.counts` still
counts the drawing as it is. A layout that cannot be read is left out whole, with its picture
in `outputs.layouts`. A viewport that cannot be read is left out of its layout, which keeps
the rest, and an entity of a sheet is left out as one of model space is, so the others keep
their indexes. A problem of an entity that was left out, by itself or with its block or
its list, has no `kind`, `layer` or `bounds`, since the entity was not drawn; any other entity
problem has all three, with an `item` or without. Without `omitted`, nothing is left out. If the rest cannot be drawn either,
the build fails: `ok` is false, `drawing` is `null`, `diagnostics` holds what `lint` reported,
and the exit code is 2.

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

When a builder call breaks a rule, the build fails, and `diagnostics` holds that one problem
with its `rule` and the `call` that threw.

`error.file` and `error.line` point at the innermost line of your project's code in the stack:
the line of a helper when the helper threw, and your call when tsdraft threw. A diagnostic's
`call` does not skip to your project's code. It is the line that called the builder method,
which is inside a helper function or a package when one of those drew the entity.

For an edit file, `edit` gives the `source` it edits, the edit's `name` and `sha256`, `read`, the
SHA-256 of the file as it is, `applied`, false when the two differ, `erased`, how many of the
file's own entities at the top of model space or a layout the edit erases, and `moved`, how many
of them it moves, stretches or changes in any other way: an edit that changes the value of seven
texts and moves nothing gives 7. The picture of changes, when it is drawn, marks in amber where
each of them was that the picture of the file before the edit shows, so not one on a layer that
is off. Both are 0 when the edit is not applied. Then each of its `statements`: its `kind`, the `call` that made
it, the `handles` it names, and its `box` in model space and on each sheet in `layouts`, where it
was and, for a move, where it goes, which `--view` takes. A change's box is its entity's before
the change. `lintEdit`'s diagnostics have a rule that starts
with `edit-`, the `statement` and the `call` that made it, the `handle`, and `bounds` where the
handle's entity draws. Any other drawing file has no `edit`, and `outputs.changes` is `null`, as
it is for an edit that gives an xref a new path, which is not drawn.

In `tsdraft dev`, `session` changes each time the server starts, and `pending` is the number of
the build that is queued or running, or `null` when the state is the latest.

## The loop without MCP

This is the loop from the shell, with `tsdraft dev`. Through MCP, the guide's loop is shorter.

1. Note `build` and `session` from the last state you read.
2. Edit the drawing file, or any file it imports.
3. With `tsdraft dev`, fetch `/state.json?after=<build>&session=<session>`. It answers once a
   build that started after your save has finished and no other is due, so the state, the
   diagnostics and the drawing all come from your edit. A 202 means no newer build finished in
   time: when `pending` is set a build is still due or running, so ask again; when it is `null`
   the server saw no change to any file it watches, which can mean the save was to a file the
   drawing reads with `fs` or from `node_modules`. Without `tsdraft dev`, run `tsdraft render`:
   with `--brief` it prints only the brief, where `error.at` and each diagnostic's `at` are the
   line to fix and `pictures` has the PNGs, `--check` runs `tsc --noEmit` beside the build, and
   `--dxf <path>` writes the DXF in the same run, for an edit file of a DXF its edited copy.
4. If `ok` is false, fix `error.file` at `error.line`. If `diagnostics` is not empty, fix each
   one, starting with the errors. For a `text-` warning, run `tsdraft render` with `--view` on
   its `bounds` to see the text.
5. Look at `outputs.png` to check that the drawing looks right, and go back to step 1. Its URL
   names the session and the build, so a picture from another build, or from before a restart,
   is refused rather than mixed up with this state.

`?after=` waits up to the build timeout plus 5 s; `&timeout=<ms>` changes that, up to 120 s. A
plain `/state.json` right after a save may still show the old build, with `pending` set.

## Supplying a project's fonts

When a drawing already has a text style whose font tsdraft lacks, put the regular
`.ttf` file in the project's `fonts/` folder. For example, if the style names
`notes.ttf`, keep that file name. The first usable regular file for a family wins.
The command looks in the following order.

1. The project's `fonts/` folder.
2. The [standard](standard.md#the-document)'s `fontFiles`, in order. A drawing
   script exports `standard`. An edit passes it to `editDrawing` in the source
   options. When a job writes several edits, the files named by their standards
   apply to the whole job in edit order.
3. `TSDRAFT_FONTS`, a file or folder, or a list of them separated as for `PATH`.

For example, keep the office's fonts under `assets/lettering/` and name the
regular face in the standard.

```ts
import { BUILT_IN_STANDARD, defineStandard } from "tsdraft";

export const standard = defineStandard({
  id: "office",
  version: "1",
  extends: BUILT_IN_STANDARD,
  fontFiles: ["assets/lettering/notes.ttf"],
});
```

`render`, `dev` and `write` use those measurements to place labels, wrap
paragraphs and position multileader notes in the file's style. The PNG and
the PDF of a changed sheet use the same files.
The PDF embeds just the glyphs it needs. Use files licensed for this. The drawing
keeps the style name. It carries no font file.

The folder search reads regular files only, down four folder levels, up to 4,096 entries
and 64 MiB of font data. It skips links, collections, variable fonts and files
that forbid embedding or subsetting. A path inside a drawing never tells the
command where to open a font. Check `pngFonts` and `pdfFonts` for the faces used.
See [text measurements](text.md#using-a-truetype-file) for what still needs a substitute.

## Fonts in a PNG

`toSVG` holds each text to the length it plots at, whatever typeface draws it, and sets it in
a font family for its style's font. A browser that shows the SVG draws it in that font when
the machine has it. The PNG renderer reads no font the system knows by name. It has one
typeface of its own, JetBrains Mono, and it looks in the machine's font folders for a file to
set each TrueType font in:

- the font's own file, such as `arial.ttf`, or
- a font made to its widths, whose letters each take the room of the font's own: Liberation
  Sans for Arial, Liberation Serif for Times New Roman and Liberation Mono for Courier New.

Beside each, it looks for the file of its bold, such as `arialbd.ttf`, the name `FONTS` gives
it, or `LiberationSans-Bold.ttf`, for the bold runs of paragraphs, and a PDF embeds it too.

A file counts only when the family name inside it is the one expected. An SHX font, and a
TrueType font the machine has neither file for, is set in JetBrains Mono.

In every case the text is as long in the PNG as it plots, from the same start to the same end,
with its spaces, and its capitals are as tall as the text's height: the renderer sizes each
text by the cap height of the typeface it draws it in, which the command reads from the font's
file. So what fits in the PNG fits on the plot, and what runs past a line there runs past it
on paper. What differs is the shape of the letters, and with it how far a single letter sits
from the ends of its text, by a fraction of a character.

`outputs.pngFonts` says which typeface the PNG of model space sets each font of its text in,
and each entry of `outputs.layouts`, and `outputs.view`, has a `pngFonts` of its own:

```json
"pngFonts": [
  { "font": "Arial", "face": "Liberation Sans" },
  { "font": "romans.shx", "face": "JetBrains Mono" }
]
```

`font` is a font of the drawing, as a text style names it, or of a drawing given for an xref.
`face` is the family name of the typeface the PNG sets it in, taken from the font files the
renderer is given for that picture. Two SHX fonts that `toSVG` sets in one font family are
both listed when either is drawn. The command looks for the files once, when it starts.

## Without the PNG renderer

The PNG is drawn by `@resvg/resvg-js`, an optional dependency of tsdraft that npm installs by
default. It is the package's only dependency, and `tsdraft`, the library, never loads it: only
the command and `toPNG` from `tsdraft/png` do. It is missing after an install with
`--omit=optional`, and on a machine it has no build for. Then:

- `tsdraft render` still writes the SVG and prints the JSON, with `"png": null` in `outputs`
  and the reason in `outputs.pngError`. `ok` stays true and the exit code is the one the drawing
  earns, 0 or 2, because the drawing built. It also prints the reason to stderr.
- `toPNG` rejects with a `PngUnavailable` whose message is the reason.
- `tsdraft dev` prints the reason to stderr when it starts, still serves the page, the state
  and the SVG, gives the same `outputs`, and answers `/drawing.png` with 501 and the reason.

The reason says which it is: the renderer is not installed, with the command that installs it,
or it is installed and has no build that loads on this platform.

`npm i -D @resvg/resvg-js` in the project adds the renderer. When it is installed, `pngError`
is `null`. A PNG that could not be written for another reason, such as a folder that cannot be
written to, is a failure as before: `ok` is false, `error.name` is `Output`, and the exit code
is 1.

## When the renderer stops on a picture

The renderer draws in a process of its own, which the command starts and `tsdraft dev` keeps.
Its heap is capped at 4096 MB, and on Linux the kernel ends it before the command when memory
runs short. A picture it has not finished in two minutes ends the process, and counts as one it
stopped on. A fault in the renderer ends that process and not the command:

- `tsdraft render` gives the picture it stopped on `"png": null` and a `pngError` that says the
  renderer stopped while it drew this picture. A picture the renderer answers it cannot draw
  gets the same, with that answer. For model space that is `outputs.pngError`, and
  for a layout the `pngError` of its entry in `outputs.layouts`. The SVG of that picture, every
  other picture, the diagnostics and the exit code are as they would have been. It also prints
  the reason to stderr.
- `tsdraft dev` answers `/drawing.png` for that picture with 500 and the reason, and draws the
  next picture in a new process.
- `toPNG` from `tsdraft/png` draws in such a process too, and rejects with a `RendererCrashed`
  for that picture. The next call draws in a new process.

When the renderer's process cannot start at all, each picture has a `pngError` that says so,
and the rest is the same.

## Which copy of the library builds a drawing

A drawing is checked and drawn by the copy of tsdraft its own file imports. The command looks
at what the drawing file itself imports, in two passes:

1. An import that is the library by its package: the entry of a package named `tsdraft`,
   reached by name, as source, or through an import alias. By name, that is the copy in the
   project's `node_modules`.
2. With none of those, an import that exports all of `createDrawing`, `lint`, `toSVG` and
   `toDXF`. That is a copy kept under another name, such as an alias to `./source/index.js`, or
   a kit that passes the library on.

A module of your own that exports a `lint` or a `toSVG` is never taken for the library, and
neither is a package that carries a copy of its own and loads it first.

In a project that installed tsdraft, the copy its drawing imports is also the copy the command
came from. Run from another install, such as a global one, the command still uses the project's
copy for `lint` and `toSVG`, so the drawing is held to the rules of the version the project
chose.

A drawing file that imports `tsdraft` in a project with no copy fails, because Node cannot find
the import. When neither pass finds the library among the file's own imports, the command
takes, in order:

1. the one copy the build loaded, when a helper the file imports built the drawing;
2. the project's copy, the one the file would get by importing `tsdraft` by name. This settles a
   build that loaded several copies, and one that loaded none;
3. the first copy the build loaded, when it loaded several and the project has none;
4. the library the command was installed with.

## Writing an edited copy

`tsdraft write <edit file>... [--in-place] [--out <dir>] [--root <dir>] [--reader <package>] [--timeout <ms>]` makes
the edited copy of the file each edit file names, runs the checks of every job on it, and writes it
only when they pass. With `--in-place` it writes into the firm's file itself, keeping the file it
replaces as `<name>.bak`, and writes every file of the job or none. The last check draws each sheet whose picture the job changes as a PNG and a PDF
beside the copies, and lists them in the check's `sheets`. Each file's `diagnostics` gives what
`lintEdit` gives for its edit, errors first, as `render` gives the edit file's: the errors that
refused it, and the warnings of any edit, which do not change the exit code. [Editing a firm's drawing](editing.md#tsdraft-write) says how, and gives its
limits. It finds the editor of a file of another format in the package that reads it, by the
rules below, where that package names an editor too. A flag of another command is wrong usage,
and exits 64.

When a sheet shows a workbook, see each edit's [`workbooks`](editing.md#workbook-review)
in the JSON. Check for unanswered frames and use each stale frame's labelled PNG and
note to update the sheet. A workbook may need a new paste even on a sheet whose
picture stayed the same.

## Reading drawing files

The command always reads DXF with `readDXF`. For DWG it uses an installed reader when
available and otherwise uses [`readDWG`](reading.md#dwg). You can query and preview a DWG
offline with tsdraft alone. To save changes to a DWG, `tsdraft write` needs a package with
an editor. [Reader packages](reading.md#readers-of-other-formats) can add other formats.

### Which reader

The command looks for reader packages in two places, in this order. It never searches the
folder of a file it reads merely because the file lives there.

1. The project: the nearest folder, from the folder the command runs in upward, whose
   `package.json` lists `tsdraft` in `dependencies` or `devDependencies`, and from which Node
   resolves `tsdraft` to the very copy that is running, compared by real path. In a pnpm or npm
   workspace that is the workspace's package. A folder that lists tsdraft and resolves another
   copy, or none, ends the search with no project. A folder inside a file or folder the command was
   given to read is passed over, so a folder of drawings never supplies a reader. From the
   project, the command looks at each package in `dependencies` and `devDependencies`, and keeps
   those that name a reader for the file's extension with a module inside the package.
2. Beside the running tsdraft, for an extension the project reads with no package: each package
   that the folder which ended the first search lists, and that the project the running tsdraft is
   installed in lists, where Node finds it from the running tsdraft's own folder, through links as
   Node follows them, or else, for an unscoped name, in the folder of its name beside that folder,
   as in a workspace. That folder is taken only when its real path is directly in the folder that
   holds the running tsdraft and outside every path the command was given to read, its
   `package.json` has the name, and its own `tsdraft` resolves to the running one. So a folder
   whose `package.json` resolves `tsdraft` to another copy still finds its reader where the
   tsdraft that runs has one.

It reads no `package.json` but those on the two walks up, those of the packages they list, and the
one `--reader` names.

- One package of the first place that reads an extension is used, or else one of the second.
- Two or more of one place are refused, with a message that names them, and their folders when
  they were found beside the running tsdraft, and says to pick one with `--reader`.
- The command does not check which `tsdraft` a reader it finds would load. Its reading process
  may read the running tsdraft's folder, the reader's own and the reader's link to the running
  tsdraft, as [What the limits do not enforce](#what-the-limits-do-not-enforce) says.
- With none, the command uses the built-in DWG reader. For an unknown extension it names
  each place it looked and suggests
  `--reader`. That message, and why a reader could not be loaded, stand where the file is left
  out: as the reason `shows` skips it, with exit code 1 for the drawing it was asked for and 0
  when only an xref it was given is skipped, or in the warning for a direct xref of the host that
  the pictures leave out.
- `--reader <package>` names a package resolved from the project, or a path to a package's
  folder. It must read the requested format, even for DWG. DXF always uses the built-in
  reader. With no project, as in a global install, give a path.

Each file read gives the reader's package name and version, or tsdraft's for a built-in read.

### The limits of a read

Each file is read in a Node process of its own, which gets the file's bytes on its stdin and its
name without folders, never its path, and ends when it has answered. At most two run at once.
Of the command's environment it gets only `PATH`, `PATHEXT`, `SYSTEMROOT`, `WINDIR`, `TZ`, `LANG`,
`LANGUAGE` and `LC_*`, so no token, key, proxy or `NODE_OPTIONS` reaches a reader.

| Limit                                         | Default |
| --------------------------------------------- | ------- |
| The file's size, checked before it is read    | 1 GB    |
| The process's heap, as `--max-old-space-size` | 2048 MB |
| The time until it answers                     | 120 s   |
| The size of its answer, as JSON               | 128 MB  |

The process runs under `prlimit --core=1:1 --cpu=<seconds> --` where there is one, so an abort
leaves no core dump, and a process the command has lost ends once it has used its time limit
and 30 seconds more of CPU. Where there is no `prlimit`, as on macOS, nothing but the command
ends a reading process, so one the command has lost while it loops runs until it is ended by
hand. A command ended by SIGINT or SIGTERM ends its reading processes first. The answer comes
back with no prototype on any of its objects, as `readDXF` gives its maps. Its answer is checked as plain data with `checkDrawingRead`, and its `bytes` and `sha256`
must be the file's. A file that breaks a limit, makes the reader throw, ends the process or
gives a malformed answer is skipped with the reason, and the next file is read.

### The read cache

A file is read once for each SHA-256 of its bytes, the reader and its version, tsdraft's version,
and what is read.
The read is kept in memory for as long as the command runs, and on disk in the project's
`node_modules/.cache/tsdraft/reads`, or the user's cache folder where there is no project, so a
second command reads none of it again. A file is watched by its size, its time and its inode,
and hashed again only when one of them changes, or when it was saved within two seconds of being
read, which a clock's tick may hide. A reader, or tsdraft, is told apart by its code files' sizes
and times as well as its version, so a checkout, a link or a patch in place reads again: a
reader's by the files of its folder, apart from the packages it depends on, and tsdraft's by
those of its built library and its command, its `package.json` and its standard files. A kept
read is checked as a
reader's answer is, `checkDrawingRead` and the file's size and hash, and one that fails is
removed and the file read again. The folder keeps the 64 reads used last, within 2 GB.

### What the limits do not enforce

The heap's limit holds what JavaScript holds, not what native code allocates. Where Node has its
permission model, the process runs under it, with read access to tsdraft's package and the
reader's alone:

| Node   | The reading process may not                                                                  |
| ------ | -------------------------------------------------------------------------------------------- |
| 22, 24 | write a file, start a process or a worker, load a native addon, or read outside the packages |
| 26     | do any of those, or reach the network                                                        |

On Node 22 and 24 nothing stops a reader from opening a network connection and sending what it
reads elsewhere. The command uses a reader that a project's dependencies declare without asking,
so adding a package that declares one trusts it as much as running its code. Node calls its
permission model a seat belt for trusted code, not a boundary against malicious code: a reader is
code you chose to install, as any dependency is, and these limits hold its mistakes. Under the
model a reader can import the files of its own package and `tsdraft`, and nothing else, so a
reader bundles its dependencies. A reader denied reading a file as it loads is skipped with "the
reader could not be loaded: it was denied reading `<path>`, which is outside its own folder and the
running tsdraft's", and, when the path is in a `node_modules/tsdraft`, "Link the reader's tsdraft
directly to the running tsdraft's folder": a link on the way to the running tsdraft that leads
outside those folders is one such file. Any other failure to load, a denied write among them,
gives Node's own message.

## Speed

In a checkout of the repository, `pnpm bench` measures the loop: from writing the file
to the benchmark receiving the server's `build` event with the new SVG, not to the page
painting it. It prints where the time of a build went, and the machine's load average.

Each build runs in a process of its own, so that no build can change the next. While it waits
for a save, `tsdraft dev` keeps two such processes ready. When your drawing imports the
tsdraft that the command itself is part of, which is the usual case, the first has loaded that
library and run it once on a small drawing of its own, and once on a small drawing to a standard
of its own, which it made with `defineStandard` from the built-in one. It has read nothing of
your drawing.
When you save, the command checks that every file of the library is on disk as that process
loaded it. If so the process builds, and only your drawing file and what it imports are read
and run. If not, the build runs in the second process, which has started and loaded nothing,
so a build never uses a library that has changed since. A drawing that imports another copy
of tsdraft, such as a second one in its project, always builds in a process that loaded
nothing of it.

The two waiting processes hold about 180 MB between them, as `ps` counts it, for as long as
`tsdraft dev` runs.

How fast a build is depends on how busy the machine is, so `pnpm bench` prints the load
average and the number of cores beside each drawing. The aim for the example sheet,
`examples/site-plan.ts`, is that its two pictures arrive well under 100 ms after the save when
the saves are some time apart, as an agent's are, and under 150 ms when each save follows the
last build at once, on a machine that is not busy: one whose load average is at most half its
cores.

On a machine of 16 cores that was busy, the sheet missed the first half of that aim, taking
85 to 90 ms with the saves apart, and met the second, staying under 150 ms back to back. In
each pair below, the first number is with a waiting process that has loaded the library, and
the second is a build in a process that has loaded nothing, as the first build is, at the same
load:

| Load average | Sheet, saves apart | Sheet, back to back | `examples/lot.ts`, saves apart |
| ------------ | ------------------ | ------------------- | ------------------------------ |
| 13 to 15     | 90 and 181 ms      | 126 and 167 ms      | 38 and 87 ms                   |
| about 9      | 85 and 181 ms      | 104 and 165 ms      | 36 and 83 ms                   |

For 3,000 entities, where drawing takes most of the time, the two are about 165 and 190 ms at
a load of 9. The first build, the first after the library changed, and every build with
another copy of tsdraft are the second number.

`render` builds once, in a new process, and takes about 330 ms from start to exit on
`examples/lot.ts`, PNG included.

The bench's generated drawing has 5,000 entities, a fifth of them texts, so it takes longer than
the 3,000 above. `timings` in the JSON says where a build's time went: `inspect`, the look at the
text as it plots, takes about as long as `lint` does, and `intent`, the check of the file's
export `intent`, is there when the file has one.
