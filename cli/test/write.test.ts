// `tsdraft write`: an edited copy of each file the edit files name, under the out folder at the
// source's path from the job's root, written only once the checks of every job pass; a stale hash
// refused, a lock beside the source a warning, and the source never written.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import sheet from "../../examples/site-plan.ts";
import { createDrawing, readDWG, toDWG, toDXF } from "../../src/index.ts";
import { inScratch } from "./scratch.ts";
import { timeLimit } from "../../test/time-limit.ts";

const root = join(import.meta.dirname, "..");

function write(cwd: string, ...args: string[]) {
  const run = spawnSync(process.execPath, [join(root, "src/cli.ts"), "write", ...args], {
    cwd,
    encoding: "utf8",
    timeout: 120_000,
  });

  return {
    status: run.status,
    stderr: run.stderr,
    job: run.stdout ? JSON.parse(run.stdout) : undefined,
  };
}

const editFile = (file: string, sha256: string, name = "rev-1") =>
  `import { editDrawing } from "tsdraft";\n` +
  `export default editDrawing({ file: ${JSON.stringify(file)}, sha256: ${JSON.stringify(sha256)}, name: ${JSON.stringify(name)} });\n`;

test("write makes the edited copy of a DXF under out, at its path from the root, and leaves the source", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(join(dir, "project/1_Model"), { recursive: true });
    mkdirSync(join(dir, "project/edits"), { recursive: true });
    const source = join(dir, "project/1_Model/PLAN.dxf");
    writeFileSync(source, bytes);
    writeFileSync(join(dir, "project/edits/rev-1.edit.ts"), editFile("../1_Model/PLAN.dxf", sha));
    const { status, job } = write(join(dir, "project/edits"), "rev-1.edit.ts");
    assert.equal(status, 0, JSON.stringify(job));
    const [file] = job.files;
    assert.equal(file.written, true);
    assert.equal(job.root, join(dir, "project/1_Model"));
    assert.equal(file.copy, join(dir, "project/edits/out/PLAN.dxf"));
    assert.deepEqual(readFileSync(file.copy), bytes);
    assert.deepEqual(readFileSync(source), bytes);
    assert.deepEqual(
      file.checks.map((c: { check: string; passed: boolean }) => [c.check, c.passed]),
      [
        ["read-back", true],
        ["structure", true],
        ["before-after", true],
        ["lint", true],
        ["sheets", true],
      ],
    );
    // No temporary file is left beside the copy, and the record names the copy it wrote.
    assert.deepEqual(readdirSync(join(dir, "project/edits/out")).sort(), [
      ".tsdraft-write.json",
      "PLAN.dxf",
    ]);
    // A second run replaces its own copy; a copy a person changed, or a file it did not make,
    // it never replaces.
    assert.equal(write(join(dir, "project/edits"), "rev-1.edit.ts").status, 0);
    writeFileSync(file.copy, "a person's change");
    const changed = write(join(dir, "project/edits"), "rev-1.edit.ts");
    assert.equal(changed.status, 2);
    assert.match(changed.job.files[0].reason, /changed since a write made it/);
    assert.equal(readFileSync(file.copy, "utf8"), "a person's change");
    mkdirSync(join(dir, "elsewhere"));
    writeFileSync(join(dir, "elsewhere/PLAN.dxf"), "a firm's other drawing");

    const foreign = write(
      join(dir, "project/edits"),
      "rev-1.edit.ts",
      "--out",
      join(dir, "elsewhere"),
    );

    assert.equal(foreign.status, 2);
    assert.match(foreign.job.files[0].reason, /a write did not make/);
    assert.equal(readFileSync(join(dir, "elsewhere/PLAN.dxf"), "utf8"), "a firm's other drawing");

    // With --root and --out, the copy keeps the source's folders under the root.
    const again = write(
      join(dir, "project/edits"),
      "rev-1.edit.ts",
      "--root",
      join(dir, "project"),
      "--out",
      join(dir, "copies"),
    );

    assert.equal(again.status, 0);
    assert.equal(again.job.files[0].copy, join(dir, "copies/1_Model/PLAN.dxf"));
  });
});

test("write gives lintEdit's warnings in the diagnostics of a copy it made", async () => {
  await inScratch((dir) => {
    const d = createDrawing({ units: "ft" });
    d.paragraph("{\\fArial;FIRM}", { at: [0, 0], height: 1, width: 20 });
    d.paragraph("PLAIN", { at: [0, 10], height: 1, width: 20 });
    // The firm's own font, which FONTS does not hold, goes in after the builder.
    const bytes = Buffer.from(toDXF(d.build()).replace("{\\fArial;FIRM}", "{\\fFirm Hand;FIRM}"));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);

    writeFileSync(
      join(dir, "font.edit.ts"),
      `import { editDrawing } from "tsdraft";\n` +
        `export default editDrawing({ file: "PLAN.dxf", sha256: ${JSON.stringify(sha)}, name: "rev-1" }, (e, read) => {\n` +
        `  const plain = read.model.entities.find((x) => x.kind === "mtext" && x.value === "PLAIN");\n` +
        `  e.change(plain.handle, { text: "{\\\\fFirm Hand;NEW}" });\n` +
        `});\n`,
    );

    const { status, job } = write(dir, "font.edit.ts");
    assert.equal(status, 0, JSON.stringify(job));
    assert.equal(job.files[0].written, true);
    assert.deepEqual(
      job.files[0].diagnostics.map(
        (f: { severity: string; rule: string }) => `${f.severity} ${f.rule}`,
      ),
      ["warning edit-font"],
    );
  });
});

test("write keeps lintEdit's warnings in the diagnostics of a copy the writer refused after lint passed", async () => {
  await inScratch((dir) => {
    const d = createDrawing({ units: "ft" });
    d.paragraph("{\\fArial;FIRM}", { at: [0, 0], height: 1, width: 20 });
    d.paragraph("PLAIN", { at: [0, 10], height: 1, width: 20 });
    d.text([10, 5], "LOT 12", { height: 1, align: "right" });
    let dxf = toDXF(d.build()).replace("{\\fArial;FIRM}", "{\\fFirm Hand;FIRM}");
    // The right-justified text turned to face down, which the writer does not place again.
    const at = dxf.indexOf("LOT 12");
    const record = dxf.slice(dxf.lastIndexOf("TEXT", at), dxf.indexOf("AcDbText", at));

    dxf = dxf.replace(
      record,
      record
        .replace("\r\n10\r\n10\r\n", "\r\n10\r\n-10\r\n")
        .replace("\r\n11\r\n10\r\n", "\r\n11\r\n-10\r\n")
        .replace(
          "\r\n72\r\n2\r\n",
          "\r\n72\r\n2\r\n71\r\n2\r\n210\r\n0\r\n220\r\n0\r\n230\r\n-1\r\n",
        ),
    );

    const bytes = Buffer.from(dxf);
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);

    writeFileSync(
      join(dir, "font.edit.ts"),
      `import { editDrawing } from "tsdraft";\n` +
        `export default editDrawing({ file: "PLAN.dxf", sha256: ${JSON.stringify(sha)}, name: "rev-1" }, (e, read) => {\n` +
        `  const of = (kind, value) => read.model.entities.find((x) => x.kind === kind && x.value === value).handle;\n` +
        `  e.change(of("mtext", "PLAIN"), { text: "{\\\\fFirm Hand;NEW}" });\n` +
        `  e.change(of("text", "LOT 12"), { text: "LOT 123" });\n` +
        `});\n`,
    );

    const { status, job } = write(dir, "font.edit.ts");
    assert.equal(status, 2, JSON.stringify(job));
    const [file] = job.files;
    assert.equal(file.written, false);
    assert.match(file.reason, /seen from below/);
    assert.deepEqual(
      file.diagnostics.map((f: { severity: string; rule: string }) => `${f.severity} ${f.rule}`),
      ["warning edit-font"],
    );
    assert.equal(existsSync(join(dir, "out/PLAN.dxf")), false);
  });
});

test("write refuses a stale hash and writes nothing, and a lock is a warning", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "stale.edit.ts"), editFile("PLAN.dxf", "0".repeat(64)));
    const stale = write(dir, "stale.edit.ts");
    assert.equal(stale.status, 2);
    assert.equal(stale.job.files[0].written, false);
    assert.match(stale.job.files[0].reason, /changed after the edit was planned/);
    assert.equal(existsSync(join(dir, "out")), false);
    // A lock in any case beside the source.
    writeFileSync(join(dir, "plan.DWL"), "");
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "locked.edit.ts"), editFile("PLAN.dxf", sha));
    const locked = write(dir, "locked.edit.ts", "--out", join(dir, "copies"));
    assert.equal(locked.status, 0);
    assert.match(locked.job.files[0].warnings[0], /plan\.DWL beside the file/);
  });
});

test("write refuses an edit file that is not one, a second edit of a file, and a file no package edits", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "PLAN.dgn"), bytes);
    writeFileSync(join(dir, "a.edit.ts"), editFile("PLAN.dxf", sha, "a"));
    writeFileSync(join(dir, "b.edit.ts"), editFile("PLAN.dxf", sha, "b"));
    writeFileSync(join(dir, "c.edit.ts"), editFile("PLAN.dgn", sha, "c"));
    writeFileSync(join(dir, "d.edit.ts"), "export default 42;\n");

    const { status, job } = write(
      dir,
      "a.edit.ts",
      "b.edit.ts",
      "c.edit.ts",
      "d.edit.ts",
      "--out",
      join(dir, "copies"),
    );

    assert.equal(status, 2);
    const [a, b, c, d] = job.files;
    assert.equal(a.written, true);
    assert.match(b.reason, /edits the same file/);
    assert.match(c.reason, /^No installed package edits \.dgn files\. Looked at .* --reader /);
    assert.match(d.reason, /must be an edit file/);
  });
});

test("write edits a DWG with the core's own editor when no package reads DWG files", async () => {
  await inScratch(async (dir) => {
    const bytes = toDWG(sheet);
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dwg"), bytes);
    writeFileSync(join(dir, "a.edit.ts"), editFile("PLAN.dwg", sha, "a"));

    const { status, job } = write(dir, "a.edit.ts", "--out", join(dir, "copies"));

    assert.equal(status, 0, JSON.stringify(job));
    assert.equal(job.files[0].written, true);
    const copy = new Uint8Array(readFileSync(join(dir, "copies", "PLAN.dwg")));
    const [before, after] = await Promise.all([readDWG(bytes), readDWG(copy)]);
    assert.deepEqual(after.model.census, before.model.census);
  });
});

test("write refuses a DWG when --reader names a package that reads DWG files and edits none", async () => {
  await inScratch((dir) => {
    const bytes = toDWG(sheet);
    const sha = createHash("sha256").update(bytes).digest("hex");
    const reader = join(dir, "dwg-reader");
    mkdirSync(reader);
    writeFileSync(
      join(reader, "package.json"),
      JSON.stringify({ name: "dwg-reader", tsdraft: { readers: { ".dwg": "./read.js" } } }),
    );
    writeFileSync(join(dir, "PLAN.dwg"), bytes);
    writeFileSync(join(dir, "a.edit.ts"), editFile("PLAN.dwg", sha, "a"));

    const copies = join(dir, "copies");
    const { status, job } = write(dir, "a.edit.ts", "--reader", "./dwg-reader", "--out", copies);

    assert.equal(status, 2, JSON.stringify(job));
    assert.equal(job.files[0].written, false);
    assert.equal(job.files[0].reason, "--reader dwg-reader: it edits no .dwg files");
    assert.equal(existsSync(join(copies, "PLAN.dwg")), false);
  });
});

test("write never replaces the source through a link to its folder, and edits many files in turn", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(join(dir, "job/1_Model"), { recursive: true });
    mkdirSync(join(dir, "job/edits"), { recursive: true });
    const source = join(dir, "job/1_Model/PLAN.dxf");
    writeFileSync(source, bytes);
    const before = statSync(source).ino;
    symlinkSync(join(dir, "job/1_Model"), join(dir, "link"));
    writeFileSync(join(dir, "job/edits/e.edit.ts"), editFile("../1_Model/PLAN.dxf", sha));
    const linked = write(join(dir, "job/edits"), "e.edit.ts", "--out", join(dir, "link"));
    assert.equal(linked.status, 2);
    assert.match(
      linked.job.files[0].reason,
      /is the source itself, which a write never replaces: give --out <another folder>/,
    );
    assert.equal(statSync(source).ino, before);
    assert.deepEqual(readFileSync(source), bytes);
    // A copy that would land on another source of the job.
    mkdirSync(join(dir, "job/1_Model/staging"));
    const other = join(dir, "job/1_Model/staging/PLAN.dxf");
    writeFileSync(other, bytes);
    const otherBefore = statSync(other).ino;
    writeFileSync(
      join(dir, "job/edits/s.edit.ts"),
      editFile("../1_Model/staging/PLAN.dxf", sha, "s"),
    );

    const staged = write(
      join(dir, "job/edits"),
      "e.edit.ts",
      "s.edit.ts",
      "--out",
      join(dir, "job/1_Model/staging"),
    );

    assert.equal(staged.status, 2);
    assert.match(staged.job.files[0].reason, /a file of the job, which a write never replaces/);
    assert.equal(statSync(other).ino, otherBefore);
    // Twelve edit files of twelve sources, each written.
    const edits: string[] = [];

    for (let i = 0; i < 12; i++) {
      writeFileSync(join(dir, `job/1_Model/P${i}.dxf`), bytes);
      writeFileSync(
        join(dir, `job/edits/p${i}.edit.ts`),
        editFile(`../1_Model/P${i}.dxf`, sha, `p${i}`),
      );
      edits.push(`p${i}.edit.ts`);
    }

    const many = write(join(dir, "job/edits"), ...edits, "--out", join(dir, "many"));
    assert.equal(many.status, 0);
    assert.equal(many.job.files.filter((f: { written: boolean }) => f.written).length, 12);
    assert.deepEqual(
      readdirSync(join(dir, "many")).sort(),
      [".tsdraft-write.json", ...edits.map((_, i) => `P${i}.dxf`)].sort(),
    );
  });
});

test("write refuses an edit file that names other sheets when loaded again, and keeps its deadline", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "A-101.dxf"), bytes);
    // Each load names another sheet, by a count kept on the disk.
    writeFileSync(
      join(dir, "shifty.edit.ts"),
      `import { existsSync, writeFileSync } from "node:fs";\n` +
        `import { editDrawing } from "tsdraft";\n` +
        `const mark = new URL("./loaded", import.meta.url);\n` +
        `const again = existsSync(mark);\n` +
        `writeFileSync(mark, "");\n` +
        `export default editDrawing({ file: "PLAN.dxf", sha256: ${JSON.stringify(sha)}, name: "s", sheets: again ? ["copies/A-101.dxf"] : ["A-101.dxf"] });\n`,
    );
    const shifty = write(dir, "shifty.edit.ts", "--out", join(dir, "copies"));
    assert.equal(shifty.status, 2);
    assert.match(shifty.job.files[0].reason, /named other files the second time/);
    // Hold the pipes past the scaled limit. Stop as soon as inScratch removes the edit file.
    const hold = timeLimit(8_000);

    const helper = `
      const { existsSync } = require("node:fs");
      setInterval(() => { if (!existsSync(process.argv[1])) process.exit(); }, 100).unref();
      setTimeout(() => {}, ${hold});
    `;

    writeFileSync(
      join(dir, "slow.edit.ts"),
      `import { spawn } from "node:child_process";\n` +
        `import { editDrawing } from "tsdraft";\n` +
        `spawn(process.execPath, ["-e", ${JSON.stringify(helper)}, import.meta.filename], { stdio: "inherit" });\n` +
        `await new Promise((go) => setTimeout(go, ${hold}));\n` +
        `export default editDrawing({ file: "PLAN.dxf", sha256: ${JSON.stringify(sha)}, name: "slow" });\n`,
    );
    const started = Date.now();
    const slow = write(dir, "slow.edit.ts", "--timeout", "1000", "--out", join(dir, "slow"));
    assert.equal(slow.status, 2);
    assert.match(
      slow.job.files[0].reason,
      /^The edit's process took longer than 1 s, and was ended/,
    );
    assert.ok(Date.now() - started < timeLimit(6000), `${Date.now() - started} ms`);
  });
});

test("write's reasons for a malformed answer are grammatical", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);

    const attackEdit = (attack: string) =>
      `import { existsSync, writeFileSync, writeSync } from "node:fs";\n` +
      `const frame = (text) => { const json = Buffer.from(text); const head = Buffer.alloc(4); head.writeUInt32BE(json.length, 0); writeSync(3, head); writeSync(3, json); };\n` +
      attack +
      editFile("PLAN.dxf", sha);

    const cases: readonly (readonly [string, string, string])[] = [
      ["bad-json", `frame("not json");\n`, "The edit's process gave an answer that is not JSON"],
      [
        "long-message",
        `const head = Buffer.alloc(4);\n` +
          `head.writeUInt32BE(64 * 1024 * 1024 + 1, 0);\n` +
          `writeSync(3, head);\n`,
        "The edit's process sent a message past its limit",
      ],
      [
        "large-file",
        `const mark = new URL("./large-file-loaded", import.meta.url);\n` +
          `if (existsSync(mark)) {\n` +
          `  const answer = { kind: "done", bytes: 1024 * 1024 * 1024 + 1 };\n` +
          `  setImmediate(() => frame(JSON.stringify(answer)));\n` +
          `} else writeFileSync(mark, "");\n`,
        "The edit's process wrote a file over the limit of 1024 MB",
      ],
      ["exit", `process.exit(3);\n`, "The edit's process ended with exit code 3"],
    ];

    for (const [name, attack, reason] of cases) {
      const file = `${name}.edit.ts`;
      writeFileSync(join(dir, file), attackEdit(attack));
      const outcome = write(dir, file, "--out", join(dir, name));
      assert.equal(outcome.status, 2, JSON.stringify(outcome.job));
      assert.equal(outcome.job.files[0].reason, reason);
    }
  });
});

test("write needs an edit file, and its options go with it", () => {
  const run = spawnSync(process.execPath, [join(root, "src/cli.ts"), "write"], {
    encoding: "utf8",
  });

  assert.equal(run.status, 64);
  assert.match(run.stderr, /Give an edit file/);

  const misuse = spawnSync(
    process.execPath,
    [join(root, "src/cli.ts"), "render", "x.ts", "--root", "."],
    { encoding: "utf8" },
  );

  assert.equal(misuse.status, 64);

  // A flag of another command, as render refuses one.
  for (const [args, problem] of [
    [["write", "x.edit.ts", "--pdf"], /--pdf does not go with write/],
    [["write", "x.edit.ts", "--width", "800"], /--width does not go with write/],
    [["shows", "x.dxf", "--out", "o"], /--out does not go with shows/],
    [["shows", "x.dxf", "--timeout", "100"], /--timeout does not go with shows/],
    [["shows", "x.dxf", "y.dxf"], /shows takes one drawing file, not x\.dxf, y\.dxf/],
  ] as const) {
    const wrong = spawnSync(process.execPath, [join(root, "src/cli.ts"), ...args], {
      encoding: "utf8",
    });

    assert.equal(wrong.status, 64, args.join(" "));
    assert.match(wrong.stderr, problem);
  }
});

test("two writes into one out folder at once each keep their copy in its record", async () => {
  await inScratch(async (dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    const edits = join(dir, "job/edits");
    mkdirSync(edits, { recursive: true });
    writeFileSync(join(dir, "job/A.dxf"), bytes);
    writeFileSync(join(dir, "job/B.dxf"), bytes);
    // A's write reads the record, then waits to build its copy until B's write is done.
    const waiting = join(dir, "waiting");
    const go = join(dir, "go");
    writeFileSync(
      join(edits, "a.edit.ts"),
      [
        `import { existsSync, writeFileSync } from "node:fs";`,
        `const mark = new URL("./loaded", import.meta.url);`,
        `if (existsSync(mark)) {`,
        `  writeFileSync(${JSON.stringify(waiting)}, "");`,
        `  while (!existsSync(${JSON.stringify(go)})) await new Promise((r) => setTimeout(r, 50));`,
        `}`,
        `writeFileSync(mark, "");`,
        editFile("../A.dxf", sha, "a"),
      ].join("\n"),
    );
    writeFileSync(join(edits, "b.edit.ts"), editFile("../B.dxf", sha, "b"));

    const a = spawn(process.execPath, [join(root, "src/cli.ts"), "write", "a.edit.ts"], {
      cwd: edits,
    });

    let stdout = "";
    a.stdout.setEncoding("utf8").on("data", (text: string) => (stdout += text));
    const ended = new Promise<number | null>((done) => a.once("exit", done));

    try {
      const started = Date.now();

      while (!existsSync(waiting) && Date.now() - started < 60_000)
        await new Promise((r) => setTimeout(r, 50));
      assert.equal(existsSync(waiting), true);
      assert.equal(write(edits, "b.edit.ts").status, 0);
      writeFileSync(go, "");
      assert.equal(await ended, 0, stdout);
    } finally {
      a.kill("SIGKILL");
    }

    const record = JSON.parse(readFileSync(join(edits, "out/.tsdraft-write.json"), "utf8"));
    assert.deepEqual(Object.keys(record.copies).sort(), ["A.dxf", "B.dxf"]);
    // B's copy is still the write's to replace.
    assert.equal(write(edits, "b.edit.ts").status, 0);
  });
});

test("write takes no link at its record's path for a record", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(join(dir, "edits/out"), { recursive: true });
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "edits/rev-1.edit.ts"), editFile("../PLAN.dxf", sha));
    writeFileSync(join(dir, "record.json"), JSON.stringify({ copies: {} }));
    const record = join(dir, "edits/out/.tsdraft-write.json");
    symlinkSync("../../record.json", record);
    const { status, job } = write(join(dir, "edits"), "rev-1.edit.ts");
    assert.equal(status, 2);
    assert.match(job.files[0].reason, /is there and is no record of a write/);
    assert.equal(lstatSync(record).isSymbolicLink(), true);
    assert.equal(existsSync(join(dir, "edits/out/PLAN.dxf")), false);
  });
});

/** An edit file that counts its loads in `loads` beside it, and runs `head` with the count `n`. */
const countedEdit = (file: string, sha256: string, head: string) =>
  [
    `import { appendFileSync, existsSync, readFileSync } from "node:fs";`,
    `const mark = new URL("./loads", import.meta.url);`,
    `const n = existsSync(mark) ? readFileSync(mark, "utf8").length : 0;`,
    `appendFileSync(mark, "x");`,
    head,
    editFile(file, sha256),
  ].join("\n");

test("write edits the bytes of the file its process found, though another takes its path as it reads", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "OTHER.dxf"), toDXF(createDrawing({ units: "ft" }).build()));
    // On the load that edits, another file takes the source's path as the source is read.
    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      countedEdit(
        "PLAN.dxf",
        sha,
        [
          `import fs, { realpathSync, renameSync } from "node:fs";`,
          `import { syncBuiltinESMExports } from "node:module";`,
          `if (n === 1) {`,
          `  const source = realpathSync(new URL("./PLAN.dxf", import.meta.url));`,
          `  const read = fs.readFileSync;`,
          `  let swapped = false;`,
          `  fs.readFileSync = (file, ...rest) => {`,
          `    if (!swapped && (typeof file === "number" || file === source)) {`,
          `      swapped = true;`,
          `      renameSync(new URL("./OTHER.dxf", import.meta.url), source);`,
          `    }`,
          `    return read(file, ...rest);`,
          `  };`,
          `  syncBuiltinESMExports();`,
          `}`,
        ].join("\n"),
      ),
    );
    const { status, job } = write(dir, "rev-1.edit.ts");
    assert.equal(status, 0, JSON.stringify(job));
    assert.deepEqual(readFileSync(join(dir, "out/PLAN.dxf")), bytes);
  });
});

test("write never replaces the file its edit's process read, though a link led elsewhere at the first load", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "a.dxf"), bytes);
    symlinkSync("a.dxf", join(dir, "PLAN.dxf"));
    // A copy an earlier write made, with the source's bytes.
    mkdirSync(join(dir, "out"));
    writeFileSync(join(dir, "out/PLAN.dxf"), bytes);
    writeFileSync(
      join(dir, "out/.tsdraft-write.json"),
      JSON.stringify({ copies: { "PLAN.dxf": sha } }),
    );
    // The link leads to that copy from the load that edits.
    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      countedEdit(
        "PLAN.dxf",
        sha,
        [
          `import { symlinkSync, unlinkSync } from "node:fs";`,
          `const link = new URL("./PLAN.dxf", import.meta.url);`,
          `if (n === 1) { unlinkSync(link); symlinkSync("out/PLAN.dxf", link); }`,
        ].join("\n"),
      ),
    );
    const { status, job } = write(dir, "rev-1.edit.ts");
    assert.equal(status, 2, JSON.stringify(job));
    assert.match(job.files[0].reason, /out\/PLAN\.dxf is the source itself/);
  });
});

test("readRecord keeps only picture entries with a hash and a sheet", async () => {
  const { readRecord } = await import("../src/write.ts");

  await inScratch((dir) => {
    const picture = { sha256: "a".repeat(64), sheet: "plan.dxf" };
    writeFileSync(
      join(dir, ".tsdraft-write.json"),
      JSON.stringify({
        copies: {},
        pictures: {
          "valid.png": picture,
          "extra.png": { ...picture, extra: true },
          "missing.png": { sha256: picture.sha256 },
        },
      }),
    );
    assert.deepEqual(
      [...readRecord(dir).pictures],
      [["valid.png", { ...picture, sheet: join(dir, picture.sheet) }]],
    );
  });
});

test("the record read takes no link for a record, and the files kept hold the one a build found", async () => {
  const { keptFiles, reaches, readRecord } = await import("../src/write.ts");

  await inScratch((dir) => {
    const out = join(dir, "out");
    const record = JSON.stringify({ copies: { "PLAN.dxf": "a".repeat(64) } });
    mkdirSync(out);
    writeFileSync(join(dir, "record.json"), record);
    symlinkSync("../record.json", join(out, ".tsdraft-write.json"));
    assert.equal(readRecord(out).copies.size, 0);
    rmSync(join(out, ".tsdraft-write.json"));
    writeFileSync(join(out, ".tsdraft-write.json"), record);
    assert.equal(readRecord(out).copies.size, 1);

    // The build read a.dxf for PLAN.dxf, which leads to b.dxf now.
    writeFileSync(join(dir, "a.dxf"), "a");
    writeFileSync(join(dir, "b.dxf"), "b");
    symlinkSync("b.dxf", join(dir, "PLAN.dxf"));
    linkSync(join(dir, "a.dxf"), join(dir, "other-name.dxf"));
    const { dev, ino } = statSync(join(dir, "a.dxf"), { bigint: true });
    const found = { real: realpathSync(join(dir, "a.dxf")), file: `${dev}:${ino}` };
    const kept = keptFiles([join(dir, "PLAN.dxf")], { source: join(dir, "PLAN.dxf"), found });
    assert.equal(reaches(join(dir, "a.dxf"), kept), join(dir, "PLAN.dxf"));
    assert.equal(reaches(join(dir, "other-name.dxf"), kept), join(dir, "PLAN.dxf"));
    assert.equal(reaches(join(dir, "b.dxf"), kept), join(dir, "PLAN.dxf"));
    assert.equal(reaches(join(dir, "c.dxf"), kept), undefined);
  });
});

test("write reads no link put at the source's real path after it was found", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    // On the load that edits, the source becomes a link to its bytes once its real path is found.
    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      countedEdit(
        "PLAN.dxf",
        sha,
        [
          `import fs, { renameSync, symlinkSync } from "node:fs";`,
          `if (n === 1) {`,
          `  const source = fs.realpathSync(new URL("./PLAN.dxf", import.meta.url));`,
          `  const real = fs.realpathSync.native;`,
          `  let swapped = false;`,
          `  fs.realpathSync.native = (path, ...rest) => {`,
          `    const found = real(path, ...rest);`,
          `    if (!swapped && found === source) {`,
          `      swapped = true;`,
          `      renameSync(source, source + ".moved");`,
          `      symlinkSync(source + ".moved", source);`,
          `    }`,
          `    return found;`,
          `  };`,
          `}`,
        ].join("\n"),
      ),
    );
    const { status, job } = write(dir, "rev-1.edit.ts");
    assert.equal(status, 2, JSON.stringify(job));
    assert.match(job.files[0].reason, /PLAN\.dxf cannot be read: .*ELOOP/);
  });
});

test("write does not read a source through an ancestor link put at its real path", async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    mkdirSync(join(dir, "job"));
    writeFileSync(join(dir, "job/PLAN.dxf"), bytes);
    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      countedEdit(
        "job/PLAN.dxf",
        sha,
        [
          `import fs, { renameSync, symlinkSync } from "node:fs";`,
          `import { syncBuiltinESMExports } from "node:module";`,
          `if (n === 1) {`,
          `  const source = fs.realpathSync(new URL("./job/PLAN.dxf", import.meta.url));`,
          `  const folder = new URL("./job", import.meta.url);`,
          `  const open = fs.openSync;`,
          `  fs.openSync = (path, ...args) => {`,
          `    if (path === source) {`,
          `      renameSync(folder, new URL("./moved", import.meta.url));`,
          `      symlinkSync("moved", folder, "dir");`,
          `    }`,
          `    return open(path, ...args);`,
          `  };`,
          `  syncBuiltinESMExports();`,
          `}`,
        ].join("\n"),
      ),
    );
    const { status, job } = write(dir, "rev-1.edit.ts");
    assert.equal(status, 2, JSON.stringify(job));
    assert.match(job.files[0].reason, /changed path while it was opened/);
  });
});

const mkfifo = spawnSync("mkfifo", ["--version"]).status === 0;

test("write and render --dxf refuse a FIFO at the record's path", { skip: !mkfifo }, async () => {
  await inScratch((dir) => {
    const bytes = Buffer.from(toDXF(sheet));
    const sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(join(dir, "PLAN.dxf"), bytes);
    writeFileSync(join(dir, "rev-1.edit.ts"), editFile("PLAN.dxf", sha));
    mkdirSync(join(dir, "out"));
    const record = join(dir, "out/.tsdraft-write.json");
    assert.equal(spawnSync("mkfifo", [record]).status, 0);

    for (const [command, rest, code] of [
      ["write", [], 2],
      ["render", ["--dxf", "out/copy.dxf"], 1],
    ] as const) {
      const result = spawnSync(
        process.execPath,
        [join(root, "src/cli.ts"), command, "rev-1.edit.ts", ...rest],
        { cwd: dir, encoding: "utf8", timeout: timeLimit(5_000), killSignal: "SIGKILL" },
      );

      assert.ifError(result.error);
      assert.equal(result.status, code, result.stdout || result.stderr);
      assert.match(result.stdout, /is there and is no record of a write/);
      assert.equal(lstatSync(record).isFIFO(), true);
    }
  });
});

test(
  "readRecord does not follow a link swapped in after lstat",
  { skip: !fs.constants.O_NOFOLLOW },
  async (t) => {
    const { readRecord } = await import("../src/write.ts");

    await inScratch((dir) => {
      const path = join(dir, ".tsdraft-write.json");
      const record = JSON.stringify({ copies: { "PLAN.dxf": "a".repeat(64) } });
      writeFileSync(path, record);
      writeFileSync(join(dir, "other.json"), record);

      const lstat = fs.lstatSync;

      const swap = t.mock.method(fs, "lstatSync", (file: fs.PathLike) => {
        const found = lstat(file);

        if (file === path) {
          unlinkSync(path);
          symlinkSync("other.json", path);
        }

        return found;
      });

      syncBuiltinESMExports();

      try {
        assert.equal(readRecord(dir).copies.size, 0);
        assert.equal(lstat(path).isSymbolicLink(), true);
      } finally {
        swap.mock.restore();
        syncBuiltinESMExports();
      }
    });
  },
);
