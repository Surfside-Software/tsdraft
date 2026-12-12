// The command draws each sheet's title block with the sheet's own file name and layout.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { createDrawing, readDXF, toDXF } from "tsdraft";
import { mtextHandles, withFields } from "../../test/fields-dxf.ts";
import { FIELD_SAVED, FIELD_SPENT } from "../../src/read/fields.ts";
import { fieldsMove, SAVED_FIELD, SPENT_FIELD } from "../src/fields-preview.ts";
import { inScratch } from "./scratch.ts";

const temp = mkdtempSync(join(tmpdir(), "tsdraft-fields-"));

after(() => rmSync(temp, { recursive: true, force: true }));

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/** A folder of `tb.dxf`, a title block of fields, and `a-101.dxf`, which attaches it on two sheets. */
function sheets(dir = mkdtempSync(join(temp, "case-"))): string {
  const tb = createDrawing({ units: "in" });
  tb.paragraph("TB", { at: [2, 1], height: 0.2 });
  tb.paragraph("Sheet Model", { at: [2, 2], height: 0.2 });
  tb.paragraph("S 1", { at: [2, 3], height: 0.2 });
  const dxf = toDXF(tb.build());
  const handles = mtextHandles(dxf);

  writeFileSync(
    join(dir, "tb.dxf"),
    withFields(dxf, {
      [handles.get("TB")!]: {
        template: "%<\\_FldIdx 0>%",
        parts: [{ code: '\\AcVar Filename \\f "%tc1%fn2"', value: "TB", evaluation: 63 }],
      },
      [handles.get("Sheet Model")!]: {
        template: "Sheet %<\\_FldIdx 0>%",
        parts: [{ code: "\\AcDiesel $(substr,$(getvar,ctab),1)", value: "Model", evaluation: 63 }],
      },
      [handles.get("S 1")!]: {
        template: "S %<\\_FldIdx 0>%",
        parts: [{ code: "\\AcVar SaveDate", value: "1", evaluation: 63 }],
      },
    }),
  );

  const host = createDrawing({ units: "in" });
  host.xref("TB", "tb.dwg");
  host.line([0, 0], [10, 0]);

  for (const name of ["First", "Second"])
    host.layout(name, { paper: "ARCH D" }, () => host.insert("TB", [0, 0]));

  // The builder names only a DWG as an xref; the command also reads a DXF there.
  writeFileSync(join(dir, "a-101.dxf"), toDXF(host.build()).replace("tb.dwg", "tb.dxf"));

  return dir;
}

/** Renders `file` in `dir`, and checks each sheet's title block shows its names; the run. */
function rendered(dir: string, file: string, added?: string) {
  const out = mkdtempSync(join(temp, "out-"));

  const run = spawnSync(process.execPath, [cli, "render", file, "--out", out, "--width", "200"], {
    cwd: dir,
    encoding: "utf8",
    timeout: 120_000,
  });

  assert.equal(run.status, 0, run.stderr);
  const svgs = readdirSync(out).filter((f) => f.endsWith(".svg"));

  for (const name of ["First", "Second"]) {
    const found = svgs.find((f) => f.includes(name));
    assert.ok(found, JSON.stringify(svgs));
    const svg = readFileSync(join(out, found), "utf8");
    assert.ok(svg.includes(">A-101<") && svg.includes(`>Sheet ${name}<`), svg.slice(0, 300));

    if (added !== undefined) assert.ok(svg.includes(`>${added}<`));
  }

  return run;
}

test("render draws each layout with its own name and the host's file name in its title block", () => {
  const run = rendered(sheets(), "a-101.dxf");

  // SAFETY: render prints the JSON of a build, whose diagnostics have a message.
  const messages = (
    JSON.parse(run.stdout) as { diagnostics: { message: string }[] }
  ).diagnostics.map((d) => d.message);

  assert.ok(
    messages.includes(
      "The pictures draw the saved value of 1 field, which CAD programs may work out differently",
    ),
    JSON.stringify(messages),
  );
});

test("the preview of an edit of the host draws its sheets with the host's names", () =>
  // Inside the package, so the edit file's import finds this copy of tsdraft.
  inScratch(async (scratch) => {
    const dir = sheets(scratch);
    const bytes = readFileSync(join(dir, "a-101.dxf"));
    const read = await readDXF(bytes, { geometry: true });
    const line = read.model.entities!.find((e) => e.kind === "line")!.handle!;
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      [
        `import { editDrawing } from "tsdraft";`,
        `export default editDrawing({ file: "./a-101.dxf", sha256: ${JSON.stringify(sha256)}, name: "rev-1" }, (e) => {`,
        `  e.move([${JSON.stringify(line)}], { by: [1, 0] });`,
        `});`,
      ].join("\n"),
    );

    rendered(dir, "rev-1.edit.ts");
  }));

test("a model addition on a named sheet keeps each layout's fields beside the new text", () =>
  inScratch(async (dir) => {
    sheets(dir);
    const bytes = readFileSync(join(dir, "tb.dxf"));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(
      join(dir, "stamp.edit.ts"),
      [
        'import { editDrawing } from "tsdraft";',
        `export default editDrawing({ file: "./tb.dxf", sha256: "${sha}", name: "stamp",`,
        '  sheets: ["./a-101.dxf"] }, (e) => {',
        '  e.model(m => m.layer("STAMP", { color: 3 }, () =>',
        '    m.text([2, 5], "ISSUED", { height: 0.2 })));',
        "});",
      ].join("\n"),
    );
    rendered(dir, "stamp.edit.ts", "ISSUED");
  }));

test("the preview keeps fragments only while no picture ran out of its work on fields, and no text of fields is new", async () => {
  // The command's names of the notes are the core's.
  assert.equal(SAVED_FIELD, FIELD_SAVED);
  assert.equal(SPENT_FIELD, FIELD_SPENT);
  assert.ok(SPENT_FIELD.startsWith(SAVED_FIELD));

  const dir = sheets();
  const read = await readDXF(readFileSync(join(dir, "tb.dxf")), { geometry: true });
  const calm = { notes: { approximate: {} } };
  assert.equal(fieldsMove(calm, read, read), false);
  assert.equal(fieldsMove({ notes: { approximate: { [FIELD_SPENT]: 1 } } }, read, read), true);

  const texts = read.model.entities!;

  const moved = texts.map((e) =>
    e.kind === "mtext" ? { ...e, at: [e.at[0] + 1, e.at[1]] as const } : e,
  );

  const after = (entities: typeof texts): typeof read => ({
    ...read,
    model: { ...read.model, entities },
  });
  // A move keeps each text's fields; an erasure drops one.

  assert.equal(fieldsMove(calm, read, after(moved)), false);
  assert.equal(fieldsMove(calm, read, after(moved.slice(1))), false);

  // A copy of a text of fields holds its fields twice, which the source does not.
  const copied = texts.find((e) => e.kind === "mtext" && e.fieldText !== undefined)!;
  assert.equal(fieldsMove(calm, read, after([...texts, copied])), true);
});
