import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  inspectText,
  inspectReadText,
  readDXF,
  toDXF,
  type Drawing,
  type TextWarning,
} from "../src/index.ts";
import { inspectWithin } from "../src/inspect.ts";

const style = { name: "Notes", textHeight: 0.15, landing: 0.15, gap: 0.06, arrowSize: 0.12 };

function drawing() {
  const d = createDrawing({ units: "in" });
  d.leaderStyle(style);
  d.line([0.5, 0.25], [2, 0.25]);
  d.line([4, 0.5], [4, 4.5], { id: "wall" });
  d.text([3.4, 3.92], "CABINET", { height: 0.16, id: "cabinet" });
  d.layout("Test", { paper: "ARCH A" }, (sheet) => {
    sheet.viewport([1, 1], 8, 5, { ratio: 1, center: [4, 2.5] });
    d.leader("MIRROR EDGE", { style: "Notes", at: [3.9, 2], to: [2.4, 1.5], id: "unmasked" });
    d.leader("MIRROR EDGE", {
      style: "Notes",
      at: [3.9, 3],
      to: [2.4, 2.5],
      mask: true,
      id: "masked",
    });
    d.leader("NEW NOTE", { style: "Notes", at: [4.1, 5], to: [2.4, 4.5], id: "note" });
  });

  return d.build();
}

const scale = { units: "in", ratio: 1 } as const;
const reopen = (drawing: Drawing) => readDXF(toDXF(drawing), { geometry: true });

test("paper notes warn on visible model text and linework, masks only on request", async () => {
  const built = drawing();
  const read = await reopen(built);
  const layout = read.layouts[0]!;
  const handles = new Set(layout.entities!.map((e) => e.handle!));

  for (const warnOnScreening of [false, true]) {
    const source = inspectText(built, { scale, warnOnScreening });
    const reopened = inspectReadText(read, { handles, scale, warnOnScreening });

    const expected = [
      ["text-overlaps-text", "Test", 0, "note", "cabinet"],
      ["text-over-linework", "Test", 0, "unmasked", "wall"],
      ...(warnOnScreening ? [["text-mask-covers-linework", "Test", 0, "masked", "wall"]] : []),
      ["text-over-linework", "Test", 0, "note", "wall"],
    ];

    assert.deepEqual(
      source.map((w) => [w.rule, w.layout, w.viewport, w.id, w.other?.id]),
      expected,
    );
    assert.deepEqual(
      reopened.map((w) => [
        w.rule,
        w.layout,
        w.viewport,
        w.handle,
        w.otherHandle,
        w.viewportHandle,
      ]),
      source.map((w) => [
        w.rule,
        w.layout,
        w.viewport,
        layout.entities![w.entity!]!.handle,
        read.model.entities![w.other!.entity]!.handle,
        layout.viewports[0]!.handle,
      ]),
    );
    assert.match(source[0]!.message, /NEW NOTE.*CABINET.*viewport 0/);
    assert.match(source[1]!.message, /MIRROR EDGE.*linework in viewport 0/);
    assert.ok(source[0]!.bounds!.min[1] > 4.8 && source[0]!.bounds!.max[1] < 5.2);
  }

  assert.deepEqual(
    inspectReadText(read, { handles: new Set([layout.entities![1]!.handle!]), scale }),
    [],
  );
});

test("the viewport walk pays for repeated frozen layers before reading them", () => {
  const built = drawing();
  const layout = built.layouts![0]!;
  const viewport = { ...layout.viewports[0]!, frozenLayers: Array(1000).fill("GRID") };

  const found = inspectWithin(
    { ...built, layouts: [{ ...layout, viewports: [viewport] }] },
    {},
    500,
  );

  assert.equal(found.at(-1)?.rule, "text-check-capped");
  assert.match(found.at(-1)!.message, /viewport #0/);
});

const viewWarnings = (warnings: readonly TextWarning[]) =>
  warnings.flatMap((w) => (w.viewport === undefined ? [] : [[w.rule, w.viewport]]));

test("a turned, scaled view respects nested layer freezes and a nonplotting border", async () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(style);
  d.layer("FRAME", { plot: false });
  d.layer("BASE", {});
  d.layer("INK", {});
  // At 1:24 one foot plots half an inch. A quarter turn puts the block at
  // [5, 2] on the first sheet view and [11, 2] on the second.
  d.block("PART", {}, () => {
    d.layer("INK", () => {
      d.line([-2, 0], [2, 0]);
      d.text([-0.15, 0.5], "A", { height: 0.3, rotation: -90 });
    });
  });
  d.block("GROUP", {}, () => d.layer("BASE", () => d.insert("PART", [0, 0])));
  d.insert("GROUP", [18, 28]);
  d.layout("Turn", { paper: "ARCH B" }, (sheet) => {
    for (const [x, frozenLayers] of [
      [0, ["base"]],
      [6, []],
      [12, ["ink"]],
    ] as const) {
      d.layer("FRAME", () =>
        sheet.viewport([x + 2, 1], 4, 4, { center: [20, 30], ratio: 24, twist: 90, frozenLayers }),
      );
      d.leader("SEE PLAN", { style: "Notes", at: [x + 3.9, 2], to: [x + 2.4, 1.5] });
    }
  });
  const built = d.build();
  const read = await reopen(built);

  const expected = [
    ["text-overlaps-text", 1],
    ["text-over-linework", 1],
  ];

  assert.deepEqual(
    viewWarnings(inspectText(built, { scale: { units: "ft", ratio: 500 } })),
    expected,
  );
  assert.deepEqual(viewWarnings(inspectReadText(read)), expected);
});

test("a note straddling the viewport edge sees only ink inside the clip, on visible layers", async () => {
  for (const mode of ["outside", "inside", "off", "frozen", "no plot"] as const) {
    const d = createDrawing({ units: "in" });
    d.leaderStyle(style);
    const x = mode === "outside" ? 5.1 : 4.6;
    d.layer(
      "BASE",
      { off: mode === "off", frozen: mode === "frozen", plot: mode !== "no plot" },
      () => {
        // Both the diagonal and the text meet the note outside the viewport in the control.
        d.line([4, 1], [x, 2]);
        d.text([x, 1.95], "TEXT", { height: 0.12 });
      },
    );
    d.layout("Edge", { paper: "ARCH A" }, (sheet) => {
      sheet.viewport([1, 1], 4, 4, { center: [3, 3], ratio: 1 });
      d.leader("LONG NOTE", { style: "Notes", at: [3.9, 2], to: [2.4, 1.5] });
    });
    const built = d.build();
    const read = await reopen(built);

    for (const drawNoPlot of [false, true]) {
      const expected =
        mode === "inside" || (mode === "no plot" && drawNoPlot)
          ? [
              ["text-overlaps-text", 0],
              ["text-over-linework", 0],
            ]
          : [];

      assert.deepEqual(viewWarnings(inspectText(built, { drawNoPlot })), expected, mode);
      assert.deepEqual(viewWarnings(inspectReadText(read, { drawNoPlot })), expected, mode);
    }
  }
});

test("screening uses the mask margin and the handle of the viewport that is on", async () => {
  const d = createDrawing({ units: "in" });
  d.leaderStyle(style);
  // The note starts at X=4.11. Only the 0.15-inch mask margin reaches the line.
  d.line([4.04, 1], [4.04, 3]);
  d.layout("Mask", { paper: "ARCH A" }, (sheet) => {
    sheet.viewport([1, 1], 6, 4, { center: [4, 3], ratio: 1 });
    d.leader("NOTE", { style: "Notes", at: [3.9, 2], to: [2.4, 1.5], mask: { offsetFactor: 2 } });
  });
  const built = d.build();
  const read = await reopen(built);
  const layout = read.layouts[0]!;
  const active = layout.viewports[0]!;
  const off = { ...active, on: false, handle: "F00D" };
  const file = { ...read, layouts: [{ ...layout, viewports: [off, active] }] };
  const options = { warnOnScreening: true };

  assert.deepEqual(inspectText(built), []);
  assert.deepEqual(inspectReadText(file), []);
  assert.deepEqual(viewWarnings(inspectText(built, options)), [["text-mask-covers-linework", 0]]);
  const found = inspectReadText(file, options);
  assert.deepEqual(viewWarnings(found), [["text-mask-covers-linework", 0]]);
  assert.equal(found[0]?.viewportHandle, active.handle);
});

test("repeated views of a large insert share the work limit", () => {
  const d = createDrawing({ units: "in" });
  d.leaderStyle(style);
  d.block("LINES", {}, () => {
    for (let i = 0; i < 100; i++) d.line([5, 1], [5, 3]);
  });
  d.insert("LINES", [0, 0]);
  d.layout("Sheet", { paper: "ARCH A" }, (sheet) => {
    sheet.viewport([1, 1], 6, 4, { center: [4, 3], ratio: 1 });
    d.leader("LONG NOTE", { style: "Notes", at: [3.9, 2], to: [2.4, 1.5] });
  });
  const built = d.build();
  const layout = built.layouts![0]!;
  const viewports = Array.from({ length: 100 }, () => layout.viewports[0]!);
  const found = inspectWithin({ ...built, layouts: [{ ...layout, viewports }] }, {}, 5000);

  assert.equal(found.at(-1)?.rule, "text-check-capped");
  assert.match(found.at(-1)!.message, /viewport #/);
});
