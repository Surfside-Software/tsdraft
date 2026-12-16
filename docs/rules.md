# Rules

Find the `rule` in a diagnostic, then check its `severity`, `item` and `call`. See the
[README](../README.md#checks) for where checks run.

| Report                                      | What to do                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| [File error](#errors)                       | Fix the value before writing DXF.                                                  |
| [Warning](#warnings)                        | Inspect the result. **`check-capped` blocks export** because checks stopped early. |
| [Standard diagnostic](#a-drawings-standard) | Check the firm's standard and the discipline supplied to `lint`.                   |

For a refused option, look up the method with `tsdraft docs`. For example, `tsdraft docs d.leader`
lists supported leader options. A misspelled top-level key can trigger `unknown-option` even if
supplied through a variable.

## Numbers

Check the value **after rounding to six decimals** for DXF and SVG. A positive size that rounds to
zero fails. A line that collapses to a point produces a warning.

Keep magnitudes below 1e100. The leading CAD app reads two exponent digits from DXF and can
silently interpret `1e+100` as `1e+10`.

## Errors

### Layer names and colors

- Layer names cannot be empty, start or end with a space, or contain a line break or any of
  ``< > / \ " : ; ? * | = ` ^ ,``. R12 names have the tighter limits in the
  [DXF versions](../README.md#dxf-versions) table.
- Layer names cannot contain the other characters the leading CAD app refuses in a name. It
  discards the drawing over any of them, and they are listed under
  [Layer name characters](layer-names.md#layer-name-characters).
- `wall` and `WALL` are the same layer, as in CAD. The first spelling is kept. tsdraft compares
  names the way the leading CAD app does, which is not the way JavaScript does: see
  [Layer names and case](layer-names.md#layer-names-and-case).
- Layer colors are whole numbers from 1 to 255.

### Sizes and single-line text

- Radii, text heights and rectangle sizes are greater than 0, and large enough not to be written
  as 0. Anything from 0.000001 up is safe. The leading CAD app gives text of height 0 its default
  height.
- Text is a single line. It cannot contain emoji or other characters above U+FFFF, because the
  leading CAD app cannot read them from DXF, or the private-use characters U+E800 to U+E8FF, which
  that app replaces.
- Coordinates, sizes and text rotations are under 1e100 in size, because the leading CAD app reads
  only two exponent digits from DXF.

### Polylines and arcs

- A closed polyline has one side per point. An open one has one fewer. Give one bulge or one width
  pair per side when setting those lists.
- Use a single width or per-side widths. Keep all widths nonnegative. CAD treats a negative
  constant width as zero but can keep a negative per-side width without an `AUDIT` error. See
  [Polylines](polylines.md#checks).
- Arc angles normalize from 0 up to 360, so −90 becomes 270. Within 0.000001° of a full turn, use
  a circle. Equal written angles produce a zero-length arc.

### Paragraph text

For a `paragraph` error, use R2018 and check the
[paragraph rules](paragraphs.md#what-lint-refuses).

| Check      | Requirement                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| Size       | Positive written height and width when set. Line spacing factor 0.25–4.                                            |
| Codes      | Close braces within 16 levels. Use supported codes and terminate with `;` where required.                          |
| Font       | A member of `FONTS`. Bold requires TrueType. Italics are unsupported.                                              |
| Characters | Use the CAD ranges for height, width, slant, placement and color. Character spacing and overlines are unsupported. |
| Stacks     | Digits, capitals, spaces and `.`, `,`, `+` or `-`. Remove underlining or strikethrough before a stack.             |
| Columns    | Provide width plus count and height, a height alone or individual heights. A `\N` without columns warns.           |

### Images and underlays

Both require R2018. Supply a nonempty path relative to the drawing folder without `* ? < > | : "`.
Absolute paths can break on another machine.

- [Image](images.md#what-lint-refuses). All uses of a file must give the same actual `pixels`, two
  integers from 1 to 2,147,483,647. Written width and height must stay positive.
- [Underlay](underlays.md#what-lint-refuses). Use a page number string starting at `"1"`. Both
  `pageSize` values must stay positive. Use integer fade from 0 to 80 and contrast from 20 to 100.
- **Clipping.** Provide opposite corners of a nonempty rectangle aligned to the image or page, or
  a polygon with at least three distinct points. Limit the clip to 10,000 points. `invertClip`
  requires a clip.

### Hatches, wipeouts and masks

See [Fills, wipeouts and masks](fills.md) for R2018 examples.

| Object                     | Check                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `hatch`                    | At least one loop with three points or two joined by an arc. Supply one bulge per side if set.              |
| `wipeout`                  | At least three points that remain noncollinear when written. Sides cannot cross. `wipeoutFrame` is boolean. |
| Paragraph or leader mask   | Boolean or `{ color?, offsetFactor? }`. Color index 1–256, factor 1–5. Paragraphs must have no columns.     |
| Dimension style `textMask` | Boolean or `{ color }`                                                                                      |

#### Hatch patterns

For `hatch-pattern`, check both the definition in `patterns` and the placed
[pattern](fills.md#patterns).

1. Use a linetype-compatible name, a single-line description and 1–32,767 lines. Case-insensitive
   duplicates trigger `duplicate-hatch-pattern`. The hatch uses the first match.
2. Each line needs finite angle, base point and offset below 1e100. The across-line offset must
   stay nonzero at six decimals. Supply at most 32,767 dash values below 1e100. They cannot all be
   zero.
3. Choose a name other than `SOLID` or supply `spacing`. Omit `pattern` for a solid fill. Use
   `crossed` only with spacing.
4. Keep `scale` and `spacing` positive after rounding, `angle` and `origin` finite, and every
   placed number below 1e100. The loop box can span at most 1,000,000 pattern lines.

#### Hatch gradients

For `hatch-gradient`, remove `pattern` and any unknown fields. Choose a `name` from
`GRADIENT_KINDS`, a finite `angle` below 1e100 and a boolean `centered`.

Supply two `colors` or one `color` with `tint` from 0 to 1. Each RGB triple needs whole numbers
from 0 through 255. See [Gradients](fills.md#gradients).

### Ellipses, splines and points

Use R2018. Check values after rounding. See [Ellipses and splines](curves.md#checks) and
[Points](points.md#checks).

- **Ellipse.** Ratio above 0 and at most 1. Major axis different from `[0, 0]`. Supply both arc
  parameters or neither. Parameters must be distinct from 0 up to 360.
- **Fit spline.** At least two points, or three when closed. Adjacent points must differ. Tangents
  cannot be `[0, 0]`. Omit tangents for closed splines.
- **Control spline.** Whole degree from 1 to `SPLINE_DEGREE_MOST`. Supply at least degree plus one
  control points. If weighted, give one positive weight per control point. A closed curve must
  return to the same point and direction.
- **Knots.** Count control points plus degree plus one. Use a nondecreasing sequence with a
  positive drawn interval. Maximum `SPLINE_ITEMS` (32,767) knots.
- **Point.** Finite coordinates, rotation from 0 up to 360. Use `"dot"`, `"none"`, `"plus"`,
  `"cross"` or `"tick"` with a size or percent above zero as written and below 1e100.

### Linetypes

[Linetype names](layer-names.md#linetype-names) follow layer naming and comparison rules. Use a
defined linetype, `Continuous`, `ByLayer` or `ByBlock`. An unknown linetype can invalidate the
drawing. A layer itself cannot use `ByLayer` or `ByBlock`.

#### Define the name

- A first reference to `DASHED`, `HIDDEN`, `CENTER`, `PHANTOM`, `DASHDOT` or `DOT` defines it if
  missing.
- For a custom literal, set `linetypes` in `createDrawing` or keep the builder returned by
  `d.linetype(definition)`. A later call cannot update the type of an earlier variable. Dynamic
  names are checked at runtime.
- Use `linetype: FENCE` to define a pattern on first use. Subsequent inline definitions must match
  its pattern and description. Call `linetype()` to change it.
- Under a standard, choose one of its linetypes. Reserve `Continuous`, `ByLayer`, `ByBlock` and
  spellings `AUDIT` considers identical, including `Conti` plus a soft hyphen plus `nuous`.

#### Check the pattern and marks

| Part        | Requirement                                                                                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pattern     | No lengths for solid, otherwise 2–12. `AUDIT` flags a single length. More than 12 can invalidate the drawing.                                                                                   |
| Length      | Use 0 for dots. A dash or gap must survive rounding. A magnitude of 0.000001 or more is safe. Keep the sum of absolute lengths below 1e100.                                                     |
| Description | One line of permitted text, at most 249 characters before CAD truncation                                                                                                                        |
| `marks`     | Order by `after`, at most one per pattern length end. Marks and polyline `linetypeGeneration` require R2018.                                                                                    |
| Text        | At least one character in a defined text style, default `Standard`, and a positive written height. Allow 256 characters total including one extra per text (512 bytes in DWG).                  |
| Shape       | `glyph` must be an integer from 1 to 65535 in a named shape file. `parseLinetypes` resolves names to numbers when given the file. Scale must stay nonzero. Negative scale turns the shape 180°. |
| `orient`    | `relative`, `absolute` or `upright`                                                                                                                                                             |

### Text styles and alignment

- A text style has one of the fonts in `FONTS`: an SHX font by its file name, such as `txt.shx`,
  or a TrueType font by its typeface, such as `Arial`. They are fonts the 2025 release of the
  leading CAD app or Windows installs. That app draws text in a font it does not have in another
  font, and its `AUDIT` reports nothing.
- Text style names follow the rules of layer names, and are compared the same way: `notes` and
  `NOTES` are one style. The leading CAD app discards a drawing over a style name it refuses, and
  its `AUDIT` reports the pairs of style names it reports for layers.
- A text can only name a style the drawing defines, or `Standard`. The leading CAD app puts a text
  that names a style it does not have in `Standard`, and reports nothing.
- `Standard` is in every drawing and cannot be defined. The leading CAD app keeps the first style
  of a name and skips a second.
- A text given a style definition, not a name, must give the font, width factor and oblique angle
  the drawing already has for that name, if it has it. `textStyle()` changes a definition.
- A style's width factor is from 0.01 to 100, the range the leading CAD app's `STYLE` command
  takes. That app's `AUDIT` reports a style with a width factor of 0 or less, of 0.0001 or
  of 1000000.
- A style's oblique angle is from -85 to 85 degrees. The leading CAD app's `AUDIT` reports a style
  or a text slanted further.
- A text's `align` is `"left"`, `"center"` or `"right"`, and its `valign` is `"baseline"`,
  `"bottom"`, `"middle"` or `"top"`.

### Pens, colors and layers

- A lineweight is one of the leading CAD app's: 0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3,
  0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2 or 2.11 millimetres. That
  app discards a drawing with an entity of any other.
- An entity's color is an index from 1 to 255, `"ByLayer"`, `"ByBlock"` or a true color of three
  whole numbers from 0 to 255. CAD programs store 0 for ByBlock and 256 for ByLayer, which tsdraft
  takes only by those names.
- Layer `0` cannot be frozen. It is the current layer, and the leading CAD app does not freeze the
  current layer.
- The linetype scale is a size, like a radius. The leading CAD app reads 0 or less as 1.
- An R12 drawing has no linetypes but `Continuous`, no linetype scale, no lineweights and no layer
  states. Its entities take no color, linetype or lineweight of their own, and draw ByLayer. Its
  texts are in `Standard`, left on the baseline, and it defines no text style.

### Block names and inserts

- Block names follow the rules of layer names. The leading CAD app discards a drawing over a block
  name it refuses. It keeps names that start with `*` for the blocks it makes itself, and its
  `AUDIT` reports any other block of such a name. A name is at most 255 characters: that app's
  `BLOCK` command refuses a longer one.
- A block is defined once, and no two blocks have names the leading CAD app takes for one: `TREE`
  and `tree`, `straße` and `strasse`. That app keeps one block of the two, puts the entities of
  both in it, and reports nothing. See [Names](blocks.md#names).
- An insert names a block the drawing defines. The leading CAD app's `AUDIT` reports an insert of
  a block the drawing does not have, and that app cannot save the drawing as DXF.
- A block holds no insert of itself, directly or through the blocks it inserts. The leading CAD
  app's `AUDIT` reports such blocks as self referencing.
- Neither scale of an insert is 0, or small enough to be written as 0. The leading CAD app reads a
  scale of 0 as 1.

### Attributes

- An attribute's tag is not empty, which the leading CAD app's `AUDIT` reports, and holds no
  lower-case letter a to z. That app's `ATTDEF` command holds a tag in capitals, and its
  `-ATTEDIT` command finds no attribute whose tag has a lower-case letter. A tag, a prompt and a
  value are single lines of what text can hold.
- No two attribute definitions of a block have one tag. An insert sets an attribute by its tag,
  and the tag gives the definition its handle, so two of one tag would have one handle: the
  leading CAD app discards a drawing in which two objects have one handle.
- An insert sets only attributes its block defines. An attribute's place, height and style come
  from its definition, so a value for any other tag would not be written. The leading CAD app
  itself keeps an attribute whose tag its block does not define.
- An insert's scale leaves each attribute of its block slanted by no more than 85 degrees, and
  with a width factor from 0.01 to 100. The leading CAD app's `AUDIT` reports an attribute slanted
  further, and one with a width factor of 750000. The point the insert puts each attribute at is
  under 1e100 in size, as any coordinate is. An attribute definition is held to the rules of a
  text: its height, its style and its justification.
- An R12 drawing has no blocks, inserts or attributes.

### Xref names and paths

- An xref's name follows the rules of block names, and no block and no other xref has a name the
  leading CAD app takes for the same. An xref is a block to that app: it discards a drawing with
  two such names that differ only in case, and makes one xref of any other two, such as `straße`
  and `strasse`, and reports nothing.
- An xref's path is not empty, since the leading CAD app then looks for a DWG file named as the
  xref is. It does not end in `.dxf`: that app loads only a DWG file as an xref, reports that it
  is unable to load a DXF, and draws nothing for it.
- An xref's path starts from the folder of the drawing's file: it does not start with `/` or `\`,
  or with a drive such as `C:`. The leading CAD app takes an absolute path. Where that folder is
  missing, as on another machine, it loads a file of the same name from the drawing's folder when
  there is one, and reports the xref as loaded.
- An xref's path holds none of `* ? < > | :` or `"`. The leading CAD app finds no file whose name
  holds one of them. It does read a path wrapped in a pair of quotes as the path inside, and
  tsdraft wants that path written without them.
- An xref's path does not end in a dot, unless the dot follows `.dwg`. The leading CAD app adds
  `.dwg` after the dot, so for `base.` it looks for `base..dwg` and finds no file.
- An xref's path holds no backslash before `M+`, a digit from 1 to 5 and four hex digits. Once the
  leading CAD app has saved the drawing it reads those as one character, and looks for another
  file. A `/` there does the same work.
- An xref's path is a single line of what text can hold, and at most 32,000 characters. The
  leading CAD app finds no file by a path with a tab, replaces the private-use characters when it
  saves the drawing, and finds no file by a path that comes to more than 32,767 characters with
  the folder of the drawing.
- An xref has no entities, no base point and no attribute definitions, and an insert of one sets
  no attributes: its file holds what it draws.
- An R12 drawing has no xrefs.

### Layouts and viewports

- A layout's name is not empty, has at most 255 characters, holds none of
  `< > / \ " : ; ? * | , =` and the backtick, no control character and no space at either end, and
  is not `Model` in any case. The leading CAD app's `LAYOUT` command refuses such names, its
  `-PLOT` finds no layout by a name with a space at an end, and it keeps `Model` for the model
  tab. See [Names](layouts.md#names).
- No two layouts have names the leading CAD app takes for one, as `Sheet` and `SHEET` are. That
  app keeps one of the two, and its `AUDIT` reports the other as missing from the dictionary of
  layouts.
- A layout's paper is one of `PAPERS`, and its plot style table one of `PLOT_STYLE_TABLES`. The
  leading CAD app plots nothing for a layout whose paper the plotter knows neither by name nor by
  size, and plots one whose plot style table it does not have with no table.
- A viewport's corner and center are points, its width and height are sizes, and its ratio is
  greater than 0. The height of model space it shows, which a file holds in place of a scale, is
  not written as 0 and is under 1e100.
- A layout is not defined inside a block or another layout, and a block is not defined inside a
  layout.
- An R12 drawing has no layouts.

### Dimensions

- A dimension names a dimension style the drawing defines, and not `Standard`, which is the
  leading CAD app's own. That app discards a drawing with a dimension in a style it does not have.
- **Name.** Use a unique name of up to 255 characters following layer naming rules. Choose a
  defined text style.
- **Sizes.** Text height and both scales must be positive. Arrow size, extensions and gap can be
  zero.
- **Value.** Use integer precision 0–8 and an arrowhead from `ARROWHEADS`. `AUDIT` flags most
  violations. See [Dimensions](dimensions.md#what-lint-reports).

#### Labels and measured values

- A prefix, a suffix and a dimension's own text have none of `\`, `{` and `}`, which the leading
  CAD app reads as formatting. A prefix has no `<>`. A dimension's text is not empty or all
  spaces, which that app draws as no text, and has no `[]` beside `<>`, for which that app writes
  the measurement again in alternate units.
- A dimension measures something, writes a number under 100,000,000 with no more than 15 digits
  once it is rounded to its style's precision, and with closed filled arrowheads has room for its
  text between its extension lines. The leading CAD app draws one that measures nothing with the
  text 0, drops decimals of a larger number, works the 16th digit out from its own arithmetic, and
  turns the arrowheads of one without room outward.
- Every number a dimension draws is under 1e100: each size of its style times the scale, and each
  point of its picture. A text height, and an arrow size other than 0, times the scale is not
  written as 0.
- A linear dimension measures along an angle from -360 to 360, by tsdraft's own rule, so that one
  direction has one angle.
- A dimension is not in a block. The leading CAD app draws nothing for it when it opens the file.
- A block is not named `_ArchTick` or `_Oblique`, in any case. The leading CAD app draws a
  dimension's ticks with the blocks of those names.
- What a dimension style sets of how it looks is one of its lists, a stacked fraction is in feet
  and inches, and a dimension leaves out what [Dimensions](dimensions.md#what-lint-reports) says
  is not laid out yet.
- An R12 drawing has no dimensions.

### Leaders

- Define a unique style following dimension style naming rules. Reserve `Standard`. Both leader
  and style must reference defined text styles.
- Keep text height, scale and note width positive. Arrow size, landing and gap can be zero.
- Use `LEADER_ARROWHEADS` and `LEADER_ATTACHMENTS`. Supply a boolean mask or a color index and
  factor from 1 to 5.
- For a block leader, name a defined block and remove note-only settings. See
  [Leaders](leaders.md#what-lint-reports).
- A leader's note is paragraphs of text with none of `\`, `{` and `}`, and one that is not empty
  or all spaces. A leader has a shaft, and the first segment of each has a length once it is
  written with 6 decimals. Every number a leader draws is under 1e100.
- A leader is not in a block, and an R12 drawing has no leaders.
- A block is not named `_Open`, `_Dot` or `_None`, in any case. The leading CAD app draws a
  leader's arrowheads with the blocks of those names.

### IDs and handles

- An entity's id has 1 to 64 letters A to Z or a to z, digits, `.`, `-` and `_`, and no two
  entities share one, whatever its case, in model space, in a block or on a layout. A viewport's
  id is one of them. See [Ids](format.md#ids).
- No two ids give one handle. An entity's handle comes from its id, and the leading CAD app
  discards a drawing in which two objects have one handle. It is rare: see
  [An id gives a handle](format.md#an-id-gives-a-handle). The same goes for the handles a block's
  name and an attribute's tag give: see [Handles](blocks.md#handles).

### Drawing data and fields

Set `format: 0`. See [Format 0](format.md#format-0) for the record shapes. `lint` accepts plain
data and reports a missing or mistyped field, an unknown entity `kind`, non-array list, empty slot
or non-object item by path.

For example, `entities[3].from must be a point, [x, y]` identifies the bad value. `item` gives the
containing record to omit, such as `entities[3]` or `layouts[0].viewports[1]`. An unsupported
paper or a viewport with no drawable view also carries `item`.

| Where the bad value occurs                             | Rule                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| Linetype, text style, block or attribute               | `linetype`, `text-style`, `block` or `attribute`             |
| `xrefs`, `dimensionStyles`, `leaderStyles`, `patterns` | `xref`, `dimension-style`, `leader-style` or `hatch-pattern` |
| Layout or viewport                                     | `layout` or `viewport`                                       |
| Other records, including sheet entities                | `format`                                                     |

An invalid shape skips the rest of the checks for that object. References to it get no additional
error for that failure. An object shared in code is reported where first encountered.

**Unrecognized fields.** The message can suggest a spelling, as in
`layers[1]: unknown field "colour". Did you mean "color"?`. A field from another kind, such as
`scale` on text, gets no hint. Remove unsupported fields such as `thickness`.

**Plain data only.** A `Proxy` runs its own traps on access. Their work, exceptions and failure to
return can affect `lint`.

### Tables and inherited definitions

- For `table` or `table-style` errors, check
  [cell counts, spans, dimensions and style names](tables.md#what-lint-reports). Define each style
  once before use to avoid `duplicate-table-style` and `undefined-table-style`.
- For `file-definition`, an edit is trying to redefine something the original file owns. Reuse its
  definition or choose a new name for the [addition](editing.md#additions).
- For `entity-transparency`, check the [transparency range and exceptions](transparency.md).

## Warnings

A warning normally allows DXF export. The exception is [`check-capped`](#check-capped).

| Rule                     | What to look for                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zero-length`            | A line, polyline or arc has no length, possibly after rounding.                                                                                                                           |
| `text`                   | Check `%%` control codes. CAD stores them literally but displays `%%d` as a degree sign and `%%%` as one percent sign. Inspect dimension labels, prefixes, suffixes and leader notes too. |
| `paragraph-code-in-text` | A single-line label contains paragraph formatting. Use `d.paragraph` if formatting was intended.                                                                                          |
| `xref`                   | An unplaced reference may be purged when the file opens.                                                                                                                                  |
| `viewport`               | The viewport extends beyond the paper or its view contains nothing from model space.                                                                                                      |
| `linetype-shape`         | Check that `shx` includes a readable file containing the specified shape. The drawing stores a filename. A missing shape leaves a gap in the plot.                                        |

### `check-capped`

**The remaining entities are unchecked.** The warning identifies where `lint` stopped. `toDXF`
throws a `DrawingError` for this warning as well as for errors. Inspect its `diagnostics`. Other
code can also throw `DrawingError` for its own checks.

The repeated checks allow 500,000 work units plus 16 per entity and attribute definition. A shared
list counts once when calculating that allowance. Look for repeated work in these places.

- Attributes an insert places, handles beyond its first 64 and repeated searches for tags of 256
  characters or more.
- Dimension style prefixes and suffixes read for each dimension.
- Paths back through block cycles when naming their members in errors.
- Model and layout extents used by DXF and viewports.
- Shared lists, point lists of 64 or more, insert values past the first 64 and strings of at least
  256 characters read repeatedly in drawings built in code.

Other checks take time proportional to the stored drawing. Even deeply nested blocks are checked
by what they contain.

## A drawing's standard

Pass `lint(drawing, { standard })` to apply firm rules to a drawing from any source, including
JSON. Set `discipline` for entries with discipline-specific fields. Without `standard` these
checks are skipped. A violation alone does not stop `toDXF` or prevent CAD from opening the file.

`lint` validates standards from any copy of tsdraft and recomputes the hash. Invalid data or a
mismatch produces a single `standard` error and stops the standard checks.

### Errors in layers, linetypes and pens

| Rule                             | What to check                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `layer-outside-standard`         | Choose a defined layer. Layer `0` belongs inside blocks for insert inheritance. It fails in model space or on a layout. |
| `layer-differs-from-standard`    | Compare color, linetype, lineweight and plot flag. Each mismatch reports separately.                                    |
| `linetype-outside-standard`      | Use a linetype in the standard.                                                                                         |
| `linetype-differs-from-standard` | Check pattern, marks, description and drawing linetype scale.                                                           |
| `pen-outside-standard`           | Match an allowed pen. `ByLayer` and `ByBlock` are always available.                                                     |

### Errors in styles and text height

| Rule                                    | What to check                                                                                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-style-outside-standard`           | Use a role or title block style. Text, attribute definitions and independent leader overrides need a role's style. `Standard` does not qualify.                      |
| `text-style-differs-from-standard`      | Compare font, width factor and oblique angle with the role.                                                                                                          |
| `height-off-role`                       | Compare plotted height with the role, including each line of a leader note shown at the correct scale.                                                               |
| `height-below-standard`                 | Check full-size `minTextHeight`, including leader note lines. A role's own minimum replaces the general minimum.                                                     |
| `dimension-style-outside-standard`      | Check the uppercase style ID on paper (`DIMS`) or the ID with scale in model space (`DIMS-1in-10ft`).                                                                |
| `dimension-style-differs-from-standard` | Check text style, sizes, arrowhead, scale and writing. Each mismatch reports separately. Missing writing rules for drawing or paper units trigger `dimension-style`. |
| `leader-style-outside-standard`         | Use the named style for paper (`NOTES`) or model scale (`NOTES-1in-10ft`).                                                                                           |
| `leader-style-differs-from-standard`    | Check text style, height, arrowhead, sizes, attachment and scale. Each mismatch reports separately.                                                                  |

### Errors in sheets and scales

| Rule                                      | What to check                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `scale-outside-standard`                  | Match the viewport ratio to a listed scale.                                                              |
| `dimension-off-scale`, `leader-off-scale` | Match style scale to viewport ratio. Use a paper style on a layout.                                      |
| `sheet-format-outside-standard`           | Check paper against available formats and plot style against the selected format.                        |
| `viewport-outside-drawing-area`           | Keep the viewport within the drawing area and outside the title block box.                               |
| `title-block-differs-from-standard`       | Check the definition and whether the layout inserts a different sheet format's block.                    |
| `sheet-per-file`                          | For `sheetFiles: "sheet-per-file"`, allow at most one layout and use a sheet number valid as a filename. |
| `layout`                                  | In `"one-drawing"` mode the sheet number must match the layout name.                                     |
| `standard`                                | Check the standard data, use R2018 and choose a known `discipline` only in sheet-per-file mode.          |

### Warnings about a standard

| Rule                         | What it means                                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheet-format-ambiguous`     | Several formats use this paper. No matching title block, or multiple blocks that the plot style cannot distinguish. Drawing area, title block and fields go unchecked. |
| `title-block-missing`        | No insert for the chosen format's title block.                                                                                                                         |
| `title-block-field-unset`    | An omitted attribute uses the definition's default.                                                                                                                    |
| `title-block-field-overflow` | `measureText` puts the field value past its box.                                                                                                                       |
| `discipline-unknown`         | Without a discipline, none of the discipline-specific versions of an entry was checked.                                                                                |

#### `viewport-shows-other-view`

A viewport shows a text, insert, dimension or leader meant for another view at the same scale.
This can happen when two elevations sit too close together or plan notes appear on a furniture
plan. You get one warning per affected viewport. **Linework** tagged with a `view` is checked at
every scale.

The check compares the intended `view` with the viewport's `view` or, if missing, its ID. An
entity without `view` is skipped. The test uses geometry, including viewport twist and frozen
layers. A dash gap or an overlaid mask cannot suppress it.

Move the views apart in model space or freeze the unwanted layer in that viewport.

#### `standard-check-capped`

One warning identifies where repeated standard checks stopped. These checks account for the
following work.

- Heights and dimension scales count each text, dimension label data (style name, text, prefix,
  suffix and text style), traversed insert, block item, first read of a name by length and each
  error by message length.
- Layers, pens and styles count each reread of a list in another block, each error message by
  length and shared strings of 256 characters or more each time they occur.
- Text checks skip blocks unable to draw text. Walking text-free blocks adds no work to that
  check.

Other checks scale with the drawing, standard and diagnostics. For a standard supplied as data,
each pair of names the leading CAD app considers identical gets its own problem.

### How the standard checks a sheet

**Sheet format.** Match by paper, then by inserted title block and plot style table when several
formats share the paper. If they share a title block, `lint` checks against that block.

**Text height.** Check each viewport where the text box meets the view and the layer is visible,
thawed and plotting. Multiply text height by insert scale and viewport scale. For layout text, use
only the insert scale. Compare at six decimals.

**Title block.** Compare the JSON of the block, nested blocks, text and attribute styles, entity
linetypes and xref name and path. A complete match exempts its contents from pen, text style and
role-height rules. `height-below-standard` still applies. Missing or differing definitions restore
all checks.
