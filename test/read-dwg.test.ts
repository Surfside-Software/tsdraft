// This small drawing was made for these tests. Its paper, model and viewport contain
// known geometry so a read, a sheet query and a preview can be checked independently.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkDrawingRead, readDWG, ReadError, readPicture, sheetShows } from "../src/index.ts";

const bytes = readFileSync(new URL("workshop.dwg", import.meta.url));

test("readDWG reads a census by default and reports the hash of the original bytes", async () => {
  const read = await readDWG(bytes);

  assert.deepEqual(checkDrawingRead(read), []);
  assert.equal(read.fileFormat, "dwg");
  assert.equal(read.version, "AC1032");
  assert.equal(read.bytes, bytes.length);
  assert.equal(read.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(read.model.entities, undefined);
  assert.equal(read.model.census.texts[0]?.layer, "LABEL");
  assert.deepEqual(
    read.layouts.map((l) => [l.name, l.viewports.length]),
    [["A-101", 1]],
  );
});

test("a streamed DWG gives the same geometry, sheet coordinates and picture", async () => {
  async function* chunks() {
    for (let i = 0; i < bytes.length; i += 5) yield bytes.subarray(i, i + 5);
  }

  const read = await readDWG(chunks(), { geometry: true });

  assert.deepEqual(read, await readDWG(bytes, { geometry: true }));
  assert.deepEqual(checkDrawingRead(read), []);
  assert.deepEqual(
    read.model.entities?.map((e) => e.kind),
    ["polyline", "circle", "text"],
  );
  const circle = read.model.entities?.[1];
  assert.ok(circle?.kind === "circle");
  assert.deepEqual(circle.center, [48, 72]);
  assert.equal(circle.radius, 18);

  const shown = sheetShows(read, "A-101")?.entities;
  assert.ok(shown);
  const opening = shown.find((e) => e.layer === "OPENING");
  assert.equal(opening?.handle, circle.handle);
  assert.equal(opening?.viewport, 0);
  assert.deepEqual(opening?.box, [4.75, 5.25, 6.25, 6.75]);
  assert.equal(shown.find((e) => e.layer === "LABEL")?.text, "WORKSHOP");
  const picture = readPicture(read, { layout: "A-101" });
  assert.match(picture.svg, /A-101/);
  assert.match(picture.svg, /WORKSHOP/);
});

test("readDWG accepts a layout selection and rejects an unreadable file with ReadError", async () => {
  const part = await readDWG(bytes, { geometry: true, only: { layouts: ["a-101"] } });

  assert.deepEqual(part.only?.layouts, ["A-101"]);
  assert.deepEqual(checkDrawingRead(part), []);
  await assert.rejects(readDWG(new Uint8Array()), ReadError);
  await assert.rejects(
    readDWG(new TextEncoder().encode("AC1009")),
    (error) => error instanceof ReadError && error.message.includes("AC1009"),
  );
  await assert.rejects(readDWG(bytes.subarray(0, 220)), ReadError);
});
