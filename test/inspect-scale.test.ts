// `inspectText` under a plot scale: text keeps 1/32 in on paper clear of other text, leaders,
// linework and symbols, and two leaders cross by more than 1/64 in on paper.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, inspectText, measureText, type Drawing, type Point } from "../src/index.ts";
import {
  inspectTextConcerning,
  inspectWithin,
  type TextConcerns,
  type TextWarning,
} from "../src/inspect.ts";

/** 1" = 20' in a drawing in feet: 1/32 in on paper is 0.625 ft, 1/64 in 0.3125 ft. */
const SCALE = { ratio: 240, units: "ft" } as const;

const H = 1.875;

const rules = (warnings: readonly TextWarning[]) =>
  warnings.map((w) => [w.rule, w.entity, w.other?.entity]);

/** Where a text of height `H` at `x` starts and ends its box, along its baseline. */
const ends = (value: string, x = 0): [number, number] => {
  const [start, end] = measureText({ value, height: H, at: [x, 0] }).corners;

  return [start[0], end[0]];
};

test("under a plot scale, two texts closer than 1/32 in on paper warn, and say how close", () => {
  const near = (apart: number) => {
    const d = createDrawing({ units: "ft" });
    d.text([0, 0], "PLAN", { height: H });
    const start = ends("NOTE")[0];
    d.text([ends("PLAN")[1] + apart - start, 0], "NOTE", { height: H });

    return d.build();
  };

  const [warning, ...rest] = inspectText(near(0.3), { scale: SCALE });

  assert.deepEqual(rest, []);
  assert.deepEqual(rules([warning!]), [["text-overlaps-text", 1, 0]]);
  assert.equal(
    warning!.message,
    'Text "NOTE" comes within 0.015 in on paper of text "PLAN", closer than 1/32 in. Move one of them or make it shorter',
  );
  // Without a scale only an overlap warns, and with one a text 0.7 ft off is clear.
  assert.deepEqual(inspectText(near(0.3)), []);
  assert.deepEqual(inspectText(near(0.7), { scale: SCALE }), []);
});

test("under a plot scale a leader keeps clear of every text but its own note, its tip too", () => {
  const sheet = (leader: (d: ReturnType<typeof createDrawing>) => void) => {
    const d = createDrawing({ units: "ft" });
    d.leaderStyle({ name: "NOTES", textHeight: H, arrowSize: 1, landing: 2.5, gap: 1.25 });
    d.text([0, 0], "GENERAL NOTES", { height: H });
    leader(d);

    return d.build();
  };

  // A tip that points into the text from below, which no warning holds against it without a scale.
  const pointing = sheet((d) =>
    d.leader("SEE DETAIL", { style: "NOTES", at: [10, -12], to: [3, 0.5] }),
  );

  // A shaft that runs level 0.3 ft over the text's top, its note far off to the right.
  const passing = sheet((d) =>
    d.leader("BY OTHERS", { style: "NOTES", at: [60, H + 0.3], to: [-10, H + 0.3] }),
  );

  assert.deepEqual(rules(inspectText(pointing)), []);
  assert.deepEqual(rules(inspectText(passing)), []);

  const [through] = inspectText(pointing, { scale: SCALE });
  const [within] = inspectText(passing, { scale: SCALE });

  assert.deepEqual(rules([through!, within!]), [
    ["text-crossed-by-leader", 0, 1],
    ["text-crossed-by-leader", 0, 1],
  ]);
  assert.match(through!.message, /^A leader passes through text "GENERAL NOTES"\. /);
  assert.match(within!.message, /^A leader passes within 0\.015 in on paper of text /);
});

test("under a plot scale two leaders cross 1/64 in on paper from all four ends, or run together that far", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "BARE", textHeight: 1, arrowSize: 0, landing: 0, gap: 0 });
  const built = d.build();

  const crossing = (...entities: Drawing["entities"]) =>
    rules(inspectText({ ...built, entities }, { scale: SCALE }));

  const leader = (tip: [number, number], at: [number, number]) =>
    ({ kind: "leader", layer: "0", style: "BARE", at, shafts: [[tip]] }) as const;

  // Across the first 0.5 ft from its tip, and 0.2 ft from it.
  assert.deepEqual(crossing(leader([0, 0], [10, 0]), leader([0.5, -5], [0.5, 5])), [
    ["leader-crosses-leader", 1, 0],
  ]);
  assert.deepEqual(crossing(leader([0, 0], [10, 0]), leader([0.2, -5], [0.2, 5])), []);
  // Along one line for 0.4 ft, and for 0.2 ft.
  assert.deepEqual(crossing(leader([0, 0], [10, 0]), leader([9.6, 0], [20, 0])), [
    ["leader-crosses-leader", 1, 0],
  ]);
  assert.deepEqual(crossing(leader([0, 0], [10, 0]), leader([9.8, 0], [20, 0])), []);
});

/** The `text-over-linework` warnings under the scale for the texts of the entities given. */
const overLinework = (drawing: Drawing, ...entities: number[]): TextWarning[] =>
  inspectWithin(drawing, { scale: SCALE }, Infinity, (_, at) => entities.includes(at.entity), {
    linework: {},
  });

test("under a plot scale linework within 1/32 in on paper of a text warns, and an insert is its symbol", () => {
  const d = createDrawing({ units: "ft" });
  // A small symbol, a diagonal in a 2 ft box, and a large one, a diagonal in a 12 ft box.
  d.block("SMALL", {}, () => d.line([-1, -1], [1, 1]));
  d.block("LARGE", {}, () => d.line([-6, -6], [6, 6]));
  d.line([-10, H + 0.3], [40, H + 0.3]);
  d.text([0, 0], "ADDED", { height: H });
  d.insert("SMALL", [0, 100]);
  d.insert("LARGE", [0, 200]);
  // Each text's right end 0.3 ft left of its symbol's box, far from its diagonal.
  const [start, end] = ends("TAG");
  d.text([-1 - 0.3 - end + start - start, 100], "TAG", { height: H });
  d.text([-6 - 0.3 - end + start - start, 200], "TAG", { height: H });
  const built = d.build();

  assert.deepEqual(
    overLinework(built, 1, 4, 5).map((w) => [w.rule, w.entity, w.other?.entity]),
    [
      ["text-over-linework", 1, 0],
      ["text-over-linework", 4, 2],
    ],
  );

  const [line, symbol] = overLinework(built, 1, 4);

  assert.match(line!.message, /comes within 0\.015 in on paper of linework, closer than 1\/32 in/);
  assert.match(
    symbol!.message,
    /comes within 0\.015 in on paper of a symbol, closer than 1\/32 in/,
  );
  // Without a scale only linework that passes into a text warns.
  assert.deepEqual(
    inspectWithin(built, {}, Infinity, (_, at) => [1, 4, 5].includes(at.entity), { linework: {} }),
    [],
  );
});

test("under a plot scale a mask hides nothing, and a paragraph is one box around its lines", () => {
  const d = createDrawing({ units: "ft" });
  // A line through the masked note, and one in the room right of a paragraph's short second line.
  d.line([-10, -1], [40, -1]);
  d.paragraph("MASKED", { at: [0, 0], height: H, mask: true });
  d.line([8, -103.5], [8, -104.5]);
  d.paragraph("A LONGER FIRST LINE\\PX", { at: [0, -100], height: H });
  const built = d.build();

  assert.deepEqual(
    inspectWithin(built, {}, Infinity, (_, at) => [1, 3].includes(at.entity), { linework: {} }),
    [],
  );
  assert.deepEqual(rules(overLinework(built, 1, 3)), [
    ["text-over-linework", 1, 0],
    ["text-over-linework", 3, 2],
  ]);
});

test("a layout's text keeps today's rules under a plot scale", () => {
  const d = createDrawing({ units: "ft" });
  d.layout("A-1", { paper: "ARCH D" }, () => {
    d.text([2, 2], "FIRST", { height: 0.125 });
    d.text([2, 2.13], "SECOND", { height: 0.125 });
  });

  assert.deepEqual(inspectText(d.build(), { scale: SCALE }), []);
});

test("under a plot scale an old leader's note is the text it names, or else the one nearest its end", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "OLD", textHeight: H, arrowSize: 1, landing: 0, gap: 0 });
  // A spot elevation the leader ends on, and the note the leader names, above it.
  d.text([20, -1], "9.30", { height: H });
  d.paragraph("NOTE", { at: [20, 3], height: H, valign: "bottom" });
  const built = d.build();

  const drawing: Drawing = {
    ...built,
    entities: [
      ...built.entities,
      { kind: "leader", layer: "0", style: "OLD", at: [20.5, 0], shafts: [[[0, 0]]] },
    ],
  };

  const everything = () => true;

  // By its end, its note is the spot elevation; named, the note is, and the spot is too close.
  assert.deepEqual(rules(inspectTextConcerning(drawing, { scale: SCALE }, everything)), []);
  assert.deepEqual(
    rules(
      inspectTextConcerning(drawing, { scale: SCALE }, everything, {
        noteOf: () => ({ entity: 1 }),
      }),
    ),
    [["text-crossed-by-leader", 0, 2]],
  );
});

test("under a plot scale a spline or an ellipse is linework a text keeps clear of", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "ADDED", { height: H });
  d.text([0, 100], "ADDED", { height: H });
  // A spline through the first text, and an ellipse whose top passes 0.3 ft under the second.
  d.spline(
    [
      [-5, -3],
      [3, 1],
      [12, 4],
    ],
    {},
  );
  d.ellipse([3, 99.7 - 10], [20, 0], 0.5);
  const built = d.build();

  assert.deepEqual(rules(overLinework(built, 0, 1)), [
    ["text-over-linework", 0, 2],
    ["text-over-linework", 1, 3],
  ]);
  // Without a scale neither is linework.
  assert.deepEqual(
    inspectWithin(built, {}, Infinity, (_, at) => [0, 1].includes(at.entity), { linework: {} }),
    [],
  );
});

test("under a plot scale two shafts on parallel lines a hair apart do not cross", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "BARE", textHeight: 1, arrowSize: 0, landing: 0, gap: 0 });
  const built = d.build();

  const leader = (tip: [number, number], at: [number, number]) =>
    ({ kind: "leader", layer: "0", style: "BARE", at, shafts: [[tip]] }) as const;

  const crossing = (shift: number) =>
    rules(
      inspectText(
        {
          ...built,
          entities: [
            leader([20000, 20000], [20010, 20010]),
            leader([20000 + shift, 20000], [20010 + shift, 20010]),
          ],
        },
        { scale: SCALE },
      ),
    );

  // 0.00002 ft over, 0.000014 ft apart: no more on one line than a sheet reads two as.
  assert.deepEqual(crossing(0.00002), []);
  assert.deepEqual(crossing(0), [["leader-crosses-leader", 1, 0]]);
});

test("under a plot scale an old leader's note found by its end is a text that concerns the caller and no other leader has", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "OLD", textHeight: H, arrowSize: 1, landing: 0, gap: 0 });
  // The firm's spot elevation, its top right corner beside the leader's end, and the edit's note
  // starting 0.9 ft right of it.
  d.text([20.6, -0.5], "9.30", { height: H, align: "right", valign: "top" });
  d.paragraph("NOTE", { at: [21.5, 0], height: H, valign: "middle" });
  const built = d.build();

  const ending = (x: number, ...more: Drawing["entities"]): Drawing => ({
    ...built,
    entities: [
      ...built.entities,
      { kind: "leader", layer: "0", style: "OLD", at: [x, 0], shafts: [[[0, 0]]] },
      ...more,
    ],
  });

  // Ending 0.58 ft from the spot and 0.6 ft from the note: of the edit's texts the note is its
  // note, so the firm's spot, which is nearer, is too close to it.
  const edit: TextConcerns = (_, at) => at.entity !== 0;

  assert.deepEqual(rules(inspectTextConcerning(ending(20.9), { scale: SCALE }, edit)), [
    ["text-crossed-by-leader", 0, 2],
  ]);

  // Ending 0.5 ft from the note and 0.64 ft from the spot: the note is its note, unless a leader
  // before it names it, which leaves this one the spot, and the note too close.
  const naming = {
    kind: "leader",
    layer: "0",
    style: "OLD",
    at: [40, 0],
    shafts: [[[60, 0]]],
  } as const;

  const after = {
    kind: "leader",
    layer: "0",
    style: "OLD",
    at: [21, 0],
    shafts: [[[0, 0]]],
  } as const;

  const everything = () => true;

  // Its shaft runs 0.5 ft over the spot, so the spot warns unless it is the leader's note.
  assert.deepEqual(rules(inspectTextConcerning(ending(21), { scale: SCALE }, everything)), [
    ["text-crossed-by-leader", 0, 2],
  ]);
  assert.deepEqual(
    rules(
      inspectTextConcerning(
        { ...built, entities: [...built.entities, naming, after] },
        { scale: SCALE },
        everything,
        { noteOf: (_, leader) => (leader.entity === 2 ? { entity: 1 } : undefined) },
      ),
    ),
    [["text-crossed-by-leader", 1, 3]],
  );
});

test("a polyline's bulges are read by its sides alone, however long a list it shares", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "ADDED", { height: H });
  const built = d.build();
  let reads = 0;

  // A long list of bulges, each counting its reads.
  const bulges: number[] = [];

  for (let i = 0; i < 50_000; i++) {
    Object.defineProperty(bulges, i, {
      get: () => {
        reads++;

        return 0;
      },
      enumerable: true,
    });
  }

  const lines: Drawing["entities"] = Array.from({ length: 9 }, (_, i) => ({
    kind: "polyline" as const,
    layer: "0",
    points: [
      [0, i + 10],
      [10, i + 10],
    ],
    closed: false,
    bulges,
  }));

  const drawing: Drawing = { ...built, entities: [...built.entities, ...lines] };

  assert.deepEqual(
    inspectWithin(drawing, { scale: SCALE }, 200, (_, at) => at.entity === 0, { linework: {} }),
    [],
  );
  assert.ok(reads <= 9, `${reads} reads`);
});

test("a plot scale outside 0.01 to 1,000,000, or in other units than the drawing's, is refused", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "ADDED", { height: H });
  const built = d.build();

  assert.throws(() => inspectText(built, { scale: { ratio: 0.0001, units: "ft" } }), RangeError);
  assert.throws(
    () => inspectText(built, { scale: { ratio: 240, units: "in" } }),
    /not the drawing's units/,
  );
  assert.deepEqual(inspectText(built, { scale: { ratio: 0.01, units: "ft" } }), []);
});

test("under a plot scale how near a leader comes is read from the pieces paid for, within the limit", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "BARE", textHeight: 1, arrowSize: 0, landing: 0, gap: 0 });

  // 512 texts around a 1 ft square that one leader zigzags across in 1,000 pieces.
  for (let i = 0; i < 512; i++)
    d.text([(i % 32) * 0.03, Math.floor(i / 32) * 0.06], "X", { height: 0.05 });
  const built = d.build();

  const zigzag: Point[] = Array.from({ length: 1000 }, (_, i) => [i % 2 === 0 ? 0 : 1, i / 1000]);

  const drawing: Drawing = {
    ...built,
    entities: [
      ...built.entities,
      { kind: "leader", layer: "0", style: "BARE", at: [1, 1], shafts: [zigzag] },
    ],
  };

  assert.ok(
    inspectWithin(drawing, { scale: SCALE }, 100_000)
      .map((w) => w.rule)
      .includes("text-check-capped"),
  );
});

test("under a plot scale an ellipse an insert enlarges is held as closely as one drawn as large", () => {
  const d = createDrawing({ units: "ft" });
  d.block("OVAL", {}, () => d.ellipse([0, 0], [1, 0], 0.5));
  d.insert("OVAL", [0, 0], { scale: [100, 100] });
  // A note 0.45 ft over the top of the 200 ft oval.
  d.text([0, 50.45], "NOTE", { height: H, align: "center" });

  assert.deepEqual(rules(overLinework(d.build(), 1)), [["text-over-linework", 1, 0]]);
});

test("under a plot scale two shafts on one line a ten-millionth of a foot apart run together", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "BARE", textHeight: 1, arrowSize: 0, landing: 0, gap: 0 });
  const built = d.build();

  const drawing: Drawing = {
    ...built,
    entities: [
      { kind: "leader", layer: "0", style: "BARE", at: [10, 0], shafts: [[[0, 0]]] },
      { kind: "leader", layer: "0", style: "BARE", at: [10, 4e-7], shafts: [[[0, 4e-7]]] },
    ],
  };

  assert.deepEqual(rules(inspectText(drawing, { scale: SCALE })), [
    ["leader-crosses-leader", 1, 0],
  ]);
});

test("under a plot scale an old leader's note found by its end is the leader's, though a later one names it", () => {
  const d = createDrawing({ units: "ft" });
  d.leaderStyle({ name: "OLD", textHeight: H, arrowSize: 1, landing: 0, gap: 0 });
  d.paragraph("NOTE", { at: [20.1, 0], height: H, valign: "middle" });
  const built = d.build();

  const drawing: Drawing = {
    ...built,
    entities: [
      ...built.entities,
      // A leader that names no note, ending 0.1 ft from the note, and a later one that names it.
      { kind: "leader", layer: "0", style: "OLD", at: [20, 0], shafts: [[[0, 0]]] },
      { kind: "leader", layer: "0", style: "OLD", at: [60, 0], shafts: [[[40, 0]]] },
    ],
  };

  assert.deepEqual(
    rules(
      inspectTextConcerning(drawing, { scale: SCALE }, () => true, {
        noteOf: (_, leader) => (leader.entity === 2 ? { entity: 0 } : undefined),
      }),
    ),
    [],
  );
});
