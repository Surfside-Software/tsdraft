# Reading drawing files

Read a drawing locally in Node or a browser with [`readDWG`](#dwg) or [`readDXF`](#dxf). Choose
how much to load based on the question you need to answer.

| Task                                               | What to request                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| List layers, block definitions, layouts and counts | Use the default [file inventory](#the-read-model).                   |
| Find labels, coordinates or handles                | Pass `{ geometry: true }` and inspect [entities](#entities).         |
| See which objects appear on a sheet                | Read geometry, then call [`sheetShows`](#what-a-sheet-shows).        |
| Make an SVG or check a plot                        | Read geometry and [render the picture](#the-picture-of-a-read-file). |

These readers leave the original file unchanged. To make changes, see
[Editing a firm's drawing](editing.md).

## DWG

Use the built-in reader to preview a file or inspect a sheet. Replace `plan.dwg` and `A-101`
with your filename and layout name.

```sh
npx tsdraft render plan.dwg
npx tsdraft shows plan.dwg --sheet A-101
```

`render` reports where it saved the preview. `shows` lists the objects visible on that sheet.

Neither command changes the DWG. To save a change to it, write an edit file and run
`tsdraft write`, as [Editing a firm's drawing](editing.md) says.

### Read a DWG in TypeScript

`readDWG(input, options)` accepts a `Uint8Array` or an async iterable of byte chunks. It collects
up to 1 GB of streamed bytes to follow offsets in the file.

The example prints the entities on the first layout and writes `sheet.svg`. If there is no layout,
it writes nothing.

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { readDWG, readPicture, sheetShows } from "tsdraft";

const read = await readDWG(readFileSync("plan.dwg"), { geometry: true });
const layout = read.layouts[0]?.name;
if (layout !== undefined) {
  console.log(sheetShows(read, layout)?.entities);
  writeFileSync("sheet.svg", readPicture(read, { layout }).svg);
}
```

The CLI and local MCP server include the reader. Substitute a layout name from your file for
`A-101`.

```sh
npx tsdraft shows plan.dwg --sheet A-101
npx tsdraft render plan.dwg
```

### Check DWG compatibility

Use the format stored in the file, even if a newer program saved it.

| Release | Format   |
| ------- | -------- |
| 2000    | `AC1015` |
| 2004    | `AC1018` |
| 2007    | `AC1021` |
| 2010    | `AC1024` |
| 2013    | `AC1027` |
| 2018    | `AC1032` |

- **File fails to open.** The promise rejects with `ReadError`.
- **Record missing.** Check `read.unread` for unsupported and malformed records. Before 2007, the
  reader uses Windows-1252 and counts non-ASCII text in other code pages under `unread.malformed`.
- **Need a saved DWG edit.** Use an edit file and `tsdraft write`, as
  [Editing a firm's drawing](editing.md) says.

## DXF

`readDXF(input, options)` accepts any version of ASCII DXF and returns a `DrawingRead`. Pass a
string, `Uint8Array` (including a Node `Buffer` from `fs.readFileSync`) or
`AsyncIterable<Uint8Array>`.

For a large file, `fs.createReadStream` lets the reader process bytes as they arrive. The first call
below gets layout names and viewport ratios. The second also keeps model text and positions.

```ts
import { createReadStream } from "node:fs";
import { readDXF } from "tsdraft";

const read = await readDXF(createReadStream("plan.dxf"));
read.layouts.map((l) => [l.name, l.viewports.map((v) => v.ratio)]);

// With `geometry`, what model space and each layout draws as well.
const drawn = await readDXF(createReadStream("plan.dxf"), { geometry: true });
drawn.model.entities?.filter((e) => e.kind === "text").map((t) => [t.at, t.value]);
```

## Text

Check `fileFormat` (`dxf` or `dwg`) and `encoding` before diagnosing text problems.

| Input to `readDXF`               | Decoding                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------ |
| R2007 (`AC1021`) and later bytes | UTF-8                                                                          |
| Earlier bytes                    | Code page in `$DWGCODEPAGE`, for example `ANSI_1252`                           |
| String                           | Already decoded. The header cannot change it. `sha256` covers its UTF-8 bytes. |

### Escape sequences

A caret and a space give one caret. A caret before a letter gives a control character, so `^J`
becomes a line feed.

- `\U+XXXX` gives a Unicode character except for `\U+0000`.
- `\M+NXXXX` gives a two-byte character from one of five East Asian code pages when the platform's
  `TextDecoder` supports it.

Decoding proceeds left to right. Each pass skips what it just produced.

| Value                                                               | Passes                         |
| ------------------------------------------------------------------- | ------------------------------ |
| `TEXT`, attributes and their definitions including tags and prompts | Unicode first, then both forms |
| `MTEXT`, dimension text, multileader notes and block labels         | One pass of both forms         |
| Names and xref paths                                                | One Unicode pass               |

For example, a `TEXT` value of `\U+005CU+00B0` becomes `°`. With one more escape,
`\U+005CU+005CU+00B0` becomes `\U+00B0`. tsdraft escapes its own DXF so each label reads back as
drawn.

`MTEXT` and paragraph text in an attribute or definition over 1,048,576 characters count under
`malformed`.

## The read model

`DrawingRead` records what the file states, including original handles and unsupported records. It
has no direct writer. Its `READ_FORMAT` is 1 and fields can change across releases.

### File identity and handles

- `sha256`, `bytes` and `version` identify the file.
- `header` includes `$INSUNITS`, `$MEASUREMENT`, `$LTSCALE`, `$PSLTSCALE`, `$MSLTSCALE`,
  `$DIMSCALE` and current styles. Use `pointStyleOf` for `$PDMODE` and `$PDSIZE`.
- `opensAt` gives the initial `layout` (absent for the model tab), view center, height and width.

**Handle matching.** The reader treats `A`, `0a` and `00A` as one handle and keeps the first record.

Later duplicates count as `malformed` for these records.

- Layers, block records, styles, dictionaries and variables
- Image and PDF definitions, fields, leader and table styles
- Edit records and spatial filters

### Layer and style tables

Entries with the same name stay in file order. `layers` includes layer state. `textStyles` and
`dimensionStyles` include annotative flags.

`linetypes` includes `marks` as in `Linetype`. Text uses its `style` name and `height` multiplied
by the style's fixed height. A shape uses its `glyph` number and `file`.

#### Dimension style fields

Look for length units, text placement, fraction format, lineweights and arrowhead blocks. These
additional fields appear when present in the record.

| Read field                                              | CAD variable                           |
| ------------------------------------------------------- | -------------------------------------- |
| `fitOrder`, `textJustification`, `suppressOutsideLines` | `DIMATFIT`, `DIMJUST`, `DIMSOXD`       |
| `rounding`, `alternateUnits`, `tolerances`, `limits`    | `DIMRND`, `DIMALT`, `DIMTOL`, `DIMLIM` |
| `tickSize`, `separateArrows`                            | `DIMTSZ`, `DIMSAH`                     |
| `firstArrowheadBlock`, `secondArrowheadBlock`           | `DIMBLK1`, `DIMBLK2`                   |
| `lineColor`, `lineLinetype`                             | `DIMCLRD`, `DIMLTYPE`                  |

Resolve block and linetype handles to names when possible. R12 gives block names directly. An
empty name means closed filled and is omitted.

`lineColor` uses group 62 index semantics (0 ByBlock, 256 ByLayer). For true colors, `readDXF`
takes the group 176 index. Other readers may omit it.

#### Table styles

`tableStyles` follows the names and order in `ACAD_TABLESTYLE`. Check `horizontalMargin`,
`verticalMargin` and the cell styles for `title`, `header` and `data` rows. Unspecified values use
CAD defaults.

| Cell property             | Meaning                                                          |
| ------------------------- | ---------------------------------------------------------------- |
| `textStyle`, `textHeight` | Label style and size                                             |
| `alignment`               | Left to right across the top (1–3), middle (4–6) or bottom (7–9) |
| `color`, `fill`           | Text color (0 ByBlock) and any cell fill                         |
| `lineweight`              | Border weight (−2 ByBlock)                                       |

### Blocks and external files

`blocks` includes the base point, attribute definitions and entities. `other` counts omitted
content by kind, such as `HATCH` or `LWPOLYLINE in 3D`, including geometry out of the block plane.

- **Visibility.** Group 60 hides entities and increments `invisible`. This count also includes
  attributes and definitions hidden by their own flag.
- **Attribute definitions.** The reader counts definitions in model or paper space under `other`.
- **Dynamic states.** The insert names the definition for its default state or a `*U` block for
  another state. Entities for other states remain hidden.
- **Limits.** `BLOCK_ITEMS` allows 400,000 items across blocks. Later items count under
  `past the limit`. Dimension and table pictures (`*D` or `*T` plus a number) require `geometry`.

#### Referenced files

| Field           | What to inspect                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `xrefs`         | Name, original path and overlay flag. For multiple paths in a DXF `BLOCK`, read the first path and `paths` for the count. |
| `images`        | Dictionary name, path, declared pixels, loaded state and number of uses. Unused definitions stay in the inventory.        |
| `underlays`     | PDF name, path, page and number of uses, including unused definitions.                                                    |
| `underlayFrame` | `false` hides frames on screen and paper. `"screen"` shows them only on screen.                                           |

### Layouts and fields

`layouts` gives paper, plotter, plot style table, plot rotation, viewports and inserts. When
several layouts name the same paper space, only the first displays it. Others appear empty and
count under `unread.malformed`.

- **Viewport.** Paper rectangle, model center and height, `ratio` in paper units per model unit,
  twist and per-viewport frozen layers. The whole-paper viewport is omitted.
- **Insert.** Point, scale, rotation, layer and whether each attribute is set.
- **Fields.** `fields` gives the `MTEXT` point, height and width for `\AcVar Filename`,
  `\AcVar ctab`, DIESEL reading `CTAB` and `\AcVar Date`.

Look in `otherFields` for other kinds. When `fieldText` is `"not kept"`, check
`field text past the limit`.

### Counts and omissions

Check `census` in model space or a layout. Counts by layer and kind, override counts for color,
linetype and lineweight, and the lineweights used remain complete. Each detail list stops at
`CENSUS_LIMIT` (200,000) and sets `capped`.

| List       | Details                                                               |
| ---------- | --------------------------------------------------------------------- |
| Text       | Kind, layer, style, point, height and inline `\H` heights for `MTEXT` |
| Dimensions | Layer, style, point and whether the style is overridden               |
| Inserts    | Block, layer, point and scale                                         |

With `geometry`, `entities` follows file order and `other` counts the excluded content. `unread`
counts unknown kinds such as proxies and records the reader cannot place. Geometry reads also list
unread entities by handle, kind and layer in each space.

Without `geometry` the inventory omits space text and attribute values. Block definitions keep
their own text, including title block labels.

### Entities

Both spaces and blocks store `ReadEntity` records. Use `kind` to narrow the record before reading
its fields.

#### Lines, polylines and solids

| Kind                    | Where to look                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `line`, `circle`, `arc` | Basic 2D geometry                                                                                                                         |
| `polyline`              | Lightweight, 2D or level 3D polyline. Inspect sides and widths below.                                                                     |
| `ray`                   | From `at` along `direction`. With `both` it is an `XLINE` in both directions. The picture notes it and omits it from drawing and extents. |
| `mline`                 | Each of its `elements` follows the stored vertex offsets. The picture draws each as a polyline.                                           |
| `solid`, `trace`        | Three or four filled corners, such as an arrowhead or an old thick `TRACE` line                                                           |
| `text`                  | One line in `value`                                                                                                                       |

**Polyline sides.** As on a `Polyline`, `bulges` gives one value per side when any side curves.
Read `width` for constant width or `widths` for start and end widths per side. Vertices without
their own widths inherit the 2D polyline width.

**Polyline storage.** `heavy` indicates separate vertex records. With `linetypeGeneration`, the
pattern continues past vertices.

For level 3D polylines, the reader returns the open or closed footprint without widths or bulges.
Changing Z counts as `POLYLINE in 3D` under `other`.

#### Inserts and paragraphs

An `insert` gives its block name, record handle (`blockHandle`), point, scale, rotation and
`tags`. Geometry reads also include `attributes` with each `tag`, `value`, actual placement and
`invisible` flag. A multiline attribute takes its value from `paragraph`.

A `MINSERT` has `array` with `columns`, `rows` and spacings along the insert's own axes. The
picture draws up to 4,096 copies.

For `mtext`, check the point, height, width, attachment, style and value with formatting codes
intact.

- **Rotation.** Use the direction or group 50 in degrees.
- **Spacing.** `lineSpacing` defaults to 1. `lineSpacingStyle` is `"at-least"` or `"exactly"`.
- **Columns.** `width` applies to each column. Individual heights cover only columns reached by
  the text. See [`layoutMtext` and `measureMtext`](paragraphs.md#reading).

#### Dimensions

Look for the measurement, label, style, picture block and stored label position. `placed: true`
indicates a manually set point. A leader can carry the visible middle beyond `textAt`.

| Kind                   | Defining geometry                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `dimension`            | Linear or aligned. Two points, direction and where the line meets its second extension.                                                       |
| `radial-dimension`     | Radius, diameter or jogged radius by `type`. Center and rim point, plus start and jog if used.                                                |
| `arc-length-dimension` | `center`, `radius`, `startAngle`, `endAngle` and a point `at` on the dimension arc. `partial` marks a subarc.                                 |
| `ordinate-dimension`   | `axis` (`"x"` or `"y"`), `origin`, `feature` and `leaderEnd`. Rotated systems count under `other`.                                            |
| `angular-dimension`    | Arc point `at` and angle in degrees. `"three-point"` gives `vertex`, `from` and `to`. `"two-line"` gives `first` and `second` as point pairs. |

For a diameter, derive the center halfway between the rim point and the stored far point.

Text after an unescaped `\X` goes below the line. Escaped `\X` stays in the text. A lone `<>`
represents the measurement and is omitted.

#### Dimension style overrides

All dimension kinds and legacy leaders can set `overrides`. Unset fields inherit from the style.

1. Read the group-code and value pairs after `DSTYLE` in `ACAD` extended data.
   `DIMENSION_STYLE_CODES` maps each code to a typed style field.
2. Resolve blocks, text styles and linetypes by handle. Omit unresolved names. A null arrowhead
   block yields `""` for closed filled, overriding the style.
3. Skip unknown codes and repeated attempts to set a field, such as 342 after 5.
4. Stop at a closing brace even if a value is missing. Also stop at a mistyped value that could
   shift the remaining pairs.

Handle-derived names count toward limits after the whole file is read. Entities that no longer fit
count as past the limit.

#### Multileader paths

A `multileader` (also spelled `MLEADER` in a file) has `style`, `textHeight`, `arrowSize` and a
note or block. `overallScale` defaults to 1. A note or block outside the plane counts under
`other`.

| Field                                         | Meaning                                                                                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roots`                                       | File order, including roots with no shafts. Each holds the meeting point `at`, landing `direction` and length, and `shafts` ordered from each tip. |
| `shafts`, `at`, `direction`, `landing`        | Copies from the first root. With no root, expect empty shafts, the note point and no landing.                                                      |
| `shaft`                                       | `straight`, `curved` through points or `none`                                                                                                      |
| `landingGap`                                  | Gap around a framed note, in drawing units                                                                                                         |
| Root `hasDirection`, `vertical`, `directionZ` | Explicit direction, top or bottom attachment and nonzero Z component                                                                               |
| Root `shaftColors`                            | One entry per shaft, `null` where the shaft sets no color                                                                                          |

#### Multileader content

**Note.** `text` uses `\P` between lines. As in `MTEXT`, `textAt` anchors the `textAttachment`
point.

| Setting        | What to inspect                                                                 |
| -------------- | ------------------------------------------------------------------------------- |
| Wrapping       | A `width` of 0 disables wrapping.                                               |
| Text layout    | `textStyle`, `textDirection`, `lineSpacing`, `lineSpacingStyle` and `textColor` |
| Landings       | `attachments` locates each side's landing. `vertical` indicates top or bottom.  |
| Frame and mask | Check `frame` and `mask` for the note's border and background.                  |

A mask uses the background or indexed `color`, with margin `(offsetFactor − 1) × height`. A positive
stored `boxHeight` can hide geometry below the visible note.

**Block.** Expect `text` of `""` and `textAt` at the block. Inspect `block` for `name`, `at`,
`scale`, `rotation` in degrees and `attributes` keyed by definition tag. The reader skips unknown
definitions and takes at most 1,000 labels.

#### Multileader colors and style

`readColor` uses the high byte of the 32-bit color. Look for `color` or `trueColor` on a block.
ByLayer omits both, ByBlock gives `color: 0` and unknown color types are omitted.

`stated` records fields that follow the content even if they do not override the style. Check
`shaft`, `dogleg`, `shaftColor`, `shaftLinetype` by name, `shaftLineweight`, `textColor` and
`blockColor`. Entries in `leaderStyles` can also have `shaft` and `dogleg`.

#### Legacy leaders

A `leader` uses a dimension `style` and lists `points` starting at the tip. Check the `straight` or
`curved` shaft, the `arrowhead` flag and `note` for the note's handle, if present.

Off-plane leaders count under `other`.

| Group    | Meaning                                                                                   |
| -------- | ----------------------------------------------------------------------------------------- |
| 71       | Omitted by the leading CAD app for a visible arrowhead                                    |
| 73       | `annotationType`. 0 paragraph, 1 tolerance, 2 insert, 3 none. Can be omitted for no note. |
| 75       | `hook` toward the note                                                                    |
| 74       | `hookWithHorizontal` indicates whether the hook follows `horizontal` or opposes it.       |
| 211, 221 | `horizontal` direction of the note. Missing components default to 1 and 0.                |

#### Embedded or linked objects

For an `ole-frame`, `corners` gives the upper left and lower right of the upright rectangle. The
reader uses the frame data even when DXF groups 10 and 11 repeat the corners.

Check `unread` if any of these requirements fail.

- Frame data starts with `0x5580` followed by four corners. Each coordinate must be finite and
  within ±1e15.
- The stated and actual lengths match.
- DXF object data contains only hexadecimal digits.

| Options with `geometry: true` | What you get                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neither option                | Placement only                                                                                                                                       |
| `oleObjects: true`            | `object` when readable. `kind` is `workbook`, `picture` or `other`. `classId` identifies the creating class and `linked` indicates a reference.      |
| `olePictures: true`           | Supported static pictures as `bitmap: { width, height, rgb }`. Decode `rgb` from base64 into unpadded RGB rows from top left. Dimensions are pixels. |
| Both                          | Object information and available bitmaps                                                                                                             |

`sheetShows`, `spaceShows` and `nearPoint` keep the frame information and box. The CLI
[`shows`](command.md) requests object information. Rendering requests the pictures.

**File links.** `source` can name a file on another machine or a file containing a linked range. A
path alone cannot identify a workbook.

The reader accepts absolute Unicode or ASCII file references and omits damaged, unsupported or
undecodable paths. It never follows the link or starts another program.

**Supported pictures.** A compound file needs a static DIB `CONTENTS` stream of at least 4 KiB.
The reader supports uncompressed 24- and 32-bit bitmaps with a 40-byte header, including standard
RGB masks at 32 bits.

**Limits.** Allow 1 MiB per link stream, 96 MiB of frame objects considered per read and
16,777,216 pixels kept. A rendered picture shares that pixel limit across the drawing and its
xrefs.

#### Images and PDF pages

Both `image` and `underlay` include `path`, `definition` handle and lower-left `at`. `hidden`
suppresses display, `unclipped` disables clipping and `invertClip` reverses the boundary.
Off-plane items count under `other`.

| Property     | Raster image                                                                                                                   | PDF underlay                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Size         | Declared `pixels` and one-pixel vectors `u` and `v` along the bottom and side, including mirror and slant                      | `page` and `scale` across and up in drawing units per inch. `rotation` within one turn. Only the PDF gives page size.    |
| World `clip` | Opposite corners aligned to the image or a polygon without repeated first point. A full, disabled, uninverted clip is omitted. | Top-left and bottom-right corners along the page or a polygon                                                            |
| Appearance   | `transparent` flag. `brightness`, `contrast` and `fade` omitted at 50, 50 and 0.                                               | `monochrome` flag. `fade` and `contrast` omitted from the read at 0 and 100. Missing in the source file means 25 and 75. |

#### Hatch boundaries and islands

A `hatch` has `pattern` (for example `SOLID` or `ANSI31`), `solid`, island `style` and `loops`. An
`associative` loop also gives entity handles in `boundaries`.

| Island style | Loops used for parity |
| ------------ | --------------------- |
| `normal`     | All                   |
| `outer`      | External or outermost |
| `ignore`     | External only         |

Read `flags` as bits. The values are 1 external, 2 polyline, 4 derived, 8 text box and 16
outermost.

- `points` and `bulges` encode lines and arcs. A full circle uses two halves. Ellipse and spline
  edges have straight segments in `points`.
- Non-polyline loops also retain `edges` in world coordinates, file order and direction. These
  include lines, ellipses (including circular arcs) and splines.
- A complete circular or elliptical edge ends one turn after its starting parameter.
- Both representations count toward the block and geometry limits. Off-plane hatches count under
  `other`.

#### Hatch patterns and gradients

For nonsolid fills, `patternType` is 0 for user lines (`_U`), 1 for a built-in pattern and 2 for a
pattern from a file. Read `patternAngle` and `patternScale`. For user lines the scale gives
spacing and `crossed` doubles the lines in the other direction.

[Pattern lines](fills.md#patterns) in `patternLines` use `{ angle, base, offset, dashes? }`
already placed in the drawing. The pattern angle is added, the base scaled, rotated and shifted to
origin, the offset and dashes scaled, and the offset rotated to the line.

For a `gradient`, check these fields. Group 450 of 0 omits the gradient.

| Field               | How to interpret it                                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`              | Original name, including unknown values. Match a `GRADIENT_NAMES` entry such as `LINEAR` to build `Hatch.gradient`. An unmatched name cannot be written. |
| `angle`, `centered` | Degrees. Group 461 of 0 means centered.                                                                                                                  |
| `colors`            | First two group 421 values as `0xRRGGBB`. Split each into `[c >> 16, (c >> 8) & 255, c & 255]`.                                                          |
| `tint`              | Single-precision value for one-color gradients                                                                                                           |

Seen from below, the angle becomes 180° minus the stored angle, as for a pattern line. With
`centered: false` the shift does not mirror with the angle, so the result may differ from a
reflection.

#### Wipeouts, points and curves

A `wipeout` gives world-coordinate `points` without a repeated closing point. A `point` has `at`
and counterclockwise `rotation` within one turn. Group 50 stores the reverse turn in local
coordinates, so a point seen from below uses the stored value directly.

**Ellipse.** Inspect `center` and `majorAxis` in world coordinates, `ratio` and, for arcs,
`startParameter` and `endParameter` in degrees as in `Ellipse`. An arc from s to e seen from below
becomes 360° − e to 360° − s.

**Spline.** Look for `degree`, `knots`, `controlPoints` and rational `weights`. Flags indicate
`closed`, `periodic` and `knotSpacing`.

Optional fit data includes `fitPoints`, `startTangent`, `endTangent` and `fitTolerance`.

A closed curve gives a repeated starting point once:

- A DXF closes a curve with a flag. Without it, a curve that ends where it starts is open and lists
  both points.
- In a DWG, the repeat closes the curve.

Off-plane curves count under `other`. Check `unread.malformed` for an invalid ratio, zero-length
axis, mismatched spline counts, degree outside the integers 1–11 or knots inconsistent with
control points.

#### Tables and cells

The reader uses a `table` entity's own groups. It skips duplicate content in dictionary objects.

| Field                      | What it gives                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `style`, `title`, `header` | Named dictionary style if available and whether the first rows are a title or header |
| `at`, `direction`          | Upper left and unit vector along the rows                                            |
| `rows`, `columns`          | Heights from the top and widths from the left                                        |
| `cells`                    | Reading order, one record per standalone cell or start of a span                     |
| `block`, `blockHandle`     | Picture used for display and plotting, kept in `blocks` with `geometry`              |

1. Start at `row` 0, `column` 0. Read `rowSpan` and `columnSpan` to find the cell's extent.
2. Read `text` with paragraph codes or the named `block`. Blocks without automatic fitting include
   `blockScale`.
3. Check the flags for overrides to `alignment`, `textHeight`, `color` and `fill`.

**Missing table.** Look in `other` for off-plane tables or tables with more than 1,000 columns or
100,000 cells. Tables that exceed the remaining row or item budget also count there.

Check `unread.malformed` for declared counts that disagree with the rows, columns or cells.

Count the table itself, each row, column and cell including merged cells, and one item per 32
decoded characters across all cells. Escapes are resolved across group boundaries. An estimate
based on retained cells alone can miss merged cells and understate the cost.

#### Saved field values in paragraph text

For `mtext` look in `fieldText`. A read shows the last saved values without evaluating fields.

- `template` uses `%<\_FldIdx n>%` for field n. Each entry in `parts` has `code`, saved `value`
  and `evaluation` options (DXF FIELD group 91). Substitution gives the displayed `value`.
- `readDXF` includes this unless `ReadOptions.fieldText` is `false`. Other format readers require
  `true`. If `fieldText` is `"not kept"`, the saved text still draws.
- Moving the text preserves `fieldText`. Replacing its value drops the field information. Copying
  text with field information is refused.

Retain 1–64 top-level fields without nested fields, up to 4,096 characters per string. Saved
values and the texts using them share a 4,000,000-character limit. Census codes are counted
separately up to 4,096 characters, then under `other`.

A background `mask` gives `offsetFactor` plus `color` or `trueColor` for a color other than the
drawing background.

#### Edges of solids, regions and bodies

For `3dsolid`, `region` and `body`, `edges` follows file order in 3D world coordinates.

| Edge      | Data                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| `line`    | Two endpoints                                                                                               |
| `ellipse` | `center`, `normal`, `majorAxis` and `ratio`. Arcs also have `startParameter` and `endParameter` in degrees. |
| `spline`  | Trimmed to the edge with `degree`, `knots`, `controlPoints` and `weights`                                   |

A bodyless solid has no edges. The reader skips seams and points without curves, such as a cone
apex.

| Field         | What it reports                                                  |
| ------------- | ---------------------------------------------------------------- |
| `edgesUnread` | Number of unsupported curves                                     |
| `dataUnread`  | Unread modeler data. Files have stored it separately since 2013. |
| `malformed`   | Modeler text over 1,048,576 characters                           |

Use `satEdges` for text, `sabEdges` for binary and `decipherSat` for the pre-2013 text cipher.
`edgesInPlan` projects edges with their pens to lines, circles, arcs, ellipses and splines for
`toSVG` and `toPDF`.

An inclined circle projects to an ellipse and an edge-on circle to a line. The projection skips
vertical lines that collapse to points and omits curved-face isolines.

Exported projections remain ordinary linework.

### Draw order and pens

`header.wipeoutFrame` reflects `WIPEOUTFRAME`. A value of 0 hides frames, 1 shows and plots them,
and 2 shows them only on screen. Missing values show and plot frames.

With `geometry`, look for `drawOrder` on a space, layout or block. A sort table orders entity
handles by their sort handles, falling back to the entity's own handle. Without a sort table use
`entities` in file order.

ByLayer properties are omitted. For an explicit pen, inspect these values.

| Field                       | Value                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `color`                     | Index, 0 for ByBlock. For a true color this is the CAD index match.                                  |
| `trueColor`, `colorBook`    | `0xRRGGBB` and any `book` and `name`                                                                 |
| `alpha`                     | `"ByBlock"` or opacity 0–255 (255 opaque). Transparency is `Math.round(100 - alpha / 2.55)` percent. |
| `linetype`, `linetypeScale` | Pattern and scale                                                                                    |
| `lineweight`                | Hundredths of a millimeter. −2 ByBlock, −3 default.                                                  |

The raw alpha survives even if no whole percentage produces it. Below 25, transparency exceeds
90%.

### Find the start of a text or attribute

When known, `at` gives the left end of the baseline. Use `stored` for the original first point and
`alignAt` for the justification point.

Check `align` and `valign` as on `Text`, with additional modes `aligned`, `fit` and `middle`.

| `startFrom` | Reliability of `at`                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`      | Explicit start. CAD can store this separately from the alignment point.                                                                                    |
| `widths`    | Computed from `alignAt` because the file stored the alignment point twice, as tsdraft does.                                                                |
| `alignment` | The start is unknown. `at` repeats `alignAt`. A [supplied TrueType file](text.md#using-a-truetype-file) can improve the picture without changing the read. |

Calculating from widths requires a `FONTS` face, known characters, no `%%` codes and no outer
spaces for centered or right-justified text. Middle also needs exact ink heights. A substitute `∅`
glyph or SHX strokes that move later letters can prevent calculation.

- **Middle** (`align: "middle"`) centers actual ink. Changing `Dog` to `go` in Arial raises the
  baseline.
- **Middle Center** (`align: "center", valign: "middle"`) keeps the baseline half a capital below
  the point.
- **Mirroring.** `backward` mirrors along the baseline and `upsideDown` across it. Text seen from
  below reads backward.

#### Paragraph attributes

CAD stores an empty single-line value followed by a paragraph. Attribute `value` and definition
`default` include the paragraph's codes.

Look in `paragraph` for the world point `at`, `height`, `width`, `attachment`, `rotation`, `style`,
`lineSpacing` and `lineSpacingStyle`. The attachment sets justification.

For a `mirrored` paragraph seen from below, lines run along `rotation` with their tops to the
right. A paragraph in another plane counts under `other`.

### What a read keeps

| Limit                                    | When reached                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GEOMETRY_ITEMS` (400,000 across spaces) | Look for `past the limit` in the space's `other`.                                                                           |
| `BLOCK_ITEMS` (400,000 across blocks)    | Look for the same count in the block.                                                                                       |
| `CENSUS_LIMIT` (200,000 per category)    | Excess layers, linetypes, text styles, dimension styles, block records, blocks, xrefs, spaces or layouts cause `ReadError`. |
| Twice `CENSUS_LIMIT` dictionaries        | Remaining dictionaries count under `objects` as `DICTIONARY past the limit`. Repeated dictionaries are never reread.        |

**Count items, not just entities.** Each entity costs one item. Add one for each point, polyline
bulge or width pair, attribute, tag and 32 characters of names and text.

Charge names resolved from handles after the file is read. The order is table style, multileader
style, note style, block, shaft linetype and labels, then entity override names.

A DXF over 500 MB reaching the geometry limit and every census list can produce about 110 MB of
JSON. The command accepts 128 MB.

#### Coordinate and naming conventions

- Points and angles use world coordinates, including mirrored arcs and inserts seen from below.
  Check `other` for entities in another plane and `unread.malformed` for nonfinite numbers.
- Files before R2000 (`AC1015`) have one paper space. The reader exposes it as `Layout1`.
- Maps keyed by file names have no prototype. A layer named `constructor` is an ordinary key.

### Reading what a layout shows

If model space exceeds `GEOMETRY_ITEMS`, load just the sheets or regions you need. Pass
`geometry: true` or `only` has no effect.

```ts
const read = await readDXF(file, { geometry: true, only: { layouts: ["S-7"] } });
read.model.other["outside what was read"]; // what model space holds that S-7 does not show
```

Check `read.model.other["outside what was read"]` (`OUTSIDE_THE_READ`) for the omitted count.
`read.only` gives the layout names as stored and each area with the lower corner first.

| Option         | Geometry retained                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `only.layouts` | All paper on the named layouts and model entities whose boxes meet any of their viewport windows. Names follow case-insensitive CAD comparison. |
| `only.areas`   | Additional model areas defined by two corners each. Useful for xrefs.                                                                           |

Unnamed layouts keep their census, viewports and inserts without `entities`. The census and block
definitions are unaffected.

#### Why extra objects can appear

`viewportWindow` takes the viewport rectangle into model coordinates using its center, ratio and
twist. Each window grows by 1/50 of its size. The paper's own view adds no window.

The boxes allow for text width and slant and for arrowhead size. The filter keeps objects with
unknown boxes, such as xref inserts.

The filter includes inactive viewports and ignores clips and frozen layers. Use [sheet
queries](#what-a-sheet-shows) for actual visibility.

**DXF memory.** Layouts follow the entity section. With `only`, DXF needs two passes, so streamed
bytes are held for the second pass.

**If `ReadError` occurs**, check for an unknown layout, `Model`, an empty selection, invalid or
nonfinite corners or more than `MOST_WINDOWS` (1,024 windows and areas combined).

### Blocks read apart

For a block late in a large file, such as a missing dimension picture, pass its `ReadBlock.handle`
in `blocks`. Selected blocks share a second `BLOCK_ITEMS` allowance.

```ts
const read = await readDXF(file, { geometry: true, blocks: ["11A033C", "11A0346"] });
read.blocksAsked; // ["11A033C", "11A0346"]
```

- The original allowance is still charged in file order, preserving what other blocks keep.
  Unmatched handles are skipped.
- `blocksAsked` returns uppercase handles. The option works with or without `geometry` and `only`.
- Edit checks request added blocks. Changed sheets can reread the blocks their retained entities
  need after the limit.

#### Diagnose a rejected DXF

`ReadError` can mean an invalid list of handles or more than `MOST_OWN_BLOCKS` (6,000). Also check
for binary DXF, non-integer group codes or a file ending between a code and its value.

Records with a kind, layer, block name or tag exceeding the 2,049-character DXF value limit count
under `unread.malformed`.

## The picture of a read file

Call `toSVG(read, options)` on a `DrawingRead` loaded with `geometry`. It renders model space by
default.

Supply `layout` for a plotted sheet with viewport scale, twist and frozen layers. If a plot style
table is unavailable or unnamed, `acad.ctb` uses each pen's own color.

| Option      | What to pass                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `xrefs`     | References by case-insensitive name. Host layer states such as `XREF\|LAYER` apply. Invalid reads fail `checkDrawingRead`, draw nothing and appear in the notes. |
| `pageSizes` | PDF page sizes in inches keyed by path and page, as returned by `pdfPageSize`                                                                                    |
| `file`      | Filename without folders, such as `A-101.dwg`, for title block fields                                                                                            |

### Title block fields on a sheet

Layout pictures can substitute literal fields in `MTEXT` from nested xrefs on paper or visible
through a viewport. They leave fields inside formatting codes alone and insert values as literal
text.

| Field                                                                               | Display                                                      |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `\AcVar Filename \f "%fn2"`                                                         | `file` without its last extension, for evaluation options 63 |
| `%tc1%fn2`                                                                          | Same, with ASCII letters uppercased                          |
| `\AcVar ctab`, `\AcDiesel $(getvar,ctab)` or `\AcDiesel $(substr,$(getvar,ctab),1)` | Layout name as stored, for options 63                        |
| `\AcVar Date` with options 32                                                       | Saved value                                                  |

All other fields keep saved values. This includes the host's own fields and every field in a
model-space picture. Filenames also fall back if missing, longer than 255 characters, containing a
slash, backslash or control character, or non-ASCII under `%tc1`.

Check `notes.approximate` for `a field drawn as saved` when the reason applies across layouts.
Look for `a field drawn as saved past the picture's limit` beyond 4,000,000 characters of field
work. Pictures of the same read apply the limit consistently.

### Why the picture differs from the file

| Entity                    | How the picture is built                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Dimension or table        | Draw the picture block. An absent block leaves no picture.                                                                 |
| Multileader               | Stored points, landing and sizes with `leaderPicture` arrows. A missing `landingGap` makes the frame approximate.          |
| Multileader without roots | Place the note and frame or block and labels at the stored point and angle.                                                |
| Legacy leader             | Use its points and dimension-style arrow size. CAD suppresses an arrow on a first segment shorter than twice that size.    |
| Insert                    | Draw the block and visible attributes in their stored places, including constants for every insert.                        |
| Solid or hatch            | Filled outline or stored pattern lines                                                                                     |
| 3D solid, region or body  | Plan edges from `edgesInPlan`                                                                                              |
| OLE frame                 | Static bitmap if available. Workbooks and damaged, unsupported or oversized pictures get outlines and approximation notes. |

The picture uses stored entity linetype scales, layer true colors and custom papers.

#### Fonts and control characters

Labels start at `at`. The renderer fits `fit` and `aligned` text between the two points.

| Unknown font  | Replacement for drawing and measurement    |
| ------------- | ------------------------------------------ |
| Style or `\f` | `nearestFont` selects a member of `FONTS`. |
| `\F`          | The surrounding SHX face or `simplex.shx`  |

An edit can retain a font code exactly as used in file text. A style naming that font alone is
insufficient. See [Editing a firm's drawing](editing.md).

- In paragraphs and labels from dimension and table pictures, a bare line feed breaks like `\P`.
  Inside a stack part it draws nothing.
- Other controls U+0000–U+001F except tab and U+007F take no space. A carriage return before a
  line feed still gives one break.
- Single-line text keeps controls where the file places them.

### Inspect missing or approximate output

Call `readPicture(read, options)` for the same `svg` plus `notes`, `pieces` and `defs`.

1. Check `notes` for substitute fonts, omitted kinds from `other` or `unread.entities` and
   estimates such as mirrored text or a slanted image.
2. Look in `pieces` for a `PictureRun` per space, including each viewport's model view. A fragment
   represents a visible top-level entity. `drawOrder` comes first, then remaining file order.
3. Use each fragment's `index` in `entities`, `handle`, `svg` and definition IDs. Reassemble with
   `joinPicture(pieces, defs)`.

IDs use viewport and entity handles, or the image file. You can combine unchanged fragments across
pictures. Equivalent handle spellings still identify the same fragment after an edit.

### Inspect the drawing behind the picture

`pictureDrawing(read, options)` gives the `Drawing`, entity origins and handles, and notes. Supply
`file` and the exact stored `layout` spelling for the same field substitutions. Without `layout`
every field uses its saved value.

Use this representation for pictures and text checks. It can carry information such as custom
paper only `toSVG` understands. **`toDXF` cannot reconstruct the original file from this
drawing.**

## What a sheet shows

Load `geometry` to find sheet labels, identify the nearest object to a paper point or locate the
part of an external file to load.

```ts
import { nearPoint, sheetShows, xrefAreas } from "tsdraft";

const sheet = await readDXF(createReadStream("A-102.dxf"), { geometry: true });
const model = await readDXF(createReadStream("FLOOR PLAN.dxf"), { geometry: true });
const xrefs = { "FLOOR PLAN": model };

// The sheet's paper, and what each viewport that is on shows of model space.
sheetShows(sheet, "A-102", { xrefs })?.entities.filter((e) => e.text?.startsWith("NOTE"));
// What is within a quarter inch of a point on the paper, nearest first.
nearPoint(sheet, [12.5, 8], { sheet: "A-102", within: 0.25, xrefs })?.entities[0]?.handle;
// The parts of the model the sheet shows, in the model's coordinates.
xrefAreas(sheet, "A-102", "FLOOR PLAN");
```

### Choose the coordinate system

| Query                                                     | Result                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `sheetShows(read, layout, { xrefs })`                     | Paper first, then visible model entities per active viewport. Boxes in paper coordinates.                           |
| `spaceShows(read, { layout?, xrefs })`                    | Model space or layout paper alone, in its own coordinates                                                           |
| `nearPoint(read, at, { sheet \| layout, within, xrefs })` | Boxes within the given distance, nearest first. Smaller boxes win ties. The grid index is reused for later queries. |

The first query above finds labels beginning with `NOTE`. The next returns the nearest handle
within 0.25 paper units of `[12.5, 8]` if one exists.

### Follow inserts and references

Pass each reference by name in `xrefs`, or as `{ read, xrefs }` for nested attachments. The walk
follows inserts and respects the host's `XREF|LAYER` state.

- Skip off, frozen, viewport-frozen and nonplotting layers.
- Apply viewport rectangles, `clipBy` outlines and insert `clip` boundaries.
- Use each result's original handle, insert handles, xref chain, kind, sheet layer, resolved
  color, viewport, box and text value to locate what you see.

### Read just the relevant xref areas

`xrefAreas(read, layout, xref)` returns boxes in the reference's own coordinates. It maps each
viewport back through top-level model inserts and arrays, then trims to non-inverted insert clips.
Inactive viewports count because an edit can turn them on.

For a nested attachment, pass those boxes instead of a layout name. The host sheet determines the
areas even if the intermediate file has no layouts.

```ts
const plans = xrefAreas(host, "Sheet 1", "PLANS");
const details = xrefAreas(plansRead, plans, "DETAILS");
```

These boxes cover model inserts only. Read the whole reference if a block or paper also inserts
it. More than 1,024 boxes collapse to one enclosure.

**Check `capped` before treating a result as complete.** Each walk stops at `QUESTION_LIMITS`
(100,000 entities and 4,000,000 insert steps). Bounds use the same extents as the picture,
including `measureText` for labels.

## Readers of other formats

An installed package can supply a reader for another format or override the built-in DWG reader.
It names the module in its `package.json`.

```json
{ "tsdraft": { "readers": { ".dwg": "./dist/read.js" } } }
```

### Implement the reader

Export `readDrawingFile(chunks, name, options)` of type `ReadDrawingFile`. Accept an
`AsyncIterable<Uint8Array>`, filename without folders and the `ReadOptions` accepted by `readDXF`.
Return a promise of a `DrawingRead` with the same fields.

To support `only`, call `partFilter` with three inputs.

1. The inventory without geometry.
2. The requested `only` selection.
3. Counts of fields the picture can substitute per `MTEXT`, keyed by uppercase handle.

The filter chooses layouts and model entities and allows 255 characters per substituted field when
deciding whether text can reach an area.

### Verify the result

`checkDrawingRead(value)` returns field paths for problems and an empty list for valid plain data.
Set `format` to the version your reader implements.

The CLI also accepts legacy format 0. Before validation it renames a mark's `shape` to `glyph` and
a text style's `shapes` to `glyphFile`. It skips other unsupported formats.

The library imports no external readers. The [CLI](command.md#reading-drawing-files) discovers
readers and limits the resources available to each read.
