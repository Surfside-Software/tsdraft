// A copy statement: each entity of a drawing copied reads back as editedRead says, the handles a
// copy takes come from the seed in the fixed order and the additions' after them, and what a copy
// cannot make is refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import kitchen from "../examples/outdoor-kitchen.ts";
import sheet from "../examples/site-plan.ts";
import {
  checkEdit,
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDrawing,
  editDXF,
  editedRead,
  EditError,
  GEOMETRY_ITEMS,
  lintEdit,
  statementCall,
  toDXF,
  type Edit,
  type EditStatement,
  type ReadEntity,
  type Transform,
} from "../src/index.ts";
import { sha256 } from "../src/sha256.ts";
import { wrong } from "./values.ts";

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

const editOf = (bytes: Uint8Array, more: Partial<Edit> = {}): Edit => ({
  format: 0,
  file: "plan.dxf",
  sha256: sha256(bytes),
  name: "rev-1",
  statements: [],
  ...more,
});

const copy = (handles: string[], transform: Transform): EditStatement => ({
  kind: "copy",
  handles,
  transform,
});

const hex = (n: bigint): string => n.toString(16).toUpperCase();

/** The handle of the block a dimension's or an insert's record names. */
const blockOf = (e: ReadEntity): string | undefined =>
  "blockHandle" in e ? e.blockHandle : undefined;

/** Every entity at the top of each space, by handle, after the source's. */
const added = (before: readonly ReadEntity[], after: readonly ReadEntity[]): ReadEntity[] => {
  const had = new Set(before.map((e) => e.handle));

  return after.filter((e) => !had.has(e.handle));
};

test("the builder's copy makes a statement with its call, and checkEdit holds its transform", () => {
  const built = editDrawing({ file: "a.dxf", sha256: "a".repeat(64), name: "r" }, (e) => {
    e.copy(["1a", "02B"], { by: [2400, 0] });
  }).build(wrong({ sha256: "a".repeat(64) }));

  assert.deepEqual(built.statements, [
    { kind: "copy", handles: ["1A", "2B"], transform: { by: [2400, 0] } },
  ]);
  assert.match(statementCall(built, 0)!.file, /edit-copy\.test\.ts$/);
  assert.deepEqual(checkEdit(built), []);
  assert.deepEqual(checkEdit({ ...built, statements: [copy(["1"], { rotate: 90 })] }), [
    "statement 0: the transform turns or scales, and names no point to do it about: give it about",
  ]);
  assert.throws(
    () =>
      editDrawing({ file: "a.dxf", sha256: "a".repeat(64), name: "r" }, (e) => {
        e.copy(["1"], { scale: 0 });
      }).build(wrong({ sha256: "a".repeat(64) })),
    (e: Error) => e instanceof EditError && /copy: the transform's scale/.test(e.message),
  );
});

test("each entity of a drawing copied, moved, turned and scaled reads back as editedRead says", async () => {
  const transforms: Transform[] = [
    { by: [2400, 0] },
    { by: [1, -2], about: [3.25, -7.5], rotate: 37.5, scale: 1.25 },
  ];

  let made = 0;

  for (const drawing of [sheet, kitchen]) {
    const bytes = bytesOf(toDXF(drawing));
    const read = await dxfEditor.read(bytes);

    const handles = [read.model.entities!, ...read.layouts.map((l) => l.entities ?? [])].flatMap(
      (list) => list.flatMap((e) => (e.handle === undefined ? [] : [e.handle])),
    );

    for (const transform of transforms) {
      const all = editOf(bytes, { statements: [copy(handles, transform)] });

      const refused = new Set(
        lintEdit(all, read).flatMap((d) => (d.severity === "error" ? [d.handle] : [])),
      );

      const kept = handles.filter((h) => !refused.has(h));
      const edit = editOf(bytes, { statements: [copy(kept, transform)] });
      const written = editDXF(bytes, edit, read);

      const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, written)).filter(
        (c) => !c.passed,
      );

      assert.deepEqual(failed, [], JSON.stringify(transform));
      const back = await dxfEditor.read(written);
      assert.equal(
        added(read.model.entities!, back.model.entities!).length +
          back.layouts.reduce(
            (n, l, i) => n + added(read.layouts[i]!.entities ?? [], l.entities ?? []).length,
            0,
          ),
        kept.length,
      );
      made += kept.length;
    }
  }

  assert.ok(made > 200);
});

test("a copy takes the next handles from the seed: each copy, its attributes, its picture, then the additions", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("TAG", {}, () => {
    d.circle([0, 0], 1);
    d.attribute("NO", [0, 0], { value: "1", height: 0.25 });
  });
  d.line([0, 0], [10, 0]);
  d.insert("TAG", [5, 5], { attributes: { NO: "7" } });
  d.dimensionStyle({
    name: "D",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0,
    extensionBeyond: 0,
    textGap: 0,
    precision: 0,
  });
  d.linearDimension([0, 0], [10, 0], [0, 2], { style: "D" });
  const bytes = bytesOf(toDXF(d.build()));
  const read = await dxfEditor.read(bytes);
  const of = (kind: string) => read.model.entities!.find((e) => e.kind === kind)!;
  const seed = BigInt(`0x${read.header.handseed}`);

  const edit = editDrawing({ file: "a.dxf", sha256: read.sha256, name: "rev-1" }, (e) => {
    e.copy([of("dimension").handle!, of("insert").handle!], { by: [0, -20] });
    e.copy([of("line").handle!], { by: [0, 20] });
    e.model((m) => m.layer("NEW", () => m.line([0, 40], [10, 40], { id: "new-line" })));
  }).build(read);

  const after = editedRead(read, edit);
  const made = added(read.model.entities!, after.model.entities!);

  const picture = read.blocks.find((b) => b.handle === blockOf(of("dimension")))!;

  const insert = of("insert");

  // The dimension, its picture's record and entities, the insert and its attribute, the line,
  // and the addition after them.
  const dimension = made[0]!;
  assert.equal(dimension.handle, hex(seed));
  assert.equal(blockOf(dimension), hex(seed + 1n));
  const copiedPicture = after.blocks.find((b) => b.handle === hex(seed + 1n))!;
  assert.match(copiedPicture.name, /^\*D\d+$/);
  assert.notEqual(copiedPicture.name, picture.name);
  assert.deepEqual(
    copiedPicture.entities.map((e) => e.handle),
    picture.entities.map((_, i) => hex(seed + 2n + BigInt(i))),
  );
  const next = seed + 2n + BigInt(picture.entities.length);
  const insertCopy = made[1]!;
  assert.equal(insertCopy.handle, hex(next));
  assert.equal(insertCopy.kind === "insert" && insertCopy.attributes?.[0]?.handle, hex(next + 1n));
  assert.deepEqual(insertCopy.kind === "insert" && insertCopy.at, [
    insert.kind === "insert" ? insert.at[0] : 0,
    (insert.kind === "insert" ? insert.at[1] : 0) - 20,
  ]);
  assert.equal(made[2]!.handle, hex(next + 2n));
  assert.equal(made[2]!.kind, "line");
  assert.equal(made[3]!.mark?.id, "new-line");
  assert.equal(made[3]!.handle, hex(next + 3n));

  const written = editDXF(bytes, edit, read);

  const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, written)).filter(
    (c) => !c.passed,
  );

  assert.deepEqual(failed, []);
});

/** A DXF whose blocks, named as the builder allows, are renamed as anonymous `*U` blocks. */
const anonymousOf = (dxf: string, names: Record<string, string>): Uint8Array =>
  bytesOf(
    dxf
      .split("\n")
      .map((l) => names[l.trim()] ?? l)
      .join("\n"),
  );

test("two copies in one statement of inserts of one anonymous block each make it anew, with its attribute definitions and the blocks it inserts", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("INNER", {}, () => d.circle([0, 0], 1));
  d.block("OUTER", {}, () => {
    d.line([0, 0], [6, 4]);
    d.attribute("NO", [0, 0], { value: "1", height: 0.25 });
    d.insert("INNER", [2, 2]);
  });

  for (const x of [0, 20, 40]) d.insert("OUTER", [x, 0], { attributes: { NO: "7" } });
  const bytes = anonymousOf(toDXF(d.build()), { OUTER: "*U8", INNER: "*U9" });
  const read = await dxfEditor.read(bytes);
  const [a, b] = read.model.entities!.filter((e) => e.kind === "insert").map((e) => e.handle!);
  const edit = editOf(bytes, { statements: [copy([a!, b!], { by: [0, -20] })] });

  assert.deepEqual(lintEdit(edit, read), []);
  const after = editedRead(read, edit);
  const made = added(read.model.entities!, after.model.entities!);
  const outers = made.map((e) => after.blocks.find((x) => x.handle === blockOf(e))!);

  assert.equal(new Set(outers.map((x) => x.name)).size, 2);
  const seed = BigInt(`0x${read.header.handseed}`);

  const handles = after.blocks
    .filter((x) => !read.blocks.some((s) => s.name === x.name))
    .flatMap((x) => [x.handle!, ...x.entities.map((e) => e.handle!)])
    .concat(outers.flatMap((x) => x.attributeDefinitions.map((t) => t.handle!)));

  assert.equal(handles.length, 2 * (1 + 2 + 1 + 1 + 1));
  assert.equal(new Set(handles).size, handles.length);
  assert.ok(handles.every((h) => BigInt(`0x${h}`) >= seed));

  const written = editDXF(bytes, edit, read);

  const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, written)).filter(
    (c) => !c.passed,
  );

  assert.deepEqual(failed, []);
});

/** A DXF's records, each a list of its groups, and the text they make again. */
const recordsOf = (dxf: string): [number, string][][] => {
  const lines = dxf.trimEnd().split("\r\n");
  const out: [number, string][][] = [];

  for (let i = 0; i + 1 < lines.length; i += 2) {
    const group: [number, string] = [Number(lines[i]), lines[i + 1]!];

    if (group[0] === 0) out.push([]);
    out.at(-1)!.push(group);
  }

  return out;
};

const textOf = (records: [number, string][][]): string =>
  `${records.flat().flat().join("\r\n")}\r\n`;

const valueOf = (r: [number, string][], code: number): string | undefined =>
  r.find(([c]) => c === code)?.[1];

/**
 * The block record `name` given a sort table that swaps its two circles' sort handles: where the
 * first's handle is the higher, as the builder gives these ids, it draws them in the file's order,
 * and their copies, whose handles rise, in the reverse were the sort handles remapped. `pad` comes
 * before each handle the table holds.
 */
function swapped(dxf: string, name: string, pad = ""): Uint8Array {
  const records = recordsOf(dxf);
  const header = records.find((r) => valueOf(r, 2) === "HEADER")!;
  const at = header.findIndex(([c, v]) => c === 9 && v === "$HANDSEED") + 1;
  const seed = BigInt(`0x${header[at]![1]}`);
  const [dictionary, table] = [hex(seed), hex(seed + 1n)];
  header[at]![1] = hex(seed + 2n);
  const record = records.find((r) => valueOf(r, 0) === "BLOCK_RECORD" && valueOf(r, 2) === name)!;
  const own = valueOf(record, 5)!;

  const [a, b] = records
    .filter((r) => valueOf(r, 0) === "CIRCLE" && valueOf(r, 330) === own)
    .map((r) => valueOf(r, 5)!);

  record.splice(2, 0, [102, "{ACAD_XDICTIONARY"], [360, dictionary], [102, "}"]);
  const end = records.findLastIndex((r) => valueOf(r, 0) === "ENDSEC");
  records.splice(
    end,
    0,
    [
      [0, "DICTIONARY"],
      [5, dictionary],
      [330, own],
      [100, "AcDbDictionary"],
      [280, "1"],
      [281, "1"],
      [3, "ACAD_SORTENTS"],
      [360, table],
    ],
    [
      [0, "SORTENTSTABLE"],
      [5, table],
      [330, dictionary],
      [100, "AcDbSortentsTable"],
      [330, pad + own],
      [331, pad + a!],
      [5, pad + b!],
      [331, pad + b!],
      [5, pad + a!],
    ],
  );

  return bytesOf(textOf(records));
}

test("the copy of an anonymous block with a sort table draws its copies in the order the source draws its entities, whatever zeros lead the table's handles", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("ANON", {}, () => {
    d.circle([0, 0], 5, { id: "below" });
    d.circle([0, 0], 6, { id: "above" });
  });

  d.insert("ANON", [20, 0]);

  for (const pad of ["", "00"]) {
    const bytes = swapped(toDXF(d.build()).replaceAll("ANON", "*U8"), "*U8", pad);
    await copiesInOrder(bytes);
  }
});

async function copiesInOrder(bytes: Uint8Array): Promise<void> {
  const read = await dxfEditor.read(bytes);
  const source = read.blocks.find((b) => b.name === "*U8")!;

  const edit = editOf(bytes, {
    statements: [copy([read.model.entities![0]!.handle!], { by: [10, 0] })],
  });

  const block = editedRead(read, edit).blocks.find((b) => b.name === "*U9")!;

  const drawn = (b: typeof source): number[] =>
    b.drawOrder!.map((h) => b.entities.findIndex((e) => e.handle === h));

  assert.deepEqual(drawn(block), drawn(source));
  const written = editDXF(bytes, edit, read);

  const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, written)).filter(
    (c) => !c.passed,
  );

  assert.deepEqual(failed, []);
  const again = (await dxfEditor.read(written)).blocks.find((b) => b.name === "*U9")!;

  assert.deepEqual(drawn(again), drawn(source));
}

test("a copy whose sort table would take the file's sort entries past what a read keeps is refused", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("ANON", {}, () => {
    d.circle([0, 0], 5);
    d.circle([0, 0], 6);
  });

  d.insert("ANON", [20, 0]);
  const text = new TextDecoder().decode(swapped(toDXF(d.build()).replaceAll("ANON", "*U8"), "*U8"));
  const end = text.lastIndexOf("\r\n", text.lastIndexOf("\r\nENDSEC") - 1) + 2;

  // A table of the entries the read keeps but the source's two and one more.
  const table = `0\r\nSORTENTSTABLE\r\n5\r\nFFFFF\r\n100\r\nAcDbSortentsTable\r\n330\r\nFFFFE\r\n${"331\r\n1\r\n5\r\n1\r\n".repeat(GEOMETRY_ITEMS - 3)}`;
  const bytes = bytesOf(text.slice(0, end) + table + text.slice(end));
  const read = await dxfEditor.read(bytes);

  const edit = editOf(bytes, {
    statements: [copy([read.model.entities![0]!.handle!], { by: [10, 0] })],
  });

  assert.throws(() => editDXF(bytes, edit, read), /sort tables of 400001 entries/);
});

test("a state's tag is found in any letter case and its block's record by any form of its handle", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("STATE", {}, () => d.circle([0, 0], 1));
  d.insert("STATE", [0, 0]);
  const records = recordsOf(toDXF(d.build()).replaceAll("STATE", "*U2"));
  const record = records.find((r) => valueOf(r, 0) === "BLOCK_RECORD" && valueOf(r, 2) === "*U2")!;
  const block = records.find((r) => valueOf(r, 0) === "BLOCK" && valueOf(r, 2) === "*U2")!;
  const own = valueOf(record, 5)!;

  const variant = (tag: string, owner: string, dynamic: string): Uint8Array => {
    const held = records.map((r): [number, string][] =>
      r === record
        ? [...r, [1001, tag], [1070, "1"], [1005, dynamic]]
        : r === block
          ? r.map(([c, v]): [number, string] => [c, c === 330 ? owner : v])
          : r,
    );

    return bytesOf(textOf(held));
  };

  for (const [tag, owner] of [
    ["AcDbBlockRepBTag", own],
    ["ACDBBLOCKREPBTAG", own],
    ["AcDbBlockRepBTag", `00${own.toLowerCase()}`],
  ] as const) {
    const bytes = variant(tag, owner, "001f");
    const read = await dxfEditor.read(bytes);

    assert.equal(read.blocks.find((b) => b.name === "*U2")!.stateOf, "1F", `${tag} ${owner}`);

    const edit = editOf(bytes, {
      statements: [copy([read.model.entities![0]!.handle!], { by: [0, -20] })],
    });

    assert.deepEqual(
      lintEdit(edit, read).map((x) => x.rule),
      ["edit-copy"],
    );
  }

  const none = await dxfEditor.read(variant("AcDbBlockRepBTag", own, "0"));

  assert.equal(none.blocks.find((b) => b.name === "*U2")!.stateOf, undefined);
});

test("the copies of one edit make no more than 10,000 anonymous blocks anew, and editedRead leaves out those past it", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("CHAIN", {}, () => d.circle([0, 0], 1));
  d.insert("CHAIN", [0, 0]);
  const bytes = anonymousOf(toDXF(d.build()), { CHAIN: "*U2" });
  const read = await dxfEditor.read(bytes);
  const insert = read.model.entities!.find((e) => e.kind === "insert")!;
  const block = read.blocks.find((b) => b.name === "*U2")!;

  // A chain of 300 anonymous blocks, each inserting the next, with an insert of each in model
  // space: the copy of the insert of the block i from the end makes i blocks anew.
  const length = 300;

  const blocks = Array.from({ length }, (_, i) => ({
    ...block,
    handle: hex(0x10000n + BigInt(i)),
    name: `*U${i + 2}`,
    entities:
      i + 1 < length ? [{ ...insert, block: `*U${i + 3}`, handle: hex(0x20000n + BigInt(i)) }] : [],
  }));

  const inserts = blocks.map((b, i) => ({
    ...insert,
    block: b.name,
    handle: hex(0x30000n + BigInt(i)),
  }));

  const chain = { ...read, blocks, model: { ...read.model, entities: inserts } };

  const edit = editOf(bytes, {
    statements: [
      copy(
        inserts.map((e) => e.handle),
        { by: [0, -5] },
      ),
    ],
  });

  const refused = lintEdit(edit, chain);

  // Each copy in turn is made where its blocks still fit, and a refused one makes none.
  let [kept, made] = [0, 0];

  for (let i = 0; i < length; i++)
    if (made + length - i <= 10_000) [kept, made] = [kept + 1, made + length - i];

  assert.ok(refused.every((x) => x.rule === "edit-copy"));
  assert.equal(refused.length, length - kept);
  const after = editedRead(chain, edit);

  assert.equal(after.model.entities!.length, length + kept);
  assert.equal(after.blocks.length - length, made);
});

test("the cap on an edit's anonymous blocks counts only the copies made, not a handle named twice or a dynamic state refused", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("CHAIN", {}, () => d.circle([0, 0], 1));
  d.insert("CHAIN", [0, 0]);
  const bytes = anonymousOf(toDXF(d.build()), { CHAIN: "*U2" });
  const read = await dxfEditor.read(bytes);
  const insert = read.model.entities!.find((e) => e.kind === "insert")!;
  const block = read.blocks.find((b) => b.name === "*U2")!;

  // A chain of 1,000 anonymous blocks, a dynamic block's state that inserts its first, and 11
  // inserts of the chain, the copies of 10 of which make 10,000 blocks anew.
  const length = 1000;

  const blocks = Array.from({ length }, (_, i) => ({
    ...block,
    handle: hex(0x10000n + BigInt(i)),
    name: `*U${i + 2}`,
    entities:
      i + 1 < length ? [{ ...insert, block: `*U${i + 3}`, handle: hex(0x20000n + BigInt(i)) }] : [],
  }));

  const state = {
    ...block,
    handle: "FFFF",
    name: "*U9999",
    stateOf: "1F",
    entities: [{ ...insert, block: "*U2", handle: "FFFE" }],
  };

  const inserts = Array.from({ length: 11 }, (_, i) => ({
    ...insert,
    block: "*U2",
    handle: hex(0x30000n + BigInt(i)),
  }));

  const dynamic = { ...insert, block: "*U9999", handle: "FFFD" };

  const chain = {
    ...read,
    blocks: [...blocks, state],
    model: { ...read.model, entities: [dynamic, ...inserts] },
  };

  const names = inserts.map((e) => e.handle);

  // Neither the insert named twice nor the state counts, so ten copies fit under the cap, and the
  // eleventh past them does not.
  for (const [first, refused] of [
    [names[0]!, [[names[0]!, "edit-twice"]]],
    [
      dynamic.handle,
      [
        [dynamic.handle, "edit-copy"],
        [names[10]!, "edit-copy"],
      ],
    ],
  ] as const) {
    const edit = editOf(bytes, { statements: [copy([first, ...names], { by: [0, -5] })] });

    assert.deepEqual(
      lintEdit(edit, chain).map((x) => [x.handle, x.rule]),
      refused,
    );
    assert.equal(editedRead(chain, edit).model.entities!.length, 12 + 10);
  }
});

test("the copy of an insert of a dynamic block's state, and of one whose blocks nest past the limit, is refused, and editedRead leaves it out", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("STATE", {}, () => d.circle([0, 0], 1));
  d.insert("STATE", [0, 0]);
  const bytes = anonymousOf(toDXF(d.build()), { STATE: "*U2" });
  const read = await dxfEditor.read(bytes);
  const insert = read.model.entities!.find((e) => e.kind === "insert")!;
  const edit = editOf(bytes, { statements: [copy([insert.handle!], { by: [0, -20] })] });

  assert.deepEqual(lintEdit(edit, read), []);
  const block = read.blocks.find((b) => b.name === "*U2")!;
  const state = { ...read, blocks: [{ ...block, stateOf: "1F" }] };

  assert.deepEqual(
    lintEdit(edit, state).map((x) => `${x.rule} ${x.message}`),
    [
      `edit-copy ${insert.handle} shows "*U2", a state of the dynamic block 1F, which this version of tsdraft does not copy: its copy would keep the dynamic block's data`,
    ],
  );

  // 12,000 anonymous blocks, each inserting the next by its name in lower case, which the file
  // compares as the same name.
  const nested = {
    ...read,
    blocks: Array.from({ length: 12_000 }, (_, i) => ({
      ...block,
      handle: hex(0x10000n + BigInt(i)),
      name: `*U${i + 2}`,
      entities: [{ ...insert, block: `*u${i + 3}`, handle: hex(0x20000n + BigInt(i)) }],
    })),
  };

  assert.deepEqual(
    lintEdit(edit, nested).map((x) => x.rule),
    ["edit-copy"],
  );

  for (const r of [state, nested])
    assert.equal(editedRead(r, edit).model.entities!.length, read.model.entities!.length);
});

test("lintEdit refuses a copy of what no copy is made of, a handle twice, and what a move refuses", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("ONCE", {}, () => d.circle([0, 0], 1));
  d.insert("ONCE", [5, 5]);
  d.line([0, 0], [1, 0]);
  d.dimensionStyle({
    name: "D",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0,
    extensionBeyond: 0,
    textGap: 0,
    precision: 0,
  });
  d.linearDimension([0, 0], [10, 0], [0, 2], { style: "D" });
  const bytes = bytesOf(toDXF(d.build()));
  const read = await dxfEditor.read(bytes);
  const of = (kind: string) => read.model.entities!.find((e) => e.kind === kind)!.handle!;
  const blockEntity = read.blocks.find((b) => b.name === "ONCE")!.entities[0]!.handle!;
  const picture = read.blocks.find((b) => b.name.startsWith("*D"))!.entities[0]!.handle!;

  const rules = (...statements: EditStatement[]) =>
    lintEdit(editOf(bytes, { statements }), read).map((x) => `${x.severity} ${x.rule}`);

  const by: Transform = { by: [1, 0] };
  assert.deepEqual(rules(copy([of("line")], by)), []);
  assert.deepEqual(rules(copy([of("line"), of("line")], by)), ["error edit-twice"]);
  assert.deepEqual(rules(copy([of("line")], by), { kind: "erase", handles: [of("line")] }), [
    "error edit-twice",
  ]);
  assert.deepEqual(rules(copy([blockEntity], by)), ["error edit-copy"]);
  assert.deepEqual(rules(copy([picture], by)), ["error edit-part"]);
  assert.deepEqual(rules(copy([of("dimension")], { about: [0, 0], scale: 2 })), [
    "error edit-transform",
  ]);
  assert.deepEqual(rules(copy(["FFFFF"], by)), ["error edit-missing"]);
  // A copy's handles are counted from the seed, which a file must state.
  const { handseed: _, ...header } = read.header;
  const seedless = { ...read, header };
  assert.deepEqual(
    lintEdit(editOf(bytes, { statements: [copy([of("line")], by)] }), seedless).map((x) => x.rule),
    ["edit-copy"],
  );
  assert.equal(
    editedRead(seedless, editOf(bytes, { statements: [copy([of("line")], by)] })),
    seedless,
  );
});

test("lintEdit refuses a copy of an insert whose attribute shows a field, of a dimension whose picture another names, and of an addition the edit replaces", async () => {
  const d = createDrawing({ units: "ft" });
  d.block("TAG", {}, () => d.attribute("NO", [0, 0], { value: "1", height: 0.25 }));
  d.insert("TAG", [5, 5], { attributes: { NO: "7" } });
  d.dimensionStyle({
    name: "D",
    textHeight: 0.1,
    arrowSize: 0.1,
    extensionOffset: 0,
    extensionBeyond: 0,
    textGap: 0,
    precision: 0,
  });
  d.linearDimension([0, 0], [10, 0], [0, 2], { style: "D" });
  d.linearDimension([0, 5], [10, 5], [0, 7], { style: "D" });
  const bytes = bytesOf(toDXF(d.build()));
  const read = await dxfEditor.read(bytes);
  const entities = read.model.entities!;
  const insert = entities.find((e) => e.kind === "insert")!;
  const [first, second] = entities.filter((e) => e.kind === "dimension");
  const attribute = insert.kind === "insert" ? insert.attributes![0]!.handle! : "";
  const by: Transform = { by: [1, 0] };

  const rules = (r: typeof read, h: string) =>
    lintEdit(editOf(bytes, { statements: [copy([h], by)] }), r).map(
      (x) => `${x.severity} ${x.rule}`,
    );

  assert.deepEqual(rules(read, insert.handle!), []);

  const field = {
    code: "\\AcVar Date",
    text: { handle: attribute, at: [0, 0] as const, height: 1, width: 1, layer: "0" },
  };

  assert.deepEqual(rules({ ...read, fields: [field] }, insert.handle!), ["error edit-copy"]);

  // The second dimension named the first's picture.
  const shared = {
    ...read,
    model: {
      ...read.model,
      entities: entities.map((e) =>
        e === second && "blockHandle" in first! ? { ...e, blockHandle: first.blockHandle } : e,
      ),
    },
  };

  assert.deepEqual(rules(shared, first!.handle!), ["error edit-part"]);

  // An edit of the same name again: its earlier addition goes, so no copy is made of it.
  const add = (copied: string[]) =>
    editDrawing({ file: "a.dxf", sha256: "", name: "rev-1" }, (e) => {
      if (copied.length > 0) e.copy(copied, by);
      e.model((m) => m.line([0, 40], [10, 40], { id: "new-line" }));
    });

  const once = editDXF(bytes, { ...add([]).build(read), sha256: sha256(bytes) }, read);
  const again = await dxfEditor.read(once);
  const line = again.model.entities!.find((e) => e.mark?.id === "new-line")!.handle!;
  const edit = { ...add([line]).build(again), sha256: sha256(once) };

  assert.deepEqual(
    lintEdit(edit, again)
      .filter((x) => x.severity === "error")
      .map((x) => x.rule),
    ["edit-twice"],
  );

  // editedRead makes no copy of it either.
  const without = { ...add([]).build(again), sha256: sha256(once) };

  assert.equal(
    editedRead(again, edit).model.entities!.length,
    editedRead(again, without).model.entities!.length,
  );
});

test("a copy that would take a handle past sixteen digits is refused", async () => {
  const d = createDrawing({ units: "ft" });
  d.line([0, 0], [10, 0]);

  const text = toDXF(d.build()).replace(
    /(\$HANDSEED\r?\n\s*5\r?\n)\s*[0-9A-Fa-f]+/,
    "$1FFFFFFFFFFFFFFFF",
  );

  const bytes = bytesOf(text);
  const read = await dxfEditor.read(bytes);
  const line = read.model.entities!.find((e) => e.kind === "line")!.handle!;

  assert.throws(
    () => editDXF(bytes, editOf(bytes, { statements: [copy([line], { by: [0, 5] })] }), read),
    /past FFFFFFFFFFFFFFFF/,
  );
});

test("a copy of an image and of a viewport is refused, and the writer refuses what lintEdit does", async () => {
  const bytes = bytesOf(toDXF(sheet));
  const read = await dxfEditor.read(bytes);
  const image = read.model.entities!.find((e) => e.kind === "image");
  const viewport = read.layouts[0]!.viewports[0]!.handle!;

  const handles = [...(image?.handle === undefined ? [] : [image.handle]), viewport];

  for (const h of handles) {
    const edit = editOf(bytes, { statements: [copy([h], { by: [1, 0] })] });
    assert.deepEqual(
      lintEdit(edit, read).map((x) => x.rule),
      ["edit-copy"],
    );
    assert.throws(() => editDXF(bytes, edit, read), EditError);
  }
});
