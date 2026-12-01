---
name: draw
description: How to draw, check and hand over a 2D CAD drawing with the tsdraft server's render and execute tools. Use before writing or editing a tsdraft drawing file, and when a brief from render is unclear.
---

# Drawing with tsdraft

tsdraft draws 2D CAD drawings in TypeScript and writes DXF. A drawing file is a TypeScript
module whose default export is a drawing, or a function that returns one. Write and edit it with
your own file tools. The server's `render` tool builds it and shows it to you, and its `execute`
tool runs a program over its builds. `references/GUIDE.md` is the guide to the library: read
its sections on what you are about to draw before you draw it.

## Set up once

The project needs Node 22.18 or later, and `"type": "module"` in its `package.json`:

```sh
npm init -y
npm pkg set type=module
npm i -D tsdraft typescript @types/node
```

Add the `tsconfig.json` of "Rules as compile errors" in the guide.

## The loop

1. Write or edit the drawing file. Start a sheet from the example in "The file to copy" in the
   guide, and a small drawing from "A drawing file".
2. Run `npx tsc` before the first render, and again after you change how a call is made.
   tsdraft holds the rules of CAD programs as types, so a wrong argument is a compile error
   there, with the type it expects, where a build shows it only as a format error.
3. Call `render` with the file. If the brief's `ok` is false, fix the line its `error.at` names.
   Then fix each diagnostic, errors first, at the call its `at` names. A warning whose rule
   starts with `text-` is about a text as it plots: fit it with `measureText`, as "Fitting text
   with measureText" in the guide says.
4. Look at the images. The brief says whether the drawing breaks a rule. Only the picture shows
   whether it is the drawing you meant.
5. Look closer. A whole sheet draws small text a few pixels high. Render again with `view` set
   to a diagnostic's `bounds`, a little larger, and with `layout` for a sheet, to read it.
6. Repeat from step 1.

Use `execute` for what the brief leaves out, such as each insert, dimension or viewport, or
what a DXF shows near a point, and return only what you need:

```js
const s = await render("plan.ts");
return s.drawing.layouts.map((l) => ({ name: l.name, scales: l.viewports.map((v) => v.ratio) }));
```

`execute` can also run a whole turn of the loop in one call, when you know the change to make:
`edit({ file, find, replace })` changes text found exactly once, `check()` runs `tsc` and gives its
diagnostics as data, and `render` and `show` build and look:

```js
edit({ file: "plan.ts", find: "d.circle([10, 5], 2)", replace: "d.circle([10, 5], 3)" });
const types = await check();
if (!types.ok) return types.diagnostics;
const s = await render("plan.ts", { pngs: 1 });
show(s.outputs.layouts[0]?.png ?? s.outputs.png);
return brief(s);
```

## Hand it over

- The sheets as PDF: call `render` with `pdf: true`.
- The DXF: write it from a second file with `toDXF`, as "Writing the DXF" in the guide says.
  `toDXF` refuses a drawing with lint errors.
- A change to a firm's DXF: an edit file and `npx tsdraft write`, which writes an edited copy
  and never the firm's own file.

The guide's last section lists what tsdraft cannot draw yet. When a drawing needs one of those,
say so. Do not imitate it with something that will mislead whoever opens the file.
