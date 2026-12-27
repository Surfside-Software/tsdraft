// Tables (docs/tables.md): the rules the reviews of the first tables proved, each with the
// smallest drawing that shows it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILT_IN_STANDARD,
  createDrawing,
  inspectText,
  lint,
  readDXF,
  toDXF,
  toSVG,
  type Drawing,
  type Table,
} from "../src/index.ts";
import { referencedByKey } from "../src/blocks.ts";
import { extents } from "../src/extents.ts";
import { isString } from "../src/guards.ts";
import { lintWithin } from "../src/lint.ts";
import { TABLE_COLOR } from "../src/rules.ts";
import { tableCost, tableRepeats } from "../src/table-walks.ts";
import { within } from "./time-limit.ts";
import { pairs } from "./dxf-groups.ts";
import { dataOf, wrong, type Data } from "./values.ts";

const boxOf = (d: Drawing, xrefs?: Parameters<typeof referencedByKey>[1]) =>
  extents(
    d.entities,
    d.textStyles,
    d.blocks,
    undefined,
    undefined,
    xrefs && referencedByKey(d, xrefs),
    undefined,
    undefined,
    undefined,
    d.tableStyles,
  );

/** A drawing whose one table holds the block `TAG`, a circle of radius 10, at a scale of 1. */
function tagged(): Drawing {
  const d = createDrawing({ units: "in" });
  d.block("TAG", {}, () => d.circle([0, 0], 10));
  d.tableStyle({ name: "S", textHeight: 1 });
  d.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "TAG", blockScale: 1 }]] });

  return d.build();
}

test("a referenced drawing's table draws and boxes the block in each of its cells", () => {
  const source = tagged();
  const host = createDrawing({ units: "in" });
  host.xref("BASE", "base.dwg");
  host.insert("BASE", [100, 0]);
  const drawn = host.build();
  const circles = (svg: string) => svg.match(/<(circle|ellipse)\b/g)?.length ?? 0;
  assert.equal(circles(toSVG(source)), 1);
  assert.equal(circles(toSVG(drawn, { xrefs: { BASE: source } })), 1);
  const own = boxOf(source);
  const placed = boxOf(drawn, { BASE: source });
  assert.deepEqual(
    placed.map((v, i) => v - (i % 2 === 0 ? 100 : 0)),
    own,
  );
  assert.ok(own[0] < 0 && own[2] > 4, "the block reaches past its column");
});

test("a referenced drawing's table draws one block in two cells twice", () => {
  const d = createDrawing({ units: "in" });
  d.block("TAG", {}, () => d.circle([0, 0], 1));
  d.tableStyle({ name: "S", textHeight: 1 });
  d.table({
    style: "S",
    at: [0, 0],
    columns: [4, 4],
    rows: [[{ block: "TAG" }, { block: "TAG" }]],
  });
  const host = createDrawing({ units: "in" });
  host.xref("BASE", "base.dwg");
  host.insert("BASE", [100, 0]);
  const svg = toSVG(host.build(), { xrefs: { BASE: d.build() } });
  assert.equal(svg.match(/<(circle|ellipse)\b/g)?.length ?? 0, 2);
});

test("a table's box holds what a cell's block draws through an xref", () => {
  const far = createDrawing({ units: "in" });
  far.circle([1000, 0], 2);
  const d = createDrawing({ units: "in" });
  d.xref("FAR", "far.dwg", { attach: true });
  d.block("TAG", {}, () => d.insert("FAR", [0, 0]));
  d.tableStyle({ name: "S", textHeight: 1 });
  d.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "TAG", blockScale: 1 }]] });
  const schedule = d.build();
  const given = { FAR: far.build() };
  // The block draws nothing of its own, so it sits at its cell's top center, as the writers put it.
  assert.ok(Math.abs(boxOf(schedule, given)[2] - 1004) < 1e-6);
  // Referenced at x 100, the view held on the far circle draws it.
  const host = createDrawing({ units: "in" });
  host.xref("BASE", "base.dwg");
  host.insert("BASE", [100, 0]);

  const svg = toSVG(host.build(), {
    xrefs: { BASE: { drawing: schedule, xrefs: given } },
    view: [1095, -10, 1110, 10],
  });

  assert.equal(svg.match(/<(circle|ellipse)\b/g)?.length ?? 0, 1);
});

test("the extents box a table's blocks once, however many places draw the table", () => {
  const d = createDrawing({ units: "in" });
  d.block("TAG", {}, () => d.circle([0, 0], 1));
  d.tableStyle({ name: "S", textHeight: 1 });
  d.table({
    style: "S",
    at: [0, 0],
    columns: Array(1000).fill(4),
    rows: Array.from({ length: 50 }, () => Array(1000).fill({ block: "TAG" })),
  });
  const one = d.build();
  const many = { ...one, entities: Array(3000).fill(one.entities[0]) };
  assert.deepEqual(
    within(2000, () => boxOf(many)),
    boxOf(one),
  );
});

const road = { block: "ROAD" };

for (const [where, cells] of Object.entries({
  title: { title: road, rows: [] },
  header: { header: [road], rows: [] },
  data: { rows: [[road]] },
})) {
  test(`lint refuses a block in a ${where} cell that would fit at a scale of 0`, () => {
    const d = createDrawing({ units: "in" });
    d.block("ROAD", {}, () => d.line([0, 0], [1e8, 0]));
    d.tableStyle({ name: "S", textHeight: 1 });
    d.table({ style: "S", at: [0, 0], columns: [4], ...cells });
    const drawing = d.build();
    const found = lint(drawing).filter((x) => x.rule === "table");
    assert.equal(found.length, 1);
    assert.match(found[0]!.message, /ROAD.*scale cannot be 0/);
    assert.throws(() => toDXF(drawing), /ROAD.*scale cannot be 0/);
  });
}

test("a table of no columns costs nothing to read, however many rows it has", () => {
  const table: Table = {
    kind: "table",
    layer: "0",
    style: "S",
    at: [0, 0],
    columns: [],
    rows: Array(2_000_000).fill([]),
  };

  within(1000, () => {
    assert.equal(tableCost(table), 0);
    assert.equal(tableRepeats()(table), 0);
  });
});

test("a table's text keeps a caret, and a style may be named TEXT", async () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "TEXT", textHeight: 1 });
  d.table({ style: "TEXT", at: [0, 0], columns: [8], rows: [["REV^A"]] });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const table = (read.model.entities ?? []).find((e) => e.kind === "table");
  assert.equal(table?.kind === "table" && table.style, "TEXT");
  assert.equal(table?.kind === "table" && table.cells[0]?.text, "REV^A");
  assert.ok(read.tableStyles.some((s) => s.name === "TEXT"));
});

test("a line feed a file stores in a cell's text ends its line, as \\P does", async () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "CELLS", textHeight: 0.2 });
  d.table({ style: "CELLS", at: [0, 0], columns: [3], rows: [["ALPHA\\PBETA"]] });
  const dxf = toDXF(d.build());

  const picture = async (text: string) =>
    toSVG(await readDXF(dxf.replaceAll("ALPHA\\PBETA", text), { geometry: true })).replace(
      / data-paragraph="[^"]*"/g,
      "",
    );

  assert.equal(await picture("ALPHA^JBETA"), await picture("ALPHA\\PBETA"));
  assert.notEqual(await picture("ALPHA^JBETA"), await picture("ALPHA BETA"));
});

test("a row that names the Standard text style keeps it", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "Body", font: "Arial" });
  d.tableStyle({
    name: "Schedule",
    textHeight: 1,
    textStyle: "Body",
    header: { textStyle: "Standard" },
  });
  d.table({ style: "Schedule", at: [0, 0], columns: [4], header: ["H"], rows: [["A"]] });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  assert.equal(read.tableStyles.find((s) => s.name === "Schedule")?.header.textStyle, "Standard");
});

test("a fitted block fits by each side it has a size along, from its base", () => {
  // A line fits along its length.
  const line = createDrawing({ units: "in" });
  line.block("L", {}, () => line.line([0, 0], [100, 0]));
  line.tableStyle({ name: "S", textHeight: 1 });
  line.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "L" }]] });
  const fitted = boxOf(line.build());
  assert.ok(fitted[0] >= -1e-9 && fitted[2] <= 4 + 1e-9, JSON.stringify(fitted));
  // A block whose base is away from what it draws is placed by what it draws.
  const based = createDrawing({ units: "in" });
  based.block("B", { base: [10, 0] }, () =>
    based.polyline(
      [
        [10, 0],
        [11, 0],
        [11, 1],
      ],
      false,
    ),
  );
  based.tableStyle({ name: "S", textHeight: 1 });
  based.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "B", blockScale: 1 }]] });
  assert.ok(boxOf(based.build())[0] >= -1e-9);
});

test("a fitted block fits by all it draws, a layer that does not plot included", () => {
  const d = createDrawing({ units: "in" });
  d.layer("CON", { color: 1, plot: false });
  d.block("B", {}, () => {
    d.line([0, 0], [1, 1]);
    d.layer("CON", {}, () => d.line([0, 0], [100, 100]));
  });
  d.tableStyle({ name: "S", textHeight: 1 });
  d.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "B" }]] });
  // The unit line is drawn at the scale that fits the 100-unit one, which does not plot.
  const svg = toSVG(d.build());
  const drawn = svg.slice(svg.indexOf('data-block="B"')).match(/x1="([-0-9.]+)".*?x2="([-0-9.]+)"/);
  assert.ok(drawn);
  assert.ok(Number(drawn[2]) - Number(drawn[1]) < 0.1, drawn[0]);
});

test("the builder holds a cell's text to its row's font", () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "SHX", font: "romans.shx" });
  d.tableStyle({ name: "S", textHeight: 1, textStyle: "SHX" });
  assert.throws(() => d.table({ style: "S", at: [0, 0], columns: [4], rows: [["%%c"]] }));
});

test("lint stops at the first hole in a sparse list of table styles", () => {
  const d = createDrawing({ units: "in" }).build();
  const tableStyles = [{ name: "S", textHeight: 1 }];
  tableStyles.length = 2 ** 32 - 1;
  Object.defineProperty(tableStyles, 2, {
    get() {
      throw new Error("read past the first hole");
    },
  });

  assert.deepEqual(
    within(500, () => lint({ ...d, tableStyles })),
    [
      {
        rule: "table-style",
        severity: "error",
        message: "tableStyles has no item at index 1. An array cannot have empty slots",
        item: "tableStyles",
      },
    ],
  );
});

test("sharing a table style costs and reports its unknown keys once", () => {
  const d = tagged();
  let reads = 0;

  const style = {
    get name() {
      reads++;

      return "S";
    },
    textHeight: 1,
  };

  for (let i = 0; i < 6000; i++) Object.defineProperty(style, `extra${i}`, { enumerable: true });

  const drawing: Drawing = {
    ...d,
    entities: [
      ...d.entities,
      { kind: "text", layer: "0", at: [10, 0], height: 1, rotation: 0, value: "A" },
    ],
    tableStyles: Array.from({ length: 6000 }, () => style),
  };

  const problems = within(500, () => lint(drawing, { standard: BUILT_IN_STANDARD }));

  assert.equal(problems.filter((p) => p.message.includes("unknown field")).length, 6000);
  assert.ok(!problems.some((p) => p.rule === "check-capped"));
  assert.equal(reads, 1);
  within(500, () => toSVG(drawing));
  assert.equal(reads, 2);
  within(500, () => inspectText(drawing));
  assert.equal(reads, 3);
});

test("distinct table styles share one cell-style copy", () => {
  let keyReads = 0;
  let heightReads = 0;

  const title = new Proxy(
    {
      get textHeight() {
        heightReads++;

        return 1;
      },
    },
    {
      ownKeys(target) {
        keyReads++;

        return Reflect.ownKeys(target);
      },
    },
  );

  for (let i = 0; i < 6000; i++) Object.defineProperty(title, `extra${i}`, { enumerable: true });

  const drawing = {
    ...tagged(),
    tableStyles: Array.from({ length: 6000 }, (_, i) => ({
      name: i === 0 ? "S" : `S${i}`,
      textHeight: 1,
      title,
    })),
  };

  const problems = within(500, () => lint(drawing));

  assert.equal(
    problems.filter((p) => p.message.endsWith('title has no field "extra0"')).length,
    6000,
  );
  assert.equal(keyReads, 1);
  assert.equal(heightReads, 1);
  within(1000, () => toSVG(drawing));
  assert.equal(keyReads, 1);
  assert.equal(heightReads, 2);
  within(1000, () => inspectText(drawing));
  assert.equal(keyReads, 1);
  assert.equal(heightReads, 3);
});

test("inherited table-style keys are budgeted in lint and not read for pictures", () => {
  let keyReads = 0;
  let nameReads = 0;
  const proto = { textHeight: 1 };

  for (let i = 0; i < 6000; i++) Object.defineProperty(proto, `extra${i}`, { enumerable: true });

  const drawing = {
    ...tagged(),
    tableStyles: Array.from(
      { length: 6000 },
      (_, i) =>
        new Proxy(
          Object.setPrototypeOf(
            {
              get name() {
                nameReads++;

                return i === 0 ? "S" : `S${i}`;
              },
              textHeight: 1,
            },
            Object.create(proto),
          ),
          {
            ownKeys(target) {
              keyReads++;

              return Reflect.ownKeys(target);
            },
          },
        ),
    ),
  };

  assert.ok(lintWithin(drawing, {}, 256).some((p) => p.rule === "check-capped"));
  assert.equal(nameReads, 0);
  assert.equal(keyReads, 0);

  const problems = within(2000, () => lint(drawing));

  assert.ok(problems.some((p) => p.message.includes('unknown field "extra0"')));
  assert.ok(problems.some((p) => p.rule === "check-capped"));
  assert.ok(nameReads < 6000);
  keyReads = 0;
  within(1000, () => toSVG(drawing));
  assert.equal(keyReads, 0);
  within(1000, () => inspectText(drawing));
  assert.equal(keyReads, 0);
});

test("a table style whose read throws keeps its name in lint and is missing from pictures", () => {
  const reads: string[] = [];

  const style = new Proxy<Data>(
    { name: "S", textHeight: 1 },
    {
      ownKeys(target) {
        reads.push("keys");

        return Reflect.ownKeys(target);
      },
      get(target, field) {
        reads.push(String(field));

        if (field === "data") throw new Error("a hostile getter");

        return isString(field) ? target[field] : undefined;
      },
    },
  );

  const drawing = wrong<Drawing>({
    format: 0,
    units: "in",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    tableStyles: [style, style],
    entities: [{ kind: "table", layer: "0", style: "S", at: [0, 0], columns: [1], rows: [["A"]] }],
  });

  const problems = within(500, () => lint(drawing));
  assert.deepEqual(problems, [
    {
      rule: "table-style",
      severity: "error",
      message: 'Table style "S" cannot be read',
      tableStyle: "S",
      item: "tableStyles[0]",
    },
  ]);
  assert.deepEqual(reads, [
    "keys",
    "name",
    "textStyle",
    "textHeight",
    "horizontalMargin",
    "verticalMargin",
    "title",
    "header",
    "data",
  ]);
  assert.doesNotThrow(() => within(500, () => toSVG(drawing)));
  assert.doesNotThrow(() => within(500, () => inspectText(drawing)));
});

test("a table whose style the drawing lacks draws nothing and throws nothing", () => {
  const drawing = wrong<Drawing>({
    format: 0,
    units: "in",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "table", layer: "0", at: [0, 0], columns: [1], rows: [["A"]] }],
  });

  assert.doesNotThrow(() => toSVG(drawing));
  assert.doesNotThrow(() => inspectText(drawing));
});

test("a table's widths and heights are checked added up, in the builder and in lint", () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "S", textHeight: 1 });

  const table = {
    style: "S",
    at: [0, 0],
    columns: [4, 4],
    rows: [
      ["A", "B"],
      ["C", "D"],
    ],
    rowHeights: [1, 1],
  } as const;

  assert.throws(
    () => d.table({ ...table, columns: [9e99, 9e99] }),
    /column widths, added up, must be under 1e100/,
  );
  assert.throws(
    () => d.table({ ...table, rowHeights: [9e99, 9e99] }),
    /row heights, added up, must be under 1e100/,
  );
  d.table(table);
  const built = d.build();

  const changed = (fields: Data): Drawing => ({
    ...built,
    entities: [wrong({ ...dataOf(built.entities[0]!), ...fields })],
  });

  assert.deepEqual(
    lint(changed({ columns: [9e99, 9e99] })).map((p) => [p.rule, p.message]),
    [
      [
        "table",
        "table #0: A table's column widths, added up, must be under 1e100, because the leading CAD app reads only two exponent digits from DXF",
      ],
    ],
  );
  assert.deepEqual(
    lint(changed({ rowHeights: [9e99, 9e99] })).map((p) => [p.rule, p.message]),
    [
      [
        "table",
        "table #0: A table's row heights, added up, must be under 1e100, because the leading CAD app reads only two exponent digits from DXF",
      ],
    ],
  );
});

test("a table's style-driven row heights and turned corners cannot pass 1e100", () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "TALL", textHeight: 6e99 });
  const table = { style: "TALL", at: [0, 0], columns: [4], rows: [["A"]] } as const;
  assert.throws(() => d.table(table), /row heights, added up, must be under 1e100/);

  const turned = createDrawing({ units: "in" });
  turned.tableStyle({ name: "S", textHeight: 1 });
  assert.throws(
    () =>
      turned.table({
        style: "S",
        at: [0, 0],
        rotation: 45,
        columns: [9e99],
        rows: [["A"]],
        rowHeights: [9e99],
      }),
    /corners, as turned, must stay under 1e100/,
  );
  // Written as the writer writes the direction of a turned table, this corner is at 1e100;
  // unrounded sine and cosine leave it one double short.
  assert.throws(
    () =>
      turned.table({
        style: "S",
        at: [0, 0],
        rotation: 45,
        columns: [9.1421356237309473e99],
        rows: [["A"]],
        rowHeights: [5e99],
      }),
    /corners, as turned, must stay under 1e100/,
  );

  for (const rotation of [296, 1e308]) {
    assert.throws(
      () =>
        turned.table({
          style: "S",
          at: [0, 0],
          rotation,
          columns: [9e99],
          rows: [["A"]],
          rowHeights: [9e99],
        }),
      /corners, as turned, must stay under 1e100/,
      String(rotation),
    );
  }

  const built = createDrawing({ units: "in" });
  built.tableStyle({ name: "S", textHeight: 1 });
  built.table({ style: "S", at: [0, 0], columns: [4], rows: [["A"]] });
  const drawing = built.build();

  const tall: Drawing = {
    ...drawing,
    tableStyles: [{ name: "S", textHeight: 6e99 }],
  };

  assert.deepEqual(
    lint(tall).map((p) => [p.rule, p.message]),
    [
      [
        "table",
        "table #0: A table's row heights, added up, must be under 1e100, because the leading CAD app reads only two exponent digits from DXF",
      ],
    ],
  );
});

test("a table takes no color of its own, from the builder or from lint", () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "S", textHeight: 1 });
  const table = { style: "S", at: [0, 0], columns: [4], rows: [[{ text: "A" }]] } as const;
  // @ts-expect-error: its style and its cells give its colors.
  assert.throws(() => d.table({ ...table, color: 1 }), /A table has no color of its own/);
  d.table({ ...table, color: "ByLayer" });
  const built = d.build();

  const colored: Drawing = {
    ...built,
    entities: [wrong({ ...dataOf(built.entities[0]!), color: 3 })],
  };

  assert.deepEqual(
    lint(colored).map((p) => [p.rule, p.message]),
    [["entity-color", `table #0: ${TABLE_COLOR}`]],
  );
});

test("a drawing whose only named handles are its table styles has $HANDSEED above them", () => {
  const d = createDrawing({ units: "in" });
  d.tableStyle({ name: "S", textHeight: 1 });
  d.line([0, 0], [1, 1]);
  const p = pairs(toDXF(d.build()));
  const seed = BigInt(`0x${p[p.findIndex(([c, v]) => c === 9 && v === "$HANDSEED") + 1]![1]}`);

  const handles = p
    .slice(p.findIndex(([c, v]) => c === 0 && v === "ENDSEC"))
    .filter(([c]) => c === 5 || c === 105);

  assert.ok(handles.every(([, v]) => BigInt(`0x${v}`) < seed));
});

test("the boxes of tables' blocks in referenced drawings count against one limit", () => {
  const source = (): Drawing => {
    const d = createDrawing({ units: "in" });
    d.block("C", {}, () => {
      for (let i = 0; i < 100; i++) d.attribute(`A${i}`, [0, i], { value: "v", height: 1 });
    });
    d.block("TAG", {}, () => {
      for (let i = 0; i < 10; i++) d.insert("C", [i, 0]);
    });
    d.tableStyle({ name: "S", textHeight: 1 });
    d.table({ style: "S", at: [0, 0], columns: [4], rows: [[{ block: "TAG" }]] });

    return d.build();
  };

  const host = createDrawing({ units: "in" });
  const xrefs: Record<string, Drawing> = {};

  for (const name of ["A", "B", "C", "D"]) {
    host.xref(name, `${name}.dwg`);
    host.insert(name, [0, 0]);
    xrefs[name] = source();
  }

  const d = host.build();

  const box = (most: number) =>
    extents(d.entities, [], [], undefined, undefined, referencedByKey(d, xrefs), [], [], most);
  // Each table's block costs some 360 units, under the limit alone and over it together.

  assert.throws(() => box(1000), RangeError);
  assert.ok(box(2000));
});
