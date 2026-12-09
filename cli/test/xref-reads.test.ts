// How deep the command reads a read file's xrefs.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDrawing, layerKey, readDXF, toDXF, XREF_DEPTH } from "tsdraft";
import { walkXrefs, XREFS_DEEP } from "../src/xref-reads.ts";

test("a chain of xrefs is read as far down as the pictures and placeCallouts follow one", async () => {
  assert.equal(XREFS_DEEP, XREF_DEPTH);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-xref-reads-")));

  try {
    // HOST attaches X1, which attaches X2, and so on to the last, which attaches none.
    const last = XREFS_DEEP + 1;

    for (let n = 0; n <= last; n++) {
      const d = createDrawing({ units: "in" });

      if (n < last) {
        d.xref(`X${n + 1}`, `x${n + 1}.dwg`, { attach: true });
        d.insert(`X${n + 1}`, [0, 0]);
      }

      // The builder names only a DWG, so the path is made the DXF's after.
      const text = toDXF(d.build()).replace(`x${n + 1}.dwg`, `x${n + 1}.dxf`);
      writeFileSync(join(dir, n === 0 ? "host.dxf" : `x${n}.dxf`), text);
    }

    const host = join(dir, "host.dxf");
    const depths = new Map<string, number>();

    const xrefs = await walkXrefs(
      host,
      await readDXF(readFileSync(host)),
      layerKey,
      async ({ name, found, depth }) => {
        depths.set(name, depth);

        return { read: await readDXF(readFileSync(found)) };
      },
      () => {},
    );

    assert.deepEqual(
      Object.keys(xrefs),
      Array.from({ length: XREFS_DEEP }, (_, i) => `X${i + 1}`),
    );
    assert.equal(depths.get("X3"), 2);
    assert.equal(depths.has(`X${last}`), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
