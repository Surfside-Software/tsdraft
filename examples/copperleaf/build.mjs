import drawing from "./Civil.mts";
import { exteriorCuts } from "./ref/Copperleaf/plan.mts";
import { openingsFor } from "./ref/Copperleaf/exterior.mts";
import { validateStructure } from "./structure/plot.mjs";
import { checkLinks } from "./links.mjs";
import { nameBookmarks } from "./bookmarks.mjs";
import results from "./structure/results.json" with { type: "json" };
import basis from "./structure/basis.json" with { type: "json" };
assert.deepEqual(
  basis,
  results.assumptions,
  "Use matching structural inputs and calculation snapshots",
);
import { lint, toDXF, toPDF, inspectText, inspectDimensions, readDXF } from "tsdraft";
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("checks", { recursive: true });
const errors = lint(drawing);
console.log("Lint", errors.length, errors.slice(0, 3));
assert.equal(errors.length, 0);
const navigation = checkLinks(drawing);
console.log(
  "Links",
  drawing.layouts.reduce((n, layout) => n + (layout.links?.length ?? 0), 0),
  "detail and text references",
  navigation.set.length,
  "civil windows",
  navigation.civil.length,
);
const raw = toDXF(drawing);
const read = await readDXF(raw);
console.log(
  "DXF readback",
  read.layouts.map((l) => l.name),
  read.layers.length,
  read.blocks.length,
  read.unread,
);
assert.deepEqual(
  read.layouts.map((l) => l.name),
  [
    "G-1",
    "C-1",
    "C-2",
    "C-3",
    "C-4",
    "C-5",
    "C-6",
    "C-7",
    "B-1",
    "B-2",
    "B-3",
    "B-4",
    "B-5",
    "B-6",
    "S-1",
    "S-2",
    "S-3",
    "S-4",
    "S-5",
    "S-6",
    "S-7",
    "S-8",
    "S-9",
    "S-10",
    "S-11","M-1","E-1","P-1","P-2",
  ],
);
assert.ok(
  drawing.layouts.every((layout) => layout.plotStyle === "acad.ctb"),
  "Preserve assigned lineweights on each sheet",
);
for (const v of Object.values(read.unread)) assert.deepEqual(Object.keys(v), []);
// Verify the exported block outlines against B-1, independently of the
// elevation transform. Distances here are full-size model feet.
const near = (a, b) => Math.abs(a - b) < 1e-6;
const views = [
  ["EAST", 56, (t) => t, 7],
  ["WEST", 56, (t) => 56 - t, 5],
  ["NORTH", 48, (t) => 12 + t, 4],
  ["SOUTH", 48, (t) => 36 - t, 5],
];
for (const [i, [face, width, u, count]] of views.entries()) {
  const name = "EXTERIOR " + face;
  const viewport = read.layouts[12 + Math.floor(i / 2)].viewports[i % 2];
  const insert = read.model.census.inserts.find((v) => v.block === name);
  assert.deepEqual(insert.scale, [1, 1]);
  assert.equal(viewport.twist, 0);
  assert.ok(near(viewport.ratio, 3 / 8) && near(viewport.height / viewport.viewHeight, 3 / 8));
  assert.deepEqual(viewport.viewCenter, [insert.at[0] + width / 2, insert.at[1] + 10.5]);
  const outlines = read.blocks
    .find((b) => b.name === name)
    .entities.filter((e) => e.kind === "polyline" && e.closed);
  const hasRect = (a, z, b, t) =>
    outlines.some(
      (e) =>
        e.points.length === 4 &&
        e.points.every(([x, y], i) => near(x, [a, b, b, a][i]) && near(y, [z, z, t, t][i])),
    );
  const start = face === "NORTH" ? 12 : 0;
  assert.ok(hasRect(start, -2, face === "SOUTH" ? 36 : width, 0), face + " floor datum");
  assert.ok(
    outlines.some((e) => e.points.some(([, z]) => near(z, 21))),
    face + " main ridge",
  );
  const cuts = exteriorCuts
    .filter((c) => c.face === face)
    .sort((a, b) => u((a.a + a.b) / 2) - u((b.a + b.b) / 2));
  assert.equal(cuts.length, count);
  for (const [j, c] of cuts.entries()) {
    const a = Math.min(u(c.a), u(c.b)),
      b = Math.max(u(c.a), u(c.b));
    const o = openingsFor(face)[j];
    assert.ok(near(o.left, a) && near(o.width, b - a), face + " opening " + j);
    const units = o.door ? 1 : Math.ceil((b - a) / 3.4);
    const step = (b - a) / units;
    for (let k = 0; k < units; k++) {
      assert.ok(
        hasRect(a + k * step, o.room === "SIDELIGHT" ? 0 : o.sill, a + (k + 1) * step, o.head),
        face + " frame " + j,
      );
    }
  }
}
console.log("DXF projection checks passed for 4 views and", exteriorCuts.length, "openings");
validateStructure(read);
const civilScales = [];
for (const [index, feet] of [
  [1, 12],
  [2, 10],
  [3, 10],
  [5, 4],
]) {
  const layout = read.layouts[index];
  assert.equal(layout.viewports.length, index === 2 ? 2 : 1);
  if (index === 2) {
    const issue = layout.viewports[1];
    const source = drawing.layouts[index].viewports[1];
    assert(near(issue.ratio, 0.25) && near(issue.viewHeight / issue.height, 4));
    assert.equal(source.ratio, 48);
    assert(!issue.frozenLayers.includes("C-YARD-DTL"));
    assert.deepEqual(issue.frozenLayers.slice().sort(), source.frozenLayers.slice().sort());
    assert(layout.viewports[0].frozenLayers.includes("C-YARD-DTL"));
    civilScales.push(["C-2 north yard", issue.ratio, 4, issue.frozenLayers.length]);
  }
  const v = layout.viewports[0];
  console.log(
    "Site viewport",
    layout.name,
    v.ratio,
    v.viewHeight / v.height,
    v.frozenLayers?.length,
  );
  assert(near(v.height / v.viewHeight, 1 / feet));
  const original = drawing.layouts[index].viewports[0];
  assert.equal(original.ratio, 12 * feet);
  assert(near(v.ratio, 1 / feet));
  assert.deepEqual(v.frozenLayers.slice().sort(), original.frozenLayers.slice().sort());
  civilScales.push([layout.name, v.ratio, v.viewHeight / v.height, v.frozenLayers?.length]);
}
writeFileSync(
  "checks/cad.json",
  JSON.stringify(
    {
      layouts: read.layouts.map((l) => l.name),
      layers: read.layers.length,
      blocks: read.blocks.length,
      scales: civilScales,
      unread: read.unread,
    },
    null,
    2,
  ),
);

// A chain can retain a valid length after its witness loses contact.
const witnesses = inspectDimensions(drawing);
assert.deepEqual(witnesses, [], "Reattach each dimension to its plotted feature");
const issues = drawing.layouts.flatMap((layout) => {
  const frozen = layout.viewports[0]?.frozenLayers ?? [];
  return inspectText({
    ...drawing,
    layouts: [layout],
    entities: !/^C-[1235]$/.test(layout.name)
      ? []
      : drawing.entities.filter((e) => !frozen.includes(e.layer)),
  }).map((e) => ({ ...e, sheet: layout.name }));
});
writeFileSync("checks/text.json", JSON.stringify(issues, null, 2));
console.log("Text flags", issues.length, issues.filter((i) => i.layout).length);
assert.equal(issues.length, 0);
writeFileSync("Copperleaf-Site.dxf", raw);
const bytes = await nameBookmarks(
  toPDF(drawing, {
    deflate: deflateSync,
    title:
      "Copperleaf Bungalow | Issue 13 | Coordinated dwelling study | Sample lot, Port Charlotte, FL",
  }),
);
writeFileSync("checks/navigation.json", JSON.stringify(navigation));
writeFileSync("Copperleaf-Site.pdf", bytes);
