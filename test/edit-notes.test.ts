// A multileader's note changed in place: the note of a leader the builder wrote takes a new value,
// height or width and sits where the builder puts a leader of the new note, and what a note change
// cannot make is refused. A turned multileader of no note keeps the note's direction a read gives it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDXF,
  editedRead,
  EditError,
  leaderPicture,
  lintEdit,
  readDXF,
  toDXF,
  type Edit,
  type EditStatement,
  type ReadMultileader,
} from "../src/index.ts";
import { sha256 } from "../src/sha256.ts";

/** A leader on each side and above and below its landing, in Arial, with a mask, a frame and a wrap. */
function leaders() {
  const d = createDrawing();
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.leaderStyle({
    name: "CALLOUT",
    textHeight: 0.18,
    arrowSize: 0.18,
    landing: 0.36,
    gap: 0.09,
    textStyle: "NOTES",
  });
  const style = "CALLOUT";
  d.leader("PIPE NOTE", { style, at: [2, 2], to: [0, 0], id: "right" });
  d.leader("PIPE NOTE", { style, at: [18, 2], to: [20, 0], side: "left", id: "left" });
  d.leader(["FIRST", "SECOND"], {
    style,
    at: [2, 12],
    to: [0, 10],
    attachment: "middle",
    mask: true,
    id: "middle",
  });
  d.leader("FRAMED", { style, at: [18, 12], to: [20, 10], side: "left", frame: true, id: "frame" });
  d.leader("WRAPS AT A WIDTH", { style, at: [2, 22], to: [0, 20], width: 1.5, id: "wrap" });
  d.leader("ABOVE", { style, at: [12, 22], to: [10, 20], side: "above", id: "above" });
  d.leader("BELOW", { style, at: [12, 32], to: [10, 34], side: "below", id: "below" });

  return d.build();
}

const editOf = (dxf: string, statements: readonly EditStatement[]): Edit => ({
  format: 0,
  file: "plan.dxf",
  sha256: sha256(new TextEncoder().encode(dxf)),
  name: "rev-1",
  statements,
});

const notes = (entities: readonly { kind: string }[] | undefined): ReadMultileader[] =>
  // SAFETY: filtered by kind.
  (entities ?? []).filter((e) => e.kind === "multileader") as ReadMultileader[];

test("a builder's leader takes a new note where the builder puts a leader of that note", async () => {
  const drawing = leaders();
  const style = drawing.leaderStyles!.find((s) => s.name === "CALLOUT")!;
  const textStyle = drawing.textStyles!.find((s) => s.name === "NOTES");
  const dxf = toDXF(drawing);
  const read = await readDXF(dxf, { geometry: true });
  const read0 = notes(read.model.entities);
  const built = drawing.entities.filter((e) => e.kind === "leader");

  for (const changes of [
    { text: "ROUTE SANITARY LIFT PUMP\\PDISCHARGE TO CEILING" },
    { height: 0.36 },
    { text: "A SHORTER\\PNOTE", width: 0.8 },
  ]) {
    const statements: EditStatement[] = read0.map((e) => ({
      kind: "change",
      handle: e.handle!,
      changes,
    }));

    const edit = editOf(dxf, statements);
    assert.deepEqual(lintEdit(edit, read), []);
    const copy = new TextDecoder().decode(editDXF(new TextEncoder().encode(dxf), edit, read));
    const back = notes((await readDXF(copy, { geometry: true })).model.entities);
    const said = notes(editedRead(read, edit).model.entities);

    built.forEach((entity, k) => {
      // A vertical note the builder wraps is held by its top left, and an edit keeps the point
      // that holds a note.
      if (
        entity.kind !== "leader" ||
        ("width" in changes && entity.side !== undefined && entity.side !== "left")
      )
        return;

      const now = leaderPicture(
        {
          ...entity,
          ...("text" in changes && { text: changes.text.split("\\P") }),
          ...("width" in changes && { width: changes.width }),
          ...("height" in changes && { textHeight: changes.height }),
        },
        style,
        textStyle,
      );

      const what = `${JSON.stringify(changes)} ${entity.id}`;
      assert.deepEqual(back[k]!.textAt, said[k]!.textAt, what);
      assert.ok(
        Math.hypot(back[k]!.textAt[0] - now.location[0], back[k]!.textAt[1] - now.location[1]) <
          1e-6,
        `${what}: ${back[k]!.textAt} against ${now.location}`,
      );
    });
  }
});

test("what a note change cannot make is refused, by lintEdit and the writer", async () => {
  const d = createDrawing();
  d.leaderStyle({ name: "CALLOUT", textHeight: 0.18, arrowSize: 0.18, landing: 0.36, gap: 0.09 });
  d.block("TAG", {}, () => d.circle([0, 0], 0.1).attribute("NUM", [0, 0], { height: 0.1 }));
  d.leader(
    { block: "TAG", attributes: { NUM: "7" } },
    { style: "CALLOUT", at: [2, 2], to: [0, 0] },
  );
  d.leader("TWO", { style: "CALLOUT", at: [2, 12], to: [0, 10], toFarSide: [6, 10] });
  d.leader("NOTE", { style: "CALLOUT", at: [2, 22], to: [0, 20] });
  const dxf = toDXF(d.build());
  const read = await readDXF(dxf, { geometry: true });
  const [block, both, note] = notes(read.model.entities).map((e) => e.handle!);

  for (const [handle, text, why] of [
    [block!, "8", /content is a block/],
    [both!, "X", /both sides/],
    [note!, "", /not left empty/],
    [note!, "{OPEN", /never closed/],
    [note!, "X".repeat(0xffff), /past the most/],
    [note!, "X".repeat(5001), /a line of its note/],
  ] as const) {
    const edit = editOf(dxf, [{ kind: "change", handle, changes: { text } }]);
    const found = lintEdit(edit, read);
    assert.deepEqual(
      found.map((x) => x.rule),
      ["edit-multileader"],
    );
    assert.match(found[0]!.message, why);
    assert.throws(() => editDXF(new TextEncoder().encode(dxf), edit, read), EditError);
  }
});

test("a multileader turned reads back as editedRead says, with a note, an empty one and none", async () => {
  const d = createDrawing();
  d.leaderStyle({ name: "C", textHeight: 0.18, arrowSize: 0.18, landing: 0.36, gap: 0.09 });
  d.leader("PIPE NOTE", { style: "C", at: [2, 2], to: [0, 0] });
  const written = toDXF(d.build());
  // A note of no text, its lines up the sheet: one along X reads as no note does.

  const empty = written
    .replace(/(\r?\n *304\r?\n)PIPE NOTE/, "$1")
    .replace(/(\r?\n *13\r?\n)1(\r?\n *23\r?\n)0\r?\n/, "$10$21\r\n");
  // The content's 290, the first after CONTEXT_DATA{, says it holds a note.

  const none = written.replace(/(CONTEXT_DATA\{[\s\S]*?\r?\n *290\r?\n)1/, "$10");
  assert.ok(empty !== written && none !== written);

  for (const [what, dxf] of [
    ["a note", written],
    ["an empty note", empty],
    ["no note", none],
  ] as const) {
    const bytes = new TextEncoder().encode(dxf);
    const read = await dxfEditor.read(bytes);
    const [leader] = notes(read.model.entities);

    const edit = editOf(dxf, [
      { kind: "move", handles: [leader!.handle!], transform: { about: [0, 0], rotate: 90 } },
    ]);

    const copy = editDXF(bytes, edit, read);

    const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, copy)).filter(
      (c) => !c.passed,
    );

    assert.deepEqual(failed, [], what);
    const [said] = notes(editedRead(read, edit).model.entities);
    assert.deepEqual(
      said!.textDirection,
      { "a note": [0, 1], "an empty note": [-1, 0], "no note": [1, 0] }[what],
      what,
    );
  }
});
