// A mirror: the builder's mirror and a transform's, what checkEdit holds of a line, each kind a
// mirror is made of reads back as editedRead says, in place and as a copy, across a line along each
// axis and one at a slant; a door's hand and swing change with its attributes readable; and what no
// mirror is made of is refused, by lintEdit and by the writer.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkEdit,
  checkEditedCopy,
  createDrawing,
  dxfEditor,
  editDrawing,
  editDXF,
  editedRead,
  EditError,
  lintEdit,
  statementCall,
  toDXF,
  type Drawing,
  type DrawingRead,
  type Edit,
  type EditStatement,
  type ReadEntity,
  type ReadInsert,
} from "../src/index.ts";
import { sha256 } from "../src/sha256.ts";
import { wrong, type Field } from "./values.ts";

type Line = readonly [readonly [number, number], readonly [number, number]];

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

const editOf = (bytes: Uint8Array, statements: readonly EditStatement[]): Edit => ({
  format: 0,
  file: "plan.dxf",
  sha256: sha256(bytes),
  name: "rev-1",
  statements,
});

/** A plan of each kind a mirror is made of: doors with attributes, texts, curves and a nest. */
function plan(): Drawing {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "TAGS", font: "romans.shx" });
  d.textStyle({ name: "NOTES", font: "Arial" });
  d.layer("A-DOOR", { color: 2 });

  d.block("DOOR", {}, () => {
    d.line([0, 0], [0, 36]);
    d.arc([0, 0], 36, 0, 90);
    d.attribute("TAG", [6, -8], { value: "D1", height: 4, style: "TAGS" });
    d.attribute("NUM", [18, 14], {
      value: "101",
      height: 3,
      style: "TAGS",
      align: "center",
      valign: "middle",
    });
    d.attribute("HW", [36, -8], { value: "RS", height: 3, style: "TAGS", align: "right" });
  });
  d.block("LEAF", {}, () =>
    d.polyline(
      [
        [0, 0],
        [0, 30],
        [30, 0],
      ],
      false,
      { bulges: [0, 0.4] },
    ),
  );
  d.block("ROOM", {}, () => {
    d.rect([0, 0], 120, 96);
    d.insert("LEAF", [10, 0]);
  });

  d.layer("A-DOOR", {}, () => {
    d.insert("DOOR", [0, 0], { id: "door", attributes: { TAG: "D7" } });
    d.insert("DOOR", [100, 0], { id: "door-turned", rotation: 30 });
    d.insert("DOOR", [200, 0], { id: "door-uneven", scale: [1.5, 1] });
    d.insert("DOOR", [300, 0], { id: "door-mirrored", scale: [-1, 1] });
    d.insert("ROOM", [400, 0], { id: "room" });
  });

  d.line([0, 200], [40, 230], { id: "line" });
  d.polyline(
    [
      [60, 200],
      [90, 200],
      [100, 230],
    ],
    false,
    { id: "polyline", bulges: [0.5, -0.25] },
  );
  d.circle([140, 215], 12, { id: "circle" });
  d.arc([200, 210], 14, 20, 160, { id: "arc" });
  d.ellipse([260, 215], [20, 5], 0.4, { id: "ellipse", startParameter: 30, endParameter: 250 });
  d.spline(
    [
      [300, 200],
      [310, 230],
      [325, 205],
      [340, 225],
    ],
    { id: "spline" },
  );
  d.point([380, 215], { id: "point", rotation: 20 });

  const texts = [
    ["left", {}],
    ["center", { align: "center" }],
    ["right", { align: "right" }],
    ["middle", { align: "center", valign: "middle" }],
    ["top-left", { valign: "top" }],
    ["bottom-right", { align: "right", valign: "bottom" }],
    ["turned", { rotation: 30 }],
    ["upward", { rotation: 90 }],
    ["steep", { rotation: 100, align: "right" }],
  ] as const;

  texts.forEach(([id, o], i) =>
    d.text([i * 50, 300], id.toUpperCase(), { id: `text-${id}`, height: 4, style: "TAGS", ...o }),
  );
  d.text([0, 360], "ARIAL NOTE", { id: "text-arial", height: 4, style: "NOTES" });
  d.paragraph("A NOTE\nOF TWO LINES", { id: "note", at: [100, 380], width: 40, height: 3 });

  return d.build();
}

const MIRRORS: readonly Line[] = [
  [
    [500, 0],
    [500, 10],
  ],
  [
    [0, -50],
    [10, -50],
  ],
  [
    [100, 100],
    [108.66025403784438, 105],
  ],
];

/** Every handle of model space. */
const handlesOf = (read: DrawingRead): string[] =>
  read.model.entities!.flatMap((e) => (e.handle === undefined ? [] : [e.handle]));

/** The insert of a handle, which the test knows is one. */
function insertOf(read: DrawingRead, handle: string | undefined): ReadInsert {
  const found = read.model.entities!.find((e) => e.handle === handle);
  assert.equal(found?.kind, "insert");

  // SAFETY: the assertion above holds that it is an insert.
  return found as ReadInsert;
}

const byId = (read: DrawingRead, drawing: Drawing, id: string): ReadEntity => {
  const i = drawing.entities.findIndex((e) => e.id === id);

  return read.model.entities![i]!;
};

test("the builder's mirror is a move with the line, a copy takes one, and checkEdit holds the line", () => {
  const built = editDrawing({ file: "a.dxf", sha256: "a".repeat(64), name: "r" }, (e) => {
    e.mirror(
      ["1a"],
      [
        [0, 0],
        [0, 10],
      ],
    );
    e.copy(["2b"], {
      mirror: [
        [5, 5],
        [6, 6],
      ],
      by: [100, 0],
    });
  }).build(wrong({ sha256: "a".repeat(64) }));

  assert.deepEqual(built.statements, [
    {
      kind: "move",
      handles: ["1A"],
      transform: {
        mirror: [
          [0, 0],
          [0, 10],
        ],
      },
    },
    {
      kind: "copy",
      handles: ["2B"],
      transform: {
        mirror: [
          [5, 5],
          [6, 6],
        ],
        by: [100, 0],
      },
    },
  ]);
  assert.throws(
    () =>
      editDrawing({ file: "a.dxf", sha256: "a".repeat(64), name: "r" }, (e) =>
        e.mirror(["1a"], wrong(undefined)),
      ).build(wrong({ sha256: "a".repeat(64) })),
    (e: Error) => e instanceof EditError && /give the line to mirror across/.test(e.message),
  );
  assert.match(statementCall(built, 0)!.file, /edit-mirror\.test\.ts$/);
  assert.deepEqual(checkEdit(built), []);
  assert.deepEqual(JSON.parse(JSON.stringify(built)), built);

  const refused = (transform: Field): string[] =>
    checkEdit({
      ...built,
      statements: [wrong<EditStatement>({ kind: "move", handles: ["1"], transform })],
    });

  assert.match(
    refused({
      mirror: [
        [3, 4],
        [3, 4],
      ],
    })[0]!,
    /too close to give a line/,
  );
  assert.match(
    refused({
      mirror: [
        [0, 0],
        [1e-170, 0],
      ],
    })[0]!,
    /too close to give a line/,
  );
  assert.match(refused({ mirror: [[0, 0]] })[0]!, /mirror is not a line of two points/);
  assert.match(
    refused({
      mirror: [
        [0, 0],
        [Number.NaN, 1],
      ],
    })[0]!,
    /mirror is not a line/,
  );
  assert.match(
    refused({
      mirror: [
        [0, 0],
        [1e16, 1],
      ],
    })[0]!,
    /mirror is not a line/,
  );
  assert.match(
    refused({
      mirror: [
        [0, 0],
        [0, 1],
      ],
      rotate: 90,
      about: [0, 0],
    })[0]!,
    /a mirror takes its line and by alone/,
  );
  assert.match(
    refused({
      mirror: [
        [0, 0],
        [0, 1],
      ],
      scale: 2,
    })[0]!,
    /holds scale/,
  );
  assert.throws(
    () =>
      editDrawing({ file: "a.dxf", sha256: "a".repeat(64), name: "r" }, (e) => {
        e.mirror(
          ["1"],
          [
            [1, 1],
            [1, 1],
          ],
        );
      }).build(wrong({ sha256: "a".repeat(64) })),
    (e: Error) => e instanceof EditError && e.message.startsWith("mirror: "),
  );
});

test("each kind mirrored in place and copied, across each axis and a slant, reads back as editedRead says", async () => {
  const drawing = plan();
  const bytes = bytesOf(toDXF(drawing));
  const read = await dxfEditor.read(bytes);
  const handles = handlesOf(read);

  for (const line of MIRRORS)
    for (const kind of ["move", "copy"] as const) {
      const edit = editOf(bytes, [{ kind, handles, transform: { mirror: line } }]);
      const errors = lintEdit(edit, read).filter((d) => d.severity === "error");
      assert.deepEqual(errors, [], JSON.stringify(line));
      const written = editDXF(bytes, edit, read);

      const failed = (await checkEditedCopy(dxfEditor, bytes, read, edit, written)).filter(
        (c) => !c.passed,
      );

      assert.deepEqual(failed, [], `${kind} ${JSON.stringify(line)}`);
    }
});

test("a door mirrored in place keeps its handle, its block and its attributes, which stay readable", async () => {
  const drawing = plan();
  const bytes = bytesOf(toDXF(drawing));
  const read = await dxfEditor.read(bytes);
  const door = insertOf(read, byId(read, drawing, "door").handle);

  const hinge: Line = [
    [0, 0],
    [0, 10],
  ];

  const wall: Line = [
    [0, 0],
    [10, 0],
  ];

  for (const [line, rotation] of [
    [hinge, 0],
    [wall, 180],
  ] as const) {
    const edit = editOf(bytes, [
      { kind: "move", handles: [door.handle!], transform: { mirror: line } },
    ]);

    const back = await dxfEditor.read(editDXF(bytes, edit, read));
    const after = insertOf(back, door.handle);
    assert.equal(after.block, "DOOR");
    assert.deepEqual(after.scale, [-1, 1]);
    assert.equal(after.rotation, rotation);
    assert.deepEqual(after.at, [0, 0]);
    assert.deepEqual(
      after.attributes!.map((a) => [
        a.handle,
        a.tag,
        a.value,
        a.backward ?? false,
        a.upsideDown ?? false,
      ]),
      door.attributes!.map((a) => [a.handle, a.tag, a.value, false, false]),
    );
  }

  // The tag, on the left of its baseline, starts where its ink lands mirrored: it reads from left
  // to right, beyond the hinge.
  const edit = editOf(bytes, [
    { kind: "move", handles: [door.handle!], transform: { mirror: hinge } },
  ]);

  const tag = (r: DrawingRead) =>
    insertOf(r, door.handle).attributes!.find((a) => a.tag === "TAG")!;

  const before = tag(read);
  const after = tag(editedRead(read, edit));
  assert.equal(after.rotation, 0);
  assert.ok(after.at[0] < -before.at[0], `${after.at[0]} starts left of ${-before.at[0]}`);
});

test("an arc swaps its ends, a bulge and an ellipse's parameters turn the other way, and a right text takes its two points the other way round", async () => {
  const drawing = plan();
  const bytes = bytesOf(toDXF(drawing));
  const read = await dxfEditor.read(bytes);

  const line: Line = [
    [500, 0],
    [500, 10],
  ];

  const edit = editOf(bytes, [
    { kind: "move", handles: handlesOf(read), transform: { mirror: line } },
  ]);

  const back = await dxfEditor.read(editDXF(bytes, edit, read));
  const of = (r: DrawingRead, id: string): ReadEntity => byId(r, drawing, id);

  const arc = of(back, "arc");
  assert.ok(arc.kind === "arc");
  assert.deepEqual([arc.center, arc.start, arc.end], [[800, 210], 20, 160]);
  const p = of(back, "polyline");
  assert.ok(p.kind === "polyline");
  assert.deepEqual(p.bulges, [-0.5, 0.25]);
  const e = of(back, "ellipse");
  assert.ok(e.kind === "ellipse");
  assert.deepEqual(e.majorAxis, [-20, 5]);
  assert.ok(Math.abs(e.startParameter! - 110) < 1e-9 && Math.abs(e.endParameter! - 330) < 1e-9);

  const right = of(read, "text-right");
  const mirrored = of(back, "text-right");
  assert.ok(right.kind === "text" && mirrored.kind === "text");
  // Its file stores its alignment point as its start, which the read works out from the widths.
  assert.deepEqual(mirrored.stored, [1000 - right.alignAt![0], right.alignAt![1]]);
  assert.deepEqual(mirrored.alignAt, [1000 - right.at[0], right.at[1]]);
});

test("lintEdit warns of an Arial text mirrored over its baseline, and not of one turned along it", async () => {
  const drawing = plan();
  const bytes = bytesOf(toDXF(drawing));
  const read = await dxfEditor.read(bytes);
  const arial = byId(read, drawing, "text-arial").handle!;

  const warned = (line: Line) =>
    lintEdit(editOf(bytes, [{ kind: "move", handles: [arial], transform: { mirror: line } }]), read)
      .filter((d) => d.rule === "edit-mirror-text")
      .map((d) => d.severity);

  assert.deepEqual(warned(MIRRORS[0]!), []);
  assert.deepEqual(warned(MIRRORS[1]!), ["warning"]);
});

test("a mirror of what no mirror is made of is refused, by lintEdit and by the writer", async () => {
  const d = createDrawing({ units: "in" });
  d.textStyle({ name: "SLANT", font: "romans.shx", obliqueAngle: 15 });
  d.hatch(
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ],
    { id: "hatch" },
  );
  d.text([80, 0], "SLANTED", { height: 3, style: "SLANT", id: "slanted" });
  d.block("TAGGED", {}, () =>
    d.attribute("NOTE", [0, 0], { value: "A\nB", kind: "paragraph", width: 10, height: 1 }),
  );
  d.insert("TAGGED", [100, 0], { id: "tagged" });
  d.paragraph("ONE\\NTWO", {
    id: "columns",
    at: [0, 60],
    width: 10,
    height: 1,
    columns: { count: 2, height: 4 },
  });
  d.layout("Sheet", { paper: "ARCH D" }, (l) =>
    l.viewport([2, 2], 10, 8, { id: "viewport", center: [20, 20], ratio: 48 }),
  );
  const drawing = d.build();
  const bytes = bytesOf(toDXF(drawing));
  const read = await dxfEditor.read(bytes);

  const line: Line = [
    [200, 0],
    [200, 10],
  ];

  const refusals: [string, RegExp][] = [
    ["hatch", /hatch, which keeps its pattern as MIRRHATCH 0 says/],
    ["slanted", /slanted text/],
    ["tagged", /attribute NOTE is of paragraph text/],
    ["columns", /paragraph text in columns/],
  ];

  for (const [id, why] of refusals) {
    const h = drawing.entities.findIndex((e) => e.id === id);
    const handle = read.model.entities![h]!.handle!;

    for (const kind of ["move", "copy"] as const) {
      const edit = editOf(bytes, [{ kind, handles: [handle], transform: { mirror: line } }]);
      const [diagnostic] = lintEdit(edit, read).filter((x) => x.severity === "error");
      assert.equal(diagnostic?.rule, "edit-mirror", id);
      assert.match(diagnostic!.message, why);
      assert.throws(
        () => editDXF(bytes, edit, read),
        (e: Error) => e instanceof EditError && why.test(e.message),
      );
    }
  }

  const viewport = read.layouts[0]!.viewports.at(-1)!;

  const edit = editOf(bytes, [
    { kind: "move", handles: [viewport.handle!], transform: { mirror: line } },
  ]);

  assert.deepEqual(
    lintEdit(edit, read)
      .filter((x) => x.severity === "error")
      .map((x) => x.rule),
    ["edit-mirror"],
  );
});

test("a mirror across a line of two points very close keeps lengths", async () => {
  const d = createDrawing({ units: "in" });

  d.line([0, 0], [3, 4]);
  const bytes = bytesOf(toDXF(d.build()));
  const before = await dxfEditor.read(bytes);
  const line = before.model.entities?.find((e) => e.kind === "line");

  assert.ok(line !== undefined);

  const edit = editOf(bytes, [
    {
      kind: "move",
      handles: [line.handle!],
      transform: {
        mirror: [
          [0, 0],
          [2e-162, 1.1e-162],
        ],
      },
    },
  ]);

  assert.deepEqual(checkEdit(edit), []);
  const back = await dxfEditor.read(dxfEditor.edit(bytes, edit, before));
  const moved = back.model.entities?.find((e) => e.handle === line.handle);

  assert.ok(moved?.kind === "line");
  assert.ok(
    Math.abs(Math.hypot(moved.to[0] - moved.from[0], moved.to[1] - moved.from[1]) - 5) < 1e-9,
  );
});
