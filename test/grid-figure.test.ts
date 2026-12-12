import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, inspectReadText, inspectText, readDXF, toDXF } from "../src/index.ts";
import { inspectWithin } from "../src/inspect.ts";

const scale = { units: "in", ratio: 48 } as const;

function plan(grid: "straight" | "broken" | "hidden" | "polyline") {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({
    name: "DIMS",
    textHeight: 0.125,
    arrowSize: 0.125,
    extensionOffset: 0.0625,
    extensionBeyond: 0.125,
    textGap: 0.0625,
    precision: 0,
    scale: 48,
    units: "architectural",
  });
  d.linearDimension([0, 0], [1104, 0], [0, 36], { style: "DIMS", id: "span" });
  d.layer("GRID", { off: grid === "hidden" }, () => {
    if (grid === "broken") {
      d.line([552, 0], [552, 35]);
      d.line([552, 48], [552, 72]);
    } else if (grid === "polyline")
      d.polyline(
        [
          [552, 0],
          [552, 72],
        ],
        false,
      );
    else d.line([552, 0], [552, 72], { id: "axis" });
  });
  // The same stroke through ordinary model text is outside this check.
  d.text([551, 60], "GRID", { height: 3 });

  return d.build();
}

test("only a visible stroke through the dimension figure warns in model space", async () => {
  for (const grid of ["straight", "broken", "hidden", "polyline"] as const) {
    const drawing = plan(grid);
    const read = await readDXF(toDXF(drawing), { geometry: true });
    const source = inspectText(drawing, { scale });
    const reopened = inspectReadText(read, { scale });
    const crossing = grid === "straight" || grid === "polyline";

    assert.deepEqual(inspectText(drawing), []);
    assert.deepEqual(inspectReadText(read), []);

    for (const warnings of [source, reopened]) {
      assert.deepEqual(
        warnings.map((w) => w.rule),
        crossing ? ["text-over-linework"] : [],
        grid,
      );

      if (crossing) assert.match(warnings[0]!.message, /92'.*plots over linework/);
    }

    if (!crossing) continue;
    assert.equal(source[0]?.id, "span");
    assert.equal(source[0]?.other?.entity, 1);
    assert.equal(reopened[0]?.handle, read.model.entities?.[0]?.handle);
    assert.equal(reopened[0]?.otherHandle, read.model.entities?.[1]?.handle);
    assert.deepEqual(inspectReadText(read, { scale, handles: new Set() }), []);
  }
});

test("the figure check pays for long lists before reading their strokes", () => {
  const drawing = plan("straight");
  const points = Array.from({ length: 10000 }, () => [0, 0] as const);

  const entities = [
    ...drawing.entities,
    { kind: "polyline", layer: "0", points, closed: false } as const,
  ];

  const warnings = inspectWithin({ ...drawing, entities }, { scale }, 1000);
  assert.equal(warnings.at(-1)?.rule, "text-check-capped");
});
