import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import {
  createDrawing,
  layerKey,
  MOST_WINDOWS,
  readDXF,
  readPicture,
  sheetShows,
  toDXF,
  xrefAreas,
  type Drawing,
  type Point,
} from "tsdraft";
import { together, xrefParts, type XrefPart } from "../src/xref-areas.ts";
import { walkXrefs } from "../src/xref-reads.ts";
import { inScratch } from "./scratch.ts";
import { pngUnavailable, toPNG } from "../src/png.ts";

const tools = { layerKey, MOST_WINDOWS, xrefAreas };

test("a nested attachment is read through each parent and the sheet matches a whole read", () =>
  inScratch(async (dir) => {
    const save = (name: string, drawing: Drawing) => {
      const file = join(dir, name + ".dxf");
      writeFileSync(file, toDXF(drawing).replaceAll(".dwg", ".dxf"));

      return file;
    };

    const detail = createDrawing({ units: "in" });

    for (const x of [0, 50, 100, 200]) detail.line([x - 1, x / 100], [x + 1, x / 100]);

    for (let i = 0; i < 500; i++) detail.line([1000 + i, 0], [1000 + i, 1]);
    save("detail", detail.build());
    save("overlay", detail.build());

    const attach = (name: string, x: number, twice = false) => {
      const parent = createDrawing({ units: "in" });
      parent.xref("DETAIL", "detail.dwg", { attach: true }).insert("DETAIL", [x, 0]);

      if (twice) parent.insert("DETAIL", [x - 50, 0]);
      parent.xref("OVERLAY", "overlay.dwg", { attach: false }).insert("OVERLAY", [0, 0]);
      // This file's own viewport looks at the wrong end of the detail.
      parent.layout("Unused", { paper: "ARCH D" }, (s) =>
        s.viewport([1, 1], 4, 4, { center: [1250, 0], ratio: 1 }),
      );
      save(name, parent.build());
    };

    attach("west", -100, true);
    attach("east", -300);
    attach("far", -200);
    const bridge = createDrawing({ units: "in" });
    bridge.xref("FAR", "far.dwg", { attach: true }).insert("FAR", [0, 0]);
    save("bridge", bridge.build());
    const host = createDrawing({ units: "in" });
    host.xref("WEST", "west.dwg", { attach: true }).insert("WEST", [100, 0]);
    host.xref("EAST", "east.dwg", { attach: true }).insert("EAST", [200, 0]);
    host.xref("BRIDGE", "bridge.dwg", { attach: true }).insert("BRIDGE", [0, 0]);
    host.layout("Plan", { paper: "ARCH D" }, (s) =>
      s.viewport([2, 2], 10, 10, { center: [0, 0], ratio: 1 }),
    );
    const file = save("host", host.build());
    const read = await readDXF(readFileSync(file), { geometry: true });
    const requests: XrefPart[] = [];

    const load = (area: boolean, fail = false) =>
      walkXrefs(
        file,
        read,
        layerKey,
        async ({ name, found, depth }, part) => {
          if (part === null) return undefined;

          if (name === "DETAIL" && area) {
            if (fail && depth === 2) return undefined;
            requests.push(part);
          }

          return {
            read: await readDXF(readFileSync(found), {
              geometry: true,
              ...(part && { only: { areas: part } }),
            }),
          };
        },
        () => {},
        area ? tools : undefined,
      );

    const whole = await load(false);
    const region = await load(true);
    assert.equal(whole["DETAIL"]?.read.model.entities?.length, 504);
    assert.equal(region["DETAIL"]?.read.model.entities?.length, 4, JSON.stringify(requests));
    assert.equal(region["OVERLAY"], undefined);
    // Two children and three inserts share the first read. A third child
    // down a longer chain adds a fourth window without losing the first three.
    assert.deepEqual(
      requests.map((part) => part?.map(([[x]]) => x)),
      [
        [-5, 45, 95],
        [-5, 45, 95, 195],
      ],
    );

    // Each entry sees the same table. Stop a regression that walks all its
    // entries at every depth, instead of walking the inserts, before it hangs.
    const limited = (reads: typeof whole) => {
      let visits = 0;
      const table: typeof whole = Object.create(null);

      const shared = new Proxy(table, {
        ownKeys() {
          assert.ok(++visits < 100, "walked the shared table more than 99 times");

          return Reflect.ownKeys(table);
        },
      });

      for (const [name, entry] of Object.entries(reads)) table[name] = { ...entry, xrefs: shared };

      return shared;
    };

    const shown = sheetShows(read, "Plan", { xrefs: limited(region) })!;
    assert.equal(shown.entities.length, 4);
    assert.deepEqual(shown, sheetShows(read, "Plan", { xrefs: limited(whole) }));

    if (pngUnavailable() === null) {
      const sheet = async (xrefs: typeof whole) =>
        (await toPNG(readPicture(read, { layout: "Plan", xrefs }).svg, 960)).png;

      assert.deepEqual(await sheet(region), await sheet(whole));
    }

    const lost = await load(true, true);
    assert.equal(lost["DETAIL"], undefined);
  }));

test("a translated cycle stops at the first repeated drawing", () =>
  inScratch(async (dir) => {
    const make = (name: string) => {
      const drawing = createDrawing({ units: "in" });
      drawing.xref(name, name + ".dwg", { attach: true }).insert(name, [100, 0]);

      return drawing;
    };

    const save = (name: string, d: ReturnType<typeof make>) => {
      const path = join(dir, name + ".dxf");
      writeFileSync(path, toDXF(d.build()).replaceAll(".dwg", ".dxf"));

      return path;
    };

    save("A", make("B"));
    save("B", make("A"));
    const host = make("A");
    host.layout("Plan", { paper: "ARCH D" }, (s) =>
      s.viewport([2, 2], 10, 10, { center: [0, 0], ratio: 1 }),
    );
    const file = save("host", host);
    const reads: string[] = [];
    const read = (path: string) => readDXF(readFileSync(path), { geometry: true });

    await walkXrefs(
      file,
      await read(file),
      layerKey,
      async ({ name, found }) => {
        reads.push(name);

        return { read: await read(found) };
      },
      () => {},
      tools,
    );
    assert.deepEqual(reads, ["A", "B"]);
  }));

test("paper and blocks keep a whole read, outside clips and unplaced references need none", async () => {
  const d = createDrawing({ units: "in" });
  d.xref("BORDER", "border.dwg", { attach: true });
  d.xref("NESTED", "nested.dwg", { attach: true });
  d.xref("UNUSED", "unused.dwg", { attach: true });
  d.xref("CLIPPED", "clipped.dwg", { attach: true }).insert("CLIPPED", [0, 0]);
  d.block("STOREY", {}, () => d.insert("NESTED", [0, 0]));
  d.insert("STOREY", [0, 0]);
  d.layout("Plan", { paper: "ARCH D" }, (s) => {
    d.insert("BORDER", [0, 0]);
    s.viewport([2, 2], 4, 4, { center: [50, 50], ratio: 1 });
  });
  const read = await readDXF(toDXF(d.build()), { geometry: true });

  const outline = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] satisfies Point[];

  const clipped = {
    ...read,
    model: {
      ...read.model,
      entities: read.model.entities!.map((e) =>
        e.kind === "insert" && e.block === "CLIPPED" ? { ...e, clip: { outline } } : e,
      ),
    },
  };

  const part = xrefParts(tools, clipped);
  assert.equal(part("border"), undefined);
  assert.equal(part("NESTED"), undefined);
  assert.equal(part("UNUSED"), null);
  assert.equal(part("Clipped"), null);
  // A nested reference shows only its parent's model. Ignore the paper insert here.
  assert.equal(
    xrefParts(tools, clipped, [
      [
        [48, 48],
        [52, 52],
      ],
    ])("BORDER"),
    null,
  );
});

test("fold a union past the reader's limit into one enclosing window and reuse covered windows", () => {
  const a = [
    [
      [0, 0],
      [5, 10],
    ],
  ] satisfies [Point, Point][];

  const b = [
    [
      [1, 2],
      [3, 4],
    ],
  ] satisfies [Point, Point][];

  const c = [
    [
      [-5, -10],
      [-3, 12],
    ],
  ] satisfies [Point, Point][];

  assert.equal(together(a, b, 2), a);
  const full = [...a, ...c];
  assert.equal(together(full, b, 2), full);
  assert.deepEqual(together(a, c, 1), [
    [
      [-5, -10],
      [5, 12],
    ],
  ]);
  assert.equal(together(a, undefined, 2), undefined);
  assert.equal(together(null, a, 2), a);
});
