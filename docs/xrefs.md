# Xrefs

Reference a DWG to share one survey, base plan or border across multiple sheets. An R2018 drawing
stores the path as an external reference (xref). The leading CAD app reloads the referenced model
space each time you open the host.

Name the file with `d.xref`, place it with `d.insert` and
[pass the drawing to the preview](#the-preview).

```ts
import { createDrawing, toDXF, toSVG } from "tsdraft";

// base.ts: the drawing other sheets reference. It is exported to base.dwg.
const b = createDrawing({ units: "ft" });
b.layer("C-PROP", { color: 2 }, () => b.rect([0, 0], 75, 120));
b.layer("C-BLDG", { color: 1 }, () => b.rect([20, 30], 35, 50, { id: "footprint" }));
const base = b.build();

// sheet.ts: a sheet in the same folder, which draws its notes over the base.
const d = createDrawing({ units: "ft" });
d.xref("BASE", "base.dwg");
d.layer("X-BASE", { color: 8 }, () => d.insert("BASE", [0, 0], { id: "base" }));
d.layer("C-ANNO", { color: 7 }, () => d.text([20, 85], "PROPOSED HOUSE", { height: 2 }));
const sheet = d.build();

toDXF(sheet); // holds the path "base.dwg", and one insert of it
toSVG(sheet, { xrefs: { BASE: base } }); // draws the base under the notes
```

## Referencing a file

Call `d.xref(name, path)` with a name unique among blocks and xrefs. It can differ from the
filename.

Resolve `path` from your drawing's folder. Keep the same relative locations when moving the files.
The referenced file supplies the entities, base point and attribute definitions.

### Choose an overlay or attachment

Suppose a sheet references a model, and the model references a survey. Decide who needs to see the
survey.

```ts
d.xref("SURVEY", "survey.dwg"); // an overlay
d.xref("BASE", "base.dwg", { attach: true }); // an attachment
```

| Choice on the model | In the model | On the sheet              |
| ------------------- | ------------ | ------------------------- |
| Overlay (default)   | Visible      | Hidden                    |
| Attachment          | Visible      | Visible through the model |

Attach a base that every sheet must show. Overlay a reference the model alone needs. Two drawings
can overlay each other without forming an attachment cycle.

Only model space comes through. The referenced file keeps its own layouts.

## Placing an xref

Use `d.insert(name, at, options)` on the current layer with `scale`, `rotation` and `id` as for a
block. An xref insert cannot set `attributes`.

Place the reference in model space, a block or a layout as many times as needed. **Place it at
least once.** The leading CAD app purges unplaced references on open and `lint` warns about them.
A [border on a sheet](title-blocks.md) counts.

### Units

Write an explicit scale when units differ. The leading CAD app calculates a conversion when a
drafter attaches a file, then keeps the stored scale on later opens. Here the base uses feet and
the sheet uses inches.

```ts
d.insert("BASE", [0, 0], { scale: 12 });
```

## The path

### Accepted paths

| Form               | Examples and behavior                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Relative           | `base.dwg`, `./base.dwg`, `sub/base.dwg`, `../survey/base.dwg`. Use `/` or `\`. Windows ignores case. |
| Spaces and Unicode | `ref dir/é 図.dwg`                                                                                    |
| Without extension  | `base` resolves to `base.dwg`                                                                         |
| Trailing dot       | Allowed immediately after `.dwg`                                                                      |
| Long path          | Can exceed 260 characters. Keep the supplied path within 32,000.                                      |

### If the builder or lint refuses a path

- **Empty path or DXF.** Give an explicit DWG path. The CAD app would guess the xref name for an
  empty path and cannot load a DXF.
- **Absolute location.** Remove a leading `/`, `\` or drive such as `C:`. tsdraft requires a
  portable path even when the CAD app accepts an absolute one. See
  [A missing file](#a-missing-file).
- **Punctuation.** Omit `* ? < > | :` and `"`, including a pair of surrounding quotes. Although
  CAD strips paired quotes, tsdraft requires the inner path. `base.` would resolve to `base..dwg`.
- **Multibyte escape.** Use `/` before `M+` followed by a digit from 1 to 5 and four hex digits.
  After a save, the CAD app can read `sub\M+10041` as a different path with a single escaped
  character.
- **Characters.** Omit controls, private-use U+E800–U+E8FF and characters above U+FFFF. Tabs break
  lookup, private-use characters change on save and higher characters cannot be read from DXF.
- **Length.** Keep the full resolved path within 32,767 characters including the drawing folder,
  and the supplied path within 32,000.

### The path of an xref in a firm's file

The rules above are for a drawing tsdraft writes. A firm's own file may hold any path the leading
CAD app took, an absolute one on another drive among them. An edit gives such an xref a new path
with `e.xref(name, { path })`, written as given: see
[A new path for an xref](editing.md#a-new-path-for-an-xref).

## A missing file

**Check the actual file that loaded.** `lint` cannot inspect the filesystem. When the named path
fails, the leading CAD app tries the same filename beside the drawing. It can report a successful
load from there without showing where it looked.

1. Check the folder named in the path.
2. Look for a stray file beside the drawing. For example, a missing `gone\base.dwg` can silently
   load a neighboring `base.dwg`.
3. If both are missing, look for `Xref` and the saved path at each insertion point. The app
   reports only the missing filename and still opens the host. `AUDIT` finds no error.

### Reference a drawing produced by a script

Save the result of `toDXF` as DWG in CAD before referencing it from another file. Choose R2018 for
a reference that a script regenerates.

| Source    | In-place editing after saving as DWG                                      |
| --------- | ------------------------------------------------------------------------- |
| R2018 DXF | `$XEDIT` is 0. `-REFEDIT` reports that the xref is not editable.          |
| R12 DXF   | Omits `$XEDIT`. The app opens with `XEDIT` 1 and allows in-place editing. |

**Regenerating a file can overwrite manual changes**, including edits made by opening the DWG
directly. To allow in-place edits after you stop generating a file, set `XEDIT` to 1 in that file
and save it.

## Names

Xrefs share the [block namespace](blocks.md#names). A block `TREE` conflicts with an xref `tree`.
Xrefs `BASE` and `base` conflict too. Case-only collisions can invalidate the drawing.

The leading CAD app can also silently merge names such as `straße` and `strasse`.

The leading CAD app names each layer of a loaded xref with the xref's name, a bar and the layer's
name, such as `BASE|C-BLDG`. A block name cannot hold a bar, so an xref's name cannot either.

## Layers

The leading CAD app draws an insert of an xref as it draws an insert of a block.

- An entity on layer `0` of the file draws as the layer of the insert does, in its color, linetype
  and lineweight.
- An entity on any other layer draws as that layer of the file does. A layer that is off or frozen
  in the file, or set not to plot, is the same in your drawing.
- An insert on a layer that is off hides what the file holds on layer `0`. An insert on a frozen
  layer hides all of it, and an insert on a layer that does not plot plots none of it.
- Dashes are scaled by your drawing's linetype scale, not the file's.

## Handles

An xref's block record takes its handle from its name, as a block's does: `blockHandle(name)`. An
insert with an id has the handle `idHandle(id)`. A drawing that has an xref has a `$HANDSEED` of
`20000000000000`. See [Handles](blocks.md#handles).

## Cycles

Two drawings can overlay each other because the app stops at each direct overlay. Two mutual
attachments form a cycle. The app reports it and stops before loading the same drawing again.

Provide the [nested drawings](#nested-xrefs) to `lint` to catch cycles. One drawing alone cannot
establish a cycle across files.

## The preview

`toSVG` opens no file. It draws an xref when you give it the drawing the xref stands for:

```ts
toSVG(sheet, { xrefs: { BASE: base } });
```

- Each insert of the xref is a group, `<g data-entity data-layer data-block data-xref>`, with the
  path in `data-xref`. It holds the model space of the drawing you gave, where the insert puts it,
  by the layer rules above. An element on a layer of the referenced drawing has
  `data-layer="BASE|C-BLDG"`, as the leading CAD app names that layer.
- The extents take in the box of what each insert draws, as they do for a block.
- An xref with no drawing given draws nothing: its group is empty, and the extents leave it out.
- The xrefs of a drawing you gave alone are not drawn.

### Nested xrefs

Give a drawing as `{ drawing, xrefs }` to draw what it attaches, with the drawings its own xrefs
stand for, and so on down:

```ts
toSVG(sheet, {
  xrefs: { MODEL: { drawing: model, xrefs: { BASE: base, SURVEY: survey } } },
});
```

An attachment appears inside the model group at its inserted position. Layer names use the
attachment name, for example `data-layer="BASE|C-BLDG"`. A model's overlays stay hidden even if
supplied.

#### Where traversal stops

| Condition                                                 | Result                                  |
| --------------------------------------------------------- | --------------------------------------- |
| Drawing already in the chain, including the host          | Stop before drawing it again.           |
| Nested chain reaches `XREF_DEPTH`                         | Draw at most 16 levels down.            |
| More than 4,096 supplied names inside referenced drawings | Draw only the host's direct references. |

#### Find a reference that was skipped

- `lint(sheet, { xrefs })` warns about omitted drawings and gives a chain such as
  `Xref "MODEL" > "SURVEY"`. `xref` holds its first name. Lint each supplied drawing separately.
- `drawnXrefs(sheet, xrefs)` returns just the references drawn, in the same form.
- `findXref(drawing, name)` returns the reference placed by the named insert.
- `toPDF` takes the same `xrefs`. `inspectText` checks direct references only.

### Export references for the CLI

In a drawing file for the `tsdraft` command, export the drawings beside the default export:

```ts
import base from "./base.ts";

export const xrefs = { BASE: base };
export default d.build();
```

Use `{ drawing, xrefs }` here too for nested attachments. In `drawing.xrefs`, look for
`shown: true`, the supplied drawing's `units` and its own `xrefs`.

**`shown` confirms the picture only.** For TypeScript drawings, the CLI trusts your export without
comparing it with the file on disk. It lints each drawn reference at every depth and reports and
omits drawings with errors. See [The tsdraft command](command.md).
