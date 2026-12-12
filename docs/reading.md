# Reading drawing files

Use `readDWG` for DWG and `readDXF` for ASCII DXF. Both work locally in Node and in a
browser. By default you get an inventory of the file, including its layers, blocks and
layouts. Pass `{ geometry: true }` to query a sheet or draw a picture.

## DWG

`readDWG(input, options)` accepts a `Uint8Array` or an async iterable of byte chunks.
It collects the bytes of a stream, up to 1 GB, so it can follow offsets in the file.
It reads the 2000, 2004, 2007, 2010, 2013 and 2018 formats (`AC1015`, `AC1018`, `AC1021`,
`AC1024`, `AC1027` and `AC1032`). The file's format is what matters, even when a newer
program saved it.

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

The command and local MCP server include the reader. To inspect a file from the command
line, substitute a layout name from your drawing for `A-101`.

```sh
npx tsdraft shows plan.dwg --sheet A-101
npx tsdraft render plan.dwg
```

A file the reader cannot open rejects with `ReadError`. Check `read.unread` for unsupported
or malformed records in a file it could open. Before the 2007 format, text is decoded
as Windows-1252. The reader counts text outside ASCII in another code page under
`unread.malformed`. The built-in reader leaves the source unchanged. Saving DWG edits
requires a [separate editor](editing.md).

## DXF

`readDXF(input, options)` reads an ASCII DXF of any version and gives a `DrawingRead`, the read
model. It takes the file as a string, as its bytes in a `Uint8Array`, such as a `Buffer` from
`fs.readFileSync`, or as its bytes in an `AsyncIterable<Uint8Array>`, such as a stream from
`fs.createReadStream`. A stream it reads as the bytes arrive: it never holds the whole file, so a
DXF of several hundred megabytes reads in seconds.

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

From the R2007 format, `AC1021`, on, a DXF's text is UTF-8. Before it, the text is in the
code page `$DWGCODEPAGE` names, such as `ANSI_1252`, and the reader decodes it in that code
page. `encoding` says which it used. A string given to `readDXF` is text already, so it is read
as it is, whatever its header says, and its `sha256` is that of its UTF-8 bytes. `fileFormat` is
`dxf` for `readDXF` and `dwg` for `readDWG`.

Each string then holds what the leading CAD app holds after reading the same file. A caret and a
space is a caret, and a caret before a letter is a control character, so `^J` is a line feed. Beyond
the carets, that app decodes two escapes: `\U+XXXX`, a character by its code, but for `\U+0000`, and
`\M+NXXXX`, a character of one of the five code pages of East Asia by its two bytes, where the
platform's `TextDecoder` has that code page. It decodes them in passes, left to right, and a pass
does not read again what it made:

- The value of a `TEXT`, an attribute and an attribute definition, with its tag and its prompt,
  goes through two passes: `\U+XXXX` in the first, and `\U+XXXX` and `\M+NXXXX` in the second.
  So `\U+005CU+00B0` is held as `°`, and `\U+005CU+005CU+00B0` as `\U+00B0`.
- The value of an `MTEXT`, a dimension's text, and a multileader's note and its block's labels go
  through one pass of both. An `MTEXT` of more than 1,048,576 characters is counted under
  `malformed` instead, and so is an attribute or attribute definition whose paragraph text passes
  the same cap.
- A name, such as a layer's, and an xref's path go through one pass of `\U+XXXX`.

tsdraft's own DXF escapes what the leading CAD app would decode, so a read of it gives every text as
the drawing has it.

## The read model

The model is format 1, `READ_FORMAT`, and is not settled. Until it is, a release may change its
fields and what a reader of another format gives, below.

A `DrawingRead` is not a `Drawing`, and nothing writes it back to a file. It holds what a file
states and keeps each object's handle, and it keeps going past what it does not understand. A
handle that points to another object finds it whatever case its letters are in and however many
leading zeros it has, so `A`, `0a` and `00A` all name one object. Where two records' handles are
one in this way, the reader goes by the first of them, and counts a later layer, block record,
style, dictionary, dictionary variable, image or PDF definition, field, leader style, table
style, edit record or spatial filter under `malformed`.

- `sha256` and `bytes` of the file, its `version`, and `header`: `$INSUNITS`, `$MEASUREMENT`,
  `$LTSCALE`, `$PSLTSCALE`, `$MSLTSCALE`, `$DIMSCALE`, `$PDMODE`, `$PDSIZE` and the current
  styles. `pointStyleOf` gives the point style the last two plot as.
- The tables: `layers` with their state, `linetypes`, each with the `marks` it draws as a
  `Linetype` holds them, a text's `style` by name and its `height` times its style's fixed height,
  a shape by its `glyph` number and its `file`, `textStyles` and `dimensionStyles`, each
  style with whether it is annotative, and a dimension style with the units it writes lengths
  in, where its text goes, how it writes a fraction, its lineweights and its arrowheads' block. A
  dimension style also has `fitOrder` (`DIMATFIT`), `textJustification` (`DIMJUST`),
  `suppressOutsideLines` (`DIMSOXD`), `rounding` (`DIMRND`), `alternateUnits` (`DIMALT`),
  `tolerances` (`DIMTOL`), `limits` (`DIMLIM`), `tickSize` (`DIMTSZ`), `separateArrows` (`DIMSAH`) with
  `firstArrowheadBlock` and `secondArrowheadBlock` (`DIMBLK1` and `DIMBLK2`), and its dimension
  line's `lineColor` (`DIMCLRD`, an index as group 62 holds one, 0 ByBlock and 256 ByLayer) and
  `lineLinetype` (`DIMLTYPE`), each where the record holds it, and a block or linetype by its name
  where its handle names one. A `lineColor` set to a true color is not settled: `readDXF` reads
  the index group 176 holds, and a reader of another format may leave it out. A file of R12 names the arrowheads' blocks by name, and an empty name
  is closed filled, which is left out. Two entries of one name are both kept, in the order of the file.
- `tableStyles`: each table style the file's dictionary of them, `ACAD_TABLESTYLE`, names, in the
  dictionary's order, by its name there: its `horizontalMargin` and `verticalMargin`, and a cell
  style for its `title`, its `header` and its `data` rows. A cell style has its `textStyle`, its
  `textHeight`, its `alignment`, 1 to 3 along the top from the left, 4 to 6 the middle and 7 to 9
  the bottom, its text's `color`, 0 for ByBlock, its `fill` where its cells are filled, and its
  borders' `lineweight`, -2 for ByBlock. A field a style leaves out is the leading CAD app's own.
- `blocks`: each with its base point, its attribute definitions and its entities, below. What
  else a block draws is counted under `other` by kind, such as `HATCH` or `LWPOLYLINE in 3D`,
  and so is what stands in another plane than the block's. An entity the file marks invisible,
  group 60, draws nothing and is counted under `invisible`: a dynamic block's states each keep
  the entities of every state, with those of the others marked so, and an insert reads as the
  block it names: the definition, for the state the definition shows, or a `*U` block for
  another, which draws the state it shows. An attribute or attribute definition hidden that way
  is `invisible`, as one whose own flag hides it is, and a space counts such a definition under
  `other`. The blocks keep `BLOCK_ITEMS`, 400,000 items in all, counted as below, and count what
  comes past that under `past the limit`.
  The pictures the leading CAD app makes for dimensions and tables, the blocks named `*D` or `*T`
  and a number, are kept by a read with `geometry` alone.
- `xrefs`: each with its name, its path as the file holds it, and whether it is an overlay. A
  DXF's `BLOCK` that states more than one path gives the first, and `paths`, how many it states.
- `images`: each image definition of the file's dictionary of them, with its name, its path as
  the file holds it, the pixels it states, whether it is loaded, and how many images name it. One
  no image uses is kept, as CAD programs keep it through a save and a purge.
- `underlays`: each PDF definition of the file's dictionary of them, with its name, its path as the
  file holds it, its page, and how many underlays name it, one no underlay uses among them.
  `underlayFrame` is `false` where the file says underlays' frames neither show nor plot, and
  `"screen"` where they show and do not plot.
- `layouts`: each with its paper, its plotter, its plot style table, its plot's rotation, its
  viewports and its inserts. A viewport has its rectangle on the paper, the center and height
  of the model space it shows, `ratio`, which is paper units per model unit, its twist, and
  the layers frozen in it alone. The viewport each layout keeps for its whole paper is left
  out. Where layouts name one paper space, the first in the file shows it, and each other shows
  nothing and is counted under `unread.malformed`. An insert has its point, scale, rotation and
  layer, and whether it sets each attribute.
- `fields`: the field codes of `MTEXT` that the file's name, the layout's name and the date
  come from, `\AcVar Filename`, `\AcVar ctab` or a DIESEL expression that reads `CTAB`, and
  `\AcVar Date`, with the `MTEXT`'s point, height and width. `otherFields` counts the other
  codes by kind, and under `field text past the limit` each `MTEXT` whose `fieldText` the read's
  budget for the text of fields left `"not kept"`.
- For model space and each layout, a `census`: entities by layer and kind, how many set their
  own color, linetype or lineweight, and the lineweights they set; each text's kind, layer,
  style, point and height, with the heights an `MTEXT` sets inside its text with `\H`; each
  dimension's layer, style, point and whether it overrides its style; and each insert's block,
  layer, point and scale. Each of the three lists stops at `CENSUS_LIMIT`, 200,000, and
  `capped` says so. The counts are whole.
- With `geometry`, `entities` for model space and each layout: what it draws, in the order of
  the file, and `other` beside it for what it leaves out, counted as a block's is.
- `opensAt`: the tab the file opens on, `layout` or none for the model tab, and the center,
  height and width of the view it shows there: model space's view, or the view of its paper a
  layout keeps.
- `unread`: entities and objects of a kind the reader has no reading of, such as a proxy or an
  object of a vertical product, counted by kind, and records it could not place. With
  `geometry`, model space and each layout also list their unread entities under `unread`, each
  by its handle, kind and layer, so an edit can name one.

A read without `geometry` keeps no text of model space or of a layout and no attribute's value.
The texts of a block's definition are kept, since a title block's labels belong to it.

### Entities

A space and a block hold one type, `ReadEntity`, of the kinds tsdraft's writers write, and the old
leader:

- `line`, `circle` and `arc`, and `polyline` for a lightweight polyline, a 2D one or a level 3D
  one, open or closed, with `bulges`, one for each side, when a side is an arc, and `width`, one width for
  every side, or `widths`, each side's width at its start and its end, when a side is wide, as
  a `Polyline` holds them, and `linetypeGeneration` when its pattern runs on past its vertices.
  A 2D polyline's vertex with no width of its own has the polyline's, and `heavy` says the
  file holds it as a heavy polyline with its vertices. A level 3D polyline reads as its footprint
  in the same way, with no widths or bulges; one whose vertices move up or down is counted under
  `other` as `POLYLINE in 3D`.
- `ray`: a ray, from its point `at` on through its `direction`, or with `both` a construction
  line, an `XLINE`, through it both ways. Its picture draws nothing for it, as the leading CAD app
  leaves one out of the extents, and counts it in the notes.
- `mline`: a multiline, as its `elements`, each the line through its vertices at that element's
  offset, which the file stores beside each vertex; its picture draws each as a polyline.
- `text`: a text of one line, with its `value`.
- `insert`: its block, by name and by the handle of its record in `blockHandle`, its point,
  scale and rotation, `tags`, and with `geometry` its `attributes`: each a text with its `tag`
  and its `value` where the file places it, and `invisible` for one that does not show. An
  attribute of paragraph text has its `paragraph` too, below, and its `value` is the paragraph's.
  An insert with columns and rows, a `MINSERT`, has `array`: its `columns` and `rows` and how far
  apart they are along the insert's own axes, and its picture draws each copy, up to 4,096.
- `mtext`: a paragraph text with its point, height, width, attachment, rotation, from its
  direction or else from group 50 in degrees, style,
  value, its formatting codes kept, `lineSpacing`, its line spacing factor, 1 where the file
  states none, `lineSpacingStyle`, `"at-least"` or `"exactly"`, and its `columns`, as a
  paragraph's, with `width` then each column's. Heights one by one are those of the columns the
  text reaches. `layoutMtext` and
  `measureMtext` lay it out as tsdraft lays out a paragraph: [Paragraphs](paragraphs.md#reading).
- `dimension`: a linear or aligned dimension, with its two points, the point where its dimension
  line meets its second extension line, its direction and the stored text point, `textAt`.
  With `placed: true` the drafter set the point. A leader can put the middle of the text
  beyond that point. The read also gives what the dimension measures,
  its text and the words below its line, which the file holds after `\X`, its style and the
  block of its picture. A `\X` after a backslash that escapes it is part of the text, and a text
  of `<>` alone is the measurement, which the read leaves out.
- Each kind of dimension, and an old `leader`, has `overrides` where it sets fields of its
  dimension style for itself: the pairs its extended data of `ACAD` holds after `DSTYLE`, each a
  group code and its value, read as the style's field of that code (`DIMENSION_STYLE_CODES`) and
  typed as the style's. A field it does not set is the style's. A block, text style or linetype is
  read by the name of the record its handle names, and left out where it names none; an
  arrowhead's block by the null handle is `""`, closed filled, in place of the style's block. A
  code no field of the style names, and a code for a field an earlier code set or tried to set,
  such as 342 after 5, are not kept. The list ends at its closing brace, even where a code before
  it has no value, and at a value of another type than its field's, after which each pair may be
  shifted by a stray group. The names its handles give are charged to the read's limits after the
  whole file is read, so an entity whose names do not fit is left out then, and counted as past
  the limit.
- `radial-dimension`: a radius, a diameter or a jogged radius dimension, its `type`, with its
  center, the point of the circle or arc its line meets, a jogged one's start and jog, the
  middle of its text, `placed` where the file holds the text where it was placed, what it
  measures, its text, its style and the block of its picture. A file holds a diameter's far
  point, and the center is halfway to the point.
- `arc-length-dimension`: an arc length dimension, with the `center`, `radius`, `startAngle` and
  `endAngle` of the arc it measures, a point its own arc passes through, `at`, the middle of its
  text, `placed`, `partial` where it measures part of the arc, what it measures, its text, its style
  and the block of its picture.
- `ordinate-dimension`: an ordinate dimension, with its `axis`, `"x"` or `"y"`, the `origin` it
  measures from, its `feature`, its `leaderEnd`, the middle of its text, `textAt`, `placed`, what it
  measures, its text, its style and the block of its picture. One drawn in a turned coordinate
  system is counted under `other`.
- `angular-dimension`: an angular dimension, its `type`, `"three-point"` with its `vertex` and
  a point of each line, `from` and `to`, or `"two-line"` with its `first` and `second` lines, each
  two points; a point its arc passes through, `at`, the middle of its text, `placed`, the angle it
  measures in degrees, its text, its style and the block of its picture.
- `multileader`: a note or a block, with its `style`, `textHeight` and `arrowSize`. `roots` holds
  each root in the file's order, one with no shafts among them: the point `at` where its shafts
  meet, its landing's `direction` and length, and its `shafts`, each from its tip. `shafts`, `at`,
  `direction` and `landing` repeat the first root's, and one with no root has no shafts, its
  note's point and no landing. `landingGap`, when present, gives the gap around a framed note
  in drawing units. `shaft` says how its shafts are drawn: `straight`, `curved` through
  their points, or `none`. Its note is `text`, with `\P` between lines, held at `textAt` by the
  point `textAttachment` names, as an `MTEXT`'s attachment, wrapping at `width`, or 0 where it
  does not, in `textStyle`. `attachments` says where a landing meets each side of the note,
  `vertical` that its landings meet the note's top or bottom, `frame` that a frame goes around the
  note, and `mask` that a mask is behind it: the drawing's background, or the color index `color`,
  over the note's box grown by `offsetFactor` times its height less one. `boxHeight` is the height
  of the note's box as the file stores it, when above 0: the leading CAD app sizes the mask by it,
  and a box stored taller than the note hides what lies below. A block as its content
  has `text` `""`, `textAt` at the block, and `block`: its `name`, `at`, `scale`, `rotation` in
  degrees, and `attributes`, the value each of its labels gives, by the tag of the attribute
  definition it fills. A label whose definition the read does not hold is left out, and at most
  1,000 are read. One whose note or block leaves the plane is counted under `other`. A file may
  spell it `MLEADER`. Its content's `overallScale`, 1 where the file states none, and its note's
  `textDirection`, `lineSpacing` and `lineSpacingStyle`, as an `MTEXT`'s, and `textColor`; a
  block's `color` or `trueColor`. A color is read from the 32 bits the file holds by their top
  byte, as `readColor` gives it: ByLayer holds neither field, ByBlock `color: 0`, and any top byte
  but these four leaves the color out. Each root has `shaftColors`, a color for each shaft where its
  line holds one of its own and `null` where it holds none, `hasDirection` where it states its
  landing's direction, `vertical` where its landing meets the note at its top or bottom, and
  `directionZ`, its direction's z, where not 0. `stated` holds what the multileader states after
  its content, each where the file holds it, whether or not it applies over its style's: `shaft`,
  `dogleg`, `shaftColor`, `shaftLinetype` by name, `shaftLineweight`, `textColor` and
  `blockColor`. A leader style in `leaderStyles` has its `shaft` and `dogleg` where it holds them.
- `leader`: the old leader, with its dimension `style`, its `points` from its tip as the file
  holds them, `shaft`, `straight` or `curved`, whether it draws an `arrowhead`, and `note`, the
  handle of the entity that is its note, where it has one. The leading CAD app leaves group 71 out
  where it draws an arrowhead, and group 73 where it has no note. Where the file holds them, its
  `annotationType`, group 73: 0 a paragraph, 1 a tolerance, 2 an insert, 3 none; `hook`, group
  75, a hook line toward its note; `hookWithHorizontal`, group 74, whether that hook runs along
  `horizontal` or against it; and `horizontal`, groups 211 and 221, the direction its note runs,
  1 for a 211 and 0 for a 221 the file leaves out of the pair. One in another plane is counted
  under `other`.
- `solid`: three or four corners, filled, as a dimension draws an arrowhead, and `trace` for an
  old thick line, a `TRACE`, which CAD programs hold and draw the same way.
- `ole-frame`: an OLE frame, an object of another program such as a spreadsheet, kept whole in
  the file and shown in an upright rectangle: its `corners`, upper left and lower right. A DXF
  holds them in groups 10 and 11 and again in the frame's data, by which CAD programs place it,
  and the readers read them from the data alone. A frame whose data does not start with its mark,
  0x5580, and four corners whose coordinates are within 1e15, or whose stated length is not exactly
  the bytes it holds, is listed under `unread`, as is a DXF frame whose data is not all
  hexadecimal digits.

  With `{ geometry: true, oleObjects: true }`, the frame's `object` identifies its contents
  when the data supplies a class. Its `kind` is `workbook`, `picture` or `other`, its
  `classId` is the class of the creating application, and `linked` says whether it points
  elsewhere. For a link to a file, `source` gives the stored path when understood. It may
  name a file on a different machine. The reader never opens it. A path alone does not
  identify a workbook. An unreadable object leaves the frame without `object`.

  `sheetShows`, `spaceShows` and `nearPoint` keep this information on the entity that
  represents the frame. Its box gives the frame's place. The command's
  [`shows`](command.md) asks for the information automatically.

  With `{ geometry: true, olePictures: true }`, a supported static picture also has
  `bitmap: { width, height, rgb }`. The width and height count pixels. Decode `rgb` from base 64
  to get rows of red, green and blue bytes from the top left, with no padding. The command
  requests these pictures for rendering. You can ask for both options together. An ordinary
  geometry read keeps just the placement.

  The readers take a static DIB's `CONTENTS` stream of at least 4 KiB in a compound file. They
  draw uncompressed 24- and 32-bit bitmaps with a 40-byte header, including 32-bit bitmaps with
  standard red, green and blue masks. They never start another program or follow a link.
  File links can point to a file or a range within it. The reader takes a Unicode or
  ASCII path from the absolute file reference. It omits the path for other reference
  types, unknown byte encodings and damaged references. The link stream is limited to
  1 MiB. One read considers at most 96 MiB of frame objects and keeps at most 16,777,216 pixels.
  One picture shares that pixel limit across the drawing and its xrefs.

- `image`: a raster image, with its definition's `path` and the handle of the `definition`, the
  `pixels` it states, its lower-left corner `at`, and `u` and `v`, the vectors of one of its pixels
  along its bottom and up its side, which a mirrored or slanted image has too. `clip` is its clip
  boundary, unless the file holds the whole image's with its clip off and not inverted, in the
  world's coordinates: two opposite corners of a rectangle along its sides, as the file holds them,
  or a polygon without its first point again. `invertClip`, `transparent`, `hidden` for one the
  file says not to show and `unclipped` for one it says not to clip say so, and `brightness`,
  `contrast` and `fade` are left out at 50, 50 and 0. An image out of the plane is counted under
  `other`.
- `underlay`: a page of a PDF, with its definition's `path` and `page` and the handle of the
  `definition`, its lower-left corner `at`, its `scale` across and up, which takes an inch of the
  page to drawing units, and its `rotation` from 0 up to 360. `clip` is its clip boundary where the
  file holds one, in the world's coordinates: a rectangle's top-left and bottom-right corners along
  the page, as CAD programs save them, or a polygon. `invertClip`, `monochrome`, `hidden` for one
  the file says not to show and `unclipped` for one whose clip it says not to use say so, and
  `fade` and `contrast` are left out at 0 and 100. A file without them means 25 and 75. It holds
  no page size, which only the PDF gives. An underlay out of the plane is counted under `other`.
- `hatch`: its `pattern`, such as `SOLID` or `ANSI31`, whether it is `solid`, its island `style`,
  `normal`, `outer` or `ignore`, `associative` where the file ties it to what it bounds, and its
  `loops`, each its `points`, its `bulges` where a side is an arc, and its `flags` as the file
  holds them: 1 external, 2 a polyline, 4 derived, 8 a text's box, 16 outermost, and an
  associative hatch's loop its `boundaries`, the handles of the entities it is made from. A loop of lines
  and arcs is read as points and bulges, a whole circle as two half circles. CAD programs fill a
  hatch of style `normal` by the parity of all its loops, one of style `outer` by the parity of
  those marked external or outermost, and one of style `ignore` by the external ones. An ellipse
  or spline edge also reads as straight sides in `points`. A non-polyline loop holds `edges`
  separately, in file order and direction, as lines, ellipses (including circular arcs) and
  splines in world coordinates. A whole circular or elliptical edge keeps its start parameter
  and an end a turn past it. These edges count against the block and geometry budgets in addition
  to the points and bulges. A hatch out of the plane is counted under `other`. One that
  is not solid holds its `patternType`, 0 for user-defined lines, named `_U`, 1 for a pattern CAD
  programs ship and 2 for one of a file, its `patternAngle`, its `patternScale`, which is the
  spacing of user-defined lines, `crossed` for user-defined lines crossed by as many more, and
  `patternLines`, each `{ angle, base, offset, dashes? }` as the file holds it: placed in the
  drawing, with the pattern's angle added, the base point scaled, turned and moved to the origin,
  and the offset and dashes scaled, the offset turned to the line. [Patterns](fills.md#patterns)
  says how a firm's patterns are read back this way. A hatch with a gradient holds `gradient`, left
  out where group 450 is 0: its `name` as the file holds it, such as `LINEAR`, a name tsdraft does
  not know included, its `angle` in degrees, `centered` where group 461 is 0, the first two
  `colors`, each group 421 as `0xRRGGBB`, and, where it has one color, its `tint` as single
  precision holds it. To build a `Hatch.gradient` from one, find the name whose `GRADIENT_NAMES`
  entry is the file's `name`, and take each color apart as `[c >> 16, (c >> 8) & 255, c & 255]`; a
  name with no entry is one tsdraft does not write. A hatch seen from below reads its gradient's
  angle as 180 less the file's, as a pattern line's is; where that gradient is not centered, the
  angle and `centered: false` do not give its mirror image, because its shift does not mirror with
  the angle.
- `wipeout`: its `points` in the world's coordinates, without the first again at the end.
- `point`: its `at`, and its `rotation`, the turn of its figure counterclockwise from 0 up to 360,
  which the file holds the other way round in group 50, in the point's own coordinates: one seen
  from below holds it as it is.
- `ellipse`: its `center` and `majorAxis`, which the file holds in the world's coordinates, its
  `ratio`, and for an arc its `startParameter` and `endParameter` in degrees, as `Ellipse` holds
  them. One the file holds seen from below runs its parameters the other way round, and is read as
  the ellipse it draws seen from above: its arc from s to e is the arc from 360 less e to 360 less
  s. One whose ratio is outside 0 to 1, or whose axis has no length, is counted under
  `unread.malformed`, and one out of the plane under `other`.
- `spline`: its `degree`, `knots`, `controlPoints` and, for a rational one, `weights`, as the file
  holds them; `closed` and `periodic` from its flags; and where the file holds them its
  `fitPoints`, `startTangent`, `endTangent`, `fitTolerance` and the `knotSpacing` its flags give.
  One closed by its first fit point again at its end is `closed`, with that point once in
  `fitPoints`. One whose counts disagree with its groups, whose degree is not a whole number from
  1 to 11, or whose knots do not fit its control points is counted under `unread.malformed`, and
  one with a point off the plane under `other`.
- `table`: its `style`, where the dictionary of table styles names it, its upper left corner
  `at`, the `direction` its rows run, one unit long, the height of each of its `rows` from the top
  and the width of each of its `columns` from the left, and whether its first row is a `title`
  and its next a `header`, as its style and its own groups say. `cells` holds each cell that
  starts a span or stands alone, in reading order: its `row` and `column` from 0 at the top left,
  its `rowSpan` and `columnSpan`, its `text` with a paragraph's codes or its `block` by name, with
  `blockScale` where the block is not scaled to fit the cell, and what it changes of its row's
  cell style where its flags say so: `alignment`, `textHeight`, its text's `color` and its
  `fill`. `block` and `blockHandle` name the block of its picture, which CAD programs show and
  plot, and which a read with `geometry` keeps among `blocks`. A table is read from its own
  groups, which every file holds; the objects of its dictionary, which hold the same content
  again, are not read. A table of more than 1,000 columns or 100,000 cells, the core's
  limits, or of more rows or items than the read may still keep, is counted under `other`, and
  one whose rows, columns or cells are not as many as it says under `unread.malformed`. Its items
  are counted as its groups are read: one, one for each row, column and cell, merged cells
  included, and one for each 32 characters of its cells' text together, as the read holds it,
  its escapes worked out however its groups split them. So a table whose cost,
  which leaves merged cells out, fits the room left can still be counted past the limit. One out
  of the plane is counted under `other`.
- An `mtext` whose text is made of fields holds `fieldText`: its `template`, the text with
  `%<\_FldIdx n>%` where the n-th field shows, and its `parts`, each field's `code`, the `value` it
  showed when the file was saved and its `evaluation` options, a DXF's FIELD group 91. The template
  with each saved value in its place is the text's `value`, which keeps meaning what the file
  holds: a read is never evaluated. A text of 1 to 64 fields, none with fields of its own, each
  string at most 4,096 characters, is kept so. One that may show fields the read did not keep is
  `"not kept"`, and draws its `value`. A read holds at most 4,000,000 characters of fields' saved
  values, and of the texts it gives them to; a field's code is held for the census, apart from
  that, up to 4,096 characters, past which it counts as `other`. `readDXF` gives `fieldText` unless
  `ReadOptions.fieldText` is `false`; a reader of another format gives it only when the option is
  `true`, so a core that does not know the field is given none. An edit that gives the text a new
  value drops `fieldText`, a move keeps it, and an edit refuses to copy a text that has it.
- An `mtext` with a background holds `mask`: its `offsetFactor`, and its `color` or `trueColor`
  where it is not in the drawing's background.
- `3dsolid`, `region` and `body`, which CAD programs keep as modeler data: their `edges`, in the
  order the data holds them, in the world's coordinates and in 3D, each a `line` from one point to
  another, an `ellipse` with its `center`, `normal`, `majorAxis`, `ratio` and, for an arc of one,
  its `startParameter` and `endParameter` in degrees, or a `spline` cut to the edge, with its
  `degree`, `knots`, `controlPoints` and `weights`. An edge on no curve, such as a cone's apex,
  and a seam, where a face meets itself, are left out, as CAD programs show neither. A solid with
  no body has no edges. `edgesUnread` counts the edges on a curve the reader does not follow, and
  `dataUnread` says the reader does not read the data at all, which a file of 2013 or later keeps
  apart from the entity. Modeler text of more than 1,048,576 characters is counted under
  `malformed` instead. `satEdges` and `sabEdges` read the data's text and binary forms, and
  `decipherSat` the cipher a file before 2013 keeps the text in.
  `edgesInPlan` turns one into the lines, circles, arcs, ellipses and splines it shows from above,
  with its pen, for a drawing that `toSVG` and `toPDF` draw: a circle seen at an angle is an
  ellipse, one seen edge on a line, and an edge that shows as one point, such as a vertical line,
  is left out. CAD programs also draw lines along a solid's curved faces, which tsdraft does not
  draw yet. Adding the result to a drawing you write gives plain linework: neither writer writes
  a solid.

`header.wipeoutFrame` is the file's dictionary variable `WIPEOUTFRAME`, which CAD programs read of
whether wipeouts' frames show: 0 neither shown nor plotted, 1 both, 2 shown and not plotted. A
file without it shows and plots them.

With `geometry`, a space, a layout or a block whose file holds a sort table has `drawOrder`: the
handles of its entities in the order CAD programs draw them, by each one's sort handle, or its own
handle where the table gives none. Without a sort table they draw in the order of the file, the
order of `entities`.

Each keeps the pen it sets for itself, each part left out when it is ByLayer: `color`, an index
with 0 for ByBlock, and with a true color the index CAD programs match it to; `trueColor` as
`0xRRGGBB`; `colorBook`, the `book` and the `name` of a color of a color book, whose true color
`trueColor` holds; `alpha`, how opaque it is from 0 to 255 with 255 opaque, or `"ByBlock"`, whose
percent of transparency is `Math.round(100 - alpha / 2.55)`; `linetype`, `lineweight` in hundredths
of a millimeter with -2 for ByBlock and -3 for the default, and `linetypeScale`. A file may hold an
alpha no percent gives, which is read as it is, and below 25 gives a percent over 90.

A text, an attribute and an attribute definition say where they are and how they are justified:
`align` and `valign` as a `Text` has them, or `aligned`, `fit` or `middle`; `alignAt`, the point
a justified text is justified to; and `at`, where the text starts to draw, the left end of its
baseline. `stored` is the first point as the file stores it, and `startFrom` says where `at` came
from:

- `file`: the point the file stores. A DXF that the leading CAD app writes stores where a justified
  text starts apart from its alignment point.
- `widths`: worked out from `alignAt`, for a justified text whose file stores
  its alignment point as its start too, as tsdraft's DXF does. That is done where the layout is
  exact: the style's font is one of `FONTS`, every character is in its widths, the text holds no
  `%%`, and a centered or right-justified text neither starts nor ends with a space. A text
  justified `middle` also needs the ink heights described below.
- `alignment`: `alignAt` itself, for such a text whose layout is not exact. Its start is not
  known. With a [supplied TrueType file](text.md#using-a-truetype-file) the picture can
  calculate the start of a single line without changing the points in the read.

Middle (`align: "middle"`) centers the ink of the actual letters on the point. Middle Center
(`align: "center", valign: "middle"`) puts the baseline half a capital height below the point.
For example, changing `Dog` to `go` in Arial raises the baseline of a Middle text. For a
TrueType text with `∅`, a substitute glyph can change its size. Some SHX strokes can move
the following letters. In these cases the start stays unresolved unless the file supplies it.

`backward` and `upsideDown` say a text is drawn mirrored along its baseline or across it. A text
seen from below reads backward.

An attribute and an attribute definition of paragraph text, which the leading CAD app holds as a
text of one line with no value and a paragraph text after it, have `paragraph`, the paragraph
that app draws in the text's place, as an `mtext` holds one: its `at`, in the world's coordinates,
`height`, `width`, `attachment`, `rotation`, the direction of its lines, `style`, `lineSpacing`
and `lineSpacingStyle`, and `mirrored` for one seen from below, as an insert that mirrors its
block holds it, whose lines run along `rotation` with their tops to its right. The value of the
attribute, and the `default` of the definition, are the paragraph's, with its codes. Its text
keeps its place, justified by the attachment. One whose paragraph lies in another plane is
counted under `other`.

### What a read keeps

What the spaces draw counts against one budget, `GEOMETRY_ITEMS`, 400,000 items, and the blocks
against `BLOCK_ITEMS`. An entity is one item, and each of its points, each bulge and pair of
widths of a polyline's sides, each attribute and tag, and each 32 characters of its names and its
text one more. What comes past a budget is counted under `past the limit` in its space's or
block's `other`. The names a file gives by handle are charged once the whole file is read, in
this order: a table's style, then a multileader's style, note style, block, shaft linetype and
labels, then the names an entity's overrides give. A file of more than `CENSUS_LIMIT` layers, linetypes, text styles, dimension
styles, block records, blocks, xrefs, spaces or layouts is a `ReadError`. A read of a DXF of more
than 500 MB that reaches `GEOMETRY_ITEMS` and every census list answers in about 110 MB of JSON,
within the 128 MB the command takes. The reader tells a repeated dictionary from a new one for
twice `CENSUS_LIMIT` dictionaries. Past that bound it reads no further dictionary, so a repeated
one is never read again, and counts it under `objects` as `DICTIONARY past the limit`.

Points and angles are in the world's coordinates: an entity drawn seen from below, as a
mirrored block's arcs and inserts are, is turned into them. An entity in another plane is counted
under `other` by kind, and one with a number that is not finite under `unread.malformed`. A file
older than the R2000 format (AC1015) has one paper space and no layouts, and its paper space reads as
the layout `Layout1`, as the leading CAD app opens it. Every object keyed by names from the file,
such as a census's `layers`, has no prototype, so a layer named `constructor` is a key like any
other.

### Reading what a layout shows

A detail file can hold far more than `GEOMETRY_ITEMS` in model space, where each sheet shows one
detail. `only` reads it as the sheets show it:

```ts
const read = await readDXF(file, { geometry: true, only: { layouts: ["S-7"] } });
read.model.other["outside what was read"]; // what model space holds that S-7 does not show
```

`only.layouts` names layouts of the file, compared as the leading CAD app compares a layout's name,
without regard to case. Each keeps its paper
whole, and model space keeps each entity whose box meets the window of one of its viewports: the
viewport's rectangle taken to model space at its ratio about its view's center and turned by its
twist, which `viewportWindow` gives. `only.areas` gives parts of model space as two corners each,
such as what a sheet of another file shows of this one through an xref, and model space keeps what
they meet as well. A layout's own view of its paper is no window. The boxes are never smaller than
what the entity draws, with a text's slant and width from its style and an arrowhead's size, and
each window is widened by a fiftieth of its size, so a read by layout
keeps all a layout shows, and some it does not: a viewport's clip and its frozen layers are not
applied, and a viewport that is off counts. An entity whose box the read cannot tell, such as an
insert of an xref, is kept.

A layout `only` does not name keeps its census, its viewports and its inserts, and no
`entities`. Model space counts what it left out under `outside what was read`, the constant
`OUTSIDE_THE_READ`, and `read.only` gives the layouts as the file spells them and each area with
its lower corner first. The census and the blocks stay whole. A DXF lists its layouts after its
entities, so a read with `only` reads the file twice: a stream once as it arrives, holding a copy
of its bytes for the second pass. A name the file has no layout of, `Model`, an `only` that names nothing, an area that is not
two finite corners, or more than `MOST_WINDOWS`, 1,024, windows and areas in all is a `ReadError`.
Without `geometry`, `only` changes nothing.

### Blocks read apart

The blocks of a file spend one running total of `BLOCK_ITEMS` in file order, so in a large detail
file a block late in the file, such as a dimension's picture, may be past the limit. `blocks` names
blocks by handle, as `ReadBlock.handle` gives it, that are kept in a room of their own, a second
`BLOCK_ITEMS` the blocks named share:

```ts
const read = await readDXF(file, { geometry: true, blocks: ["11A033C", "11A0346"] });
read.blocksAsked; // ["11A033C", "11A0346"]
```

A block named still spends the running total as it would without the option, so every other block
is kept as it would be. A handle that names no block is passed over. It works with or without
`geometry` and `only`, and the read gives the handles in capitals as `blocksAsked`. A value that is
not a list of at most `MOST_OWN_BLOCKS`, 6,000, handles is a `ReadError`. The checks of an edit
read a copy with the blocks the edit adds named, and the changed sheets read a file again with the
blocks its kept entities draw that came past the limit.

`readDXF` throws a `ReadError` for a file it cannot read at all: a binary DXF, a group code
that is not an integer, or a file that ends between a code and its value. A record whose kind,
layer, block name or tag is longer than the 2,049 characters a DXF value holds is counted under
`unread.malformed`.

## The picture of a read file

`toSVG(read, options)` draws a `DrawingRead` read with `geometry` as the leading CAD app shows the
file: model space, or with `layout` the sheet as it plots, with its viewports, their scale, twist
and frozen layers, at the layout's plot style table where tsdraft has it, and at `acad.ctb`, each
pen in its own color, where the layout names none or one tsdraft does not have. It takes the options a drawing's picture takes, and two more: `xrefs`, the
read each xref stands for, by its name in any case, drawn with the states of its layers the host
holds as `XREF|LAYER`; and `pageSizes`, the size in inches of each page the underlays show, by
path and page, as `pdfPageSize` reads it. A read given for an xref that is not a `DrawingRead`,
as `checkDrawingRead` says, draws nothing and is counted in the notes.

`file`, the name of the file the read is of without folders, such as `A-101.dwg`, is what the
fields of a title block show on a sheet. A layout drawn works out the fields of each `MTEXT`'s
`fieldText` in the xrefs it draws, at any depth, on its paper and in model space seen through a
viewport, as CAD programs plot them: `\AcVar Filename \f "%fn2"` shows `file` without its part
from the last dot, `%tc1%fn2` the same with its ASCII letters in capitals, and `\AcVar ctab`,
`\AcDiesel $(getvar,ctab)` and `\AcDiesel $(substr,$(getvar,ctab),1)` the layout's name as the
read spells it, each of evaluation options 63. `\AcVar Date` of options 32 plots its saved value.
Every other field draws its saved value, and so does every field in a picture of model space, a
field of the read's own rather than an xref's, a file's name under `%tc1` with a letter outside
ASCII, and the file's name where `file` is not given or is longer than 255 characters or holds
`/`, `\` or a control character. A field is worked out only where it stands in the text's literal
text, outside any code, and its value goes in as literal text. `notes.approximate` counts each text
drawn as saved for a reason that holds on every layout under `a field drawn as saved`, and each
past the 4,000,000 characters of work one picture does on fields, which every picture of the read
draws alike, under `a field drawn as saved past the picture's limit`.

Each kind the readers keep is drawn by the code that draws a drawing's:

- A dimension and a table are drawn from the block of their picture, which is what the leading CAD
  app shows and plots. One with no such block draws nothing.
- A multileader is drawn from its own points, its landing and sizes, with the arrowheads of
  `leaderPicture`. With no root, the picture places the note and its frame, or the block
  with its attribute values, at the point and angle in the file. If the reader gave no
  `landingGap`, the frame follows the note's box and the picture reports an approximation.
  An old leader uses its points and its dimension style's arrow size. The leading CAD app suppresses an old
  leader's arrowhead when the first segment is shorter than twice that size.
- A text starts where that app starts it, `at`. A text justified to `fit` or `aligned` is fitted
  between its two points. A text in a font tsdraft does not have is measured and drawn in the
  nearest font of `FONTS`, as `nearestFont` picks it, and so is the part of paragraph text that a
  `\f` code sets in one. The part a `\F` code sets in an SHX font tsdraft does not have is drawn
  in an SHX font: the one around it when that is an SHX font, else `simplex.shx`. That font only
  stands in for the drawing and the measure; an edit may keep such a code only as a text of the
  file writes it, never because a text style names the font, as
  [Editing a firm's drawing](editing.md) says. A bare line feed paragraph text holds as itself,
  as a file may in place of `\P`, ends its line as `\P` does, and so does one in the paragraph text
  of a dimension's or a table's picture block, which is what draws their text. It draws nothing in
  a stack's parts. The other control characters from U+0000
  to U+001F but a tab, and U+007F, draw nothing in paragraph text and take no room, so a carriage
  return before a line feed leaves one line's end. A single-line text keeps them in the place the file gives them.
- An insert draws its block and each attribute that shows, where the file places it. A constant
  attribute draws in every insert of its block.
- A solid draws as a filled outline, a hatch with the lines of its pattern as the file holds
  them, and a 3D solid, region or body as `edgesInPlan` gives its edges. An OLE frame draws its
  static bitmap when available. Workbooks and unsupported, damaged or oversized pictures draw
  as outlines, which `notes` counts as approximations.
- An entity's own linetype scale, a layer's true color and a paper tsdraft does not list are
  drawn as the file holds them.

`readPicture(read, options)` draws the same picture and gives, beside `svg`:

- `notes`: each text style whose font tsdraft does not have, with the font drawn in its place;
  what draws nothing, counted by kind, which holds what the read counts under a space's or a
  block's `other` and under `unread.entities`; and what draws only nearly, counted by what, such
  as a mirrored text or an image a file slants.
- `pieces` and `defs`: the picture in pieces, which `joinPicture(pieces, defs)` joins into `svg`.
  Each space it draws, a layout's paper and model space through each of its viewports or alone,
  is a `PictureRun` of fragments, one for each entity at the top of the space that shows, in the
  order the leading CAD app draws them: the `drawOrder` the file holds, then the rest in the
  file's order. A fragment has its entity's `index` among the space's `entities`, its `handle`,
  its `svg` and the ids of the definitions it uses, such as an image's picture or a gradient.
  Each id a fragment makes starts from its viewport and its entity's handle, and an image's
  comes from its file, so a fragment kept from one picture joins with fragments of another.
  When fragments are joined again after an edit, a handle in any spelling names the same fragment.

`pictureDrawing(read, options)` takes `file` and `layout`, the layout's name as the read spells
it, and works out the fields as `readPicture` does; without `layout`, every field draws as saved.
It gives the `Drawing` the picture draws, where each of its entities came
from, the handle of each and the notes. It holds what a `Drawing` cannot, such as a paper tsdraft
does not list, where `toSVG` alone reads it, and it is for pictures and for the checks of text:
`toDXF` of it is not the file.

## What a sheet shows

Three questions are answered from a read with `geometry`, so code can find what to change in a
firm's sheet without a CAD program:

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

`sheetShows(read, layout, { xrefs })` gives the entities of the layout's paper, then for each
viewport that is on the entities of model space it shows. Inserts are followed through their
blocks, and through each xref whose read `xrefs` gives by the xref's name, or as
`{ read, xrefs }` with the reads of its own attachments. What lies on a layer that is off, frozen,
frozen in that viewport or set not to plot is left out, and an xref's layer is in the state the
host holds for it as `XREF|LAYER`, as CAD programs show it. So is what lies outside the
viewport's rectangle, or outside the outline that clips it, `clipBy`, and what lies outside an
insert's clip, `clip`. Each entity comes with its handle in the file that holds it, the handles of
the inserts it was reached through, the xrefs, its kind, its layer as the sheet names it, its
color after ByLayer and ByBlock, the viewport, its box on the paper, and for a text its value.
`spaceShows(read, { layout?, xrefs })` gives what model space or a layout's paper draws, each box
in the space's own coordinates.

`nearPoint(read, at, { sheet | layout, within, xrefs })` gives the entities whose box comes
within `within` of a point, nearest first, and of two at one distance the smaller box first. What
the sheet or space shows is worked out and filed in a grid once for each read, so each question
after the first costs about what it finds.

`xrefAreas(read, layout, xref)` gives the boxes a read of the xref needs for that layout,
in the xref's own coordinates. It takes each viewport back through each top-level model
insert of the xref, including any array, and cuts the box to a non-inverted insert clip.
An off viewport counts too, since an edit may turn it on. To follow an attachment inside
that xref, pass the boxes in place of a layout name. The host sheet decides which parts of
the nested model to read, even when the parent file has no layouts.

```ts
const plans = xrefAreas(host, "Sheet 1", "PLANS");
const details = xrefAreas(plansRead, plans, "DETAILS");
```

These boxes cover model inserts only. Read the whole reference if a block or the paper
also inserts it. Past 1,024 boxes the function gives one enclosing box.

Each walk stops at `QUESTION_LIMITS`, 100,000 entities and 4,000,000 steps through inserts, and
then says `capped`. A box is the box the core's extents give, from `measureText` for a text, so
it is the box the picture draws.

## Readers of other formats

An installed package can supply a reader for another format or override the built-in DWG
reader. It names the module in its `package.json`.

```json
{ "tsdraft": { "readers": { ".dwg": "./dist/read.js" } } }
```

The module exports `readDrawingFile(chunks, name, options)`, of the type `ReadDrawingFile`. It
takes the file's bytes as an `AsyncIterable<Uint8Array>`, its name without folders and the
`ReadOptions` `readDXF` takes, and gives a promise of a `DrawingRead` with the same fields
`readDXF` fills. A reader of another format reads `only` as `readDXF` does with `partFilter`,
which takes a read of the file without geometry, the `only` it was given and, as a third
argument, the `MTEXT`s whose fields a picture may work out, by handle in capitals, each with how
many: such a text is kept where a name of 255 characters in each of those fields would reach the
area. It says which layouts to keep and which entities of model space. `checkDrawingRead(value)` lists what is wrong with an answer as plain data, with
the path of each field, and is empty for a sound one. A reader gives the `format` it was built
for. The command still takes format 0, which a reader built for an older tsdraft gives, and
renames a mark's `shape` to `glyph` and a text style's `shapes` to `glyphFile` before it checks
the answer; it skips an answer in any other format. The library imports no external reader. The
`tsdraft` command finds readers and runs each read within limits, as
[the command's page](command.md#reading-drawing-files) says.
