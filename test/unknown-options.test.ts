import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILT_IN_STANDARD, DrawingError, createDrawing, lint } from "../src/index.ts";

function refuses(draw: () => void, name: string, key: string) {
  assert.throws(draw, (cause) => {
    assert.ok(cause instanceof DrawingError);
    assert.equal(cause.diagnostics.length, 1);
    const problem = cause.diagnostics[0]!;
    assert.equal(problem.rule, "unknown-option");
    assert.equal(problem.severity, "error");
    assert.ok(
      problem.message.includes(`${name}() has no option ${JSON.stringify(key)}`),
      problem.message,
    );
    assert.match(problem.message, /Run tsdraft docs/);

    return true;
  });
}

test("a leader with an extra pen in a variable refuses before taking its id or style", () => {
  const d = createDrawing({ units: "in", standard: BUILT_IN_STANDARD });
  const view = d.view("floor", { scale: "1in-10ft" });
  const note = { view, id: "tag", at: [12, 12], to: [0, 0] } as const;
  const options = { ...note, pen: "medium" };
  refuses(() => d.leader("ENTRY", options), "leader", "pen");
  // @ts-expect-error: a leader has no pen.
  assert.throws(() => d.leader("ENTRY", { ...note, pen: "medium" }), /tsdraft docs d.leader/);
  assert.equal(d.build().entities.length, 0);
  d.layer("C-ANNO-TEXT", () => d.leader("ENTRY", note));
  assert.equal(d.build().entities[0]?.id, "tag");
});

test("options forwarded to the builder keep the call, spelling hint and entity id", () => {
  const d = createDrawing({ recordCalls: true });
  const o = { height: 1, id: "name", rotaion: 15 };

  assert.throws(
    () => d.text([0, 0], "A", o),
    (cause) => {
      assert.ok(cause instanceof DrawingError);
      const problem = cause.diagnostics[0]!;
      assert.equal(problem.id, "name");
      assert.match(problem.call?.file ?? "", /unknown-options.test.ts/);
      assert.match(problem.message, /Did you mean "rotation"\?/);

      return true;
    },
  );
  const wrong = { id: "name", bulges: [0] };
  refuses(() => d.line([0, 0], [1, 0], wrong), "line", "bulges");
  const dim = { id: "name", style: "MISSING", textHere: [0, 1] };
  refuses(() => d.alignedDimension([0, 0], [1, 0], 1, dim), "alignedDimension", "textHere");
  d.text([0, 0], "A", { id: "name", height: 1, rotation: 15 });
  assert.deepEqual(lint(d.build()), []);
});

test("a refused viewport, layout, view or layer leaves its name and callback free", () => {
  const d = createDrawing();
  const layer = { color: 1, frozenLayers: [] } as const;
  const layout = { paper: "ARCH D", frozenLayers: [] } as const;
  const view = { ratio: 1, center: [0, 0], frozenLayer: ["A"] } as const;
  const unreachable = () => assert.fail("a malformed call must not draw");
  refuses(() => d.layer("A", layer, unreachable), "layer", "frozenLayers");
  refuses(() => d.layout("Sheet", layout, unreachable), "layout", "frozenLayers");
  d.layer("A", { color: 1 });
  d.layout("Sheet", { paper: "ARCH D" }, (s) => {
    refuses(() => s.viewport([1, 1], 8, 6, view), "viewport", "frozenLayer");
    s.viewport([1, 1], 8, 6, { ratio: 1, center: [0, 0], frozenLayers: ["A"] });
  });
  assert.equal(d.build().layouts?.[0]?.viewports.length, 1);
  const styled = createDrawing({ standard: BUILT_IN_STANDARD });
  const options = { scale: "1in-10ft", ratio: 48 } as const;
  refuses(() => styled.view("v", options), "view", "ratio");
  styled.view("v", { scale: "1in-10ft" });
});

test("construction and definition calls refuse stray keys before keeping a definition", () => {
  const start = { units: "in", color: 7 } as const;
  refuses(() => createDrawing(start), "createDrawing", "color");
  const d = createDrawing();
  const font = { name: "TEXT", font: "Arial", size: 4 };
  refuses(() => d.textStyle(font), "textStyle", "size");
  d.textStyle({ name: "TEXT", font: "Arial" });
  const pattern = { name: "DASH", pattern: [1, -1], scale: 2 } as const;
  refuses(() => d.linetype(pattern), "linetype", "scale");
  const leader = { name: "NOTES", textHeight: 1, arrowSize: 1, landing: 1, gap: 0.2, mask: true };
  refuses(() => d.leaderStyle(leader), "leaderStyle", "mask");

  const dim = {
    name: "D",
    textHeight: 1,
    arrowSize: 1,
    extensionOffset: 0.2,
    extensionBeyond: 0.4,
    textGap: 0.2,
    precision: 2,
    mask: true,
  };

  refuses(() => d.dimensionStyle(dim), "dimensionStyle", "mask");
  const table = { name: "S", textHeight: 1, horizontalMargin: 0.2, verticalMargin: 0.1, rows: [] };
  refuses(() => d.tableStyle(table), "tableStyle", "rows");
  const block = { base: [0, 0], layer: "0" } as const;
  refuses(() => d.block("TAG", block, () => {}), "block", "layer");
  const xref = { attach: true, frozen: true };
  refuses(() => d.xref("X", "x.dwg", xref), "xref", "frozen");
  d.block("TAG", {}, () => {
    const attr = { height: 1, rotation: 90, color: 3 };
    refuses(() => d.attribute("ID", [0, 0], attr), "attribute", "color");
    d.attribute("ID", [0, 0], { height: 1 });
  });
  d.insert("TAG", [0, 0], { attributes: { ID: "A" } });
  assert.deepEqual(lint(d.build()), []);
});

test("prototype names are keys too, and an unknown getter never has to run", () => {
  const d = createDrawing();

  const options = {
    id: "line",
    get constructor(): never {
      return assert.fail("read an unused value");
    },
  };

  refuses(() => d.line([0, 0], [1, 1], options), "line", "constructor");
  const extra = { id: "line", ["__proto__"]: undefined };
  refuses(() => d.line([0, 0], [1, 1], extra), "line", "__proto__");
});
