import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILT_IN_STANDARD,
  createDrawing,
  lint,
  readDXF,
  toDXF,
  DrawingBuilder,
} from "../src/index.ts";

const fence = { name: "Fence", pattern: [1, -1] } as const;
const pipe = { name: "PIPE", pattern: [4, -1] } as const;

test("a chain preserves methods of the caller's own builder", () => {
  class Plan extends DrawingBuilder {
    sign() {
      return this.text([0, 0], "PLAN");
    }
  }

  const plan = new Plan();
  const defined = plan.linetype(fence).linetype(pipe);
  assert.equal(defined, plan);
  defined.layer("Pipework", { linetype: "pipe" }).sign();
  assert.equal(plan.build().entities.length, 1);
});

test("names at creation and in chained definitions work on a layer and an entity", async () => {
  const d = createDrawing({ units: "ft", linetypes: [fence, { name: "Top", pattern: [2, -1] }] })
    .linetype(pipe)
    .linetype({ name: "LOW", pattern: [3, -1] });

  d.layer("A", { linetype: "FENCE" });
  d.layer("B", { linetype: "pipe" });
  d.layer("C", { linetype: "tOp" });
  d.layer("D", { linetype: "hidden" });
  d.line([0, 0], [1, 0], { linetype: "low" }).circle([0, 0], 1, { linetype: "FeNcE" });
  // @ts-expect-error: this name is neither declared nor supplied by the library.
  assert.throws(() => d.layer("E", { linetype: "Piipes" }), /not defined/);
  // @ts-expect-error: a declaration does not make ByBlock a layer linetype.
  assert.throws(() => d.layer("F", { linetype: "ByBlock" }), /ByBlock/);
  const built = d.build();
  assert.deepEqual(lint(built), []);
  assert.deepEqual(
    built.linetypes?.map((l) => l.name),
    ["Fence", "Top", "PIPE", "LOW", "HIDDEN"],
  );
  const read = await readDXF(toDXF(built));
  assert.deepEqual(
    read.layers.filter((l) => ["A", "B", "C", "D"].includes(l.name)).map((l) => l.linetype),
    ["Fence", "PIPE", "Top", "HIDDEN"],
  );
  const draw = (b: DrawingBuilder) => b.line([0, 0], [0, 1]);
  draw(d);
});

test("a layer and its type use one CAD name key for sigma and accented letters", () => {
  const d = createDrawing({
    linetypes: [
      { name: "ΟΔΟΣ", pattern: [1, -1] },
      { name: "Ÿ", pattern: [1, -2] },
      { name: "ÉTAGE", pattern: [2, -1] },
    ],
  });

  d.layer("A", { linetype: "οδοσ" });
  d.layer("B", { linetype: "étage" });
  // @ts-expect-error: a final sigma and a capital sigma have different keys.
  assert.throws(() => d.layer("C", { linetype: "οδος" }), /not defined/);
  // @ts-expect-error: this capital is outside the table that folds layer names.
  assert.throws(() => d.layer("C", { linetype: "ÿ" }), /not defined/);
});

test("definitions are checked in order at creation and keep the first spelling", () => {
  const d = createDrawing({ linetypes: [fence, { name: "FENCE", pattern: [2, -2] }] });
  assert.deepEqual(d.build().linetypes, [{ name: "Fence", description: "", pattern: [2, -2] }]);
  // @ts-expect-error: one length cannot make a linetype.
  assert.throws(() => createDrawing({ linetypes: [{ name: "ODD", pattern: [1] }] }), /2 to 12/);
  assert.throws(
    // @ts-expect-error: Continuous cannot be redefined.
    () => createDrawing({ linetypes: [{ name: "Continuous", pattern: [] }] }),
    /in every/,
  );
  assert.throws(
    // @ts-expect-error: a standard supplies all linetypes.
    () => createDrawing({ standard: BUILT_IN_STANDARD, linetypes: [pipe] }),
    /defines none/,
  );
  // @ts-expect-error: R12 has no custom linetypes.
  assert.throws(() => createDrawing({ dxf: "R12", linetypes: [pipe] }), /R12/);
  // @ts-expect-error: each entry is a definition.
  assert.throws(() => createDrawing({ linetypes: [null] }), /definition/);
  // @ts-expect-error: use a list even for one definition.
  assert.throws(() => createDrawing({ linetypes: pipe }), /array of definitions/);
});

test("a dynamic name cannot authorize other literals, and an unchained definition is local", () => {
  const name: string = "DRAIN";
  const d = createDrawing({ linetypes: [{ name, pattern: [3, -2] }, fence] });
  d.layer("A", { linetype: name });
  d.layer("B", { linetype: "fence" });
  // @ts-expect-error: one name typed as string cannot make any literal valid.
  assert.throws(() => d.layer("C", { linetype: "other" }), /not defined/);
  const later = d.linetype(pipe);
  later.layer("C", { linetype: "Pipe" });
  // @ts-expect-error: an earlier reference does not know the new name.
  d.layer("D", { linetype: "Pipe" });
  const unrelated = createDrawing();
  // @ts-expect-error: a different drawing does not have this linetype.
  assert.throws(() => unrelated.layer("E", { linetype: "Pipe" }), /not defined/);
});
