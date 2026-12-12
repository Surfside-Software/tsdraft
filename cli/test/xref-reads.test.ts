// How deep the command reads a read file's xrefs.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDrawing, layerKey, MOST_OWN_BLOCKS, readDXF, toDXF, XREF_DEPTH } from "tsdraft";
import type { ReadCache } from "../src/read-cache.ts";
import { editXrefs, walkXrefs, xrefDeadline, XREFS_DEEP } from "../src/xref-reads.ts";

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

test("walkXrefs reads a host's overlays and stops at an xref's own", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-xref-overlays-")));

  try {
    const empty = toDXF(createDrawing({ units: "in" }).build());
    writeFileSync(join(dir, "sub.dxf"), empty);
    writeFileSync(join(dir, "attached.dxf"), empty);

    const childDrawing = createDrawing({ units: "in" });
    childDrawing.xref("SUB", "sub.dwg", { attach: false });
    childDrawing.insert("SUB", [0, 0]);
    childDrawing.xref("ATTACHED", "attached.dwg", { attach: true });
    childDrawing.insert("ATTACHED", [1, 0]);
    writeFileSync(
      join(dir, "child.dxf"),
      toDXF(childDrawing.build())
        .replace("sub.dwg", "sub.dxf")
        .replace("attached.dwg", "attached.dxf"),
    );

    const hostDrawing = createDrawing({ units: "in" });
    hostDrawing.xref("CHILD", "child.dwg", { attach: true });
    hostDrawing.insert("CHILD", [0, 0]);
    hostDrawing.xref("TOP", "sub.dwg", { attach: false });
    hostDrawing.insert("TOP", [1, 0]);
    const host = join(dir, "host.dxf");
    writeFileSync(
      host,
      toDXF(hostDrawing.build()).replace("child.dwg", "child.dxf").replace("sub.dwg", "sub.dxf"),
    );

    const xrefs = await walkXrefs(
      host,
      await readDXF(readFileSync(host)),
      layerKey,
      async ({ found }) => ({ read: await readDXF(readFileSync(found)) }),
      () => {},
    );

    assert.deepEqual(Object.keys(xrefs).sort(), ["ATTACHED", "CHILD", "TOP"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("xrefDeadline keeps 30 s or a quarter of the edit's time for the edit and its checks", () => {
  const deadline = 1_000_000;

  assert.equal(xrefDeadline(deadline, 20_000), deadline - 30_000);
  assert.equal(xrefDeadline(deadline, 60_000), deadline - 30_000);
  assert.equal(xrefDeadline(deadline, 120_000), deadline - 30_000);
  assert.equal(xrefDeadline(deadline, 200_000), deadline - 50_000);
});

test("editXrefs caps one read at 120 s and skips the reads the shared deadline reaches", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-xref-deadline-")));
  const realNow = Date.now;

  try {
    const d = createDrawing({ units: "in" });

    for (const name of ["A", "B", "C"]) {
      d.xref(name, `${name.toLowerCase()}.dwg`, { attach: true });
      d.insert(name, [0, 0]);
      writeFileSync(join(dir, `${name.toLowerCase()}.dxf`), "0\nEOF\n");
    }

    // The builder names only DWGs, which a test cannot read, so the paths are made the DXFs'.
    const bytes = toDXF(d.build())
      .replace("a.dwg", "a.dxf")
      .replace("b.dwg", "b.dxf")
      .replace("c.dwg", "c.dxf");

    const host = join(dir, "host.dxf");
    writeFileSync(host, bytes);

    let now = 1_000_000;
    Date.now = () => now;

    const timeouts: number[] = [];
    const outOfTime: string[] = [];

    const cache: Pick<ReadCache, "read"> = {
      read: async (file, _reader, limits = {}) => {
        const ms = limits.timeoutMs;

        if (ms === undefined) throw new Error("the read was given no timeout");
        timeouts.push(ms);
        now += ms;

        return {
          file,
          reader: { name: "test-reader", version: "1.0.0" },
          skipped: `the read took longer than ${ms / 1000} s, and was ended`,
        };
      },
    };

    class Refusal extends Error {}

    const xrefs = await editXrefs(
      { layerKey, MOST_OWN_BLOCKS },
      host,
      await readDXF(readFileSync(host)),
      {
        cache,
        readerOf: () => null,
        ReaderRefusal: Refusal,
        deadline: now + 170_000,
        outOfTime: ({ name }) => outOfTime.push(name),
      },
    );

    assert.deepEqual(timeouts, [120_000, 50_000]);
    assert.deepEqual(outOfTime, ["B", "C"]);
    assert.deepEqual(Object.keys(xrefs), []);
  } finally {
    Date.now = realNow;
    rmSync(dir, { recursive: true, force: true });
  }
});
