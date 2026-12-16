# Transparency

Set `transparency: 50` to fade the canopy halfway. Use a whole percent, so `0.5` is invalid. To
see the effect in a PDF or SVG, also [enable transparency when plotting](#how-it-plots).

```ts
const d = createDrawing({ units: "ft" });
d.layer("L-PLNT", { color: 3 }, () => {
  // The tree's canopy, half transparent over the walk beneath it.
  d.hatch(
    [
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
    ],
    { transparency: 50 },
  );
});
```

## Choose a value

| Value       | Effect                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------- |
| `0` to `90` | Percent transparent. Explicit `0` means opaque and stays distinct from ByLayer.           |
| `"ByLayer"` | Opaque. This default is omitted from the drawing. Layers in tsdraft have no transparency. |
| `"ByBlock"` | Use the transparency of the insert that places the block.                                 |

Use R2018 for transparency. The builder and `lint` accept only `"ByLayer"` in R12. Check
`entity-transparency` for invalid values.

**Exceptions.** Tables reject a transparency setting because their grids plot opaque. A wipeout
fades both the white mask and its frame.

## ByBlock

An insert fades only entities marked `"ByBlock"`. If the insert is also ByBlock, follow the next
outer insert. A ByBlock entity outside any block is opaque.

## A block a leader places

When a leader uses a block in place of a note, leave percentages off the block's direct entities.
Even 0 triggers `entity-transparency`.

- Writers store those entities and attribute definitions as ByBlock, as CAD programs require.
- A normal insert of that block fades even an entity you left ByLayer.
- The leader itself shows the block opaque, regardless of leader transparency.
- Nested blocks retain their settings. Colors are unchanged.

## How it plots

The page setups tsdraft writes leave plot transparency off. By default, `toPDF` and `toSVG` draw
opaque entities to match the plot.

Pass `plotTransparency: true` to honor entity settings. In a CAD program, also enable plot
transparency in the page setup or plot dialog.

```ts
const pdf = toPDF(d.build(), { plotTransparency: true, deflate });
const svg = toSVG(d.build(), { layout: "L-101", plotTransparency: true });
```

Each entity fades as a unit, so overlapping parts such as wide polyline corners stay evenly
shaded. `toSVG` groups the parts with `opacity`. `toPDF` creates a transparency group.

**If an arrowhead stays opaque**, check whether the CAD program draws it from a block.
Architectural ticks and oblique strokes on dimensions, and open or dot arrowheads on leaders, plot
opaque even on a faded entity.

## In the file

DXF group 440 follows the color groups. [Reading](reading.md) returns the opacity as `alpha`.

| Setting | Encoding                                                                         |
| ------- | -------------------------------------------------------------------------------- |
| Percent | `0x02000000` plus an opacity from 0 to 255, `floor(255 * (100 - percent) / 100)` |
| ByBlock | `0x01000000`                                                                     |
| ByLayer | Group omitted                                                                    |

Each part of a dimension's picture is saved ByBlock.
