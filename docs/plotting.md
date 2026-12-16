# Plotting

To write the whole set and a PDF for each sheet, run
[`tsdraft render plan.ts --pdf`](#the-command). From TypeScript, use `toPDF` with a drawing that
has at least one layout. Both work without a CAD program.

## Write a set from TypeScript

```ts
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { toPDF } from "tsdraft";

const deflate = (bytes: Uint8Array) => deflateSync(bytes);
writeFileSync("set.pdf", toPDF(drawing, { xrefs, deflate })); // every layout, in order
writeFileSync("A-101.pdf", toPDF(drawing, { layouts: ["A-101"], xrefs, deflate }));
```

**Check the files.** `set.pdf` contains every layout in tab order. `A-101.pdf` contains one page.
`toPDF(drawing, options)` returns the PDF bytes. It plots the preview contents without running
`lint`.

### Select pages and assets

| Option             | What to supply                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `layouts`          | Layout names in page order. Omit for all tabs.                                                                              |
| `xrefs`            | Each reference by name, as a `Drawing` or `{ drawing, xrefs }` for nested attachments. A missing drawing plots nothing.     |
| `plotTransparency` | Set to `true` to [plot transparency](transparency.md). The default page setup plots every entity opaque.                    |
| `fonts`            | TrueType files keyed by names in `FONTS`. See [Text](#text).                                                                |
| `missing`          | Callback for sheets with missing characters. It gets the layout name, characters printed as `?` and zero-based page number. |
| `title`            | Document title shown by a viewer in place of the filename                                                                   |

### Compress a PDF

Pass a synchronous `deflate` function that returns zlib bytes, such as Node's `zlib.deflateSync`.
The writer calls it as it writes each page. An asynchronous `CompressionStream` cannot be used.
Omitting compression can make the file several times larger.

The same drawing, options and compressor give identical bytes. The file contains no date. Its ID
comes from a hash of the contents.

### If the plot throws RangeError

Check for an unknown layout name, an empty `layouts` list or a drawing with no sheets. If a page
would exceed 1,000,000,000 bytes or the whole file would exceed 2,000,000,000 bytes, the error
names the page.

## What a page holds

Start with the sheet shown by `toSVG(drawing, { layout })`. Each PDF page has its layout name as a
bookmark and page label. PDF layers use the picture's names, including `XREF|LAYER`, so you can
hide them individually in a viewer.

### Paper and viewports

- **Size.** ARCH D measures 36 × 24 in. ARCH E is a 36 × 48 in page with `/Rotate 270`, displayed
  48 in wide.
- **View.** Each viewport clips scaled model space to its rectangle and the paper. Its border uses
  the printer's thinnest line when its layer is on, thawed and set to plot.
- **Visibility.** Off, frozen and nonplotting layers drop out, including content placed by inserts
  and xrefs on those layers. Each viewport also respects its
  [frozen layers and twist](layouts.md#frozen-layers-and-a-twist).
- **References.** A referenced drawing plots its supplied attachments. Its own overlays stay with
  that drawing. See [Nested xrefs](xrefs.md#nested-xrefs).

### Pens and geometry

Lines use their paper lineweight with round ends and joins. Index colors plot black under
`monochrome.ctb`. `DWF Virtual Pens.ctb` sets every line to 0.254 mm. A zero lineweight uses the
thinnest printable line.

| Feature                                     | What to expect                                                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Dashes](layouts.md#linetypes-on-a-sheet)   | Sized on paper. Fitted per line, polyline side, arc or circle, and along the whole ellipse or spline.                                                           |
| [Curves](curves.md#how-it-plots)            | Arcs stay within 1/1000 in on paper. Ellipses, elliptical arcs and nonrational splines through degree 3 draw exactly. Other splines use 32 steps per knot span. |
| [Points](points.md#how-it-plots)            | Solid point-style figure with the thinnest pen                                                                                                                  |
| [Wide polylines](polylines.md#how-it-plots) | Filled to their specified width, independent of the pen, with joins and dashes                                                                                  |

### Backgrounds and fills

- [Images](images.md#plotting) use the file bytes in `images`. The PDF keeps each file once,
  applies the clip and draws the frame in its pen.
- [Underlays](underlays.md#plotting) take page pictures from `underlays`. They keep their own
  colors under any plot style, with fade, contrast, monochrome, clip and `underlayFrame` settings.
- [Fills, wipeouts and masks](fills.md) cover earlier content. Hatches use loop parity or clip
  pattern lines and dashes to the loops. Wipeouts and masks use paper white or the mask's own
  color.

## Text

A text plots where `measureText` puts it, with its capitals as tall as its height and its length
the length it plots.

`fonts` gives the TrueType file of each font the texts are set in, by the font's name in `FONTS`:

```ts
const fonts = { Arial: readFileSync("arial.ttf"), "Times New Roman": readFileSync("times.ttf") };
writeFileSync("set.pdf", toPDF(drawing, { xrefs, deflate, fonts }));
```

A bold run of a paragraph is set in the file given under its font's name and ` Bold`, which
`boldFontKey` gives: `{ "Arial Bold": readFileSync("arialbd.ttf") }`. `FONTS` names each bold
file.

### Embed a font

The set embeds each font once, limited to the glyphs on its pages. This keeps symbols such as `°`,
`±`, `½` and `≥` when the file includes them.

- Supply a TrueType file with `glyf` outlines and license bits permitting embedding and
  subsetting.
- PostScript outlines, collections, truncated files and cyclic glyph definitions fall back to a
  standard face.
- The original font uses the height of its capital `A`. A width-compatible substitute such as
  Liberation Sans for Arial uses its stated cap height, like the command's PNG. Both are stretched
  to the plotted length.
- Missing glyphs and control characters print as `?` and go to `missing`.

### If the font is missing

For SHX or a TrueType font without an embeddable file, the viewer supplies one of three unembedded
faces.

| A style's font                                                                        | The face    |
| ------------------------------------------------------------------------------------- | ----------- |
| Arial, Calibri, Segoe UI, Tahoma, Trebuchet MS, Verdana, and the sans-serif SHX fonts | Helvetica   |
| Times New Roman, Georgia, `romanc.shx`, `romant.shx` and `complex.shx`                | Times-Roman |
| Courier New, Consolas, `txt.shx` and `monotxt.shx`                                    | Courier     |

Helvetica, Times and Courier match the widths of Arial, Times New Roman and Courier New
respectively. Other known fonts use the face of their kind, scaled to the capital height and text
length. An unknown font outside `FONTS` uses Courier, like the picture's `Standard` style.

### Diagnose a question mark

The built-in faces replace characters outside Windows-1252, such as `≥`, with `?` and report them
to `missing`. Windows-1252 characters in 0x80–0x9F, such as `–` and `“`, retain their shapes. Both
cases use the width `measureText` assigns to `?`.

`pdfFace(font, file)` names the face a font is set in: with the file `fonts` gives for it, the
PostScript name of the file's font, such as `ArialMT`, when the PDF embeds it, and `Helvetica`,
`Times-Roman` or `Courier` otherwise.

## A set of files

A firm that keeps each sheet in a file of its own plots the set from a list of its sheets, in the
order of the set:

```ts
const sheets = [
  { drawing: siteDrawing, layout: "C-101", xrefs },
  { drawing: planDrawing, layout: "A-101", xrefs },
];
writeFileSync("set.pdf", toPDF(sheets, { deflate }));
```

Use `svgToPDF(pictures, options)` to plot the layout pictures returned by `toSVG`, one page per
picture. The command reuses its pictures this way.

Generate the pictures with the same tsdraft version. `svgToPDF` checks `data-picture` against its
own format. A `RangeError` names the first unsupported element, attribute or format.

## The command

Run `tsdraft render plan.ts --pdf`. Look beside the pictures for these outputs.

| File or report field       | Contents                                       |
| -------------------------- | ---------------------------------------------- |
| `plan.pdf`                 | Whole set. Path in `outputs.pdf`.              |
| `plan.layout-<layout>.pdf` | Single sheet. Path in `outputs.layouts[].pdf`. |
| `pdfFonts`                 | Actual faces used for the sheet                |
| `pdfMissing`               | Characters the faces lack                      |

The CLI uses the PNG's TrueType files from the operating system or Liberation Sans, Serif or Mono
for Arial, Times New Roman and Courier New. If no file is available, check `pdfFonts` for the
standard face used.

In `tsdraft dev`, open `/drawing.pdf` for the set or `/drawing.pdf?layout=<name>` for a sheet.
Both are linked from the preview.

**If there is no PDF**, check for `--draw-no-plot` or a build that omitted items refused by
`lint`. Neither command plots those pictures. See [The command](command.md).
