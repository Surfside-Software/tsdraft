# Editing a firm's drawing

An edit changes a drawing file a firm already has, and keeps the rest of it as the file holds it.
It names the file by its path and by the SHA-256 of the bytes it was planned on, so it is never
made on other bytes, and it is written to an edited copy, never over the firm's file.

This version erases, moves, copies, mirrors, changes, stretches, sets a polyline's vertices, adds,
and adds a row to a schedule: `e.erase(...handles)`, `e.move(handles, transform)`,
`e.copy(handles, transform)`, `e.mirror(handles, line)`,
`e.change(handle, changes)`,
`e.layer(name, changes)`, `e.viewport(handle, changes)`, `e.stretch(handles, { window, by })`,
`e.vertices(handle, { points, bulges })`, `e.model(draw)`, `e.layout(name, draw)`,
`e.row(schedule, row)`, a new path for an xref, `e.xref(name, { path })`, and a revision's clouds,
delta and row: `e.revision(record)`, `e.cloud(around, options)` and `e.delta(at, options)`. Later
versions build on this footing.

## The edit file

An edit file is a TypeScript module whose default export is `editDrawing`'s:

```ts
// rev-1.edit.ts
import { editDrawing } from "tsdraft";

export default editDrawing({
  file: "../1_Model/FLOOR PLAN.dxf",
  sha256: "9c1f…", // the file's, as `DrawingRead.sha256` gives it
  name: "rev-1",
});
```

- `file` is the path from the edit file.
- `sha256` is the hash of the bytes the edit was planned on.
- `name` holds 1 to 64 letters, digits, `-` and `_`.
- `sheets` names the sheets that show a model file through an xref, by their paths from the edit
  file. `units` gives the units of a file whose `$INSUNITS` is 0, and `standard` the standard that
  judges what an edit adds.
- `ratio` is the scale model space plots at, as `fromPaper` takes it, from 0.01 to 1,000,000: 240
  for a sheet at 1" = 20'. With it, the render holds the text and leaders the edit adds or moves 1/32 in on paper
  clear of the file's and its own, as [Text](text.md#clear-on-paper-under-a-plot-scale) says.

A second argument, `(e, read) => { ... }`, states the edit. `read` is the file's read with
geometry, read only when the function first uses it. A function that names a third parameter,
`(e, read, xrefs) => { ... }`, is also given the reads of the file's xrefs the render draws, which
`drawCallouts` takes as they are ([Callouts placed clear](#callouts-placed-clear)). The function
may run more than once, such as once to find what it reads and once with the read, so it must give
the same edit each time and change nothing outside it.

`editDrawing` returns an `EditFile`, `{ source, build }`, and `build(read, xrefs)` gives the `Edit`: a
value that goes through JSON as a `Drawing` does, so a process or a service can take one with the
file's bytes. `checkEdit(value)` says what is wrong with a value meant as one, as
`checkDrawingRead` does for a read, and stays bounded on any value. `EDIT_FORMAT` is 0, and like
the read model it is not settled.

## Erase and move

```ts
export default editDrawing(
  { file: "../1_Model/FLOOR PLAN.dxf", sha256: "9c1f…", name: "rev-1" },
  (e) => {
    e.erase("436D8", "436D9");
    e.move(["4360A", "4360C"], { by: [0, -14.25] });
    e.move(["4361E"], { about: [1204, 880], rotate: 90, scale: 0.5 });
  },
);
```

A handle is the hexadecimal digits the read gives, in any case. `e.erase(...handles)` erases each
entity with what it owns: an insert's attributes, a 2D polyline's vertices, a dimension's or a
table's picture, kept where another record names its block too, its extension dictionary, an
image's reactor and a text's fields. Each reference
to what goes is taken out: from a group's list, which is kept when it is left empty, from a sort
table, from another object's reactors, from a block's list of its inserts and from the list of
fields. An `OLE2FRAME` a space's `unread` lists, whose data CAD programs would refuse or could not
place, may be erased, and nothing else of a kind the reader does not read.

`e.move(handles, transform)` scales each entity by `scale` and turns it by `rotate` degrees
counterclockwise, both about `about`, then moves it by `by`. A turn or a scale names `about`. Every
point, angle and size of the entity moves: an insert with its attributes, a 2D polyline with its
vertices, a dimension with its picture, moved only, a multileader, a hatch with its loops and its pattern, an
image and a wipeout with their vectors, an OLE frame by the corners its data holds and its groups
10 and 11, moved and scaled only, as CAD programs keep one upright, and a viewport on its paper,
moved only, with the entity that clips it. An entity of a named block the file inserts once is erased or moved in its block's
definition, in the block's coordinates, with the warning `edit-block-definition`.

`lintEdit(edit, read)` gives the refusals the read can tell, and never throws: a handle two
statements reach, one the read does not hold or keeps outside `only`, a move of one, or a change
that takes one, out of what `only` keeps, `edit-only`, an attribute or a picture's
entity named alone, an entity of a block inserted more than once, of an anonymous block or of an
xref, by its name in any case or a name with `|`, or of a block whose inserts a read in part does not
all list, a move of a dimension whose picture block is not its alone, a 3D solid, a region or a body, a turn or a scale of a dimension, since the leading CAD
app draws its picture again, a turn of an OLE frame, which the app keeps upright, a scale of a table or of paragraph text whose codes set a height of its own, a turn or a
scale of an old leader with its note,
an old leader and its note apart, and a turn or a scale of a viewport. An entity on a locked layer is erased or moved with the
warning `edit-locked-layer`. The writers refuse besides what only the file's records tell: a move
of what an associative dimension or hatch names, or of the dimension or hatch, apart from the
other; an erasure of what an associative dimension names, the dimension kept; a reference to what
goes that no rule takes out; a dynamic block's definition; and a handle the file holds twice.

### Upright labels

`uprightTurns(read, { viewport, twist })` finds model text and paragraphs that the viewport,
named by its handle, shows at angles greater than 90° through 270°, counterclockwise from the
sheet's +X. Within 1e-9° of either boundary, it leaves upward text alone and turns downward
text. It skips mirrored text and text in blocks or attributes. It finds labels only in the same
file as the viewport: a sheet showing the model through an xref returns `[]` for those labels.

Omit `twist` to use the file's twist, or give the new twist in degrees if the edit changes it.
For each returned `{ handle, transform }`, call `e.move([handle], transform)` to turn the label
180° about its box center (the first column's width and the layout height for a paragraph).
If two viewports show the same text at conflicting angles, you can make it upright in only one.

## Copy

```ts
// The sheet's design as it is, kept beside it before the client's revisions.
e.copy(["4360A", "4360C", "4368F"], { by: [2400, 0] });
```

`e.copy(handles, transform)` leaves each entity where it is and adds a copy of it, transformed as
`e.move` would transform it, as the leading CAD app's `COPY` makes one. A copy takes with it what
the entity owns: an insert's attributes, a 2D polyline's vertices, each with its `SEQEND`, its
extension dictionary and every record that owns, and a dimension's picture, as a block of its own,
`*D` with the next number the file does not hold. It goes last in the entity's space, model space or
a layout's paper, and a copy of an insert joins its block's list of inserts.

A copy of an insert of an anonymous block, `*U` and a number, shows a copy of that block, with the
next `*U` number, and of each such block it inserts; their copies insert one another. Each copy
makes its blocks anew, so two copies of inserts of one block show two blocks, and a block's copy
lists its own insert alone among its inserts. A block's copy whose source holds a sort table holds
one too, which draws the copies in the order the source draws its entities. An associative
array is such an insert, and the leading CAD app's `COPY` makes its blocks anew the same way, so
the copy keeps its picture when the array changes. The copy holds no association: it is an insert
of a block of its own, which no array changes.

A copy refers to what the same statement copies by that one's copy, and to anything else, a layer,
a style, a block, as the entity does. A reactor that names a record outside the copy is left out,
so a copy joins no group. An associative hatch is copied associative only where the same statement
copies every entity its loops are made from, which the read names in each loop's `boundaries`;
otherwise its copy is a hatch of none, which the copies of its boundaries no longer name. A
dimension or a multileader is copied with no association with what it measures or points at, as
the leading CAD app copies one without that, even where the same statement copies all of it. Extended data is copied
as it is, but for the mark of an addition: a copy is not what an edit added.

Each record a copy makes takes the next handle from the file's `$HANDSEED`, in a fixed order:
statement by statement, each handle in the order it names them, the copy, then its attributes,
then its picture's block and its entities, then each anonymous block it shows and their entities,
in the order of the file's blocks, as the read shows them; a block's attribute definitions come
after its entities and their attributes. An edit's additions take theirs after
those. What a copy takes that a read does not show, a `SEQEND`, a 2D polyline's vertices, an
extension dictionary and what it owns, a block's `BLOCK` and `ENDBLK`, takes its handles last,
after the additions and the edit's record. So `editedRead` gives each copy the handle both writers
give it; its `header.handseed` is past the handles the read shows, and the file's own seed is past
those it does not show too. A handle past `FFFFFFFFFFFFFFFF` is refused.

`lintEdit` refuses, with `edit-copy`, a copy of an entity of a block's definition, a viewport, an
image, an underlay, a table, a text whose field the read lists, an insert whose attribute shows
one, an insert that shows a block whose `stateOf` the read gives, a dynamic block's state, or one
that inserts such a block, since its copy would keep the dynamic block's data, an insert whose copy
would make more than 1,000 anonymous blocks anew, and one whose copy would take the anonymous blocks
the edit's copies make anew past 10,000, counted statement by statement and each handle in the
order it names them, where a copy refused counts for none; with `edit-part`, a dimension whose picture block another record names too; with
`edit-twice`, a handle a copy names twice, one the edit also erases, moves, stretches, sets the
vertices of or changes, and an addition of an earlier edit of the same name, which the edit
replaces; with `edit-unread-object`, an entity of a kind the reader does not read; and whatever a
move of the same entity refuses: a 3D solid, a turn or a scale of a dimension, a turn of an OLE
frame, a scale of an old leader with its note, an old leader and its note apart,
`edit-leader-note`, and a copy out of what a read with `only` keeps, `edit-only`. The writers refuse
besides what only the file's records tell, every one of a statement's at once: a record that holds a
field, an annotative entity, whose scale contexts no copy is made of, an entity an associative
network holds, but for an insert whose anonymous blocks the copy makes anew, in a format whose
records are decoded, one that does not decode, and in DXF, a copy whose block's sort table would
leave the file more sort tables or sort entries than a read keeps.

## Mirror

```ts
// The door at 4371C hung on its other side, then swung out of the room: its wall runs along X.
e.mirror(
  ["4371C"],
  [
    [1204.5, 880],
    [1204.5, 881],
  ],
);
e.mirror(
  ["4372A"],
  [
    [1180, 902.25],
    [1181, 902.25],
  ],
);
// A plan's restroom drawn again as its mirror beside it, the source kept.
e.copy(["4380B", "4380C", "4380D"], {
  mirror: [
    [1300, 0],
    [1300, 1],
  ],
});
```

`e.mirror(handles, line)` mirrors each entity in place across the line through the two points of
`line`, as the leading CAD app's `MIRROR` does with `MIRRTEXT` 0 and its source erased, but each
entity keeps its handle, and an insert keeps its attributes', so a dimension, a group or a later
edit that names it still finds it. It is a move whose transform is `{ mirror: line }`; a copy whose
transform is `{ mirror: line }` keeps the source and adds the mirror, as `MIRROR` keeps it. A
transform that mirrors takes `by` too, a move after the mirror, and no `about`, `rotate` or
`scale`; a line of two points too close to give one is refused.

- An insert takes its X scale the other way and the turn of its mirror, as the leading CAD app
  writes one: a door's hand or swing changes, and its block, its attributes and their values stay.
  An insert of a dynamic block keeps its block, the anonymous `*U` block of a state it shows, its
  extension dictionary and the dynamic block's data as they are, so the state and its grips stay
  the insert's. One already mirrored, with a negative X scale, is mirrored back.
- A text and an attribute stay readable. A text is placed where its ink lands mirrored: turned
  about the end of its baseline where the mirror sends its direction the other way along X, or
  along Y for one that runs up or down, and over its baseline otherwise. A text justified right on
  its baseline, aligned or fitted, turned about the end of its baseline, takes its two points the
  other way round. Its justification, its style and whether it is drawn backward or upside down
  are kept. Paragraph text keeps its point, and its attachment changes left for right, or top for
  bottom.
- A line, a light or a 2D polyline, its bulges turned the other way, a circle, an arc, its ends
  swapped, an ellipse and its parameters, a spline, a point and a 2D solid or a trace are mirrored
  point by point.

The ink of a text is found from the widths of its font's characters. Along the baseline they give
it in every font of `FONTS`; up and down, only in an SHX font: a TrueType font's characters are held
no higher than a capital's top and no lower than the baseline. `lintEdit` warns with
`edit-mirror-text` of a text, or an insert's attribute, whose place the widths do not give as the
leading CAD app's `MIRROR` places it, such as one in a TrueType font turned over its baseline, or in
a font tsdraft does not have: it may sit off by a small part of its height.

`lintEdit` refuses, with `edit-mirror`, a mirror of what the leading CAD app's `MIRROR` lays out
again, or of what no case of it shows yet: a dimension, a multileader, an old leader, a hatch,
whose pattern `MIRRHATCH` 0 keeps, a wipeout, an image, an underlay, an OLE frame, a table, a
viewport, an xref's insert, an insert with a clip, a slanted text, paragraph text in columns, an
insert whose attribute is of paragraph text, and a justified text whose file stores no start and
whose start the widths do not give; and whatever a move of the same entity refuses. The writers
refuse besides an annotative entity, whose scale contexts no mirror is made of. An insert in rows
and columns is not read, so no edit names it.

## Stretch and vertices

```ts
e.stretch(["4361F", "4360A"], {
  window: [
    [82960, 156080],
    [83660, 156100],
  ],
  by: [0, -14.25],
});
e.vertices("1035F0F", {
  points: [
    [24297, 98179.4],
    [24297, 97720.5],
    [23658.2, 97720.5],
  ],
});
```

`e.stretch(handles, { window, by })` stretches the entities it names by a crossing window.
`window` is two opposite corners, and a point on its edge is inside. What the window holds of an
entity it does not name stays as it is.

- A line, a light or a 2D polyline, a 2D solid and a trace: each point inside moves by `by`. A side of a
  polyline whose one end moves keeps its arc's height, so its bulge is worked out again. Widths
  stay.
- An arc whose one end is inside: that end moves, and the arc keeps its height. Its ends are
  worked out from its angles, so an end within the rounding of its sine and cosine of the edge is
  on it.
- An insert with its attributes, paragraph text, a circle and a point move whole when the point
  they are placed by is inside. A justified text moves by its alignment point, a text on the left
  by its start, and an aligned or fitted one by either of its two points.
- A hatch tied to its boundary, a polyline its loop copies: both are stretched by the same
  statement, point by point. A loop the window leaves as it is keeps its boundary as it is, so the
  outer edge of a hatch with a hole stretches and the hole stays. For a hatch with no boundary,
  the statement moves each loop point inside the window without needing a separate entity.
- An entity whose points are all inside moves as `e.move` moves it, a dimension with its picture.
  One with no point inside is left as it is, with the warning `edit-stretch-unchanged`.

A stretch refuses, with `edit-stretch`: a dimension with some of its points inside, whose picture
would be drawn again. The refusal gives a replacement `d.linearDimension` or `d.alignedDimension`
call when its text and overrides can be kept and it has no pen properties of its own. A partial
hatch stretch also refuses a loop with an arc, ellipse or spline edge (an `edges` entry
that is not a line in the read). The writers refuse a loop whose stored lines do not join end to start. In either
case, move the hatch whole, or erase it and draw it again. Other refusals include an arc whose middle is inside and one end is not; an ellipse, a spline, a
multileader, an old leader, a table, an image, a wipeout and an underlay; an OLE frame, which the
leading CAD app's `STRETCH` resizes from its upper-left corner whatever the window holds of it; a
viewport; and a side
of a polyline, a hatch's loop or a 2D solid that would come to nothing. The entity that clips a
viewport moves only with its viewport, so a stretch or vertices of it is refused with
`edit-part`. The writers refuse a stretch in part of what an associative dimension names, unless
the edit erases the dimension, and in part of an arc, a hatch or a 2D solid not seen from above.

`e.vertices(handle, { points, bulges })` sets a light or a 2D polyline's points, in the world's
coordinates. `bulges` gives one for each side, as the read gives them: an open polyline's one
fewer than its points. Without it each side keeps its bulge, and its widths stay. A light
polyline may take another number of points: then a polyline with arcs needs `bulges`, and one
with widths of each side is refused. It refuses, with `edit-vertices`: another number of points
for a 2D polyline, whose vertex records would be added or erased; a closed polyline's last point
that repeats its first; bulges of another number than its sides; and anything that is not a
polyline. The writers refuse a fitted 2D polyline, and the boundary of an associative hatch or what
an associative dimension names, unless the edit erases the hatch or the dimension.

A stretch and a vertices statement reach what they name, and what a move would take with it, so
one handle in two statements is refused, as for every other statement.

`editedRead(read, edit)` is the read of the file after the edit: what it erases left out of its
space, its census and its lists, what it moves moved, what it gives new points as the edit leaves
it, what it changes changed, with the census of each layer and the fields a whole value takes
out, and what it adds added, with its marks and the edit's record. The objects an erased entity
owns that
the read counts and does not list, and the fields it counts by their code, it leaves as the
source's.

## Change a text, a pen, a layer and a viewport

```ts
export default editDrawing(
  { file: "../2_Sheets/TITLE BLOCK.dwg", sha256: "9c1f…", name: "rev-1" },
  (e) => {
    e.change("126DD", { text: { replace: ["2021", "2026"] } });
    e.change("126CA", { text: "100 MAIN STREET\\PSPRINGFIELD", width: 2.7 });
    e.change("1270A", { text: "11.19.2026" });
    e.change("4361E", { layer: "A-GLAZ-IDEN", color: 1, lineweight: 35 });
    e.change("436A0", { attributes: { SHEET: "C-3", ADDRESS: { replace: ["NORTH", "SOUTH"] } } });
    e.layer("SURVEY|TOPO", { frozen: true });
    e.layer("SURVEY|EOP", { color: 250 });
    e.viewport("2C41", { center: [1204.5, 880], ratio: 1 / 240, freeze: ["SURVEY|TEXT"] });
  },
);
```

`e.change(handle, changes)` changes an entity in place. It keeps its handle, its record, its style
and every format its text does not replace.

- `text` is a whole value, with its codes, or `{ replace: [from, to] }`. In a single-line text
  or a single-line attribute, `from` is found in the value as held, `%%` codes as written, once
  and only once. In paragraph text, and an attribute of paragraph text, `from` is found in the
  characters as the paragraph reads, codes left out and each `\P` a line's end, once and only
  once. A line feed the file stores as itself is a line's end there too. `to` takes the format in
  force at the first character it replaces, written with `\`, `{` and `}` escaped and each line's
  end as `\P`. A group or a stack inside the replaced part goes with it, and a code that would
  change the characters after it is refused, and so is a column break, `\N`. A whole value of
  paragraph text is refused where `parseParagraph` does not lay it out, but for a `\p` code it
  keeps, below.
- A whole value of paragraph text may keep a `\p` code that `parseParagraph` refuses, such as the
  `\pxi-3,l3,q*;` of a firm's bulleted notes, where the text it replaces holds the same code,
  character for character, in the paragraph of the same number, counted by `\P`, `\N` and stored
  line feeds. A code of more than 256 characters between `\p` and its `;` is not kept. The picture
  lays out what it reads of the code before the part it does not know, so `lintEdit` gives one
  `edit-paragraph-code` warning for the statement. It names up to four codes, each cut to its
  first 64 characters, and counts the rest. The copy keeps each code as given. Elsewhere, or in a
  text that holds none, the code is refused as in a new text, and the refusal says when the text
  holds it in another paragraph.
- A bare line feed (U+000A), which a file can store in paragraph text in place of `\P`, reads as a
  line's end there, as the paragraph draws it, and as nothing in a stack's parts. The other control
  characters from U+0000 to U+001F but a tab, and U+007F, read as nothing in paragraph text, so a
  carriage return before a line feed leaves one line's end. A single-line text keeps each of them
  in the place the file gives it. A replacement keeps each where it is, and one that would remove
  one is refused, in a single-line text too, so replace the characters on each side of it:
  `{ replace: ["NOTE\nSECOND", "NOTE SECOND"] }` is refused where the line's end is a stored line
  feed, and taken where it is `\P`. A whole new value is written as given, and replaces them with
  the rest of the value. A replacement is checked as it will be written, its line's ends as `\P`,
  and one that would cut a pair of surrogates in two is refused. A whole value holds no character
  from U+0000 to U+001F but a tab, and no U+007F, and the refusal names the character by its code
  point. A form feed,
  U+000C, is most often a `\f` typed in a string that does not escape it: write `\\f` there.
- A whole value of paragraph text may keep a `\f` or `\F` code whose font is not one of `FONTS`
  when the file already holds that code as it is written: the same letter, the same name and the
  same options, such as `|b0|i0|c0|p34`, character for character. That is what an edit of a firm's
  text needs: take the value as the file holds it, change the words, and keep the codes. A text
  style's font authorizes no code: for a font only a style names, write the text in that style
  with no font code. Nothing else is taken: no name in another case, with or without a folder or
  an extension, or by another name of the same font, and never a code with no name, such as
  `\f;`. A name of `FONTS` keeps its rules. The refusal says what may be kept, and, where it
  applies, that the file holds the name with other options or under the other letter, that a text
  style of the file sets that font, so a text in that style needs no font code, that the name is
  longer than the 255 characters the scan keeps, or that the scan stopped at its limit before it
  read every text. The copy keeps the code as given, and `lintEdit` gives one
  `edit-font` warning for the statement, naming each font and the font of `FONTS` that stands in
  for it in the pictures: for a `\f` code the font nearest it, and for a `\F` code an SHX font,
  the one around it when that is one, else `simplex.shx`. The stand-in decides only how the text
  is drawn and measured, never what is refused. A new drawing takes only the fonts of `FONTS`.
- The codes the file holds are those the paragraph parser finds in what the read keeps: the
  paragraph texts, attributes, multileader notes, table cells and dimension texts of model space,
  the layouts and the blocks, but not a stack's parts, where `\F` is two characters. A code held
  only outside an edit's `only`, or past a read's limit, is not one the file is known to hold. The
  scan reads texts of 256 characters or more up to 64 Mi characters in all, and one that many
  places share once.
- A text that shows a field takes a whole value only: the field goes with its objects, and the
  text holds the value, as a CAD program's conversion of a field to text leaves it. A replacement
  in one is refused, since the field writes its own value back over it.
- `height` is a text's height or paragraph text's, and `width` the width paragraph text wraps at.
  Both keep the text's point and its attachment. Paragraph text of one column takes the width as
  its own and its column's; one of two or more columns, or one whose text the new width would
  flow into a second column, is refused. An aligned text's height its two points set.
- Paragraph text whose columns the file gives one height, `{ height }` in the read, may take a
  replacement of its text alone whose replaced part holds no column break, `\N`, though the text
  holds one: the replacement keeps each break, and the copy keeps the count of columns the file
  holds. It is refused when the text then takes more columns than it took before, laid out as the
  picture lays it out, and the refusal says how many it took and would take; one that leaves fewer
  is taken, and the count the file holds stays as it was. It is refused too where either layout
  reaches 1000 columns, the most the layout lays out, since the columns cannot then be judged. Any
  other change of one dynamic column of a height of its own whose text after the change holds a
  column break is refused: a whole value, a width or a height, a replacement with either, and a
  replacement where the file gives the columns as a list of one height. A whole value that holds
  no break is judged as before, by the height of its column, and columns of a count or of two or
  more heights are as before.
- A justified single-line text whose value or height changes starts where the widths of its
  font's characters put it, and an aligned or a fitted one takes the height or the width factor
  that keeps it between its points. tsdraft uses the widths of the font of `FONTS`
  the style names or of a [supplied TrueType file](text.md#using-a-truetype-file).
  [Middle](reading.md) sits by the ink of the new letters. It needs their heights too.
  A font without measurements, a centered or
  right-justified value with a space at either end, a value with `%%` codes or unmeasured
  characters, and a text drawn backward or upside down give no reliable start.
- A DXF stores the start too. Where tsdraft works it out, a change writes it; elsewhere the change
  leaves the start the file stores, which a CAD program works out again when it reads the file. A
  DWG stores the start, and the size of an aligned or a fitted text, and the leading CAD app draws
  the text by what it stores, so `lintEdit` refuses such a change with `edit-change` where the
  read's `fileFormat`, or the `format` the writer gives it, is `dwg`, whatever the edit calls the
  file. The message names the text's style and font, what changed and why. To change such a text,
  erase it and add a text justified left in its place, which the app draws from the point the edit
  gives: a style of the file whose font tsdraft does not measure takes a text justified left. An
  attribute is erased only with its insert, so an edit cannot change such an attribute of a DWG.
- A DWG holds at most 65,534 characters in a text, `MOST_STORED_TEXT`, counted as it stores them:
  a backslash that starts `\M+`, a digit from 1 to 5 and four hexadecimal digits takes eight, as
  `storedLength` counts. `lintEdit` refuses a change of a DWG that stores a longer value: a new
  value of a text, note or attribute, and any value the edit gives paragraph text or an attribute
  of paragraph text, changed or not, which the copy stores again.
- `lintEdit` gives these refusals of the writer of a DWG, for a justified text's start and size and
  for the length of a value the edit gives, in the writer's words. The writer can still refuse a
  change after `lintEdit` passes it. A text seen from below is one case: one whose extrusion points
  down and whose backward flag turns it back, so that the read gives it as neither, when the change
  moves its start or changes its width factor. tsdraft holds no rule for where such a text starts,
  so the writer refuses the change.
- `boxHeight: 0` fits a multileader's note box to its text. A file can store a box taller than
  its note, and the leading CAD app sizes the note's mask by that height, so the mask can hide what
  lies below. 0 is what the app writes for a new note that does not wrap, and the only height set.
  The read gives the stored height as the note's `boxHeight`. The picture draws the mask as tall
  as the note before and after, so the change shows in no picture and the changed sheets do not
  list it. A multileader with no note, an annotative one, which holds a box for each scale, and a
  note in columns are refused.
- A multileader's note takes `text`, `height` and `width` as paragraph text does, and keeps its
  style, font, leader lines, arrowheads, landing, attachments, mask and frame. A whole value for a
  note underlined line by line starts with its `\L`, as a CAD program holds one. The note moves as
  the leading CAD app moves a note it changes: a note on the right of its landing keeps its left
  side and one on the left its right side, each moved up or down as its attachment needs for its
  new lines, and a note above or below keeps its middle and the side its landing meets. A note with
  no leader lines, as a firm's general notes often are, keeps its place. Its box
  is fitted to its text, as `boxHeight: 0` fits it, and a new `height` becomes the multileader's own.
  The picture a CAD program saved with the multileader for programs that cannot draw one would
  show the old note, so it goes, and the program that opens the copy draws it again. Where the note's
  font is not one tsdraft measures, or its value holds a code whose size tsdraft estimates, the copy
  keeps the place the file stores, with the warning `edit-multileader`. A multileader whose content is a block,
  with attributes or without, one with no note, one with landings on both sides of its note, and
  one whose landing, and so its note, is turned are refused with `edit-multileader`; an annotative
  one, a note in columns, a turned note with no leader lines and one whose line spacing is not 1,
  which only the file's records tell, the writers refuse. A note
  holds at most 65,534 characters, and a line of it at most 5,000: the leading CAD app stops
  when it opens a note with a line of 5,500.
- `attributes` changes an insert's attributes by tag, each as `text` is.
- `layer`, `color` (1 to 255, 0 for ByBlock, 256 for ByLayer), `trueColor` (0xRRGGBB, with the
  nearest index beside it), `linetype` (one the file holds, `ByLayer` or `ByBlock`), `lineweight`
  (in hundredths of a millimetre, as the read gives it, or `ByLayer`, `ByBlock` or `Default`)
  and `linetypeScale` set the entity's own pen. A 2D polyline's vertices take it with it. The
  layer and the linetype must be the file's: an edit adds none yet.

`e.layer(name, changes)` changes a layer of the file's table: `on`, `frozen`, `locked`, `plot`,
`color`, `trueColor`, `linetype` and `lineweight`. A host changes an xref's layer, `XREF|LAYER`,
in its own record, marked as the host's override so a reload of the xref keeps it, and sets
`$VISRETAIN` to 1, without which a host keeps no change of an xref's layer. A DWG host whose
`VISRETAIN` is 0 holds no record of an xref's layers, and such a change is refused there. An
xref layer's linetype is one the host holds, its own or the xref's, such as `SURVEY|PHANTOM2`.

`e.viewport(handle, changes)` re-aims a viewport: `center` is the point of model space at its
middle, `ratio` its scale in paper units to drawing units, `twist` its view turned in degrees.
`on` turns it on or off, and `freeze` and `thaw` list layers to freeze in it alone and to thaw.
`corner`, `width` and `height` resize or move its frame on the paper, in paper units: `corner` is
the new lower-left corner, and the frame keeps its own where one is not given. The view keeps its
center and its ratio, so a larger frame shows more of model space around the same point.

`lintEdit` refuses besides: a change of a kind that holds no text or no width, a `from` found
nowhere or more than once, a layer, linetype or attribute tag the file lacks, a change of an
entity of a block the file inserts more than once, a viewport re-aimed or resized out of what the
read with `only` keeps, and a new frame for a viewport an entity clips, whose outline would stay as
it is. A change on a locked layer is made with the warning `edit-locked-layer`, and
one of a block inserted once with `edit-block-definition`.

## A new path for an xref

```ts
export default editDrawing(
  { file: "./2_Sheets/A-101.dwg", sha256: "9c1f…", name: "repath" },
  (e) => {
    // The sheet's model was moved into a folder of its own.
    e.xref("FLOOR PLAN", { path: "../1_Model/FLOOR PLAN.dwg" });
  },
);
```

`e.xref(name, { path })` gives the xref the file holds under the block name `name`, found as CAD
programs find a block's name, a new path, written as given: a firm's files hold relative and
absolute paths, with either slash, and the edit keeps that choice the firm's. A relative path is
read from the folder of the file the edit changes, as CAD programs read it, not from the edit
file's. `read.xrefs` lists each xref with the path it holds. Nothing else of the xref changes: its
inserts, the host's overrides of its layers, its clip, and whether it is attached or overlaid stay
as they are. A DXF holds the path in the group 1 of the xref's `BLOCK`, a DWG in the xref's block
record, and the copy changes that alone. Where every `e.xref` of an edit names the path its xref
already holds, the copy is the source, byte for byte.

A new path is an edit of its own. An edit that holds `e.xref` holds only `e.xref`: no erase, move,
copy, change, layer's or viewport's change, addition, row or revision. Put the new paths in an edit
of their own and the other changes in another. The copy of such an edit differs from the source in
those paths alone, and `before-after` holds it to that. A DXF's copy must be the source's bytes,
the whole file, with the value of the group 1 of each named xref's one `BLOCK` made the edit's path,
and no other byte changed, line endings and anything after `EOF` included. In a DWG each named
xref's block record must be the source's with only its path changed, byte for byte, and every other
record of the drawing the source's. The file around those records is written anew, as for any edit
of a DWG: the sections that name the program that last saved the file are left out, and the
records are laid out afresh.

A DWG may also hold a list of the files it depends on. The copy keeps that list as the file holds
it, so the list still names the old path. CAD programs load the xref from the path its block
holds.

An edit that gives an xref a new path names no `sheets`, and `lintEdit` refuses one that does
with `edit-xref`. The new path is checked in the file's bytes, as above, and tsdraft draws no
picture for the edit: `tsdraft write`'s changed sheets' check draws nothing for it and passes, and
the preview, `render` and `dev`, draws the file as it is, without the new path. Each gives the
warning `edit-xref`, which says so. To look at the new path, render the written copy as any file.
A relative path is read from the copy's folder, so write the copy where its path finds the file,
with `--in-place` or an `--out` folder beside the source's folder, and render it there.

An edit file changes one file, so a job that repaths many sheets writes one edit file for each, each
with its sheet's `sha256`: the SHA-256 of the file's bytes, from `sha256sum`, or from `edit.read`
in `render`'s JSON, which gives the hash of the file as it is. `tsdraft write` takes them together
as one job, every edit file named on its command line. With ten edit files in the job's folder,
beside `1_Model` and `2_Sheets`, each named for its sheet, as `A-101.repath.edit.ts`:

```sh
tsdraft write A-101.repath.edit.ts A-102.repath.edit.ts … A-110.repath.edit.ts --out 2_Sheets-repathed
tsdraft render 2_Sheets-repathed/A-101.dwg
```

`*.repath.edit.ts` names them all from a shell that expands the pattern. The copies go to
`2_Sheets-repathed`, beside `2_Sheets`, so from a copy `../1_Model/FLOOR PLAN.dwg` finds the model
as it does from the sheet, and the render draws it. With `--in-place` the sheets themselves are
written. Each edit of such a job stands alone, as no edit's result depends on another's: one that
is refused or fails a check does not stop the others. `--in-place` still writes every file of its
job or none.

A job that gives an xref a new path holds only such edits. Where one edit of a job gives a new
path and another makes any other change, `write` writes neither, and each says, with `edit-xref`,
to put the new paths in a job of their own. An edit refused before it is built, for a changed
SHA-256 or a file that does not read, is not written and does not count. The edit can find the
xrefs from the read:

```ts
export default editDrawing(
  { file: "./2_Sheets/A-102.dwg", sha256: "4b7e…", name: "repath" },
  (e, read) => {
    for (const x of read.xrefs) {
      // A name with `|` is nested in another xref, whose file holds its path.
      if (x.name.includes("|")) continue;
      const path = x.path.replaceAll("\\", "/");
      const name = path.split("/").pop()!;
      if (path.startsWith("../MODEL/")) e.xref(x.name, { path: `../1_Model/${name}` });
    }
  },
);
```

`lintEdit` refuses, with `edit-xref`:

- any statement beside `e.xref`, any addition or revision, and an edit named as an earlier edit
  whose additions the file holds, which it would replace;
- any sheet the edit names in `sheets`;
- a name the file holds as no xref, a block's among them, and a name the file holds twice;
- an xref nested in another, `BASE|SITE`, whose path is held by the file that attaches it: edit
  that file;
- an xref whose block record another xref or block of the file has too, since the edit could not
  tell their records apart; one for which the file holds no path, since an edit replaces a path
  and adds none; and one whose `BLOCK` holds two paths, since the edit could not tell which one CAD
  programs load;
- an empty path, with which the leading CAD app looks for a DWG named as the xref is;
- a path that does not end in `.dwg`: the leading CAD app loads only a DWG as an xref, and its own
  change of a path adds `.dwg` to a path that does not end in it;
- a path that holds `* ? < > | "`, or `:` anywhere but after a drive's letter, which CAD programs
  find no file by;
- a path that holds a backslash before `M+`, a digit from 1 to 5 and four hex digits, which the
  leading CAD app reads as one character once it saves the file;
- a path that holds a character `lint` refuses in a text: one from U+0000 to U+001F or U+007F,
  half of a surrogate pair, a character above U+FFFF or one of U+E800 to U+E8FF;
- a path that starts or ends with a space. The leading CAD app loads such a path, but the edit
  writes none, as the space is most likely a slip.

A path longer than 32,000 characters, past which the leading CAD app finds no file once the folder
of the drawing is added, is no edit at all: `e.xref` throws an `EditError` for it, and `lintEdit`
refuses an `Edit` that holds one with `edit-malformed`. Two statements for one xref are refused
with `edit-twice`. `lintEdit` does not refuse an absolute path, as `lint` does for a drawing
tsdraft writes: a firm's own file is the firm's to point where it likes. Nor does it refuse a
relative path that leads out of the project, such as `../../other job/plan.dwg`, as a file's own
path may.

`editedRead` gives the read with the new path. `tsdraft write` looks for the file a new path names
as the pictures look for the file of any path a file holds:

- a relative path, from the folder of the file that holds it, wherever it leads;
- then, as CAD programs look next, a file of the path's file name in that folder;
- an absolute path, from `/` or `\`, a path with a drive, `C:\Jobs\plan.dwg` or `C:plan.dwg`, and
  a network path, `\\server\jobs\plan.dwg`, by that file name in that folder alone, since such a
  path names a place on another machine.

A path that finds no file is one of `warnings` in `write`'s JSON, not a refusal: a firm may give a
sheet the path of a model it has not copied in yet. Until the file is there, CAD programs draw the
xref's path at each insert in its place. A path that finds the file itself, through a link too, is
a warning as well.

In a picture, one xref name draws one file, the names compared without regard to case. So where
the files a picture reads attach one name to two different files, the picture draws one of them
for both. Names scoped to the file that attaches them, so that such a tree draws each file, are
planned.

## Additions

```ts
export default editDrawing(
  { file: "../1_Model/FLOOR PLAN.dxf", sha256: "9c1f…", name: "rev-1" },
  (e) => {
    e.model((d) => {
      d.layer("NOTES", () =>
        d.text([1204.5, 880], "NEW WINDOW G", { height: 4.5, style: "ROMANS" }),
      );
      d.layer("DIMENSIONS", () =>
        d.linearDimension([1200, 860], [1236, 860], [0, 850], { style: "DETAILS", id: "g-width" }),
      );
    });
    e.layout("FLOOR PLAN", (sheet) =>
      sheet.layer("REV-1", { color: 6 }, () => sheet.rect([20, 2], 3, 2)),
    );
  },
);
```

`e.model(draw)` gives the drawing builder over the file's own layers, linetypes, text, dimension,
multileader and table styles and blocks, in the file's units, `$INSUNITS`, or the edit's `units`
for a file of none. `e.layout(name, draw)` gives it on the paper of one of the file's layouts, in
the layout's own units; `ReadLayout.plotScale` says what it plots at. A name the file holds is the
file's, found as the leading CAD app finds it: an addition uses it as the file defines it, the edit
writes none, and another definition of it is refused with the rule `file-definition`. A layer of the
file named with no options is the file's; one named with other properties is refused. A name the
file lacks is defined by the edit. The file's own `Standard` multileader, dimension and table styles
are named `Standard`. Under a standard, a text role's and a leader style's `styleName` names the
firm's style: in an edit of a file that holds it, the addition draws in it, and a new drawing that
draws to a `styleName` of `Standard` is refused. Every addition names its layer, and none is a
layout or a viewport.

A style of the file whose font tsdraft does not hold, such as a firm's Firm Serif, takes a
text justified left and a paragraph of one column, which the leading CAD app lays out itself; a
justified text or attribute, a paragraph in columns, a multileader, a dimension and a table in it
are refused, since tsdraft would work out where they go from another font's widths.
With the [regular TrueType file](text.md#using-a-truetype-file) an edit can
add a justified single-line label, a paragraph in columns or a multileader
in a named style of the file, except `Standard`. A change to a multileader
uses the same face to keep the new note against its landing. Where a glyph
or a format prevents measurement, a new multileader or column layout is
refused and a change keeps the stored position with a warning. Check the
line breaks on the plot. A font file's glyph boxes can extend past the ink.
The other limits still apply.

An entity takes its own `linetypeScale`, group 48, and a dimension its own `scale`, `DIMSCALE`,
which the writers write as the dimension's override of its style's, the extended data `ACAD`,
`DSTYLE`. A dimension style's `lineExtension`, `DIMDLE`, is how far a tick's dimension line runs
past each extension line; it defaults to the arrow size. A linear or aligned dimension in a
file style with `DIMTIX` 0, `DIMTOFL` 1 and `DIMATFIT` 3 can move its text outside. The file's
`DIMTMOVE` chooses [how it moves](dimensions.md#a-text-that-does-not-fit). A missing value or 0
extends the line, 1 draws a leader and 2 moves the text clear of the line without a leader.
The edit keeps the text inside for `DIMSOXD` 1, arrows at least twice the text height, level
outside text (`DIMTOH` 1) on an angled dimension, or a leader with centered text and closed
filled arrows. In those cases and other unsupported settings, `lintEdit` warns if the text needs
to move.

To keep the file's style and move just one measurement, give the addition
[`textAt` and `textMove`](dimensions.md#placing-the-text-yourself). A dimension's own
`textMove` and `textPlacement` are `DSTYLE` overrides like `scale`. When redrawing a dimension,
copy its `textAt` only if the read says `placed: true`. Otherwise the measurement should
follow the new endpoints.

`lintEdit` refuses additions in styles that ask for noncentered horizontal text placement
(`DIMJUST` other than 0). If the style asks for vertical placement other than centered or
above (`DIMTAD` other than 0 or 1), give the addition `textPlacement: "centered"` or
`textPlacement: "above"` to override it.

Each addition's handle is counted from the file's `$HANDSEED`, in a fixed order: the spaces'
entities first, then the blocks they need, then the table records, then the objects, so the same
file and edit give the same handles. Each entity added, and each table record and named block the
edit defines, carries a mark, extended data under the application `TSDRAFT`: the mark's format, 1,
the edit's name, the addition's id, or `@model/3` for the fourth of model space with none and
`@layout/Sheet1/3` for one of a layout, the handle it was written with, and a hash of what it held, `markHash`. The file keeps a record of each
edit's additions, an `XRECORD` of the edit's name in the dictionary `TSDRAFT` of the named object
dictionary: group 70 the mark's format, then each id, group 1, and its handle, group 2. Both readers
give an entity's `mark`, only for five strings of format 1 with a handle, and the file's `edits`,
each addition with a handle in capitals and with no leading zero. An id is compared without regard to case, and one the edit gives may not start with `@`.

`markUnchanged(entity)` is true of an entity whose mark holds its own handle and whose hash matches
what it holds: it is still the one the edit wrote. A copy a person makes with the leading CAD app's
`COPY`, `MIRROR` or `ARRAY` carries the mark with another's handle, and a move or any other change
makes the hash differ; a save of the file in that app keeps every mark unchanged, in both formats.

### Adding an image or PDF page

Use [`image`](images.md) and [`underlay`](underlays.md) in model space, on a layout or
inside a new block. Give each placement its own id so a later revision can replace it.

```ts
e.model((m) =>
  m.layer("MAPS", () => {
    m.image("maps/site.png", [10, 10], { pixels: [800, 600], width: 40, id: "site" });
    m.underlay("details.pdf", [60, 10], { page: "2", pageSize: [11, 8.5], id: "section" });
  }),
);
```

Here the drawing has a layer named `MAPS`. Give the image's size in pixels and the
PDF page's size in inches. A repeated placement can share the same file definition
on several sheets. Different folders can hold files of the same name. Each PDF page
has a separate definition.

The drawing links to these files. Keep their paths relative to the source drawing
when previewing the edit and to the written copy when delivering it. For the preview
of page 2, put `details.pdf.page2.png` beside the PDF as
[underlays](underlays.md) describes. A sheet that sees the page through an xref
uses the files beside the drawing that places it, including through nested attachments.

### A later edit of the same name

An edit planned on a file that holds an earlier edit's record of the same name replaces that edit's
additions:

- an addition whose id the record holds and whose entity is unchanged is written over it, in its
  place and with its handle, where the kind is the same; of another kind, the old one is erased and
  the new one takes a new handle, with the warning `edit-id-kind-changed`;
- an unchanged addition whose id the new edit drops is erased, and an edit that adds nothing erases
  them all;
- an addition whose entity a person changed is refused, `edit-mark-changed`, until the edit erases
  that entity by handle or gives the addition another id, and one whose entity a person erased,
  `edit-mark-erased`, until it gives another id;
- an addition a read with `only` leaves out is refused, `edit-only`: read the part that holds it.

An edit of another name leaves them alone, and may erase or move one by handle as it would any
entity. `replacement(read, edit)` says what an edit makes of an earlier one's additions.

`lintEdit` refuses an addition the writers cannot make: additions that do not hold a drawing's shape
or hold more than 100,000 items, a file with no `$HANDSEED` or one not above a handle the file
holds, a style of the file tsdraft does not
draw in, such as one whose arrowhead it does not draw, a linear or aligned dimension at an angle in a
style that keeps its text level, a radial dimension whose text is placed along it in such a style,
a justified text in the file's `Standard` when its font is not the one tsdraft measures
`Standard` in, an id used twice across the spaces, or a definition of a name the file holds other than
the file's. It warns of an addition on a layer that is off, frozen, set not to plot, `Defpoints`
or `0`, or that a viewport of the file freezes.

#### Will the addition plot too lightly?

`edit-addition-layer` also warns about a pale pen on a layout of the edited
file. A yellow stamp can be easy to see against a dark background and come
out at gray 225 on a white sheet under `Grayscale.ctb`. The default limit is
204 on a scale from 0 (black) to 255 (white). That leaves at least 20% black
ink. A warning names the addition, layer, layout and table. The check uses
the lightest stroke of an insert, including colors inherited from a layer or
block. A model addition counts only in views that show it.

```ts
const warnings = lintEdit(edit, read, {
  plotStyleTables: { "Office.ctb": bytes },
  maxPlotGray: 190,
});
```

The table files are byte arrays keyed by file name. A project table takes
precedence over a built-in name. The check understands the four named plot
styles the picture knows, plus `Screening 25%.ctb`, `Screening 50%.ctb` and
`Screening 75%.ctb`. A true color plots as given. For an unknown or unreadable
table the warning says screening was not checked. A table changes this check
only. The picture still uses the drawing's colors for an unknown table.
This check covers the edited file's own layouts. It does not simulate the
printer, lineweights, transparency or the ink in image pixels.

### Callouts placed clear

On a crowded sheet, let tsdraft place an edit's notes. `drawCallouts(d, read, callouts)` finds a
clear place for each callout in model space, at the edit's `ratio`, and draws it on `d`'s current
layer as one multileader. `read` is the file read with `geometry`, as the edit's function gets it:

```ts
export default editDrawing(
  { file: "../1_Model/FLOOR PLAN.dxf", sha256: "9c1f…", name: "e-2", ratio: 48 },
  (e, read) =>
    e.model((d) =>
      d.layer("E-ANNO", () => {
        const placed = drawCallouts(d, read, [
          { id: "gfci", text: "GFCI RECEPTACLE 20A", to: [312, 96], style: "NOTES" },
          {
            id: "run",
            text: '3/4" EMT TO PANEL A',
            along: [
              [300, 40],
              [420, 40],
            ],
            style: "NOTES",
            maxLines: 2,
          },
        ]);
        // Each is { placed: true, text, leader, lengthInches } or { placed: false, code, reason }.
      }),
    ),
);
```

Clear is what the render warns by under the edit's `ratio`: each note 1/32 in on paper from every
text, symbol and line of the file and of what `d` has drawn, read as the file will hold it, and
from every leader; each leader 1/32 in from every text but its note; and no two leaders crossing
past 1/64 in from their ends. The search reads the sheet through those checks, keeps a margin of a
quarter of the gap, and holds what it places to the checks before it returns, so a callout it
places draws none of those warnings.

A callout gives an `id`, its `text`, a line or a list of lines, and a leader `style`, named as
`d.leader` names it: the file's, the edit's, or a standard's id; and either the point its tip
touches, `to`, or a path it may touch anywhere along, `along`, as a wall, a pipe or a property
line, tried from the middle out. It may give the note's `textStyle`, `textHeight` and `width` and
the leader's `arrowSize`, `landing` and `gap`, in drawing units as `d.leader` takes them; the `side`
it prefers; `reachInches`, the longest leader on paper, from its tip through a bend to the far end
of its landing, from 1/16 to 12 in and 3 in by default; and `maxLines`, how many lines a note of
one line may be broken into between words, 1 by default and at most 4. Under a standard it may
give the `view` and the `role` `d.leader` takes, and the placed leader's options keep them, so they
suit the builder the callout suits. `lengthInches` is a placed leader's length, measured the same
way.

3 in on paper is the usual guide for how far a note stands from what it names, so keep the default
reach. A callout with no clear place within it comes back `no-room` rather than reaching across the
sheet: raise `reachInches` for that callout alone, never for the whole call.

The landing may start on a lattice 1/8 in apart on paper, finer for a short reach, and 1/4 in apart
past 1 1/2 in from the tip. A leader is straight, or else bent once, or where neither has room,
routed around what is in the way with up to three bends, and its note is level, on the side away
from its tip. The cheapest clear straight leader wins; a bent one is taken only where no
straight one is clear. Its cost is the leader's length, with 1/4 in more for a bend or for each
line the note is broken into, and 1/2 in for the side not preferred. Callouts are
placed greedily, one at a time: those at a point before those along a path, and the most crowded
first. One that finds no place goes first and all are placed again, up to four times, and the
result with the fewest left stands. While the work left is three times what the first pass took,
each note in those passes keeps clear of the tip of each still to be placed whose tip has only one
place, such as one at a point with no `within`. Then it
tries to swap with one of the six placed nearest it. One that still finds no room with its style's
landing, and gave no `landing` of its own, tries a landing of 1/16 in on paper, or half its style's,
at 1/8 in more, and then none, at 1/4 in more; the placed leader's `landing` says which. With
`tryLongerReaches: true`, which is off by default, one still with no room that gave no
`reachInches` is tried alone at 6 in and then 8 in; where some are still left with no room, all are
placed again, each that gave no reach at 6 in and then at 8 in, and the result that places more, or
as many at less cost, stands, since a longer reach for all can place fewer. A placement the search
lengthened says so by `reachInches`. Without it, such a callout comes back `no-room`. Each note
and landing is measured, and each placement checked, as an edit writes the multileader and the
render reads it again, in the file's own text styles. A curved leader style, the edit's, the
standard's or the file's, is refused, since the search does not measure the curve, and so is a
style of the file's that draws no leader lines. The same input
gives the same places, and
the work is bounded, with no callout taking more than its share: about 15 callouts over a sheet of
400 entities take a few tenths of a second, and up to three times as long where `tryLongerReaches`
tries the longer reaches.

A callout that is not placed is not drawn, and says why, by `code`:

- `bad-input`: its fields are of the wrong shape, or `d.leader` would refuse them, with its message;
- `tip-on-text`: its tip, every point tried within `within` of it, or every point tried along its
  path, is within 5/128 in on paper of a text: the gap and the margin;
- `no-room`: no clear place within its reach;
- `work-limit`: the search, or the checks, reached their limit of work, or the search found no room
  for it after it stopped at its limit: give the call fewer callouts, or raise the reach only for
  the ones that need it;
- `warned`: placed, but the checks still warned of it. Of two placed that they warn of together,
  only the later in the list is taken out.

`drawCallouts` takes `ratio` from the edit, and throws for another, for no ratio at all, and in
`e.layout`. A sheet that shows an xref is placed against the xref's read, given as `xrefs`, as
`inspectReadText` takes them; both throw for an xref model space shows with no read given, which
would place against nothing there: one it inserts, itself or in a block, and one attached inside an
xref given, whose read goes under its host's, `{ CHILD: { read, xrefs: { SUB: read } } }`. An xref's
overlays are not shown inside it, and need none, nor does one model space inserts on a frozen
layer, or on a layer that does not plot unless `drawNoPlot` is given, which draws nothing. Inside
an xref, the render judges a layer by the host's state of it, so there each needs one. A value given that is
no object, such as `null`, is no read. Where an xref's file cannot be found, give the read
of an empty drawing under its name, and the notes are placed as if it drew nothing there.

In an edit, take the xrefs from the function's third parameter, and pass them on. They are the
reads the render and `tsdraft dev` draw the sheet with, found beside the file and read through
[the read cache](command.md#the-read-cache), each xref's attachments in turn, down to 16
drawings, as the pictures follow them, and at most 32 reads, and `tsdraft write` gives the same. A background DWG
then needs no reader in the edit file, and a save to an xref's file builds the edit again:

```ts
export default editDrawing(
  { file: "../1_Model/FLOOR PLAN.dwg", sha256: "9c1f…", name: "e-2", ratio: 48 },
  (e, read, xrefs) =>
    e.model((d) =>
      d.layer("E-ANNO", () => {
        drawCallouts(d, read, callouts, { xrefs });
      }),
    ),
);
```

An xref whose file is not found, or not read, as one with no reader installed for it, is left out of
them, so `drawCallouts` throws for it as for any xref with no read. The xrefs are read only for a
function that names all three parameters, with no defaults: in one with a default or a rest
parameter among them, a look into `xrefs` throws, and says so.
`placeCallouts(read, callouts, { ratio, drawing, standard })`
gives the places alone:
`drawing` is what the notes keep clear of besides the file and what defines the styles they name,
as `d.build()` gives it, and `standard` the edit's standard; draw each with
`d.leader(p.text, p.leader)`. Both throw for a read without geometry, which would place against an
empty sheet, and for more than 1,000 callouts. What the edit erases, moves or changes is not seen:
the file is held as it stands. Finding a standard's leader style defines it in `d`, as drawing a
leader in it would.

### Notes over a file you do not deliver

A new drawing drawn over a file it does not include, such as a sewer plan over a surveyor's topo,
places its notes the same way: give `drawCallouts` the builder from `createDrawing`, the file read
with `geometry`, and the sheet's `ratio`, since there is no edit to take it from. The notes keep
clear of the file's texts, symbols and lines and of what `d` has drawn so far. A text or leader
style that the file and `d` both define is measured as `d` defines it, since `d` draws it, and a
label's text style must be one of `d`'s.

Where leaders must be plain lines, as for a request that reads a leader as a line and does not
read a multileader's note, give `as: "lines"`. Each callout is then one paragraph text, in the box
the multileader's note would have, and one open polyline from the tip through the bend and `at` to
the landing's far end, with no arrowhead. Both go on `d`'s current layer, or the polyline on
`leaderLayer`. The places, and the clearance they keep, are the multileaders'. They are checked
as drawn too, the polylines read as leaders, and no two callouts share a tip: the checks join two
polylines that meet end to end into one leader. A callout whose only tip is another's comes back
with `no-room` and says to give it `within`.

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { createDrawing, drawCallouts, readDXF, toDXF } from "tsdraft";

const survey = await readDXF(readFileSync("inputs/survey.dxf"), { geometry: true });
const d = createDrawing({ units: "ft" });
d.leaderStyle({ name: "LABEL", textHeight: 3.75, arrowSize: 5, landing: 5, gap: 2.5 });

d.layer("C-SSWR-PIPE", () =>
  d.polyline([
    [20120, 8100],
    [20358, 8132],
  ]),
);

d.layer("C-SSWR-ANNO", () => {
  const placed = drawCallouts(
    d,
    survey,
    [{ id: "mh-1", text: ["MH-1", "STA 2+40.14", "RIM 15.42"], to: [20358, 8132], style: "LABEL" }],
    { ratio: 480, as: "lines", leaderLayer: "C-SSWR-LEAD" },
  );
  // Each is { placed: true, text, leader, note, path, lengthInches } or { placed: false, code, reason }.
});

writeFileSync("plan.dxf", toDXF(d.build()));
```

Every placement gives `note`, the paragraph text's `value`, `at`, `align`, `height`, and `width`
and `style` where set, with its `box`, and `path`, the leader's points, to draw either by hand.
A later call reads the lines on `leaderLayer`, and on each layer `leaderLayers` names, as leaders,
which its own may not cross, so a second pass for the callouts that found no place is safe:

```ts
const lines = { ratio: 480, as: "lines", leaderLayer: "C-SSWR-LEAD" } as const;
const first = drawCallouts(d, survey, callouts, lines);
const missed = callouts.filter((c, k) => !first[k]!.placed);
drawCallouts(
  d,
  survey,
  missed.map((c) => ({ ...c, within: 2 })),
  lines,
);
```

A tip that a text of the file covers is `tip-on-text`, and its reason says how far the nearest
clear point is. Give `within`, in drawing units up to 1 in on paper, to let the tip land that near
`to`, as a drafter nudges a tip off a label: `to` is tried first, then points around it at twice
their offset in cost, and the placed `leader.to` and `path` hold the tip used. Where any point
along a line will do, give it as `along`. Retry a callout the search still leaves unplaced with
`within`, `maxLines`, its note split or its own `reachInches`, never drop it.

```ts
const crossing = { id: "wm-x", text: 'EX 8" WM CROSSING', to: [20367.05, 8151.9], style: "LABEL" };
// tip-on-text: "… the nearest point clear of them is about 0.63 drawing units away, …"
drawCallouts(d, survey, [{ ...crossing, within: 1.9 }], lines);
```

Place every text of the plan in one call, so each keeps clear of all the others: a callout for
each note on a leader, and a label, `kind: "label"`, for each text with none, such as a run's
length and slope or a station beside its tick. A label gives `near`, a point its box lies within
`within` of, or `along`, a path the middle of its box lies within `within` of, turned along it or
level. `nearest` keeps its middle nearer its own path than the other labels' paths; `onPath` lets
it sit on its own path's line, which may come near it but not cross it, while other lines keep
1/32 in; `maxLines` lets it break between words; `layer` draws it there. The labels are placed
first, and the callouts clear of them. A leader with no room straight or bent once is routed around
the texts with up to three bends.

```ts
const pipe: Point[] = [[20120, 8100], [20358, 8132], [20398, 8220]]; // prettier-ignore
d.layer("C-SSWR-PIPE", () => d.polyline(pipe));
d.layer("C-SSWR-STAN", () => d.line([20380.04, 8187.74], [20385.5, 8185.26]));

const run = { kind: "label", textHeight: 3.75, within: 45, nearest: true, onPath: true, maxLines: 2, layer: "C-SSWR-ANNO" } as const; // prettier-ignore

d.layer("C-SSWR-ANNO", () => {
  const placed = drawCallouts(
    d,
    survey,
    [
      { id: "mh-1", text: ["MH-1", "STA 2+40.14", "RIM 15.42"], to: pipe[1]!, within: 2.9, style: "LABEL" }, // prettier-ignore
      { ...run, id: "run-0", text: '240 LF 8" PVC @ 0.80%', along: [pipe[0]!, pipe[1]!] },
      { ...run, id: "run-1", text: '97 LF 8" PVC @ 1.00%', along: [pipe[1]!, pipe[2]!] },
      { kind: "label", id: "sta-3", text: "3+00", textHeight: 3.75, near: [20382.77, 8186.5], within: 13, layer: "C-SSWR-STAN" }, // prettier-ignore
    ],
    { ratio: 480, as: "lines", leaderLayer: "C-SSWR-LEAD" },
  );
  console.log(placed.map((p) => (p.placed ? p.id : `${p.id}: ${p.code}`)));
  // [ 'mh-1', 'run-0', 'run-1', 'sta-3' ]
});
```

A label placed is `{ kind: "label", placed: true, text, note, corners }`, its `note.at` the middle
of its box. Retry anything left unplaced, with a larger `within`, `maxLines` or its text split, in
a second call; never drop it.

The build's own warnings do not see the file drawn over; the places are held to
the checks against it, and `tsdraft render plan.ts --ratio 480 --over inputs/survey.dxf
--leader-layers C-SSWR-LEAD` holds the whole drawing to them.

## A row added to a schedule

A schedule a firm draws as text in boxes, lines or a polyline for each cell, reads as a grid:

```ts
export default editDrawing(
  { file: "../1_Model/FLOOR PLAN.dwg", sha256: "6d6f…", name: "rev-1" },
  (e, read) => {
    const window = [
      [1200, 860],
      [1900, 1110],
    ] as const;
    const f = readSchedule(read, { window }).cells.find((c) => c.text === "F")!;

    e.row(
      { window },
      {
        after: f.row,
        cells: ["G", "SINGLE HUNG", `3'-0"`, `2'-4"`, "NO", "YES", "ALUMINUM"],
      },
    );
  },
);
```

`readSchedule(read, { window, layout })` reads the schedule a window holds whole, in model space or
on a layout's paper: `columns` and `rows`, the edges its lines and the straight sides of its
polylines draw across and up and down, and `cells`, each with the row and column it starts at, how
many it spans, its box, its texts without their codes, top to bottom, and the handles of what it
holds. A merged cell, one no edge divides, is listed once. Two edges closer than a twentieth of the
smallest text are one, and an edge closes at least one cell and is joined, through the edges it
meets, to the schedule's outside: a tag, a rule or a dash inside a cell is what the cell holds. Each text belongs to the cell its middle is in, as its font measures it and as it is turned, and an
arc to the cell its middle is in.

`e.row(schedule, { after, cells })` adds a row below the row `after`, as a person does with the
leading CAD app's own commands: what lies below moves down by that row's height, what crosses the
row's bottom edge, such as the frame or a merged cell, stretches to it, and what the row draws, its
boxes, lines, circles, texts and paragraph text, is drawn again in the new row on the same layers,
in the same styles, heights, justifications and pens. Where nothing would draw a part of the row's
bottom edge or the new row's, a line in the pen of what drew that part does. `cells` holds a value for each of the row's
cells, left to right: a string, written as it reads with the codes the cell's text opens with kept,
such as its color, `""` for a cell left empty, or `undefined` for the cell's texts as they are. A
merged cell that spans more than the row grows by the new row and takes `undefined`; what it holds
moves together, keeping its place: at the top when its middle is in the cell's top third, in the
middle in its middle third and at the foot in its bottom third. A row at the foot of a merged cell
that spans more than one row is refused, since whether the new row joins the cell is not clear.
`{ before, cells }` does the same above the row, growing the grid upward. The same refusal applies
at the top of a merged cell.

Give all the insertions for one schedule in one call. In this two-column schedule, B then C go
below row 1. The second cell of the original row 2 changes as it moves down.

```ts
e.row(
  schedule,
  [
    { after: 1, cells: ["B", "OFFICE"] },
    { after: 1, cells: ["C", "HALL"] },
  ],
  { revise: [{ row: 2, cells: [undefined, "LOBBY"] }] },
);
```

Count from 0 in the original grid. A `ScheduleRow` still has a required `after` field.
Use `ScheduleInsertion` for a row that can go either before or after a template.
At one edge the list goes top to bottom, even with `before`.
Use one direction per edge and give each revised cell a value only once. An inserted row takes
its formats and any `undefined` values from the original row. In `revise`, `undefined` leaves a
cell alone and `""` clears its texts. A text revised as it moves is erased and drawn again in
its new place.

It refuses, with an `EditError`: a window that holds no grid, lines inside a schedule that make two
cells or more apart from its outside, as inside a frame drawn clear of it, a text beside the
columns in the rows' height, which no line up and down closes, a row that is not one, values that do
not match the row's cells, a value for a cell that holds no text or more than one, an entity that
ends inside the row, a kind it does not copy, and a text it cannot write where the leading CAD app
starts it: aligned, fitted, mirrored, or justified in the file's own `Standard`
when its font is not the one tsdraft measures `Standard` in; a paragraph with a mask of a true color,
and part of an ellipse. Middle text keeps its justification when the font measurements cover
the new letters. A single-line text given a value keeps its underline and overline. A
schedule's window holds at most 20,000 entities, 200,000 sides and 250,000 cells, and the space
around it at most 10,000,000 points.

## A revision: clouds, a delta and a row

A revision of a firm's sheet marks what it changed with clouds, puts the firm's delta with the
revision's number beside each, and adds the revision's row to the title block. `e.revision` declares
the revision and returns its `cloud`, `delta` and `row`:

```ts
export default editDrawing({ file: "./M-101.dwg", sha256: "9c1f…", name: "rev-2" }, (e, read) => {
  const rev = e.revision({
    number: "2",
    date: "12/01/26",
    description: "MEP COORDINATION",
    by: "AI",
  });

  e.change("4361E", { text: 'NEW RTU-2 ON 14" CURB' });
  rev.delta({ cloud: rev.cloud(["4361E"]) });
  rev.row({ layout: "M-101" });
});
```

- `rev.cloud(around, options)`, or `e.cloud`, draws a cloud around entities by handle or around
  `{ window: [corner, corner] }`. A sheet's cloud around what its viewport shows is drawn on the
  layout's paper through the viewport's view, a twisted one too, around the part the viewport shows:
  one cloud for each viewport, or the paper, that shows them apart. The sheet is the layout the
  handles are on, the one layout that shows them, or `options.layout`; with two layouts that show
  them it is refused until `layout` names one. `model: true` draws it in model space. A window is in
  the space the cloud is drawn in, so it takes `layout` or `model: true`.
- A cloud is drawn once the edit's function returns, around each entity as the edit leaves it:
  where a move puts it, a changed text at its new length, and an erased entity where it was. The
  sheet it goes on is found then too, so a line moved from what one sheet shows to what another
  shows is clouded on the other, and a cloud around a moved viewport goes where it now is. A line,
  an arc, a circle or a polyline is clouded around the part a viewport shows of it, so a diagonal
  that crosses one corner is clouded in that corner.
- `arc` and `offset` are as plotted: 3/8 in arcs 1/8 in outside what the cloud goes around, or
  10 mm and 3 mm on a sheet in millimetres. A cloud in model space scales them by the view of the
  first viewport that shows it, or else by `$DIMSCALE`. On a sheet the cloud stays inside what the
  paper draws, its border among it, and one that would go around the whole sheet is refused.
- The cloud is one closed polyline of arcs that each turn 110 degrees and bulge out, as the leading
  CAD app's `REVCLOUD` draws one, on the revision layer. The default route nudges its rectangle
  outward to clear text, including model text shown through a sheet's viewports. If a small
  nudge cannot clear the text within the sheet bounds, the original rectangle stays and
  `lintEdit` warns that it crosses text. Pass `route: rectangleRoute` to skip the nudge, or give
  your own route.
- `rev.delta(at, options)`, or `e.delta`, inserts the firm's delta block with the revision's number
  in its attribute, on the revision layer: at a point, with `layout` or `model: true`, or at
  `{ cloud }`, just outside the upper right corner of a cloud the edit draws. Its scale is that of
  the block's inserts already in the space, or else 1 on a sheet and the cloud's scale in model
  space. A file with no delta block is refused, and tsdraft draws no stand-in.
- `rev.row(where)` writes the revision's row in one of two forms. `{ grid: { window, layout } }` is
  a grid of closed cells, as `e.row` reads one: the row goes into the drawn empty row beside the last
  filled one, below it in a downward grid or above it when the numbered rows are above the heading.
  Without a drawn empty row, `e.row` adds one in the same direction. The columns are found from the
  headings, such as `NO.`, `DATE`, `DESCRIPTION` and `BY`,
  or given as `columns`. A row holds text when any cell that spans it does, merged ones among
  them. `{ titleBlock: handle }` or `{ layout }` is a title block whose attributes hold the rows,
  such as `REV1`, `DATE1`, `DESC1` and `BY1`: the row after the last numbered one is set with
  `e.change`, or the tags `tags` gives. A tag is a field's only from its start, as `REV`, `REV_NO`,
  `DATE`, `REV_DATE`, `DESC`, `DESCRIPTION`, `BY` or `INITIALS` with the row's number, so
  `NOTE1`, `SHEETNO1` and `ISSUE_DATE1` are none.
- The revision layer is `record.layer`, or the layer named for revisions, such as `G-ANNO-REVS`,
  that holds the file's own clouds, or the layer of its deltas, or else the one layer named for
  revisions. A cloud on a layer not named for revisions is no proof, as a shrub is drawn the same
  way. A file that keeps a layer for each revision takes the one whose number is the revision's.
  A file read in part takes `record.layer`, since a part not read could hold a cloud or a delta
  on another layer. The delta block is `record.delta.block`, or the block named for a delta or a
  revision that holds an attribute; its attribute is `record.delta.tag`, its one attribute, or the
  one named for a number from its start, such as `REV` or `DELTA`, and not `SHEET_NO`.

An edit makes one revision. `lintEdit` warns with `edit-revision-cloud` when a change falls
outside the revision's clouds. It checks every sheet that shows the change, each viewport
and the paper separately, or the entity's own space when no sheet shows it. A cloud on a
layer the edit turns off, freezes or keeps from plotting encloses nothing.

An added, moved or copied entity needs a cloud where it ends up, an erased one where it was,
and a changed, stretched or reshaped one in both places. For an addition the warning names
its id or its place in the additions and the sheets that need a cloud. Use `rev.cloud` with
a window around the new geometry. A cloud drawn by hand on a revision layer needs no second
cloud, but only the revision's own clouds count toward enclosing other geometry.

The revision's clouds, deltas and row need no cloud. The `Edit` records the revision number
in `revision.number`. Its optional `statements` and `rowAdditions` list the statement indices
and addition places that write the row.

It refuses, with an `EditError`: a cloud, a delta or a row before `e.revision`, a second revision,
a cloud around no handle, handles on two layouts, a handle the sheet does not show, a window with no
area or no space, a cloud that would have too many arcs or go around the whole sheet, a revision
layer or a delta block it cannot find or tell apart, a revision layer on a file read in part, the
deltas on a layer apart from the one named for revisions, a delta's number or a row's field with
two tags that could hold it,
a grid with empty rows above its heading and none filled, a row past the last numbered one
that holds text but no number, as a description carried on may, a field whose cell spans more than its row or another field's
column, a second row in one grid or title block, a title block whose revision rows are all
filled, and an argument of the wrong shape.

## Workbook review

When a change affects a table pasted from a workbook, tell the person issuing the sheets
what to update. Run `tsdraft shows plan.dxf --sheet A` and look for
`object.kind === "workbook"`. Give the frame's handle and the drawing that holds it.
The path starts at the edit file. For a frame in an attachment, use the attachment's path.
Two drawings can use the same handle.

```ts
e.stale({ file: "./plan.dxf", handle: "1A3" }, "Update the total in row 5");
e.unchanged({ file: "./notes.dxf", handle: "1A3" });
```

After `tsdraft write`, check each edit's `workbooks` in the JSON. Each appearance of a
workbook on a changed sheet has a `status` of `stale`, `unchanged` or `unanswered`. This
includes the edit's own layouts and the sheets its `sheets` names. The report gives the
frame's `file` and `handle`, the `sheet` file and `layout`, and the `box` on paper,
`[left, bottom, right, top]`. A frame seen through a viewport gives its zero-based
`viewport` index. For a link, `source` gives the stored path when known. The command
never follows it.

A stale entry carries the `note` and a `png` of the surrounding sheet with the frame
outlined and labelled. Even when the sheet picture stays the same, the report includes
explicit answers and draws the stale frames' crops. A warning names an answer no sheet
shows. A write can pass with unanswered frames. Review those, update stale workbooks
and paste them back in the CAD program before issuing the sheets. Neither call changes
the frame or recalculates its contents.

## The preview

`tsdraft render` and `tsdraft dev` take an edit file as they take a drawing file, and draw the file
it edits as it will plot after the edit, from `editedRead(read, edit)`: model space and each
layout, at the sheet's own pens, with the xrefs found beside the file. The edit of a model file
draws through each sheet its `sheets` names too, with the edited read in place of each of the
sheet's xrefs that is the file, as `<sheet's file name>/<layout>` in `outputs.layouts` with the
sheet's `file`; where two of its sheets share a file name, each is named by its path as the edit
gives it. A sheet's xrefs of model space are read by the areas its layouts show of them. A second picture, the
picture of changes, draws every entity the edit does not reach faint, each it erases dashed in red
where it was, each it moves, stretches or changes dashed in amber where it was and at full strength
where it goes, and each it copies or adds at full strength, of the file's own model space and
layouts. A
change of a layer draws every picture again.
`dev` toggles between the two with the Changes button or the C key, and serves the second at
`/drawing.svg?changes=1`. The JSON's `edit` gives each statement with its call, its handles and
its box in model space and on each sheet, and `lintEdit`'s diagnostics come with the others, each
with the call of its statement. A statement `lintEdit` gives an error for is left out of the
pictures, as `editedRead` leaves it out. A file whose SHA-256 is not the edit's is drawn as it is.

For a line, label or other entity inside a block inserted once, the statement's box follows
the insert's base point, scale and rotation. A move is still in the block's own coordinates.
The box covers the member before and after the move, on each sheet that shows either
position. Editing the insert itself covers the entire block. A block used more than once
still refuses an edit to its definition, even if the read shows only one insert.
When asking about several statements yourself, pass the result of `editedRead` as the
third argument to `statementPlace(read, statement, after)` to share the placement work.

On a layout, `inspectReadText` with `handles` reports `text-over-linework` when a named text
lies over or within 1/32 in of linework drawn on the layout itself. This uses the layout's
paper units. A paper multileader's note is also checked for overlap with text and crossings
of linework [visible through a viewport](text.md#text-as-it-plots).

`dev` keeps the read of the file and its pictures in a process of its own, as fragments, one for
each entity, and joins them after each save, leaving out what the edit erases and drawing again
only what it moves, so a save is drawn in a time in proportion to the picture, not to the read.
`editPreview`, `changesPicture` and `statementPlace` are the core's parts of it.

## The copy

`editDXF(bytes, edit, read)` makes the edited copy of a DXF of the 2018 format, `AC1032`. Each
record the edit does not change is copied as the file holds it, line ends included, so an edit that
changes nothing gives the file back byte for byte. It throws only an `EditError`:

- for bytes whose SHA-256 is not the edit's, or a `read` of other bytes;
- for a file of another format, a binary DXF, or one past the most records a document lists;
- for a statement or an addition `lintEdit` refuses, or one the file's records refuse, with
  `statement` the place of a statement in the edit.

Additions are written by the core's DXF writer at its six decimals, each space's as a drawing of
its own, and each of its records is the file's of the same name or new: entities before the end of
their space, a block at the end of `BLOCKS`, a table record before its table's end with the table's
count raised, an object at the end of `OBJECTS`, named in its dictionary, and a class at the end of
`CLASSES`. A new insert of the file's block joins the block's list of its inserts, and `$HANDSEED`
is raised past every handle added.

A copy writes each record it takes again, at its new handle, with the references the copy makes
of it and the points, angles and sizes of its transform: an entity and what follows it at the end of
its space, a block record it copies at the end of its table, with the table's count raised, its
`BLOCK`, entities and `ENDBLK` at the end of `BLOCKS`, and an object at the end of `OBJECTS`.

A record an erasure leaves out is left out with its line ends. A record a move changes keeps every
group but the values of its points, angles and sizes, each written in the fewest digits that read
back as the same number; one the file leaves out at its default, such as an insert's rotation, is
written where the edit changes it.

An editor of another format, such as DWG, is a package, as a reader is: it names its module in
its `package.json` under `"tsdraft": { "editors": { ".dwg": "./dist/edit.js" } }`, beside its
reader, and the module exports `editor`, a `FileEditor`: its read with geometry, its edit, its
structure check, its records by key and what each record links to, its owner and the handles it
refers to. `dxfEditor` is the core's own. An editor numbers a copy's records from `copyPlan(read,
edit, seed)`, which gives each copy as the read shows it and each record's handle by
`copyKey(statement, handle, of?)`, where `of` is the handle of the insert a copy is of, for a record
of an anonymous block that copy makes anew, a `*U` block's record and its attribute definitions
among them; `copyPlanOf(read, edit)` is the same plan from the read's own seed.
`isContext` tells the kind of a scale context, and `Refusals` gathers what an editor refuses of the
copies into one `EditError`. Its `read` gives a `DrawingRead` in the read format of the tsdraft it
runs with, `READ_FORMAT`, which is 1: the command takes a read in format 0 from a reader built for
an older tsdraft, but uses an editor's read as it is.

## The checks of every job

`checkEditedCopy(editor, source, read, edit, written)` runs the checks a copy passes before a write
leaves it, each against the source as it was, so a defect the firm's file already had is told from
a new one. The fifth, the changed sheets, draws the job's sheets with every copy in place, so
`tsdraft write` runs it once every copy of the job is made:

| Check          | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read-back`    | The written file reads, with no more of `unread.malformed` than the source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `structure`    | The structure check finds no defect the source does not hold. `own` counts the source's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `before-after` | Every record the edit does not reach is the source's, byte for byte, in its place. A record is gone only where the edit erases it or what owns it, and changes only where the edit moves it or what owns it, takes references to what it erases out of it, or gains references to what it adds. An edit that gives an xref a new path holds nothing else, and no other rule applies to it: a DXF's copy is the source's bytes, the whole file, with the value of the group 1 of each named xref's one `BLOCK` made the edit's path and no other byte changed; in a DWG each named xref's block record is the source's with only its path changed, byte for byte, and every other record is the source's. A new record takes a handle from the source's `$HANDSEED` on, and the header changes in its seed alone. The written file reads as `editedRead` says, to nine digits, and counts no more objects of a kind the reader does not read than the source and the new records hold. The copy is read with the blocks the edit adds, `addedBlocks`, kept apart (`ReadOptions.blocks`), so a file read in part reads them whole; one still past its limit is held to the edit's count of entities and listed in `notCompared` |
| `lint`         | `lintEdit`'s errors, those of the additions among them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `sheets`       | Each layout of the file, and of each sheet the edit names, whose picture the copies change, drawn as it plots with every copy of the job that passed the other checks in place of its source, as a PNG and a PDF, listed in `sheets`. A sheet it cannot draw fails it. For an edit that gives an xref a new path it draws nothing and passes, and the edit gives the warning `edit-xref`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

A file that does not read whole, where a read counts entities past its limit of items, is edited
with the edit's `only`: `{ areas }` of model space around what the edit works on, or `{ layouts }`
by name. A read keeps each entity that fits what is left of its limit, in the order of the file, so
an edit that changes what an entity costs, such as a text made shorter or longer, an erasure or an
addition, changes which entities the read of the copy keeps, and the two reads can differ though
the copy is right. `before-after` fails a copy whose reads differ, names the first difference, and
where either read counts past its limit, adds this as a possible cause and says to read with
`only`. `only` settles a difference in model space or a layout. Where the difference is in a
block's entities, the file's blocks are past their limit, and `only` does not change that: it
reads the blocks whole, and they spend `BLOCK_ITEMS` as they would without it.

`dxfStructure(bytes)` is the structure check of a DXF, as the leading CAD app's `AUDIT` would find a
fault: every handle once and below `$HANDSEED`, every owner and pointer, groups 330 to 369, 390 to
399, 480 and 481, naming a record, every layer naming its plot style, every entity's layer,
linetype and text or dimension style a record of its table, and a block's list of its inserts,
where the file keeps one, naming each of them. A defect names handles and names, never offsets, so
the defects of a file and of its copy compare. It never throws: groups that do not read are one
defect, `unreadable`.

## `tsdraft write`

`tsdraft write <edit file>... [--in-place] [--out <dir>] [--root <dir>] [--reader <package>]
[--timeout <ms>]` makes the edited copy of
each file the edit files name, as one job, and prints the job as JSON. `tsdraft render <edit file>
--dxf <path>` runs the same job for an edit file of a DXF, once its build has no error, and puts the
copy at the path, listed in the record of the path's folder: [`--dxf`](command.md#commands) says
how. For each edit file:

1. It loads the edit file and finds the file it names.
2. It looks for a lock beside the file: one named as it with `.dwl` or `.dwl2` for its extension,
   in any case. A lock is a warning, since a copy writes nothing of the firm's.
3. It checks the file's SHA-256 against the edit's. Another is refused: the file changed after
   the edit was planned.
4. It reads the file and makes the edit. An edit `lintEdit` gives an error for is refused. The
   file's `diagnostics` gives what `lintEdit` gives, errors first, each with the call of its
   statement: the errors of a refused edit, and the warnings of any edit, such as `edit-font`,
   which says the pictures draw a text in another font than the copy names. A warning refuses
   nothing and does not change the exit code.
5. It makes the copy and runs the first four checks of every job on what it made, in a
   process of its own, under the limits below.
6. It writes the copy to a temporary file in the folder it goes to and checks that the bytes on
   the disk are the ones the checks passed.
7. Once every edit file has been through those steps, it runs the fifth check, the changed sheets:
   each layout of each file the job edits and each sheet the edits name, drawn as it plots from the
   project and again with every copy that passed in place of its source. Each reference is found
   in the project from the path its file holds, and a file the job edits is read from its copy. An
   xref in model space is read by the areas the sheet's layouts show. The check follows those
   areas through nested attachments, combining the areas when several inserts reach the same
   xref. An xref inserted on paper or in a block is read whole. A file too large to read whole
   is read by its layouts. The blocks an edit adds and those the kept entities draw that came
   past the limit are kept apart. A layout whose two pictures differ is drawn as a PNG, 1600
   pixels wide, and plotted to a PDF, `<name>.layout-<layout>.png` and `.pdf` at its file's path
   from the root under the out folder, with a number after it where the record holds a picture of
   another file by that name, such as `A-101.dwg`'s beside `A-101.dxf`'s, and listed in the check
   of each edit whose file or sheet it is, with its `file`, `layout`, `png` and `pdf`. If a paper
   name is not in `PAPERS`, the PDF uses the read paper's units and medium rotation. A layout the
   copies cannot draw fails the check, and so does a sheet an edit names that attaches no xref
   found as its file, and a copy that holds
   more of model space where a sheet shows it than a read keeps, whose pictures could miss the
   edit. An edit that gives an xref a new path is checked in its bytes alone: this check draws
   nothing for it and passes, and its `diagnostics` give the warning `edit-xref`. Where one edit of
   the job gives a new path and another makes any other change, neither is written
   ([A new path for an xref](#a-new-path-for-an-xref)).
8. It renames each copy that passed all five to the source's path from the job's root, under
   `--out`, `out/` beside the edit files by default. The root is `--root`, or else the deepest
   folder that holds every source of the job and every sheet the edits name, so an edited sheet's
   relative path to an edited model holds among the copies. If the record names a copy there
   from another source, the write refuses it; use a different out folder or root.

A copy that fails a check is not written, and its JSON says which check and why; one that fails
one of the first four has its source drawn in its place, and its `sheets` check says it was not
run. Without `--in-place` it never writes a source's own path or a sheet's, by any path to it. It refuses two edits of
one file in one job. It keeps a record, `.tsdraft-write.json` in the out folder, of each copy and
picture it wrote and its SHA-256, a picture with the sheet it is of by its path from the out folder, and replaces a file at a copy's or a picture's path only when the
record names it with the bytes it holds: so a second run replaces its own copies, and never a file
it did not make, a copy a person changed or a link. A link at the record's path is no record. A write
saves its entries into the record as it is on the disk then, so another write into the folder keeps
its own. A picture no written copy lists is taken away, and so
is a recorded picture of a layout of the job's files that no longer changes, unless it is reached
through a link. A machine with no PNG
renderer writes nothing, and says so at once. It exits 0 when every copy was written and 2 when
any was not. A `.dwg` needs an installed package that edits it, found as a
reader is ([Which reader](command.md#which-reader)), or `--reader`. A refusal of a source says
which check made it in `refusedBy`: `sha256` for a file that changed after the edit was planned,
and with `--in-place` also `lock`, `path` and `job`, below.

### Writing into the firm's file: `--in-place`

With `--in-place`, the edited file is written into the firm's file itself, and the firm's file is
kept beside it as `<name>.bak`, as the leading CAD app keeps its last copy. The job writes every
file or none:

1. A lock beside a source refuses it before its edit runs, where without `--in-place` it is a
   warning: `refusedBy` is `lock`.
2. So does a path a rename would not write as the firm's file, `refusedBy` `path`: a link, which
   the rename would replace and leave the file it leads to as it was; one of two or more names of
   one file; a read-only file, or a folder that cannot be written; a `.bak` that is there and is no
   file, or is another file of the job; and two edits that reach one file, or one `.bak`, as
   `PLAN.dwg` and `PLAN.dxf` would, by different paths.
3. Each edit runs and its copy is checked as above, in a temporary file in the source's own
   folder, so the rename never leaves its file system.
4. Once every file of the job has passed all five checks, each source's lock and then its SHA-256
   are checked again. Then at once the source is renamed to its `.bak`, an older `.bak` removed
   first, and the copy, with the source's mode, into its place. If that second rename fails, the
   `.bak` is renamed back, and so is each file of the job already written.

A file that fails a check, or is refused, leaves every source of the job as it was, and each other
file's `refusedBy` is `job`. Each written file gives its `backup`, and `copy` is the source's own
path. The pictures of the changed sheets still go to `--out`. A drafter who opens a file in the
moment between the last check and the rename is not seen: no check on a shared folder closes that
moment, and the `.bak` keeps the file they opened. The same edit file cannot run twice in place,
since the file it was planned on is then the `.bak`.

| Limit of one edit's process                   | Default |
| --------------------------------------------- | ------- |
| The process's heap, as `--max-old-space-size` | 4096 MB |
| The time until it answers                     | 300 s   |
| The size of the file it writes                | 1 GB    |

The reads of an edit's xrefs share one deadline inside that time: the edit's end less 30 s, or
less a quarter of the edit's time when that quarter is more. Each read may take up to 120 s, and
no longer than is left until the deadline. With `--timeout` of 30 s or less the deadline has
already passed when the edit starts, so no xref is read, cached or not. A read that would have no
time, or that runs out of the shared time, is skipped, the result's `warnings` say which xref and
why, and the edit goes on without that xref's read. An xref whose read instead reaches its own
120 s limit is left out as before, with no warning.

The process runs under `prlimit --core=1:1 --cpu=<seconds> --` where there is one, as a read's
does.
The changed sheets are drawn in one more process, with the same heap and the time of one edit for
each file it draws, and each of its reads under the limits of a read.
