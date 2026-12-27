// Packs tsdraft the way `npm publish` would and checks the tarball three ways. As a library: its
// files are unpacked into a throwaway consumer, which type-checks and runs code that imports
// "tsdraft", and scripts/library-alone.ts shows that the library loads nothing of Node's and
// nothing of the command's. As a command: npm installs the tarball into an empty project outside
// the repo, and the installed `tsdraft` renders a drawing and serves the live preview. And once
// more with npm told to leave out optional packages, where there is no PNG renderer. The unit
// tests run the source, so this is the check that covers what is published. The install with the
// renderer needs the npm registry, or a cache that has the renderer.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildState } from "../cli/src/state.ts";
import { isObjectOrArray, isString, type Json } from "../src/guards.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "tsdraft-smoke-")));

const run = (cmd: string, args: string[], cwd: string) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

/** What `npm pack --json` says of the tarball: its file's name and the paths of the files in it. */
interface Pack {
  readonly filename: string;
  readonly files: readonly string[];
}

function packOf(output: string): Pack {
  const [pack]: Json[] = JSON.parse(output);
  assert.ok(
    isObjectOrArray(pack) && "filename" in pack && isString(pack.filename),
    "npm pack produced a tarball",
  );
  assert.ok("files" in pack && Array.isArray(pack.files), "npm pack lists the tarball's files");
  const listed: readonly Json[] = pack.files;

  const files = listed.map((file) => {
    assert.ok(
      isObjectOrArray(file) && "path" in file && isString(file.path),
      "npm pack gives each file's path",
    );

    return file.path;
  });

  return { filename: pack.filename, files };
}

/** An empty project with the tarball installed by npm, and the `tsdraft` npm installed there. */
interface Project {
  readonly dir: string;
  readonly bin: string;
}

/** What `tsdraft mcp` answers to `skills/list` and `resources/read`. */
interface McpAnswer {
  readonly id: number;
  readonly result?: {
    readonly skills?: readonly { readonly uri: string; readonly resources: readonly Json[] }[];
    readonly contents?: readonly { readonly text?: string }[];
  };
}

/** `promise`, or a failure when it has not settled in `ms`. */
function within<T>(ms: number, what: string, promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;

  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms} ms`)), ms);
  });

  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

try {
  // npm pack runs `prepack`, which builds dist/ and cli/dist/ first.
  const pack = packOf(run("npm", ["pack", "--json", "--pack-destination", tmp], root));
  const tarball = join(tmp, pack.filename);
  const files = [...pack.files].sort();

  for (const required of [
    "CHANGELOG.md",
    "GUIDE.md",
    "docs/guide.md",
    "docs/README.md",
    "LICENSE",
    "README.md",
    "package.json",
    "dist/index.js",
    "dist/index.d.ts",
    "dist/read/dwg/reader.js",
    "dist/read/dwg/reader.d.ts",
    "dist/write/dwg/to-dwg.js",
    "dist/write/dwg/to-dwg.d.ts",
    "dist/write/dwg/editor.js",
    "dist/builder.md",
    "dist/standard/define.js",
    "standard.json",
    "standard.schema.json",
    "cli/dist/cli.js",
    "cli/dist/worker.js",
    "cli/dist/worker/imports.js",
    "cli/dist/node-api.js",
    "cli/dist/node-api.d.ts",
    "cli/dist/node-types.d.ts",
    "cli/dist/state.d.ts",
    "cli/dist/png-api.js",
    "cli/dist/png-api.d.ts",
    "cli/dist/png-errors.d.ts",
    "cli/assets/page.html",
    "cli/assets/mark.svg",
    "cli/assets/fonts/JetBrainsMono-Regular.ttf",
    "cli/assets/fonts/OFL.txt",
    "cli/assets/skills/draw/SKILL.md",
  ]) {
    assert.ok(files.includes(required), `tarball contains ${required}`);
  }

  const stray = files.filter(
    (f) =>
      f !== "dist/builder.md" &&
      !/^(LICENSE|README\.md|GUIDE\.md|docs\/[\w-]+\.md|CHANGELOG\.md|package\.json|standard(\.schema)?\.json|dist\/((standard|read|read\/dwg|write\/dwg|edit)\/)?[\w-]+\.(js|d\.ts)|cli\/dist\/((worker\/)?[\w-]+\.js|(node-(api|types)|state|png-(api|errors))\.d\.ts)|cli\/assets\/.+)$/.test(
        f,
      ),
  );

  assert.deepEqual(
    stray,
    [],
    "tarball contains only dist/, cli/, docs/*.md, the standard and package metadata",
  );

  const consumer = join(tmp, "consumer");
  const installed = join(consumer, "node_modules", "tsdraft");
  mkdirSync(installed, { recursive: true });
  run("tar", ["-xzf", tarball, "-C", installed, "--strip-components=1"], root);

  // The library is what `import "tsdraft"` loads. It must run where there is no Node.
  process.stdout.write(
    run(
      process.execPath,
      [
        "--experimental-vm-modules",
        "--disallow-code-generation-from-strings",
        "--disable-warning=ExperimentalWarning",
        join(root, "scripts", "library-alone.ts"),
        join(installed, "dist"),
      ],
      root,
    ),
  );

  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "consumer", private: true, type: "module" }),
  );
  writeFileSync(
    join(consumer, "main.ts"),
    [
      `import { BUILT_IN_STANDARD, createDrawing, defineStandard, lint, lintDWG, readDWG, toDWG, toDXF, toSVG, type Drawing, type DrawingRead } from "tsdraft";`,
      `import builtIn from "tsdraft/standard.json" with { type: "json" };`,
      `import { createSession, type BuildState, type Session } from "tsdraft/node";`,
      `const session: Session = createSession("/project");`,
      `const report = async (signal: AbortSignal): Promise<BuildState | undefined> => {`,
      `  const result = await session.render("plan.ts", { signal, pdf: true });`,
      `  return "state" in result ? result.state : undefined;`,
      `};`,
      `await session.close();`,
      `import { PngUnavailable, svgToPNG, toPNG } from "tsdraft/png";`,
      `const open: (bytes: Uint8Array) => Promise<DrawingRead> = readDWG;`,
      `const d: Drawing = createDrawing({ units: "ft" }).layer("A", { color: 1 }, () => {}).rect([0, 0], 10, 5).build();`,
      `if (lint(d).length > 0) throw new Error("unexpected lint problems");`,
      `// The published types must still reject a bad literal, and the code must still throw.`,
      `let threw = false;`,
      `try {`,
      `  // @ts-expect-error: R12 layer names cannot contain spaces.`,
      `  createDrawing({ dxf: "R12" }).layer("A WALL");`,
      `} catch {`,
      `  threw = true;`,
      `}`,
      `if (!threw) throw new Error("a bad layer name was accepted");`,
      `createDrawing().layer("A WALL");`,
      `// @ts-expect-error: 0.33 mm is not one of the leading CAD app's lineweights.`,
      `const lineweight = () => createDrawing().line([0, 0], [1, 1], { lineweight: 0.33 });`,
      `try { lineweight(); threw = false; } catch { threw = true; }`,
      `if (!threw) throw new Error("a bad lineweight was accepted");`,
      `// A standard's literal mistake is a compile error too, and the JSON the package ships is`,
      `// a document that resolves to the built-in standard.`,
      `const standard = defineStandard({ id: "acme", version: "1", extends: BUILT_IN_STANDARD, layers: { "A-WALL": { color: 2, pen: "bold" } } });`,
      `const wall: { readonly color: number } = standard.layers["A-WALL"];`,
      `// @ts-expect-error: the standard has no pen thick.`,
      `const thick = () => defineStandard({ id: "acme", version: "1", extends: BUILT_IN_STANDARD, layers: { A: { color: 2, pen: "thick" } } });`,
      `try { thick(); threw = false; } catch { threw = true; }`,
      `if (!threw || wall.color !== 2) throw new Error("a pen the standard lacks was accepted");`,
      `if (defineStandard(builtIn).hash !== BUILT_IN_STANDARD.hash) throw new Error("standard.json is not the built-in standard");`,
      `const dxf: string = toDXF(d);`,
      `const svg: string = toSVG(d);`,
      `if (!dxf.endsWith("EOF\\r\\n") || !svg.startsWith("<svg")) throw new Error("unexpected output");`,
      `const dwg: Uint8Array = toDWG(d);`,
      `if (lintDWG(d).length > 0 || (await readDWG(dwg)).version !== "AC1032") throw new Error("unexpected DWG");`,
      `// This consumer has no PNG renderer installed, so tsdraft/png says so with its own error.`,
      `const png: Promise<Uint8Array> = toPNG(d, { width: 100, ink: [0, 0, 0] });`,
      `const saved: Promise<Uint8Array> = svgToPNG(svg, { width: 100 });`,
      `for (const result of await Promise.allSettled([png, saved])) {`,
      `  if (result.status === "fulfilled") throw new Error("a PNG was drawn with no renderer");`,
      `  const error: unknown = result.reason;`,
      `  if (!(error instanceof PngUnavailable) || !/is not installed/.test(error.message)) throw error;`,
      `}`,
      `console.log("consumer ok");`,
      ``,
    ].join("\n"),
  );

  // Type-check the consumer with both module resolution modes that consumers use.
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");

  for (const [mode, options] of [
    ["nodenext", { module: "nodenext", moduleResolution: "nodenext" }],
    ["bundler", { module: "preserve", moduleResolution: "bundler" }],
  ] as const) {
    const config = `tsconfig.${mode}.json`;
    writeFileSync(
      join(consumer, config),
      JSON.stringify({
        compilerOptions: {
          ...options,
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          types: [],
          resolveJsonModule: true,
        },
        files: ["main.ts"],
      }),
    );
    run(process.execPath, [tsc, "-p", config], consumer);
  }

  // Run it. The consumer's own .ts is type-stripped; tsdraft itself is plain dist/ JavaScript.
  assert.equal(run(process.execPath, ["main.ts"], consumer).trim(), "consumer ok");

  // Tools read "tsdraft/package.json"; the exports map must allow it.
  const resolved = run(
    process.execPath,
    ["--input-type=module", "-e", `console.log(import.meta.resolve("tsdraft/package.json"))`],
    consumer,
  );

  assert.match(resolved.trim(), /node_modules\/tsdraft\/package\.json$/);

  /** An empty project with the tarball installed by npm, and a drawing that has one warning. */
  const project = (name: string, ...flags: string[]): Project => {
    const dir = join(tmp, name);
    mkdirSync(dir);
    writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, type: "module" }));
    // A warm npm cache is enough: the registry is asked only for what the cache lacks.
    run(
      "npm",
      ["install", "--no-audit", "--no-fund", "--prefer-offline", "-D", ...flags, tarball],
      dir,
    );
    writeFileSync(
      join(dir, "plan.ts"),
      [
        `import { createDrawing, type Drawing } from "tsdraft";`,
        `const d = createDrawing({ units: "ft" });`,
        `d.layer("C-PROP", { color: 7 }, () => d.rect([0, 0], 100, 140));`,
        `d.line([30, 40], [30, 40], { id: "walk" });`,
        `const drawing: Drawing = d.build();`,
        `export default drawing;`,
        ``,
      ].join("\n"),
    );

    return { dir, bin: join(dir, "node_modules", ".bin", "tsdraft") };
  };

  /** Runs the installed `tsdraft render` on the project's drawing. */
  const render = (at: Project) => {
    const done = spawnSync(at.bin, ["render", "plan.ts", "--width", "800"], {
      cwd: at.dir,
      encoding: "utf8",
    });

    assert.equal(done.status, 0, done.stderr);
    // SAFETY: the command's own state, which it writes as a BuildState.
    const state = JSON.parse(done.stdout) as BuildState;
    assert.equal(state.ok, true);
    assert.deepEqual(state.drawing?.counts, {
      layers: 2,
      entities: 2,
      blocks: 0,
      xrefs: 0,
      layouts: 0,
      errors: 0,
      warnings: 1,
    });
    const [warning] = state.diagnostics;
    assert.equal(warning?.id, "walk");
    assert.deepEqual(warning?.call, { file: join(at.dir, "plan.ts"), line: 4, column: 3 });
    assert.equal(state.outputs.svg, join(at.dir, "out", "plan.svg"));
    assert.match(readFileSync(state.outputs.svg, "utf8"), /^<svg /);

    return { state, stderr: done.stderr };
  };

  /** Runs the installed `tsdraft dev` for the length of `use`, then stops it. */
  const withDev = async (at: Project, use: (base: string, state: BuildState) => Promise<void>) => {
    const server = spawn(at.bin, ["dev", "plan.ts"], {
      cwd: at.dir,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const exited = new Promise<void>((resolve) => server.once("exit", () => resolve()));
    let out = "";
    let failure: unknown;

    try {
      const listening = new Promise<string>((resolve, reject) => {
        server.stdout.on("data", (chunk: Buffer) => {
          const url = /http:\/\/[\d.]+:\d+/.exec((out += chunk.toString()))?.[0];

          if (url) resolve(url);
        });
        server.stderr.on("data", (chunk: Buffer) => (out += chunk.toString()));
        void exited.then(() => reject(new Error(`tsdraft dev ended before it listened: ${out}`)));
      });

      const base = await within(15_000, "tsdraft dev starting", listening);
      // SAFETY: the command's own state, which it serves as a BuildState.
      const state = (await (await fetch(`${base}/state.json?after=0`)).json()) as BuildState;
      assert.equal(state.ok, true);
      assert.equal(state.diagnostics[0]?.id, "walk");
      const picture = await fetch(state.outputs.svg!);
      assert.equal(picture.status, 200);
      assert.match(await picture.text(), /^<svg /);
      assert.match(await (await fetch(base)).text(), /<title>/, "the dev page is in the package");
      assert.equal((await fetch(`${base}/mark.svg`)).status, 200);
      await use(base, state);
    } catch (error) {
      failure = error;
    }

    server.kill();

    const stopped = await within(5_000, "tsdraft dev stopping", exited).then(
      () => true,
      () => server.kill("SIGKILL") && false,
    );

    if (failure) throw failure;
    assert.ok(stopped, "tsdraft dev stopped within 5 s of being asked to");
  };

  // Exercise both installations from a host whose working directory is outside the project.
  const nodeSession = ({ dir }: Project, renderer: boolean) => {
    symlinkSync(
      join(root, "node_modules", "typescript"),
      join(dir, "node_modules", "typescript"),
      "junction",
    );
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", target: "es2023", types: [], strict: true },
        files: ["plan.ts"],
      }),
    );
    const script = join(dir, "session.mjs");
    copyFileSync(join(root, "scripts", "node-consumer.mjs"), script);

    const done = spawnSync(process.execPath, [script, String(renderer)], {
      cwd: tmp,
      encoding: "utf8",
      timeout: 60_000,
    });

    assert.equal(done.signal, null, "a closed session lets the host end");
    assert.equal(done.status, 0, done.stderr);
    assert.equal(done.stdout, "");
    assert.equal(done.stderr, "");
  };

  // As npm installs it by default, with the optional PNG renderer.
  const full = project("project");
  nodeSession(full, true);
  const drawn = render(full).state;
  assert.equal(drawn.outputs.pngError, null);
  const png = readFileSync(drawn.outputs.png!);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 800, "the PNG is as wide as asked");

  // A fresh install can query and preview a local DWG offline, with no extra reader.
  copyFileSync(join(root, "test", "workshop.dwg"), join(full.dir, "plan.DWG"));
  const shown = run(full.bin, ["shows", "plan.DWG", "--sheet", "A-101"], full.dir);
  assert.match(shown, /"WORKSHOP"/);

  // SAFETY: the installed command prints its BuildState on a successful render.
  const preview = JSON.parse(
    run(full.bin, ["render", "plan.DWG", "--width", "400"], full.dir),
  ) as BuildState;

  assert.equal(preview.ok, true);
  assert.ok(preview.outputs.svg);
  assert.match(readFileSync(preview.outputs.svg, "utf8"), /WORKSHOP/);
  const sheet = preview.outputs.layouts[0];
  assert.ok(sheet);
  assert.match(readFileSync(sheet.svg, "utf8"), /A-101/);

  // It edits the DWG with the core's own editor too, and writes the edited copy.
  const planSha = createHash("sha256")
    .update(readFileSync(join(full.dir, "plan.DWG")))
    .digest("hex");

  writeFileSync(
    join(full.dir, "plan.edit.ts"),
    `import { editDrawing } from "tsdraft";\nexport default editDrawing({ file: "plan.DWG", sha256: "${planSha}", name: "rev-1" });\n`,
  );
  run(full.bin, ["write", "plan.edit.ts", "--out", "copies"], full.dir);
  assert.ok(existsSync(join(full.dir, "copies", "plan.DWG")), "the edited DWG is written");

  // The installed server serves its skill from the files the package ships.
  const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28" };

  const served = spawnSync(full.bin, ["mcp"], {
    cwd: full.dir,
    encoding: "utf8",
    input: [
      { jsonrpc: "2.0", id: 1, method: "skills/list", params: { _meta: meta } },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "resources/read",
        params: { uri: "skill://draw/SKILL.md", _meta: meta },
      },
    ]
      .map((message) => `${JSON.stringify(message)}\n`)
      .join(""),
  });

  // SAFETY: the server writes one JSON-RPC answer to a line, and the asserts read them.
  const answers = served.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as McpAnswer);

  const listed = answers.find((a) => a.id === 1)?.result?.skills?.[0];
  assert.equal(listed?.uri, "skill://draw/SKILL.md", served.stderr);
  assert.ok((listed?.resources.length ?? 0) > 10, "the skill serves the pages beside the guide");
  assert.ok(
    answers
      .find((a) => a.id === 2)
      ?.result?.contents?.[0]?.text?.endsWith(
        readFileSync(join(installed, "docs", "guide.md"), "utf8"),
      ),
    "the skill is the installed guide",
  );

  // The first call reads the drawing before the caller can change it. Its PNG is the
  // command's, and the script ends by itself.
  writeFileSync(
    join(full.dir, "picture.ts"),
    [
      `import { writeFileSync } from "node:fs";`,
      `import { toPNG } from "tsdraft/png";`,
      `import drawing from "./plan.ts";`,
      `const plan = { ...drawing };`,
      `const picture = toPNG(plan, { width: 800 });`,
      `plan.entities = [];`,
      `writeFileSync("picture.png", await picture);`,
      ``,
    ].join("\n"),
  );

  const pictured = spawnSync(process.execPath, ["picture.ts"], {
    cwd: full.dir,
    encoding: "utf8",
    timeout: 30_000,
  });

  assert.equal(pictured.signal, null, "a script that calls toPNG once ends by itself");
  assert.equal(pictured.status, 0, pictured.stderr);
  assert.deepEqual(readFileSync(join(full.dir, "picture.png")), png);

  await withDev(full, async (base, state) => {
    assert.equal(state.outputs.pngError, null);
    const live = await fetch(`${base}/drawing.png?width=400`);
    assert.equal(live.headers.get("content-type"), "image/png");
  });

  // Without it, the drawing still builds, the SVG is written, and the JSON says why no PNG.
  const lean = project("project-no-png", "--omit=optional");
  nodeSession(lean, false);
  assert.match(run(lean.bin, ["docs", "linearDimension"], lean.dir), /\| `textPlacement` \|/);
  assert.match(run(lean.bin, ["docs", "setup"], lean.dir), /^## Setup/);
  assert.ok(
    !existsSync(join(lean.dir, "node_modules", "@resvg", "resvg-js")),
    "no renderer is installed",
  );
  // A PNG from an earlier run must not pass for this one's.
  mkdirSync(join(lean.dir, "out"));
  writeFileSync(join(lean.dir, "out", "plan.png"), "an old picture");
  const { state: plain, stderr } = render(lean);
  writeFileSync(join(lean.dir, "report.json"), JSON.stringify(plain));
  assert.match(run(lean.bin, ["docs", "text-sizes", "report.json"], lean.dir), /^## Text sizes/);
  assert.equal(plain.outputs.png, null);
  assert.match(plain.outputs.pngError!, /is not installed\. Install it with "npm i -D /);
  assert.match(stderr, /No PNG/);
  assert.ok(!existsSync(join(lean.dir, "out", "plan.png")));
  await withDev(lean, async (base, state) => {
    assert.equal(state.outputs.png, null);
    assert.match(state.outputs.pngError!, /^No PNG/);
    const refused = await fetch(`${base}/drawing.png`);
    assert.equal(refused.status, 501);
    assert.equal(refused.headers.get("content-type"), "text/plain");
  });

  const kb = (statSync(tarball).size / 1024).toFixed(0);
  console.log(`package smoke test passed: ${pack.filename}, ${files.length} files, ${kb} kB`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
