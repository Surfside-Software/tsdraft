// The fields of a title block, read from a DXF and drawn for the sheet that attaches it: the host's
// file name and the layout drawn, as CAD programs plot them, and the saved value everywhere else.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkDrawingRead,
  createDrawing,
  editPreview,
  lintEdit,
  pictureDrawing,
  readDXF,
  readPicture,
  toDXF,
  type DrawingRead,
  type Edit,
  type Json,
  type ReadEntity,
  type ReadMtext,
} from "../src/index.ts";
import { filePictures } from "../src/read/picture.ts";
import { readDXFNow } from "../src/read/dxf.ts";
import { fieldReachOf, partFilter } from "../src/read/part.ts";
import { FIELD_SAVED, FIELD_SPENT, PictureFields } from "../src/read/fields.ts";
import { isString } from "../src/guards.ts";
import { layoutNameKey } from "../src/layers.ts";
import { mtextHandles, withFields, type FieldTextSpec } from "./fields-dxf.ts";
import { timeLimit } from "./time-limit.ts";

const FN2 = '\\AcVar Filename \\f "%fn2"';
const TC1 = '\\AcVar Filename \\f "%tc1%fn2"';
const CTAB = "\\AcVar ctab";
const GETVAR = "\\AcDiesel $(getvar,ctab)";
const SUBSTR = "\\AcDiesel $(substr,$(getvar,ctab),1)";
const DATE = '\\AcVar Date \\f "M.d.yyyy"';

/** A text of one field, after `before`. */
const one = (before: string, code: string, value: string, evaluation = 63): FieldTextSpec => ({
  template: `${before}%<\\_FldIdx 0>%`,
  parts: [{ code, value, evaluation }],
});

/** A DXF of paragraph texts, each at its own height, with the fields `fieldsOf` gives by value. */
function drawn(
  values: readonly string[],
  fieldsOf: Readonly<Record<string, FieldTextSpec | string>>,
  more?: (d: ReturnType<typeof createDrawing>) => void,
  raw: Readonly<Record<string, string>> = {},
): string {
  const d = createDrawing({ units: "in" });
  values.forEach((v, i) => d.paragraph(v, { at: [2, 1 + i], height: 0.2 }));
  more?.(d);
  const dxf = toDXF(d.build());
  const handles = mtextHandles(dxf);
  const texts: Record<string, FieldTextSpec | string> = {};

  for (const [value, spec] of Object.entries(fieldsOf)) {
    const handle = handles.get(value);
    assert.ok(handle, value);
    texts[handle] = isString(spec) ? handles.get(spec)! : spec;
  }

  let out = withFields(dxf, texts);

  // A text the builder refuses, written into the file in place of one it takes.
  for (const [taken, held] of Object.entries(raw)) out = out.replaceAll(taken, held);

  return out;
}

/** The title block: each code in model space, two fields in one text, and one in a block. */
function titleBlock(): string {
  return drawn(
    ["tb", "TB", "A Model", "B Model", "C Model", "D 1.2.2020", "E Model / tb"],
    {
      tb: one("", FN2, "tb"),
      TB: one("", TC1, "TB"),
      "A Model": one("A ", CTAB, "Model"),
      "B Model": one("B ", GETVAR, "Model"),
      "C Model": one("C ", SUBSTR, "Model"),
      "D 1.2.2020": one("D ", DATE, "1.2.2020", 32),
      "E Model / tb": {
        template: "E %<\\_FldIdx 0>% / %<\\_FldIdx 1>%",
        parts: [
          { code: CTAB, value: "Model", evaluation: 63 },
          { code: FN2, value: "tb", evaluation: 63 },
        ],
      },
      "F Model": one("F ", SUBSTR, "Model"),
    },
    (d) => {
      d.block("TBF", {}, () => d.paragraph("F Model", { at: [2, 9], height: 0.2 }));
      d.insert("TBF", [0, 0]);
    },
  );
}

/** A host of two sheets, each inserting the xref `TB` on its paper. */
async function host(names = ["First Sheet", "Second Sheet"]): Promise<DrawingRead> {
  const d = createDrawing({ units: "in" });
  d.xref("TB", "tb.dwg");

  for (const name of names) d.layout(name, { paper: "ARCH D" }, () => d.insert("TB", [0, 0]));

  return readDXF(toDXF(d.build()), { geometry: true });
}

/** The texts a picture draws, in the order it draws them. */
const textsOf = (svg: string): string[] =>
  [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) =>
    m[1]!
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&amp;", "&"),
  );

/** Every MTEXT a read keeps, of its spaces and blocks. */
const mtexts = (read: DrawingRead): ReadMtext[] =>
  [read.model, ...read.layouts, ...read.blocks]
    .flatMap((s): readonly ReadEntity[] => s.entities ?? [])
    .filter((e): e is ReadMtext => e.kind === "mtext");

test("readDXF keeps each MTEXT's template, fields, values and options", async () => {
  const read = await readDXF(titleBlock(), { geometry: true });
  const byValue = new Map(mtexts(read).map((e) => [e.value, e.fieldText]));
  assert.deepEqual(byValue.get("tb"), one("", FN2, "tb"));
  assert.deepEqual(byValue.get("D 1.2.2020"), one("D ", DATE, "1.2.2020", 32));
  assert.deepEqual(byValue.get("F Model"), one("F ", SUBSTR, "Model"));
  assert.equal(byValue.get("E Model / tb") !== "not kept", true);
  assert.deepEqual(checkDrawingRead(read), []);

  // Without the option the read is as it was.
  const plain = await readDXF(titleBlock(), { geometry: true, fieldText: false });
  assert.ok(mtexts(plain).every((e) => !("fieldText" in e)));
});

test("a template and a value longer than one group are joined, and an older DXF's escapes read", async () => {
  const long = `${"x".repeat(600)}`;
  const value = `${long}é`;

  const dxf = drawn([value], {
    [value]: { template: "%<\\_FldIdx 0>%", parts: [{ code: CTAB, value, evaluation: 63 }] },
  });

  const [text] = mtexts(await readDXF(dxf, { geometry: true }));
  assert.deepEqual(text!.fieldText, one("", CTAB, value));

  // An R2004 file holds a character its code page lacks as `\U+XXXX`, in the text and its value.
  const older = dxf.replace("AC1032", "AC1018").replaceAll("é", "\\U+00E9");
  const [held] = mtexts(await readDXF(older, { geometry: true }));
  assert.equal(held!.value, value);
  assert.deepEqual(held!.fieldText, one("", CTAB, value));
});

test("a text of fields the read cannot keep is marked, and draws its value", async () => {
  const nested = {
    template: "%<\\_FldIdx 0>%",
    parts: [
      {
        code: CTAB,
        value: "N",
        evaluation: 63,
        children: [{ code: CTAB, value: "N", evaluation: 63 }],
      },
    ],
  };

  const dxf = drawn(["wrong", "N", "R R", "many", "U Model"], {
    // The template with its value in place is not the text.
    wrong: one("", CTAB, "Model"),
    N: nested,
    // An index named twice.
    "R R": {
      template: "%<\\_FldIdx 0>% %<\\_FldIdx 0>%",
      parts: [{ code: CTAB, value: "R", evaluation: 63 }],
    },
    // A field the template does not name.
    "U Model": {
      template: "U %<\\_FldIdx 0>%",
      parts: [
        { code: CTAB, value: "Model", evaluation: 63 },
        { code: CTAB, value: "Other", evaluation: 63 },
      ],
    },
    // 65 fields.
    many: {
      template: "many",
      parts: Array.from({ length: 65 }, () => ({ code: CTAB, value: "", evaluation: 63 })),
    },
  });

  const read = await readDXF(dxf, { geometry: true });
  assert.deepEqual(
    mtexts(read).map((e) => e.fieldText),
    ["not kept", "not kept", "not kept", "not kept", "not kept"],
  );
});

test("a FIELD an earlier text reaches gives a later one its text too", async () => {
  const d = createDrawing({ units: "in" });
  d.paragraph("A Model", { at: [0, 0], height: 0.2 });
  d.paragraph("A Model", { at: [0, 1], height: 0.2 });
  const dxf = toDXF(d.build());

  const [a, b] = [...dxf.matchAll(/\n\s*0\r?\nMTEXT\r?\n\s*5\r?\n([0-9A-F]+)\r?\n/g)].map(
    (m) => m[1]!,
  );
  // The second text's dictionary leads to the first's root.

  const shared = withFields(dxf, { [a!]: one("A ", CTAB, "Model"), [b!]: a! });
  const read = await readDXF(shared, { geometry: true });
  assert.deepEqual(
    mtexts(read).map((e) => e.fieldText),
    [one("A ", CTAB, "Model"), one("A ", CTAB, "Model")],
  );
  // The census counts the field once.
  assert.equal(read.fields.length, 1);
});

test("checkDrawingRead takes fieldText and refuses its wrong types and 65 fields", async () => {
  const read = await readDXF(titleBlock(), { geometry: true });
  const at = read.model.entities!.findIndex((e) => e.kind === "mtext" && e.fieldText !== undefined);
  // SAFETY: `at` is the index of an MTEXT, found just above.
  const e = read.model.entities![at] as ReadMtext;

  const swapped = (fieldText: Json) => ({
    ...read,
    model: {
      ...read.model,
      entities: read.model.entities!.map((x, i) => (i === at ? { ...e, fieldText } : x)),
    },
  });

  assert.deepEqual(checkDrawingRead(swapped("not kept")), []);
  assert.notDeepEqual(checkDrawingRead(swapped("kept")), []);
  assert.notDeepEqual(checkDrawingRead(swapped({ template: 1, parts: [] })), []);

  assert.notDeepEqual(
    checkDrawingRead(swapped({ template: "", parts: [{ code: "", value: "", evaluation: -1 }] })),
    [],
  );

  const parts = Array.from({ length: 65 }, () => ({ code: "", value: "", evaluation: 0 }));
  const problems = checkDrawingRead(swapped({ template: "", parts }));
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /at most 64/);
});

test("a file converts plain model text once and gives each sheet its own picture limit", async (t) => {
  const d = createDrawing();
  d.paragraph("Notes", { at: [1, 1], height: 0.2 });

  d.layout("Dense", { paper: "ANSI A" }, () => {
    for (let i = 0; i < 80; i++) d.line([1, 3], [i / 20, 5]);
  });

  d.layout("Key", { paper: "ANSI A" }, () => d.line([0, 1], [2, 3]));
  const read = await readDXF(toDXF(d.build()), { geometry: true });
  const expected = readPicture(read, { layout: "Key" }).svg;
  const shown = t.mock.method(PictureFields.prototype, "shown");
  const pictures = filePictures(read, {}, 16);
  assert.ok(pictures().svg.includes("Notes"));
  const calls = shown.mock.callCount();
  assert.ok(calls > 0);
  assert.throws(() => pictures("Dense"), /longer than toSVG writes/);
  assert.equal(pictures("Key").svg, expected);
  assert.equal(shown.mock.callCount(), calls);
});

test("each sheet shows its own file name and layout through its title block's xref", async () => {
  const tb = await readDXF(titleBlock(), { geometry: true });
  const sheets = await host();

  for (const [asked, shown] of [
    ["First Sheet", "First Sheet"],
    // A layout asked for in another case shows as the host spells it.
    ["second sheet", "Second Sheet"],
  ] as const) {
    const p = readPicture(sheets, { file: "a-101.dxf", layout: asked, xrefs: { TB: tb } });
    const texts = textsOf(p.svg);

    for (const t of [
      "a-101",
      "A-101",
      `A ${shown}`,
      `B ${shown}`,
      `C ${shown}`,
      "D 1.2.2020",
      `E ${shown} / a-101`,
      `F ${shown}`,
    ])
      assert.ok(texts.includes(t), `${t} in ${JSON.stringify(texts)}`);
    assert.deepEqual({ ...p.notes.approximate }, {});
  }
});

test("without a file name the file's fields draw as saved and are counted; model space draws all as saved", async () => {
  const tb = await readDXF(titleBlock(), { geometry: true });
  const sheets = await host();
  const p = readPicture(sheets, { layout: "First Sheet", xrefs: { TB: tb } });
  const texts = textsOf(p.svg);
  assert.ok(texts.includes("tb") && texts.includes("TB") && texts.includes("A First Sheet"));
  // The file's name is saved in three texts: tb, TB, and E's second field.
  assert.equal(p.notes.approximate[FIELD_SAVED], 3);

  // A name with folders is not one a field shows.
  const folders = readPicture(sheets, {
    file: "a/b.dxf",
    layout: "First Sheet",
    xrefs: { TB: tb },
  });

  assert.equal(folders.notes.approximate[FIELD_SAVED], 3);

  // The model tab of the title block itself, as a host, draws every field as saved.
  const model = readPicture(tb, { file: "a-101.dxf" });
  assert.ok(textsOf(model.svg).includes("A Model"));
});

test("an xref of an xref and a viewport onto model space show the top host's names", async () => {
  const tb = await readDXF(titleBlock(), { geometry: true });
  const middle = createDrawing({ units: "in" });
  // Attached, not overlaid: an xref's overlays are not loaded where it is.
  middle.xref("TB", "tb.dwg", { attach: true });
  middle.insert("TB", [0, 0]);
  const mid = await readDXF(toDXF(middle.build()), { geometry: true });
  const d = createDrawing({ units: "in" });
  d.xref("MID", "mid.dwg");

  d.layout("Nested Sheet", { paper: "ARCH D" }, () => d.insert("MID", [0, 0]));
  d.insert("MID", [0, 0]);

  d.layout("Viewport Sheet", { paper: "ARCH D" }, (sheet) =>
    sheet.viewport([1, 1], 30, 20, { center: [5, 5], ratio: 1 }),
  );

  const top = await readDXF(toDXF(d.build()), { geometry: true });
  const xrefs = { MID: { read: mid, xrefs: { TB: tb } } };

  const pictures = filePictures(top, { file: "b9.dxf", xrefs });

  // The command draws model space first. Its saved values must not carry over to a sheet.
  const model = readPicture(top, { file: "b9.dxf", xrefs, margin: 0 });
  assert.equal(pictures().svg, model.svg);
  assert.ok(textsOf(model.svg).includes("A Model"));
  assert.deepEqual({ ...model.notes.approximate }, {});

  for (const layout of ["Nested Sheet", "Viewport Sheet"]) {
    const picture = readPicture(top, { file: "b9.dxf", layout, xrefs });
    assert.equal(pictures(layout).svg, picture.svg);
    const texts = textsOf(picture.svg);
    assert.ok(texts.includes("B9") && texts.includes(`A ${layout}`), JSON.stringify(texts));
  }
});

test("an unknown code, other options and a host's own field draw as saved, counted; a date is exact", async () => {
  const dxf = drawn(["S 1", "O Model", "H Model", "D 1.2.2020"], {
    "S 1": one("S ", "\\AcVar SaveDate", "1"),
    "O Model": one("O ", CTAB, "Model", 1),
    "D 1.2.2020": one("D ", DATE, "1.2.2020", 32),
  });

  const tb = await readDXF(dxf, { geometry: true });
  const sheets = await host();
  const p = readPicture(sheets, { file: "a.dxf", layout: "First Sheet", xrefs: { TB: tb } });
  assert.ok(["S 1", "O Model", "D 1.2.2020"].every((t) => textsOf(p.svg).includes(t)));
  assert.equal(p.notes.approximate[FIELD_SAVED], 2);

  // The same texts in the host's own read are its own fields.
  const own = await readDXF(
    drawn(["A Model"], { "A Model": one("A ", CTAB, "Model") }, (d) =>
      d.layout("L", { paper: "ARCH D" }, () => {}),
    ),
    { geometry: true },
  );

  const mine = readPicture(own, { file: "a.dxf", layout: "L" });
  assert.equal(mine.notes.approximate[FIELD_SAVED], 1);
});

test("a value is put in as literal text, and a placeholder in a code or after a broken escape draws as saved", async () => {
  const dxf = drawn(
    ["P Model", "{\\fArial|b0;Q} Model", "%Model", "UUUUUModel", "X Model"],
    {
      // After a code that ends, which is literal text.
      "{\\fArial|b0;Q} Model": {
        template: "{\\fArial|b0;Q} %<\\_FldIdx 0>%",
        parts: [{ code: CTAB, value: "Model", evaluation: 63 }],
      },
      // After a percent sign, which could make `%%d` of a value starting with d.
      "%Model": one("%", CTAB, "Model"),
      // After a broken escape, which the value's first characters could complete.
      UUUUUModel: one("UUUUU", CTAB, "Model"),
      "X Model": one("X ", CTAB, "Model"),
    },
    undefined,
    { UUUUU: "\\U+00" },
  );

  const tb = await readDXF(dxf, { geometry: true });
  const sheets = await host(["d%{} 1"]);
  const p = readPicture(sheets, { file: "a.dxf", layout: "d%{} 1", xrefs: { TB: tb } });
  const texts = textsOf(p.svg);
  // A layout's braces and percent sign draw as they are.
  assert.ok(texts.includes("X d%{} 1"), JSON.stringify(texts));
  assert.ok(texts.includes("%Model"), JSON.stringify(texts));
  assert.equal(p.notes.approximate[FIELD_SAVED], 2);
});

test("the picture's work on fields is bounded, and the texts past it draw as saved alike in every picture", async () => {
  // Texts that share one value of 64 longest fields, each costing about 640,000 of the budget.
  const value = "v".repeat(4096);
  const parts = Array.from({ length: 64 }, () => ({ code: CTAB, value, evaluation: 63 }));

  const fieldText = {
    template: Array.from({ length: 64 }, (_, i) => `%<\\_FldIdx ${i}>%`).join(""),
    parts,
  };

  const shared = value.repeat(64);
  const d = createDrawing({ units: "in" });
  d.paragraph("x", { at: [0, 0], height: 0.2 });
  const base = await readDXF(toDXF(d.build()), { geometry: true });
  // SAFETY: the drawing holds one paragraph, which reads as an MTEXT.
  const template = base.model.entities![0] as ReadMtext;

  const many: ReadMtext[] = Array.from({ length: 10 }, (_, i) => ({
    ...template,
    at: [0, i],
    value: shared,
    fieldText,
  }));

  const tb: DrawingRead = { ...base, model: { ...base.model, entities: many } };
  const sheets = await host();
  const xrefs = { TB: tb };
  const first = readPicture(sheets, { file: "a.dxf", layout: "First Sheet", xrefs });
  const second = readPicture(sheets, { file: "a.dxf", layout: "Second Sheet", xrefs });
  const model = pictureDrawing(sheets, { file: "a.dxf", xrefs });
  const spent = first.notes.approximate[FIELD_SPENT];
  assert.ok(spent !== undefined && spent > 0 && spent < 10, String(spent));
  assert.equal(second.notes.approximate[FIELD_SPENT], spent);
  assert.equal(model.notes.approximate[FIELD_SPENT], spent);

  // The same texts are worked out in both sheets: the first ones, in the order of the read.
  const worked = (svg: string) => textsOf(svg).filter((t) => t.includes("Sheet")).length;
  assert.equal(worked(first.svg), worked(second.svg));
});

test("an xref given under two names counts each text once", async () => {
  const tb = await readDXF(drawn(["S 1"], { "S 1": one("S ", "\\AcVar SaveDate", "1") }), {
    geometry: true,
  });

  const d = createDrawing({ units: "in" });
  d.xref("TB", "tb.dwg");
  d.xref("TB2", "tb2.dwg");
  d.layout("L", { paper: "ARCH D" }, () => {
    d.insert("TB", [0, 0]);
    d.insert("TB2", [10, 0]);
  });

  const sheets = await readDXF(toDXF(d.build()), { geometry: true });
  const p = readPicture(sheets, { file: "a.dxf", layout: "L", xrefs: { TB: tb, TB2: tb } });
  assert.equal(p.notes.approximate[FIELD_SAVED], 1);
});

test("a read of a part keeps a text whose worked-out name reaches the area its saved text misses", async () => {
  const dxf = drawn(["A"], { A: one("", CTAB, "A") });
  const first = await readDXF(dxf);
  const read = await readDXF(dxf, { geometry: true });
  const text = mtexts(read)[0]!;
  // An area just past where the one letter reaches, along the text's line.

  const area = [
    [text.at[0] + 3, text.at[1] - 0.1],
    [text.at[0] + 4, text.at[1] + 0.1],
  ] as const;

  const without = partFilter(first, { areas: [area] });
  assert.equal(without.keeps(text), false);

  const part = await readDXF(dxf, { geometry: true, only: { areas: [area] } });
  assert.equal(mtexts(part).length, 1);
  assert.deepEqual(mtexts(part)[0]!.fieldText, one("", CTAB, "A"));
});

test("an edit refuses a copy of a text of fields, drops the fields with a new text, and keeps them in a move", async () => {
  // A field the census does not list, which only the text's own mark shows.
  const dxf = drawn(["S 1", "A Model"], {
    "S 1": one("S ", "\\AcVar SaveDate", "1"),
    "A Model": one("A ", CTAB, "Model"),
  });

  const bytes = new TextEncoder().encode(dxf);
  const read = await readDXF(bytes, { geometry: true });
  const [saved, layout] = mtexts(read);
  assert.ok(!read.fields.some((f) => f.text.handle === saved!.handle));

  const editOf = (statements: Edit["statements"]): Edit => ({
    format: 0,
    file: "a.dxf",
    sha256: read.sha256,
    name: "r",
    statements,
  });

  for (const text of [saved!, layout!]) {
    const copied = lintEdit(
      editOf([{ kind: "copy", handles: [text.handle!], transform: { by: [1, 0] } }]),
      read,
    );

    assert.ok(
      copied.some((d) => d.severity === "error" && /shows a field/.test(d.message)),
      JSON.stringify(copied),
    );
  }

  const after = editPreview(
    read,
    editOf([
      { kind: "change", handle: layout!.handle!, changes: { text: "NEW" } },
      { kind: "move", handles: [saved!.handle!], transform: { by: [1, 0] } },
    ]),
  ).edited;

  const [moved, changed] = mtexts(after);
  assert.deepEqual(moved!.fieldText, saved!.fieldText);
  assert.equal(changed!.value, "NEW");
  assert.equal("fieldText" in changed!, false);

  // A change of part of the text is refused, as for a field the census lists.
  const part = lintEdit(
    editOf([
      { kind: "change", handle: saved!.handle!, changes: { text: { replace: ["1", "2"] } } },
    ]),
    read,
  );

  assert.ok(part.some((d) => d.severity === "error" && /shows a field/.test(d.message)));
});

test("the reader holds no field string past its limit, and its budget for them marks the texts past it", async () => {
  const long = "y".repeat(4097);

  const over = drawn([`L ${long}`, "B Model", "N Model"], {
    // A value past 4,096 characters.
    [`L ${long}`]: one("L ", CTAB, long),
    "B Model": one("B ", CTAB, "Model"),
    // Evaluation options that are not a whole number.
    "N Model": one("N ", CTAB, "Model", 1.5),
  });

  const read = await readDXF(over, { geometry: true });
  const byValue = new Map(mtexts(read).map((e) => [e.value.slice(0, 7), e.fieldText]));
  assert.equal(byValue.get(`L ${"y".repeat(5)}`), "not kept");
  assert.deepEqual(byValue.get("B Model"), one("B ", CTAB, "Model"));
  assert.equal(byValue.get("N Model"), "not kept");
  assert.deepEqual(checkDrawingRead(read), []);

  // Texts of values of 4,000 characters, each held in its FIELD and in its text, run past the
  // read's 4,000,000 characters of fields within a few hundred texts.
  const value = "z".repeat(4000);
  const values = Array.from({ length: 600 }, (_, i) => `${String(i).padStart(4, "0")}${value}`);
  const fields = Object.fromEntries(values.map((v) => [v, one(v.slice(0, 4), CTAB, value)]));
  const started = performance.now();
  const many = await readDXF(drawn(values, fields), { geometry: true });
  assert.ok(performance.now() - started < timeLimit(20_000));
  const marks = mtexts(many).map((e) => e.fieldText);
  const past = marks.filter((m) => m === "not kept").length;
  assert.ok(past > 0 && past < 600, String(past));
  assert.equal(many.otherFields["field text past the limit"], past);
  // The census is the same as a read's that gives no text of fields.
  const census = await readDXF(drawn(values, fields), { geometry: true, fieldText: false });
  assert.deepEqual(many.fields, census.fields);

  // Each text before the limit keeps its fields, and none after it does.
  assert.equal(
    marks.findIndex((m) => m === "not kept"),
    600 - past,
  );
});

test("texts sharing one root whose template fails late are charged before it is compared", async () => {
  const long = "x".repeat(4000);
  const d = createDrawing({ units: "in" });

  for (let i = 0; i < 1500; i++) d.paragraph(`${long}A`, { at: [0, i], height: 0.2 });
  const dxf = toDXF(d.build());

  const handles = [...dxf.matchAll(/\n\s*0\r?\nMTEXT\r?\n\s*5\r?\n([0-9A-F]+)\r?\n/g)].map(
    (m) => m[1]!,
  );

  // The template agrees with each text to its last character, and its field's value does not.
  const texts = Object.fromEntries([
    [handles[0]!, one(long, CTAB, "B")],
    ...handles.slice(1).map((h) => [h, handles[0]!] as const),
  ]);

  const started = performance.now();
  const read = await readDXF(withFields(dxf, texts), { geometry: true });
  assert.ok(performance.now() - started < timeLimit(10_000));
  const marks = mtexts(read).map((e) => e.fieldText);
  assert.ok(marks.every((m) => m === "not kept"));
  // About 4,000,000 characters' worth are compared, and the rest are past the limit.
  const past = read.otherFields["field text past the limit"] ?? 0;
  assert.ok(past > 400 && past < 1500, String(past));
});

test("a field saved empty at the end of its text is worked out", async () => {
  const tb = await readDXF(drawn(["Sheet "], { "Sheet ": one("Sheet ", SUBSTR, "") }), {
    geometry: true,
  });

  const p = readPicture(await host(), { file: "a.dxf", layout: "First Sheet", xrefs: { TB: tb } });
  assert.ok(textsOf(p.svg).includes("Sheet First Sheet"), JSON.stringify(textsOf(p.svg)));
});

test("a read that is both the host and its own xref is decided for each, the host's as saved", async () => {
  const dxf = drawn(["A Model"], { "A Model": one("A ", CTAB, "Model") }, (d) => {
    d.xref("SELF", "self.dwg", { attach: true });
    d.layout("L", { paper: "ARCH D" }, () => d.insert("SELF", [0, 0]));
  });

  const read = await readDXF(dxf, { geometry: true });
  const p = readPicture(read, { file: "a.dxf", layout: "L", xrefs: { SELF: read } });
  // On the paper, the xref's text shows the layout; the host's own is counted as saved.
  assert.ok(textsOf(p.svg).includes("A L"), JSON.stringify(textsOf(p.svg)));
  assert.equal(p.notes.approximate[FIELD_SAVED], 1);
});

test("the reach of texts of fields is found within a budget, however many share their codes", () => {
  const code = `\\AcVar ctab${" ".repeat(4000)}`;
  const d = createDrawing({ units: "in" });
  d.paragraph("x", { at: [0, 0], height: 0.2 });
  const base = readDXFNow(toDXF(d.build()), { geometry: true });
  // SAFETY: the drawing holds one paragraph, which reads as an MTEXT.
  const template = base.model.entities![0]! as ReadMtext;

  // Each text its own list of 64 fields, all of one long code.
  const entities: ReadMtext[] = Array.from({ length: 5000 }, (_, i) => ({
    ...template,
    handle: (0x1000 + i).toString(16).toUpperCase(),
    fieldText: {
      template: "",
      parts: Array.from({ length: 64 }, () => ({ code, value: "", evaluation: 63 })),
    },
  }));

  const reach = fieldReachOf({ ...base, model: { ...base.model, entities } });
  // Each text past the budget is taken to show a name in each of its fields.
  assert.equal(reach.get("1000"), 64);
  assert.equal(reach.get((0x1000 + 4999).toString(16).toUpperCase()), 64);
});

test("a field after a code that ends is worked out, and one after an unfinished escape or in an argument is not", () => {
  const text = (template: string, saved = "Model"): ReadMtext => ({
    kind: "mtext",
    layer: "0",
    at: [0, 0],
    height: 1,
    width: 0,
    attachment: 1,
    rotation: 0,
    style: "Standard",
    value: template.replace("%<\\_FldIdx 0>%", saved),
    lineSpacing: 1,
    lineSpacingStyle: "at-least",
    fieldText: { template, parts: [{ code: CTAB, value: saved, evaluation: 63 }] },
  });

  const shown = (template: string, saved?: string) =>
    new PictureFields("a.dxf", "A-101").shown(text(template, saved), false);

  for (const before of [
    "X ",
    // An escaped backslash and then text that looks like an escape, which the value cannot finish.
    "\\\\U+00",
    "\\pxqc;",
    "{\\C1;",
    "\\A1;",
    "{\\H0.7x;",
    "\\P",
    "\\\\",
    "{\\fArial|b0|i0|c0|p34;",
  ]) {
    const close = before.startsWith("{") ? "}" : "";
    assert.equal(shown(`${before}%<\\_FldIdx 0>%${close}`), `${before}A-101${close}`, before);
  }

  for (const before of ["\\U+00", "\\U+", "\\u", "\\M+1AB", "%", "%%", "x\\", "\\\\\\U+0"])
    assert.equal(shown(`${before}%<\\_FldIdx 0>%`), `${before}Model`, before);

  // A backslash of an earlier field's saved value, which its worked-out name replaces, escapes
  // nothing: the `\U+00` after it is unfinished, and the text draws as saved.
  const two = new PictureFields("a.dxf", "AB Sheet").shown(
    {
      ...text("%<\\_FldIdx 0>%\\U+00%<\\_FldIdx 1>%"),
      value: "x\\\\U+00Model",
      fieldText: {
        template: "%<\\_FldIdx 0>%\\U+00%<\\_FldIdx 1>%",
        parts: [
          { code: CTAB, value: "x\\", evaluation: 63 },
          { code: CTAB, value: "Model", evaluation: 63 },
        ],
      },
    },
    false,
  );

  assert.equal(two, "x\\\\U+00Model");

  // Inside a font code's argument, past any look-back.
  const inside = "{\\fArialNarrowWide%<\\_FldIdx 0>%;Q}";
  assert.equal(shown(inside), "{\\fArialNarrowWideModel;Q}");
  // A template's `%%` before a value that becomes `d` stays saved, never a degree sign.
  assert.equal(shown("%%%<\\_FldIdx 0>%", "x"), "%%x");
});

test("a worked-out text is culled by its own box: one whose saved text misses a viewport draws there", async () => {
  // "A M" at x 2 reaches about x 3 with the cull's margin; the layout's long name reaches past 4.
  const tb = await readDXF(drawn(["A M"], { "A M": one("A ", CTAB, "M") }), { geometry: true });
  const name = "A Layout Name Long Enough To Reach";
  const d = createDrawing({ units: "in" });
  d.xref("TB", "tb.dwg", { attach: true });
  d.insert("TB", [0, 0]);
  d.layout(name, { paper: "ARCH D" }, (sheet) =>
    sheet.viewport([1, 1], 10, 4, { center: [9, 1], ratio: 1 }),
  );

  const sheets = await readDXF(toDXF(d.build()), { geometry: true });
  const p = readPicture(sheets, { file: "a.dxf", layout: name, xrefs: { TB: tb } });
  assert.ok(textsOf(p.svg).includes(`A ${name}`), JSON.stringify(textsOf(p.svg)));

  // Read without its fields, the saved text is culled from the viewport.
  const plain = await readDXF(drawn(["A M"], {}), { geometry: true });
  const saved = readPicture(sheets, { file: "a.dxf", layout: name, xrefs: { TB: plain } });
  assert.ok(!textsOf(saved.svg).includes("A M"), JSON.stringify(textsOf(saved.svg)));
});

test("a text of fields in columns reaches as far as its worked-out length in a read of a part", () => {
  const d = createDrawing({ units: "in" });
  d.paragraph("x", { at: [0, 0], height: 0.2 });
  const base = readDXFNow(toDXF(d.build()), { geometry: true });
  // SAFETY: the drawing holds one paragraph, which reads as an MTEXT.
  const template = base.model.entities![0]! as ReadMtext;

  // Dynamic columns of no stated count, 1 wide with a gutter of 10: one more column per character.
  const text: ReadMtext = {
    ...template,
    handle: "ABC",
    value: "A",
    width: 1,
    columns: { height: 1, gutter: 10 },
    fieldText: one("", CTAB, "A"),
  };

  const read = { ...base, model: { ...base.model, entities: [text] } };
  // Past the saved text's own columns, within those of a name of 255 characters.

  const area = [
    [500, -1],
    [501, 1],
  ] as const;

  assert.equal(partFilter(read, { areas: [area] }).keeps(text), false);
  assert.equal(partFilter(read, { areas: [area] }, fieldReachOf(read)).keeps(text), true);
});

test("layout-name folding keeps each name's length, which the picture's lookup of the layout relies on", () => {
  for (let c = 0; c < 0x10000; c++)
    assert.equal(layoutNameKey(String.fromCharCode(c)).length, 1, c.toString(16));
});
