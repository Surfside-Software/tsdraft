// The revision kit: clouds drawn on the sheet through a viewport's view, a twisted one among them,
// the firm's delta, the row in a grid or in the title block's attributes, the lint that every
// changed entity lies in a cloud, and the refusals.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkEdit,
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDrawing,
  EditError,
  editDXF,
  measureMtext,
  lintEdit,
  readDXF,
  readSchedule,
  rectangleRoute,
  sheetShows,
  spaceShows,
  toDXF,
  type CloudAround,
  type DrawingRead,
  type EditBuilder,
  type Point,
  type ReadEntity,
  type RevisionRowWhere,
} from "../src/index.ts";
import { arcPoint, sideArc } from "../src/polylines.ts";
import { timeLimit } from "./time-limit.ts";

interface FirmOptions {
  /** Leaves out the delta block. */
  readonly noDelta?: boolean;
  /** Leaves a drawn, empty row below the grid's filled one. */
  readonly blankRow?: boolean;
  /** The firm's revision layers. */
  readonly layers?: readonly string[];
}

/**
 * A firm's sheet file: a plan in model space, in inches, shown at 1/4" = 1' on `A-101` and
 * through a viewport twisted 30 degrees on `A-102`, a title block with revision attributes, a
 * revision grid on `A-101`'s paper, and the firm's delta block.
 */
function firm(options: FirmOptions = {}): Uint8Array {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "ROMANS", font: "romans.shx" });
  d.layer("A-WALL", { color: 1 }).layer("A-NOTE", { color: 2 }).layer("G-TTLB", { color: 7 });

  for (const name of options.layers ?? ["G-ANNO-REVS"]) d.layer(name, { color: 3 });

  if (!options.noDelta)
    d.block("REVDELTA", {}, () => {
      d.polyline(
        [
          [-0.15, -0.1],
          [0.15, -0.1],
          [0, 0.16],
        ],
        true,
      );
      d.attribute("REV", [0, -0.05], { value: "", height: 0.1, align: "center" });
    });
  d.block("TB", {}, () => {
    d.layer("G-TTLB", {}, () =>
      d.polyline(
        [
          [0.5, 0.5],
          [33.5, 0.5],
          [33.5, 21.5],
          [0.5, 21.5],
        ],
        true,
      ),
    );

    for (const n of [1, 2, 3]) {
      const y = 1 - n * 0.2;
      d.attribute(`REV${n}`, [30, y], { value: "", height: 0.08 });
      d.attribute(`DATE${n}`, [30.3, y], { value: "", height: 0.08 });
      d.attribute(`DESC${n}`, [31, y], { value: "", height: 0.08 });
      d.attribute(`BY${n}`, [33, y], { value: "", height: 0.08 });
    }
  });
  // The plan: a wall at the origin, a note well to its right, and a wall shown only on A-102.
  d.layer("A-WALL", {}, () => {
    d.line([0, 0], [240, 0], { id: "wall" });
    d.line([0, 0], [0, 120], { id: "wall-2" });
  });
  d.layer("A-NOTE", {}, () =>
    d.text([600, 300], "NOTE", { height: 4, style: "ROMANS", id: "note" }),
  );
  d.layout("A-101", { paper: "ARCH D" }, (s) => {
    s.viewport([2, 2], 20, 15, { center: [400, 300], ratio: 48 });
    d.insert("TB", [0, 0], {
      attributes: { REV1: "1", DATE1: "2026-10-01", DESC1: "PERMIT", BY1: "SF" },
    });
    grid(d, options.blankRow === true);
  });
  d.layout("A-102", { paper: "ARCH D" }, (s) => {
    s.viewport([2, 2], 20, 15, { center: [120, 60], ratio: 24, twist: 30 });
  });

  return new TextEncoder().encode(toDXF(d.build()));
}

/** A revision grid of closed cells at the paper's lower right: a heading row and one filled row. */
function grid(s: ReturnType<typeof createDrawing>, blank: boolean): void {
  const xs = [25, 25.5, 26.5, 28.5, 29];
  const ys = blank ? [3, 2.75, 2.5, 2.25] : [3, 2.75, 2.5];
  s.layer("G-TTLB", {}, () => {
    for (const y of ys) s.line([xs[0]!, y], [xs[xs.length - 1]!, y]);

    for (const x of xs) s.line([x, ys[0]!], [x, ys[ys.length - 1]!]);

    const cell = (row: number, column: number, text: string) =>
      s.text([xs[column]! + 0.05, ys[row]! - 0.18], text, { height: 0.08, style: "ROMANS" });

    ["NO.", "DATE", "DESCRIPTION", "BY"].forEach((t, i) => cell(0, i, t));
    ["1", "10/01/26", "PERMIT", "SF"].forEach((t, i) => cell(1, i, t));
  });
}

const GRID_WINDOW: readonly [Point, Point] = [
  [24.9, 2.1],
  [29.1, 3.1],
];

const geometry = (bytes: Uint8Array): Promise<DrawingRead> => readDXF(bytes, { geometry: true });

const handleOf = (read: DrawingRead, kind: string, test: (e: ReadEntity) => boolean): string => {
  const e = (read.model.entities ?? []).find((x) => x.kind === kind && test(x));
  assert.ok(e?.handle, `no ${kind}`);

  return e.handle;
};

const wallOf = (read: DrawingRead): string =>
  handleOf(read, "line", (e) => e.kind === "line" && e.to[0] === 240);

const noteOf = (read: DrawingRead): string =>
  handleOf(read, "text", (e) => e.kind === "text" && e.value === "NOTE");

/** The edit, its lint, and the copy it writes held to the checks of every job. */
async function edited(bytes: Uint8Array, draw: (e: EditBuilder, read: DrawingRead) => void) {
  const read = await geometry(bytes);

  const edit = editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "rev-2" }, (e) =>
    draw(e, read),
  ).build(read);

  const diagnostics = lintEdit(edit, read);
  const errors = diagnostics.filter((x) => x.severity === "error");
  assert.deepEqual(errors, []);
  const out = editDXF(bytes, edit, read);

  const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, out)).filter(
    (c) => !c.passed,
  );

  assert.deepEqual(failed, []);

  return { read, edit, diagnostics, back: await geometry(out) };
}

const refusal = async (bytes: Uint8Array, draw: (e: EditBuilder, read: DrawingRead) => void) => {
  const read = await geometry(bytes);

  return () =>
    editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "rev-2" }, (e) =>
      draw(e, read),
    ).build(read);
};

const REV = { number: "2", date: "12/01/26", description: "MEP COORDINATION", by: "AI" } as const;

const cloudsOn = (read: DrawingRead, layout: string) =>
  (read.layouts.find((l) => l.name === layout)?.entities ?? []).filter(
    (e) => e.kind === "polyline" && e.closed && (e.bulges ?? []).length > 0,
  );

function inside([x, y]: Point, polygon: readonly Point[]): boolean {
  let hit = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;

    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }

  return hit;
}

test("a cloud around what a viewport shows is drawn on the sheet's paper, as REVCLOUD draws one, on the firm's layer", async () => {
  const { back, edit, diagnostics } = await edited(firm(), (e, read) => {
    const rev = e.revision(REV);
    rev.cloud([noteOf(read)]);
    e.move([noteOf(read)], { by: [0, -12] });
  });

  assert.deepEqual(edit.revision, { number: "2" });
  assert.deepEqual(edit.additions?.model, []);
  const [cloud] = cloudsOn(back, "A-101");
  assert.ok(cloud?.kind === "polyline");
  assert.equal(cloud.layer, "G-ANNO-REVS");
  assert.ok((cloud.bulges ?? []).every((b) => Math.abs(Math.abs(b) - 0.520567) < 1e-5));
  assert.equal(cloud.width ?? 0, 0);
  // The note at (600, 300) shows on the paper at (12 + 200 / 48, 9.5), and the edit moves it down
  // 12 in, a quarter inch on the paper: the cloud is drawn once the move is known, around it there.
  assert.ok(inside([12 + 200 / 48 + 0.1, 9.25 + 0.04], cloud.points));
  assert.ok(!inside([12, 9.5], cloud.points));
  assert.deepEqual(diagnostics, []);
});

test("a cloud through a twisted viewport holds the entity as the sheet shows it", async () => {
  const { back, read } = await edited(firm(), (e, r) => {
    e.revision(REV).cloud([handleOf(r, "line", (x) => x.kind === "line" && x.to[1] === 120)], {
      layout: "A-102",
    });
  });

  const [cloud] = cloudsOn(back, "A-102");
  assert.ok(cloud?.kind === "polyline");
  const v = read.layouts.find((l) => l.name === "A-102")!.viewports[0]!;
  const turn = (v.twist * Math.PI) / 180;

  const toPaper = ([x, y]: Point): Point => {
    const [dx, dy] = [x - v.viewCenter[0], y - v.viewCenter[1]];

    return [
      v.center[0] + v.ratio * (dx * Math.cos(turn) - dy * Math.sin(turn)),
      v.center[1] + v.ratio * (dx * Math.sin(turn) + dy * Math.cos(turn)),
    ];
  };

  for (const p of [
    [0, 0],
    [0, 60],
    [0, 120],
  ] satisfies Point[]) {
    const q = toPaper(p);
    const shown = q[0] >= 2 && q[0] <= 22 && q[1] >= 2 && q[1] <= 17;

    if (shown) assert.ok(inside(q, cloud.points), `(${q.join(", ")})`);
  }
});

for (const model of [true, false]) {
  test(`the default revision cloud grows past text its arcs would cross ${model ? "in model space" : "on a sheet"}`, async () => {
    const d = createDrawing({ units: "in" });
    d.layer("A-REV", {});
    d.text([10, 16.7], "MODEL NOTE", { height: 0.3 });
    d.layout("A", { paper: "ARCH D" }, (s) => {
      s.viewport([0, 0], 16, 16, { center: [16, 16], ratio: 2 });
      d.text([6, 8.35], "PAPER NOTE", { height: 0.15 });
    });
    const bytes = bytesOf(d);

    const scale = model ? 2 : 1;

    const around = {
      window: [
        [4 * scale, 4 * scale],
        [8 * scale, 8 * scale],
      ],
    } satisfies CloudAround;

    const placement = { ...(model ? { model } : { layout: "A" }), arc: 1, offset: 0.25 };

    const plain = await edited(bytes, (e) =>
      e.revision(REV).cloud(around, { ...placement, route: rectangleRoute }),
    );

    const routed = await edited(bytes, (e) => e.revision(REV).cloud(around, placement));

    const cloudOf = (read: DrawingRead) =>
      (model ? read.model.entities : read.layouts[0]!.entities)?.find((e) => e.kind === "polyline");

    const original = cloudOf(plain.back);
    const grown = cloudOf(routed.back);
    assert.deepEqual(routed.diagnostics, []);
    assert.ok(original?.kind === "polyline" && grown?.kind === "polyline");

    const notes = (model ? spaceShows(plain.read) : sheetShows(plain.read, "A"))!.entities.filter(
      (e) => e.text !== undefined,
    );

    const projected = notes.find((e) => e.text === "MODEL NOTE")!;
    const [x0, y0, x1, y1] = projected.box;
    assert.equal(projected.viewport, model ? undefined : 0);
    assert.ok(Math.max(...original.points.map((p) => p[1])) < y0);
    assert.ok(
      original.points.some((p, i) => {
        const curve = sideArc(
          p,
          original.points[(i + 1) % original.points.length]!,
          original.bulges![i]!,
        );

        if (curve === undefined) return false;
        const [x, y] = arcPoint(curve, 0.5);

        return x >= x0 && x <= x1 && y >= y0 && y <= y1;
      }),
    );
    assert.equal(notes.length, model ? 1 : 2);

    for (const {
      box: [left, bottom, right, top],
    } of notes)
      assert.ok(inside([left, bottom], grown.points) && inside([right, top], grown.points));
  });
}

for (const paragraph of [true, false]) {
  test(`a cloud crossing ${paragraph ? "a long paragraph" : "a dense schedule"} keeps its original rectangle and warns`, async () => {
    const d = createDrawing({ units: "in" });
    d.layer("A-REV", {});
    d.layout("A", { paper: "ARCH D" }, () => {
      d.line([0.5, 0.5], [33.5, 23]);

      if (paragraph)
        d.paragraph(Array.from({ length: 30 }, () => "GENERAL NOTE").join("\\P"), {
          at: [3, 21],
          width: 3,
          height: 0.18,
        });
      else
        for (let i = 0; i < 30; i++) d.text([3, 21 - i * 0.25], "SCHEDULE ROW", { height: 0.08 });
    });

    const window: CloudAround = {
      window: paragraph
        ? [
            [3, 19.5],
            [4, 19.85],
          ]
        : [
            [3, 18.69],
            [4.5, 18.86],
          ],
    };

    const bytes = bytesOf(d);

    const options = { layout: "A", arc: paragraph ? 0.375 : 0.55 };

    const plain = await edited(bytes, (e) =>
      e.revision(REV).cloud(window, { ...options, route: rectangleRoute }),
    );

    const routed = await edited(bytes, (e) => e.revision(REV).cloud(window, options));
    assert.deepEqual(cloudsOn(routed.back, "A"), cloudsOn(plain.back, "A"));
    assert.deepEqual(routed.diagnostics, [
      {
        rule: "edit-revision-cloud",
        severity: "warning",
        message:
          'Revision cloud rev-2-cloud-1 crosses text on sheet "A": move or resize the window, or accept the crossing',
      },
    ]);
  });
}

test("a revision cloud can nudge a side when another side is already at the sheet bounds", async () => {
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});
  d.layout("A", { paper: "ARCH D" }, () => {
    d.line([0, 0], [12, 9]);
    d.text([5, 3.8], "NOTE", { height: 0.1 });
  });

  const window: CloudAround = {
    window: [
      [4, 4],
      [8, 8.95],
    ],
  };

  const { back, diagnostics } = await edited(bytesOf(d), (e) =>
    e.revision(REV).cloud(window, { layout: "A" }),
  );

  const [cloud] = cloudsOn(back, "A");
  assert.ok(cloud?.kind === "polyline");
  assert.equal(Math.max(...cloud.points.map((p) => p[1])), 8.8875);
  assert.ok(Math.min(...cloud.points.map((p) => p[1])) < 3.8);
  assert.deepEqual(diagnostics, []);
});

for (const model of [true, false]) {
  test(`a revision cloud ignores blank text ${model ? "in model space" : "on paper"}`, async () => {
    const d = createDrawing({ units: "in" });
    d.layer("A-REV", {});
    d.block("TB", {}, () => {
      d.attribute("EMPTY", [0, 0], { value: "", height: 0.2 });
    });

    if (model) {
      d.insert("TB", [3.7, 6]);
      d.text([3.7, 7], " ", { height: 0.2 });
    } else {
      d.layout("A", { paper: "ARCH D" }, () => {
        d.line([0, 0], [12, 12]);
        d.insert("TB", [3.7, 6]);
      });
    }

    const window: CloudAround = {
      window: [
        [4, 4],
        [8, 8],
      ],
    };

    const placement = { ...(model ? { model } : { layout: "A" }), arc: 1, offset: 0.25 };
    const bytes = bytesOf(d);

    const plain = await edited(bytes, (e) =>
      e.revision(REV).cloud(window, { ...placement, route: rectangleRoute }),
    );

    const routed = await edited(bytes, (e) => e.revision(REV).cloud(window, placement));

    assert.deepEqual(routed.edit.additions, plain.edit.additions);
    assert.deepEqual(routed.diagnostics, []);
  });
}

test("lint ignores the revision's own delta on its cloud", async () => {
  const { diagnostics } = await edited(firm(), (e) => {
    const rev = e.revision(REV);
    rev.cloud(
      {
        window: [
          [4, 4],
          [8, 8],
        ],
      },
      { layout: "A-101" },
    );
    rev.delta([6, 8.125], { layout: "A-101" });
  });

  assert.deepEqual(diagnostics, []);
});

test("a final cloud outline around the whole sheet is refused", async () => {
  const build = await refusal(firm(), (e) =>
    e.revision(REV).cloud(
      {
        window: [
          [4, 4],
          [5, 5],
        ],
      },
      {
        layout: "A-101",
        route: () => [
          [-1, -1],
          [35, -1],
          [35, 25],
          [-1, 25],
        ],
      },
    ),
  );

  assert.throws(build, /cloud would go around the whole of the sheet "A-101"/);
});

test("a model entity two sheets show takes the sheet to cloud it on, and a cloud in model space scales by the sheet's view", async () => {
  const both = await refusal(firm(), (e, r) => e.revision(REV).cloud([wallOf(r)]));
  assert.throws(both, /the sheets "A-101", "A-102" each show [0-9A-F]+: give the layout/);

  const { edit } = await edited(firm(), (e, r) => {
    e.revision(REV).cloud([wallOf(r)], { model: true });
  });

  const [cloud] = edit.additions!.model;
  assert.ok(cloud?.kind === "polyline");
  // 1/8 in plotted at 1/4" = 1' is 6 in in model space, past the wall's end at 240.
  assert.ok(Math.max(...cloud.points.map((p) => p[0])) >= 245.9);
});

test("the firm's delta goes at a cloud's corner with the revision's number, and refuses a file with no delta block", async () => {
  const { back } = await edited(firm(), (e, r) => {
    const rev = e.revision(REV);
    rev.delta({ cloud: rev.cloud([noteOf(r)]) });
  });

  const delta = (back.layouts.find((l) => l.name === "A-101")?.entities ?? []).find(
    (x) => x.kind === "insert" && x.block === "REVDELTA",
  );

  assert.ok(delta?.kind === "insert");
  assert.equal(delta.layer, "G-ANNO-REVS");
  assert.deepEqual(
    delta.attributes?.map((a) => [a.tag, a.value]),
    [["REV", "2"]],
  );

  const none = await refusal(firm({ noDelta: true }), (e) =>
    e.revision(REV).delta([30, 3], { layout: "A-101" }),
  );

  assert.throws(none, /delta: the file has no delta block.*draws no stand-in/);
});

test("a revision row is the title block's next empty attribute row", async () => {
  const { back, diagnostics } = await edited(firm(), (e, r) => {
    const rev = e.revision(REV);
    rev.row({ layout: "A-101" });
    rev.cloud([noteOf(r)]);
  });

  const tb = (back.layouts.find((l) => l.name === "A-101")?.entities ?? []).find(
    (x) => x.kind === "insert" && x.block === "TB",
  );

  assert.ok(tb?.kind === "insert");
  const value = (tag: string) => tb.attributes?.find((a) => a.tag === tag)?.value;
  assert.deepEqual(["REV1", "REV2", "DATE2", "DESC2", "BY2", "REV3"].map(value), [
    "1",
    "2",
    "12/01/26",
    "MEP COORDINATION",
    "AI",
    "",
  ]);
  // The row's change is the revision's own, which no cloud need enclose.
  assert.deepEqual(diagnostics, []);
});

test("a revision row in a grid is added below the last filled row, or written into a drawn empty row", async () => {
  const texts = (read: DrawingRead) =>
    (read.layouts.find((l) => l.name === "A-101")?.entities ?? [])
      .flatMap((x) => (x.kind === "text" ? [[x.value, Number(x.at[1].toFixed(2))] as const] : []))
      .filter(([, y]) => y < 2.6)
      .sort(([, a], [, b]) => b - a || 0);

  const added = await edited(firm(), (e) =>
    e.revision(REV).row({ grid: { window: GRID_WINDOW, layout: "A-101" } }),
  );

  assert.deepEqual(
    texts(added.back)
      .map(([t]) => t)
      .sort(),
    ["1", "10/01/26", "12/01/26", "2", "AI", "MEP COORDINATION", "PERMIT", "SF"],
  );
  assert.deepEqual(added.edit.revision?.statements?.length ? "own" : "none", "own");
  assert.deepEqual(added.diagnostics, []);

  const filled = await edited(firm({ blankRow: true }), (e) =>
    e.revision(REV).row({ grid: { window: GRID_WINDOW, layout: "A-101" } }),
  );

  const row = texts(filled.back).filter(([, y]) => y < 2.4);
  assert.deepEqual(row.map(([t]) => t).sort(), ["12/01/26", "2", "AI", "MEP COORDINATION"]);
  assert.ok(row.every(([, y]) => y === 2.32));
  assert.deepEqual(filled.diagnostics, []);
  assert.deepEqual(filled.edit.revision?.rowAdditions, [
    "@layout/A-101/0",
    "@layout/A-101/1",
    "@layout/A-101/2",
    "@layout/A-101/3",
  ]);
  assert.deepEqual(lintEdit(JSON.parse(JSON.stringify(filled.edit)), filled.read), []);

  const problems = checkEdit({
    ...filled.edit,
    revision: { number: "2", rowAdditions: ["wall"] },
  });

  assert.ok(problems.some((p) => /rowAdditions holds an invalid place/.test(p)));
});

test("layout additions and revision grids use the file's spelling of a folded layout name", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "ROMANS", font: "romans.shx" });
  d.layout("Ÿ", { paper: "ARCH D" }, () => grid(d, true));
  const where = { layout: "ÿ", window: GRID_WINDOW };

  const { edit, back } = await edited(bytesOf(d), (e) => {
    e.layout("ÿ", (s) => s.line([1, 1], [2, 2]));
    e.revision(REV).row({ grid: where });
  });

  assert.deepEqual(Object.keys(edit.additions?.layouts ?? {}), ["Ÿ"]);
  assert.deepEqual(
    readSchedule(back, where)
      .cells.slice(-4)
      .map((c) => c.text),
    [REV.number, REV.date, REV.description, REV.by],
  );
});

test("the revision row skips only its own additions, leaving the marks on either side to check", async () => {
  const { edit, read, diagnostics } = await edited(firm({ blankRow: true }), (e) => {
    const rev = e.revision(REV);
    e.layout("A-101", (d) => d.layer("A-NOTE", {}, () => d.circle([24, 12], 0.25)));
    rev.row({ grid: { window: GRID_WINDOW, layout: "a-101" } });
    e.layout("A-101", (d) =>
      d.layer("A-NOTE", {}, () => d.circle([26, 12], 0.25, { id: "rev-2-row-1" })),
    );
  });

  assert.equal(diagnostics.length, 2);
  assert.match(diagnostics[0]!.message, /@layout\/A-101\/0/);
  assert.match(diagnostics[1]!.message, /rev-2-row-1/);
  assert.deepEqual(lintEdit(JSON.parse(JSON.stringify(edit)), read), diagnostics);
});

test("additions need their own clouds on each sheet, except the revision's marks and row", async () => {
  const make = (covered: boolean) =>
    edited(firm({ blankRow: true }), (e) => {
      const rev = e.revision(REV);
      rev.row({ grid: { window: GRID_WINDOW, layout: "A-101" } });
      rev.delta([30, 5], { layout: "A-101" });
      e.model((d) => d.layer("A-WALL", {}, () => d.line([120, 60], [128, 60], { id: "wall" })));
      e.layout("A-101", (d) => d.layer("A-NOTE", {}, () => d.circle([24, 12], 0.25)));
      // Only one of the two sheets that shows the wall has this paper cloud.
      rev.cloud(
        {
          window: [
            [5, 4],
            [7, 5],
          ],
        },
        { layout: "A-101" },
      );

      if (covered) {
        rev.cloud(
          {
            window: [
              [11, 9],
              [13, 10],
            ],
          },
          { layout: "A-102" },
        );
        rev.cloud(
          {
            window: [
              [23, 11],
              [25, 13],
            ],
          },
          { layout: "A-101" },
        );
      }
    });

  const bare = await make(false);
  const warnings = bare.diagnostics.filter((d) => d.rule === "edit-revision-cloud");
  assert.equal(warnings.length, 2, JSON.stringify(warnings));
  const wall = warnings.find((d) => d.message.includes('"wall"'))!;
  assert.match(wall.message, /A-102/);
  assert.doesNotMatch(wall.message, /A-101/);
  assert.ok(wall.handle && bare.back.model.entities!.some((e) => e.handle === wall.handle));
  assert.ok(
    warnings.some((d) => d.message.includes("@layout/A-101/") && d.message.includes('"A-101"')),
  );
  assert.ok(warnings.every((d) => d.statement === undefined && d.severity === "warning"));
  assert.deepEqual((await make(true)).diagnostics, []);
});

test("an addition in model space off the sheets needs a model cloud, also when it reuses a handle", async () => {
  const first = await edited(firm(), (e) => {
    e.revision(REV);
    e.model((d) => d.layer("A-WALL", {}, () => d.line([5000, 40], [5010, 40], { id: "remote" })));
  });

  const [missing] = first.diagnostics;
  assert.equal(missing?.rule, "edit-revision-cloud");
  assert.match(missing!.message, /"remote" on model space/);
  const copy = editDXF(firm(), first.edit, first.read);

  const again = await edited(copy, (e) => {
    e.revision(REV);
    e.model((d) => d.layer("A-WALL", {}, () => d.line([5000, 40], [5020, 40], { id: "remote" })));
  });

  assert.equal(again.diagnostics.length, 1);
  assert.equal(again.diagnostics[0]?.handle, missing?.handle);
});

test("lint warns of a change no cloud encloses, and is quiet once a cloud does", async () => {
  const bare = await edited(firm(), (e, r) => {
    e.revision(REV);
    e.erase(noteOf(r));
  });

  assert.equal(bare.diagnostics.length, 1);
  assert.match(
    bare.diagnostics[0]!.message,
    /erases [0-9A-F]+, which no cloud of revision 2 encloses on "A-101"/,
  );
  assert.equal(bare.diagnostics[0]!.severity, "warning");

  const clouded = await edited(firm(), (e, r) => {
    e.revision(REV).cloud([noteOf(r)]);
    e.erase(noteOf(r));
  });

  assert.deepEqual(clouded.diagnostics, []);

  // A change with no revision declared is no revision's: no warning.
  const plain = await edited(firm(), (e, r) => e.erase(noteOf(r)));
  assert.deepEqual(plain.diagnostics, []);
});

test("degenerate clouds are refused or kept on the sheet", async () => {
  const bytes = firm();

  const cases: [string, (e: EditBuilder, r: DrawingRead) => void, RegExp][] = [
    ["empty", (e) => e.revision(REV).cloud([]), /around names no handle/],
    ["no revision", (e, r) => e.cloud([noteOf(r)]), /declare the revision first/],
    [
      "two layouts",
      (e, r) => {
        const tb = r.layouts
          .find((l) => l.name === "A-101")!
          .entities!.find((x) => x.kind === "insert")!;

        const vp = r.layouts.find((l) => l.name === "A-102")!.viewports[0]!;
        e.revision(REV).cloud([tb.handle!, vp.handle!]);
      },
      /on different layouts, "A-101" and "A-102": draw a cloud on each sheet/,
    ],
    [
      "huge window",
      (e) =>
        e.revision(REV).cloud(
          {
            window: [
              [-1e9, -1e9],
              [1e9, 1e9],
            ],
          },
          { layout: "A-101" },
        ),
      /around the whole of the sheet "A-101"/,
    ],
    [
      "flat window",
      (e) =>
        e.revision(REV).cloud(
          {
            window: [
              [1, 1],
              [5, 1],
            ],
          },
          { layout: "A-101" },
        ),
      /encloses no area/,
    ],
    [
      "window, no space",
      (e) =>
        e.revision(REV).cloud({
          window: [
            [1, 1],
            [5, 2],
          ],
        }),
      /give layout, or model: true/,
    ],
    [
      "not shown",
      (e, r) => e.revision(REV).cloud([noteOf(r)], { layout: "A-102" }),
      /does not show/,
    ],
    [
      "huge model window",
      (e) =>
        e.revision(REV).cloud(
          {
            window: [
              [-1e9, -1e9],
              [1e9, 1e9],
            ],
          },
          { model: true },
        ),
      /arcs, and has at most/,
    ],
    [
      "bad arc",
      (e, r) => e.revision(REV).cloud([noteOf(r)], { arc: -1 }),
      /arc is a length above 0/,
    ],
    [
      "two revisions",
      (e) => (e.revision(REV), e.revision({ number: "3" })),
      /an edit makes one revision/,
    ],
  ];

  for (const [name, draw, message] of cases)
    assert.throws(await refusal(bytes, draw), message, name);

  // A window past the sheet's edge is kept inside what its paper draws.
  const { back } = await edited(bytes, (e) =>
    e.revision(REV).cloud(
      {
        window: [
          [30, 18],
          [40, 30],
        ],
      },
      { layout: "A-101" },
    ),
  );

  const [cloud] = cloudsOn(back, "A-101");
  assert.ok(cloud?.kind === "polyline");
  assert.ok(Math.max(...cloud.points.map((p) => p[0])) < 34);
  assert.ok(Math.max(...cloud.points.map((p) => p[1])) < 22);
});

test("the revision layer is found from the file, and refused when it is not clear", async () => {
  const one = await edited(firm({ layers: ["REV"] }), (e, r) => e.revision(REV).cloud([noteOf(r)]));
  assert.equal(cloudsOn(one.back, "A-101")[0]?.layer, "REV");

  const each = await edited(firm({ layers: ["REV-1", "REV-2"] }), (e, r) =>
    e.revision(REV).cloud([noteOf(r)]),
  );

  assert.equal(cloudsOn(each.back, "A-101")[0]?.layer, "REV-2");

  const unclear = await refusal(firm({ layers: ["REV-1"] }), (e, r) =>
    e.revision(REV).cloud([noteOf(r)]),
  );

  assert.throws(unclear, /kept one for each revision: give the layer/);

  const none = await refusal(firm({ layers: [] }), (e, r) => e.revision(REV).cloud([noteOf(r)]));
  assert.throws(none, /the file has no revision layer/);

  const given = await edited(firm({ layers: [] }), (e, r) =>
    e.revision({ ...REV, layer: "A-ANNO-REVS" }).cloud([noteOf(r)]),
  );

  assert.equal(cloudsOn(given.back, "A-101")[0]?.layer, "A-ANNO-REVS");
});

test("a cloud goes around a text as the edit leaves it, and lint judges a move where it goes", async () => {
  const longer = await edited(firm(), (e, r) => {
    e.change(noteOf(r), { text: "NOTE, MUCH LONGER NOW THAN IT WAS" });
    e.revision(REV).cloud([noteOf(r)]);
  });

  const [cloud] = cloudsOn(longer.back, "A-101");
  assert.ok(cloud?.kind === "polyline");
  // The new text runs about 33 characters of 4 in, some 2.5 in on the paper past its start.
  assert.ok(Math.max(...cloud.points.map((p) => p[0])) > 12 + 200 / 48 + 2);
  assert.deepEqual(longer.diagnostics, []);

  const left = await edited(firm(), (e, r) => {
    e.revision(REV).cloud(
      {
        window: [
          [15.8, 9.2],
          [17, 9.9],
        ],
      },
      { layout: "A-101" },
    );
    e.move([noteOf(r)], { by: [-120, -120] });
  });

  assert.deepEqual(
    left.diagnostics.map((x) => x.rule),
    ["edit-revision-cloud"],
  );
});

type Draft = ReturnType<typeof createDrawing>;

const bytesOf = (d: Draft): Uint8Array => new TextEncoder().encode(toDXF(d.build()));

/** Refused with an `EditError` whose message matches. */
const refused = (message: RegExp) => (error: Error) =>
  error instanceof EditError && message.test(error.message);

/** The layer of each cloud an edit adds, by the layout it is on. */
const cloudLayers = (edit: {
  additions?: { layouts: Record<string, readonly ReadEntity[] | readonly { layer?: string }[]> };
}) =>
  Object.fromEntries(
    Object.entries(edit.additions?.layouts ?? {}).map(([l, list]) => [l, list.map((e) => e.layer)]),
  );

/**
 * A sheet `A` with a 10 in viewport at (2, 3) showing model space at full size about the origin,
 * a line from (0, 0) to (2, 0), and `A-REV`, the one layer named for revisions.
 */
function plain(name = "A", more?: (d: Draft) => void): Draft {
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", { color: 1 });
  d.line([0, 0], [2, 0]);
  d.layout(name, { paper: "ARCH D" }, (s) => {
    s.viewport([2, 3], 10, 10, { center: [0, 0], ratio: 1 });
    d.line([0, 0], [33, 21]);
  });
  more?.(d);

  return d;
}

const lineOf = (read: DrawingRead): string =>
  handleOf(read, "line", (e) => e.kind === "line" && e.to[0] === 2);

const xs = (points: readonly Point[]): [number, number] => [
  Math.min(...points.map((p) => p[0])),
  Math.max(...points.map((p) => p[0])),
];

test("a cloud-shaped shrub does not make its layer the revision layer, and a part read or a disagreement is refused", async () => {
  const shrubs = (d: Draft) => {
    d.layer("L-PLNT-SHRB", { color: 3 });
    d.layer("L-PLNT-SHRB", {}, () =>
      d.cloud(
        [
          [0, 0],
          [60, 0],
          [60, 60],
          [0, 60],
        ],
        { arc: 15 },
      ),
    );
  };

  const shrub = await edited(bytesOf(plain("A", shrubs)), (e, r) =>
    e.revision(REV).cloud([lineOf(r)], { layout: "A" }),
  );

  assert.deepEqual(cloudLayers(shrub.edit), { A: ["A-REV"] });

  // The firm's deltas on a layer apart from an empty one named for revisions: the deltas' layer.
  const apart = plain("A", (d) => {
    d.layer("G-ANNO-MARK", { color: 2 });
    d.block("REVDELTA", {}, () => d.attribute("REV", [0, 0], { value: "", height: 0.1 }));
    d.layout("B", { paper: "ARCH D" }, () =>
      d.layer("G-ANNO-MARK", {}, () => d.insert("REVDELTA", [30, 3], { attributes: { REV: "1" } })),
    );
  });

  const marked = await edited(bytesOf(apart), (e, r) =>
    e.revision(REV).cloud([lineOf(r)], { layout: "A" }),
  );

  assert.deepEqual(cloudLayers(marked.edit), { A: ["G-ANNO-MARK"] });

  // A cloud on an unread sheet could name another layer, so a part read takes the layer.
  const bytes = bytesOf(
    plain("A", (d) => {
      d.layer("QA-REDLINE", { color: 2 });
      d.layout("B", { paper: "ARCH D" }, () =>
        d.layer("QA-REDLINE", {}, () =>
          d.cloud(
            [
              [1, 1],
              [2, 1],
              [2, 2],
              [1, 2],
            ],
            { arc: 0.375 },
          ),
        ),
      );
    }),
  );

  const part = await readDXF(bytes, { geometry: true, only: { layouts: ["A"] } });

  const window = {
    window: [
      [6, 6],
      [7, 7],
    ],
  } satisfies CloudAround;

  const inPart = (layer?: string) =>
    editDrawing({ file: "f.dxf", sha256: part.sha256, name: "r", only: part.only! }, (e) =>
      e
        .revision({ number: "2", ...(layer !== undefined && { layer }) })
        .cloud(window, { layout: "A" }),
    ).build(part);

  assert.throws(() => inPart(), refused(/read in part.*give the layer to e.revision/));
  assert.deepEqual(cloudLayers(inPart("QA-REDLINE")), { A: ["QA-REDLINE"] });
});

/** A revision grid on sheet `A` at the paper's lower right, its rows as given, top first. */
function gridOf(rows: readonly (readonly string[])[], merged?: { row: number }): Uint8Array {
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});
  d.layout("A", { paper: "ARCH D" }, () => {
    const cx = [25, 25.5, 26.5, 28.5, 29];
    const ys = Array.from({ length: rows.length + 1 }, (_, i) => 3 - i * 0.25);

    for (const y of ys) d.line([cx[0]!, y], [cx[4]!, y]);

    // A merged row has no edge between its date and its description.
    for (const x of cx)
      if (merged !== undefined && x === 26.5) {
        d.line([x, ys[0]!], [x, ys[merged.row]!]);
        d.line([x, ys[merged.row + 1]!], [x, ys[ys.length - 1]!]);
      } else d.line([x, ys[0]!], [x, ys[ys.length - 1]!]);

    rows.forEach((row, r) =>
      row.forEach((t, k) => t && d.text([cx[k]! + 0.05, ys[r]! - 0.18], t, { height: 0.08 })),
    );
  });

  return bytesOf(d);
}

const HEADING = ["NO.", "DATE", "DESCRIPTION", "BY"] as const;
const FIRST = ["1", "10/01/26", "PERMIT", "SF"] as const;

const gridWhere = (rows: number) =>
  ({
    grid: {
      layout: "A",
      window: [
        [24.9, 2.9 - rows * 0.25],
        [29.1, 3.1],
      ],
    },
  }) satisfies RevisionRowWhere;

test("a revision row fills the drawn empty row above the top filled row of an upward grid", async () => {
  const bytes = gridOf([[], ["2", "11/01/26", "EQUIPMENT", "SF"], FIRST, HEADING]);

  const { back, edit } = await edited(bytes, (e) =>
    e.revision({ ...REV, number: "3" }).row(gridWhere(4)),
  );

  const texts = (back.layouts[0]!.entities ?? [])
    .filter((e) => e.kind === "text")
    .filter((e) => e.at[1] > 2.75)
    .map((e) => e.value)
    .sort();

  assert.deepEqual(texts, ["12/01/26", "3", "AI", "MEP COORDINATION"]);
  assert.deepEqual(edit.statements, []);
});

test("a full upward revision grid grows above its top row, leaving the heading in place", async () => {
  const second = ["2", "11/01/26", "EQUIPMENT", "SF"];

  const { back, edit, diagnostics } = await edited(gridOf([second, FIRST, HEADING]), (e) =>
    e.revision({ ...REV, number: "3" }).row(gridWhere(3)),
  );

  const grid = readSchedule(back, {
    layout: "A",
    window: [
      [24.9, 2.1],
      [29.1, 3.4],
    ],
  });

  assert.deepEqual(grid.rows, [3.25, 3, 2.75, 2.5, 2.25]);
  assert.deepEqual(
    grid.cells.map((c) => c.text),
    ["3", REV.date, REV.description, REV.by, ...second, ...FIRST, ...HEADING],
  );
  assert.ok(edit.statements.some((s) => s.kind === "stretch"));
  assert.ok(!diagnostics.some((d) => d.rule === "edit-revision-cloud"));
});

test("a grid row is refused where its place is not clear: a description carried on, an upward grid with none filled, merged cells", async () => {
  const cases: [string, Uint8Array, number, RegExp][] = [
    [
      "a description carried onto a row with no number",
      gridOf([HEADING, FIRST, ["", "", "FOR CONSTRUCTION", ""]]),
      3,
      /row 2 of the grid, below its last numbered row, holds text but no number.*e\.row/,
    ],
    [
      "empty rows above the heading and none filled",
      gridOf([["", "", "", ""], ["", "", "", ""], HEADING]),
      3,
      /empty rows above its heading and no filled row.*e\.row/,
    ],
    [
      "a merged date and description that holds RESERVED",
      gridOf([HEADING, FIRST, ["", "RESERVED", "", ""]], { row: 2 }),
      3,
      /row 2 of the grid.*holds text but no number/,
    ],
    [
      "an empty merged date and description",
      gridOf([HEADING, FIRST, ["", "", "", ""]], { row: 2 }),
      3,
      /row 2 holds date and description in one merged cell: give columns, or write the row with e\.row/,
    ],
  ];

  for (const [name, bytes, rows, message] of cases)
    assert.throws(
      await refusal(bytes, (e) => e.revision(REV).row(gridWhere(rows))),
      refused(message),
      name,
    );

  // Written twice in one edit, the second would find the same empty row.
  assert.throws(
    await refusal(gridOf([HEADING, FIRST, ["", "", "", ""]]), (e) => {
      const rev = e.revision(REV);
      rev.row(gridWhere(3));
      rev.row(gridWhere(3));
    }),
    refused(/writes revision 2's row in this grid already/),
  );
});

test("a title block's revision fields are its revision tags from their start, and two for one field are refused", async () => {
  const titleBlock = (tags: readonly string[], values: Record<string, string> = {}) => {
    const d = createDrawing({ units: "in" });
    d.layer("A-REV", {});
    d.block("TITLE", {}, () =>
      tags.forEach((t, i) => d.attribute(t, [i, 0], { value: "", height: 0.08 })),
    );
    d.layout("A", { paper: "ARCH D" }, () => d.insert("TITLE", [0, 0], { attributes: values }));

    return bytesOf(d);
  };

  const { back } = await edited(
    titleBlock(["NOTE1", "SHEETNO1", "SHEET_NO", "REV1", "ISSUE_DATE1", "DATE1", "DESC1", "BY1"], {
      NOTE1: "SEE SPECS",
    }),
    (e) => e.revision(REV).row({ layout: "A" }),
  );

  const insert = back.layouts[0]!.entities!.find((x) => x.kind === "insert");
  assert.ok(insert?.kind === "insert");
  assert.deepEqual(Object.fromEntries((insert.attributes ?? []).map((a) => [a.tag, a.value])), {
    NOTE1: "SEE SPECS",
    SHEETNO1: "",
    SHEET_NO: "",
    REV1: "2",
    ISSUE_DATE1: "",
    DATE1: "12/01/26",
    DESC1: "MEP COORDINATION",
    BY1: "AI",
  });

  assert.throws(
    await refusal(titleBlock(["REV1", "DATE1", "REV_DATE1"]), (e) =>
      e.revision(REV).row({ layout: "A" }),
    ),
    refused(/two tags for the date of row 1, DATE1 and REV_DATE1: give the tags/),
  );

  assert.throws(
    await refusal(titleBlock(["REV1", "DESC1", "REV2", "DESC2"], { DESC1: "PERMIT" }), (e) =>
      e.revision(REV).row({ layout: "A" }),
    ),
    refused(/row 1 holds text but no number.*give the tags/),
  );

  // The delta's number: `REV`, not `SHEET_NO`, and two candidates refused.
  const delta = (tags: readonly string[]) =>
    bytesOf(
      plain("A", (d) =>
        d.block("REVDELTA", {}, () =>
          tags.forEach((t, i) => d.attribute(t, [0, i * 0.1], { value: "-", height: 0.08 })),
        ),
      ),
    );

  const placed = await edited(delta(["SHEET_NO", "REV"]), (e) =>
    e.revision(REV).delta([10, 10], { layout: "A" }),
  );

  const mark = placed.back.layouts[0]!.entities!.find((x) => x.kind === "insert");
  assert.ok(mark?.kind === "insert");
  assert.deepEqual(
    mark.attributes?.map((a) => [a.tag, a.value]),
    [
      ["SHEET_NO", "-"],
      ["REV", "2"],
    ],
  );

  assert.throws(
    await refusal(delta(["REV", "NO"]), (e) => e.revision(REV).delta([10, 10], { layout: "A" })),
    refused(/which shows the number is not clear: give delta: \{ tag \}/),
  );
});

test("a cloud goes on the sheet a move leaves the entity on, follows a moved viewport, and holds only what a viewport shows", async () => {
  const twoSheets = bytesOf(
    plain("A", (d) =>
      d.layout("B", { paper: "ARCH D" }, (s) =>
        s.viewport([2, 3], 10, 10, { center: [30, 0], ratio: 1 }),
      ),
    ),
  );

  const moved = await edited(twoSheets, (e, r) => {
    e.revision(REV).cloud([lineOf(r)]);
    e.move([lineOf(r)], { by: [30, 0] });
  });

  assert.deepEqual(cloudLayers(moved.edit), { B: ["A-REV"] });
  assert.deepEqual(moved.diagnostics, []);

  const viewport = await edited(bytesOf(plain()), (e, r) => {
    const vp = r.layouts[0]!.viewports[0]!.handle!;
    e.revision(REV).cloud([vp]);
    e.move([vp], { by: [15, 0] });
  });

  const around = viewport.edit.additions!.layouts["A"]?.[0];
  assert.ok(around?.kind === "polyline");
  assert.deepEqual(xs(around.points), [16.875, 27.125]);

  // A diagonal that shows only in the viewport's lower left corner, from (2, 4) to (3, 3).
  const corner = bytesOf(plain("A", (d) => d.line([-100, 91], [100, -109])));

  const diagonal = await edited(corner, (e, r) =>
    e.revision(REV).cloud([handleOf(r, "line", (x) => x.kind === "line" && x.from[0] === -100)], {
      layout: "A",
    }),
  );

  const cut = diagonal.edit.additions!.layouts["A"]?.[0];
  assert.ok(cut?.kind === "polyline");
  assert.deepEqual(xs(cut.points), [1.875, 3.125]);
});

test("lint judges each viewport apart and counts no cloud on a layer the edit hides", async () => {
  const two = createDrawing({ units: "in" });
  two.layer("A-REV", {});
  two.line([0, 0], [2, 0]);
  two.layout("A", { paper: "ARCH D" }, (s) => {
    s.viewport([2, 3], 10, 10, { center: [0, 0], ratio: 1 });
    s.viewport([17, 3], 10, 10, { center: [0, 0], ratio: 1 });
    two.line([0, 0], [33, 21]);
  });

  const apart = await edited(bytesOf(two), (e, r) => {
    e.revision(REV).cloud([lineOf(r)], { layout: "A" });
    e.move([lineOf(r)], { by: [0, 1] });
  });

  assert.equal(apart.edit.additions!.layouts["A"]?.length, 2);
  assert.deepEqual(apart.diagnostics, []);

  for (const [changes, reason] of [
    [{ plot: false }, "a layer set not to plot"],
    [{ on: false }, "a layer that is off"],
    [{ frozen: true }, "a frozen layer"],
  ] as const) {
    const hidden = await edited(bytesOf(plain()), (e, r) => {
      e.revision(REV).cloud([lineOf(r)], { layout: "A" });
      e.move([lineOf(r)], { by: [0, 1] });
      e.layer("A-REV", changes);
    });

    assert.deepEqual(
      hidden.diagnostics.map((x) => x.rule),
      ["edit-addition-layer", "edit-revision-cloud"],
      JSON.stringify(changes),
    );
    assert.ok(hidden.diagnostics[0]!.message.endsWith(`"A-REV", ${reason}`));
  }
});

test("the kit refuses arguments of the wrong shape with an EditError, and a layout by the leading CAD app's names", async () => {
  const bytes = bytesOf(plain());

  // SAFETY: each argument is of the wrong shape on purpose, as a caller in plain JavaScript may give.
  const cases: [string, (e: EditBuilder, r: DrawingRead) => void, RegExp][] = [
    ["revision(null)", (e) => e.revision(null as never), /revision: the record is an object/],
    ["cloud(null)", (e) => e.revision(REV).cloud(null as never), /cloud: around is a list/],
    [
      "cloud(handles, null)",
      (e, r) => e.revision(REV).cloud([lineOf(r)], null as never),
      /cloud: options is an object/,
    ],
    ["row({})", (e) => e.revision(REV).row({} as never), /row: where is one of/],
    [
      "row({ titleBlock: undefined })",
      (e) => e.revision(REV).row({ titleBlock: undefined as never }),
      /row: where is one of/,
    ],
    [
      "row({ layout: undefined })",
      (e) => e.revision(REV).row({ layout: undefined as never }),
      /row: where is one of/,
    ],
    ["delta(null)", (e) => e.revision(REV).delta(null as never), /delta: at is a point/],
  ];

  for (const [name, draw, message] of cases)
    assert.throws(await refusal(bytes, draw), refused(message), name);

  const problems = checkEdit(
    JSON.parse(
      JSON.stringify({
        format: 0,
        file: "x.dxf",
        sha256: "0".repeat(64),
        name: "r2",
        statements: [{ kind: "erase", handles: ["A"] }],
        revision: { number: "2", statements: [{ toString: null }] },
      }),
    ),
  );

  assert.ok(problems.some((p) => /revision's statements\[0\] is not the place/.test(p)));

  // The kit finds the layout as the leading CAD app does. Only the edit is built: the writers'
  // own lookup of a layout with this letter is not the kit's.
  const accented = await refusal(bytesOf(plain("PLAN-Ÿ")), (e, r) =>
    e.revision(REV).cloud([lineOf(r)], { layout: "plan-ÿ" }),
  );

  assert.deepEqual(cloudLayers(accented()), { "PLAN-Ÿ": ["A-REV"] });
});

/**
 * A revision grid on sheet `A`: a full-width title band when `title` is given, a heading, the rows
 * given, `empty` drawn empty rows each `height` high, and a full-width footer when given.
 */
function bandedGrid(options: {
  readonly title?: string;
  readonly rows: readonly (readonly string[])[];
  readonly empty: number;
  readonly height?: number;
  readonly footer?: string;
  readonly layout?: string;
}): Uint8Array {
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});
  d.layout(options.layout ?? "A", { paper: "ARCH D" }, () => {
    const cx = [25, 25.5, 26.5, 28.5, 29];

    const heights = [
      ...(options.title === undefined ? [] : [0.25]),
      0.25,
      ...options.rows.map(() => 0.25),
      ...Array.from({ length: options.empty }, () => options.height ?? 0.25),
      ...(options.footer === undefined ? [] : [0.25]),
    ];

    const ys = [5];

    for (const h of heights) ys.push(ys[ys.length - 1]! - h);
    const [first, end] = [options.title === undefined ? 0 : 1, ys.length - 1];
    const last = options.footer === undefined ? end : end - 1;

    for (const y of ys) d.line([cx[0]!, y], [cx[4]!, y]);

    for (const x of [cx[0]!, cx[4]!]) d.line([x, ys[0]!], [x, ys[end]!]);

    for (const x of cx.slice(1, -1)) d.line([x, ys[first]!], [x, ys[last]!]);

    const put = (row: number, x: number, t: string) =>
      t && d.text([x + 0.05, ys[row]! - 0.18], t, { height: 0.08 });

    if (options.title !== undefined) put(0, 26, options.title);
    HEADING.forEach((t, k) => put(first, cx[k]!, t));
    options.rows.forEach((row, r) => row.forEach((t, k) => put(first + 1 + r, cx[k]!, t)));

    if (options.footer !== undefined) put(end - 1, cx[0]!, options.footer);
  });

  return bytesOf(d);
}

const bandedWhere = (layout = "A") =>
  ({
    grid: {
      layout,
      window: [
        [24.9, 2],
        [29.1, 5.1],
      ],
    },
  }) satisfies RevisionRowWhere;

/** The texts of each row of the grid the edit leaves, top first. */
const gridTexts = (back: DrawingRead, layout = "A") => {
  const texts = (back.layouts.find((l) => l.name === layout)?.entities ?? []).flatMap((e) =>
    e.kind === "text" ? [{ y: e.at[1], value: e.value }] : [],
  );

  return texts.sort((a, b) => b.y - a.y || 0).map((t) => t.value);
};

test("a grid with a title band or a footer takes the revision's row below its last numbered one", async () => {
  const rev3 = { ...REV, number: "3" };

  // A title band above the heading and no filled row: the row goes below the heading.
  const titled = await edited(bandedGrid({ title: "REVISIONS", rows: [], empty: 3 }), (e) =>
    e.revision(rev3).row(bandedWhere()),
  );

  assert.deepEqual(gridTexts(titled.back).slice(0, 6), ["REVISIONS", ...HEADING, "3"]);

  const titledFilled = await edited(
    bandedGrid({ title: "REVISIONS", rows: [FIRST], empty: 2 }),
    (e) => e.revision(rev3).row(bandedWhere()),
  );

  assert.deepEqual(gridTexts(titledFilled.back).slice(5, 10), [...FIRST, "3"]);

  // A footer below a drawn empty row: the empty row is filled and the footer stays.
  const footer = "REFER TO ISSUANCE LOG";

  const blank = await edited(bandedGrid({ rows: [FIRST], empty: 1, footer }), (e) =>
    e.revision(rev3).row(bandedWhere()),
  );

  assert.deepEqual(gridTexts(blank.back).slice(4), [
    ...FIRST,
    "3",
    "12/01/26",
    "MEP COORDINATION",
    "AI",
    footer,
  ]);

  // A footer just below the last row: a new row goes above it, and it moves down.
  const full = await edited(bandedGrid({ rows: [FIRST], empty: 0, footer }), (e) =>
    e.revision(rev3).row(bandedWhere()),
  );

  assert.deepEqual(gridTexts(full.back).slice(8), [
    "3",
    "12/01/26",
    "MEP COORDINATION",
    "AI",
    footer,
  ]);
});

test("a revision's text in a shorter drawn empty row stays in the row, and a row shorter than the text is refused", async () => {
  const short = bandedGrid({ rows: [FIRST], empty: 1, height: 0.15 });

  const { back } = await edited(short, (e) => e.revision(REV).row(bandedWhere()));
  const row = (back.layouts[0]!.entities ?? []).filter((e) => e.kind === "text" && e.value === "2");
  assert.equal(row.length, 1);
  const y = row[0]!.kind === "text" ? row[0]!.at[1] : NaN;
  // The row runs from 4.5 down to 4.35, and the text 0.08 high sits in its middle.
  assert.ok(y > 4.35 && y + 0.08 < 4.5, `the text's baseline is at ${y}`);

  assert.throws(
    await refusal(bandedGrid({ rows: [FIRST], empty: 1, height: 0.05 }), (e) =>
      e.revision(REV).row(bandedWhere()),
    ),
    refused(
      /row 2 of the grid is 0\.05 high and the new text of number needs 0\.08: write the row/,
    ),
  );
});

test("a cloud around a shortened wall or a shorter note holds where each was, and lint agrees", async () => {
  const bytes = bytesOf(
    plain("A", (d) => d.text([-3, 2], "EXISTING MAIN TO BE REMOVED", { height: 0.2, id: "note" })),
  );

  const noteIn = (r: DrawingRead) =>
    handleOf(r, "text", (e) => e.kind === "text" && e.value.startsWith("EXISTING"));

  // The line from (0, 0) to (2, 0) shortened to (0.5, 0) still shows where it went to (2, 0).
  const stretched = await edited(bytes, (e, r) => {
    e.revision(REV).cloud([lineOf(r)], { layout: "A" });
    e.stretch([lineOf(r)], {
      window: [
        [1.5, -1],
        [3, 1],
      ],
      by: [-1.5, 0],
    });
  });

  const wall = stretched.edit.additions!.layouts["A"]?.[0];
  assert.ok(wall?.kind === "polyline");
  assert.deepEqual(xs(wall.points), [6.875, 9.125]);
  assert.deepEqual(stretched.diagnostics, []);

  const changed = await edited(bytes, (e, r) => {
    e.revision(REV).cloud([noteIn(r)], { layout: "A" });
    e.change(noteIn(r), { text: "WM" });
  });

  const note = changed.edit.additions!.layouts["A"]?.[0];
  assert.ok(note?.kind === "polyline");
  // The note began at x = 4 on the paper and ran past 7; "WM" alone would end before 5.
  assert.ok(xs(note.points)[1] > 7, `the cloud ends at ${xs(note.points)[1]}`);
  assert.deepEqual(changed.diagnostics, []);
});

test("lint judges a copy where its copy is, and counts no model cloud through a viewport that freezes its layer", async () => {
  // Sheet A shows the origin and sheet B shows (30, 0), where the line is copied to.
  const two = bytesOf(
    plain("A", (d) =>
      d.layout("B", { paper: "ARCH D" }, (s) =>
        s.viewport([2, 3], 10, 10, { center: [30, 0], ratio: 1 }),
      ),
    ),
  );

  const copied = await edited(two, (e, r) => {
    e.revision(REV);
    e.copy([lineOf(r)], { by: [30, 0] });
    e.cloud(
      {
        window: [
          [6, 7],
          [10, 9],
        ],
      },
      { layout: "B" },
    );
  });

  assert.deepEqual(copied.diagnostics, []);

  const atSource = await edited(two, (e, r) => {
    e.revision(REV);
    e.copy([lineOf(r)], { by: [30, 0] });
    e.cloud([lineOf(r)], { layout: "A" });
  });

  assert.deepEqual(
    atSource.diagnostics.map((x) => x.message),
    ['The edit copies 1E, which no cloud of revision 2 encloses on "B": cloud it with e.cloud'].map(
      (m) => m.replace("1E", lineOf(atSource.read)),
    ),
  );

  // A cloud in model space, on a layer the sheet's one viewport freezes.
  const frozen = await edited(bytesOf(plain()), (e, r) => {
    e.revision(REV);
    e.move([lineOf(r)], { by: [1, 0] });
    e.viewport(r.layouts[0]!.viewports[0]!.handle!, { freeze: ["A-REV"] });
    e.cloud([lineOf(r)], { model: true });
  });

  assert.deepEqual(
    frozen.diagnostics.map((x) => x.rule),
    ["edit-addition-layer", "edit-revision-cloud"],
  );
  assert.match(frozen.diagnostics[0]!.message, /"A-REV", a layer a viewport of the file freezes$/);
});

test("CLOUD alone does not name a revision layer, and only the revision's own clouds count", async () => {
  const planting = plain("A", (d) => {
    d.layer("L-PLANT-CLOUD", {});
    d.layer("L-PLANT-CLOUD", {}, () =>
      d.cloud(
        [
          [20, 20],
          [21, 20],
          [21, 21],
          [20, 21],
        ],
        { arc: 0.375 },
      ),
    );
  });

  const found = await edited(bytesOf(planting), (e) =>
    e.revision(REV).cloud(
      {
        window: [
          [14, 14],
          [17, 17],
        ],
      },
      { layout: "A" },
    ),
  );

  assert.deepEqual(cloudLayers(found.edit), { A: ["A-REV"] });

  // A cloud the edit draws itself on the revision layer, not with e.cloud, encloses nothing.
  const drawn = await edited(bytesOf(plain()), (e, r) => {
    e.revision(REV);
    e.move([lineOf(r)], { by: [1, 0] });
    e.layout("A", (d) =>
      d.layer("A-REV", {}, () =>
        d.cloud(
          [
            [4, 6],
            [12, 6],
            [12, 10],
            [4, 10],
          ],
          { arc: 0.375 },
        ),
      ),
    );
  });

  assert.deepEqual(
    drawn.diagnostics.map((x) => [x.rule, x.statement]),
    [["edit-revision-cloud", 0]],
  );

  const shrub = await edited(bytesOf(planting), (e) => {
    e.revision(REV);
    e.model((d) =>
      d.layer("L-PLANT-CLOUD", {}, () =>
        d.cloud(
          [
            [6, 6],
            [7, 6],
            [7, 7],
            [6, 7],
          ],
          { arc: 0.375, id: "shrub" },
        ),
      ),
    );
  });

  assert.equal(shrub.diagnostics.length, 1);
  assert.match(shrub.diagnostics[0]!.message, /"shrub"/);
});

test("a cloud through a viewport clipped by a polygon holds what the polygon shows, and a near-tangent circle is clouded", async () => {
  // The viewport from (10, 10) to (20, 20) shows a line from (-4, 0) to (4, 0) across its middle,
  // and is clipped by a triangle that lets through only x from 14 1/3 to 15 2/3 at its height.
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});
  d.line([-4, 0], [4, 0]);
  d.layout("A", { paper: "ARCH D" }, (s) => {
    s.viewport([10, 10], 10, 10, { center: [0, 0], ratio: 1 });
    d.polyline(
      [
        [14, 14],
        [16, 14],
        [15, 17],
      ],
      true,
    );
    d.line([0, 0], [33, 21]);
  });

  const plainRead = await geometry(bytesOf(d));
  const layout = plainRead.layouts[0]!;
  const triangle = layout.entities!.find((e) => e.kind === "polyline")!.handle!;

  const read: DrawingRead = {
    ...plainRead,
    layouts: [{ ...layout, viewports: [{ ...layout.viewports[0]!, clipBy: triangle }] }],
  };

  let planned: readonly number[] | undefined;

  editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "rev-2" }, (e) =>
    e.revision(REV).cloud([handleOf(read, "line", (x) => x.kind === "line" && x.from[0] === -4)], {
      route: (t) => {
        planned = t.box;

        return [
          [10, 12],
          [20, 12],
          [20, 18],
          [10, 18],
        ];
      },
    }),
  ).build(read);

  assert.deepEqual(
    planned?.map((n) => Number(n.toFixed(6))),
    [14.333333, 15, 15.666667, 15],
  );

  // A circle of radius 100 that passes through a viewport 0.4 across, between two of the points
  // an arc is cut into.
  const t = Math.PI / 32;
  const curve = createDrawing({ units: "in" });
  curve.layer("A-REV", {});
  curve.circle([0, 0], 100);
  curve.layout("A", { paper: "ARCH D" }, (s) => {
    s.viewport([12, 10], 0.4, 0.4, { center: [100 * Math.cos(t), 100 * Math.sin(t)], ratio: 1 });
    curve.line([0, 0], [33, 21]);
  });

  const circle = await edited(bytesOf(curve), (e, r) =>
    e.revision(REV).cloud([handleOf(r, "circle", () => true)]),
  );

  assert.deepEqual(cloudLayers(circle.edit), { A: ["A-REV"] });
});

test("a grid row and a delta at a point find the layout by the leading CAD app's names, and handles are checked fast", async () => {
  const row = await refusal(bandedGrid({ rows: [FIRST], empty: 1, layout: "PLAN-Ÿ" }), (e) =>
    e.revision(REV).row(bandedWhere("plan-ÿ")),
  );

  assert.deepEqual(Object.keys(row().additions!.layouts), ["PLAN-Ÿ"]);

  const delta = await refusal(
    bytesOf(
      plain("PLAN-Ÿ", (d) =>
        d.block("REVDELTA", {}, () => d.attribute("REV", [0, 0], { value: "", height: 0.1 })),
      ),
    ),
    (e) => e.revision(REV).delta([14, 14], { layout: "plan-ÿ" }),
  );

  assert.deepEqual(Object.keys(delta().additions!.layouts), ["PLAN-Ÿ"]);

  const bytes = bytesOf(
    plain("A", (d) =>
      d.layout("B", { paper: "ARCH D" }, () => {
        d.line([1, 1], [2, 1]);
        d.line([0, 0], [33, 21]);
      }),
    ),
  );

  // SAFETY: a handle of the wrong shape on purpose, as JSON may give one.
  const odd = JSON.parse('[{"toString":null,"valueOf":null}]') as string[];

  assert.throws(
    await refusal(bytes, (e) => e.revision(REV).cloud(odd, { layout: "A" })),
    refused(/cloud: around holds a value that is not a handle string/),
  );

  // 100,000 handles on the paper are listed in a moment, not copied once for each.
  const read = await geometry(bytes);

  const onPaper = read.layouts[1]!.entities!.find(
    (e) => e.kind === "line" && e.to[0] === 2,
  )!.handle!;

  const started = performance.now();

  editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "rev-2" }, (e) =>
    e.revision(REV).cloud(Array.from({ length: 100_000 }, () => onPaper)),
  ).build(read);

  assert.ok(performance.now() - started < timeLimit(5000), "100,000 handles took over 5 s");
});

/** A sheet `A` with a viewport showing the line from (0, 0) to (2, 0), and layers as given. */
function sheetWith(
  layers: Readonly<Record<string, { readonly on?: boolean; readonly cloud?: boolean }>>,
): Uint8Array {
  const d = createDrawing({ units: "in" });

  for (const [name, { on }] of Object.entries(layers))
    d.layer(name, { color: 1, ...(on === false && { off: true }) });
  d.line([0, 0], [2, 0]);
  d.layout("A", { paper: "ARCH D" }, (s) => {
    s.viewport([2, 3], 10, 10, { center: [0, 0], ratio: 1 });

    for (const [name, { cloud }] of Object.entries(layers))
      if (cloud)
        d.layer(name, {}, () =>
          d.cloud(
            [
              [20, 20],
              [21, 20],
              [21, 21],
              [20, 21],
            ],
            { arc: 0.375 },
          ),
        );
  });

  return bytesOf(d);
}

test("a layer named CLOUD that holds clouds is the revision layer only when no layer is named for revisions, and one that does not plot is refused", async () => {
  const ask = (e: EditBuilder, r: DrawingRead) =>
    e.revision(REV).cloud([lineOf(r)], { layout: "A" });

  const weak = await edited(sheetWith({ "A-CLOUD": { cloud: true } }), ask);
  assert.deepEqual(cloudLayers(weak.edit), { A: ["A-CLOUD"] });

  assert.throws(
    await refusal(sheetWith({ "A-CLOUD": { cloud: true }, "A-REV": { on: false } }), ask),
    refused(
      /clouds are on "A-CLOUD", but "A-REV" is named for revisions and holds none: give the layer/,
    ),
  );

  assert.throws(
    await refusal(sheetWith({ "A-REV": { on: false } }), ask),
    refused(/would be "A-REV", but it is off, so its clouds would not plot: give the layer/),
  );

  assert.throws(
    await refusal(sheetWith({ "A-REV": { cloud: true }, "G-REVCLOUD": { cloud: true } }), ask),
    refused(/not clear from "A-REV", "G-REVCLOUD": give the layer/),
  );

  // A landscape layer is never one, even named for revisions.
  const planted = await edited(
    sheetWith({ "L-REV": { cloud: true }, "A-TREE-REV": { cloud: true }, "A-REV": {} }),
    ask,
  );

  assert.deepEqual(cloudLayers(planted.edit), { A: ["A-REV"] });
});

/**
 * A grid on sheet `A` of the edges `ys`, top first, between x 25 and 29 with a column edge at
 * 25.5: its heading row, one filled row of number and description, and the rest drawn empty. Each
 * text is `height` high, `above` over its row's bottom edge.
 */
function edgesGrid(ys: readonly number[], height: number, above: number): Uint8Array {
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});
  d.layout("A", { paper: "ARCH D" }, () => {
    for (const y of ys) d.line([25, y], [29, y]);

    for (const x of [25, 25.5, 29]) d.line([x, ys[0]!], [x, ys[ys.length - 1]!]);
    d.text([25.02, ys[1]! + above], "REV", { height });
    d.text([25.52, ys[1]! + above], "DESCRIPTION", { height });
    d.text([25.02, ys[2]! + above], "1", { height });
    d.text([25.52, ys[2]! + above], "PERMIT", { height });
  });

  return bytesOf(d);
}

const edgesWhere = {
  grid: {
    layout: "A",
    window: [
      [24.9, 1],
      [29.1, 5.1],
    ],
  },
} satisfies RevisionRowWhere;

const baselineOf = (back: DrawingRead, value: string): number => {
  const found = (back.layouts[0]!.entities ?? []).find(
    (e) => e.kind === "text" && e.value === value,
  );

  return found?.kind === "text" ? found.at[1] : NaN;
};

test("a revision's row is placed by its new text's own measure, and rows as tall but for rounding keep the template's place", async () => {
  const two = { number: "2", description: "MEP" } as const;

  // Text 0.1 high in rows 0.125 high: it fits, and goes as far below the filled row's text.
  const tight = await edited(edgesGrid([5, 4.875, 4.75, 4.625], 0.1, 0.0125), (e) =>
    e.revision(two).row(edgesWhere),
  );

  assert.ok(Math.abs(baselineOf(tight.back, "2") - (4.625 + 0.0125)) < 1e-6);

  // Edges at 3, 2.7, 2.4 and 2.1: rows 0.3 high but for rounding, so not centred.
  const rounded = await edited(edgesGrid([3, 2.7, 2.4, 2.1], 0.1, 0.05), (e) =>
    e.revision(two).row(edgesWhere),
  );

  assert.ok(Math.abs(baselineOf(rounded.back, "MEP") - 2.15) < 1e-6);
});

test("a shorter revision row fits the changed Middle label by its own baseline", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.layout("A", { paper: "ARCH D" }, () => {
    for (const y of [5, 4.6, 4.2, 4.08]) d.line([25, y], [29, y]);

    for (const x of [25, 25.5, 29]) d.line([x, 4.08], [x, 5]);
    d.text([25.02, 4.8], "REV", { height: 0.1 });
    d.text([25.52, 4.8], "DESCRIPTION", { height: 0.1 });
    d.text([25.02, 4.4], "1", { height: 0.1 });
    d.text([27, 4.4], "Dog", { height: 0.1, style: "NOTES", align: "middle" });
  });

  const { back } = await edited(bytesOf(d), (e) =>
    e.revision({ number: "2", description: "go" }).row(edgesWhere),
  );

  assert.ok(Math.abs(baselineOf(back, "go") - 4.09) < 1e-6);
});

test("a revision's paragraph that wraps to more lines is centred by its own lines, and refused when they do not fit", async () => {
  const grid = (): Uint8Array => {
    const d = createDrawing({ units: "in" });
    d.layout("A", { paper: "ARCH D" }, () => {
      for (const y of [6, 5, 4, 3.67, 3.45]) d.line([1, y], [4, y]);

      for (const x of [1, 2, 4]) d.line([x, 3.45], [x, 6]);
      d.text([1.04, 5.7], "REV", { height: 0.1 });
      d.text([2.04, 5.7], "DESCRIPTION", { height: 0.1 });
      d.text([1.04, 4.9], "1", { height: 0.1 });
      d.paragraph("PERMIT", { at: [2.04, 4.985], width: 0.9, height: 0.1 });
    });

    return bytesOf(d);
  };

  const where = {
    grid: {
      layout: "A",
      window: [
        [0.95, 3.4],
        [4.05, 6.05],
      ],
    },
  } satisfies RevisionRowWhere;

  const { back } = await edited(grid(), (e) =>
    e.revision({ number: "2", description: "DUCT COORDINATION" }).row(where),
  );

  const written = (back.layouts[0]!.entities ?? []).find(
    (e) => e.kind === "mtext" && e.value.includes("DUCT"),
  );

  assert.ok(written?.kind === "mtext");
  const lines = measureMtext(written).lines.flatMap((l) => l.corners.map((p) => p[1]));
  assert.equal(measureMtext(written).lines.length, 2);
  assert.ok(Math.min(...lines) >= 3.67 && Math.max(...lines) <= 4, `${lines}`);

  assert.throws(
    await refusal(grid(), (e) =>
      e.revision({ number: "2", description: "DUCT COORDINATION AND SLEEVE LAYOUT" }).row(where),
    ),
    refused(
      /row 2 of the grid is 0\.33 high and the new text of description needs 0\.7\d+: write the row with e\.row/,
    ),
  );
});

test("a paragraph that wraps in a row as tall as the template's is centred when the template's place would spill it", async () => {
  const d = createDrawing({ units: "in" });

  d.layout("A", { paper: "ARCH D" }, () => {
    for (const y of [6, 5.75, 5.5, 5.25]) d.line([1, y], [3.5, y]);

    for (const x of [1, 1.5, 3.5]) d.line([x, 5.25], [x, 6]);
    d.text([1.04, 5.82], "REV", { height: 0.08 });
    d.text([1.54, 5.82], "DESCRIPTION", { height: 0.08 });
    d.text([1.04, 5.58], "1", { height: 0.08 });
    d.paragraph("PERMIT", { at: [1.54, 5.68], width: 1.9, height: 0.08 });
  });

  const where = {
    grid: {
      layout: "A",
      window: [
        [0.95, 5.2],
        [3.55, 6.05],
      ],
    },
  } satisfies RevisionRowWhere;

  const { back } = await edited(bytesOf(d), (e) =>
    e.revision({ number: "2", description: "REVISED PER CITY COMMENTS OF 11/20/26" }).row(where),
  );

  const written = (back.layouts[0]!.entities ?? []).find(
    (e) => e.kind === "mtext" && e.value.includes("REVISED"),
  );

  assert.ok(written?.kind === "mtext");
  const ys = measureMtext(written).lines.flatMap((l) => l.corners.map((p) => p[1]));

  assert.ok(measureMtext(written).lines.length >= 2);
  assert.ok(Math.min(...ys) >= 5.25 && Math.max(...ys) <= 5.5, `${ys}`);
});

test("a viewport clipped by an outline of thousands of vertices clouds in time", async () => {
  const n = 8000;
  const d = createDrawing({ units: "in" });
  d.layer("A-REV", {});

  for (let i = 0; i < 200; i++) d.line([-0.1, 18 + i / 100], [32.1, 18 + i / 100]);
  d.layout("A", { paper: "ARCH D" }, (s) => {
    s.viewport([0, 0], 32, 20, { center: [16, 10], ratio: 1 });
    d.polyline(
      [
        [0, 0],
        [32, 0],
        ...Array.from({ length: n }, (_, i): Point => [
          32 - (32 * i) / (n - 1),
          i % 2 ? 17.9 : 20.1,
        ]),
      ],
      true,
    );
  });

  const plainRead = await geometry(bytesOf(d));
  const layout = plainRead.layouts[0]!;
  const outline = layout.entities!.find((e) => e.kind === "polyline")!.handle!;

  const read: DrawingRead = {
    ...plainRead,
    layouts: [{ ...layout, viewports: [{ ...layout.viewports[0]!, clipBy: outline }] }],
  };

  const start = performance.now();

  editDrawing({ file: "firm.dxf", sha256: read.sha256, name: "rev-2" }, (e) =>
    e.revision(REV).cloud([read.model.entities![0]!.handle!], { layout: "A" }),
  ).build(read);

  assert.ok(performance.now() - start < timeLimit(2000), `${performance.now() - start} ms`);
});
