# Examples

Run `pnpm example` for the kitchen, site plan, permit set and shower details.
It writes DXF files and SVG or PDF previews to `examples/out/`.
[Copperleaf](#copperleaf-bungalow) has its own build.

## Outdoor kitchen

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/assets/outdoor-kitchen-dark.svg">
  <img src="../docs/assets/outdoor-kitchen-light.svg" alt="An elevation of an outdoor kitchen wall with a refrigerator, a gas grill under a vent hood and a sink below a window, beside a wall section through the grill from the footing to the attic" width="100%">
</picture>

An elevation of an outdoor kitchen wall and a wall section through its grill,
at 3/8" = 1'-0". The section runs from the footing and its reinforcing, through
the masonry wall and the cabinet, to the hood's duct, the ceilings and the
insulation above them. The wall, the counter and the run of cabinets are
parameters at the top of [`outdoor-kitchen.ts`](outdoor-kitchen.ts), and every
position, dimension and size in a note is worked out from them. Change the
grill from 36 to 42 inches and the cabinets move, the dimensions change and the
note says 42".

```sh
node examples/outdoor-kitchen.ts
```

The dimensions are dimension objects in one style, in feet and inches with
architectural ticks, and the notes are leaders in one leader style, so CAD
measures the dimensions again when their points move and moves each note as
one. The stucco stipple, hatching, earth, insulation, dashed lines, break lines
and view titles come from [`lib/drafting.ts`](lib/drafting.ts). Each function
takes the drawing builder and draws lines, polylines, circles, arcs and text,
so a CAD program opens them as plain geometry.

## Site plan

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/assets/site-plan-dark.svg">
  <img src="../docs/assets/site-plan-light.svg" alt="A landscape sheet, 3 wide to 2 tall, inside a border. At the left, a permit-style site plan at 1 inch to 10 feet: a lot with its bearings, setback lines, a building footprint with dimension strings, a driveway, a sidewalk, trees and the street, a revision cloud around the driveway, with a north arrow, the view title and a graphic scale under it. To its lower right, a key plan at 1 inch to 40 feet: the lot, its setbacks, the building and the trees, turned 30 degrees, with its own turned north arrow and title. At the right, a column of site data, general notes, a legend and abbreviations, and in the lower right corner a title block with the project, the sheet title, the date, the scale and the sheet number C-101" width="100%">
</picture>

The example sheet: a permit-style site plan on an ARCH D sheet, 36 by 24 inches,
at 1" = 10'. It is the file to copy to start a drawing.

[`site-plan.ts`](site-plan.ts) keeps two spaces, as a drafter does:

- **Model space** holds the site at its true size, in feet: the lot from its
  plat dimensions, the setbacks, the building footprint, the driveway, the
  street and the trees. The annotation that is read in the plan is there too:
  bearings and distances, dimensions, leaders and labels. Each names the view
  `plan`, which sizes it by how large it plots at the view's scale. The
  dimensions are dimension objects in the standard's dimension style at that
  scale, so CAD measures them, and the leaders are leader objects in its
  leader style, one with two shafts. A revision cloud wraps the driveway and
  its label, one polyline of arcs that bulge out of its outline so that it
  crosses neither, with a delta that holds the revision's number.
- **The layout `C-101`** holds the sheet, in inches of paper: the border, the
  title block, a column of site data, general notes, a legend and
  abbreviations, and under each view its north arrow and its title, and under
  the plan a graphic scale. A text there has the height it plots at.

One viewport shows the view on the layout at its scale. A second shows the
view `key-plan` of the same model space, at 1" = 40' and turned 30 degrees with
`twist`, and freezes the layers that are sized for the plan or run to its
edges with `frozenLayers`: the dimensions, the text, the revision, the property
corners, the adjoining lot lines, the pavement and the centerline. So the key plan shows the
lot, its setbacks, the building and the trees, and the plan's viewport still
shows everything. The key plan's north arrow is turned as far as its view. Both
viewports are on a layer that does not plot, so their borders stay off the
page. The leading CAD app opens the file on the sheet and plots it on a page 36 by 24
inches, with the title block's scale reading AS NOTED.

Where a thing could go either way, the example puts it with what it belongs
to. The north arrow and the graphic scale describe a view, not the site, so
they are on the sheet beside the view's title, and the scale is numbered from
the viewport's ratio. The legend is part of the sheet. Its lines are drawn on
the plan's own layers, and its dashes are as long as the plan's, because
the leading CAD app sizes dashes on the paper in a viewport and on the sheet alike. The
street and the adjoining lot lines are part of the site: they run to the sides
of what the viewport shows, where it cuts them off.

The layout is on the standard's sheet format `arch-d`, which gives its paper,
its title block and the zones it is laid out by, in inches: the border half an
inch inside the paper, the zone `views` in the left 27 inches of the drawing
area, which the key plan's viewport, a square 6 1/2 inches across, shares with
the plan's at its lower right, above the zone `viewTitles` for the views'
titles, and the
zone `notes`, a column 7 inches wide, above the title block, 6 1/2 by 3 inches
in the lower right corner. The paper is full bleed, and the border is still
inside it: the leading CAD app plots a line on the left, bottom or right edge of the paper
with half its width off the page, and does not plot a line on the top edge.

The border and the title block are the standard's, one block, `TITLE BLOCK`,
which `sheet.titleBlock()` places. Its fields are attributes: the project, the
sheet's title and number, the date, the scale, and who drew and checked it. It
also has a table for revisions and an area for a seal. The title comes from the
call, the project, the date and who drew and checked it from `createDrawing`'s
`fields`, the number from the layout's name and the scale from the viewport,
and in CAD each stays an attribute. The view title's attributes have tags of
their own, `VIEW_TITLE` and `VIEW_SCALE`, so no tag names two fields.
[Title blocks](../docs/title-blocks.md) has more, and the way to use a firm's
own border.

The trees, the property corners, the north arrow and the view title are blocks
too. The north arrow's head is one polyline that widens from nothing at its tip,
which CAD programs fill. The tree and the property corner are in the plan and in the legend, so
each is inserted in model space and on the layout: the tree at each tree's
radius in the plan and at 3/16 inch in the legend.

The sheet is drawn to a standard of its own, `standard`, which extends
`BUILT_IN_STANDARD` with the layers `V-TREE` and `C-ANNO-REVS`. Each layer is named, and its color,
linetype, pen and plot flag are the standard's. The standard's linetype scale
is a length of paper, 1/2. Each text names a role of the standard, which gives
its text style and the height it plots at; the title block's texts are in a
text style of its own, `TITLE BLOCK`. The
view `plan` is at a scale of the standard, `1in-10ft`. Draw it at `1in-20ft`
and nothing on the sheet moves: the plan is half as large in its viewport, and
its text keeps its plotted height. The sheet holds the plan at 1" = 10' and at
1" = 20'. At a larger scale the plan is taller than its viewport.

The picture is the layout, as `toSVG(drawing, { layout: "C-101" })` draws the
sheet, in the page's colors. `sitePlan(scale)` builds the sheet at a scale of
the standard and returns the drawing with where its parts lie: `drawingArea`,
`titleBlock`, the box of each of its `fields`, the `viewport` and the
`keyPlan` on the paper, in inches, and `view`, the part of model space the
plan's viewport shows. A test
builds it at `1in-10ft` and at `1in-20ft`. It holds model space inside the
view, the sheet inside the border,
everything but the title block out of the title block's space and off the
viewports, the texts of each space off one another, and each field inside its
box.

The file's default export is the drawing, and it writes its DXF, the SVG of
model space and the SVG of the sheet only when it is run:

```sh
node examples/site-plan.ts
```

It also exports `intent`: the residence keeps out of the setbacks, 25 feet at
the front, 20 at the rear and 7 1/2 at each side, measured from the lot's
sides in the order `rect` draws them. The lot and the residence have the ids
`lot` and `residence`, by which the intent names them. `tsdraft render` and
`tsdraft dev` check it on each build, and a run of the file prints the result.
Move the residence toward the street and the command warns that it is in the
front setback, with the distance it keeps. [Checks of intent](../docs/intent.md)
has more.

## Permit set

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/assets/plan-set-A-101-dark.svg">
  <img src="../docs/assets/plan-set-A-101-light.svg" alt="Sheet A-101 of the permit set, the first floor plan at 1/4 inch to 1 foot: walls, doors, windows, the stair and the fixtures, with door and window tags, room names and areas, dimension strings, revision clouds, plan notes and a legend, inside a border with the firm, the project and the sheet number in a strip down the right side" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/assets/plan-set-A-201-dark.svg">
  <img src="../docs/assets/plan-set-A-201-light.svg" alt="Sheet A-201 of the permit set, the south and north elevations of a two-story house with a hip roof at 1/4 inch to 1 foot, with level markers in feet above the datum, flood elevations, window tags, notes and a table of levels, inside the same border" width="100%">
</picture>

[`plan-set/`](plan-set) is a permit set for a two-story house on a canal lot in
Florida, in 15 sheets on ARCH D: a cover with the sheet index and the code data,
the site plan, the floor plans and the roof plan, the elevations, a building
section with a wall section, the door and window schedules, the foundation plan,
the framing plans and the structural details, and the mechanical, electrical and
plumbing sheets. It is one drawing in inches, with a layout for each sheet.

The project, the owner, the address, the engineer and the firm are made up. The
set shows how a whole set is drawn with tsdraft. It is not a design to build
from: no engineer designed it, and its seal reads "DEMONSTRATION SET, NOT FOR
CONSTRUCTION".

```sh
node examples/plan-set/set.ts
```

It writes the set to `examples/out/plan-set/plan-set.dxf`, the border to
`Set up/TB-ARCHD.dxf` beside it and an SVG of each sheet with its border.
The file's default export is the drawing, so `tsdraft render` and `tsdraft dev`
take it too. It also exports the border's
drawing as `xrefs`, which the pictures draw on each sheet, and `intent`, the
zoning setbacks, which `tsdraft render` and `tsdraft dev` check on each build.

How it is put together:

- [`model/house.ts`](plan-set/model/house.ts) is the house, once: its walls,
  openings, rooms, plate heights, floor depth and roof, in inches from the
  southwest corner of the main block. Every sheet reads it. The floor plans, the
  foundation and framing plans and the mechanical and electrical plans draw the
  same walls, and the elevations, the section and the plumbing risers take their
  heights from it.
- The schedules and tables are worked out in code. The door and window schedules
  list the openings of the model, with each window's design pressure. The cover
  adds up the areas of the house. The panel schedule and the service load count
  the devices the power plan places. The plumbing fixture schedule adds up the
  fixture units of its fixtures. [`project.ts`](plan-set/project.ts) holds the
  project, the firm and the design criteria that the cover, the notes and the
  title block read.
- [`lib/kit.ts`](plan-set/lib/kit.ts) defines the layers, the text styles, the
  symbols as blocks and the helpers the sheets share, and
  [`lib/plan.ts`](plan-set/lib/plan.ts) draws a floor plan of a level at any
  origin. Each sheet draws its views in model space at an origin of its own, so
  no viewport shows another sheet's views, and sizes their annotation for the
  view's scale with `fromPaper`.
- The border is a drawing of its own, `borderDrawing()` in
  [`lib/titleblock.ts`](plan-set/lib/titleblock.ts). Each layout places it as the
  xref `TB-ARCHD`, from the path `Set up/TB-ARCHD.dwg`, the way a firm keeps its
  border in a file of its own. The sheet's fields, such as its title, number,
  date and scale, are the attributes of a block, `SHEET FIELDS`, inserted over
  the border. To load the border in CAD, save its DXF as that DWG, in a
  `Set up` folder beside the set's file.

What the set does not do yet, because tsdraft cannot:

- Hatches and fills are loose lines: earth, insulation and stipple from
  [`lib/drafting.ts`](lib/drafting.ts), and concrete, batt insulation and fill
  from [`sheets/elevations-lib.ts`](plan-set/sheets/elevations-lib.ts).
- A note is single-line texts, one for each line, broken with `measureText`.
- The title block's fields are attributes the code sets, not fields that CAD
  fills from the file and the layout.

The set is also drawn without a standard. Its layers, text styles and text
heights are its own, in `lib/kit.ts`, and its border is an xref and a block of
its own rather than a standard's title block. To draw a sheet of your own, start
from the [site plan](#site-plan), which takes its sheet format, title block,
layers and text roles from a standard.

## Recessed shower

[![Bonded membrane at the drain flange and sill](../docs/assets/shower-bonded.png)](https://tsdraft.com/drawings/shower-bonded.pdf#page=2)

Run `node examples/shower/shower.ts` from the package root. The
[model](shower/shower.ts) writes a DXF and a three-page PDF per system in
`examples/out/shower/`. These are drafting examples only. Do not build from them.

| System                                                            | Section | Drain and sill | Grading plan |
| ----------------------------------------------------------------- | ------- | -------------- | ------------ |
| [PVC liner](https://tsdraft.com/drawings/shower-pvc.pdf)          | P-1     | P-2            | P-3          |
| [Bonded membrane](https://tsdraft.com/drawings/shower-bonded.pdf) | P-4     | P-5            | P-6          |

Compare the second pages. Two viewports enlarge the drain and sill from the
section, with dimensions and leaders drawn in paper space. The last page uses
the grate edges to calculate the run and rise to each point in the grade table.

## Copperleaf bungalow

[![B-1, the furnished floor plan and front porch](../docs/assets/copperleaf-b1.png)](https://tsdraft.com/drawings/copperleaf.pdf#page=9)

[Open all 29 sheets](https://tsdraft.com/drawings/copperleaf.pdf) and use the index to jump to a drawing.

[`copperleaf/`](copperleaf) is a set of 29 sheets on 36 × 24 inch paper for a
one-story, three-bedroom house on a sample lot in Florida: a cover, seven civil
sheets, six building sheets, eleven structural sheets, and the mechanical,
electrical and plumbing sheets. The set is unsealed. It shows what tsdraft can
draw and is never for construction.

It is a project of its own, unlike the examples above. It installs tsdraft from
npm, so run it in its folder:

```sh
cd examples/copperleaf
npm install
node build.mjs
```

The build checks the set with `lint`, `readDXF`, `inspectDimensions` and
`inspectText`, then writes `Copperleaf-Site.dxf` and `Copperleaf-Site.pdf`. Each
sheet draws its links with `sheet.link` as the last thing it draws: the sheet
index on every page, the cover's list of drawings, the section and detail
callouts, the civil sheets' zoom windows and the sheet numbers printed in the
notes, 1,282 links in all. The engineering numbers come from calculations kept
outside the example, stored as JSON that the sheets read.
[Its README](copperleaf/README.md) says what tsdraft does there and what it
does not.
