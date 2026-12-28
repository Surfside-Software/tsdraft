// What a sheet of a read file shows, and what is near a point: a model of eight stacked plans,
// and a sheet for each that shows its own plan through an xref.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  nearPoint,
  readDXF,
  readPicture,
  sheetShows,
  spaceShows,
  toDXF,
  xrefAreas,
  type Drawing,
  type Point,
} from "../src/index.ts";

const PLANS = 8;

/** Eight plans, each a rectangle, its name and a note, stacked 200 feet apart. */
function model(): Drawing {
  const d = createDrawing({ units: "ft" });
  d.layer("A-WALL", { color: 1 }).layer("A-ANNO", { color: 3 }).layer("A-NOTE", { color: 4 });

  for (let i = 1; i <= PLANS; i++) {
    const y = 200 * (i - 1);
    d.layer("A-WALL", {}, () => d.rect([0, y], 100, 60));
    d.layer("A-ANNO", {}, () => d.text([5, y + 50], `PLAN ${i}`, { height: 2 }));
    d.layer("A-NOTE", {}, () => d.text([80, y + 5], `NOTE ${i}`, { height: 2 }));
  }

  return d.build();
}

/** A sheet that attaches the model and shows plan `i` at 1" = 10', the layer `frozen` frozen. */
function sheet(i: number, frozen?: string): Drawing {
  const d = createDrawing({ units: "ft" });
  d.xref("MODEL", "model.dwg", { attach: true });
  d.layer("X-MODEL", { color: 8 }, () => d.insert("MODEL", [0, 0]));
  d.layer("SHEET", { color: 7 });
  d.layout(`Sheet ${i}`, { paper: "ARCH D" }, (s) => {
    d.layer("SHEET", {}, () => d.text([1, 1], `SHEET ${i}`, { height: 0.25 }));
    s.viewport([2, 2], 10, 8, {
      center: [50, 200 * (i - 1) + 30],
      ratio: 120,
      ...(frozen && { frozenLayers: [frozen] }),
    });
  });

  return d.build();
}

const texts = (shown: { entities: readonly { text?: string }[] }) =>
  shown.entities.flatMap((e) => (e.text === undefined ? [] : [e.text])).sort();

test("a sheet leaves out what is on an xref's layer its viewport freezes", async () => {
  const xrefs = { MODEL: await readDXF(toDXF(model()), { geometry: true }) };

  const shownWith = async (frozen?: string) =>
    texts(
      sheetShows(await readDXF(toDXF(sheet(2, frozen)), { geometry: true }), "Sheet 2", { xrefs })!,
    );

  assert.deepEqual(await shownWith(), ["NOTE 2", "PLAN 2", "SHEET 2"]);
  assert.deepEqual(await shownWith("MODEL|A-NOTE"), ["PLAN 2", "SHEET 2"]);
});

test("each sheet shows its own plan of eight stacked ones, through the xref", async () => {
  const modelRead = await readDXF(toDXF(model()), { geometry: true });

  for (let i = 1; i <= PLANS; i++) {
    const read = await readDXF(toDXF(sheet(i)), { geometry: true });
    const shown = sheetShows(read, `Sheet ${i}`, { xrefs: { MODEL: modelRead } })!;
    assert.equal(shown.capped, false);
    assert.deepEqual(texts(shown), [`NOTE ${i}`, `PLAN ${i}`, `SHEET ${i}`]);
    const plan = shown.entities.find((e) => e.text === `PLAN ${i}`)!;
    assert.deepEqual(plan.xrefs, ["MODEL"]);
    // Its handle is the model's own.
    assert.ok(modelRead.model.entities?.some((e) => e.handle === plan.handle));
    assert.equal(plan.layer, "MODEL|A-ANNO");
    assert.equal(plan.viewport, 0);
    assert.equal(plan.through.length, 1);
    // On the paper: 5 feet in from the viewport's left, at 1" = 10', is half an inch in.
    assert.ok(Math.abs(plan.box[0] - 2.5) < 1e-6, String(plan.box));
    // The part of the model the sheet shows: 100 by 80 feet about the plan's middle.
    const [area] = xrefAreas(read, `Sheet ${i}`, "MODEL");
    const y = 200 * (i - 1) + 30;
    assert.deepEqual(
      area?.flat().map((n) => Math.round(n)),
      [0, y - 40, 100, y + 40],
    );
  }

  // Without the model's read, a sheet shows its paper alone.
  const alone = sheetShows(await readDXF(toDXF(sheet(3)), { geometry: true }), "Sheet 3")!;
  assert.deepEqual(texts(alone), ["SHEET 3"]);
});

test("near a point of a sheet finds what it shows there, nearest first", async () => {
  const modelRead = await readDXF(toDXF(model()), { geometry: true });
  const read = await readDXF(toDXF(sheet(5)), { geometry: true });

  const near = nearPoint(read, [2.6, 8.1], {
    sheet: "Sheet 5",
    within: 0.5,
    xrefs: { MODEL: modelRead },
  })!;

  assert.equal(near.entities[0]?.text, "PLAN 5");
  assert.ok(near.entities.every((e) => e.distance <= 0.5));
  assert.ok(!near.entities.some((e) => e.text === "NOTE 5"));
});

test("an insert's clip is its own file's, though another file has an insert of its handle", async () => {
  // The host's insert of the model and the model's insert of a block share a handle.
  const m = createDrawing({ units: "ft" });
  m.block("TAG", {}, () => m.line([0, 0], [1, 0]));
  m.text([5, 50], "PLAN 1", { height: 2 });
  m.insert("TAG", [500, 500]);
  const base = await readDXF(toDXF(m.build()), { geometry: true });
  const read = await readDXF(toDXF(sheet(1)), { geometry: true });
  const host = read.model.entities!.find((e) => e.kind === "insert")!;
  const tag = base.model.entities!.find((e) => e.kind === "insert")!;

  const clip = {
    outline: [
      [500, 500],
      [501, 500],
      [501, 501],
      [500, 501],
    ] satisfies Point[],
  };

  const clipped = {
    ...base,
    model: {
      ...base.model,
      entities: base.model.entities!.map((e) =>
        e === tag ? { ...e, handle: host.handle!, clip } : e,
      ),
    },
  };

  const shown = sheetShows(read, "Sheet 1", { xrefs: { MODEL: clipped } })!;
  assert.deepEqual(texts(shown), ["PLAN 1", "SHEET 1"]);
});

test("a clip on an insert with no handle still hides what the sheet does not show", async () => {
  const base = await readDXF(toDXF(sheet(1)), { geometry: true });
  const xrefs = { MODEL: await readDXF(toDXF(model()), { geometry: true }) };
  const original = base.model.entities!.find((e) => e.kind === "insert")!;
  const insert = { ...original };
  delete insert.handle;

  const outline = [
    [0, 40],
    [30, 40],
    [30, 60],
    [0, 60],
  ] satisfies Point[];

  for (const inverted of [false, true]) {
    const model = { ...base.model, entities: [{ ...insert, clip: { outline, inverted } }] };
    const shown = sheetShows({ ...base, model }, "Sheet 1", { xrefs })!;
    assert.deepEqual(texts(shown), [inverted ? "NOTE 1" : "PLAN 1", "SHEET 1"]);
  }
});

test("in a turned view a line is held to the viewport by its path, and boxed on the paper by it", async () => {
  const d = createDrawing({ units: "in" });
  d.line([8, 0], [0, 8]);
  d.line([0, 0], [2, 2]);
  d.layout("Sheet", { paper: "ARCH D" }, (s) => {
    s.viewport([1, 1], 10, 10, { center: [0, 0], ratio: 1, twist: 45 });
  });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const shown = sheetShows(read, "Sheet")!.entities.filter((e) => e.kind === "line");
  // The first runs to a paper Y of 11.66, past the viewport's top at 11.
  assert.equal(shown.length, 1);
  const [x0, , x1] = shown[0]!.box;
  assert.ok(Math.abs(x1 - x0) < 1e-9, String(shown[0]!.box));
});

test("near a point answers within the limits of each question", async () => {
  const d = createDrawing({ units: "ft" });
  d.line([0, 0], [1, 0]);
  d.line([0, 0.5], [1, 0.5]);
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const one = nearPoint(read, [0.5, 0.25], { within: 1, limits: { entities: 1 } })!;
  assert.deepEqual([one.entities.length, one.capped], [1, true]);
  const both = nearPoint(read, [0.5, 0.25], { within: 1, limits: { entities: 10 } })!;
  assert.deepEqual([both.entities.length, both.capped], [2, false]);
});

test("a walk that stops while it maps a clip shows nothing the clip hides", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("TAG", {}, () => {
    d.text([50, 50], "OUTSIDE", { height: 1 });
    d.text([0, 0], "INSIDE", { height: 1 });
  });
  d.insert("TAG", [0, 0]);
  const base = await readDXF(toDXF(d.build()), { geometry: true });

  const clip = {
    outline: [
      [-1, -1],
      [5, -1],
      [5, 5],
      [-1, 5],
    ] satisfies Point[],
  };

  const read = {
    ...base,
    model: {
      ...base.model,
      entities: base.model.entities!.map((e) => (e.kind === "insert" ? { ...e, clip } : e)),
    },
  };

  assert.deepEqual(texts(spaceShows(read)!), ["INSIDE"]);

  for (const work of [3, 4, 5, 6]) {
    const shown = spaceShows(read, { limits: { work } })!;
    assert.ok(!texts(shown).includes("OUTSIDE"), String(work));
  }
});

test("a closed polyline round a viewport's view shows nothing in it", async () => {
  const d = createDrawing({ units: "in" });
  d.polyline(
    [
      [-100, -100],
      [100, -100],
      [100, 100],
      [-100, 100],
    ],
    true,
  );
  d.layout("Sheet", { paper: "ARCH D" }, (s) => {
    s.viewport([1, 1], 10, 2, { center: [0, 0], ratio: 1, twist: 45 });
  });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  assert.deepEqual(sheetShows(read, "Sheet")!.entities, []);
});

test("xrefAreas takes a turned view back through a turned insert, and cuts it to the clip", async () => {
  const d = createDrawing({ units: "in" });
  d.xref("MODEL", "model.dwg", { attach: true });
  d.insert("MODEL", [0, 0], { rotation: 45 });
  d.layout("Sheet", { paper: "ARCH D" }, (s) => {
    s.viewport([1, 1], 10, 2, { center: [0, 0], ratio: 1, twist: -45 });
  });
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const [area] = xrefAreas(read, "Sheet", "MODEL");
  assert.deepEqual(
    area?.flat().map((n) => Math.round(n)),
    [-5, -1, 5, 1],
  );

  const clip = {
    outline: [
      [0, 3],
      [1, 3],
      [1, 4],
      [0, 4],
    ] satisfies Point[],
  };

  const clipped = {
    ...read,
    model: {
      ...read.model,
      entities: read.model.entities!.map((e) => (e.kind === "insert" ? { ...e, clip } : e)),
    },
  };

  assert.deepEqual(xrefAreas(clipped, "Sheet", "MODEL"), []);
});

test("take the host's windows through a nested rotated, mirrored array and its clip", async () => {
  const d = createDrawing({ units: "in" });
  d.xref("DETAIL", "detail.dwg", { attach: true });
  d.insert("DETAIL", [10, 20], { rotation: 90, scale: [-2, 4] });
  // No viewport of this drawing decides what the host sees.
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  const windows = [
    [
      [14, 24],
      [6, 16],
    ],
  ] satisfies [Point, Point][];

  const bounds = (file: typeof read) =>
    xrefAreas(file, windows, "detail")
      .flat(2)
      .map((n) => Math.round(n));

  assert.deepEqual(bounds(read), [-2, -1, 2, 1]);
  const insert = read.model.entities!.find((e) => e.kind === "insert")!;
  const array = { columns: 3, rows: 2, columnSpacing: 10, rowSpacing: 12 };
  const copies = { ...insert, array };
  const held = (e: typeof insert) => ({ ...read, model: { ...read.model, entities: [e] } });
  assert.deepEqual(bounds(held(copies)), [-2, -4, 12, 1]);

  const outline = [
    [9, -4],
    [12, -4],
    [12, -2],
    [9, -2],
  ] satisfies Point[];

  assert.deepEqual(bounds(held({ ...copies, clip: { outline } })), [9, -4, 12, -2]);
  assert.deepEqual(bounds(held({ ...copies, clip: { outline, inverted: true } })), [-2, -4, 12, 1]);
  assert.deepEqual(xrefAreas(held(copies), [], "DETAIL"), []);
});

test("a layer's true color reaches what a sheet shows through an xref, as the picture paints it", async () => {
  /** The text of a DXF with a true color given to a layer, or its color taken away. */
  const recolored = (text: string, layer: string, trueColor?: number, plain = false): string => {
    const start = text.indexOf(`\r\n2\r\n${layer}\r\n70\r\n`);
    assert.ok(start > 0, layer);
    const [group] = /\r\n62\r\n\d+/.exec(text.slice(start))!;
    const at = text.indexOf(group, start);
    const color = `${plain ? "" : group}${trueColor === undefined ? "" : `\r\n420\r\n${trueColor}`}`;

    return text.slice(0, at) + color + text.slice(at + group.length);
  };

  const m = createDrawing({ units: "ft" });
  m.layer("WALL", { color: 3 }, () => m.line([40, 30], [60, 30]));
  const theirs = recolored(toDXF(m.build()), "WALL", 0x112233);
  const MODEL = await readDXF(theirs, { geometry: true });

  const host = (color?: number): string => {
    const d = createDrawing({ units: "ft" });
    d.xref("MODEL", "model.dwg", { attach: true });
    d.insert("MODEL", [0, 0]);

    if (color !== undefined) d.layer("MODEL-WALL", { color });
    d.layout("Sheet", { paper: "ARCH D" }, (s) =>
      s.viewport([2, 2], 10, 8, { center: [50, 30], ratio: 120 }),
    );

    // A builder makes no layer of an xref, which the CAD app keeps in a host by this name.
    return toDXF(d.build()).replaceAll("MODEL-WALL", "MODEL|WALL");
  };

  for (const [what, text, shown, painted] of [
    ["no host layer", host(), [0x11, 0x22, 0x33], "#112233"],
    [
      "a host layer of no color",
      recolored(host(1), "MODEL|WALL", undefined, true),
      [0x11, 0x22, 0x33],
      "#112233",
    ],
    ["a host layer's index", host(1), 1, undefined],
    [
      "a host layer's true color",
      recolored(host(1), "MODEL|WALL", 0x123456),
      [0x12, 0x34, 0x56],
      "#123456",
    ],
  ] as const) {
    const read = await readDXF(text, { geometry: true });
    const xrefs = { MODEL };
    const line = sheetShows(read, "Sheet", { xrefs })!.entities.find((e) => e.kind === "line");
    assert.deepEqual(line?.color, shown, what);
    const { svg } = readPicture(read, { layout: "Sheet", xrefs });
    assert.equal(svg.includes("#112233"), painted === "#112233", what);
    assert.equal(svg.includes("#123456"), painted === "#123456", what);
  }
});
