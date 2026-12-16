# The Drawing format

A `Drawing` is plain data. It holds units, layers, linetypes, text styles and entities without
methods. `lint`, `toDXF` and `toSVG` all accept it.

To save a copy, call `toJSON`. Load it with `fromJSON` using the same tsdraft version. The example
checks that both drawings produce identical DXF.

```ts
import { createDrawing, fromJSON, toDXF, toJSON } from "tsdraft";

const d = createDrawing({ units: "ft" });
d.layer("A-WALL", { color: 1 }, () => d.line([0, 0], [10, 0], { id: "wall-north" }));
const drawing = d.build();

const json = toJSON(drawing);
// {"dxf":"R2018","entities":[{"from":[0,0],"id":"wall-north","kind":"line","layer":"A-WALL","to":[10,0]}],"format":0,…}
const read = fromJSON(json);
toDXF(read) === toDXF(drawing); // true
```

## Format 0

Keep the code that builds the drawing. **Format 0 can change between releases.** A later tsdraft
may add, rename or remove fields and may be unable to read earlier JSON. Treat JSON as a
same-version copy until a stable format above 0 supports round trips with blocks and layouts.

| Field       | Meaning                                                             |
| ----------- | ------------------------------------------------------------------- |
| `format: 0` | Required shape of the `Drawing` data, even for hand-written objects |
| `dxf`       | DXF version for output                                              |

`lint` accepts plain data without throwing. It reports `format` for an unsupported version, an
unknown `kind`, a non-array list, or a missing, unexpected or mistyped field. It identifies the
value by path, like [`fromJSON`](#fromjson). `toDXF` refuses invalid data.

### Fields omitted at defaults

Empty optional collections and default settings generally have no key. Drawings that use none of a
new feature's settings keep their earlier representation.

| Feature                            | When the field appears                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `textStyles`                       | A style besides `Standard` exists.                                            |
| Text `style`, `align` and `valign` | Values differ from `"Standard"`, `"left"` and `"baseline"` respectively.      |
| Linetype `marks`                   | The pattern includes text or a shape.                                         |
| Polyline `linetypeGeneration`      | The value is `true`.                                                          |
| [`color`](colors.md)               | Override with an index 1–255, `"ByBlock"` or true color `[red, green, blue]`. |
| [`transparency`](transparency.md)  | Override with a whole percent 0–90 or `"ByBlock"`.                            |

Color and transparency apply to all entities except tables, including inserts, leaders and
dimensions. ByLayer is the implicit default.

### Blocks and references

See [Blocks](blocks.md) and [Xrefs](xrefs.md) for placement and inheritance.

| Record               | Fields                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `blocks` entry       | `name` and `entities`. Nondefault `base` point and `attributes` when present.                |
| Attribute definition | `tag`, `value`, `layer` and text fields. `prompt` appears if different from the tag.         |
| `xrefs` entry        | `name` and `path`. An attachment can also set `attach`.                                      |
| `"insert"` entity    | `layer`, `block` and `at`. Optional `scale` as `[x, y]`, `rotation` and `attributes` by tag. |

An insert names a block or xref in `block`. Look in `drawing.entities`, a block or a sheet.
Inserts have no linetype or lineweight of their own.

### Layouts and viewports

Each entry in [`layouts`](layouts.md) holds `name`, `paper`, `viewports` and sheet `entities`.
`plotStyle` appears when different from `"monochrome.ctb"`.

Each viewport has a `layer`, paper-space `corner`, `width` and `height`, model-space `center` and
a `ratio`. It can also carry an `id`, `frozenLayers` and `twist`.

### Dimension records

See [Dimensions](dimensions.md) for all dimension kinds. The `dimensionStyles` collection stores
these settings.

| Group               | Fields                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| Required            | `name`, `textHeight`, `arrowSize`, `extensionOffset`, `extensionBeyond`, `textGap`, `precision`       |
| Optional appearance | `textStyle`, `arrowhead`, `scale`, `dimensionLineweight`, `extensionLineweight`                       |
| Optional values     | `prefix`, `suffix`, `suppressZeros`, `feetInchZeros`, `measurementScale`, `fraction`, `fractionScale` |
| Optional placement  | `textPlacement`, `textFit`, `textMove`                                                                |

Look for these dimension entities in model space or layouts. They share `layer` and `style`.
Optional overrides include `text`, `textBelow`, `textAt`, `textMove`, `textPlacement` and `scale`.
They have no entity linetype or lineweight.

| Kind                   | Geometry                                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"linear-dimension"`   | `from`, `to` and a point `line` on the dimension line. `angle` for measurement off the X axis, from −360 to 360. The builder normalizes it to 0 up to 360. |
| `"aligned-dimension"`  | `from`, `to` and `offset`                                                                                                                                  |
| `"ordinate-dimension"` | `axis`, `origin`, `feature` and `leaderEnd`                                                                                                                |

### Leader records

[Leaders](leaders.md) use `leaderStyles`. Find `"leader"` entities in model space or on layouts.
Like dimensions, they omit their own linetype and lineweight.

| Style group             | Fields                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| Required                | `name`, `textHeight`, `arrowSize`, `landing`, `gap`                                         |
| Optional note and line  | `textStyle`, `arrowhead`, `attachment`, `direction`, `verticalAttachment`, `frame`, `shaft` |
| Optional block and size | `block`, `blockConnection`, `blockScale`, `scale`                                           |

A leader has `layer`, `style`, `at` where the shafts meet, and `shafts` as lists of points
starting at each tip.

- A note stores `text` as paragraphs from the top. A block leader replaces `text` with `block` and
  optional `attributes`.
- The far root's shafts appear as `farShafts` when set.
- Overrides include `side`, `attachment`, `verticalAttachment`, `width`, `frame`, `mask`, `shaft`,
  `textStyle`, `textHeight`, `arrowSize`, `landing` and `gap`.

### Tables and paragraphs

A [`"table"`](tables.md) belongs to model space or a layout. Blocks cannot hold tables.

| Record                  | Fields                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| Table                   | `layer`, `style`, `at`, `columns` and `rows`                                                            |
| Row                     | One entry per column. String, cell object or `null` for a position covered by a span.                   |
| Optional table settings | `rotation`, `title`, `titleHeight`, `header`, `headerHeight` and `rowHeights`                           |
| `drawing.tableStyles`   | `name` and `textHeight` with optional `textStyle`, margins and cell styles `title`, `header` and `data` |

A [`"paragraph"`](paragraphs.md) can appear in model space, a block or a layout. It stores
`layer`, `at`, `height`, `value` and `rotation`, plus any `linetype` and `lineweight`. Paragraph
breaks in `value` use `\P`.

Optional keys include `width` and `style`, `align` for `"center"` or `"right"`, `valign` for
`"middle"` or `"bottom"`, `lineSpacing` other than 1 and `lineSpacingStyle` set to `"exactly"`.

### Images and underlays

Both carry `layer`, file `path`, lower-left `at` and any frame `linetype` and `lineweight`. Other
placement settings include `rotation`, a `clip` point list and `invertClip`.

| Kind                         | Size and visibility                                                                                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`"image"`](images.md)       | File `pixels` and drawing `width` and `height`. Optional `transparent` and `invertClip` appear when true. Set `imageFrame: false` on the drawing to hide all frames. Images can be in model space, blocks or layouts. |
| [`"underlay"`](underlays.md) | `pageSize` in inches. Optional `page`, `scale`, `fade`, `contrast`, `monochrome` and `on`. Drawing `underlayFrame` is `false` or `"screen"` when set.                                                                 |

### Hatches, wipeouts and masks

A `"hatch"` has `layer`, `loops` and any `linetype` and `lineweight`. Each loop contains
`{ points }` with one entry in `bulges` per side if it has arcs. A nonsolid hatch adds `pattern`
or `gradient`.

| Choice             | Representation                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Named pattern      | `{ name }` with optional `scale`, `angle` and `origin`                                                                         |
| Spaced lines       | `{ spacing }` with optional `angle`, `crossed` and `origin`                                                                    |
| Drawing `patterns` | Each definition has `name`, optional `description` and `lines`. Each line has `angle`, `base`, `offset` and optional `dashes`. |
| Gradient           | `colors` as two RGB triples, or `color` and `tint`, plus `name`, `angle` and `centered` where set                              |

A `"wipeout"` carries `layer` and `points`. `wipeoutFrame: false` hides all frames. Paragraphs can
set `mask` and dimension styles can set `textMask`. See [Fills, wipeouts and masks](fills.md).

### Curves and points

These entities carry `layer` and can have `linetype` and `lineweight`. See
[Ellipses and splines](curves.md) and [Points](points.md).

| Kind                      | Geometry                                                                         |
| ------------------------- | -------------------------------------------------------------------------------- |
| `"ellipse"`               | `center`, `majorAxis`, `ratio`. An arc adds `startParameter` and `endParameter`. |
| `"spline"` through points | `fitPoints` with optional `startTangent`, `endTangent` and `closed`              |
| `"spline"` by controls    | `controlPoints`, `degree` and `knots`, with optional `weights` and `closed`      |
| `"point"`                 | `at` and optional `rotation`. The drawing's `pointStyle` applies to all points.  |

## Ids

An entity may have an `id`, set through the options of the call that draws it:

```ts
d.circle([5, 5], 2, { id: "column-A1" });
```

An id is a name for one entity that stays the same while the code around it changes, which the
entity's index in `drawing.entities` does not. A diagnostic about the entity carries it, and
`toSVG` writes it on the entity's element as `data-id`, beside `data-entity`.

- An id has 1 to 64 characters: the letters A to Z and a to z, digits, `.`, `-` and `_`.
- No two entities of a drawing share an id. Ids are compared without regard to case, so `Door-1`
  and `door-1` are the same id, and each is kept as it was written.
- Ids are optional. An entity without one gets none.

A wrong literal id is a compile error. The builder checks every id when the code runs, and `lint`
reports them under the rules `id` and `duplicate-id`. The DXF writers do not write ids.

### An id gives a handle

In an R2018 DXF every object has a handle, a number that is unique in the drawing and written in
hexadecimal. The leading CAD app names an object by its handle. When another drawing attaches
yours as an xref and someone dimensions one of your entities there, the dimension holds that
entity's handle and nothing else about it.

#### What stays linked

An entity with an id gets a handle that comes from the id alone:

```ts
import { idHandle } from "tsdraft";

idHandle("column-A1"); // "1C53484D4C9BAB"
```

- The entity keeps that handle when other entities, layers, linetypes and text styles are added,
  removed or reordered, and when the entity itself changes. That much is guaranteed.
- What another drawing has tied to the handle is the leading CAD app's to place. A dimension on
  the ends of a line or the quadrants of a circle follows the entity when it moves and the xref is
  reloaded. That is not promised when the entity becomes another kind of entity, or when a
  polyline gains, loses or reorders vertices.
- An entity with no id gets the next handle counted up from 1, after the tables. Add a layer or an
  entity in front of it and it has another handle. The leading CAD app then leaves a dimension
  that was on it where it stood, or ties it to whichever object has the old handle now, and
  reports neither.
- Renaming an id gives the entity another handle. Changing only its capitals does not: `Door-1`
  and `door-1` give one handle, as they are one id.
- Giving an id to an entity that had none moves its handle once, from the counted one to the id's.
  Whatever another drawing had tied to the entity is lost at that moment.
- In a drawing in which no entity has an id, every handle is counted, and `$HANDSEED` is the next
  one.

#### Derive a stable handle

The handle is worked out like this. Let `h` be the 64-bit FNV-1a hash of the ASCII bytes of the id
in lower case, with the offset basis `cbf29ce484222325` and the prime `100000001b3`. The handle is

```text
2^52 + ((h AND (2^52 - 1)) XOR (h >> 52))
```

For `column-A1`, `h` is the hash of `column-a1` and the handle is `1C53484D4C9BAB`. What
`idHandle` returns for an id will not change in any later version of tsdraft, because another
drawing may hold the handle. `idHandle` throws on a string that is not a valid id.

A block's own objects, its attribute definitions and the attributes of an insert that has an id
take handles from their names in the same way: see [Handles](blocks.md#handles). So do a dimension
style and the block of a dimension's picture: see [Handles](dimensions.md#handles). A leader style
and the block of a leader's arrowhead do too: see [Handles](leaders.md#handles).

#### Handle ranges and collisions

Handles from ids lie from `10000000000000` to `1FFFFFFFFFFFFF`, far above the counted ones, and a
drawing that has ids has a `$HANDSEED` of `20000000000000`. The leading CAD app numbers the
objects it adds from the seed up, so they stay clear of every handle an id can give.

Two ids can give one handle, though among a million ids the chance is about 1 in 10,000. The
leading CAD app discards a drawing in which two objects have one handle, so the builder refuses
the second id and `lint` reports it under the rule `id-handle`, naming both. Change one of them.

The R12 writer writes no handles. The rule holds for a drawing made for R12 all the same, because
`toDXF` can write any drawing as R2018.

## toJSON

`toJSON(drawing)` returns the drawing as canonical JSON, so that equal drawings give the same
string:

- No whitespace between tokens.
- Object keys sorted by UTF-16 code unit, independent of insertion order.
- The shortest round-tripping number, as in `JSON.stringify`, except negative zero stays `-0`.
- Fields with `undefined` values omitted.

It writes the drawing as it is and does not run `lint`. It throws when the drawing holds a value
JSON cannot, such as `NaN`.

## fromJSON

Pass a JSON string or the value from `JSON.parse` to `fromJSON(json)`. It returns a valid
`Drawing` directly, without copying it. A `DrawingError` lists each problem in `diagnostics`.

| Check                    | Causes of rejection                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Version                  | `format` is anything other than the number 0.                                                                                         |
| Shape                    | Missing, unknown or mistyped fields at any level, or an unknown entity `kind`. For example, `entities[3]: unknown field "thickness"`. |
| Object supplied directly | Non-plain object, inherited or hidden field, getter or setter. Arrays with gaps, non-index keys or missing `Array` methods.           |
| Drawing validity         | Every lint error, plus `check-capped` when lint could not finish. `toDXF` refuses that case too.                                      |

All but the last have the rule `format`. Nothing is dropped or defaulted. A drawing that went
through `toJSON` and `fromJSON` gives the same DXF, and equals the original with every field whose
value is `undefined` removed, since `toJSON` leaves those out.

When a key is repeated in JSON text, the last value is kept, as `JSON.parse` does. So
`{"format":1,"format":0, …}` is read as format 0.

## What a diagnostic carries

A `Diagnostic` from `lint` has a `rule`, a `severity` and a `message`. One about an entity also
has:

- `entity`, the entity's index in `drawing.entities`, or in the entities of `block` or of
  `layout`;
- `block`, the name of the block the entity is in, when it is in one;
- `layout`, the name of the layout the entity is on, when it is on one;
- `id`, the entity's id, when it has one;
- `call`, the line that called the builder method that drew the entity, as
  `{ file, line, column }`, when the builder recorded it.

```ts
const d = createDrawing({ recordCalls: true });
d.line([1, 1], [1, 1], { id: "stub" });
lint(d.build());
// [{ rule: "zero-length", severity: "warning", message: "line #0: the line has no length",
//    entity: 0, id: "stub", call: { file: "file:///home/you/plan.ts", line: 2, column: 3 } }]
```

### Record the source location

Recording every call more than doubles builder time, so it defaults to off. Use
`createDrawing({ recordCalls: true })` for one drawing. A tool can set
`globalThis.TSDRAFT_RECORD_CALLS = true` before running files. An explicit drawing option wins.

`callOf(list, index)` returns the recorded call or `undefined`. For example, use
`callOf(drawing.entities, 12)` or `callOf(drawing.layouts[0].viewports, 1)`.

| Problem location     | Diagnostic fields                          |
| -------------------- | ------------------------------------------ |
| Block definition     | `block`                                    |
| Attribute definition | `block` and `attribute` tag                |
| Layout               | `layout`                                   |
| Viewport             | `layout`, `viewport` index and `id` if set |

### Trace a failed call

The builder's `layer`, `linetype`, `textStyle`, `block`, `attribute`, `layout`, `viewport` and
entity methods throw a `DrawingError` when a call breaks a rule. Its message is the problem, and
its one diagnostic has the `rule`, the `id` or the `layer` the call named, and the `call` that
threw. That location costs nothing until a call fails, so it is always there.

`call` is the line that called `d.line()` or another builder method. When a helper function or a
package draws the entity, `call` is the line inside that helper or package, not the line of your
code that called it.

`call` is read from the JavaScript engine's stack: through `Error.captureStackTrace` where the
engine has it, and from the `stack` of a new error otherwise. `file` is what the stack names: a
`file://` URL for an ES module in Node, a path for CommonJS, and a URL in a browser. `call` is
left out whenever the engine gives no usable stack, or the caller's line cannot be told apart from
tsdraft's own. A location is never a guess.

The calls are kept beside the drawing and are not part of its data, because they hold paths of the
machine it was built on. They are not in `toJSON`, a drawing read by `fromJSON` has none, and a
copy of `drawing.entities` loses them.
