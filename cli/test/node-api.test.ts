import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { type ChannelListener, subscribe, unsubscribe } from "node:diagnostics_channel";
import { once } from "node:events";
import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os, { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test, type TestContext } from "node:test";
import { isObject } from "../src/guards.ts";
import { createSession } from "../src/node-api.ts";
import { drawTogether, pngUnavailable, toPNG } from "../src/png.ts";
import { plot } from "../src/pdf.ts";
import { roomFor } from "../src/render-resources.ts";
import { inScratch } from "./scratch.ts";

const plan = `import { createDrawing } from "tsdraft";
const d = createDrawing().line([0, 0], [2, 3]);
d.layout("A", { paper: "ANSI A" }, () => d.line([1, 1], [5, 5]));
export default d.build();
`;

// Observe actual forks and spawns without changing how the session starts them.
function onChild(name: string, use: (child: ChildProcess) => void): () => void {
  const observe: ChannelListener = (event) => {
    if (!isObject(event) || !("process" in event) || !(event.process instanceof ChildProcess))
      return;
    const child = event.process;

    child.once("spawn", () => {
      if (child.spawnargs.some((arg) => basename(arg) === name)) use(child);
    });
  };

  subscribe("child_process", observe);

  return () => unsubscribe("child_process", observe);
}

// Exercise the parallel path even on a runner with little room to spare.
function allowParallel(t: TestContext): void {
  t.mock.method(os, "platform", () => "darwin");
  t.mock.method(os, "availableParallelism", () => 4);
  t.mock.method(os, "freemem", () => 4 * 1024 ** 3);
  t.mock.method(process, "availableMemory", () => 4 * 1024 ** 3);
  syncBuiltinESMExports();

  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
}

test(
  "a render retries lost PNGs one at a time and writes only the selected sheets",
  { skip: pngUnavailable() ?? false },
  (t) =>
    inScratch(async (dir) => {
      writeFileSync(
        join(dir, "plan.ts"),
        plan.replace(
          "export default",
          `for (let i = 1; i <= 6; i++)
            d.layout("S-" + i, { paper: "ANSI A" }, () => d.line([1, 1], [i, 4]));
          export default`,
        ),
      );
      allowParallel(t);
      const session = createSession(dir);
      const children: ChildProcess[] = [];

      const stop = onChild("png-child.ts", (child) => {
        children.push(child);

        // Both pictures were sent. Lose both before either answers.
        if (children.length === 2) for (const started of children) started.kill("SIGKILL");
      });

      try {
        const result = await session.render("plan.ts", { pngs: 6, width: 320 });
        assert.equal(result.kind, "ok");
        assert.equal(children.length, 3);
        const { png, layouts } = result.state.outputs;
        assert.equal(png, null);
        assert.equal(layouts.length, 7);
        assert.equal(layouts[6]?.png, null);

        for (const sheet of layouts.slice(0, 6)) {
          assert.ok(sheet.png);
          const one = await toPNG(readFileSync(sheet.svg, "utf8"), 320, new Map(), true);
          assert.deepEqual(readFileSync(sheet.png), one.png);
          assert.deepEqual(sheet.coverage, one.coverage);
        }
      } finally {
        stop();
        await session.close();

        // Leave no warm renderer for the next test of process startup.
        for (const child of children) {
          if (child.exitCode !== null || child.signalCode !== null) continue;
          child.ref();
          const closed = once(child, "exit");
          child.kill("SIGKILL");
          await closed;
        }
      }
    }),
);

for (const name of ["tsc", "pdf-child.ts", "png-child.ts"]) {
  test(
    `close waits for the active ${name} process to exit`,
    { skip: name === "png-child.ts" && (pngUnavailable() ?? false) },
    () =>
      inScratch(async (dir) => {
        writeFileSync(join(dir, "plan.ts"), plan);
        writeFileSync(join(dir, "tsconfig.json"), '{"files":["plan.ts"]}');
        const session = createSession(dir);
        let closing: Promise<void> | undefined;

        const stop = onChild(name, (child) => {
          const close = () => {
            const pid = child.pid;
            assert.ok(pid);
            process.kill(pid, 0);
            closing = session.close().then(() => {
              assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
            });
          };

          // PNG starts before the build. Cancel when its first answer arrives, before the
          // renderer handles it, so the picture is in flight and the child is still alive.
          if (name === "png-child.ts") child.prependOnceListener("message", close);
          else close();
        });

        try {
          const result =
            name === "tsc"
              ? await session.check()
              : await session.render("plan.ts", {
                  pdf: true,
                  pngs: name === "pdf-child.ts" ? 0 : 2,
                });

          assert.ok(closing);
          await closing;
          assert.equal(result.kind, "aborted");

          if (name === "tsc") assert.equal(result.message, "check was cancelled");
        } finally {
          stop();
          await session.close();
        }
      }),
  );
}

test(
  "cancelling after a PNG answers stops the write, the following sheets and old file cleanup",
  { skip: pngUnavailable() ?? false },
  () =>
    inScratch(async (dir) => {
      writeFileSync(join(dir, "plan.ts"), plan);
      const out = join(dir, "out");
      mkdirSync(out);
      const old = ["plan.png", "plan.layout-A.svg", "plan.layout-old.pdf", "plan.pdf"];

      for (const file of old) writeFileSync(join(out, file), "keep");
      const session = createSession(dir);
      const cancel = new AbortController();

      // The renderer has accepted the answer. The continuation that writes it has yet to run.
      const stop = onChild("png-child.ts", (child) => {
        child.once("message", () => cancel.abort());
      });

      try {
        const result = await session.render("plan.ts", { pdf: true, signal: cancel.signal });
        assert.equal(result.kind, "aborted");
        assert.match(readFileSync(join(out, "plan.svg"), "utf8"), /^<svg /);
        assert.deepEqual(readdirSync(out).sort(), [...old, "plan.svg"].sort());

        for (const file of old) assert.equal(readFileSync(join(out, file), "utf8"), "keep");
      } finally {
        stop();
        await session.close();
      }
    }),
);

test("the drawing uses the session directory, and a failed build retains its own log", () =>
  inScratch(async (dir) => {
    const session = createSession(dir);

    try {
      const missing = await session.build("missing.ts");
      assert.equal(missing.kind, "file-not-found");
      assert.equal(missing.state.file, join(dir, "missing.ts"));
      assert.equal((await session.build("missing.dxf")).kind, "file-not-found");
      assert.equal((await session.render("missing.dwg")).kind, "file-not-found");

      writeFileSync(
        join(dir, "broken.ts"),
        'console.error(process.cwd()); throw new Error("broken");',
      );
      const broken = await session.render("broken.ts");
      assert.equal(broken.kind, "build-failed");
      assert.equal(broken.state.log, dir);
      assert.equal(broken.state.error?.message, "broken");
      assert.equal(broken.state.outputs.svg, null);
      writeFileSync(
        join(dir, "timeout.ts"),
        'throw Object.assign(new Error("user"), { name: "Timeout" });',
      );
      assert.equal((await session.build("timeout.ts")).kind, "build-failed");
      assert.equal((await session.build("broken.ts", { timeout: 0 })).kind, "invalid-input");
      assert.equal((await session.render("broken.ts", { width: -1 })).kind, "invalid-input");
      assert.equal((await session.render("broken.ts", { out: "" })).kind, "invalid-input");
      assert.equal((await session.render("broken.ts", { pngs: -1 })).kind, "invalid-input");
    } finally {
      await session.close();
    }
  }));

test("a drawing without layouts fails only the requested PDF", () =>
  inScratch(async (dir) => {
    writeFileSync(join(dir, "model.ts"), plan.replace(/^d\.layout.*$/m, ""));
    const session = createSession(dir);

    try {
      const model = await session.render("model.ts", { pngs: 0 });
      assert.equal(model.kind, "ok");
      assert.equal(model.state.outputs.pdfError, null);

      const plot = await session.render("model.ts", { pdf: true, pngs: 0 });
      assert.equal(plot.kind, "pdf-failed");
      assert.equal(plot.state.ok, true);
      assert.equal(plot.state.outputs.pdf, null);
      assert.equal(plot.state.outputs.pdfError, plot.message);
      assert.match(plot.message, /no layout/i);
    } finally {
      await session.close();
    }
  }));

const twoSheets = plan.replace(
  "export default",
  'd.layout("B", { paper: "ANSI B" }, () => d.text([1, 4], "Sheet B 漢", { height: 0.2 }));\nexport default',
);

test("a render plots both sheets and the set in one process and ends it even on a failed write", () =>
  inScratch(async (dir) => {
    writeFileSync(join(dir, "plan.ts"), twoSheets);
    const session = createSession(dir);
    const children: ChildProcess[] = [];
    const stop = onChild("pdf-child.ts", (child) => children.push(child));
    const options = { pdf: true, pngs: 0 };

    try {
      const result = await session.render("plan.ts", options);
      assert.equal(result.kind, "ok");
      assert.equal(children.length, 1);
      assert.ok(children[0]?.signalCode || children[0]?.exitCode === 0);
      const { pdf, layouts } = result.state.outputs;
      assert.ok(pdf);
      assert.deepEqual(
        layouts.map((sheet) => sheet.pdfMissing),
        ["", "漢"],
      );

      mkdirSync(join(dir, "blocked", "plan.layout-A.pdf"), { recursive: true });
      const failed = await session.render("plan.ts", { ...options, out: "blocked" });
      assert.equal(failed.kind, "output-failed");
      assert.equal(children.length, 2);
      assert.ok(children[1]?.signalCode || children[1]?.exitCode === 0);
      const pictures = layouts.map((sheet) => readFileSync(sheet.svg, "utf8"));
      assert.deepEqual(new Uint8Array(readFileSync(pdf)), (await plot(pictures)).pdf);

      for (const sheet of layouts) {
        assert.ok(sheet.pdf);
        const alone = await plot([readFileSync(sheet.svg, "utf8")]);
        assert.deepEqual(new Uint8Array(readFileSync(sheet.pdf)), alone.pdf);
      }
    } finally {
      stop();
      await session.close();
    }
  }));

test("losing the plotter after a sheet gives the next a fresh process", () =>
  inScratch(async (dir) => {
    writeFileSync(join(dir, "plan.ts"), twoSheets);
    const session = createSession(dir);
    const children: ChildProcess[] = [];

    const stop = onChild("pdf-child.ts", (child) => {
      children.push(child);

      if (children.length === 1) child.once("message", () => child.kill("SIGKILL"));
    });

    try {
      const result = await session.render("plan.ts", { pdf: true, pngs: 0 });
      assert.equal(result.kind, "ok");
      assert.ok(result.state.outputs.pdf);
      assert.equal(children.length, 2);
      assert.ok(children.every((child) => child.signalCode !== null || child.exitCode !== null));
    } finally {
      stop();
      await session.close();
    }
  }));

test("a parent container can limit the processors or memory left for an early plot", (t) => {
  const gib = 1024 ** 3;
  const parent = "/sys/fs/cgroup/jobs";

  const files = new Map([
    ["/proc/self/cgroup", "0::/jobs/render\n"],
    [`${parent}/cpu.max`, "90000 100000\n"],
    [`${parent}/memory.max`, String(3 * gib)],
    [`${parent}/memory.current`, String(gib)],
  ]);

  try {
    t.mock.method(os, "platform", () => "linux");
    t.mock.method(os, "availableParallelism", () => 4);
    t.mock.method(os, "freemem", () => 4 * gib);
    t.mock.method(process, "availableMemory", () => 4 * gib);
    t.mock.method(fs, "readFileSync", (file: string) => files.get(file) ?? "max");
    syncBuiltinESMExports();
    assert.equal(roomFor(2, 2 * gib), false);
    files.set(`${parent}/cpu.max`, "200000 100000\n");
    assert.equal(roomFor(2, 2 * gib), true);
    files.set(`${parent}/memory.current`, String(gib + 1));
    assert.equal(roomFor(2, 2 * gib), false);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test(
  "a failed PNG write stops any early plots before the session answers",
  { skip: pngUnavailable() ?? false },
  (t) =>
    inScratch(async (dir) => {
      writeFileSync(join(dir, "plan.ts"), twoSheets);
      const out = join(dir, "plots");
      mkdirSync(join(out, "plan.png"), { recursive: true });
      writeFileSync(join(out, "plan.pdf"), "keep");
      const session = createSession(dir);
      const children: ChildProcess[] = [];
      const stop = onChild("pdf-child.ts", (child) => children.push(child));

      try {
        allowParallel(t);
        const result = await session.render("plan.ts", { pdf: true, out: "plots" });
        assert.equal(result.kind, "output-failed");
        assert.deepEqual(readdirSync(out).sort(), ["plan.pdf", "plan.png", "plan.svg"]);
        assert.equal(readFileSync(join(out, "plan.pdf"), "utf8"), "keep");
        assert.equal(children.length, 1);
        assert.ok(children.every((child) => child.signalCode !== null || child.exitCode !== null));
      } finally {
        stop();
        await session.close();
      }
    }),
);

test("a render writes each sheet and the set, and keeps the report when an output fails", () =>
  inScratch(async (dir) => {
    writeFileSync(join(dir, "plan.ts"), plan);
    const session = createSession(dir);

    try {
      const result = await session.render("plan.ts", { pdf: true, pngs: 0, out: "plots" });
      assert.equal(result.kind, "ok");
      const { pdf, layouts, png } = result.state.outputs;
      assert.equal(png, null);
      assert.equal(pdf, join(dir, "plots", "plan.pdf"));
      assert.equal(layouts[0]?.pdf, join(dir, "plots", "plan.layout-A.pdf"));
      assert.equal(readFileSync(pdf).subarray(0, 4).toString(), "%PDF");

      const failed = await session.render("plan.ts", { out: "plan.ts", pngs: 0 });
      assert.equal(failed.kind, "output-failed");
      assert.equal(failed.state.error?.name, "Output");
      assert.equal(failed.state.drawing?.counts.layouts, 1);

      writeFileSync(
        join(dir, "bad.ts"),
        plan.replace(
          "export default d.build();",
          "export default { ...d.build(), entities: [null] };",
        ),
      );
      const omitted = await session.render("bad.ts", { pdf: true, pngs: 0 });
      assert.equal(omitted.kind, "pdf-failed");
      assert.ok(omitted.state.outputs.svg);
      assert.match(omitted.message, /left out/);
    } finally {
      await session.close();
    }
  }));

test("calls can overlap, abort independently and stop together on close", () =>
  inScratch(async (dir) => {
    writeFileSync(join(dir, "slow.ts"), "while (true) {}");
    writeFileSync(join(dir, "plan.ts"), plan);
    const session = createSession(dir);

    try {
      assert.equal(
        (await session.build("slow.ts", { signal: AbortSignal.abort() })).kind,
        "aborted",
      );
      const cancel = new AbortController();
      const running = session.render("slow.ts", { signal: cancel.signal });
      const built = session.build("plan.ts");
      cancel.abort();
      assert.equal((await running).kind, "aborted");
      assert.equal((await built).kind, "ok");
      assert.equal((await session.build("slow.ts", { timeout: 10 })).kind, "build-timeout");
      assert.equal(
        (await session.build("slow.ts", { signal: AbortSignal.timeout(10) })).kind,
        "aborted",
      );

      const pending = [session.build("slow.ts"), session.render("slow.ts"), session.check()];
      await session.close();

      for (const result of await Promise.all(pending)) assert.equal(result.kind, "aborted");
      assert.equal((await session.check()).kind, "closed");
    } finally {
      await session.close();
    }
  }));

test("check distinguishes compiler setup, timeout, a failed run and diagnostics", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tsdraft-node-"));
  const session = createSession(dir);
  const relative = createSession(".");

  try {
    assert.equal((await relative.check()).kind, "invalid-input");
    assert.deepEqual(await session.check({ signal: AbortSignal.abort() }), {
      kind: "aborted",
      message: "check was cancelled",
    });

    // Compiler discovery has already completed when the caller cancels.
    const late = new AbortController();
    const completed = session.check({ signal: late.signal });
    late.abort();
    assert.equal((await completed).kind, "typescript-unavailable");
    const compiler = join(dir, "node_modules", "typescript");
    mkdirSync(compiler, { recursive: true });
    writeFileSync(
      join(compiler, "package.json"),
      JSON.stringify({ name: "typescript", version: "1", bin: { tsc: "tsc.cjs" } }),
    );
    const tsc = join(compiler, "tsc.cjs");
    writeFileSync(tsc, "setInterval(() => {}, 1000);");
    assert.equal((await session.check({ timeout: 10 })).kind, "check-timeout");
    writeFileSync(tsc, "process.exit(1);");
    assert.equal((await session.check()).kind, "check-failed");
    writeFileSync(
      tsc,
      'console.log("plan.ts(2,4): error TS2322: wrong type"); process.exitCode = 1;',
    );
    const result = await session.check();
    assert.equal(result.kind, "ok");
    assert.equal(result.check.ok, false);
    assert.equal(result.check.diagnostics[0]?.code, "TS2322");
  } finally {
    await session.close();
    await relative.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a drawing kit can fail a picture or the whole build after lint", () =>
  inScratch(async (dir) => {
    const session = createSession(dir);
    const kit = join(dir, "kit.ts");
    const file = join(dir, "plan.ts");
    const source = plan.replace('"tsdraft"', '"./kit.ts"');

    try {
      writeFileSync(
        kit,
        'export * from "tsdraft"; export function toSVG() { throw new Error("no picture"); }',
      );
      writeFileSync(
        file,
        source.replace(
          "export default d.build();",
          "export default { ...d.build(), entities: [null] };",
        ),
      );
      const failed = await session.build("plan.ts");
      assert.equal(failed.kind, "undrawable");
      assert.equal(failed.state.diagnostics[0]?.severity, "error");

      if (pngUnavailable() !== null) return;
      writeFileSync(
        kit,
        `export * from "tsdraft";
import { toSVG as draw } from "tsdraft";
export const toSVG = (drawing, options) => options?.layout
  ? '<svg viewBox="0 0 1 20000000"></svg>' : draw(drawing, options);`,
      );
      writeFileSync(file, source);
      const rendered = await session.render("plan.ts", { width: 80 });
      assert.equal(rendered.kind, "png-failed");
      assert.ok(rendered.state.outputs.png);
      assert.equal(rendered.state.outputs.layouts[0]?.pngError, rendered.message);
    } finally {
      await session.close();
    }
  }));

test(
  "cancelling a running or waiting picture leaves the next request alone",
  { skip: pngUnavailable() ?? false },
  async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const drawing = new AbortController();
    const waiting = new AbortController();
    const first = toPNG(svg, 80, undefined, false, drawing.signal);
    const second = toPNG(svg, 80, undefined, false, waiting.signal);
    const next = toPNG(svg, 80);
    waiting.abort();
    drawing.abort();
    await Promise.all([assert.rejects(first), assert.rejects(second)]);
    assert.equal((await next).png.subarray(1, 4).toString(), "PNG");

    const stop = new AbortController();
    const current = plot([svg], undefined, stop.signal);
    const queued = plot([svg], undefined, stop.signal);
    const skipped = plot([svg], undefined, AbortSignal.abort());
    const firstDone = await Promise.race([skipped.catch(() => "skipped"), current]);
    assert.equal(firstDone, "skipped");
    stop.abort();
    await Promise.all([assert.rejects(current), assert.rejects(queued)]);
  },
);

test(
  "a command cancellation lets both active PNGs finish and drops the queued sheet",
  { skip: pngUnavailable() ?? false },
  async (t) => {
    allowParallel(t);
    const drawing = new AbortController();
    const command = new AbortController();
    const release = drawTogether(drawing.signal, command.signal);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const draw = () => toPNG(svg, 80, undefined, false, drawing.signal);

    try {
      // Both processes have work, and neither can answer in this turn.
      const first = draw();
      const second = draw();
      const queued = draw();
      const earliest = Promise.race([first, second, queued]);
      command.abort();
      await assert.rejects(earliest, (e) => e === command.signal.reason);
      await Promise.all([first, second]);
    } finally {
      drawing.abort();
      await release();
    }
  },
);
