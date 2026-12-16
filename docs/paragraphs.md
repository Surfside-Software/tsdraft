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

The note starts at the upper left corner `[1, 20]`. Its capitals are 0.1 drawing units tall and its
lines wrap at 4 units.

Omit `width` to break only at explicit line feeds and fit the box to the widest line.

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

Set `width` for **one column**. A line that would extend below its column's height moves to the top
of the next one.

Use `\N` to force a column break. In a final column that takes all remaining lines, `\N` just breaks
the line.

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

`paragraphFormat(properties)` writes a `\p` code with `x` for units of text height. In a file,
numbers start in drawing units and stay in heights after the first `x`.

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

TypeScript catches `%%c` under an explicit SHX code. Only the builder and `lint` know the style's
font.

The builder and `lint` also reject characters above U+FFFF. TypeScript template literal types keep
surrogate pairs together.

#### Unknown fonts in existing files

For measurement only, tsdraft substitutes the nearest font for an unknown `\f`. For an unknown `\F`,
it uses the surrounding SHX font or `simplex.shx`.

When [editing a firm's drawing](editing.md), replacement text can retain the original text's exact
font code. A font named only in a style gets no such allowance.

### Unsupported options and ranges

- **Tabs and spacing.** Remove unknown `\p` options, right (`tr`), center (`tc`) and decimal
  (`td`) stops, and minimum-spacing `sa`.
- **Size.** Use positive height and width factors with up to 15 digits before the decimal point.
- **Angle and alignment.** Keep the angle within ±85° and `\A` at 0, 1 or 2.
- **Color.** The maximum color index is 257. True color goes up to 16777215.
- **Codes.** Character spacing (`\T`), overline (`\O`), dimension breaks (`\X`) and code-page
  characters (`\M+NXXXX`) have no paragraph layout.
- **Stacks.** Replace lowercase parts such as `\Sx/y;`. The metrics cover digits and capitals.
  Remove underlining and strike-through from stacks.

### Column and size errors

1. Use positive column widths and heights and a nonnegative gutter. Supply an integer count or list
   length from 1 to 1,000.
2. Check that height and any width stay positive when written. The spacing factor must already be
   0.25–4 before rounding.
3. Verify `align`, `valign` and `lineSpacingStyle` against the placement options and check that
   the drawing defines the style.

Without columns, `\N` triggers a warning and breaks the line like `\P`.

## How a paragraph is laid out

Use `measureParagraph` to reserve space for the finished note. Use `layoutParagraph` for
individual runs, bars and underlines before rotation and placement.

The extents, `toSVG`, `toPDF`, `inspectText` and initial DXF view share this layout. It uses
`measureText` widths and ink bounds from `FONT_METRICS`.

Height, width, spacing, style width factor and oblique angle use the writers' six-decimal precision.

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

To stack notes, subtract your gap from the last `bottom`. Use `paragraphInStyle(paragraph, style)`
to obtain the styled input.

A blank paragraph has no `box`, zero height and `bottom` equal to the Y coordinate of `at` (zero at
the origin).

### Why a line wraps

Lines break at spaces or before tabs. A word wider than the box stays whole and extends past it. In
the rules below, `h` is the paragraph's capital height.

A **run** groups characters with the same font, face and format. Each character's advance tells the
layout how far to move the pen.

The next run starts where those advances end. If the last character's ink reaches farther, as with
an `f`, the next run starts there.

#### Check whether a word fits

1. Add the advances from the line's first point up to the next word. Ignore the left edge of the
   line's first letter.
2. Add the word's ink width. For a word containing stacks, test the part after the last stack, or
   that stack if it ends the word.
3. For slanted text, add twice the last letter's lean regardless of width factor.
4. Keep the word if the total fits the width.

Lines keep leading spaces and drop trailing spaces. The first character's left ink edge and last
character's right ink edge define the line ends.

With `"left"`, the start sits on `at`. With `"right"` or `"center"`, the end or midpoint sits there.
Width alone never moves a line.

#### Apply indents

Without a width, indents alone cannot move a line. With a width, all lines wrap at the right indent.

- On the first line, add the first-line indent to the left indent. Keep the start inside the box.
- Start later lines at the left indent.
- On an indented line or one with a tab, move a word to the next line even if it just reaches the
  full width.

#### How tabs move text

A tab wraps with the following word. After it, measure wrapping as if the line started at the
stop. The next letter's ink starts there.

**With a width**, measure stops from the box's left edge. Ignore stops at or beyond the right
indent.

1. Try the left indent, then the specified stops.
2. Take the first that puts the next letter's first point past the pen.
3. If none works, try multiples of `4h`.

**Without a width**, count the left indent and multiples of `4h` from the line's first letter. A tab
before that letter has no effect.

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

Each run uses its own height, width factor and slant. The tallest run sets the top and contributes a
third of its height below, followed by a third of the paragraph height.

Use `\A1;` to center following runs on the tallest run or `\A2;` to align their tops. After a
slanted run, allow for the lean at the top of its final capital.

These formatting changes shift the alignment reference from the ink edge to the line's first point.

- Spaces or tabs have their own format.
- The last retained character and the trailing spaces have different formats.

### Vertical spacing

Use `"at-least"` to accommodate tall characters or `"exactly"` for fixed baseline spacing. A line
whose box extends below its column starts at the top of the next column.

Each column starts one column width plus the gutter beyond the previous one. A paragraph spacing
override sets its own line box.

#### Minimum spacing

With `"at-least"`, the first line starts at the top of the box. The box ends at the bottom of the
last line's ink.

Each line takes `lineSpacing × (ascent + allowance + h/3)`. A plain line at the default spacing
takes `5h/3`.

| Term      | How to measure it                                                                                                 |
| --------- | ----------------------------------------------------------------------------------------------------------------- |
| Ascent    | How far letters reach above the baseline, at least `h` for ordinary capitals. An `Å` or a stack can reach higher. |
| Allowance | One third of the tallest run's height. Use zero if a stack reaches higher than every run.                         |

#### Fixed baselines

With `"exactly"`, the first baseline sits `h` below the box top. Each subsequent baseline sits
`lineSpacing × 5h/3` lower regardless of content. The box ends `h/3` below the last baseline.

#### Paragraph spacing overrides

A factor `f` sets the distance between line tops to `f × 5/4 × (ascent + allowance)`. For ordinary
capitals at factor 1, this is `5h/3`.

The box extends below the last line's top by the smaller of that distance and `ascent + allowance`.

An exact value `v` sets each baseline `v` below its line's top. The next line starts `5v/3` lower.

The box ends `2v/3` below the last baseline, less `4/3` of any excess of `v` over `h`.

#### Space between paragraphs

- `before` adds space above the first line, even in the first paragraph. A positive value reserves
  at least `h/4`.
- `after` adds space before the next paragraph. It has no effect at the top of a column.

Once a `\p` code includes `x`, subsequent codes also use text heights.

### Fonts and bars

The style's width factor scales everything along a line. Bold runs use the bold face's own widths
and ink.

In TrueType, multiply the first letter's bottom by the tangent of the oblique angle to find the
shift at the start. Multiply the ascent by that tangent for the end.

#### Underlines and strike-throughs

An underline spans the run from the first character through the final character's advance. Across a
tab, it runs from the pen to the stop.

| Stroke             | Position                 |
| ------------------ | ------------------------ |
| TrueType underline | At the font's descent    |
| SHX underline      | `h/5` below the baseline |
| Strike-through     | `h/2` above the baseline |

#### Fractions and other stacks

Center both parts of a fraction on a bar as wide as the wider part's ink. The font sets the gap from
a stack to the next character.

| Part or code | Position                                                             |
| ------------ | -------------------------------------------------------------------- |
| Numerator    | Starts at the top of the stack with its baseline `h/6` above the bar |
| Denominator  | Starts `h/6` below the bar and shares the line's baseline            |
| `^`          | Left-aligns the parts without a bar                                  |
| `#`          | Draws a slash between the parts                                      |
| Superscript  | Sits `h/3` up over a space                                           |
| Subscript    | Sits on the baseline under an empty top                              |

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

`toSVG` emits a `data-paragraph` group with separate runs for stack parts and pen lines for
underlines, strike-throughs, bars and slashes.

- TrueType uses the starting point and advances.
- SHX uses the laid-out endpoints.
- Bold runs use `font-weight="bold"` and the bold capital height from `capHeightOf(font, true)`.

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
