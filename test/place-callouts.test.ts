import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILT_IN_STANDARD,
  createDrawing,
  defineStandard,
  drawCallouts,
  editDrawing,
  editDXF,
  inspectReadText,
  placeCallouts,
  readDXF,
  toDXF,
  type Callout,
  type DrawingRead,
  type Point,
} from "../src/index.ts";
import { timeLimit } from "./time-limit.ts";

/** The plot scale of the sheet: 1" = 20', in feet. */
const RATIO = 240;

const scale = { ratio: RATIO, units: "ft" } as const;

/** The warnings of the render's clearances under a plot scale. */
const CLEARANCE = new Set([
  "text-overlaps-text",
  "text-crossed-by-leader",
  "leader-crosses-leader",
  "text-over-linework",
  "text-check-capped",
]);

/**
 * A crowded sheet made for the test: a field of spot labels with their marks, a road's edges, a
 * building, a firm's leader with its note, and boxes, an insert of a block each. About 420
 * entities, in feet, plotted at 1" = 20'.
 */
async function crowded(
  band = false,
): Promise<{ bytes: Uint8Array; read: DrawingRead; boxes: Point[] }> {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "FIRM", textHeight: 1.875, arrowSize: 2, landing: 2.5, gap: 1.25 });
  d.block("BOX", {}, () => {
    d.circle([0, 0], 1);
    d.line([-1, 0], [1, 0]);
  });

  // The spot labels, 12 ft apart, each row shifted from the last.
  for (let row = 0; row < 11; row++) {
    for (let col = 0; col < 18; col++) {
      const x = col * 12 + (row % 2) * 6;
      const y = row * 12;
      d.line([x - 0.4, y - 0.4], [x + 0.4, y + 0.4]);
      d.text([x + 0.8, y - 0.6], `${(9 + ((row * 17 + col) % 97) / 100).toFixed(2)}`, {
        height: 1.5,
      });
    }
  }

  d.line([-10, -8], [210, 22]);
  d.line([-10, -2], [210, 28]);
  d.polyline(
    [
      [40, 60],
      [110, 60],
      [110, 100],
      [40, 100],
    ],
    true,
  );
  d.text([60, 80], "PROPOSED BUILDING", { height: 3 });
  d.leader("EX. LIGHT POLE", { style: "FIRM", at: [150, 50], to: [140, 40] });

  const boxes: Point[] = [];

  for (let k = 0; k < 8; k++) {
    // In two gaps between the rows of labels, or with `band` all in one.
    const at: Point = [20 + k * 22, 29 + (band ? 0 : (k % 2) * 36) + (k % 3) * 2];
    boxes.push(at);
    d.insert("BOX", at);
  }

  const bytes = new TextEncoder().encode(toDXF(d.build()));

  return { bytes, read: await readDXF(bytes, { geometry: true }), boxes };
}

const WORDS = [
  "HANDHOLE 17X30 TIER 15",
  "LIGHT POLE BASE TYPE A",
  "PULL BOX WITH GROUND ROD",
  "SPLICE IN HANDHOLE",
  "STUB UP FOR FUTURE EV CHARGER",
];

/** Callouts at each handhole, and along the conduit the edit draws between them. */
function calloutsOf(boxes: readonly Point[], style = "NOTE"): Callout[] {
  return [
    ...boxes.map((at, k) => ({
      id: `box-${k}`,
      text: WORDS[k % WORDS.length]!,
      to: at,
      style,
      maxLines: 3,
    })),
    ...boxes.slice(1).map((at, k) => ({
      id: `run-${k}`,
      text: `${Math.round(at[0] - boxes[k]![0])} LF 2" PVC CONDUIT IN TRENCH`,
      along: [boxes[k]!, at],
      style,
      maxLines: 3,
    })),
  ];
}

/** The handles a read after an edit holds that the read before did not: what the edit added. */
function addedTo(before: DrawingRead, after: DrawingRead): Set<string> {
  const had = new Set((before.model.entities ?? []).map((e) => e.handle));

  return new Set(
    (after.model.entities ?? []).flatMap((e) =>
      e.handle !== undefined && !had.has(e.handle) ? [e.handle] : [],
    ),
  );
}

/** An edit of a file by `draw`, written and read again, and the render's clearance warnings. */
async function edited(
  bytes: Uint8Array,
  read: DrawingRead,
  draw: Parameters<typeof editDrawing>[1],
  source: Partial<Parameters<typeof editDrawing>[0]> = {},
  paper: { readonly ratio: number; readonly units: "ft" | "in" } = scale,
) {
  const edit = editDrawing(
    { file: "crowded.dxf", sha256: read.sha256, name: "callouts", ratio: paper.ratio, ...source },
    draw,
  ).build(read);

  const after = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const added = addedTo(read, after);

  const warnings = inspectReadText(after, { handles: added, drawn: added, scale: paper }).filter(
    (w) => CLEARANCE.has(w.rule),
  );

  return { after, warnings };
}

/** The leader style the edits define. */
const NOTE = { name: "NOTE", textHeight: 1.875, arrowSize: 2.5, landing: 2.5, gap: 1.25 } as const;

test("every callout on a crowded sheet is placed, and the render warns of no clearance", async () => {
  const { bytes, read, boxes } = await crowded();
  assert.ok((read.model.entities ?? []).length > 400);
  const callouts = calloutsOf(boxes);
  let placements: ReturnType<typeof drawCallouts> = [];

  // The edit's ratio stands for drawCallouts' own.
  const { after, warnings } = await edited(bytes, read, (e) =>
    e.model((d) => {
      d.leaderStyle(NOTE);
      d.layer("E-COND", () => d.polyline(boxes));
      d.layer("E-ANNO", () => {
        placements = drawCallouts(d, read, callouts);
      });
    }),
  );

  assert.deepEqual(
    placements.filter((p) => !p.placed),
    [],
  );
  assert.deepEqual(
    warnings.map((w) => w.message),
    [],
  );

  // Each is drawn as one multileader whose tip is where it was asked: on its point or its path.
  const leaders = [...addedTo(read, after)].filter(
    (h) => (after.model.entities ?? []).find((e) => e.handle === h)?.kind === "multileader",
  );

  assert.equal(leaders.length, callouts.length);

  for (const [k, p] of placements.entries()) {
    assert.ok(p.placed);
    const tip = Array.isArray(p.leader.to[0]) ? p.leader.to[0][0]! : p.leader.to;
    // SAFETY: a placement's tip is a point, or the first of its one shaft.
    const [x, y] = tip as Point;
    const c = callouts[k]!;

    if (c.to !== undefined) assert.deepEqual([x, y], c.to);
    else {
      const [a, b] = c.along;
      const cross = (b![0] - a![0]) * (y - a![1]) - (b![1] - a![1]) * (x - a![0]);
      assert.ok(Math.abs(cross) / Math.hypot(b![0] - a![0], b![1] - a![1]) < 1e-9);
    }

    assert.ok(p.lengthInches > 0 && p.lengthInches <= 3);
  }
});

test("the same callouts on the same sheet are placed the same way", async () => {
  const { read, boxes } = await crowded();
  const callouts = calloutsOf(boxes, "FIRM");
  const first = placeCallouts(read, callouts, { ratio: RATIO });

  assert.deepEqual(placeCallouts(read, callouts, { ratio: RATIO }), first);
  assert.ok(first.every((p) => p.placed));
});

test("a callout with no clear place comes back with its code and reason, and the rest are placed", async () => {
  const { read, boxes } = await crowded();

  const found = placeCallouts(
    read,
    [
      // Its tip on the building's label, which no leader may come near.
      { id: "on-a-label", text: "ROOF DRAIN", to: [66, 80.5], style: "FIRM" },
      { id: "no-style", text: "BOX", to: boxes[0]!, style: "NO SUCH STYLE" },
      { id: "fits", text: "BOX", to: boxes[2]!, style: "FIRM", side: "left" },
      // A note taller than any room within reach.
      {
        id: "tall",
        text: Array.from({ length: 20 }, () => "NOTE"),
        to: boxes[4]!,
        style: "FIRM",
        reachInches: 1,
      },
    ],
    { ratio: RATIO },
  );

  assert.deepEqual(
    found.map((p) => [p.id, p.placed ? "placed" : p.code]),
    [
      ["on-a-label", "tip-on-text"],
      ["no-style", "bad-input"],
      ["fits", "placed"],
      ["tall", "no-room"],
    ],
  );

  assert.ok(!found[0]!.placed && found[0]!.reason.includes("5/128 in"));
  assert.ok(!found[1]!.placed && /leader style/i.test(found[1]!.reason));
  // A side preferred is taken where there is room on it.
  assert.equal(found[2]!.placed && found[2]!.leader.side, "left");
});

test("a callout d.leader would refuse, or of the wrong shape, comes back as bad input", async () => {
  const { read, boxes } = await crowded();
  const at = boxes[2]!;
  const plain = { text: "BOX", to: at, style: "FIRM" } as const;
  // A list of lines with a hole before its one line.
  const holes: string[] = [];
  holes[1] = "A";

  const cases = {
    "no-object": null,
    "along-text": { id: "along-text", text: "BOX", along: "ab", style: "FIRM" },
    "along-object": { id: "along-object", text: "BOX", along: {}, style: "FIRM" },
    both: { id: "both", ...plain, along: [at] },
    holes: { id: "holes", ...plain, text: holes },
    "text-style": { id: "text-style", ...plain, textStyle: "NOPE" },
    "width-0": { id: "width-0", ...plain, width: 0 },
    "width-negative": { id: "width-negative", ...plain, width: -5 },
    "arrow-negative": { id: "arrow-negative", ...plain, arrowSize: -1 },
    "height-negative": { id: "height-negative", ...plain, textHeight: -1 },
    "landing-nan": { id: "landing-nan", ...plain, landing: Number.NaN },
    "line-break": { id: "line-break", ...plain, text: "A\nB" },
    codes: { id: "codes", ...plain, text: "\\P{\\H5;X}" },
    "reach-tiny": { id: "reach-tiny", ...plain, reachInches: Number.MIN_VALUE },
    "max-lines": { id: "max-lines", ...plain, maxLines: 5 },
    "far-off": { id: "far-off", ...plain, to: [0, 2 ** 50] },
    huge: {
      id: "huge",
      text: "BOX",
      along: [
        [-1e300, 0],
        [1e300, 0],
      ],
      style: "FIRM",
    },
    twice: { id: "fits", ...plain },
  };

  const callouts: unknown[] = [{ id: "fits", ...plain }, ...Object.values(cases)];
  // SAFETY: the values are of the wrong shape on purpose, as plain JavaScript may give them.
  const found = placeCallouts(read, callouts as Callout[], { ratio: RATIO });

  assert.equal(found[0]!.placed, true);
  assert.deepEqual(
    found.slice(1).map((p) => p.placed || p.code),
    Object.keys(cases).map(() => "bad-input"),
  );
});

test("what the edit drew is held as the file will hold it: a dimension's lines among it", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.line([40, 40], [41, 40]);
  const bytes = new TextEncoder().encode(toDXF(d0.build()));
  const read = await readDXF(bytes, { geometry: true });
  const paper = { ratio: 1, units: "in" } as const;
  let placements: ReturnType<typeof drawCallouts> = [];

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) => {
        d.dimensionStyle({
          name: "DIMS",
          textHeight: 0.1,
          arrowSize: 0.1,
          extensionOffset: 0.05,
          extensionBeyond: 0.1,
          textGap: 0.05,
          precision: 2,
        });
        d.leaderStyle({ name: "N", textHeight: 0.1, arrowSize: 0.1, landing: 0.1, gap: 0.05 });
        d.linearDimension([-2, 1], [20, 1], [0, -0.125], { style: "DIMS" });
        placements = drawCallouts(d, read, [{ id: "note", text: "NOTE", to: [0, 0], style: "N" }]);
      }),
    {},
    paper,
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(
    warnings.map((w) => w.message),
    [],
  );
});

test("a read without geometry, too many callouts, a bad ratio or no units throw", async () => {
  const { bytes, read, boxes } = await crowded();
  const callouts: Callout[] = [{ id: "a", text: "BOX", to: boxes[0]!, style: "FIRM" }];

  await assert.rejects(
    async () => placeCallouts(await readDXF(bytes), callouts, { ratio: RATIO }),
    /geometry/,
  );
  assert.throws(() => placeCallouts(read, callouts, { ratio: 0 }), RangeError);
  assert.throws(
    () =>
      placeCallouts(
        read,
        Array.from({ length: 1001 }, (_, k) => ({ ...callouts[0]!, id: `${k}` })),
        { ratio: RATIO },
      ),
    /at most 1000/,
  );

  const unitless = { ...read, header: { ...read.header, insunits: 0 } };
  assert.throws(() => placeCallouts(unitless, callouts, { ratio: RATIO }), /units/);
  assert.ok(placeCallouts(unitless, callouts, { ratio: RATIO, units: "ft" })[0]!.placed);
});

test("drawCallouts takes the edit's ratio, refuses another, and places in model space alone", async () => {
  const { bytes, read, boxes } = await crowded();
  const callouts: Callout[] = [{ id: "a", text: "BOX", to: boxes[0]!, style: "FIRM" }];

  const build = (draw: Parameters<typeof editDrawing>[1], ratio?: number) =>
    editDrawing(
      {
        file: "crowded.dxf",
        sha256: read.sha256,
        name: "callouts",
        ...(ratio !== undefined && { ratio }),
      },
      draw,
    ).build(read);

  assert.throws(
    () => build((e) => e.model((d) => drawCallouts(d, read, callouts, { ratio: 120 })), RATIO),
    /not the edit's/,
  );
  assert.throws(
    () => build((e) => e.model((d) => drawCallouts(d, read, callouts))),
    /give the edit a ratio/,
  );
  assert.doesNotThrow(() =>
    build((e) => e.model((d) => drawCallouts(d, read, callouts, { ratio: RATIO }))),
  );
  void bytes;
});

test("a leader style named by a standard's id is found as d.leader finds it", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.leaderStyle({ name: "FILE-NOTES", textHeight: 4.5, arrowSize: 4, landing: 4, gap: 2 });
  d0.line([0, 100], [10, 100]);
  const bytes = new TextEncoder().encode(toDXF(d0.build()));
  const read = await readDXF(bytes, { geometry: true });

  const standard = defineStandard({
    id: "firm",
    version: "1",
    extends: BUILT_IN_STANDARD,
    leaderStyles: {
      "custom-note": {
        role: "note",
        styleName: "FILE-NOTES",
        arrowSize: 0.1,
        landing: 0.1,
        gap: 0.05,
      },
    },
  });

  let placements: ReturnType<typeof drawCallouts> = [];
  const paper = { ratio: 48, units: "in" } as const;

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) =>
        d.layer("C-ANNO-TEXT", () => {
          placements = drawCallouts(d, read, [
            { id: "a", text: "NOTE", to: [0, 0], style: "custom-note" },
          ]);
        }),
      ),
    { standard },
    paper,
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(warnings, []);
});

test("a leader's length and reach run through its landing, and a short reach still places", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.leaderStyle({ name: "N", textHeight: 0.1, arrowSize: 0.05, landing: 0.1, gap: 0.05 });
  // The file's layer 0 is off: what the search measures on is its own.
  d0.layer("0", { color: 7, off: true });
  d0.line([40, 40], [41, 40]);
  const read = await readDXF(toDXF(d0.build()), { geometry: true });

  for (const reachInches of [0.3, 0.2]) {
    const p = placeCallouts(read, [{ id: "a", text: "N", to: [0, 0], style: "N", reachInches }], {
      ratio: 1,
    })[0]!;

    assert.ok(p.placed, `reach ${reachInches}`);
    const [x, y] = p.leader.at;
    // The landing is 0.1 in long: the leader's length is the shaft's and the landing's.
    assert.ok(Math.abs(p.lengthInches - (Math.hypot(x, y) + 0.1)) < 1e-9);
    assert.ok(p.lengthInches <= reachInches);
  }
});

test("callouts far apart, or crowded into one gap, stay within the search's limit", async () => {
  const { read, boxes } = await crowded(true);
  const callouts = calloutsOf(boxes, "FIRM");
  const started = performance.now();
  const found = placeCallouts(read, callouts, { ratio: RATIO });

  // Its work is bounded: well inside an edit's 10 seconds on a slow machine.
  assert.ok(performance.now() - started < timeLimit(5000));
  assert.ok(found.filter((p) => p.placed).length >= callouts.length / 2);

  for (const p of found) if (!p.placed) assert.match(p.code, /no-room|work-limit/);

  // A path 28,000 ft long holds no lattice of its own: only the places looked at are held.
  const long = performance.now();

  const [far] = placeCallouts(
    read,
    [
      {
        id: "far",
        text: "RUN",
        along: [
          [0, 0],
          [20000, 20000],
        ],
        style: "FIRM",
      },
    ],
    { ratio: RATIO },
  );

  assert.ok(far !== undefined && performance.now() - long < timeLimit(5000));
});

/** An inch file of one line, with a leader style, read with geometry, and its bytes. */
async function inchFile(draw: (d: ReturnType<typeof createDrawing<"R2018", 1>>) => void) {
  const d = createDrawing({ units: "in" });
  d.leaderStyle({ name: "N", textHeight: 0.1, arrowSize: 0.05, landing: 0.1, gap: 0.05 });
  draw(d);
  const bytes = new TextEncoder().encode(toDXF(d.build()));

  return { bytes, read: await readDXF(bytes, { geometry: true }) };
}

const ONE = { ratio: 1, units: "in" } as const;

test("an earlier edit of the preview's name keeps what it drew in the search's view", async () => {
  const first = await inchFile((d) => d.line([-5, 0.5], [5, 0.5]));

  // An edit named as the search's preview was once named draws a line over the note's room.
  const earlier = editDrawing(
    { file: "f.dxf", sha256: first.read.sha256, name: "tsdraft-callouts" },
    (e) => e.model((d) => d.line([-5, -0.3], [5, -0.3])),
  ).build(first.read);

  const bytes = editDXF(first.bytes, earlier, first.read);
  const read = await readDXF(bytes, { geometry: true });
  let placements: ReturnType<typeof drawCallouts> = [];

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) => {
        d.line([20, 20], [21, 20]);
        placements = drawCallouts(d, read, [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }]);
      }),
    { name: "later" },
    ONE,
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(warnings, []);
});

test("a note is measured in the style its multileader is written in, the file's own", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.line([-1, -5], [-1, 5]);

  // The file's own Standard draws ten times as wide as txt.shx does.
  const dxf = toDXF(d0.build()).replace(
    "2\r\nStandard\r\n70\r\n0\r\n40\r\n0\r\n41\r\n1\r\n",
    "2\r\nStandard\r\n70\r\n0\r\n40\r\n0\r\n41\r\n10\r\n",
  );

  assert.match(dxf, /Standard\r\n70\r\n0\r\n40\r\n0\r\n41\r\n10\r\n/);
  const bytes = new TextEncoder().encode(dxf);
  const read = await readDXF(bytes, { geometry: true });

  let placements: ReturnType<typeof drawCallouts> = [];

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) => {
        d.leaderStyle({ name: "M", textHeight: 0.1, arrowSize: 0.05, landing: 0.1, gap: 0.05 });
        placements = drawCallouts(d, read, [{ id: "a", text: "NOTE", to: [0, 0], style: "M" }]);
      }),
    {},
    ONE,
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(warnings, []);
});

test("under a standard a callout takes a view and a style's id, and its leader suits the builder", async () => {
  const bytes = new TextEncoder().encode(toDXF(createDrawing({ units: "ft" }).build()));
  const read = await readDXF(bytes, { geometry: true });
  const s = createDrawing({ standard: BUILT_IN_STANDARD, units: "ft" });
  const plan = s.view("plan", { scale: "1in-10ft" });

  const [p] = placeCallouts(
    read,
    [{ id: "a", text: "NOTE", to: [0, 0], style: "notes", view: plan }],
    { ratio: 120, standard: BUILT_IN_STANDARD },
  );

  assert.ok(p?.placed);
  s.layer("C-ANNO-TEXT", () => s.leader(p.text, p.leader));

  // In an edit drawn to the standard, drawCallouts takes the view `d.view` gives.
  let placements: ReturnType<typeof drawCallouts> = [];

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) => {
        // SAFETY: an edit's builder takes the standard's scale ids at run time.
        const view = d.view("plan", { scale: "1in-10ft" as never });
        d.layer("C-ANNO-TEXT", () => {
          placements = drawCallouts(d, read, [
            { id: "a", text: "NOTE", to: [0, 0], style: "notes", view },
          ]);
        });
      }),
    { standard: BUILT_IN_STANDARD, ratio: 120 },
    { ratio: 120, units: "ft" },
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(warnings, []);
});

test("a tight reach costs its own share of the work, and leaves the rest theirs", async () => {
  const { read } = await inchFile((d) => d.line([40, 40], [41, 40]));
  const started = performance.now();

  const found = placeCallouts(
    read,
    [
      ...[0, 1, 2, 3].map((k) => ({
        id: `tight-${k}`,
        text: "ONE TWO THREE FOUR",
        to: [20 * k, 0] as const,
        style: "N",
        reachInches: 0.100001,
        landing: 0.0999,
        maxLines: 2,
      })),
      {
        id: "tiny",
        text: "ONE TWO THREE FOUR",
        to: [20, 10],
        style: "N",
        reachInches: 0.0625,
        landing: 0.0624,
        maxLines: 2,
      },
      { id: "plain", text: "NOTE", to: [0, 20], style: "N" },
    ],
    { ratio: 1 },
  );

  assert.ok(performance.now() - started < timeLimit(5000));
  assert.equal(found.at(-1)!.placed, true);
});

test("a path whose every tip a text covers says so at once", async () => {
  const { read } = await inchFile((d) => d.text([-200000001, -1], "XXXXX", { height: 1e8 }));
  const started = performance.now();

  const [p] = placeCallouts(
    read,
    [
      {
        id: "a",
        text: "NOTE",
        along: [
          [-1e8, 0],
          [1e8, 0],
        ],
        style: "N",
      },
    ],
    { ratio: 1 },
  );

  // Placed it is not: its tips lie under the text, too far from the origin besides.
  assert.ok(performance.now() - started < timeLimit(4000));
  assert.equal(p!.placed, false);
});

test("a hole in the list of callouts is bad input in its place", async () => {
  const { read } = await inchFile((d) => d.line([40, 40], [41, 40]));
  const callouts: Callout[] = [];
  callouts[1] = { id: "a", text: "NOTE", to: [0, 0], style: "N" };
  const found = placeCallouts(read, callouts, { ratio: 1 });

  assert.equal(found.length, 2);
  assert.ok(0 in found);
  assert.equal(found[0]!.placed || found[0]!.code, "bad-input");
  assert.equal(found[1]!.placed, true);
});

test("a curved leader style is refused, since its curve is not measured", async () => {
  const { read } = await inchFile((d) => d.line([40, 40], [41, 40]));
  let placements: ReturnType<typeof drawCallouts> = [];

  editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      d.leaderStyle({
        name: "CURVED",
        textHeight: 0.1,
        arrowSize: 0.05,
        landing: 1,
        gap: 0.05,
        shaft: "curved",
      });
      placements = drawCallouts(d, read, [
        { id: "a", text: "NOTE", to: [0, 0], style: "CURVED", reachInches: 0.5 },
      ]);
    }),
  ).build(read);

  assert.equal(placements[0]!.placed || placements[0]!.code, "bad-input");
});

test("an xref's read is held as the render holds it, and one not given is refused", async () => {
  const b = createDrawing({ units: "in" });

  // The background's walls, right where a note would go.
  for (let k = -10; k <= 10; k++) b.line([-20, k * 0.15], [20, k * 0.15]);
  const background = await readDXF(toDXF(b.build()), { geometry: true });

  const { bytes, read } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.insert("ARCH", [0, 0]);
  });

  const callouts: Callout[] = [{ id: "a", text: "GFCI RECEPTACLE 20A", to: [0, 0], style: "N" }];

  assert.throws(() => placeCallouts(read, callouts, { ratio: 1 }), /xref "ARCH"/);
  const xrefs = { ARCH: background };
  let placements: ReturnType<typeof drawCallouts> = [];

  const edit = editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      placements = drawCallouts(d, read, callouts, { xrefs });
    }),
  ).build(read);

  const after = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const added = addedTo(read, after);

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(
    inspectReadText(after, { handles: added, drawn: added, scale: ONE, xrefs }).filter((w) =>
      CLEARANCE.has(w.rule),
    ),
    [],
  );
});

test("where its style's landing has no room, a note takes a short landing, or none", async () => {
  const { bytes, read } = await inchFile((d) =>
    d.leaderStyle({ name: "WIDE", textHeight: 0.1, arrowSize: 0.05, landing: 0.5, gap: 0.05 }),
  );

  const [p] = placeCallouts(
    read,
    [{ id: "a", text: "NOTE", to: [0, 0], style: "WIDE", reachInches: 0.4 }],
    { ratio: 1 },
  );

  assert.ok(p?.placed);
  assert.ok(p.leader.landing !== undefined && p.leader.landing <= 1 / 16);
  assert.ok(p.lengthInches <= 0.4);

  // Drawn as placed, the render warns of nothing.
  const { warnings } = await edited(
    bytes,
    read,
    (e) => e.model((d) => d.leader(p.text, p.leader)),
    {},
    ONE,
  );

  assert.deepEqual(warnings, []);

  // A landing given is kept as it is.
  const [given] = placeCallouts(
    read,
    [{ id: "a", text: "NOTE", to: [0, 0], style: "WIDE", reachInches: 0.4, landing: 0.5 }],
    { ratio: 1 },
  );

  assert.equal(given!.placed || given!.code, "no-room");
});

test("an addition with an id of its own is held clear of like any other", async () => {
  const { bytes, read } = await inchFile((d) => d.line([40, 40], [41, 40]));
  let placements: ReturnType<typeof drawCallouts> = [];

  const { warnings } = await edited(
    bytes,
    read,
    (e) =>
      e.model((d) => {
        d.line([-5, 0.3], [5, 0.3], { id: "wall" });
        placements = drawCallouts(d, read, [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }]);
      }),
    {},
    ONE,
  );

  assert.equal(placements[0]!.placed, true);
  assert.deepEqual(warnings, []);
});

test("two callouts that need a short landing are measured together, and both placed", async () => {
  const { read } = await inchFile((d) =>
    d.leaderStyle({ name: "WIDE", textHeight: 0.1, arrowSize: 0.05, landing: 0.5, gap: 0.05 }),
  );

  const found = placeCallouts(
    read,
    [
      { id: "a", text: "NOTE", to: [0, 0], style: "WIDE", reachInches: 0.4 },
      { id: "b", text: "NOTE", to: [10, 0], style: "WIDE", reachInches: 0.4 },
    ],
    { ratio: 1 },
  );

  for (const p of found) {
    assert.ok(p.placed);
    assert.ok(p.leader.landing !== undefined && p.leader.landing <= 1 / 16);
  }
});

/**
 * An inch file whose only room for a note near the origin is past the lines' left end, over 4 in
 * away: a row of texts over the origin, and lines below and beside it too close for a note.
 */
function walled() {
  return inchFile((d) => {
    for (let x = -4; x <= 4; x += 0.2) d.text([x, 0.12], "X", { height: 0.45 });

    for (let y = -0.05; y > -4; y -= 0.1) d.line([-4, y], [4, y]);
  });
}

test("a callout whose only room is past 3 in comes back unplaced, or reaches it where it gave the reach", async () => {
  const { read } = await walled();
  const callout = { id: "a", text: "NOTE", to: [0, 0], style: "N" } as const;
  const [capped] = placeCallouts(read, [callout], ONE);

  assert.ok(capped !== undefined && !capped.placed);
  assert.equal(capped.code, "no-room");
  assert.match(capped.reason, /within 3 in on paper/);

  const [wide] = placeCallouts(read, [{ ...callout, reachInches: 6 }], ONE);

  assert.ok(wide?.placed);
  assert.ok(wide.lengthInches > 3 && wide.lengthInches <= 6);
});

test("callouts on an empty sheet with a long reach are placed at once, in one call or many", async () => {
  const { read } = await inchFile((d) => d.line([100, 100], [101, 100]));

  const callouts = Array.from({ length: 13 }, (_, k) => ({
    id: `c${k}`,
    text: "PIPE AND WATER METER TYPE A",
    style: "N",
    maxLines: 4,
    landing: 0.375,
    reachInches: 8,
    along: [
      [3 * k, 0],
      [3 * k + 1, 0],
    ] satisfies Point[],
  }));

  let started = performance.now();
  const found = placeCallouts(read, callouts, ONE);

  assert.ok(found.every((p) => p.placed && p.lengthInches < 1));
  assert.ok(performance.now() - started < timeLimit(2000));

  started = performance.now();
  let placed = 0;

  editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      for (const c of callouts) {
        placed += drawCallouts(d, read, [{ ...c, reachInches: 12 }]).filter((p) => p.placed).length;
      }
    }),
  ).build(read);

  assert.equal(placed, callouts.length);
  assert.ok(performance.now() - started < timeLimit(3000));
});
