// The guide's calls and its drawing file are real: each compiles under the guide's own
// tsconfig, builds, and lints with no error, and every call of the builder and of a sheet is
// named in the guide, so an agent that reads it never has to search the declarations for one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDrawing, DrawingBuilder, lint, type Drawing } from "../src/index.ts";
import { isFunction } from "../src/guards.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const guide = readFileSync(join(root, "docs", "guide.md"), "utf8");

// The built library, as an install has it: its declarations are what an agent's tsc reads.
const library = join(root, "dist", "index.js");

/** The text of the section with this heading, up to the next of its level. */
function section(heading: string): string {
  const start = guide.indexOf(`\n## ${heading}\n`);

  assert.ok(start >= 0, `The guide has no section ${heading}`);
  const end = guide.indexOf("\n## ", start + 1);

  return guide.slice(start, end < 0 ? undefined : end);
}

/** The calls in the first column of the table of calls, in order. */
function calls(): string[] {
  return section("The builder's calls")
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .flatMap((line) => [...(line.split(" | ")[0] ?? "").matchAll(/`([^`]+)`/g)])
    .map((match) => match[1] ?? "");
}

/** The guide's drawing file, the first TypeScript block of "A drawing file". */
function drawingFile(): string {
  const block = /```ts\n([\s\S]*?)```/.exec(section("A drawing file"))?.[1];

  assert.ok(block, "A drawing file has no TypeScript block");

  return block;
}

/** Each file compiles with the guide's tsconfig, and its default export builds and lints. */
async function compileAndBuild(files: Record<string, string>): Promise<Drawing[]> {
  const dir = mkdtempSync(join(tmpdir(), "tsdraft-guide-"));

  try {
    const config = /```json\n([\s\S]*?)```/.exec(section("Setup"))?.[1] ?? "";
    const options = JSON.parse(config).compilerOptions;

    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          ...options,
          skipLibCheck: true,
          typeRoots: [join(root, "node_modules", "@types")],
        },
        include: ["*.ts"],
      }),
    );

    for (const [name, text] of Object.entries(files)) {
      writeFileSync(
        join(dir, name),
        text.replaceAll('from "tsdraft"', `from ${JSON.stringify(library)}`),
      );
    }

    try {
      execFileSync(join(root, "node_modules", ".bin", "tsc"), ["-p", dir], { encoding: "utf8" });
    } catch (error) {
      // SAFETY: execFileSync throws an error that carries the child's stdout.
      const { stdout } = error as { stdout?: string };
      assert.fail(`The guide's code does not compile:\n${stdout}`);
    }

    const drawings: Drawing[] = [];

    for (const name of Object.keys(files)) {
      const module = await import(pathToFileURL(join(dir, name)).href);

      drawings.push(module.default);
    }

    return drawings;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the guide's drawing file and each row of its table of calls compile, build and lint clean", async () => {
  const rows = calls();

  const table = [
    'import { createDrawing, DASHED } from "tsdraft";',
    'const d = createDrawing({ units: "ft" });',
    ...rows.slice(0, -1).map((call) => `${call};`),
    `export default ${rows.at(-1)};`,
    "",
  ].join("\n");

  const [file, built] = await compileAndBuild({ "plan.ts": drawingFile(), "calls.ts": table });

  assert.deepEqual(
    lint(file!).map((d) => d.rule),
    ["zero-length"],
    "The drawing file shows one warning, as its brief in the guide does",
  );
  assert.deepEqual(
    lint(built!).filter((d) => d.severity === "error"),
    [],
  );
});

test("the brief in the guide points at the line of its drawing file that draws the warned line", () => {
  const lines = drawingFile().split("\n");
  const row = lines.findIndex((line) => line.includes("d.line([50, 30], [50, 30]"));
  const column = (lines[row] ?? "").indexOf("line(") + 1;

  assert.ok(guide.includes(`"at": "plan.ts:${row + 1}:${column}"`));
});

test("the guide names every call of the builder and of a sheet", () => {
  // A sheet's calls, from a sheet as a layout's callback gets it.
  let sheet: string[] = [];

  createDrawing({ units: "ft" }).layout("A", { paper: "ARCH D" }, (given) => {
    sheet = Object.entries(given).flatMap(([name, value]) => (isFunction(value) ? [name] : []));
  });

  assert.ok(sheet.length >= 3, "A sheet has its calls as its own keys");

  const builder = Object.getOwnPropertyNames(DrawingBuilder.prototype).filter(
    (name) => name !== "constructor",
  );

  for (const name of [...builder, ...sheet]) {
    assert.match(guide, new RegExp(`\\.${name}\\(`), `The guide does not name ${name}`);
  }
});
