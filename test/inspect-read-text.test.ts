import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, inspectReadText, readDXF, toDXF } from "../src/index.ts";

/** A firm's sheet whose notes touch each other, read back with handles, in entity order. */
async function sheet() {
  const d = createDrawing({ units: "in" });

  d.text([0, 0], "GENERAL NOTES", { height: 6 });
  // The firm's own two notes plot over each other: never the edit's to hear of.
  d.text([0, -10], "1. DIMENSIONS ARE TO THE FACE OF STUD", { height: 4.5 });
  d.text([2, -11], "2. SEE SHEET A-601", { height: 4.5 });
  // What an edit added: one note over the firm's title, one clear of everything.
  d.text([10, 1], "3 TON AIR HANDLER", { height: 4.5 });
  d.text([0, -200], "EQUIPMENT SCHEDULE", { height: 6 });

  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const handles = (read.model.entities ?? []).map((e) => e.handle!);

  return { read, handles };
}

test("a read file's text is judged by handle: what an edit adds hears of landing on the firm's, never the firm's own", async () => {
  const { read, handles } = await sheet();
  const [title, , , added, clear] = handles;

  const found = inspectReadText(read, { handles: new Set([added!, clear!]) });

  assert.deepEqual(
    found.map((w) => [w.rule, w.handle, w.otherHandle].sort()),
    [["text-overlaps-text", added, title].sort()],
  );

  // Without handles every text is judged, the firm's two notes among them.
  assert.ok(inspectReadText(read).length > found.length);
  assert.deepEqual(inspectReadText(read, { handles: new Set([clear!]) }), []);
});

test("a leader is judged by handle too: the edit's through the firm's text warns, the firm's own does not", async () => {
  const d = createDrawing({ units: "in" });
  d.leaderStyle({ name: "NOTES", textHeight: 4.5, arrowSize: 2, landing: 4, gap: 2 });
  d.text([0, 0], "GENERAL NOTES", { height: 6 });
  d.text([0, -100], "KEYED NOTES", { height: 6 });
  // The firm's own leader runs through its own text, as firm sheets may.
  d.leader("EXISTING", { style: "NOTES", at: [12, -70], to: [10, -130] });
  // What an edit added: a leader up through the firm's title to a note above it.
  d.leader("NEW AIR HANDLER", { style: "NOTES", at: [12, 30], to: [10, -30] });

  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const [title, keyed, existing, added] = (read.model.entities ?? []).map((e) => e.handle!);

  const found = (handles?: ReadonlySet<string>) =>
    inspectReadText(read, { ...(handles && { handles }) }).map((w) => [
      w.rule,
      w.handle,
      w.otherHandle,
    ]);

  assert.deepEqual(found(new Set([added!])), [["text-crossed-by-leader", title, added]]);
  // The text's handle keeps it too, and the firm's leader is heard of only with every text judged.
  assert.deepEqual(found(new Set([title!])), [["text-crossed-by-leader", title, added]]);
  assert.deepEqual(found(), [
    ["text-crossed-by-leader", title, added],
    ["text-crossed-by-leader", keyed, existing],
  ]);
});

test("an insert's attribute is judged with its insert, and an outline named alone brings no warning about the firm's text", async () => {
  const d = createDrawing({ units: "in" });
  d.block("TAG", {}, () => {
    d.circle([0, 0], 4);
    d.attribute("MARK", [0, 0], { value: "AHU-1", height: 4.5, align: "center", valign: "middle" });
  });
  d.text([-6, -2], "GENERAL NOTES", { height: 6 });
  // A firm's label that runs past the room it starts in.
  d.rect([100, 0], 20, 20);
  d.text([102, 8], "MECHANICAL ROOM", { height: 4.5 });
  // What the edit added or moved: a tag over the firm's title.
  d.insert("TAG", [0, 0], { attributes: { MARK: "AHU-1" } });

  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const [title, room, , tag] = (read.model.entities ?? []).map((e) => e.handle!);

  const rules = (handles: ReadonlySet<string>) =>
    inspectReadText(read, { handles }).map((w) => w.rule);

  assert.ok(title);
  assert.deepEqual(rules(new Set([tag!])), ["text-overlaps-text"]);
  // The room's outline alone: the firm's label leaving it is the label's warning, not the outline's.
  assert.deepEqual(rules(new Set([room!])), []);
});
