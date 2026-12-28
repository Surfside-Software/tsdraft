// The read cache: a file is read once for each hash of its bytes, reader and options, and a kept
// read is checked before it is used.
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createDrawing, toDXF } from "tsdraft";
import { codePrint, ReadCache } from "../src/read-cache.ts";
import { frameData, frameFile } from "../../test/ole-drawing.ts";
import { inScratch } from "./scratch.ts";

const temp = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-read-cache-")));

after(() => rmSync(temp, { recursive: true, force: true }));

test("requesting the pictures of frames has its own read, in memory and on disk", async () => {
  const file = join(temp, "frame.dxf");
  const folder = join(temp, "cache-frame");
  save(file, frameFile(frameData()));
  const cache = new ReadCache(folder);
  const plain = await cache.read(file, null, {}, { geometry: true });
  const options = { geometry: true, olePictures: true };
  const shown = await cache.read(file, null, {}, options);
  const again = await new ReadCache(folder).read(file, null, {}, options);

  assert.ok("read" in plain && "read" in shown && "read" in again);
  assert.equal(shown.from, "file");
  const frame = shown.read.model.entities![0]!;
  assert.ok(frame.kind === "ole-frame" && frame.bitmap?.width === 31);
  assert.equal("bitmap" in plain.read.model.entities![0]!, false);
  assert.equal(frame.object, undefined);
  const objects = await cache.read(file, null, {}, { geometry: true, oleObjects: true });
  assert.ok("read" in objects && objects.from === "file");
  const named = objects.read.model.entities![0]!;
  assert.ok(named.kind === "ole-frame" && named.object?.kind === "picture");
  assert.equal(named.bitmap, undefined);
  assert.equal(again.from, "disk");
  assert.deepEqual(again.read.model.entities, shown.read.model.entities);
});

function dxf(text: string): string {
  const d = createDrawing({ units: "ft" });
  d.text([0, 0], text, { height: 1 });

  return toDXF(d.build());
}

/** Writes a file with a time well in the past, as a file saved a while ago has. */
function save(path: string, text: string, secondsAgo = 60): void {
  writeFileSync(path, text);
  const then = Date.now() / 1000 - secondsAgo;
  utimesSync(path, then, then);
}

test("a file is read once, kept in memory and on disk, and read again when it changes", async () => {
  const folder = join(temp, "cache-a");
  const file = join(temp, "a.dxf");
  save(file, dxf("FIRST"));
  const cache = new ReadCache(folder);
  const first = await cache.read(file, null);
  assert.ok("read" in first && first.from === "file");
  assert.deepEqual(Object.keys(first.reader).sort(), ["name", "version"]);
  const again = await cache.read(file, null);
  assert.ok("read" in again && again.from === "memory");
  assert.deepEqual(again.reader, first.reader);
  assert.equal(JSON.stringify(again.read), JSON.stringify(first.read));
  // With geometry it is another read.
  const drawn = await cache.read(file, null, {}, { geometry: true });
  assert.ok("read" in drawn && drawn.from === "file" && drawn.read.model.entities?.length === 1);

  // A restart finds it on disk without reading the file.
  const restarted = await new ReadCache(folder).read(file, null);
  assert.ok("read" in restarted && restarted.from === "disk");
  assert.deepEqual(restarted.reader, first.reader);
  assert.equal(JSON.stringify(restarted.read), JSON.stringify(first.read));

  // A save changes the size or the time, and the file is hashed and read again.
  save(file, dxf("SECOND"), 30);
  const changed = await cache.read(file, null, {}, { geometry: true });
  assert.ok("read" in changed && changed.from === "file");
  assert.notEqual(changed.read.sha256, first.read.sha256);
});

test("a read by layout reaches the reading process and is kept apart from the whole read", async () => {
  const d = createDrawing({ units: "in" });
  d.line([0, 0], [1, 0]);
  d.line([100, 0], [101, 0]);
  d.layout("A", { paper: "ARCH D" }, (page) =>
    page.viewport([1, 1], 4, 4, { center: [0, 0], ratio: 1 }),
  );
  const file = join(temp, "part.dxf");
  save(file, toDXF(d.build()));
  const cache = new ReadCache(join(temp, "cache-part"));
  const whole = await cache.read(file, null, {}, { geometry: true });
  const part = await cache.read(file, null, {}, { geometry: true, only: { layouts: ["A"] } });
  assert.ok("read" in whole && "read" in part && part.from === "file");
  assert.equal(whole.read.model.entities?.length, 2);
  assert.equal(part.read.model.entities?.length, 1);
  assert.equal(JSON.stringify(part.read.only), JSON.stringify({ layouts: ["A"] }));

  const again = await cache.read(file, null, {}, { geometry: true, only: { layouts: ["A"] } });

  assert.ok("read" in again && again.from === "memory");
});

test("a kept read that is not the file's is thrown away and the file read again", async () => {
  const folder = join(temp, "cache-b");
  const file = join(temp, "b.dxf");
  save(file, dxf("KEPT"));
  const first = await new ReadCache(folder).read(file, null);
  assert.ok("read" in first);

  for (const tampered of [
    '{"format":0}',
    "not json",
    JSON.stringify({ ...first.read, bytes: 1 }),
  ]) {
    for (const kept of readdirSync(folder).filter((name) => name.endsWith(".json")))
      writeFileSync(join(folder, kept), tampered);
    const read = await new ReadCache(folder).read(file, null);
    assert.ok("read" in read && read.from === "file", tampered.slice(0, 20));
    assert.equal(JSON.stringify(read.read), JSON.stringify(first.read));
  }
});

test("a file saved within the clock's tick is hashed again at each read", async () => {
  const file = join(temp, "c.dxf");
  writeFileSync(file, dxf("NOW"));
  const cache = new ReadCache(null);
  assert.ok("read" in (await cache.read(file, null)));
  // Same size, same time, other bytes: only a hash tells them apart.
  const { mtime } = statSync(file);
  writeFileSync(file, dxf("NEW"));
  utimesSync(file, mtime, mtime);
  const read = await cache.read(file, null);
  assert.ok("read" in read && read.from === "file");
});

test("a rewrite that keeps the size and puts the time back is read again", async (t) => {
  const folder = join(temp, "cache-d");
  const file = join(temp, "d.dxf");
  // Use a whole second so putting the time back loses no precision.
  const then = Math.floor(Date.now() / 1000) - 60;
  writeFileSync(file, dxf("CAT"));
  utimesSync(file, then, then);
  // Setting mtime leaves ctime fresh. Let both age past the clock's tick before the first read.
  const later = Date.now() + 60_000;
  t.mock.method(Date, "now", () => later);
  const cache = new ReadCache(folder);
  assert.ok("read" in (await cache.read(file, null, {}, { geometry: true })));
  assert.equal(readdirSync(join(folder, "stamps")).length, 1);
  const before = statSync(file);
  writeFileSync(file, dxf("DOG"));
  utimesSync(file, then, then);

  // The clock above has advanced, but a coarse filesystem may still be on its first tick.
  for (let ms = 1; statSync(file).ctimeMs === before.ctimeMs && ms <= 1_024; ms *= 2) {
    await new Promise((done) => setTimeout(done, ms));
    utimesSync(file, then, then);
  }

  const changed = statSync(file);
  assert.equal(changed.size, before.size);
  assert.equal(changed.mtimeMs, before.mtimeMs);
  assert.notEqual(changed.ctimeMs, before.ctimeMs);

  // Check the old stamp on disk before the in-memory cache can replace it.
  for (const again of [new ReadCache(folder), cache]) {
    const read = await again.read(file, null, {}, { geometry: true });
    assert.ok("read" in read && read.from !== "memory");
    const text = read.read.model.entities?.find((e) => e.kind === "text");
    assert.equal(text?.kind === "text" ? text.value : undefined, "DOG");
  }
});

test("a file over the size limit is refused, kept or not, and a kept read that is a folder is read again", async () => {
  const folder = join(temp, "cache-e");
  const file = join(temp, "e.dxf");
  save(file, dxf("BIG"));
  const cache = new ReadCache(folder);
  assert.ok("read" in (await cache.read(file, null)));
  const refused = await cache.read(file, null, { maxFileBytes: 1 });
  assert.ok("skipped" in refused && /over the limit/.test(refused.skipped));
  const [kept] = readdirSync(folder).filter((name) => name.endsWith(".json"));
  rmSync(join(folder, kept!));
  mkdirSync(join(folder, kept!));
  const read = await new ReadCache(folder).read(file, null);
  assert.ok("read" in read && read.from === "file");
});

test("a project made in the core's package leaves the core's reads where they are kept", async (t) => {
  let now = Math.ceil(performance.now());
  t.mock.method(performance, "now", () => now);
  const folder = join(temp, "cache-h");
  const file = join(temp, "h.dxf");
  save(file, dxf("STAYS"));
  assert.ok("read" in (await new ReadCache(folder).read(file, null)));

  await inScratch(async (dir) => {
    writeFileSync(join(dir, "drawing.ts"), "export {};\n");
    // The core's fingerprint is taken anew after a second.
    now += 1_000;
    const again = await new ReadCache(folder).read(file, null);
    assert.ok("read" in again && again.from === "disk");
  });
});

test("a build is told apart by its folders' code files and by a file named on its own", () => {
  const folder = join(temp, "print");
  const manifest = join(folder, "package.json");
  const build = join(folder, "dist");
  mkdirSync(build, { recursive: true });
  writeFileSync(manifest, '{"exports":"./dist/a.js"}');
  writeFileSync(join(build, "a.js"), "export {};\n");
  writeFileSync(join(folder, "project.ts"), "export {};\n");
  const by = { name: "print", version: "1.0.0" };
  const print = () => codePrint(by, [build, manifest, join(folder, "missing.json")]);
  const first = print();

  // A file beside them, which neither the build nor the manifest is, changes nothing.
  writeFileSync(join(folder, "project.ts"), "export const more = 1;\n");
  assert.equal(print(), first);

  // The manifest pointed at another build, with the version kept.
  writeFileSync(manifest, '{"exports":"./dist/other.js"}');
  const pointed = print();
  assert.notEqual(pointed, first);

  // A file of the build added.
  writeFileSync(join(build, "other.js"), "export {};\n");
  assert.notEqual(print(), pointed);
});

test("a reader whose deep file changes in place, with its version kept, reads again", async (t) => {
  let now = Math.ceil(performance.now());
  t.mock.method(performance, "now", () => now);
  // An installed reader that names its file's encoding after what a module it imports says, or
  // its WebAssembly file once that holds one.
  const folder = join(temp, "node_modules", "label-reader");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      name: "label-reader",
      version: "1.0.0",
      type: "module",
      tsdraft: { readers: { ".dwg": "./read.js" } },
    }),
  );
  writeFileSync(join(folder, "label.js"), 'export const label = "utf-8";\n');
  writeFileSync(join(folder, "label.wasm"), "");
  writeFileSync(
    join(folder, "read.js"),
    `import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { label as named } from "./label.js";
const label = readFileSync(new URL("./label.wasm", import.meta.url), "utf8") || named;
export async function readDrawingFile(chunks) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of chunks) { hash.update(chunk); bytes += chunk.length; }
  const census = { layers: {}, texts: [], dimensions: [], inserts: [],
    counts: { texts: 0, dimensions: 0, inserts: 0 }, capped: false };
  return { format: 0, sha256: hash.digest("hex"), bytes, encoding: label, header: {}, layers: [],
    linetypes: [], textStyles: [], dimensionStyles: [], tableStyles: [], blocks: [], xrefs: [],
    images: [], underlays: [], model: { census }, layouts: [], fields: [], otherFields: {},
    unread: { entities: {}, objects: {}, malformed: {} } };
}
`,
  );

  const reader = {
    name: "label-reader",
    version: "1.0.0",
    folder: realpathSync(folder),
    modules: { ".dwg": realpathSync(join(folder, "read.js")) },
  };

  const file = join(temp, "f.dwg");
  save(file, "a drawing");
  const cache = join(temp, "cache-f");
  const first = await new ReadCache(cache).read(file, reader);
  assert.ok("read" in first && first.read.encoding === "utf-8");
  writeFileSync(join(folder, "label.js"), 'export const label = "ibm437";\n');
  // The fingerprint of a reader is taken anew after a second.
  now += 1_000;
  const again = await new ReadCache(cache).read(file, reader);
  assert.ok("read" in again && again.from === "file" && again.read.encoding === "ibm437");
  writeFileSync(join(folder, "label.wasm"), "windows-1252");
  now += 1_000;
  const rebuilt = await new ReadCache(cache).read(file, reader);
  assert.ok("read" in rebuilt && rebuilt.read.encoding === "windows-1252");
});

test("byte-identical files of two extensions are kept apart, read by one module or by the core", async () => {
  // One module for two extensions, which reads each by its name.
  const folder = join(temp, "node_modules", "two-reader");
  mkdirSync(folder, { recursive: true });
  const module = join(folder, "read.js");
  writeFileSync(
    module,
    `import { createHash } from "node:crypto";
export async function readDrawingFile(chunks, name) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of chunks) { hash.update(chunk); bytes += chunk.length; }
  const census = { layers: {}, texts: [], dimensions: [], inserts: [],
    counts: { texts: 0, dimensions: 0, inserts: 0 }, capped: false };
  return { format: 0, sha256: hash.digest("hex"), bytes,
    encoding: name.endsWith(".dgn") ? "ibm437" : "utf-8", header: {}, layers: [],
    linetypes: [], textStyles: [], dimensionStyles: [], tableStyles: [], blocks: [], xrefs: [],
    images: [], underlays: [], model: { census }, layouts: [], fields: [], otherFields: {},
    unread: { entities: {}, objects: {}, malformed: {} } };
}
`,
  );
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({ name: "two-reader", type: "module" }),
  );
  const at = realpathSync(module);

  const reader = {
    name: "two-reader",
    version: "1.0.0",
    folder: realpathSync(folder),
    modules: { ".dwg": at, ".dgn": at },
  };

  save(join(temp, "same.dwg"), "the same bytes");
  save(join(temp, "same.dgn"), "the same bytes");
  const cache = new ReadCache(join(temp, "cache-two"));
  const dwg = await cache.read(join(temp, "same.dwg"), reader);
  const dgn = await cache.read(join(temp, "same.dgn"), reader);
  assert.ok("read" in dwg && "read" in dgn, JSON.stringify([dwg, dgn]));
  assert.equal(dwg.read.encoding, "utf-8");
  assert.equal(dgn.read.encoding, "ibm437");

  // The built-in DWG reader must never reuse a DXF read, even for identical bytes.
  const text = dxf("TWIN");
  save(join(temp, "twin.dxf"), text);
  save(join(temp, "twin.dwg"), text);
  assert.ok("read" in (await cache.read(join(temp, "twin.dxf"), null)));
  assert.ok("skipped" in (await cache.read(join(temp, "twin.dwg"), null)));
});

test("a kept read is used as it is kept, and one that is not sound is read again at the next keep", async () => {
  const folder = join(temp, "cache-g");
  const file = join(temp, "g.dxf");
  save(file, dxf("KEEP"));
  const first = await new ReadCache(folder).read(file, null);
  assert.ok("read" in first);
  const kept = () => readdirSync(folder).filter((name) => name.endsWith(".json"));
  const then = Date.now() / 1000 - 3600;

  for (const name of kept()) utimesSync(join(folder, name), then, then);
  const lazy = await new ReadCache(folder).keep(file, null);
  assert.ok("read" in lazy);
  // Touched, so that a prune before it is loaded does not take it as the oldest.
  assert.ok(kept().some((name) => statSync(join(folder, name)).mtimeMs > then * 1000 + 60_000));

  for (const name of kept())
    writeFileSync(join(folder, name), JSON.stringify({ ...first.read, bytes: 1 }));
  const unsound = await new ReadCache(folder).keep(file, null);
  assert.ok("read" in unsound);
  assert.throws(() => unsound.read(), /could not be loaded/);
  const again = await new ReadCache(folder).keep(file, null);
  assert.ok("read" in again);
  assert.equal(JSON.stringify(again.read()), JSON.stringify(first.read));
});
