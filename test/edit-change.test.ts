// A text changed in place keeps every code it does not replace, and refuses a replacement that
// would change the characters after it; a change the read can tell is wrong is refused by lintEdit.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changedParagraph,
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDXF,
  editedRead,
  EditError,
  lintEdit,
  measureParagraph,
  measureText,
  parseParagraph,
  readDXF,
  toDXF,
  type Edit,
  type EditStatement,
  type EntityChanges,
  type FileEditor,
  type ReadPart,
  type ViewportChanges,
} from "../src/index.ts";
import { READ_LIMITS, readDXFWithin } from "../src/read/dxf.ts";
import { costOf } from "../src/read/entities.ts";
import {
  changedLine,
  changedParagraphIn,
  LONGEST_KEPT_PROPERTY,
  paragraphReads,
  placedText,
  MOST_STORED_TEXT,
  placingText,
  storedLength,
  storedStartProblem,
} from "../src/edit/text-change.ts";
import { fileFonts, MOST_READ } from "../src/edit/file-fonts.ts";
import { paragraphPlain } from "../src/edit/schedule.ts";
import type { DrawingRead, ReadTextPlacement } from "../src/read/model.ts";
import { isString } from "../src/guards.ts";
import { sha256 } from "../src/sha256.ts";
import { wrong } from "./values.ts";
import { timeLimit } from "./time-limit.ts";

test("a replacement in paragraph text takes the format in force where it starts, and keeps the rest", () => {
  const value = "Plain {\\fArial|b1|i0|c0|p34;BOLD WORDS} and {\\H1.5x;BIG} 1\\S1/2; INCH\\PNEXT";
  assert.equal(
    changedParagraph(value, { replace: ["BOLD WORDS", "OTHER {WORDS}"] }),
    "Plain {\\fArial|b1|i0|c0|p34;OTHER \\{WORDS\\}} and {\\H1.5x;BIG} 1\\S1/2; INCH\\PNEXT",
  );
  // Found as the paragraph reads: a line's end is \P, and a stack replaced whole goes with it.
  assert.equal(
    changedParagraph(value, { replace: ["INCH\nNEXT", "IN"] }),
    value.replace("INCH\\PNEXT", "IN"),
  );
  assert.equal(
    changedParagraph(value, { replace: ["11/2 INCH", "2 INCH"] }),
    value.replace("1\\S1/2; INCH", "2 INCH"),
  );
  // A group opened and closed inside the replaced part goes with it.
  assert.equal(
    changedParagraph(value, { replace: ["and BIG", "AND"] }),
    "Plain {\\fArial|b1|i0|c0|p34;BOLD WORDS} AND 1\\S1/2; INCH\\PNEXT",
  );

  const refused = (from: string, why: RegExp): void => {
    const made = changedParagraph(value, { replace: [from, "X"] });
    assert.ok(!isString(made) && why.test(made.problem), `${from}: ${JSON.stringify(made)}`);
  };

  refused("WORDS and", /closes a group opened before it/);
  refused("1/", /inside a stacked fraction/);
  refused("and {", /found nowhere/);
  refused("N", /more than once/);
  refused("and B", /\{ whose group goes on after it/);
  // A `%%` code reads as what it draws, and the replacement makes none.
  assert.equal(changedParagraph("A 90%%d NOTE", { replace: ["90°", "45°"] }), "A 45° NOTE");

  for (const [text, from, to] of [
    ["A 90 NOTE", "90", "45%%d"],
    ["A 90%d NOTE", "90", "45%"],
  ] as const) {
    const made = changedParagraph(text, { replace: [from, to] });
    assert.ok(!isString(made) && /make a %% code/.test(made.problem), JSON.stringify(made));
  }

  // A code that changes what comes after it, outside a group the replacement holds whole.
  const lasting = changedParagraph("A \\H2x;B C", { replace: ["A B", "X"] });
  assert.ok(!isString(lasting) && /changes the characters after it/.test(lasting.problem));
});

/** A DXF of a text, paragraph text in two columns, and a layer, read with geometry. */
async function sample() {
  const d = createDrawing({ units: "ft" });
  d.layer("A-NOTE", { color: 3 });
  d.text([0, 0], "SHEET 1", { height: 1 });
  d.paragraph("A NOTE THAT RUNS ON\\PAND ON", {
    at: [0, 10],
    height: 1,
    width: 10,
    columns: { count: 2, height: 2, gutter: 1 },
  });
  d.paragraph("ONE COLUMN", { at: [0, 30], height: 1, width: 10, columns: { height: 3 } });
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(new TextDecoder().decode(bytes), { geometry: true });

  const handle = (kind: string): string =>
    read.model.entities!.find((e) => e.kind === kind)!.handle!;

  const column = read.model.entities!.find((e) => e.kind === "mtext" && e.value === "ONE COLUMN")!;

  return { bytes, read, text: handle("text"), paragraph: handle("mtext"), column: column.handle! };
}

const editOf = (bytes: Uint8Array, statements: EditStatement[]): Edit => ({
  format: 0,
  file: "plan.dxf",
  sha256: sha256(bytes),
  name: "rev-1",
  statements,
});

test("lintEdit refuses a change the read can tell is wrong, and the DXF writer refuses it too", async () => {
  const { bytes, read, text, paragraph, column } = await sample();

  const refused = (statements: EditStatement[], rule: string, why: RegExp): void => {
    const edit = editOf(bytes, statements);
    const found = lintEdit(edit, read).filter((d) => d.severity === "error");
    assert.ok(
      found.some((d) => d.rule === rule && why.test(d.message)),
      JSON.stringify(found),
    );
    assert.throws(() => editDXF(bytes, edit, read), EditError);
    // What it cannot make, editedRead leaves out.
    assert.equal(editedRead(read, edit), read);
  };

  refused(
    [{ kind: "change", handle: text, changes: { layer: "NONE" } }],
    "edit-change",
    /no layer "NONE"/,
  );
  refused(
    [{ kind: "change", handle: text, changes: { text: { replace: ["X", "Y"] } } }],
    "edit-change",
    /found nowhere/,
  );
  refused(
    [{ kind: "change", handle: text, changes: { width: 4 } }],
    "edit-change",
    /only of paragraph text/,
  );
  refused(
    [{ kind: "change", handle: paragraph, changes: { width: 4 } }],
    "edit-change",
    /two or more columns/,
  );
  refused(
    [{ kind: "layer", name: "NONE", changes: { on: false } }],
    "edit-layer",
    /no layer "NONE"/,
  );
  refused([{ kind: "layer", name: "0", changes: { frozen: true } }], "edit-layer", /current layer/);
  refused(
    [{ kind: "layer", name: "A-NOTE", changes: { linetype: "ByLayer" } }],
    "edit-layer",
    /not ByLayer/,
  );
  // One column of a height of its own, which a longer value would flow into a second.
  refused(
    [
      {
        kind: "change",
        handle: column,
        changes: { text: Array(8).fill("A LONGER NOTE").join("\\P") },
      },
    ],
    "edit-change",
    /into a second column/,
  );
  refused(
    [{ kind: "change", handle: column, changes: { text: "ONE\\NTWO" } }],
    "edit-change",
    /column break/,
  );

  // A host's own entity is not put on a layer its xref owns.
  const host = {
    ...read,
    layers: [...read.layers, { ...read.layers[0]!, name: "BASE|WALL", xref: true }],
  };

  const onXref = editOf(bytes, [{ kind: "change", handle: text, changes: { layer: "BASE|WALL" } }]);
  assert.ok(
    lintEdit(onXref, host).some(
      (d) => d.severity === "error" && /a layer of an xref/.test(d.message),
    ),
  );
  assert.throws(() => editDXF(bytes, onXref, host), EditError);
  refused(
    [
      { kind: "move", handles: [text], transform: { by: [1, 0] } },
      { kind: "change", handle: text, changes: { text: "REVISED" } },
    ],
    "edit-twice",
    /to move and change it, erase it and draw it again/i,
  );
  refused(
    [
      { kind: "change", handle: text, changes: { color: 1 } },
      { kind: "erase", handles: [text] },
    ],
    "edit-twice",
    /both reach/,
  );
});

test("a change of a text, its pen and its layer reads back as editedRead says", async () => {
  const { bytes, read, text } = await sample();

  const edit = editOf(bytes, [
    {
      kind: "change",
      handle: text,
      changes: {
        text: { replace: ["1", "12"] },
        height: 2,
        layer: "A-NOTE",
        trueColor: 0x406080,
        lineweight: 35,
      },
    },
    { kind: "layer", name: "A-NOTE", changes: { frozen: true, lineweight: "Default" } },
  ]);

  const back = await readDXF(new TextDecoder().decode(editDXF(bytes, edit, read)), {
    geometry: true,
  });

  const after = editedRead(read, edit);
  const of = (r: typeof read) => r.model.entities!.find((e) => e.handle === text);
  assert.deepEqual(of(back), of(after));
  assert.deepEqual(back.layers, after.layers);
  assert.deepEqual(of(back), {
    ...of(read)!,
    value: "SHEET 12",
    height: 2,
    layer: "A-NOTE",
    color: 157,
    trueColor: 0x406080,
    lineweight: 35,
  });
});

test("a changed text keeps its carets, and one seen from below is not placed again", async () => {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], "PITCH 1^B AT 2", { height: 1 });
  d.paragraph("NOTE A^B", { at: [0, 10], height: 1, width: 10 });
  d.text([10, 5], "LOT 12", { height: 1, align: "right" });
  const dxf = toDXF(d.build());
  const bytes = new TextEncoder().encode(dxf);
  const read = await readDXF(dxf, { geometry: true });

  const of = (kind: string, value: string) =>
    read.model.entities!.find((e) => e.kind === kind && "value" in e && e.value === value)!.handle!;

  const edit = editOf(bytes, [
    {
      kind: "change",
      handle: of("text", "PITCH 1^B AT 2"),
      changes: { text: { replace: ["2", "3^C"] } },
    },
    {
      kind: "change",
      handle: of("mtext", "NOTE A^B"),
      changes: { text: { replace: ["NOTE", "N"] } },
    },
  ]);

  const back = await readDXF(new TextDecoder().decode(editDXF(bytes, edit, read)), {
    geometry: true,
  });

  const values = (r: typeof read) =>
    r.model.entities!.flatMap((e) => ("value" in e && isString(e.value) ? [e.value] : []));

  assert.deepEqual(values(back), values(editedRead(read, edit)));
  assert.ok(values(back).includes("PITCH 1^B AT 3^C") && values(back).includes("N A^B"));

  // The right-justified text turned to face down, its own X the world's -X, reading forward.
  const lot = of("text", "LOT 12");
  const at = dxf.indexOf("LOT 12");
  const record = dxf.slice(dxf.lastIndexOf("TEXT", at), dxf.indexOf("AcDbText", at));

  const flipped = dxf.replace(
    record,
    record
      .replace("\r\n10\r\n10\r\n", "\r\n10\r\n-10\r\n")
      .replace("\r\n11\r\n10\r\n", "\r\n11\r\n-10\r\n")
      .replace(
        "\r\n72\r\n2\r\n",
        "\r\n72\r\n2\r\n71\r\n2\r\n210\r\n0\r\n220\r\n0\r\n230\r\n-1\r\n",
      ),
  );

  assert.notEqual(flipped, dxf);
  const flippedBytes = new TextEncoder().encode(flipped);
  const flippedRead = await readDXF(flipped, { geometry: true });
  assert.throws(
    () =>
      editDXF(
        flippedBytes,
        editOf(flippedBytes, [{ kind: "change", handle: lot, changes: { text: "LOT 123456" } }]),
        flippedRead,
      ),
    (e: Error) => e instanceof EditError && /seen from below/.test(e.message),
  );
});

test("a replacement that would split a pair of surrogates is refused", () => {
  assert.ok(!isString(changedParagraph("A\u{1F600}B", { replace: ["\ud83d", "X"] })));
  assert.ok(!isString(changedParagraph("A\u{1F600}B", { replace: ["\ude00B", "X"] })));
  assert.ok(!isString(changedLine("A\u{1F600}B", { replace: ["\ud83d", "X"] })));
  // A line's end between the halves is written as \P, which splits them.
  const split = changedParagraph("AB", { replace: ["B", "\ud83d\n\ude00"] });
  assert.ok(!isString(split) && /surrogates/.test(split.problem), JSON.stringify(split));
});

test("a line feed a paragraph holds as itself reads as a line's end, and no replacement takes it", () => {
  const value = "FIRST NOTE\nSECOND NOTE";
  assert.equal(paragraphReads(value), "FIRST NOTE\nSECOND NOTE");
  assert.equal(paragraphPlain(value), "FIRST NOTE\nSECOND NOTE");

  // As \P reads; a carriage return before it reads as nothing.
  for (const read of [paragraphReads, paragraphPlain]) {
    assert.equal(read("FIRST NOTE\\PSECOND NOTE"), read(value));
    assert.equal(read("FIRST NOTE\r\nSECOND NOTE"), read(value));
  }

  assert.equal(changedParagraph(value, { replace: ["SECOND", "THIRD"] }), "FIRST NOTE\nTHIRD NOTE");
  assert.equal(changedLine(value, { replace: ["SECOND", "THIRD"] }), "FIRST NOTE\nTHIRD NOTE");
  // A line's end in the replacement is written as \P, beside the line feed kept.
  assert.equal(
    changedParagraph(value, { replace: ["SECOND", "2ND\nLINE"] }),
    "FIRST NOTE\n2ND\\PLINE NOTE",
  );

  const takes = (made: string | { problem: string }): void =>
    assert.ok(
      !isString(made) && /U\+000A, a line feed, which/.test(made.problem),
      JSON.stringify(made),
    );

  takes(changedParagraph(value, { replace: ["NOTE\nSECOND", "NOTE SECOND"] }));
  takes(changedParagraph(value, { replace: ["NOTE\nSECOND", "NOTE\nSECOND"] }));
  takes(changedParagraph(value, { replace: ["\n", " "] }));
  const crlf = changedParagraph("FIRST\r\nSECOND", { replace: ["FIRST\nSECOND", "ONE"] });
  assert.ok(!isString(crlf) && /U\+000D, a carriage return, which/.test(crlf.problem));
  takes(changedLine(value, { replace: ["NOTE\nSECOND", "NOTE SECOND"] }));
  // Any other control character but a tab reads as nothing.
  assert.equal(paragraphReads("A\u0007B\rC"), "ABC");
  const joined = changedParagraph(value, { replace: ["NOTESECOND", "NOTE SECOND"] });
  assert.ok(!isString(joined) && /found nowhere/.test(joined.problem), JSON.stringify(joined));
  // A \P is a code, which a replacement takes.
  assert.equal(
    changedParagraph("FIRST NOTE\\PSECOND NOTE", { replace: ["NOTE\nSECOND", "NOTE SECOND"] }),
    "FIRST NOTE SECOND NOTE",
  );

  // A schedule's text reads a stack as the layout and the search do, an escaped one too.
  for (const stacked of ["A \\S1\n/2; B", "A \\S1\\\n/2; B"]) {
    assert.equal(paragraphPlain(stacked), "A 1/2 B", JSON.stringify(stacked));
    assert.equal(paragraphReads(stacked), "A 1/2 B", JSON.stringify(stacked));
  }

  // A stack ends at its first ; that no backslash escapes, as the layout ends it, and its escapes
  // are kept.
  assert.equal(paragraphPlain("A\\S1\\;\n/2;B"), "A1\\;/2B");
  assert.equal(paragraphReads("A\\S1\\;\n/2;B"), "A1;/2B");
  assert.equal(paragraphPlain("A \\S1\\;/2; B"), "A 1\\;/2 B");

  // A value with no control character reads as it did before control characters were read.
  assert.equal(paragraphPlain("A \\S1\\/2#3; B"), "A 1\\/2/3 B");
  assert.equal(paragraphPlain("\\S+0.01^-0.02;"), "+0.01/-0.02");

  // Nor inside a stack replaced whole.
  takes(changedParagraph("A \\S1\n/2; B", { replace: ["1/2", "HALF"] }));
  // A whole value that holds one is refused by its code point.
  const feed = changedParagraph("X", "{\fArial;NOTE}");
  assert.ok(
    !isString(feed) && /U\+000C, a form feed.*\\\\f/.test(feed.problem),
    JSON.stringify(feed),
  );
});

test("a pen set to ByLayer with a linetype added in its place leaves the color out", async () => {
  const d = createDrawing({ units: "ft" });
  d.line([0, 0], [1, 0], { color: 1 });
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(bytes, { geometry: true });
  const line = read.model.entities![0]!;

  const edit = editOf(bytes, [
    { kind: "change", handle: line.handle!, changes: { color: 256, linetype: "ByBlock" } },
  ]);

  const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const after = back.model.entities![0]!;
  assert.deepEqual([after.color, after.linetype], [undefined, "ByBlock"]);
});

test("a viewport's frozen layers are the ones it freezes after the edit", async () => {
  const d = createDrawing({ units: "ft" });

  for (const name of ["A", "B", "C"]) d.layer(name, { color: 2 });
  d.layer("VIEW", { color: 4, plot: false });
  d.layout("S", { paper: "ARCH B" }, (page) =>
    d.layer("VIEW", () =>
      page.viewport([1, 1], 7, 10, { center: [5, 2.5], ratio: 12, frozenLayers: ["A", "B"] }),
    ),
  );
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(bytes, { geometry: true });
  const viewport = read.layouts[0]!.viewports.find((v) => v.frozenLayers.length > 0)!;

  const frozen = async (freeze: string[], thaw: string[]): Promise<readonly string[]> => {
    const edit = editOf(bytes, [
      { kind: "viewport", handle: viewport.handle!, changes: { freeze, thaw } },
    ]);

    const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });

    return back.layouts[0]!.viewports.find((v) => v.handle === viewport.handle)!.frozenLayers;
  };

  assert.deepEqual(await frozen([], ["A"]), ["B"]);
  assert.deepEqual(await frozen(["C"], []), ["A", "B", "C"]);
});

/** A sheet of one viewport, 7 by 10 in on the paper, of a 7 by 10 ft view about [5, 2.5]. */
async function viewportSheet() {
  const d = createDrawing({ units: "ft" });
  d.layer("VIEW", { color: 4, plot: false });
  d.layout("S", { paper: "ARCH B" }, (page) =>
    d.layer("VIEW", () => {
      page.viewport([1, 1], 7, 10, { center: [5, 2.5], ratio: 12 });
      d.rect([1, 1], 7, 10);
    }),
  );
  const text = toDXF(d.build());
  const read = await readDXF(new TextEncoder().encode(text), { geometry: true });

  return {
    text,
    viewport: read.layouts[0]!.viewports[0]!,
    outline: read.layouts[0]!.entities![0]!,
  };
}

test("a viewport's frame is resized and moved about the view it shows, within what the read keeps", async () => {
  const { text, viewport } = await viewportSheet();
  const bytes = new TextEncoder().encode(text);
  const read = await readDXF(bytes, { geometry: true });
  const changes = { corner: [2, 0.5], width: 9, height: 8 } as const;
  const edit = editOf(bytes, [{ kind: "viewport", handle: viewport.handle!, changes }]);
  assert.deepEqual(lintEdit(edit, read), []);
  const out = editDXF(bytes, edit, read);
  assert.deepEqual(
    (await checkEditedCopy(dxfEditor, bytes, read, edit, out)).filter((c) => !c.passed),
    [],
  );
  const back = (await readDXF(out, { geometry: true })).layouts[0]!.viewports[0]!;
  assert.deepEqual([back.center, back.width, back.height], [[6.5, 4.5], 9, 8]);
  assert.deepEqual(back.viewCenter, viewport.viewCenter);
  assert.ok(Math.abs(back.ratio - viewport.ratio) < 1e-12);

  const part = await readDXF(bytes, {
    geometry: true,
    only: {
      areas: [
        [
          [1, -3],
          [9, 8],
        ],
      ],
    },
  });

  const resized = (c: ViewportChanges): string[] =>
    lintEdit(editOf(bytes, [{ kind: "viewport", handle: viewport.handle!, changes: c }]), part).map(
      (x) => x.message,
    );

  assert.deepEqual(resized({ width: 6, height: 9 }), []);
  assert.deepEqual(resized({ width: 9 }), [
    `${viewport.handle} would show model space the edit's read leaves out: name the new view's area in the edit's only`,
  ]);
});

test("a moved or enlarged viewport warns past the paper and still appears in the edit", async () => {
  const { text, viewport } = await viewportSheet();
  const bytes = new TextEncoder().encode(text);
  const read = await readDXF(bytes, { geometry: true });
  const handle = viewport.handle!;

  const change = (changes: ViewportChanges): EditStatement => ({
    kind: "viewport",
    handle,
    changes,
  });

  const move = (x: number): EditStatement => ({
    kind: "move",
    handles: [handle],
    transform: { by: [x, 0] },
  });

  for (const statement of [change({ corner: [-1, 1] }), change({ height: 12 }), move(11)]) {
    const edit = editOf(bytes, [statement]);
    const warnings = lintEdit(edit, read);
    assert.deepEqual(
      warnings.map((w) => [w.rule, w.severity, w.statement, w.handle]),
      [["edit-viewport", "warning", 0, handle]],
    );
    assert.match(warnings[0]!.message, /past the paper, which is 18 by 12/);
    const preview = editedRead(read, edit).layouts[0]!.viewports[0]!;
    assert.notDeepEqual(preview.center, viewport.center);
    const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });
    assert.deepEqual(back.layouts[0]!.viewports[0]!.center, preview.center);
  }

  // These end exactly at the paper edge.
  for (const statement of [change({ width: 17, height: 11 }), move(10)])
    assert.deepEqual(lintEdit(editOf(bytes, [statement]), read), []);
});

test("a viewport flush with a custom paper edge tolerates the stored millimetre precision", async () => {
  const { text, viewport } = await viewportSheet();
  const bytes = new TextEncoder().encode(text);
  const read = await readDXF(bytes, { geometry: true });
  const handle = viewport.handle!;

  for (const [paperUnits, plotScale] of [
    [0, 1],
    [1, 25.4],
  ] as const) {
    const sheet = {
      ...read.layouts[0]!,
      media: "ANSI_expand_B_(17.00_x_11.00_Inches)",
      paperSize: [431.799988, 279.399994] as const,
      paperUnits,
      plotScale,
      plotRotation: 0,
    };

    const check = (width: number) => {
      const changes = { corner: [0, 0], width, height: 11 } as const;

      return lintEdit(editOf(bytes, [{ kind: "viewport", handle, changes }]), {
        ...read,
        layouts: [sheet],
      });
    };

    assert.deepEqual(check(17), []);
    assert.match(check(17.0001)[0]?.message ?? "", /past the paper, which is 17 by 11/);
  }
});

test("a viewport frame is checked in the layout's units on a turned custom sheet", async () => {
  const { text, viewport } = await viewportSheet();
  const bytes = new TextEncoder().encode(text);
  const read = await readDXF(bytes, { geometry: true });

  const layout = {
    ...read.layouts[0]!,
    media: "CUSTOM",
    paperSize: [304.8, 457.2] as const,
    paperUnits: 1,
    plotRotation: 1,
    plotScale: 25.4,
  };

  const check = (changes: ViewportChanges) =>
    lintEdit(editOf(bytes, [{ kind: "viewport", handle: viewport.handle!, changes }]), {
      ...read,
      layouts: [layout],
    });

  assert.deepEqual(check({ width: 17 }), []);
  assert.equal(check({ height: 12 })[0]?.severity, "warning");
  assert.deepEqual(check({ center: [500, 500] }), []);
});

test("a viewport clipped by an entity, or whose frame has no height, is refused a new frame", async () => {
  const { text, viewport, outline } = await viewportSheet();
  const h = viewport.handle!;

  const patched = (from: string, to: string): Uint8Array => {
    assert.ok(text.includes(from));

    return new TextEncoder().encode(text.replace(from, to));
  };

  const refusals = async (bytes: Uint8Array, changes: ViewportChanges): Promise<string[]> => {
    const read = await readDXF(bytes, { geometry: true });
    const edit = editOf(bytes, [{ kind: "viewport", handle: h, changes }]);
    const found = lintEdit(edit, read).map((x) => x.message);
    assert.throws(() => editDXF(bytes, edit, read), { name: "EditError", message: found[0] });

    return found;
  };

  // Bit 16 of group 90 clips the viewport by the entity group 340 names.
  const clipped = patched(
    "\r\n90\r\n49248\r\n",
    `\r\n90\r\n${49248 | 0x10000}\r\n340\r\n${outline.handle}\r\n`,
  );

  assert.deepEqual(await refusals(clipped, { width: 9 }), [
    `${h} is clipped by ${outline.handle}, whose outline would not change with the frame, so its frame is not resized or moved`,
  ]);

  for (const height of ["0", "-10"]) {
    const flat = patched("\r\n41\r\n10\r\n68\r\n", `\r\n41\r\n${height}\r\n68\r\n`);

    for (const changes of [{ width: 5 }, { corner: [2, 2] }, { height: 5 }] as const)
      assert.deepEqual(await refusals(flat, changes), [
        `${h}'s frame or view has no height, so it has no scale to keep, and its frame is not resized or moved`,
      ]);
  }
});

test("an aligned or fit text whose two points are one takes no size", () => {
  const styles = [{ name: "Standard", font: "txt.shx" }];

  for (const align of ["aligned", "fit"] as const) {
    const text = {
      at: [0, 0] as const,
      startFrom: "file" as const,
      stored: [0, 0] as const,
      alignAt: [0, 0] as const,
      height: 1,
      rotation: 0,
      style: "Standard",
      align,
    };

    assert.equal(placedText(text, "AB", 1, wrong(styles)), undefined);
    assert.ok(placedText({ ...text, alignAt: [4, 0] }, "AB", 1, wrong(styles)) !== undefined);
  }
});

test("a fitted attribute and a fitted text drop an old width factor when the new value fits", async () => {
  const d = createDrawing({ units: "in" });
  d.block("TAG", {}, () => d.attribute("NO", [0, 0], { height: 1, value: "A" }));
  d.insert("TAG", [0, 0]);
  d.text([0, 0], "A", { height: 1 });

  // Fit both values between the same two points, exactly the width of AA.
  const width = measureText({ value: "AA", height: 1, font: "txt.shx" }).length;

  const fitted = toDXF(d.build()).replaceAll(
    "1\r\nA\r\n7\r\nStandard\r\n",
    `$&41\r\n2.5\r\n72\r\n5\r\n11\r\n${width}\r\n21\r\n0\r\n`,
  );

  let bytes: Uint8Array = new TextEncoder().encode(fitted);

  for (const value of ["AA", "A"]) {
    const read = await readDXF(bytes, { geometry: true });
    const [insert, text] = read.model.entities ?? [];
    assert.ok(insert?.kind === "insert" && insert.handle && text?.kind === "text" && text.handle);

    const edit = editOf(bytes, [
      { kind: "change", handle: insert.handle, changes: { attributes: { NO: value } } },
      { kind: "change", handle: text.handle, changes: { text: value } },
    ]);

    bytes = editDXF(bytes, edit, read);

    for (const after of [editedRead(read, edit), await readDXF(bytes, { geometry: true })]) {
      const [block, line] = after.model.entities ?? [];
      assert.ok(block?.kind === "insert" && line?.kind === "text");

      for (const item of [block.attributes?.[0], line]) {
        assert.equal(item?.value, value);

        if (value === "AA") assert.equal(item?.widthFactor, undefined);
        else assert.ok(Math.abs((item?.widthFactor ?? 1) - 2.5) < 1e-9);
      }
    }
  }
});

test("a Middle text sits by its ink when read and after a change of value", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial", widthFactor: 0.7 });
  d.text([10, 5], "Dog", { style: "NOTES", height: 2, align: "center", rotation: 90 });

  const bytes = new TextEncoder().encode(
    toDXF(d.build()).replace("NOTES\r\n72\r\n1\r\n", "NOTES\r\n72\r\n4\r\n"),
  );

  const read = await readDXF(bytes, { geometry: true });
  const text = read.model.entities![0]!;
  assert.ok(text.kind === "text" && text.align === "middle");
  assert.equal(text.startFrom, "widths");
  assert.deepEqual(text.alignAt, [10, 5]);
  // At height 1 the baseline in the saved file lies 0.3530013643 below Dog's
  // anchor. Turn it a quarter turn at a height of 2 and a width factor of 0.7.
  assert.ok(Math.abs(text.at[0] - (10 + 2 * 0.3530013643)) < 1e-9);
  assert.ok(Math.abs(text.at[1] - (5 - 1.4 * 1.281377899)) < 1e-9);
  const edit = editOf(bytes, [{ kind: "change", handle: text.handle!, changes: { text: "go" } }]);
  assert.deepEqual(lintEdit(edit, read, { format: "dwg" }), []);
  const back = await readDXF(editDXF(bytes, edit, read), { geometry: true });
  const after = back.model.entities![0]!;
  assert.ok(after.kind === "text" && after.align === "middle");
  assert.equal(after.startFrom, "file");
  assert.deepEqual(after.alignAt, text.alignAt);
  assert.ok(Math.abs(after.at[0] - (10 + 2 * 0.2233969986)) < 1e-6);
  assert.ok(Math.abs(after.at[1] - (5 - 1.4 * 0.7769440655)) < 1e-6);
});

test("a justified text's start is worked out only in a font tsdraft measures, and a DWG refuses the rest", async () => {
  const styles = [
    { name: "FIRM", font: "GARA.TTF", family: "Garamond" },
    { name: "NOTES", font: "arial.ttf", family: "Arial" },
    { name: "SHX", font: "romans.shx" },
    { name: "ISO", font: "isocp.shx" },
  ];

  const text = {
    at: [0, 0] as const,
    startFrom: "file" as const,
    stored: [0, 0] as const,
    alignAt: [100, 5] as const,
    height: 1,
    rotation: 0,
    style: "NOTES",
    value: "OLD",
    align: "right" as const,
  };

  const problem = (t: Partial<ReadTextPlacement>, value = "NEW") => {
    const made = placingText({ ...text, ...t }, value, 1, wrong(styles));

    return "problem" in made ? made.problem : "placed";
  };

  assert.equal(problem({}), "placed");
  assert.match(problem({ style: "FIRM" }), /does not measure the font "Garamond"/);
  assert.equal(problem({ align: "middle" }), "placed");
  assert.equal(problem({ align: "middle" }, "~"), "placed");
  assert.match(problem({ align: "middle" }, "∅"), /Middle in Arial.*ink/);
  assert.match(problem({ backward: true }), /drawn backward/);
  assert.match(problem({}, "90%%d"), /"%%"/);
  assert.match(problem({}, "NEW "), /starts or ends with a space/);
  // A Middle text needs an exact horizontal center too.
  assert.match(problem({ style: "SHX", align: "middle" }, " NEW"), /starts or ends with a space/);
  assert.equal(problem({ style: "SHX", align: "middle" }), "placed");
  const shx = placedText({ ...text, style: "SHX", align: "middle" }, "Dog", 1, wrong(styles));
  assert.ok(shx && Math.abs(shx.stored[1] - (5 - 1 / 3)) < 1e-9);
  const iso = { ...text, style: "ISO", align: "middle" } as const;
  const dash = placedText(iso, "-", 1, wrong(styles));
  assert.ok(dash && Math.abs(dash.stored[1] - 4.65) < 1e-9);
  assert.equal(problem(iso, "50%"), "placed");
  assert.match(problem(iso, "50% MAX"), /Middle in isocp.shx.*ink/);
  assert.equal(placedText({ ...text, style: "FIRM" }, "NEW", 1, wrong(styles)), undefined);

  // The refusal names the text's style and font, what changed, and what an edit can do instead.
  const refusal = (
    t: Partial<ReadTextPlacement & { value: string }>,
    after = { value: "NEW", height: 1 },
    attribute = false,
  ) => storedStartProblem("1A", attribute, { ...text, ...t }, after, wrong(styles));

  assert.equal(refusal({}), undefined);
  // Nothing changed is nothing to refuse, in any font.
  assert.equal(refusal({ style: "FIRM", value: "NEW" }, { value: "NEW", height: 1 }), undefined);
  assert.match(
    String(refusal({ backward: true })),
    /^1A, in the style "NOTES", in the font "Arial", is a justified text whose start tsdraft does not work out for its new value: it is drawn backward.* erase it and add a text justified left/,
  );
  assert.match(
    String(refusal({ style: "FIRM" }, { value: "OLD", height: 2 })),
    /for its new height: /,
  );
  assert.match(
    String(refusal({ style: "FIRM" }, { value: "X", height: 2 })),
    /new value and height/,
  );
  assert.match(
    String(refusal({ style: "FIRM", align: "aligned" })),
    /^1A, .* is an aligned text whose height/,
  );
  // A change of its height alone says nothing of a new value.
  const taller = String(refusal({ value: "90%%d" }, { value: "90%%d", height: 2 }));
  assert.match(taller, /for its new height: its value holds "%%"/);
  assert.doesNotMatch(taller, /new value/);
  const attribute = String(refusal({ style: "FIRM" }, undefined, true));
  assert.match(attribute, /An edit cannot change this attribute so in a DWG/);
  assert.doesNotMatch(attribute, /erase it/);

  // lintEdit refuses it of a read of a DWG, or where the writer says so, and never by the file's
  // name: a DXF keeps the start it holds, which a CAD program works out again when it reads it.
  const d = createDrawing({ units: "ft" });
  d.textStyle({ name: "FIRM", font: "romans.shx" });
  d.text([10, 5], "OLD", { height: 1, style: "FIRM", align: "center" });
  const bytes = new TextEncoder().encode(toDXF(d.build()).replace("romans.shx", "firm.shx"));
  const read = await readDXF(bytes, { geometry: true });
  assert.equal(read.fileFormat, "dxf");
  const handle = read.model.entities!.find((e) => e.kind === "text")!.handle!;
  const edit = editOf(bytes, [{ kind: "change", handle, changes: { text: "LONGER" } }]);
  assert.deepEqual(lintEdit({ ...edit, file: "PLAN.DWG" }, read), []);

  const back = await readDXF(editDXF(bytes, { ...edit, file: "PLAN.DWG" }, read), {
    geometry: true,
  });

  const written = back.model.entities!.find((e) => e.handle === handle);
  assert.ok(written?.kind === "text" && written.value === "LONGER");
  const found = lintEdit(edit, read, { format: "dwg" });

  assert.deepEqual(
    found.map((f) => `${f.severity} ${f.rule} ${f.statement}`),
    ["error edit-change 0"],
  );
  assert.match(found[0]!.message, /the font "firm\.shx".*does not measure the font "firm\.shx"/);

  // A DWG holds at most 65,534 characters in a text, as it stores them: an escape takes eight.
  const long = (value: string) =>
    lintEdit(editOf(bytes, [{ kind: "change", handle, changes: { text: value } }]), read, {
      format: "dwg",
    })
      .filter((f) => /65534/.test(f.message))
      .map((f) => f.message);

  assert.deepEqual(long("A".repeat(MOST_STORED_TEXT)), []);
  assert.match(long("A".repeat(MOST_STORED_TEXT + 1))[0]!, /takes 65535 characters in a DWG/);
  assert.equal(storedLength("\\M+1005C"), 15);
  assert.equal(long(`\\M+1005C${"A".repeat(MOST_STORED_TEXT - 10)}`).length, 1);
});

/** A DXF of two paragraphs, the first holding `value`, as a firm's file may, and the second `PLAIN`. */
async function firmFile(value: string) {
  const d = createDrawing({ units: "ft" });
  d.paragraph("{\\fArial;FIRM}", { at: [0, 0], height: 1, width: 20 });
  d.paragraph("PLAIN", { at: [0, 10], height: 1, width: 20 });
  // The builder writes only the fonts of FONTS, so the firm's text goes in after it.
  const bytes = new TextEncoder().encode(toDXF(d.build()).replace("{\\fArial;FIRM}", value));
  const read = await readDXF(new TextDecoder().decode(bytes), { geometry: true });
  const plain = read.model.entities!.find((e) => e.kind === "mtext" && e.value === "PLAIN")!;

  return { bytes, read, plain: plain.handle! };
}

/** What a whole value makes of a paragraph of a read's file: "ok", or the problem. */
const wholeIn = (read: DrawingRead, value: string): string =>
  ((made) => (isString(made) ? "ok" : made.problem))(
    changedParagraphIn("PLAIN", value, fileFonts(read)),
  );

test("a whole value may keep a font code the file holds, as it is written", async () => {
  const { bytes, read, plain } = await firmFile("{\\fFirm Serif|b0;FIRM}");

  const named = (code: string) =>
    editOf(bytes, [{ kind: "change", handle: plain, changes: { text: `{\\f${code};NEW NOTE}` } }]);

  const edit = named("Firm Serif|b0");
  const found = lintEdit(edit, read);
  assert.deepEqual(
    found.map((f) => `${f.severity} ${f.rule}`),
    ["warning edit-font"],
  );
  assert.match(found[0]!.message, /"Firm Serif" \(\\f\) in Arial/);
  // A full list of warnings refuses nothing.
  assert.deepEqual(
    lintEdit(edit, read, { most: 0 }).map((f) => `${f.severity} ${f.rule}`),
    ["warning edit-limit"],
  );

  const back = await readDXF(new TextDecoder().decode(editDXF(bytes, edit, read)), {
    geometry: true,
  });

  const of = (r: typeof read) => r.model.entities!.find((e) => e.handle === plain);
  assert.deepEqual(of(back), of(editedRead(read, edit)));
  const written = of(back);
  assert.equal(written?.kind === "mtext" && written.value, "{\\fFirm Serif|b0;NEW NOTE}");

  // A font the file names nowhere is refused, and so is any in a new drawing.
  const other = named("Garamond");
  assert.ok(
    lintEdit(other, read).some((f) => f.severity === "error" && /Garamond/.test(f.message)),
  );
  assert.throws(() => editDXF(bytes, other, read), EditError);
  assert.match(String(parseParagraph("{\\fFirm Serif|b0;X}").problem), /not one of FONTS/);

  // Another case, tail, letter, folder or extension is another code, and the refusal says what the
  // file holds.
  assert.match(
    wholeIn(read, "{\\fFIRM SERIF|b0;X}"),
    /does not hold \\fFIRM SERIF\|b0; as written\.$/,
  );
  assert.match(wholeIn(read, "{\\fFirm Serif;X}"), /as \\fFirm Serif\|b0; with other options/);
  assert.match(wholeIn(read, "{\\FFirm Serif|b0;X}"), /under \\f, not \\F/);
  assert.match(wholeIn(read, "{\\fFirm Serif.ttf|b0;X}"), /not one of FONTS/);
  assert.match(wholeIn(read, "{\\fFirm Serif |b0;X}"), /not one of FONTS/);
});

test("a replacement keeps a column break it does not reach, and refuses one that takes it", async () => {
  // A replacement whose replaced part holds a column break is refused, since it would write a
  // paragraph break or none.
  for (const to of ["ONE\nTWO", "ONE TWO", "1\n2"]) {
    const across = changedParagraph("ONE\\NTWO", { replace: ["ONE\nTWO", to] });
    assert.ok(!isString(across) && /column break/.test(across.problem), JSON.stringify(across));
  }

  const d = createDrawing({ units: "ft" });
  d.paragraph("FIRST\\NSECOND NOTE", { at: [0, 0], height: 1, width: 10, columns: { height: 3 } });
  d.paragraph("ONE\\PTWO\\NMARK", { at: [0, 20], height: 1, width: 10, columns: { height: 3 } });
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const read = await readDXF(new TextDecoder().decode(bytes), { geometry: true });

  const handleOf = (value: string) =>
    read.model.entities!.find((e) => e.kind === "mtext" && e.value === value)!.handle!;

  const [handle, marked] = [handleOf("FIRST\\NSECOND NOTE"), handleOf("ONE\\PTWO\\NMARK")];

  const errors = (changes: EntityChanges, h = handle, from = read) =>
    lintEdit(editOf(bytes, [{ kind: "change", handle: h, changes }]), from)
      .filter((f) => f.severity === "error")
      .map((f) => f.message);

  const replaced = editOf(bytes, [
    { kind: "change", handle, changes: { text: { replace: ["SECOND", "LAST"] } } },
  ]);

  assert.deepEqual(errors({ text: { replace: ["SECOND", "LAST"] } }), []);

  const back = await readDXF(new TextDecoder().decode(editDXF(bytes, replaced, read)), {
    geometry: true,
  });

  const after = back.model.entities!.find((e) => e.handle === handle);

  assert.equal(after?.kind === "mtext" && after.value, "FIRST\\NLAST NOTE");

  // Anything else of a text with a column break is refused, as before.
  for (const changes of [
    { text: "FIRST\\NOTHER NOTE" },
    { width: 9 },
    { height: 0.5 },
    { text: { replace: ["SECOND", "LAST"] }, width: 9 },
  ] as const)
    assert.match(String(errors(changes)), /holds a column break/, JSON.stringify(changes));

  // A replacement may not flow the text into more columns; the refusal counts them by the layout.
  assert.match(
    String(errors({ text: { replace: ["ONE", "ONE\nMORE"] } }, marked)),
    /takes 3 columns, each 3 high, where it took 2/,
  );

  // Columns read as a list of one height take no replacement in a text with a column break.
  const listed = structuredClone(read);
  const entity = listed.model.entities!.find((e) => e.handle === handle)!;

  if (entity.kind === "mtext") Object.assign(entity, { columns: { heights: [3], gutter: 5 } });
  assert.match(
    String(errors({ text: { replace: ["SECOND", "LAST"] } }, handle, listed)),
    /holds a column break/,
  );

  // Where either layout reaches the most columns it lays out, the columns cannot be judged.
  const most = createDrawing({ units: "ft" });

  most.paragraph(["START", ...Array(999).fill("A")].join("\\N"), {
    at: [0, 0],
    height: 1,
    width: 10,
    columns: { height: 3 },
  });

  const mostBytes = new TextEncoder().encode(toDXF(most.build()));
  const mostRead = await readDXF(new TextDecoder().decode(mostBytes), { geometry: true });
  const mostHandle = mostRead.model.entities!.find((e) => e.kind === "mtext")!.handle!;

  const capped = lintEdit(
    editOf(mostBytes, [
      {
        kind: "change",
        handle: mostHandle,
        changes: { text: { replace: ["START", "BEGIN"] } },
      },
    ]),
    mostRead,
  ).filter((f) => f.severity === "error");

  assert.ok(
    capped.some((f) => /cannot be judged/.test(f.message)),
    JSON.stringify(capped),
  );
});

/** What a whole value makes of `stored`: "ok", or the problem. */
const whole = (stored: string, value: string): string =>
  ((made) => (isString(made) ? "ok" : made.problem))(changedParagraph(stored, value));

test("a whole value may keep a \\p code its text holds in the same place, and the picture approximates it", async () => {
  const stored = "\\pxi-3,l3,tr3;- FIRST\\P- SECOND";

  assert.match(String(parseParagraph(stored).problem), /tab stop/);
  assert.equal(whole(stored, "\\pxi-3,l3,tr3;- ONE\\P- TWO"), "ok");
  // In another paragraph, written another way, or in a text that holds none, it is refused.
  assert.match(whole(stored, "- ONE\\P\\pxi-3,l3,tr3;- TWO"), /tab stop.*same paragraph/);
  assert.match(whole(stored, "\\pxi-3,l4,tr3;- ONE"), /tab stop/);
  assert.match(whole("PLAIN", "\\ptr3;X"), /tab stop/);
  // A code is kept up to LONGEST_KEPT_PROPERTY characters, so the codes compare in bounded time.
  const code = (length: number) => `\\px${",".repeat(length - 4)}tr3;`;

  for (const length of [LONGEST_KEPT_PROPERTY, LONGEST_KEPT_PROPERTY + 1]) {
    const kept = whole(`${code(length)}A`, `${code(length)}B`);

    assert.ok(
      length <= LONGEST_KEPT_PROPERTY ? kept === "ok" : /none longer than 256/.test(kept),
      `${length}: ${kept}`,
    );
  }

  // A code a new text may hold is taken anywhere.
  assert.equal(whole(stored, "\\pqc;ONE\\P\\pqr;\\pqj;\\pqd;\\pql;TWO"), "ok");

  const { bytes, read } = await firmFile(stored);

  const handle = read.model.entities!.find(
    (e) => e.kind === "mtext" && e.value === stored,
  )!.handle!;

  const value = "\\pxi-3,l3,tr3;- ONE\\P- TWO";
  const edit = editOf(bytes, [{ kind: "change", handle, changes: { text: value } }]);
  const found = lintEdit(edit, read);

  assert.deepEqual(
    found.map((f) => `${f.severity} ${f.rule}`),
    ["warning edit-paragraph-code"],
  );
  assert.match(found[0]!.message, /\\pxi-3,l3,tr3;.*approximate/);

  const back = await readDXF(new TextDecoder().decode(editDXF(bytes, edit, read)), {
    geometry: true,
  });

  const after = back.model.entities!.find((e) => e.handle === handle);

  assert.equal(after?.kind === "mtext" && after.value, value);
});

test("the cases reviewers raised: case, a path, an empty name and a stack", async () => {
  const arial = await firmFile("{\\FArial.ttf;A}");
  assert.match(wholeIn(arial.read, "{\\FARIAL.TTF|b1;X}"), /not one of FONTS/);

  const path = await firmFile("{\\fC:/Firm/romans.shx|b1;A}");
  assert.equal(wholeIn(path.read, "{\\fC:/Firm/romans.shx|b1;X}"), "ok");

  const kept = lintEdit(
    editOf(path.bytes, [
      { kind: "change", handle: path.plain, changes: { text: "{\\fC:/Firm/romans.shx|b1;X}" } },
    ]),
    path.read,
  );

  assert.deepEqual(
    kept.map((f) => f.rule),
    ["edit-font"],
  );

  const empty = await firmFile("{\\f;A}");
  assert.match(wholeIn(empty.read, "{\\f;X}"), /no name is never one the file names/);

  const stacked = await firmFile("3\\S1/\\FX;");
  assert.match(wholeIn(stacked.read, "{\\FX;X}"), /not one of FONTS/);
});

test("a text style's font authorizes no font code, and the refusal says the style needs none", () => {
  const read = wrong<DrawingRead>({
    textStyles: [
      { name: "FIRM", font: "firmface", family: "Firm Face", glyphFile: false },
      { name: "PATH", font: "C:/Firm.v1/custom", glyphFile: false },
      { name: "SHX", font: "CUSTOM.shx", glyphFile: false },
    ],
    model: { entities: [{ kind: "mtext", value: "{\\FCUSTOM.shx;A}" }] },
    layouts: [],
    blocks: [],
  });

  // A code a text holds is kept as written, whatever the styles name.
  assert.equal(wholeIn(read, "{\\FCUSTOM.shx;X}"), "ok");

  for (const [value, style] of [
    ["{\\Ffirmface;X}", "FIRM"],
    ["{\\fFirm Face;X}", "FIRM"],
    ["{\\FC:/Firm.v1/custom;X}", "PATH"],
    ["{\\fCUSTOM.shx;X}", "SHX"],
  ] as const) {
    const problem = wholeIn(read, value);
    assert.match(problem, /not one of FONTS/, value);
    assert.match(
      problem,
      new RegExp(
        `The text style ${style} sets this font: a text in that style needs no font code\\.`,
      ),
      value,
    );
  }

  assert.doesNotMatch(wholeIn(read, "{\\FFIRMFACE;X}"), /text style/);
});

test("the scan of a file's text says where it stopped, and reads short texts past there", () => {
  const padding = " ".repeat(300);

  const read = wrong<DrawingRead>({
    textStyles: [],
    model: {
      entities: [
        { kind: "mtext", value: "A".repeat(MOST_READ - 100) },
        { kind: "mtext", value: `{\\fLATE;X}${padding}` },
        { kind: "mtext", value: "{\\fSHORT;X}" },
      ],
    },
    layouts: [],
    blocks: [],
  });

  assert.match(wholeIn(read, "{\\fLATE;Y}"), /stopped at its limit of 67108864 characters/);
  assert.equal(wholeIn(read, "{\\fSHORT;Y}"), "ok");
});

test("a stand-in font decides how a run is drawn, never whether it is taken", async () => {
  const { bytes, read, plain } = await firmFile("{\\Fcustom;A}{\\Fgdt;B}");
  // Drawn in simplex.shx, an SHX font whose diameter sign tsdraft estimates.
  assert.equal(wholeIn(read, "{\\Fcustom;%%c}"), "ok");

  // An SHX font tsdraft does not have is drawn in an SHX font: the one around it, else simplex.
  const fonts = (value: string) =>
    parseParagraph(value).pieces.map((p) =>
      p.kind === "characters" ? (p.format.font ?? (p.format.standIn ? "own SHX" : "own")) : "",
    );

  assert.deepEqual(fonts("A{\\Fgdt;n}"), ["own", "own SHX"]);
  assert.deepEqual(fonts("{\\fArial;A{\\Fgdt;n}}"), ["Arial", "simplex.shx"]);
  assert.deepEqual(fonts("{\\Fromans.shx;A{\\Fgdt;n}}"), ["romans.shx", "romans.shx"]);

  // The warning names each font that stands in for one.
  const [warning] = lintEdit(
    editOf(bytes, [
      {
        kind: "change",
        handle: plain,
        changes: { text: "{\\Fromans.shx;{\\Fgdt;A}}{\\Fsimplex.shx;{\\Fgdt;B}}" },
      },
    ]),
    read,
  );

  assert.match(
    String(warning?.message),
    /"gdt" \(\\F\) in romans\.shx, "gdt" \(\\F\) in simplex\.shx/,
  );
});

test("a control character in a stack draws nothing and takes no room", () => {
  const frame = (value: string) => measureParagraph({ value, height: 1, font: "Arial" }).frame;
  assert.deepEqual(frame("A \\S1\n/2; B"), frame("A \\S1/2; B"));
  assert.deepEqual(frame("A \\S1\\\n/2; B"), frame("A \\S1/2; B"));
});

test("a file's long font names are left out, in time in proportion to them", () => {
  const prefix = "F".repeat(19_990);

  const read = wrong<DrawingRead>({
    textStyles: [],
    model: {
      entities: Array.from({ length: 4000 }, (_, i) => ({
        kind: "mtext",
        value: `{\\f${prefix}${i};X}`,
      })),
    },
    layouts: [],
    blocks: [],
  });

  const started = performance.now();
  const fonts = fileFonts(read);
  assert.ok(performance.now() - started < timeLimit(4000), `${performance.now() - started} ms`);
  assert.equal(fonts.codes.size, 0);
  assert.match(wholeIn(read, `{\\f${prefix}1;X}`), /keeps names of 255 characters at most/);
});

test("a text made shorter in a file that does not read whole fails the check, and passes read with only", async () => {
  // 64 characters: the read pays 2 items for the paragraph's text, and 1 for its first 40.
  const words = "A NOTE THAT THE CHANGE MAKES SHORTER OR LONGER THAN IT WAS: 64 C";
  const d = createDrawing({ units: "ft" });
  d.paragraph(words, { at: [0, 0], height: 1, width: 40 });

  for (let i = 0; i < 20; i++) d.line([0, i + 2], [10, i + 2]);
  const bytes = new TextEncoder().encode(toDXF(d.build()));
  const [paragraph, line] = (await readDXF(bytes, { geometry: true })).model.entities!;

  // The paragraph and ten lines, with less to spare than a line costs: the shorter text lets the
  // copy's read keep one line more.
  const limits = { ...READ_LIMITS, geometryItems: costOf(paragraph!) + 10 * costOf(line!) + 2 };

  const editor: FileEditor = {
    ...dxfEditor,
    read: (b, only, blocks) =>
      readDXFWithin(
        b,
        { geometry: true, ...(only && { only }), ...(blocks && { blocks }) },
        limits,
      ),
  };

  // The paragraph's area alone, which reads whole.
  const around: ReadPart = {
    areas: [
      [
        [-1, -5],
        [41, 1.5],
      ],
    ],
  };

  for (const only of [undefined, around]) {
    const edit: Edit = {
      format: 0,
      file: "plan.dxf",
      sha256: sha256(bytes),
      name: "rev-1",
      ...(only && { only }),
      statements: [
        {
          kind: "change",
          handle: paragraph!.handle!,
          changes: { text: { replace: [words, words.slice(0, 40)] } },
        },
      ],
    };

    const read = await editor.read(bytes, only);
    const checks = await checkEditedCopy(editor, bytes, read, edit, editDXF(bytes, edit, read));
    const failed = checks.filter((c) => !c.passed).map((c) => [c.check, ...c.problems]);

    if (only !== undefined) assert.deepEqual(failed, []);
    else {
      assert.deepEqual(
        failed.map(([check]) => check),
        ["before-after"],
      );
      assert.match(
        failed[0]![1]!,
        /^the written file reads otherwise than the edit says: read\.model\.entities: .*\. The file holds more than one read keeps, .* changes which entities the read of the copy keeps\. .* name in the edit's only the areas .* only does not change that\.$/,
      );
    }
  }
});
