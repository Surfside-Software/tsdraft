import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, measureTable, type Point } from "../src/index.ts";
import { ofKind } from "./values.ts";

test("builder options take point variables and keep a copy as a pair", () => {
  const d = createDrawing();
  const at = [3, 4];
  const tip: readonly number[] = [1, 1];
  const table = { style: "T", columns: [2], rows: [["A"]], at };
  const style = { name: "T", textHeight: 0.1 };
  d.paragraph("PLAN", { at });
  d.tableStyle(style).table(table);
  d.leaderStyle({ name: "N", textHeight: 0.1, landing: 0.2, arrowSize: 0.1, gap: 0.1 });
  d.leader("NOTE", { style: "N", at, to: tip });
  d.dimensionStyle({
    name: "D",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0.1,
    extensionBeyond: 0.1,
    textGap: 0.05,
    precision: 1,
  });
  d.ordinateDimension([5, 2], [5, 12], { style: "D", axis: "x", origin: at });
  d.block("MARK", { base: at }, () => d.circle([0, 0], 1));
  d.layout("A", { paper: "ARCH D" }, (page) => {
    page.viewport([1, 1], 16, 12, { center: at, ratio: 12 });
  });
  assert.equal(measureTable(table, style).width, 2);
  at[0] = 7;
  const drawing = d.build();
  const [paragraph, schedule, leader, dimension] = drawing.entities;

  const saved: Point[] = [
    ofKind(paragraph, "paragraph").at,
    ofKind(schedule, "table").at,
    ofKind(leader, "leader").at,
    ofKind(dimension, "ordinate-dimension").origin,
  ];

  for (const pair of saved) assert.deepEqual(pair, [3, 4]);

  assert.deepEqual(drawing.blocks?.[0]?.base, [3, 4]);
  assert.deepEqual(drawing.layouts?.[0]?.viewports[0]?.center, [3, 4]);
});

test("a list of clip points and a start tangent can come from variables", () => {
  const d = createDrawing();

  const clip = [
    [1, 1],
    [3, 4],
  ];

  const startTangent = [1, 0];
  d.image("map.png", [0, 0], { pixels: [50, 50], width: 5, clip });
  d.underlay("map.pdf", [0, 0], { pageSize: [5, 5], clip });
  d.spline(
    [
      [0, 0],
      [1, 1],
      [3, 1],
    ],
    { startTangent },
  );
  d.hatch(
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    { pattern: { spacing: 0.2, origin: clip[0]! } },
  );
  clip[0]![0] = 0;
  const [image, underlay] = d.build().entities;
  assert.deepEqual(ofKind(image, "image").clip?.[0], [1, 1]);
  assert.deepEqual(ofKind(underlay, "underlay").clip?.[0], [1, 1]);
});

test("point variables still need exactly two coordinates that the drawing can store", () => {
  for (const at of [[], [1], [0, 1, 2], [Number.NaN, 2], [1, Infinity], [1e100, 2]]) {
    assert.throws(() => createDrawing().paragraph("PLAN", { at }), /point|finite|1e100/);
    assert.throws(() => createDrawing().block("B", { base: at }, () => {}), /point|finite|1e100/);
  }
});
