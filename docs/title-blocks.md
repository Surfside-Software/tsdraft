# Title blocks

A title block identifies a sheet by number, title, project, date, scale, drafter and checker. In
R2018, place a [block](blocks.md) on a [layout](layouts.md) and use attributes for editable
fields.

| Starting point             | Approach                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Building a reusable border | [Draw the border and fields together](#a-title-block-drawn-in-code).                                                 |
| Existing DWG border        | [Reference the border](#a-firms-border-under-a-sheet) as an [xref](xrefs.md) and put the sheet's own fields over it. |
| Drawing under a standard   | [Choose a sheet format](#the-title-block-of-a-standard) and fill its fields with `sheet.titleBlock()`.               |

**Before re-exporting**, put changes back in the code. A field edited in CAD with `-ATTEDIT`
survives a save, but the next export restores the values from the code.

## A title block drawn in code

Draw the block in paper inches and insert it at `[0, 0]` on the layout. Define each field once,
then give it a value per insert. This example produces sheet C-101.

```ts
import { createDrawing, toDXF, toSVG } from "tsdraft";

const d = createDrawing({ units: "ft" });
d.textStyle({ name: "TITLE", font: "Arial" });
d.layer("G-ANNO-TTLB", { color: 7, lineweight: 0.35 });
d.layer("G-ANNO-NPLT", { color: 8, plot: false });
d.layer("C-PROP", { color: 2, lineweight: 0.5 }, () => d.rect([0, 0], 100, 140));

// An ARCH D sheet is 36 by 24 inches. The border is half an inch inside the paper.
d.block("TITLE BLOCK", {}, () => {
  d.rect([0.5, 0.5], 35, 23, { lineweight: 0.7 });
  d.rect([29.5, 0.5], 6, 2, { lineweight: 0.7 });
  d.line([29.5, 1.5], [35.5, 1.5]);
  d.text([29.6, 2.3], "SHEET TITLE", { height: 1 / 16, style: "TITLE" });
  d.attribute("TITLE", [29.6, 1.7], {
    value: "-",
    prompt: "Sheet title",
    height: 3 / 16,
    style: "TITLE",
  });
  d.text([29.6, 1.3], "SHEET", { height: 1 / 16, style: "TITLE" });
  d.attribute("SHEET", [35.3, 0.7], {
    value: "-",
    prompt: "Sheet number",
    height: 3 / 8,
    style: "TITLE",
    align: "right",
  });
});

d.layout("C-101", { paper: "ARCH D" }, (sheet) => {
  d.layer("G-ANNO-TTLB", {}, () =>
    d.insert("TITLE BLOCK", [0, 0], {
      id: "title-block",
      attributes: { TITLE: "SITE PLAN", SHEET: sheet.name },
    }),
  );
  d.layer("G-ANNO-NPLT", {}, () =>
    sheet.viewport([1, 3], 34, 20, { center: [50, 70], ratio: 120, id: "plan" }),
  );
});

const drawing = d.build();
toDXF(drawing);
toSVG(drawing, { layout: "C-101" }); // the sheet, with its fields filled
```

### Check the fields on C-101

- **Missing value.** An omitted field uses its definition's `value`. Set a visible placeholder
  such as `-` to flag blanks.
- **Alignment.** For a field that ends at the right edge, set `align: "right"` at that edge.
  Longer text then grows leftward.
- **Linework.** Layer `0` follows the insert layer's color and lineweight. An explicit entity
  lineweight survives.
- **Identity.** Give the insert an `id` to preserve [attribute handles](blocks.md#handles). Reuse
  a tag for the same purpose across the drawing. If two blocks both use `TITLE`, only the block
  name distinguishes the fields.

For a border, seven fields, a revision table and seal space, see the built-in `plain` title block
in [`examples/site-plan.ts`](../examples/site-plan.ts). It uses
[a standard](#the-title-block-of-a-standard).

### The edge of the paper

Keep the border inside the full-bleed paper. The leading CAD app clips half a stroke on the left,
bottom and right edges and drops a line on the top edge entirely. This example leaves half an inch
on every side.

## A firm's border under a sheet

A firm that has its title block as a drawing keeps it. The border is a DWG file, the sheet
references it on its layout, and the fields of the sheet are a block of attributes whose
definitions sit where the border's boxes are.

```ts
import { createDrawing, toDXF, toSVG } from "tsdraft";

// border.ts: stands for the firm's border, border.dwg, in the preview. The file itself is
// drawn in model space, in inches, with its lower-left corner at 0, 0.
const b = createDrawing({ units: "in" });
b.textStyle({ name: "FIRM", font: "Arial" });
b.layer("TB-HEAVY", { color: 1, lineweight: 0.7 });
b.rect([0.5, 0.5], 35, 23);
b.layer("TB-HEAVY", {}, () => b.rect([29.5, 0.5], 6, 2).line([29.5, 1.5], [35.5, 1.5]));
b.text([29.6, 2.2], "FIRM NAME", { height: 0.2, style: "FIRM" });
const border = b.build();

// sheet.ts: a sheet in the folder of border.dwg.
const d = createDrawing({ units: "ft" });
d.textStyle({ name: "TITLE", font: "Arial" });
d.layer("X-BORD", { color: 7, lineweight: 0.35 });
d.layer("G-ANNO-TTLB", { color: 7 });
d.layer("G-ANNO-NPLT", { color: 8, plot: false });
d.layer("C-PROP", { color: 2, lineweight: 0.5 }, () => d.rect([0, 0], 100, 140));

d.xref("BORDER", "border.dwg");
// The sheet's fields, each where the border has a box for it.
d.block("SHEET FIELDS", {}, () => {
  d.attribute("TITLE", [29.6, 1.7], { value: "-", height: 3 / 16, style: "TITLE" });
  d.attribute("SHEET", [35.3, 0.7], { value: "-", height: 3 / 8, style: "TITLE", align: "right" });
});

d.layout("C-101", { paper: "ARCH D" }, (sheet) => {
  // The border, on the paper at a scale of 1: an inch of the border is an inch of paper.
  d.layer("X-BORD", {}, () => d.insert("BORDER", [0, 0], { id: "border" }));
  d.layer("G-ANNO-TTLB", {}, () =>
    d.insert("SHEET FIELDS", [0, 0], {
      id: "fields",
      attributes: { TITLE: "SITE PLAN", SHEET: sheet.name },
    }),
  );
  d.layer("G-ANNO-NPLT", {}, () =>
    sheet.viewport([1, 3], 34, 20, { center: [50, 70], ratio: 120, id: "plan" }),
  );
});

const drawing = d.build();
toDXF(drawing); // holds the path "border.dwg" and the fields, and nothing of the border
toSVG(drawing, { layout: "C-101", xrefs: { BORDER: border } }); // the sheet over the border
```

The leading CAD app loads `border.dwg` each time it opens the sheet, draws it on the layout under
the fields, and plots both. The fields stay attributes of the sheet. An xref that only a layout
places is placed: that app does not purge it.

### What the border's file may hold

Keep `border.dwg` at a relative path from the sheet. See [Xrefs](xrefs.md) for path rules and
missing files.

| Check    | How to prepare the border                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Geometry | Put the border in model space. If it lives on a template layout, export it once to a separate DWG. Only model space comes through.                         |
| Origin   | Put the lower-left corner at `0, 0` for an insert at `[0, 0]`.                                                                                             |
| Size     | Use paper inches for inch sheets and insert at scale 1, even under a model in feet. If border and paper units differ, supply the conversion on the insert. |
| Layers   | Layer `0` follows the insert. Other layers keep their file properties and appear with names like `BORDER\|TB-HEAVY`.                                       |
| Text     | Keep shared text and attributes in the border. Put everything that changes between sheets in the sheet's own fields.                                       |
| Logo     | Include it in the border itself. A nested overlay stays behind when the sheet loads the border.                                                            |
| Fonts    | Install the named fonts on the plotting machine to avoid substitution.                                                                                     |

### What a drafter meets in CAD

**A manually attached border may be too small.** The leading CAD app converts inches to feet when
attaching by hand. The border can arrive at 1/12 size and need a factor of 12. A saved insert
keeps the scale the code supplies, 1 by default.

Edit the attributes in the sheet with `-ATTEDIT`. Update the source values before exporting again.

## The title block of a standard

A standard's sheet format supplies paper, plot style, title block and zones. In this example,
`sheet.titleBlock()` fills the title, the layout supplies the sheet number and the viewport
supplies the scale.

```ts
import { BUILT_IN_STANDARD, createDrawing } from "tsdraft";

const d = createDrawing({
  units: "ft",
  standard: BUILT_IN_STANDARD,
  fields: { project: "RESIDENCE AT LOT 12", date: "2026-11-13", drawnBy: "AB", checkedBy: "CD" },
});
const plan = d.view("plan", { scale: "1in-10ft" });
d.layer("C-PROP", () => d.rect([0, 0], 100, 140));

d.layout("C-101", { sheetFormat: "arch-d" }, (sheet) => {
  sheet.titleBlock({ title: "SITE PLAN" });
  const views = sheet.zone("views");
  d.layer("G-ANNO-NPLT", () =>
    sheet.viewport([views.left, views.bottom], views.width, views.height, {
      view: plan,
      center: [50, 70],
    }),
  );
});
```

### Position the sheet contents

| Call or field                         | Use                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `layout(name, { sheetFormat }, draw)` | Select an explicit format. Omit `paper` and `plotStyle`.                                                    |
| `layout(name, draw)`                  | Use `defaultSheetFormat`.                                                                                   |
| `sheet.drawingArea`                   | Box inside the border                                                                                       |
| `sheet.zone(name)`                    | A named part such as `views`. Both boxes give `{ left, bottom, right, top, width, height }` in paper units. |
| `sheet.titleBlock(fields)`            | Place the title block once on its specified layer.                                                          |

A generated block goes at `[0, 0]`. An xref uses its insertion point, with any field block over
it. The inserts get `<layout name>.title-block` and `<layout name>.border` when valid as IDs.
Otherwise the insert has no ID.

### Resolve a field value

Check these sources in order. Use the field purpose, such as `title` or `drawnBy`, as the key. Use
the tag for a field without a purpose.

1. The `fields` passed to `titleBlock()` on the sheet.
2. Drawing-wide `fields` passed to `createDrawing`.
3. Builder defaults. The numbering rule depends on
   [how you keep the sheets](#one-drawing-or-a-file-per-sheet). The scale is the single viewport
   scale label or `AS NOTED` for several scales.

The scale is written when the layout callback returns. You can place the title block before the
viewports.

A field's `source` identifies who fills it. tsdraft writes block attributes. The leading CAD app
handles fields based on a filename, layout name or opening or plotting date.

### Resolve a name collision

The title block, nested blocks and text styles enter the drawing once under their original names.
Layers use `0` for inheritance or the standard's named properties.

A different definition under the same name or a later `block()` call with that name is refused.
Renaming would change handles used by referencing drawings. A refusal adds none of the conflicting
set and leaves the sheet without the attempted placement.

### One drawing, or a file per sheet

Set `sheetFiles` on the standard.

| Mode                      | Sheet number                                    | Layouts                                                        |
| ------------------------- | ----------------------------------------------- | -------------------------------------------------------------- |
| `"one-drawing"` (default) | Unique layout name                              | One tab per sheet in the set                                   |
| `"sheet-per-file"`        | Set in `createDrawing` fields or `titleBlock()` | One for a sheet, none for a model. A second layout is refused. |

#### A set in one drawing

Leave `number` out of drawing-wide `fields`. If you supply it to `titleBlock()` it must match the
layout name. Sheet fields are attributes placed over the firm's drawing.

Avoid filename and layout-name sources here. The filename is identical on every sheet. `CTAB`
resolves separately for each layout in `-PLOT` and `-PUBLISH`, but would put the sheet number in a
title field.

#### A file per sheet

Reference the border and models as xrefs. **Save as `<number>.dwg` or `<number>.dxf`.** A
filename-based field silently shows the actual filename if it differs.

Check the sheet number before saving.

- Use 1–64 characters with no trailing space or dot. Windows drops those endings.
- Omit `< > : " / \ | ? *`, control characters and characters above U+FFFF.
- Avoid Windows device names in any case and with any extension, including `CON`, `PRN`, `AUX`,
  `NUL`, `COM1` through `COM9` and `LPT1` through `LPT9`.

A layout-name field must match the tab. `titleBlock()` refuses any other value. Leave opening and
plotting date fields for the CAD app.

### A firm's title block as an xref

Use a relative path from each sheet and follow
[the border file requirements](#what-the-borders-file-may-hold). The title block's `preview` is a
`Drawing` that stands in for the referenced file.

Pass `toSVG(drawing, { layout, xrefs: { BORDER: titleBlock.preview } })`. For a file that exports
its standard, the CLI uses this preview if `xrefs` supplies no replacement. See
[Standards](standard.md#the-command).

## The preview

`toSVG(drawing, { layout })` draws an insert on a sheet with its attributes, each with the
insert's value. It draws a border that is an xref when it is given a drawing for it, as the
example above does, and leaves it out otherwise.

The [`tsdraft` command](command.md) lists each layout's inserts in `drawing.layouts`, with the
value of every attribute, so the fields of a title block can be read without the picture. For the
pictures it draws the border from the drawing file's `xrefs` export:

```ts
export const xrefs = { BORDER: border };
export default drawing;
```

### Catch a field that runs past its box

1. Estimate plotted length with [`measureText`](text.md#how-long-a-text-is). A value that fits in
   the PNG fits on paper.
2. Draw a closed field boundary, for example with `rect`. A `text-leaves-boundary` warning
   identifies the insert and attribute tag.
3. Inspect the title block with `tsdraft render <file> --layout <name> --view x0,y0,x1,y1`. See
   [A closer look](command.md#a-closer-look).
