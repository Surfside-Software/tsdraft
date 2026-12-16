# Paragraphs

Use `d.paragraph` for a note that wraps, a multiline callout or a block of specifications. CAD
stores it as one `MTEXT` object you can select, move and edit. Use `d.text` for a single line that
never wraps.

**Requires R2018.** TypeScript and `lint` both reject paragraphs in R12.

## Placing a paragraph

```ts
d.paragraph("ALL WORK SHALL COMPLY WITH THE CODES IN FORCE.", {
  at: [1, 20],
  width: 4,
  height: 0.1,
});
```

This note starts at the upper left corner `[1, 20]`. Its capitals are 0.1 drawing units tall and
its lines wrap at 4 units. Omit `width` to break only at explicit line feeds and fit the box to
the widest line.

| Option             | How it places the note                                                          | Default                                |
| ------------------ | ------------------------------------------------------------------------------- | -------------------------------------- |
| `align`            | Horizontal anchor and line alignment. Choose `"left"`, `"center"` or `"right"`. | `"left"`                               |
| `valign`           | Vertical anchor at `at`. Choose `"top"`, `"middle"` or `"bottom"`.              | `"top"`                                |
| `height`           | Capital height                                                                  | 0.125                                  |
| `rotation`         | Degrees counterclockwise around `at`                                            | 0                                      |
| `lineSpacing`      | Spacing factor from 0.25 to 4                                                   | 1                                      |
| `lineSpacingStyle` | Minimum spacing or fixed baselines                                              | `"at-least"` or explicitly `"exactly"` |

Supply a defined text style or its definition in `style`. The layout and both writers use
`paragraphDirection` for the line direction, with rotation normalized to one turn and rounded to
six decimals.

### Columns

```ts
d.paragraph(notes, { at: [1, 20], width: 3, columns: { count: 2, height: 6 } });
d.paragraph(notes, { at: [1, 12], width: 3, columns: { height: 6 } });
d.paragraph(notes, { at: [1, 4], width: 3, columns: { heights: [6, 4] } });
```

Set `width` for **one column**. A line that would extend below its column's height moves to the
top of the next one. Use `\N` to force a break. In a final column that takes all remaining lines,
`\N` just breaks the line.

| `columns`           | What happens when the text runs long                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `{ count, height }` | The last column extends past its height. The box reserves space for every column, even empty ones.                             |
| `{ height }`        | Adds as many columns of that height as needed.                                                                                 |
| `{ heights }`       | Fills the given heights in order and adds one column for the rest. Only heights reached by the text survive a file round trip. |

- **Gap.** Set `gutter` in drawing units. It defaults to five times the text height.
- **Anchor.** `align` and `valign` apply to each column separately. With `valign: "bottom"` each
  last line ends at the height of `at`.
- **Inspect.** `layoutParagraph` returns the boxes in `columns` and a `column` for each line.

### Other entity options

Paragraphs also take `id`, `linetype` and `lineweight`. Under a standard you can use a `pen`. Name
a `role` for height and style, plus the `view` in model space.

## The value

### Write and read line breaks

| Where                 | How to represent a break                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `paragraph()`         | A line feed outside an inline code becomes `\P`.                                                                       |
| Drawing built as data | Use `\P`. `lint` rejects bare line feeds.                                                                              |
| File from CAD         | A bare line feed lays out like `\P`. A stored `\P` reads back as `\P`.                                                 |
| Edit                  | `{ replace: [from, to] }` preserves existing line feeds. A whole new value replaces them along with the original text. |

### Breaks, escapes and groups

Use these `MTEXT` codes inside the value. To draw an input string literally, pass it to `plain`.

| Code             | Draws                                                                 |
| ---------------- | --------------------------------------------------------------------- |
| `\P`             | A paragraph break                                                     |
| `\N`             | A paragraph break that starts the next column                         |
| `\~`             | A space the line does not break at                                    |
| `\\`, `\{`, `\}` | A backslash and a brace                                               |
| `{` and `}`      | A local formatting group. Changes end at `}`. Nest at most 16 groups. |

### Character formatting

| Code              | Draws                                                                            |
| ----------------- | -------------------------------------------------------------------------------- |
| `\L` and `\l`     | Underline on and off                                                             |
| `\K` and `\k`     | Strike-through on and off                                                        |
| `\H0.2;`, `\H2x;` | The height of the characters after it, in drawing units or times the last        |
| `\W0.8;`          | Their width factor, in the place of the style's                                  |
| `\Q15;`           | Their oblique angle in degrees, -85 to 85, in the place of the style's           |
| `\A0;` to `\A2;`  | Baseline, center or top of line                                                  |
| `\C1;`            | Color index. `\C0;` is ByBlock and `\C256;` is ByLayer. See [Colors](colors.md). |
| `\c255;`          | True color with blue first. 255 gives red with no effect on layout.              |
| `\fArial\|b1;`    | TrueType member of `FONTS`, bold with `b1`. `i0`, `c` and `p` pass through.      |
| `\Fromans.shx;`   | SHX member of `FONTS`                                                            |

### Stacks, symbols and tabs

| Code                 | Draws                                                                    |
| -------------------- | ------------------------------------------------------------------------ |
| `\S1/2;`             | A fraction stacked over a level bar                                      |
| `\S1#2;`             | A fraction stacked beside a slash                                        |
| `\S+0.1^-0.2;`       | Two parts stacked with no bar, as a tolerance                            |
| `\S2^ ;` and `\S^2;` | A superscript and a subscript                                            |
| `%%d`, `%%p`, `%%c`  | A degree sign, a plus-or-minus sign and a diameter sign                  |
| `\U+XXXX`            | The character of that code point                                         |
| A tab                | A move to the next tab stop                                              |
| `\pxi-3,l3,t3;`      | The indents, tab stops, justification, room and spacing of the paragraph |

Other `%%` sequences draw literally. For example, `100%%%` draws three percent signs, while `%%%d`
draws a percent sign followed by a degree sign.

Stack digits or uppercase letters with `.`, `,`, `+` or `-`. Parts stay as tall as the surrounding
text. Use spaces alone below a superscript or an empty top above a subscript.

### Write formatting with helpers

```ts
import { bold, list, plain, stack, subscript, superscript, underline } from "tsdraft";

d.paragraph(
  `${bold("GENERAL NOTES", "Arial")}
1. ${underline("VERIFY")} ALL DIMENSIONS IN THE FIELD.
2. GAP 3${stack("1", "2")}", AREA 12 FT${superscript("2")}.
3. OWNER: ${plain(owner)}`,
  { at: [1, 20], width: 4, height: 0.1 },
);
```

| Helper                                 | Result                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `underline(text)`                      | Underlined group                                                                                           |
| `bold(text, font)`                     | Bold TrueType face from `FONTS`, measured with its own widths. The code names its font.                    |
| `stack(top, bottom, divider)`          | Horizontal bar by default (`"/"`), slash (`"#"`) or no bar (`"^"`)                                         |
| `superscript(text)`, `subscript(text)` | Raised or lowered part                                                                                     |
| `plain(text)`                          | Escapes backslashes and braces. Replaces the second percent sign in `%%d`, `%%p` and `%%c` with `\U+0025`. |

### Start a list and reset the indent

`list(items, { marks, subMarks, indent })` writes a mark, a tab and text for each item. It joins
the paragraphs with `\P`.

- Pass a string for one item or `{ text, items }` to add a second level.
- Choose `"1."`, `"1)"`, `"A."` or `"a."`. Defaults are `"1."` for `marks` and `"A."` for
  `subMarks`.
- `indent` defaults to three text heights. Each level adds the same hanging indent.

A `\p` code affects its entire paragraph and all following paragraphs until another code changes
it. **Reset the list settings** with `paragraphFormat({ indent: 0, left: 0, tabs: [] })` before
the next note.

```ts
d.paragraph(
  `GENERAL NOTES\\P${list([
    "VERIFY ALL DIMENSIONS IN THE FIELD.",
    {
      text: "DO NOT SCALE THE DRAWINGS.",
      items: ["USE THE DIMENSIONS SHOWN.", "ASK THE ENGINEER."],
    },
  ])}\\P${paragraphFormat({ indent: 0, left: 0, tabs: [] })}END OF NOTES`,
  { at: [1, 20], width: 4, height: 0.1 },
);
```

### Paragraph formatting

`paragraphFormat(properties)` writes a `\p` code. The helper includes `x` for units of text
height. Without it, numbers in a file start in drawing units. After the first `x` they stay in
heights.

| Property                  | Meaning                                                                           | Reset in a file              |
| ------------------------- | --------------------------------------------------------------------------------- | ---------------------------- |
| `indent`, `left`, `right` | First line relative to left indent, then left and right indents                   | `i*`, `l*`, `r*`             |
| `tabs`                    | Stops from the left of the box, `[]` for none                                     | `t` or `t*` for defaults     |
| `justification`           | `"left"`, `"center"`, `"right"`, `"justified"` or `"distributed"`                 | `q*` for inherited alignment |
| `before`, `after`         | Extra room before and after                                                       | `b*`, `a*`                   |
| `spacing`                 | `{ style: "m", value }` for a factor or `{ style: "e", value }` for exact spacing | `s*`                         |

## What `lint` refuses

The builder checks at runtime. TypeScript catches many errors in literal values sooner. For
formatting errors, start with the code named in the message.

### Syntax

- A `{` that is never closed, a `}` that closes nothing, and groups nested more than 16 deep.
- A code tsdraft does not know, such as `\Z`, and a backslash at the end of the value.
- A code with no `;` to end it, such as `\fArial` with nothing after it.

### Fonts and characters

| Problem                           | How to fix it                                                                                                  |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Unknown `\f` or `\F` font         | Choose a member of `FONTS`.                                                                                    |
| Italic (`\f...\|i1;`) or bold SHX | Remove italic. For bold, select a TrueType face.                                                               |
| Repeated or unknown option        | Use `b0` or `b1`, `i0`, and `c` or `p` followed by digits. Avoid conflicting settings like `\fArial\|b1\|b0;`. |
| `%%c` in SHX                      | Use TrueType for the diameter sign `Ø`. The narrower SHX symbol measures approximately when read.              |
| Invalid character                 | Remove U+0000–U+001F except tab, U+007F, characters above U+FFFF and private-use U+E800–U+E8FF.                |

**When a check runs.** TypeScript detects `%%c` in the scope of an explicit SHX code. Only the
builder and `lint` know the style's font and reject characters above U+FFFF. Template literal
types keep a surrogate pair together.

**Existing files.** For measurement only, an unknown `\f` uses the nearest font. An unknown `\F`
uses the surrounding SHX font or `simplex.shx`. A replacement value can retain a file text's exact
font code. A font in a style alone gives no such allowance. See
[Editing a firm's drawing](editing.md).

### Unsupported options and ranges

- **Tabs and spacing.** Remove unknown `\p` options, right (`tr`), center (`tc`) and decimal
  (`td`) stops, and minimum-spacing `sa`.
- **Numbers.** Use positive height and width factors with up to 15 digits before the decimal
  point. Keep angle within ±85°, `\A` at 0, 1 or 2, color index at most 257 and true color at
  most 16777215.
- **Codes.** Character spacing (`\T`), overline (`\O`), dimension breaks (`\X`) and code-page
  characters (`\M+NXXXX`) have no paragraph layout.
- **Stacks.** Replace lowercase parts such as `\Sx/y;`. The metrics cover digits and capitals.
  Remove underlining and strike-through from stacks.

### Column and size errors

1. Supply a positive width for columns, nonnegative gutter and positive column heights. Use an
   integer count or list length from 1 to 1,000. Without columns `\N` warns and breaks the line
   like `\P`.
2. Check that height and any width stay positive when written. The spacing factor must already be
   0.25–4 before rounding.
3. Verify `align`, `valign` and `lineSpacingStyle` against the placement options and check that
   the drawing defines the style.

## How a paragraph is laid out

Use `measureParagraph` to reserve space for the finished note. Use `layoutParagraph` for
individual runs, bars and underlines before rotation and placement.

The extents, `toSVG`, `toPDF`, `inspectText` and initial DXF view use the same layout. Inputs use
the writers' six-decimal precision for height, width, spacing, style width factor and oblique
angle. The calculation draws on `measureText` widths and the ink bounds in `FONT_METRICS`.

```ts
const { lines, corners, frame } = measureParagraph({
  value: "ALL WORK SHALL COMPLY WITH THE CODES IN FORCE.",
  height: 0.1,
  width: 1.5,
  font: "Arial",
});
```

**Check the example.** The 1.5-unit-wide note wraps into three lines in Arial. Its frame spans the
full width. Its ink occupies a different box.

| Return value | What to use it for                                         |
| ------------ | ---------------------------------------------------------- |
| `lines`      | Capital boxes for lines that draw characters               |
| `corners`    | Corners enclosing everything drawn                         |
| `frame`      | Box placed by `align` and `valign`                         |
| `box`        | `[left, bottom, right, top]` enclosing the rotated corners |
| `height`     | Extent along the drawing's Y axis                          |

To stack notes, subtract your gap from the last `bottom`. A blank paragraph has no `box`, zero
height and `bottom` equal to the Y coordinate of `at` (zero at the origin). Use
`paragraphInStyle(paragraph, style)` to obtain the styled input.

### Why a line wraps

In the rules below, `h` is the paragraph's capital height.

- A run is characters of one font, face and format, set by their advances. The next run starts
  where the last one's advances end, or where its last character's ink ends where that is further,
  as after an `f`.
- A line starts at the left of its first character's ink and ends at the right of its last one's.
  It keeps the spaces it starts with and drops those it ends with. `"left"` puts that start on
  `at`, `"right"` that end, and `"center"` the middle of the two: the width moves no line.

- **Breaks.** A line breaks at a space or before a tab. It keeps the next word if the advances
  before it plus its ink fit the width, measured from the line's first point. Ignore the left edge
  of the first letter. A word wider than the box stays whole and extends past it.
- **Stacks and slant.** For a word with a stack, test the part after the last stack or the final
  stack if it ends the word. Leaned text adds twice the last letter's lean, regardless of width
  factor.
- **Indents.** With a width, the first line adds the first-line indent to the left indent, clamped
  to the box. Later lines start at the left indent and all wrap at the right indent. A word
  reaching the full width leaves an indented line or one containing a tab. Indents alone cannot
  move a line without a width.

#### How tabs move text

A tab wraps with the following word. After it, measure wrapping as if the line started at the
stop. The next letter's ink starts there.

| With a width                                                                                                                                                                                             | Without a width                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| From the box's left edge, try the left indent and specified stops. Use the first that puts the next letter's first point past the pen, then multiples of `4h`. Ignore stops at or past the right indent. | Count the left indent and multiples of `4h` from the line's first letter. A tab before that letter has no effect. |

#### Alignment and justification

- **Left, center and right.** Align between the line start and right indent or about `at` without
  a width. A paragraph's justification can override `align`.
- **Justified.** Expand spaces after the last tab equally to reach the right indent. Use `align`
  for the last line.
- **Distributed.** Expand gaps between letters or stacks after the last tab on every line. Center
  without a width or if the line overflows.
- **Overflow.** Leave over-wide lines unexpanded. Expanded lines use separate runs for each word
  and space or each letter.

#### Mixed formatting on one line

Each run uses its own height, width factor and slant. The tallest run sets the top and contributes
a third of its height below, followed by a third of the paragraph height. Use `\A1;` to center
following runs on the tallest run or `\A2;` to top-align them.

After a slanted run, allow for the lean at the top of its final capital. Position a line by its
first point instead of ink when spaces or tabs have their own format or when the last retained
character differs in format from trailing spaces.

### Vertical spacing

- In columns, a line starts the next column when its box reaches below its column's height: its
  ink with `"at-least"` spacing, `h/3` below its baseline with `"exactly"`, and the box of the
  paragraph's own spacing. It stands at the column's top as a first line does, and the next column
  is the width and the gutter further along.
- With `"at-least"` spacing, each line takes `lineSpacing` times its ascent, a third of the height
  of what reaches highest, and `h/3`. Its ascent is how far its letters reach above the baseline,
  at least `h`, as an `Å` or a stack reaches further: a plain line takes `5h/3`. The first line's
  top is the top of the box, and the box ends at the bottom of the last line's ink.
- With `"exactly"`, the first baseline is `h` below the top of the box and each next one
  `lineSpacing` times `5h/3` below it, whatever the lines hold, and the box ends `h/3` below the
  last.
- **Paragraph override.** A spacing factor `f` uses `f` times 5/4 of the ascent and the third of a
  height beneath it. For ordinary capitals at factor 1, this is `5h/3`. The bottom stays within
  that distance from the last line's top.
- **Exact override.** With value `v`, place the baseline `v` below the top and the next line
  `5v/3` below. The box ends `2v/3` below the last baseline, less `4/3` of the excess of `v` over
  `h`.
- The room before a paragraph comes before its first line, the first paragraph's too, and is a
  quarter of a height at least; the room after one comes before the next, and not at the top of a
  column. Once a `\p` code has `x`, the numbers of each code after it are in heights too.

### Fonts and bars

- The style's width factor scales everything along a line. In a TrueType font its oblique angle
  moves where a line starts by its first letter's bottom, and where it ends by its ascent, times
  the angle's tangent.
- An underline runs from a run's first character to the end of its last one's advance, and through
  a tab from the pen to the stop, at the font's descent in a TrueType font and `h/5` below the
  baseline in an SHX font. A strike-through runs `h/2` above it.
- A bold run is in its font's bold face, with that face's own widths and ink.
- **Fraction.** Center both parts on a bar as wide as the wider part's ink. The numerator starts
  at the top of the stack with baseline `h/6` above the bar. The denominator starts `h/6` below
  and shares the line's baseline.
- **Other stacks.** Use `^` for left-aligned parts without a bar, `#` for a slash between parts. A
  superscript sits `h/3` up over a space. A subscript sits on the baseline under an empty top. The
  font sets the gap to the next character.

### When measurements are estimates

Check `approximate` before relying on a tight fit. It can be true in these cases.

- Unknown codes, characters outside the metrics, or a font outside `FONTS`.
- SHX slant, `%%c`, justified or distributed SHX text, or stacked TrueType text outside Arial.
- Negative indents or room, unordered tab stops or a `\p` size above `1e15` drawing units, where
  the value is capped.
- Paragraph spacing factor outside 0.25–4 or exact spacing at or below zero.

Run `inspectText` to check individual lines for text collisions, crossing the outline they start
in or extending off the paper.

## In the picture and the plot

**SVG.** `toSVG` emits a `data-paragraph` group with separate runs for stack parts and pen lines
for underlines, strike-throughs, bars and slashes. TrueType uses the starting point and advances.
SHX uses the laid-out endpoints. Bold runs use `font-weight="bold"` and the bold capital height
from `capHeightOf(font, true)`.

**PDF.** Supply the bold file under the key from `boldFontKey`, for example
`{ "Arial Bold": bytes }` in `fonts`. Otherwise `toPDF` falls back to Helvetica-Bold, Times-Bold
or Courier-Bold.

**CLI.** `tsdraft render` and `tsdraft dev` look beside the regular file for the bold filename
listed in `FONTS`, such as `arialbd.ttf`.

## Reading

`readDXF` reads the `MTEXT` point, height, width, attachment, rotation, style, value and line
spacing settings. For columns, it reads the trailing embedded object and uses `width` for each
column.

- **Rotation.** Prefer the direction in groups 11 and 21. The fallback reads group 50 in degrees
  as CAD does, despite radians in the DXF Reference. tsdraft writes the direction.
- **Layout.** `layoutMtext(mtext, style)` and `measureMtext` use the nearest member of `FONTS`. A
  substitute font or an unsupported code marks the result approximate.

See [Reading drawing files](reading.md) for the rest.

## Not yet

Character spacing (`\T`), overlines, lowercase stacks, right, center and decimal tab stops, and
right-to-left column flow are unsupported. For paragraph attributes, see
[Blocks](blocks.md#attributes-of-paragraph-text).
