import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrowheadHandles,
  createDrawing,
  dimensionPicture,
  dimensionPictureHandles,
  dimensionStyleHandle,
  dimensionTextParts,
  DrawingError,
  FONT_METRICS,
  FONT_METRICS_RANGES,
  FONTS,
  fromJSON,
  inspectText,
  measureText,
  readDXF,
  fromPaper,
  layoutDimensionText,
  idHandle,
  lint,
  toDXF,
  toJSON,
  toSVG,
  type DimensionStyle,
  type Drawing,
  type Entity,
  type OrdinateDimension,
} from "../src/index.ts";
import {
  angleNumber,
  arrowRoom,
  isDimension,
  measurementText,
  WIDEST_CHARACTERS,
  type Dimension,
} from "../src/dimensions.ts";
import { toDXFR2018 } from "../src/dxf-r2018.ts";
import { heldNumber } from "../src/format.ts";
import { extents } from "../src/extents.ts";
import { dataOf, ofKind, wrong, type Data, type Field } from "./values.ts";

const rule =
  (name: string) =>
  (thrown: unknown): thrown is DrawingError =>
    thrown instanceof DrawingError && thrown.diagnostics[0]?.rule === name;

/** `entity`, which must be a dimension. */
const dimension = (entity: Entity | undefined): Dimension => {
  assert.ok(
    entity !== undefined && isDimension(entity),
    `expected a dimension, got ${entity?.kind}`,
  );

  return entity;
};

/** Sizes in drawing units, so that a picture's numbers are easy to read. */
const sizes = {
  textHeight: 1,
  arrowSize: 1,
  extensionOffset: 0.5,
  extensionBeyond: 1,
  textGap: 0.5,
  precision: 2,
} as const;

const arrows: DimensionStyle = { name: "ARROWS", ...sizes };
const ticks: DimensionStyle = { name: "TICKS", ...sizes, arrowhead: "architectural-tick" };

/** A drawing with a style of each arrowhead, and what `draw` draws. */
function drawing(draw?: (d: ReturnType<typeof createDrawing>) => void): Drawing {
  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.dimensionStyle({ ...sizes, name: "ARROWS" });
  d.dimensionStyle({ ...sizes, name: "TICKS", arrowhead: "architectural-tick" });
  draw?.(d);

  return d.build();
}

const rules = (value: Drawing): string[] => lint(value).map((d) => d.rule);

/** Each record of a DXF whose group 0 is `type`, as its codes and values from the next line on. */
function records(dxf: string, type: string): string[][] {
  const lines = dxf.split("\r\n");
  const found: string[][] = [];

  for (let i = 1; i < lines.length; i += 2) {
    if (lines[i - 1]!.trim() !== "0" || lines[i] !== type) continue;
    let end = i + 1;

    while (end < lines.length && lines[end]!.trim() !== "0") end += 2;
    found.push(lines.slice(i + 1, end));
  }

  return found;
}

/** The first value of a group in a record `records` gave. */
function value(record: string[], code: number): string | undefined {
  const at = record.findIndex((line, i) => i % 2 === 0 && Number(line) === code);

  return at < 0 ? undefined : record[at + 1];
}

const near = (got: readonly number[], want: readonly number[]): void => {
  assert.equal(got.length, want.length);
  got.forEach((value, i) => assert.ok(Math.abs(value - want[i]!) < 5e-7, `${got} is not ${want}`));
};

test("a measurement is written as the leading CAD app writes it: half up, with a little given to a length just under the half", () => {
  const at = (precision: number, more: Partial<DimensionStyle> = {}) => ({ precision, ...more });

  const feet = (precision: number, more: Partial<DimensionStyle> = {}) =>
    at(precision, { units: "architectural", ...more });

  // The length times the measurement scale, rounded half up to the precision, with the zeros
  // the style leaves out, between its prefix and its suffix.
  const strings: [length: number, style: ReturnType<typeof at>, text: string][] = [
    [52, at(1), "52.0"],
    [0.04, at(1), "0.0"],
    [0.05, at(1), "0.1"],
    [9.95, at(1), "10.0"],
    [52.15, at(1), "52.2"],
    [0.25, at(1), "0.3"],
    [1234.5678, at(1), "1234.6"],
    [1.005, at(2), "1.01"],
    [2.675, at(2), "2.68"],
    [0.5, at(0), "1"],
    [0.4, at(0), "0"],
    [2.5, at(0), "3"],
    [0.000000005, at(8), "0.00000001"],
    [1234567.125, at(7), "1234567.1250000"],
    // A tie a computer holds as a little less is taken as the tie at every size.
    [1234567.15, at(1), "1234567.2"],
    [2500000.15, at(1), "2500000.2"],
    [5000000.05, at(1), "5000000.1"],
    [12345678.125, at(2), "12345678.13"],
    // A length a ten-billionth of itself under the half is taken as on it, and one further is not.
    [0.05 - 4.4e-12, at(1), "0.1"],
    [0.05 - 5.6e-12, at(1), "0.0"],
    [52.15 - 8e-11, at(1), "52.2"],
    [52.15 - 1.02e-10, at(1), "52.1"],
    // From 1 up, the allowance grows by one and a half units in the 16th significant digit:
    // 17 units in the last place under 123456.5 is taken as on it and 32 is not, and 1 unit
    // under 7654321.5 is and 4 are not.
    [123456.5 - 17 * 2 ** -36, at(0), "123457"],
    [123456.5 - 32 * 2 ** -36, at(0), "123456"],
    [7654321.5 - 2 ** -30, at(0), "7654322"],
    [7654321.5 - 4 * 2 ** -30, at(0), "7654321"],
    [0.5, at(2, { suppressZeros: "leading" }), ".50"],
    [0.000001, at(1, { suppressZeros: "leading" }), ".0"],
    [52, at(2, { suppressZeros: "trailing" }), "52"],
    [52.5, at(2, { suppressZeros: "trailing" }), "52.5"],
    [0.5, at(2, { suppressZeros: "both" }), ".5"],
    [0.0004, at(2, { suppressZeros: "both" }), "0"],
    [52.04, at(1, { measurementScale: 12 }), "624.5"],
    [0.25, at(4, { measurementScale: 0.001 }), "0.0003"],
    [52, at(1, { suffix: "'" }), "52.0'"],
    [52, at(1, { prefix: "L=", suffix: " ft" }), "L=52.0 ft"],
    // Architectural units: feet, a hyphen, inches and the fraction in lowest terms, rounded to
    // the least fraction of the precision, half up.
    [49.4375, feet(4), `4'-1 7/16"`],
    [49.40625, feet(4), `4'-1 7/16"`],
    [42, feet(4), `3'-6"`],
    [47.97, feet(4), `4'-0"`],
    [11.99, feet(4), `1'-0"`],
    [6, feet(4), `6"`],
    [0.5, feet(4), `1/2"`],
    [48.5, feet(4), `4'-0 1/2"`],
    [1200.5, feet(4), `100'-0 1/2"`],
    [49.4375, feet(0), `4'-1"`],
    [0.25, feet(1), `1/2"`],
    [4.125, feet(8), `4 1/8"`],
    // A drawing in feet writes inches with a measurement scale of 12.
    [4.12, feet(4, { measurementScale: 12 }), `4'-1 7/16"`],
    [48, feet(4, { feetInchZeros: "feet" }), `4'`],
    [6, feet(4, { feetInchZeros: "feet" }), `0'-6"`],
    [0.5, feet(4, { feetInchZeros: "both" }), `0'-0 1/2"`],
    [48, feet(4, { feetInchZeros: "neither" }), `4'`],
    [6, feet(4, { feetInchZeros: "neither" }), `6"`],
    [42, feet(4, { prefix: "(", suffix: ")" }), `(3'-6")`],
  ];

  for (const [length, style, text] of strings) {
    assert.equal(measurementText(length, style), text, `${length} at ${JSON.stringify(style)}`);
  }

  // The style the leading CAD app measures with: architectural units, the fraction on the line, and
  // the zeros of feet and inches. The dimension holds no text of its own.
  const architectural = createDrawing({ units: "in" })
    .dimensionStyle({ name: "ARCH", ...sizes, units: "architectural", precision: 4 })
    .linearDimension([0, 0], [49.4375, 0], [0, 5], { style: "ARCH" })
    .build();

  const dxf = toDXF(architectural);
  const arch = records(dxf, "DIMSTYLE").find((r) => value(r, 2) === "ARCH")!;
  assert.deepEqual(
    [277, 276, 78, 271].map((code) => value(arch, code)?.trim()),
    ["4", "2", "3", "4"],
  );
  assert.equal(value(records(dxf, "DIMENSION")[0]!, 1), undefined);
  assert.equal(
    value(records(dxf, "MTEXT")[0]!, 1),
    `\\A1;4'-1 7/16"`,
    "the picture writes what the leading CAD app draws",
  );
  // A dimension's own text takes the measurement at its first `<>`, and at no other.
  assert.equal(measurementText(42, feet(4), "<> CLR"), `3'-6" CLR`);
  assert.equal(measurementText(52, at(1, { suffix: "'" }), "<> TYP"), "52.0' TYP");
  assert.equal(measurementText(52, at(1), "<><>"), "52.0<>");
  assert.equal(measurementText(52, at(1), "VARIES"), "VARIES");
});

test("a dimension is drawn where the leading CAD app draws it", () => {
  // Along X, 10 long, with its dimension line 4 above: each extension line starts the offset
  // from its point and runs the length past the dimension line, and the text sits one gap above
  // the middle of the line.
  const along = dimensionPicture(
    {
      kind: "linear-dimension",
      layer: "0",
      style: "ARROWS",
      from: [0, 0],
      to: [10, 0],
      line: [3, 4],
    },
    arrows,
  );

  assert.equal(along.measurement, 10);
  assert.deepEqual(along.definitionPoint, [10, 4]);
  assert.deepEqual(along.extensionLines, [
    [
      [0, 0.5],
      [0, 5],
    ],
    [
      [10, 0.5],
      [10, 5],
    ],
  ]);
  assert.deepEqual(along.dimensionLine, [
    [1, 4],
    [9, 4],
  ]);
  near(along.arrowheads.flat(2), [
    0,
    4,
    1,
    4 + 1 / 6,
    1,
    4 - 1 / 6,
    10,
    4,
    9,
    4 + 1 / 6,
    9,
    4 - 1 / 6,
  ]);
  assert.deepEqual(along.label, {
    value: "10.00",
    at: [5, 4.5],
    height: 1,
    rotation: 0,
    direction: [1, 0],
  });

  // A tick's dimension line runs one arrow size past each extension line.
  const ticked = dimensionPicture(
    {
      kind: "linear-dimension",
      layer: "0",
      style: "TICKS",
      from: [0, 0],
      to: [10, 0],
      line: [0, 4],
    },
    ticks,
  );

  assert.deepEqual(ticked.dimensionLine, [
    [-1, 4],
    [11, 4],
  ]);
  // Its stroke runs from one corner of a square of the arrow size to the other, 0.15 wide.
  const [first] = ticked.arrowheads;
  near([(first![0]![0] + first![3]![0]) / 2, (first![0]![1] + first![3]![1]) / 2], [-0.5, 3.5]);
  near([(first![1]![0] + first![2]![0]) / 2, (first![1]![1] + first![2]![1]) / 2], [0.5, 4.5]);
  near([Math.hypot(first![0]![0] - first![3]![0], first![0]![1] - first![3]![1])], [0.15]);

  // At 30 degrees, with paper sizes and a scale of 10: the leading CAD app's own numbers.
  const turned = dimensionPicture(
    {
      kind: "linear-dimension",
      layer: "0",
      style: "T",
      from: [0, 0],
      to: [30, 40],
      line: [-10, 30],
      angle: 30,
    },
    {
      name: "T",
      textHeight: 3 / 32,
      arrowhead: "architectural-tick",
      arrowSize: 1 / 16,
      extensionOffset: 1 / 16,
      extensionBeyond: 1 / 16,
      textGap: 1 / 16,
      scale: 10,
      precision: 1,
      suffix: "'",
    },
  );

  near(turned.definitionPoint, [24.330127, 49.820508]);
  near(
    turned.extensionLines.flat(2),
    [-0.3125, 0.541266, -15.802881, 27.371393, 29.6875, 40.541266, 24.017627, 50.361774],
  );
  near(turned.dimensionLine.flat(), [-16.031647, 26.517627, 24.871393, 50.133008]);
  assert.equal(turned.label.value, "46.0'");
  assert.equal(turned.label.rotation, 30);
});

test("the text of a dimension reads from below or from the right, above its line as it reads", () => {
  const picture = (angle: number) =>
    dimensionPicture(
      {
        kind: "linear-dimension",
        layer: "0",
        style: "ARROWS",
        from: [0, 0],
        to: [10 * Math.cos((angle * Math.PI) / 180), 10 * Math.sin((angle * Math.PI) / 180)],
        line: [0, 0],
        angle,
      },
      arrows,
    ).label;

  // The angle the leading CAD app turned the text by, for each angle a dimension measured along.
  for (const [angle, reads] of [
    [0, 0],
    [89, 89],
    [90, 90],
    [91, -89],
    [180, 0],
    [269, 89],
    [270, 90],
    [271, -89],
    [330, -30],
  ] as const) {
    assert.equal(picture(angle).rotation, reads, `along ${angle}`);
  }

  near(picture(90).at, [-0.5, 5]);
  near(picture(270).at, [-0.5, -5]);

  // An aligned dimension stands off to the left of the way from its first point to its second.
  const aligned = dimensionPicture(
    {
      kind: "aligned-dimension",
      layer: "0",
      style: "ARROWS",
      from: [0, 0],
      to: [30, 40],
      offset: 17,
    },
    arrows,
  );

  near(aligned.definitionPoint, [16.4, 50.2]);
  assert.equal(aligned.measurement, 50);
});

// Each `@ts-expect-error` proves the compiler rejects the literal, and the `assert.throws`
// around it that the same mistake is caught when the code runs.
test("a dimension style is checked as literals and when the code runs", () => {
  const d = createDrawing({ units: "ft" });
  const style = { name: "S", ...sizes } as const;
  // @ts-expect-error: the leading CAD app discards a drawing over such a name.
  assert.throws(() => d.dimensionStyle({ ...style, name: "A/B" }), /cannot contain/);
  // @ts-expect-error: the leading CAD app keeps its own Standard and skips a second.
  assert.throws(() => d.dimensionStyle({ ...style, name: "standard" }), /cannot be defined/);
  assert.throws(() => d.dimensionStyle({ ...style, name: "a".repeat(256) }), /DIMSTYLE command/);
  // @ts-expect-error: AUDIT reports a text height of 0.
  assert.throws(() => d.dimensionStyle({ ...style, textHeight: 0 }), /greater than 0/);
  // @ts-expect-error: AUDIT reports a negative arrow size.
  assert.throws(() => d.dimensionStyle({ ...style, arrowSize: -1 }), /less than 0/);
  // @ts-expect-error: and a negative offset.
  assert.throws(() => d.dimensionStyle({ ...style, extensionOffset: -0.1 }), /less than 0/);
  // @ts-expect-error: and a negative length past the dimension line.
  assert.throws(() => d.dimensionStyle({ ...style, extensionBeyond: -0.1 }), /less than 0/);
  // @ts-expect-error: the leading CAD app draws a box around the text for a negative gap.
  assert.throws(() => d.dimensionStyle({ ...style, textGap: -0.1 }), /box around the text/);
  // @ts-expect-error: the leading CAD app works a scale of 0 out for itself.
  assert.throws(() => d.dimensionStyle({ ...style, scale: 0 }), /works out from a viewport/);
  // @ts-expect-error: AUDIT reports a measurement scale of 0.
  assert.throws(() => d.dimensionStyle({ ...style, measurementScale: 0 }), /measurement scale/);
  // @ts-expect-error: a negative one is for layouts alone.
  assert.throws(() => d.dimensionStyle({ ...style, measurementScale: -2 }), /only to a dimension/);
  // @ts-expect-error: AUDIT reports a precision of 9.
  assert.throws(() => d.dimensionStyle({ ...style, precision: 9 }), /from 0 to 8/);
  // @ts-expect-error: or one that is no whole number.
  assert.throws(() => d.dimensionStyle({ ...style, precision: 1.5 }), /from 0 to 8/);
  assert.throws(
    // @ts-expect-error: the arrowheads are a closed list.
    () => d.dimensionStyle({ ...style, arrowhead: "dot" }),
    /one of ARROWHEADS: "closed-filled", "architectural-tick" or "oblique"/,
  );
  // @ts-expect-error: the leading CAD app reads a backslash as formatting.
  assert.throws(() => d.dimensionStyle({ ...style, suffix: "\\P" }), /formatting/);
  // @ts-expect-error: and braces.
  assert.throws(() => d.dimensionStyle({ ...style, prefix: "{" }), /formatting/);
  // @ts-expect-error: the leading CAD app puts the measurement at the first <>.
  assert.throws(() => d.dimensionStyle({ ...style, prefix: "a<>" }), /place of the measurement/);
  assert.throws(
    // @ts-expect-error: the zeros to leave out are a closed list.
    () => d.dimensionStyle({ ...style, suppressZeros: "all" }),
    /"leading", "trailing" or "both"/,
  );
  // @ts-expect-error: the units are a closed list.
  assert.throws(() => d.dimensionStyle({ ...style, units: "metric" }), /"decimal" or/);
  assert.throws(
    // @ts-expect-error: and the zeros of feet and inches.
    () => d.dimensionStyle({ ...style, units: "architectural", feetInchZeros: "all" }),
    /"inches", "feet", "both" or "neither"/,
  );
  // Each kind of units has its own zeros.
  assert.throws(
    // @ts-expect-error: a style in feet and inches leaves out no zeros of a decimal.
    () => d.dimensionStyle({ ...style, units: "architectural", suppressZeros: "leading" }),
    /feetInchZeros for one in "architectural" units/,
  );
  // @ts-expect-error: and a style in decimal units writes no zeros of feet and inches.
  assert.throws(() => d.dimensionStyle({ ...style, feetInchZeros: "both" }), /suppressZeros is/);
  assert.throws(
    () => d.dimensionStyle({ ...style, textStyle: "NOPE" }),
    rule("undefined-text-style"),
  );
  // Sizes of 0 are the leading CAD app's to draw: no arrowhead, and lines that touch.
  d.dimensionStyle({ ...style, arrowSize: 0, extensionOffset: 0, extensionBeyond: 0, textGap: 0 });
  assert.throws(() => d.dimensionStyle(style), rule("duplicate-dimension-style"));
  assert.throws(() => d.dimensionStyle({ ...style, name: "s" }), /keeps the first/);
  d.dimensionStyle({ ...style, name: "strasse" });
  assert.throws(() => d.dimensionStyle({ ...style, name: "straße" }), /duplicate name/);

  const r12 = createDrawing({ dxf: "R12" });
  // @ts-expect-error: R12 drawings have no dimensions.
  assert.throws(() => r12.dimensionStyle(style), /no dimensions to R12/);
  assert.throws(
    // @ts-expect-error: nor a dimension.
    () => r12.linearDimension([0, 0], [1, 0], [0, 1], { style: "S" }),
    /no dimensions to R12/,
  );
});

test("a dimension is checked when it is drawn, and lint finds the same in a drawing built by hand", () => {
  const made = drawing((d) => {
    const from = [0, 0] as const;

    const draw = (options: Data) =>
      d.linearDimension(from, [20, 0], [0, 5], wrong<{ style: "TICKS" }>(options));

    assert.throws(() => draw({ style: "NOPE" }), rule("undefined-dimension-style"));
    // @ts-expect-error: tsdraft draws no dimension in the leading CAD app's own style.
    assert.throws(() => d.linearDimension(from, [20, 0], [0, 5], { style: "Standard" }), /own/);
    assert.throws(() => draw({}), /must be a string/);
    assert.throws(
      // @ts-expect-error: the leading CAD app draws a dimension whose text is a space with no text.
      () => d.linearDimension(from, [20, 0], [0, 5], { style: "TICKS", text: " " }),
      /empty or all spaces/,
    );
    assert.throws(
      // @ts-expect-error: the leading CAD app reads a backslash as formatting.
      () => d.linearDimension(from, [20, 0], [0, 5], { style: "TICKS", text: "A\\PB" }),
      /formatting/,
    );
    assert.throws(() => draw({ style: "TICKS", text: "<> []" }), /alternate units/);
    assert.throws(() => draw({ style: "TICKS", along: "z" }), /"x", "y" or an angle/);
    assert.throws(() => draw({ style: "TICKS", along: 1e20 }), /from -360 to 360 degrees/);
    assert.throws(() => draw({ style: "TICKS", along: 360.5 }), /from -360 to 360 degrees/);
    // Two points that are as far along the direction measured, and two that are one point.
    assert.throws(
      () => d.linearDimension(from, [0, 20], [0, 5], { style: "TICKS" }),
      /measures nothing/,
    );
    assert.throws(
      () => d.alignedDimension(from, [0.0000001, 0], 5, { style: "TICKS" }),
      /has no length/,
    );
    assert.throws(
      () => d.linearDimension(from, [2e8, 0], [0, 5], { style: "TICKS" }),
      /16 digits of a measurement/,
    );
    // 15 digits at the style's precision, and no more: the leading CAD app works the 16th out itself.
    d.dimensionStyle({ ...sizes, name: "EIGHT", arrowhead: "architectural-tick", precision: 8 });
    assert.throws(
      () => d.linearDimension(from, [12345678, 0], [0, 5], { style: "EIGHT" }),
      /16 digits at a precision of 8/,
    );
    d.linearDimension(from, [1234567, 0], [0, 5], { style: "EIGHT" });
    // Closed filled arrowheads need room for the text, whatever its font: four characters of a
    // measurement, at most 1.1 high each, and a gap on each side. A tick is drawn the same
    // either way.
    assert.throws(
      () => d.linearDimension(from, [5.4, 0], [0, 5], { style: "ARROWS" }),
      /may not fit between its extension lines: it measures 5.4.*may need 5.4/,
    );
    d.linearDimension(from, [5.5, 0], [0, 5], { style: "ARROWS", id: "fits" });
    // A dimension's own scale sizes the room: half the style's fits in half the length.
    d.linearDimension(from, [2.8, 0], [0, 5], { style: "ARROWS", scale: 0.5 });
    assert.throws(
      () => d.linearDimension(from, [5.5, 0], [0, 5], { style: "ARROWS", scale: 2 }),
      /may not fit between its extension lines: it measures 5.5.*may need 10.8/,
    );
    d.linearDimension(from, [0.5, 0], [0, 5], { style: "ticks" });
    assert.throws(
      () => d.block("B", {}, () => d.linearDimension(from, [20, 0], [0, 5], { style: "TICKS" })),
      /cannot be in a block/,
    );
    // A call that throws leaves the builder as it was: the id and the block's name are free.
    assert.throws(
      () => d.linearDimension(from, [0, 20], [0, 5], { style: "TICKS", id: "again" }),
      /measures nothing/,
    );
    d.alignedDimension(from, [20, 0], -5, { style: "TICKS", id: "again", text: "<> TYP" });
    d.block("B", {}, () => d.line([0, 0], [1, 0]));
    // @ts-expect-error: the leading CAD app draws the architectural tick with the block of this name.
    assert.throws(() => d.block("_archtick", {}, () => {}), /ticks of a dimension/);
  });

  assert.deepEqual(lint(made), []);
  assert.deepEqual(lint(fromJSON(toJSON(made))), []);

  const fits = ofKind(
    made.entities.find((e) => e.id === "fits"),
    "linear-dimension",
  );

  const fitsData = dataOf(fits);
  const withEntities = (...entities: Field[]): Drawing => ({ ...made, entities: wrong(entities) });

  assert.deepEqual(rules(withEntities({ ...fitsData, style: "NOPE" })), [
    "undefined-dimension-style",
  ]);
  assert.deepEqual(rules(withEntities({ ...fitsData, style: null })), [
    "undefined-dimension-style",
  ]);
  assert.deepEqual(rules(withEntities({ ...fitsData, to: [5.4, 0] })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, scale: 2 })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, angle: 400 })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, to: [0, 0] })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, text: "  " })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, text: 5 })), ["dimension"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, angle: Infinity })), ["geometry"]);
  assert.deepEqual(rules(withEntities({ ...fitsData, style: "TICKS", text: "%%c<>" })), ["text"]);
  assert.deepEqual(
    rules({ ...made, blocks: [{ name: "B", entities: [{ ...fits, id: "in-block" }] }] }),
    ["dimension"],
  );
  assert.deepEqual(rules({ ...made, dxf: "R12", textStyles: [], blocks: [] }), [
    "dimension-style",
    "dimension-style",
    "dimension-style",
    "dimension",
    "dimension",
    "dimension",
    "dimension",
    "dimension",
  ]);

  const withStyles = (...dimensionStyles: Field[]): Drawing => ({
    ...made,
    entities: [],
    dimensionStyles: wrong(dimensionStyles),
  });

  assert.deepEqual(rules(withStyles({ ...arrows, textHeight: -1 })), ["dimension-style"]);
  assert.deepEqual(rules(withStyles({ ...arrows, precision: null })), ["dimension-style"]);
  assert.deepEqual(rules(withStyles({ ...arrows, textStyle: "NOPE" })), ["undefined-text-style"]);
  assert.deepEqual(rules(withStyles(dataOf(arrows), { ...arrows, name: "arrows" })), [
    "duplicate-dimension-style",
  ]);
  assert.deepEqual(rules(withStyles({ ...arrows, suffix: "%%d" })), ["text"]);
});

test("closed arrowheads need room for the widest the text can be, and for the lean of a slanted style", () => {
  const view = { ratio: 120, units: "ft" } as const;
  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.textStyle({ name: "LEANING", font: "Arial", obliqueAngle: 85 });

  const plan = {
    textHeight: 3 / 32,
    arrowSize: 1 / 8,
    extensionOffset: 1 / 16,
    extensionBeyond: 1 / 8,
    textGap: 1 / 16,
    scale: fromPaper(1, "in", view),
  };

  d.dimensionStyle({ ...plan, name: "PLAN", textStyle: "NOTES", precision: 1, suffix: "'" });
  d.dimensionStyle({ ...plan, name: "LEAN", textStyle: "LEANING", precision: 0 });
  // "6.0'" at 1" = 10': four characters of a measurement, 1.1 of the height each at most.
  d.linearDimension([0, 0], [6, 0], [0, -5], { style: "PLAN" });
  assert.throws(
    () => d.linearDimension([0, 10], [3.75, 10], [0, 5], { style: "PLAN" }),
    /may not fit/,
  );
  // One character at 85 degrees leans 11.4 times the height: past the room upright text needs.
  d.dimensionStyle({ ...plan, name: "UPRIGHT", textStyle: "NOTES", precision: 0 });
  d.linearDimension([0, 20], [5, 20], [0, 15], { style: "UPRIGHT" });
  assert.throws(
    () => d.linearDimension([0, 30], [5, 30], [0, 25], { style: "LEAN" }),
    /may not fit/,
  );
  d.linearDimension([0, 40], [15, 40], [0, 35], { style: "LEAN" });
  assert.deepEqual(lint(d.build()), []);
});

test("closed arrowheads need room for the wider text, and a stacked fraction for its longer part", () => {
  const d = createDrawing({ units: "in" });

  const stacked = {
    textHeight: 3 / 32,
    arrowSize: 1 / 8,
    extensionOffset: 1 / 16,
    extensionBeyond: 1 / 8,
    textGap: 1 / 16,
    scale: 12,
    units: "architectural",
    precision: 4,
    fraction: "stacked",
  } as const;

  d.dimensionStyle({ ...stacked, name: "STACKED" });
  d.linearDimension([0, 0], [7.4375, 0], [0, 5], { style: "STACKED" });
  assert.throws(
    () => d.linearDimension([0, 10], [6.4375, 10], [0, 15], { style: "STACKED" }),
    /its text, "6 7\/16\\"", and its arrowheads may need 6\.45\b/,
  );
  assert.throws(
    () =>
      d.linearDimension([0, 20], [7.4375, 20], [0, 25], { style: "STACKED", textBelow: "TO STUD" }),
    /its text, "TO STUD"/,
  );
  // A text centered in the line breaks it, and needs the arrowheads' room as well as its own.
  d.dimensionStyle({ ...stacked, name: "CENTERED", textPlacement: "centered" });
  d.linearDimension([0, 30], [6.5, 30], [0, 35], { style: "STACKED" });
  assert.throws(
    () => d.linearDimension([0, 40], [6.5, 40], [0, 45], { style: "CENTERED" }),
    /may need 8\.2125\b/,
  );
  // A narrow font does not narrow a diagonal stack's gap, so the room is the text as laid out too.
  d.textStyle({ name: "NARROW", font: "Courier New", widthFactor: 0.15 });
  d.dimensionStyle({
    ...stacked,
    name: "NARROW",
    textStyle: "NARROW",
    textHeight: 1,
    scale: 1,
    measurementScale: 0.7,
    feetInchZeros: "neither",
    fraction: "diagonal",
    textPlacement: "centered",
  });
  assert.throws(
    () => d.linearDimension([0, 50], [1.06, 50], [0, 52], { style: "NARROW" }),
    /its text, "3\/4\\"", and its arrowheads may need 1\.065897/,
  );
});

test("a dimension's stack is lowered until its bar or its slash's middle is half a height up, never raised", () => {
  // As the leading CAD app plots `\\A1;` before a stack: sheet dimension-looks of cad-plots.ts.
  const laid = (stack: string, size: number, font: "Arial" | "Times New Roman" = "Arial") => {
    const value = `\\A1;4{\\H${size}x;\\S${stack};}`;
    const { lines, strokes } = layoutDimensionText({ value, height: 1, font, at: [0, 0] });
    const { from, to } = strokes[0]!;
    const { baseline, runs } = lines[0]!;

    return { middle: (from[1] + to[1]) / 2 - baseline, below: runs.at(-1)!.baseline - baseline };
  };

  assert.ok(Math.abs(laid("1/2", 1).middle - 0.5) < 1e-9);
  assert.ok(Math.abs(laid("1#2", 1).middle - 0.5) < 1e-9);
  // A small one whose slash's middle is lower stays on the line (case STACK-100.03125-1-0.5-TR).
  assert.ok(laid("1#32", 0.5, "Times New Roman").middle < 0.5);
  assert.equal(laid("1#32", 0.5, "Times New Roman").below, 0);
});

test("every number a dimension draws is under 1e100, and its angle is less than a turn either way", () => {
  const d = createDrawing({ units: "ft" });
  const tick = { ...sizes, arrowhead: "architectural-tick" } as const;
  // Each size times the scale is drawn, and must be under 1e100 as a coordinate must.
  assert.throws(
    () => d.dimensionStyle({ ...tick, name: "HUGE", textHeight: 1e99, scale: 1e99 }),
    /textHeight: times the scale it is 9\.9+e\+197.*under 1e100/,
  );
  const huge = { ...ticks, name: "HUGE", textHeight: 1e99, scale: 1e99 };
  assert.deepEqual(
    lint({ ...drawing(), dimensionStyles: [huge] }).map((x) => x.rule),
    ["dimension-style"],
  );
  d.dimensionStyle({ ...tick, name: "TICKS" });
  // A dimension line far off its points.
  assert.throws(
    () => d.alignedDimension([0, 9e99], [1, 9e99], 9e99, { style: "TICKS" }),
    /under 1e100/,
  );
  // Two angles a turn apart are one angle, kept as the one less than a turn.
  d.linearDimension([0, 0], [3, 4], [0, 9], { style: "TICKS", along: -90, id: "down" });
  d.linearDimension([0, 0], [3, 4], [0, 9], { style: "TICKS", along: 270, id: "around" });
  const [down, around] = d.build().entities.map((e) => ofKind(e, "linear-dimension"));
  assert.deepEqual([down!.angle, around!.angle], [270, 270]);
  const ticksStyle = d.build().dimensionStyles![0]!;
  const picture = (angle: number) => dimensionPicture({ ...down!, angle }, ticksStyle);
  assert.deepEqual(picture(-90), picture(270));
  assert.equal(picture(-90).label.rotation, 90);
  const dxf = toDXF(d.build());
  assert.deepEqual(
    records(dxf, "DIMENSION").map((r) => value(r, 50)),
    ["270", "270"],
  );
});

test("the limits on digits look at the number as it is written", () => {
  const tick = { ...sizes, arrowhead: "architectural-tick" } as const;
  const d = createDrawing({ units: "ft" });
  d.dimensionStyle({ ...tick, name: "EIGHT", precision: 8 });
  d.dimensionStyle({ ...tick, name: "MILLI", precision: 7, measurementScale: 0.001 });
  // 9,999,999.9999999982 rounds up to 16 digits at a precision of 8, and 99,999,999.99999998
  // rounds up to 100,000,000 at a precision of 7.
  assert.throws(
    () => d.alignedDimension([0, 0], [9999999.999999, 4.468136], 5, { style: "EIGHT" }),
    /it reads 10000000\.00000000, which is 16 digits/,
  );
  assert.throws(
    () => d.linearDimension([0, 0], [99999999999.99998, 0], [0, 5], { style: "MILLI" }),
    /it reads 100000000\.0000000, and the leading CAD app writes 16 digits/,
  );
  d.alignedDimension([0, 0], [9999999.99999, 0], 5, { style: "EIGHT" });
  const built = d.build();

  const by = (style: string, to: readonly [number, number]): Drawing => ({
    ...built,
    entities: [{ kind: "aligned-dimension", layer: "0", style, from: [0, 0], to, offset: 5 }],
  });

  assert.deepEqual(rules(by("EIGHT", [9999999.999999, 4.468136])), ["dimension"]);
  assert.deepEqual(rules(by("MILLI", [99999999999.99998, 0])), ["dimension"]);
});

test("no size of a dimension's picture is written as 0", () => {
  const tick = { ...sizes, arrowhead: "architectural-tick" } as const;
  const d = createDrawing({ units: "ft" });
  // A text height or an arrow size that the scale makes smaller than the 6 decimals written.
  const tiny = { ...tick, name: "TINY", textHeight: 0.001, scale: 0.0001 };
  assert.throws(() => d.dimensionStyle(tiny), /textHeight: .*written as 0/);
  assert.throws(
    () => d.dimensionStyle({ ...tiny, textHeight: 1, arrowSize: 0.001 }),
    /arrowSize: .*written as 0/,
  );
  d.dimensionStyle({ ...tiny, textHeight: 10, arrowSize: 0 });
  assert.deepEqual(
    lint({ ...drawing(), dimensionStyles: [tiny] }).map((x) => x.rule),
    ["dimension-style"],
  );
});

test("an id with the handle of a picture is refused, by the builder and by lint", () => {
  // Found by hashing the picture keys of 10^8 dimensions with ids and searching ids against
  // them: the id q28229819 has the handle of the second arrowhead of the picture of the
  // dimension with the id p10162956. The builder's branch for an id with a handle of its own
  // dimension's picture has no test: no such id is known, and a search would need the hash to
  // meet itself, about nine chances in 2^52 for each id tried.
  const handle = dimensionPictureHandles({ id: "p10162956", index: 0 }).arrowheads[1];
  assert.equal(handle, "1D1C0933FD693E");
  assert.equal(idHandle("q28229819"), handle);

  const picture = drawing((d) => {
    d.linearDimension([0, 0], [10, 0], [0, 5], { style: "TICKS", id: "p10162956" });
    assert.throws(() => d.line([0, 0], [1, 0], { id: "q28229819" }), rule("id-handle"));
  });

  drawing((d) => {
    d.line([0, 0], [1, 0], { id: "q28229819" });
    assert.throws(
      () => d.linearDimension([0, 0], [10, 0], [0, 5], { style: "TICKS", id: "p10162956" }),
      /the picture of the dimension "p10162956" .*the id "q28229819"/,
    );
  });

  const both: Drawing = {
    ...picture,
    entities: [
      { kind: "line", layer: "0", from: [0, 0], to: [1, 0], id: "q28229819" },
      ...picture.entities,
    ],
  };

  assert.deepEqual(rules(both), ["id-handle"]);
  assert.match(lint(both)[0]!.message, /picture of the dimension "p10162956"/);
});

test("the room for a closed arrow's text holds the text as measureText measures it, in every font", () => {
  const codes = FONT_METRICS_RANGES.flatMap(([from, to]) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i),
  );

  /** The widest a character is laid out in any font: its advance, and what its ink adds. */
  const widest = (code: number): number =>
    Math.max(
      ...Object.values(FONT_METRICS).map((m) => {
        const i = codes.indexOf(code);

        return m.advances[i]! + Math.max(0, m.tails[i]!) + Math.max(0, -m.heads[i]!);
      }),
    );

  for (const [character, width] of Object.entries(WIDEST_CHARACTERS)) {
    const measured = widest(character.charCodeAt(0));
    assert.ok(
      width >= measured && width < measured + 0.001,
      `${character}: ${width} for ${measured}`,
    );
  }

  // Every other character is given 2, which no character of any font reaches.
  assert.ok(codes.every((code) => widest(code) < 2));
  // So a text the room holds never measures longer than it, upright or leaned.
  const style: DimensionStyle = { ...arrows, arrowSize: 0.000001, textGap: 0 };

  for (const font of Object.keys(FONTS)) {
    for (const obliqueAngle of [0, 30, -85]) {
      for (const value of ["0.5", "123.4'", '-9.9"', "10 000.25"]) {
        const xs = measureText({ value, height: 1, font, obliqueAngle }).corners.map((c) => c[0]);
        const room = arrowRoom(style, value, { name: "T", font, obliqueAngle })!;
        assert.ok(Math.max(...xs) - Math.min(...xs) <= room + 1e-9, `${value} in ${font}`);
      }
    }
  }
});

test("inspectText takes a dimension's text for a text, where its picture puts it", () => {
  const made = drawing((d) => {
    d.layer("DIMS", { color: 1 }, () => {
      d.linearDimension([0, 0], [52, 0], [0, -10], { style: "TICKS", id: "width" });
    });
    // A note over the text of the dimension, which is centered above its line at 26, -9.5.
    d.text([26, -9], "OVER", { height: 1, align: "center" });
  });

  const warnings = inspectText(made);
  assert.deepEqual(
    warnings.map((w) => [w.rule, w.entity, w.other?.entity]),
    [["text-overlaps-text", 1, 0]],
  );
  assert.deepEqual(inspectText({ ...made, entities: made.entities.slice(0, 1) }), []);
  // Of two styles with one name, the text is boxed with the one the picture is drawn with.
  const styles = made.dimensionStyles!;
  const small = { ...styles.find((s) => s.name === "TICKS")!, textHeight: 0.001 };
  const twice = { ...made, dimensionStyles: [small, ...styles] };
  assert.equal(inspectText(twice).length, 1);
});

test("a dimension is written with its style, its points and the block of its picture", () => {
  const made = drawing((d) => {
    d.layer("DIMS", { color: 1 }, () => {
      d.linearDimension([0, 0], [52, 0], [0, -10], { style: "TICKS", id: "width" });
      d.alignedDimension([0, 0], [30, 40], 17, { style: "ARROWS", text: "<> TYP" });
    });
  });

  const dxf = toDXF(made);
  // The handles come from the names: these are the ones the names give in every drawing.
  assert.equal(dimensionStyleHandle("TICK-10"), "110BB0D17D57F0");
  assert.equal(dimensionStyleHandle("tick-10"), dimensionStyleHandle("TICK-10"));
  assert.deepEqual(arrowheadHandles("architectural-tick"), {
    record: "1734B2917AE0E0",
    stroke: "14E5BEA813236B",
  });
  assert.equal(arrowheadHandles("closed-filled"), undefined);
  assert.throws(() => dimensionStyleHandle("A/B"), RangeError);
  const width = dimensionPictureHandles({ id: "Width", index: 7 });
  assert.deepEqual(width, {
    record: "1FBB5810ACBFE7",
    begin: "1C18A7F085AC4F",
    end: "1285EAC5CE8524",
    extensionLines: ["17272C5F0BF9D0", "17262C5F0BE62D"],
    dimensionLine: "14E64A214426A5",
    arrowheads: ["14D80EF3992A9B", "14DB0EF39935B2"],
    text: "12C57C2A4861EF",
    dimensionLines: ["14E64A214426A5", "1A23E71AA31D32", "1A22E71AA31F7D", "1A25E71AA31254"],
    leader: ["1C6E99C485049E", "1C7199C48501B7"],
    belowText: "1A5AD40549288F",
    dimensionArcs: ["1FAB45DF867869", "1FAC45DF867AA4", "1FAD45DF867CF3", "1FA645DF8670D6"],
  });
  assert.equal(dimensionPictureHandles({ index: 1 }).record, "16DCBD6115A74B");
  assert.equal(dimensionPictureHandles({ index: 0, layout: "a-101" }).record, "1D645DAA891E34");
  assert.throws(() => dimensionPictureHandles({ id: "a b", index: 0 }), RangeError);
  assert.throws(() => dimensionPictureHandles({ index: -1 }), RangeError);
  assert.throws(() => dimensionPictureHandles({ index: 0, layout: "Model" }), RangeError);

  const [linear, aligned] = records(dxf, "DIMENSION");
  assert.deepEqual(linear!.slice(0, 2), ["5", idHandle("width")]);
  assert.equal(value(linear!, 2), "*D1");
  // What it reads, with 15 digits: 50 for the aligned one from 0, 0 to 30, 40.
  assert.deepEqual([value(linear!, 42), value(aligned!, 42)], ["52", "50"]);
  assert.equal(value(aligned!, 2), "*D2");
  assert.ok(dxf.includes(`\r\n105\r\n${dimensionStyleHandle("TICKS")}\r\n`));
  assert.ok(dxf.includes("\r\n1\r\n<> TYP\r\n"));
  // Each picture is an anonymous block of its own, on the dimension's layer.
  const pictures = records(dxf, "BLOCK").filter((r) => value(r, 2)?.startsWith("*D"));
  assert.deepEqual(
    pictures.map((r) => [value(r, 5), value(r, 70)]),
    [
      [width.begin, "1"],
      [dimensionPictureHandles({ index: 1 }).begin, "1"],
    ],
  );

  const held = (owner: string): string[][] =>
    ["LINE", "INSERT", "SOLID", "MTEXT"].flatMap((type) =>
      records(dxf, type)
        .filter((r) => value(r, 330) === owner)
        .map((r) => [type, ...r]),
    );

  const tickPicture = held(width.record);
  assert.deepEqual(
    tickPicture.map((r) => [r[0], value(r.slice(1), 5), value(r.slice(1), 8)]),
    [
      ["LINE", width.extensionLines[0], "DIMS"],
      ["LINE", width.extensionLines[1], "DIMS"],
      ["LINE", width.dimensionLine, "DIMS"],
      ["INSERT", width.arrowheads[0], "DIMS"],
      ["INSERT", width.arrowheads[1], "DIMS"],
      ["MTEXT", width.text, "DIMS"],
    ],
  );
  const [first, second] = tickPicture.filter((r) => r[0] === "INSERT").map((r) => r.slice(1));
  assert.deepEqual(
    [value(first!, 2), value(first!, 10), value(first!, 41), value(first!, 50)],
    ["_ArchTick", "0", "1", "180"],
  );
  assert.equal(value(second!, 50), undefined);
  const text = tickPicture.find((r) => r[0] === "MTEXT")!.slice(1);
  assert.deepEqual(
    [value(text, 1), value(text, 7), value(text, 71), value(text, 10), value(text, 20)],
    ["\\A1;52.00", "Standard", "5", "26", "-9"],
  );
  const arrowPicture = held(dimensionPictureHandles({ index: 1 }).record);
  assert.deepEqual(
    arrowPicture.map((r) => r[0]),
    ["LINE", "LINE", "LINE", "SOLID", "SOLID", "MTEXT"],
  );
  assert.equal(value(arrowPicture.at(-1)!.slice(1), 1), "\\A1;50.00 TYP");
  // A drawing whose styles draw no tick holds no block for one.
  const plain = toDXF({ ...made, dimensionStyles: [arrows], entities: [] });
  assert.ok(!plain.includes("_ArchTick"));
  assert.ok(!plain.includes("*D"));

  // A text longer than a group holds goes in groups of 250 characters, the last in group 1.
  const long = toDXF(
    drawing((d) =>
      d.linearDimension([0, 0], [9, 0], [0, -1], { style: "TICKS", text: "A".repeat(600) }),
    ),
  );

  const mtext = long.slice(long.indexOf("\r\nMTEXT\r\n"));
  assert.deepEqual(
    [...mtext.matchAll(/\r\n([13])\r\n(A*|\\A1;A*)(?=\r\n)/g)]
      .slice(0, 3)
      .map((m) => [m[1], m[2]!.length]),
    [
      ["3", 250],
      ["3", 250],
      ["1", 104],
    ],
  );
});

test("toSVG draws a dimension's lines, arrowheads and text, and the extents take it in", () => {
  const made = drawing((d) => {
    d.layer("DIMS", { color: 1 }, () => {
      d.linearDimension([0, 0], [52, 0], [0, -10], { style: "TICKS", id: "width" });
    });
  });

  const svg = toSVG(made);

  const group =
    /<g data-layer="DIMS" data-entity="0" data-id="width" data-dimension="52.00">([\s\S]*?)<\/g>/.exec(
      svg,
    );

  assert.ok(group);
  assert.equal(group[1]!.match(/data-part="extension-line"/g)?.length, 2);
  assert.equal(group[1]!.match(/data-part="dimension-line"/g)?.length, 1);
  assert.equal(group[1]!.match(/<polygon [^>]*data-part="arrowhead"/g)?.length, 2);
  // The paragraph its block holds, centered on the middle of the dimension line one gap above it:
  // an SHX text drawn from where its strokes start, as long as it plots.
  assert.match(group[1]!, /<g data-part="text" data-paragraph="\\A1;52\.00">/);
  assert.match(
    group[1]!,
    /<text transform="translate\(24\.166667 -9\.5\) [^"]*" [^>]*textLength="3\.666667"[^>]*data-part="text">52\.00<\/text>/,
  );
  assert.match(group[1]!, /x1="-1" y1="-10" x2="53" y2="-10"/);

  // From the end of the dimension line past the first extension line to the top of the text.
  const box = extents(
    made.entities,
    made.textStyles,
    [],
    undefined,
    undefined,
    undefined,
    made.dimensionStyles,
  );

  near([box[0], box[1], box[2]], [-1, -11, 53]);
  assert.ok(box[3] >= -8.5);
  // A dimension in a style the drawing does not have draws nothing, and hangs nothing.
  const lost = toSVG({ ...made, dimensionStyles: [] });
  assert.match(lost, /<g data-layer="DIMS" data-entity="0" data-id="width"\/>/);
  // Through a viewport the sizes are the style's, at the view's scale.
  const d = createDrawing({ units: "ft" });
  d.dimensionStyle({
    ...sizes,
    name: "VIEW",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0.05,
    extensionBeyond: 0.1,
    textGap: 0.05,
    scale: fromPaper(1, "in", { ratio: 120, units: "ft" }),
    arrowhead: "architectural-tick",
  });
  d.linearDimension([0, 0], [50, 0], [0, -10], { style: "VIEW" });
  d.layout("A", { paper: "ARCH D" }, (sheet) =>
    sheet.viewport([1, 1], 20, 10, { center: [25, 0], ratio: 120 }),
  );
  const sheet = toSVG(d.build(), { layout: "A" });
  assert.match(sheet, /data-dimension="50\.00"/);
  assert.match(sheet, /font-size="[\d.]+"[^>]*data-part="text">50\.00</);
});

test("two text styles lint refuses for their names are still written with a handle each", () => {
  const dxf = toDXFR2018({
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    textStyles: [
      { name: "NOTES", font: "Arial" },
      { name: "notes", font: "txt.shx" },
    ],
    entities: [],
  });

  const lines = dxf.split(/\r?\n/);
  const handles = lines.filter((_, i) => i % 2 === 1 && lines[i - 1]!.trim() === "5");
  assert.ok(handles.length > 10);
  assert.equal(new Set(handles).size, handles.length);
});

test("what a style sets of how its dimensions look is checked as literals and when the code runs", () => {
  const d = createDrawing({ units: "ft" });
  const style = { name: "S", ...sizes } as const;
  const feet = { ...style, units: "architectural", precision: 4 } as const;
  // @ts-expect-error: a decimal measurement has no fraction to stack.
  assert.throws(() => d.dimensionStyle({ ...style, fraction: "stacked" }), /architectural/);
  // @ts-expect-error: and none to size.
  assert.throws(() => d.dimensionStyle({ ...style, fractionScale: 0.75 }), /architectural/);
  // @ts-expect-error: the leading CAD app stacks across or diagonally, or not at all.
  assert.throws(() => d.dimensionStyle({ ...feet, fraction: "tall" }), /fraction must be/);
  assert.throws(
    () => d.dimensionStyle({ ...feet, fraction: "stacked", fractionScale: 0.1 }),
    /0\.25/,
  );
  assert.throws(() => d.dimensionStyle({ ...feet, fractionScale: 0.75 }), /sizes a fraction/);
  // @ts-expect-error: the text is above the line or centered in it.
  assert.throws(() => d.dimensionStyle({ ...style, textPlacement: "below" }), /textPlacement/);
  // @ts-expect-error: tight text stays inside or moves outside.
  assert.throws(() => d.dimensionStyle({ ...style, textFit: "beside" }), /textFit/);
  // @ts-expect-error: the dimension can extend its line, draw a leader or move the text freely.
  assert.throws(() => d.dimensionStyle({ ...style, textMove: "beside" }), /textMove/);
  assert.throws(() => d.dimensionStyle({ ...style, dimensionLineweight: 0.33 }), /0\.33 mm/);
  assert.throws(
    () => d.dimensionStyle({ ...style, textFit: "leader", textPlacement: "centered" }),
    /closed filled arrowheads/,
  );
  assert.throws(
    () =>
      d.dimensionStyle({
        ...style,
        textFit: "outside",
        textMove: "leader",
        textPlacement: "centered",
      }),
    /closed filled arrowheads/,
  );
  d.dimensionStyle({
    ...style,
    name: "OVERRIDE",
    textFit: "leader",
    textMove: "free",
    textPlacement: "centered",
  });
  d.dimensionStyle({ ...feet, fraction: "inline", fractionScale: 1 });
  // A text centered in a line needs its width and two gaps between the extension lines, whatever
  // the ticks reach past them.
  d.dimensionStyle({ ...style, name: "C", arrowhead: "oblique", textPlacement: "centered" });
  assert.throws(
    () => d.linearDimension([0, 0], [6, 0], [0, 2], { style: "C", text: "VERIFY" }),
    /centered in its line/,
  );
  d.linearDimension([0, 0], [7, 0], [0, 2], { style: "C", text: "VERIFY" });
});

test("a tight dimension can extend its line, draw a leader or move its text clear", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial" });

  const style = {
    ...sizes,
    textStyle: "NOTES",
    textHeight: 0.125,
    textGap: 0.0625,
    arrowSize: 0.125,
    extensionOffset: 0.0625,
    extensionBeyond: 0.125,
    arrowhead: "architectural-tick",
    textFit: "outside",
  } as const;

  d.dimensionStyle({ ...style, name: "LINE" });
  d.dimensionStyle({ ...style, name: "FREE", textMove: "free" });
  d.dimensionStyle({ ...style, name: "LEADER", textMove: "leader" });
  d.dimensionStyle({ ...style, name: "OLD", textFit: "leader" });
  d.dimensionStyle({ ...style, name: "IN", textFit: "inside", textMove: "free" });

  for (const name of ["LINE", "FREE", "LEADER", "OLD", "IN"]) {
    d.linearDimension([0.5, 0], [0, 0], [0, 1], { style: name, text: "TEST" });
  }

  d.alignedDimension([0, 0], [0.5, 0], -1, { style: "FREE", text: "TEST" });
  const drawing = d.build();
  assert.deepEqual(lint(drawing), []);
  assert.deepEqual(fromJSON(toJSON(drawing)), drawing);

  const pic = (i: number) => {
    const e = dimension(drawing.entities[i]);
    const s = drawing.dimensionStyles!.find((entry) => entry.name === e.style)!;

    return dimensionPicture(e, s, drawing.textStyles![0]);
  };

  const rounded = (i: number) => pic(i).textMiddle.map((v) => Number(v.toFixed(5)));
  assert.deepEqual(rounded(0), [-0.40685, 1.12713]);
  assert.deepEqual(rounded(1), [0.25, 1.28338]);
  assert.deepEqual(rounded(4), [0.25, 1.12713]);
  assert.deepEqual(rounded(5), [0.25, -1.41264]);
  assert.equal(pic(0).dimensionLines.length, 2);
  assert.equal(pic(1).dimensionLines.length, 1);
  assert.equal(pic(0).leader.length + pic(1).leader.length, 0);
  assert.equal(pic(2).leader.length, 2);
  assert.deepEqual(pic(2), pic(3));
  const back = await readDXF(toDXF(drawing), { geometry: true });

  for (const [name, inside, move] of [
    ["LINE", 0, 0],
    ["FREE", 0, 2],
    ["LEADER", 0, 1],
    ["OLD", 0, 1],
    ["IN", 1, 2],
  ] as const) {
    const s = back.dimensionStyles.find((entry) => entry.name === name);
    assert.ok(s);
    assert.deepEqual([s.textInside, s.textMove ?? 0], [inside, move]);
  }

  for (const [i, e] of back.model.entities!.entries())
    assert.deepEqual(
      ofKind(e, "dimension").textAt,
      pic(i).textPoint.map((v) => Number(v.toFixed(6))),
    );
});

test("textAt moves the line, draws a leader or places the middle of the text", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial" });

  const style = {
    ...sizes,
    name: "S",
    textStyle: "NOTES",
    textHeight: 0.125,
    textGap: 0.0625,
    arrowSize: 0.125,
    extensionOffset: 0.0625,
    extensionBeyond: 0.125,
  } as const;

  d.dimensionStyle(style);
  d.dimensionStyle({ ...style, name: "FREE", textMove: "free" });
  const textAt = [2.75, 1.5];

  for (const textMove of ["line", "leader", "free"] as const) {
    d.linearDimension([0, 0], [2, 0], [0, 1], { style: "S", textAt, textMove });
  }

  d.alignedDimension([2, 0], [0, 0], -1, { style: "FREE", textAt: [0.75, 1] });
  d.alignedDimension([0, 0], [2, 0], 1, { style: "FREE", textMove: "line", scale: 2 });
  d.linearDimension([0, 0], [2, 0], [0, 1], { style: "S", textAt: [2.01, 1] });
  textAt[0] = 20;
  const built = d.build();
  assert.deepEqual(lint(built), []);
  assert.deepEqual(fromJSON(toJSON(built)), built);

  const pictures = built.entities.map((item) => {
    const e = dimension(item);
    const s = built.dimensionStyles!.find((entry) => entry.name === e.style)!;

    return dimensionPicture(e, s, built.textStyles![0]);
  });

  const [line, leader, free, aligned, , near] = pictures;
  assert.ok(line && leader && free && aligned && near);
  const round = (point: readonly number[]) => point.map((v) => Number(v.toFixed(5)));
  assert.deepEqual(line.definitionPoint, [2, 1.5]);
  assert.deepEqual(round(line.textMiddle), [2.75, 1.62632]);
  assert.equal(line.dimensionLines.length, 2);
  assert.deepEqual(leader.definitionPoint, [2, 1]);
  assert.deepEqual(round(leader.textMiddle), [2.9132, 1.62632]);
  assert.equal(leader.leader.length, 2);
  assert.deepEqual(leader.leader[0], [
    [1, 1],
    [2.6875, 1.5],
  ]);
  assert.deepEqual(free.definitionPoint, [2, 1]);
  assert.deepEqual(free.textMiddle, [2.75, 1.5]);
  assert.equal(free.leader.length, 0);
  assert.deepEqual(aligned.textMiddle, [0.75, 1]);
  assert.equal(aligned.dimensionLines.length, 2);
  assert.ok(near.textPoint[0] > 2.125);
  const back = await readDXF(toDXF(built), { geometry: true });

  for (const [i, entity] of back.model.entities!.entries()) {
    const e = ofKind(entity, "dimension");
    assert.deepEqual(
      e.textAt,
      pictures[i]!.textPoint.map((v) => Number(v.toFixed(6))),
    );
    assert.equal(e.placed, i === 4 ? undefined : true);
    assert.equal(e.overrides?.textMove, [0, 1, 2, undefined, 0, undefined][i]);
    assert.equal(e.overrides?.scale, i === 4 ? 2 : undefined);
  }
});

test("a dimension can put its figure above or in the line without changing its style", async () => {
  const d = createDrawing();
  d.dimensionStyle(arrows);
  d.dimensionStyle({ ...arrows, name: "BREAK", textPlacement: "centered" });
  d.linearDimension([0, 0], [15, 0], [0, 2], { style: "ARROWS", textPlacement: "centered" });
  d.linearDimension([0, 0], [15, 0], [0, 2], { style: "ARROWS" });
  d.alignedDimension([0, 0], [15, 0], 2, { style: "BREAK", textPlacement: "above" });
  d.alignedDimension([0, 0], [15, 0], 2, { style: "BREAK" });
  const built = d.build();
  assert.deepEqual(lint(built), []);
  assert.deepEqual(fromJSON(toJSON(built)), built);

  const pictures = built.entities.map((item) => {
    const e = dimension(item);
    const style = built.dimensionStyles!.find((s) => s.name === e.style)!;

    return dimensionPicture(e, style, undefined);
  });

  assert.deepEqual(
    pictures.map((p) => p.dimensionLines.length),
    [2, 1, 1, 2],
  );
  assert.deepEqual(pictures[0]!.textMiddle, pictures[3]!.textMiddle);
  assert.deepEqual(pictures[1]!.textMiddle, pictures[2]!.textMiddle);
  const read = await readDXF(toDXF(built), { geometry: true });
  assert.deepEqual(
    read.model.entities!.map((e) => ofKind(e, "dimension").overrides?.textVertical),
    [0, undefined, 1, undefined],
  );
});

test("an invalid placement or an unsupported override pair is caught before drawing", () => {
  const d = createDrawing();
  d.dimensionStyle(arrows);
  d.dimensionStyle({ ...arrows, name: "MOVE", textFit: "leader" });
  assert.throws(
    // @ts-expect-error: textPlacement names one of the two supported settings.
    () => d.radiusDimension([0, 0], [8, 0], { style: "ARROWS", textPlacement: "below" }),
    /textPlacement/,
  );
  assert.throws(
    () => d.alignedDimension([0, 0], [8, 0], 2, { style: "MOVE", textPlacement: "centered" }),
    /centered text/,
  );
  d.linearDimension([0, 0], [8, 0], [0, 2], { style: "ARROWS" });
  const built = d.build();
  const bad = { ...dataOf(built.entities[0]!), textPlacement: "below" };
  const [problem] = lint({ ...built, entities: wrong([bad]) });
  assert.match(problem!.message, /textPlacement/);
});

test("a placed dimension checks the point, movement and combinations it cannot lay out", () => {
  const d = createDrawing();
  d.dimensionStyle(arrows);
  d.dimensionStyle({ ...arrows, name: "CENTER", textFit: "outside", textPlacement: "centered" });
  const at = { style: "ARROWS", textAt: [2, 5] } as const;
  assert.throws(
    () => d.linearDimension([0, 0], [8, 0], [0, 2], { ...at, textBelow: "MIN." }),
    /textBelow.*textAt/,
  );
  assert.throws(
    () => d.alignedDimension([0, 0], [8, 0], 2, { ...at, textAt: [NaN, 5] }),
    DrawingError,
  );
  assert.throws(() => d.alignedDimension([0, 0], [8, 0], 2, { ...at, textAt: [3] }), /textAt/);
  assert.throws(
    // @ts-expect-error give the name of the movement here
    () => d.linearDimension([0, 0], [8, 0], [0, 2], { ...at, textMove: 1 }),
    /textMove/,
  );
  assert.throws(
    () => d.alignedDimension([0, 0], [8, 0], 2, { style: "CENTER", textMove: "leader" }),
    /centered text/,
  );
  d.linearDimension([0, 0], [8, 0], [0, 2], at);
  const built = d.build();
  const bad = { ...dataOf(built.entities[0]!), textMove: "float" };
  const [problem] = lint({ ...built, entities: wrong([bad]) });
  assert.match(problem!.message, /textMove/);
});

test("a short leader needs clearance and ticks outside the span use their own size", () => {
  // A space adds one design unit below the capitals. Rounding the cap height too early
  // can change which side of the clearance boundary a zero-gap landing is on.
  for (const [font, cap] of [
    ["Arial", 1466],
    ["Courier New", 1170],
  ] as const) {
    const { frame } = layoutDimensionText({
      value: "A A",
      height: 1,
      font,
      at: [0, 0],
    });

    assert.ok(Math.abs(frame[3] - frame[1] - (cap + 1) / cap) < 1e-12);
  }

  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial" });

  const style = {
    ...sizes,
    textStyle: "NOTES",
    textHeight: 0.125,
    arrowhead: "architectural-tick",
    extensionOffset: 0.0625,
    extensionBeyond: 0,
    textGap: 0.0625,
    textFit: "leader",
  } as const;

  d.dimensionStyle({ ...style, name: "SHORT", arrowSize: 0.2 });
  d.dimensionStyle({ ...style, name: "ROOM", arrowSize: 0.05 });
  d.dimensionStyle({
    ...style,
    name: "CENTER",
    arrowSize: 0.125,
    textGap: 0,
    textPlacement: "centered",
  });

  for (const name of ["SHORT", "ROOM", "CENTER"]) {
    d.linearDimension([0, 0], [0.05, 0], [0, 1], { style: name, text: "WIDE TEXT" });
  }

  const built = d.build();

  const pictures = built.entities.map((item) => {
    const e = dimension(item);
    const s = built.dimensionStyles!.find((entry) => entry.name === e.style)!;

    // A file's line extension can differ from the tick size.
    return dimensionPicture(e, { ...s, lineExtension: 0.15 }, built.textStyles![0]);
  });

  const [short, room, center] = pictures;
  assert.ok(short && room && center);
  assert.equal(short.leader.length, 0);
  assert.deepEqual(short.textPoint, short.textMiddle);
  assert.deepEqual(
    short.textMiddle.map((n) => Number(n.toFixed(5))),
    [0.1475, 1.32504],
  );
  assert.equal(short.dimensionLines.length, 3);
  assert.deepEqual(short.dimensionLines[0]?.[1], [-0.2, 1]);
  assert.equal(room.leader.length, 2);
  assert.equal(room.dimensionLines.length, 4);
  assert.deepEqual(room.dimensionLines[0]?.[1], [-0.05, 1]);
  assert.equal(center.leader.length, 1);
  assert.deepEqual(center.leader[0]?.[1], [0.0625, 1.125]);
  const warnings = lint(built);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]!.severity, "warning");
  assert.match(warnings[0]!.message, /textGap 0.*clearance.*textAt/);

  // Long measurements stay inside. A free point and an elbow well beyond the limit are stable.
  d.linearDimension([0, 0], [10, 0], [0, 1], { style: "CENTER" });
  d.linearDimension([0, 0], [0.05, 0], [0, 1], {
    style: "CENTER",
    text: "WIDE TEXT",
    textAt: [0, 2],
    textMove: "free",
  });
  d.linearDimension([0, 0], [0.05, 0], [0, -1], { style: "CENTER", text: "WIDE TEXT" });
  assert.deepEqual(lint(d.build()), warnings);
});

test("two gaps fit between ticks only as far as the written points allow", () => {
  const picture = (x: number) =>
    dimensionPicture(
      {
        kind: "linear-dimension",
        layer: "0",
        style: "TICKS",
        from: [0, 0],
        to: [x, 0.0625],
        line: [-0.5, 0.866025],
        angle: 30,
        text: "WIDE TEXT",
      },
      { ...ticks, textFit: "leader", textGap: 0.0625 },
    );

  // The first endpoint rounds to 0.108253, just short of a span of 0.125.
  assert.equal(picture(0.125 * Math.cos(Math.PI / 6)).dimensionLines.length, 4);
  assert.equal(picture(0.108254).dimensionLines.length, 1);
});

test("closed arrows turn out when their bases and two gaps no longer fit", () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial" });

  const style = {
    ...sizes,
    name: "D",
    textStyle: "NOTES",
    textFit: "outside",
    textHeight: 0.125,
    arrowSize: 0.125,
    textGap: 0.0625,
    extensionBeyond: 0.125,
    extensionOffset: 0.0625,
  } as const;

  d.dimensionStyle(style);
  d.dimensionStyle({ ...style, name: "FREE", textMove: "free", textGap: 0, extensionBeyond: 0 });
  d.dimensionStyle({ ...style, name: "CENTER", textMove: "free", textPlacement: "centered" });

  for (const length of [0.374, 0.375]) {
    d.linearDimension([0, 0], [length, 0], [0, 1], { style: "D", text: "WIDE" });
  }

  d.linearDimension([0, 0], [0.5, 0], [0, 1], { style: "FREE", text: "WIDE TEXT" });

  // Only the text or the arrows fit. The wider stays between the ends.
  for (const text of ["I", "TEST"]) {
    d.linearDimension([0, 0], [text === "I" ? 0.44 : 0.65, 0], [0, 1], { style: "CENTER", text });
  }

  assert.throws(
    () => d.linearDimension([0, 0], [0.125, 0], [0, 1], { style: "D", textBelow: "NOTE" }),
    /textBelow/,
  );
  const drawing = d.build();

  const [short, exact, free, narrow, wide] = drawing.entities.map((e) => {
    const dim = dimension(e);
    const s = drawing.dimensionStyles!.find((entry) => entry.name === dim.style)!;

    return dimensionPicture(dim, s, drawing.textStyles![0]);
  });

  assert.deepEqual(short!.dimensionLines[0], [
    [-0.125, 1],
    [-0.25, 1],
  ]);
  assert.equal(short!.arrowheads[0]![1]![0], -0.125);
  assert.equal(exact!.arrowheads[0]![1]![0], 0.125);
  assert.equal(exact!.dimensionLines[0]![1][0], 0.25);
  assert.deepEqual(free!.textMiddle, [0.25, 1.125]);
  assert.ok(narrow!.textMiddle[1] > 1);
  assert.equal(narrow!.arrowheads[0]![1]![0], 0.125);
  assert.equal(wide!.textMiddle[1], 1);
  assert.equal(wide!.arrowheads[0]![1]![0], -0.125);
});

test("a stacked fraction, words below the line and a text moved out are drawn and read back", async () => {
  const style = { ...sizes, textHeight: 0.125, arrowSize: 0.125, textGap: 0.0625 } as const;
  const feet = { units: "architectural", precision: 4, measurementScale: 12 } as const;
  assert.equal(
    measurementText(4.119792, { ...feet, fraction: "stacked", fractionScale: 0.75 }),
    `4'-1{\\H0.75x;\\S7/16;}"`,
  );
  assert.equal(
    measurementText(4.119792, { ...feet, fraction: "diagonal" }),
    `4'-1{\\H1x;\\S7#16;}"`,
  );
  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.dimensionStyle({
    ...style,
    name: "S",
    textStyle: "NOTES",
    arrowhead: "oblique",
    textFit: "leader",
  });
  d.linearDimension([0, 0], [10, 0], [0, 2], { style: "S", textBelow: "WINDOW HEAD HT." });
  d.linearDimension([0, 5], [0.1, 5], [0, 7], { style: "S", id: "short" });
  const drawing = d.build();

  const [below, short] = drawing.entities.map((e) =>
    dimensionPicture(dimension(e), drawing.dimensionStyles![0]!, drawing.textStyles![0]),
  );

  // The words stand a gap under the line, and the file holds the line's middle for the text.
  assert.equal(below!.below?.label.value, "WINDOW HEAD HT.");
  assert.ok(below!.below!.middle[1] < 2 && below!.textMiddle[1] > 2);
  assert.deepEqual(below!.textPoint, [5, 2]);
  // A text with no room moves out on a leader of two lines from the middle of the dimension line.
  assert.equal(short!.leader.length, 2);
  assert.deepEqual(short!.leader[0]![0], [0.05, 7]);
  const dxf = toDXF(drawing);
  assert.ok(dxf.includes("\r\n1\r\n<>\\XWINDOW HEAD HT.\r\n"));
  const read = await readDXF(dxf, { geometry: true });

  const first = ofKind(read.model.entities?.[0], "dimension");

  assert.deepEqual([first.text, first.textBelow], [undefined, "WINDOW HEAD HT."]);
  assert.equal(read.dimensionStyles.find((s) => s.name === "S")?.textMove, 1);
  assert.equal(read.dimensionStyles.find((s) => s.name === "S")?.arrowheadBlock, "_Oblique");
});

test("a dimension's text is cut at its first \\X that no backslash escapes, and <> alone is the measurement", () => {
  assert.deepEqual(dimensionTextParts("<>"), {});
  assert.deepEqual(dimensionTextParts("<>\\XBELOW"), { textBelow: "BELOW" });
  assert.deepEqual(dimensionTextParts("DIR\\\\XREF <>"), { text: "DIR\\\\XREF <>" });
  assert.deepEqual(dimensionTextParts("A\\\\\\XB"), { text: "A\\\\", textBelow: "B" });
});

test("a radius, a diameter and a jogged radius dimension are built, written and read back", async () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.dimensionStyle({ ...sizes, name: "JOG", jogAngle: 30 });
  d.radiusDimension([0, 0], [3, 4], { style: "S", id: "r" });
  d.diameterDimension([10, 0], [10, 2], { style: "S", text: "<> TYP.", textFromCenter: 1 });
  d.joggedRadiusDimension([0, 0], [30, 40], [20, 20], [24, 30], { style: "JOG" });
  const drawing = d.build();
  assert.deepEqual(lint(drawing), []);
  assert.deepEqual(fromJSON(toJSON(drawing)), drawing);
  const read = await readDXF(toDXF(drawing), { geometry: true });
  const radial = (read.model.entities ?? []).filter((e) => e.kind === "radial-dimension");
  assert.deepEqual(
    radial.map((e) => [e.type, e.center, e.point, e.measurement]),
    [
      ["radius", [0, 0], [3, 4], 5],
      ["diameter", [10, 0], [10, 2], 4],
      ["jogged-radius", [0, 0], [30, 40], 50],
    ],
  );
  assert.equal(radial[1]!.text, "<> TYP.");
  assert.equal(radial[1]!.placed, true);
  assert.deepEqual(
    [radial[2]!.start, radial[2]!.jog],
    [
      [20, 20],
      [24, 30],
    ],
  );
  // The leading CAD app writes R and the diameter sign before the measurement itself.
  const style = drawing.dimensionStyles![0]!;
  assert.equal(dimensionPicture(dimension(drawing.entities[0]), style).label.value, "R5.00");
});

test("a radial dimension is refused where the leading CAD app would draw what tsdraft does not", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.dimensionStyle({ ...sizes, name: "PRE", prefix: "L=" });
  // A style's prefix may stand in place of the R the app writes.
  assert.throws(
    () => d.radiusDimension([0, 0], [3, 4], { style: "PRE" }),
    /its style has a prefix/,
  );
  assert.throws(() => d.radiusDimension([0, 0], [0, 0.0000001], { style: "S" }), /no radius/);
  assert.throws(
    () => d.dimensionStyle({ ...sizes, name: "STEEP", jogAngle: 95 }),
    /jogAngle must be a number of degrees from 5 to 90/,
  );
  assert.throws(
    () => d.radiusDimension([0, 0], [3, 4], { style: "S", textFromCenter: Number.NaN }),
    /textFromCenter/,
  );
  // A jog so near the arc that its last stretch cannot hold the text.
  assert.throws(
    () => d.joggedRadiusDimension([0, 0], [120, 0], [118, 0.5], [119.7, 0.1], { style: "S" }),
    /shorter than its text/,
  );
});

test("an angular dimension is built, written and read back, its arc's point picking the angle", async () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.angularDimension([0, 0], [2, 0], [0, 2], [3, 3], { style: "S", id: "a" });
  // Its point on the far side of the vertex picks the rest of the turn.
  d.angularDimension([0, 0], [2, 0], [0, 2], [-3, -3], { style: "S", text: "<> TYP." });
  const drawing = d.build();
  assert.deepEqual(lint(drawing), []);
  assert.deepEqual(fromJSON(toJSON(drawing)), drawing);
  const style = drawing.dimensionStyles![0]!;
  assert.deepEqual(
    drawing.entities.map((e) => dimensionPicture(dimension(e), style).label.value),
    ["90°", "270° TYP."],
  );
  const read = await readDXF(toDXF(drawing), { geometry: true });
  const angular = (read.model.entities ?? []).filter((e) => e.kind === "angular-dimension");
  assert.deepEqual(
    angular.map((e) => [e.type, e.vertex, e.from, e.to, e.at, Math.round(e.measurement!)]),
    [
      ["three-point", [0, 0], [2, 0], [0, 2], [3, 3], 90],
      ["three-point", [0, 0], [2, 0], [0, 2], [-3, -3], 270],
    ],
  );
  // An angle too large for degrees reads as no angle.
  const huge = toDXF(drawing).replace("42\r\n1.5707963267949\r\n", "42\r\n1e308\r\n");
  const hugeRead = await readDXF(huge, { geometry: true });
  assert.equal(ofKind(hugeRead.model.entities?.[0], "angular-dimension").measurement, undefined);
});

test("an angle is written in each unit and precision as the leading CAD app writes it", () => {
  const at = (degrees: number, style: Parameters<typeof angleNumber>[1]): string =>
    angleNumber((degrees * Math.PI) / 180, style);

  const dms = { angleUnits: "degrees-minutes-seconds" } as const;
  // Each from a case the app drew, of the angle its points make.
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 8].map((places) => at(123.456705888, { ...dms, anglePrecision: places })),
    [
      "123°",
      "123°27'",
      "123°27'",
      `123°27'24"`,
      `123°27'24"`,
      `123°27'24.1"`,
      `123°27'24.14"`,
      `123°27'24.1412"`,
    ],
  );
  // Rounding carries into the minutes and the degrees.
  assert.equal(at(45.999993816, { ...dms, anglePrecision: 5 }), `46°0'0.0"`);
  assert.equal(at(45.999993816, { ...dms, anglePrecision: 6 }), `45°59'59.98"`);
  assert.equal(at(123.456705888, { anglePrecision: 2 }), "123.46°");
  assert.equal(at(89.995007537, { anglePrecision: 2 }), "90.00°");
  assert.equal(at(45.000007829, { angleUnits: "grads", anglePrecision: 2 }), "50.00g");
  assert.equal(at(20.000009666, { angleUnits: "radians", anglePrecision: 3 }), "0.349r");
  assert.deepEqual(
    (["leading", "trailing", "both"] as const).map((zeros) =>
      at(0.5, { anglePrecision: 2, suppressAngleZeros: zeros }),
    ),
    [".50°", "0.5°", ".5°"],
  );
});

test("an angular dimension is refused where the leading CAD app would draw what tsdraft does not", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.dimensionStyle({ ...sizes, name: "OUT", textFit: "leader" });
  assert.throws(
    () => d.angularDimension([0, 0], [0, 0], [0, 2], [3, 3], { style: "S" }),
    /no direction/,
  );
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [0, 2], [0, 0], { style: "S" }),
    /no radius/,
  );
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [4, 0], [3, 3], { style: "S" }),
    /no angle/,
  );
  // The arc through one of its points, whose extension line runs either way by a rounding.
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [0, 2], [1.2, 1.6], { style: "S" }),
    /passes through one of its two points/,
  );
  // The arc's point on one of the lines, where a rounding picks the angle or the rest of the turn.
  assert.throws(
    () => d.angularDimension([1.1, 2.3], [1.2, 2.37], [1.03, 2.4], [1.3, 2.44], { style: "S" }),
    /on one of its two lines/,
  );
  // A centered text that leaves the arc no room each side, with no marks to turn.
  d.dimensionStyle({ ...sizes, name: "BARE", arrowSize: 0, textPlacement: "centered" });
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [2, 0.05], [1, 0.01], { style: "BARE" }),
    /too short for its text "centered"/,
  );
  // The rest of the turn, its centered text and arrowheads too wide for each half of it.
  d.dimensionStyle({
    ...sizes,
    name: "WIDE",
    textPlacement: "centered",
    textHeight: 0.25,
    textGap: 0.1,
    extensionOffset: 0,
    extensionBeyond: 0,
  });
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [2, -0.2], [-0.55, 0], { style: "WIDE" }),
    /too short for its text "centered"/,
  );
  // An arc of all but a whole turn, which its 6 decimals write with one angle at both ends.
  d.dimensionStyle({ ...sizes, name: "THIN", arrowSize: 0 });
  assert.throws(
    () => d.angularDimension([0, 0], [1000, 0], [1000, 0.000007], [-2000, 0], { style: "THIN" }),
    /all but a whole turn/,
  );
  // Closed arrowheads longer than the arc is wide.
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [0, 2], [0.04, 0.04], { style: "S" }),
    /as long as its arc is wide/,
  );
  // A text too wide for the arc, which "leader" moves outside.
  assert.throws(
    () => d.angularDimension([0, 0], [2, 0], [2, 0.1], [0.5, 0.01], { style: "OUT" }),
    /too short for its text/,
  );
  assert.throws(
    () => d.dimensionStyle({ ...sizes, name: "BAD", anglePrecision: 9 }),
    /anglePrecision must be a whole number from 0 to 8/,
  );
});

test("a style's text mask is kept by the builder, written, plotted and boxed", () => {
  const masked = (textMask?: boolean | { color: number }) => {
    const d = createDrawing({ units: "ft" });
    d.textStyle({ name: "NOTES", font: "Arial" });
    d.dimensionStyle(
      textMask === undefined
        ? { ...sizes, name: "MASKED" }
        : { ...sizes, name: "MASKED", textMask },
    );
    d.linearDimension([0, 0], [100, 0], [50, 20], { style: "MASKED" });

    return d.build();
  };

  assert.deepEqual(masked(true).dimensionStyles?.[0]?.textMask, true);
  assert.deepEqual(masked({ color: 3 }).dimensionStyles?.[0]?.textMask, { color: 3 });
  assert.equal(masked(false).dimensionStyles?.[0]?.textMask, undefined);
  assert.match(toDXF(masked(true)), /\r\n *69\r\n *1\r\n/);
  assert.match(toSVG(masked(true)), /data-part="mask"/);
  assert.doesNotMatch(toSVG(masked()), /data-part="mask"/);

  // The mask grows the text's box by a quarter of its height each side, past the dimension's top.
  const top = (drawing: Drawing) =>
    extents(
      drawing.entities,
      drawing.textStyles,
      [],
      undefined,
      undefined,
      undefined,
      drawing.dimensionStyles,
    )[3];

  assert.ok(top(masked(true)) > top(masked()), `${top(masked(true))} ${top(masked())}`);
});

test("an arc length dimension is built, written and read back, with the arc symbol before its text", async () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.dimensionStyle({ ...sizes, name: "BARE", arcSymbol: "none" });
  d.arcLengthDimension([0, 0], 10, 30, 120, [0, 13], { style: "S", id: "l" });
  d.arcLengthDimension(
    [20, 0],
    10,
    30,
    60,
    [20 + 13 * Math.cos(Math.PI / 4), 13 * Math.sin(Math.PI / 4)],
    {
      style: "BARE",
      text: "<> TYP.",
    },
  );
  const drawing = d.build();
  assert.deepEqual(lint(drawing), []);
  assert.deepEqual(fromJSON(toJSON(drawing)), drawing);
  const style = drawing.dimensionStyles![0]!;
  const picture = dimensionPicture(dimension(drawing.entities[0]), style);
  assert.equal(picture.label.value, "15.71");
  // The symbol is a half circle before the text, the last of its arcs.
  assert.equal(picture.dimensionArcs.length, 2);
  const read = await readDXF(toDXF(drawing), { geometry: true });
  const arcs = (read.model.entities ?? []).filter((e) => e.kind === "arc-length-dimension");
  assert.deepEqual(
    arcs.map((e) => [
      e.center,
      Number(e.radius.toFixed(6)),
      Math.round(e.startAngle),
      Math.round(e.endAngle),
    ]),
    [
      [[0, 0], 10, 30, 120],
      [[20, 0], 10, 30, 60],
    ],
  );
  assert.equal(Number(arcs[0]!.measurement!.toFixed(6)), Number(((10 * Math.PI) / 2).toFixed(6)));
  assert.equal(arcs[1]!.text, "<> TYP.");
  // A right angle about a far center, whose ends' decimals put it a hair under, runs along radii.
  const far = createDrawing({ units: "in" });
  far.dimensionStyle({ ...sizes, name: "S" });
  far.arcLengthDimension([1000, 2000], 10, 2, 92, [1000, 2013], { style: "S" });
  const farDrawing = far.build();
  const [from, to] = dimensionPicture(dimension(farDrawing.entities[0]), style).extensionLines[0]!;
  const [cx, cy] = [1000, 2000];
  assert.ok(
    Math.abs((from[0] - cx) * (to[1] - from[1]) - (from[1] - cy) * (to[0] - from[0])) < 1e-6,
  );
});

test("an arc length dimension is refused where the leading CAD app would draw what tsdraft does not", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  assert.throws(
    () => d.arcLengthDimension([0, 0], 10, 30, 30, [0, 13], { style: "S" }),
    /measures no arc/,
  );
  assert.throws(
    () => d.arcLengthDimension([0, 0], 10, 30, 120, [0, 0], { style: "S" }),
    /no radius/,
  );
  assert.throws(
    () => d.arcLengthDimension([0, 0], 10, 30, 120, [0, 10], { style: "S" }),
    /on the arc it measures/,
  );
  // Inside an arc under a right angle.
  assert.throws(
    () => d.arcLengthDimension([0, 0], 10, 30, 60, [5, 5], { style: "S" }),
    /inside an arc under a right angle/,
  );
  // Words below with the symbol.
  assert.throws(
    () => d.arcLengthDimension([0, 0], 10, 30, 120, [0, 13], { style: "S", textBelow: "MIN." }),
    /with the arc symbol/,
  );
  assert.throws(
    () => d.arcLengthDimension([0, 0], -10, 0, 90, [0, 13], { style: "S" }),
    /0 or less/,
  );
  // A centered text too wide for its arc, with no marks to turn.
  d.dimensionStyle({
    ...sizes,
    name: "BARE",
    arrowSize: 0,
    textPlacement: "centered",
    arcSymbol: "none",
  });
  assert.throws(
    () => d.arcLengthDimension([0, 0], 1, 0, 10, [1.3, 0.11], { style: "BARE", text: "VERIFY" }),
    /too short for its text "centered"/,
  );
  // A text too wide for its own arc, which "leader" moves outside.
  d.dimensionStyle({
    ...sizes,
    name: "OUT",
    textFit: "leader",
    textHeight: 0.125,
    arcSymbol: "none",
  });
  assert.throws(
    () =>
      d.arcLengthDimension([0, 0], 10, 0, 5, [25, 1], { style: "OUT", text: "VERIFY IN FIELD" }),
    /too short for its text/,
  );
  // Ticks longer than the arc is wide, turned outward, whose tails would meet round the back.
  d.dimensionStyle({
    ...sizes,
    name: "TICKS",
    arrowhead: "architectural-tick",
    textPlacement: "centered",
    textHeight: 0.125,
    arrowSize: 0.25,
    textGap: 0.04,
  });
  assert.throws(
    () => d.arcLengthDimension([0, 0], 0.25, 0, 270, [0.1, 0], { style: "TICKS", text: "VERIFY" }),
    /meet round the back/,
  );
  // More digits than a measurement's writing holds.
  d.dimensionStyle({ ...sizes, name: "LONG", precision: 8, measurementScale: 304.8 });
  assert.throws(
    () => d.arcLengthDimension([0, 0], 25000, 0, 90, [0, 26000], { style: "LONG" }),
    /16 digits/,
  );
  assert.throws(
    () => d.dimensionStyle({ ...sizes, name: "BAD", arcSymbol: wrong("after") }),
    /arcSymbol must be "before", "above" or "none"/,
  );
});

test("an ordinate dimension is built, written and read back, its leader jogged or straight", async () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  d.ordinateDimension([3, 2], [3, 12], { style: "S", axis: "x" });
  d.ordinateDimension([-3, 2], [-13, -1], { style: "S", axis: "y", origin: [1, 1], id: "o" });
  // A jog of a hundred-thousandth at a million out is drawn straight, and one of a ten-thousandth
  // jogs, and so do jogs of exactly 1e-10 of the coordinate in decimals.
  d.ordinateDimension([1000000, 2], [1000000.00001, 12], { style: "S", axis: "x" });
  d.ordinateDimension([1000000, 2], [1000000.0002, 12], { style: "S", axis: "x" });
  d.ordinateDimension([2, 100000], [12, 100000.00001], { style: "S", axis: "y" });
  d.ordinateDimension([10000, 2], [10000.000001, 12], { style: "S", axis: "x" });
  // As the leading CAD app reads the written numbers, a jog of 1e-10 of the coordinate is a hair
  // under at 30000, which a correctly rounded reading puts a hair over, and a hair over at 70000.
  d.ordinateDimension([30000, 2], [30000.000003, 12], { style: "S", axis: "x" });
  d.ordinateDimension([70000, 2], [70000.000007, 12], { style: "S", axis: "x" });
  const drawing = d.build();
  assert.deepEqual(lint(drawing), []);
  assert.deepEqual(fromJSON(toJSON(drawing)), drawing);
  const style = drawing.dimensionStyles![0]!;

  const [up, left, straight, jogged, ...edges] = drawing.entities.map((e) =>
    dimensionPicture(dimension(e), style),
  );

  assert.equal(up!.label.value, "3.00");
  assert.deepEqual(up!.extensionLines, [
    [
      [3, 2.5],
      [3, 12 + 0.5 + up!.textWidth],
    ],
  ]);
  // Left from the feature, 3 below the line: a jog from 4 arrow sizes short of the end to 2.
  assert.equal(left!.label.value, "1.00");
  assert.deepEqual(
    left!.extensionLines.map(([a, b]) => [a, b]),
    [
      [
        [-3.5, 2],
        [-9, 2],
      ],
      [
        [-9, 2],
        [-11, -1],
      ],
      [
        [-11, -1],
        [-13 - 0.5 - left!.textWidth, -1],
      ],
    ],
  );
  assert.deepEqual(straight!.extensionLines[0]![1], [
    heldNumber(1000000.00001),
    12 + 0.5 + straight!.textWidth,
  ]);
  assert.equal(straight!.extensionLines.length, 1);
  assert.equal(jogged!.extensionLines.length, 3);
  assert.deepEqual(
    edges.map((picture) => picture.extensionLines.length),
    [3, 3, 1, 3],
  );
  // Two numbers written a ten-thousandth apart at 1e12 are one as the leading CAD app reads them,
  // so the leader is level with its feature and runs back, down.
  const ordinate = ofKind(drawing.entities[0], "ordinate-dimension");

  const level: OrdinateDimension = {
    ...ordinate,
    feature: [3, 1e12],
    leaderEnd: [3.0001, 1e12 + 0.0001],
  };

  const [start, stop] = dimensionPicture(level, style).extensionLines[0]!;
  assert.ok(start[1] < 1e12 && stop[1] < start[1], `${start} to ${stop}`);
  // Each point is placed in the numbers the leading CAD app holds, so no line of a leader comes
  // out of no length as that app reads it back, even where an arrow size is a hair at 1e12.
  const hair = { ...style, arrowSize: 0.00014, extensionOffset: 0 };

  const thin: OrdinateDimension = {
    ...ordinate,
    feature: [3, 1e12],
    leaderEnd: [4, 1e12 + 0.0007],
  };

  const lines = dimensionPicture(thin, hair).extensionLines;
  assert.equal(lines.length, 3);

  for (const [from, to] of lines) {
    assert.notDeepEqual(from.map(heldNumber), to.map(heldNumber), `${from} to ${to}`);
  }

  // The end's side of the leader is placed from the end, however far out the feature is.
  const far: OrdinateDimension = { ...ordinate, feature: [3, 1e16], leaderEnd: [3, 1] };
  const centered = { ...style, textPlacement: "centered" } as const;
  assert.deepEqual(dimensionPicture(far, centered).extensionLines.at(-1)![1], [3, 1]);
  const above = dimensionPicture(far, style);
  assert.deepEqual(above.extensionLines.at(-1)![1], [3, 1 - 0.5 - above.textWidth]);
  const farJog = dimensionPicture({ ...far, leaderEnd: [4, 1] }, style);

  assert.deepEqual(
    farJog.extensionLines.slice(1).map(([from, to]) => [from, to]),
    [
      [
        [3, 5],
        [4, 3],
      ],
      [
        [4, 3],
        [4, 1 - 0.5 - farJog.textWidth],
      ],
    ],
  );
  const read = await readDXF(toDXF(drawing), { geometry: true });
  const ordinates = (read.model.entities ?? []).filter((e) => e.kind === "ordinate-dimension");
  assert.deepEqual(
    ordinates.slice(0, 2).map((e) => [e.axis, e.origin, e.feature, e.leaderEnd, e.measurement]),
    [
      ["x", [0, 0], [3, 2], [3, 12], 3],
      ["y", [1, 1], [-3, 2], [-13, -1], 1],
    ],
  );
});

test("an ordinate leader follows its placed text, even back across the feature, unless it is free", async () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S", textMove: "free" });
  const x = { axis: "x", style: "S", textAt: [3, -8] } as const;
  d.ordinateDimension([3, 2], [3, 12], x);
  d.ordinateDimension([3, 2], [18, 3], { ...x, textMove: "line", textPlacement: "centered" });
  d.ordinateDimension([3, 2], [18, 3], { ...x, textMove: "leader", textBelow: "MIN" });
  d.ordinateDimension([3, 2], [3, 12], { ...x, axis: "y", textAt: [3.125, 7], textMove: "line" });
  const made = d.build();
  assert.deepEqual(fromJSON(toJSON(made)), made);

  const pictures = made.entities.map((e) =>
    dimensionPicture(dimension(e), made.dimensionStyles![0]!),
  );

  const [free, line, leader, short] = pictures;
  assert.equal(free!.ordinateEnd, undefined);
  assert.deepEqual(free!.extensionLines, [
    [
      [3, 2.5],
      [3, 12],
    ],
  ]);
  assert.deepEqual(line!.ordinateEnd, [3, -8 + (0.5 + line!.textWidth / 2)]);
  assert.deepEqual(line!.extensionLines, [[[3, 1.5], line!.ordinateEnd]]);
  assert.deepEqual(leader!.textPoint, x.textAt);
  assert.ok(leader!.textMiddle[0] < 3 && leader!.below!.middle[0] > 3);
  // Even though the gap puts the end to the left of the feature, the jog starts to its right.
  assert.ok(short!.ordinateEnd![0] < 3);
  assert.deepEqual(short!.extensionLines[0], [
    [3.5, 2],
    [5, 2],
  ]);
  assert.deepEqual(
    lint(made).map((w) => [w.rule, w.severity]),
    [["dimension", "warning"]],
  );
  const read = await readDXF(toDXF(made), { geometry: true });
  const dims = read.model.entities!.filter((e) => e.kind === "ordinate-dimension");
  assert.deepEqual(
    dims.map((e) => [e.axis, e.placed, e.textAt, e.overrides?.textMove]),
    [
      ["x", true, [3, -8], undefined],
      ["x", true, [3, -8], 0],
      ["x", true, [3, -8], 1],
      ["y", true, [3.125, 7], 0],
    ],
  );
  assert.deepEqual(
    dims.map((e) => e.leaderEnd),
    pictures.map((p) => p.ordinateEnd?.map((n) => +n.toFixed(6)) ?? [3, 12]),
  );
});

test("an ordinate dimension needs an axis and a leader, and lint warns of one whose leader runs across", () => {
  const d = createDrawing({ units: "in" });
  d.dimensionStyle({ ...sizes, name: "S" });
  assert.throws(
    // @ts-expect-error: an ordinate dimension's axis is "x" or "y".
    () => d.ordinateDimension([0, 0], [0, 5], { style: "S", axis: "z" }),
    /axis must be "x" or "y"/,
  );
  assert.throws(
    // @ts-expect-error: an ordinate dimension has an axis.
    () => d.ordinateDimension([0, 0], [0, 5], { style: "S" }),
    /axis must be "x" or "y"/,
  );
  assert.throws(
    () => d.ordinateDimension([2, 3], [2.0000001, 3], { style: "S", axis: "x" }),
    /has no leader/,
  );
  assert.throws(
    () => d.ordinateDimension([3, 1e12], [3, 1e12 + 0.0001], { style: "S", axis: "x" }),
    /has no leader/,
  );
  d.ordinateDimension([2, 3], [9, 4], { style: "S", axis: "x" });
  assert.deepEqual(
    lint(d.build()).map((x) => [x.rule, x.severity]),
    [["dimension", "warning"]],
  );
});
