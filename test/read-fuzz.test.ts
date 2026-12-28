import assert from "node:assert/strict";
import { test } from "node:test";
import { MTEXT_CHARACTERS, SAT_CHARACTERS } from "../src/read/entities.ts";
import { READ_LIMITS, readDXFWithin } from "../src/read/dxf.ts";
import { GroupReader } from "../src/read/groups.ts";
import { fuzz, mutate, seedFiles } from "./read-fuzz.ts";
import { timeLimit, within } from "./time-limit.ts";

async function* chunks(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

for (const chosen of [0, 1, 2]) {
  test(`a record deletion removes only record ${chosen}`, () => {
    const records = ["A", "B", "C"].map((name) => `0\r\n${name}\r\n1\r\nvalue\r\n`);
    // Choose group mutations, one step, a record deletion, and the chosen record.
    const choices = [0.5, 0, 0.5, 6 / 12, 0.75, (chosen + 0.5) / 3, 0];
    let at = 0;

    const next = () => {
      const value = choices[at++];
      assert.ok(value !== undefined, "the single deletion used its expected choices");

      return value;
    };

    const bytes = new TextEncoder().encode(records.join(""));
    const result = mutate(bytes, next);
    assert.equal(new TextDecoder().decode(result), records.filter((_, i) => i !== chosen).join(""));
    assert.equal(at, choices.length);
  });
}

test("readDXF gives a sound read or a ReadError for each bent file, within its time", async () => {
  const files = seedFiles();

  for (const seed of [1, 2]) {
    const found = await fuzz(files, seed, 50);
    assert.deepEqual(
      found.map(({ run, problem }) => `seed ${seed} run ${run}: ${problem.slice(0, 300)}`),
      [],
    );
  }
});

test("readDXF stays linear in names longer than a DXF holds", async () => {
  // Many names of one length past 16,383 characters, which V8 hashes by their length alone.
  const long = (i: number): string => "N".repeat(17_000) + String(i).padStart(5, "0");
  const lines = ["  0", "SECTION", "  2", "ENTITIES"];

  for (let i = 0; i < 1500; i++) {
    lines.push("  0", "LINE", "  8", long(i), " 10", "0", " 20", "0", " 11", "1", " 21", "1");
  }

  lines.push("  0", "INSERT", "  8", "0", "  2", "B", " 66", "1");

  for (let i = 0; i < 1000; i++)
    lines.push("  0", "ATTRIB", "  8", "0", "  2", long(i), "  1", "v");
  lines.push("  0", "SEQEND");
  lines.push("  0", "ENDSEC", "  0", "EOF", "");
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const read = await within(5_000, () => readDXFWithin(bytes, { geometry: true }, READ_LIMITS));
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    "LINE on a layer longer than 2049 characters": 1500,
    "ATTRIB with a tag longer than 2049 characters": 1000,
  });
});

test("readDXF stays linear in long values where a dictionary holds a handle", async () => {
  const long = (i: number): string => "N".repeat(17_000) + String(i).padStart(5, "0");
  const lines = ["  0", "SECTION", "  2", "ENTITIES"];

  // MTEXTs whose fields lead, through their dictionaries, to such values, and a dictionary of
  // leader styles that holds them.
  for (let i = 0; i < 2000; i++) {
    const [text, outer] = [(0x10000 + i).toString(16), (0x20000 + i).toString(16)];
    lines.push("  0", "MTEXT", "  5", text, "102", "{ACAD_XDICTIONARY", "360", outer, "102", "}");
    lines.push("  8", "0", " 10", "0", " 20", "0", " 40", "1", "  1", "x");
  }

  lines.push("  0", "ENDSEC", "  0", "SECTION", "  2", "OBJECTS");
  lines.push("  0", "DICTIONARY", "  5", "A", "  3", "ACAD_MLEADERSTYLE", "350", "B");
  lines.push("  0", "DICTIONARY", "  5", "B");

  for (let i = 0; i < 2000; i++) lines.push("  3", `S${i}`, "350", long(i));

  for (let i = 0; i < 2000; i++) {
    const [outer, inner] = [(0x20000 + i).toString(16), (0x30000 + i).toString(16)];
    lines.push("  0", "DICTIONARY", "  5", outer, "  3", "ACAD_FIELD", "360", inner);
    lines.push("  0", "DICTIONARY", "  5", inner, "  3", "TEXT", "360", long(i));
  }

  lines.push("  0", "ENDSEC", "  0", "EOF", "");
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const read = await within(4_000, () => readDXFWithin(bytes, { geometry: true }, READ_LIMITS));
  assert.equal(read.model.entities!.length, 2000);
  assert.deepEqual(read.fields, []);
});

test("readDXF reads a header's value once, however many entities follow", async () => {
  const lines = [
    "  0",
    "SECTION",
    "  2",
    "HEADER",
    "  9",
    "$ACADVER",
    "  1",
    "x".repeat(1_000_000),
  ];

  lines.push("  0", "ENDSEC", "  0", "SECTION", "  2", "ENTITIES");

  for (let i = 0; i < 50_000; i++) lines.push("  0", "LINE", "  8", "0", " 10", "0", " 20", "0");
  lines.push("  0", "ENDSEC", "  0", "EOF", "");
  const bytes = new TextEncoder().encode(lines.join("\n"));
  const read = await within(2_000, () => readDXFWithin(bytes, { geometry: true }, READ_LIMITS));
  assert.equal(read.model.entities!.length, 50_000);
});

test("an image whose clip the world's coordinates cannot hold is malformed", async () => {
  // Found by the long pass from seed 2212: a clip point of 1e308 pixels, scaled into the world.
  const lines = ["  0", "SECTION", "  2", "ENTITIES", "  0", "IMAGE", "  8", "0"];
  lines.push("100", "AcDbRasterImage", " 10", "0", " 20", "0", " 11", "2", " 21", "0");
  lines.push(" 12", "0", " 22", "2", " 13", "10", " 23", "10", " 71", "2", " 91", "3");
  lines.push(" 14", "6", " 24", "1e308", " 14", "8", " 24", "-1e308", " 14", "7", " 24", "5");
  lines.push("280", "1", "  0", "ENDSEC", "  0", "EOF", "");
  const read = await readDXFWithin(lines.join("\n"), { geometry: true }, READ_LIMITS);
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    "IMAGE whose clip is past the doubles": 1,
  });
});

test("a streamed header search finds its fields in linear time", () => {
  const encoder = new TextEncoder();

  const header =
    "  9\r\n$ACADVER\r\n  1\r\nAC1015\r\n" + "  9\r\n$DWGCODEPAGE\r\n  3\r\nANSI_1252\r\n";

  const text = encoder.encode(`${header}999\r\nx\r\n  0\r\nEOF\r\n`);

  for (const size of [1, 2, 3, 7]) {
    let groups = 0;
    const reader = new GroupReader(() => groups++);

    for (let at = 0; at < text.length; at += size) reader.push(text.subarray(at, at + size));
    reader.end();

    assert.ok(groups > 0);
    assert.equal(reader.version, "AC1015");
    assert.equal(reader.codepage, "ANSI_1252");
  }

  const piece = encoder.encode(`999\n${"x".repeat(2)}\n`);
  assert.equal(piece.length, 7);
  let groups = 0;
  const waiting = new GroupReader(() => groups++);

  const started = performance.now();

  for (let i = 0; i < (2 * 1024 * 1024) / piece.length; i++) waiting.push(piece);

  assert.equal(waiting.version, undefined);
  assert.equal(groups, 0);
  assert.ok(performance.now() - started < timeLimit(1_500));
});

test("a header's end settles the encoding before later bytes in one input", async () => {
  const lines = [
    "  0",
    "SECTION",
    "  2",
    "HEADER",
    "  9",
    "$ACADVER",
    "  1",
    "AC1015",
    "  0",
    "ENDSEC",
    "  0",
    "SECTION",
    "  2",
    "HEADER",
    "  9",
    "$DWGCODEPAGE",
    "  3",
    "ANSI_1251",
    "  0",
    "ENDSEC",
    "  0",
    "SECTION",
    "  2",
    "ENTITIES",
    "  0",
    "TEXT",
    "  8",
    "0",
    " 10",
    "0",
    " 20",
    "0",
    " 40",
    "1",
    "  1",
    "@",
    "  0",
    "ENDSEC",
    "  0",
    "EOF",
    "",
  ];

  const bytes = new TextEncoder().encode(lines.join("\n"));
  bytes[bytes.indexOf(0x40)] = 0xc0;

  for (const input of [bytes, chunks(bytes, 7)] as const) {
    const read = await readDXFWithin(input, { geometry: true }, READ_LIMITS);
    const [text] = read.model.entities!;

    assert.ok(text && text.kind === "text");
    assert.equal(text.value, "À");
  }
});

test("a multibyte header line under the character cap reads as text, bytes and chunks", async () => {
  const project = "中".repeat(400_000);

  const file = [
    "  0",
    "SECTION",
    "  2",
    "HEADER",
    "  9",
    "$ACADVER",
    "  1",
    "AC1032",
    "  9",
    "$PROJECTNAME",
    "  1",
    project,
    "  9",
    "$DWGCODEPAGE",
    "  3",
    "ANSI_1252",
    "  0",
    "ENDSEC",
    "  0",
    "EOF",
    "",
  ].join("\n");

  const bytes = new TextEncoder().encode(file);
  assert.equal(bytes.length > 1_048_576, true);

  for (const input of [file, bytes, chunks(bytes, 64 * 1024)] as const) {
    const read = await readDXFWithin(input, {}, READ_LIMITS);

    assert.equal(read.bytes, bytes.length);
  }

  // GB18030, which ANSI_936 reads, gives one character for each four-byte sequence.
  const head = new TextEncoder().encode(
    [
      "  0",
      "SECTION",
      "  2",
      "HEADER",
      "  9",
      "$ACADVER",
      "  1",
      "AC1018",
      "  9",
      "$DWGCODEPAGE",
      "  3",
      "ANSI_936",
      "  9",
      "$PROJECTNAME",
      "  1",
      "",
    ].join("\n"),
  );

  const tail = new TextEncoder().encode(["", "  0", "ENDSEC", "  0", "EOF", ""].join("\n"));
  const wide = new Uint8Array(head.length + 800_000 * 4 + tail.length);

  wide.set(head);

  for (let at = head.length; at < head.length + 800_000 * 4; at += 4) {
    wide.set([0x81, 0x30, 0x81, 0x30], at);
  }

  wide.set(tail, head.length + 800_000 * 4);

  for (const input of [wide, chunks(wide, 64 * 1024)] as const) {
    const read = await readDXFWithin(input, {}, READ_LIMITS);

    assert.equal(read.bytes, wide.length);
  }
});

test("one DXF array is decoded in pieces, even across a character", (t) => {
  const step = 2 * 1024 ** 2;
  const start = "9\n$ACADVER\n1\nAC1032\n0\nENDSEC\n999\n" + "x".repeat(step / 2) + "\n1\n";
  const value = "y".repeat(step - start.length - 1) + "界";
  const bytes = new TextEncoder().encode(start + value + "\r\n0\r\nEOF\r\n");
  const decode = t.mock.method(TextDecoder.prototype, "decode");
  let last = "";

  const reader = new GroupReader((code, text) => {
    if (code === 1) last = text;
  });

  reader.push(bytes);
  assert.equal(reader.end().bytes, bytes.length);
  assert.equal(last, value);

  const sizes = decode.mock.calls.map((call) => call.arguments[0]?.byteLength ?? 0);
  assert.equal(
    sizes.reduce((sum, size) => sum + size, 0),
    bytes.length,
  );
  assert.ok(sizes.every((size) => size <= step));
});

test("a streamed header scan stays linear on one long line", () => {
  const piece = new TextEncoder().encode("x".repeat(16));
  const reader = new GroupReader(() => {});
  const started = performance.now();

  assert.throws(() => {
    for (let i = 0; i < (2 * 1024 * 1024) / piece.length; i++) reader.push(piece);
    reader.end();
  }, /Line 1 is longer than 1048576 UTF-16 code units/);
  assert.ok(performance.now() - started < timeLimit(1_000));
});

test("a header's end settles the encoding before later chunks", () => {
  const before = "0\r\nSECTION\r\n2\r\nHEADER\r\n9\r\n$ACADVER\r\n1\r\nAC1015\r\n";
  const end = "0\r\nENDSEC\r\n";
  const length = 4090 - before.length - end.length;
  const padding = `999\r\n${"x".repeat(length - 7)}\r\n`;
  const first = new TextEncoder().encode(before + padding + end);
  assert.equal(first.length, 4090);
  let groups = 0;
  const reader = new GroupReader(() => groups++);

  reader.push(first);

  reader.push(new TextEncoder().encode("9\r\n$DWGCODEPAGE\r\n3\r\nANSI_1251\r\n0\r\nEOF\r\n"));
  reader.end();

  assert.ok(groups > 0);
  assert.equal(reader.encoding, "windows-1252");
});

test("readDXF waits for a file with no header in linear time", async () => {
  const piece = new TextEncoder().encode(`999\n${"x".repeat(4091)}\n`);
  assert.equal(piece.length, 4096);

  async function* bytes(): AsyncGenerator<Uint8Array> {
    for (let i = 0; i < 4096; i++) yield piece;
  }

  const started = performance.now();
  const read = await readDXFWithin(bytes(), {}, READ_LIMITS);
  assert.equal(read.bytes, 16 * 1024 * 1024);
  assert.ok(performance.now() - started < timeLimit(2_000));
});

test("numbers past the doubles made from finite input are malformed", async () => {
  const lines = ["  0", "SECTION", "  2", "ENTITIES"];
  lines.push(
    "  0",
    "WIPEOUT",
    "  8",
    "0",
    "100",
    "AcDbWipeout",
    " 10",
    "0",
    " 20",
    "0",
    " 11",
    "1e308",
    " 21",
    "0",
    " 12",
    "0",
    " 22",
    "1e308",
    " 71",
    "2",
    " 14",
    "2",
    " 24",
    "0",
  );
  lines.push(
    "  0",
    "HATCH",
    "  8",
    "0",
    "100",
    "AcDbHatch",
    " 10",
    "0",
    " 20",
    "0",
    " 30",
    "0",
    "210",
    "0",
    "220",
    "0",
    "230",
    "1",
    " 91",
    "1",
    " 92",
    "0",
    " 93",
    "1",
    " 72",
    "2",
    " 10",
    "1e308",
    " 20",
    "0",
    " 40",
    "1e308",
    " 50",
    "0",
    " 51",
    "90",
    " 73",
    "1",
  );
  lines.push(
    "  0",
    "DIMENSION",
    "  8",
    "0",
    " 70",
    "3",
    " 10",
    "1e308",
    " 20",
    "1e308",
    " 15",
    "1e308",
    " 25",
    "1e308",
  );
  lines.push(
    "  0",
    "MULTILEADER",
    "  8",
    "0",
    "300",
    "CONTEXT_DATA{",
    "290",
    "0",
    "296",
    "1",
    " 46",
    "1e308",
    "301",
    "}",
  );
  lines.push("  0", "ENDSEC", "  0", "EOF", "");
  const read = await readDXFWithin(lines.join("\n"), { geometry: true }, READ_LIMITS);
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    "WIPEOUT with a number past the doubles": 1,
    "HATCH with a number past the doubles": 1,
    "DIMENSION with a number past the doubles": 1,
    "MULTILEADER with a number past the doubles": 1,
  });
  assert.equal(read.model.entities!.length, 0);
});

test("an MTEXT past the reader's text cap is malformed", async () => {
  const half = "x".repeat(MTEXT_CHARACTERS / 2);

  const lines = [
    "  0",
    "SECTION",
    "  2",
    "ENTITIES",
    "  0",
    "MTEXT",
    "  8",
    "0",
    " 10",
    "0",
    " 20",
    "0",
    " 40",
    "1",
    "  3",
    half,
    "  3",
    half,
    "  1",
    "x",
    "  0",
    "ENDSEC",
    "  0",
    "EOF",
    "",
  ];

  const read = await readDXFWithin(lines.join("\n"), { geometry: true }, READ_LIMITS);
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    [`MTEXT of more than ${MTEXT_CHARACTERS} characters`]: 1,
  });
  assert.equal(read.model.census.counts.texts, 1);
  assert.equal(read.model.entities!.length, 0);
});

test("paragraph attribute text past the reader's cap is malformed", async () => {
  const half = "x".repeat(MTEXT_CHARACTERS / 2);

  const embedded = [
    "101",
    "Embedded Object",
    " 10",
    "0",
    " 20",
    "0",
    " 40",
    "1",
    " 41",
    "2",
    " 71",
    "1",
    " 72",
    "1",
    "  3",
    half,
    "  3",
    half,
    "  1",
    "x",
    "  7",
    "Standard",
  ];

  const lines = ["  0", "SECTION", "  2", "BLOCKS", "  0", "BLOCK", "  2", "B"];
  lines.push(
    "  0",
    "ATTDEF",
    "  8",
    "0",
    " 10",
    "0",
    " 20",
    "0",
    " 40",
    "1",
    "  1",
    "",
    "  2",
    "TAG",
    ...embedded,
  );
  lines.push("  0", "ENDBLK", "  0", "ENDSEC", "  0", "SECTION", "  2", "ENTITIES");
  lines.push("  0", "INSERT", "  8", "0", "  2", "B", " 66", "1");
  lines.push(
    "  0",
    "ATTRIB",
    "  8",
    "0",
    " 10",
    "0",
    " 20",
    "0",
    " 40",
    "1",
    "  1",
    "x",
    "  2",
    "TAG",
    ...embedded,
  );
  lines.push("  0", "SEQEND", "  0", "ENDSEC", "  0", "EOF", "");
  const read = await readDXFWithin(lines.join("\n"), { geometry: true }, READ_LIMITS);
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    [`ATTDEF of more than ${MTEXT_CHARACTERS} characters`]: 1,
    [`ATTRIB of more than ${MTEXT_CHARACTERS} characters`]: 1,
  });
  const insert = read.model.entities!.find((entity) => entity.kind === "insert");

  assert.ok(insert && insert.kind === "insert");
  assert.equal(insert.tags.TAG, false);
});

test("modeler text past the reader's cap is malformed", async () => {
  const half = "x".repeat(SAT_CHARACTERS / 2);
  const lines = ["  0", "SECTION", "  2", "ENTITIES", "  0", "3DSOLID", "  8", "0"];
  lines.push("100", "AcDbModelerGeometry", "  3", half, "  3", half, "  1", "x");
  lines.push("  0", "ENDSEC", "  0", "EOF", "");
  const read = await readDXFWithin(lines.join("\n"), { geometry: true }, READ_LIMITS);
  assert.deepEqual(JSON.parse(JSON.stringify(read.unread.malformed)), {
    [`3DSOLID of more than ${SAT_CHARACTERS} characters of modeler text`]: 1,
  });
});

test("the modeler-text cap counts each SAT line break", async () => {
  const make = (piecesLength: number): Uint8Array => {
    const lines = [
      "  0",
      "SECTION",
      "  2",
      "ENTITIES",
      "  0",
      "3DSOLID",
      "  8",
      "0",
      "100",
      "AcDbModelerGeometry",
    ];

    const pieces = 10;
    let left = piecesLength;

    for (let i = 0; i < pieces; i++) {
      const take = Math.ceil(left / (pieces - i));
      left -= take;
      lines.push("  1", "x".repeat(take));
    }

    lines.push(" 70", "0", "  0", "ENDSEC", "  0", "EOF", "");

    return new TextEncoder().encode(lines.join("\n"));
  };

  const exact = await within(2000, () =>
    readDXFWithin(make(SAT_CHARACTERS - 10), { geometry: true }, READ_LIMITS),
  );

  assert.equal(
    exact.unread.malformed[`3DSOLID of more than ${SAT_CHARACTERS} characters of modeler text`],
    undefined,
  );

  const over = await within(2000, () =>
    readDXFWithin(make(SAT_CHARACTERS - 9), { geometry: true }, READ_LIMITS),
  );

  assert.equal(
    over.unread.malformed[`3DSOLID of more than ${SAT_CHARACTERS} characters of modeler text`],
    1,
  );
});
