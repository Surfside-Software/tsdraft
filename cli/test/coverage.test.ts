import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createDrawing, toDXF } from "tsdraft";
import { Builder } from "../src/build.ts";
import { pngUnavailable, toPNG } from "../src/png.ts";
import { PNG_SKIPPED, render } from "../src/render.ts";
import { sheetCoverage } from "../src/sheet-coverage.ts";
import { inScratch } from "./scratch.ts";

test("count touched cells, not pixels, and measure clear paper from the lower left", () => {
  const pixels = Buffer.alloc(96 * 64 * 4, 255);
  const measure = () => sheetCoverage(pixels, 96, 64, 36, 24);
  assert.deepEqual(measure(), {
    columns: 48,
    rows: 32,
    occupiedPercent: 0,
    empty: [{ min: [0, 0], max: [36, 24], percent: 100 }],
  });
  // Just one yellow pixel in each cell of the top quarter.

  for (let y = 0; y < 16; y += 2) {
    for (let x = 0; x < 96; x += 2) pixels[4 * (96 * y + x) + 2] = 0;
  }

  assert.deepEqual(measure(), {
    columns: 48,
    rows: 32,
    occupiedPercent: 25,
    empty: [{ min: [0, 0], max: [36, 18], percent: 75 }],
  });
  pixels.fill(0);
  assert.deepEqual(measure(), { columns: 48, rows: 32, occupiedPercent: 100, empty: [] });
});

test("choose large empty rectangles on either side of a stroke, without overlap", () => {
  const pixels = Buffer.alloc(24 * 48 * 4, 255);

  for (let y = 0; y < 48; y++) pixels[4 * (24 * y + 8)] = 0;

  assert.deepEqual(sheetCoverage(pixels, 24, 48, 210, 420), {
    columns: 24,
    rows: 48,
    occupiedPercent: 4.2,
    empty: [
      { min: [78.75, 0], max: [210, 420], percent: 62.5 },
      { min: [0, 0], max: [70, 420], percent: 33.3 },
    ],
  });
  // Neither the slim strip at the top nor the tiny open square makes the list.
  pixels.fill(0);
  pixels.fill(255, 0, 24 * 2 * 4);

  for (let y = 10; y < 13; y++) pixels.fill(255, 24 * y * 4, (24 * y + 3) * 4);

  assert.deepEqual(sheetCoverage(pixels, 24, 48, 210, 420).empty, []);
});

test(
  "the edge of a blank page never counts as ink, even at fractional pixel heights",
  { skip: pngUnavailable() ?? false },
  async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" data-layout="Sheet" viewBox="0 -11 17 11">' +
      '<rect x="0" y="-11" width="17" height="11" fill="#ffffff" data-paper-sheet=""/></svg>';

    for (const width of [1600, 1601, 237, 15]) {
      const { png, coverage } = await toPNG(svg, width, new Map(), true);
      const plain = await toPNG(svg, width, new Map());
      assert.deepEqual(png, plain.png);
      assert.equal(plain.coverage, undefined);
      assert.equal(coverage?.occupiedPercent, 0, String(width));
      assert.deepEqual(coverage.empty, [{ min: [0, 0], max: [17, 11], percent: 100 }]);
    }
  },
);

test(
  "render gives a sheet and the reopened DXF the same coverage, omitted without the PNG",
  { skip: pngUnavailable() ?? false },
  () =>
    inScratch(async (dir) => {
      const d = createDrawing({ units: "in" });
      d.line([0, 0], [30, 20]);
      d.layout("House", { paper: "ARCH D" }, () => {
        d.line([1, 6], [35, 6]);
      });
      const drawing = d.build();
      const source = join(dir, "plan.ts");
      const read = join(dir, "plan.dxf");
      writeFileSync(source, "export default " + JSON.stringify(drawing));
      writeFileSync(read, toDXF(drawing));

      const sheet = async (file: string, pngs: number) => {
        const { state } = await render(file, {
          cwd: dir,
          builder: new Builder({ timeout: 30_000, warm: false }),
          closeBuilder: true,
          width: 900,
          pdf: false,
          out: join(dir, "out"),
          pngs,
        });

        assert.equal(state.ok, true, JSON.stringify(state.error));
        assert.equal("coverage" in state.outputs, false);

        return state.outputs.layouts[0]!;
      };

      const { coverage } = await sheet(source, 2);
      assert.ok(coverage && coverage.occupiedPercent > 0 && coverage.occupiedPercent < 8);
      assert.ok(coverage.empty[0]!.min[1] >= 6);
      assert.deepEqual(coverage.empty[0]!.max, [36, 24]);
      assert.deepEqual((await sheet(read, 2)).coverage, coverage);
      const skipped = await sheet(source, 0);
      assert.equal(skipped.pngError, PNG_SKIPPED);
      assert.equal("coverage" in skipped, false);
    }),
);
