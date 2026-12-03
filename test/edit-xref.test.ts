// A new path for an xref: written as given in the xref's BLOCK, every other record kept byte for
// byte, read back as editedRead says, and refused where the read can tell it is wrong.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkEdit,
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDrawing,
  editDXF,
  editedRead,
  EditError,
  lintEdit,
  toDXF,
  type DrawingRead,
  type Edit,
  type EditStatement,
} from "../src/index.ts";
import { canonicalHandle } from "../src/read/model.ts";
import { sha256 } from "../src/sha256.ts";

/** A host that attaches BASE, overlays SURVEY and inserts a block TREE. */
async function host() {
  const d = createDrawing({ units: "ft" });
  d.xref("BASE", "base.dwg", { attach: true });
  d.xref("SURVEY", "survey.dwg");
  d.block("TREE", { base: [0, 0] }, () => d.circle([0, 0], 1));
  d.layer("X-BASE", { color: 8 }, () => d.insert("BASE", [0, 0]));
  d.insert("TREE", [5, 5]);
  d.insert("SURVEY", [1, 1]);
  const bytes = new TextEncoder().encode(toDXF(d.build()));

  return { bytes, read: await dxfEditor.read(bytes) };
}

const editOf = (bytes: Uint8Array, statements: EditStatement[]): Edit => ({
  format: 0,
  file: "sheet.dxf",
  sha256: sha256(bytes),
  name: "repath",
  statements,
});

const xref = (name: string, path: string): EditStatement => ({
  kind: "xref",
  name,
  changes: { path },
});

test("a new path is written as given, every other record kept, and reads back as editedRead says", async () => {
  const { bytes, read } = await host();
  const path = String.raw`..\1_Model\A-101 PLAN.dwg`;
  const edit = editOf(bytes, [xref("base", path), xref("SURVEY", "D:/Jobs/survey.dwg")]);
  assert.deepEqual(lintEdit(edit, read), []);
  const copy = editDXF(bytes, edit, read);
  const after = await dxfEditor.read(copy);

  assert.deepEqual(
    after.xrefs.map((x) => [x.name, x.path, x.overlay]),
    [
      ["BASE", path, false],
      ["SURVEY", "D:/Jobs/survey.dwg", true],
    ],
  );
  assert.deepEqual(after.xrefs, editedRead(read, edit).xrefs);

  // Only the two BLOCKs that hold a path differ.
  const was = dxfEditor.records(bytes);
  const now = dxfEditor.records(copy);
  const links = dxfEditor.links(bytes);
  const differ = [...was].filter(([k, b]) => Buffer.compare(b, now.get(k)!) !== 0);
  assert.deepEqual(
    differ.map(([k]) => links.get(k)?.kind),
    ["BLOCK", "BLOCK"],
  );
  assert.equal(now.size, was.size);

  for (const c of await checkEditedCopy(dxfEditor, bytes, read, edit, copy))
    assert.ok(c.passed, `${c.check}: ${c.problems.join("; ")}`);
});

test("an edit file states it, and checkEdit takes it", async () => {
  const { bytes, read } = await host();

  const file = editDrawing({ file: "sheet.dxf", sha256: sha256(bytes), name: "repath" }, (e) =>
    e.xref("BASE", { path: "model/base.dwg" }),
  );

  const edit = file.build(read);
  assert.deepEqual(edit.statements, [xref("BASE", "model/base.dwg")]);

  assert.deepEqual(checkEdit(JSON.parse(JSON.stringify(edit))), []);
  assert.ok(checkEdit({ ...edit, statements: [{ kind: "xref", name: "BASE" }] }).length > 0);

  assert.throws(
    () =>
      editDrawing({ file: "sheet.dxf", sha256: sha256(bytes), name: "r" }, (e) =>
        // @ts-expect-error -- an xref's changes are its path alone
        e.xref("BASE", { path: "a.dwg", overlay: false }),
      ).build(read),
    EditError,
  );
});

test("lintEdit refuses what the read can tell is wrong, and the writer refuses it too", async () => {
  const { bytes, read } = await host();

  const refused = (statements: EditStatement[], why: RegExp, given: DrawingRead = read) => {
    const edit = editOf(bytes, statements);
    const found = lintEdit(edit, given).filter((d) => d.severity === "error");
    assert.ok(
      found.some((d) => (d.rule === "edit-xref" || d.rule === "edit-twice") && why.test(d.message)),
      JSON.stringify(found),
    );
    assert.throws(() => editDXF(bytes, edit, given), EditError);
    assert.equal(editedRead(given, edit), given);
  };

  refused([xref("NONE", "a.dwg")], /holds no xref "NONE"/);
  refused([xref("TREE", "a.dwg")], /is a block of the file, not an xref/);
  refused([xref("BASE", "")], /empty/);
  refused([xref("BASE", "base.dxf")], /cannot end in \.dxf/);
  refused([xref("BASE", "base")], /does not end in \.dwg/);
  refused([xref("BASE", "base.txt")], /does not end in \.dwg/);
  refused([xref("BASE", "ba*e.dwg")], /\* \? < >/);
  refused([xref("BASE", " base.dwg")], /starts or ends with a space.*loads such a path/);
  refused([xref("BASE", 'sub"base.dwg')], /\* \? < > \| : or "/);
  refused([xref("BASE", "C:\\Jobs:old\\base.dwg")], /\* \? < > \| : or "/);
  refused([xref("BASE", "sub\tbase.dwg")], /control characters/);
  refused([xref("BASE", "sub\u0000base.dwg")], /control characters/);
  refused([xref("BASE", "sub\ud800base.dwg")], /half of a surrogate pair/);
  refused([xref("BASE", "sub\udc00base.dwg")], /half of a surrogate pair/);
  refused([xref("BASE", "sub\u{1F600}base.dwg")], /above U\+FFFF/);
  refused([xref("BASE", "sub\\M+10041\\base.dwg")], /backslash before M\+/);
  refused([xref("BASE", "a.dwg"), xref("base", "b.dwg")], /both reach/);

  const twice = { ...read, xrefs: [...read.xrefs, { ...read.xrefs[0]!, handle: "ABC" }] };
  refused([xref("BASE", "a.dwg")], /holds 2 xrefs named "BASE"/, twice);

  const nested = {
    ...read,
    xrefs: [...read.xrefs, { handle: "ABD", name: "BASE|SITE", path: "site.dwg", overlay: false }],
  };

  refused([xref("BASE|SITE", "a.dwg")], /nested in "BASE".*edit that file/, nested);

  // A drive's colon and an absolute path are a firm's own, and taken, as is a network path.
  for (const path of ["C:\\Jobs\\b.DWG", "C:b.dwg", "/mnt/jobs/b.dwg", "\\\\server\\jobs\\b.dwg"])
    assert.deepEqual(lintEdit(editOf(bytes, [xref("BASE", path)]), read), [], path);
});

/** The key of the BLOCK the block record `handle` owns, and the record's own key. */
function keysOf(bytes: Uint8Array, handle: string) {
  const links = [...dxfEditor.links(bytes)];

  const own = (h: string | undefined) =>
    h !== undefined && canonicalHandle(h) === canonicalHandle(handle);

  return {
    block: links.find(([, l]) => l.kind === "BLOCK" && own(l.owner))![0],
    record: links.find(([k, l]) => l.kind === "BLOCK_RECORD" && own(k))![0],
  };
}

/** The DXF with the record `key` as `change` gives its groups, each `[code, value]` line pair. */
function withRecord(
  bytes: Uint8Array,
  key: string,
  change: (pairs: [string, string][]) => [string, string][],
): Uint8Array {
  const record = dxfEditor.records(bytes).get(key)!;
  const start = record.byteOffset - bytes.byteOffset;
  const lines = new TextDecoder().decode(record).split("\n");
  const end = lines.pop()!;
  const pairs: [string, string][] = [];

  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i]!, lines[i + 1]!]);
  const text = [...change(pairs).flat(), end].join("\n");

  return Buffer.concat([
    bytes.subarray(0, start),
    new TextEncoder().encode(text),
    bytes.subarray(start + record.length),
  ]);
}

/** The pairs with the first group `code`'s value replaced. */
const setGroup = (code: string, value: string) => (pairs: [string, string][]) => {
  const at = pairs.findIndex(([c]) => c.trim() === code);

  return pairs.map((p, i): [string, string] => (i === at ? [p[0], value] : p));
};

test("an xref whose block record another holds is refused, and no editor changes either", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const [base, survey] = sourceRead.xrefs;

  // SURVEY's BLOCK, owned by BASE's block record: two BLOCKs under one owner.
  const bytes = withRecord(
    source,
    keysOf(source, survey!.handle!).block,
    setGroup("330", base!.handle!),
  );

  const read = await dxfEditor.read(bytes);
  assert.deepEqual(
    read.xrefs.map((x) => canonicalHandle(x.handle!)),
    [base!.handle!, base!.handle!].map(canonicalHandle),
  );

  for (const name of ["BASE", "SURVEY"]) {
    const edit = editOf(bytes, [xref(name, "moved.dwg")]);
    const found = lintEdit(edit, read).filter((d) => d.severity === "error");
    assert.ok(
      found.some((d) => /cannot tell its records apart/.test(d.message)),
      JSON.stringify(found),
    );
    assert.throws(() => editDXF(bytes, edit, read), EditError);
    assert.equal(editedRead(read, edit), read);
  }
});

test("an xref whose BLOCK holds no path is refused with the reason", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const key = keysOf(source, sourceRead.xrefs[0]!.handle!).block;
  const bytes = withRecord(source, key, (pairs) => pairs.filter(([c]) => c.trim() !== "1"));
  const read = await dxfEditor.read(bytes);
  assert.equal(read.xrefs[0]!.path, "");
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  const found = lintEdit(edit, read).filter((d) => d.severity === "error");
  assert.ok(
    found.some((d) => /holds no path for the xref "BASE"/.test(d.message)),
    JSON.stringify(found),
  );
  assert.throws(() => editDXF(bytes, edit, read), /holds no path/);
  assert.equal(editedRead(read, edit), read);
});

test("before and after lets a new path change group 1 of the xref's BLOCK and nothing else", async () => {
  const { bytes, read } = await host();
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  const copy = editDXF(bytes, edit, read);
  const base = keysOf(bytes, read.xrefs[0]!.handle!);
  const survey = keysOf(bytes, read.xrefs[1]!.handle!);

  // Its BLOCK's base point, which moves every insert of it.
  await failsAt(bytes, read, edit, withRecord(copy, base.block, setGroup("10", "5.0")));
  // Its block record's units.
  await failsAt(bytes, read, edit, withRecord(copy, base.record, setGroup("70", "     4")));
  // Another xref's path.
  await failsAt(bytes, read, edit, withRecord(copy, survey.block, setGroup("1", "other.dwg")));
});

test("before and after compares a copy of new paths with the source whole, past the records and after EOF", async () => {
  const { bytes: plain } = await host();

  const cls =
    "0\r\nCLASS\r\n1\r\nACDBPLACEHOLDER\r\n2\r\nAcDbPlaceHolder\r\n3\r\nObjectDBX Classes\r\n90\r\n0\r\n91\r\n0\r\n280\r\n0\r\n281\r\n0\r\n";

  const bytes = new TextEncoder().encode(
    `${new TextDecoder().decode(plain).replace("2\r\nCLASSES\r\n", `$&${cls}`)}kept\r\n`,
  );

  const read = await dxfEditor.read(bytes);
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  const copy = editDXF(bytes, edit, read);
  await passes(bytes, read, edit, copy);

  // A CLASS written twice, which a map of records keyed by class name holds once.
  const records = dxfEditor.records(copy);
  const key = [...records.keys()].find((k) => k.startsWith("CLASS:"))!;
  const record = records.get(key)!;
  const at = record.byteOffset - copy.byteOffset + record.length;
  await failsAt(
    bytes,
    read,
    edit,
    Buffer.concat([copy.subarray(0, at), record, copy.subarray(at)]),
  );

  // One byte after EOF.
  const after = Uint8Array.from(copy);
  after[after.length - 3] = "K".charCodeAt(0);
  await failsAt(bytes, read, edit, after);
});

/** Every check of the copy passes. */
async function passes(bytes: Uint8Array, read: DrawingRead, edit: Edit, copy: Uint8Array) {
  for (const c of await checkEditedCopy(dxfEditor, bytes, read, edit, copy))
    assert.ok(c.passed, `${c.check}: ${c.problems.join("; ")}`);
}

/** `before-after` fails on the copy, which is not the source with the new paths alone. */
async function failsAt(bytes: Uint8Array, read: DrawingRead, edit: Edit, copy: Uint8Array) {
  const check = (await checkEditedCopy(dxfEditor, bytes, read, edit, copy)).find(
    (c) => c.check === "before-after",
  )!;

  assert.equal(check.passed, false);
  assert.ok(
    check.problems.some((p) => p.includes("not the source with only its xrefs' paths replaced")),
    check.problems.join("; "),
  );
}

test("before and after allows the path of the one BLOCK the writer changes, and not another's under the same owner", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const [base, survey] = sourceRead.xrefs;
  const surveyBlock = keysOf(source, survey!.handle!).block;
  const bytes = withRecord(source, surveyBlock, setGroup("330", base!.handle!));
  const read = await dxfEditor.read(bytes);
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  await failsAt(bytes, read, edit, withRecord(bytes, surveyBlock, setGroup("1", "moved.dwg")));
});

test("a BLOCK that states two paths is refused, and allows no difference", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const key = keysOf(source, sourceRead.xrefs[0]!.handle!).block;

  const bytes = withRecord(source, key, (pairs) =>
    pairs.flatMap((p): [string, string][] =>
      p[0].trim() === "1" ? [p, [p[0], "other.dwg"]] : [p],
    ),
  );

  const read = await dxfEditor.read(bytes);
  assert.equal(read.xrefs[0]!.paths, 2);
  // The path the file already holds: no change, and no difference allowed.
  const edit = editOf(bytes, [xref("BASE", "base.dwg")]);
  const found = lintEdit(edit, read).filter((d) => d.severity === "error");
  assert.ok(
    found.some((d) => d.rule === "edit-xref" && /states 2 paths/.test(d.message)),
    JSON.stringify(found),
  );
  assert.throws(() => editDXF(bytes, edit, read), /states 2 paths/);

  const second = withRecord(bytes, key, (pairs) => {
    const at = pairs.findLastIndex(([c]) => c.trim() === "1");

    return pairs.map((p, i): [string, string] => (i === at ? [p[0], "base.dwg"] : p));
  });

  await failsAt(bytes, read, edit, second);
});

test("a copy that ends the path's line with LF where the file ends it with CRLF fails", async () => {
  const { bytes, read } = await host();
  assert.ok(new TextDecoder().decode(bytes).includes("base.dwg\r\n"));
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  const copy = editDXF(bytes, edit, read);
  await passes(bytes, read, edit, copy);

  const dropped = new TextEncoder().encode(
    new TextDecoder().decode(copy).replace("moved.dwg\r\n", "moved.dwg\n"),
  );

  await failsAt(bytes, read, edit, dropped);
});

test("a path group whose code is written 01 is the path, and its copy passes", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const key = keysOf(source, sourceRead.xrefs[0]!.handle!).block;

  const bytes = withRecord(source, key, (pairs) =>
    pairs.map((p): [string, string] => (p[0].trim() === "1" ? ["01", p[1]] : p)),
  );

  const read = await dxfEditor.read(bytes);
  assert.equal(read.xrefs[0]!.path, "base.dwg");
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  const copy = editDXF(bytes, edit, read);
  assert.equal((await dxfEditor.read(copy)).xrefs[0]!.path, "moved.dwg");
  await passes(bytes, read, edit, copy);
});

test("an xref whose name starts with U+FEFF is found by the writer as the reader names it", async () => {
  const { bytes: source } = await host();

  const bytes = new TextEncoder().encode(
    new TextDecoder().decode(source).replace(/(\n *[23]\r\n)BASE\r\n/g, "$1\uFEFFBASE\r\n"),
  );

  const read = await dxfEditor.read(bytes);
  assert.equal(read.xrefs[0]!.name, "\uFEFFBASE");
  const edit = editOf(bytes, [xref("\uFEFFBASE", "moved.dwg")]);
  assert.deepEqual(lintEdit(edit, read), []);
  const copy = editDXF(bytes, edit, read);
  assert.equal((await dxfEditor.read(copy)).xrefs[0]!.path, "moved.dwg");
  await passes(bytes, read, edit, copy);
});

test("an edit that gives an xref a new path holds nothing else, in lintEdit and the writer", async () => {
  const { bytes, read } = await host();
  const tree = read.model.entities!.find((e) => e.kind === "insert" && e.block === "TREE")!.handle!;

  const refusedWith = (edit: Edit, why: RegExp) => {
    const found = lintEdit(edit, read).filter((d) => d.rule === "edit-xref");
    assert.ok(found.length > 0 && found.every((d) => why.test(d.message)), JSON.stringify(found));
    assert.throws(() => editDXF(bytes, edit, read), why);
  };

  const alone = /holds nothing else: put the new paths in an edit of their own/;

  for (const other of [
    { kind: "erase", handles: [tree] },
    { kind: "move", handles: [tree], transform: { by: [1, 0] } },
    { kind: "copy", handles: [tree], transform: { by: [1, 0] } },
    { kind: "layer", name: "X-BASE", changes: { color: 3 } },
  ] satisfies EditStatement[])
    refusedWith(editOf(bytes, [xref("BASE", "moved.dwg"), other]), alone);

  const sha = sha256(bytes);

  refusedWith(
    editDrawing({ file: "sheet.dxf", sha256: sha, name: "repath" }, (e) => {
      e.xref("BASE", { path: "moved.dwg" });
      e.model((d) => d.layer("A-NOTE", () => d.line([0, 0], [5, 5])));
    }).build(read),
    alone,
  );

  // An earlier edit's additions, which a later edit of its name would replace.
  const added = editDXF(
    bytes,
    editDrawing({ file: "sheet.dxf", sha256: sha, name: "repath" }, (e) =>
      e.model((d) => d.layer("A-NOTE", () => d.line([0, 0], [5, 5]))),
    ).build(read),
    read,
  );

  const addedRead = await dxfEditor.read(added);
  const later = { ...editOf(added, [xref("BASE", "moved.dwg")]) };
  const found = lintEdit(later, addedRead).filter((d) => d.rule === "edit-xref");
  assert.match(found[0]?.message ?? "", /earlier edit named "repath".*give it a name of its own/);
  assert.throws(() => editDXF(added, later, addedRead), /give it a name of its own/);
});

test("an edit that gives an xref a new path names no sheets", async () => {
  const { bytes, read } = await host();
  const named = { ...editOf(bytes, [xref("BASE", "moved.dwg")]), sheets: ["A-101.dwg"] };
  const found = lintEdit(named, read).filter((d) => d.severity === "error");
  assert.deepEqual(
    found.map((d) => d.rule),
    ["edit-xref"],
  );
  assert.match(found[0]!.message, /names no sheets: the new path is checked in the file's bytes/);
  assert.match(found[0]!.message, /tsdraft draws no picture for it/);
  assert.deepEqual(lintEdit({ ...named, sheets: [] }, read), []);
});

test("a copy beside a new path that changes the xref's BLOCK otherwise fails before and after", async () => {
  const { bytes, read } = await host();
  const tree = read.model.entities!.find((e) => e.kind === "insert" && e.block === "TREE")!.handle!;

  const edit = editOf(bytes, [
    xref("BASE", "moved.dwg"),
    { kind: "copy", handles: [tree], transform: { by: [10, 0] } },
  ]);

  const block = keysOf(bytes, read.xrefs[0]!.handle!).block;
  const repathed = editDXF(bytes, editOf(bytes, [xref("BASE", "moved.dwg")]), read);
  // A handle a copy could give: the source's seed.
  const seed = read.header.handseed!;

  const byHand = withRecord(repathed, block, (pairs) =>
    setGroup(
      "10",
      "5.0",
    )(pairs).flatMap((p): [string, string][] => (p[0].trim() === "330" ? [p, ["340", seed]] : [p])),
  );

  await failsAt(bytes, read, edit, byHand);
  const checks = await checkEditedCopy(dxfEditor, bytes, read, edit, byHand);
  assert.equal(checks.find((c) => c.check === "lint")!.passed, false);
});

test("an xref whose BLOCK names its owner with a space on each side is found by the writer", async () => {
  const { bytes: source, read: sourceRead } = await host();
  const base = sourceRead.xrefs[0]!;
  const key = keysOf(source, base.handle!).block;
  const bytes = withRecord(source, key, setGroup("330", ` ${base.handle!} `));
  const read = await dxfEditor.read(bytes);
  const edit = editOf(bytes, [xref("BASE", "moved.dwg")]);
  assert.deepEqual(lintEdit(edit, read), []);
  const copy = editDXF(bytes, edit, read);
  assert.equal((await dxfEditor.read(copy)).xrefs[0]!.path, "moved.dwg");
  await passes(bytes, read, edit, copy);
});
