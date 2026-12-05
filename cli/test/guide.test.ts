// The guide's loop is real: its drawing file, its tsconfig.json and its one command give the
// brief the guide prints, but for how long the build took.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inScratch } from "./scratch.ts";

const root = join(import.meta.dirname, "..");
const guide = readFileSync(join(root, "..", "docs", "guide.md"), "utf8");

/** The first block of `kind` after `heading` in the guide. */
function block(heading: string, kind: string): string {
  const from = guide.indexOf(heading);
  const found = new RegExp("```" + kind + "\\n([\\s\\S]*?)```").exec(guide.slice(from));

  assert.ok(from >= 0 && found?.[1], `The guide has no ${kind} block after ${heading}`);

  return found[1].replaceAll(/^ {3}/gm, "");
}

test("the guide's one command gives the brief the guide prints", () =>
  inScratch((dir) => {
    writeFileSync(join(dir, "tsconfig.json"), block("## Setup", "json"));
    writeFileSync(join(dir, "plan.ts"), block("## A drawing file", "ts"));

    const run = spawnSync(
      process.execPath,
      [join(root, "src/cli.ts"), "render", "plan.ts", "--brief", "--check", "--dxf", "plan.dxf"],
      { cwd: dir, encoding: "utf8" },
    );

    assert.equal(run.status, 0, run.stderr);
    const { ms: _ran, ...got } = JSON.parse(run.stdout);
    const { ms: _printed, ...printed } = JSON.parse(block("## The loop", "json"));
    assert.deepEqual(got, printed);
  }));
