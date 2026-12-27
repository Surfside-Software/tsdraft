// Warm library calls on the permit set. Run with pnpm bench:io.
import drawing, { xrefs } from "../examples/plan-set/set.ts";
import {
  checkEditedCopy,
  dxfEditor,
  editDrawing,
  editDXF,
  readDXF,
  toDXF,
  toSVG,
} from "../src/index.ts";

async function measure(name: string, run: () => void): Promise<void> {
  await run();
  const times: number[] = [];

  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }

  times.sort((a, b) => a - b);
  console.log(`${name}: ${times[2]!.toFixed(1)} ms (median of 5)`);
}

const dxf = toDXF(drawing);

await measure("Write DXF", () => toDXF(drawing));

await measure("Read DXF with geometry", () => readDXF(dxf, { geometry: true }));

const bytes = new TextEncoder().encode(dxf);
const read = await dxfEditor.read(bytes);
const handle = read.model.entities?.[0]?.handle;

if (handle === undefined) throw new Error("The permit set needs an entity to move");

const edit = editDrawing({ file: "permit.dxf", sha256: read.sha256, name: "move" }, (e) =>
  e.move([handle], { by: [1, 2] }),
).build(read);

await measure("Move one DXF entity", () => editDXF(bytes, edit, read));

const copy = editDXF(bytes, edit, read);

await measure("Check the edited DXF", async () => {
  const checks = await checkEditedCopy(dxfEditor, bytes, read, edit, copy);

  for (const check of checks) if (!check.passed) throw new Error(check.problems.join("\n"));
});

await measure("Draw model space and all sheets as SVG", () => {
  toSVG(drawing, { xrefs });

  for (const sheet of drawing.layouts ?? []) toSVG(drawing, { xrefs, layout: sheet.name });
});
