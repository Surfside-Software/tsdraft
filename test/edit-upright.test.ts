import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  editDrawing,
  editDXF,
  readDXF,
  spaceShows,
  toDXF,
  uprightTurns,
} from "../src/index.ts";
import { measureMtext } from "../src/read/mtext.ts";

test("half turns make the model labels shown upside down through a twisted viewport read upright", async () => {
  const d = createDrawing({ units: "in" });
  d.text([18, 30], "TEXT", { height: 2, rotation: 130 });
  d.paragraph("TWO\nLINES", { at: [3, 10], height: 2, width: 15, rotation: -150 });
  d.text([0, 0], "UPRIGHT", { height: 2 });
  d.text([0, 20], "VERTICAL", { height: 2, rotation: 60 });
  d.text([10, 90], "NEWLY SHOWN", { height: 2, rotation: 130 });
  d.text([200, 200], "OUTSIDE", { height: 2, rotation: 130 });
  d.layer("HIDDEN-HERE", {}, () => d.text([0, 15], "FROZEN", { height: 2, rotation: 130 }));
  d.block("LABEL", {}, () => d.text([0, 0], "IN BLOCK", { height: 2, rotation: 130 }));
  d.insert("LABEL", [0, 10]);
  d.layout("A-101", { paper: "ARCH D" }, (s) => {
    s.viewport([2, 2], 20, 10, {
      center: [10, 20],
      ratio: 10,
      twist: 30,
      frozenLayers: ["HIDDEN-HERE"],
    });
    s.viewport([24, 2], 8, 8, { center: [200, 200], ratio: 10, twist: 30 });
    d.text([4, 4], "PAPER", { height: 0.1, rotation: 130 });
  });

  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(bytes, { geometry: true });
  const viewport = read.layouts[0]!.viewports[0]!.handle!;

  const labels = new Map(
    read.model.entities?.flatMap((e) =>
      e.kind === "text" || e.kind === "mtext" ? [[e.handle, e.value] as const] : [],
    ),
  );

  assert.deepEqual(
    uprightTurns(read, { viewport }).map(({ handle }) => labels.get(handle)),
    ["TEXT", "TWO\\PLINES"],
  );

  const twist = 50;
  const turns = uprightTurns(read, { viewport, twist });
  assert.deepEqual(
    turns.map(({ handle }) => labels.get(handle)),
    ["TEXT", "TWO\\PLINES", "VERTICAL", "NEWLY SHOWN"],
  );

  const edit = editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "upright" }, (e) => {
    e.viewport(viewport, { twist });

    for (const { handle, transform } of turns) e.move([handle], transform);
  }).build(read);

  const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const before = spaceShows(read)?.entities;
  const after = spaceShows(back)?.entities;

  for (const { handle, transform } of turns) {
    const e = back.model.entities?.find((e) => e.handle === handle);
    assert.ok(e?.kind === "text" || e?.kind === "mtext");
    const angle = e.rotation + back.layouts[0]!.viewports[0]!.twist;
    assert.ok(Math.cos((angle * Math.PI) / 180) > 0, e.value);

    if (e.kind !== "text") continue;
    const [x0, y0, x1, y1] = before!.find((s) => s.handle === handle)!.box;
    const [x, y] = transform.about;
    assert.ok(Math.abs((x0 + x1) / 2 - x) < 1e-6);
    assert.ok(Math.abs((y0 + y1) / 2 - y) < 1e-6);
    const [u0, v0, u1, v1] = after!.find((s) => s.handle === handle)!.box;
    assert.ok(Math.abs((u0 + u1) / 2 - x) < 1e-5);
    assert.ok(Math.abs((v0 + v1) / 2 - y) < 1e-5);
  }

  assert.deepEqual(uprightTurns(back, { viewport }), []);
});

test("turning a paragraph keeps its short lines in the drawn frame despite an overlong line", async () => {
  const d = createDrawing({ units: "in" });
  d.rect([0, -20], 30, 20);
  d.paragraph(`ONE\nTWO\nTHREE\n${"W".repeat(36)}`, { at: [1, -1], width: 28, height: 2 });
  d.layout("SHEET", { paper: "ARCH D" }, (s) =>
    s.viewport([2, 2], 20, 10, { center: [15, -10], ratio: 10, twist: 180 }),
  );
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(bytes, { geometry: true });
  const viewport = read.layouts[0]!.viewports[0]!.handle!;
  const [turn] = uprightTurns(read, { viewport });
  assert.ok(turn);

  const edit = editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "upright" }, (e) =>
    e.move([turn.handle], turn.transform),
  ).build(read);

  const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const note = back.model.entities?.find((e) => e.handle === turn.handle);
  assert.ok(note?.kind === "mtext");

  const { lines } = measureMtext(
    note,
    back.textStyles.find((s) => s.name === note.style),
  );

  assert.deepEqual(
    lines.slice(0, 3).map((line) => line.value),
    ["ONE", "TWO", "THREE"],
  );

  for (const { corners } of lines.slice(0, 3))
    for (const [x, y] of corners)
      assert.ok(x >= 0 && x <= 30 && y >= -20 && y <= 0, `[${x}, ${y}]`);

  assert.deepEqual(uprightTurns(back, { viewport }), []);
});

test("a viewport without a finite invertible map gives no turns", async () => {
  const d = createDrawing({ units: "in" });
  d.text([2, 2], "TEXT", { height: 1, rotation: 180 });
  d.layout("SHEET", { paper: "ARCH D" }, (s) =>
    s.viewport([2, 2], 20, 10, { center: [2, 2], ratio: 1 }),
  );
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const sheet = read.layouts[0]!;
  const view = sheet.viewports[0]!;
  const viewport = view.handle!;
  assert.equal(uprightTurns(read, { viewport }).length, 1);

  for (const bad of [
    { ...view, ratio: 1e-160 },
    { ...view, center: [1e300, 1e300] as const },
  ]) {
    const badRead = { ...read, layouts: [{ ...sheet, viewports: [bad] }] };
    assert.deepEqual(uprightTurns(badRead, { viewport }), []);
  }
});

test("a vertical label reads up, even when a paragraph's stored direction rounds", async () => {
  const d = createDrawing({ units: "in" });
  d.paragraph("WALL NOTE READS UP", { at: [0, 0], height: 1.5, rotation: 72 });
  d.text([0, 10], "READS DOWN", { height: 1.5, rotation: 252 });
  d.layout("SHEET", { paper: "ARCH D" }, (s) =>
    s.viewport([2, 2], 20, 10, { center: [0, 0], ratio: 10, twist: 18 }),
  );
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const viewport = read.layouts[0]!.viewports[0]!.handle!;
  const [up, down] = read.model.entities!;
  const handles = uprightTurns(read, { viewport }).map(({ handle }) => handle);
  assert.ok(!handles.includes(up!.handle!), "the upward paragraph must not turn");
  assert.deepEqual(handles, [down!.handle], "the downward label must turn");
});
