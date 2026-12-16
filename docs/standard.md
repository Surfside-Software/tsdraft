# Standards

Use a standard to share a firm's layer settings, pens, linetypes, text roles, scales, dimension
styles, title blocks and sheet formats. Each drawing selects entries by name and inherits their
properties.

**Export the standard with the drawing.** The [command](#the-command) checks that export. The
builder checks calls while you draw. For existing data use
[`lint` with the standard](#lint-and-the-standard).

CAD file rules always apply. A firm's extra rules can fail even when `toDXF` writes the file and
the leading CAD app opens it.

## A standard of your own

Start from the built-in standard, and add what a drawing needs that it lacks:

```ts
import { BUILT_IN_STANDARD, createDrawing, defineStandard } from "tsdraft";

export const standard = defineStandard({
  id: "acme",
  version: "2026.1",
  extends: BUILT_IN_STANDARD,
  disciplines: { A: { title: "Architectural" } },
  layers: {
    "A-WALL": { color: 2, pen: "bold", discipline: "A" },
    "C-ROAD-CNTR": null,
  },
  textRoles: { note: { font: "romans.shx", height: 0.1 } },
});

const d = createDrawing({ units: "ft", standard });
d.layer("A-WALL", () => d.rect([24, 30], 52, 44));

export default d.build();
```

Child entries add to the parent. Reusing a name replaces the **entire** parent entry. Use `null`
to remove one. Export the result for [the command](#the-command) to check.

For a complete sheet, [`examples/site-plan.ts`](../examples/site-plan.ts) adds `V-TREE` and
`C-ANNO-REVS` to the built-in standard.

## `defineStandard`

Pass a TypeScript literal or a parsed JSON document to `defineStandard(document, options?)`. It
checks the document against its parent and returns a frozen `Standard`.

The result contains resolved defaults and title block drawings as `Drawing` objects. It omits
`$schema`, `extends` and `null`. Its `chain` lists every parent's ID, version and hash, nearest
first.

### Diagnose a definition error

Look for `DrawingError` diagnostics with rule `standard`. Each `item` identifies a path such as
`layers["A-WALL"].pen`. The message lists the first ten problems.

TypeScript also checks literals for invalid layer names, colors outside 1–255, unsupported
lineweights, fonts outside `FONTS`, paper outside `PAPERS` and missing references to disciplines,
pens, linetypes, roles, dimension styles, title blocks or sheet formats.

Use exact spelling. For a declared `C-PROP`, TypeScript rejects `"c-prop"`. Runtime lookup follows
the leading CAD app and accepts it. The resolved standard keeps the declared spelling.

### Supply referenced files

The library opens no files. In TypeScript, pass a `Standard` as `extends`. For string references,
use `options.files` keyed by the **exact string** in the document.

| Reference                                                               | Value to supply                 |
| ----------------------------------------------------------------------- | ------------------------------- |
| `extends`                                                               | Resolved `Standard`             |
| Title block `block` or `preview`                                        | Drawing data from `JSON.parse`  |
| `"tsdraft/standard.json"` or `"tsdraft/title-blocks/plain-arch-d.json"` | Already supplied by the package |

### Compare standards by hash

`hash` is the SHA-256 of the values used in checks. It excludes `id`, `version`, `title`,
discipline titles and descriptions on pens, layers, text roles and dimension styles. A linetype's
`description` counts because the CAD `LINETYPE` command displays it.

To store a TypeScript standard as standalone JSON, omit `hash` and `chain`. It resolves to the
same hash without a parent. When another copy of tsdraft supplies a `Standard`, `defineStandard`
(for `extends`), `createDrawing` and `lint` validate the content and reject a mismatched hash.

### Get completions in a JSON editor

Set `$schema` to `https://cdn.jsdelivr.net/npm/tsdraft@<version>/standard.schema.json` for the
installed version. The package ships `standard.schema.json` for unresolved documents and
`standard.json` for the resolved built-in standard.

Use `defineStandard` as well to check cross-references, names that collide in CAD and whether one
box fits inside another.

## The document

A standard is one JSON object. Every length on paper is in its `paperUnits`. A lineweight is one
of the leading CAD app's millimetre values, in a standard in inches too. A ratio is a plain
number, such as `120` for 1" = 10'.

| Field                   | What it holds                                                                  | Default                    |
| ----------------------- | ------------------------------------------------------------------------------ | -------------------------- |
| `$schema`               | The JSON Schema of the document                                                | none                       |
| `id`                    | 1 to 128 letters, digits, `.`, `-`, `_`, `@` and `/`, so a package name is one | required                   |
| `version`               | 1 to 64 characters                                                             | required                   |
| `title`                 | For people                                                                     | the `id`                   |
| `extends`               | The parent                                                                     | none                       |
| `paperUnits`            | `"in"` or `"mm"`. A child keeps its parent's                                   | required without `extends` |
| `minTextHeight`         | The general minimum text height on the full-size sheet, in paper units         | required without `extends` |
| `issueSize`             | `"full"` or `"half"` for the issued set                                        | optional                   |
| `fontFiles`             | Paths to regular TrueType files in the project, in lookup order                | optional                   |
| `linetypeScale`         | A dash plots its pattern's length times this, at every scale                   | `1`                        |
| `plotStyle`             | The plot style table of each layout, one of `PLOT_STYLE_TABLES`                | `"monochrome.ctb"`         |
| `sheetFiles`            | `"one-drawing"` or `"sheet-per-file"`                                          | `"one-drawing"`            |
| `defaultSheetFormat`    | The sheet format of a layout that names none                                   | none                       |
| `defaultDimensionStyle` | The dimension style of a dimension that names none                             | none                       |
| `disciplines` and on    | The sections below, each an object of entries by name                          | `{}`                       |

### Supply project fonts

List up to 64 `fontFiles` paths relative to the project root. Use `/` between folders and at most
512 characters per path, for example `"type/Notes.ttf"`.

The [command](command.md#supplying-a-projects-fonts) tries these after the project's `fonts/`
folder. Definitions store no font bytes, and roles still select from `FONTS`. A child inherits or
replaces the entire list. Use `[]` to clear it.

### Validate names and comments

- Unknown fields are errors at every level. `$comment` is an optional string removed during
  resolution. In a map such as `layers`, a key is an entry name, so omit `$comment` there.
- Keep control characters and characters above U+FFFF out of `id` and `version`.
- Discipline, pen, role, scale, dimension style, title block, format and zone IDs take 1–64
  letters, digits, `.`, `-` or `_`. Case-only differences within a section conflict.
- Layer and linetype names follow R2018 layer naming rules. Avoid pairs `AUDIT` would merge. Layer
  `0` cannot belong to a standard.

### Sections

#### Disciplines, pens and linetypes

| Section       | Example                                                                | Meaning                                                                                   |
| ------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `disciplines` | `"C": { "title": "Civil" }`                                            | Groups entries by drawing type. Omit `discipline` for shared entries.                     |
| `pens`        | `"heavy": { "lineweight": 0.7 }`                                       | Named lineweight with optional `description`                                              |
| `linetypes`   | `"DASHED": { "description": "Dashed __ __", "pattern": [0.5, -0.25] }` | Multiply lengths by `linetypeScale` on paper in every viewport. `Continuous` is implicit. |

#### Layers

For example, `"C-PROP": { "color": 7, "linetype": "PHANTOM", "pen": "heavy", "discipline": "C" }`
is an entry in `layers`.

- `color` is a required index from 1 to 255.
- `linetype` defaults to `Continuous`. Omitting `pen` gives the CAD application's `Default`
  lineweight.
- `plot` defaults to `true`. Set off, frozen and locked states in the drawing.

#### Text roles and minimum sizes

In `textRoles`, define an entry such as `"note": { "font": "Arial", "height": 0.09375 }`. Choose a
font from `FONTS` and optionally set `widthFactor` and `obliqueAngle`.

A capital prints at `height`, at least `minTextHeight`. The role ID becomes an uppercase style
name such as `NOTE`. Avoid `standard` because every drawing already has `Standard`.

For a smaller revision entry, give just that role a `minTextHeight`. For example,
`"revision": { "font": "Arial", "height": 0.0625, "minTextHeight": 0.0625 }` permits 1/16 in
entries when the main minimum is 3/32 in. The rest of the sheet, including the fixed captions in
the title block, keeps the main minimum. Each discipline's height must meet the minimum it
inherits or sets.

All heights refer to the full-size sheet. Use `issueSize: "half"` to record a half-size issue. A
3/32 in note will print at 3/64 in on that set. `tsdraft docs text-sizes report.json` shows both
heights. The drawing, the exported PDF and the heights checked by `lint` stay full size.

#### Scales and dimension styles

A `scales` entry such as `"1in-10ft": { "label": "1\" = 10'", "ratio": 120 }` needs a positive
`ratio` and a `label` of at most 64 characters.

For `dimensionStyles`, select the text role and settings below.

| Setting                                                 | Fields                                                                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Text and marks                                          | `role`, `arrowhead` and paper lengths `arrowSize`, `extensionOffset`, `extensionBeyond` and `textGap`                         |
| [Text position](dimensions.md#a-text-that-does-not-fit) | `textPlacement`, `textFit`, `textMove`                                                                                        |
| Pens                                                    | `dimensionLineweight`, `extensionLineweight`                                                                                  |
| `writing` per drawing unit                              | `precision`, `prefix`, `suffix`, `suppressZeros`, `measurementScale` and, for feet and inches, `fraction` and `fractionScale` |

A unit missing from `writing` cannot use that style. An uppercase style ID such as `DIMS` is the
layout name for the style. Model-space names add the scale, for example `DIMS-1in-10ft`. Reserve
`standard` and avoid collisions across styles and scales.

#### Title blocks and sheet formats

Each entry in `titleBlocks` describes a generated block or a referenced drawing, the fields to
fill, `drawingArea` and `box`. See [Title blocks](title-blocks.md#the-title-block-of-a-standard).

An entry in `sheetFormats` selects paper, a title block, optional `plotStyle` and named zones. Use
`[left, bottom, right, top]` boxes inside the drawing area. Every paper in `PAPERS` uses inches,
so millimetre standards cannot supply a sheet format.

For example,
`"arch-d": { "paper": "ARCH D", "titleBlock": "plain", "zones": { "views": [0.5, 2, 27.5, 23.5] } }`
reserves a zone for viewports.

#### Overrides by discipline

With `sheetFiles: "sheet-per-file"`, `layers`, `textRoles` and `dimensionStyles` can set
`byDiscipline` overrides. Each discipline has a drawing attached by xref and keeps its own layers.

With `"one-drawing"` a layer has one set of properties. `defineStandard` refuses `byDiscipline` in
that mode.

### `extends` and `null`

- A standard extends at most one parent: a `Standard` in TypeScript, and in JSON a path from the
  document's own file or a package specifier.
- A child's entry replaces the parent's entry of that name whole, under the parent's spelling: a
  child's `c-prop` replaces `C-PROP` and keeps `C-PROP`. The fields that are not sections replace
  the parent's, apart from `paperUnits`, which a child keeps.
- `null` removes the parent's entry of that name. A `null` that removes nothing is an error, and
  so is an entry that names one removed, such as a layer whose pen a child removed.
- A child that removes the entry its parent's `defaultSheetFormat` or `defaultDimensionStyle`
  names sets its own.
- A cycle of `extends` is an error.

## The built-in standard

`BUILT_IN_STANDARD` has the id `tsdraft` and the version `4`. Its version goes up when what it
states changes, and the CHANGELOG says so. Its layer names follow the layer name format of the
National CAD Standard.

| Setting                 | Value                              |
| ----------------------- | ---------------------------------- |
| `paperUnits`            | `in`                               |
| `minTextHeight`         | 0.09375 (3/32 in)                  |
| `linetypeScale`         | 0.5                                |
| `plotStyle`             | `monochrome.ctb`                   |
| `defaultSheetFormat`    | `arch-d`                           |
| `defaultDimensionStyle` | `dims`                             |
| `disciplines`           | `G` General, `C` Civil, `V` Survey |

### Built-in pens

| Pen      | Lineweight, mm |
| -------- | -------------- |
| `heavy`  | 0.7            |
| `bold`   | 0.5            |
| `medium` | 0.35           |
| `light`  | 0.25           |
| `fine`   | 0.18           |

### Built-in layers

| Layer         | Color | Linetype   | Pen      | Plots |
| ------------- | ----- | ---------- | -------- | ----- |
| `C-PROP`      | 7     | PHANTOM    | `heavy`  | yes   |
| `C-PROP-ADJC` | 8     | PHANTOM    | `fine`   | yes   |
| `C-PROP-MONU` | 7     | Continuous | `light`  | yes   |
| `C-SETB`      | 1     | DASHED     | `light`  | yes   |
| `C-BLDG`      | 5     | Continuous | `heavy`  | yes   |
| `C-PAVE`      | 8     | Continuous | `medium` | yes   |
| `C-ROAD-CNTR` | 8     | CENTER     | `fine`   | yes   |
| `C-ANNO-DIMS` | 8     | Continuous | `fine`   | yes   |
| `C-ANNO-TEXT` | 7     | Continuous | `light`  | yes   |
| `C-ANNO-SYMB` | 7     | Continuous | `medium` | yes   |
| `C-ANNO-TITL` | 7     | Continuous | `bold`   | yes   |
| `G-ANNO-TTLB` | 7     | Continuous | `medium` | yes   |
| `G-ANNO-NPLT` | 8     | Continuous | none     | no    |

The `C-` layers belong to `C` and `G-` to `G`. The library exports six linetypes, `DASHED`,
`HIDDEN`, `CENTER`, `PHANTOM`, `DASHDOT` and `DOT`.

### Built-in text and scales

| Arial role          | Printed height |
| ------------------- | -------------- |
| `note`, `dimension` | 3/32 in        |
| `label`             | 1/8 in         |
| `heading`           | 3/16 in        |
| `title`             | 1/4 in         |

Scales range from `1in-10ft` to `1in-100ft` (labels such as `1" = 10'`) and `1-8in-1ft` to
`3in-1ft` (such as `1/8" = 1'-0"`).

### Built-in dimensions and sheets

| Style                     | Result                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `dims`                    | Tenths of feet with `'`, whole inches with `"`, whole millimetres. Architectural ticks with text above the line. |
| `feet-inches`             | Feet and inches to the nearest 1/16 in                                                                           |
| `arrows` (from version 2) | Hundredths of feet. Closed filled arrows and text centered in a break in the line.                               |

For ARCH D, see the
[`plain` title block and `arch-d` sheet format](title-blocks.md#the-title-block-of-a-standard).

## Drawing to a standard

`createDrawing({ standard })` draws to a standard. The drawing is R2018, its linetype scale is the
standard's, and `fields` holds the values of title block fields the drawing's sheets share.
`discipline` names the drawing's discipline, under `"sheet-per-file"`, which an entry with
`byDiscipline` needs. A drawing without a standard is built as it was before standards.

- **Layers.** `d.layer(name, draw)` names a layer of the standard, and the layer takes the
  standard's color, linetype, pen and plot flag. `d.layer(name, { off, frozen, locked }, draw)`
  sets the states, which are the drawing's. A layer enters the drawing when it is first named.
- **Pens.** An entity's `pen` names a pen of the standard. Its `lineweight` may be `"ByLayer"` or
  `"ByBlock"` and nothing else.
- **Text.** `text()` and `attribute()` take `role` in place of `height` and `style`, and every
  text names one. On a layout and in a block a text plots at its role's height. In model space it
  names a `view` too, and is drawn at the height that plots at the role's height at the view's
  scale. `measureText({ value, ...standard.textRoles.label }).length` is how long it plots.

### Views and annotation

Use `const plan = d.view("plan", { scale: "1in-10ft" })` to name a view at a standard scale.
`plan.paper(length)` converts paper lengths to model units. Like `fromPaper`, it returns zero for
zero or a result rounded to zero at six decimals. Text heights still require positive lengths.

| Situation                           | What to do                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Several viewports at the same scale | Reuse the view. One viewport can omit `id` to take the view's ID. Give each additional viewport its own ID.                              |
| Plan split at a match line          | Use [one view on two sheets](layouts.md#one-plan-on-two-sheets). Freeze side-specific notes in the other viewport where windows overlap. |
| Two elevations at one scale         | Give each a view and its own model area. Viewports show everything inside their windows.                                                 |

Viewports and annotation store the view ID in `view`. Writers omit it. `lint` warns
`viewport-shows-other-view` if a viewport shows annotation for another view at the same scale.

### Linework and symbols

- **Linework for one view.** `d.line(from, to, { view: south })` records intent while keeping the
  model coordinates. A different view showing that wall triggers `viewport-shows-other-view` even
  at another scale. Omit `view` for shared geometry. Freeze its layer to hide it in a viewport.
- **Inserts.** An insert in model space of a block drawn in paper units, such as a symbol whose
  texts have roles, names the view, `d.insert(name, at, { view: plan })`, and is scaled to plot at
  its size. An insert of any other block takes `scale`.
- **Dimensions.** A dimension names a dimension style of the standard by its id, or is in
  `defaultDimensionStyle`, and in model space names its view. The builder defines the drawing's
  own dimension style for it on first use, with the standard's sizes, its role's text style and
  height, the `writing` of the drawing's units, and the view's scale.
- **Layouts.** `d.layout(name, { sheetFormat }, draw)` is on a sheet format of the standard, and
  `d.layout(name, draw)` on `defaultSheetFormat`. `sheet.zone(name)` gives a zone and
  `sheet.titleBlock(fields)` places the title block and fills its fields: see
  [Title blocks](title-blocks.md#the-title-block-of-a-standard).

### What the builder refuses

Each is a compile error for a literal, and a `DrawingError` with the call at run time. A message
about a name the standard lacks says how to add it:
`Layer "A-WALL" is not a layer of the standard "acme" version 2026.1. Add it to the standard, as layers: { "A-WALL": { color: 7 } } in defineStandard, or use one of its layers`.

| Call                                                                                       | Rule                               |
| ------------------------------------------------------------------------------------------ | ---------------------------------- |
| `layer()` with a name the standard lacks, or `layer("0")`                                  | `layer-outside-standard`           |
| `layer()` with `color`, `linetype`, `lineweight` or `plot`                                 | `layer-differs-from-standard`      |
| `linetype()`, or a linetype the standard lacks                                             | `linetype-outside-standard`        |
| A numeric `lineweight`, or a pen the standard lacks                                        | `pen-outside-standard`             |
| `textStyle()`, a text's `height` or `style`, or a text without a `role`                    | `text-style-outside-standard`      |
| A role the standard lacks, a text of model space with no view, or one elsewhere with one   | `role`                             |
| An insert in model space of a block whose texts have roles without `view`, or with `scale` | `role`                             |
| `view()` at a scale the standard lacks                                                     | `scale-outside-standard`           |
| A viewport with `ratio`, or with a view this drawing did not declare                       | `viewport`                         |
| `dimensionStyle()`, or a dimension style the standard lacks                                | `dimension-style-outside-standard` |
| A dimension in a unit its style's `writing` lacks                                          | `dimension-style`                  |
| A layout with `paper` or `plotStyle`, or a sheet format the standard lacks                 | `sheet-format-outside-standard`    |
| A layout whose name the leading CAD app's `AUDIT` takes for another layout's               | `duplicate-layout`                 |
| A title block's block or text style the drawing has with another definition                | `duplicate-block`                  |
| `createDrawing` with `linetypeScale` or for R12, or a discipline under `"one-drawing"`     | `standard`                         |
| A second layout, or a sheet without a number, under `"sheet-per-file"`                     | `sheet-per-file`                   |

An entity drawn outside any `layer()` is on layer `0`. The builder takes it, since in a block that
is where it belongs, and `lint` reports one of model space or of a layout.

## `lint` and the standard

Pass `lint(drawing, { standard })` to check data from any source, including JSON. The check runs
after CAD file rules. It validates a plain standard from any copy of tsdraft and recomputes the
hash. An invalid standard gives one `standard` error.

- Without `standard`, the extra checks do not run. `toDXF` omits it, so a drawing can export
  despite violating the standard.
- Set `discipline` for `byDiscipline` entries. Omitting it skips all their forms and triggers
  `discipline-unknown`.

See [Rules](rules.md#a-drawings-standard) for the full diagnostic list.

## The command

A drawing file exports its standard beside its drawing:

```ts
export { standard };
export default d.build();
```

`tsdraft render` and `tsdraft dev` pass the export to `lint` with the drawing, in the copy of
tsdraft the drawing imports. A rule of the standard that the drawing breaks is a diagnostic as any
other: its errors give exit code 2, and its warnings change nothing. A file that exports no
standard is held to none, even when its drawing was built to one.

- `drawing.standard` in the JSON gives the export's `id`, `version` and `hash`, and `checked`,
  which is true when `lint` held the drawing to it. It is `null` when the file exports no
  standard, or exports a value that is not one, which `lint`'s `standard` error describes.
- `standard-unchecked` is a warning of the command's own: the copy of tsdraft the drawing imports
  is from before standards, so the drawing was not held to the export. `checked` is then false.
  Update tsdraft.
- The page of `tsdraft dev` shows the standard's id and version beside the file's name, and "not
  checked" when `checked` is false.
- A title block of the xref form stands for a firm's drawing the command does not open. When the
  command checked the standard and found no error, and the file's `xrefs` export gives no drawing
  for its xref, the pictures draw the title block's `preview` in its place, and the xref's `shown`
  is true. A drawing the `xrefs` export gives, by any case of the xref's name, is drawn instead.
