import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { packageVersion, stampPlugin } from "../scripts/standard-files.ts";
import { isRecord, type Json } from "../src/guards.ts";

const root = join(import.meta.dirname, "..");
const folder = join(root, "plugins", "tsdraft");
const text = (path: string) => readFileSync(path, "utf8");

function manifest(path: string) {
  const object: Json = JSON.parse(text(path));
  assert.ok(isRecord(object), path);

  return object;
}

test("Claude Code and Codex install the same local plugin", () => {
  for (const [file, source] of [
    [".agents/plugins/marketplace.json", { source: "local", path: "./plugins/tsdraft" }],
    [".claude-plugin/marketplace.json", "./plugins/tsdraft"],
  ] as const) {
    const market = manifest(join(root, file));
    assert.equal(market["name"], "surfside-software");
    const plugins = market["plugins"];
    assert.ok(Array.isArray(plugins) && plugins.length === 1);
    const entry = plugins[0];
    assert.equal(entry.name, "tsdraft");
    assert.deepEqual(entry.source, source);
  }

  const claude = manifest(join(folder, ".claude-plugin/plugin.json"));
  assert.equal(claude["mcpServers"], "./mcp.json");
  assert.ok(existsSync(join(folder, "assets/icon.png")));
  assert.ok(existsSync(join(folder, "README.md")));
  assert.ok(!existsSync(join(folder, "hooks")));
  assert.ok(!existsSync(join(folder, ".mcp.json")));
  const readme = text(join(folder, "README.md"));
  const install = readme.match(/```sh\n[\s\S]*?```/);
  assert.ok(install);
  assert.ok(text(join(root, "README.md")).includes(install[0]));
});

function checkPlugin(dir: string, version: string): void {
  for (const file of ["plugin.json", ".claude-plugin/plugin.json"]) {
    const entry = manifest(join(dir, file));
    assert.equal(entry["name"], "tsdraft");
    assert.equal(entry["version"], version);
    assert.ok(!("hooks" in entry));
  }

  const command = manifest(join(dir, "mcp.json"));
  assert.deepEqual(command["mcpServers"], {
    tsdraft: { type: "stdio", command: "npx", args: ["-y", `tsdraft@${version}`, "mcp"] },
  });
  const skills = join(dir, "skills");
  const draw = text(join(skills, "draw/SKILL.md"));
  const front = text(join(root, "cli/assets/skills/draw/SKILL.md"));
  assert.ok(draw.startsWith(front));
  const block = draw.slice(draw.indexOf("Use Node.js"), draw.indexOf("Read `node_modules"));
  assert.ok(
    block.includes(`npm install --save-dev --save-exact tsdraft@${version} typescript @types/node`),
  );

  for (const name of readdirSync(skills)) {
    const skill = text(join(skills, name, "SKILL.md"));
    assert.ok(skill.includes(block));
    assert.doesNotMatch(skill, /^allowed-tools:/m);
    assert.deepEqual(new Set(skill.match(/tsdraft@[\w.-]+/g)), new Set([`tsdraft@${version}`]));
  }
}

test("the server and drawing setup use the package version, including after a version bump", () => {
  checkPlugin(folder, packageVersion());
  const copy = mkdtempSync(join(tmpdir(), "tsdraft-plugin-"));

  try {
    cpSync(folder, copy, { recursive: true });
    stampPlugin(copy, "10.2.3-beta.1");
    checkPlugin(copy, "10.2.3-beta.1");
    stampPlugin(copy, packageVersion());
    checkPlugin(copy, packageVersion());
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
