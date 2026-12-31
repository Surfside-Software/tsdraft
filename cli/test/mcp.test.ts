// `tsdraft mcp` is what an agent's harness talks to, so these run the command itself and speak
// MCP to it on stdin and stdout, as a harness does.
import assert from "node:assert/strict";
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  type FSWatcher,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  watch,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createDrawing, toDXF } from "tsdraft";
import { timeLimit } from "../../test/time-limit.ts";
import { brief, BRIEF_DIAGNOSTICS } from "../src/brief.ts";
import type { JsonObject } from "../src/guards.ts";
import type { BuildDiagnostic, BuildState } from "../src/state.ts";
import { inScratch } from "./scratch.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

test(
  "MCP answers over a socket pair that Node did not recognize as its standard streams",
  { skip: process.platform !== "linux" },
  () => {
    const script = `
      import { Readable, Writable } from "node:stream";
      Object.defineProperty(process, "stdin", { value: Readable.from([]) });
      const sink = new Writable({ write(chunk, encoding, done) { done(); } });
      Object.defineProperty(process, "stdout", { value: sink });
      const { serve } = await import(process.argv[1]);
      await serve();
    `;

    const server = new URL("../src/mcp.ts", import.meta.url).href;

    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script, server], {
      input: '{"jsonrpc":"2.0","id":7,"method":"ping"}\n',
      timeout: timeLimit(15_000),
      encoding: "utf8",
    });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { jsonrpc: "2.0", id: 7, result: {} });
  },
);

/** One line the server wrote, as JSON-RPC. */
interface Reply {
  readonly id?: number | string | null;
  readonly result?: {
    readonly content?: readonly Block[];
    readonly isError?: boolean;
    readonly tools?: readonly {
      readonly name: string;
      readonly inputSchema: JsonObject;
      readonly annotations?: {
        readonly readOnlyHint?: boolean;
        readonly destructiveHint?: boolean;
      };
    }[];
    readonly protocolVersion?: string;
    readonly instructions?: string;
    readonly serverInfo?: { readonly name: string };
    readonly supportedVersions?: readonly string[];
    readonly capabilities?: JsonObject;
    readonly resultType?: string;
    readonly ttlMs?: number;
    readonly cacheScope?: string;
    readonly skills?: readonly SkillEntry[];
    readonly skill?: SkillEntry;
    readonly resources?: readonly { readonly uri: string; readonly size?: number }[];
    readonly contents?: readonly { readonly uri: string; readonly text?: string }[];
  };
  readonly error?: { readonly code: number; readonly message: string; readonly data?: JsonObject };
}

interface SkillEntry {
  readonly uri: string;
  readonly frontmatter: JsonObject;
  readonly resources: readonly {
    readonly uri: string;
    readonly digest: string;
    readonly size: number;
  }[];
}

interface Block {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
  readonly mimeType?: string;
}

interface Server {
  readonly ask: (method: string, params?: JsonObject) => Promise<Reply>;
  readonly write: (line: string) => void;
  /** Every line the server wrote, each parsed. */
  readonly lines: Reply[];
  readonly child: ChildProcessWithoutNullStreams;
}

/**
 * Starts `tsdraft mcp` in `cwd`, initialized unless `stateless`, as a client of 2026-07-28 talks
 * to it, and ends it once `use` settles.
 */
async function withServer(
  cwd: string,
  use: (server: Server) => Promise<void>,
  stateless = false,
  command: readonly string[] = [cli, "mcp"],
): Promise<void> {
  const child = spawn(process.execPath, command, { cwd, stdio: ["pipe", "pipe", "pipe"] });
  const lines: Reply[] = [];
  const waiting = new Map<number | string, (reply: Reply) => void>();

  createInterface({ input: child.stdout }).on("line", (line) => {
    // Every line on stdout is JSON-RPC: a line that is not JSON fails the test here.
    // SAFETY: what the server writes is checked by each test that reads it.
    const reply = JSON.parse(line) as Reply;
    lines.push(reply);

    if (reply.id !== undefined && reply.id !== null) waiting.get(reply.id)?.(reply);
  });

  let next = 0;
  const write = (line: string) => void child.stdin.write(`${line}\n`);

  const ask = async (method: string, params: JsonObject = {}): Promise<Reply> => {
    const id = ++next;

    return new Promise((resolve) => {
      waiting.set(id, resolve);
      write(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    });
  };

  try {
    if (stateless) return await use({ ask, write, lines, child });

    const init = await ask("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    });

    assert.equal(init.result?.protocolVersion, "2025-06-18");
    write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    await use({ ask, write, lines, child });
  } finally {
    child.stdin.end();
    await new Promise((resolve) => child.once("exit", resolve));
  }
}

const call = async (server: Server, name: string, args: JsonObject): Promise<readonly Block[]> => {
  const reply = await server.ask("tools/call", { name, arguments: args });
  assert.equal(reply.error, undefined, JSON.stringify(reply.error));

  return reply.result?.content ?? [];
};

/** The JSON of a tool's first block, which is always its text. */
function textOf(blocks: readonly Block[]): JsonObject {
  assert.equal(blocks[0]?.type, "text");

  // SAFETY: both tools answer with a JSON object first.
  return JSON.parse(blocks[0]?.text ?? "") as JsonObject;
}

const SHEET = `import { createDrawing } from "tsdraft";

const d = createDrawing({ units: "ft" });
d.layer("C-PROP", { color: 7 }, () => d.rect([0, 0], 100, 140));
d.layout("C-101", { paper: "ARCH D" }, (sheet) => {
  d.rect([0.5, 0.5], sheet.width - 1, sheet.height - 1);
  d.text([1, 1], "SITE PLAN", { height: 0.25 });
  d.layer("G-ANNO-NPLT", {}, () =>
    sheet.viewport([1, 2], 26, 21, { center: [50, 70], ratio: 120, id: "plan" }),
  );
});

export default d.build();
`;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const DOCS = new URL("../../docs/", import.meta.url);

/** The skill draw's files: `SKILL.md`, then each page beside the guide. */
const SKILL_FILES = [
  "skill://draw/SKILL.md",
  ...readdirSync(DOCS)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => `skill://draw/${name}`),
];

test("initialize names the server, and tools/list gives render and execute", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const tools = await server.ask("tools/list");
      assert.deepEqual(
        tools.result?.tools?.map((tool) => tool.name),
        ["render", "execute"],
      );

      // Neither only reads: render may write over or remove the DXF a call names, and a program
      // may do anything its user may.
      assert.deepEqual(
        tools.result?.tools?.map((tool) => [
          tool.annotations?.readOnlyHint,
          tool.annotations?.destructiveHint,
        ]),
        [
          [false, true],
          [false, true],
        ],
      );

      const old = await server.ask("initialize", { protocolVersion: "1999-01-01" });
      assert.equal(old.result?.serverInfo?.name, "tsdraft");
      // A version the server does not speak is answered with its newest.
      assert.match(old.result?.protocolVersion ?? "", /^\d{4}-\d{2}-\d{2}$/);
      assert.notEqual(old.result?.protocolVersion, "1999-01-01");
      assert.match(old.result?.instructions ?? "", /docs\/guide\.md/);
    });
  });
});

/** What a client of 2026-07-28 sends with each request, at `version`. */
const metaAt = (version: string): JsonObject => ({
  _meta: {
    "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "0" },
    "io.modelcontextprotocol/clientCapabilities": {
      extensions: { "io.modelcontextprotocol/skills": {} },
    },
  },
});

const STATELESS = metaAt("2026-07-28");

test("server/discover offers 2026-07-28 with the skills extension, and each answer is whole", async () => {
  await inScratch(async (dir) => {
    await withServer(
      dir,
      async (server) => {
        const discover = await server.ask("server/discover", STATELESS);
        assert.deepEqual(discover.result?.supportedVersions, ["2026-07-28"]);
        assert.deepEqual(discover.result?.capabilities, {
          tools: {},
          resources: {},
          extensions: { "io.modelcontextprotocol/skills": {} },
        });
        assert.match(discover.result?.instructions ?? "", /skill:\/\/draw\/SKILL\.md/);

        const tools = await server.ask("tools/list", STATELESS);
        assert.deepEqual(
          tools.result?.tools?.map((tool) => tool.name),
          ["render", "execute"],
        );

        for (const reply of [discover, tools]) {
          assert.equal(reply.result?.resultType, "complete");
          assert.equal(reply.result?.ttlMs, 0);
          assert.equal(reply.result?.cacheScope, "private");
        }

        const run = await server.ask("tools/call", {
          name: "execute",
          arguments: { code: "return 6 * 7;" },
          ...STATELESS,
        });

        assert.equal(run.result?.resultType, "complete");
        assert.equal(textOf(run.result?.content ?? []).value, 42);
      },
      true,
    );
  });
});

test("a request at a version the server does not speak is refused with the ones it does", async () => {
  await inScratch(async (dir) => {
    await withServer(
      dir,
      async (server) => {
        const refused = await server.ask("tools/list", metaAt("2099-01-01"));
        assert.equal(refused.error?.code, -32022);
        assert.deepEqual(refused.error?.data, {
          supported: ["2026-07-28"],
          requested: "2099-01-01",
        });
      },
      true,
    );
  });
});

test("the skill draw is served whole, and each of its files is what its manifest says", async () => {
  await inScratch(async (dir) => {
    await withServer(
      dir,
      async (server) => {
        const listed = await server.ask("skills/list", STATELESS);
        assert.equal(listed.result?.resultType, "complete");
        const [draw, ...others] = listed.result?.skills ?? [];
        assert.equal(others.length, 0);
        assert.equal(draw?.uri, "skill://draw/SKILL.md");
        assert.deepEqual(
          draw?.resources.map((r) => r.uri),
          SKILL_FILES,
        );

        const texts = new Map<string, string>();

        for (const { uri, digest, size } of draw?.resources ?? []) {
          const read = await server.ask("resources/read", { uri, ...STATELESS });
          const text = read.result?.contents?.[0]?.text ?? "";
          const bytes = Buffer.from(text, "utf8");
          assert.equal(bytes.length, size, uri);
          assert.equal(`sha256:${createHash("sha256").update(bytes).digest("hex")}`, digest, uri);
          texts.set(uri, text);
        }

        // A host compares the frontmatter it parses with the entry's, field by field.
        const skill = texts.get("skill://draw/SKILL.md") ?? "";
        const head = skill.split("\n---\n")[0]?.replace(/^---\n/, "") ?? "";
        assert.deepEqual(
          draw?.frontmatter,
          Object.fromEntries(head.split("\n").map((line) => line.split(/: (.*)/s).slice(0, 2))),
        );
        assert.equal(draw?.frontmatter.name, "draw");
        // The skill is the guide, and every page the guide links to is a file of the skill.
        assert.ok(skill.endsWith(readFileSync(new URL("guide.md", DOCS), "utf8")));

        for (const [, page] of skill.matchAll(/\]\(([\w-]+\.md)(#[\w-]*)?\)/g)) {
          assert.ok(texts.has(`skill://draw/${page}`), `The skill links to ${page}`);
        }

        const got = await server.ask("skills/get", { uri: "skill://draw/SKILL.md", ...STATELESS });
        assert.deepEqual(got.result?.skill, draw);

        const unknown = await server.ask("skills/get", {
          uri: "skill://nope/SKILL.md",
          ...STATELESS,
        });

        assert.equal(unknown.error?.code, -32602);
      },
      true,
    );
  });
});

test("after initialize, the skill's files are resources an older client can read", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const listed = await server.ask("resources/list");
      assert.deepEqual(
        listed.result?.resources?.map((r) => r.uri),
        SKILL_FILES,
      );
      // An older client gets the result it knows, with nothing of 2026-07-28 added.
      assert.equal(listed.result?.resultType, undefined);

      // A client that sees the resources capability may ask for templates too.
      assert.equal((await server.ask("resources/templates/list")).error, undefined);

      const read = await server.ask("resources/read", { uri: "skill://draw/SKILL.md" });
      assert.match(read.result?.contents?.[0]?.text ?? "", /^---\nname: draw\n/);
      const unknown = await server.ask("resources/read", { uri: "skill://draw/nope.md" });
      assert.equal(unknown.error?.code, -32602);
    });
  });
});

test("render answers with a brief and draws only the PNGs it attaches", async () => {
  await inScratch(async (dir) => {
    writeFileSync(join(dir, "sheet.ts"), SHEET);

    await withServer(dir, async (server) => {
      const blocks = await call(server, "render", { file: "sheet.ts", images: 1 });
      const brief = textOf(blocks);
      assert.equal(brief.ok, true);
      assert.equal(brief.code, 0);
      assert.equal(brief.success, true);
      assert.equal(brief.file, "sheet.ts");
      assert.deepEqual(brief.layouts, ["C-101: ARCH D, 1 viewport"]);
      assert.equal(blocks.length, 2);
      assert.equal(blocks[1]?.mimeType, "image/png");
      assert.deepEqual(Buffer.from(blocks[1]?.data ?? "", "base64").subarray(0, 4), PNG);

      // SAFETY: the brief lists its pictures so.
      const pictures = brief.pictures as { shows: string; png: string | null; attached?: true }[];

      assert.deepEqual(
        pictures.map((p) => [p.shows, p.png !== null, p.attached === true]),
        [
          ["layout C-101", true, true],
          ["model", false, false],
        ],
      );

      assert.ok("width" in pictures[0]! && "height" in pictures[0]!);
      assert.ok(!("width" in pictures[1]!) && !("height" in pictures[1]!));

      // The sheet's PNG alone was rasterized.
      const out = readdirSync(join(dir, "out")).filter((f) => f.endsWith(".png"));
      assert.deepEqual(out, ["sheet.layout-C-101.png"]);

      const none = await call(server, "render", { file: "sheet.ts", images: 0 });
      assert.equal(none.length, 1);
      assert.equal(textOf(none).success, true);
      assert.deepEqual(
        readdirSync(join(dir, "out")).filter((f) => f.endsWith(".png")),
        [],
      );
    });
  });
});

test("render writes the DXF dxf names, as toDXF writes it", async () => {
  await inScratch(async (dir) => {
    writeFileSync(join(dir, "sheet.ts"), SHEET);

    await withServer(dir, async (server) => {
      const made = textOf(
        await call(server, "render", { file: "sheet.ts", images: 0, dxf: "sheet.dxf" }),
      );

      assert.equal(made.dxf, "sheet.dxf");
      assert.match(readFileSync(join(dir, "sheet.dxf"), "utf8"), /^0\r?\nSECTION/);
    });
  });
});

test("render of an edit file whose build fails is the tool's error, and leaves the dxf as it was", async () => {
  await inScratch(async (dir) => {
    const d = createDrawing({ units: "ft" });
    d.layer("WALLS", { color: 3 }, () => d.line([0, 0], [10, 0]));
    const bytes = new TextEncoder().encode(toDXF(d.build()));
    writeFileSync(join(dir, "plan.dxf"), bytes);
    const sha = createHash("sha256").update(bytes).digest("hex");

    writeFileSync(
      join(dir, "rev-1.edit.ts"),
      `import { editDrawing } from "tsdraft";\nexport default editDrawing({ file: "./plan.dxf", sha256: "${sha}", name: "rev-1" }, () => {\n  throw new Error("mid-edit");\n});\n`,
    );

    await withServer(dir, async (server) => {
      const reply = await server.ask("tools/call", {
        name: "render",
        arguments: { file: "rev-1.edit.ts", images: 0, dxf: "plan.dxf" },
      });

      assert.equal(reply.result?.isError, true);
      const made = textOf(reply.result?.content ?? []);
      assert.equal(made.ok, false);
      assert.match(String(made.dxfError), /The build failed/);
      assert.deepEqual(readFileSync(join(dir, "plan.dxf")), Buffer.from(bytes));
    });
  });
});

test("render gives a diagnostic at its call, and a failed build at its line", async () => {
  await inScratch(async (dir) => {
    // Copies, so that the pictures go to the scratch folder and not beside the fixtures.
    for (const name of ["warns.ts", "throws.ts"]) {
      copyFileSync(fileURLToPath(new URL(`fixtures/${name}`, import.meta.url)), join(dir, name));
    }

    await withServer(dir, async (server) => {
      const warns = textOf(await call(server, "render", { file: "warns.ts" }));
      assert.equal(warns.code, 0);

      // SAFETY: the brief lists its diagnostics so.
      const [first] = warns.diagnostics as { severity: string; at: string; where: string }[];

      assert.equal(first?.severity, "warning");
      assert.match(first?.at ?? "", /warns\.ts:6:\d+$/);
      assert.match(first?.where ?? "", /id stub/);

      const throws = textOf(await call(server, "render", { file: "throws.ts" }));
      assert.equal(throws.ok, false);
      assert.equal(throws.code, 1);
      // SAFETY: a failed build's brief has its error so.
      assert.match((throws.error as { at: string }).at, /throws\.ts:7:\d+$/);
    });
  });
});

test("a brief lists the errors first, wherever the build put them", () => {
  const warnings = Array.from({ length: BRIEF_DIAGNOSTICS }, (): BuildDiagnostic => ({
    rule: "image",
    severity: "warning",
    message: "a warning",
  }));

  const outputs = { svg: null, png: null, pngError: null, pdf: null, pdfError: null };

  const state: BuildState = {
    schema: 3,
    ok: true,
    build: 1,
    session: "s",
    pending: null,
    shownBuild: 1,
    file: "plan.dxf",
    finishedAt: "",
    ms: 1,
    timings: {},
    drawing: null,
    error: null,
    log: "",
    outputs: { ...outputs, pngFonts: [], view: null, changes: null, layouts: [] },
    diagnostics: [...warnings, { rule: "image", severity: "error", message: "an error" }],
  };

  const made = brief(state, 2, "/");
  assert.equal(made.diagnostics[0]?.message, "an error");
  assert.equal(made.more, 1);
});

test("render refuses input it cannot use as the tool's own error", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      for (const [args, said] of [
        [{}, /Give file/],
        [{ file: "a.ts", view: [0, 0, -1, 1] }, /view is/],
        [{ file: "a.ts", layout: "C-101" }, /layout goes with view/],
        [{ file: "a.ts", pdf: true, view: [0, 0, 1, 1] }, /pdf plots whole sheets/],
        [{ file: "a.ts", images: 9 }, /images must be/],
        [{ file: "a.ts", timeout: 600_001 }, /timeout is at most/],
        [{ file: "a.ts", dxf: "" }, /dxf is the path/],
      ] as const) {
        const reply = await server.ask("tools/call", { name: "render", arguments: args });
        assert.equal(reply.result?.isError, true, JSON.stringify(args));
        assert.match(reply.result?.content?.[0]?.text ?? "", said);
      }
    });
  });
});

test("execute returns only what the program returns, with what it printed and showed", async () => {
  await inScratch(async (dir) => {
    writeFileSync(join(dir, "sheet.ts"), SHEET);

    await withServer(dir, async (server) => {
      const blocks = await call(server, "execute", {
        code: [
          `const bare = await render("sheet.ts");`,
          // A program's render draws no PNG it did not ask for.
          `if (bare.outputs.layouts[0].png !== null || bare.outputs.png !== null) throw new Error("drew a PNG");`,
          `const s = await render("sheet.ts", { pngs: 1 });`,
          `console.log("built", s.ok);`,
          `show(s.outputs.layouts[0].png);`,
          `const b = brief(s);`,
          `return { scales: s.drawing.layouts[0].viewports.map((v) => v.ratio), code: b.code, measured: tsdraft.measureText({ value: "AB", height: 1 }).length > 0 };`,
        ].join("\n"),
      });

      assert.deepEqual(textOf(blocks), {
        ok: true,
        value: { scales: [120], code: 0, measured: true },
        logs: "built true\n",
      });

      assert.equal(blocks.length, 2);
      assert.equal(blocks[1]?.type, "image");
    });
  });
});

test("execute refuses a value too large, whole, and says what it held", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const big = textOf(
        await call(server, "execute", { code: `return { rows: Array(20000).fill("abcdef") };` }),
      );

      assert.equal(big.ok, false);
      // SAFETY: a failed program's answer has its error so.
      const error = big.error as { kind: string; message: string };
      assert.equal(error.kind, "TooLarge");
      assert.match(error.message, /180,\d{3} characters/);
      assert.match(error.message, /rows: Array\(20000\) of string/);
    });
  });
});

test("execute reports where a program failed, and ends one that runs too long", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const run = async (args: JsonObject) => textOf(await call(server, "execute", args)).error;

      assert.deepEqual(await run({ code: "const a = 1;\nthrow new Error('boom');" }), {
        kind: "Uncaught",
        message: "Error: boom",
        line: 2,
        column: 7,
      });

      assert.deepEqual(await run({ code: "\n\nreturn )" }), {
        kind: "SyntaxError",
        message: "SyntaxError: Unexpected token ')'",
        line: 3,
      });

      assert.equal(
        // SAFETY: a failed program's answer has its error so.
        ((await run({ code: "while (true) {}", timeout: 1000 })) as { kind: string }).kind,
        "Timeout",
      );

      // SAFETY: a failed program's answer has its error so.
      const notJson = (await run({ code: "return () => 1" })) as { kind: string };
      assert.equal(notJson.kind, "NotJSON");
    });
  });
});

test("execute runs each program in a process of its own", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const first = await call(server, "execute", { code: "globalThis.left = 1; return 1;" });
      assert.equal(textOf(first).value, 1);
      const second = await call(server, "execute", { code: "return globalThis.left ?? null;" });
      assert.equal(textOf(second).value, null);
    });
  });
});

test("execute runs a turn of the loop: edit, check with tsc, then render", async () => {
  await inScratch(async (dir) => {
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", strict: true, noEmit: true, types: [] },
        include: ["*.ts"],
      }),
    );

    writeFileSync(join(dir, "sheet.ts"), SHEET.replace("color: 7", 'color: "7"'));

    await withServer(dir, async (server) => {
      const answer = textOf(
        await call(server, "execute", {
          code: [
            `const before = await check();`,
            `edit({ file: "sheet.ts", find: 'color: "7"', replace: "color: 7" });`,
            `const after = await check();`,
            `const s = await render("sheet.ts");`,
            `return { before: before.ok, at: before.diagnostics.map((d) => [d.file, d.line, d.code]), after: after.ok, typescript: typeof after.typescript, built: s.ok };`,
          ].join("\n"),
        }),
      );

      assert.deepEqual(answer, {
        ok: true,
        value: {
          before: false,
          at: [["sheet.ts", 4, "TS2322"]],
          after: true,
          typescript: "string",
          built: true,
        },
      });
    });
  });
});

test("edit changes text found once, and check says when there is no TypeScript", async () => {
  await inScratch(async (dir) => {
    writeFileSync(join(dir, "a.ts"), "const a = 1;\nconst b = 1;\n");
    const bare = mkdtempSync(join(tmpdir(), "tsdraft-check-"));

    try {
      await withServer(dir, async (server) => {
        const run = async (code: string) => textOf(await call(server, "execute", { code }));

        const message = async (code: string) => {
          // SAFETY: a failed program's answer has its error so.
          const error = (await run(code)).error as { message: string };

          return error.message;
        };

        assert.match(
          await message(`edit({ file: "a.ts", find: "= 1", replace: "= 2" });`),
          /found "= 1" more than once in a\.ts/,
        );
        assert.match(
          await message(`edit({ file: "a.ts", find: "= 3", replace: "= 2" });`),
          /found no "= 3" in a\.ts/,
        );
        assert.equal(readFileSync(join(dir, "a.ts"), "utf8"), "const a = 1;\nconst b = 1;\n");
        // A second place that overlaps the first counts.
        writeFileSync(join(dir, "b.txt"), "aaaa");
        assert.match(
          await message(`edit({ file: "b.txt", find: "aaa", replace: "X" });`),
          /more than once/,
        );
        assert.equal(readFileSync(join(dir, "b.txt"), "utf8"), "aaaa");
        // A program's own names hide the helpers, as they did before there were these.
        assert.equal((await run("const check = 1; const edit = 2; return check + edit;")).value, 3);
        // And a program's own "use strict" holds.
        assert.match(await message(`"use strict";\nwith ({}) {}`), /SyntaxError/);
        // A replacement holds `$&` as written.
        await run(`edit({ file: "a.ts", find: "a = 1", replace: "a = '$&'" });`);
        assert.equal(readFileSync(join(dir, "a.ts"), "utf8"), "const a = '$&';\nconst b = 1;\n");
      });

      // A project with no TypeScript of its own.
      await withServer(bare, async (server) => {
        // SAFETY: a failed program's answer has its error so.
        const error = textOf(await call(server, "execute", { code: "return await check();" }))
          .error as { message: string };

        assert.match(error.message, /none is installed/);
      });
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });
});

test("execute reads a DXF with shows", async () => {
  await inScratch(async (dir) => {
    const d = createDrawing({ units: "ft" });
    d.layer("WALLS", { color: 3 }, () => d.line([0, 0], [10, 0]));
    writeFileSync(join(dir, "plan.dxf"), toDXF(d.build()));

    await withServer(dir, async (server) => {
      const answer = textOf(
        await call(server, "execute", {
          code: `const r = await shows("plan.dxf", { near: [5, 0], within: 1 });\nreturn r.entities.map((e) => [e.kind, e.layer]);`,
        }),
      );

      assert.deepEqual(answer, { ok: true, value: [["line", "WALLS"]] });
    });
  });
});

test("the local server reads a DWG sheet and renders both spaces without another package", async () => {
  await inScratch(async (dir) => {
    copyFileSync(new URL("../../test/workshop.dwg", import.meta.url), join(dir, "plan.dwg"));

    await withServer(dir, async (server) => {
      const answer = textOf(
        await call(server, "execute", {
          code: `const r = await shows("plan.dwg", { sheet: "A-101" });
return r.entities.filter((e) => e.viewport === 0 && e.text).map((e) => e.text);`,
        }),
      );

      assert.deepEqual(answer, { ok: true, value: ["WORKSHOP"] });
      const blocks = await call(server, "render", { file: "plan.dwg", images: 0 });
      // SAFETY: the render brief names each model and sheet picture.
      const pictures = textOf(blocks).pictures as { shows: string }[];
      assert.deepEqual(
        pictures.map((p) => p.shows),
        ["layout A-101", "model"],
      );
    });
  });
});

test("render of a DXF attaches model space before the blank sheet the file carries", async () => {
  await inScratch(async (dir) => {
    const d = createDrawing({ units: "ft" });
    d.layer("WALLS", { color: 3 }, () => d.line([0, 0], [10, 0]));
    writeFileSync(join(dir, "plan.dxf"), toDXF(d.build()));

    await withServer(dir, async (server) => {
      const blocks = await call(server, "render", { file: "plan.dxf", images: 1 });

      // SAFETY: the brief lists its pictures so.
      const pictures = textOf(blocks).pictures as {
        shows: string;
        blank?: true;
        attached?: true;
      }[];

      assert.deepEqual(
        pictures.map((p) => [p.shows, p.blank === true, p.attached === true]),
        [
          ["model", false, true],
          ["layout Layout1", true, false],
        ],
      );
      assert.equal(blocks.length, 2);
    });
  });
});

test("a cancelled program is ended and gets no answer", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const before = server.lines.length;
      const id = "long";

      server.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name: "execute", arguments: { code: "while (true) {}" } },
        }),
      );

      // The program has started once the server answers a ping sent after it.
      await server.ask("ping");
      server.write(
        JSON.stringify({
          jsonrpc: "2.0",
          method: "notifications/cancelled",
          params: { requestId: id },
        }),
      );

      // The server still answers, and never answers the cancelled call.
      await call(server, "execute", { code: "return 2;" });
      assert.equal(
        server.lines.slice(before).some((line) => line.id === id),
        false,
      );
    });
  });
});

test(
  "a cancelled render stops its build, and the next render does not wait for it",
  { timeout: 90_000 },
  async () => {
    await inScratch(async (dir) => {
      const started = join(dir, "started");
      writeFileSync(
        join(dir, "loop.ts"),
        `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(started)}, ""); for (;;);`,
      );
      writeFileSync(join(dir, "sheet.ts"), SHEET);

      await withServer(dir, async (server) => {
        server.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: "loop",
            method: "tools/call",
            params: { name: "render", arguments: { file: "loop.ts", timeout: 600_000 } },
          }),
        );

        await appeared(started);
        server.write(
          JSON.stringify({
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: "loop" },
          }),
        );

        const next = textOf(await call(server, "render", { file: "sheet.ts", images: 0 }));
        assert.equal(next.ok, true);
        assert.equal(
          server.lines.some((line) => line.id === "loop"),
          false,
        );
      });
    });
  },
);

test("the server answers a bad message with JSON-RPC's errors, and a notification never", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const before = server.lines.length;
      server.write("{not json");
      server.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/whatever" }));
      assert.equal((await server.ask("no/such/method")).error?.code, -32601);
      assert.equal((await server.ask("tools/call", { name: "nope" })).error?.code, -32602);
      const parse = server.lines.slice(before).find((line) => line.error?.code === -32700);
      assert.equal(parse?.id, null);
      // The parse error, then the two answers: the notification got none.
      assert.equal(server.lines.length - before, 3);
    });
  });
});

test("the server ends when its input does, and leaves no program running", async (t) => {
  if (!existsSync("/proc/self")) return t.skip("no /proc to look for the process in");

  await inScratch(async (dir) => {
    let pid: unknown;

    await withServer(dir, async (server) => {
      pid = textOf(
        await call(server, "execute", {
          code: "setInterval(() => {}, 1000);\nreturn process.pid;",
        }),
      ).value;
    });

    assert.ok(Number.isInteger(pid));
    assert.equal(existsSync(`/proc/${String(pid)}`), false);
  });
});

const settle = async (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Settles once `holds` does, looked at every 20 ms, or fails saying `what` never came. A busy
 * machine is slow, so the deadline is far beyond what any run takes.
 */
async function until(holds: () => boolean, what: string, ms = 30_000): Promise<void> {
  for (const deadline = Date.now() + ms; !holds(); await settle(20)) {
    if (Date.now() > deadline) assert.fail(`${what} within ${ms} ms`);
  }
}

/** Settles once `path` is there, as its folder's watcher says, or fails after `ms`. */
async function appeared(path: string, ms = 30_000): Promise<void> {
  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;

  try {
    await new Promise<void>((resolve, reject) => {
      watcher = watch(dirname(path), () => existsSync(path) && resolve());
      timer = setTimeout(() => reject(new Error(`${path} did not appear within ${ms} ms`)), ms);

      if (existsSync(path)) resolve();
    });
  } finally {
    watcher?.close();
    clearTimeout(timer);
  }
}

/** Whether the process `pid` has ended: gone, or a zombie nothing has reaped yet. */
function ended(pid: number | string): boolean {
  try {
    return readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.[0] === "Z";
  } catch {
    return true;
  }
}

test("the server refuses an envelope that is not JSON-RPC 2.0", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const before = server.lines.length;
      server.write(JSON.stringify({ id: "a", method: "ping" }));
      server.write(JSON.stringify({ jsonrpc: "2.0", id: null, method: "ping" }));
      server.write(JSON.stringify({ jsonrpc: "2.0", id: "b", method: "ping", params: [1] }));
      const named = await server.ask("tools/call", { name: { toString: 1 } });
      assert.equal(named.error?.code, -32602);

      assert.deepEqual(
        server.lines.slice(before, before + 3).map((line) => [line.id, line.error?.code]),
        [
          ["a", -32600],
          [null, -32600],
          ["b", -32600],
        ],
      );
    });
  });
});

test("a failed build and a failed program are the tool's errors", async () => {
  await inScratch(async (dir) => {
    copyFileSync(
      fileURLToPath(new URL("fixtures/throws.ts", import.meta.url)),
      join(dir, "throws.ts"),
    );

    await withServer(dir, async (server) => {
      const built = await server.ask("tools/call", {
        name: "render",
        arguments: { file: "throws.ts" },
      });

      assert.equal(built.result?.isError, true);

      const ran = await server.ask("tools/call", {
        name: "execute",
        arguments: { code: "throw 1" },
      });

      assert.equal(ran.result?.isError, true);

      const fine = await server.ask("tools/call", {
        name: "execute",
        arguments: { code: "return 1" },
      });

      assert.equal(fine.result?.isError, undefined);
    });
  });
});

test("show keeps the picture as it was when shown", async () => {
  await inScratch(async (dir) => {
    writeFileSync(join(dir, "sheet.ts"), SHEET);

    await withServer(dir, async (server) => {
      const blocks = await call(server, "execute", {
        code: [
          `const s = await render("sheet.ts", { pngs: 1 });`,
          `show(s.outputs.layouts[0].png);`,
          // This build writes no PNG, and takes the one shown away.
          `await render("sheet.ts", { pngs: 0 });`,
          `return 1;`,
        ].join("\n"),
      });

      assert.equal(textOf(blocks).ok, true);
      assert.equal(blocks[1]?.type, "image");
    });
  });
});

test("programs at once, and one cancelled as it starts, leave one process waiting", async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to count the processes in");

  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const pid = server.child.pid!;

      assert.equal(textOf(await call(server, "execute", { code: "return 0;" })).value, 0);
      await until(() => programPids(pid).length === 1, "no program process waited");
      const [cancelled] = programPids(pid);

      server.write(
        [
          {
            jsonrpc: "2.0",
            id: "gone",
            method: "tools/call",
            params: {
              name: "execute",
              arguments: {
                code: `const fs = await import("node:fs");\nfs.writeFileSync("ran", "");`,
              },
            },
          },
          {
            jsonrpc: "2.0",
            method: "notifications/cancelled",
            params: { requestId: "gone" },
          },
        ]
          .map((message) => JSON.stringify(message))
          .join("\n"),
      );

      const answers = await Promise.all(
        [1, 2, 3, 4].map(async (n) =>
          textOf(await call(server, "execute", { code: `return ${n};` })),
        ),
      );

      assert.deepEqual(
        answers.map((answer) => answer.value),
        [1, 2, 3, 4],
      );

      await until(() => programPids(pid).length === 1, "one program process did not remain");
      assert.ok(
        cancelled !== undefined && ended(cancelled),
        "the cancelled process is still alive",
      );
      assert.equal(existsSync(join(dir, "ran")), false);
    });
  });
});

test("a server with nothing to do ends every process that waits, and the next call works", async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to find the processes in");

  const script =
    "const { serve } = await import(process.argv[1]); await serve({ restAfter: 200 });";

  const server = new URL("../src/mcp.ts", import.meta.url).href;

  await inScratch(async (dir) => {
    writeFileSync(join(dir, "lot.ts"), SHEET);

    await withServer(
      dir,
      async (mcp) => {
        const pid = mcp.child.pid!;

        for (const n of [1, 2]) {
          // The render leaves builders and the PNG renderer waiting, and the program another.
          const drawn = textOf(await call(mcp, "render", { file: "lot.ts", images: 1 }));
          assert.equal(drawn.success, true);
          assert.equal(textOf(await call(mcp, "execute", { code: `return ${n};` })).value, n);
          await until(() => childPids(pid).length === 0, "a process still waits");
        }
      },
      false,
      ["--input-type=module", "-e", script, server],
    );
  });
});

test("a waiting process that died is not given the next program", async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to find the process in");

  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      assert.equal(textOf(await call(server, "execute", { code: "return 1;" })).value, 1);
      // The server starts the spare before it answers, but the spare's command line is set only
      // once its exec is done, which a busy machine can hold up past the answer.
      await until(() => programPids(server.child.pid!).length > 0, "no process waited");
      const spare = programPids(server.child.pid!);
      assert.equal(spare.length, 1);
      process.kill(spare[0]!, "SIGKILL");

      // Gone from /proc once the server has reaped it, which is when it learns of the exit. Its
      // command line goes earlier, when it is a zombie the server has not yet seen.
      await until(() => !existsSync(`/proc/${spare[0]}`), "the server never reaped it");
      const after = await call(server, "execute", { code: "return 2;", timeout: 20_000 });
      assert.equal(textOf(after).value, 2);
    });
  });
});

function programPids(pid: number): number[] {
  return childPids(pid, "program.");
}

/** The processes `pid` started that still run, or those whose command line has `named`. */
function childPids(pid: number, named = ""): number[] {
  return readdirSync("/proc")
    .filter((entry) => /^\d+$/.test(entry))
    .flatMap((entry) => {
      try {
        const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
        const parent = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
        const command = readFileSync(`/proc/${entry}/cmdline`, "utf8");

        return parent === pid && command.includes(named) ? [Number(entry)] : [];
      } catch {
        return [];
      }
    });
}

// Its own limit bounds the wait for the program to end.
test("a program that never yields ends with the server", { timeout: 60_000 }, async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to look for the process in");

  await inScratch(async (dir) => {
    const child = spawn(process.execPath, [cli, "mcp"], {
      cwd: dir,
      stdio: ["pipe", "ignore", "ignore"],
    });

    const exited = new Promise((resolve) => child.once("exit", resolve));
    let pid = 0;
    let gone = false;

    // Nothing this test started outlives it, whatever fails. A process seen gone is not killed,
    // since its id may have been given to another.
    t.after(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // It has ended.
      }

      if (pid > 0 && !gone) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // It has ended.
        }
      }
    });

    const write = (message: JsonObject) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

    write({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });

    write({
      id: 2,
      method: "tools/call",
      params: {
        name: "execute",
        arguments: {
          // Written whole under another name first, so that the test never reads it half written.
          code: `const fs = await import("node:fs");\nfs.writeFileSync("pid.tmp", String(process.pid));\nfs.renameSync("pid.tmp", "pid");\nfor (;;) {}`,
        },
      },
    });

    const file = join(dir, "pid");

    // Each wait ends with the test, so a timeout leaves no loop running.
    const running = () => !t.signal.aborted && child.exitCode === null && child.signalCode === null;

    while (!existsSync(file) && running()) await settle(100);
    assert.ok(existsSync(file), "the program never wrote its process id");
    pid = Number(readFileSync(file, "utf8"));
    child.kill("SIGTERM");
    await exited;

    // The server ends it before it exits, and a busy machine may take a while to finish the
    // ending. A process that has ended but not been reaped stays in /proc as a zombie, `Z`.
    while (!gone && !t.signal.aborted) {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
        gone = stat.slice(stat.lastIndexOf(")") + 2).startsWith("Z");
      } catch {
        gone = true;
      }

      if (!gone) await settle(100);
    }
  });
});

test("a compiler check started, and what it started, end with the server", async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to look for the process in");

  await inScratch(async (dir) => {
    // A TypeScript whose tsc starts the compiler as a process of its own, as a launcher may.
    const typescript = join(dir, "node_modules", "typescript");
    mkdirSync(typescript, { recursive: true });

    writeFileSync(
      join(typescript, "package.json"),
      JSON.stringify({ name: "typescript", version: "0.0.0", bin: { tsc: "./tsc.cjs" } }),
    );

    writeFileSync(
      join(typescript, "tsc.cjs"),
      `const { spawn } = require("node:child_process");
const compiler = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
require("node:fs").writeFileSync("pids.tmp", process.pid + " " + compiler.pid);
require("node:fs").renameSync("pids.tmp", "pids");
setInterval(() => {}, 1000);
`,
    );

    const child = spawn(process.execPath, [cli, "mcp"], {
      cwd: dir,
      stdio: ["pipe", "ignore", "ignore"],
    });

    let pids: string[] = [];

    // Nothing this test started outlives it, whatever fails.
    t.after(() => {
      child.kill("SIGKILL");

      // Only a process's own id: 0 or a negative one would reach a whole group.
      for (const pid of pids.map(Number).filter((n) => Number.isInteger(n) && n > 0)) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // It has ended.
        }
      }
    });

    const write = (message: JsonObject) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

    write({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    write({
      id: 2,
      method: "tools/call",
      params: { name: "execute", arguments: { code: "return await check();" } },
    });

    const file = join(dir, "pids");

    await appeared(file);
    pids = readFileSync(file, "utf8").split(" ");
    assert.equal(pids.length, 2);
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));

    // A process that has ended may stay as a zombie where nothing reaps it, as in a container.
    await until(() => pids.every(ended), "the compiler and what it started did not end");
  });
});

test("a client that closes the server's output ends the server and its programs", async (t) => {
  if (!existsSync("/proc/self/stat")) return t.skip("no /proc to look for the process in");

  await inScratch(async (dir) => {
    const child = spawn(process.execPath, [cli, "mcp"], {
      cwd: dir,
      stdio: ["pipe", "pipe", "ignore"],
    });

    const exited = new Promise((resolve) => child.once("exit", resolve));
    let pid = 0;

    // Nothing this test started outlives it, whatever fails.
    t.after(() => {
      child.kill("SIGKILL");

      if (pid > 0 && !ended(pid)) process.kill(pid, "SIGKILL");
    });

    const write = (message: JsonObject) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

    write({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    write({
      id: 2,
      method: "tools/call",
      params: {
        name: "execute",
        arguments: {
          // A program the server leaves to its own watch on its parent marks that it saw it go.
          code: `const fs = await import("node:fs");\nconst parent = process.ppid;\nfs.writeFileSync("pid.tmp", String(process.pid));\nfs.renameSync("pid.tmp", "pid");\nwhile (process.ppid === parent);\nfs.writeFileSync("outlived", "");`,
        },
      },
    });

    await appeared(join(dir, "pid"));
    pid = Number(readFileSync(join(dir, "pid"), "utf8"));
    child.stdout.destroy();
    write({ id: 3, method: "ping" });
    await exited;
    await until(() => ended(pid), "the program did not end");
    assert.equal(existsSync(join(dir, "outlived")), false);
  });
});

test("a program's log keeps its end, however much it printed", async () => {
  await inScratch(async (dir) => {
    await withServer(dir, async (server) => {
      const answer = textOf(
        await call(server, "execute", {
          code: `process.stdout.write("x".repeat(8 * 1024 * 1024));\nconsole.log("THE END");\nreturn 1;`,
        }),
      );

      assert.equal(answer.value, 1);
      assert.match(String(answer.logs), /THE END\n$/);
    });
  });
});

test("a warning to a closed stderr never ends the server after it has answered", async () => {
  await inScratch(async (dir) => {
    // Without the optional PNG renderer, a render warns on stderr.
    const without = fileURLToPath(new URL("fixtures/without-renderer.cjs", import.meta.url));
    const sheet = fileURLToPath(new URL("../../examples/site-plan.ts", import.meta.url));

    const child = spawn(process.execPath, ["--require", without, cli, "mcp"], {
      cwd: dir,
      stdio: ["pipe", "pipe", "pipe"],
    });

    child.stderr.destroy();

    const write = (message: JsonObject) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

    const answers: Reply[] = [];

    createInterface({ input: child.stdout }).on("line", (line) => {
      // SAFETY: every line the server writes is JSON-RPC.
      const reply = JSON.parse(line) as Reply;
      answers.push(reply);

      if (reply.id === 2) child.stdin.end();
    });

    write({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    write({ method: "notifications/initialized" });
    write({ id: 2, method: "tools/call", params: { name: "render", arguments: { file: sheet } } });
    const status = await new Promise((done) => child.once("close", done));
    assert.equal(status, 0);
    assert.ok(answers.some((reply) => reply.id === 2 && reply.result?.content?.length));
  });
});
