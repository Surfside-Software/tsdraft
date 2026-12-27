import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  inspectDimensions,
  inspectReadDimensions,
  lint,
  readDXF,
  toDXF,
  type Drawing,
  type Point,
} from "../src/index.ts";
import { inspectDimensionsWithin } from "../src/inspect-dimensions.ts";

/** A style whose text is 6 inches high in model space: 1/8" at 1/4" = 1'-0". */
const DIMS = {
  name: "DIMS",
  textHeight: 0.125,
  arrowSize: 0.125,
  extensionOffset: 0.0625,
  extensionBeyond: 0.125,
  textGap: 0.0625,
  precision: 0,
  arrowhead: "architectural-tick",
  scale: 48,
} as const;

type Builder = ReturnType<typeof createDrawing>;

/** A room 20' by 12' in inches, with what `draw` adds. */
function room(draw: (d: Builder) => void): Drawing {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle(DIMS);
  d.rect([0, 0], 240, 144);
  draw(d);

  return d.build();
}

const found = (drawing: Drawing, options?: Parameters<typeof inspectDimensions>[1]) =>
  inspectDimensions(drawing, options).map((w) => [w.rule, w.layout ?? null, w.entity, w.point]);

test("a dimension whose point misses the wall it measures is warned about, by the point that missed", () => {
  const drawing = room((d) => {
    d.linearDimension([0, 0], [240, 0], [0, -36], { style: "DIMS" });
    // A number that missed the far wall by a foot.
    d.linearDimension([0, 144], [252, 144], [0, 180], { style: "DIMS", id: "north" });
  });

  const [warning, ...rest] = inspectDimensions(drawing);
  assert.deepEqual(rest, []);
  assert.deepEqual(
    [warning!.rule, warning!.entity, warning!.id, warning!.point, warning!.at],
    ["dimension-off-geometry", 2, "north", "to", [252, 144]],
  );
  assert.match(warning!.message, /measures blank paper: its to point \(252, 144\)/);
  // Its box holds both points, with four text heights around them.
  assert.deepEqual(warning!.bounds, { min: [-24, 120], max: [276, 168] });
});

test("a point a gap short of what it measures, along its extension line, measures it", () => {
  const drawing = room((d) => {
    // Points a foot below the room, the dimension line below them: the extension lines point up
    // at the corners.
    d.linearDimension([0, -12], [240, -12], [0, -36], { style: "DIMS" });
    // The same gap on the far side of the dimension line points away from the room.
    d.linearDimension([0, -48], [240, -48], [0, -36], { style: "DIMS" });
    // The middle of a line across an opening is the opening's.
    d.line([100, 140], [140, 140]);
    d.linearDimension([0, 150], [120, 150], [0, 170], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [
    ["dimension-off-geometry", null, 2, "from"],
    ["dimension-off-geometry", null, 2, "to"],
  ]);
});

test("what an insert's block draws counts where the insert puts it, and only what plots counts", () => {
  const drawing = room((d) => {
    d.block("COLUMN", { base: [0, 0] }, () => d.rect([-6, -6], 12, 12));
    d.insert("COLUMN", [480, 0], { rotation: 45, scale: 2 });
    // The turned column's corner, 12√2 to the right of its base.
    d.alignedDimension([240, 0], [480 + 12 * Math.SQRT2, 0], -36, { style: "DIMS" });
    d.layer("GONE", { frozen: true }, () => d.line([600, 0], [600, 144]));
    d.linearDimension([240, 144], [600, 144], [0, 180], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [["dimension-off-geometry", null, 4, "to"]]);
});

test("a radius dimension measures from a center to its circle", () => {
  const drawing = room((d) => {
    d.circle([120, 72], 24);
    d.radiusDimension([120, 72], [120 + 24 * Math.SQRT1_2, 72 + 24 * Math.SQRT1_2], {
      style: "DIMS",
    });
    d.radiusDimension([120, 60], [150, 60], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [
    ["dimension-off-geometry", null, 3, "center"],
    ["dimension-off-geometry", null, 3, "point"],
  ]);
});

test("a dimension on a sheet measures what its viewport shows of model space", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...DIMS, scale: 1 });
  d.rect([0, 0], 240, 144);
  d.layout("A-101", { paper: "ARCH D" }, (sheet) => {
    // 1/4" = 1'-0": the room's corners at (7, 5) and (12, 8) on the paper.
    sheet.viewport([1, 1], 20, 12, { center: [192, 96], ratio: 48 });
    d.linearDimension([7, 5], [12, 5], [7, 4.5], { style: "DIMS" });
    d.linearDimension([7, 8], [13, 8], [7, 8.5], { style: "DIMS" });
  });

  assert.deepEqual(found(d.build()), [["dimension-off-geometry", "A-101", 1, "to"]]);
});

test("a space that shows an xref no drawing is given for is not judged", () => {
  const drawing = room((d) => {
    d.xref("BASE", "base.dwg");
    d.insert("BASE", [0, 0]);
    d.linearDimension([0, 0], [300, 0], [0, -36], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [["dimension-not-judged", null, undefined, undefined]]);
  assert.match(inspectDimensions(drawing)[0]!.message, /model space were not judged: .*"BASE"/);
  assert.deepEqual(found(drawing, { xrefs: { BASE: room(() => {}) } }), [
    ["dimension-off-geometry", null, 2, "to"],
  ]);
});

test("a check that runs out of room judges nothing past where it stopped, and says so", () => {
  const drawing = room((d) => {
    for (let i = 0; i < 200; i++) d.line([i, 0], [i, 144]);
    d.linearDimension([0, 0], [500, 0], [0, -36], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [["dimension-off-geometry", null, 201, "to"]]);
  const capped = inspectDimensionsWithin(drawing, {}, 50);
  assert.deepEqual(
    capped.map((w) => w.rule),
    ["dimension-check-capped"],
  );
  assert.match(capped[0]!.message, /stopped short in model space/);
});

test("a dimension on a sheet sees only what its viewport shows", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...DIMS, scale: 1 });
  d.layer("WALLS", { color: 7 }, () => d.rect([0, 0], 240, 144));
  // A line below the viewport, where the extension lines would reach it.
  d.line([0, -200], [240, -200]);
  d.layout("A-101", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 20, 12, { center: [192, 96], ratio: 48, frozenLayers: ["WALLS"] });
    d.linearDimension([7, 5], [12, 5], [7, 6], { style: "DIMS" });
  });

  assert.deepEqual(found(d.build()), [
    ["dimension-off-geometry", "A-101", 0, "from"],
    ["dimension-off-geometry", "A-101", 0, "to"],
  ]);
});

test("an xref no drawing is given for leaves its space unjudged from inside a block too", () => {
  const drawing = room((d) => {
    d.xref("BASE", "base.dwg");
    d.block("DETAIL", { base: [0, 0] }, () => d.insert("BASE", [0, 0]));
    d.insert("DETAIL", [0, 0]);
    d.linearDimension([0, 0], [300, 0], [0, -36], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), [["dimension-not-judged", null, undefined, undefined]]);
});

for (const previous of ["line", "nested insert"] as const) {
  test(`an insert base keeps its own viewport visibility after an unrelated ${previous}`, () => {
    for (const before of [true, false]) {
      for (const frozen of [true, false]) {
        const d = createDrawing({ units: "in" });
        d.dimensionStyle({ ...DIMS, scale: 1 });
        d.layer("WALLS", { color: 7 });
        d.layer("VISIBLE", { color: 3 });
        d.block("PIN", {}, () => d.line([1000, 1000], [1001, 1000]));
        d.block("LEAF", {}, () => d.layer("VISIBLE", () => d.line([0, 0], [1, 0])));
        d.block("BEFORE", {}, () => d.layer("WALLS", () => d.insert("LEAF", [0, 0])));
        d.line([240, 0], [240, 144]);

        const unrelated = () => {
          if (previous === "line") d.layer("WALLS", () => d.line([1000, 1000], [1001, 1000]));
          else d.insert("BEFORE", [1000, 1000]);
        };

        if (before) unrelated();
        d.layer(frozen ? "WALLS" : "VISIBLE", () => d.insert("PIN", [0, 0]));

        if (!before) unrelated();
        d.layout("A-101", { paper: "ARCH D" }, (sheet) => {
          sheet.viewport([1, 1], 20, 12, {
            center: [192, 96],
            ratio: 48,
            frozenLayers: ["WALLS"],
          });
          d.linearDimension([7, 5], [12, 5], [7, 6], { style: "DIMS" });
        });

        const drawing = d.build();
        assert.deepEqual(lint(drawing), []);
        assert.deepEqual(
          found(drawing),
          frozen ? [["dimension-off-geometry", "A-101", 0, "from"]] : [],
          JSON.stringify({ before, frozen }),
        );
      }
    }
  });
}

test("a dimension of one point may stop only the gap short, having no other to go by", () => {
  const drawing = room((d) => {
    // Its feature 2 text heights short of the wall, then 10.
    d.ordinateDimension([120, -12], [120, -36], { style: "DIMS", axis: "x" });
    d.ordinateDimension([120, -60], [120, -84], { style: "DIMS", axis: "x" });
  });

  assert.deepEqual(found(drawing), [["dimension-off-geometry", null, 2, "feature"]]);
});

test("a chain of blocks any depth is walked without a stack of its own", () => {
  const base = room((d) => d.linearDimension([0, 0], [240, 0], [0, -36], { style: "DIMS" }));
  const depth = 20_000;

  const blocks = Array.from({ length: depth }, (_, i) => ({
    name: `B${i}`,
    base: [0, 0] as const,
    entities: [
      i === 0
        ? ({ kind: "line", layer: "0", from: [0, 0], to: [240, 0] } as const)
        : ({ kind: "insert", layer: "0", block: `B${i - 1}`, at: [0, 0] } as const),
    ],
  }));

  const drawing: Drawing = {
    ...base,
    blocks,
    entities: [
      ...base.entities.slice(1),
      { kind: "insert", layer: "0", block: `B${depth - 1}`, at: [0, 0] },
    ],
  };

  assert.deepEqual(found(drawing), []);
});

test("a dimension to the sharp corner a round replaces measures it, by an arc or a bulge", () => {
  // A slab with its top right corner rounded 36" (6 text heights), dimensioned to the sharp corner.
  const drawing = room((d) => {
    d.layer("ROUND", { color: 7 }, () => {
      d.polyline(
        [
          [300, 0],
          [540, 0],
          [540, 108],
          [504, 144],
          [300, 144],
        ],
        true,
        { bulges: [0, 0, Math.tan(Math.PI / 8), 0, 0] },
      );
      d.line([600, 0], [840, 0]);
      d.line([840, 0], [840, 108]);
      d.arc([804, 108], 36, 0, 90);
      d.line([804, 144], [600, 144]);
    });
    d.linearDimension([300, 144], [540, 144], [300, 180], { style: "DIMS" });
    d.linearDimension([600, 144], [840, 144], [600, 180], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), []);
});

test("what a dimension measures may be on a layer that does not plot, or end just short of the point", () => {
  const drawing = room((d) => {
    d.layer("CONSTRUCTION", { color: 8, plot: false }, () => d.line([300, 0], [300, 144]));
    d.linearDimension([0, 0], [300, 0], [0, -36], { style: "DIMS" });
    // A line along the extension line, between the point and the dimension line, that stops one
    // text height short of the point.
    d.line([400, -30], [400, -6]);
    d.linearDimension([240, 0], [400, 0], [240, -36], { style: "DIMS" });
  });

  assert.deepEqual(found(drawing), []);
});

test("a read file's dimensions are judged by handle, as an edit judges those it adds", async () => {
  const drawing = room((d) => {
    d.linearDimension([0, 0], [240, 0], [0, -36], { style: "DIMS", id: "good" });
    d.linearDimension([0, 144], [252, 144], [0, 180], { style: "DIMS", id: "bad" });
  });

  const read = await readDXF(toDXF(drawing), { geometry: true });
  const [, good, bad] = (read.model.entities ?? []).map((e) => e.handle!);
  const all = inspectReadDimensions(read);
  assert.deepEqual(
    all.map((w) => [w.rule, w.handle, w.point]),
    [["dimension-off-geometry", bad, "to"]],
  );
  assert.deepEqual(inspectReadDimensions(read, { handles: new Set([good!]) }), []);
});

test("a read of part of a file judges a dimension only well inside the part it kept", async () => {
  const drawing = room((d) => {
    d.rect([5000, 0], 12, 12);
    d.linearDimension([240, 0], [5000, 0], [240, -36], { style: "DIMS" });
    d.linearDimension([0, 144], [252, 144], [0, 180], { style: "DIMS" });
  });

  // The area reaches 200 text heights past the second dimension's points on every side.
  const area: [Point, Point] = [
    [-1500, -1500],
    [1800, 1800],
  ];

  const only = { areas: [area] };
  const read = await readDXF(toDXF(drawing), { geometry: true, only });
  // The column the first measures is outside the part read, so it is not judged, and that is
  // said; the second is judged.
  assert.deepEqual(
    inspectReadDimensions(read).map((w) => [w.rule, w.point]),
    [
      ["dimension-not-judged", undefined],
      ["dimension-off-geometry", "to"],
    ],
  );
});

/** A file tsdraft writes, with records of kinds it cannot write put at the end of its entities. */
function spliced(drawing: Drawing, ...records: (string | number)[][]): string {
  const dxf = toDXF(drawing);
  const at = dxf.indexOf("0\r\nENDSEC", dxf.indexOf("ENTITIES"));
  const groups = records.map((r) => r.join("\r\n") + "\r\n").join("");

  return dxf.slice(0, at) + groups + dxf.slice(at);
}

test("a ray, an array of a block and a multiline are what a read file's dimensions may measure", async () => {
  const drawing = room((d) => {
    d.block("POST", { base: [0, 0] }, () => d.rect([-2, -2], 4, 4));
    d.linearDimension([0, 0], [400, 0], [0, -36], { style: "DIMS", id: "ray" });
    d.linearDimension([600, 300], [722, 300], [600, 264], { style: "DIMS", id: "array" });
    d.linearDimension([906, 0], [906, 60], [940, 0], { style: "DIMS", along: "y", id: "mline" });
    d.linearDimension([0, 144], [252, 144], [0, 180], { style: "DIMS", id: "off" });
  });

  const entity = (
    type: string,
    handle: string,
    subclass: string,
    ...groups: (string | number)[]
  ) => [0, type, 5, handle, 330, 1, 100, "AcDbEntity", 8, 0, 100, subclass, ...groups];

  const dxf = spliced(
    drawing,
    // A vertical ray up from (400, -500): the first dimension's `to`.
    entity("RAY", "F001", "AcDbRay", 10, 400, 20, -500, 30, 0, 11, 0, 21, 1, 31, 0),
    // Three columns of posts 60 apart from (600, 300): the second measures to the third, 120 on.
    entity(
      "INSERT",
      "F002",
      "AcDbBlockReference",
      2,
      "POST",
      10,
      600,
      20,
      300,
      30,
      0,
      70,
      3,
      71,
      1,
      44,
      60,
      45,
      0,
    ),
    // A two-element multiline from (900, 0) to (900, 60), its elements 6 either side.
    entity(
      "MLINE",
      "F003",
      "AcDbMline",
      2,
      "STANDARD",
      40,
      1,
      70,
      1,
      71,
      1,
      72,
      2,
      73,
      2,
      10,
      900,
      20,
      0,
      30,
      0,
      11,
      900,
      21,
      0,
      31,
      0,
      12,
      0,
      22,
      1,
      32,
      0,
      13,
      -1,
      23,
      0,
      33,
      0,
      74,
      1,
      41,
      6,
      75,
      0,
      74,
      1,
      41,
      -6,
      75,
      0,
      11,
      900,
      21,
      60,
      31,
      0,
      12,
      0,
      22,
      1,
      32,
      0,
      13,
      -1,
      23,
      0,
      33,
      0,
      74,
      1,
      41,
      6,
      75,
      0,
      74,
      1,
      41,
      -6,
      75,
      0,
    ),
  );

  const read = await readDXF(dxf, { geometry: true });
  const kinds = (read.model.entities ?? []).map((e) => e.kind);
  assert.ok(kinds.includes("ray") && kinds.includes("mline"));
  const ids = new Map((read.model.entities ?? []).map((e) => [e.handle, e]));
  assert.deepEqual(
    inspectReadDimensions(read).map((w) => [w.handle && ids.get(w.handle)?.kind, w.point]),
    [["dimension", "to"]],
  );
});

test("a sheet whose viewport sees a model space that is not judged says so; one that sees none of it does not", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...DIMS, scale: 1 });
  d.xref("BASE", "base.dwg");
  d.insert("BASE", [0, 0]);
  d.rect([0, 0], 240, 144);
  d.layout("A-101", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 20, 12, { center: [192, 96], ratio: 48 });
    d.linearDimension([7, 5], [12, 5], [7, 4.5], { style: "DIMS" });
  });
  d.layout("A-102", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 20, 12, { center: [192, 96], ratio: 48 });
    // On the paper, outside its viewport: judged against the paper alone.
    d.linearDimension([2, 20], [8, 20], [2, 19], { style: "DIMS" });
  });

  assert.deepEqual(found(d.build()), [
    ["dimension-not-judged", "A-101", undefined, undefined],
    ["dimension-off-geometry", "A-102", 0, "from"],
    ["dimension-off-geometry", "A-102", 0, "to"],
  ]);
});
