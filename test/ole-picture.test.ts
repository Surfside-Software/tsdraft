import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkDrawingRead,
  OlePictures,
  pictureDrawing,
  readDXF,
  readPicture,
  svgToPDF,
  type ReadOleFrame,
} from "../src/index.ts";
import { storedPng } from "../src/raster.ts";
import { frameData, frameFile } from "./ole-drawing.ts";

const expected = Buffer.alloc(31 * 45 * 3);

expected[0] = expected[expected.length - 1] = 255;

const bitmap = { width: 31, height: 45, rgb: expected.toString("base64") };
const png = Buffer.from(storedPng(31, 45, 3, expected)).toString("base64");
const options = { geometry: true, olePictures: true };
const outline = "an OLE frame, drawn as its outline";

test("a static picture is optional, and its top and bottom plot in the frame on the sheet", async () => {
  for (const bits of [24, 32] as const) {
    const input = frameFile(frameData(bits));
    const ordinary = await readDXF(input, { geometry: true });
    const old = ordinary.model.entities![0]!;
    assert.equal(old.kind, "ole-frame");
    assert.equal("bitmap" in old, false);
    assert.equal(pictureDrawing(ordinary).notes.approximate[outline], 1);
    const read = await readDXF(input, { ...options, only: { layouts: ["A"] } });
    assert.deepEqual(checkDrawingRead(read), []);
    const frame = read.model.entities![0]!;
    assert.deepEqual(frame, { ...old, bitmap });
    const { drawing, notes } = pictureDrawing(read);
    const image = drawing.entities[0]!;
    assert.ok(image.kind === "image");
    assert.deepEqual([image.at, image.width, image.height], [[1, 2], 4, 4]);
    assert.equal(notes.approximate[outline], undefined);

    const { svg } = readPicture(read, { layout: "A", images: { [image.path]: new Uint8Array() } });
    assert.ok(svg.includes("data:image/png;base64," + png));
    assert.match(Buffer.from(svgToPDF([svg])).toString("latin1"), /\/Subtype\s*\/Image/);
  }
});

test("the allocation table of a large object reaches beyond the header", () => {
  const object = frameData(32, true).subarray(98);
  const pictures = new OlePictures();

  const frame: ReadOleFrame = {
    kind: "ole-frame",
    layer: "0",
    corners: [
      [0, 1],
      [1, 0],
    ],
  };

  pictures.attach(frame, object);
  assert.deepEqual(frame.bitmap, bitmap);
  object.writeUInt32LE(111, 30 + 112 * 512);
  const bad: ReadOleFrame = { kind: "ole-frame", layer: "0", corners: frame.corners };
  pictures.attach(bad, object);
  assert.equal(bad.bitmap, undefined);
});

test("an unrelated, damaged or oversized object leaves the outline and its warning", async () => {
  const valid = frameData();
  const first = valid.readUInt32LE(128 + 640 + 116);
  const bm = 512 * (first + 1);

  for (const [where, value] of [
    [0, 0],
    [30, 99],
    [44, 0xffffffff],
    [48, first + 1],
    [72, 0xffffffff],
    [512 + 80, 42],
    [512 + 76, 0xffffffff],
    [640 + 72, 1],
    [640 + 120, 4095],
    [640 + 116, 1],
    [640 + 124, 1],
    [1024, 0],
    [1024 + 4 * first, first],
    [1024 + 8, 0],
    [bm, 0],
    [bm + 10, 54],
    [bm + 18, 0x7fffffff],
    [bm + 22, 0],
    [bm + 54, 1],
  ] as const) {
    const bytes = Buffer.from(valid);
    bytes.writeUInt32LE(value, 128 + where);
    const read = await readDXF(frameFile(bytes), options);
    assert.equal(pictureDrawing(read).notes.approximate[outline], 1, String(where));
    assert.deepEqual(checkDrawingRead(read), []);
  }

  const pictures = new OlePictures();
  assert.equal(pictures.allocate(2 ** 31 + 30), undefined);
  assert.equal(pictures.allocate(30), undefined);
  assert.equal(pictures.allocate(Number.NaN), undefined);
  const badLength = Buffer.from(valid);
  badLength.writeUInt32LE(0, 124);
  const wrong = await readDXF(frameFile(badLength), options);
  assert.equal(pictureDrawing(wrong).notes.approximate[outline], 1);
});

test("a reader's invalid pixels draw no file in their place", async () => {
  const read = await readDXF(frameFile(frameData()), options);
  const frame = read.model.entities![0]!;
  assert.ok(frame.kind === "ole-frame");

  for (const rgb of ["", bitmap.rgb.slice(1) + "=", "!".repeat(bitmap.rgb.length)]) {
    const model = { ...read.model, entities: [{ ...frame, bitmap: { ...bitmap, rgb } }] };
    const picture = readPicture({ ...read, model });
    assert.equal(picture.notes.approximate[outline], 1);
    assert.doesNotMatch(picture.svg, /<image/);
  }
});
