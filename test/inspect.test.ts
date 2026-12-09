import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDrawing,
  inspectText,
  measureText,
  pictureDrawing,
  readDXF,
  toDXF,
  type Block,
  type Drawing,
  type Entity,
  type Leader,
  type Point,
} from "../src/index.ts";
import { isString } from "../src/guards.ts";
import {
  inspectTextConcerning,
  inspectWithin,
  type TextConcerns,
  type TextWarning,
} from "../src/inspect.ts";
import { hasKey, wrong } from "./values.ts";
import { timeLimit } from "./time-limit.ts";

/** Each warning as its rule, its text and what it names beside it. */
const found = (drawing: Drawing, options?: Parameters<typeof inspectText>[1]) =>
  inspectText(drawing, options).map((w) => [
    w.rule,
    w.attribute ?? w.entity,
    w.other?.attribute ?? w.other?.id ?? w.other?.entity,
  ]);

test("two texts that plot over each other get one warning, on the later one", () => {
  const d = createDrawing();
  d.text([0, 0], "FIRST FLOOR", { height: 1 });
  d.text([4, 0.5], "PLAN", { height: 1, id: "plan" });
  // Turned across both.
  d.text([3, -2], "GRID", { height: 1, rotation: 90 });
  const [warning, crossing] = inspectText(d.build());
  assert.deepEqual(
    [warning!.rule, warning!.severity, warning!.entity, warning!.id, warning!.other],
    ["text-overlaps-text", "warning", 1, "plan", { entity: 0 }],
  );
  assert.match(warning!.message, /^Text "PLAN" plots over text "FIRST FLOOR"\. /);
  // The box holds both texts, from the start of the first to its end and up to the second's top.
  const { length } = measureText({ value: "FIRST FLOOR", height: 1 });
  assert.deepEqual(warning!.bounds, { min: [0, 0], max: [Number(length.toFixed(6)), 1.5] });
  // The earliest text it crosses is the one named.
  assert.deepEqual([crossing!.entity, crossing!.other], [2, { entity: 0 }]);
  assert.equal(inspectText(d.build()).length, 2);
});

test("texts that only come near each other are not warned about", () => {
  const d = createDrawing();
  // Notes at the usual spacing, a tail of one line over the capitals of the next.
  d.text([0, 3], "1. Paging gypsy jugs", { height: 1 });
  d.text([0, 1.5], "2. SECOND NOTE", { height: 1 });
  d.text([0, 0], "3. THIRD NOTE", { height: 1 });
  // An underline, a text that starts where another ends, and one that touches by a hair.
  d.line([0, -0.2], [12, -0.2]);
  const { length } = measureText({ value: "3. THIRD NOTE", height: 1 });
  d.text([length, 0], "ON", { height: 1 });
  d.text([0, 3.95], "HAIR", { height: 1 });
  // A text with nothing to draw, over another.
  d.text([0, 0], "   ", { height: 1 });
  d.text([0, 0], "", { height: 1 });
  // Two turned texts side by side, whose upright boxes overlap.
  d.text([20, 0], "ALONG A WALL", { height: 1, rotation: 45 });
  d.text([22, 0], "ALONG A WALL", { height: 1, rotation: 45 });
  assert.deepEqual(found(d.build()), []);
});

test("a text on a layer that does not draw is left out, as toSVG leaves it out", () => {
  const d = createDrawing();
  d.text([0, 0], "SHOWN", { height: 1 });
  d.layer("OFF", { color: 1, off: true }, () => d.text([0, 0], "OFF", { height: 1 }));
  d.layer("FROZEN", { color: 1, frozen: true }, () => d.text([0, 0], "FROZEN", { height: 1 }));
  d.layer("NOPLOT", { color: 1, plot: false }, () => d.text([0, 0], "NOPLOT", { height: 1 }));
  assert.deepEqual(found(d.build()), []);
  assert.deepEqual(found(d.build(), { drawNoPlot: true }), [["text-overlaps-text", 3, 0]]);
});

test("a note of a cover sheet that runs past the border it starts in is warned about", () => {
  // The cover sheet's frame, in inches: the trim line, the border and the title strip's line.
  const cover = (lines: readonly string[]): Drawing => {
    const d = createDrawing({ units: "in" });
    d.rect([0, 0], 36, 24, { id: "trim" });
    d.rect([1.5, 0.5], 34, 23, { id: "border" });
    d.line([32.5, 0.5], [32.5, 23.5]);
    lines.forEach((line, i) => d.text([17.5, 21.55 - i * 0.32], line, { height: 3 / 16 }));

    return d.build();
  };

  // The notes were broken for 0.6 of the height per character, 127 to a line.
  const long = "1. " + "ALL WORK SHALL CONFORM TO THE CODE. ".repeat(4).slice(0, 122);
  assert.equal(long.length, 125);
  const [warning, ...rest] = inspectText(cover([long, "SHORT SECOND."]));
  assert.deepEqual(rest, []);
  assert.deepEqual(
    [warning!.rule, warning!.entity, warning!.other],
    ["text-leaves-boundary", 3, { entity: 1, id: "border" }],
  );
  assert.match(warning!.message, /starts inside a closed polyline and runs past it\./);
  // The line plots more than 23 inches long, from 17.5 to past the border at 35.5.
  assert.ok(warning!.bounds!.max[0] > 40);
  assert.deepEqual(warning!.bounds!.min, [17.5, 21.55]);

  // Broken by the length the text plots at, the notes stay inside.
  const lines: string[] = [];

  for (const word of long.split(" ")) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;

    if (lines.length > 0 && measureText({ value: longer, height: 3 / 16 }).length <= 32 - 17.5) {
      lines[lines.length - 1] = longer;
    } else lines.push(word);
  }

  assert.ok(lines.length > 1);
  assert.deepEqual(found(cover(lines)), []);
});

test("the boundary is the smallest closed polyline around the text's point, concave or not", () => {
  const d = createDrawing();
  d.rect([0, 0], 100, 100, { id: "sheet" });
  d.rect([10, 10], 5, 2, { id: "cell" });
  // In the cell, and out of it, though well inside the sheet.
  d.text([10.5, 10.5], "FITS", { height: 1 });
  d.text([10.5, 10.5], "DOES NOT FIT", { height: 1, id: "wide" });
  // A point on the outline is inside it. This one starts on the cell's left side.
  d.text([10, 10.5], "ON THE LINE AND OUT", { height: 1, id: "edge" });
  // Past the outline by less than a tenth of the height.
  d.rect([30, 10], 4.05 - 1 / 3, 2);
  d.text([30, 10.5], "ABCD", { height: 1 });
  // A room shaped like a U. A label across the gap between its arms has all four corners in
  // the room.
  d.polyline(
    [
      [50, 0],
      [70, 0],
      [70, 20],
      [62, 20],
      [62, 5],
      [58, 5],
      [58, 20],
      [50, 20],
    ],
    true,
    { id: "room" },
  );
  d.text([51, 2], "LOW IN THE ROOM", { height: 1 });
  d.text([51, 10], "ACROSS THE GAP", { height: 1, id: "gap" });
  // An open polyline and a text outside every outline bound nothing.
  d.polyline(
    [
      [200, 0],
      [201, 0],
      [201, 1],
    ],
    false,
  );
  d.text([200.5, 0.2], "LONG ENOUGH TO LEAVE", { height: 1 });
  const warnings = inspectText(d.build()).filter((w) => w.rule === "text-leaves-boundary");
  assert.deepEqual(
    warnings.map((w) => [w.id, w.other?.id]),
    [
      ["wide", "cell"],
      ["edge", "cell"],
      ["gap", "room"],
    ],
  );
});

test("an insert's texts and outlines count where it puts them, each named by its insert", () => {
  const d = createDrawing();
  d.block("FIELD", {}, () => {
    d.rect([0, 0], 6, 1);
    d.text([0.2, 0.6], "NAME", { height: 0.2 });
    d.attribute("VALUE", [0.2, 0.2], { value: "", height: 0.25 });
    d.attribute("NOTE", [0.2, 0.2], { value: "", height: 0.25 });
  });
  d.insert("FIELD", [0, 0], { attributes: { VALUE: "SHORT" } });
  d.insert("FIELD", [0, 5], {
    id: "long",
    scale: [2, 2],
    rotation: 90,
    attributes: { VALUE: "A VALUE TOO LONG FOR ITS FIELD" },
  });
  d.insert("FIELD", [20, 0], { attributes: { VALUE: "TWICE", NOTE: "TWICE" } });
  const warnings = inspectText(d.build());
  assert.deepEqual(
    warnings.map((w) => [w.rule, w.entity, w.attribute, w.id, w.other]),
    [
      ["text-leaves-boundary", 1, "VALUE", "long", { entity: 1, id: "long" }],
      ["text-overlaps-text", 2, "NOTE", undefined, { entity: 2, attribute: "VALUE" }],
    ],
  );
  assert.match(warnings[0]!.message, /^Attribute "VALUE" "A VALUE TOO LONG FOR ITS FIELD" starts/);
  // The box is where the turned insert draws the attribute: up from its point at -0.4, 5.4.
  assert.deepEqual(warnings[0]!.bounds!.min, [-0.9, 5.4]);
  assert.equal(warnings[0]!.bounds!.max[0], -0.4);
});

test("a leaning text may reach past an outline's top by a tenth of its height", () => {
  // Its capitals' top past the outline's top by 0.06, at any lean.
  for (const obliqueAngle of [0, 85]) {
    const d = createDrawing();
    d.rect([-2, -2], 32, 3);
    d.text([1, 0.06], "A", { height: 1, style: { name: "S", font: "Arial", obliqueAngle } });
    assert.deepEqual(found(d.build()), [], `oblique ${obliqueAngle}`);
  }
});

test("a leaning text rotated along an upright frame and the paper does not warn early", () => {
  const measured = measureText({
    value: "ABCDEFGHIJ",
    height: 1,
    font: "Arial",
    obliqueAngle: 60,
    rotation: 60,
  });

  const x = 36 - 0.03 - Math.max(...measured.corners.map((corner) => corner[0]));
  const d = createDrawing();
  d.layout("A-1", { paper: "ARCH D" }, () => {
    d.rect([0, 0], 36, 24);
    d.text([x, 12], "ABCDEFGHIJ", {
      height: 1,
      rotation: 60,
      style: { name: "S", font: "Arial", obliqueAngle: 60 },
    });
  });

  assert.deepEqual(found(d.build()), []);
});

test("a leaning text past an upright frame and the paper is warned about", () => {
  for (const obliqueAngle of [85, -85]) {
    const measured = measureText({ value: "AB", height: 1, font: "Arial", obliqueAngle });
    const xs = measured.corners.map((corner) => corner[0]);
    // Half a height past the upright edge, whatever the letters' widths.
    const x = obliqueAngle > 0 ? 36.5 - Math.max(...xs) : -0.5 - Math.min(...xs);
    const d = createDrawing();
    d.layout("A-1", { paper: "ARCH D" }, () => {
      d.rect([0, 0], 36, 24);
      d.text([x, 12], "AB", {
        height: 1,
        style: { name: "S", font: "Arial", obliqueAngle },
      });
    });
    assert.deepEqual(
      found(d.build()),
      [
        ["text-leaves-boundary", 1, 0],
        ["text-off-paper", 1, undefined],
      ],
      `oblique ${obliqueAngle}`,
    );
  }
});

test("a text off the paper of a layout is warned about, and each space is checked by itself", () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "MODEL", { height: 1 });
  d.text([-500, 0], "FAR FROM ANY PAPER", { height: 1 });
  d.layout("A-1", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 20, 20, { center: [0, 0], ratio: 12 });
    // Over where the viewport shows the model's text, which is no overlap on the paper.
    d.text([11, 11], "SHEET", { height: 0.25 });
    d.text([33, 23.9], "OFF THE TOP", { height: 0.25, id: "top" });
    d.text([34, 12], "OFF THE SIDE", { height: 0.25, id: "side" });
    // A lean of a third of the height over the edge is past the tolerance.
    d.text([35.9, 2], "I", {
      height: 1,
      style: { name: "LEAN", font: "txt.shx", obliqueAngle: 30 },
    });
    d.text([36.02, 5], "I", {
      height: 1,
      style: { name: "NARROW", font: "txt.shx", widthFactor: 0.1 },
      id: "narrow",
    });
    d.text([35, 5], "IN", { height: 0.25 });
  });
  const warnings = inspectText(d.build());
  assert.deepEqual(
    warnings.map((w) => [w.rule, w.layout, w.entity, w.id]),
    [
      ["text-off-paper", "A-1", 1, "top"],
      ["text-off-paper", "A-1", 2, "side"],
      ["text-off-paper", "A-1", 3, undefined],
      ["text-off-paper", "A-1", 4, "narrow"],
    ],
  );
  assert.match(warnings[0]!.message, /runs off the paper of layout "A-1", which is 36 by 24$/);
});

/** A drawing with the leader style `NOTES`, its notes as tall as the tests' texts. */
const noted = () => {
  const d = createDrawing();
  d.leaderStyle({ name: "NOTES", textHeight: 1, arrowSize: 0.5, landing: 1, gap: 0.5 });

  return d;
};

test("a leader whose shaft passes through a text warns, a multileader's and an old leader's alike", () => {
  const d = noted();
  d.text([0, 0], "GENERAL NOTES", { height: 1, id: "notes" });
  // From below the text, up through it to where its own note starts, clear of the text.
  d.leader("SEE DETAIL", { style: "NOTES", at: [5, 4], to: [3, -3], id: "callout" });
  const built = d.build();
  const [warning, ...rest] = inspectText(built);

  assert.deepEqual(rest, []);
  assert.deepEqual(
    [warning!.rule, warning!.entity, warning!.id, warning!.other],
    ["text-crossed-by-leader", 0, "notes", { entity: 1, id: "callout" }],
  );
  assert.equal(
    warning!.message,
    'A leader passes through text "GENERAL NOTES". Move the text or the leader',
  );
  // The bounds hold the text and the piece of the shaft through it, up to the landing.
  const { length } = measureText({ value: "GENERAL NOTES", height: 1 });
  assert.equal(warning!.bounds!.min[0], 0);
  assert.ok(warning!.bounds!.min[1] < 0);
  assert.deepEqual(warning!.bounds!.max, [Number(length.toFixed(6)), 4]);

  // A leader as a file's old LEADER is read: a shaft and no note of its own.
  const old: Drawing = {
    ...built,
    entities: [
      built.entities[0]!,
      { kind: "leader", layer: "0", style: "NOTES", at: [5, 4], shafts: [[[3, -3]]] },
    ],
  };

  assert.deepEqual(found(old), [["text-crossed-by-leader", 0, 1]]);
});

test("a leader that points its tip into a text, or bends to it, does not warn", () => {
  const d = noted();
  d.text([0, 0], "GENERAL NOTES", { height: 1 });
  d.leader("THIS NOTE", { style: "NOTES", at: [5, 4], to: [2, 0.5] });
  // A shaft that bends below the text on its way up into it.
  d.leader("THAT NOTE", {
    style: "NOTES",
    at: [12, -4],
    to: [
      [
        [3, 0.5],
        [3, -2],
      ],
    ],
  });
  assert.deepEqual(found(d.build()), []);
});

test("a leader never warns against its own note, but would against a text where it is", () => {
  const d = noted();
  // The shaft comes back from past the note's far end, through the note, to the landing.
  d.leader("LONG NOTE TEXT", { style: "NOTES", at: [0, 0], to: [30, 0.2], side: "right" });
  assert.deepEqual(found(d.build()), []);

  // A text where that note is, and a leader along the same line with its note on the other side.
  const e = noted();
  e.text([1.5, -0.5], "LONG NOTE TEXT", { height: 1 });
  e.leader("NOTE", { style: "NOTES", at: [0, 0], to: [30, 0.2], side: "left" });
  assert.deepEqual(found(e.build()), [["text-crossed-by-leader", 0, 1]]);
});

test("a leader that points anywhere into a paragraph, or within a tenth of its height of it, warns of none of its lines", () => {
  // Lines from y -1 to 0, -2.67 to -1.67 and -4.33 to -3.33, as wide as 9 and more.
  const crossed = (tip: Point) => {
    const d = noted();
    d.paragraph("FIRST LINE\\PSECOND LINE\\PTHIRD LINE", { at: [0, 0], height: 1 });
    // Up from the tip, through every line above it, to a note clear of the paragraph.
    d.leader("NOTE", { style: "NOTES", at: [6, 6], to: tip });

    return found(d.build());
  };

  // On the second line, on the third, between the first two, and just below the last.
  assert.deepEqual(crossed([4, -2.2]), []);
  assert.deepEqual(crossed([4, -3.8]), []);
  assert.deepEqual(crossed([4, -1.3]), []);
  assert.deepEqual(crossed([4, -4.38]), []);
  // A quarter of the height below it, the leader passes through all three.
  assert.deepEqual(crossed([4, -4.6]), [
    ["text-crossed-by-leader", 0, 1],
    ["text-crossed-by-leader", 0, 1],
    ["text-crossed-by-leader", 0, 1],
  ]);
});

test("a tip within a tenth of the height above a leaning text's top points at it, wherever along the top", () => {
  const crossed = (tip: Point, at: Point = [20, -20]) => {
    const d = noted();
    // Its top runs from 37.32 to 83.99 at 10, its start leaning 75 degrees.
    d.text([0, 0], "LABEL", {
      height: 10,
      style: { name: "LEAN", font: "txt.shx", obliqueAngle: 75 },
    });
    // From the tip through the text, to a note well clear of it.
    d.leader("NOTE", { style: "NOTES", at, to: tip });

    return found(d.build());
  };

  // Straight above the top's start by 0.9, and by 1.2.
  assert.deepEqual(crossed([37.8, 10.9]), []);
  assert.deepEqual(crossed([37.8, 11.2]), [["text-crossed-by-leader", 0, 1]]);
  // Inside it by its leaning start, which the grown box, its sides leaning less, leaves out.
  assert.deepEqual(crossed([1.5, 0.1], [100, 12]), []);
});

test("a leader with a note of its own that ends in another text warns, an old leader that ends there does not", () => {
  const d = noted();
  d.text([4, 0], "GENERAL NOTES", { height: 1 });
  // Up into the text from below, to a landing whose note is to the left, clear of it.
  d.leader("NOTE", { style: "NOTES", at: [5, 0.5], to: [5, -5], side: "left" });
  const built = d.build();
  assert.deepEqual(found(built), [["text-crossed-by-leader", 0, 1]]);

  // A file's old LEADER ends at the text it names.
  const old: Drawing = {
    ...built,
    entities: [
      built.entities[0]!,
      { kind: "leader", layer: "0", style: "NOTES", at: [5, 0.5], shafts: [[[5, -5]]] },
    ],
  };

  assert.deepEqual(found(old), []);
});

test("a leader that only grazes a text, by less than a tenth of its height, does not warn", () => {
  const { length } = measureText({ value: "GENERAL NOTES", height: 1 });

  const crossed = (y: number) => {
    const d = noted();
    d.text([0, 0], "GENERAL NOTES", { height: 1 });
    // Level along the text, from before its start to past its end.
    d.leader("NOTE", { style: "NOTES", at: [length + 5, y], to: [-5, y] });

    return found(d.build());
  };

  // Into the top of its capitals by a twentieth of its height, and along its baseline.
  assert.deepEqual(crossed(0.95), []);
  assert.deepEqual(crossed(0), []);
  assert.deepEqual(crossed(-0.05), []);
  // By three twentieths it passes through.
  assert.deepEqual(crossed(0.85), [["text-crossed-by-leader", 0, 1]]);
});

test("a leader whose content is a block draws its far root from past the block, and is checked along it", () => {
  const d = noted();
  // A tag bubble 6 across, of linework alone.
  d.block("TAG", {}, () => d.circle([0, 0], 3));
  // Clear of the far root as drawn, but across the line it would take from where a note would end.
  d.text([3.5, 4], "AB", { height: 1, id: "clear" });
  // Across the far root as drawn, from above straight down to past the bubble's far side.
  d.text([6, 10], "WIDE LABEL", { height: 1, id: "crossed" });
  d.leader(
    { block: "TAG" },
    { style: "NOTES", at: [0, 0], to: [-5, -5], toFarSide: [8, 20], side: "right", id: "tag" },
  );
  const built = d.build();
  assert.deepEqual(found(built), [["text-crossed-by-leader", 1, "tag"]]);
});

test("a leader whose content is a block is checked along its far root after a round trip", async () => {
  const d = noted();
  d.block("TAG", {}, () => d.circle([0, 0], 3));
  d.text([3.5, 4], "AB", { height: 1 });
  d.text([6, 10], "WIDE LABEL", { height: 1 });
  d.leader(
    { block: "TAG" },
    { style: "NOTES", at: [0, 0], to: [-5, -5], toFarSide: [8, 20], side: "right" },
  );
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const warnings = inspectText(pictureDrawing(read).drawing);
  assert.deepEqual(
    warnings.map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-crossed-by-leader", 1, 2]],
  );
});

test("a read layout on a paper of its own size warns off the paper as one of the stock papers does", async () => {
  const d = createDrawing({ units: "in" });
  d.layout("A-1", { paper: "ARCH D" }, () => {
    d.text([33, 23.9], "OFF THE TOP", { height: 0.25 });
    d.text([10, 10], "ON THE SHEET", { height: 0.25 });
  });
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  const warned = (r: typeof read) =>
    inspectText(pictureDrawing(r).drawing).map((w) => [w.rule, w.layout, w.entity]);

  assert.deepEqual(warned(read), [["text-off-paper", "A-1", 0]]);

  // The plotter's own media of the same size, which no stock paper names.
  const custom = {
    ...read,
    layouts: read.layouts.map((l) => ({
      ...l,
      media: "PLOTTER_36X24",
      paperSize: [914.4, 609.6] as const,
      paperUnits: 0,
      plotRotation: 0,
    })),
  };

  assert.deepEqual(warned(custom), [["text-off-paper", "A-1", 0]]);
});

/** The warnings `inspectTextConcerning` makes when it is concerned with the entities given, by index. */
const concerning = (drawing: Drawing, ...entities: number[]) =>
  inspectTextConcerning(drawing, {}, (_, at) => entities.includes(at.entity)).map((w) => [
    w.rule,
    w.entity,
    w.other?.entity,
  ]);

test("a leader that concerns the caller is named through a text an earlier leader crosses too", () => {
  const d = noted();
  d.text([0, 0], "GENERAL NOTES", { height: 1 });
  // The firm's leader through the text, and the edit's, later, through it too.
  d.leader("EXISTING", { style: "NOTES", at: [5, 4], to: [3, -3], side: "left" });
  d.leader("ADDED", { style: "NOTES", at: [12, 8], to: [9, -3], side: "right" });
  const built = d.build();

  assert.deepEqual(found(built), [["text-crossed-by-leader", 0, 1]]);
  assert.deepEqual(concerning(built, 2), [["text-crossed-by-leader", 0, 2]]);
  // A text that concerns it hears of each leader through it.
  assert.deepEqual(concerning(built, 0), [
    ["text-crossed-by-leader", 0, 1],
    ["text-crossed-by-leader", 0, 2],
  ]);
  assert.deepEqual(concerning(built, 1), [["text-crossed-by-leader", 0, 1]]);
});

test("a text that concerns the caller is named by a later text that overlaps an earlier one too", () => {
  const d = createDrawing();
  d.text([0, 0], "FIRST", { height: 1 });
  // What an edit moved, clear of the first, and the firm's label over both.
  d.text([6, 0], "MOVED", { height: 1 });
  d.text([3, 0.5], "LABEL", { height: 1 });
  const built = d.build();

  assert.deepEqual(found(built), [["text-overlaps-text", 2, 0]]);
  assert.deepEqual(concerning(built, 1), [["text-overlaps-text", 2, 1]]);
  assert.deepEqual(concerning(built, 2), [
    ["text-overlaps-text", 2, 0],
    ["text-overlaps-text", 2, 1],
  ]);
  // Two texts that concern nobody are not held against each other.
  assert.deepEqual(concerning(built), []);
});

test("a text that concerns the caller gets a warning for each text it overlaps and each leader through it", () => {
  const d = noted();
  d.text([0, 0], "FIRST", { height: 1 });
  d.text([10, 0], "SECOND", { height: 1 });
  // An edit lengthened this one: it overlapped the first, and now reaches the second too.
  d.text([3, 0.5], "LENGTHENED LABEL", { height: 1 });
  // Two leaders up through it, each to a note above.
  d.leader("ONE", { style: "NOTES", at: [6, 6], to: [5, -3], side: "left" });
  d.leader("TWO", { style: "NOTES", at: [9.5, 12], to: [8.5, -3], side: "right" });
  const built = d.build();

  assert.deepEqual(found(built), [
    ["text-overlaps-text", 2, 0],
    ["text-crossed-by-leader", 2, 3],
  ]);

  assert.deepEqual(concerning(built, 2), [
    ["text-overlaps-text", 2, 0],
    ["text-overlaps-text", 2, 1],
    ["text-crossed-by-leader", 2, 3],
    ["text-crossed-by-leader", 2, 4],
  ]);

  // A text that does not concern it hears of each that does.
  assert.deepEqual(concerning(built, 0, 1, 4), [
    ["text-overlaps-text", 2, 0],
    ["text-overlaps-text", 2, 1],
    ["text-crossed-by-leader", 2, 4],
  ]);
});

test("the outline of a leader's block is paid for, however many blocks share what it holds", () => {
  const built = noted().build();
  let reads = 0;
  const points = Array.from({ length: 16_000 }, (_, i): Point => [i, i % 2]);

  // Every block's polyline is this one list, which counts each item read.
  const counted: Point[] = new Proxy(points, {
    get: (t, k) => {
      if (isString(k)) reads++;

      return hasKey(t, k) ? t[k] : undefined;
    },
  });

  const blocks = Array.from({ length: 64 }, (_, i): Block => ({
    name: `TAG${i}`,
    base: [0, 0],
    entities: [{ kind: "polyline", layer: "0", points: counted, closed: false }],
  }));

  const drawing: Drawing = {
    ...built,
    blocks,
    entities: blocks.map((b, i) => ({
      kind: "leader",
      layer: "0",
      style: "NOTES",
      block: b.name,
      at: [i * 100, 0],
      shafts: [[[i * 100 - 5, -5]]],
    })),
  };

  const warned = inspectWithin(drawing, {}, 1000).map((w) => w.rule);
  assert.deepEqual(warned, ["text-check-capped"]);
  assert.ok(reads < points.length, `${reads} items read`);
});

test("the outline of a leader's block pays for a nested block's list before it reads it", () => {
  const built = noted().build();
  let reads = 0;

  const lines = Array.from({ length: 16_000 }, (_, i): Entity => ({
    kind: "line",
    layer: "0",
    from: [i, 0],
    to: [i, 1],
  }));

  const counted: Entity[] = new Proxy(lines, {
    get: (t, k) => {
      if (isString(k) && k !== "length") reads++;

      return hasKey(t, k) ? t[k] : undefined;
    },
  });

  /** The items of the list one check reads, of a leader that places `TAG` or one with a note. */
  const readBy = (placed: boolean) => {
    const leader: Leader = {
      kind: "leader",
      layer: "0",
      style: "NOTES",
      at: [0, 0],
      shafts: [[[-5, -5]]],
    };

    const drawing: Drawing = {
      ...built,
      blocks: [
        {
          name: "TAG",
          base: [0, 0],
          entities: [{ kind: "insert", layer: "0", block: "LONG", at: [0, 0] }],
        },
        { name: "LONG", base: [0, 0], entities: counted },
      ],
      entities: [placed ? { ...leader, block: "TAG" } : { ...leader, text: ["NOTE"] }],
    };

    reads = 0;
    const rules = inspectWithin(drawing, {}, 1).map((w) => w.rule);

    return { rules, reads };
  };

  // The walk reads the blocks once whatever it checks; the outline, with no room, reads none of
  // the nested list, where it read 4,097 of it.
  const placed = readBy(true);
  assert.deepEqual(placed.rules, ["text-check-capped"]);
  assert.equal(placed.reads, readBy(false).reads);
});

test("the linework under a text is walked through every insert within the limit, and says where it stopped", () => {
  const d = noted();
  d.block("HATCH", {}, () => {
    for (let i = 0; i < 1000; i++) d.line([i, 0], [i, 1]);
  });

  // Each over the text, so none is passed over by its box.
  for (let i = 0; i < 1000; i++) d.insert("HATCH", [0, 0]);
  d.text([0.5, 0], "ADDED", { height: 1 });
  const built = d.build();

  const rules = (most: number) =>
    inspectWithin(built, {}, most, (_, at) => at.entity === 1000, { linework: {} }).map(
      (w) => w.rule,
    );

  const started = performance.now();
  assert.deepEqual(rules(1_000_000), ["text-check-capped"]);
  assert.ok(performance.now() - started < timeLimit(2000));
});

/** The warnings of `text-over-linework` for the texts of the entities given, by index. */
const overLinework = (drawing: Drawing, most: number, ...entities: number[]): TextWarning[] =>
  inspectWithin(drawing, {}, most, (_, at) => entities.includes(at.entity), { linework: {} });

test("a text is held against an arc as an arc, however large, not as chords of it", () => {
  const d = createDrawing();
  d.circle([0, 0], 1000);
  // On the circle, 5.625 degrees round, and under where a chord of a 32-sided circle would be.
  d.text([993, 97.5], "LABEL", { height: 1 });
  d.text([989.6, 97.5], "AB", { height: 1 });
  const built = d.build();

  assert.deepEqual(
    overLinework(built, Infinity, 1).map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-over-linework", 1, 0]],
  );
  assert.deepEqual(overLinework(built, Infinity, 2), []);
});

test("the linework under a text is paid for a point at a time, and stops at the limit", () => {
  const d = createDrawing();

  for (let i = 0; i < 40; i++) d.circle([i * 1000 + 5000, 0], 100);
  d.text([0, 0], "ADDED", { height: 1 });
  const built = d.build();

  assert.deepEqual(
    overLinework(built, 1, 40).map((w) => w.rule),
    ["text-check-capped"],
  );
  assert.deepEqual(overLinework(built, Infinity, 40), []);
});

test("two old leaders with no note and no arrowhead cross unless they meet within a thousandth of a shaft's length of an end", () => {
  const d = createDrawing();
  d.leaderStyle({ name: "BARE", textHeight: 1, arrowSize: 0, landing: 0, gap: 0 });
  const built = d.build();

  const crossing = (x: number) =>
    found({
      ...built,
      entities: [
        { kind: "leader", layer: "0", style: "BARE", at: [10, 0], shafts: [[[0, 0]]] },
        { kind: "leader", layer: "0", style: "BARE", at: [x, 5], shafts: [[[x, -5]]] },
      ],
    });

  // A twentieth from the first's tip, and a two-hundredth.
  assert.deepEqual(crossing(0.05), [["leader-crosses-leader", 1, 0]]);
  assert.deepEqual(crossing(0.005), []);
});

test("a firm's crowd of leaders and notes costs nothing near each other when only an added text concerns", () => {
  const d = noted();

  // Leaders fanned from one note to tips a hair apart, every shaft near every other.
  for (let i = 0; i < 6000; i++)
    d.leader("N", { style: "NOTES", at: [10, 10], to: [0, i * 0.001] });
  d.line([90, 100.5], [130, 100.5]);
  d.text([100, 100], "ADDED", { height: 1 });
  const built = d.build();
  const started = performance.now();

  assert.deepEqual(
    overLinework(built, 16_000_000, 6001).map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-over-linework", 6001, 6000]],
  );
  assert.ok(performance.now() - started < timeLimit(5000));
});

test("a huge block far from the texts judged is not walked, and the linework waits for every space's other checks", () => {
  const d = createDrawing({ units: "in" });
  d.text([0, 0], "ADDED", { height: 1 });
  d.layout("A-1", { paper: "ARCH D" }, () => {
    d.text([2, 2], "FIRST", { height: 0.25 });
    d.text([2.3, 2.05], "SECOND", { height: 0.25 });
  });
  const built = d.build();
  const line: Entity = { kind: "line", layer: "0", from: [100_000, 0], to: [100_001, 0] };

  const drawing: Drawing = {
    ...built,
    blocks: [
      { name: "BIG", base: [0, 0], entities: Array.from({ length: 1_100_000 }, () => line) },
    ],
    entities: [...built.entities, { kind: "insert", layer: "0", block: "BIG", at: [0, 0] }],
  };

  const rules = inspectWithin(drawing, {}, 16_000_000, () => true, { linework: {} }).map((w) => [
    w.rule,
    w.layout,
  ]);

  assert.deepEqual(rules, [["text-overlaps-text", "A-1"]]);
});

test("bulged polylines placed many times over a text cost time only for what they are charged", () => {
  const d = createDrawing();
  const points = Array.from({ length: 10_000 }, (_, i): Point => [i * 0.01, (i % 2) * 0.01]);

  d.block("WAVY", {}, () => d.polyline(points, false, { bulges: points.slice(1).map(() => 0.9) }));

  for (let i = 0; i < 300; i++) d.insert("WAVY", [-1, 0]);
  d.text([0, 0], "ADDED", { height: 1 });
  const built = d.build();
  const started = performance.now();

  assert.deepEqual(
    overLinework(built, 400_000, 300).map((w) => w.rule),
    ["text-check-capped"],
  );
  assert.ok(performance.now() - started < timeLimit(1000), `${performance.now() - started} ms`);
});

test("a text with a mask behind it hides the linework under it", () => {
  const d = createDrawing();
  d.line([-5, 0.5], [20, 0.5]);
  d.line([-5, 5.5], [20, 5.5]);
  d.paragraph("MASKED", { at: [0, 1], height: 1, mask: true });
  d.paragraph("BARE", { at: [0, 6], height: 1 });
  const built = d.build();

  assert.deepEqual(overLinework(built, Infinity, 2), []);
  assert.deepEqual(
    overLinework(built, Infinity, 3).map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-over-linework", 3, 1]],
  );
});

test("the rules about a text alone warn only for a text that concerns the caller, on its space", () => {
  const d = createDrawing({ units: "in" });
  d.rect([0, 0], 4, 2);
  d.text([0.5, 0.5], "PAST THE ROOM", { height: 1 });
  d.layout("A-1", { paper: "ARCH D" }, () => d.text([33, 23.9], "OFF THE TOP", { height: 0.25 }));
  const built = d.build();
  const asked: [string | undefined, number][] = [];

  const concerns: TextConcerns = (layout, at) => {
    asked.push([layout, at.entity]);

    return layout === undefined ? at.entity === 0 : false;
  };

  assert.deepEqual(inspectTextConcerning(built, {}, concerns), []);
  assert.deepEqual(asked, [
    [undefined, 1],
    ["A-1", 0],
  ]);
  assert.deepEqual(concerning(built, 0, 1), [
    ["text-leaves-boundary", 1, 0],
    ["text-off-paper", 0, undefined],
  ]);
});

test("two leaders whose shafts cross warn once, on the later, around where they cross", () => {
  const d = noted();
  // Up to the right, and up to the left across it, at 5, 5.
  d.leader("RIGHT", { style: "NOTES", at: [10, 10], to: [0, 0], side: "right" });
  d.leader("LEFT", { style: "NOTES", at: [0, 10], to: [10, 0], side: "left", id: "left" });
  const [warning, ...rest] = inspectText(d.build());

  assert.deepEqual(rest, []);
  assert.deepEqual(
    [warning!.rule, warning!.entity, warning!.id, warning!.other],
    ["leader-crosses-leader", 1, "left", { entity: 0 }],
  );
  assert.equal(
    warning!.message,
    "A leader crosses another leader. Move or bend one of them so they do not cross",
  );
  // A text height of 1 around the crossing.
  assert.deepEqual(warning!.bounds, { min: [4, 4], max: [6, 6] });
});

test("two leaders that meet at their ends, or two roots of one leader, do not warn", () => {
  const d = noted();
  d.leader("RIGHT", { style: "NOTES", at: [10, 10], to: [0, 0], side: "right" });
  // Its tip on the first's tip, and another's tip on the first's shaft.
  d.leader("UP", { style: "NOTES", at: [0, 10], to: [0, 0], side: "left" });
  d.leader("AT", { style: "NOTES", at: [10, 3], to: [5, 5], side: "right" });
  assert.deepEqual(found(d.build()), []);

  // One leader whose second root crosses its first.
  const e = noted();
  e.leader("TWO ROOTS", {
    style: "NOTES",
    at: [10, 10],
    to: [
      [[0, 0]],
      [
        [8, -2],
        [2, 6],
      ],
    ],
  });
  assert.deepEqual(found(e.build()), []);
});

test("with concerns, only a pair of crossing leaders one of which concerns the caller warns", () => {
  const d = noted();
  d.leader("A", { style: "NOTES", at: [10, 10], to: [0, 0], side: "right" });
  // Across the first at 5, 5, and across it again further up, clear of the second.
  d.leader("B", { style: "NOTES", at: [0, 10], to: [10, 0], side: "left" });
  d.leader("C", { style: "NOTES", at: [14, 4], to: [6, 9], side: "right" });
  const built = d.build();

  assert.deepEqual(found(built), [
    ["leader-crosses-leader", 1, 0],
    ["leader-crosses-leader", 2, 0],
  ]);
  assert.deepEqual(concerning(built, 2), [["leader-crosses-leader", 2, 0]]);
  assert.deepEqual(concerning(built, 1), [["leader-crosses-leader", 1, 0]]);
  assert.deepEqual(concerning(built, 0), [
    ["leader-crosses-leader", 1, 0],
    ["leader-crosses-leader", 2, 0],
  ]);
});

/** The rules of the warnings a drawing gets, and how long `inspectText` took over it. */
const timed = (drawing: Drawing) => {
  const started = performance.now();
  const rules = inspectText(drawing).map((w) => w.rule);

  return { rules, ms: performance.now() - started };
};

test("texts piled on one spot are checked up to a limit, and it says so once", () => {
  const d = createDrawing();

  for (let i = 0; i < 20_000; i++) d.text([0, 0], "SAME PLACE", { height: 1 });
  const { rules, ms } = timed(d.build());
  assert.ok(ms < timeLimit(1000), `${ms} ms`);
  assert.equal(rules.at(-1), "text-check-capped");
  assert.equal(rules.filter((rule) => rule === "text-check-capped").length, 1);
});

test("a contour of a few hundred points with thousands of texts in it is checked in full", () => {
  const d = createDrawing();

  const contour = Array.from({ length: 300 }, (_, i): [number, number] => {
    const turn = (i / 300) * 2 * Math.PI;

    return [1000 * Math.cos(turn), 1000 * Math.sin(turn)];
  });

  d.polyline(contour, true);

  for (let i = 0; i < 3000; i++) {
    d.text([(i % 60) * 20 - 600, Math.floor(i / 60) * 2 - 50], "IN", { height: 1 });
  }

  const { rules, ms } = timed(d.build());
  assert.ok(ms < timeLimit(1000), `${ms} ms`);
  assert.deepEqual(rules, []);
});

test("texts in one outline of many points are checked up to a limit, and it says so", () => {
  const d = createDrawing();

  const circle = Array.from({ length: 20_000 }, (_, i): [number, number] => {
    const turn = (i / 20_000) * 2 * Math.PI;

    return [1000 * Math.cos(turn), 1000 * Math.sin(turn)];
  });

  d.polyline(circle, true);

  for (let i = 0; i < 5000; i++) {
    d.text([(i % 70) * 20 - 700, Math.floor(i / 70) * 2 - 70], "IN", { height: 1 });
  }

  const { rules, ms } = timed(d.build());
  assert.ok(ms < timeLimit(1000), `${ms} ms`);
  assert.deepEqual(rules, ["text-check-capped"]);
});

test("a text whose value is no string draws nothing, in a block or not", () => {
  for (const value of [5, null, ["A"]]) {
    const text = { kind: "text", layer: "0", at: [0, 0], height: 1, value, rotation: 0 };

    const drawing = wrong<Drawing>({
      format: 0,
      units: "in",
      dxf: "R2018",
      layers: [{ name: "0", color: 7 }],
      blocks: [{ name: "B", entities: [text] }],
      entities: [text, { kind: "insert", layer: "0", block: "B", at: [0, 0] }],
    });

    assert.deepEqual(inspectText(drawing), []);
  }
});

test("the cells of a table in an xref's model space count as its texts", () => {
  const model = createDrawing({ units: "ft" });
  model.tableStyle({ name: "S", textHeight: 1 });
  model.table({ style: "S", at: [0, 0], columns: [10], rows: [["OVERLAPPING CELL"]] });
  const sheet = createDrawing({ units: "ft" }).xref("MODEL", "model.dwg").insert("MODEL", [0, 0]);
  sheet.text([0, -1.2], "OVERLAPPING TEXT", { height: 1 });
  assert.deepEqual(
    inspectText(sheet.build(), { xrefs: { MODEL: model.build() } }).map((w) => w.rule),
    ["text-overlaps-text"],
  );
});
