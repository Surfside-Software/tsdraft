import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, joinPicture, readDXF, readPicture, toDXF, toSVG } from "../src/index.ts";

const colors = { background: [240, 242, 244], ink: [7, 11, 21] } as const;

test("model colors change index 7 and its background, leaving other colors and paper alone", () => {
  const d = createDrawing();
  d.line([0, 0], [2, 0]);
  d.line([0, 1], [2, 1], { color: 1 });
  d.line([0, 2], [2, 2], { color: [5, 21, 9] });
  d.layout("Sheet", { paper: "ARCH A" }, (s) => {
    s.viewport([1, 1], 5, 5, { ratio: 1, center: [1, 1] });
  });
  const drawing = d.build();
  const before = toSVG(drawing);
  assert.match(before, /stroke="currentColor"/);
  assert.doesNotMatch(before, /data-background/);
  const svg = toSVG(drawing, { margin: 1, ...colors });
  assert.match(
    svg,
    /<rect data-background="" x="-1" y="-3" width="4" height="4" fill="#f0f2f4"\/>/,
  );
  assert.match(svg, /stroke="#070b15"/);
  assert.match(svg, /stroke="#ff0000"/);
  assert.match(svg, /stroke="#051509"/);
  assert.doesNotMatch(svg, /currentColor/);
  assert.equal(toSVG(drawing, { layout: "Sheet", ...colors }), toSVG(drawing, { layout: "Sheet" }));
  assert.equal(toSVG(drawing), before);
});

test("a far view and its read keep the background and visible ink in the same frame", async () => {
  const d = createDrawing();
  const x = 40_000_000;
  d.line([x, 0], [x + 10, 5], { color: 7 });
  const drawing = d.build();
  const read = await readDXF(toDXF(drawing), { geometry: true });
  const options = { view: [x, 0, x + 10, 5], ...colors } as const;
  const picture = readPicture(read, options);
  assert.equal(joinPicture(picture.pieces, picture.defs), picture.svg);
  assert.equal(toSVG(read, options), picture.svg);

  for (const svg of [picture.svg, toSVG(drawing, options)]) {
    assert.match(svg, /viewBox="0 -5 10 5"/);
    assert.match(svg, /data-background="" x="0" y="-5" width="10" height="5"/);
    assert.match(svg, /stroke="#070b15"/);
  }
});

test("wipeouts, paragraphs and leaders use the background unless they specify a mask color", () => {
  const d = createDrawing();
  d.wipeout([
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ]);
  d.paragraph("MASK", { at: [0, 4], height: 1, mask: true });
  d.paragraph("COLOR", { at: [0, 7], height: 1, mask: { color: 3 } });
  d.leaderStyle({ name: "NOTES", textHeight: 1, arrowSize: 0.5, landing: 1, gap: 0.1 });
  d.leader("NOTE", { style: "NOTES", at: [8, 10], to: [2, 6], mask: true });
  const svg = toSVG(d.build(), colors);
  assert.equal(svg.match(/fill="#f0f2f4" stroke="none" data-mask="background"/g)?.length, 3);
  assert.match(svg, /fill="#00ff00" stroke="none" data-part="mask"/);
});

test("screen colors are three whole bytes", () => {
  const drawing = createDrawing().build();
  assert.throws(() => toSVG(drawing, { background: [-1, 0, 0] }), /background.*RGB/);
  assert.throws(() => toSVG(drawing, { ink: [0, 1.5, 255] }), /ink.*RGB/);
  assert.throws(() => toSVG(drawing, { ink: [0, 1, 256] }), /ink.*RGB/);
  // @ts-expect-error: a color is an RGB tuple.
  assert.throws(() => toSVG(drawing, { background: "#fff" }), /background.*RGB/);
});
