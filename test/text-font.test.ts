import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDrawing,
  lintEdit,
  measureText,
  pdfFace,
  pictureDrawing,
  readTextFont,
  textFontOf,
  textStartOffset,
  toDXF,
  toSVG,
  withTextFonts,
} from "../src/index.ts";

const file = "JetBrainsMono-Regular.ttf";
const bytes = readFileSync(new URL(`../cli/assets/fonts/${file}`, import.meta.url));
const font = readTextFont(file, bytes);

test("TrueType placement uses the top of A, the ink of each word and the Windows descent", () => {
  assert.equal(font.family, "JetBrains Mono");
  assert.equal(font.capHeight, 0.73);
  const label = { value: "Dog", height: 730, fileFont: font, align: "center" } as const;
  assert.deepEqual(textStartOffset({ ...label, valign: "bottom" }), [-900, 300]);
  assert.deepEqual(textStartOffset({ ...label, align: "right", widthFactor: 0.5 }), [-900, 0]);
  const offset = textStartOffset({ ...label, value: "go", align: "middle" });
  assert.ok(offset);
  assert.ok(Math.abs(offset[0] + 600) < 1e-8 && Math.abs(offset[1] + 190) < 1e-8);
  assert.equal(measureText(label).approximate, false);

  for (const value of ["🙂", "%%d", " end", "end "])
    assert.equal(textStartOffset({ ...label, value }), undefined);
  const middle = (value: string) => textStartOffset({ ...label, value, align: "middle" });
  assert.ok(Math.abs(middle("-")![1] + 40) < 1e-8);
  assert.ok(Math.abs(middle("_")![1] - 50) < 1e-8);
  assert.ok(Math.abs(middle("'")![1] + 150) < 1e-8);
  assert.equal(middle("¨"), undefined);
  assert.match(pdfFace(font.family, bytes), /JetBrainsMono/);
  assert.equal(pdfFace("Other Family", bytes), "Courier");
  assert.throws(() => readTextFont(file, bytes.subarray(0, 64)), /Cannot measure/);
  assert.throws(() => readTextFont("../face.ttf", bytes), /name alone/);
  assert.throws(() => readTextFont("faces\\face.ttf", bytes), /name alone/);
  assert.throws(() => readTextFont("face.otf", bytes), /name alone/);
});

const sample = () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "LABEL", font: "Arial" });
  d.layer("NOTES", { color: 7 }, () => d.line([0, 0], [25, 0]));

  return new TextEncoder().encode(
    toDXF(d.build()).replace("arial.ttf", file).replace("Arial", font.family),
  );
};

test("a file and a family must agree and another set of faces replaces the first", async () => {
  const before = await dxfEditor.read(sample());
  const base = before.textStyles.find((s) => s.name === "LABEL")!;
  const { family, font: name, ...plain } = base;
  assert.equal(family, font.family);
  assert.equal(name, file);

  const sheets = {
    ...before,
    textStyles: [
      { ...base, font: "other-bold.ttf" },
      { ...base, family: "Unknown" },
      { ...base, bigFont: "extra.shx" },
      { ...base, glyphFile: true },
      { ...base, font: "other.shx" },
      { ...plain, font: "Arial" },
      { ...plain, font: "X:\\fonts\\" + file.toUpperCase() },
      { ...plain, family: font.family.toLowerCase() },
      { ...base, font: "/files/" + file },
    ],
  };

  const other = readTextFont("other.ttf", bytes);
  const first = withTextFonts(sheets, [font, other]);
  assert.deepEqual(first.textStyles.map(textFontOf), [
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    font,
    font,
    font,
  ]);
  assert.equal(withTextFonts(first, [font, other]), first);
  assert.equal(withTextFonts(first, [other]).textStyles.filter(textFontOf).length, 1);
  assert.deepEqual(withTextFonts(first, []).textStyles.filter(textFontOf), []);
  assert.equal(first.textStyles.filter(textFontOf).length, 3);
  assert.throws(() => withTextFonts(sheets, [{ ...font }]), /readTextFont/);
});

test("supplying a font for labels still reports a paragraph drawn in a substitute", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "LABEL", font: "Arial" });
  d.layer("NOTES", { color: 7 }, () =>
    d.paragraph("See plan", { at: [0, 1], height: 1, style: "LABEL" }),
  );
  const text = toDXF(d.build()).replace("arial.ttf", file).replace("Arial", font.family);
  const read = await dxfEditor.read(new TextEncoder().encode(text));
  const shown = pictureDrawing(withTextFonts(read, [font]));
  assert.equal(shown.notes.approximate["a paragraph laid out in a substitute font"], 1);
});

test("a supplied face places a changed Middle cell when copying a row", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "LABEL", font: "Arial" });

  for (const x of [0, 10]) d.line([x, 0], [x, 20]);

  for (const y of [0, 10, 20]) d.line([0, y], [10, y]);
  d.text([5, 15], "Dog", { height: 1, align: "middle", style: "LABEL" });
  d.text([5, 5], "Lot", { height: 1, align: "middle", style: "LABEL" });
  const text = toDXF(d.build()).replace("arial.ttf", file).replace("Arial", font.family);
  const bytes = new TextEncoder().encode(text);
  const read = withTextFonts(await dxfEditor.read(bytes), [font]);
  const picture = pictureDrawing(read);
  assert.equal(
    picture.notes.approximate["a justified label placed from a supplied TrueType file"],
    2,
  );

  const edit = editDrawing({ file: "grid.dxf", sha256: read.sha256, name: "row" }, (e) =>
    e.row(
      {
        window: [
          [-1, -1],
          [11, 21],
        ],
      },
      { after: 0, cells: ["go"] },
    ),
  ).build(read);

  const copy = dxfEditor.edit(bytes, edit, read);
  const checks = await checkEditedCopy(dxfEditor, bytes, read, edit, copy);

  for (const check of checks) assert.ok(check.passed, check.problems.join("\n"));
  const back = await dxfEditor.read(copy);
  const label = back.model.entities?.find((e) => e.kind === "text" && e.value === "go");
  assert.ok(label?.kind === "text" && label.align === "middle");
  assert.deepEqual(label.alignAt, [5, 5]);
  assert.ok(Math.abs(label.at[1] - (5 - 190 / 730)) < 1e-8);
});

test("a supplied face belongs to one read, and a justified addition keeps its anchor on disk", async () => {
  const original = sample();
  const before = await dxfEditor.read(original);
  const read = withTextFonts(before, [font]);
  assert.equal(textFontOf(before.textStyles.find((s) => s.name === "LABEL")), undefined);
  assert.equal(textFontOf(read.textStyles.find((s) => s.name === "LABEL")), font);
  assert.equal(JSON.stringify(read), JSON.stringify(before));

  const draw = (value: string) =>
    editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "review" }, (e) =>
      e.model((d) =>
        d.layer("NOTES", () =>
          d.text([10, 5], value, {
            height: 1,
            align: "center",
            valign: "bottom",
            style: "LABEL",
            id: "label",
          }),
        ),
      ),
    );

  const edit = draw("Dog").build(read);
  assert.ok(
    lintEdit(draw("Dog").build(before), before).some(
      (d) => d.severity === "error" && d.message.includes("justify it left"),
    ),
  );
  assert.ok(lintEdit(draw("Ж").build(read), read).some((d) => d.severity === "error"));
  assert.deepEqual(lintEdit(edit, read), []);
  const copy = dxfEditor.edit(original, edit, read);
  const checks = await checkEditedCopy(dxfEditor, original, read, edit, copy);

  for (const c of checks) assert.ok(c.passed, c.problems.join("\n"));
  const after = withTextFonts(await dxfEditor.read(copy), [font]);
  const label = after.model.entities?.find((e) => e.kind === "text");
  assert.ok(label?.kind === "text");
  assert.deepEqual(label.alignAt, [10, 5]);
  assert.ok(Math.abs(label.at[0] - (10 - 900 / 730)) < 1e-9);
  assert.ok(Math.abs(label.at[1] - (5 + 300 / 730)) < 1e-9);
  const picture = pictureDrawing(after);
  assert.deepEqual(picture.notes.fonts, []);
  const svg = toSVG(picture.drawing);
  assert.match(svg, /data-font="JetBrains Mono"/);
  assert.match(svg, /textLength="2.465753"/);
});
