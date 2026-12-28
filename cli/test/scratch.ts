import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

/** A temporary project inside the package so its imports resolve to this copy of tsdraft. */
export async function inScratch(use: (dir: string) => void | Promise<void>): Promise<void> {
  const out = join(import.meta.dirname, "../examples/out");
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(out, "test-"));

  try {
    await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs `tsdraft write` in the folder `cwd`, and gives its exit code and its JSON. */
export function write(cwd: string, ...args: string[]) {
  const cli = join(import.meta.dirname, "../src/cli.ts");

  const run = spawnSync(process.execPath, [cli, "write", ...args], {
    cwd,
    encoding: "utf8",
    timeout: 120_000,
  });

  return { status: run.status, job: run.stdout ? JSON.parse(run.stdout) : undefined };
}

/** Checks that a copy passed each check of a write, in the order they run. */
export const assertPassed = (checks: readonly { check: string; passed: boolean }[]): void =>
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

/** Whether the command or a process it started still answers signal zero. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
}
