import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  editDrawing,
  lintEdit,
  readDXF,
  toDXF,
  type DrawingRead,
  type EditBuilder,
  type LintEditOptions,
} from "../src/index.ts";
import { plotGrays, tableGrays } from "../src/edit/plot-ink.ts";
import { packedTable, screened } from "./plot-table.ts";

test("screening a black pen at a fifth of full ink gives gray 204", () => {
  const file = screened(2, 20);
  assert.equal(tableGrays(file)?.get(2), 204);
  assert.equal(tableGrays(screened(1, 0))?.get(1), 255);
  assert.equal(tableGrays(screened(2, 100, -1, 3))?.get(2), 225);
  assert.equal(tableGrays(screened(2, 100, -65536))?.get(2), 76);
  const ink = plotGrays({ "test.ctb": file });
  assert.equal(ink("test.CTB", 2), 204);
  assert.equal(ink("test.ctb", 1), undefined);
  assert.equal(ink("GRAYSCALE.ctb", 2), 225);
  assert.equal(ink("DWF Virtual Pens.ctb", 7), 0);
  assert.equal(ink("Screening 25%.ctb", 7), 191);
  assert.equal(ink("Screening 75%.ctb", 7), 64);
  assert.equal(ink("monochrome.ctb", 2), 0);
  assert.equal(ink("monochrome.ctb", [245, 245, 245]), 245);
  assert.equal(ink("absent.ctb", 7), undefined);
  assert.equal(plotGrays({ "One.ctb": file, "ONE.CTB": file })("one.ctb", 2), undefined);
});

test("cut, corrupt, oversized and ambiguous tables leave the ink unknown", () => {
  const good = screened(1, 10);

  for (const i of [0, 47, 48, 52, 56, 60, 66, good.length - 1]) {
    const changed = Uint8Array.from(good);
    changed[i] = changed[i]! ^ 1;
    assert.equal(tableGrays(changed), undefined);
    assert.equal(tableGrays(good.slice(0, i)), undefined);
  }

  for (const bad of [
    screened(0, 20),
    screened(256, 20),
    screened(2, 101),
    screened(1, -1),
    screened(1, 10, -1, 8),
    packedTable("plot_style{\n0{\nscreen=25\ncolor_policy=1\n}"),
    packedTable("plot_style{\n0{\nscreen=25\nscreen=5\ncolor_policy=1\n}\n}"),
    packedTable("plot_style{\n0{\nscreen=25\ncolor_policy=1\n}\n0{\n}\n}"),
    packedTable("plot_style{\n" + " ".repeat(2_100_000) + "}"),
  ])
    assert.equal(tableGrays(bad), undefined);
  assert.equal(plotGrays({ "monochrome.ctb": new Uint8Array() })("monochrome.ctb", 2), undefined);
});

async function source() {
  const d = createDrawing({ units: "in" });
  d.layer("STAMP", { color: 2 });
  d.layer("DARK", { color: 1 });
  d.layer("LIGHT", { color: 9 });
  d.layout("Plan", { paper: "ARCH D", plotStyle: "Grayscale.ctb" }, (page) => {
    page.viewport([1, 1], 4, 4, { center: [0, 0], ratio: 12 });
    page.viewport([6, 1], 4, 4, { center: [0, 0], ratio: 12 });
  });
  d.layout("Detail", { paper: "ARCH D", plotStyle: "monochrome.ctb" }, (page) => {
    page.viewport([1, 1], 4, 4, { center: [80, 0], ratio: 12 });
  });

  return readDXF(toDXF(d.build()), { geometry: true });
}

function ink(read: DrawingRead, draw: (e: EditBuilder) => void, options: LintEditOptions = {}) {
  const edit = editDrawing({ file: "plan.dxf", sha256: read.sha256, name: "revision" }, draw).build(
    read,
  );

  const found = lintEdit(edit, read, options);
  assert.deepEqual(
    found.filter((w) => w.severity === "error"),
    [],
  );

  return found.filter(
    (w) => w.rule === "edit-addition-layer" && /plots too lightly|Screening/.test(w.message),
  );
}

test("a stamp on yellow plots pale only where the grayscale layout shows it", async () => {
  const read = await source();

  const notes = (e: EditBuilder) => {
    e.model((d) => {
      d.layer("STAMP", () => {
        d.line([0, 0], [5, 0], { id: "visible" });
        d.line([80, 0], [81, 0], { id: "elsewhere" });
        d.line([0, 1], [5, 1], { color: 1, id: "dark" });
      });
      d.layer("DARK", () => d.line([0, 2], [5, 2], { color: 2, id: "own" }));
    });
    e.layout("Plan", (p) =>
      p.layer("STAMP", () => p.text([15, 6], "CHECK", { height: 0.25, id: "paper" })),
    );
    e.layout("Detail", (p) => p.layer("STAMP", () => p.line([15, 6], [15, 8], { id: "black" })));
  };

  const found = ink(read, notes);
  assert.equal(found.length, 3, JSON.stringify(found));
  assert.ok(found.every((w) => w.handle && /"Plan".*Grayscale.ctb.*225.*204/.test(w.message)));
  assert.ok(found.every((w) => /addition (paper|visible|own) /.test(w.message)));
  assert.deepEqual(ink(read, notes, { maxPlotGray: 225 }), []);
});

test("an edit's layer changes, viewport freezes and insert overrides reach the warning", async () => {
  const read = await source();

  const visible = ink(read, (e) => {
    e.layer("DARK", { color: 2 });
    e.model((d) =>
      d.layer("DARK", () => {
        d.block("TAG", {}, () => d.line([0, 0], [5, 0], { color: "ByBlock" }));
        d.insert("TAG", [0, 0], { id: "bright" });
        d.insert("TAG", [0, 5], { id: "black", color: 7 });
      }),
    );
  });

  assert.equal(visible.length, 1, JSON.stringify(visible));
  assert.match(visible[0]!.message, /bright.*DARK/);

  const hidden = ink(read, (e) => {
    for (const v of read.layouts.find((l) => l.name === "Plan")!.viewports)
      e.viewport(v.handle!, { freeze: ["STAMP"] });
    e.model((d) => d.layer("STAMP", () => d.line([0, 0], [5, 0])));
  });

  assert.deepEqual(hidden, []);
});

test("an unavailable table is reported once on its sheet and a project file takes precedence", async () => {
  const base = await source();

  const read = {
    ...base,
    layouts: base.layouts.map((l) =>
      l.name === "Plan" ? { ...l, plotStyleTable: "Office.ctb" } : l,
    ),
  };

  const notes = (e: EditBuilder) =>
    e.layout("Plan", (d) =>
      d.layer("STAMP", () => {
        d.line([1, 2], [2, 2], { id: "first" });
        d.line([1, 4], [2, 4], { id: "second" });
      }),
    );

  const unknown = ink(read, notes);
  assert.equal(unknown.length, 1);
  assert.match(unknown[0]!.message, /Screening was not checked.*Plan.*Office.ctb/);
  const pale = ink(read, notes, { plotStyleTables: { "OFFICE.CTB": screened(2, 10) } });
  assert.equal(pale.length, 2);
  assert.match(pale[0]!.message, /230 of 255/);
  assert.deepEqual(ink(read, notes, { plotStyleTables: { "Office.ctb": screened(2, 20) } }), []);
  assert.deepEqual(
    ink(base, notes, { plotStyleTables: { "Grayscale.ctb": screened(2, 100) } }),
    [],
  );
  assert.match(ink(read, notes, { maxPlotGray: -1 })[0]!.message, /maxPlotGray/);
});
