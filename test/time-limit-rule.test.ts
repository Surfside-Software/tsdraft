import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isObjectOrArray } from "../src/guards.ts";

const root = join(import.meta.dirname, "..");

/** What oxlint's JSON format gives, each field as it gives it. */
interface OxlintReport {
  readonly diagnostics?: unknown;
}

interface OxlintDiagnostic {
  readonly code?: unknown;
}

/** How many times `tsdraft/time-limit` reports `source`, linted as a test file. */
function reports(source: string): number {
  const dir = mkdtempSync(join(tmpdir(), "tsdraft-time-limit-"));

  try {
    mkdirSync(join(dir, "test"));
    writeFileSync(join(dir, "test", "fixture.ts"), source);
    writeFileSync(
      join(dir, ".oxlintrc.json"),
      JSON.stringify({ extends: [join(root, ".oxlintrc.shared.json")] }),
    );

    const run = spawnSync(join(root, "node_modules/.bin/oxlint"), ["--format", "json", "test"], {
      cwd: dir,
      encoding: "utf8",
    });

    const report: unknown = JSON.parse(run.stdout);
    assert.ok(isObjectOrArray(report), run.stderr);
    const { diagnostics }: OxlintReport = report;
    assert.ok(Array.isArray(diagnostics), run.stderr);
    const found: readonly unknown[] = diagnostics;

    return found.filter((one) => {
      if (!isObjectOrArray(one)) return false;
      const { code }: OxlintDiagnostic = one;

      return code === "tsdraft(time-limit)";
    }).length;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a bound on elapsed time with a bare limit is reported", () => {
  assert.equal(
    reports("const s = performance.now();\nconsole.log(performance.now() - s < 2000);\n"),
    1,
  );
});

test("a bound whose limit is timeLimit is not", () => {
  const source =
    'import { timeLimit } from "./time-limit.ts";\n' +
    "const s = Date.now();\nconsole.log(Date.now() - s < timeLimit(2000));\n";

  assert.equal(reports(source), 0);
});

test("a lower bound on elapsed time is not", () => {
  assert.equal(
    reports("const s = performance.now();\nconsole.log(performance.now() - s >= 380);\n"),
    0,
  );
});

test("a variable that holds elapsed time is followed", () => {
  const source =
    "const s = performance.now();\nconst ms = performance.now() - s;\nconsole.log(500 > ms);\n";

  assert.equal(reports(source), 1);
});

test("a bound on CPU time with a bare limit is reported", () => {
  const source =
    'import { cpuMs } from "./time-limit.ts";\n' +
    "const s = cpuMs();\nconsole.log(cpuMs() - s < 2000);\n";

  assert.equal(reports(source), 1);
});
