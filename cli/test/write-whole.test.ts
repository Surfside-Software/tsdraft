// `writeWhole`: a file written to a file of its own beside it, then renamed over the path.
import assert from "node:assert/strict";
import { chmodSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { writeWhole } from "../src/write-whole.ts";
import { inScratch } from "./scratch.ts";

test("writeWhole writes a file whose name has no room for its own file's", () =>
  inScratch((dir) => {
    const path = join(dir, `${"a".repeat(251)}.png`);
    writeWhole(path, "picture");
    assert.equal(readFileSync(path, "utf8"), "picture");
    assert.deepEqual(readdirSync(dir), [`${"a".repeat(251)}.png`]);
  }));

test("writeWhole keeps the mode of the file it replaces, and a mode given wins", () =>
  inScratch((dir) => {
    const path = join(dir, "plan.svg");
    writeFileSync(path, "old");
    chmodSync(path, 0o640);
    writeWhole(path, "new");
    assert.equal(readFileSync(path, "utf8"), "new");
    assert.equal(statSync(path).mode & 0o7777, 0o640);
    writeWhole(path, "newer", 0o600);
    assert.equal(statSync(path).mode & 0o7777, 0o600);
  }));
