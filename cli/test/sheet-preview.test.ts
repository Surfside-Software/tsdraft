// An edit preview keeps the named sheet's paper and the parts of the model it leaves alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as core from "tsdraft";
import type { EditBuilder } from "tsdraft";
import { filePictures } from "#tsdraft/read/picture";
import { sheetPreview } from "../src/sheet-preview.ts";

async function files() {
  const model = core.createDrawing({ units: "ft" });
  model.layer("NOTES", { color: 3 }, () => {
    model.text([5, 10], "FIRST", { height: 2 });
    model.text([25, 10], "SECOND", { height: 2 });
    model.text([205, 10], "FAR", { height: 2 });
    model.line([0, 0], [280, 0]);
  });
  const source = await core.readDXF(core.toDXF(model.build()), { geometry: true });
  const sheet = core.createDrawing({ units: "ft" });
  sheet.xref("PLAN", "plan.dwg", { attach: true });
  sheet.line([0, 0], [500, 0]);
  sheet.insert("PLAN", [0, 0]);
  sheet.layout("Sheet", { paper: "ARCH D" }, (l) => {
    sheet.text([1, 1], "TITLE", { height: 0.2 });
    l.viewport([2, 2], 10, 8, { center: [40, 20], ratio: 120 });
    l.viewport([15, 2], 10, 8, { center: [240, 20], ratio: 120 });
  });
  sheet.layout("Key", { paper: "ARCH D" }, () => {
    sheet.insert("PLAN", [1, 1], { scale: 0.05 });
    sheet.insert("PLAN", [1, 11], { scale: 0.05 });
  });
  const read = await core.readDXF(core.toDXF(sheet.build()), { geometry: true });
  const [first, second, far] = source.model.entities!.map((e) => e.handle!);

  const change = (draw: (e: EditBuilder) => void) => {
    const edit = core.editDrawing({ file: "plan.dwg", name: "map", sha256: source.sha256 }, draw);

    return core.editPreview(source, edit.build(source));
  };

  return { read, source, first: first!, second: second!, far: far!, change };
}

test("repeated named sheet previews redraw only changes and match independent pictures", async () => {
  const { read, source, first, second, change } = await files();
  const pictures: [number, number, string[]][] = [];

  const draw: typeof filePictures = (sheet, options) => {
    const given = options.xrefs!.PLAN!;
    const plan = "read" in given ? given.read : given;
    const layouts: string[] = [];
    pictures.push([sheet.model.entities!.length, plan.model.entities!.length, layouts]);
    const picture = filePictures(sheet, options);

    return (layout) => {
      assert.ok(layout);
      layouts.push(layout);

      return picture(layout);
    };
  };

  const preview = sheetPreview(core, read, { xrefs: { PLAN: { read: source } } }, ["PLAN"])!;
  const removed = change((e) => e.erase(first));
  const moved = change((e) => e.move([second], { by: [0, 4] }));

  const added = change((e) =>
    e.model((m) => m.layer("NOTES", () => m.text([5, 20], "NEW", { height: 2 }))),
  );

  const layouts = ["Sheet", "Key"];

  for (const next of [moved, removed, added, undefined, moved]) {
    const render = preview(draw, next);

    for (const layout of layouts) {
      const shown = render(layout);
      const full = core.readPicture(read, { layout, xrefs: { PLAN: next?.edited ?? source } });
      assert.ok(shown, layout);
      assert.equal(shown, full.svg);
    }
  }

  assert.deepEqual(pictures, [
    [2, 4, layouts],
    [1, 1, layouts],
    [1, 1, layouts],
    [1, 1, layouts],
  ]);
});

test("a move between windows preserves draw order or asks for a whole sheet", async () => {
  const { read, source, far, change } = await files();
  const preview = sheetPreview(core, read, { xrefs: { PLAN: source } }, ["PLAN"])!;
  const move = change((e) => e.move([far], { by: [-200, 0] }));
  const shown = preview(filePictures, move)("Sheet");
  const full = core.readPicture(read, { layout: "Sheet", xrefs: { PLAN: move.edited } });
  assert.notEqual(full.svg, preview(filePictures)("Sheet"));

  if (shown !== undefined) assert.equal(shown, full.svg);

  assert.equal(sheetPreview(core, read, { xrefs: { PLAN: source } }, ["PLAN", "BASE"]), undefined);
  assert.equal(sheetPreview(core, read, { xrefs: { BASE: source } }, ["BASE"]), undefined);
});

test("losing the last visible entity may remove the viewport clip", async () => {
  const { read, source, far, change } = await files();

  const short = {
    ...source,
    model: { ...source.model, entities: source.model.entities!.filter((e) => e.handle === far) },
  };

  const preview = sheetPreview(core, read, { xrefs: { PLAN: short } }, ["PLAN"])!;

  assert.ok(preview(filePictures)("Sheet")!.includes(">FAR<"));

  const removed = change((e) => e.erase(far));
  assert.equal(preview(filePictures, removed)("Sheet"), undefined);
});

test("a sheet too large before an erasure still gets a full draw after it", async () => {
  const { read, source, first, change } = await files();

  const tooLarge = (): never => {
    throw new RangeError("picture limit");
  };

  const preview = sheetPreview(core, read, { xrefs: { PLAN: source } }, ["PLAN"])!;
  const removed = change((e) => e.erase(first));
  assert.equal(preview(tooLarge, removed)("Sheet"), undefined);
  assert.equal(preview(() => tooLarge, removed)("Sheet"), undefined);
});
