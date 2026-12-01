// A mirror through `tsdraft write`: a door's hand changed in place and a door's mirror copied beside
// it pass all five checks of the job, the changed sheet drawn among them, and the copy reads with
// each door's attributes readable.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createDrawing, readDXF, toDXF, type ReadInsert } from "tsdraft";
import { inScratch } from "./scratch.ts";

const root = join(import.meta.dirname, "..");

test("write mirrors a door in place and copies another's mirror, with all five checks passed", () =>
  inScratch(async (dir) => {
    const d = createDrawing({ units: "in" });
    d.textStyle({ name: "TAGS", font: "romans.shx" });
    d.block("DOOR", {}, () => {
      d.line([0, 0], [0, 36]);
      d.arc([0, 0], 36, 0, 90);
      d.attribute("TAG", [6, -8], { value: "D1", height: 4, style: "TAGS" });
      d.attribute("NUM", [18, 14], { value: "101", height: 3, style: "TAGS", align: "center" });
    });
    d.layer("A-DOOR", { color: 2 }, () => {
      d.insert("DOOR", [0, 0], { id: "door-1", attributes: { TAG: "D7" } });
      d.insert("DOOR", [100, 0], { id: "door-2" });
    });
    d.layout("Sheet", { paper: "ARCH D" }, (l) => {
      l.viewport([2, 2], 20, 16, { center: [100, 20], ratio: 24 });
    });
    const plan = toDXF(d.build());
    writeFileSync(join(dir, "plan.dxf"), plan);
    const read = await readDXF(plan, { geometry: true });
    const [one, two] = read.model.entities!.map((e) => e.handle!);
    const sha = createHash("sha256").update(plan).digest("hex");

    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      [
        `import { editDrawing } from "tsdraft";`,
        `export default editDrawing({ file: "./plan.dxf", sha256: "${sha}", name: "rev-1" }, (e) => {`,
        `  e.mirror(["${one}"], [[0, 0], [0, 1]]);`,
        `  e.copy(["${two}"], { mirror: [[0, -20], [1, -20]] });`,
        `});`,
      ].join("\n"),
    );

    const done = spawnSync(process.execPath, [join(root, "src/cli.ts"), "write", "rev-1.edit.ts"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 120_000,
    });

    const json = JSON.parse(done.stdout);
    assert.equal(done.status, 0, done.stdout);
    const checks: { check: string; passed: boolean; sheets?: unknown[] }[] = json.files[0].checks;
    assert.deepEqual(
      checks.map((c) => [c.check, c.passed]),
      [
        ["read-back", true],
        ["structure", true],
        ["before-after", true],
        ["lint", true],
        ["sheets", true],
      ],
    );
    assert.equal(checks.at(-1)!.sheets!.length, 1);

    const back = await readDXF(readFileSync(join(dir, "out/plan.dxf"), "latin1"), {
      geometry: true,
    });

    const inserts = back.model.entities!.filter((e): e is ReadInsert => e.kind === "insert");
    assert.deepEqual(
      inserts.map((i) => [i.handle === one, i.scale, i.rotation]),
      [
        [true, [-1, 1], 0],
        [false, [1, 1], 0],
        [false, [-1, 1], 180],
      ],
    );
    assert.ok(inserts.every((i) => i.attributes!.every((a) => !a.backward && !a.upsideDown)));
  }));
