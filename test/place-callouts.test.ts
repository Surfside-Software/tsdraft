import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILT_IN_STANDARD,
  createDrawing,
  defineStandard,
  DrawingError,
  drawCallouts,
  editDrawing,
  editDXF,
  fromPaper,
  inspectReadText,
  inspectText,
  placeCallouts,
  readDXF,
  toDXF,
  type Callout,
  type CalloutPlacement,
  type DrawingRead,
  type Point,
  type XrefReads,
} from "../src/index.ts";
import { inspectObstacles } from "../src/inspect.ts";
import { inspectReadTextWith, readTextFrame } from "../src/inspect-read-text.ts";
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
  let placements: CalloutPlacement[] = [];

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

test("a tip under a text is placed off it within `within` of its point, and as before with none", async () => {
  const { read, boxes } = await crowded();
  // On the building's label, PROPOSED BUILDING, 3 ft high from y = 80.
  const to: Point = [66, 80.5];
  const callout = { id: "drain", text: "ROOF DRAIN", to, style: "FIRM" } as const;
  const [exact] = placeCallouts(read, [callout], { ratio: RATIO });

  assert.equal(exact!.placed || exact!.code, "tip-on-text");
  // It says how far the nearest clear point is, so a `within` can be chosen.
  assert.match(!exact!.placed ? exact!.reason : "", /nearest point clear of them is about [\d.]+/);

  const nudged = placeCallouts(read, [{ ...callout, within: 3 }], { ratio: RATIO })[0]!;
  assert.ok(nudged.placed);
  const tip = nudged.path[0]!;
  assert.deepEqual(nudged.leader.to, tip);
  const moved = Math.hypot(tip[0] - to[0], tip[1] - to[1]);
  assert.ok(moved > 0 && moved <= 3 + 1e-9, `moved ${moved}`);
  assert.ok(tip[1] < 80 || tip[1] > 83, `tip ${tip}`);

  // `within: 0` changes nothing, and a tip given room lands within it.
  const callouts = calloutsOf(boxes, "FIRM");
  const plain = placeCallouts(read, callouts, { ratio: RATIO });

  assert.deepEqual(
    placeCallouts(
      read,
      callouts.map((c) => (c.to === undefined ? c : { ...c, within: 0 })),
      { ratio: RATIO },
    ),
    plain,
  );

  const free = placeCallouts(
    read,
    callouts.map((c) => (c.to === undefined ? c : { ...c, within: 1 })),
    { ratio: RATIO },
  );

  for (const [k, p] of free.entries()) {
    const c = callouts[k]!;

    if (!p.placed || c.to === undefined) continue;
    const [x, y] = p.path[0]!;
    assert.ok(Math.hypot(x - c.to[0], y - c.to[1]) <= 1 + 1e-9);
  }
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
    "within-negative": { id: "within-negative", ...plain, within: -1 },
    // More than 1 in on paper, 20 ft at 1" = 20'.
    "within-far": { id: "within-far", ...plain, within: 20.01 },
    "within-nan": { id: "within-nan", ...plain, within: Number.NaN },
    "within-along": { id: "within-along", text: "BOX", along: [at], style: "FIRM", within: 1 },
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
  let placements: CalloutPlacement[] = [];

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

  let placements: CalloutPlacement[] = [];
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
  let placements: CalloutPlacement[] = [];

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

  let placements: CalloutPlacement[] = [];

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

  // A new drawing to the standard draws a note as lines in the height and style its role gives.
  s.layer("C-ANNO-TEXT", () => {
    const [q] = drawCallouts(
      s,
      read,
      [{ id: "b", text: "NOTE", to: [0, 0], style: "notes", view: plan }],
      {
        ratio: 120,
        as: "lines",
      },
    );

    assert.ok(q?.placed);
    const note = s.build().entities.at(-2);
    assert.ok(
      note?.kind === "paragraph" && note.height === q.note.height && note.style !== undefined,
    );
  });

  // In an edit drawn to the standard, drawCallouts takes the view `d.view` gives.
  let placements: CalloutPlacement[] = [];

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
  let placements: CalloutPlacement[] = [];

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
  let placements: CalloutPlacement[] = [];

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

test("an xref shown through a block or inside a given xref needs a read, and an overlay inside one does not", async () => {
  const empty = await readDXF(toDXF(createDrawing({ units: "in" }).build()), { geometry: true });
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const wrapped = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.block("WRAP", {}, () => d.insert("ARCH", [0, 0]));
    d.insert("WRAP", [0, 0]);
  });

  assert.throws(() => placeCallouts(wrapped.read, callouts, { ratio: 1 }), /xref "ARCH"/);
  assert.equal(
    placeCallouts(wrapped.read, callouts, { ratio: 1, xrefs: { ARCH: empty } })[0]!.placed,
    true,
  );

  const child = async (attach: boolean) =>
    (
      await inchFile((d) => {
        d.xref("SUB", "sub.dwg", { attach });
        d.insert("SUB", [0, 0]);
      })
    ).read;

  const host = await inchFile((d) => {
    d.xref("CHILD", "child.dwg");
    d.insert("CHILD", [0, 0]);
  });

  const attached = await child(true);

  assert.throws(
    () => placeCallouts(host.read, callouts, { ratio: 1, xrefs: { CHILD: attached } }),
    /xref "SUB" inside "CHILD".*xrefs: \{ "CHILD": \{ read, xrefs: \{ "SUB": read \} \} \}/,
  );

  const nested = { CHILD: { read: attached, xrefs: { SUB: empty } } };

  assert.equal(placeCallouts(host.read, callouts, { ratio: 1, xrefs: nested })[0]!.placed, true);

  const overlaid = { CHILD: await child(false) };

  assert.equal(placeCallouts(host.read, callouts, { ratio: 1, xrefs: overlaid })[0]!.placed, true);

  // An overlay inserted after a block leaves that block's xref still to be found.
  const wraps = await inchFile((d) => {
    d.xref("SUB", "sub.dwg", { attach: true });
    d.xref("OV", "ov.dwg", { attach: false });
    d.block("WRAP", {}, () => d.insert("SUB", [0, 0]));
    d.insert("WRAP", [0, 0]);
    d.insert("OV", [0, 0]);
  });

  assert.throws(
    () => placeCallouts(host.read, callouts, { ratio: 1, xrefs: { CHILD: wraps.read } }),
    /xref "SUB" inside "CHILD"/,
  );
});

test("a missing xref is named from itself out to model space, and xrefs that hold themselves end", async () => {
  const empty = await readDXF(toDXF(createDrawing({ units: "in" }).build()), { geometry: true });
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const attaching = async (name: string) =>
    (
      await inchFile((d) => {
        d.xref(name, `${name}.dwg`, { attach: true });
        d.insert(name, [0, 0]);
      })
    ).read;

  const [host, a, b] = [await attaching("A"), await attaching("B"), await attaching("C")];

  assert.throws(
    () => placeCallouts(host, callouts, { ratio: 1, xrefs: { A: { read: a, xrefs: { B: b } } } }),
    /xref "C" inside "B" inside "A".*xrefs: \{ "A": \{ read, xrefs: \{ "B": \{ read, xrefs: \{ "C": read \} \} \} \} \}/,
  );

  // Every name given the same reads, as the command gives them: A holds B, which holds A again.
  const back = await attaching("A");
  const xrefs: Record<string, { read: DrawingRead; xrefs: XrefReads }> = {};
  xrefs["A"] = { read: a, xrefs };
  xrefs["B"] = { read: back, xrefs };

  assert.equal(placeCallouts(host, callouts, { ratio: 1, xrefs })[0]!.placed, true);
  assert.equal(
    placeCallouts(host, callouts, { ratio: 1, xrefs: { A: { read: a, xrefs: { B: empty } } } })[0]!
      .placed,
    true,
  );
});

test("an empty object is no read of an xref", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const { read } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.insert("ARCH", [0, 0]);
  });

  assert.throws(
    // SAFETY: the wrong shape is the case under test, as JavaScript can give it.
    () => placeCallouts(read, callouts, { ratio: 1, xrefs: { ARCH: {} as never } }),
    /xref "ARCH", and no read/,
  );
});

test("the missing-xref refusal names the first few and counts the rest", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const { read } = await inchFile((d) => {
    for (const name of ["A", "B", "C", "D"]) {
      d.xref(name, `${name.toLowerCase()}.dwg`);
      d.insert(name, [0, 0]);
    }
  });

  assert.throws(
    () => placeCallouts(read, callouts, { ratio: 1 }),
    (e: Error) =>
      e.message.includes('xref "A", "B", "C", and 1 more, and no read') &&
      !e.message.includes('"D"'),
  );
});

test("an xref inserted on a frozen layer needs no read, as the render draws none of it, and one on an off layer does", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const on = async (state: { frozen?: boolean; off?: boolean; plot?: boolean }, wrap = false) =>
    (
      await inchFile((d) => {
        d.xref("ARCH", "arch.dwg");
        d.layer("X-REF", { color: 7, ...state });

        if (wrap) d.block("WRAP", {}, () => d.insert("ARCH", [0, 0]));
        d.layer("X-REF", () => d.insert(wrap ? "WRAP" : "ARCH", [0, 0]));
      })
    ).read;

  for (const read of [await on({ frozen: true }), await on({ frozen: true }, true)])
    assert.equal(placeCallouts(read, callouts, { ratio: 1 })[0]!.placed, true);

  const noPlot = await on({ plot: false });

  assert.equal(placeCallouts(noPlot, callouts, { ratio: 1 })[0]!.placed, true);
  assert.throws(
    () => placeCallouts(noPlot, callouts, { ratio: 1, drawNoPlot: true }),
    /xref "ARCH"/,
  );
  const off = await on({ off: true });

  assert.throws(() => placeCallouts(off, callouts, { ratio: 1 }), /xref "ARCH"/);

  // On layer 0 in a block, an insert is on its own insert's layer, which is not frozen.
  const wrapped = await on({}, true);

  const zero: DrawingRead = {
    ...wrapped,
    layers: wrapped.layers.map((l) => (l.name === "0" ? { ...l, frozen: true } : l)),
  };

  assert.ok(wrapped.blocks.find((b) => b.name === "WRAP")?.entities[0]?.layer === "0");
  assert.throws(() => placeCallouts(zero, callouts, { ratio: 1 }), /xref "ARCH"/);
});

test("drawCallouts sees a layer thaw the edit states before it", async () => {
  const { read } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.layer("X-REF", { color: 7, frozen: true });
    d.layer("X-REF", () => d.insert("ARCH", [0, 0]));
  });

  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const build = () =>
    editDrawing({ file: "plan.dxf", sha256: read.sha256, name: "thaw", ratio: 1 }, (e) => {
      e.layer("X-REF", { frozen: false });
      e.model((d) => drawCallouts(d, read, callouts));
    }).build(read);

  assert.throws(build, /xref "ARCH"/);
});

test("of a layer the file holds twice, the last row says whether an xref inserted on it is drawn, as the render takes it", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const { read } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.layer("X-REF", { color: 7 });
    d.layer("X-REF", () => d.insert("ARCH", [0, 0]));
  });

  const row = read.layers.find((l) => l.name === "X-REF")!;
  const others = read.layers.filter((l) => l !== row);

  // A frozen row, then a thawed one of the same name, or of it in other capitals: drawn.
  for (const name of ["X-REF", "x-ref"]) {
    const twice: DrawingRead = {
      ...read,
      layers: [...others, { ...row, frozen: true }, { ...row, name }],
    };

    assert.throws(() => placeCallouts(twice, callouts, { ratio: 1 }), /xref "ARCH", and no read/);
  }

  // A thawed row, then a frozen one: not drawn.
  const frozenLast: DrawingRead = { ...read, layers: [...others, row, { ...row, frozen: true }] };

  assert.equal(placeCallouts(frozenLast, callouts, { ratio: 1 })[0]!.placed, true);
});

test("frozen layers whose long names key alike are judged by the last row, as the picture keys them", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const { read: before } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.layer("X-REF", { color: 7 });
    d.layer("X-REF", () => d.insert("ARCH", [0, 0]));
  });

  const outer = `X-${"A".repeat(1024)}`;
  const inner = "Z".repeat(1024);
  const thawed = `${outer}T${inner}`;
  const frozen = `${outer}F${inner}`;
  const row = before.layers.find((l) => l.name === "X-REF")!;

  const read: DrawingRead = {
    ...before,
    layers: [
      ...before.layers.filter((l) => l !== row),
      { ...row, name: thawed },
      { ...row, name: frozen, frozen: true },
    ],
    model: {
      ...before.model,
      entities: (before.model.entities ?? []).map((e) =>
        e.kind === "insert" && e.layer === "X-REF" ? { ...e, layer: thawed } : e,
      ),
    },
  };

  assert.ok(thawed.length > 2049);
  assert.equal(thawed.length, frozen.length);
  assert.equal(thawed.slice(0, 64), frozen.slice(0, 64));
  assert.equal(thawed.slice(-64), frozen.slice(-64));
  assert.equal(placeCallouts(read, callouts, { ratio: 1 })[0]!.placed, true);
});

test("inside an xref, an insert on a layer its own file freezes still needs a read, as the render judges the layer by the host", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];

  const host = await inchFile((d) => {
    d.xref("CHILD", "child.dwg");
    d.insert("CHILD", [0, 0]);
  });

  const child = await inchFile((d) => {
    d.xref("SUB", "sub.dwg", { attach: true });
    d.layer("A", { color: 7 });
    d.insert("SUB", [0, 0]);
    d.layer("A", () => d.insert("SUB", [1, 0]));
  });

  const frozen = (read: DrawingRead, name: string): DrawingRead => ({
    ...read,
    layers: read.layers.map((l) => (l.name === name ? { ...l, frozen: true } : l)),
  });

  // A: on CHILD's layer 0, which draws on the host insert's layer. B: on CHILD's layer A, which
  // the host holds thawed as CHILD|A. Each insert alone, so each case stands by itself.
  const only = (read: DrawingRead, layer: string): DrawingRead => ({
    ...read,
    model: { ...read.model, entities: read.model.entities!.filter((e) => e.layer === layer) },
  });

  const thawed: DrawingRead = {
    ...host.read,
    layers: [...host.read.layers, { ...host.read.layers[0]!, name: "CHILD|A", xref: true }],
  };

  for (const [hostRead, childRead] of [
    [host.read, frozen(only(child.read, "0"), "0")],
    [thawed, frozen(only(child.read, "A"), "A")],
  ] as const) {
    assert.throws(
      () => placeCallouts(hostRead, callouts, { ratio: 1, xrefs: { CHILD: childRead } }),
      /xref "SUB" inside "CHILD"/,
    );
  }
});

test("an xref given as null is refused as not given, and a long name is cut in the refusal", async () => {
  const callouts: Callout[] = [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }];
  const long = "A".repeat(5000);

  const { read } = await inchFile((d) => {
    d.xref("ARCH", "arch.dwg");
    d.insert("ARCH", [0, 0]);
  });

  const given: XrefReads = JSON.parse('{ "ARCH": null }');

  assert.throws(() => placeCallouts(read, callouts, { ratio: 1, xrefs: given }), /xref "ARCH"/);
  const renamed: DrawingRead = { ...read, xrefs: read.xrefs.map((x) => ({ ...x, name: long })) };

  const model = {
    ...read.model,
    entities: read.model.entities!.map((e) => (e.kind === "insert" ? { ...e, block: long } : e)),
  };

  assert.throws(
    () => placeCallouts({ ...renamed, model }, callouts, { ratio: 1 }),
    (e: Error) =>
      e.message.includes(`"${"A".repeat(255)}…"`) &&
      e.message.includes("cut here") &&
      e.message.length < 2000,
  );

  // Cut by code points: a pair of surrogates at the cut is kept whole.
  const astral = `${"A".repeat(254)}😀${"B".repeat(10)}`;

  const named = (name: string): DrawingRead => ({
    ...read,
    xrefs: read.xrefs.map((x) => ({ ...x, name })),
    model: {
      ...read.model,
      entities: read.model.entities!.map((e) => (e.kind === "insert" ? { ...e, block: name } : e)),
    },
  });

  assert.throws(
    () => placeCallouts(named(astral), callouts, { ratio: 1 }),
    (e: Error) => e.message.includes(`"${"A".repeat(254)}😀…"`),
  );
});

test("a style of the file tsdraft cannot draw says why, not that it is not defined", async () => {
  const file = await inchFile(() => {});

  const read: DrawingRead = {
    ...file.read,
    dimensionStyles: file.read.dimensionStyles.map((s, k) =>
      k === 0 ? { ...s, name: "D", arrowheadBlock: "NOPE" } : s,
    ),
    leaderStyles: (file.read.leaderStyles ?? []).map((s) =>
      s.name === "N" ? { ...s, arrowheadBlock: "NOPE" } : s,
    ),
  };

  assert.throws(
    () =>
      editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
        e.model((d) => {
          d.linearDimension([0, 0], [1, 0], [0, -1], { style: "D" });
          d.leader("NOTE", { style: "N", at: [2, 2], to: [0, 0] });
        }),
      ).build(read),
    (e: Error) =>
      e.message.includes('Dimension style "D" is the file\'s, but tsdraft cannot draw one in it') &&
      e.message.includes("its arrowhead") &&
      e.message.includes("under a name the file does not hold"),
  );
  assert.throws(
    () =>
      editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
        e.model((d) => d.leader("NOTE", { style: "N", at: [2, 2], to: [0, 0] })),
      ).build(read),
    (e: Error) =>
      e.message.includes('Leader style "N" is the file\'s, but tsdraft cannot draw one in it') &&
      e.message.includes("its arrowhead") &&
      e.message.includes("Give another style tsdraft can draw") &&
      e.message.includes("under a name the file does not hold"),
  );
});

test("a leader style the file holds that draws no leader lines is refused", async () => {
  const file = await inchFile(() => {});

  const read: DrawingRead = {
    ...file.read,
    leaderStyles: (file.read.leaderStyles ?? []).map((s) =>
      s.name === "N" ? { ...s, shaft: "none" } : s,
    ),
  };

  let placements: CalloutPlacement[] = [];

  editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      placements = drawCallouts(d, read, [
        { id: "a", text: "NOTE", to: [0, 0], style: "N", reachInches: 0.5 },
      ]);
    }),
  ).build(read);

  assert.match(placements[0]!.placed ? "" : placements[0]!.reason, /no leader lines/);
});

test("d.leader refuses a DXF's leader style that draws no leader lines", async () => {
  const d = createDrawing({ units: "in" });
  d.leaderStyle({
    name: "N",
    textHeight: 0.1,
    arrowSize: 0.05,
    landing: 0.1,
    gap: 0.05,
    shaft: "curved",
  });

  const read = await readDXF(toDXF(d.build()).replace("\r\n173\r\n2\r\n", "\r\n173\r\n0\r\n"), {
    geometry: true,
  });

  assert.equal(read.leaderStyles?.find((s) => s.name === "N")?.shaft, "none");
  assert.throws(
    () =>
      editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
        e.model((d) => d.leader("NOTE", { style: "N", at: [2, 2], to: [0, 0] })),
      ).build(read),
    /draws no leader lines.*Give another style tsdraft can draw/,
  );
});

test("an edit cannot define a leader style under the name of the file's no-shaft style", async () => {
  const file = await inchFile(() => {});

  const read: DrawingRead = {
    ...file.read,
    leaderStyles:
      file.read.leaderStyles?.map((s) => (s.name === "N" ? { ...s, shaft: "none" } : s)) ?? [],
  };

  for (const name of ["N", "n"]) {
    assert.throws(
      () =>
        editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
          e.model((d) => {
            d.leaderStyle({ name, textHeight: 0.1, arrowSize: 0.05, landing: 0.1, gap: 0.05 });
            d.leader("NOTE", { style: name, at: [2, 2], to: [0, 0] });
          }),
        ).build(read),
      /the edit defines none of its name/,
    );
  }
});

test("under a standard, an undrawn file leader style says why it cannot be drawn", async () => {
  const file = await inchFile(() => {});

  const read: DrawingRead = {
    ...file.read,
    leaderStyles:
      file.read.leaderStyles?.map((s) => (s.name === "N" ? { ...s, shaft: "none" } : s)) ?? [],
  };

  const standard = defineStandard({
    id: "firm",
    version: "1",
    extends: BUILT_IN_STANDARD,
    leaderStyles: {
      "custom-note": {
        role: "note",
        styleName: "N",
        arrowSize: 0.1,
        landing: 0.1,
        gap: 0.05,
      },
    },
  });

  assert.throws(
    () =>
      editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", standard, ratio: 1 }, (e) =>
        e.model((d) => d.leader("NOTE", { style: "custom-note", at: [2, 2], to: [0, 0] })),
      ).build(read),
    /Leader style "N" is the file's.*draws no leader lines/,
  );
});

test("an edit's leader in a curved leader style the file holds is written curved", async () => {
  const { bytes, read } = await inchFile((d) =>
    d.leaderStyle({
      name: "CURVED",
      textHeight: 0.1,
      arrowSize: 0.05,
      landing: 0.1,
      gap: 0.05,
      shaft: "curved",
    }),
  );

  const edit = editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      d.leader("NOTE", {
        style: "CURVED",
        at: [2, 2],
        to: [
          [0, 0],
          [1, 0.5],
        ],
      });
    }),
  ).build(read);

  const after = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const leader = after.model.entities!.find((e) => e.kind === "multileader");

  assert.equal(leader?.kind === "multileader" && leader.shaft, "curved");
});

test("under a standard, the firm's own leader style refuses a view its builder did not declare", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.leaderStyle({ name: "FILE-NOTES", textHeight: 4.5, arrowSize: 4, landing: 4, gap: 2 });
  d0.line([0, 100], [10, 100]);
  const read = await readDXF(toDXF(d0.build()), { geometry: true });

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

  const foreign = createDrawing({ standard, units: "in" }).view("plan", { scale: "1-4in-1ft" });

  const draw = (own: boolean) =>
    editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", standard, ratio: 48 }, (e) =>
      e.model((d) =>
        d.layer("C-ANNO-TEXT", () => {
          // SAFETY: an edit's builder takes the standard's scale ids at run time.
          const view = own ? d.view("plan", { scale: "1-4in-1ft" as never }) : foreign;
          // SAFETY: an edit's builder takes a standard's view at run time, and checks it there.
          d.leader("NOTE", { style: "custom-note", view: view as never, at: [10, 10], to: [0, 0] });
        }),
      ),
    ).build(read);

  assert.throws(() => draw(false), /The view "plan" is not a view of this drawing/);
  assert.doesNotThrow(() => draw(true));
});

test("a curved leader style the file holds is refused", async () => {
  const { read } = await inchFile((d) =>
    d.leaderStyle({
      name: "CURVED",
      textHeight: 0.1,
      arrowSize: 0.05,
      landing: 0.1,
      gap: 0.05,
      shaft: "curved",
    }),
  );

  let placements: CalloutPlacement[] = [];

  editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      placements = drawCallouts(d, read, [
        { id: "a", text: "NOTE", to: [0, 0], style: "CURVED", reachInches: 0.5 },
      ]);
    }),
  ).build(read);

  assert.match(placements[0]!.placed ? "" : placements[0]!.reason, /curved leaders/);
});

test("a curved Standard leader style the file holds is refused under the name the builder gives it", async () => {
  const file = await inchFile(() => {});

  // The file's own Standard, which every file holds, drawing curved leaders.
  const read: DrawingRead = {
    ...file.read,
    leaderStyles: (file.read.leaderStyles ?? []).map((s) =>
      s.name.toUpperCase() === "STANDARD" ? { ...s, shaft: "curved" } : s,
    ),
  };

  assert.ok(read.leaderStyles?.some((s) => s.shaft === "curved"));

  let placements: CalloutPlacement[] = [];

  editDrawing({ file: "f.dxf", sha256: read.sha256, name: "e", ratio: 1 }, (e) =>
    e.model((d) => {
      placements = drawCallouts(d, read, [
        { id: "a", text: "NOTE", to: [0, 0], style: "Standard", reachInches: 0.5 },
      ]);
    }),
  ).build(read);

  assert.match(placements[0]!.placed ? "" : placements[0]!.reason, /curved leaders/);
});

test("layer 0 frozen gives the preview's real reason, not that the note draws no text", async () => {
  const { read: before } = await inchFile((d) => d.line([40, 40], [41, 40]));

  const read: DrawingRead = {
    ...before,
    layers: before.layers.map((l) => (l.name === "0" ? { ...l, frozen: true } : l)),
  };

  const [p] = placeCallouts(read, [{ id: "a", text: "NOTE", to: [0, 0], style: "N" }], {
    ratio: 1,
  });

  assert.equal(p!.placed, false);
  assert.match(p!.placed ? "" : p!.reason, /layer "0" is frozen/);
  assert.doesNotMatch(p!.placed ? "" : p!.reason, /draws no text/);
});

test("drawCallouts refuses a view its builder did not declare as bad-input, and declares none", async () => {
  const read = await readDXF(toDXF(createDrawing({ units: "ft" }).build()), { geometry: true });
  const other = createDrawing({ standard: BUILT_IN_STANDARD, units: "ft" });
  const foreign = other.view("plan", { scale: "1in-10ft" });
  const s = createDrawing({ standard: BUILT_IN_STANDARD, units: "ft" });

  s.layer("C-ANNO-TEXT", () => {
    const [p] = drawCallouts(
      s,
      read,
      [{ id: "a", text: "NOTE", to: [0, 0], style: "notes", view: foreign }],
      { ratio: 120 },
    );

    assert.equal(p!.placed || p!.code, "bad-input");
  });

  // The id is still free in the caller's builder.
  s.view("plan", { scale: "1in-10ft" });
});

test("a label and a leader both stop at the limit of the finest search grid", async () => {
  const { read } = await inchFile(() => {});

  const place = (x: number) =>
    placeCallouts(
      read,
      [
        { id: "c", text: "ONE", to: [x, 0], style: "N" },
        { id: "l", kind: "label", text: "TWO", textHeight: 0.1, within: 0.1, near: [0, x] },
      ],
      { ratio: 1 },
    );

  for (const sign of [-1, 1]) {
    assert.deepEqual(
      place(sign * 33_554_431).map((p) => p.placed),
      [true, true],
    );

    const at = place(sign * 33_554_432);
    assert.equal(at.length, 2);

    for (const p of at) {
      assert.equal(p.placed || p.code, "bad-input");
      assert.match(p.placed ? "" : p.reason, /at least 2147483648 steps of 1\/64 in on paper/);
    }
  }
});

test("a note of more lines than a note holds is bad input", async () => {
  const { read } = await inchFile(() => {});
  const lines = Array.from({ length: 65 }, () => "A");

  const [c, l] = placeCallouts(
    read,
    [
      { id: "c", text: lines, to: [0, 0], style: "N" },
      { id: "l", kind: "label", text: lines, textHeight: 0.1, within: 0.1, near: [5, 5] },
    ],
    { ratio: 1 },
  );

  assert.match(c!.placed ? "" : c!.reason, /at most 64 lines/);
  assert.match(l!.placed ? "" : l!.reason, /at most 64 lines/);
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
  let placements: CalloutPlacement[] = [];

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

test("a new drawing over a file it does not include places as an edit of the file does", async () => {
  const { bytes, read, boxes } = await crowded();
  const callouts = calloutsOf(boxes);
  let byEdit: CalloutPlacement[] = [];

  await edited(bytes, read, (e) =>
    e.model((d) => {
      d.leaderStyle(NOTE);
      d.layer("E-COND", () => d.polyline(boxes));
      d.layer("E-ANNO", () => {
        byEdit = drawCallouts(d, read, callouts);
      });
    }),
  );

  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);
  d.layer("E-COND", () => d.polyline(boxes));
  assert.throws(() => drawCallouts(d, read, callouts), /give drawCallouts one/);
  assert.deepEqual(placeCallouts(read, callouts, { ratio: RATIO, drawing: d.build() }), byEdit);
  let byNew: CalloutPlacement[] = [];

  d.layer("E-ANNO", () => {
    byNew = drawCallouts(d, read, callouts, { ratio: RATIO });
  });

  assert.deepEqual(byNew, byEdit);
  assert.ok(byNew.every((p) => p.placed));
  assert.equal(d.build().entities.filter((e) => e.kind === "leader").length, callouts.length);
});

/** The clearance warnings of a new drawing's texts and lines over a file it shows as an xref. */
async function overFile(d: ReturnType<typeof createDrawing>, file: DrawingRead) {
  d.xref("SURVEY", "survey.dwg");
  d.insert("SURVEY", [0, 0]);
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  const ours = new Set(
    (read.model.entities ?? []).flatMap((e) =>
      e.kind !== "insert" && e.handle !== undefined ? [e.handle] : [],
    ),
  );

  return inspectReadText(read, { handles: ours, drawn: ours, scale, xrefs: { SURVEY: file } })
    .filter((w) => CLEARANCE.has(w.rule))
    .map((w) => w.message);
}

test('as: "lines" draws each note as a paragraph and its leader as a polyline, as clear', async () => {
  const { read, boxes } = await crowded();
  const callouts = calloutsOf(boxes);
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);
  d.layer("E-COND", () => d.polyline(boxes));
  const expected = placeCallouts(read, callouts, { ratio: RATIO, drawing: d.build() });
  let placements: CalloutPlacement[] = [];

  d.layer("E-ANNO", () => {
    placements = drawCallouts(d, read, callouts, {
      ratio: RATIO,
      as: "lines",
      leaderLayer: "E-LEAD",
    });
  });

  // The places multileaders would take.
  assert.deepEqual(placements, expected);
  const entities = d.build().entities;
  assert.equal(entities.filter((e) => e.kind === "leader").length, 0);
  const notes = entities.filter((e) => e.kind === "paragraph");
  const lines = entities.filter((e) => e.kind === "polyline" && e.layer === "E-LEAD");

  for (const [k, p] of placements.entries()) {
    assert.ok(p.placed);
    const note = notes[k];
    assert.ok(note?.kind === "paragraph" && note.layer === "E-ANNO");
    assert.deepEqual([note.at, note.value, note.align], [p.note.at, p.note.value, p.note.align]);
    const line = lines[k];
    assert.ok(line?.kind === "polyline" && !line.closed);
    assert.deepEqual(line.points, p.path);
    const tip = Array.isArray(p.leader.to[0]) ? p.leader.to[0][0]! : p.leader.to;
    assert.deepEqual(p.path[0], tip);
    assert.ok(p.path.some((q) => q[0] === p.leader.at[0] && q[1] === p.leader.at[1]));
  }

  // Each note's box, as the checks read the paragraph, is the box the search held clear.
  const written = await readDXF(toDXF(d.build()), { geometry: true });
  const frame = readTextFrame(written, { scale });

  const found = inspectObstacles(
    frame.drawing,
    { ...frame.given, scale },
    frame.linework,
    [0, 0, 0, 0],
  );

  for (const p of placements) {
    assert.ok(p.placed);
    assert.ok(
      found.texts.some((t) => t.box.every((v, i) => Math.abs(v - p.note.box[i]!) < 1e-5)),
      `${p.id}: no text has the box ${JSON.stringify(p.note.box)}`,
    );
  }

  // Over the file, with the polylines read as leaders, the checks warn of nothing.
  assert.deepEqual(
    inspectText(d.build(), { scale, over: { read }, leaderLayers: ["E-LEAD"] }).filter((w) =>
      CLEARANCE.has(w.rule),
    ),
    [],
  );

  // Over the file, the checks warn of nothing; a text put on a label of the file, they warn of.
  assert.deepEqual(await overFile(d, read), []);
  const planted = createDrawing({ units: "ft" });
  planted.paragraph("ON A LABEL", { at: [1, 0], height: 1.875 });
  assert.notDeepEqual(await overFile(planted, read), []);
});

test('in an edit, as: "lines" draws on the current layer and the render warns of nothing', async () => {
  const { bytes, read, boxes } = await crowded();
  const callouts = calloutsOf(boxes);
  let placements: CalloutPlacement[] = [];

  const { after, warnings } = await edited(bytes, read, (e) =>
    e.model((d) => {
      d.leaderStyle(NOTE);
      d.layer("E-ANNO", () => {
        placements = drawCallouts(d, read, callouts, { as: "lines" });
      });
    }),
  );

  assert.ok(placements.every((p) => p.placed));
  assert.deepEqual(warnings, []);
  const added = addedTo(read, after);

  const kinds = (after.model.entities ?? []).flatMap((e) =>
    added.has(e.handle ?? "") ? [`${e.kind} ${e.layer}`] : [],
  );

  assert.equal(kinds.filter((k) => k === "mtext E-ANNO").length, callouts.length);
  assert.equal(kinds.filter((k) => k === "polyline E-ANNO").length, callouts.length);
  assert.equal(kinds.length, 2 * callouts.length);
});

test("as and leaderLayer are checked in the type and at run time", async () => {
  const { read } = await crowded();
  const d = createDrawing({ units: "ft" });

  assert.throws(
    // @ts-expect-error: a layer for the leader lines goes with as: "lines".
    () => drawCallouts(d, read, [], { ratio: RATIO, leaderLayer: "E-LEAD" }),
    /leaderLayer/,
  );
  assert.throws(
    // @ts-expect-error: "multileader" or "lines".
    () => drawCallouts(d, read, [], { ratio: RATIO, as: "text" }),
    /as:/,
  );
  assert.deepEqual(drawCallouts(d, read, [], { ratio: RATIO, as: "multileader" }), []);
});

/** A nearly empty file, and the crossings of leaders the render finds in a drawing over it. */
async function sparse() {
  const f = createDrawing({ units: "ft" });

  for (let k = 0; k < 6; k++) f.text([k * 20, 40], `LABEL ${k}`, { height: 1.5 });
  const read = await readDXF(toDXF(f.build()), { geometry: true });

  const crossings = (d: ReturnType<typeof createDrawing>, layers: readonly string[]) =>
    inspectText(d.build(), { scale, over: { read }, leaderLayers: layers }).filter(
      (w) => w.rule === "leader-crosses-leader",
    );

  return { read, crossings };
}

/** A callout whose nearest clear note lies across the leader the first one is given. */
const FIRST: Callout = { id: "first", text: "FIRST NOTE HERE", to: [10, 10], style: "NOTE" };
const ACROSS: Callout = { id: "across", text: "SECOND", to: [7.5, 8], style: "NOTE" };

test("a leaderLayer the builder refuses draws nothing", async () => {
  const { read } = await sparse();
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);

  assert.throws(
    () => drawCallouts(d, read, [FIRST], { ratio: RATIO, as: "lines", leaderLayer: "BAD/NAME" }),
    /BAD\/NAME/,
  );
  assert.deepEqual(d.build().entities, []);
});

test('a second drawCallouts with as: "lines" keeps its leaders off the first one\'s', async () => {
  const { read, crossings } = await sparse();
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);
  const lines = { ratio: RATIO, as: "lines", leaderLayer: "LEAD" } as const;

  let placed: CalloutPlacement[] = [];

  d.layer("ANNO", () => (placed = drawCallouts(d, read, [FIRST], lines)));
  const [first] = placed;
  assert.ok(first?.placed);

  // Read as linework alone, the first leader is crossed.
  const [blind] = placeCallouts(read, [ACROSS], { ratio: RATIO, drawing: d.build() });
  assert.ok(blind?.placed);
  const crossed = createDrawing({ units: "ft" });

  crossed.layer("LEAD", () => {
    crossed.polyline(first.path);
    crossed.polyline(blind.path);
  });

  assert.equal(crossings(crossed, ["LEAD"]).length, 1);

  d.layer("ANNO", () => {
    const [second] = drawCallouts(d, read, [ACROSS], lines);
    assert.ok(second?.placed);
    assert.notDeepEqual(second.path, blind.path);
  });

  assert.deepEqual(crossings(d, ["LEAD"]), []);
});

test("leaderLayers makes the lines a drawing drew there leaders to the search", async () => {
  const { read, crossings } = await sparse();
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);
  d.paragraph("FIRST NOTE HERE", { at: [2.5, 8.4], height: 1.875, align: "right" });

  d.layer("LEAD", () =>
    d.polyline([
      [10, 10],
      [5, 7.5],
      [2.5, 7.5],
    ]),
  );

  const blind = placeCallouts(read, [ACROSS], { ratio: RATIO, drawing: d.build() });

  const held = placeCallouts(read, [ACROSS], {
    ratio: RATIO,
    drawing: d.build(),
    leaderLayers: ["lead"],
  });

  assert.ok(blind[0]?.placed && held[0]?.placed);

  const across = (path: readonly Point[]) => {
    const c = createDrawing({ units: "ft" });
    c.layer("LEAD", () => {
      c.polyline([
        [10, 10],
        [5, 7.5],
        [2.5, 7.5],
      ]);
      c.polyline(path);
    });

    return crossings(c, ["LEAD"]).length;
  };

  assert.equal(across(blind[0].path), 1);
  assert.equal(across(held[0].path), 0);

  // A multileader is held clear of them too, and a later call names them the same way.
  d.layer("ANNO", () => drawCallouts(d, read, [ACROSS], { ratio: RATIO, leaderLayers: ["LEAD"] }));
  assert.deepEqual(crossings(d, ["LEAD"]), []);

  assert.throws(
    // @ts-expect-error: a list of layer names.
    () => placeCallouts(read, [], { ratio: RATIO, leaderLayers: "LEAD" }),
    /leaderLayers/,
  );
});

test("tryLongerReaches tries a callout with no room at the default reach farther out, unless it gave its own", async () => {
  const d0 = createDrawing({ units: "in" });
  d0.leaderStyle({ name: "N", textHeight: 0.1, arrowSize: 0.05, landing: 0.1, gap: 0.05 });

  // A square 10 in across of lines too close for a note between them: a note from its middle
  // lands past its edge, about 5 in away.
  for (let y = -5; y <= 5 + 1e-9; y += 0.15) d0.line([-5, y], [5, y]);
  const read = await readDXF(toDXF(d0.build()), { geometry: true });

  const callouts: Callout[] = [
    { id: "deep", text: "DEEP", to: [0, 0], style: "N" },
    { id: "own", text: "OWN", to: [0.5, 0], style: "N", reachInches: 4 },
    { id: "near", text: "NEAR", to: [8, -8], style: "N" },
  ];

  // By default, none is tried farther out.
  const [plain] = placeCallouts(read, callouts, { ratio: 1 });
  assert.ok(plain !== undefined && !plain.placed && plain.code === "no-room");
  assert.ok(plain.reason.includes("within 3 in"));

  const found = placeCallouts(read, callouts, { ratio: 1, tryLongerReaches: true });
  const [deep, own, near] = found;

  assert.ok(deep?.placed && deep.reachInches !== undefined);
  assert.ok(deep.lengthInches > 4.5 && deep.lengthInches <= deep.reachInches);
  // One given its own reach keeps it.
  assert.ok(own !== undefined && !own.placed && own.code === "no-room");
  assert.ok(own.reason.includes("within 4 in"));
  assert.ok(near?.placed);
  assert.deepEqual(placeCallouts(read, callouts, { ratio: 1, tryLongerReaches: true }), found);

  assert.throws(
    // @ts-expect-error: true or false.
    () => placeCallouts(read, [], { ratio: 1, tryLongerReaches: "yes" }),
    /tryLongerReaches/,
  );
});

/** A text of a file made for a test, at its point, level or turned. */
interface FileText {
  readonly at: Point;
  readonly value: string;
  readonly rotation?: number;
}

/** A file of nothing but the texts given, each 1.5 ft high. */
async function textsFile(texts: readonly FileText[]) {
  const d = createDrawing({ units: "ft" });

  for (const t of texts) d.text(t.at, t.value, { height: 1.5, rotation: t.rotation ?? 0 });

  return readDXF(toDXF(d.build()), { geometry: true });
}

/** A row of texts from x0 to x1 at a baseline, each a run of X. */
function row(x0: number, x1: number, y: number) {
  const texts: FileText[] = [];

  for (let x = x0; x < x1; x += 15) texts.push({ at: [x, y], value: "XXXXXXXX" });

  return texts;
}

test("a label along a path is placed clear, nearest its own path when asked", async () => {
  // Path A along y = 0, path B along y = 8; texts hug A on both sides, nearer above.
  const read = await textsFile([...row(-20, 80, 1.2), ...row(-20, 80, -4.6)]);
  const A: Point[] = [[0, 0], [60, 0]]; // prettier-ignore
  const B: Point[] = [[0, 8], [60, 8]]; // prettier-ignore

  const label = (nearest: boolean) =>
    ({
      kind: "label",
      id: "a",
      text: "60 LF 8 IN PVC",
      textHeight: 1.875,
      along: A,
      within: 10,
      nearest,
    }) as const;

  const other = {
    kind: "label",
    id: "b",
    text: "B",
    textHeight: 1.875,
    along: B,
    within: 10,
  } as const;

  const middle = (p: { readonly note: { readonly box: readonly number[] } }) =>
    (p.note.box[1]! + p.note.box[3]!) / 2;

  const d = createDrawing({ units: "ft" });
  d.layer("PIPE", () => [A, B].forEach((p) => d.polyline(p)));
  const options = { ratio: RATIO, drawing: d.build() };
  const [loose] = placeCallouts(read, [label(false), other], options);
  const [near] = placeCallouts(read, [label(true), other], options);
  assert.ok(loose?.placed && near?.placed);
  assert.equal(loose.kind, "label");
  // Without `nearest` it takes the nearest room, above A and nearer B; with it, below A.
  assert.ok(middle(loose) > 4, JSON.stringify(loose.note));
  assert.ok(middle(near) < 0 && middle(near) > -10, JSON.stringify(near.note));

  // Drawn over the file, the checks warn of nothing.
  d.layer("ANNO", () => drawCallouts(d, read, [label(true), other], { ratio: RATIO }));
  assert.equal(d.build().entities.filter((e) => e.kind === "paragraph").length, 2);
  assert.deepEqual(await overFile(d, read), []);
});

test("a new drawing's callout and label are placed in a text style it defines and only they name", async () => {
  const read = await textsFile([{ at: [0, 0], value: "XX" }]);

  for (const font of ["Arial", "romans.shx"]) {
    const d = createDrawing({ units: "ft" });
    d.textStyle({ name: "OWN", font, widthFactor: 0.9 });
    d.leaderStyle(NOTE);

    let styles: (string | undefined)[] = [];

    d.layer("ANNO", () => {
      styles = drawCallouts(
        d,
        read,
        [
          { id: "c", text: "MH-1", to: [40, 0], style: NOTE.name, textStyle: "OWN" },
          { kind: "label", id: "l", text: "8 IN PVC", textHeight: 1.875, near: [-40, 0], within: 10, textStyle: "OWN" }, // prettier-ignore
        ],
        { ratio: RATIO, as: "lines" },
      ).map((p) => (p.placed ? p.note.style : p.reason));
    });

    assert.deepEqual(styles, ["OWN", "OWN"], font);
  }
});

test("a label sits on its own path only with onPath, and keeps clear of other lines", async () => {
  // A pipe along y = 0 between two rows of texts too near it for a label clear of it.
  const read = await textsFile([...row(-30, 90, 3.1), ...row(-30, 90, -4.6)]);
  const pipe: Point[] = [[0, 0], [60, 0]]; // prettier-ignore
  const d = createDrawing({ units: "ft" });
  d.polyline(pipe);
  // A tick across the pipe, which the label keeps clear of all the same.
  d.line([30, -1], [30, 1]);
  const options = { ratio: RATIO, drawing: d.build() };

  const label = (onPath: boolean) =>
    ({ kind: "label", id: "run", text: "60 LF 8 IN", textHeight: 1.875, along: pipe, within: 4, onPath }) as const; // prettier-ignore

  const [off] = placeCallouts(read, [label(false)], options);
  assert.ok(off && !off.placed && off.code === "no-room", JSON.stringify(off));
  const [on] = placeCallouts(read, [label(true)], options);
  assert.ok(on?.placed, JSON.stringify(on));
  const [left, bottom, right, top] = on.note.box;
  // On the pipe, above or below it: nearer than the gap, 5/128 in, and not crossed by it.
  const apart = bottom > 0 ? bottom : -top;
  assert.ok(apart > 0 && apart < fromPaper(5 / 128, "in", scale), `${bottom} ${top}`);
  // Clear of the tick.
  const gap = fromPaper(1 / 32, "in", scale);
  assert.ok(right < 30 - gap || left > 30 + gap, `${left} ${right}`);
});

test("a callout whose only way out turns twice takes a leader routed with two bends", async () => {
  // A tip in a pocket of texts open below, onto a corridor too low for a note between the blocks
  // either side and a bar below: a leader goes down, along the corridor, and up past a block.
  const block = (x0: number, x1: number) =>
    Array.from({ length: 17 }, (_, k) => row(x0, x1, -3 + 2 * k)).flat();

  const wall = (x: number): FileText => ({
    at: [x, -3],
    value: "X".repeat(24),
    rotation: 90,
  });

  const across = (x0: number, x1: number, y: number) =>
    Array.from({ length: Math.ceil((x1 - x0) / 3) }, (_, k): FileText => ({
      at: [x0 + 3 * k, y],
      value: "XXXX",
    }));

  const read = await textsFile([
    ...block(6, 30),
    ...block(-40, -12),
    wall(5.5),
    wall(-4),
    ...across(-6, 6, 8),
    ...across(-70, 70, -7.9),
  ]);

  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ ...NOTE, textHeight: 2.5 });

  // Its own landing, which it keeps: a leader with none could end level.
  const callout: Callout = {
    id: "pocket",
    text: "SEE DETAIL 3",
    to: [0, 0],
    style: "NOTE",
    landing: 2.5,
  };

  let placed: CalloutPlacement[] = [];
  d.layer("ANNO", () => {
    placed = drawCallouts(d, read, [callout], { ratio: RATIO });
  });

  const [p] = placed;
  assert.ok(p?.placed, JSON.stringify(p));
  const shaft = p.leader.to[0];
  assert.ok(Array.isArray(shaft));
  assert.equal(shaft.length, 3, JSON.stringify(p.path));
  assert.deepEqual(await overFile(d, read), []);
  // The same again.
  assert.deepEqual(
    placeCallouts(read, [callout], { ratio: RATIO, drawing: { ...d.build(), entities: [] } }),
    placed,
  );
});

test("a new drawing's label is measured in the drawing's text style, and one only the file defines is refused", async () => {
  // The file's SAME is half as wide as the drawing's, and a line stands where the narrow box ends.
  const f = createDrawing({ units: "ft" });
  f.textStyle({ name: "SAME", font: "Arial", widthFactor: 0.5 });
  f.textStyle({ name: "FILE", font: "Arial" });
  f.line([12, -20], [12, 20]);
  const read = await readDXF(toDXF(f.build()), { geometry: true });

  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "SAME", font: "Arial", widthFactor: 2 });

  const label = (id: string, textStyle: string) =>
    ({ kind: "label", id, text: "8 IN PVC SEWER", textHeight: 1.875, near: [0, 10], within: 6, textStyle }) as const; // prettier-ignore

  let placed: CalloutPlacement<ReturnType<typeof label>>[] = [];
  d.layer("ANNO", () => (placed = drawCallouts(d, read, [label("same", "SAME"), label("file", "FILE")], { ratio: RATIO }))); // prettier-ignore
  const [same, file] = placed;

  assert.ok(same?.placed, JSON.stringify(same));
  // Its box is the drawing's measure: over 40 ft long, and clear of the file's line.
  const [left, , right] = same.note.box;
  assert.ok(right - left > 40 && right < 12, JSON.stringify(same.note.box));
  assert.deepEqual(inspectText(d.build(), { scale, over: { read } }), []);

  assert.ok(file && !file.placed && file.code === "bad-input", JSON.stringify(file));
  assert.match(file.reason, /"FILE" is not one the drawing defines/);
  toDXF(d.build());
});

test("a new drawing's label keeps clear of the drawing's text on a layer the file turns off, and of its own block of a file's name", async () => {
  // The file has ANNO off, and a small block MH; the drawing shows ANNO, and its MH is a wide text.
  const f = createDrawing({ units: "ft" });
  // Rows of its texts on ANNO cover all within 8 ft of (200, 200).
  f.layer("ANNO", { off: true }, () => {
    for (let y = 185; y <= 215; y += 2.5)
      f.text([180, y], "OFF OFF OFF OFF OFF OFF", { height: 1.5 });
  });
  f.layer("0", { off: true });
  f.block("MH", {}, () => f.line([0, 0], [0.1, 0]));
  f.insert("MH", [300, 300]);
  const read = await readDXF(toDXF(f.build()), { geometry: true });

  const d = createDrawing({ units: "ft" });
  d.layer("ANNO", () => d.text([0, 0], "PLAN TEXT ON ANNO", { height: 1.875 }));
  d.block("MH", {}, () => d.text([0, 0], "WIDE BLOCK TEXT HERE", { height: 1.875 }));
  d.insert("MH", [0, 20]);
  // On layer 0, which the file turns off, and an attribute on ANNO.
  d.text([0, 40], "PLAN TEXT ON ZERO", { height: 1.875 });
  d.block("TAGGED", {}, () => d.layer("ANNO", () => d.attribute("TAG", [0, 0], { value: "WIDE ATTRIBUTE TEXT", height: 1.875 }))); // prettier-ignore
  d.insert("TAGGED", [0, 60]);

  const label = (id: string, near: Point) =>
    ({ kind: "label", id, text: "8 IN PVC", textHeight: 1.875, near, within: 8 }) as const; // prettier-ignore

  let placed: CalloutPlacement<ReturnType<typeof label>>[] = [];
  d.layer("LABELS", () => (placed = drawCallouts(d, read, [label("on-anno", [5, 1]), label("on-block", [5, 21]), label("on-zero", [5, 41]), label("on-tag", [5, 61])], { ratio: RATIO }))); // prettier-ignore

  assert.ok(
    placed.every((p) => p.placed),
    JSON.stringify(placed),
  );
  assert.deepEqual(
    inspectText(d.build(), { scale, over: { read } }).filter((w) => CLEARANCE.has(w.rule)),
    [],
  );

  // The file's text on its ANNO, which it turns off, is no obstacle where the drawing shows ANNO.
  const over = createDrawing({ units: "ft" });
  over.layer("ANNO", () => undefined);
  let onOff: CalloutPlacement<ReturnType<typeof label>>[] = [];
  over.layer("LABELS", () => (onOff = drawCallouts(over, read, [label("on-off", [200, 200])], { ratio: RATIO }))); // prettier-ignore
  const [hidden] = onOff;

  assert.ok(hidden?.placed, JSON.stringify(hidden));
  assert.ok(
    Math.hypot(hidden.note.at[0] - 200, hidden.note.at[1] - 200) < 8,
    JSON.stringify(hidden),
  );
});

test("a label keeps clear of a table's block even when the file has a block of its name", async () => {
  const f = createDrawing({ units: "ft" });
  f.block("MH", {}, () => f.line([0, 0], [0.1, 0]));
  f.insert("MH", [300, 300]);
  const read = await readDXF(toDXF(f.build()), { geometry: true });
  const cell = { block: "MH", blockScale: 1 };

  const label = {
    kind: "label",
    id: "pipe",
    text: "8 IN PVC",
    textHeight: 1.875,
    near: [30, 8],
    within: 0,
  } as const;

  for (const cells of [
    { title: cell, rows: [] },
    { header: [cell], rows: [] },
    { rows: [[cell]] },
  ]) {
    const d = createDrawing({ units: "ft" });
    d.block("MH", {}, () => d.text([0, 0], "WIDE BLOCK TEXT HERE", { height: 1.875 }));
    d.tableStyle({ name: "SCHED", textHeight: 1.875 });
    d.table({ style: "SCHED", at: [0, 10], columns: [60], ...cells });

    const [result] = drawCallouts(d, read, [label], { ratio: RATIO });
    assert.ok(result && !result.placed && result.code === "no-room", JSON.stringify(result));
    toDXF(d.build());
  }
});

test('as: "lines" gives no two callouts one tip, which the checks would read as one leader', async () => {
  const read = await textsFile([{ at: [80, 80], value: "X" }]);

  for (const within of [0, 2]) {
    const d = createDrawing({ units: "ft" });
    d.leaderStyle(NOTE);
    let placed: CalloutPlacement[] = [];

    d.layer("ANNO", () => {
      placed = drawCallouts(
        d,
        read,
        [
          { id: "a", text: "MH-1 RIM 12.40", to: [10, 10], style: NOTE.name, within },
          { id: "b", text: "INV 8.10", to: [10, 10], style: NOTE.name, within },
        ],
        { ratio: RATIO, as: "lines", leaderLayer: "LEAD" },
      );
    });

    const [a, b] = placed;
    assert.ok(a?.placed, JSON.stringify(a));

    if (within === 0) {
      assert.ok(b && !b.placed && b.code === "no-room", JSON.stringify(b));
      assert.match(b.reason, /another leader drawn as lines ends/);
      continue;
    }

    assert.ok(b?.placed, JSON.stringify(b));
    assert.notDeepEqual(a.path[0], b.path[0]);

    const rules = inspectText(d.build(), { scale, over: { read }, leaderLayers: ["LEAD"] });
    assert.deepEqual(rules, []);
  }
});

test("a label along a path shorter than its spacing is tried at its middle", async () => {
  const read = await textsFile([{ at: [80, 80], value: "X" }]);
  const along: Point[] = [[0, 0], [0.1, 0]]; // prettier-ignore

  const [label] = placeCallouts(
    read,
    [{ kind: "label", id: "l", text: "MH", textHeight: 1.875, along, within: 3 }],
    { ratio: RATIO },
  );

  assert.ok(label?.placed, JSON.stringify(label));
});

test("a label drawn in a block is refused as a paragraph", async () => {
  const read = await textsFile([{ at: [80, 80], value: "X" }]);
  const d = createDrawing({ units: "ft" });

  assert.throws(
    () =>
      d.block("B", {}, () =>
        drawCallouts(
          d,
          read,
          [{ kind: "label", id: "l", text: "MH", textHeight: 1.875, near: [0, 0], within: 3 }],
          { ratio: RATIO },
        ),
      ),
    (e: Error) =>
      e instanceof DrawingError &&
      e.diagnostics[0]?.rule === "paragraph" &&
      /placed in model space/.test(e.message),
  );
});

test("a new drawing's block text is measured in its own styles, Standard among them, not the file's of the name", async () => {
  // The file's SAME, and its Standard, are far narrower than the drawing's.
  const f = createDrawing({ units: "ft" });
  f.textStyle({ name: "SAME", font: "Arial", widthFactor: 0.5 });
  f.line([0, -30], [0.1, -30]);

  const narrow = toDXF(f.build()).replace(
    "2\r\nStandard\r\n70\r\n0\r\n40\r\n0\r\n41\r\n1\r\n",
    "2\r\nStandard\r\n70\r\n0\r\n40\r\n0\r\n41\r\n0.3\r\n",
  );

  assert.ok(narrow.includes("41\r\n0.3\r\n"));

  const read = await readDXF(narrow, { geometry: true });

  for (const style of ["SAME", undefined]) {
    const d = createDrawing({ units: "ft" });
    d.textStyle({ name: "SAME", font: "Arial", widthFactor: 2 });
    d.block("B", {}, () => {
      d.text([0, 0], "WWWWWWWW", { height: 1.875, ...(style !== undefined && { style }) });
    });
    d.insert("B", [0, 0]);

    const given = { kind: "label", id: "l", text: "8 IN PVC", textHeight: 1.875, near: [16, 0.9], within: 4 } as const; // prettier-ignore
    let placed: CalloutPlacement<typeof given>[] = [];
    d.layer("ANNO", () => (placed = drawCallouts(d, read, [given], { ratio: RATIO })));

    const [label] = placed;
    assert.ok(label?.placed, JSON.stringify(label));
    // The label, in Standard, is measured as the drawing's txt.shx at its full width.
    const [left, , right] = label.note.box;
    assert.ok(right - left > 12, JSON.stringify(label.note.box));
    assert.deepEqual(inspectText(d.build(), { scale, over: { read } }), [], String(style));
  }
});

test('a second drawCallouts with as: "lines" gives no tip a point where the first one\'s leader ends', async () => {
  const read = await textsFile([{ at: [80, 80], value: "X" }]);

  for (const within of [0, 2]) {
    const d = createDrawing({ units: "ft" });
    d.leaderStyle(NOTE);
    const lines = { ratio: RATIO, as: "lines", leaderLayer: "LEAD" } as const;
    const to: Point = [10, 10];
    const callout = (id: string, text: string) => ({ id, text, to, style: NOTE.name, within });

    d.layer("ANNO", () => {
      const [a] = drawCallouts(d, read, [callout("a", "MH-1 RIM 12.40")], lines);
      assert.ok(a?.placed, JSON.stringify(a));
      const [b] = drawCallouts(d, read, [callout("b", "INV 8.10")], lines);

      if (within === 0) {
        assert.ok(b && !b.placed && b.code === "no-room", JSON.stringify(b));
        assert.match(b.reason, /another leader drawn as lines ends/);
      } else {
        assert.ok(b?.placed, JSON.stringify(b));
        assert.notDeepEqual(a.path[0], b.path[0]);
      }
    });

    assert.deepEqual(inspectText(d.build(), { scale, over: { read }, leaderLayers: ["LEAD"] }), []);
  }
});

test('as: "lines" gives no fixed tip the bend where two lines of a drawn leader meet', async () => {
  const read = await textsFile([{ at: [80, 80], value: "X" }]);
  const d = createDrawing({ units: "ft" });
  d.leaderStyle(NOTE);
  const bend: Point = [10, 10];

  // A third end at the bend would part the drawn leader in two.
  d.layer("LEAD", () => {
    d.line([0, 0], bend);
    d.line(bend, [20, 10]);
  });

  d.layer("ANNO", () => {
    const [c] = drawCallouts(d, read, [{ id: "c", text: "MH-1", to: bend, style: NOTE.name }], {
      ratio: RATIO,
      as: "lines",
      leaderLayer: "LEAD",
    });

    assert.ok(c && !c.placed && c.code === "no-room", JSON.stringify(c));
    assert.match(c.reason, /another leader drawn as lines ends/);
  });
});

test('as: "lines" holds no note to its own leader, so a style with no gap places on an empty sheet', async () => {
  const read = await textsFile([{ at: [200, 200], value: "X" }]);
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ ...NOTE, gap: 0 });

  for (const leaderLayer of [undefined, "LEAD"]) {
    d.layer("ANNO", () => {
      const [c] = drawCallouts(
        d,
        read,
        [
          {
            id: `c-${leaderLayer}`,
            text: "MH-1",
            to: [10, leaderLayer ? 40 : 10],
            style: NOTE.name,
          },
        ],
        { ratio: RATIO, as: "lines", ...(leaderLayer !== undefined && { leaderLayer }) },
      );

      assert.ok(c?.placed, JSON.stringify(c));
    });
  }
});

test("a style the builder makes on first use is measured as the drawing's, not the file's of the name", async () => {
  // The file holds the standard's note styles under their names, three times the height.
  const f = createDrawing({ units: "ft" });
  f.textStyle({ name: "NOTE", font: "Arial", widthFactor: 3 });
  f.leaderStyle({ name: "NOTES-1in-10ft", textStyle: "NOTE", textHeight: 2.8125, arrowSize: 1.25, landing: 1.25, gap: 0.625 }); // prettier-ignore
  f.line([200, 200], [201, 200]);
  const read = await readDXF(toDXF(f.build()), { geometry: true });

  for (const as of ["multileader", "lines"] as const) {
    const s = createDrawing({ standard: BUILT_IN_STANDARD, units: "ft" });
    const plan = s.view("plan", { scale: "1in-10ft" });

    s.layer("C-ANNO-TEXT", () => {
      const [p] = drawCallouts(
        s,
        read,
        [{ id: "a", text: "MH-1 RIM 12.40", to: [0, 0], style: "notes", view: plan }],
        { ratio: 120, as },
      );

      assert.ok(p?.placed, JSON.stringify(p));
      assert.equal(p.note.height, 0.9375, as);
      const [left, , right] = p.note.box;
      // Arial at its own width: no wider than 14 capitals of 0.9375 ft.
      assert.ok(right - left < 14 * 0.9375, `${as} ${JSON.stringify(p.note.box)}`);
    });
  }
});

test('as: "lines" lets a fixed tip land at the end of a closed, bulged or hidden line on leaderLayers', async () => {
  const read = await textsFile([{ at: [200, 200], value: "X" }]);
  const to: Point = [10, 10];
  const square: Point[] = [to, [20, 10], [20, 0], [10, 0]];

  const draws = {
    closed: (d) => d.layer("LEAD", () => d.polyline(square, true)),
    bulged: (d) => d.layer("LEAD", () => d.polyline([to, [20, 0]], false, { bulges: [0.5] })),
    hidden: (d) => d.layer("HIDDEN", { off: true }, () => d.line(to, [20, 0])),
  } satisfies Record<string, (d: ReturnType<typeof createDrawing>) => void>;

  for (const [name, draw] of Object.entries(draws)) {
    const d = createDrawing({ units: "ft" });
    d.leaderStyle(NOTE);
    draw(d);

    d.layer("ANNO", () => {
      const [c] = drawCallouts(d, read, [{ id: name, text: "MH-1", to, style: NOTE.name }], {
        ratio: RATIO,
        as: "lines",
        leaderLayer: "LEAD",
        leaderLayers: ["HIDDEN"],
      });

      assert.ok(c?.placed, `${name} ${JSON.stringify(c)}`);
    });
  }
});

test("a new drawing's text style that AUDIT takes for the previews' own name leaves a label placed", async () => {
  const read = await textsFile([{ at: [200, 200], value: "X" }]);
  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "TSDRAFT\u00ad-STYLE", font: "Arial" });
  const label = { kind: "label", text: "8 IN PVC", textHeight: 1.875, within: 4 } as const;

  // One in Standard, which the previews rename, and one in the drawing's style.
  const placed = drawCallouts(
    d,
    read,
    [
      { ...label, id: "a", near: [10, 10] },
      { ...label, id: "b", near: [60, 10], textStyle: "TSDRAFT\u00ad-STYLE" },
    ],
    { ratio: RATIO },
  );

  for (const p of placed) assert.ok(p.placed, JSON.stringify(p));
});

test("the previews' own name for a style passes over a style of shapes the file holds under it", async () => {
  // A file whose style of shapes, which an edit's tables leave out, takes the previews' name.
  const f = createDrawing({ units: "ft" });
  f.textStyle({ name: "TSDRAFT-STYLE", font: "Arial", widthFactor: 0.25 });
  f.text([200, 200], "X", { height: 1.5 });
  const plain = await readDXF(toDXF(f.build()), { geometry: true });

  const read: DrawingRead = {
    ...plain,
    textStyles: plain.textStyles.map((s) =>
      s.name === "TSDRAFT-STYLE" ? { ...s, glyphFile: true } : s,
    ),
  };

  const width = (over: DrawingRead) => {
    const d = createDrawing({ units: "ft" });
    const label = { kind: "label", text: "8 IN PVC", textHeight: 1.875, within: 4 } as const;
    const [p] = drawCallouts(d, over, [{ ...label, id: "a", near: [10, 10] }], { ratio: RATIO });

    assert.ok(p?.placed, JSON.stringify(p));

    return p.note.box[2] - p.note.box[0];
  };

  const alone = width(await textsFile([{ at: [200, 200], value: "X" }]));

  assert.ok(Math.abs(width(read) - alone) < 1e-6, `${width(read)} ${alone}`);
});

test("a note's own path is skipped before the checks pick the linework it lies over, so a later line is still found", async () => {
  const d = createDrawing({ units: "ft" });
  d.layer("M", () => {
    d.paragraph("MH-1 RIM 12.40", { at: [0, 0], height: 1.875 });
    d.polyline([[-10, -10], [2, -0.5]]); // prettier-ignore
    d.line([5, -5], [5, 5]);
  });

  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const [note, path, line] = (read.model.entities ?? []).map((e) => e.handle!);
  const handles = new Set([note!, path!, line!]);

  const warnings = inspectReadTextWith(
    read,
    { handles, drawn: handles, scale },
    { leaderLayers: ["M"], lineLeader: new Set([path!]) },
    new Map([[note!, path!]]),
  ).filter((w) => w.rule === "text-over-linework");

  assert.deepEqual(
    warnings.map((w) => w.otherHandle),
    [line],
  );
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

/**
 * A file of one far line, in feet, and a callout at each of `n` by `n` points `spacing` ft apart,
 * every other row shifted a third, with nothing drawn at them.
 */
async function bareGrid(n: number, spacing: number) {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "FIRM", textHeight: 1.875, arrowSize: 2, landing: 2.5, gap: 1.25 });
  d.line([-100, -100], [-99, -100]);
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  const callouts = Array.from({ length: n * n }, (_, k): Callout => {
    const [i, j] = [Math.floor(k / n), k % n];

    return {
      id: `v${k}`,
      text: `GV ${k + 1}`,
      to: [i * spacing + (j % 2) * (spacing / 3), j * spacing],
      style: "FIRM",
    };
  });

  return { read, callouts };
}

test("a note keeps clear of a tip a callout placed after it must take, so a close cluster is all placed", async () => {
  // Points 4 ft apart, 1/5 in on paper.
  const { read, callouts } = await bareGrid(4, 4);
  const found = placeCallouts(read, callouts, { ratio: RATIO });

  assert.deepEqual(
    found.flatMap((p) => (p.placed ? [] : [`${p.id} ${p.code}`])),
    [],
  );
});

test("a cluster that reaches the limit of work places about as many as the rounds that hold no tip", async () => {
  // Points 8 ft and 3 ft apart, 2/5 in and 3/20 in on paper, where the search reaches its limit
  // of work: about 94 and 38 are placed without holding notes clear of the tips still to come.
  for (const [n, spacing, floor] of [
    [10, 8, 90],
    [8, 3, 36],
  ] as const) {
    const { read, callouts } = await bareGrid(n, spacing);
    const found = placeCallouts(read, callouts, { ratio: RATIO });

    assert.ok(found.some((p) => !p.placed && p.code === "work-limit"));
    assert.ok(found.filter((p) => p.placed).length >= floor, `${n} x ${n} at ${spacing} ft`);
  }
});
