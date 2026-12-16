# Points

Use `point` to mark a survey shot, benchmark or control point in an R2018 drawing. Set the symbol
once in `pointStyle` and rotate individual points as needed.

In this example, both points have the same circled cross. The second cross turns 30°
counterclockwise.

```ts
const d = createDrawing({ pointStyle: { figure: "cross", circle: true, size: 0.25 } });
d.point([10, 5]);
d.point([12, 5], { rotation: 30 });
```

The DXF header stores the shared style in `$PDMODE` and `$PDSIZE`.

## The point style

Choose a `figure`. The default is `"dot"`. Add a ring with `circle: true`, a box with
`square: true`, or both.

| Figure    | Mark                                            |
| --------- | ----------------------------------------------- |
| `"dot"`   | Dot at the location                             |
| `"none"`  | No center mark. The ring or box can still show. |
| `"plus"`  | + with each arm extending by `size`             |
| `"cross"` | × with each arm extending by `size`             |
| `"tick"`  | Upward stroke half that long                    |

The ring and box are each as wide as `size`.

### Choose how the mark scales

- **Drawing units.** A number such as `0.25` scales with a block insert, like the block's lines.
- **View percentage.** `{ percent: 5 }`, the default, means 5% of half the view height. An insert
  still turns, mirrors or skews the mark but leaves that size unchanged.

Use the sheet height for paper space, the model view height through a viewport and the picture
height in a model-space picture.

## A point

`point(at, { rotation })` measures degrees counterclockwise. The builder normalizes the angle into
the range from 0 up to 360.

The entity is `{ kind: "point", layer, at, rotation? }`. It can also carry `linetype` and
`lineweight`.

## How it plots

The printer draws a solid mark with its thinnest line regardless of entity settings. It draws the
circle first, then the square, then the center mark.

A dot is a zero-length stroke. A plain model-space dot seen through a viewport plots one device
pixel wide (1/600 in).

Extents count only the point location. A relative mark needs those extents to determine its size.

## Reading

`readDXF` returns `{ kind: "point", at, rotation? }` and keeps the header's raw `pdmode` and
`pdsize`.

Call `pointStyleOf(pdmode, pdsize)` for the plotted style. An unsupported mode displays a dot. A
size of 0 selects `{ percent: 5 }`.

## Checks

If `lint` rejects a point or style, check these values.

- Use R2018. R12 supports neither points nor point styles here.
- Choose one of the five figures. Pass booleans for `circle` and `square`.
- Use a positive size or percent below 1e100 that stays above zero when written.
- Supply finite coordinates and a normalized rotation from 0 up to 360.
