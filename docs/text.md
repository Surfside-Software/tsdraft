# Text

## Styles and fonts

A text style names a font, and may make its characters wider, narrower or slanted. It has no
height of its own, so each text keeps its height. Define a style once and name it on each text,
or give the definition in place of the name:

```ts
import { createDrawing, FONTS } from "tsdraft";

const d = createDrawing({ units: "ft" });
d.textStyle({ name: "NOTES", font: "Arial" });
d.textStyle({ name: "NARROW", font: "romans.shx", widthFactor: 0.8, obliqueAngle: 15 });
d.text([0, 0], "GENERAL NOTES", { height: 1, style: "NOTES" });
d.text([0, 2], "TITLE", { height: 2, style: { name: "TITLE", font: "Arial" } });
```

Every drawing has the style `Standard`, with the font `txt.shx`. A text with no `style` is in
it.

A font goes by the name the leading CAD app stores for it: the file name for an SHX font, the
typeface for a TrueType font. `FONTS` lists the fonts a style may have, and `Font` is the type of
their names:

| Kind     | Fonts                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SHX      | `txt.shx`, `monotxt.shx`, `simplex.shx`, `romans.shx`, `romand.shx`, `romanc.shx`, `romant.shx`, `complex.shx`, `italic.shx`, `isocp.shx`, `isoct.shx` |
| TrueType | `Arial`, `Calibri`, `Consolas`, `Courier New`, `Georgia`, `Segoe UI`, `Tahoma`, `Times New Roman`, `Trebuchet MS`, `Verdana`                           |

The SHX fonts are drafting alphabets that the 2025 release of the leading CAD app installs, and the
TrueType fonts come with Windows. The list is closed because that app draws text in a font it does
not have in another font, and its `AUDIT` reports nothing. A font outside the list is a compile
error where it is written as a literal, a builder error and a `lint` error.

A width factor is from 0.01 to 100, the range the leading CAD app's `STYLE` command takes. That
app's `AUDIT` reports a style with a width factor of 0 or less, of 0.0001 or of 1000000. An oblique
angle is from -85 to 85 degrees, and `AUDIT` reports a style or a text slanted further. Both
limits are judged as the number is written, with 6 decimals.

The leading CAD app slants a text after it widens it: the top of a text of height 1 lies the tangent
of the oblique angle further along the text, whatever the width factor, and a negative angle
leans it back. `toSVG` draws it so, and the drawing's extents take the lean in.

The leading CAD app sizes a TrueType font so that its capital `A` is as tall as the text's height.
In Times New Roman, Georgia and Trebuchet MS that `A` is taller than a flat capital such as
`H`, so an `H` of a text of height 1 is a little under 1 tall.

A text holds its style's width factor and oblique angle from the moment it is written. Change
a style with `textStyle()` and the files tsdraft writes change with it.

## Using a TrueType file

You can supply the regular face of a font for labels, paragraphs and
multileader notes in an existing drawing. The
[command](command.md#supplying-a-projects-fonts) looks in the project's `fonts`
folder, in the standard's `fontFiles` and on `TSDRAFT_FONTS`. In a script you give
the library the bytes yourself.

```ts
import { readFileSync } from "node:fs";
import {
  measureParagraph,
  measureText,
  pictureDrawing,
  readDXF,
  readTextFont,
  withTextFonts,
} from "tsdraft";

const face = readTextFont("notes.ttf", readFileSync("fonts/notes.ttf"));
const file = await readDXF(readFileSync("plan.dxf"), { geometry: true });
const read = withTextFonts(file, [face]);
const picture = pictureDrawing(read);
const size = measureText({ value: "LEVEL 2", height: 0.125, fileFont: face });
const note = measureParagraph({ value: "SEE PLAN ABOVE", height: 0.125, width: 1, fileFont: face });
```

Use the returned read to build, check and write the edit. Supply the faces again after
reading another file or loading a saved read from JSON. The original read stays the
same. The measurements belong to its copy, leave the global list of fonts alone and
keep no bytes. To embed the font in a PDF, give `fonts` the same bytes under
`face.family`. A browser viewing an SVG still needs the font.

The file's family and file name each have to match when present. Case and the path
before the name do not matter. The supplied face must be a static, regular TrueType
font that permits embedding a subset. A label's height is the top of a capital A.
The Windows descent sets bottom alignment. For Middle the letters themselves set
the height. A CAD program can place the ink a few font units differently. The
preview flags a label whose start it has to calculate this way. A stored start wins.

`textStartOffset` gives the first point relative to the alignment point before
rotation, or `undefined` where the text cannot be placed reliably. A missing glyph,
a control code, a space at either end of a centered value or a spacing accent in a
Middle label can prevent placement.

For paragraphs and multileader notes the file gives the advances, the bounds of
the letters at each end of the line, the descent for underlines and the heights
used to break lines and columns. Give `layoutMtext` or `measureMtext` the style
from the returned read. A font code within the note still selects its own
face. The picture lists notes laid out from a supplied file in
`notes.approximate`. The box a font stores around a letter can reach past its
visible ink. A small difference at the end of a line may move a word to the
next line. Stacks such as `\S1/2;` are estimates in a supplied face. New text
styles are still limited to `FONTS`.

## Justification

`align` places a text's point along its line, and `valign` up and down it:

```ts
d.text([50, 20], "LOT 12", { height: 2, align: "center", valign: "middle" });
d.text([100, 0], "CENTERLINE", { height: 1, align: "right" });
d.text([50, 10], "Dog", { height: 1, style: "NOTES", align: "middle" });
```

| `align`    | The point is                                    |
| ---------- | ----------------------------------------------- |
| `"left"`   | The left end of the text. The default           |
| `"center"` | Half way along the text                         |
| `"right"`  | The right end of the text                       |
| `"middle"` | Half way along the text and half way up its ink |

Use `align: "middle"` alone when the point should stay in the middle of the letters as the
words change. Omit `valign` or leave it at its default. Use `align: "center", valign: "middle"`
to keep one baseline through a row of labels with different letters.

| `valign`     | The point is                                     |
| ------------ | ------------------------------------------------ |
| `"baseline"` | On the line the letters stand on. The default    |
| `"bottom"`   | At the bottom of the letters that reach below it |
| `"middle"`   | Half way up a capital                            |
| `"top"`      | At the top of a capital                          |

tsdraft writes the point as the text's alignment point, so no width has to be estimated to
center a text or to end it at a point. The leading CAD app's "aligned" and "fit" modes, which
stretch a text between two points, are not written.

## How long a text is

`measureText` gives the length a text plots at, and the box its capitals fill:

```ts
import { measureText } from "tsdraft";

measureText({ value: "GENERAL NOTES", height: 0.125 }).length; // 1.583 in txt.shx
const { length, corners, descent, approximate } = measureText({
  value: "LOT 12",
  height: 2,
  font: "Arial",
  widthFactor: 0.9,
  obliqueAngle: 15,
  at: [50, 20],
  rotation: 30,
  align: "center",
  valign: "middle",
});
```

It takes a text's `value` and `height`, the `font`, `widthFactor` and `obliqueAngle` of its
style, and its `at`, `rotation`, `align` and `valign`. All but the first two may be left out:
the font is then `txt.shx`, the font of `Standard`. A `Text` and its `TextStyle` spread into
one object are such a text.

- `length` is how long the text is along its baseline, from where its first character starts
  to draw to where its last one ends. It is the sum of the characters' advances, less the
  blank a last character leaves after it, times the height and the width factor. Kerning is
  not counted.
- `corners` is the box of the text's capitals, turned as the text is: the start and the end of
  the baseline, then the end and the start of the line along the top of a capital. A centered
  text has its point half way along it, and a right-justified one at its end. The point of a
  text justified to its `top` is one height above the baseline, to its `middle` half a height,
  and to its `bottom` as far below the baseline as its font draws. An oblique angle leans the
  box as it leans the letters: the top lies further along by the height times the tangent of
  the angle, whatever the width factor.
- `descent` is how far below the baseline the font's letters reach, as the tail of a `g` does.
  The box leaves that out.
- `approximate` is true for an estimate. `FONT_METRICS` holds the widths of each font's
  characters from U+0020 to U+007E and from U+00A0 to U+00FF. Any other character is taken
  to be as wide as `?`. `%%d`, `%%p` and `%%c`, which the leading CAD app draws as a degree sign, a
  plus-or-minus sign and a diameter sign, each count as one character. A text with any of
  these, or with another `%%`, is measured approximately, and so is a centered or
  right-justified text that starts or ends with a space.

A capital of `txt.shx` moves the text on by its whole height, and one of Arial by about 0.9
of it, so lay out columns and break lines by `measureText`, never by a guess per character. The
drawing's extents, `toSVG` and `inspectText` all take a text's box from it.

## Text as it plots

`toSVG` starts each text where `measureText` places it, sets its `textLength`, and keeps its
spaces, so a text is as long in the picture as on paper, in any font. A text in a TrueType font
starts at its first point and is held to its characters' advances, where the leading CAD app's
PDF sets its glyphs, so a last letter whose ink reaches past its advance, as an `f` does,
stretches nothing. A text in an SHX font, which plots as strokes, starts where it starts to draw
and is held to the length it plots at. It draws the text in a CSS font family for its font, ending in a generic family for a
screen that lacks the font, at a size that makes that font's capitals the text's height: the
height itself is in the element's `data-height`. An SHX font is drawn in a generic family, as
a font whose capitals are 0.7 of its size, so on a screen an SHX text's letters have other
shapes and may be a little taller or shorter than they plot. The
[command's PNG](command.md#fonts-in-a-png) sizes each text by the typeface it draws it in.
`toSVG` draws `%%d`, `%%p` and `%%c` as the characters the leading CAD app draws for them.

`inspectText(drawing)` returns warnings about text that plots badly, which no rule of the file
forbids, so `lint` does not report them and `toDXF` writes the file all the same:

| Rule                     | The text                                                                      |
| ------------------------ | ----------------------------------------------------------------------------- |
| `text-too-small`         | Plots below 3/32 in at full size, with `checkTextSize: true`                  |
| `text-overlaps-text`     | Lies over another text, by more than a tenth of the smaller one's height      |
| `text-leaves-boundary`   | Has its point inside a closed polyline, or on it, and runs past the polyline  |
| `text-off-paper`         | Is on a layout and runs off its paper                                         |
| `text-crossed-by-leader` | Has a leader's shaft pass through it, by more than a tenth of its height      |
| `leader-crosses-leader`  | Is no text: a leader whose shaft crosses another leader's, away from its ends |

For a drawing without a standard, `inspectText(drawing, { checkTextSize: true })`
checks text on paper at 1:1 and in every viewport where it shows. It also checks
model space at `scale` when you give one. If several lines or views fall short,
one warning per entity names the smallest printed line and the height it needs.
With a standard, use `lint(drawing, { standard })` for its own minimum and roles.

With `checkLeaderTips: true`, `inspectText` and `inspectReadText` warn
`leader-tip-off-target` when an arrow misses by more than 0.05 in on paper.
Set `leaderTipTolerance` in inches to change that distance. A model arrow must
land at the given `scale` and in every viewport showing the tip. A paper arrow
can touch geometry on its layout or through a viewport. A leader with several
arrows can get a warning for each. The warning's bounds mark the tip.

By default any visible entity counts except the leader and its own note. For
example, an arrow one inch short of a switch at 1:12 can still hit the symbol
beside it. Give the switch an id to check the intended connection.

```ts
d.rect([1, -3], 6, 6, { id: "switch" });
d.leader("DISCONNECT", { style: "NOTES", at: [-12, 10], to: [1, 0], target: "switch" });
```

In an edit, or with `over`, use the file's handle for `target`. The target is a
hint for checking the source or edit preview. A reopened file has no hint.
The check follows the strokes in inserts, the outlines and filled areas of
hatches, and the boxes of letters. It ignores off, frozen and nonplotting
layers. It does not resolve individual dashes, gaps in hatch patterns, pixels
inside an image or masking by later objects.

The boundary of a text is the smallest closed polyline around its point: the border of a
sheet, the outline of a room, the cell of a table drawn as a rectangle. Four separate lines
bound nothing. A text that reaches its boundary, or the paper, may pass it by a tenth of its
height, measured square to its baseline at the top and bottom, and along the baseline at the
start and end; one wholly outside warns however narrow it is. A leader's shaft runs from its arrowhead's tip through its bends to where it meets its landing or
note, for a leader that `leader()` draws and for one a file read holds alike. It passes through
a text when it reaches more than a tenth of the text's height inside the text's box, unless it
points at that text: its tip is within a tenth of the text's height of the box of the whole
paragraph, label or cell the line belongs to, so a leader may point at any line of the note it
names. An old leader a file read holds, whose note is a text of its own, may also end in a text,
whichever text that is, and a leader never counts against its own note. Two leaders cross when
their shafts meet more than a tenth of the larger one's text height from the tip and the end of
both shafts, so two leaders
that point at one spot, or one that points at another's shaft, do not cross. The warning is on
the later leader, with `other` naming the earlier and `bounds` the crossing with that text
height around it, once for each pair. The roots of one leader never warn, whether they cross
or not. A
leader with no note of its own, as an old leader a file holds, counts its arrowhead's size in
place of its text height, and one with no arrowhead either a hundredth of its shaft's length, so
that the tenth of it is a thousandth. Each warning has `bounds`, the box of the text as it plots,
or of both texts of an overlap, or of the text and the piece of the shaft through it, in the
coordinates of its space, and `other`, which names the other text, the polyline or the leader.
`entity` is the index of the entity in model
space, or in the layout that `layout` names. For a dimension's text it is the dimension's
index. For a text an insert draws it is the insert's index, with the tag in `attribute` when
the text is one of the insert's attributes.

Only what plots is looked at: nothing on a layer that is off, frozen or set not to plot,
unless `drawNoPlot` is given, as for `toSVG`. Model space and each layout are checked separately
except for a multileader's note on paper. Each line of the note is also checked against text,
lines, polylines, circles and arcs visible through each rectangular viewport, at its scale
and twist and with its layer freezes. `text-overlaps-text` and `text-over-linework` name
the paper leader, the zero-based `viewport` in the picture and the model entity in `other`.
The bounds are on paper. A mask hides linework. Pass `warnOnScreening: true` to
`inspectText` or `inspectReadText` for a separate `text-mask-covers-linework` warning
when a mask covers a stroke, including in its margin. On a read, `viewportHandle` and
`otherHandle` name the viewport and the model entity when the file gives them handles.

A text with nothing but spaces in it is left out, so a blank attribute warns of nothing. A
text gets one warning of each rule at most in its space and one per viewport, and a leader
one for each leader it crosses. Its work is bounded: a drawing with more text and
closed polylines near each other than it checks, such as thousands of texts on one spot, gets
one `text-check-capped` warning, and what is left is not held against other texts or
polylines. So does a drawing whose inserts draw more than it walks, such as blocks nested to
draw one text millions of times, and one whose warnings would quote more text than it checks,
since each character a warning quotes counts. The warning says where it stopped, and no
entity past there is looked at. The walk of an insert
reads only what the checks look at: a text with something to draw, a dimension, a closed
polyline, an attribute, and the inserts that lead to one, so a block of linework with one label
costs two steps. It counts each block it enters and each of those it reads there, and a text by
its length. Each insert takes its first 64 steps free, and the walks of all the inserts take as
many more free as one walk of every block and xref, so a large xref placed once is checked in
full. `inspectText` takes the `xrefs` that `toSVG` takes, and like it may throw on a drawing
`lint` reports an error for.

`inspectReadText(read, { handles })` makes the same checks on a file a reader read with
`geometry`, as its picture draws it: a paragraph, an attribute, a dimension's label and a
multileader's note are all text there, and a multileader and an old leader are leaders. With
`handles`, it judges only what concerns them: a text one of them names, an overlap with one, or
a leader one of them names passing through a text, each with the `handle` of its text and the
`otherHandle` of the other text or the leader. A collision the file already has never hides one
of theirs. An insert's attribute counts as its insert, and two texts of one insert that overlap
as its block lays them out, or a text and its block's own leader or outline, are not its warning
unless `drawn` holds the insert, as one an edit adds, or `handles` names one of them itself, as an
attribute an edit changed. Two leaders that cross warn when one of them is theirs. With
`handles` and a `scale` it also gives `text-over-linework` for model text, as the next
section says, with `otherHandle` naming the earliest linework near the text. With `handles`,
a text or a leader that none of them names is held only against those
that one of them names, so a crowded sheet of the firm's costs the check little. That is how the
render of an edit file hears of the text and leaders it adds or moves landing on the firm's text
and linework, and never of the firm's own. `placeCallouts` finds places for an edit's notes that
these checks pass, as [editing.md](editing.md#callouts-placed-clear) says.

Pass the new handles as `added` to check their printed height in the edited
file. In `inspectReadText(read, { handles, added })`, only new entities in
`handles` get size warnings. An insert includes its attributes. A new text
below 3/32 in on the layout, through a viewport that shows it or at a supplied
model `scale` gets `text-too-small`. For a unitless model give `units`
or the units in `scale` so the viewport ratios use them. The render of
an edit file passes `added` and the edit's own units for you.

An added note can also get `text-smaller-than-notes` even without a known
scale. Each existing single-line text, paragraph or multileader note counts
once, by its first line. The check uses the height shared by more than half
the notes on that layer in the same space. With fewer than two notes there,
it considers all layers in that space. One example alone or a tie sets no
height. The check leaves out block labels, attributes, tables and dimensions
when comparing notes.

`inspectText(drawing, { over: { read, skipLayers } })` holds a new drawing to a file it is drawn
over and does not include, read with `geometry`, such as a survey under a plan. Model space's texts
and leaders are held against the file's texts, leaders, linework and symbols as `inspectReadText`
with `handles` holds an edit's against the file it edits, and the file's own are never held against
each other. `skipLayers` leaves layers of the file out whole, such as contours a plan lies over. A
warning about the file has `overHandle`, the handle of its entity, in place of `other`, and one of a
leader of the drawing near the file's text is on the leader. A file whose `$INSUNITS` states units
that are not the drawing's throws a `RangeError`. [`tsdraft render`](command.md#the-json) gives it
as `--over`.

`leaderLayers` names layers whose lines and open polylines are leaders, of those model space and
each layout hold themselves: each chain of them, joined end to end where exactly two ends meet as
written, is one leader, and a chain that closes on itself, as an arrowhead of three lines, is none.
An open polyline of more than 64 points, one with a bulge, and a line or polyline with a point that
is not two finite numbers are no leaders.
They then count for `text-crossed-by-leader` and `leader-crosses-leader`. Without a scale such a
leader may end in a text at either end, as an old leader may.

### Clear on paper, under a plot scale

With a `scale`, `inspectText` and `inspectReadText` warn when a line or polyline in model
space crosses a dimension's text. `text-over-linework` names the dimension and `other` the
stroke. It must reach more than a tenth of the text height into the figure's box. Breaking
a grid line around the figure clears this warning. With `handles`, the stricter clearance
below still applies to the named texts.

Give `inspectText` or `inspectReadText` the `scale` model space plots at, as `fromPaper` takes
it, and model space's text keeps 1/32 in on paper clear, as a sheet's notes must. At 1" = 20' in
a drawing in feet, `{ ratio: 240, units: "ft" }`, that is 0.625 ft, and 1/64 in is 0.3125 ft:

```ts
inspectReadText(read, { handles, scale: { ratio: 240, units: "ft" } });
```

With it, the rules above take their "too close" sense, and each warning says by how much, on
paper:

- `text-overlaps-text`: a text whose box comes within 1/32 in of another text's.
- `text-crossed-by-leader`: a leader's line, from its tip through its bends and its landing, that
  comes within 1/32 in of a text's box, its tip too. Only its own note is exempt: a multileader's,
  or the text an old leader's group 340 names, whatever its group 73 says, or else, of the texts
  that concern the caller and that no other leader has, the one whose box is nearest its end
  within that text's height. A leader of `leaderLayers` names none and has no tip of its own: its
  note is the text or paragraph the space holds itself nearest either end, never one an insert
  draws, such as the name in the symbol it starts on.
- `leader-crosses-leader`: two leaders that meet more than 1/64 in from all four of their ends,
  or run together along one line for more than 1/64 in in all.
- `text-over-linework`, with `handles`, or with `over` of the file drawn over alone: linework that
  comes within 1/32 in of a text's box: lines,
  polylines, arcs, circles, splines, ellipses and a dimension's lines, the file's and the edit's
  own, and an insert's symbol, the box around the linework its block draws, turned with the
  insert, or that linework where a side of the box is longer than 1/2 in on paper. A table's grid,
  a hatch and a leader are not linework. The text's own insert is exempt, and a mask behind a text
  hides nothing. A spline and an ellipse are held as chords within 1/2048 in on paper of them.

A paragraph's box is then one box around all its lines, which `text-leaves-boundary` holds to the
outline its point is in as well: a short line under a long one leaves the outline where the long
one does. A box comes within the gap of another, or of a line, when they are less than that apart
at their nearest, or overlap. A layout's text keeps the rules above, and without `scale` nothing
changes but for `leader-crosses-leader`, which every call gives. A ratio outside `PLOT_RATIOS`,
from 0.01 to 1,000,000, or units that are not the drawing's, throws a `RangeError`; a read file
whose `$INSUNITS` is missing, 0, or a unit tsdraft does not draw in, such as 3 for miles, is taken
to be in the scale's. An edit file gives the scale
with `ratio` in its source, which [the render](command.md#the-json) holds its text to.

## Escapes

When the leading CAD app opens tsdraft's DXF, it holds each text exactly as the drawing has
it. tsdraft escapes what DXF would otherwise read as something else: a caret,
and a backslash that starts `\U+XXXX` or `\M+NXXXX`, which that app decodes into
a character. A text `\U+00B0` reaches that app as those seven characters and not
as a degree sign. Write the character itself, `°`, to get the character.

That lasts until the leading CAD app saves the drawing, because that app does not escape these
sequences in what it writes. After it saves as DWG and opens the file again, a
text `\M+18140` holds the character U+3000. After it saves as DXF and opens
that, `\U+00B0` holds a degree sign as well. tsdraft cannot change this.
