import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

/** A run of `node` in `dir`, with this package's oxlint on the path, and what it printed. */
function node(dir: string, args: readonly string[]) {
  // Without the variable that tells a run of `node --test` it is inside another.
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;

  const run = spawnSync(process.execPath, args, {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...env,
      PATH: `${join(root, "node_modules", ".bin")}${delimiter}${process.env.PATH ?? ""}`,
    },
  });

  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

/** Runs `body` in a new directory, which it then deletes. */
function inTemporary(body: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "tsdraft-verify-tools-"));

  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the test reporter prints one line for a pass, and each failure with its error", () => {
  inTemporary((dir) => {
    const reporter = `--test-reporter=${join(root, "scripts", "test-reporter.ts")}`;

    writeFileSync(
      join(dir, "one.test.mjs"),
      [
        'import assert from "node:assert/strict";',
        'import { describe, it } from "node:test";',
        'describe("outer", () => { it("holds", () => {}); });',
        'describe("outer", () => { it("breaks", () => { console.log("said"); assert.equal(1, 2); }); });',
      ].join("\n"),
    );
    writeFileSync(join(dir, "two.test.mjs"), 'throw new Error("at import");\n');
    writeFileSync(
      join(dir, "three.test.mjs"),
      'import { test } from "node:test";\ntest("ok", () => {});\n',
    );

    const pass = node(dir, ["--test", reporter, "three.test.mjs"]);

    assert.equal(pass.status, 0);
    assert.match(pass.output, /^tests 1, pass 1, fail 0 \(\d+\.\d s\)\n$/);

    const fail = node(dir, ["--test", reporter, "one.test.mjs", "two.test.mjs"]);

    assert.equal(fail.status, 1);
    assert.match(
      fail.output,
      /^not ok one\.test\.mjs:4:27 outer > breaks\n {2}AssertionError[^\n]*\n[\s\S]*?1 !== 2/m,
    );
    assert.match(fail.output, /^not ok two\.test\.mjs:1:1 two\.test\.mjs$/m);
    assert.match(fail.output, /^What one\.test\.mjs printed:\nsaid$/m);
    assert.match(fail.output, /^What two\.test\.mjs printed:\n(.*\n)*Error: at import$/m);
    assert.match(fail.output, /^Failed:\n( {2}.*\n){2}tests 3, suites 2, pass 1, fail 2 \(/m);
    assert.match(fail.output, /^ {2}one\.test\.mjs:4:27 outer > breaks$/m);
    assert.doesNotMatch(fail.output, /not ok .*outer\n/);
  });
});

test("lint fails on a warning and a disable comment, and its baseline only shrinks", () => {
  inTemporary((dir) => {
    const lint = join(root, "scripts", "lint.ts");

    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, ".oxlintrc.json"), "{}\n");
    writeFileSync(join(dir, "a.ts"), 'import { join } from "node:path";\nexport const a = 1;\n');

    const fresh = node(dir, [lint]);

    assert.equal(fresh.status, 1);
    assert.match(fresh.output, /^a\.ts:1:10: eslint\(no-unused-vars\): /m);
    assert.match(fresh.output, /warnings fail too/);

    const baseline = (count: number) =>
      writeFileSync(
        join(dir, "lint-baseline.json"),
        JSON.stringify({ "a.ts": { "eslint(no-unused-vars)": count } }),
      );

    baseline(1);
    assert.deepEqual(node(dir, [lint]), {
      status: 0,
      output: "Lint passed, with 1 old problems that lint-baseline.json lists.\n",
    });

    baseline(2);
    const loose = node(dir, [lint]);

    assert.equal(loose.status, 1);
    assert.match(
      loose.output,
      /allows 2 "eslint\(no-unused-vars\)" in a\.ts, and 1 are left: lower it to 1\./,
    );

    baseline(1);
    writeFileSync(
      join(dir, "b.ts"),
      "// oxlint-disable-next-line no-debugger\nexport const b = 1;\n",
    );
    const disabled = node(dir, [lint]);

    assert.equal(disabled.status, 1);
    assert.match(
      disabled.output,
      /^b\.ts:1: disable comment: \/\/ oxlint-disable-next-line no-debugger$/m,
    );
    assert.match(disabled.output, /Delete each disable comment above and change the code/);
  });
});
