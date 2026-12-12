// How deep the command reads a read file's xrefs.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createDrawing,
  layerKey,
  MOST_OWN_BLOCKS,
  readDXF,
  toDXF,
  XREF_DEPTH,
  type ReadOptions,
} from "tsdraft";
import type { ReadCache } from "../src/read-cache.ts";
import {
  editXrefs,
  readShown,
  sheetHint,
  walkXrefs,
  xrefDeadline,
  XREFS_DEEP,
} from "../src/xref-reads.ts";

test("a partial edit suggests blocks to the sheet reader without supplying its geometry", async () => {
  const d = createDrawing({ units: "in" });
  d.block("MARK", {}, () => d.line([0, 0], [1, 1]));
  d.insert("MARK", [0, 0]);
  d.line([100, 100], [101, 101]);
  d.layout("Detail", { paper: "ARCH D" }, (s) =>
    s.viewport([1, 1], 6, 6, { center: [0, 0], ratio: 1 }),
  );
  const bytes = toDXF(d.build());

  const only = {
    areas: [
      [
        [0, 0],
        [1, 1],
      ],
    ],
  } as const;

  const part = await readDXF(bytes, { geometry: true, only });
  const mark = part.blocks.find((b) => b.name === "MARK")!;
  const missing = { ...part, blocks: [{ ...mark, entities: [], other: { "past the limit": 1 } }] };
  const hint = sheetHint(missing, MOST_OWN_BLOCKS);
  assert.ok(hint && hint !== "whole");
  assert.deepEqual(hint, { layouts: ["Detail"], blocks: [mark.handle] });
  assert.equal(sheetHint(missing, 0), undefined);
  assert.equal(sheetHint(part, MOST_OWN_BLOCKS), undefined);

  const areas = {
    areas: [
      [
        [100, 100],
        [101, 101],
      ],
    ],
  } as const;

  for (const options of [{ geometry: true }, { geometry: true, only: areas }]) {
    const requests: ReadOptions[] = [];

    const got = await readShown(
      { MOST_OWN_BLOCKS },
      async (ask) => {
        requests.push(ask);

        return { read: await readDXF(bytes, ask) };
      },
      options,
      ["FF"],
      { ...hint, ...areas },
    );

    assert.deepEqual(requests, [
      {
        geometry: true,
        olePictures: true,
        only: { layouts: ["Detail"], ...areas },
        blocks: ["FF", mark.handle],
      },
    ]);
    assert.ok("read" in got);
    assert.equal(got.read.blocks.find((b) => b.name === "MARK")!.entities.length, 1);

    const separate = await readDXF(bytes, {
      geometry: true,
      only: options.only ?? { layouts: ["Detail"] },
    });

    assert.deepEqual(got.read.only, separate.only);
    assert.deepEqual(got.read.model.entities, separate.model.entities);
    assert.equal(got.read.model.other?.["outside what was read"], 1);
    assert.deepEqual(got.read.layouts, separate.layouts);
    assert.equal(got.read.model.entities?.length, 1);
  }
});

test("an edited attachment shares a complete read but keeps only its own window", async () => {
  const d = createDrawing({ units: "in" });
  d.line([0, 0], [1, 1]);
  d.line([100, 100], [101, 101]);
  const bytes = toDXF(d.build());
  const whole = await readDXF(bytes, { geometry: true });
  const hint = sheetHint(whole, MOST_OWN_BLOCKS);
  assert.equal(hint, "whole");

  const only = {
    areas: [
      [
        [0, 0],
        [1, 1],
      ],
    ],
  } as const;

  const part = await readDXF(bytes, { geometry: true, only });
  const over = { ...whole, model: { ...whole.model, other: { "past the limit": 1 } } };
  const lost = { ...whole, otherFields: { "field text past the limit": 1 } };
  assert.equal(sheetHint(over, MOST_OWN_BLOCKS), undefined);

  for (const first of [whole, over, part, lost]) {
    const requests: ReadOptions[] = [];

    const result = await readShown(
      { MOST_OWN_BLOCKS },
      async (ask) => {
        requests.push(ask);

        return { read: ask.only === undefined ? first : part };
      },
      { geometry: true, only },
      ["FF"],
      hint,
    );

    assert.ok("read" in result);
    assert.deepEqual(result.read.only, part.only);
    assert.deepEqual(result.read.model.entities, part.model.entities);
    assert.equal(result.read.model.entities?.length, 1);
    assert.equal(whole.model.entities?.length, 2);
    const same = { geometry: true, olePictures: true, blocks: ["FF"] };
    assert.deepEqual(requests, first === whole ? [same] : [same, { ...same, only }]);
  }
});

test("a missed layout, refusal, missing block or capped model falls back to a fresh read", async () => {
  const d = createDrawing({ units: "in" });
  d.block("MARK", {}, () => d.line([0, 0], [1, 1]));
  d.insert("MARK", [0, 0]);

  for (const name of ["A", "B"])
    d.layout(name, { paper: "ARCH D" }, (s) =>
      s.viewport([1, 1], 6, 6, { center: [0, 0], ratio: 1 }),
    );
  const bytes = toDXF(d.build());
  const whole = await readDXF(bytes, { geometry: true });
  const part = await readDXF(bytes, { geometry: true, only: { layouts: ["A"] } });
  const hint = { layouts: ["A"], blocks: ["A1"] };

  const missed = {
    ...whole,
    blocks: whole.blocks.map((b) => ({ ...b, entities: [], other: { "past the limit": 1 } })),
  };

  const full = { ...whole, model: { ...whole.model, other: { "past the limit": 1 } } };

  for (const first of [{ read: part }, { skipped: "gone" }, { read: missed }, { read: full }]) {
    const requests: ReadOptions[] = [];

    const got = await readShown(
      { MOST_OWN_BLOCKS },
      async (ask) => {
        requests.push(ask);

        return requests.length === 1 ? first : { read: whole };
      },
      { geometry: true },
      ["F"],
      hint,
    );

    assert.ok("read" in got && got.read === whole);
    assert.deepEqual(requests, [
      { geometry: true, olePictures: true, only: { layouts: ["A"] }, blocks: ["F", "A1"] },
      { geometry: true, olePictures: true, blocks: ["F"] },
    ]);
  }
});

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
