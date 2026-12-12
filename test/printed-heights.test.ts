import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, inspectText, type Drawing } from "../src/index.ts";
import { inspectWithin } from "../src/inspect.ts";

const check = (d: Drawing) =>
  inspectText(d, { checkTextSize: true }).filter((w) => w.rule === "text-too-small");

test("a model note takes the largest ratio where it is visible and a layout note is 1:1", () => {
  const d = createDrawing({ units: "in" });
  d.text([0, 0], "FLOOR", { height: 4.5, id: "note" });
  d.text([10, 25], "WALL", { height: 9, id: "full" });
  d.text([800, 800], "ELSEWHERE", { height: 1, id: "remote" });
  d.layer("STAMP", {}, () => d.text([0, 14], "DATE", { height: 4.5 }));
  d.layer("GUIDE", { plot: false }, () => d.text([0, 40], "HIDDEN", { height: 0.5 }));
  d.layout("Plan", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 4, 4, { ratio: 48, center: [0, 0] });
    sheet.viewport([7, 1], 4, 4, { ratio: 72, center: [0, 0], frozenLayers: ["STAMP"] });
    sheet.viewport([13, 1], 4, 4, { ratio: 96, center: [0, 0], frozenLayers: ["stamp"] });
    d.text([1, 7], "FOOTER", { height: 0.085, id: "footer" });
    d.text([1, 8], "CAPTION", { height: 3 / 32 });
  });
  const drawing = d.build();
  const found = check(drawing);
  assert.deepEqual(
    found.map(({ id, layout }) => [id, layout]),
    [
      ["note", undefined],
      ["footer", "Plan"],
    ],
  );
  assert.match(found[0]!.message, /9 in .*viewport #2 of layout "Plan" at 1:96/);
  assert.match(found[1]!.message, /0.09375 in .*on the layout/);
  assert.ok(!inspectText(drawing).some((w) => w.rule === "text-too-small"));
});

test("an inserted text behind a frozen ancestor is left out, as is text outside a twisted view", () => {
  const plan = (freeze: boolean) => {
    const d = createDrawing({ units: "in" });
    d.layer("INNER", {});
    d.block("LETTER", {}, () => d.text([0, 0], "A", { height: 1 }));
    d.block("SYMBOL", {}, () => d.layer("INNER", () => d.insert("LETTER", [0, 0])));
    d.insert("SYMBOL", [0, 0], { id: "symbol", scale: 2 });
    d.text([70, 50], "B", { height: 1, id: "outside" });
    d.layout("Turn", { paper: "ARCH A" }, (sheet) => {
      sheet.viewport([1, 1], 4, 1, {
        ratio: 48,
        center: [0, 0],
        twist: 45,
        frozenLayers: freeze ? ["INNER"] : [],
      });
    });

    return d.build();
  };

  assert.deepEqual(check(plan(true)), []);
  const found = check(plan(false));
  assert.equal(found.length, 1);
  assert.equal(found[0]!.id, "symbol");
  assert.match(found[0]!.message, /2 in tall/);
});

test("a scale given for model space works in feet, with no size inferred without it", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "SMALL", { height: 1.5 });
  d.text([0, 10], "FULL", { height: 1.875 });
  const drawing = d.build();
  assert.deepEqual(check(drawing), []);
  const found = inspectText(drawing, { checkTextSize: true, scale: { units: "ft", ratio: 240 } });
  assert.deepEqual(
    found.map((w) => w.rule),
    ["text-too-small"],
  );
  assert.match(found[0]!.message, /1.875 ft .*at 1:240/);
});

test("a caller checking one attribute hears only about that attribute", () => {
  const d = createDrawing({ units: "in" });
  d.block("STAMP", {}, () => {
    d.attribute("OLD", [0, 0], { height: 1, value: "A" });
    d.attribute("NEW", [0, 10], { height: 2, value: "B" });
  });
  d.insert("STAMP", [0, 0], { attributes: { OLD: "C", NEW: "D" } });

  const heard = inspectWithin(
    d.build(),
    { checkTextSize: true, scale: { units: "in", ratio: 48 } },
    100000,
    (_, at) => at.attribute === "NEW",
  );

  assert.deepEqual(
    heard.map((w) => [w.rule, w.attribute]),
    [["text-too-small", "NEW"]],
  );
});

test("the height check pays for each repeated viewport and stops at the work limit", () => {
  const d = createDrawing({ units: "in" });
  d.text([0, 0], "A", { height: 1 });
  d.layout("Many", { paper: "ARCH D" }, (sheet) => {
    for (let i = 0; i < 45; i++) sheet.viewport([1, 1], 3, 3, { center: [0, 0], ratio: 48 });
  });
  const found = inspectWithin(d.build(), { checkTextSize: true }, 500);
  assert.equal(found.at(-1)?.rule, "text-check-capped");
});
