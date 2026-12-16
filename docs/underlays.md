# Underlays

Use `d.underlay` to place a PDF page beneath a plan in R2018. A CAD program needs the original
PDF. A tsdraft preview also needs a [PNG of that page](#plotting). For a standalone PNG or JPEG,
use [an image](images.md).

## Drawing one

`d.underlay(path, at, options)` places the lower-left corner of a PDF page at `at`. Here page 2
of the architect's plan starts at the origin with a 50% fade.
`pdfPageSize` reads the page width and height in inches.

```ts
import { readFileSync } from "node:fs";
import { createDrawing, pdfPageSize } from "tsdraft";

const pageSize = pdfPageSize(readFileSync("arch/A-101.pdf"), 2)!;
const d = createDrawing({ units: "ft" });
d.layer("X-ARCH", { color: 8 }, () => {
  d.underlay("arch/A-101.pdf", [0, 0], { page: "2", pageSize, scale: 48, fade: 50 });
});
```

### Set the insertion and scale

| Argument   | Value                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------- |
| `path`     | Relative to the drawing file. Use `/` or `\`. Writers store `\`. Absolute paths are refused. |
| `at`       | Lower-left corner of the page                                                                |
| `page`     | Page number as a string, starting at `"1"` (the default)                                     |
| `pageSize` | Original page width and height in inches                                                     |
| `scale`    | Drawing units per inch of the PDF. At 1, one inch covers one drawing unit.                   |
| `rotation` | Degrees counterclockwise about the lower-left corner                                         |

An insert scales and rotates an underlay with the rest of the block. To check scale, compare a
known length on the page with the same distance in drawing units.

### Reuse the same page

Each `PDFUNDERLAY` points to a shared `PDFDEFINITION` for its path and page. The file stores the
reference and placement. The original PDF supplies the contents and page size when reopened.

Both separators count alike. A definition name combines the file stem and page, such as
`A-101 - 2`. Files from different folders with the same stem get a bracketed number after the
stem.

## How it plots

| Goal                                           | Option                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Show a rectangle or polygon                    | Set `clip` in drawing coordinates. Two corners define a rectangle aligned to the page. |
| Hide the clipped part instead                  | `invertClip: true`                                                                     |
| Fade toward white                              | `fade` from 0 to 80, whole numbers                                                     |
| Move lightness toward middle gray, keeping hue | `contrast` from 20 to 100. The default 100 leaves colors unchanged.                    |
| Convert colors to grays of equal lightness     | `monochrome: true`                                                                     |
| Show only the frame                            | `on: false`                                                                            |

The plot style table leaves page colors alone. Unpainted parts reveal earlier linework. A painted
white background hides it.

### Hide the outline

A frame follows the page or its clip in the underlay's layer, color and lineweight. Set
`underlayFrame` once for the whole drawing.

| Setting          | CAD screen | Plot, preview, SVG and PDF |
| ---------------- | ---------- | -------------------------- |
| `true` (default) | Visible    | Visible                    |
| `"screen"`       | Visible    | Hidden                     |
| `false`          | Hidden     | Hidden                     |

## Plotting

Render the PDF page to a transparent PNG first. For example, use `pdftocairo`. Then pass the bytes
to `toSVG` or `toPDF` in `underlays`, keyed by the exact path and page.

```sh
pdftocairo -png -transp -cropbox -r 150 -f 2 -l 2 -singlefile arch/A-101.pdf arch/A-101.pdf.page2
```

```ts
const page2 = new Uint8Array(readFileSync("arch/A-101.pdf.page2.png"));
toPDF(drawing, { underlays: { "arch/A-101.pdf": { "2": page2 } }, deflate: zlib.deflateSync });
```

### Choose the PNG resolution

Start at 150–300 pixels per inch. CAD programs plot at 400. For several faded, monochrome or
contrast-adjusted pages, use 150. The SVG stores those images uncompressed at about 5⅓ characters
per pixel, which counts toward its length limit.

SVG stores a copy per page and set of colors. PDF stores the picture once.

### Diagnose a missing page

| Symptom                        | Check                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RangeError` from `toSVG`      | Match the PDF page proportions to within one pixel.                                                                                                                       |
| `Missing or invalid reference` | Supply the page picture and keep it within 100,000,000 pixels. The plot shows the message, file and page at the insertion point, 1/5 in high at scale 1, without a frame. |
| CLI warning                    | `tsdraft render` and `tsdraft dev` expect `<file>.page<N>.png` next to the PDF. The warning includes the command to create it.                                            |
| CLI size error                 | When the PDF is present, verify `pageSize` against the requested page. A nonexistent page appears as missing.                                                             |

### Plot a referenced sheet

Keep the PDF and PNG beside the drawing that places the page. A same-named file in the host
drawing's folder cannot replace a missing PDF in an attachment.

Give the attachment its own `underlays` map for `toSVG` or `toPDF`. Supply page sizes in inches to
`readPicture` as well. The saved drawing has the page number and scale, and the PDF supplies the
size.

```ts
readPicture(sheet, {
  layout: "Plan",
  xrefs: {
    BASE: {
      read: model,
      pageSizes: { "arch.pdf": { "1": [11, 8.5] } },
      underlays: { "arch.pdf": { "1": pagePng } },
    },
  },
});
```

## A page's size

`pdfPageSize(bytes, page)` gives a page's width and height in inches, across and down as a viewer
shows the page, or undefined. `page` is the page's number from 1, as a number or as a string such
as `"2"`. Any other value, and a page past the file's last, gives undefined.

- The CropBox, cut to the MediaBox. With no CropBox, or one that misses the MediaBox, the
  MediaBox.
- A page that has no box of its own takes it from the page tree above it, the nearest first, as a
  PDF reader does. So does `/Rotate`. An entry that is null counts as none. Pages are counted in
  the tree's order, whatever a stale `/Count` says.
- Points over 72, times the page's `/UserUnit` where it has one. A `/UserUnit` that is not a
  positive number counts as 1.
- A `/Rotate` of 90 or 270, or -90, turns the page a quarter turn, so the width and the height
  change places. One that is not a multiple of 90 counts as 0.

### Supported PDF structures

`pdfPageSize` reads cross-reference tables, streams and hybrids, preferring newer appended
updates. It handles packed objects in object streams and FlateDecode with or without a PNG
predictor.

If cross-references are broken, it scans for object headers. Encrypted files work when the pages
are outside object streams. The function never throws on untrusted bytes. Its work stays
proportional to file size.

## Reading

`readDXF` and `readDWG` return the path, page, corner, scale on each axis, rotation from 0 up to
360, clip in drawing coordinates, fade, contrast, monochrome and visibility. Read the PDF for the
page size.

`underlays` includes unused definitions that CAD programs preserve through a save and purge.
`underlayFrame` tells you when frames do not plot.

## What lint refuses

- A path that is empty, absolute, longer than 32,000 characters, or that holds `* ? < > | : "`, a
  multibyte escape or a character a text cannot hold.
- A page that is not a string of digits from `"1"`.
- A `pageSize` that is not two numbers above 0 as written, and a scale that is not above 0 as
  written.
- A fade that is not a whole number from 0 to 80, or a contrast from 20 to 100.
- A clip of fewer than 2 points or more than 10,000, a rectangle of no width or no height along
  the page, a polygon of fewer than 3 points that differ, and `invertClip` with no clip.
- An underlay in an R12 drawing.
