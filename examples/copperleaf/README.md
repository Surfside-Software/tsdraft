# Copperleaf Bungalow

Copperleaf is a demonstration drawing set made with tsdraft. Its 29 sheets show a
one-story, three-bedroom house on a sample lot in Port Charlotte, Florida: site, grading,
drainage, architecture, structure, mechanical, electrical and plumbing.

The set is unsealed. It is a software demonstration and is never for construction,
permitting, procurement or staking. No engineer or architect has signed or approved it.

## Build

You need Node 22.18 or later.

```sh
npm install
node build.mjs
```

The build takes about 5 seconds and writes:

| File | Contents |
| --- | --- |
| `Copperleaf-Site.dxf` | Model space in feet and 29 paper-space layouts in inches |
| `Copperleaf-Site.pdf` | 29 pages at 36 × 24 in., with bookmarks and links between sheets |
| `checks/cad.json` | Layouts, layer and block counts and civil viewport scales read back from the DXF |
| `checks/text.json` | Text placement problems found on each sheet; the build fails unless it is empty |
| `checks/navigation.json` | Every link in the PDF and the window it opens |

With Node 26.14.0 the outputs have these SHA-256 hashes:

```text
5824b473b5d9b2d7ca7b3af9043e5758332e2b3ab7ebc0f5a9fa88cabca55238  Copperleaf-Site.dxf
80f1db810701d0ae591e4bbf46eda9d3f0519275ee26343485fd6372c9f67056  Copperleaf-Site.pdf
```

The DXF should match on any Node version. The PDF streams are compressed with Node's zlib,
so another Node version can give the same pages with different bytes.

## What tsdraft does

tsdraft draws every sheet: linework, hatches, text, dimensions, leaders, tables, title
blocks, viewports and the two maps on G-1 and C-2. It writes the DXF and the PDF, with the
PDF's links between sheets, its bookmarks and its page labels.

Before it writes them, `build.mjs` checks the drawing with tsdraft:

- `lint` finds no errors.
- `readDXF` reads the DXF back. The build compares its layouts, viewport scales, frozen
  layers, elevation blocks and structural blocks with the source.
- `inspectDimensions` finds every dimension attached to the feature it measures.
- `inspectText` finds no overlapping, clipped or crossed text on any sheet.

Each sheet draws its links with tsdraft's `sheet.link` as the last thing it draws.
`links.mjs` lists them: the sheet index on every page, the cover list, detail and section
callouts, zoom windows on the civil sheets and the sheet numbers printed in the notes, 1,282
in all. Most of those numbers sit inside a longer line of text, so `text-references.json`
lists the box each one plots in, and the link covers just those characters. The build checks
that every sheet drew its links and that `lint` finds nothing to warn about.

tsdraft titles each bookmark with the sheet number. `bookmarks.mjs` adds the sheet's title,
as in `C-3   DRAINAGE & GRADING`, with pdf-lib. It is the only step that uses pdf-lib.

## What was computed elsewhere

The engineering numbers on the sheets come from separate calculations. They are not part of
this example. Their results are stored as JSON and the drawing reads them:

| File | Contents |
| --- | --- |
| `data/design.json` | Finished grade, sections, contours, earthwork and drainage results |
| `data/approach.json` | Driveway culvert and street water profiles |
| `data/footprint.json` | Lot corners, yard offsets and drain clearances |
| `data/base.json` | Existing ground grid from public LiDAR, and nearby parcels |
| `data/map-features.json` | Roads, canals and flood zones for the two maps |
| `data/obstructions.json` | Culvert blockage cases for the backwater check |
| `structure/results.json` | Frame, foundation, lateral and connection results |
| `services/results.json` | Water, drainage, air and power sizing results |
| `structure/basis.json`, `services/basis.json` | Design inputs the calculations used |
| `services/lines.json`, `services/risers.json` | Service routes and riser positions |

The calculations held every finished earth slope to 4 horizontal to 1 vertical or flatter
and checked the drainage, the culvert, the structural members and the service sizes. The
example does not repeat those checks. If you change a JSON file, the sheets show your values
but nothing rechecks the engineering.

## Files

- `Civil.mts` composes the set and draws the cover and the civil sheets.
- `ref/Copperleaf/` draws the plans, elevations, interiors and details.
- `structure/` draws the structural sheets. `structure/plot.mjs` checks them in the DXF.
- `services/` draws the mechanical, electrical and plumbing sheets.
- `links.mjs` lists the links between sheets, and `bookmarks.mjs` titles the bookmarks.
- `build.mjs` runs the checks and writes the DXF and the PDF.

## Limits

- The lot, ground surface, flood zone and agency criteria are study inputs. They are not a
  survey, a geotechnical report or an agency decision.
- The lot's maps measure in US survey feet from its southwest corner. The civil grid starts
  at the southeast corner, with S as feet north and T as feet west. Elevations are NAVD 88.
- Street names are invented.
- The model has the room, service and sheet counts of this set built into its checks. Do
  not reuse them for another project.
- No font files are included. The DXF names Arial, Times New Roman and Courier New text
  styles. The PDF uses the standard Helvetica and Times faces that PDF viewers supply.
  Other CAD programs and viewers may set the text slightly differently.
