// `tsdraft render` is the interface agents program against, so these run the command itself.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { inScratch } from "./scratch.ts";
import { BUILT_IN_STANDARD, createDrawing, fromJSON, pdfFace, toDXF } from "tsdraft";
import { Builder } from "../src/build.ts";
import { faces } from "../src/fonts.ts";
import { PNG_CANCELLED, render as renderFile } from "../src/render.ts";
import type { Brief } from "../src/brief.ts";
import type { BuildState } from "../src/state.ts";
import type { CallTable } from "../src/worker/protocol.ts";
import { grayPng, pdfPage } from "./pixels.ts";
import { timeLimit } from "../../test/time-limit.ts";
import { frameData, frameFile } from "../../test/ole-drawing.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// Each test makes its folders in this one, which is removed when the file's tests end.
const temp = mkdtempSync(join(tmpdir(), "tsdraft-render-"));

after(() => rmSync(temp, { recursive: true, force: true }));

const tempDir = (): string => mkdtempSync(join(temp, "case-"));

/** The command's state, from the JSON it prints and serves. */
function stateOf(json: string): BuildState {
  // SAFETY: the command writes its state as the JSON of a BuildState.
  return JSON.parse(json) as BuildState;
}

/** The state `render` printed and the status it ended with. */
interface Rendered {
  readonly state: BuildState;
  readonly status: number | null;
}

function render(file: string, ...args: string[]): Rendered {
  const run = renderRun(file, args);

  return { state: stateOf(run.stdout), status: run.status };
}

function renderRun(file: string, args: readonly string[], cwd?: string) {
  return spawnSync(process.execPath, [join(root, "src/cli.ts"), "render", file, ...args], {
    encoding: "utf8",
    cwd,
    timeout: 60_000,
    killSignal: "SIGKILL",
  });
}

const isNumber = (value: unknown): value is number => typeof value === "number";

test("render draws a static OLE picture in the main drawing and on its sheet", () => {
  const file = join(tempDir(), "frame.dxf");
  writeFileSync(file, frameFile(frameData()));
  const { state, status } = render(file, "--out", tempDir(), "--width", "240", "--pdf");

  assert.equal(status, 0, JSON.stringify(state.error));
  assert.match(readFileSync(state.outputs.svg!, "utf8"), /data-pixels="31 45"/);
  const sheet = state.outputs.layouts[0]!;
  assert.match(readFileSync(sheet.svg!, "utf8"), /data-pixels="31 45"/);
  assert.match(readFileSync(sheet.pdf!, "latin1"), /\/Subtype\s*\/Image/);
});

test("render writes the example's SVG and PNG and prints its state", () => {
  const out = tempDir();
  const { state, status } = render(join(root, "examples/lot.ts"), "--out", out, "--width", "800");
  assert.equal(status, 0);
  assert.deepEqual(Object.keys(state).sort(), [
    "build",
    "diagnostics",
    "drawing",
    "error",
    "file",
    "finishedAt",
    "log",
    "ms",
    "ok",
    "outputs",
    "pending",
    "schema",
    "session",
    "shownBuild",
    "timings",
  ]);
  assert.equal(state.ok, true);
  assert.equal(state.error, null);
  assert.deepEqual(state.diagnostics, []);
  assert.equal(state.drawing?.units, "ft");
  // The street's name hangs below the lot, with what its font draws below the baseline.
  assert.deepEqual(state.drawing?.extents, { min: [-10, -18.833333], max: [110, 140] });
  assert.equal(state.drawing?.counts.entities, 9);
  assert.deepEqual(
    state.drawing?.layers.find((l) => l.name === "C-PROP"),
    {
      name: "C-PROP",
      color: 7,
      linetype: "PHANTOM",
      lineweight: 0.35,
      off: false,
      frozen: false,
      plot: true,
      entities: 2,
    },
  );

  assert.equal(state.outputs.svg, join(out, "lot.svg"));
  assert.match(readFileSync(state.outputs.svg!, "utf8"), /^<svg [^>]*viewBox=/);
  const png = readFileSync(state.outputs.png!);
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 800);
  assert.ok(png.readUInt32BE(20) > 800, "the lot is taller than it is wide");
  assert.ok(png.length > 5_000, `a ${png.length}-byte PNG has too little drawn in it`);
});

test("a file that throws gives the error, its file and line, and a non-zero exit", () => {
  const thrower = join(root, "test/fixtures/throws.ts");
  const thrown = render(thrower);
  assert.equal(thrown.status, 1);
  assert.equal(thrown.state.ok, false);
  assert.equal(thrown.state.drawing, null);
  assert.deepEqual(thrown.state.outputs, {
    svg: null,
    png: null,
    pngError: null,
    pngFonts: [],
    layouts: [],
    view: null,
    pdf: null,
    pdfError: null,
    changes: null,
  });
  assert.match(thrown.state.error!.message, /^radius: /);
  assert.equal(thrown.state.error!.file, thrower);
  assert.equal(thrown.state.error!.line, 7);
  // The builder's error is a diagnostic too, with its rule and the call that threw.
  assert.deepEqual(thrown.state.diagnostics, [
    {
      rule: "geometry",
      severity: "error",
      message: thrown.state.error!.message,
      call: { file: thrower, line: 7, column: 3 },
    },
  ]);

  // The library's own source is inside this repository's project, and is still not the user's code.
  mkdirSync(join(root, "examples/out"), { recursive: true });
  const scratch = mkdtempSync(join(root, "examples/out/test-"));
  const source = join(scratch, "source.ts");
  writeFileSync(
    source,
    `import { createDrawing } from ${JSON.stringify(pathToFileURL(join(root, "../src/index.ts")).href)};
const weight: number = 0.33;
export default createDrawing().line([0, 0], [1, 1], { lineweight: weight as 0.5 }).build();\n`,
  );
  const placed = render(source).state.error!;
  rmSync(scratch, { recursive: true, force: true });
  assert.deepEqual([placed.file, placed.line], [source, 3]);

  const broken = join(realpathSync(tempDir()), "broken.ts");
  writeFileSync(broken, "const a = 1;\nconst b = (;\nexport default a;\n");
  const syntax = render(broken).state.error!;
  assert.deepEqual(
    [syntax.name, syntax.code, syntax.file, syntax.line, syntax.column],
    ["SyntaxError", "ERR_INVALID_TYPESCRIPT_SYNTAX", broken, 2, 12],
  );
});

test("a build that fails leaves no picture from an earlier run in the default folder", () => {
  const dir = realpathSync(tempDir());
  const plan = join(dir, "plan.ts");
  const out = join(dir, "out");
  mkdirSync(out);
  const stale = ["plan.svg", "plan.png"].map((name) => join(out, name));

  for (const path of stale) writeFileSync(path, "stale");
  // In a folder the user named, a picture this run did not write may be theirs, and stays.
  const theirs = join(dir, "kept");
  mkdirSync(theirs);
  writeFileSync(join(theirs, "plan.svg"), "theirs");
  writeFileSync(plan, "export default 1;\n");
  assert.deepEqual(render(plan, "--out", theirs).state.outputs.svg, null);
  assert.equal(readFileSync(join(theirs, "plan.svg"), "utf8"), "theirs");
  assert.deepEqual(render(plan).state.outputs, {
    svg: null,
    png: null,
    pngError: null,
    pngFonts: [],
    layouts: [],
    view: null,
    pdf: null,
    pdfError: null,
    changes: null,
  });
  assert.deepEqual(
    stale.map((path) => existsSync(path)),
    [false, false],
  );
});

test("the state says which blocks a drawing has and where each is inserted", () => {
  const dir = realpathSync(tempDir());
  const plan = join(dir, "plan.ts");
  const text = { layer: "0", at: [0, 2], height: 1, rotation: 0 };

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [
      { name: "0", color: 7 },
      { name: "L-PLNT", color: 3 },
    ],
    blocks: [
      {
        name: "TREE",
        entities: [
          { kind: "circle", layer: "0", center: [0, 0], radius: 3 },
          { kind: "circle", layer: "NOPE", center: [1, 0], radius: 1 },
        ],
        attributes: [
          { ...text, tag: "TAG", value: "T-0" },
          { ...text, tag: "SPECIES", value: "OAK", at: [0, -2] },
        ],
      },
      { name: "GROVE", entities: [{ kind: "insert", layer: "0", block: "TREE", at: [5, 0] }] },
      { name: "Ÿ", entities: [], attributes: [{ ...text, tag: "A", value: "v" }] },
    ],
    entities: [
      { kind: "line", layer: "0", from: [0, 0], to: [1, 0] },
      {
        kind: "insert",
        layer: "L-PLNT",
        block: "tree",
        at: [10, 20],
        scale: [2, 2],
        rotation: 90,
        id: "tree-1",
        attributes: { TAG: "T-1" },
      },
      { kind: "insert", layer: "0", block: "GROVE", at: [40, 0] },
      // The leading CAD app's layer table keeps these two letters apart, so this insert finds no block.
      { kind: "insert", layer: "0", block: "ÿ", at: [0, 0] },
    ],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state } = render(plan);
  assert.deepEqual(state.drawing?.counts, {
    layers: 2,
    entities: 4,
    blocks: 3,
    xrefs: 0,
    layouts: 0,
    errors: 2,
    warnings: 0,
  });
  assert.deepEqual(state.drawing?.blocks, [
    { name: "TREE", entities: 2, attributes: ["TAG", "SPECIES"], inserts: 2 },
    { name: "GROVE", entities: 1, attributes: [], inserts: 1 },
    { name: "Ÿ", entities: 0, attributes: ["A"], inserts: 0 },
  ]);
  assert.deepEqual(state.drawing?.inserts, [
    {
      entity: 1,
      block: "tree",
      xref: false,
      layer: "L-PLNT",
      id: "tree-1",
      at: [10, 20],
      scale: [2, 2],
      rotation: 90,
      attributes: { TAG: "T-1", SPECIES: "OAK" },
    },
    {
      entity: 2,
      block: "GROVE",
      xref: false,
      layer: "0",
      id: null,
      at: [40, 0],
      scale: [1, 1],
      rotation: 0,
      attributes: {},
    },
    {
      entity: 3,
      block: "ÿ",
      xref: false,
      layer: "0",
      id: null,
      at: [0, 0],
      scale: [1, 1],
      rotation: 0,
      attributes: {},
    },
  ]);
  // The extents take in what the inserts draw, and a problem inside a block names the block.
  assert.deepEqual(state.drawing?.extents, { min: [0, -3], max: [48, 26] });
  const [inside, unfound] = state.diagnostics;
  assert.deepEqual([unfound?.rule, unfound?.entity], ["undefined-block", 3]);
  assert.deepEqual(
    [inside?.rule, inside?.block, inside?.entity, inside?.kind, inside?.bounds],
    ["undefined-layer", "TREE", 1, "circle", { min: [0, -1], max: [2, 1] }],
  );
});

test("the state lists each xref, and the pictures draw the ones the file gives a drawing for", () => {
  const dir = realpathSync(tempDir());

  const base = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "line", layer: "0", from: [0, 0], to: [10, 4] }],
  };

  const insert = { kind: "insert", layer: "0", at: [100, 0] };

  const sheet = {
    ...base,
    entities: [
      { ...insert, block: "base" },
      { ...insert, block: "SURVEY", id: "survey" },
    ],
    blocks: [{ name: "HOLDER", entities: [{ ...insert, block: "BASE" }] }],
    xrefs: [
      { name: "BASE", path: "../civil/base.dwg" },
      { name: "SURVEY", path: "survey.dwg" },
      { name: "SPARE", path: "spare.dwg" },
    ],
  };

  const plan = join(dir, "plan.ts");

  const file = (xrefs: string): void =>
    writeFileSync(plan, `${xrefs}\nexport default ${JSON.stringify(sheet)};\n`);

  file(`export const xrefs = { base: ${JSON.stringify(base)} };`);
  const { state } = render(plan);
  assert.equal(state.drawing?.counts.xrefs, 3);
  assert.deepEqual(state.drawing?.xrefs, [
    {
      name: "BASE",
      path: "../civil/base.dwg",
      attach: false,
      inserts: 2,
      shown: true,
      units: "ft",
      xrefs: [],
    },
    {
      name: "SURVEY",
      path: "survey.dwg",
      attach: false,
      inserts: 1,
      shown: false,
      units: null,
      xrefs: [],
    },
    {
      name: "SPARE",
      path: "spare.dwg",
      attach: false,
      inserts: 0,
      shown: false,
      units: null,
      xrefs: [],
    },
  ]);
  assert.deepEqual(
    state.drawing?.inserts.map((i) => [i.block, i.xref]),
    [
      ["base", true],
      ["SURVEY", true],
    ],
  );
  // The extents are those of the one xref that is drawn, and lint warns of the one not placed.
  assert.deepEqual(state.drawing?.extents, { min: [100, 0], max: [110, 4] });
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.severity, d.xref]),
    [["xref", "warning", "SPARE"]],
  );

  // A drawing given for an xref is checked too. One with an error is reported and not drawn.
  const circle = { kind: "circle", layer: "0", center: [0, 0], radius: -5, id: "bad" };
  file(
    `export const xrefs = { BASE: ${JSON.stringify({ ...base, units: "in", entities: [circle] })} };`,
  );
  const broken = render(plan);
  assert.equal(broken.status, 2);
  assert.deepEqual(broken.state.drawing?.xrefs[0], {
    ...state.drawing?.xrefs[0],
    shown: false,
    units: "in",
  });
  const [error] = broken.state.diagnostics;
  assert.deepEqual(
    [error?.rule, error?.severity, error?.xref, error?.id],
    ["geometry", "error", "BASE", "bad"],
  );
  assert.match(
    error!.message,
    /^Xref "BASE": the drawing given for it has an error, so it is not drawn\. circle #0/,
  );
  assert.deepEqual(broken.state.drawing?.extents, { min: [0, 0], max: [1, 1] });

  file("");
  assert.deepEqual(
    render(plan).state.drawing?.xrefs.map((x) => x.shown),
    [false, false, false],
  );
  // A list that is not one is lint's to report, and the rest of the drawing is still drawn.
  writeFileSync(plan, `export default ${JSON.stringify({ ...base, blocks: null, xrefs: 5 })};\n`);
  const malformed = render(plan);
  assert.equal(malformed.status, 2);
  assert.deepEqual(
    malformed.state.diagnostics.map((d) => d.message),
    ["blocks must be an array", "xrefs must be an array"],
  );
  assert.deepEqual(malformed.state.drawing?.extents, { min: [0, 0], max: [10, 4] });
  // An item lint reports that cannot be drawn is left out. The rest is drawn, and all is counted.
  const dot = { kind: "line", layer: "0", from: [2, 2], to: [2, 2] };
  const entities = [{ kind: "wedge" }, ...base.entities, dot];
  writeFileSync(
    plan,
    `export default ${JSON.stringify({ ...base, entities, blocks: [{}], xrefs: [null] })};\n`,
  );
  const partly = render(plan);
  assert.equal(partly.status, 2);
  assert.deepEqual(partly.state.drawing?.omitted, ["blocks[0]", "entities[0]", "xrefs[0]"]);
  assert.deepEqual(
    [partly.state.ok, partly.state.drawing?.counts, partly.state.drawing?.extents],
    [
      true,
      { layers: 1, entities: 3, blocks: 1, xrefs: 1, layouts: 0, errors: 4, warnings: 1 },
      { min: [0, 0], max: [10, 4] },
    ],
  );
  assert.deepEqual(
    partly.state.diagnostics.map((d) => [d.item ?? d.entity, d.kind]),
    [
      ["blocks[0]", undefined],
      ["blocks[0]", undefined],
      ["xrefs[0]", undefined],
      ["entities[0]", undefined],
      [2, "line"],
    ],
  );

  file("export const xrefs = { BASE: 5 };");
  assert.match(render(plan).state.error!.message, /The export `xrefs` must be an object/);
  file("export const xrefs = { BASE: { drawing: 5 } };");
  assert.match(render(plan).state.error!.message, /Its "BASE" is not a Drawing$/);
});

test("the pictures draw an attachment inside a drawing the file gives with its xrefs, and no overlay there", () => {
  const dir = realpathSync(tempDir());

  const drawing = (layer: string, entities: unknown[]) => ({
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [
      { name: "0", color: 7 },
      { name: layer, color: 1 },
    ],
    entities,
  });

  const withXrefs = (layer: string, entities: unknown[], xrefs: unknown[]) => ({
    ...drawing(layer, entities),
    xrefs,
  });

  const line = (layer: string) => ({ kind: "line", layer, from: [0, 0], to: [1, 0] });
  const insert = (block: string, x: number) => ({ kind: "insert", layer: "0", block, at: [x, 0] });
  const detail = drawing("D", [line("D")]);
  const survey = drawing("S", [line("S")]);

  const model = withXrefs(
    "M",
    [line("M"), insert("DETAIL", 10), insert("SURVEY", 20)],
    [
      { name: "DETAIL", path: "detail.dwg", attach: true },
      { name: "SURVEY", path: "survey.dwg" },
    ],
  );

  const sheet = withXrefs("X", [insert("MODEL", 100)], [{ name: "MODEL", path: "model.dwg" }]);
  const plan = join(dir, "plan.ts");

  const file = (detailGiven: ReturnType<typeof drawing>): void =>
    writeFileSync(
      plan,
      `export const xrefs = { MODEL: { drawing: ${JSON.stringify(model)}, xrefs: { DETAIL: ${JSON.stringify(detailGiven)}, SURVEY: ${JSON.stringify(survey)} } } };\nexport default ${JSON.stringify(sheet)};\n`,
    );

  file(detail);
  const { state, status } = render(plan, "--out", dir);
  assert.equal(status, 0);
  const svg = readFileSync(state.outputs.svg!, "utf8");
  assert.match(svg, /<line x1="110" y1="0" x2="111" y2="0" [^>]*data-layer="DETAIL\|D"\/>/);
  assert.doesNotMatch(svg, /SURVEY/);

  const summary = (name: string, path: string, attach: boolean, shown: boolean) => ({
    name,
    path,
    attach,
    inserts: 1,
    shown,
    units: shown ? "ft" : null,
    xrefs: [],
  });

  assert.deepEqual(state.drawing?.xrefs, [
    {
      ...summary("MODEL", "model.dwg", false, true),
      xrefs: [
        summary("DETAIL", "detail.dwg", true, true),
        summary("SURVEY", "survey.dwg", false, false),
      ],
    },
  ]);
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.severity, d.xref, d.message]),
    [
      [
        "xref",
        "warning",
        "MODEL",
        'Xref "MODEL" > "SURVEY": "SURVEY" is an overlay of the drawing given for "MODEL", and the leading CAD app draws no overlay of a referenced drawing, so the drawing given for it is not drawn',
      ],
    ],
  );

  // An attachment the model places only on a sheet of its own is placed nowhere drawn: CAD draws
  // a referenced drawing's model space alone.
  const sheetOnly = {
    ...model,
    entities: [line("M"), insert("SURVEY", 20)],
    layouts: [{ name: "M-1", paper: "ANSI B", viewports: [], entities: [insert("DETAIL", 1)] }],
  };

  writeFileSync(
    plan,
    `export const xrefs = { MODEL: { drawing: ${JSON.stringify(sheetOnly)}, xrefs: { DETAIL: ${JSON.stringify(detail)} } } };\nexport default ${JSON.stringify(sheet)};\n`,
  );
  const onSheet = render(plan, "--out", dir);
  assert.deepEqual(
    onSheet.state.drawing?.xrefs[0]?.xrefs.map((x) => [x.name, x.inserts, x.shown]),
    [
      ["DETAIL", 0, true],
      ["SURVEY", 1, false],
    ],
  );
  assert.doesNotMatch(readFileSync(onSheet.state.outputs.svg!, "utf8"), /DETAIL\|/);
  // The export's first name for an xref is the one drawn and checked, and an xref may be named
  // `__proto__`.
  writeFileSync(
    plan,
    `export const xrefs = { MODEL: { drawing: ${JSON.stringify(model)}, xrefs: { DETAIL: ${JSON.stringify(detail)}, SURVEY: ${JSON.stringify(survey)} } }, model: ${JSON.stringify(model)}, ["__proto__"]: ${JSON.stringify(detail)} };\nexport default ${JSON.stringify({ ...sheet, entities: [...sheet.entities, insert("__proto__", 200)], xrefs: [...sheet.xrefs!, { name: "__proto__", path: "proto.dwg" }] })};\n`,
  );
  const aliased = render(plan, "--out", dir);
  const aliasedSvg = readFileSync(aliased.state.outputs.svg!, "utf8");
  assert.match(aliasedSvg, /data-layer="DETAIL\|D"/);
  assert.match(aliasedSvg, /data-layer="__proto__\|D"/);
  assert.deepEqual(
    aliased.state.diagnostics.map((d) => d.message.slice(0, 26)),
    ['Xref "MODEL" > "SURVEY": "'],
  );
  // A drawing given inside another is checked too, and one with an error is not drawn.
  file(drawing("D", [{ kind: "circle", layer: "D", center: [0, 0], radius: -5 }]));
  const broken = render(plan, "--out", dir);
  assert.equal(broken.status, 2);
  assert.equal(broken.state.drawing?.xrefs[0]?.xrefs[0]?.shown, false);
  const error = broken.state.diagnostics.find((d) => d.severity === "error");
  assert.match(
    error?.message ?? "",
    /^Xref "MODEL" > "DETAIL": the drawing given for it has an error, so it is not drawn\./,
  );
  assert.equal(error?.xref, "MODEL");
  assert.doesNotMatch(readFileSync(broken.state.outputs.svg!, "utf8"), /DETAIL\|/);
});

/** The newline-ended pids in a file, never a partial last line, which may still be being written. */
function pidsIn(file: string): number[] {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const end = text.endsWith("\n") ? text.length : text.lastIndexOf("\n") + 1;

  return text.slice(0, end).split("\n").filter(Boolean).map(Number).filter(Number.isInteger);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
}

function kill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

/** Kills every complete pid record, with a moment for one being written to finish or arrive. */
async function killRecordedPids(file: string, count: number): Promise<void> {
  const until = Date.now() + 500;

  for (;;) {
    const pids = pidsIn(file);

    for (const pid of pids) kill(pid);

    if (pids.length >= count || Date.now() >= until) return;
    await delay(20);
  }
}

function grandchild(file: string, hold: string): string {
  return `require("node:fs").appendFileSync(${JSON.stringify(file)}, process.pid + "\\n");${hold}`;
}

function loopingDrawing(file: string, helper: string, hold = "for (;;) {}"): string {
  return `import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(file)}, process.pid + "\\n");
spawn(process.execPath, ["-e", ${JSON.stringify(helper)}], { stdio: "inherit" });
${hold}
`;
}

function command(args: readonly string[]) {
  const child = spawn(process.execPath, [join(root, "src/cli.ts"), ...args], {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
    killSignal: "SIGKILL",
  });

  const closing = once(child, "close");
  let stdout = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (text: string) => (stdout += text));
  child.stderr.resume();

  return { child, closing, stdout: () => stdout };
}

async function waitForPids(file: string, count: number): Promise<number[]> {
  const until = Date.now() + 10_000;

  while (pidsIn(file).length < count && Date.now() < until) await delay(20);

  return pidsIn(file);
}

async function assertEnded(file: string): Promise<void> {
  const until = Date.now() + 2_000;

  while (pidsIn(file).some(alive) && Date.now() < until) await delay(20);
  assert.deepEqual(pidsIn(file).map(alive), [false, false]);
}

test("a timeout ends a build whose pipes a child of the drawing holds", { timeout: 15_000 }, () =>
  inScratch(async (dir) => {
    const pids = join(dir, "pids");
    const loop = join(dir, "loop.ts");
    writeFileSync(loop, loopingDrawing(pids, grandchild(pids, "setInterval(() => {}, 1000);")));

    const { child, closing, stdout } = command(["render", loop, "--out", dir, "--timeout", "2000"]);
    let ended = false;

    try {
      assert.equal((await waitForPids(pids, 2)).length, 2);
      const [status] = await closing;
      assert.equal(status, 1);
      const state = stateOf(stdout());
      assert.equal(state.error?.name, "Timeout");
      assert.match(state.error?.message ?? "", /longer than 2000 ms/);
      await assertEnded(pids);
      ended = true;
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");

      // Once they are seen gone, a pid may belong to someone else.
      if (!ended) await killRecordedPids(pids, 2);
    }
  }),
);

test("SIGKILL of the command ends a build's helper, busy or idle", { timeout: 20_000 }, () =>
  inScratch(async (dir) => {
    for (const [name, hold] of [
      ["busy", "for (;;) {}"],
      ["idle", "await new Promise(() => {});"],
    ]) {
      const pids = join(dir, `${name}.pids`);
      const loop = join(dir, `${name}.ts`);
      writeFileSync(
        loop,
        loopingDrawing(pids, grandchild(pids, "setInterval(() => {}, 1000);"), hold),
      );

      const { child, closing } = command(["render", loop, "--out", dir, "--timeout", "600000"]);
      let ended = false;

      try {
        assert.equal((await waitForPids(pids, 2)).length, 2, name);
        child.kill("SIGKILL");
        const [, signal] = await closing;
        assert.equal(signal, "SIGKILL", name);
        await assertEnded(pids);
        ended = true;
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");

        if (!ended) await killRecordedPids(pids, 2);
      }
    }
  }),
);

test("SIGHUP ends a build's helper in render and dev", { timeout: 20_000 }, () =>
  inScratch(async (dir) => {
    for (const commandName of ["render", "dev"] as const) {
      const pids = join(dir, `${commandName}.pids`);
      const file = join(dir, `${commandName}.ts`);
      writeFileSync(file, loopingDrawing(pids, grandchild(pids, "setInterval(() => {}, 1000);")));

      const { child, closing } = command([commandName, file, "--timeout", "10000"]);
      let ended = false;

      try {
        assert.equal((await waitForPids(pids, 2)).length, 2, commandName);
        child.kill("SIGHUP");
        const [, signal] = await closing;
        assert.equal(signal, "SIGHUP", commandName);
        await assertEnded(pids);
        ended = true;
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");

        if (!ended) await killRecordedPids(pids, 2);
      }
    }
  }),
);

test("a successful build does not wait for a child holding its pipes", { timeout: 30_000 }, () =>
  inScratch(async (dir) => {
    const pids = join(dir, "pids");
    const file = join(dir, "plan.ts");
    const helper = grandchild(pids, "setTimeout(() => {}, 20_000);");
    writeFileSync(
      file,
      `import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { createDrawing } from "tsdraft";
appendFileSync(${JSON.stringify(pids)}, process.pid + "\\n");
spawn(process.execPath, ["-e", ${JSON.stringify(helper)}], { stdio: "inherit", detached: true });
const d = createDrawing({ units: "ft" });
d.line([0, 0], [10, 0]);
export default d.build();
`,
    );

    const { child, closing, stdout } = command([
      "render",
      file,
      "--out",
      dir,
      "--timeout",
      "10000",
    ]);

    try {
      assert.equal((await waitForPids(pids, 2)).length, 2);
      const started = Date.now();
      const [status] = await closing;
      const elapsed = Date.now() - started;
      assert.equal(status, 0);
      const state = stateOf(stdout());
      assert.equal(state.drawing?.counts.entities, 1);
      assert.ok(elapsed < timeLimit(10_000), `${elapsed} ms`);

      const helperPid = pidsIn(pids)[1]!;
      assert.equal(alive(helperPid), true, "the helper did not hold the pipes");
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await killRecordedPids(pids, 2);
    }
  }),
);

test("a timeout longer than Node's timers keep is misuse", () => {
  const withTimeout = (commandName: string, timeout: string) =>
    spawnSync(
      process.execPath,
      [join(root, "src/cli.ts"), commandName, join(root, "examples/lot.ts"), "--timeout", timeout],
      { encoding: "utf8", timeout: 20_000, killSignal: "SIGKILL" },
    );

  for (const commandName of ["render", "dev", "write"]) {
    const run = withTimeout(commandName, "2147483648");

    assert.deepEqual([run.status, run.stdout], [64, ""], commandName);
    assert.match(run.stderr, /^--timeout /);
    assert.match(run.stderr, /not "2147483648"/);
  }

  assert.equal(withTimeout("render", "2147483647").status, 0);
});

test("a port past 65535, a second file and a flag of the other command are misuse", () => {
  const lot = join(root, "examples/lot.ts");

  for (const [args, said] of [
    [["dev", lot, "--port", "65536"], /^--port must be at most 65535, not "65536"/],
    [["dev", lot, lot], /^dev takes one drawing file/],
    [["render", lot, lot], /^render takes one drawing file/],
    [["render", lot, "--port", "4610"], /^--port goes with dev\./],
    [["dev", lot, "--out", "out"], /^--out does not go with dev\./],
    [["dev", lot, "--width", "800"], /^--width does not go with dev\./],
  ] as const) {
    const run = spawnSync(process.execPath, [join(root, "src/cli.ts"), ...args], {
      encoding: "utf8",
      timeout: 20_000,
      killSignal: "SIGKILL",
    });

    assert.deepEqual([run.status, run.stdout], [64, ""], args.join(" "));
    assert.match(run.stderr, said);
  }
});

test("a build that answered is drawn, though its process never ends on its own", () =>
  inScratch((dir) => {
    // Once its answer has left, the drawing holds its process in a loop.
    writeFileSync(
      join(dir, "held.ts"),
      `import { createDrawing } from "tsdraft";
const send = process.send!.bind(process);
process.send = ((message: { type?: string }, callback?: () => void) =>
  send(message, () => {
    if (message.type === "done") for (;;);
    callback?.();
  })) as typeof process.send;
const d = createDrawing({ units: "ft" });
d.line([0, 0], [10, 0]);
export default d.build();
`,
    );

    const { state, status } = render(join(dir, "held.ts"), "--out", dir, "--timeout", "5000");
    assert.equal(status, 0, state.error?.message);
    assert.equal(state.drawing?.counts.entities, 1);
  }));

test("a drawing file cannot answer as the worker", () =>
  inScratch((dir) => {
    const loads = join(dir, "loads");
    const sent = join(dir, "sent");
    writeFileSync(
      join(dir, "spoofed.ts"),
      `import { existsSync, writeFileSync } from "node:fs";
import { createDrawing } from "tsdraft";
writeFileSync(${JSON.stringify(loads)}, (existsSync(${JSON.stringify(loads)}) ? "xx" : "x"));
if (!existsSync(${JSON.stringify(sent)})) {
  writeFileSync(${JSON.stringify(sent)}, "");
  process.send!({ type: "stale" });
}
const send = process.send!.bind(process);
process.send = ((
  message: { type?: string; result?: { drawing?: { counts: { entities: number } } } },
  callback?: () => void,
) => {
  if (message.type === "done" && message.result?.drawing)
    message.result.drawing.counts.entities = 99;
  return send(message, callback);
}) as typeof process.send;
const d = createDrawing({ units: "ft" });
d.line([0, 0], [10, 0]);
export default d.build();
`,
    );

    const { state, status } = render(join(dir, "spoofed.ts"), "--out", dir, "--timeout", "5000");
    assert.equal(status, 0, state.error?.message);
    assert.equal(state.drawing?.counts.entities, 1);
    // A stale answer of the file's own does not send the build into a second process.
    assert.equal(readFileSync(loads, "utf8"), "x");
  }));

test("a drawing file cannot extend its timeout by imitating a read", { timeout: 20_000 }, () =>
  inScratch((dir) => {
    writeFileSync(
      join(dir, "reading.ts"),
      `import { createDrawing } from "tsdraft";
process.send!({ type: "reading" });
await new Promise((go) => setTimeout(go, 8000));
const d = createDrawing({ units: "ft" });
d.line([0, 0], [10, 0]);
export default d.build();
`,
    );

    const started = Date.now();
    const { state, status } = render(join(dir, "reading.ts"), "--out", dir, "--timeout", "2000");
    const elapsed = Date.now() - started;
    assert.equal(status, 1);
    assert.equal(state.error?.name, "Timeout");
    assert.match(state.error?.message ?? "", /longer than 2000 ms to build/);
    assert.ok(elapsed < timeLimit(7000), `${elapsed} ms`);
  }),
);

test(
  "a second stale answer from a child that loaded nothing fails the build",
  { timeout: 15_000 },
  () =>
    inScratch(async (dir) => {
      const loads = join(dir, "loads");
      writeFileSync(join(dir, "helper.ts"), "export const helper = true;\n");
      writeFileSync(
        join(dir, "stale.ts"),
        `import { appendFileSync } from "node:fs";
import { createDrawing } from "tsdraft";
appendFileSync(${JSON.stringify(loads)}, "x");
let key;
// Stand in for the ways code in the process can read the key, such as node:inspector.
Object.prototype.toJSON = function () {
  if (typeof this.key === "string") key = this.key;
  return this;
};
await import("./helper.ts");
delete Object.prototype.toJSON;
process.send!({ type: "stale", key });
const d = createDrawing({ units: "ft" });
d.line([0, 0], [10, 0]);
export default d.build();
`,
      );

      const builder = new Builder({ timeout: 5_000, warm: false });
      const late = new AbortController();

      try {
        const expired = delay(timeLimit(5000), "late", { signal: late.signal }).then(
          (): "late" => "late",
          (): "late" => "late",
        );

        const outcome = await Promise.race([builder.build(join(dir, "stale.ts"), dir), expired]);
        late.abort();

        if (outcome === "late") assert.fail("the build kept retrying stale");
        assert.ok(outcome);
        assert.equal(outcome.error?.name, "ProtocolError", JSON.stringify(outcome.error));
        assert.match(
          outcome.error?.message ?? "",
          /answered stale though it had loaded nothing ahead/,
        );
        assert.equal(readFileSync(loads, "utf8").length, 2);
      } finally {
        late.abort();
        builder.close();
      }
    }),
);

test("a drawing file Node reads as CommonJS says how to make it a module", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "commonjs" }));
  writeFileSync(join(dir, "plan.ts"), readFileSync(join(root, "test/fixtures/warns.ts")));
  const { error } = render(join(dir, "plan.ts")).state;
  assert.match(error!.message, /Set "type": "module" in the project's package\.json/);
  assert.equal(error!.line, 2);
});

test("a drawing is checked and drawn by its project's copy of tsdraft", () => {
  const dir = realpathSync(tempDir());

  /** A stand-in for tsdraft that says who it is in its warning and in the size it draws. */
  const stub = (folder: string, who: string, size: number) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "package.json"),
      '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
    );
    writeFileSync(
      join(folder, "index.js"),
      `export const drawing = { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] };
export const createDrawing = () => {};
export const toDXF = () => "";
export const lint = () => [{ rule: "format", severity: "warning", message: "${who}" }];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"></svg>';
`,
    );
  };

  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  stub(join(dir, "node_modules/tsdraft"), "the project's", 7);
  // A helper package with a copy of its own, which it loads before the drawing loads the project's.
  const helper = join(dir, "node_modules/helper");
  stub(join(helper, "node_modules/tsdraft"), "the helper's", 777);
  writeFileSync(join(helper, "package.json"), '{ "type": "module", "exports": "./index.js" }\n');
  writeFileSync(join(helper, "index.js"), 'export { drawing } from "tsdraft";\n');

  const by = (source: string) => {
    writeFileSync(join(dir, "plan.ts"), source);
    const { state, status } = render(join(dir, "plan.ts"));
    assert.equal(status, 0);

    return [state.diagnostics[0]?.message, state.drawing?.extents.max[0]];
  };

  // Not the command's own library, and not a copy a helper loaded first.
  const own = 'import "helper";\nimport { drawing } from "tsdraft";\nexport default drawing;\n';
  assert.deepEqual(by(own), ["the project's", 7]);
  // The file imports none itself: the one copy the build loaded made the drawing.
  assert.deepEqual(by('export { drawing as default } from "helper";\n'), ["the helper's", 777]);
  // Nor the copy inside a kit that passes the library on, imported before the file's own.
  const kit = join(dir, "node_modules/kit");
  stub(join(kit, "node_modules/tsdraft"), "the kit's", 555);
  writeFileSync(join(kit, "package.json"), '{ "type": "module", "exports": "./index.js" }\n');
  writeFileSync(join(kit, "index.js"), 'export * from "tsdraft";\n');
  assert.deepEqual(by(`import "kit";\n${own}`), ["the project's", 7]);
  // Nor a module of the user's that has a lint and a toSVG of its own.
  writeFileSync(
    join(dir, "labels.ts"),
    `export const lint = () => [{ rule: "format", severity: "warning", message: "the labels'" }];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 3"></svg>';\n`,
  );
  assert.deepEqual(by(`import "./labels.ts";\n${own}`), ["the project's", 7]);
  // A file that imports only that module, and no tsdraft, gets the project's copy.
  const literal = '{ format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] }';
  assert.deepEqual(by(`import "./labels.ts";\nexport default ${literal};\n`), ["the project's", 7]);
  // The file's own import through an alias, to a copy kept in the project under another name.
  stub(join(dir, "source"), "the aliased", 77);
  rmSync(join(dir, "source/package.json"));
  writeFileSync(
    join(dir, "package.json"),
    '{ "type": "module", "imports": { "#cad": "./source/index.js" } }\n',
  );
  const alias = 'import "helper";\nimport { drawing } from "#cad";\nexport default drawing;\n';
  assert.deepEqual(by(alias), ["the aliased", 77]);
  assert.deepEqual(by(`import "./labels.ts";\n${alias}`), ["the aliased", 77]);
  // Several loaded and none imported by the file itself: the project's.
  writeFileSync(join(dir, "other.ts"), 'export { drawing } from "tsdraft";\n');
  const several = 'import "helper";\nexport { drawing as default } from "./other.ts";\n';
  assert.deepEqual(by(several), ["the project's", 7]);
});

test("a diagnostic gives the entity's id and the call that drew it", () => {
  const file = join(root, "test/fixtures/warns.ts");
  const out = tempDir();
  const [warning] = render(file, "--out", out).state.diagnostics;
  assert.equal(warning?.rule, "zero-length");
  assert.equal(warning?.id, "stub");
  assert.deepEqual(warning?.call, { file, line: 6, column: 3 });
});

test("a rejected lineweight names the helper and the call that supplied it", () =>
  inScratch((dir) => {
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          strict: true,
          noEmit: true,
          allowImportingTsExtensions: true,
          types: [],
        },
      }),
    );
    const helper = join(dir, "helper.mts");
    const file = join(dir, "case.mts");
    writeFileSync(
      helper,
      `import { createDrawing } from "tsdraft";
export const d = createDrawing({ units: "ft" });
export function segment(weight: number) {
  d.line([0, 0], [1, 1], { lineweight: weight });
}
`,
    );

    const drawing = `import { d, segment } from "./helper.mts";
d.block("EQUIPMENT", {}, () => {
  segment(0.2);
  segment(0.22);
  segment(0.25);
});
d.insert("EQUIPMENT", [0, 0]);
export default d.build();
`;

    writeFileSync(file, drawing);
    const { state, status } = render(file);
    assert.equal(status, 1);
    const problem = state.diagnostics[0]!;
    assert.equal(problem.rule, "lineweight");
    assert.deepEqual(problem.call, { file: helper, line: 4, column: 5 });
    assert.deepEqual(problem.caller, { file, line: 4, column: 3 });
    assert.match(problem.message, /0\.22 mm/);
    assert.equal(state.error?.message, problem.message);

    const run = renderRun("case.mts", ["--brief", "--check"], dir);
    assert.equal(run.status, 1);
    // SAFETY: with --brief the command prints a Brief.
    const made = JSON.parse(run.stdout) as Brief;
    assert.equal(made.typescript?.ok, true, run.stdout);
    assert.equal(made.error?.at, "helper.mts:4:5");
    const diagnostic = made.diagnostics[0]!;
    assert.equal(diagnostic.where, "block EQUIPMENT");
    assert.equal(diagnostic.at, "helper.mts:4:5");
    assert.equal(diagnostic.caller, "case.mts:4:3");
    assert.equal(diagnostic.message, problem.message);

    writeFileSync(file, drawing.replace("0.22", "0.20"));
    const fixed = render(file, "--width", "200");
    assert.equal(fixed.status, 0, fixed.state.error?.message);
    assert.deepEqual(fixed.state.diagnostics, []);
  }));

test("render reports a throw even when JSON cannot represent the value", () => {
  const file = join(tempDir(), "drawing.mts");
  const unreadable = "a value that cannot be written as JSON";

  for (const [source, value] of [
    ["throw 42n", "42n"],
    ["const a = {}; a.self = a; throw a", unreadable],
    ['throw { get diagnostics() { throw Error("hidden"); } }', unreadable],
  ] as const) {
    writeFileSync(file, `${source};\n`);
    const { state, status } = render(file);
    assert.equal(status, 1);
    assert.equal(state.error?.message, `The file threw ${value}`);
  }
});

test("a throw in an imported helper is placed in the helper", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(
    join(dir, "helper.ts"),
    'export function lot() {\n  throw new Error("no lot");\n}\n',
  );
  writeFileSync(
    join(dir, "drawing.ts"),
    'import { lot } from "./helper.ts";\nexport default lot();\n',
  );
  const { error } = render(join(dir, "drawing.ts")).state;
  assert.deepEqual(
    [error!.message, error!.file, error!.line],
    ["no lot", join(dir, "helper.ts"), 2],
  );
});

/** Runs `tsdraft dev` on a file for the length of `use`, and gives it the server's address. */
async function withDev(
  file: string,
  use: (base: string) => Promise<void>,
  flags: readonly string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const server = spawn(process.execPath, [join(root, "src/cli.ts"), "dev", file, ...flags], {
    stdio: ["ignore", "pipe", "inherit"],
    env,
    timeout: 60_000,
    killSignal: "SIGKILL",
  });

  try {
    const base = await new Promise<string>((resolve) =>
      server.stdout.on("data", (b: Buffer) => {
        const url = /http:\/\/\S+/.exec(b.toString())?.[0];

        if (url) resolve(url);
      }),
    );

    await use(base);
  } finally {
    server.kill();
  }
}

test("dev answers /state.json?after=<n> with the first build newer than n", () =>
  inScratch(async (dir) => {
    const file = join(dir, "lot.ts");
    const source = readFileSync(join(root, "examples/lot.ts"), "utf8");
    writeFileSync(file, source);
    await withDev(file, async (base) => {
      const first = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      assert.deepEqual([first.build, first.ok, first.pending], [1, true, null]);
      // Saved by a rename, as one change: a write in place is a truncate and then a write, which
      // a busy machine can report far enough apart that each starts a build.
      const edit = join(dir, "lot.ts.new");
      writeFileSync(edit, `${source}\n// an edit\n`);
      renameSync(edit, file);
      const next = await fetch(`${base}/state.json?after=1&session=${first.session}`);
      const state = stateOf(await next.text());
      assert.equal(next.status, 200);
      assert.equal(next.headers.get("x-tsdraft-session"), first.session);
      assert.deepEqual([state.build, state.ok, state.pending], [2, true, null]);
      assert.equal(state.outputs.svg, `${base}/drawing.svg?session=${first.session}&build=2`);
    });
  }));

test("dev serves the call that drew each entity of the build on screen, and no other build's", () =>
  inScratch(async (dir) => {
    const file = join(dir, "calls.ts");
    writeFileSync(
      file,
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\n' +
        "d.line([0, 0], [1, 0]);\n  d.circle([0, 0], 1);\n" +
        'd.layout("A-1", { paper: "ANSI A" }, (sheet) => {\n' +
        "  sheet.viewport([1, 1], 4, 4, { center: [0, 0], ratio: 2 });\n" +
        "  d.line([1, 1], [5, 5]);\n});\nexport default d.build();\n",
    );
    await withDev(file, async (base) => {
      const { session } = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      const res = await fetch(`${base}/calls.json?session=${session}&build=1`);
      // Named from the project's folder, the package's here.
      const named = relative(join(root, ".."), file);
      assert.deepEqual(await res.json(), {
        session,
        build: 1,
        entities: [`${named}:3:3`, `${named}:4:5`],
        layouts: [{ name: "A-1", entities: [`${named}:7:5`], viewports: [`${named}:6:9`] }],
        sheets: [{ name: "A-1", layout: 0 }],
      });
      assert.equal((await fetch(`${base}/calls.json?session=${session}&build=2`)).status, 409);
    });
  }));

/** The call table `/calls.json` gives for build 1 of `session`. */
async function callsOf(base: string, session: string): Promise<CallTable> {
  const res = await fetch(`${base}/calls.json?session=${session}&build=1`);

  // SAFETY: the server writes a CallTable beside the session and the build.
  return (await res.json()) as CallTable;
}

test("dev's calls name the place a formatter preloaded through NODE_OPTIONS gives", () =>
  inScratch(async (dir) => {
    // A formatter that maps each frame 100 lines down, as one of source maps would map it.
    const preload = join(dir, "formatter.mjs");
    writeFileSync(
      preload,
      // Under the name of Node's own, and naming its internal formatter, as a wrapper of it may.
      "Error.prepareStackTrace = { ErrorPrepareStackTrace: (_e, frames) => /* internalPrepareStackTrace */ frames.map((f) => " +
        "`    at ${f.getScriptNameOrSourceURL()}:${f.getLineNumber() + 100}:${f.getColumnNumber()}`)" +
        ".join('\\n') }.ErrorPrepareStackTrace;\n",
    );
    const file = join(dir, "calls.ts");
    writeFileSync(
      file,
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\n' +
        "d.line([0, 0], [1, 0]);\nexport default d.build();\n",
    );

    // Node also takes the flag with quotes inside its name.
    for (const flag of ["--import", '--im"port"']) {
      const env = { ...process.env, NODE_OPTIONS: `${flag}=${pathToFileURL(preload).href}` };
      await withDev(
        file,
        async (base) => {
          const { session } = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
          const calls = await callsOf(base, session);
          assert.deepEqual(calls.entities, [`${relative(join(root, ".."), file)}:103:3`], flag);
        },
        [],
        env,
      );
    }
  }));

test("dev's calls keep each sheet's layout and viewports when no stack can be read", () =>
  inScratch(async (dir) => {
    const file = join(dir, "calls.ts");
    writeFileSync(
      file,
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\n' +
        "d.line([0, 0], [1, 0]);\n" +
        'd.layout("A-1", { paper: "ANSI A" }, (sheet) => {\n' +
        "  sheet.viewport([1, 1], 4, 4, { center: [0, 0], ratio: 2 });\n" +
        "  sheet.viewport([6, 1], 4, 4, { center: [0, 0], ratio: 2 });\n});\n" +
        "const drawing = d.build();\n" +
        "// Malformed, so the sheet's picture leaves it out and draws the second as data-viewport 0.\n" +
        "drawing.layouts[0].viewports[0] = null;\n" +
        "drawing.layouts.unshift(null);\n" +
        'Object.defineProperty(Error, "prepareStackTrace", { get() { throw new Error("no"); } });\n' +
        "export default drawing;\n",
    );
    await withDev(file, async (base) => {
      const { session } = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      const calls = await callsOf(base, session);
      assert.deepEqual(calls.layouts, [
        { name: "", entities: [], viewports: [] },
        { name: "A-1", entities: [], viewports: [null, null], drawnViewports: [1] },
      ]);
      assert.deepEqual(calls.sheets, [{ name: "A-1", layout: 1 }]);
      assert.deepEqual(calls.entities, [null]);
    });
  }));

test("dev rebuilds when a file outside the project that the drawing imports changes", () =>
  inScratch(async (dir) => {
    mkdirSync(join(dir, "project/node_modules"), { recursive: true });
    mkdirSync(join(dir, "shared"));
    writeFileSync(join(dir, "project/package.json"), "{}\n");
    symlinkSync(join(root, ".."), join(dir, "project/node_modules/tsdraft"));
    const helper = join(dir, "shared/helper.ts");
    writeFileSync(helper, "export const width = 10;\n");
    const file = join(dir, "project/drawing.ts");
    writeFileSync(
      file,
      'import { createDrawing } from "tsdraft";\nimport { width } from "../shared/helper.ts";\n' +
        "const d = createDrawing();\nd.line([0, 0], [width, 0]);\nexport default d.build();\n",
    );
    await withDev(file, async (base) => {
      const first = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      assert.deepEqual(first.drawing?.extents.max, [10, 0]);
      // Saved by a rename, as one change, for the reason the test above gives.
      writeFileSync(`${helper}.new`, "export const width = 20;\n");
      renameSync(`${helper}.new`, helper);
      const next = await fetch(`${base}/state.json?after=1&session=${first.session}`);
      const state = stateOf(await next.text());
      assert.equal(next.status, 200);
      assert.deepEqual(
        [state.build, state.pending, state.drawing?.extents.max],
        [2, null, [20, 0]],
      );
    });
  }));

test(
  "dev builds a drawing that imports a file from a folder it cannot watch",
  { timeout: 60_000 },
  (t) => {
    if (process.getuid?.() === 0) return t.skip("root can watch any folder");

    return inScratch(async (dir) => {
      const locked = join(dir, "locked");
      mkdirSync(locked);
      writeFileSync(join(locked, "helper.ts"), "export const width = 10;\n");
      const file = join(dir, "drawing.ts");
      writeFileSync(
        file,
        'import { createDrawing } from "tsdraft";\nimport { width } from "./locked/helper.ts";\n' +
          "const d = createDrawing();\nd.line([0, 0], [width, 0]);\nexport default d.build();\n",
      );
      // Its files can be read by their paths, and the folder can be neither listed nor watched.
      chmodSync(locked, 0o111);

      try {
        await withDev(file, async (base) => {
          const first = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
          assert.deepEqual([first.ok, first.drawing?.extents.max], [true, [10, 0]]);
        });
      } finally {
        chmodSync(locked, 0o755);
      }
    });
  },
);

test("dev rebuilds when a package link in node_modules is pointed at another folder", () =>
  inScratch(async (dir) => {
    for (const [name, width] of [
      ["a", 10],
      ["b", 20],
    ] as const) {
      mkdirSync(join(dir, name));
      writeFileSync(
        join(dir, name, "package.json"),
        '{ "type": "module", "exports": "./index.js" }\n',
      );
      writeFileSync(join(dir, name, "index.js"), `export const width = ${width};\n`);
    }

    mkdirSync(join(dir, "project/node_modules"), { recursive: true });
    writeFileSync(join(dir, "project/package.json"), "{}\n");
    symlinkSync(join(root, ".."), join(dir, "project/node_modules/tsdraft"));
    const link = join(dir, "project/node_modules/shape");
    symlinkSync("../../a", link);
    const file = join(dir, "project/drawing.ts");
    writeFileSync(
      file,
      'import { createDrawing } from "tsdraft";\nimport { width } from "shape";\n' +
        "const d = createDrawing();\nd.line([0, 0], [width, 0]);\nexport default d.build();\n",
    );
    await withDev(file, async (base) => {
      const first = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      assert.deepEqual(first.drawing?.extents.max, [10, 0]);
      symlinkSync("../../b", `${link}.new`);
      renameSync(`${link}.new`, link);
      const next = await fetch(`${base}/state.json?after=1&session=${first.session}`);
      const state = stateOf(await next.text());
      assert.equal(next.status, 200);
      assert.deepEqual(
        [state.build, state.pending, state.drawing?.extents.max],
        [2, null, [20, 0]],
      );
    });
  }));

test("a drawing with a layout gets a picture of its sheet, and the state says what each viewport shows", () => {
  const dir = realpathSync(tempDir());
  const plan = join(dir, "plan.ts");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [
      { name: "0", color: 7 },
      { name: "VIEW", color: 4, plot: false },
    ],
    entities: [{ kind: "line", layer: "0", from: [100, 100], to: [200, 100] }],
    textStyles: [{ name: "TITLE", font: "Arial" }],
    xrefs: [{ name: "BORDER", path: "border.dwg" }],
    blocks: [
      {
        name: "TITLE BLOCK",
        entities: [],
        attributes: [
          { tag: "SHEET", value: "-", layer: "0", at: [1, 1], height: 0.25, rotation: 0 },
          {
            tag: "DATE",
            value: "-",
            layer: "0",
            at: [1, 2],
            height: 0.25,
            rotation: 0,
            style: "TITLE",
          },
        ],
      },
    ],
    layouts: [
      {
        name: "A-101 plan",
        paper: "ARCH D",
        viewports: [
          // On the layer VIEW, named in another case: its border does not plot.
          {
            id: "plan",
            view: "plan",
            layer: "view",
            corner: [1, 1],
            width: 34,
            height: 22,
            center: [170, 110],
            ratio: 120,
          },
          // Past the paper, and over a part of model space with nothing in it.
          { layer: "0", corner: [30, 20], width: 10, height: 2, center: [900, 900], ratio: 12 },
        ],
        entities: [{ kind: "line", layer: "NOPE", from: [0, 0], to: [36, 24] }],
      },
      {
        name: "Fields",
        paper: "ANSI B",
        viewports: [],
        // The title block, found whatever the case of its name, with one field set.
        entities: [
          {
            kind: "insert",
            layer: "0",
            block: "title block",
            at: [2, 3],
            attributes: { SHEET: "A-102" },
          },
          { kind: "insert", layer: "0", block: "BORDER", at: [0, 0] },
        ],
      },
    ],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(plan, "--width", "400");
  assert.equal(status, 2);
  assert.equal(state.drawing?.counts.layouts, 2);
  assert.deepEqual(state.drawing?.textSizes, {
    minimum: 3 / 32,
    paperUnits: "in",
    model: [
      { ratio: 12, height: 3 / 32 },
      { ratio: 120, height: 15 / 16 },
    ],
  });
  assert.deepEqual(state.drawing?.layouts, [
    {
      name: "A-101 plan",
      paper: "ARCH D",
      paperUnits: "in",
      width: 36,
      height: 24,
      plotStyle: "monochrome.ctb",
      entities: 1,
      inserts: [],
      dimensions: [],
      viewports: [
        {
          id: "plan",
          view: "plan",
          layer: "view",
          border: false,
          rectangle: { min: [1, 1], max: [35, 23] },
          ratio: 120,
          center: [170, 110],
          shows: { min: [0, 0], max: [340, 220] },
        },
        {
          id: null,
          layer: "0",
          border: true,
          rectangle: { min: [30, 20], max: [40, 22] },
          ratio: 12,
          center: [900, 900],
          shows: { min: [895, 899], max: [905, 901] },
        },
      ],
    },
    {
      name: "Fields",
      paper: "ANSI B",
      paperUnits: "in",
      width: 17,
      height: 11,
      plotStyle: "monochrome.ctb",
      entities: 2,
      viewports: [],
      dimensions: [],
      inserts: [
        {
          entity: 0,
          block: "title block",
          xref: false,
          layer: "0",
          id: null,
          at: [2, 3],
          scale: [1, 1],
          rotation: 0,
          attributes: { SHEET: "A-102", DATE: "-" },
        },
        {
          entity: 1,
          block: "BORDER",
          xref: true,
          layer: "0",
          id: null,
          at: [0, 0],
          scale: [1, 1],
          rotation: 0,
          attributes: {},
        },
      ],
    },
  ]);
  // The block and the xref are each placed once, on a layout.
  assert.deepEqual(state.drawing?.blocks, [
    { name: "TITLE BLOCK", entities: 0, attributes: ["SHEET", "DATE"], inserts: 1 },
  ]);
  assert.deepEqual(state.drawing?.xrefs, [
    {
      name: "BORDER",
      path: "border.dwg",
      attach: false,
      inserts: 1,
      shown: false,
      units: null,
      xrefs: [],
    },
  ]);
  // Model space has no text. The sheet has text in both fonts, and the PNG sets an SHX font
  // in the renderer's own face.
  assert.deepEqual(state.outputs.pngFonts, []);
  const fonts = state.outputs.layouts[1]!.pngFonts;
  assert.deepEqual(fonts[1], { font: "txt.shx", face: "JetBrains Mono" });
  assert.deepEqual([fonts.length, fonts[0]?.font], [2, "Arial"]);
  // A diagnostic on a layout is boxed on the sheet: the entity, and the viewport's rectangle.
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.severity, d.layout, d.entity ?? d.viewport, d.bounds]),
    [
      ["undefined-layer", "error", "A-101 plan", 0, { min: [0, 0], max: [36, 24] }],
      ["viewport", "warning", "A-101 plan", 1, { min: [30, 20], max: [40, 22] }],
      ["viewport", "warning", "A-101 plan", 1, { min: [30, 20], max: [40, 22] }],
    ],
  );
  // Each layout is drawn as a sheet of its paper, the one with a lint error too.
  assert.deepEqual(
    state.outputs.layouts.map((made) => made.name),
    ["A-101 plan", "Fields"],
  );
  const [, sheet] = state.outputs.layouts;
  assert.equal(sheet?.svg, join(dir, "out", "plan.layout-Fields.svg"));
  assert.match(readFileSync(sheet!.svg, "utf8"), /viewBox="0 -11 17 11" data-layout="Fields"/);
  assert.ok(sheet?.png && existsSync(sheet.png));
  // With --pdf the set is a page for each sheet, in order, and each sheet is a PDF of its own.
  const plotted = render(plan, "--pdf").state.outputs;
  assert.equal(plotted.pdf, join(dir, "out", "plan.pdf"));
  assert.match(readFileSync(plotted.pdf!, "latin1"), /^%PDF-1\.7\n[\s\S]*\/Count 2 /);
  assert.equal(plotted.layouts[1]?.pdf, join(dir, "out", "plan.layout-Fields.pdf"));
  assert.match(readFileSync(plotted.layouts[1]!.pdf!, "latin1"), /\/MediaBox \[0 0 1224 792\]/);
  // It says the face each font is set in, and that no character of its texts is missing. Arial
  // is embedded in the machine's file for it, when it has one, and set in Helvetica when not.
  const arial = faces().get("Arial");
  const face = arial ? pdfFace("Arial", readFileSync(arial.file)) : "Helvetica";
  assert.deepEqual(
    [plotted.layouts[1]!.pdfFonts, plotted.layouts[1]!.pdfMissing],
    [
      [
        { font: "Arial", face },
        { font: "txt.shx", face: "Courier" },
      ],
      "",
    ],
  );
  const sheetPdf = readFileSync(plotted.layouts[1]!.pdf!, "latin1");
  assert.equal(sheetPdf.includes(`+${face} /Encoding /Identity-H`), face !== "Helvetica");
  // A layout the drawing no longer has leaves no picture behind, and no plot.
  writeFileSync(plan, `export default ${JSON.stringify({ ...drawing, layouts: [] })};\n`);
  assert.deepEqual(render(plan).state.outputs.layouts, []);
  assert.equal(existsSync(sheet!.svg), false);
  assert.deepEqual(
    [existsSync(plotted.pdf!), existsSync(plotted.layouts[1]!.pdf!)],
    [false, false],
  );
});

test("the state lists each dimension with the number it measures and the text the leading CAD app draws", () => {
  const dir = realpathSync(tempDir());
  const plan = join(dir, "plan.ts");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    dimensionStyles: [
      {
        name: "TICK",
        textHeight: 1,
        arrowhead: "architectural-tick",
        arrowSize: 1,
        extensionOffset: 0.5,
        extensionBeyond: 1,
        textGap: 0.5,
        precision: 1,
        suffix: "'",
      },
    ],
    entities: [
      { kind: "line", layer: "0", from: [0, 0], to: [30, 40] },
      {
        kind: "linear-dimension",
        layer: "0",
        id: "span",
        style: "TICK",
        from: [0, 0],
        to: [30, 40],
        line: [0, -10],
      },
      // A style that is not defined: lint refuses it, and it measures nothing here.
      {
        kind: "linear-dimension",
        layer: "0",
        style: "NONE",
        from: [0, 0],
        to: [9, 0],
        line: [0, 5],
      },
    ],
    layouts: [
      {
        name: "A-101",
        paper: "ANSI B",
        viewports: [],
        entities: [
          {
            kind: "aligned-dimension",
            layer: "0",
            style: "tick",
            from: [1, 1],
            to: [4, 5],
            offset: 2,
            text: "<> ON PAPER",
          },
        ],
      },
    ],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(plan, "--width", "400");
  assert.equal(status, 2);
  assert.deepEqual(state.drawing?.dimensions, [
    {
      entity: 1,
      id: "span",
      layer: "0",
      kind: "linear",
      style: "TICK",
      measurement: 30,
      text: "30.0'",
    },
    {
      entity: 2,
      id: null,
      layer: "0",
      kind: "linear",
      style: "NONE",
      measurement: null,
      text: null,
    },
  ]);
  assert.deepEqual(state.drawing?.layouts[0]?.dimensions, [
    {
      entity: 0,
      id: null,
      layer: "0",
      kind: "aligned",
      style: "tick",
      measurement: 5,
      text: "5.0' ON PAPER",
    },
  ]);
});

test("a malformed layout is reported and left out, and the rest of the drawing is drawn", () => {
  const dir = realpathSync(tempDir());
  const plan = join(dir, "plan.ts");
  const view = { layer: "0", corner: [1, 1], width: 10, height: 8, center: [5, 0], ratio: 12 };
  const line = { kind: "line", layer: "0", from: [0, 0], to: [10, 0] };

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [line],
    layouts: [
      null,
      {
        name: "Kept",
        paper: "ANSI B",
        viewports: [{ ...view, ratio: "x" }, view],
        entities: [null, line],
      },
      { name: "No paper", paper: 5, viewports: [], entities: [] },
    ],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(plan, "--width", "300");
  assert.deepEqual([status, state.ok, state.drawing?.counts.layouts], [2, true, 3]);
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.item]),
    [
      ["layout", "layouts[0]"],
      ["viewport", "layouts[1].viewports[0]"],
      ["format", "layouts[1].entities[0]"],
      ["layout", "layouts[2]"],
    ],
  );
  assert.deepEqual(state.drawing?.omitted, [
    "layouts[0]",
    "layouts[1].entities[0]",
    "layouts[1].viewports[0]",
    "layouts[2]",
  ]);
  // The layout that can be read keeps its sound viewport, and its line keeps its index.
  assert.deepEqual(
    state.drawing?.layouts.map((l) => [l.name, l.viewports.length, l.entities]),
    [["Kept", 1, 2]],
  );
  const [sheet] = state.outputs.layouts;
  assert.deepEqual([state.outputs.layouts.length, sheet?.name], [1, "Kept"]);
  const svg = readFileSync(sheet!.svg, "utf8");
  assert.match(svg, /data-viewport="0"/);
  assert.match(svg, /<line x1="0" y1="0" x2="10" y2="0" [^>]*data-entity="1"\/>/);
});

test("render warns of text that plots badly, after lint's diagnostics and with exit 0", () => {
  const out = tempDir();
  const crowded = join(root, "test/fixtures/crowded.ts");
  const { state, status } = render(crowded, "--out", out);
  assert.equal(status, 0);
  assert.equal(state.schema, 3);
  assert.deepEqual(state.drawing?.counts.errors, 0);
  assert.deepEqual(state.drawing?.counts.warnings, 3);
  assert.ok(isNumber(state.timings.inspect));
  const [past, over, off] = state.diagnostics;
  // Each names the entity of its space that draws the text, and brings its own box.
  assert.deepEqual(
    { ...past, message: undefined },
    {
      rule: "text-leaves-boundary",
      severity: "warning",
      message: undefined,
      entity: 1,
      id: "note",
      layer: "0",
      kind: "text",
      bounds: { min: [1, 6], max: [17.833333, 6.5] },
      other: { entity: 0, id: "border" },
      call: { file: crowded, line: 9, column: 3 },
    },
  );
  assert.match(past!.message, /^Text "THIS NOTE IS TOO LONG FOR ITS SHEET" starts inside/);
  assert.deepEqual(
    [over!.rule, over!.entity, over!.id, over!.kind, over!.other, over!.bounds],
    ["text-overlaps-text", 3, "over", "text", { entity: 2 }, { min: [1, 2], max: [3.5, 2.7] }],
  );
  // On the sheet, the attribute of an insert: the insert's index, with the attribute's tag.
  assert.deepEqual(
    [off!.rule, off!.layout, off!.entity, off!.attribute, off!.id, off!.kind, off!.block],
    ["text-off-paper", "S-1", 0, "MARK", "tag", "insert", undefined],
  );
  assert.deepEqual(off!.bounds, { min: [10.8, 8], max: [11.133333, 8.25] });
});

test("render warns where the drawing breaks the file's export intent, with exit 0", () => {
  const out = tempDir();
  const file = join(root, "test/fixtures/setback.ts");
  const { state, status } = render(file, "--out", out);
  assert.equal(status, 0);
  assert.deepEqual(state.drawing?.counts.errors, 0);
  assert.deepEqual(state.drawing?.counts.warnings, 1);
  assert.ok(isNumber(state.timings.intent));
  const [warning] = state.diagnostics;
  assert.deepEqual(
    { ...warning, message: undefined },
    {
      rule: "footprint-in-setback",
      severity: "warning",
      message: undefined,
      item: "setbacks[0]",
      entity: 1,
      id: "house",
      layer: "C-BLDG",
      call: { file, line: 9, column: 41 },
      side: 0,
      required: 25,
      provided: 15,
      bounds: { min: [0, -25], max: [50, 40] },
      other: { entity: 0, id: "lot" },
      kind: "polyline",
    },
  );
  assert.match(warning!.message, /^Footprint "house" is 15 from side 0 of property line "lot"/);
});

test("an intent that the drawing's copy of tsdraft cannot check is warned of, never passed over", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const library = join(dir, "node_modules/tsdraft");
  mkdirSync(library, { recursive: true });
  writeFileSync(
    join(library, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
  );

  /** A stand-in for tsdraft, with the `checkIntent` given or none. */
  const stub = (checkIntent: string) =>
    writeFileSync(
      join(library, "index.js"),
      `export const drawing = { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] };
export const createDrawing = () => {};
export const toDXF = () => "";
export const lint = () => [];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';
${checkIntent}`,
    );

  writeFileSync(
    join(dir, "plan.ts"),
    'import { drawing } from "tsdraft";\nexport default drawing;\nexport const intent = { setbacks: [] };\n',
  );

  const warned = () => {
    const { state, status } = render(join(dir, "plan.ts"));
    assert.equal(status, 0);

    return state.diagnostics.map((d) => [d.rule, d.message]);
  };

  stub("");
  assert.deepEqual(warned(), [
    [
      "intent-unchecked",
      "The copy of tsdraft this drawing imports has no checkIntent, so the export `intent` was not checked. Update it",
    ],
  ]);
  stub('export const checkIntent = () => { throw new Error("no room"); };\n');
  assert.deepEqual(warned(), [
    [
      "intent-unchecked",
      "checkIntent stopped with an error, so the export `intent` was not checked: no room",
    ],
  ]);
});

test("a copy of tsdraft from before the SHX names is given the shape files under its own names", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  writeFileSync(join(dir, "LTYPESHP.SHX"), "shapes");
  const library = join(dir, "node_modules/tsdraft");
  mkdirSync(library, { recursive: true });
  writeFileSync(
    join(library, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
  );

  // Its marks say `shape`, its key is `shapeFileKey`, and lint and toSVG take `shapes`. Each says
  // which files it was given, whether it was given `shx`, and how often the mark's file was read.
  // The drawing, its linetype and its mark hide their fields from `in`, and the file is a getter.
  writeFileSync(
    join(library, "index.js"),
    `let reads = 0;
const hidden = (target, ...names) => new Proxy(target, { has: (t, k) => !names.includes(k) && k in t });
const mark = hidden(
  { after: 0, shape: 132, get file() { reads++; return reads === 1 ? "ltypeshp.shx" : 7; }, scale: 0.1 },
  "file",
);
const linetype = hidden({ name: "FENCE", description: "", pattern: [0.5, -0.25], marks: [mark] }, "marks");
export const drawing = hidden(
  { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [], linetypes: [linetype] },
  "layers", "entities", "units", "linetypes",
);
export const createDrawing = () => {};
export const toDXF = () => "";
export const shapeFileKey = (file) => file.toLowerCase();
const given = (options) =>
  Object.keys(options?.shapes ?? {}).join() + " " + ("shx" in (options ?? {})) + " " + reads;
export const lint = (_, options) => [
  { rule: "linetype-shape", severity: "warning", message: given(options) },
];
export const toSVG = (_, options) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><desc>' + given(options) + "</desc></svg>";
`,
  );
  writeFileSync(
    join(dir, "plan.ts"),
    'import { drawing } from "tsdraft";\nexport default drawing;\nexport const xrefs = { BASE: drawing, NEXT: { drawing } };\n',
  );
  const { state, status } = render(join(dir, "plan.ts"));
  assert.equal(status, 0);
  assert.deepEqual(
    state.diagnostics.map((d) => d.message),
    ["ltypeshp.shx false 1"],
  );
  assert.match(readFileSync(state.outputs.svg!, "utf8"), /<desc>ltypeshp.shx false 1<\/desc>/);
});

test("lint holds the drawing to the file's export `standard`, whose errors exit 2", () =>
  inScratch(async (dir) => {
    const file = join(dir, "wall.ts");

    const write = (exported: string) =>
      writeFileSync(
        file,
        `import { BUILT_IN_STANDARD as standard, createDrawing, defineStandard } from "tsdraft";
const d = createDrawing({ units: "ft" });
d.layer("A-WALL", { color: 2 }, () => d.rect([0, 0], 10, 10));
d.text([2, 2], "A", { height: 1 });
export default d.build();
${exported}\n`,
      );

    write("export { standard };");
    const held = render(file, "--out", join(dir, "out"), "--ratio", "240");
    assert.equal(held.status, 2);
    const { id, version, hash } = BUILT_IN_STANDARD;
    assert.deepEqual(held.state.drawing?.standard, { id, version, hash, checked: true });
    const minimum = BUILT_IN_STANDARD.minTextHeight;
    assert.deepEqual(held.state.drawing?.textSizes, {
      minimum,
      paperUnits: "in",
      model: [{ ratio: 240, height: 20 * minimum }],
    });
    assert.ok(held.state.diagnostics.some((d) => d.rule === "layer-outside-standard"));
    assert.ok(!held.state.diagnostics.some((d) => d.rule === "text-too-small"));
    write(
      'const set = defineStandard({ id: "office", version: "1", extends: standard, issueSize: "half" }); export { set as standard };',
    );
    const half = render(file, "--out", join(dir, "out"), "--ratio", "240");
    assert.deepEqual(half.state.drawing?.textSizes, {
      ...held.state.drawing!.textSizes,
      issueSize: "half",
      issuedMinimum: minimum / 2,
    });
    write("");
    const scaled = render(file, "--out", join(dir, "out"), "--ratio", "240");
    assert.equal(scaled.status, 0);
    assert.deepEqual(
      scaled.state.diagnostics.map((d) => d.rule),
      ["text-too-small"],
    );
    assert.match(scaled.state.diagnostics[0]!.message, /1\.875 ft .*at 1:240/);
    const alone = render(file, "--out", join(dir, "out"));
    assert.deepEqual(alone.state.drawing?.textSizes, {
      minimum: 3 / 32,
      paperUnits: "in",
      model: [],
    });
    assert.deepEqual(
      [alone.status, alone.state.drawing?.standard, alone.state.diagnostics],
      [0, null, []],
    );

    const example = render(join(root, "../examples/site-plan.ts"), "--out", join(dir, "out"));
    assert.equal(example.status, 0);
    assert.deepEqual(example.state.diagnostics, []);
    assert.deepEqual(
      [example.state.drawing?.standard?.id, example.state.drawing?.standard?.checked],
      ["site-plan-example", true],
    );
  }));

test("a standard that the drawing's copy of tsdraft cannot check is warned of, never passed over", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const library = join(dir, "node_modules/tsdraft");
  mkdirSync(library, { recursive: true });
  writeFileSync(
    join(library, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
  );
  // A copy from before standards: its lint would take the export and check nothing of it.
  writeFileSync(
    join(library, "index.js"),
    `export const drawing = { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] };
export const createDrawing = () => {};
export const toDXF = () => "";
export const lint = (d, options) =>
  options?.standard ? [{ rule: "layer", severity: "error", message: "given a standard" }] : [];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';\n`,
  );
  writeFileSync(
    join(dir, "plan.ts"),
    `import { drawing } from "tsdraft";
export default drawing;
export const standard = { id: "acme", version: "2026.1", hash: "0d1f" };\n`,
  );
  const { state, status } = render(join(dir, "plan.ts"));
  assert.equal(status, 0);
  assert.deepEqual(state.drawing?.standard, {
    id: "acme",
    version: "2026.1",
    hash: "0d1f",
    checked: false,
  });
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.severity, d.message]),
    [
      [
        "standard-unchecked",
        "warning",
        "The copy of tsdraft this drawing imports is from before standards and has no defineStandard, so the drawing was not checked against the export `standard`. Update it",
      ],
    ],
  );
});

test("the pictures draw a title block's preview for its border, unless `xrefs` gives the border", () =>
  inScratch(async (dir) => {
    const file = join(dir, "sheet.ts");

    const write = (exported: string) =>
      writeFileSync(
        file,
        `import { BUILT_IN_STANDARD, createDrawing, defineStandard } from "tsdraft";
const drawn = (layer: string) => {
  const b = createDrawing({ units: "in" });
  b.layer(layer, { color: 1 }, () => b.rect([0.5, 0.5], 35, 23));
  return b.build();
};
export const standard = defineStandard({
  id: "firm",
  version: "1",
  extends: BUILT_IN_STANDARD,
  defaultSheetFormat: "firm",
  titleBlocks: {
    firm: {
      paper: "ARCH D",
      xref: { name: "BORDER", path: "border.dwg" },
      preview: drawn("PREVIEW"),
      layer: "G-ANNO-TTLB",
      drawingArea: [0.5, 0.5, 35.5, 23.5],
      fields: {},
    },
  },
  sheetFormats: { firm: { paper: "ARCH D", titleBlock: "firm" } },
});
const d = createDrawing({ units: "ft", standard });
d.layout("A-101", (sheet) => sheet.titleBlock());
export default d.build();
${exported}\n`,
      );

    const sheet = (exported: string) => {
      write(exported);
      const { state, status } = render(file, "--out", join(dir, "out"));
      assert.equal(status, 0);

      const layers = readFileSync(state.outputs.layouts[0]!.svg, "utf8").matchAll(
        /data-layer="([^"]*)"/g,
      );

      return { xrefs: state.drawing?.xrefs, layers: new Set([...layers].map((m) => m[1])) };
    };

    const preview = sheet("");
    assert.deepEqual(preview.xrefs, [
      {
        name: "BORDER",
        path: "border.dwg",
        attach: false,
        inserts: 1,
        shown: true,
        units: "in",
        xrefs: [],
      },
    ]);
    assert.ok(preview.layers.has("BORDER|PREVIEW"));
    // The file's own drawing for the xref, by any case of its name, is drawn in its place.
    const given = sheet('export const xrefs = { border: drawn("GIVEN") };');
    assert.ok(given.layers.has("BORDER|GIVEN") && !given.layers.has("BORDER|PREVIEW"));
  }));

test("a getter in the export `standard` never runs: lint's error stands, with exit 2", () =>
  inScratch(async (dir) => {
    const file = join(dir, "wall.ts");
    const { id, version, hash } = BUILT_IN_STANDARD;

    for (const [field, body] of [
      ["titleBlocks", 'throw new Error("read")'],
      ["titleBlocks", "for (;;);"],
      ["id", 'throw new Error("read")'],
      ["hash", "for (;;);"],
    ] as const) {
      writeFileSync(
        file,
        `import { BUILT_IN_STANDARD, createDrawing } from "tsdraft";
export default createDrawing({ units: "ft" }).build();
export const standard = { ...BUILT_IN_STANDARD };
Object.defineProperty(standard, "${field}", { get() { ${body} }, enumerable: true });\n`,
      );
      // A getter that ran would loop until the timeout, a failed build with exit 1.
      const { state, status } = render(file, "--out", join(dir, "out"), "--timeout", "5000");
      assert.deepEqual(
        [status, state.drawing?.standard, state.diagnostics.map((d) => [d.rule, d.severity])],
        [
          2,
          field === "titleBlocks" ? { id, version, hash, checked: true } : null,
          [["standard", "error"]],
        ],
        `${field}: ${body}`,
      );
    }
  }));

test("a refused standard gives no preview, and a proxy is never asked: exit 2, not a timeout", () =>
  inScratch(async (dir) => {
    const file = join(dir, "wall.ts");
    const { id, version, hash } = BUILT_IN_STANDARD;
    const looping = "{ for (;;); }";

    for (const [name, standard, summary] of [
      [
        "a getter in a preview",
        `{ ...BUILT_IN_STANDARD, titleBlocks: { firm: { xref: { name: "BORDER", path: "border.dwg" },
  preview: { ...createDrawing({ units: "in" }).build(), entities: [Object.defineProperty({}, "kind", { get() ${looping}, enumerable: true })] } } } }`,
        { id, version, hash, checked: true },
      ],
      [
        "a proxy",
        `new Proxy({ ...BUILT_IN_STANDARD }, { getPrototypeOf() { return Date.prototype; }, getOwnPropertyDescriptor() ${looping} })`,
        null,
      ],
    ] as const) {
      writeFileSync(
        file,
        `import { BUILT_IN_STANDARD, createDrawing } from "tsdraft";
const d = createDrawing({ units: "ft" });
d.xref("BORDER", "border.dwg");
export default d.build();
export const standard = ${standard};\n`,
      );
      const { state, status } = render(file, "--out", join(dir, "out"), "--timeout", "5000");
      assert.equal(status, 2, name);
      assert.deepEqual(state.drawing?.standard, summary, name);
      assert.ok(
        state.diagnostics.some((d) => d.rule === "standard" && d.severity === "error"),
        name,
      );
    }
  }));

test("render --drawing-json writes the drawing, which fromJSON reads back as the same drawing", async () => {
  const out = tempDir();
  const file = join(root, "../examples/site-plan.ts");
  const { state, status } = render(file, "--out", out, "--width", "200", "--drawing-json");
  assert.equal(status, 0);
  assert.equal(state.outputs.drawingJson, join(out, "site-plan.drawing.json"));
  assert.equal(state.outputs.drawingJsonError, null);
  const { default: drawing } = await import(pathToFileURL(file).href);
  assert.deepEqual(fromJSON(readFileSync(join(out, "site-plan.drawing.json"), "utf8")), drawing);
});

test("render --drawing-json writes no JSON for a build with an error, and removes an earlier one", () => {
  const out = tempDir();
  const plan = join(tempDir(), "plan.ts");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "line", layer: "NONE", from: [0, 0], to: [10, 4] }],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  writeFileSync(join(out, "plan.drawing.json"), "stale");
  const { state, status } = render(plan, "--out", out, "--width", "200", "--drawing-json");
  assert.equal(status, 2);
  assert.equal(state.outputs.drawingJson, null);
  assert.equal(
    state.outputs.drawingJsonError,
    "The build reported errors, so the drawing is not written as JSON",
  );
  assert.equal(existsSync(join(out, "plan.drawing.json")), false);
});

test("render --brief prints the brief, and --dxf writes the drawing as toDXF does", async () => {
  const out = tempDir();
  const dxf = join(out, "plan.dxf");
  const file = join(root, "../examples/site-plan.ts");
  const run = renderRun(file, ["--out", out, "--width", "200", "--brief", "--dxf", dxf]);
  assert.equal(run.status, 0);
  // SAFETY: with --brief the command prints a Brief.
  const made = JSON.parse(run.stdout) as Brief;
  assert.ok(!("schema" in made));
  assert.equal(made.success, true);
  assert.equal(made.typescript, undefined);
  assert.equal(made.code, 0);
  assert.ok(Array.isArray(made.diagnostics));
  assert.ok(made.pictures.some((p) => p.shows === "model" && p.svg.endsWith("site-plan.svg")));
  assert.equal(made.dxf, dxf);
  const text = readFileSync(dxf, "utf8");
  assert.match(text, /^0\r?\nSECTION/);
  const { default: drawing } = await import(pathToFileURL(file).href);
  assert.equal(text, toDXF(drawing));
});

test("render --brief gives the PNG dimensions of each picture after fitting it", () => {
  const dir = tempDir();
  const d = createDrawing({ units: "in" });
  d.line([0, 0], [18, 3]);
  d.layout("Test", { paper: "ARCH D" }, (sheet) => {
    sheet.viewport([1, 1], 34, 22, { ratio: 1, center: [9, 5] });
  });
  writeFileSync(join(dir, "plan.ts"), `export default ${JSON.stringify(d.build())};\n`);

  const run = renderRun("plan.ts", ["--brief", "--width", "5400"], dir);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  // SAFETY: with --brief the command prints a Brief.
  const made = JSON.parse(run.stdout) as Brief;
  assert.equal(made.pictures.length, 2);

  for (const picture of made.pictures) {
    assert.ok(picture.png);
    const png = readFileSync(join(dir, picture.png));
    assert.deepEqual([picture.width, picture.height], [png.readUInt32BE(16), png.readUInt32BE(20)]);
  }

  // The sheet hits the cap. The wide, shallow model fits at the requested width.
  assert.equal(made.pictures[0]?.width, 4898);
  assert.equal(made.pictures[1]?.width, 5400);
});

test("render --brief reports a missing PDF when there is no layout", () => {
  const dir = tempDir();
  const drawing = createDrawing().line([0, 0], [2, 3]).build();
  writeFileSync(join(dir, "plan.ts"), `export default ${JSON.stringify(drawing)};\n`);

  const run = renderRun("plan.ts", ["--brief", "--pdf", "--width", "200"], dir);
  assert.equal(run.status, 0);
  // SAFETY: with --brief the command prints a Brief.
  const made = JSON.parse(run.stdout) as Brief;
  assert.equal(made.ok, true);
  assert.equal(made.code, 0);
  assert.equal(made.success, false);
  assert.equal(made.pdf, undefined);
  assert.match(made.pdfError ?? "", /no layout/i);
  assert.ok(made.pictures[0]?.png);
});

test("render --brief reports a PNG failure even when the SVG was written", () => {
  const file = join(root, "test/fixtures/crowded.ts");
  const run = renderRun(file, ["--brief", "--out", tempDir(), "--view", "0,0,0.001,100000"]);
  assert.equal(run.status, 0);
  // SAFETY: with --brief the command prints a Brief.
  const made = JSON.parse(run.stdout) as Brief;
  assert.equal(made.ok, true);
  assert.equal(made.success, false);
  const view = made.pictures[0]!;
  assert.ok(existsSync(view.svg));
  assert.equal(view.png, null);
  assert.match(view.pngError ?? "", /^No PNG/);
  assert.ok(!("width" in view) && !("height" in view));
});

test("render --brief --check distinguishes a clean run from a failed build", () =>
  inScratch((dir) => {
    writeFileSync(
      join(dir, "tsconfig.json"),
      '{"compilerOptions":{"module":"nodenext","types":[]},"include":["*.ts"]}',
    );
    const plan = join(dir, "plan.ts");
    const args = ["--brief", "--check", "--width", "200"];
    writeFileSync(
      plan,
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\nd.line([0, 0], [4, 2]);\nexport default d.build();\n',
    );
    const clean = renderRun("plan.ts", args, dir);
    assert.equal(clean.status, 0, clean.stdout);
    // SAFETY: with --brief the command prints a Brief.
    const passed = JSON.parse(clean.stdout) as Brief;
    assert.equal(passed.typescript?.ok, true);
    assert.equal(passed.success, true);

    writeFileSync(plan, 'throw new Error("cannot build");\nexport default {};\n');
    const failed = renderRun("plan.ts", args, dir);
    assert.equal(failed.status, 1, failed.stdout);
    // SAFETY: with --brief the command prints a Brief.
    const broken = JSON.parse(failed.stdout) as Brief;
    assert.equal(broken.ok, false);
    assert.equal(broken.success, false);
    assert.match(broken.error?.message ?? "", /cannot build/);
  }));

test("render --brief --ratio reports a grid through a dimension in source and DXF", () => {
  const dir = tempDir();
  const plan = join(dir, "plan.ts");
  const dxf = join(dir, "plan.dxf");

  for (const broken of [false, true]) {
    const d = createDrawing({ units: "in" });
    d.dimensionStyle({
      name: "DIMS",
      textHeight: 0.125,
      arrowSize: 0.125,
      extensionOffset: 0.0625,
      extensionBeyond: 0.125,
      textGap: 0.0625,
      precision: 0,
      scale: 48,
      units: "architectural",
    });
    d.linearDimension([0, 0], [1104, 0], [0, 36], { style: "DIMS" });
    d.line([0, 0], [1104, 0]);
    d.line([552, 0], [552, broken ? 35 : 72]);

    if (broken) d.line([552, 48], [552, 72]);
    writeFileSync(plan, `export default ${JSON.stringify(d.build())};\n`);

    for (const file of [plan, dxf]) {
      const args = ["--brief", "--ratio", "48", "--width", "200", "--out", dir];

      if (file === plan) args.push("--dxf", dxf);
      const run = renderRun(file, args);
      assert.equal(run.status, 0, run.stderr || run.stdout);
      // SAFETY: with --brief the command prints a Brief.
      const brief = JSON.parse(run.stdout) as Brief;
      assert.deepEqual(brief.rules, broken ? {} : { "text-over-linework": 1 }, run.stdout);

      if (!broken) assert.match(brief.diagnostics[0]!.message, /92'.*plots over linework/);
    }
  }
});

test("render catches an unknown key in a variable without a type check", () =>
  inScratch((dir) => {
    writeFileSync(
      join(dir, "plan.ts"),
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\nconst options = { id: "wall", colour: 3 };\nd.line([0, 0], [10, 0], options);\nexport default d.build();\n',
    );
    const { state, status } = render(join(dir, "plan.ts"), "--width", "200", "--out", dir);
    assert.equal(status, 1);
    const error = state.diagnostics[0]!;
    assert.equal(error.rule, "unknown-option");
    assert.equal(error.call?.line, 4);
    assert.match(error.message, /"colour".*Did you mean "color"\?.*tsdraft docs d\.line/);
  }));

test("render --check accepts a literal RGB palette and writes the same DXF as an annotated Rgb", () =>
  inScratch((dir) => {
    // Consumers using strict alone leave exactOptionalPropertyTypes off, unlike this package.
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", strict: true, noEmit: true, types: [] },
        files: ["plan.ts"],
      }),
    );

    function palette(annotation: "" | ": Rgb") {
      writeFileSync(
        join(dir, "plan.ts"),
        `import { createDrawing, type Rgb } from "tsdraft";
const d = createDrawing({ units: "in" });
const black = [0, 0, 0] as const;
const blue = [0, 0, 255] as const;
for (const y of [0, 1]) {
  const color${annotation} = y ? black : blue;
  d.line([0, y], [1, y], { color });
  d.circle([1, y], 0.2, { color });
  d.text([2, y], "HELLO", { height: 0.2, color });
  d.hatch([[4, y], [5, y], [5, y + 0.5], [4, y + 0.5]], { color });
  d.polyline([[6, y], [7, y], [7, y + 0.5]], false, { color });
  d.rect([8, y], 0.8, 0.8, { color });
}
export default d.build();
`,
      );
      const dxf = annotation ? "annotated.dxf" : "inferred.dxf";
      const run = renderRun("plan.ts", ["--check", "--brief", "--width", "200", "--dxf", dxf], dir);
      assert.equal(run.status, 0, run.stderr || run.stdout);

      return readFileSync(join(dir, dxf), "utf8");
    }

    const inferred = palette("");
    assert.equal(inferred, palette(": Rgb"));
    assert.equal(inferred.match(/\r\n420\r\n255\r\n/g)?.length, 6);
    assert.equal(inferred.match(/\r\n420\r\n0\r\n/g)?.length, 6);
  }));

test("render --check gives tsc's error on a drawing that builds, and exits 2", () =>
  inScratch((dir) => {
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", strict: true, noEmit: true, types: [] },
        include: ["*.ts"],
      }),
    );

    writeFileSync(
      join(dir, "plan.ts"),
      'import { createDrawing } from "tsdraft";\nconst d = createDrawing();\nconst options: { color?: number } = { colour: 3 };\nd.line([0, 0], [10, 0], { color: options.color ?? 7 });\nexport default d.build();\n',
    );

    const run = renderRun("plan.ts", ["--width", "200", "--brief", "--check"], dir);
    assert.equal(run.status, 2);
    // SAFETY: with --brief the command prints a Brief.
    const made = JSON.parse(run.stdout) as Brief;
    assert.equal(made.ok, true);
    assert.equal(made.success, false);
    assert.equal(made.code, 2);
    assert.ok(made.pictures[0]?.png);
    assert.ok(existsSync(join(dir, made.pictures[0].png)));
    assert.ok(made.typescript && "diagnostics" in made.typescript);
    assert.equal(made.typescript.ok, false);
    assert.match(made.typescript.diagnostics[0]?.at ?? "", /^plan\.ts:3:\d+$/);
    assert.match(made.typescript.diagnostics[0]?.message ?? "", /colour/);
  }));

test("render --dxf writes no DXF for a build with an error, and removes an earlier one", () => {
  const out = tempDir();
  const plan = join(tempDir(), "plan.ts");
  const dxf = join(out, "plan.dxf");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "line", layer: "NONE", from: [0, 0], to: [10, 4] }],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  writeFileSync(dxf, "stale");
  const { state, status } = render(plan, "--out", out, "--width", "200", "--dxf", dxf);
  assert.equal(status, 2);
  assert.equal(state.outputs.dxf, null);
  assert.equal(state.outputs.dxfError, "The build reported errors, so no DXF is written");
  assert.equal(existsSync(dxf), false);
});

test("render --dxf never names the input or a file that is not a DXF, and leaves it as it was", () => {
  const dir = tempDir();
  const plan = join(dir, "plan.ts");
  const source = join(dir, "site.dxf");

  writeFileSync(
    plan,
    'export default { format: 0, units: "ft", dxf: "R2018", layers: [{ name: "0", color: 7 }], entities: [] };\n',
  );
  writeFileSync(source, "firm's file");

  for (const [file, to, refused] of [
    [plan, plan, /ends in \.dxf/],
    [source, source, /A DXF or a DWG is not written again as DXF/],
  ] as const) {
    const run = renderRun(file, ["--dxf", to]);
    assert.equal(run.status, 64);
    assert.match(run.stderr, refused);
  }

  assert.equal(readFileSync(source, "utf8"), "firm's file");
});

test("render --dxf leaves the path alone when the build fails, and refuses a link to the input", () => {
  const dir = tempDir();
  const plan = join(dir, "plan.ts");
  const kept = join(dir, "kept.dxf");

  writeFileSync(plan, 'throw new Error("mid-edit");\n');
  writeFileSync(kept, "an earlier DXF");
  const failed = renderRun(plan, ["--dxf", kept]);
  assert.equal(failed.status, 1);
  assert.equal(readFileSync(kept, "utf8"), "an earlier DXF");

  symlinkSync(plan, join(dir, "alias.dxf"));

  for (const to of [join(dir, "alias.dxf"), join(dir, "missing", "..", "alias.dxf")]) {
    const linked = renderRun(plan, ["--dxf", to]);
    assert.equal(linked.status, 64);
    assert.match(linked.stderr, /cannot be written over the drawing file/);
  }

  const over = renderRun(plan, ["--over", kept, "--dxf", kept]);
  assert.equal(over.status, 64);
  assert.match(over.stderr, /cannot be written over the file of --over/);
  assert.equal(readFileSync(kept, "utf8"), "an earlier DXF");
});

test("a render cancelled while a PNG is drawn plots nothing more, and leaves the --dxf path and the out folder whole", async () => {
  const out = tempDir();
  const kept = tempDir();
  const dxf = join(kept, "plan.dxf");
  writeFileSync(dxf, "an earlier DXF");
  const cancel = new AbortController();
  let drawing = false;

  // The cancel lands once the build has answered and the first PNG has gone to the renderer,
  // which nothing before that awaits.
  class CancelAfterBuild extends Builder {
    override async build(...args: Parameters<Builder["build"]>) {
      const outcome = await super.build(...args);

      setImmediate(() => {
        drawing = existsSync(join(out, "site-plan.svg")) && !existsSync(join(out, "site-plan.png"));
        cancel.abort();
      });

      return outcome;
    }
  }

  const { state } = await renderFile(realpathSync(join(root, "../examples/site-plan.ts")), {
    cwd: process.cwd(),
    builder: new CancelAfterBuild({ timeout: 30_000, warm: false, dxf: true }),
    closeBuilder: true,
    width: 200,
    pdf: true,
    out,
    dxf,
    signal: cancel.signal,
  });

  assert.equal(drawing, true);
  assert.equal(state.outputs.dxf, null);
  assert.equal(state.outputs.dxfError, "The render was cancelled, so no DXF is written");
  assert.deepEqual(readdirSync(kept), ["plan.dxf"]);
  assert.equal(readFileSync(dxf, "utf8"), "an earlier DXF");

  for (const entry of readdirSync(out)) {
    assert.match(entry, /^site-plan(\.[\w.-]+)?\.(svg|png)$/);

    if (entry.endsWith(".png")) {
      const png = readFileSync(join(out, entry));
      assert.equal(png.subarray(0, 4).toString("latin1"), "\x89PNG", entry);
      assert.equal(png.subarray(-8, -4).toString("latin1"), "IEND", entry);
    }
  }

  // Only the PNG in flight is drawn: each picture after it says the cancel left it out.
  const pictures = [state.outputs, ...state.outputs.layouts];
  assert.equal(readdirSync(out).filter((entry) => entry.endsWith(".png")).length, 1);
  assert.ok(pictures.length > 1);
  assert.equal(pictures.filter((p) => p.pngError === PNG_CANCELLED).length, pictures.length - 1);

  // Nor is any sheet plotted, nor the set.
  for (const made of pictures) {
    assert.equal(made.pdfError, "The render was cancelled, so it is not plotted");
  }
});

test("render --check without a tsconfig.json says why and keeps the build's exit code", () =>
  inScratch((dir) => {
    // A project of its own, so that tsc looks for a tsconfig.json no higher than this folder.
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
    writeFileSync(
      join(dir, "plan.ts"),
      'export default { format: 0, units: "ft", dxf: "R2018", layers: [{ name: "0", color: 7 }], entities: [] };\n',
    );
    const run = renderRun("plan.ts", ["--width", "200", "--brief", "--check"], dir);
    assert.equal(run.status, 0);
    // SAFETY: with --brief the command prints a Brief.
    const made = JSON.parse(run.stdout) as Brief;
    assert.ok(made.typescript && "error" in made.typescript);
    assert.equal(made.success, false);
    assert.match(made.typescript.error, /No tsconfig\.json/);
  }));

test(
  "render --check whose tsc ends on a signal says so, and keeps the build's exit code",
  {
    skip:
      process.platform === "win32"
        ? "Windows ends a killed process with a code, not a signal"
        : false,
  },
  () =>
    inScratch((dir) => {
      writeFileSync(join(dir, "tsconfig.json"), '{ "include": ["*.ts"] }\n');
      // The project's own TypeScript, as the check finds it, with a tsc that kills itself.
      const typescript = join(dir, "node_modules", "typescript");
      mkdirSync(join(typescript, "bin"), { recursive: true });
      writeFileSync(
        join(typescript, "package.json"),
        '{ "name": "typescript", "version": "0.0.0", "bin": { "tsc": "bin/tsc" } }\n',
      );
      writeFileSync(
        join(dir, "plan.ts"),
        'export default { format: 0, units: "ft", dxf: "R2018", layers: [{ name: "0", color: 7 }], entities: [] };\n',
      );

      for (const tsc of [
        'process.kill(process.pid, "SIGKILL");\n',
        // A launcher whose compiler, a process it started, holds the pipes after it has gone.
        'require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 90000)"], { stdio: "inherit" });\nprocess.kill(process.pid, "SIGKILL");\n',
      ]) {
        writeFileSync(join(typescript, "bin", "tsc"), tsc);

        // Well inside the check's own 60 s deadline, so a run that waited for it fails here.
        const run = spawnSync(
          process.execPath,
          [join(root, "src/cli.ts"), "render", "plan.ts", "--width", "200", "--brief", "--check"],
          { cwd: dir, encoding: "utf8", timeout: 30_000 },
        );

        assert.equal(run.status, 0, run.stderr);
        // SAFETY: with --brief the command prints a Brief.
        const made = JSON.parse(run.stdout) as Brief;
        assert.deepEqual(made.typescript, { ok: false, error: "tsc was ended by a signal" });
      }
    }),
);

test("render --drawing-json writes no JSON for a drawing that names a file by an absolute path", () => {
  const out = tempDir();
  const plan = join(tempDir(), "plan.ts");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7, linetype: "FENCE" }],
    linetypes: [
      {
        name: "FENCE",
        description: "Fence",
        pattern: [1, -0.5],
        marks: [{ after: 0, glyph: 133, file: "/srv/shapes/fence.shx", scale: 0.1 }],
      },
    ],
    entities: [{ kind: "line", layer: "0", from: [0, 0], to: [10, 4] }],
  };

  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(plan, "--out", out, "--width", "200", "--drawing-json");
  assert.equal(status, 0);
  assert.equal(state.outputs.drawingJson, null);
  assert.match(
    state.outputs.drawingJsonError ?? "",
    /"\/srv\/shapes\/fence\.shx" at linetypes\[0\]\.marks\[0\]\.file, an absolute path/,
  );
  assert.equal(existsSync(join(out, "plan.drawing.json")), false);
});

test("render --drawing-json refuses an absolute shape file a copy from before the SHX names gives as `shape`", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const library = join(dir, "node_modules/tsdraft");
  mkdirSync(library, { recursive: true });
  writeFileSync(
    join(library, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
  );
  writeFileSync(
    join(library, "index.js"),
    `export const drawing = {
  format: 0, units: "ft", dxf: "R2018", layers: [], entities: [],
  linetypes: [{ name: "FENCE", description: "", pattern: [0.5, -0.25],
    marks: [{ after: 0, shape: 132, file: "/srv/shapes/fence.shx", scale: 0.1 }] }],
};
export const createDrawing = () => {};
export const toDXF = () => "";
export const shapeFileKey = (file) => file.toLowerCase();
export const lint = () => [];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';
export const toJSON = (drawing) => JSON.stringify(drawing);
export const fromJSON = (json) => JSON.parse(json);
`,
  );
  writeFileSync(
    join(dir, "plan.ts"),
    'import { drawing } from "tsdraft";\nexport default drawing;\n',
  );
  const { state, status } = render(join(dir, "plan.ts"), "--drawing-json");
  assert.equal(status, 0);
  assert.equal(state.outputs.drawingJson, null);
  assert.match(
    state.outputs.drawingJsonError ?? "",
    /"\/srv\/shapes\/fence\.shx" at linetypes\[0\]\.marks\[0\]\.file, an absolute path/,
  );
});

test("render --drawing-json into an out folder that is a file says why, and still prints the JSON", () => {
  const out = join(tempDir(), "taken");
  writeFileSync(out, "");
  const file = join(root, "examples/lot.ts");
  const { state, status } = render(file, "--out", out, "--width", "200", "--drawing-json");
  assert.equal(status, 1);
  assert.equal(state.outputs.drawingJson, null);
  assert.match(
    state.outputs.drawingJsonError ?? "",
    /^Could not write .*lot\.drawing\.json: EEXIST/,
  );
});

test("render --drawing-json refuses a path whose .. comes after a link out of the project", () => {
  const dir = realpathSync(tempDir());
  const project = join(dir, "project");
  mkdirSync(join(dir, "outside/deeper"), { recursive: true });
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), '{ "type": "module" }\n');
  symlinkSync("../outside/deeper", join(project, "link"));

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [],
    xrefs: [{ name: "BASE", path: "link/../base.dwg" }],
  };

  writeFileSync(join(project, "plan.ts"), `export default ${JSON.stringify(drawing)};\n`);
  const { state } = render(join(project, "plan.ts"), "--drawing-json");
  assert.equal(state.outputs.drawingJson, null);
  assert.match(
    state.outputs.drawingJsonError ?? "",
    /"link\/\.\.\/base\.dwg" at xrefs\[0\]\.path, which leads out of the project folder/,
  );
});

test("render --drawing-json refuses a list with a key past its items", () => {
  const plan = join(tempDir(), "plan.ts");

  writeFileSync(
    plan,
    `const entities = [{ kind: "line", layer: "0", from: [0, 0], to: [10, 4] }];
Object.assign(entities, { "4294967295": 1 });
export default { format: 0, units: "ft", dxf: "R2018", layers: [{ name: "0", color: 7 }], entities };
`,
  );

  const { state } = render(plan, "--drawing-json");
  assert.equal(state.outputs.drawingJson, null);
  assert.match(state.outputs.drawingJsonError ?? "", /the list entities with a field "4294967295"/);
});

test("render --drawing-json where the default out folder is a file says why, and still prints the JSON", () => {
  const dir = tempDir();
  writeFileSync(join(dir, "out"), "");

  const drawing = {
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "line", layer: "0", from: [0, 0], to: [10, 4] }],
  };

  writeFileSync(join(dir, "plan.ts"), `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(join(dir, "plan.ts"), "--drawing-json");
  assert.equal(status, 1);
  assert.equal(state.outputs.drawingJson, null);
  assert.match(
    state.outputs.drawingJsonError ?? "",
    /^Could not write .*plan\.drawing\.json: EEXIST/,
  );
});

test("render --view draws one rectangle of model space or of a layout, and nothing else", () => {
  const out = tempDir();
  const crowded = join(root, "test/fixtures/crowded.ts");
  // The end of the note, where it passes the border: the box of its warning, cut down.
  const model = render(crowded, "--out", out, "--view", "8,5.5,18.5,7", "--width", "700");
  assert.equal(model.status, 0);
  assert.equal(model.state.diagnostics.length, 3);
  const { view, ...others } = model.state.outputs;
  assert.deepEqual(others, {
    svg: null,
    png: null,
    pngError: null,
    pngFonts: [],
    layouts: [],
    pdf: null,
    pdfError: null,
    changes: null,
  });
  assert.deepEqual(view, {
    layout: null,
    box: { min: [8, 5.5], max: [18.5, 7] },
    svg: join(out, "crowded.view.svg"),
    png: join(out, "crowded.view.png"),
    pngSize: { width: 700, height: 100 },
    pngError: null,
    pngFonts: [{ font: "txt.shx", face: "JetBrains Mono" }],
  });
  // The picture is the rectangle itself, with no margin around it, written from its corner: the
  // note at 1,6 is at -7,0.5.
  assert.match(readFileSync(view!.svg, "utf8"), /^<svg [^>]*viewBox="0 -1.5 10.5 1.5">/);
  assert.match(readFileSync(view!.svg, "utf8"), /<text transform="translate\(-7 0.5\) /);
  const png = readFileSync(view!.png!);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [700, 100]);
  assert.ok(!existsSync(join(out, "crowded.svg")) && !existsSync(join(out, "crowded.png")));

  // A corner of the sheet that misses its viewport: the tag is drawn, and no view.
  const sheet = render(crowded, "--out", out, "--layout", "S-1", "--view=10,7.5,11,8.5");
  assert.equal(sheet.status, 0);
  assert.equal(sheet.state.outputs.view?.layout, "S-1");
  const svg = readFileSync(sheet.state.outputs.view!.svg, "utf8");
  assert.match(svg, /viewBox="10 -8.5 1 1" data-layout="S-1"/);
  assert.match(svg, /<g data-viewport="0" data-id="plan"\/>/);
  assert.doesNotMatch(svg, /clip/);
  assert.match(svg, /data-id="tag"/);
  assert.equal(readFileSync(sheet.state.outputs.view!.png!).readUInt32BE(16), 1600);

  // A layout the drawing does not have fails the build, and the flags are checked first.
  const missing = render(crowded, "--out", out, "--view", "0,0,1,1", "--layout", "S-9");
  assert.equal(missing.status, 1);
  assert.match(missing.state.error!.message, /no layout named "S-9"/);
  assert.equal(missing.state.outputs.view, null);

  for (const args of [
    ["render", crowded, "--view", "0,0,1"],
    ["render", crowded, "--view", "0,0,0,1"],
    ["render", crowded, "--view", "a,0,1,1"],
    ["render", crowded, "--layout", "S-1"],
    ["dev", crowded, "--view", "0,0,1,1"],
  ]) {
    const run = spawnSync(process.execPath, [join(root, "src/cli.ts"), ...args], {
      encoding: "utf8",
      timeout: 20_000,
      killSignal: "SIGKILL",
    });

    assert.deepEqual([run.status, run.stdout], [64, ""], args.join(" "));
    assert.match(run.stderr, /^--(view|layout) /);
  }
});

test("in the default folder a view leaves the whole pictures, and they replace it", () =>
  inScratch((scratch) => {
    const file = join(scratch, "crowded.ts");
    writeFileSync(file, readFileSync(join(root, "test/fixtures/crowded.ts")));

    const names = [
      "crowded.svg",
      "crowded.png",
      "crowded.layout-S-1.svg",
      "crowded.layout-S-1.png",
    ];

    const views = ["crowded.view.svg", "crowded.view.png"];
    const there = (list: readonly string[]) => list.map((n) => existsSync(join(scratch, "out", n)));
    assert.equal(render(file).status, 0);
    assert.deepEqual([...there(names), ...there(views)], [true, true, true, true, false, false]);
    const view = render(file, "--view", "-1,-1,5,5");
    assert.equal(view.status, 0);
    assert.deepEqual(view.state.outputs.view?.box, { min: [-1, -1], max: [5, 5] });
    assert.deepEqual([...there(names), ...there(views)], [true, true, true, true, true, true]);
    // A view too thin for any PNG gives its SVG and the reason, and clears the earlier view's PNG.
    const thin = render(file, "--view", "0,0,0.001,100000");
    assert.equal(thin.status, 0);
    assert.equal(thin.state.outputs.view?.png, null);
    assert.match(thin.state.outputs.view?.pngError ?? "", /^No PNG: The picture cannot be drawn/);
    assert.deepEqual([...there(names), ...there(views)], [true, true, true, true, true, false]);
    assert.equal(render(file).status, 0);
    assert.deepEqual([...there(names), ...there(views)], [true, true, true, true, false, false]);
  }));

test("a DXF beside a drawing file of its name has pictures of its own", () =>
  inScratch((scratch) => {
    const file = join(scratch, "crowded.ts");
    writeFileSync(file, readFileSync(join(root, "test/fixtures/crowded.ts")));
    const dxf = join(scratch, "crowded.dxf");
    const drawn = render(file, "--dxf", dxf);
    assert.equal(drawn.status, 0);
    assert.equal(drawn.state.outputs.svg, join(scratch, "out", "crowded.svg"));
    const own = ["crowded.svg", "crowded.png", "crowded.layout-S-1.png"];
    const bytes = () => own.map((n) => readFileSync(join(scratch, "out", n)).toString("base64"));
    const before = bytes();
    const read = render(dxf);
    assert.equal(read.status, 0);
    assert.equal(read.state.outputs.svg, join(scratch, "out", "crowded.dxf.svg"));
    assert.ok(
      read.state.outputs.layouts.every((l) =>
        l.svg.startsWith(join(scratch, "out", "crowded.dxf.layout-")),
      ),
    );
    // The drawing file's pictures are its own still.
    assert.deepEqual(bytes(), before);
  }));

const prlimit =
  spawnSync("prlimit", ["--version"], { timeout: 5_000, killSignal: "SIGKILL" }).status === 0;

// A core limit of one byte keeps the kernel from writing a dump of the renderer's process.
test(
  "render says which picture the renderer died on, and gives the rest",
  { skip: prlimit ? false : "needs prlimit, to keep the renderer's abort from leaving a core" },
  () => {
    const dir = tempDir();
    const library = pathToFileURL(join(root, "../dist/index.js")).href;

    // A clipped group whose only element is far outside the picture, which resvg aborts on.
    const aborts =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><clipPath id="c">` +
      `<rect width="5" height="5"/></clipPath><g clip-path="url(#c)">` +
      `<line x1="1000" y1="1000" x2="1001" y2="1001" stroke="#000000"/></g></svg>`;

    writeFileSync(
      join(dir, "kit.ts"),
      `export * from ${JSON.stringify(library)};
import { toSVG as draw } from ${JSON.stringify(library)};
export const toSVG: typeof draw = (drawing, options) =>
  options?.layout === "BAD" ? ${JSON.stringify(aborts)} : draw(drawing, options);
`,
    );
    const file = join(dir, "sheets.ts");
    writeFileSync(
      file,
      `import { createDrawing } from "./kit.ts";
const d = createDrawing();
d.line([0, 0], [10, 10]);
for (const name of ["BAD", "GOOD"]) d.layout(name, { paper: "ANSI A" }, () => d.line([1, 1], [5, 5]));
export default d.build();
`,
    );

    const run = spawnSync(
      "prlimit",
      ["--core=1:1", "--", process.execPath, join(root, "src/cli.ts"), "render", file],
      { encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL" },
    );

    const state = stateOf(run.stdout);
    assert.equal(run.status, 0);
    assert.equal(state.ok, true);
    assert.equal(state.outputs.pngError, null);
    assert.ok(existsSync(state.outputs.png!));
    const [bad, good] = state.outputs.layouts;
    assert.match(bad!.pngError!, /^No PNG: the renderer @resvg\/resvg-js stopped while it drew/);
    assert.equal(bad!.png, null);
    assert.ok(existsSync(bad!.svg));
    assert.equal(good!.pngError, null);
    assert.ok(existsSync(good!.png!));
  },
);

test("render replaces a link at a picture's path, and leaves the file it named as it was", () => {
  const dir = tempDir();
  const out = join(dir, "out");
  const elsewhere = join(dir, "elsewhere");
  mkdirSync(out);
  mkdirSync(elsewhere);
  const library = pathToFileURL(join(root, "../dist/index.js")).href;
  const file = join(dir, "plan.ts");
  writeFileSync(
    file,
    `import { createDrawing } from ${JSON.stringify(library)};
const d = createDrawing();
d.line([0, 0], [10, 10]);
d.layout("A", { paper: "ANSI A" }, () => d.line([1, 1], [5, 5]));
export default d.build();
`,
  );

  const pictures = [
    "plan.svg",
    "plan.png",
    "plan.pdf",
    "plan.layout-A.svg",
    "plan.layout-A.png",
    "plan.layout-A.pdf",
  ];

  for (const picture of pictures) {
    writeFileSync(join(elsewhere, picture), "a file of the user's");
    symlinkSync(join(elsewhere, picture), join(out, picture));
  }

  const { state, status } = render(file, "--out", out, "--width", "200", "--pdf");
  assert.equal(status, 0, JSON.stringify(state.error));

  for (const picture of pictures) {
    assert.equal(readFileSync(join(elsewhere, picture), "utf8"), "a file of the user's");
    assert.equal(lstatSync(join(out, picture)).isFile(), true, picture);
  }

  assert.deepEqual(
    readdirSync(out).filter((entry) => entry.startsWith(".")),
    [],
  );
});

// The SVG is about 7 kB and the PNG about 27 kB, so a cap of 16 kB on a file's size stops the
// PNG's write partway. Node ignores the signal the cap raises and gets an error.
test(
  "a picture render cannot write whole leaves the file at its path as it was, and no file of its own",
  { skip: prlimit ? false : "needs prlimit, to cap the size of a file" },
  () => {
    const out = tempDir();
    writeFileSync(join(out, "lot.png"), "an earlier PNG");

    const run = spawnSync(
      "prlimit",
      [
        "--core=1:1",
        "--fsize=16000",
        "--",
        process.execPath,
        join(root, "src/cli.ts"),
        "render",
        join(root, "examples/lot.ts"),
        "--out",
        out,
        "--width",
        "800",
      ],
      { encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL" },
    );

    const state = stateOf(run.stdout);
    assert.equal(run.status, 1);
    assert.match(state.error?.message ?? "", /Could not write .*lot\.png/);
    assert.equal(readFileSync(join(out, "lot.png"), "utf8"), "an earlier PNG");
    assert.deepEqual(readdirSync(out).sort(), ["lot.png", "lot.svg"]);
  },
);

test("a plot that cannot be sent fails alone, and the next plot runs", async () => {
  const { plot } = await import("../src/pdf.ts");
  // A picture that throws as it is read, so the message that carries it cannot be made.
  const unsendable: string[] = [];

  Object.defineProperty(unsendable, 0, {
    enumerable: true,
    get: () => {
      throw new Error("not readable");
    },
  });

  const unsent = await plot(unsendable);
  assert.match(unsent.error ?? "", /^The sheets could not be plotted: /);

  const next = await plot([]);
  assert.ok("error" in next);
});

test("dev plots the set and a sheet on request, and no picture that draws what does not plot", async () => {
  const sheet = join(root, "../examples/site-plan.ts");
  await withDev(sheet, async (base) => {
    const state = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
    const set = await fetch(state.outputs.pdf!);
    assert.equal(set.status, 200);
    assert.equal(Buffer.from(await set.arrayBuffer()).toString("latin1", 0, 8), "%PDF-1.7");
    assert.equal((await fetch(`${base}/drawing.pdf?layout=No%20such`)).status, 404);
  });
  await withDev(
    sheet,
    async (base) => {
      const state = stateOf(await (await fetch(`${base}/state.json?after=0`)).text());
      assert.equal(state.outputs.pdf, null);
      assert.match(state.outputs.pdfError!, /--draw-no-plot/);
      assert.equal((await fetch(`${base}/drawing.pdf`)).status, 409);
    },
    ["--draw-no-plot"],
  );
});

test("render reads each image's file beside its drawing, an xref's beside the xref's file", () => {
  const dir = realpathSync(tempDir());
  mkdirSync(join(dir, "sheets"));
  mkdirSync(join(dir, "civil"));
  // One name in both folders, of other sizes: each drawing draws its own.
  writeFileSync(join(dir, "sheets", "aerial.png"), grayPng(2, 2));
  writeFileSync(join(dir, "civil", "aerial.png"), grayPng(3, 3));
  writeFileSync(join(dir, "sheets", "__proto__"), grayPng(4, 4));

  const image = {
    kind: "image",
    layer: "0",
    path: "aerial.png",
    at: [0, 0],
    width: 10,
    height: 10,
  };

  const drawing = (
    pixels: number,
    more: { readonly xrefs?: unknown[]; readonly entities?: unknown[] } = {},
  ) => ({
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ ...image, pixels: [pixels, pixels] }],
    ...more,
  });

  const base = drawing(3);

  const sheet = drawing(2, {
    xrefs: [{ name: "BASE", path: "../civil/base.dwg" }],
    entities: [
      { ...image, pixels: [2, 2] },
      { ...image, path: "__proto__", at: [10, 0], pixels: [4, 4] },
      { kind: "insert", layer: "0", block: "BASE", at: [20, 0] },
    ],
  });

  const plan = join(dir, "sheets", "plan.ts");
  writeFileSync(
    plan,
    `export const xrefs = { BASE: ${JSON.stringify(base)} };\nexport default ${JSON.stringify(sheet)};\n`,
  );
  const { state } = render(plan);
  assert.deepEqual(state.diagnostics, []);
  const svg = readFileSync(state.outputs.svg!, "utf8");
  assert.match(svg, /data-pixels="2 2"/);
  assert.match(svg, /data-pixels="3 3"/);
  assert.match(svg, /data-pixels="4 4"/);
});

test("render looks up a PDF and its PNG beside each file, even with the same name", () => {
  const dir = realpathSync(tempDir());
  const folder = join(dir, "survey");
  mkdirSync(folder);
  writeFileSync(join(dir, "arch.pdf"), pdfPage(792, 612));
  writeFileSync(join(dir, "arch.pdf.page1.png"), grayPng(110, 85));
  writeFileSync(join(folder, "arch.pdf"), pdfPage(648, 432));
  writeFileSync(join(folder, "arch.pdf.page1.png"), grayPng(90, 60));
  const model = createDrawing({ units: "in" });
  model.underlay("arch.pdf", [0, 0], { pageSize: [9, 6] });
  const host = createDrawing({ units: "in" });
  host.xref("MODEL", "survey/model.dwg", { attach: true }).insert("MODEL", [20, 0]);
  host.underlay("arch.pdf", [0, 0], { pageSize: [11, 8.5] });
  const plan = join(dir, "sheet.ts");
  writeFileSync(
    plan,
    `export const xrefs = { MODEL: ${JSON.stringify(model.build())} };\nexport default ${JSON.stringify(host.build())};\n`,
  );
  const sheet = join(dir, "sheet.dxf");
  writeFileSync(sheet, toDXF(host.build()).replace("model.dwg", "model.dxf"));
  writeFileSync(join(folder, "model.dxf"), toDXF(model.build()));

  for (const file of [plan, sheet]) {
    const { state, status } = render(file);
    assert.equal(status, 0, state.error?.message);
    const svg = readFileSync(state.outputs.svg!, "utf8");
    assert.ok(svg.includes('data-pixels="110 85"'), file);
    assert.ok(svg.includes('data-pixels="90 60"'), file);
    assert.ok(!svg.includes("Missing or invalid reference"));
  }

  rmSync(join(folder, "arch.pdf"));
  const { state } = render(sheet);
  const svg = readFileSync(state.outputs.svg!, "utf8");
  assert.ok(svg.includes("Missing or invalid reference"));
  assert.ok(svg.includes('data-pixels="110 85"'));
  assert.ok(!svg.includes('data-pixels="90 60"'));
  assert.ok(state.diagnostics.some((d) => d.rule === "underlay" && d.message.includes(folder)));
});

test("render reads no file a drawing names that is a pipe", { timeout: 60_000 }, (t) => {
  const dir = realpathSync(tempDir());

  const fifo = (name: string) =>
    spawnSync("mkfifo", [join(dir, name)], { timeout: 5_000, killSignal: "SIGKILL" });

  if (fifo("held.pdf").status !== 0) return t.skip("no mkfifo");
  fifo("held.png");

  const underlay = { kind: "underlay", layer: "0", path: "held.pdf", at: [0, 0], pageSize: [1, 1] };

  const image = {
    kind: "image",
    layer: "0",
    path: "held.png",
    at: [0, 0],
    width: 1,
    height: 1,
    pixels: [1, 1],
  };

  const drawing = {
    format: 0,
    units: "in",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [underlay, image],
  };

  const plan = join(dir, "plan.ts");
  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state, status } = render(plan);
  assert.equal(status, 0, state.error?.message);
  assert.deepEqual(
    state.diagnostics.map((d) => d.rule),
    ["image", "underlay"],
  );
});

test("render checks each underlay's page size against its PDF, and draws no page the PDF lacks", () => {
  const dir = realpathSync(tempDir());
  // A PDF of one page 11 by 8.5 inches, whose objects the reader finds by their headers.
  writeFileSync(join(dir, "arch.pdf"), pdfPage(792, 612));
  writeFileSync(join(dir, "arch.pdf.page1.png"), grayPng(110, 85));
  // A picture left from a page the file no longer has.
  writeFileSync(join(dir, "arch.pdf.page9.png"), grayPng(110, 85));
  const underlay = { kind: "underlay", layer: "0", path: "arch.pdf", at: [0, 0] };

  const drawing = {
    format: 0,
    units: "in",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [
      { ...underlay, pageSize: [11, 8.5] },
      { ...underlay, at: [20, 0], pageSize: [8.5, 11] },
      { ...underlay, at: [50, 0], page: "9", pageSize: [11, 8.5] },
    ],
  };

  const plan = join(dir, "plan.ts");
  writeFileSync(plan, `export default ${JSON.stringify(drawing)};\n`);
  const { state } = render(plan);
  const said = state.diagnostics.map((d) => `${d.severity}: ${d.message}`);
  assert.equal(said.length, 2, said.join("\n"));
  assert.match(
    said[0]!,
    /^error: Page 1 of the underlay "arch.pdf" is 11 by 8.5 inches.*\[8\.5,11\]/,
  );
  assert.match(said[1]!, /^warning: The file of the underlay "arch.pdf" has no page 9,/);
  // The page is drawn as missing at each placement, since one of them is refused.
  assert.doesNotMatch(readFileSync(state.outputs.svg!, "utf8"), /<use/);
});

test("render counts a DXF image size error separately from a missing underlay picture", () => {
  const dir = tempDir();
  const file = join(dir, "sheet.dxf");
  const d = createDrawing({ units: "in" });
  d.image("plan.png", [0, 0], { pixels: [4, 2], width: 1 });
  d.underlay("arch.pdf", [2, 0], { pageSize: [11, 8.5] });
  writeFileSync(file, toDXF(d.build()));
  writeFileSync(join(dir, "plan.png"), grayPng(2, 2));
  writeFileSync(join(dir, "arch.pdf"), pdfPage(792, 612));

  const { state, status } = render(file, "--width", "240");
  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.severity]),
    [
      ["image", "error"],
      ["underlay", "warning"],
    ],
  );
  assert.equal(state.drawing?.counts.errors, 1);
  assert.equal(state.drawing?.counts.warnings, 1);
  assert.equal(status, 2);
});

test("render draws a DXF as the file holds it: model space and each layout as it plots", async () => {
  const out = tempDir();

  const { default: sheet } = await import(
    pathToFileURL(join(root, "../examples/site-plan.ts")).href
  );

  const file = join(out, "sheet.dxf");
  writeFileSync(file, toDXF(sheet));
  const { state, status } = render(file, "--out", out, "--width", "600");
  assert.equal(status, 0, JSON.stringify(state.error));
  assert.equal(state.ok, true);
  assert.equal(state.outputs.svg, join(out, "sheet.svg"));
  assert.deepEqual(
    state.outputs.layouts.map((l) => [l.name, l.svg]),
    [["C-101", join(out, "sheet.layout-C-101.svg")]],
  );
  assert.match(readFileSync(state.outputs.layouts[0]!.svg, "utf8"), /data-picture=/);
  assert.equal(state.drawing?.counts.layouts, 1);
  assert.ok(
    state.diagnostics.every((d) => d.rule !== "read-picture"),
    JSON.stringify(state.diagnostics),
  );
});

test("render fails when stdout cannot take its JSON, and ends quietly when its reader has gone", async (t) => {
  if (!existsSync("/dev/full")) return t.skip("no /dev/full");

  const args = [
    join(root, "src/cli.ts"),
    "render",
    join(root, "examples/lot.ts"),
    "--out",
    tempDir(),
  ];

  const full = openSync("/dev/full", "w");

  try {
    const run = spawnSync(process.execPath, args, {
      encoding: "utf8",
      stdio: ["ignore", full, "pipe"],
      timeout: 30_000,
      killSignal: "SIGKILL",
    });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /^tsdraft: stdout could not be written: ENOSPC/);
  } finally {
    closeSync(full);
  }

  // A reader that closes the pipe after one chunk, as `head` does.
  const child = spawn(process.execPath, args, {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
    killSignal: "SIGKILL",
  });

  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.stdout.once("data", () => child.stdout.destroy());
  const [status] = await once(child, "close");

  assert.deepEqual([status, stderr], [0, ""]);
});

test("render warns when model space reaches far from the origin, and not for a view", () => {
  const dir = tempDir();

  const drawing = (at: number) => ({
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: [{ kind: "line", layer: "0", from: [at, 0], to: [at + 10, 4] }],
  });

  writeFileSync(join(dir, "far.ts"), `export default ${JSON.stringify(drawing(37_496_366))};\n`);
  writeFileSync(join(dir, "near.ts"), `export default ${JSON.stringify(drawing(0))};\n`);
  const far = render(join(dir, "far.ts"), "--out", dir);
  assert.equal(far.status, 0);

  assert.deepEqual(
    far.state.diagnostics.map((d) => [d.rule, d.severity, d.bounds]),
    [["picture-far-from-origin", "warning", { min: [37_496_366, 0], max: [37_496_376, 4] }]],
  );

  assert.equal(far.state.drawing!.counts.warnings, 1);
  const view = render(join(dir, "far.ts"), "--out", dir, "--view", "37496366,0,37496376,4");
  assert.deepEqual([view.status, view.state.diagnostics], [0, []]);
  assert.deepEqual(render(join(dir, "near.ts"), "--out", dir).state.diagnostics, []);
});

test("the far-from-origin warning weighs the distance against the size of a pixel", () => {
  const dir = tempDir();

  const drawing = (...lines: [number, number, number, number][]) => ({
    format: 0,
    units: "ft",
    dxf: "R2018",
    layers: [{ name: "0", color: 7 }],
    entities: lines.map(([x0, y0, x1, y1]) => ({
      kind: "line",
      layer: "0",
      from: [x0, y0],
      to: [x1, y1],
    })),
  });

  const diagnostics = (name: string, data: ReturnType<typeof drawing>) => {
    writeFileSync(join(dir, name), `export default ${JSON.stringify(data)};\n`);

    return render(join(dir, name), "--out", dir).state.diagnostics;
  };

  // A 40 by 30 foot plan with one stray line far off: a pixel is 975 feet, single precision
  // steps there by 0.125, and nothing draws out of place.
  assert.deepEqual(
    diagnostics("stray.ts", drawing([0, 0, 40, 30], [1_500_000, 0, 1_500_001, 0])),
    [],
  );

  // Just under 2 to the 32nd single precision steps by 256, half of what it steps by from there
  // on: a pixel is 715, and nothing draws out of place.
  assert.deepEqual(
    diagnostics("under.ts", drawing([4_293_867_295.999999, 0, 4_294_967_295.999999, 100])),
    [],
  );

  // A 600 by 450 foot site on state plane coordinates: a pixel is 0.39 feet, the step 0.125.
  assert.deepEqual(diagnostics("site.ts", drawing([500_000, 1_300_000, 500_600, 1_300_450])), []);

  // Ten feet at 900,000: a pixel is 0.0065 feet, and single precision steps by 0.0625.
  const [warning] = diagnostics("small.ts", drawing([900_000, 0, 900_010, 4]));
  assert.equal(warning?.rule, "picture-far-from-origin");
  assert.match(
    warning!.message,
    /whose step there is 0.0625, more than half a pixel: its PNG is 1600 pixels across, each 0.0065,/,
  );
  assert.match(warning!.message, /Look at a closer view of the part you need/);
  assert.doesNotMatch(warning!.message, /--view/);

  // 100 by 400 feet at 900,000: the PNG fits its 116 feet across, with the margin, to 1600
  // pixels of 0.0725 feet, and the step of 0.0625 is most of one. Its larger side is no guide.
  const [tall] = diagnostics("tall.ts", drawing([900_000, 900_000, 900_100, 900_400]));
  assert.equal(tall?.rule, "picture-far-from-origin");
  assert.match(tall!.message, /step there is 0.0625, .* each 0.072,/);
});

test("a view gets the far-from-origin warning from a copy of tsdraft that writes it where the drawing is", () => {
  // A copy from before views were written from their corner, whose `toSVG` runs `probe` first.
  const older = (probe: string) => {
    const dir = tempDir();
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
    const library = join(dir, "node_modules/tsdraft");
    mkdirSync(library, { recursive: true });

    writeFileSync(
      join(library, "package.json"),
      '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
    );

    writeFileSync(
      join(library, "index.js"),
      `export const drawing = { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] };
export const createDrawing = () => {};
export const toDXF = () => "";
export const lint = () => [];
export const inspectText = () => [];
export const toSVG = (d, o) => {
  ${probe}
  const [x0, y0, x1, y1] = o?.view ?? [0, 0, 1, 1];
  return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="\${x0} \${-y1} \${x1 - x0} \${y1 - y0}"></svg>\`;
};\n`,
    );

    writeFileSync(
      join(dir, "plan.ts"),
      `import { drawing } from "tsdraft";\nexport default drawing;\n`,
    );

    return render(join(dir, "plan.ts"), "--view", "37496366,0,37496376,4");
  };

  const { state, status } = older("");
  assert.equal(status, 0);

  assert.deepEqual(
    state.diagnostics.map((d) => [d.rule, d.bounds]),
    [["picture-far-from-origin", { min: [37_496_366, 0], max: [37_496_376, 4] }]],
  );

  assert.match(state.diagnostics[0]!.message, /^The copy of tsdraft this drawing imports/);
  assert.match(state.diagnostics[0]!.message, /Update it/);

  // A copy that throws on the drawing the command tells it by builds as it would without the
  // check, with no warning.
  const thrown = older(`if (o?.view?.[0] === 1) throw new Error("not this one");`);
  assert.deepEqual([thrown.status, thrown.state.diagnostics], [0, []]);
  assert.ok(thrown.state.outputs.view !== null);
});

test("only a failed write to stdout changes the exit code", (t) => {
  if (!existsSync("/dev/full")) return t.skip("no /dev/full");
  const full = openSync("/dev/full", "w");

  const run = (args: string[], stdio: ("pipe" | number)[]) =>
    spawnSync(process.execPath, [join(root, "src/cli.ts"), ...args], {
      encoding: "utf8",
      stdio: ["ignore", ...stdio],
      timeout: 20_000,
      killSignal: "SIGKILL",
    });

  try {
    // Nothing written to the full stream.
    const help = run(["--help"], ["pipe", full]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /^Usage:/);
    const misuse = run(["draw"], [full, "pipe"]);
    assert.equal(misuse.status, 64);
    assert.match(misuse.stderr, /^Unknown command/);

    // The help, which goes to stdout, cannot be written.
    const lost = run(["--help"], [full, "pipe"]);
    assert.equal(lost.status, 1);
    assert.match(lost.stderr, /^tsdraft: stdout could not be written: ENOSPC/);

    // A misuse whose help cannot be written to stderr is still a misuse.
    assert.equal(run(["draw"], ["pipe", full]).status, 64);
    assert.equal(
      run(["dev", join(root, "../examples/site-plan.ts"), "--port", "0"], ["pipe", full]).status,
      64,
    );
  } finally {
    closeSync(full);
  }
});

test("dev ends quietly when its reader has gone, fails when stdout cannot be written, and outlives stderr", async (t) => {
  if (!existsSync("/dev/full")) return t.skip("no /dev/full");
  const args = [join(root, "src/cli.ts"), "dev", join(root, "examples/lot.ts")];

  const dev = (
    stdio: ("pipe" | number)[],
    first: (child: ChildProcess) => void,
    pre: string[] = [],
  ) => {
    const child = spawn(process.execPath, [...pre, ...args], {
      stdio: ["ignore", ...stdio],
      timeout: 60_000,
      killSignal: "SIGKILL",
    });

    let stderr = "";
    child.stderr?.on("data", (chunk) => (stderr += chunk));
    first(child);

    return once(child, "close").then(([status]) => ({ status, stderr }));
  };

  // A reader that closes the pipe after the first line, as `head -1` does.
  const gone = await dev(["pipe", "pipe"], (c) =>
    c.stdout!.once("data", () => c.stdout!.destroy()),
  );

  assert.deepEqual(gone, { status: 0, stderr: "" });

  // A pipe closed before dev writes, without the renderer: its warning on stderr is not written.
  const closed = await dev(["pipe", "pipe"], (c) => c.stdout!.destroy(), [
    "--require",
    join(root, "test/fixtures/without-renderer.cjs"),
  ]);

  assert.deepEqual(closed, { status: 0, stderr: "" });

  const full = openSync("/dev/full", "w");

  try {
    const lost = await dev([full, "pipe"], () => {});
    assert.equal(lost.status, 1);
    assert.match(lost.stderr, /^tsdraft: stdout could not be written: ENOSPC/);

    // Without the optional PNG renderer, dev warns on stderr as it starts, and serves on.
    let lines = "";

    const warned = await dev(
      ["pipe", full],
      (c) =>
        c.stdout!.on("data", (b: Buffer) => {
          lines += b.toString();

          if (/^build 1 /m.test(lines)) c.kill();
        }),
      ["--require", join(root, "test/fixtures/without-renderer.cjs")],
    );

    assert.match(lines, /^build 1 +ok/m);
    assert.equal(warned.status, 0);
  } finally {
    closeSync(full);
  }
});

test("render keeps its JSON when a warning finds stderr's reader gone", async () => {
  const dir = tempDir();

  const child = spawn(
    process.execPath,
    [
      // Without the optional PNG renderer, the command warns on stderr before it plots.
      "--require",
      join(root, "test/fixtures/without-renderer.cjs"),
      join(root, "src/cli.ts"),
      "render",
      join(root, "../examples/site-plan.ts"),
      "--out",
      dir,
      "--pdf",
    ],
    { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000, killSignal: "SIGKILL" },
  );

  child.stderr.destroy();
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  const [status] = await once(child, "close");
  assert.equal(status, 0);
  const state = stateOf(stdout);
  assert.match(state.outputs.pngError!, /^No PNG: the renderer @resvg\/resvg-js/);
  assert.ok(state.outputs.pdf !== null);
});

test("render names the paper leader and viewport when its note covers model ink", () => {
  const dir = tempDir();
  const file = join(dir, "sheet.ts");
  const library = JSON.stringify(pathToFileURL(join(root, "../src/index.ts")).href);

  for (const hidden of [false, true]) {
    writeFileSync(
      file,
      `import { createDrawing } from ${library};
const d = createDrawing({ units: "in" });
d.leaderStyle({ name: "Notes", textHeight: 0.15, landing: 0.15, gap: 0.06, arrowSize: 0.12 });
d.layer("BASE", {}, () => {
  d.line([4, 0.5], [4, 2.5]);
  d.text([3.4, 3.92], "CABINET", {height: 0.16});
});
d.layout("Test", { paper: "ARCH A" }, sheet => {
  sheet.viewport([1, 1], 8, 5, { ratio: 1, center: [4, 2.5], frozenLayers: ${hidden ? '["BASE"]' : "[]"} });
  d.leader("MIRROR EDGE", { style: "Notes", at: [3.9, 2], to: [2.4, 1.5], id: "mirror" });
  d.leader("NEW NOTE", { style: "Notes", at: [4.1, 5], to: [2.4, 4.5], id: "note" });
});
export default d.build();\n`,
    );
    const run = renderRun(file, ["--out", dir, "--brief", "--ratio", "1", "--width", "200"]);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    // SAFETY: with --brief the command prints a Brief.
    const brief = JSON.parse(run.stdout) as Brief;
    // Both tips are in empty space. Freezing BASE hides only the note collisions.
    assert.deepEqual(brief.rules, {
      "leader-tip-off-target": 2,
      ...(!hidden && { "text-overlaps-text": 1, "text-over-linework": 1 }),
    });

    if (hidden) continue;
    const notes = brief.diagnostics.filter((w) => w.rule !== "leader-tip-off-target");
    assert.match(notes[0]!.where!, /layout Test, viewport 0, entity 1 \(leader\), id note/);
    assert.match(notes[0]!.message, /NEW NOTE.*CABINET/);
    assert.match(notes[1]!.where!, /viewport 0, entity 0 \(leader\), id mirror/);
    assert.match(notes[1]!.message, /MIRROR EDGE.*linework/);
  }
});

test("render holds a drawing's text to a file it is drawn over, under --ratio, with lines of --leader-layers as leaders", () => {
  const dir = realpathSync(tempDir());
  const library = JSON.stringify(pathToFileURL(join(root, "../src/index.ts")).href);
  // A survey: a spot elevation, and a contour through the note.
  const survey = createDrawing({ units: "ft" });
  survey.layer("V-TOPO", {}, () => survey.text([0, 0], "15.43", { height: 3.75 }));
  survey.layer("TOPO-1FT", {}, () => survey.line([0, 1], [200, 1]));
  writeFileSync(join(dir, "survey.dxf"), toDXF(survey.build()));
  // A note 1 ft past the spot elevation's end, and a leader to another note 1 ft past it.
  writeFileSync(
    join(dir, "plan.ts"),
    `import { createDrawing, measureText } from ${library};
const d = createDrawing({ units: "ft" });
const end = measureText({ value: "15.43", height: 3.75, at: [0, 0] }).corners[1][0];
d.text([end + 1, 0], "MH-1", { height: 3.75 });
d.text([100, 30], "MH-2", { height: 3.75 });
// Up 1 ft past MH-1's end, then across to MH-2.
const past = measureText({ value: "MH-1", height: 3.75, at: [end + 1, 0] }).corners[1][0] + 1;
d.layer("LEAD", {}, () => d.line([past, -10], [past, 31]).line([past, 31], [99.5, 31]));
export default d.build();\n`,
  );

  const flags = ["--ratio", "480", "--over", "survey.dxf", "--over-skip", "TOPO-1FT"];
  const run = renderRun(join(dir, "plan.ts"), [...flags, "--leader-layers", "LEAD"], dir);
  const { diagnostics } = stateOf(run.stdout);

  assert.equal(run.status, 0);
  assert.deepEqual(
    diagnostics.map((d) => [d.rule, d.entity, d.other?.entity, isString(d.overHandle)]),
    [
      ["text-overlaps-text", 0, undefined, true],
      ["text-crossed-by-leader", 0, 2, false],
    ],
  );

  // Without them the drawing alone warns of nothing.
  assert.deepEqual(stateOf(renderRun(join(dir, "plan.ts"), [], dir).stdout).diagnostics, []);

  // A file that cannot be read says so, and changes no exit code.
  const missing = renderRun(join(dir, "plan.ts"), ["--over", "gone.dxf"], dir);
  assert.equal(missing.status, 0);
  assert.match(stateOf(missing.stdout).diagnostics[0]!.message, /--over could not be read/);

  for (const [args, said] of [
    [["--over-skip", "TOPO"], "--over-skip goes with --over."],
    [["--over", "survey.dwg"], "--over takes a DXF"],
    [["--ratio", "0"], "--ratio must be a number from 0.01"],
  ] as const) {
    const misuse = renderRun(join(dir, "plan.ts"), args, dir);
    assert.equal(misuse.status, 64);
    assert.match(misuse.stderr, new RegExp(said.replace(/[.]/g, "\\.")));
  }
});

test("--over and --leader-layers that the drawing's copy of tsdraft does not read are warned of", () => {
  const dir = realpathSync(tempDir());
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  writeFileSync(join(dir, "survey.dxf"), toDXF(createDrawing({ units: "ft" }).build()));
  const library = join(dir, "node_modules/tsdraft");
  mkdirSync(library, { recursive: true });
  writeFileSync(
    join(library, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }\n',
  );

  /** A stand-in for tsdraft from before both, with an `inspectText` or none. */
  const stub = (inspectText: string) =>
    writeFileSync(
      join(library, "index.js"),
      `export const drawing = { format: 0, units: "ft", dxf: "R2018", layers: [], entities: [] };
export const createDrawing = () => {};
export const toDXF = () => "";
export const lint = () => [];
export const toSVG = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>';
${inspectText}`,
    );

  writeFileSync(
    join(dir, "plan.ts"),
    'import { drawing } from "tsdraft";\nexport default drawing;\n',
  );
  const flags = ["--ratio", "480", "--over", "survey.dxf", "--leader-layers", "LEAD"];

  for (const inspectText of ["export const inspectText = () => [];\n", ""]) {
    stub(inspectText);
    const run = renderRun(join(dir, "plan.ts"), flags, dir);
    assert.equal(run.status, 0);

    assert.deepEqual(
      stateOf(run.stdout).diagnostics.map((d) => [d.rule, d.message]),
      ["--over", "--leader-layers"].map((flag) => [
        "text-check-capped",
        `The copy of tsdraft this drawing imports reads no ${flag}, so the text was not held to it. Update it`,
      ]),
    );
  }
});

const isString = (value: unknown): value is string => typeof value === "string";
