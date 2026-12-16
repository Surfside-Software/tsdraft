# Tables

Use `d.table` in an R2018 drawing for a schedule, legend or calculation. A drafter can edit cells,
resize columns and add rows with CAD table commands.

This door schedule has four columns. The SIZE header spans two columns, D2 spans two rows and the
last cell holds a block.

```ts
const d = createDrawing({ units: "in" });
d.layer("A-ANNO-SCHD", { color: 7 });
d.textStyle({ name: "NOTES", font: "Arial" });
d.block("SWATCH-CONC", {}, () => d.rect([0, 0], 1, 0.5));

d.tableStyle({
  name: "SCHEDULE",
  textStyle: "NOTES",
  textHeight: 0.1,
  title: { textHeight: 0.15 },
  header: { lineweight: 0.35 },
  data: { align: "left", valign: "middle" },
});

d.layout("A-601", { paper: "ARCH D" }, () => {
  d.layer("A-ANNO-SCHD", {}, () => {
    d.table({
      style: "SCHEDULE",
      at: [1, 22],
      columns: [0.6, 0.8, 0.8, 2.4],
      title: "DOOR SCHEDULE",
      header: ["MARK", { text: "SIZE", columnSpan: 2 }, null, "NOTES"],
      rows: [
        ["D1", "3'-0\"", "7'-0\"", "SOLID CORE, 20 MIN. RATED, CLOSER"],
        [{ text: "D2", rowSpan: 2 }, "2'-8\"", "6'-8\"", "HOLLOW CORE"],
        [null, "2'-6\"", "6'-8\"", { block: "SWATCH-CONC" }],
      ],
    });
  });
});
```

**Check the sheet.** In A-601, the two size columns sit beneath one heading. The second D2 row
starts with `null` so the widths still line up.

## A table style

Define a named style with `d.tableStyle(definition)` before the first table that uses it. Each
name must be unique. The leading CAD app reserves `"Standard"`. tsdraft writes that style
alongside yours, but you cannot define or use it.

| Field              | What it sets                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `name`             | The style's name, held to the rules of a dimension style's name.                                |
| `textStyle`        | The text style of its cells. `"Standard"` unless given.                                         |
| `textHeight`       | The height of its cells' capitals, for each kind of row that gives none. Greater than 0.        |
| `horizontalMargin` | The room between a cell's sides and its content. A third of `textHeight` unless given.          |
| `verticalMargin`   | The room between a cell's top and bottom and its content. A third of `textHeight` unless given. |
| `title`            | The cell style of the title row.                                                                |
| `header`           | The cell style of the header row.                                                               |
| `data`             | The cell style of the data rows.                                                                |

### Set cell defaults

Title and header cells center their contents both ways. Data cells start at the top center.
Override them separately in `title`, `header` or `data`.

| Cell setting              | Options                           |
| ------------------------- | --------------------------------- |
| `textStyle`, `textHeight` | Typeface style and text size      |
| `align`                   | `"left"`, `"center"` or `"right"` |
| `valign`                  | `"top"`, `"middle"` or `"bottom"` |
| `color`, `fill`           | Color index from 1 to 255         |
| `lineweight`              | Border thickness in millimetres   |

## A table

`d.table(options)` draws a table on the current layer, its upper left corner at `at`.

| Field          | What it sets                                                                     |
| -------------- | -------------------------------------------------------------------------------- |
| `style`        | A table style of the drawing.                                                    |
| `at`           | Its upper left corner.                                                           |
| `rotation`     | Degrees counterclockwise. 0 unless given.                                        |
| `columns`      | The width of each column, from the left.                                         |
| `title`        | The title, in one cell across every column. Missing, the table has no title row. |
| `header`       | The header row, a cell for each column. Missing, the table has no header row.    |
| `rows`         | The data rows, from the top, each a list of a cell for each column.              |
| `titleHeight`  | The least height of the title row.                                               |
| `headerHeight` | The least height of the header row.                                              |
| `rowHeights`   | The least height of each data row, or `null` for as tall as its cells need.      |

### Fill a cell or span

Each row holds a cell for each column. A cell is its text, as a string, or an object:

| Field             | What it sets                                                                       |
| ----------------- | ---------------------------------------------------------------------------------- |
| `text`            | Its text, with a paragraph's codes. `\P` breaks a line.                            |
| `block`           | A block of the drawing in place of a text. It takes no attribute values.           |
| `blockScale`      | The block's scale. Missing, the block is scaled to fit the cell, less its margins. |
| `columnSpan`      | How many columns it spans, to the right. 1 unless given.                           |
| `rowSpan`         | How many rows it spans, down. 1 unless given.                                      |
| `align`, `valign` | Where its content sits in it, in place of its row's cell style.                    |
| `textHeight`      | The height of its text's capitals.                                                 |
| `color`           | The color index of its text.                                                       |
| `fill`            | The color index it is filled with, as a swatch.                                    |

Keep one entry per column, even across a span. Put `null` in each covered position so `rows[r][c]`
always refers to column `c`. A span stays within the header or the data rows. It cannot cross
between them.

## How a table is laid out

Use `measureTable` before placing anything beneath the table. An edit in the leading CAD app lays
the table out again, following these rules.

### Text and row height

- Text wraps at the column width minus two horizontal margins. A long word breaks before the first
  character whose ink would cross the boundary.
- Allow the greater of the text box and four thirds of the text height, plus two vertical margins.
  For a block, allow the scaled block height plus those margins.
- The tallest cell sets the row height, subject to its specified minimum. Extra height from a
  spanning cell goes into the last covered row.

### Blocks and borders

- `align` and `valign` place a block by its box. Scaling to fit includes its geometry on
  nonplotting layers.
- Tables in referenced drawings also show the blocks in their cells.
- A shared border uses the lineweight of the row below it. Adjacent pieces join while the
  lineweight matches.

`measureTable(options, style, textStyles, blocks)` gives a table's width and height, and the
height of each row, as `d.table` lays it out, for placing what goes below it.

## What lint reports

| Rule                    | What it reports                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table-style`           | A table style that cannot be written, or one in an R12 drawing.                                                                                                                                                              |
| `duplicate-table-style` | A second table style of a name the drawing has, compared as the leading CAD app does.                                                                                                                                        |
| `undefined-table-style` | A table whose style the drawing does not have, or that names `"Standard"`.                                                                                                                                                   |
| `table`                 | A table with a row of the wrong length, a span past the table or over another, a `null` no span covers, a cell of a block the drawing lacks, a block its fit would scale to 0, a table in a block, or one in an R12 drawing. |
