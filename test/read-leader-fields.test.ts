// What `readDXF` reads of a multileader, an old leader and a dimension style beyond their
// geometry: colors, a note's direction and spacing, a leader's hook, a style's fields and what a
// dimension or a leader overrides of its style.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkDrawingRead,
  createDrawing,
  readColor,
  readDXF,
  toDXF,
  type DrawingRead,
  type ReadEntity,
} from "../src/index.ts";
import { markHash } from "../src/edit/marks.ts";

type Group = readonly [number, string | number];

/** A DXF of groups, one per line pair, with CRLF as the leading CAD app writes. */
const dxf = (groups: readonly Group[]): string =>
  groups.map(([code, value]) => `${String(code).padStart(3)}\r\n${value}\r\n`).join("");

const section = (name: string, ...records: (readonly Group[])[]): Group[] => [
  [0, "SECTION"],
  [2, name],
  ...records.flat(),
  [0, "ENDSEC"],
];

const table = (name: string, ...records: (readonly Group[])[]): Group[] => [
  [0, "TABLE"],
  [2, name],
  ...records.flat(),
  [0, "ENDTAB"],
];

/** The 32 bits of a color as a DXF holds them, a signed number. */
const bits = (n: number): number => n | 0;

const tables = section(
  "TABLES",
  table("LTYPE", [
    [0, "LTYPE"],
    [5, "16"],
    [2, "DASHED"],
    [70, 0],
  ]),
  table(
    "BLOCK_RECORD",
    [
      [0, "BLOCK_RECORD"],
      [5, "B1"],
      [2, "_ArchTick"],
    ],
    [
      [0, "BLOCK_RECORD"],
      [5, "B2"],
      [2, "_Dot"],
    ],
  ),
  table("DIMSTYLE", [
    [0, "DIMSTYLE"],
    [105, "1A"],
    [2, "S"],
    [70, 0],
    [45, 0.25],
    [71, 1],
    [72, 0],
    [142, 0.1],
    [170, 1],
    [173, 1],
    [175, 1],
    [176, 5],
    [280, 2],
    [289, 1],
    [342, "B1"],
    [343, "B1"],
    [344, "B2"],
    [345, "16"],
  ]),
);

async function readGroups(...entities: (readonly Group[])[]): Promise<DrawingRead> {
  const read = await readDXF(dxf([...tables, ...section("ENTITIES", ...entities), [0, "EOF"]]), {
    geometry: true,
  });

  assert.deepEqual(checkDrawingRead(JSON.parse(JSON.stringify(read))), []);

  return read;
}

const entities = (read: DrawingRead): readonly ReadEntity[] => read.model.entities ?? [];

/** A multileader with a note and one root of four lines, each line's color as `colors` gives. */
const multileader = (colors: readonly (number | string | undefined)[]): Group[] => [
  [0, "MULTILEADER"],
  [8, "A"],
  [100, "AcDbMLeader"],
  [300, "CONTEXT_DATA{"],
  [40, 2],
  [10, 0],
  [20, 0],
  [30, 0],
  [41, 0.25],
  [140, 0.18],
  [290, 1],
  [304, "NOTE"],
  [11, 0],
  [21, 0],
  [31, 1],
  [12, 5],
  [22, 5],
  [32, 0],
  [13, 0.6],
  [23, 0.8],
  [33, 0],
  [43, 0],
  [45, 1.5],
  [170, 2],
  [90, bits(0xc2123456)],
  [171, 1],
  [302, "LEADER{"],
  [290, 1],
  [291, 1],
  [10, 4],
  [20, 5],
  [30, 0],
  [11, -1],
  [21, 0],
  [31, 0.5],
  [40, 0.5],
  ...colors.flatMap((color, i): Group[] => [
    [304, "LEADER_LINE{"],
    [10, i],
    [20, 0],
    [30, 0],
    [91, i],
    ...(color === undefined ? [] : [[92, color] as const]),
    [305, "}"],
  ]),
  [271, 1],
  [303, "}"],
  [301, "}"],
  [170, 2],
  [91, bits(0xc2ff0000)],
  [341, "16"],
  [171, -2],
  [290, 1],
  [291, 0],
  [92, bits(0xc3000007)],
  [93, bits(0xc1000000)],
];

test("a color is read from the top byte of its 32 bits, and any other top byte is none", () => {
  assert.deepEqual(readColor(0xc0000000), {});
  assert.deepEqual(readColor(0xc1000000), { color: 0 });
  assert.deepEqual(readColor(0xc2123456), { trueColor: 0x123456 });
  assert.deepEqual(readColor(0xc3000005), { color: 5 });
  assert.equal(readColor(0xc5000000), undefined);
  assert.equal(readColor(0xc8000000), undefined);
  // As a signed number, and past what 32 bits hold, which coercion would wrap.
  assert.deepEqual(readColor(0xc3000005 - 2 ** 32), { color: 5 });
  assert.equal(readColor(7516192773), undefined);
  assert.equal(readColor(0xc3000005 + 2 ** 32), undefined);
  assert.equal(readColor(-(2 ** 31) - 1), undefined);
  assert.equal(readColor(0.5), undefined);
});

test("a multileader's color past what 32 bits hold is left out, and a root's colors are one for each shaft", async () => {
  const groups = multileader([7516192773]);
  const [leader] = entities(await readGroups(groups));
  assert.ok(leader?.kind === "multileader");
  assert.deepEqual(leader.roots[0]!.shaftColors, [null]);

  const read = JSON.parse(JSON.stringify(await readGroups(groups)));
  read.model.entities[0].roots[0].shaftColors.push(null);
  assert.deepEqual(checkDrawingRead(read), [
    "model.entities[0].roots[0].shaftColors must hold one item for each of shafts",
  ]);
});

test("a multileader keeps each line's color, its root's flags, its note's direction, spacing and color, and what it states", async () => {
  const read = await readGroups(
    multileader([bits(0xc3000005), undefined, bits(0xc1000000), bits(0xc8000000)]),
  );

  const [leader] = entities(read);
  assert.ok(leader?.kind === "multileader");

  const {
    at: _at,
    direction: _direction,
    landing: _landing,
    shafts: _shafts,
    ...root
  } = leader.roots[0]!;

  assert.deepEqual(root, {
    shaftColors: [{ color: 5 }, null, { color: 0 }, null],
    hasDirection: true,
    vertical: true,
    directionZ: 0.5,
  });

  assert.deepEqual(
    [leader.overallScale, leader.textDirection, leader.lineSpacing, leader.lineSpacingStyle],
    [2, [0.6, 0.8], 1.5, "exactly"],
  );

  assert.deepEqual(leader.textColor, { trueColor: 0x123456 });

  assert.deepEqual(leader.stated, {
    shaft: "curved",
    dogleg: false,
    shaftColor: { trueColor: 0xff0000 },
    shaftLinetype: "DASHED",
    shaftLineweight: -2,
    textColor: { color: 7 },
    blockColor: { color: 0 },
  });
});

test("a multileader's colors that are not whole numbers are left out", async () => {
  const groups = multileader(["red", "1e999", "5.5"]).map(([code, value]): Group =>
    code === 90 ? [90, "blue"] : [code, value],
  );

  const [leader] = entities(await readGroups(groups));
  assert.ok(leader?.kind === "multileader");
  assert.deepEqual(leader.roots[0]?.shaftColors, [null, null, null]);
  assert.equal(leader.textColor, undefined);
});

test("a multileader spelled MLEADER reads as one spelled MULTILEADER", async () => {
  const d = createDrawing();
  d.leaderStyle({ name: "NOTES", textHeight: 0.1, arrowSize: 0.12, landing: 0.2, gap: 0.05 });
  d.leader("NOTE", { style: "NOTES", at: [4, 3], to: [0, 0] });
  const text = toDXF(d.build());
  const old = text.replace(/^( *0\r?\n)MULTILEADER(\r?\n)/gm, "$1MLEADER$2");
  assert.notEqual(old, text);
  const [a, b] = [await readDXF(text, { geometry: true }), await readDXF(old, { geometry: true })];
  const { sha256: _a, bytes: _b, ...left } = a;
  const { sha256: _c, bytes: _d, ...right } = b;
  assert.deepEqual(right, left);
  assert.ok(entities(b).some((e) => e.kind === "multileader"));
  assert.deepEqual({ ...b.unread.entities }, {});
});

test("a dimension style keeps its rounding, units, tolerances, ticks, arrowheads and line", async () => {
  const read = await readGroups();
  const style = read.dimensionStyles.find((s) => s.name === "S");

  assert.deepEqual(
    style && {
      fitOrder: style.fitOrder,
      textJustification: style.textJustification,
      suppressOutsideLines: style.suppressOutsideLines,
      rounding: style.rounding,
      alternateUnits: style.alternateUnits,
      tolerances: style.tolerances,
      limits: style.limits,
      tickSize: style.tickSize,
      separateArrows: style.separateArrows,
      lineColor: style.lineColor,
      arrowheadBlock: style.arrowheadBlock,
      firstArrowheadBlock: style.firstArrowheadBlock,
      secondArrowheadBlock: style.secondArrowheadBlock,
      lineLinetype: style.lineLinetype,
    },
    {
      fitOrder: 1,
      textJustification: 2,
      suppressOutsideLines: 1,
      rounding: 0.25,
      alternateUnits: 1,
      tolerances: 1,
      limits: 0,
      tickSize: 0.1,
      separateArrows: 1,
      lineColor: 5,
      arrowheadBlock: "_ArchTick",
      firstArrowheadBlock: "_ArchTick",
      secondArrowheadBlock: "_Dot",
      lineLinetype: "DASHED",
    },
  );
});

test("a file of R12 names a dimension style's arrowheads by name, and an empty one is closed filled", async () => {
  const read = await readDXF(
    dxf([
      ...section("HEADER", [
        [9, "$ACADVER"],
        [1, "AC1009"],
      ]),
      ...section(
        "TABLES",
        table("DIMSTYLE", [
          [0, "DIMSTYLE"],
          [2, "OLD"],
          [70, 0],
          [5, "ARROW1"],
          [6, ""],
          [7, "DOT"],
        ]),
      ),
      [0, "EOF"],
    ]),
  );

  const style = read.dimensionStyles.find((s) => s.name === "OLD");
  assert.deepEqual(
    [style?.arrowheadBlock, style?.firstArrowheadBlock, style?.secondArrowheadBlock],
    ["ARROW1", undefined, "DOT"],
  );
});

/** The extended data of `ACAD` that overrides a dimension style with these pairs. */
const dstyle = (...pairs: Group[]): Group[] => [
  [1001, "ACAD"],
  [1000, "DSTYLE"],
  [1002, "{"],
  ...pairs,
  [1002, "}"],
];

const dimension = (...more: Group[]): Group[] => [
  [0, "DIMENSION"],
  [8, "A"],
  [70, 32],
  [3, "S"],
  ...more,
];

test("a dimension and a leader keep what they override of their style, by its field", async () => {
  const read = await readGroups(
    dimension(
      ...dstyle(
        [1070, 45],
        [1040, 0.5],
        [1070, 271],
        [1070, 3],
        [1070, 3],
        [1000, "mm"],
        [1070, 345],
        [1005, "16"],
        [1070, 340],
        [1005, "99"],
        [1070, 289],
        [1070, 1],
        [1070, 280],
        [1070, 2],
        [1070, 175],
        [1070, 1],
        // A code the style's fields do not name, a code again, and a value of the wrong type,
        // which ends the list.
        [1070, 288],
        [1070, 1],
        [1070, 45],
        [1040, 0.75],
        [1070, 40],
        [1000, "2"],
        [1070, 142],
        [1040, 0.25],
      ),
    ),
    dimension(),
    [
      [0, "LEADER"],
      [8, "A"],
      [3, "S"],
      [10, 0],
      [20, 0],
      [10, 1],
      [20, 1],
      ...dstyle([1070, 176], [1070, 1]),
    ],
  );

  const [overridden, plain, leader] = entities(read);
  assert.ok(overridden?.kind === "dimension" && plain?.kind === "dimension");
  assert.deepEqual(overridden.overrides, {
    rounding: 0.5,
    precision: 3,
    suffix: "mm",
    lineLinetype: "DASHED",
    fitOrder: 1,
    textJustification: 2,
    suppressOutsideLines: 1,
  });
  assert.equal(plain.overrides, undefined);
  assert.ok(leader?.kind === "leader");
  assert.deepEqual(leader.overrides, { lineColor: 1 });
});

test("an arrowhead's override by the null handle is closed filled, and one by a handle of nothing is left out", async () => {
  const arrows = async (...pairs: Group[]) => {
    const [d] = entities(await readGroups(dimension(...(pairs.length ? dstyle(...pairs) : []))));
    assert.ok(d?.kind === "dimension");

    return d.overrides;
  };

  // The style names a custom arrowhead, `_ArchTick`, which each case is read against.
  assert.equal(await arrows(), undefined);
  assert.deepEqual(await arrows([1070, 342], [1005, "0"], [1070, 343], [1005, "B2"]), {
    arrowheadBlock: "",
    firstArrowheadBlock: "_Dot",
  });
  assert.equal(await arrows([1070, 342], [1005, "FFFF"]), undefined);
});

test("overrides that do not open with DSTYLE and a brace, or that are cut short, keep what they hold whole", async () => {
  const broken = [
    [
      [1001, "ACAD"],
      [1000, "DSTYLE"],
      [1070, 45],
      [1040, 0.5],
    ],
    [
      [1001, "ACAD"],
      [1000, "DSTYLE"],
      [1002, "{"],
      [1070, 45],
    ],
    [
      [1001, "ACAD"],
      [1000, "DSTYLE"],
      [1002, "{"],
      [1070, "x"],
      [1040, 0.5],
      [1070, 41],
      [1040, "1e999"],
      [1070, 142],
      [1040, 0.25],
    ],
  ] satisfies Group[][];

  const read = await readGroups(...broken.map((pairs) => dimension(...pairs)));
  assert.deepEqual(
    entities(read).map((e) => (e.kind === "dimension" ? e.overrides : e.kind)),
    [undefined, undefined, { tickSize: 0.25 }],
  );
});

test("an override list ends at a value of another type than its field's, and at its closing brace", async () => {
  const read = await readGroups(
    // Rounding by a binary chunk, which is no number: the binary chunk may be a stray group and
    // 271 rounding's value, so no pair after it is read.
    dimension(...dstyle([1070, 45], [1004, "0102"], [1070, 271], [1070, 3], [1000, "mm"])),
    // What comes before the stray group is kept.
    dimension(
      ...dstyle([1070, 3], [1000, "mm"], [1070, 45], [1004, "0102"], [1070, 271], [1070, 3]),
    ),
    // A brace for a value ends the list, and what follows it is not an override.
    dimension(
      [1001, "ACAD"],
      [1000, "DSTYLE"],
      [1002, "{"],
      [1070, 45],
      [1002, "}"],
      [1070, 271],
      [1070, 3],
    ),
    // Codes 5 and 342 both name the first arrowhead's block: the first in the list sets it.
    dimension(...dstyle([1070, 5], [1000, "_Dot"], [1070, 342], [1005, "B1"])),
    dimension(...dstyle([1070, 342], [1005, "B1"], [1070, 5], [1000, "_Dot"])),
  );

  assert.deepEqual(
    entities(read).map((e) => (e.kind === "dimension" ? e.overrides : e.kind)),
    [
      undefined,
      { suffix: "mm" },
      undefined,
      { arrowheadBlock: "_Dot" },
      { arrowheadBlock: "_ArchTick" },
    ],
  );
});

test("an old leader keeps its note's type, its hook and the direction of its note", async () => {
  const leader = (...more: Group[]): Group[] => [
    [0, "LEADER"],
    [8, "A"],
    [3, "S"],
    ...more,
    [10, 0],
    [20, 0],
    [10, 1],
    [20, 1],
  ];

  const read = await readGroups(
    leader([73, 0], [74, 0], [75, 1], [211, 0], [221, 1]),
    leader([221, -1]),
    leader(),
  );

  const picked = entities(read).map((e) =>
    e.kind === "leader" ? [e.annotationType, e.hook, e.hookWithHorizontal, e.horizontal] : e.kind,
  );

  assert.deepEqual(picked, [
    [0, true, false, [0, 1]],
    [undefined, undefined, undefined, [1, -1]],
    [undefined, undefined, undefined, undefined],
  ]);
});

test("a multileader's mark hashes what it held before reads kept its colors, flags and note's direction", async () => {
  const [leader] = entities(await readGroups(multileader([bits(0xc3000005)])));
  assert.ok(leader?.kind === "multileader");

  // The same read with each field the gains added taken out, or, where the model needs one, set
  // otherwise.
  const { textColor: _textColor, stated: _stated, ...before } = leader;

  const older: ReadEntity = {
    ...before,
    overallScale: 7,
    textDirection: [0, 1],
    lineSpacing: 3,
    lineSpacingStyle: "at-least",
    roots: leader.roots.map(({ at, direction, landing, shafts }) => ({
      at,
      direction,
      landing,
      shafts,
      shaftColors: [],
    })),
  };

  assert.equal(markHash(leader), markHash(older));
  const block = { name: "B", at: [0, 0] as const, scale: 1, rotation: 0 };
  const withBlock: ReadEntity = { ...leader, block };
  const colored: ReadEntity = { ...leader, block: { ...block, color: 3 } };
  assert.equal(markHash(withBlock), markHash(colored));
});

test("a mark's hash of a multileader, a leader and a dimension is the one made before reads kept their new fields", async () => {
  const read = await readGroups(
    [...multileader([bits(0xc3000005), undefined]), [5, "A1"]],
    [
      [0, "LEADER"],
      [5, "A2"],
      [8, "A"],
      [3, "S"],
      [73, 0],
      [74, 0],
      [75, 1],
      [211, 0],
      [221, 1],
      [10, 0],
      [20, 0],
      [10, 1],
      [20, 1],
      ...dstyle([1070, 176], [1070, 1], [1070, 41], [1040, 0.25]),
    ],
    [
      ...dimension(...dstyle([1070, 45], [1040, 0.5], [1070, 345], [1005, "16"])),
      [5, "A3"],
      [10, 2],
      [20, 3],
      [13, 0],
      [23, 0],
      [14, 4],
      [24, 0],
    ],
  );

  // The hashes a reader that reads none of these fields gives the same groups.
  assert.deepEqual(
    entities(read).map((e) => [e.kind, markHash(e)]),
    [
      ["multileader", "9243c27078ca609976a9d382a7c6425a"],
      ["leader", "f41142619d5e9e0cc0070c8e16757772"],
      ["dimension", "a24df494ddcbcd00e3179b91860ee17c"],
    ],
  );
  assert.ok(entities(read).every((e) => e.kind === "multileader" || "overrides" in e));
});
