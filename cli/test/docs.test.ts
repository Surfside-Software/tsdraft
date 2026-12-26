import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createDrawing } from "tsdraft";
import { docs, sizesFromReport } from "../src/docs.ts";
import { inScratch } from "./scratch.ts";

test("each guide section and every public builder call can be read by name", async () => {
  const all = (await docs())!;
  const guide = readFileSync(new URL("../../docs/guide.md", import.meta.url), "utf8");
  assert.equal(await docs("guide"), guide);
  const setup = guide.slice(guide.indexOf("## Setup"), guide.indexOf("## A drawing file"));
  assert.equal(await docs("setup"), setup.trimEnd() + "\n");
  assert.equal(await docs("The builder's calls"), await docs("the-builders-calls"));
  const builder = createDrawing();

  for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(builder))) {
    if (key === "constructor") continue;
    assert.ok(all.includes(`  d.${key}\n`), key);
    const entry = await docs(key);
    assert.ok(entry?.startsWith(`## d.${key}(`), key);
    assert.equal(await docs("d." + key), entry);
  }

  const topics = all
    .split("\n")
    .filter((line) => line.startsWith("  "))
    .map((s) => s.trim());

  assert.equal(new Set(topics).size, topics.length);

  for (const topic of topics) assert.ok((await docs(topic))?.startsWith("## "), topic);
  assert.match((await docs("line"))!, /^## d\.line\(from, to, options\?\)/);
  assert.match((await docs("sheet.titleBlock"))!, /\| `title` \| — \| allowed/);
  assert.match((await docs("createDrawing"))!, /\| `discipline` \| — \| allowed/);
});

test("the tables include inherited keys, alternatives and the standard's options", async () => {
  const call = (await docs("linearDimension"))!;
  assert.match(call, /\| `style` \| required \| allowed \| .*defaultDimensionStyle/);
  assert.match(call, /\| `textAt` \| allowed \| allowed \|/);
  assert.match(call, /\| `textPlacement` \| allowed \| allowed \| .*above.*centered/);
  assert.match(call, /\| `scale` \| allowed \| — \|/);
  assert.doesNotMatch(call, /## d\.alignedDimension|this drawing has none|\bnever\b/);
  const view = (await docs("viewport"))!;
  assert.match(view, /\| `ratio` \| required \| — \|/);
  assert.match(view, /\| `view` \| — \| required \|/);
  assert.ok(view.includes("XREF\\|LAYER"));
  const hatch = (await docs("hatch"))!;
  assert.match(hatch, /\| `pattern` \|/);
  assert.match(hatch, /\| `gradient` \|/);
  const attribute = (await docs("attribute"))!;
  assert.match(attribute, /\| `kind` \|.*"text"/);
  assert.match(attribute, /\| `kind` \|.*"paragraph"/);
  assert.equal((await docs("d.leader"))!.match(/\| `to` \|/g)?.length, 1);
});

test("text-sizes prints the model height for a paper note and reads only a render report", () =>
  inScratch(async (dir) => {
    const sizes = (await docs("text-sizes"))!;
    assert.match(sizes, /\| 48 \| 4\.5 \| 0\.375 \| 114\.3 \|/);
    assert.match(sizes, /\| 240 \| 22\.5 \| 1\.875 \| 571\.5 \|/);
    const file = join(dir, "report.json");

    const textSizes = {
      minimum: 2.5,
      paperUnits: "mm",
      issueSize: "half",
      issuedMinimum: 1.25,
      model: [{ ratio: 50, height: 0.125 }],
    };

    const drawing = { units: "m", standard: { id: "office", checked: true }, textSizes };
    writeFileSync(file, JSON.stringify({ drawing }));
    const shown = sizesFromReport(file)!;
    assert.match(shown, /Standard minimum on paper is 2\.5 mm/);
    assert.match(shown, /At half size that prints at 1\.25 mm/);
    assert.match(shown, /Model height \(m\)/);
    assert.match(shown, /\| 50 \| 0\.125 \|/);

    const run = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "../src/cli.ts"), "docs", "text-sizes", file],
      { cwd: dir, encoding: "utf8" },
    );

    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, shown);
    writeFileSync(
      file,
      JSON.stringify({ drawing: { ...drawing, textSizes: { ...textSizes, issuedMinimum: 2.5 } } }),
    );
    assert.equal(sizesFromReport(file), undefined);
    assert.equal(sizesFromReport(dir), undefined);

    for (const data of [
      "null",
      "export default {}",
      "{}",
      JSON.stringify({
        drawing: { ...drawing, textSizes: { ...textSizes, model: [{ ratio: 50, height: -1 }] } },
      }),
    ]) {
      writeFileSync(file, data);
      assert.equal(sizesFromReport(file), undefined);
    }
  }));

test("the command reads the installed reference from an empty folder and refuses misuse", () =>
  inScratch(async (dir) => {
    const cli = join(import.meta.dirname, "../src/cli.ts");

    const run = (...args: string[]) =>
      spawnSync(process.execPath, [cli, "docs", ...args], {
        cwd: dir,
        encoding: "utf8",
      });

    const listing = run();
    assert.equal(listing.status, 0, listing.stderr);
    assert.equal(listing.stdout, await docs());
    const entry = run("leader");
    assert.equal(entry.status, 0, entry.stderr);
    assert.equal(entry.stdout, await docs("d.leader"));

    for (const args of [
      ["../package.json"],
      ["line", "arc"],
      ["--check"],
      ["text-sizes", "missing.json"],
    ]) {
      const result = run(...args);
      assert.equal(result.status, 64);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /tsdraft docs/);
    }

    assert.deepEqual(readdirSync(dir), []);
  }));

test("help fits on one screen and usage errors point to the relevant command", () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "../src/cli.ts"), ...args], {
      encoding: "utf8",
    });

  const overview = run();
  assert.equal(overview.status, 0);
  assert.equal(overview.stderr, "");
  assert.ok(overview.stdout.trimEnd().split("\n").length <= 16);
  assert.equal(run("--help").stdout, overview.stdout);
  assert.equal(run("-h").stdout, overview.stdout);
  assert.doesNotMatch(overview.stdout, /--width/);

  for (const command of ["render", "dev", "shows", "write", "docs", "feedback", "mcp"]) {
    assert.ok(overview.stdout.includes("  " + command + " "));
    const help = run(command, "--help");
    assert.equal(help.status, 0);
    assert.equal(help.stderr, "");
    assert.ok(help.stdout.startsWith("Usage: tsdraft " + command));
    assert.ok(help.stdout.trimEnd().split("\n").length <= 24);
    assert.equal(help.stdout.includes("--width"), command === "render");
  }

  assert.equal(
    run("docs", "command").stdout,
    readFileSync(new URL("../../docs/command.md", import.meta.url), "utf8"),
  );
  const missing = run("render");
  assert.equal(missing.status, 64);
  assert.equal(missing.stdout, "");
  assert.equal(missing.stderr, "Give a drawing file.\nRun tsdraft render --help for usage.\n");
  assert.equal(run("typo").stderr, 'Unknown command "typo".\nRun tsdraft --help for usage.\n');
});
