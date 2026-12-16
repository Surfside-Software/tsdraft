# Images

Use `d.image` to put a PNG or JPEG on an R2018 drawing. **Send the image with the drawing.** CAD
programs reload the original file each time they open it. The drawing stores the relative path and
pixel dimensions.

For a PDF page, use an [underlay](underlays.md).

## Drawing one

`d.image(path, at, options)` anchors the lower-left corner at `at`. Here `aerial.png` starts at
`[-50, -40]` and spans 400 ft. Draw it first so later linework appears above it.

```ts
import { readFileSync } from "node:fs";
import { createDrawing, rasterSize } from "tsdraft";

const pixels = rasterSize(readFileSync("aerial.png"))!;
const d = createDrawing({ units: "ft" });
d.layer("C-IMAG", { color: 8 }, () => {
  d.image("aerial.png", [-50, -40], { pixels, width: 400 });
});
```

### Position and size

| Argument   | What to supply                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `path`     | Relative to the drawing file, such as `"aerial.png"` or `"../survey/aerial.png"`. Both `/` and `\` work. The file uses `\`. |
| `at`       | Lower-left corner and rotation center                                                                                       |
| `pixels`   | Actual file width and height in pixels, from `rasterSize`                                                                   |
| `width`    | Width in drawing units                                                                                                      |
| `height`   | Omit to keep square pixels and the original proportions. Override to stretch.                                               |
| `rotation` | Degrees counterclockwise                                                                                                    |

In a block, the insert scales and turns the image. A negative scale mirrors it.

**If the image is cut off or prints at the wrong size**, compare `pixels` with the current file.
CAD programs size the stored pixels individually. `toSVG`, `toPDF` and `tsdraft render` reject a
mismatch.

### Reuse a file

Each `IMAGE` using the same file points to one `IMAGEDEF`. Both path separators count alike. All
placements must agree on pixel dimensions.

The definition takes the filename without its extension, with a number for collisions. New
drawings cannot add an unused definition. [Reading](reading.md) returns those already in a file.

## Clipping

Set `clip` in drawing coordinates. Two opposite corners make a rectangle aligned with the image,
even if it is rotated. With three or more points, the writer closes the polygon for you.

```ts
// The part of the aerial around the lot.
d.image("aerial.png", [-50, -40], {
  pixels,
  width: 400,
  clip: [
    [-20, -20],
    [180, 160],
  ],
});
```

The visible area is the overlap of the image and clip. Use `invertClip: true` to show the image
outside the clip instead.

Clip points beyond the image stay in the file. A CAD program paints the excess area white, hiding
earlier content. `toSVG` and `toPDF` leave that area unpainted.

## Frames, transparency and order

- **Hide every frame.** Set `imageFrame: false` on the drawing. This also removes frames on the
  plot.
- **Show transparent PNG pixels.** Set `transparent: true`. Otherwise a transparent pixel plots in
  its stored color. JPEG has no transparency.
- **Keep labels visible.** Place labels after the image. The image covers earlier entities.

A visible frame draws last in the image's layer, color and lineweight. It follows the image
outline or the clip, even beyond the image. An inverted clip frames only the hole.

## Plotting

`toSVG` and `toPDF` draw an image from its file's bytes, given as `images`, by the image's path
exactly as the drawing gives it:

```ts
const images = { "aerial.png": new Uint8Array(readFileSync("aerial.png")) };
toSVG(drawing, { layout: "C-101", images });
toPDF(drawing, { images, deflate: zlib.deflateSync });
```

### Check the plotted file

A missing or unsupported file produces a frame with its path inside. JPEG uses the stored pixels
regardless of EXIF orientation.

| File                                     | How the output stores it                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JPEG or PNG with no transparency to show | Original data in the PDF. One data URL per file in the SVG.                                                                                               |
| PNG with visible transparency            | The PDF decodes it and uses a soft mask.                                                                                                                  |
| PNG that should look opaque              | The SVG also keeps an opaque copy, stripping `tRNS` or storing uncompressed colors for an alpha channel. Browsers otherwise discard colors at zero alpha. |

**Large PNGs.** Above 4,194,304 pixels, a PNG with an alpha channel stays unchanged in the SVG.
Zero-alpha pixels show through there. The PDF plots it opaque when transparency is off.

### Include an xref's images

Resolve each path from the referenced drawing's folder. Supply `{ drawing, images }` in `xrefs`.
Images omitted there appear as missing files even if the sheet has images of its own.

```ts
toSVG(sheet, { images, xrefs: { BASE: { drawing: base, images: baseImages } } });
```

### Preview from the command line

`tsdraft render` and `tsdraft dev` read each image's file from the drawing file's folder, and warn
of one that is missing. Its pixels must be the file's, or the build reports an error and draws the
frame.

## What lint refuses

`lint` rejects images in R12 drawings. For R2018, check these limits.

| Setting          | Requirement                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| Path             | Relative, 1–32,000 characters. Omit `* ? < > \| : "`, multibyte escapes and characters invalid in text.           |
| `pixels`         | Two whole numbers from 1 to 2,147,483,647. Use the same pixel dimensions for every image of one file.             |
| Width and height | Both must stay positive when written.                                                                             |
| `clip`           | 2–10,000 points. Rectangles need width and height along the image axes. Polygons need at least 3 distinct points. |
| `invertClip`     | Requires a clip                                                                                                   |

The writer uses CAD defaults of 50 for brightness, 50 for contrast and 0 for fade. The reader
retains other values from existing files, but the plot ignores them.
