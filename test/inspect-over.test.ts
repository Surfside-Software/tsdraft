// `inspectText` over a file the drawing is drawn over and does not include, such as a survey under
// a new plan, and the lines of a leader layer read as leaders.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, inspectText, measureText, readDXF, toDXF } from "../src/index.ts";

/** 1" = 40' in a drawing in feet: 1/32 in on paper is 1.25 ft. */
const SCALE = { ratio: 480, units: "ft" } as const;

const H = 3.75;

/** Where a text of height `H` at `x` ends its box, along its baseline. */
const end = (value: string, x = 0): number =>
  measureText({ value, height: H, at: [x, 0] }).corners[1]![0];

/** A survey: a spot elevation, a contour through where the plan's note goes, and a fence line. */
async function survey() {
  const d = createDrawing({ units: "ft" });
  d.layer("V-TOPO", {}, () => d.text([0, 0], "15.43", { height: H }));
  d.layer("TOPO-1FT", {}, () => d.line([0, 20], [200, 20]));
  d.layer("V-FENC", {}, () => d.line([0, 60], [200, 60]));

  return readDXF(toDXF(d.build()), { geometry: true });
}

/** The plan: one note at `x` on the line y = 0, beside the survey's spot elevation. */
function plan(x: number, y = 0) {
  const d = createDrawing({ units: "ft" });
  d.text([x, y], "MH-1", { height: H });

  return d.build();
}

test("a note within 1/32 in on paper of the file drawn over warns, and one clear of it does not", async () => {
  const over = { read: await survey() };
  const near = end("15.43") + 1;

  const [warning, ...rest] = inspectText(plan(near), { scale: SCALE, over });

  assert.deepEqual(rest, []);
  assert.equal(warning?.rule, "text-overlaps-text");
  assert.equal(warning?.entity, 0);
  assert.equal(warning?.other, undefined);
  assert.equal(warning?.overHandle, over.read.model.entities?.[0]?.handle);
  assert.match(warning!.message, /"MH-1" comes within 0\.025 in on paper of text "15\.43"/);

  assert.deepEqual(inspectText(plan(near + 1), { scale: SCALE, over }), []);
  // Without the file, the drawing alone has nothing to warn of.
  assert.deepEqual(inspectText(plan(near), { scale: SCALE }), []);
});

test("the file's linework warns under a plot scale, and a layer skipped is left out whole", async () => {
  const read = await survey();
  const fence = read.model.entities?.[2]?.handle;
  // On the contour, and near the fence line.
  const onContour = plan(100, 20 - H / 2);
  const nearFence = plan(100, 60 - H - 1);

  const lines = (drawing: ReturnType<typeof plan>, skipLayers?: string[]) =>
    inspectText(drawing, {
      scale: SCALE,
      over: { read, ...(skipLayers && { skipLayers }) },
    }).map((w) => [w.rule, w.overHandle]);

  assert.deepEqual(lines(onContour), [["text-over-linework", read.model.entities?.[1]?.handle]]);
  assert.deepEqual(lines(onContour, ["topo-1ft"]), []);
  assert.deepEqual(lines(nearFence, ["TOPO-1FT"]), [["text-over-linework", fence]]);
  // Without a scale the linework is not looked at.
  assert.deepEqual(inspectText(nearFence, { over: { read } }), []);

  // A contour inside a block inserted on layer 0 is left out with its layer too.
  const nested = createDrawing({ units: "ft" });
  nested.layer("TOPO-1FT", {}, () => undefined);
  nested.block("CONTOURS", {}, () =>
    nested.layer("TOPO-1FT", () => nested.line([0, 20], [200, 20])),
  );
  nested.insert("CONTOURS", [0, 0]);
  const inBlock = await readDXF(toDXF(nested.build()), { geometry: true });

  const overBlock = (skipLayers?: string[]) =>
    inspectText(onContour, {
      scale: SCALE,
      over: { read: inBlock, ...(skipLayers && { skipLayers }) },
    });

  assert.notDeepEqual(overBlock(), []);
  assert.deepEqual(overBlock(["TOPO-1FT"]), []);

  // So is an insert on it inside a block, with what its own block draws on another layer.
  const deeper = createDrawing({ units: "ft" });
  deeper.layer("TOPO-1FT", {}, () => undefined);
  deeper.layer("GEOM", {}, () => undefined);
  deeper.block("LINE", {}, () => deeper.layer("GEOM", () => deeper.line([0, 20], [200, 20])));
  deeper.block("OUTER", {}, () => deeper.layer("TOPO-1FT", () => deeper.insert("LINE", [0, 0])));
  deeper.insert("OUTER", [0, 0]);
  const inInsert = await readDXF(toDXF(deeper.build()), { geometry: true });

  const overInsert = (skipLayers?: string[]) =>
    inspectText(onContour, {
      scale: SCALE,
      over: { read: inInsert, ...(skipLayers && { skipLayers }) },
    });

  assert.notDeepEqual(overInsert(), []);
  assert.deepEqual(overInsert(["TOPO-1FT"]), []);

  // And the attributes of an insert on it, which draw on a layer of their own.
  const tagged = createDrawing({ units: "ft" });
  tagged.layer("TOPO-1FT", {}, () => undefined);
  tagged.layer("GEOM", {}, () => undefined);
  tagged.block("TAG", {}, () =>
    tagged.layer("GEOM", () => tagged.attribute("T", [100, 0], { value: "MH-9", height: H })),
  );
  tagged.block("OUTER", {}, () => tagged.layer("TOPO-1FT", () => tagged.insert("TAG", [0, 0])));
  tagged.insert("OUTER", [0, 0]);
  tagged.layer("TOPO-1FT", () => tagged.insert("TAG", [0, 60]));
  const withTags = await readDXF(toDXF(tagged.build()), { geometry: true });

  for (const y of [0, 60]) {
    const overTags = (skipLayers?: string[]) =>
      inspectText(plan(100, y), {
        scale: SCALE,
        over: { read: withTags, ...(skipLayers && { skipLayers }) },
      });

    assert.notDeepEqual(overTags(), [], `at ${y}`);
    assert.deepEqual(overTags(["TOPO-1FT"]), [], `at ${y}`);
  }

  // In a block, an insert on layer 0 is on its own insert's layer, so skipping 0 keeps its attributes.
  const zeroed = createDrawing({ units: "ft" });
  zeroed.layer("BASE", {}, () => undefined);
  zeroed.layer("GEOM", {}, () => undefined);
  zeroed.block("TAG", {}, () =>
    zeroed.layer("GEOM", () => zeroed.attribute("T", [100, 0], { value: "MH-9", height: H })),
  );
  zeroed.block("HOLDER", {}, () => zeroed.layer("0", () => zeroed.insert("TAG", [0, 0])));
  zeroed.layer("BASE", () => zeroed.insert("HOLDER", [0, 0]));
  const onZero = await readDXF(toDXF(zeroed.build()), { geometry: true });

  assert.notDeepEqual(
    inspectText(plan(100, 0), { scale: SCALE, over: { read: onZero, skipLayers: ["0"] } }),
    [],
  );
});

test("an insert of the file drawn over is its symbol, the box around what it draws", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("SPOT", {}, () => d.line([-1, 0], [1, 0]).line([0, -1], [0, 1]));
  d.insert("SPOT", [0, 0]);
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  // 1.13 ft from the corner of the cross's box, which the cross itself does not reach.
  const found = inspectText(plan(1.8, 1.8), { scale: SCALE, over: { read } });

  assert.deepEqual(
    found.map((w) => [w.rule, w.overHandle]),
    [["text-over-linework", read.model.entities?.[0]?.handle]],
  );
  assert.match(found[0]!.message, /of a symbol/);
  assert.deepEqual(inspectText(plan(2.2, 2.2), { scale: SCALE, over: { read } }), []);
});

test("a file in other units than the drawing's is refused", async () => {
  const d = createDrawing({ units: "m" });
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  assert.throws(
    () => inspectText(plan(0), { over: { read } }),
    (e) => e instanceof RangeError && /drawn in "m", and the drawing in "ft"/.test(e.message),
  );
});

/**
 * A plan with a note and a leader of two lines on a leader layer to it, from a manhole at
 * [60, -20] up and across to the note, past another text whose box ends `apart` short of it.
 */
function leadered(apart: number) {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "MH-1", { height: H });
  d.text([60 - apart - (end("EX 8 WM", 30) - 30), -15], "EX 8 WM", { height: H });
  d.layer("C-SSWR-LEAD", {}, () => {
    d.line([60, -20], [60, H / 2]);
    d.line([60, H / 2], [end("MH-1") + 0.5, H / 2]);
  });

  return d.build();
}

test("lines on a leader layer are one leader: near another text it warns, at its own note it does not", () => {
  const options = { scale: SCALE, leaderLayers: ["C-SSWR-LEAD"] };

  assert.deepEqual(inspectText(leadered(1.5), options), []);
  assert.deepEqual(
    inspectText(leadered(1), options).map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-crossed-by-leader", 1, 2]],
  );
  // Without the layer the lines are no leader, and nothing warns.
  assert.deepEqual(inspectText(leadered(1), { scale: SCALE }), []);
});

test("a leader of lines that crosses another warns, and a closed chain is an arrowhead", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "A", { height: H });
  d.text([0, 100], "B", { height: H });
  d.layer("LEAD", {}, () => {
    d.line([end("A") + 0.5, H / 2], [100, 60]);
    d.line([end("B") + 0.5, 100 + H / 2], [100, 40]);
    // An arrowhead of three lines, which closes on itself.
    d.line([200, 0], [201, 2]);
    d.line([201, 2], [202, 0]);
    d.line([202, 0], [200, 0]);
  });

  const found = inspectText(d.build(), { scale: SCALE, leaderLayers: ["LEAD"] });

  assert.deepEqual(
    found.map((w) => [w.rule, w.entity, w.other?.entity]),
    [["leader-crosses-leader", 3, 2]],
  );
});

test("a leader of the drawing near a text of the file drawn over warns on the leader", async () => {
  const read = await survey();
  const d = createDrawing({ units: "ft" });
  d.text([100, 0], "MH-1", { height: H });
  // Up past the survey's spot elevation, 1 ft from its box, then across to the note.
  d.layer("LEAD", {}, () => {
    d.line([end("15.43") + 1, -20], [end("15.43") + 1, H / 2]);
    d.line([end("15.43") + 1, H / 2], [99.5, H / 2]);
  });

  const found = inspectText(d.build(), {
    scale: SCALE,
    over: { read },
    leaderLayers: ["LEAD"],
  });

  assert.deepEqual(
    found.map((w) => [w.rule, w.entity, w.layer, w.overHandle]),
    [["text-crossed-by-leader", 1, "LEAD", read.model.entities?.[0]?.handle]],
  );
});

test("a polyline with a bulge is no leader of lines, whose arcs the checks do not read", () => {
  const options = { scale: SCALE, leaderLayers: ["C-SSWR-LEAD"] };

  const bent = (bulges?: number[]) => {
    const d = createDrawing({ units: "ft" });
    d.text([0, 0], "MH-1", { height: H });
    d.text([60 - 1 - (end("EX 8 WM", 30) - 30), -15], "EX 8 WM", { height: H });
    d.layer(
      "C-SSWR-LEAD",
      {},
      () =>
      d.polyline([[60, -20], [60, H / 2], [end("MH-1") + 0.5, H / 2]], false, bulges && { bulges }), // prettier-ignore
    );

    return d.build();
  };

  assert.deepEqual(
    inspectText(bent(), options).map((w) => w.rule),
    ["text-crossed-by-leader"],
  );
  assert.deepEqual(inspectText(bent([0.4, 0]), options), []);
});

test("what the file draws on its layer 0 is shown as that layer is, and its linework warns only under a scale", async () => {
  const file = (off: boolean) => {
    const d = createDrawing({ units: "ft" });
    d.layer("0", { off }, () => d.text([0, 0], "15.43", { height: H }));
    d.layer("V-FENC", {}, () => d.line([0, 60], [200, 60]));

    return readDXF(toDXF(d.build()), { geometry: true });
  };

  const near = end("15.43") + 1;

  const rules = (read: Awaited<ReturnType<typeof file>>, x: number, y = 0, scale = true) =>
    inspectText(plan(x, y), { ...(scale && { scale: SCALE }), over: { read } }).map((w) => w.rule);

  assert.deepEqual(rules(await file(false), near), ["text-overlaps-text"]);
  assert.deepEqual(rules(await file(true), near), []);

  // On the fence line: under a scale it warns, and with no scale it does not.
  const fenced = await file(false);
  assert.deepEqual(rules(fenced, 100, 60 - H / 2), ["text-over-linework"]);
  assert.deepEqual(rules(fenced, 100, 60 - H / 2, false), []);
});

test("a top-level insert of the file on a layer 0 that freezes it draws none of its block, as toSVG draws it", async () => {
  const file = (zero: { readonly frozen?: true; readonly plot?: false; readonly off?: true }) => {
    const d = createDrawing({ units: "ft" });
    d.block("SPOT", {}, () => d.layer("V-TOPO", {}, () => d.text([0, 0], "15.43", { height: H })));
    const { frozen, ...rest } = zero;
    d.layer("0", rest, () => d.insert("SPOT", [0, 0]));
    const dxf = toDXF(d.build());
    // The builder never freezes the current layer, which a file may.
    const record = "AcDbLayerTableRecord\r\n2\r\n0\r\n70\r\n0\r\n";

    return readDXF(frozen ? dxf.replace(record, record.replace(/0\r\n$/, "1\r\n")) : dxf, {
      geometry: true,
    });
  };

  const near = end("15.43") + 1;

  const rules = async (zero: Parameters<typeof file>[0], drawNoPlot?: true) =>
    inspectText(plan(near), {
      scale: SCALE,
      over: { read: await file(zero) },
      ...(drawNoPlot && { drawNoPlot }),
    }).map((w) => w.rule);

  assert.deepEqual(await rules({}), ["text-overlaps-text"]);
  assert.deepEqual(await rules({ off: true }), ["text-overlaps-text"]);
  assert.deepEqual(await rules({ frozen: true }), []);
  assert.deepEqual(await rules({ plot: false }), []);
  assert.deepEqual(await rules({ plot: false }, true), ["text-overlaps-text"]);
});
