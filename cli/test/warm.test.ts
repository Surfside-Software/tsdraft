// The build that follows another runs in a process that loaded the library ahead, when the
// library is the command's own package's. These count what a build reads and compare what it
// answers, since neither depends on how fast the machine is. None asserts a time.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  type FSWatcher,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  watch,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { inScratch } from "./scratch.ts";
import { Builder, type Outcome } from "../src/build.ts";
import { librarySteps } from "../src/warmup.ts";

const root = join(fileURLToPath(new URL("..", import.meta.url)), ".");
const built = join(root, "../dist");

// A busy machine can make a warm-up miss the command's deadline, and the build after it then runs
// cold. The tests that hold a build warm give it a deadline far off; those of the deadline set
// their own.
const WAITING = { timeout: 30_000, warm: true, warmDeadline: 30_000 } as const;

/** Builds a file `times` times, each once the waiting processes have warmed up. */
async function builds(
  file: string,
  times: number,
  between?: (n: number) => void,
  builder = new Builder(WAITING),
) {
  const outcomes: Outcome[] = [];

  try {
    for (let n = 0; n < times; n++) {
      await settled(builder);
      between?.(n);
      outcomes.push((await builder.build(file, root))!);
    }
  } finally {
    builder.close();
  }

  return outcomes;
}

/**
 * Waits for the spares to warm up. Each warm-up ends by its deadline, so a wait that does not
 * end is a broken rule, and fails the test rather than holding it open.
 */
function settled(builder: Builder): Promise<void> {
  let timer: NodeJS.Timeout | undefined;

  const stuck = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The spares never finished warming up")), 30_000);
  });

  return Promise.race([builder.warmed(), stuck]).finally(() => clearTimeout(timer));
}

/** Settles once `path` exists. */
function appeared(path: string): Promise<void> {
  return new Promise((resolve) => {
    const watcher = watch(dirname(path), () => {
      if (existsSync(path)) {
        watcher.close();
        resolve();
      }
    });

    if (existsSync(path)) {
      watcher.close();
      resolve();
    }
  });
}

/** A file's answer from a process that waited and warmed up, and from one just started. */
async function warmAndCold(file: string): Promise<[warm: Outcome, cold: Outcome]> {
  const waiting = new Builder(WAITING);
  const fresh = new Builder({ timeout: 30_000, warm: false });

  try {
    await waiting.build(join(root, "examples/lot.ts"), root);
    await settled(waiting);

    return [(await waiting.build(file, root))!, (await fresh.build(file, root))!];
  } finally {
    waiting.close();
  }
}

/** What a build answers, without the times and the count of what it read. */
const answer = ({ ms: _ms, timings: _timings, modules: _modules, files, ...rest }: Outcome) => ({
  ...rest,
  files: [...files].sort(),
});

const LOT =
  'import { createDrawing } from "tsdraft";\nconst d = createDrawing({ units: "ft" });\n' +
  'd.layer("A", { color: 1 }, () => d.line([0, 0], [1, 1]));\nexport default d.build();\n';

/**
 * A library that passes on the built one from `from`, with a `toSVG` of its own given as the
 * body of a function of `draw` and `given`.
 */
const passedOn = (from: string, toSVG: string, more = "") =>
  `${more}import { toSVG as draw } from "${from}";\nexport * from "${from}";\n` +
  `export const toSVG = (...given) => {${toSVG}};\n`;

/**
 * A copy of the command with a library of its own in `dir`, so that a test can change the
 * library the command takes for its own package's. Its `toSVG` prints, and marks the picture
 * with what `dist/mark.js` exports. Gives the copy's `Builder` and a drawing file.
 */
async function ownCommand(dir: string, toSVG?: string) {
  cpSync(join(root, "src"), join(dir, "cli/src"), { recursive: true });
  cpSync(built, join(dir, "dist"), { recursive: true });
  renameSync(join(dir, "dist/index.js"), join(dir, "dist/library.js"));
  writeFileSync(
    join(dir, "package.json"),
    '{ "name": "tsdraft", "type": "module", "exports": "./dist/index.js" }',
  );
  writeFileSync(
    join(dir, "dist/index.js"),
    passedOn(
      "./library.js",
      toSVG ??
        'console.log("drawing"); return draw(...given).replace("<svg ", `<svg data-copy="${MARK}" `);',
      'import { MARK } from "./mark.js";\n',
    ),
  );

  const mark = (value: string, more = "", file = "dist/mark.js") =>
    writeFileSync(join(dir, file), `${more}export const MARK = "${value}";\n`);

  mark("aaaa");
  const file = join(dir, "lot.ts");
  writeFileSync(file, LOT);

  const copy: typeof import("../src/build.ts") = await import(
    pathToFileURL(join(dir, "cli/src/build.ts")).href
  );

  return { Builder: copy.Builder, file, mark };
}

// A warm-up swallows a step's error, so a step broken by a change to the library would only make
// builds slower.
test("each step of the library's warm-up runs, and its sheets lint clean", async () => {
  const results = librarySteps(await import("tsdraft")).map((step) => step());
  assert.deepEqual(results.filter(Array.isArray), [[], []]);
});

test("a build after another reads the drawing's files alone, and answers as the first did", async () => {
  const [cold, warm] = await builds(join(root, "../examples/site-plan.ts"), 2);
  assert.equal(cold!.ok, true);
  assert.equal(cold!.modules.ahead, 0);
  assert.ok(cold!.modules.read > 2, "the first build reads the library");
  // The sheet alone: the library is neither read nor run again.
  assert.equal(warm!.modules.read, 1);
  assert.ok(warm!.modules.ahead > 0);
  assert.deepEqual(answer(warm!), answer(cold!));
});

test("a waiting builder takes the view from each request", async () => {
  const file = join(root, "../examples/site-plan.ts");
  const builder = new Builder(WAITING);

  try {
    const full = await builder.build(file, root);
    await settled(builder);
    const sheet = await builder.build(file, root, 500, { box: [1, 2, 9, 6], layout: "C-101" });
    assert.ok(sheet?.modules.ahead);
    assert.equal(sheet.view?.layout, "C-101");
    assert.match(sheet.view.svg, /viewBox="1 -6 8 4"/);
    assert.equal(sheet.layouts.length, 0);
    await settled(builder);
    const model = await builder.build(file, root, 500, { box: [0, 0, 50, 30] });
    assert.ok(model?.modules.ahead);
    assert.equal(model.view?.layout, null);
    assert.match(model.view.svg, /viewBox="0 -30 50 30"/);
    await settled(builder);
    const again = await builder.build(file, root);
    assert.ok(full?.ok && again?.ok);
    assert.deepEqual(answer(again), answer(full));
  } finally {
    builder.close();
  }
});

test("the worker's own modules belong to neither the drawing nor the library loaded ahead", () =>
  inScratch(async (dir) => {
    const own = await ownCommand(dir);
    const worker = join(dir, "cli/src/worker");
    mkdirSync(worker, { recursive: true });

    const [cold, warm] = await builds(
      own.file,
      2,
      (n) => {
        // A new package scope here changes nothing the waiting process loaded ahead.
        if (n === 1) writeFileSync(join(worker, "package.json"), '{ "type": "module" }');
      },
      new own.Builder(WAITING),
    );

    assert.equal(cold!.ok, true);
    assert.ok(warm!.modules.ahead > 0);
    assert.equal(warm!.modules.read, 1);
    assert.ok(warm!.files.every(([path]) => !path.startsWith(join(dir, "cli"))));
    assert.deepEqual(answer(warm!), answer(cold!));
  }));

test("a drawing that throws, and one lint refuses, answer warm as they do cold", () =>
  inScratch(async (dir) => {
    const refused = join(dir, "refused.ts");
    writeFileSync(
      refused,
      'import { lint } from "tsdraft";\nvoid lint;\nexport default { units: "ft", dxf: "R2018", ' +
        'layers: [{ name: "A", color: 1 }], entities: [\n' +
        '  { kind: "circle", layer: "A", center: [0, 0], radius: -1 },\n' +
        '  { kind: "line", layer: "A", from: [0, 0], to: [4, 4] },\n] };\n',
    );
    const linted = await warmAndCold(refused);
    const thrown = await warmAndCold(join(root, "test/fixtures/throws.ts"));

    for (const [warm, cold] of [linted, thrown]) {
      assert.ok(warm.modules.ahead > 0);
      assert.equal(cold.modules.ahead, 0);
      assert.deepEqual(answer(warm), answer(cold));
    }

    assert.equal(linted[0].diagnostics[0]?.severity, "error");
    assert.equal(thrown[0].error?.line, 7);
  }));

test("another copy of the library is never loaded ahead, and each build runs it as the first did", () =>
  inScratch(async (dir) => {
    const copy = join(dir, "node_modules/tsdraft");
    mkdirSync(copy, { recursive: true });
    writeFileSync(join(dir, "package.json"), '{ "type": "module" }');
    writeFileSync(
      join(copy, "package.json"),
      '{ "name": "tsdraft", "type": "module", "exports": "./index.js" }',
    );
    // It counts its calls and prints once: a call made ahead of a build would show in both.
    writeFileSync(
      join(copy, "index.js"),
      passedOn(
        pathToFileURL(join(built, "index.js")).href,
        'if (++calls === 1) console.log("the first call"); ' +
          'return draw(...given).replace("<svg ", `<svg data-call="${calls}" `);',
        "let calls = 0;\n",
      ),
    );
    const file = join(dir, "lot.ts");
    writeFileSync(file, LOT);
    const [first, second, third] = await builds(file, 3);
    assert.match(first!.svg!, /data-call="1"/);
    assert.equal(first!.log, "the first call");

    for (const later of [second!, third!]) {
      assert.equal(later.modules.ahead, 0);
      assert.deepEqual(answer(later), answer(first!));
    }
  }));

test("the command's own library, changed since a waiting process loaded it, is read again", () =>
  inScratch(async (dir) => {
    const own = await ownCommand(dir);

    const outcomes = await builds(
      own.file,
      8,
      (n) => {
        if (n === 2) own.mark("bbbb");

        if (n === 4) own.mark("cccc", 'import "node:os";\n');

        if (n === 6) own.mark("dddd");
      },
      new own.Builder(WAITING),
    );

    const drawn = outcomes.map((o) => /data-copy="(\w+)"/.exec(o.svg!)?.[1]);
    assert.deepEqual(drawn, ["aaaa", "aaaa", "bbbb", "bbbb", "cccc", "cccc", "dddd", "dddd"]);
    // Warm wherever the library is as the waiting process loaded it, and holds to its own
    // files: not after a change, and not while it loads a part of Node.
    assert.deepEqual(
      outcomes.map((o) => o.modules.ahead > 0),
      [false, true, false, true, false, false, false, true],
    );

    // What the library printed while a process warmed up is in no build's log.
    for (const outcome of outcomes) assert.equal(outcome.log, outcomes[0]!.log);
    assert.match(outcomes[0]!.log, /^drawing(\ndrawing)*$/);
  }));

test("a link in the command's own library that is pointed elsewhere is followed again", () =>
  inScratch(async (dir) => {
    const own = await ownCommand(dir);
    own.mark("aaaa", "", "dist/one.js");
    own.mark("bbbb", "", "dist/two.js");

    const point = (to: string) => {
      rmSync(join(dir, "dist/mark.js"));
      symlinkSync(to, join(dir, "dist/mark.js"));
    };

    point("one.js");

    const outcomes = await builds(
      own.file,
      4,
      (n) => n === 2 && point("two.js"),
      new own.Builder(WAITING),
    );

    const drawn = outcomes.map((o) => /data-copy="(\w+)"/.exec(o.svg!)?.[1]);
    assert.deepEqual(drawn, ["aaaa", "aaaa", "bbbb", "bbbb"]);
    assert.deepEqual(
      outcomes.map((o) => o.modules.ahead > 0),
      [false, true, false, true],
    );
  }));

test("a warm-up that does not end costs no build, and its library is not loaded ahead again", () =>
  inScratch(async (dir) => {
    // It never returns for the sheet a waiting process draws, which has this layer.
    const own = await ownCommand(
      dir,
      'while (given[0].layers.some((layer) => layer.name === "C-SETB")); return draw(...given);',
    );

    const builder = new own.Builder({ timeout: 30_000, warm: true, warmDeadline: 300 });

    try {
      const first = await builder.build(own.file, root);
      // At once: the process it is given may be the one that will not end.
      const second = await builder.build(own.file, root);
      await settled(builder);
      const third = await builder.build(own.file, root);
      assert.deepEqual([first!.ok, second!.ok, third!.ok], [true, true, true]);
      assert.equal(third!.modules.ahead, 0);
    } finally {
      builder.close();
    }
  }));

test("what a drawing leaves in a global or in the library does not reach the next build", () =>
  inScratch(async (dir) => {
    const file = join(dir, "counts.ts");
    writeFileSync(
      file,
      `import { createDrawing, FONTS } from "tsdraft";
const seen = [globalThis, FONTS].map((held: { builds?: number }) => (held.builds = (held.builds ?? 0) + 1));
const d = createDrawing({ units: "ft" });
d.layer("A", { color: 1 }, () => d.text([0, 0], \`BUILDS \${seen.join(" AND ")}\`, { height: 1 }));
export default d.build();
`,
    );
    const [first, second] = await builds(file, 2);
    assert.match(first!.svg!, /BUILDS 1 AND 1</);
    assert.ok(second!.modules.ahead > 0);
    assert.equal(second!.svg, first!.svg);
  }));

test("a build's log is whole, however much the drawing writes before it answers", () =>
  inScratch(async (dir) => {
    const file = join(dir, "loud.ts");
    writeFileSync(file, `console.log("x".repeat(300_000));\n${LOT}console.log("THE END");\n`);

    for (const outcome of await builds(file, 2)) {
      assert.equal(outcome.ok, true);
      assert.match(outcome.log, /^x{7000,}\nTHE END$/);
    }
  }));

test("a drawing that replaces process.stdout.write builds, and its log is what it wrote", () =>
  inScratch(async (dir) => {
    const silent = join(dir, "silent.ts");
    writeFileSync(silent, `process.stdout.write = () => true;\n${LOT}`);

    const run = spawnSync(process.execPath, [join(root, "src/cli.ts"), "render", silent], {
      encoding: "utf8",
      timeout: 60_000,
    });

    assert.equal(run.status, 0);
    assert.equal(JSON.parse(run.stdout).ok, true);

    const prefixed = join(dir, "prefixed.ts");
    writeFileSync(
      prefixed,
      `const write = process.stdout.write;
process.stdout.write = ((chunk: string, ...rest: never[]) =>
  write.call(process.stdout, \`[p] \${chunk}\`, ...rest)) as typeof write;
console.log("hello");
${LOT}`,
    );
    const [warm, cold] = await warmAndCold(prefixed);
    assert.ok(warm.modules.ahead > 0);
    assert.deepEqual([warm.log, cold.log], ["[p] hello", "[p] hello"]);

    // A drawing that replaces the streams themselves, ends one or corks one still builds.
    for (const [name, code] of [
      [
        "replaced",
        'process.on("uncaughtException", () => {});\nObject.defineProperty(process, "stdout", { value: { write: () => true, end: () => {} } });',
      ],
      ["ended", "process.stdout.end();"],
      ["corked", "process.stdout.cork();"],
    ]) {
      const file = join(dir, `${name}.ts`);
      writeFileSync(file, `${code}\n${LOT}`);
      const [warmed, fresh] = await warmAndCold(file);
      assert.deepEqual([warmed.ok, fresh.ok], [true, true], name);
      assert.doesNotMatch(warmed.log + fresh.log, /leave|ERR_STREAM/, name);
    }
  }));

test("a file of the command's own library that leads outside its folder is never run ahead", () =>
  inScratch(async (dir) => {
    const own = await ownCommand(dir);
    const loads = join(dir, "loads.txt");
    writeFileSync(
      join(dir, "outside.js"),
      `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(loads)}, "loaded\\n");\n` +
        'export const MARK = "aaaa";\n',
    );
    rmSync(join(dir, "dist/mark.js"));
    symlinkSync(join(dir, "outside.js"), join(dir, "dist/mark.js"));
    const builder = new own.Builder({ timeout: 30_000, warm: true });
    const outcomes = await builds(own.file, 2, undefined, builder);
    assert.deepEqual(
      outcomes.map((o) => [o.ok, o.modules.ahead]),
      [
        [true, 0],
        [true, 0],
      ],
    );
    // Once for each build, which read it cold, and never for a warm-up.
    assert.equal(readFileSync(loads, "utf8"), "loaded\nloaded\n");
  }));

test("a builder closed while a spare's answer is on its way starts no spare again", () =>
  inScratch(async (dir) => {
    // The warm-up answers that it cannot keep this library, which ends the spare and asks for
    // another. Its toSVG marks when the warm-up has drawn, so the answer is sent soon after.
    const drawn = join(dir, "drawn");

    const own = await ownCommand(
      dir,
      `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(drawn)}, ""); return draw(...given);`,
    );

    writeFileSync(join(dir, "outside.js"), 'export const MARK = "aaaa";\n');
    rmSync(join(dir, "dist/mark.js"));
    symlinkSync(join(dir, "outside.js"), join(dir, "dist/mark.js"));
    rmSync(drawn, { force: true });

    const builder = new own.Builder({ timeout: 30_000, warm: true });
    await builder.build(own.file, root);
    // Held here, the loop reads the answer only after the close.
    const until = Date.now() + 30_000;

    while (!existsSync(drawn) && Date.now() < until);
    const sent = Date.now() + 500;

    while (Date.now() < sent);
    builder.close();

    await new Promise((resolve) => setTimeout(resolve, 2_000));

    const children = spawnSync("ps", ["-o", "pid=,args=", "--ppid", String(process.pid)], {
      encoding: "utf8",
    })
      .stdout.split("\n")
      .filter((line) => line.includes("worker"))
      .map((line) => Number(line.trim().split(" ")[0]));

    for (const pid of children) process.kill(pid, "SIGKILL");
    assert.deepEqual(children, []);
  }));

test("a library whose folder was gone when a warm-up tried it is loaded ahead once it is back", () =>
  inScratch(async (dir) => {
    const own = await ownCommand(dir);
    const [dist, away] = [join(dir, "dist"), join(dir, "dist-away")];

    const outcomes = await builds(
      own.file,
      5,
      (n) => {
        if (n === 2) renameSync(dist, away);

        if (n === 3) renameSync(away, dist);
      },
      new own.Builder(WAITING),
    );

    assert.deepEqual(
      outcomes.map((o) => [o.ok, o.modules.ahead > 0]),
      [
        [true, false],
        [true, true],
        [false, false],
        [true, false],
        [true, true],
      ],
    );
  }));

// Its own limit stands in for `settled`'s, whose timer the mocked clock would hold.
test(
  "a library that missed the warm-up's deadline once is tried again after the next build",
  { timeout: 120_000 },
  (t) =>
    inScratch(async (dir) => {
      // Its warm-up marks that it has begun, then does not end until the file `open` exists, both
      // outside the library's folder.
      const [begun, open] = [join(dir, "begun"), join(dir, "open")];

      const own = await ownCommand(
        dir,
        `const { existsSync, writeFileSync } = process.getBuiltinModule("node:fs");
if (given[0].layers.some((layer) => layer.name === "C-SETB")) {
  writeFileSync(${JSON.stringify(begun)}, "");
  while (!existsSync(${JSON.stringify(open)}));
}
return draw(...given);`,
      );

      // The deadline passes only when the test moves the clock: the first warm-up misses it, and
      // the second has as long as it takes, however busy the machine.
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const builder = new own.Builder(WAITING);
      const outcomes: Outcome[] = [];

      try {
        outcomes.push((await builder.build(own.file, root))!);
        // The parent sets the deadline before it asks for the warm-up that marks `begun`.
        await appeared(begun);
        t.mock.timers.tick(WAITING.warmDeadline);
        writeFileSync(open, "");
        await builder.warmed();
        outcomes.push((await builder.build(own.file, root))!);
        await builder.warmed();
        outcomes.push((await builder.build(own.file, root))!);
      } finally {
        builder.close();
      }

      assert.deepEqual(
        outcomes.map((o) => [o.ok, o.modules.ahead > 0]),
        [
          [true, false],
          [true, false],
          [true, true],
        ],
      );
    }),
);

test(
  "a build retries on the plain spare when its warm-up runs out of time",
  { timeout: 120_000 },
  (t) =>
    inScratch(async (dir) => {
      const begun = [join(dir, "first"), join(dir, "second")];

      const own = await ownCommand(
        dir,
        `if (given[0].layers.some((layer) => layer.name === "C-SETB")) {
  const { existsSync, writeFileSync } = process.getBuiltinModule("node:fs");
  const mark = ${JSON.stringify(begun)}.find((file) => !existsSync(file));
  if (mark) {
    writeFileSync(mark, "");
    for (;;) {}
  }
}
return draw(...given);`,
      );

      t.mock.timers.enable({ apis: ["setTimeout"] });
      const schedule = t.mock.method(globalThis, "setTimeout");
      const builder = new own.Builder({ ...WAITING, timeout: 90_000 });

      try {
        assert.equal((await builder.build(own.file, root))?.ok, true);

        for (const mark of begun) {
          await appeared(mark);
          schedule.mock.resetCalls();
          const next = builder.build(own.file, root);
          t.mock.timers.tick(WAITING.warmDeadline);
          const outcome = await next;
          assert.equal(outcome?.ok, true);
          assert.equal(outcome.modules.ahead, 0);
          assert.equal(
            schedule.mock.calls.filter(({ arguments: [, ms] }) => ms === 90_000).length,
            2,
          );
        }

        // The library missed twice, so it is not loaded ahead again.
        await builder.warmed();
        const last = await builder.build(own.file, root);
        assert.equal(last?.ok, true);
        assert.equal(last.modules.ahead, 0);
      } finally {
        builder.close();
      }
    }),
);

test(
  "a warm-up with no library that misses its deadline leaves its spare cold until the next build",
  { timeout: 120_000 },
  (t) =>
    inScratch(async (dir) => {
      const own = await ownCommand(dir);
      // Each warm-up, with a library or none, adds a line to `begun`, then does not end until the
      // file `open` exists.
      const [begun, open] = [join(dir, "begun"), join(dir, "open")];
      const steps = join(dir, "cli/src/warmup.ts");
      const head = "export const formatSteps: readonly (() => void)[] = [";

      writeFileSync(
        steps,
        readFileSync(steps, "utf8").replace(
          head,
          `${head}\n  () => {\n    const fs = process.getBuiltinModule("node:fs");\n` +
            `    fs.appendFileSync(${JSON.stringify(begun)}, "\\n");\n` +
            `    while (!fs.existsSync(${JSON.stringify(open)}));\n  },`,
        ),
      );

      const watchers = new Set<FSWatcher>();

      const unwatch = () => {
        for (const watcher of watchers) watcher.close();
        watchers.clear();
      };

      /** Settles once `n` warm-ups have begun. `unwatch` stops every wait still open. */
      const started = (n: number) =>
        new Promise<void>((resolve) => {
          const check = () => {
            if (existsSync(begun) && readFileSync(begun, "utf8").length >= n) {
              watcher.close();
              watchers.delete(watcher);
              resolve();
            }
          };

          const watcher = watch(dir, check);
          watchers.add(watcher);
          check();
        });

      const none = join(dir, "none.ts");
      writeFileSync(none, "export default null;\n");
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const builder = new own.Builder(WAITING);

      try {
        // A build that fails leaves the builder with no library to load ahead.
        await builder.build(none, root);
        await started(1);
        t.mock.timers.tick(WAITING.warmDeadline);

        const next = await Promise.race([
          builder.warmed().then(() => "rests"),
          started(2).then(() => "warms again"),
        ]);

        unwatch();
        assert.equal(next, "rests");
        writeFileSync(open, "");
        const outcome = await builder.build(own.file, root);
        assert.equal(outcome!.ok, true);
        await builder.warmed();
        assert.equal(readFileSync(begun, "utf8").length, 2);
      } finally {
        unwatch();
        writeFileSync(open, "");
        builder.close();
      }
    }),
);

test(
  "a spare dropped as it warms up is not late, so a library that then misses once is tried again",
  { timeout: 120_000 },
  (t) =>
    inScratch(async (dir) => {
      // The first time each process draws the warm-up's sheet, it adds a line to `begun`, then
      // waits for the file `open<n>`, n its count of lines.
      const [begun, open] = [join(dir, "begun"), join(dir, "open")];

      const own = await ownCommand(
        dir,
        `const { appendFileSync, existsSync, readFileSync } = process.getBuiltinModule("node:fs");
if (given[0].layers.some((layer) => layer.name === "C-SETB")) {
  globalThis.gate ??= (appendFileSync(${JSON.stringify(begun)}, "\\n"), readFileSync(${JSON.stringify(begun)}, "utf8").length);
  while (!existsSync(${JSON.stringify(open)} + globalThis.gate));
}
return draw(...given);`,
      );

      /** Settles once `n` warm-ups have begun. */
      const begunBy = (n: number) =>
        new Promise<void>((resolve) => {
          const check = () => {
            if (existsSync(begun) && readFileSync(begun, "utf8").length >= n) {
              watcher.close();
              resolve();
            }
          };

          const watcher = watch(dir, check);
          check();
        });

      // A drawing of another copy of the library, built once a second warm-up has begun.
      const other = join(dir, "other.ts");
      writeFileSync(
        other,
        `import { createDrawing } from ${JSON.stringify(pathToFileURL(join(built, "index.js")).href)};
const fs = process.getBuiltinModule("node:fs");
while (!fs.existsSync(${JSON.stringify(begun)}) || fs.readFileSync(${JSON.stringify(begun)}, "utf8").length < 2);
const d = createDrawing({ units: "ft" });
d.layer("A", { color: 1 }, () => d.line([0, 0], [1, 1]));
export default d.build();
`,
      );

      const opens = (...n: number[]) => n.forEach((each) => writeFileSync(`${open}${each}`, ""));
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const schedule = t.mock.method(globalThis, "setTimeout");
      const clear = t.mock.method(globalThis, "clearTimeout");
      const builder = new own.Builder({ ...WAITING, timeout: 90_000 });
      const outcomes: Outcome[] = [];

      try {
        opens(1);
        outcomes.push((await builder.build(own.file, root))!);
        await builder.warmed();
        // The second warm-up waits while the other copy is built, which drops its spare. Its
        // deadline then passes before its exit is seen.
        schedule.mock.resetCalls();
        outcomes.push((await builder.build(other, root))!);

        const deadline = schedule.mock.calls.find(
          ({ arguments: [, ms] }) => ms === WAITING.warmDeadline,
        )?.result;

        assert.ok(deadline);
        assert.ok(clear.mock.calls.some(({ arguments: [timer] }) => timer === deadline));
        t.mock.timers.tick(WAITING.warmDeadline);
        opens(2);
        // The library's first miss.
        outcomes.push((await builder.build(own.file, root))!);
        await begunBy(3);
        t.mock.timers.tick(WAITING.warmDeadline);
        opens(3, 4);
        await builder.warmed();
        outcomes.push((await builder.build(own.file, root))!);
        await builder.warmed();
        outcomes.push((await builder.build(own.file, root))!);
      } finally {
        opens(1, 2, 3, 4, 5, 6);
        builder.close();
      }

      assert.deepEqual(
        outcomes.map((o) => [o.ok, o.library === null]),
        [
          [true, false],
          [true, true],
          [true, false],
          [true, false],
          [true, false],
        ],
      );
      assert.ok(outcomes[4]!.modules.ahead > 0);
    }),
);

const prlimit = spawnSync("prlimit", ["--version"]).status === 0;

test(
  "a warm-up that never ends does not outlive the command",
  { skip: prlimit ? false : "needs prlimit, to keep the killed command from leaving a core" },
  () =>
    inScratch(async (dir) => {
      const own = await ownCommand(
        dir,
        'while (given[0].layers.some((layer) => layer.name === "C-SETB")); return draw(...given);',
      );

      const parent = join(dir, "parent.mjs");
      const builder = pathToFileURL(join(dir, "cli/src/build.ts")).href;
      // A deadline far off, so that only the parent's going can end the warm-up in time.
      writeFileSync(
        parent,
        `import { Builder } from ${JSON.stringify(builder)};
const builder = new Builder({ timeout: 30_000, warm: true, warmDeadline: 60_000 });
await builder.build(${JSON.stringify(own.file)}, ${JSON.stringify(root)});
setTimeout(() => console.log("looping"), 1_500);
setInterval(() => {}, 1_000);
`,
      );

      const command = spawn("prlimit", ["--core=1:1", "--", process.execPath, parent], {
        stdio: ["ignore", "pipe", "inherit"],
      });

      await new Promise<void>((resolve) =>
        command.stdout.on("data", (b: Buffer) => b.toString().includes("looping") && resolve()),
      );

      const children = spawnSync("ps", ["-o", "pid=", "--ppid", String(command.pid)], {
        encoding: "utf8",
      })
        .stdout.split("\n")
        .filter((line) => line.trim() !== "")
        .map(Number);

      assert.equal(children.length, 2);
      command.kill("SIGKILL");

      const alive = (pid: number) => {
        try {
          process.kill(pid, 0);

          return true;
        } catch {
          return false;
        }
      };

      const until = Date.now() + 3_000;

      while (children.some(alive) && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      const left = children.filter(alive);

      for (const pid of left) process.kill(pid, "SIGKILL");
      assert.deepEqual(left, []);
    }),
);
