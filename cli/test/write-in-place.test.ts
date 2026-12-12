// `tsdraft write --in-place`: the edited copy written into the firm's file itself, the file kept as
// `<name>.bak`, and every file of the job or none. A lock, a changed file or a path a rename would
// not write as the firm's file each refuse, and a refused or failed write leaves every file as it was.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createDrawing, readDXF, toDXF } from "tsdraft";
import { inScratch } from "./scratch.ts";

const root = join(import.meta.dirname, "..");

const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** A plan with a wall and a tag at `path`, its bytes, their SHA-256 and the tag's handle. */
async function plan(path: string) {
  const d = createDrawing({ units: "ft" });
  d.layer("A-WALL", { color: 1 }).layer("A-ANNO", { color: 3 });
  d.layer("A-WALL", {}, () => d.rect([0, 0], 100, 60));
  d.layer("A-ANNO", {}, () => d.text([10, 50], "TAG", { height: 2 }));
  const bytes = Buffer.from(toDXF(d.build()));
  writeFileSync(path, bytes);
  const read = await readDXF(bytes, { geometry: true });
  const tag = read.model.entities!.find((e) => e.kind === "text")!.handle!;

  return { bytes, sha: sha256(bytes), tag };
}

/** An edit file of `file` that erases `tag`, with any more lines run in its edit. */
const editFile = (file: string, sha: string, tag: string, name = "rev-1", ...more: string[]) =>
  [
    `import { existsSync, readFileSync, writeFileSync } from "node:fs";`,
    `import { editDrawing } from "tsdraft";`,
    `export default editDrawing({ file: ${JSON.stringify(file)}, sha256: ${JSON.stringify(sha)}, name: ${JSON.stringify(name)} }, (e) => {`,
    `  e.erase(${JSON.stringify(tag)});`,
    ...more.map((line) => `  ${line}`),
    `});`,
  ].join("\n");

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

/** What a folder holds but the edit files and the out folder: no temporary file, no `.bak`. */
const held = (dir: string) =>
  readdirSync(dir)
    .filter((name) => !name.endsWith(".edit.ts") && name !== "out")
    .sort();

test("--in-place writes the edited file into the firm's own, and keeps the firm's as its .bak", () =>
  inScratch(async (dir) => {
    const source = join(dir, "PLAN.dxf");
    const { bytes, sha, tag } = await plan(source);
    chmodSync(source, 0o640);
    // An older .bak, as the leading CAD app leaves one, is replaced.
    writeFileSync(join(dir, "PLAN.bak"), "an older copy");
    writeFileSync(join(dir, "rev-1.edit.ts"), editFile("PLAN.dxf", sha, tag));
    const { status, job } = write(dir, "rev-1.edit.ts", "--in-place");
    assert.equal(status, 0, JSON.stringify(job));
    assert.equal(job.inPlace, true);
    const [file] = job.files;
    assert.equal(file.written, true);
    assert.equal(file.copy, source);
    assert.equal(file.backup, join(dir, "PLAN.bak"));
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
    assert.deepEqual(readFileSync(join(dir, "PLAN.bak")), bytes);
    const written = await readDXF(readFileSync(source), { geometry: true });
    assert.equal(
      written.model.entities!.some((e) => e.handle === tag),
      false,
    );
    assert.equal(statSync(source).mode & 0o777, 0o640);
    assert.deepEqual(held(dir), ["PLAN.bak", "PLAN.dxf"]);
    // No copy goes to the out folder.
    assert.equal(existsSync(join(dir, "out/PLAN.dxf")), false);
    // The file is no longer the one the edit was planned on, so the same edit again is refused.
    const again = write(dir, "rev-1.edit.ts", "--in-place");
    assert.equal(again.status, 2);
    assert.equal(again.job.files[0].refusedBy, "sha256");
    assert.deepEqual(readFileSync(join(dir, "PLAN.bak")), bytes);
  }));

test("--in-place refuses a source with a lock beside it, and a changed one, and writes nothing", () =>
  inScratch(async (dir) => {
    const source = join(dir, "PLAN.dxf");
    const { bytes, sha, tag } = await plan(source);
    const inode = statSync(source).ino;
    writeFileSync(join(dir, "plan.DWL2"), "");
    writeFileSync(join(dir, "rev-1.edit.ts"), editFile("PLAN.dxf", sha, tag));
    const locked = write(dir, "rev-1.edit.ts", "--in-place");
    assert.equal(locked.status, 2);
    const [file] = locked.job.files;
    assert.equal(file.written, false);
    assert.equal(file.refusedBy, "lock");
    assert.match(file.reason, /plan\.DWL2 beside .* says a CAD program has it open/);
    assert.equal(file.checks, undefined);
    assert.equal(statSync(source).ino, inode);
    assert.deepEqual(readFileSync(source), bytes);
    assert.deepEqual(held(dir), ["PLAN.dxf", "plan.DWL2"]);

    writeFileSync(join(dir, "stale.edit.ts"), editFile("PLAN.dxf", "0".repeat(64), tag));
    const stale = write(dir, "stale.edit.ts", "--in-place");
    assert.equal(stale.job.files[0].refusedBy, "lock");
    // Without the lock, the changed file is what refuses it.
    rmSync(join(dir, "plan.DWL2"));
    const changed = write(dir, "stale.edit.ts", "--in-place");
    assert.equal(changed.status, 2);
    assert.equal(changed.job.files[0].refusedBy, "sha256");
    assert.match(changed.job.files[0].reason, /changed after the edit was planned/);
    assert.equal(statSync(source).ino, inode);
    assert.deepEqual(held(dir), ["PLAN.dxf"]);
  }));

test("--in-place checks the lock and the file again before the rename, and refuses either", () =>
  inScratch(async (dir) => {
    const source = join(dir, "PLAN.dxf");
    const { bytes, sha, tag } = await plan(source);
    const inode = statSync(source).ino;
    // A drafter opens the file while the edit runs: its lock comes after the first check.
    const lock = JSON.stringify(join(dir, "PLAN.dwl"));
    writeFileSync(
      join(dir, "opened.edit.ts"),
      editFile("PLAN.dxf", sha, tag, "opened", `writeFileSync(${lock}, "");`),
    );
    const opened = write(dir, "opened.edit.ts", "--in-place");
    assert.equal(opened.status, 2);
    assert.equal(opened.job.files[0].refusedBy, "lock");
    // Every check had passed: the lock alone refused it.
    assert.equal(
      opened.job.files[0].checks.every((c: { passed: boolean }) => c.passed),
      true,
    );
    assert.equal(statSync(source).ino, inode);
    assert.deepEqual(held(dir), ["PLAN.dwl", "PLAN.dxf"]);
    rmSync(join(dir, "PLAN.dwl"));

    // A drafter saves the file while the edit runs: its bytes change after the first check.
    const path = JSON.stringify(source);
    // The drafter's save, which draws as the file did.
    const save = Buffer.concat([bytes, Buffer.from("\n")]);
    writeFileSync(join(dir, "next.save"), save);
    const next = JSON.stringify(join(dir, "next.save"));
    writeFileSync(
      join(dir, "saved.edit.ts"),
      editFile(
        "PLAN.dxf",
        sha,
        tag,
        "saved",
        `if (!existsSync(${path} + ".saved")) { writeFileSync(${path}, readFileSync(${next})); writeFileSync(${path} + ".saved", ""); }`,
      ),
    );
    const saved = write(dir, "saved.edit.ts", "--in-place");
    assert.equal(saved.status, 2);
    assert.equal(saved.job.files[0].refusedBy, "sha256", JSON.stringify(saved.job));
    assert.match(saved.job.files[0].reason, /changed after the edit was planned/);
    assert.deepEqual(readFileSync(source), save);
    assert.equal(existsSync(join(dir, "PLAN.bak")), false);
  }));

test("--in-place writes every file of a job or none, and a failed check leaves the firm's file", () =>
  inScratch(async (dir) => {
    const a = join(dir, "A.dxf");
    const b = join(dir, "B.dxf");
    const first = await plan(a);
    const second = await plan(b);
    writeFileSync(join(dir, "a.edit.ts"), editFile("A.dxf", first.sha, first.tag, "a"));
    // The edit of B names a sheet that is not there, so it fails the check of the changed sheets.
    writeFileSync(
      join(dir, "b.edit.ts"),
      editFile("B.dxf", second.sha, second.tag, "b").replace(
        `name: "b" }`,
        `name: "b", sheets: ["A-102.dxf"] }`,
      ),
    );
    const { status, job } = write(dir, "a.edit.ts", "b.edit.ts", "--in-place");
    assert.equal(status, 2);
    const [ofA, ofB] = job.files;
    assert.equal(ofB.written, false);
    assert.match(ofB.reason, /failed the check sheets/);
    assert.equal(ofB.refusedBy, undefined);
    assert.equal(ofA.written, false);
    assert.equal(ofA.refusedBy, "job");
    assert.match(ofA.reason, /every file of its job or none/);
    assert.deepEqual(readFileSync(a), first.bytes);
    assert.deepEqual(readFileSync(b), second.bytes);
    assert.deepEqual(held(dir), ["A.dxf", "B.dxf"]);
    // An edit refused before its edit ran stops the job too.
    writeFileSync(join(dir, "stale.edit.ts"), editFile("B.dxf", "0".repeat(64), second.tag, "s"));
    const stale = write(dir, "a.edit.ts", "stale.edit.ts", "--in-place");
    assert.equal(stale.job.files[0].refusedBy, "job");
    assert.equal(stale.job.files[1].refusedBy, "sha256");
    assert.deepEqual(readFileSync(a), first.bytes);
    // Both pass, and both are written.
    writeFileSync(join(dir, "b.edit.ts"), editFile("B.dxf", second.sha, second.tag, "b"));
    const both = write(dir, "a.edit.ts", "b.edit.ts", "--in-place");
    assert.equal(both.status, 0, JSON.stringify(both.job));
    assert.deepEqual(readFileSync(join(dir, "A.bak")), first.bytes);
    assert.deepEqual(readFileSync(join(dir, "B.bak")), second.bytes);
  }));

test("--in-place refuses a path a rename would not write as the firm's file", () =>
  inScratch(async (dir) => {
    mkdirSync(join(dir, "job"));
    const source = join(dir, "job/PLAN.dxf");
    const { bytes, sha, tag } = await plan(source);

    const refusal = (edit: string, ...more: string[]) => {
      const { status, job } = write(dir, edit, ...more, "--in-place");
      assert.equal(status, 2, JSON.stringify(job));

      return job.files;
    };

    // A link to the firm's file: the rename would replace the link and leave the file.
    symlinkSync(source, join(dir, "LINKED.dxf"));
    writeFileSync(join(dir, "linked.edit.ts"), editFile("LINKED.dxf", sha, tag));
    const [linked] = refusal("linked.edit.ts");
    assert.equal(linked.refusedBy, "path");
    assert.match(linked.reason, /is a link/);

    // A second name of the same file.
    linkSync(source, join(dir, "job/SAME.dxf"));
    writeFileSync(join(dir, "same.edit.ts"), editFile("job/SAME.dxf", sha, tag));
    const [same] = refusal("same.edit.ts");
    assert.match(same.reason, /one of 2 names of its file/);
    rmSync(join(dir, "job/SAME.dxf"));

    // One file edited twice by two paths to it, through a link to its folder.
    symlinkSync(join(dir, "job"), join(dir, "folder"));
    writeFileSync(join(dir, "one.edit.ts"), editFile("job/PLAN.dxf", sha, tag, "one"));
    writeFileSync(join(dir, "two.edit.ts"), editFile("folder/PLAN.dxf", sha, tag, "two"));
    const [, two] = refusal("one.edit.ts", "two.edit.ts");
    assert.equal(two.refusedBy, "path");
    assert.match(two.reason, /is the file of .*PLAN\.dxf too/);

    // Two files whose .bak is one: PLAN.dxf and PLAN.dwg.
    writeFileSync(join(dir, "job/PLAN.dwg"), bytes);
    writeFileSync(join(dir, "dwg.edit.ts"), editFile("job/PLAN.dwg", sha, tag, "dwg"));
    const [, dwg] = refusal("one.edit.ts", "dwg.edit.ts");
    assert.match(dwg.reason, /kept as the \.bak of .*PLAN\.dxf too/);
    rmSync(join(dir, "job/PLAN.dwg"));

    // A .bak that is a folder, or a link.
    mkdirSync(join(dir, "job/PLAN.bak"));
    const [folder] = refusal("one.edit.ts");
    assert.match(folder.reason, /PLAN\.bak is there and is no file/);
    rmSync(join(dir, "job/PLAN.bak"), { recursive: true });
    writeFileSync(join(dir, "elsewhere.txt"), "a file of the user's");
    symlinkSync(join(dir, "elsewhere.txt"), join(dir, "job/PLAN.bak"));
    const [bak] = refusal("one.edit.ts");
    assert.match(bak.reason, /PLAN\.bak is there and is no file/);
    assert.equal(readFileSync(join(dir, "elsewhere.txt"), "utf8"), "a file of the user's");
    rmSync(join(dir, "job/PLAN.bak"));

    // A read-only file.
    if (process.getuid?.() !== 0) {
      chmodSync(source, 0o444);
      const [readOnly] = refusal("one.edit.ts");
      assert.match(readOnly.reason, /is read-only/);
      chmodSync(source, 0o644);
    }

    assert.deepEqual(readFileSync(source), bytes);
    assert.deepEqual(readdirSync(join(dir, "job")).sort(), ["PLAN.dxf"]);
    // And with every path refused, the file is written once it is the firm's own path again.
    const { status } = write(dir, "one.edit.ts", "--in-place");
    assert.equal(status, 0);
    assert.deepEqual(readFileSync(join(dir, "job/PLAN.bak")), bytes);
  }));

test("--in-place goes with write", () => {
  const run = spawnSync(
    process.execPath,
    [join(root, "src/cli.ts"), "render", "x.ts", "--in-place"],
    {
      encoding: "utf8",
    },
  );

  assert.equal(run.status, 64);
  assert.match(run.stderr, /--in-place goes with write/);
});

test("--in-place takes no link at its record's path for a record, and writes nothing", () =>
  inScratch(async (dir) => {
    const source = join(dir, "plan.dxf");
    const { bytes, sha, tag } = await plan(source);
    writeFileSync(join(dir, "rev-1.edit.ts"), editFile("./plan.dxf", sha, tag));
    mkdirSync(join(dir, "out"));
    writeFileSync(join(dir, "record.json"), JSON.stringify({ copies: {} }));
    const record = join(dir, "out/.tsdraft-write.json");
    symlinkSync("../record.json", record);
    const { status, job } = write(dir, "rev-1.edit.ts", "--in-place");
    assert.equal(status, 2);
    assert.match(job.files[0].reason, /is there and is no record of a write/);
    assert.equal(lstatSync(record).isSymbolicLink(), true);
    assert.deepEqual(readFileSync(source), bytes);
    assert.deepEqual(readdirSync(join(dir, "out")), [".tsdraft-write.json"]);
    assert.deepEqual(held(dir), ["plan.dxf", "record.json"]);
  }));
