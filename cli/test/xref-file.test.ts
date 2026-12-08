// Where the command finds the file an xref's path names.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { xrefFile } from "../src/xref-file.ts";

test("a relative path is found from the host's folder, and any other path by its file name there", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-xref-file-")));

  try {
    mkdirSync(join(dir, "sheets"));
    mkdirSync(join(dir, "model"));
    writeFileSync(join(dir, "model/plan.dwg"), "");
    writeFileSync(join(dir, "sheets/new.dwg"), "");
    const host = join(dir, "sheets/A-101.dwg");

    assert.equal(xrefFile(host, "..\\model\\plan.dwg"), join(dir, "model/plan.dwg"));

    for (const path of [
      "C:new.dwg",
      "C:\\Jobs\\new.dwg",
      "c:/Jobs/new.dwg",
      "/mnt/jobs/new.dwg",
      "\\\\server\\jobs\\new.dwg",
      "gone/new.dwg",
    ])
      assert.equal(xrefFile(host, path), join(dir, "sheets/new.dwg"), path);

    assert.equal(xrefFile(host, "C:plan.dwg"), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
