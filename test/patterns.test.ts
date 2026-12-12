import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  hatchPatternOf,
  readDXF,
  toDXF,
  toSVG,
  type Drawing,
  type HatchPatternOf,
  type Point,
} from "../src/index.ts";
import { isString } from "../src/guards.ts";
import { lintWithin } from "../src/lint.ts";
import { svgWithin } from "../src/svg.ts";
import { timeLimit } from "./time-limit.ts";

/** How many strokes a hatch's pattern draws in the plot. */
function strokes(loops: { points: Point[]; bulges?: number[] }[], pattern: HatchPatternOf): number {
  const d = createDrawing({ units: "in" });
  d.hatch(loops, { pattern });
  const found = /<path d="([^"]*)"[^>]*data-hatch/.exec(toSVG(d.build()));

  return found ? (found[1]!.match(/M /g) ?? []).length : 0;
}

test("a pattern is cut to the loops as the file holds them, far from the origin and on an arc", () => {
  // Seven lines inside, none on the edges, however far the hatch lies from the origin.
  const far: Point[] = [
    [1e9, 0],
    [1e9 + 10, 0],
    [1e9 + 10, 2],
    [1e9, 2],
  ];

  assert.equal(strokes([{ points: far }], { spacing: 0.25 }), 7);

  // The top edge is written at 7, where a line runs along it and draws nothing.
  const rounded: Point[] = [
    [1, 6],
    [5, 6],
    [5, 7.0000004],
    [1, 7.0000004],
  ];

  assert.equal(strokes([{ points: rounded }], { spacing: 1 }), 0);

  // A thin rectangle as far from the origin as near it.
  const thin = (x: number): Point[] => [
    [x, 0],
    [x + 10, 0],
    [x + 10, 0.000006],
    [x, 0.000006],
  ];

  assert.equal(strokes([{ points: thin(0) }], { spacing: 0.000001 }), 5);
  assert.equal(strokes([{ points: thin(1e9) }], { spacing: 0.000001 }), 5);

  // A line that only touches a circle draws nothing there: only the diameter is drawn.
  const unit: Point[] = [
    [-1, 0],
    [1, 0],
  ];

  assert.equal(strokes([{ points: unit, bulges: [1, 1] }], { spacing: 1 }), 1);

  // A line just under a circle's top crosses it, and draws its short chord.
  const circle: Point[] = [
    [11, 5.98],
    [15, 6.02],
  ];

  assert.equal(
    strokes([{ points: circle, bulges: [1, 1] }], { spacing: 0.2, origin: [0, 8.00004] }),
    21,
  );
});

test("a read hatch's pattern builds the same pattern lines again", async () => {
  const d = createDrawing({ units: "in" });

  const loop: Point[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  d.patterns("*FIRM\n15, 1, 2, 0.5, 2, 1, -0.5, 0, -0.5");
  d.hatch(loop, { pattern: { name: "FIRM", angle: 30, scale: 2, origin: [3, -4] } });
  d.hatch(loop, { pattern: { spacing: 0.75, angle: 30, crossed: true, origin: [3, -4] } });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const [named, own] = read.model.entities ?? [];

  assert.ok(named?.kind === "hatch" && own?.kind === "hatch");
  const namedPattern = hatchPatternOf(named);
  const ownPattern = hatchPatternOf(own);

  assert.ok(namedPattern?.pattern && "name" in namedPattern.choice);
  assert.deepEqual(namedPattern.choice, { name: "FIRM", angle: 30, scale: 2, origin: [0, 0] });
  assert.ok(ownPattern);
  const rebuilt = createDrawing({ units: "in" });
  rebuilt.patterns([namedPattern.pattern]);
  rebuilt.hatch(named.loops, { pattern: namedPattern.choice });
  rebuilt.hatch(own.loops, { pattern: ownPattern.choice });
  const back = await readDXF(toDXF(rebuilt.build()), { geometry: true });
  const [namedBack, ownBack] = back.model.entities ?? [];

  assert.ok(namedBack?.kind === "hatch" && ownBack?.kind === "hatch");
  assert.deepEqual(namedBack.patternLines, named.patternLines);
  assert.deepEqual(ownBack.patternLines, own.patternLines);
  assert.deepEqual(ownPattern, {
    choice: { spacing: 0.75, angle: 30, crossed: true, origin: [3, -4] },
  });
});

test("a named hatch uses the written scale and angle without moving the base", async () => {
  const d = createDrawing({ units: "in" });
  d.patterns("*ANSI31\n45, 0, 0, 0, 0.125");
  d.hatch(
    [
      [10000, 10000],
      [10001, 10000],
      [10001, 10001],
    ],
    {
      pattern: { name: "ANSI31", scale: 1 / 36, angle: 33.3333333333333, origin: [10000, 10000] },
    },
  );

  const dxf = toDXF(d.build()).replace(
    "52\r\n33.333333\r\n41\r\n0.027778\r\n",
    `52\r\n33.3333333333333\r\n41\r\n${1 / 36}\r\n`,
  );

  const read = await readDXF(dxf, { geometry: true });
  const hatch = read.model.entities?.[0];

  assert.ok(hatch?.kind === "hatch");
  assert.equal(hatch.patternScale, 1 / 36);
  assert.equal(hatch.patternAngle, 33.3333333333333);
  const found = hatchPatternOf(hatch);

  assert.ok(found?.pattern && "name" in found.choice);
  const rebuilt = createDrawing({ units: "in" });
  rebuilt.patterns([found.pattern]);
  rebuilt.hatch(hatch.loops, { pattern: found.choice });
  const back = await readDXF(toDXF(rebuilt.build()), { geometry: true });
  const copy = back.model.entities?.[0];

  assert.ok(copy?.kind === "hatch");
  assert.deepEqual(copy.patternLines?.[0]?.base, [10000, 10000]);
  assert.equal(found.choice.scale, 0.027778);
  assert.equal(found.choice.angle, 33.333333);

  for (const patternScale of [0, -1, 1e-10, NaN, Infinity, 1e100])
    assert.equal(hatchPatternOf({ ...hatch, patternScale }), undefined);

  for (const patternAngle of [NaN, Infinity, -1e100])
    assert.equal(hatchPatternOf({ ...hatch, patternAngle }), undefined);
});

test("a mirrored hatch's own crossed lines use their read directions", async () => {
  const d = createDrawing({ units: "in" });
  d.hatch(
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    { pattern: { spacing: 0.75, angle: 30, crossed: true } },
  );
  const dxf = toDXF(d.build()).replace("230\r\n1\r\n2\r\n_U", "230\r\n-1\r\n2\r\n_U");
  const read = await readDXF(dxf, { geometry: true });
  const hatch = read.model.entities?.[0];

  assert.ok(hatch?.kind === "hatch");
  assert.deepEqual(
    hatch.patternLines?.map((line) => line.angle),
    [150, 60],
  );
  const found = hatchPatternOf(hatch);

  assert.ok(found);
  const rebuilt = createDrawing({ units: "in" });
  rebuilt.hatch(hatch.loops, { pattern: found.choice });
  const back = await readDXF(toDXF(rebuilt.build()), { geometry: true });
  const copy = back.model.entities?.[0];

  assert.ok(copy?.kind === "hatch");
  // Each family has the same direction modulo a half turn.
  assert.deepEqual(
    copy.patternLines?.map((line) => line.angle % 180),
    [150, 60],
  );

  // Own lines whose first line no hatch could draw give no choice.
  const [line, ...rest] = hatch.patternLines!;

  for (const bad of [{ angle: NaN }, { base: [NaN, 0] }, { base: [0, -1e100] }] as const)
    assert.equal(
      hatchPatternOf({ ...hatch, patternLines: [{ ...line!, ...bad }, ...rest] }),
      undefined,
    );
});

test("a pattern's lines that do not follow their counts make the hatch malformed", async () => {
  const d = createDrawing({ units: "in" });
  d.hatch(
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    { pattern: { spacing: 0.1, crossed: true } },
  );
  const dxf = toDXF(d.build());
  const at = dxf.lastIndexOf("AcDbHatch");

  for (const [from, to] of [
    ["78\r\n2\r\n", "78\r\n3\r\n"],
    ["78\r\n2\r\n", "78\r\n1\r\n"],
    ["79\r\n0\r\n", "79\r\n2\r\n"],
    ["79\r\n0\r\n", "79\r\n0\r\n49\r\n1\r\n"],
  ] as const) {
    const bent = dxf.slice(0, at) + dxf.slice(at).replace(from, to);
    assert.notEqual(bent, dxf);
    const read = await readDXF(bent, { geometry: true });
    assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
      "HATCH whose pattern lines do not follow their counts": 1,
    });
  }
});

test("a pattern whose lines would be written as 1e+100 is refused, and its repeats are paid for", () => {
  const square: Point[] = [
    [0, 0],
    [1, 0],
    [1, 1],
  ];

  const huge: Drawing = {
    ...createDrawing({ units: "in" }).build(),
    patterns: [
      {
        name: "HUGE",
        lines: [{ angle: 0, base: [0, 0], offset: [0, 1], dashes: [9.999999999999998e99, -1] }],
      },
    ],
    entities: [
      { kind: "hatch", layer: "0", loops: [{ points: square }], pattern: { name: "HUGE" } },
    ],
  };

  assert.throws(() => toDXF(huge), /1e100/);
  // One family of 32,767 dashes that 1,000 hatches name: lint pays for each hatch's.
  const dashes = Array.from({ length: 32_767 }, (_, i) => (i % 2 === 0 ? 1 : -1));

  const many: Drawing = {
    ...huge,
    patterns: [{ name: "LONG", lines: [{ angle: 0, base: [0, 0], offset: [0, 1], dashes }] }],
    entities: Array.from({ length: 1000 }, () => ({
      kind: "hatch" as const,
      layer: "0",
      loops: [{ points: square }],
      pattern: { name: "LONG" },
    })),
  };

  assert.ok(lintWithin(many, {}, 100_000).some((found) => found.rule === "check-capped"));
});

test("a line that crosses a thousand holes is cut in time", () => {
  const holes = Array.from({ length: 1024 }, (_, i) => ({
    points: [
      [2 * i + 1, 0],
      [2 * i + 2, 0],
      [2 * i + 2, 0.5],
      [2 * i + 1, 0.5],
    ] satisfies Point[],
  }));

  const d = createDrawing({ units: "in" });
  d.hatch(
    [
      {
        points: [
          [0, -1],
          [2050, -1],
          [2050, 1],
          [0, 1],
        ],
      },
      ...holes,
    ],
    { pattern: { spacing: 0.25 } },
  );
  const started = performance.now();

  const found = (() => {
    try {
      return svgWithin(d.build(), {}, 20_000);
    } catch (error) {
      return error;
    }
  })();

  assert.ok(isString(found) || found instanceof RangeError, String(found));

  assert.ok(performance.now() - started < timeLimit(2000));
});

test("holes along an edge the lines run on are cut in time", () => {
  // Each triangle's base lies on the outline's bottom edge, which a line runs along whole.
  const count = 32_000;
  const width = 2 * count + 2;

  const holes = Array.from({ length: count }, (_, i) => ({
    points: [
      [2 * i + 1, 0],
      [2 * i + 2, 0],
      [2 * i + 1.5, 0.5],
    ] satisfies Point[],
  }));

  const drawing: Drawing = {
    ...createDrawing({ units: "in" }).build(),
    entities: [
      {
        kind: "hatch",
        layer: "0",
        loops: [
          {
            points: [
              [0, 0],
              [width, 0],
              [width, 3],
              [0, 3],
            ],
          },
          ...holes,
        ],
        pattern: { spacing: 1 },
      },
    ],
  };

  const started = performance.now();
  toSVG(drawing);
  assert.ok(performance.now() - started < timeLimit(2000));
});
