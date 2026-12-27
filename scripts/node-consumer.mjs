// Copied into each npm installation by package-smoke.ts. This process must exit on its own.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";

const events = ["exit", "SIGINT", "SIGTERM", "SIGHUP"];
const before = events.map((event) => process.listeners(event));
const added = [];

process.on("newListener", (event) => {
  if (events.includes(event)) added.push(event);
});

// Neither Node entry needs the whole library. Check the other modules each can leave out.
function watchImports(...unused) {
  const entry = import.meta.resolve("tsdraft");
  const modules = new Set([entry, ...unused.map((file) => new URL(file, entry).href)]);

  return registerHooks({
    load(url, context, next) {
      assert.ok(!modules.has(url), `the parent loaded ${url}`);

      return next(url, context);
    },
  });
}

// The worker builds the drawing. Looking up fonts here must not pull in the builder or plotter.
const watch = watchImports("drawing.js", "lint.js", "pdf.js", "svg.js");
const { createSession } = await import("tsdraft/node");
const session = createSession(import.meta.dirname);
const renderer = process.argv[2] === "true";

try {
  const built = await session.build("plan.ts");
  assert.equal(built.kind, "ok");
  assert.equal(built.state.schema, 3);
  assert.equal(built.state.drawing.counts.entities, 2);
  assert.equal(built.state.diagnostics[0].id, "walk");
  assert.equal(built.state.outputs.svg, null);
  assert.equal(existsSync(join(import.meta.dirname, "out")), false);

  const rendered = await session.render("plan.ts", { out: "pictures", width: 320 });
  assert.equal(rendered.kind, renderer ? "ok" : "png-unavailable");
  const { svg, png, pngError } = rendered.state.outputs;
  assert.equal(svg, join(import.meta.dirname, "pictures", "plan.svg"));
  assert.match(readFileSync(svg, "utf8"), /^<svg /);

  if (renderer) {
    const bytes = readFileSync(png);
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    assert.equal(bytes.readUInt32BE(16), 320);
  } else {
    assert.equal(png, null);
    assert.equal(rendered.message, pngError);
    assert.match(pngError, /is not installed/);

    const svgOnly = await session.render("plan.ts", { pngs: 0, out: "svg-only" });
    assert.equal(svgOnly.kind, "ok");
    assert.ok(existsSync(svgOnly.state.outputs.svg));
    assert.equal(svgOnly.state.outputs.png, null);
    assert.match(svgOnly.state.outputs.pngError, /fewer PNGs/);
  }

  const result = await session.check();
  assert.equal(result.kind, "ok", JSON.stringify(result));
  assert.equal(result.check.ok, true, JSON.stringify(result.check.diagnostics));
  assert.deepEqual(result.check.diagnostics, []);
} finally {
  await session.close().finally(() => watch.deregister());
}

// The PNG entry needs the SVG writer but neither the PDF nor the DXF writer.
const watchPng = watchImports("pdf.js", "dxf-r2018.js");

await import("tsdraft/png").finally(() => watchPng.deregister());

assert.deepEqual(added, []);

assert.deepEqual(
  events.map((event) => process.listeners(event)),
  before,
);
