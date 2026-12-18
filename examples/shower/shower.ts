/**
 * Recessed shower. Nominal drawing units are inches.
 * X = 0 at the rear edge of the recess. Y = 0 at the surrounding slab.
 * Keep the primary section and its annotation within one model-space copy window.
 */
import { isNumber } from "../../src/guards.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { lint, toDXF, toPDF, createDrawing, measureText, fromPaper } from "../../src/index.ts";
import { strict as check } from "node:assert";

type Pt = readonly [number, number];

type Ink = 7 | 250 | 251 | 252 | 253 | 254 | 255;

type Side = "left" | "right";

const geom = {
  // Recess dimensions between concrete faces.
  length: 84,
  width: 48,
  recess: 6,
  // Nominal coordination values. Recheck finish build-up, drain and sill on every project.
  bathBuild: 0.5,
  drop: 3,
  wallTile: 0.375,
  bond: 0.125,
  wallFloat: 0.75,
  capWidth: 6,
  capFall: 0.125,
  capThickness: 0.625,
  sillPocket: 1,
  panTurn: 5,
  jambReturn: 2,
  slope: 0.375,
  preSlope: 0.25,
  levelingBase: 1.5,
  glass: 0.375,
  pipeOD: 2.375,
  pipeWall: 0.154,
  edgeWidth: 8,
  edgeDepth: 8,
  // Changing the leg length also updates the two grade targets at the seat.
  seatSymbolDepth: 16,
  doorSymbol: 30,
};

// Use a 1/4 in mosaic here to retain at least 1/8 in of upper barrel adjustment.
const clamp = {
  opening: 4.5,
  flange: 5.9,
  grate: 4.26,
  depth: 2.95,
  mosaic: 0.25,
  liner: 0.04,
  topBed: 1.5,
};

// The top of the fleece is the nominal sheet datum for the bonded option.
const bonded = {
  opening: 4,
  flange: 11 + 13 / 16,
  grate: 101.3 / 25.4,
  depth: 3 + 15 / 16,
  mosaic: 0.375,
  liner: 0,
  topBed: 0,
};

const black = 7,
  ink = 7,
  outline = 7,
  gray = 252,
  medium = 252;

const plot = 8,
  h = fromPaper(1 / 8, "in", { units: "in", ratio: plot });

const nstyle = "Arial",
  titleStyle = "Baskerville",
  dimstyle = "SH IN 8";

const names = ["SH-01", "SH-02"];

const layers = {
  cut: "MAIN",
  mat: "S-HATCH",
  wall: "S-WALL",
  mud: "S-MORTAR",
  tile: "S-TILE",
  thin: "S-BOND",
  glass: "S-GLASS",
  seals: "S-JOINT",
  metal: "P-DRAIN",
  water: "P-WTRP",
  pipe: "P-SANR",
  dim: "S-dim",
  note: "MAIN - TEXT",
  guide: "CALL OUTS",
  slope: "Callouts-Slope",
  plan: "S-PLAN",
  title: "TITLE",
  scale: "SCALE TEXT",
  crop: "Construction Lines",
  vapor: "S-VAPOR",
  earth: "S-EARTH",
  an: "S-NOTES",
  paper: "DETAIL",
  grid: "DETAIL BORDER",
  wwf: "S-WWF",
  steel: "S-REBAR",
  grades: "P-SPOT",
};

type Key = keyof typeof layers;

export function makeShower(surface: boolean) {
  const g = geom,
    p = surface ? bonded : clamp;

  const id = surface ? names[1]! : names[0]!;
  // The three tabs in each file are a self-contained group within the six-sheet proof.
  const tabs = surface ? (["P-4", "P-5", "P-6"] as const) : (["P-1", "P-2", "P-3"] as const);
  const [sectionNo, detailNo, planNo] = tabs;

  const [sectionTag, drainTag, sillTag, planTag] = surface
    ? (["B", "E", "F", "H"] as const)
    : (["A", "C", "D", "G"] as const);

  const d = createDrawing({ units: "in", linetypeScale: 1 });

  const X = g.width / 2,
    Y = -g.recess,
    F = g.bathBuild,
    D = F - g.drop;

  // L is top of liner below the nominal mud bed. The clamping flange sits 40 mil lower.
  const L = D - p.mosaic - g.bond - p.topBed;

  const r = p.grate / 2,
    f = p.flange / 2,
    w = g.width,
    b = g.bond,
    t = g.wallTile,
    mosaic = p.mosaic;

  const wall = g.wallFloat + t + b,
    lip = w - wall,
    dry = lip + g.capWidth,
    pane = lip + g.capWidth / 2;

  const slope = g.slope / 12,
    pitch = g.capFall / g.capWidth,
    end = 62;

  const top = (x: number) => D + Math.max(0, Math.abs(x - X) - r) * slope;
  const bed = (x: number) => top(x) - b - mosaic;

  const pan = (x: number) =>
    surface ? bed(x) : L + (Math.max(0, Math.abs(x - X) - f) * g.preSlope) / 12;

  const curb = (x: number) => F + (x - dry) * pitch;
  const seat = (x: number) => curb(x) - F - g.sillPocket;
  const sillWP = (x: number) => (surface ? curb(x) - g.capThickness - b : seat(x));

  const pipe = g.pipeOD / 2,
    bore = pipe - g.pipeWall;

  // The outer rim is the datum for the body depth.
  const collarBase = surface ? pan(X + f) : L - p.liner;
  const hubR = surface ? (2 + 45 / 64) / 2 : 1.51;

  const x0 = X - p.opening / 2,
    x1 = X + p.opening / 2;

  const halfDiag = Math.hypot(g.length / 2 - r, g.width / 2 - r);
  check.equal(2 * X, g.width);
  check.ok(g.slope >= 0.25 && g.slope <= 0.5 && g.drop - g.capFall >= 2 && g.drop <= 9);
  check.ok(g.panTurn >= 2 && g.jambReturn >= 2 && p.opening <= 5);
  check.ok(collarBase > Y);

  if (!surface) {
    const assemblyHeight = D - collarBase + p.depth;
    check.ok(
      assemblyHeight >= 3.75 && assemblyHeight <= 5 - 1 / 8,
      "Dry-fit the tile and barrel. Allow at least 1/8 in of upward adjustment on this template.",
    );
  }

  check.equal(g.capWidth * (0.25 / 12), g.capFall);
  check.equal(g.sillPocket + g.bathBuild, g.capThickness + g.bond + g.wallFloat);
  check.ok(g.preSlope >= 0.25 && g.preSlope <= g.slope);

  if (surface) check.ok(D - b - mosaic + halfDiag * slope - (Y + g.levelingBase) <= 3);

  const defs: [Key, number, number, boolean?][] = [
    ["cut", 7, 0.25],
    ["mat", 252, 0.13],
    ["wall", 7, 0.2],
    ["mud", 7, 0.18],
    ["tile", 7, 0.18],
    ["thin", 252, 0.13],
    ["glass", 7, 0.2],
    ["seals", 7, 0.2],
    ["metal", 7, 0.2],
    ["water", 7, 0.5],
    ["pipe", 7, 0.25],
    ["dim", 7, 0.18],
    ["note", 7, 0.18],
    ["guide", 7, 0.13],
    ["slope", 7, 0.18],
    ["crop", 30, 0.13, false],
    ["plan", 7, 0.2],
    ["title", 7, 0.25],
    ["scale", 7, 0.18],
    ["grid", 7, 0.35],
    ["vapor", 7, 0.25],
    ["earth", 252, 0.13],
    ["an", 7, 0.18],
    ["paper", 7, 0.18],
    ["wwf", 7, 0.18],
    ["steel", 7, 0.25],
    ["grades", 7, 0.18],
  ];

  for (const [l, color, lw, print] of defs)
    d.layer(layers[l], { color, lineweight: lw, ...(print === false && { plot: false }) });
  d.textStyle({ name: nstyle, font: "Arial" });
  d.textStyle({ name: titleStyle, font: "Baskerville Old Face" });

  for (const [name, ratio, units] of [
    [dimstyle, 8, "decimal"],
    ["SH IN 12", 12, "decimal"],
    ["SH PLAN 48", 8, "architectural"],
  ] as const)
    d.dimensionStyle({
      name,
      textStyle: nstyle,
      scale: ratio,
      textHeight: 0.125,
      arrowSize: 0.09375,
      arrowhead: "architectural-tick",
      extensionOffset: 0.078125,
      extensionBeyond: 0.078125,
      textGap: 0.03125,
      textPlacement: "centered",
      measurementScale: units === "architectural" ? 6 : 1,
      units,
      precision: units === "decimal" ? 0 : 1,
      ...(units === "decimal" && { suffix: '"' }),
      dimensionLineweight: 0.18,
      extensionLineweight: 0.18,
    });
  // Real section lengths for the 1:2 enlargement dimensions, expressed on paper.
  const bigStyle = "SH DETAIL 2";
  d.dimensionStyle({
    name: bigStyle,
    textStyle: nstyle,
    scale: 1,
    textHeight: 0.125,
    arrowSize: 0.09375,
    arrowhead: "architectural-tick",
    extensionOffset: 0.078125,
    extensionBeyond: 0.078125,
    textGap: 0.03125,
    textPlacement: "centered",
    measurementScale: 2,
    units: "architectural",
    precision: 2,
    dimensionLineweight: 0.18,
    extensionLineweight: 0.18,
  });

  for (const s of ["left", "right"] as const) {
    for (const ratio of [8, 1, 12] as const) {
      d.leaderStyle({
        name: "SH " + s.toUpperCase() + " " + ratio,
        textStyle: nstyle,
        scale: ratio,
        textHeight: 1 / 8,
        arrowSize: 0.09375,
        landing: 0.125,
        gap: 3 / 64,
        attachment: s === "left" ? "last-line" : "first-line",
      });
    }
  }

  d.patterns(`*CONCRETE2, Concrete
50.0,0,0,0.389619973,0.471831578,0.06,-0.66
355,0,0,0.412975034,0.589789472,0.048,-0.528
100.451444743,0.047817346,-0.004183476,0.153458872,0.555181389,0.050992154,-0.560913689
46.1842,0,0.16,0.584429959,0.707747366,0.09,-0.99
351.1842,0,0.16,0.619462551,0.884684208,0.072,-0.792
96.635644743,0.071149403,0.148965399,0.230188308,0.832772083,0.07648823,-0.841370534
21.0,0.08,0.12,0.389619973,0.471831578,0.06,-0.66
326,0.08,0.12,0.412975034,0.589789472,0.048,-0.528
71.451444743,0.119793803,0.093158741,0.153458872,0.555181389,0.050992154,-0.560913689
37.5,0,0,0.16984,0.20536,0,-0.5216,0,-0.536,0,-0.53
7.5,0,0,0.24984,0.28536,0,-0.3056,0,-0.5096,0,-0.202
327.5,-0.1784,0,0.369872,0.21424,0,-0.2,0,-0.624,0,-0.828
317.5,-0.2584,0,0.289872,0.37424,0,-0.26,0,-0.4144,0,-0.588
*EARTH1, Earth
0,0,0,0.25,0.25,0.25,-0.25
0,0,0.09375,0.25,0.25,0.25,-0.25
0,0,0.1875,0.25,0.25,0.25,-0.25
90,0.03125,0.21875,0.25,0.25,0.25,-0.25
90,0.125,0.21875,0.25,0.25,0.25,-0.25
90,0.21875,0.21875,0.25,0.25,0.25,-0.25
*SH-SAND, Granular mortar
12,0,0,.18,.18,.02,-.36
76,.095,.06,.45,.39,.04,-.37,.02,-.4
*SH-DASH, Bonded fill
0,0,0,.34,.27,.21,-.47
*SH-MESH, Galvanized expanded metal
33,0,0,0,.125
147,0,0,0,.125
`);
  const layer = (k: Key, fn: () => void) => d.layer(layers[k], {}, fn);

  const pl = (
    k: Key,
    pts: readonly Pt[],
    c: Ink = black,
    lw?: number,
    closed = false,
    width?: number,
  ) =>
    layer(k, () =>
      d.polyline(pts, closed, {
        ...(c !== 7 && { color: c }),
        ...(lw && { lineweight: lw }),
        ...(width && { width }),
      }),
    );

  const ln = (k: Key, a: Pt, e: Pt, c: Ink = black, lw?: number) =>
    layer(k, () => d.line(a, e, { ...(c !== 7 && { color: c }), ...(lw && { lineweight: lw }) }));

  const poly = (k: Key, pts: readonly Pt[], c: Ink = black, lw?: number) => pl(k, pts, c, lw, true);

  const fill = (k: Key, pts: readonly Pt[], c: Ink) =>
    layer(k, () => d.hatch(pts, { ...(c !== 7 && { color: c }) }));

  const box = (x: number, y: number, u: number, v: number): Pt[] => [
    [x, y],
    [u, y],
    [u, v],
    [x, v],
  ];

  const solid = (k: Key, pts: readonly Pt[], tone: Ink, c: Ink = black, lw?: number) => {
    fill(k, pts, tone);
    poly(k, pts, c, lw);
  };

  const pat = (
    k: Key,
    pts: readonly Pt[],
    pattern: string | number,
    angle = 45,
    c: Ink = medium,
    scale = 1,
  ) =>
    layer(k, () =>
      d.hatch(pts, {
        ...(c !== 7 && { color: c }),
        pattern: isNumber(pattern) ? { spacing: pattern, angle } : { name: pattern, scale, angle },
      }),
    );

  const circ = (k: Key, at: Pt, rad: number, c: Ink = black, lw?: number) =>
    layer(k, () =>
      d.circle(at, rad, { ...(c !== 7 && { color: c }), ...(lw && { lineweight: lw }) }),
    );

  function txt(
    k: Key,
    x: number,
    y: number,
    s: string,
    sz = h,
    a: "left" | "center" | "right" = "left",
    c: Ink = black,
    rot = 0,
  ) {
    layer(k, () =>
      d.text([x, y], s, {
        height: sz,
        align: a,
        style: nstyle,
        ...(c !== 7 && { color: c }),
        rotation: rot,
      }),
    );
  }

  function label(at: Pt, to: Pt, s: string, side: Side = "right", paper = false) {
    layer(paper ? "paper" : "note", () =>
      d.leader(s.split("|"), {
        style: "SH " + side.toUpperCase() + " " + (paper ? 1 : 8),
        at,
        to,
        side,
      }),
    );
  }

  function dim(a: Pt, e: Pt, at: Pt, y = false, add = "<>") {
    layer("dim", () =>
      d.linearDimension(a, e, at, {
        style: dimstyle,
        along: y ? "y" : "x",
        ...(add !== "<>" && { text: add }),
      }),
    );
  }

  function dash(k: Key, a: Pt, e: Pt, step = 0.6, run = 0.33, c: Ink = gray, lw = 0.13) {
    const len = Math.hypot(e[0] - a[0], e[1] - a[1]);

    const at = (u: number): Pt => [
      a[0] + (u / len) * (e[0] - a[0]),
      a[1] + (u / len) * (e[1] - a[1]),
    ];

    for (let i = 0; i < len - 0.0001; i += step) ln(k, at(i), at(Math.min(i + run, len)), c, lw);
  }

  function wp(pts: Pt[]) {
    pl("water", pts, black, 0.5);
  }

  function joint(x: number, y: number, dx: number, dy: number) {
    fill("seals", box(x, y, x + dx, y + dy), ink);
  }

  // The foundation runs beyond the section break. Size and steel per structural drawings.
  const bottom = Y - 3.5,
    wallCut = 27.5;

  const breakH = (x: number, y: number): Pt[] => [
    [x - 0.9, y],
    [x - 0.55, y],
    [x - 0.22, y + 0.91],
    [x + 0.24, y - 0.91],
    [x + 0.51, y],
    [x + 0.9, y],
  ];

  const breakV = (x: number, y: number): Pt[] => [
    [x, y + 0.91],
    [x, y + 0.5],
    [x + 0.94, y + 0.19],
    [x - 0.94, y - 0.21],
    [x, y - 0.5],
    [x, y - 0.91],
  ];

  const bottomL: Pt[] = [
    [x0, bottom],
    [1.5, bottom],
    [0, -11],
    [0, -14],
    ...breakH(-3.82, -14).reverse(),
    [-7.625, -14],
  ];

  const slabL: Pt[] = [[-7.625, 0], [0, 0], [0, Y], [x0, Y], ...bottomL];

  // Coordination proposal only. Maintain full plan width, including under the dry edge.
  // No as-built bar coordinates or authority to rout an existing slab are implied.
  const toe = w + g.edgeWidth,
    rampEnd = toe + 4.5;

  const bar: Pt = [w + g.edgeWidth / 2, -5.5];
  check.ok(seat(w) - bottom >= g.edgeDepth && rampEnd < end && dry < toe);

  const slabR: Pt[] = [
    [x1, Y],
    [w, Y],
    [w, seat(w)],
    [dry, seat(dry)],
    [dry, 0],
    [end, 0],
    ...breakV(end, -1.84),
    [end, -3.5],
    [rampEnd, -3.5],
    [toe, bottom],
    [x1, bottom],
  ];

  const leftSoil: Pt[] = [
    [0.17, -14],
    [0.17, -11.07],
    [1.57, bottom - 0.17],
    [x0, bottom - 0.17],
    [x0, bottom - 3.86],
    [2.4, bottom - 3.86],
    [1.6, -14.8],
  ];

  const rightSoil: Pt[] = [
    [x1, bottom - 0.17],
    [toe + 0.085, bottom - 0.17],
    [rampEnd + 0.085, -3.67],
    [end, -3.67],
    [end, -6.0],
    [58, bottom - 3.86],
    [x1, bottom - 3.86],
  ];

  for (const pts of [leftSoil, rightSoil]) pat("earth", pts, "EARTH1", 0, gray, 7.5);
  pl("vapor", leftSoil.slice(0, 4), ink, 0.25);
  pl("vapor", rightSoil.slice(0, 4), ink, 0.25);

  for (const q of [slabL, slabR]) {
    pat("mat", q, "CONCRETE2", 0, gray, 7.5);
    poly("cut", q, ink, 0.25);
  }

  // #5 in cut, drawn at nominal diameter. Position and cover by structural EOR.
  circ("steel", bar, 5 / 16, ink, 0.18);

  const points: Pt[] = Array.from({ length: 32 }, (_, i) => [
    bar[0] + (5 / 16) * Math.cos((i * Math.PI) / 16),
    bar[1] + (5 / 16) * Math.sin((i * Math.PI) / 16),
  ]);

  fill("steel", points, ink);

  // Its placement, development and extent are controlled by the structural design.
  const meshSymbol = (x: number, y: number) => {
    ln("wwf", [x - 0.26, y - 0.38], [x + 0.26, y + 0.38], ink, 0.18);
    ln("wwf", [x - 0.26, y + 0.38], [x + 0.26, y - 0.38], ink, 0.18);
  };

  for (const x of [3, 9, 15, 21, 27, 33, 39, 45]) meshSymbol(x, Y - 1.75);
  meshSymbol(59.5, -1.75);
  ln("cut", [end, 0.5], [end, 1.68], ink, 0.2);
  ln("cut", [end, -3.5], [end, -6.25], ink, 0.2);
  ln("cut", [-7.625, -14], [-8.85, -14], ink, 0.2);
  ln("cut", [0, -14], [1, -14], ink, 0.2);
  // Eight-inch masonry in section. Only the face shells and bedding are cut.
  const faceShell = 1.25;

  for (const faceX of [-7.625, -faceShell]) {
    for (let j = 0; j < 4; j++) {
      const lo = j * 8,
        hi = Math.min(lo + 8, wallCut);

      pat("wall", box(faceX, lo + 0.375, faceX + faceShell, hi), "SH-SAND", 0, gray, 1.65);
      poly("wall", box(faceX, lo + 0.375, faceX + faceShell, hi), black, 0.2);
      poly("wall", box(faceX, lo, faceX + faceShell, lo + 0.375), black, 0.15);
    }
  }

  ln("wall", [-6.375, 0], [-1.25, 0], gray, 0.13);

  for (let j = 1; j <= 3; j++) {
    ln("wall", [-6.375, j * 8], [-1.25, j * 8], gray, 0.13);
    ln("wall", [-6.375, j * 8 + 0.375], [-1.25, j * 8 + 0.375], gray, 0.13);
  }

  pl("cut", [[-8.93, wallCut], ...breakH(-3.75, wallCut), [2.42, wallCut]], ink, 0.2);

  const fw = g.wallFloat,
    leveling = Y + g.levelingBase;

  const wallBase = surface ? leveling : pan(fw) + 0.28;
  const sub = box(0, wallBase, fw, wallCut);
  pat("mud", sub, "SH-SAND", 5, medium);
  poly("mud", sub, outline, 0.2);

  if (!surface) {
    const wrb = 0.135;
    pl(
      "thin",
      [
        [wrb, wallCut],
        [wrb, 1.8],
      ],
      gray,
      0.25,
    );
    pat("metal", box(0.26, wallBase + 0.15, 0.42, wallCut), "SH-MESH", 0, gray);
  }

  const wallEnd = top(wall) + 0.125;
  const backing = box(fw, wallEnd, fw + b, wallCut);
  poly("thin", backing, gray, 0.13);

  for (const [a, v] of [
    [wallEnd, 10.04],
    [10.13, 22.04],
    [22.13, wallCut],
  ] as const) {
    const q = box(fw + b, a, wall, v);
    poly("tile", q, black, 0.25);
  }

  ln("tile", [wall, wallEnd], [wall, wallCut], black, 0.35);

  // Mortar bed and the two independent drains. All slopes use actual horizontal run.
  const floorL = wall + 0.125,
    floorR = lip - 0.125;

  const shelfTop = (x: number) => curb(x) - g.capThickness - b;

  for (const sign of [-1, 1]) {
    const x = (u: number) => X + sign * u;

    const rough = sign < 0 ? 0 : w,
      limit = sign < 0 ? fw : w - fw,
      finish = sign < 0 ? floorL : floorR;

    const rim = x(f),
      cut = x(p.opening / 2),
      sink = x(r);

    const base = surface ? leveling : Y;

    if (surface) {
      const q = box(rough, Y, cut, leveling);
      pat("mud", q, "SH-DASH", 0, medium);
      poly("mud", q, ink, 0.18);

      // Dry-pack closes the box-out around a clearance form for the actual hub.
      // The form clearance is schematic. 4" is the coordinated slab opening before filling.
      const around: Pt[] = [
        [cut, leveling],
        [x(hubR), leveling],
        [x(hubR), Y],
        [x(hubR + 0.16), Y],
        [x(hubR + 0.16), bottom],
        [cut, bottom],
      ];

      pat("mud", around, 0.23, sign * 47, medium);
      poly("mud", around, ink, 0.15);
    }

    const sp: Pt[] = surface
      ? [
          [limit, base],
          [x(hubR), base],
          [x(hubR), L - 1.39],
          [x(2.48), L - 0.3],
          [x(f - 0.6), pan(rim) - 0.18],
          [rim, pan(rim) - 0.155],
          [rim, pan(rim)],
          [limit, pan(limit)],
        ]
      : [
          [rough, base],
          [x(hubR), base],
          [x(hubR), collarBase - 1.05],
          [x(1.85), collarBase - 0.37],
          [rim, collarBase - 0.2],
          [rim, collarBase],
          [rough, pan(rough) - p.liner],
        ];

    pat("mud", sp, surface ? "SH-SAND" : 0.45, surface ? 7 : sign * 55, medium);
    poly("mud", sp, ink, 0.18);

    if (!surface) {
      const weep = x(f + 0.47);

      const upper: Pt[] = [
        [limit, pan(limit)],
        [weep, pan(weep)],
        [x(f + 0.1), L + 0.64],
        [x(1.47), L + 0.78],
        [x(1.47), D - 0.3],
        [sink, D - 0.3],
        [sink, bed(sink)],
        [limit, bed(limit)],
      ];

      pat("mud", upper, "SH-SAND", 0, medium);
      poly("mud", upper, outline, 0.18);
      const u = (loc: number) => (bed(loc) + pan(loc)) / 2;
      ln("metal", [limit, u(limit)], [weep, u(weep)], gray, 0.13);

      for (let a = 4.15; a < Math.abs(limit - X) - 0.2; a += 2)
        circ("metal", [x(a), u(x(a))], 0.04, gray, 0.13);

      const pebbles = [
        [2.8, 0.28, 0.086],
        [3.02, 0.17, 0.088],
        [3.22, 0.1, 0.064],
        [2.98, 0.41, 0.102],
        [2.69, 0.46, 0.082],
        [2.49, 0.53, 0.075],
        [3.13, 0.3, 0.059],
        [2.84, 0.56, 0.067],
        [2.32, 0.535, 0.06],
        [2.79, 0.092, 0.055],
        [2.17, 0.53, 0.086],
        [1.89, 0.56, 0.093],
        [1.64, 0.6, 0.116],
        [1.67, 0.4, 0.052],
        [2.4, 0.39, 0.073],
      ] as const;

      for (const [a, v, rr] of pebbles) circ("metal", [x(a), L + v], rr, ink, 0.15);
    }

    // Setting bed and tumbled mosaic, drafted at the grout plane.
    const bondPts: Pt[] = [
      [finish, bed(finish)],
      [sink, bed(sink)],
      [sink, top(sink) - mosaic],
      [finish, top(finish) - mosaic],
    ];

    poly("thin", bondPts, ink, 0.13);
    const count = Math.round((Math.abs(finish - X) - r) / 1.15);
    const increment = (Math.abs(finish - X) - r) / count;
    let run = r;

    for (let unit = 0; unit < count; unit++) {
      const a = x(run + 0.042),
        e = x(run + increment - 0.042);

      const q: Pt[] = [
        [a, top(a) - mosaic],
        [e, top(e) - mosaic],
        [e, top(e)],
        [a, top(a)],
      ];

      layer("tile", () => d.polyline(q, true, { radius: 0.035, color: ink, lineweight: 0.18 }));
      run += increment;
    }

    ln("tile", [finish, top(finish)], [sink, top(sink)], black, 0.3);
  }

  // Section through the assembly. Internal fillets and grate ports are diagrammatic.
  const pipeTop = collarBase - p.depth + 1.25,
    pipeFoot = -14.42;

  for (const sign of [-1, 1]) {
    const x = (u: number) => X + sign * u;

    const a = x(pipe),
      v = x(bore);

    const side: Pt[] = [
      [a, pipeTop],
      [a, pipeFoot],
      [v, pipeFoot],
      [v, pipeTop],
    ];

    pat("pipe", side, 0.19, 45, medium);
    pl("pipe", side, black, 0.25);
    const bottom = collarBase - p.depth;
    const R = hubR;

    const hub: Pt[] = [
      [x(pipe), pipeTop],
      [x(pipe), bottom],
      [x(R), bottom],
      [x(R), surface ? L - 1.39 : collarBase - 1.05],
    ];

    if (surface) {
      const upper = pan(x(f));
      hub.push(
        [x(2.48), L - 0.3],
        [x(f - 0.6), upper - 0.18],
        [x(f), upper - 0.155],
        [x(f), upper],
        [x(r + 0.27), pan(x(r + 0.27))],
        [x(r + 0.18), L - 0.255],
        [x(1.115), L - 1.23],
        [x(bore), L - 1.36],
        [x(bore), pipeTop],
      );
    } else {
      hub.push(
        [x(1.85), collarBase - 0.37],
        [x(f), collarBase - 0.2],
        [x(f), collarBase],
        [x(1.38), collarBase],
        [x(bore), collarBase - 0.95],
        [x(bore), pipeTop],
      );
    }

    solid("metal", hub, 254, black, 0.25);

    if (surface) {
      const ring: Pt[] = [
        [x(r - 0.18), D - 0.087],
        [x(r - 0.18), D - 0.31],
        [x(1.73), D - 0.45],
        [x(1.58), D - 0.7],
        [x(1.46), D - 0.7],
        [x(1.55), D - 0.4],
        [x(1.55), D - 0.087],
      ];

      solid("metal", ring, 253, ink, 0.18);
      solid(
        "metal",
        [
          [x(1.815), D - 0.315],
          [x(1.745), D - 0.444],
          [x(1.68), D - 0.565],
          [x(1.825), D - 0.565],
          [x(2.2), D - 0.493],
          [x(2.2), D - 0.408],
          [x(1.919), D - 0.408],
          [x(1.919), D - 0.315],
        ],
        254,
        ink,
        0.18,
      );
    } else {
      const wallPart: Pt[] = [
        [x(1.2), D - 0.33],
        [x(1.2), L + 0.28],
        [x(1.015), L + 0.28],
        [x(1.015), D - 0.36],
        [x(1.47), D - 0.087],
        [x(r - 0.18), D - 0.087],
        [x(r - 0.18), D - 0.302],
        [x(1.46), D - 0.302],
      ];

      solid("metal", wallPart, 254, black, 0.2);

      const collar: Pt[] = [
        [x(1.24), L + 0.072],
        [x(1.79), L + 0.072],
        [x(1.84), L + 0.02],
        [x(2.26), L + 0.02],
        [x(2.31), L + 0.072],
        [x(2.66), L + 0.072],
        [x(2.66), L + 0.27],
        [x(1.63), L + 0.27],
        [x(1.47), L + 0.44],
        [x(1.47), L + 0.98],
        [x(1.24), L + 0.98],
      ];

      solid("metal", collar, 253, black, 0.18);

      for (let j = 0; j < 8; j++) {
        let y = L + 0.3 + j / 11.5;
        pl(
          "metal",
          [
            [x(1.195), y],
            [x(1.267), y + 0.04],
            [x(1.195), y + 0.084],
          ],
          gray,
          0.13,
        );
      }

      const bolt = box(x(1.98), L - 0.27, x(2.12), L + 0.305);
      solid("metal", bolt, 251, ink, 0.15);
      solid("metal", box(x(1.885), L + 0.27, x(2.215), L + 0.413), 251, ink, 0.13);
      circ("seals", [x(1.59), collarBase - 0.052], 0.054, black, 0.25);
    }

    // Grate rim, centered with the tile opening.
    solid(
      "metal",
      [
        [x(r), D],
        [x(r), D - 0.315],
        [x(r - 0.18), D - 0.315],
        [x(r - 0.18), D - 0.105],
        [x(r - 0.25), D - 0.105],
        [x(r - 0.25), D],
      ],
      ink,
      black,
      0.18,
    );
  }

  const grateSegments = 9,
    slit = 0.135;

  for (let i = 0; i < grateSegments; i++) {
    const step = (p.grate - 0.5) / grateSegments;
    const a = X - r + 0.25 + i * step;
    solid(
      "metal",
      box(
        a + (i === 0 ? 0 : slit / 2),
        D - 0.088,
        a + step - (i === grateSegments - 1 ? 0 : slit / 2),
        D,
      ),
      ink,
      black,
      0.13,
    );
  }

  layer("pipe", () =>
    d.polyline(
      [
        [X - pipe, pipeFoot],
        [X, pipeFoot],
        [X + pipe, pipeFoot],
      ],
      false,
      { bulges: [-0.36, 0.36], color: black, lineweight: 0.2 },
    ),
  );

  // Concrete return, pitched mortar cap support, dry-side movement joint.
  const topEdge = top(lip) + 0.125,
    base = surface ? leveling : pan(w - fw) + 0.09;

  const float: Pt[] = [
    [w - fw, base],
    [w, base],
    [w, seat(w)],
    [dry, seat(dry)],
    [dry, shelfTop(dry)],
    [w - fw, shelfTop(w - fw)],
  ];

  pat("mud", float, "SH-SAND", 0, gray);
  poly("mud", float, ink, 0.2);

  if (!surface) {
    const mesh: Pt[] = [
      [w - 0.38, base + 0.15],
      [w - 0.38, seat(w) + 0.33],
      [dry - 0.22, seat(dry) + 0.33],
      [dry - 0.22, seat(dry) + 0.51],
      [w - 0.56, seat(w) + 0.51],
      [w - 0.56, base + 0.15],
    ];

    pat("metal", mesh, "SH-MESH", 0, gray);
    poly("metal", mesh, gray, 0.13);
  }

  const endTile = curb(lip) - g.capThickness - 0.085;
  const face = box(lip, topEdge, lip + t, endTile);
  poly("tile", face, black, 0.2);
  const faceBond = box(lip + t, topEdge, w - fw, shelfTop(w - fw));
  poly("thin", faceBond, gray, 0.13);
  const underside = (x: number) => curb(x) - g.capThickness;

  const q: Pt[] = [
    [w - fw, shelfTop(w - fw)],
    [dry, shelfTop(dry)],
    [dry, underside(dry)],
    [w - fw, underside(w - fw)],
  ];

  poly("thin", q, gray, 0.13);

  const slabCap: Pt[] = [
    [lip, underside(lip)],
    [dry, underside(dry)],
    [dry, F],
    [lip, curb(lip)],
  ];

  pat("tile", slabCap, 0.4, 45, medium);
  poly("tile", slabCap, black, 0.3);

  const bathTile = box(dry + 0.15, b, end, F),
    bathMortar = box(dry + 0.15, 0, end, b);

  poly("thin", bathMortar, ink, 0.15);
  poly("tile", bathTile, ink, 0.2);
  ln("tile", [dry + 0.15, F], [end, F], black, 0.35);
  joint(dry, F, 0.15, -0.21);
  circ("seals", [dry + 0.075, F - 0.293], 0.073, gray, 0.13);
  joint(lip, endTile, t, 0.085);

  // Pack the returns to support the edge tile. Leave the soft joint ungrouted.
  for (const s of [-1, 1]) {
    const outer = s < 0 ? 0 : w,
      face = s < 0 ? wall : lip,
      stop = s < 0 ? floorL : floorR,
      back = s < 0 ? fw : w - fw;

    const h0 = top(face),
      h1 = bed(back);

    const pack: Pt[] = [
      [back, h1],
      [stop, bed(stop)],
      [stop, h0 - 0.175],
      [face, h0 - 0.175],
      [face, h0 + 0.125],
      [back, h0 + 0.125],
    ];

    pat("mud", pack, "SH-SAND", 7, medium);
    pl("mud", pack, gray, 0.13);

    if (!surface) {
      const gap: Pt[] = [
        [outer, pan(outer)],
        [back, pan(back)],
        [back, s === -1 ? wallBase : base],
        [outer, s === -1 ? wallBase : base],
      ];

      pat("mud", gap, "SH-SAND", 0, medium);
    }

    const bead: Pt[] = [
      [face, h0 + 0.125],
      [stop, h0],
      [stop, h0 - 0.14],
      [face, h0 - 0.14],
    ];

    fill("seals", bead, ink);
    circ("seals", [(face + stop) / 2, h0 - 0.19], 0.052, gray, 0.13);
  }

  // Sheet membrane is a heavy line. Do not measure its plotted width.
  if (surface) {
    wp([
      [fw, wallCut],
      [fw, bed(fw)],
      [X - r - 0.19, bed(X - r - 0.19)],
    ]);
    wp([
      [X + r + 0.19, bed(X + r + 0.19)],
      [w - fw, bed(w - fw)],
      [w - fw, sillWP(w - fw)],
      [dry, sillWP(dry)],
      [dry, 0],
      [dry + 3, 0],
    ]);
  } else {
    wp([
      [0, F + g.panTurn],
      [0, pan(0)],
      [X - f, L],
      [X - 1.38, L],
    ]);
    wp([
      [X + 1.38, L],
      [X + f, L],
      [w, pan(w)],
      [w, seat(w)],
      [dry, seat(dry)],
      [dry, 0],
    ]);
  }

  const gTop = 23.4,
    gBottom = curb(pane) + 0.135;

  solid("glass", box(pane - g.glass / 2, gBottom, pane + g.glass / 2, gTop), 255, ink, 0.18);

  for (const y of [4.2, 15.9]) {
    for (let i = 0; i < 3; i++)
      ln("glass", [pane - 0.18, y + i * 0.23], [pane + 0.18, y + i * 0.23 + 0.35], gray, 0.15);
  }

  fill(
    "seals",
    [
      [pane - 0.46, curb(pane - 0.46)],
      [pane - 0.18, gBottom + 0.1],
      [pane + 0.18, gBottom + 0.1],
      [pane + 0.46, curb(pane + 0.46)],
    ],
    ink,
  );
  pl(
    "glass",
    [
      [pane - 1.23, gTop],
      [pane - 0.46, gTop],
      [pane - 0.18, gTop + 0.74],
      [pane + 0.21, gTop - 0.74],
      [pane + 0.43, gTop],
      [pane + 1.23, gTop],
    ],
    black,
    0.2,
  );

  // Dimension runs follow the slab faces. The 3 in drop is a coordination value.
  const s = surface;
  dash("guide", [X, pipeFoot - 0.55], [X, D + 0.8], 1.94, 1.34, gray, 0.13);
  dim([0, -14.18], [X, pipeFoot - 0.3], [0, -17.22]);
  dim([X, pipeFoot - 0.3], [w, bottom], [0, -17.22]);
  dim([0, -17.4], [w, -17.4], [0, -20.4]);
  dim([-7.625, 0], [0, Y], [-10.12, 0], true);
  dim([end + 0.06, D], [end, F], [end + 2.33, 0], true);
  txt("guide", 66.0, -1.18, "DESIGN DROP TO GRATE");
  txt("guide", 66.0, -2.73, "VERIFY IN FIELD");
  dim([wall, F], [s ? fw : 0, F + (s ? 2 : g.panTurn)], [4.1, F], true);
  dash("guide", [1.42, F], [6.01, F], 1.12, 0.7, gray, 0.15);

  if (s) txt("guide", 5.18, 2.98, "MIN.");
  else {
    txt("guide", 5.12, 5.55, "TOP OF");
    txt("guide", 5.14, 3.97, "LINER");
  }

  dim([lip, curb(lip)], [dry, F], [lip, 27.0]);

  function pitchArrow(a: number, e: number) {
    const xc = (a + e) / 2;
    txt("slope", xc, top(xc) + 2.45, '3/8"/FT.', h, "center");
    pl(
      "slope",
      [
        [a, top(a) + 1.63],
        [e, top(e) + 1.63],
      ],
      ink,
      0.18,
    );
    const dir = Math.sign(e - a);
    pl(
      "slope",
      [
        [e - dir * 1.3, top(e) + 2.38],
        [e, top(e) + 1.63],
        [e - dir * 1.3, top(e) + 0.88],
      ],
      ink,
      0.18,
    );
  }

  pitchArrow(6.25, 13.12);
  pitchArrow(44.75, 36.45);
  label([-13.5, 22.6], [-7.05, 19.51], '8" CMU WALL PER PLAN', "left");
  label(
    [-13.5, 15.8],
    [0.39, 11.35],
    s ? '3/4" CEMENT MORTAR|OVER CMU WALL' : '3/4" CEMENT MORTAR|ON METAL LATH & W.R.B.',
    "left",
  );
  label(
    [-13.5, 8.1],
    [s ? 0.75 : 0.13, s ? 5.0 : 3.7],
    s
      ? "EXTEND MEMBRANE TO|SHOWER HEAD, MIN."
      : "LAP W.R.B. OVER PAN LINER.|FASTEN LATH ABOVE LINER",
    "left",
  );
  label([-13.5, -9.74], [-5.27, -8.65], "CONC. FTG. & REINF.|PER STRUCT. PLANS", "left");
  label([-13.5, -13.16], [3.8, bottom - 0.17], "6 MIL POLY VAPOR BARRIER", "left");
  label([-10.9, -19.86], [7.37, -11.59], "TERMITE TREATED|COMPACTED FILL", "left");
  label([5.13, 26.55], [wall, 19.1], '3/8" WALL TILE ON 1/8"|THIN-SET MORTAR, TYP.');
  label(
    [7.55, 19.14],
    [15.36, top(15.36) - 0.11],
    s ? '3/8" MOSAIC TILE|ON 1/8" THIN-SET' : '1/4" MOSAIC TILE|ON 1/8" THIN-SET',
  );
  label(
    [27.0, 28.27],
    [18.86, s ? bed(18.86) - 0.6 : (bed(18.86) + pan(18.86)) / 2],
    s ? 'SLOPED MORTAR BED|ON 1 1/2" BONDED FILL' : '1 1/2" REINF. MORTAR|BED AT DRAIN',
  );
  label(
    [29.5, 22.25],
    [X + (p.grate - 0.5) / grateSegments, D],
    (s ? '4" SQ. GRATE W/|BONDING FLANGE' : "3 PC. CLAMPING|DRAIN W/ WEEPS") +
      `|SEE ${drainTag}/${detailNo}`,
  );
  label(
    [31.94, 16.18],
    [26.68, s ? bed(26.68) : L + 0.36],
    s ? "BOND SHEET TO|DRAIN FLANGE" : "PEA GRAVEL AT|WEEP HOLES",
  );
  label(
    [34.27, 10.13],
    [30.96, pan(30.96)],
    s ? "ANSI A118.10|KERDI SHEET" : "40 MIL PVC|PAN LINER|ASTM D4551",
  );
  label([57.9, 22.25], [pane + 0.182, 16.32], '3/8" TEMP. GLASS|FIXED PANEL|SUPPORT PER MFR.');
  label(
    [57.9, 16.18],
    [pane + 0.31, curb(pane) + 0.11],
    s
      ? "SEAL BOTH SIDES OF GLASS.|DO NOT PIERCE MEMBRANE"
      : "SEAL BOTH SIDES OF GLASS.|DO NOT PIERCE LINER",
  );
  label(
    [57.9, 10.13],
    [51.67, F - 0.16],
    `5/8" SILL, FLUSH W/ BATH|FLOOR. PITCH 1/8" TO SHOWER|SEE ${sillTag}/${detailNo}`,
  );
  label([62.2, 5.05], [56.55, F], "FIN. FLOOR PER PLAN");
  label([65.5, -5.68], [dry - 0.06, seat(dry - 0.06)], '1" POCKET IF NEW|VERIFY EXIST. EDGE');
  label([62.5, -9.73], bar, '8" x 8" THICKENED EDGE|W/ (1) #5 CONT. PER PLAN');
  label([60, -14.02], [45, Y - 1.75], '3 1/2" MIN. SLAB, W.W.F. SHOWN|SEE STRUCT. FOR REINF.');
  label(
    [51.4, -18.85],
    [33.34, s ? Y + 0.725 : pan(33.34) - 0.63],
    s ? "BOND FILL TO PREPARED SLAB" : 'SLOPE MORTAR 1/4" PER FT.|TO WEEPS UNDER PAN LINER',
  );
  label([29.4, -14.48], [X + pipe, -12.75], '2" PVC TO TRAP');

  // A true-size block preserves the plan dimensions at its independent scale.
  const planStyle = "SH PLAN 48";
  const pname = "SH-RECESS-PLAN-" + id;

  const ax = g.length / 2,
    ay = g.width / 2;

  const cx = ax - wall,
    cy = ay - wall,
    seatLeg = g.seatSymbolDepth;

  const doorX = cx - g.doorSymbol,
    glassY = cy + g.capWidth / 2;

  const distFromGrate = (x: number, y: number) =>
    Math.hypot(Math.max(0, Math.abs(x) - r), Math.max(0, Math.abs(y) - r));

  // All setting points are on the finished face. Rise runs to the nearest edge of the square.
  const runs = [distFromGrate(0, cy), distFromGrate(cx, 0), distFromGrate(cx, cy)];
  const elevations = runs.map((v) => v * slope);
  check.ok(Math.abs(top(lip) - D - elevations[0]!) < 1e-8);
  check.ok(doorX > 0 && seatLeg < cx && seatLeg < cy);
  d.block(pname, {}, () => {
    poly("plan", box(-ax, -ay, ax, ay), ink, 0.25);
    // Wall finish, sill and the corner seat share the same datum in the key plan and the large plan.
    poly("plan", box(-cx, -cy, cx, cy), ink, 0.18);
    pl(
      "plan",
      [
        [-ax, ay],
        [-ax, cy + g.capWidth],
        [ax, cy + g.capWidth],
        [ax, ay],
      ],
      ink,
      0.2,
    );
    ln("plan", [-cx, glassY], [doorX, glassY], ink, 0.35);
    ln("plan", [-cx, -cy + seatLeg], [-cx + seatLeg, -cy], ink, 0.3);
    poly("plan", box(-r, -r, r, r), ink, 0.25);
  });
  layer("plan", () => d.insert(pname, [-16.5, -30.6], { scale: 1 / 6 }));

  const planX = -16.5,
    planY = -30.6;

  for (const [sx, sy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    const a = sx === -1 && sy === -1 ? 1 - seatLeg / (cx + cy - 2 * r) : 1;
    ln(
      "plan",
      [planX + (sx * (r + a * (cx - r))) / 6, planY + (sy * (r + a * (cy - r))) / 6],
      [planX + (sx * r) / 6, planY + (sy * r) / 6],
      gray,
      0.13,
    );
  }

  label(
    [-23.7, -37.22],
    [planX + (-cx + seatLeg * 0.56) / 6, planY + (-cy + seatLeg * 0.44) / 6],
    "CORNER SEAT",
    "left",
  );
  label([-7.43, -27.32], [planX + ax / 6 - 1.18, planY + 4.43], "SILL");
  layer("dim", () => {
    d.linearDimension(
      [planX - ax / 6, planY + ay / 6],
      [planX + ax / 6, planY + ay / 6],
      [planX, planY + 6.64],
      { style: planStyle },
    );
    d.linearDimension(
      [planX - ax / 6, planY - ay / 6],
      [planX - ax / 6, planY + ay / 6],
      [planX - ax / 6 - 2.36, planY],
      { style: planStyle, along: "y" },
    );
  });
  const faceFont = "Baskerville Old Face";

  const length = (value: string, height = 1, font = faceFont) =>
    measureText({ value, height, font }).length;

  function serif(x: number, y: number, s: string, ht: number, align: "left" | "center" = "left") {
    layer("scale", () => d.text([x, y], s, { height: ht, style: titleStyle, align }));
  }

  function planCaption(x: number, y: number, words: string) {
    const w = length(words);
    serif(x, y, words, 1, "center");
    ln("scale", [x - w / 2, y - 0.21], [x + w / 2, y - 0.21], ink, 0.18);
  }

  planCaption(-16.5, -37.7, `SEE ${planTag}/${planNo}`);
  serif(-16.5, -39.25, "SCALE 1/4\" = 1'", 1, "center");

  // Keep the construction notes in the same copy window as the section.
  const body = [
    [
      `SEE ${planTag}/${planNo} FOR FINISH GRADES. VERIFY DRAIN & RECESS IN FIELD.`,
      "LOCATE STEEL. NO CONC. CUTS W/O STRUCT. E.O.R. APPROVAL.",
    ],
    s
      ? [
          'EXTEND SHEET 2" MIN. BEYOND OR AROUND ROUGH JAMBS. LAP',
          'SEAMS & CORNER BANDS 2" MIN. PER MFR. INSTRUCTIONS.',
        ]
      : [
          'PROVIDE DAM CORNERS AT JAMBS. EXTEND LINER 2" MIN. BEYOND OR',
          "AROUND ROUGH JAMBS. SOLVENT WELD SEAMS PER LINER MFR.",
        ],
    [
      s
        ? 'EXTEND SHEET 8" MIN. PAST TOP & ALL SIDES OF CORNER SEAT.'
        : 'EXTEND LINER 8" MIN. PAST TOP & ALL SIDES OF CORNER SEAT.',
      "FLOOD TEST PER FBC RES. P2503.6 BEFORE COVERING.",
    ],
  ];

  const nx = -1.5,
    nw = 62.3,
    ny = -23.92;

  poly("an", box(nx, ny - 13.0, nx + nw, ny), ink, 0.18);
  txt("an", nx + 0.62, ny - 1.52, "NOTES");
  txt(
    "an",
    nx + 7.3,
    ny - 1.52,
    s
      ? "OBTAIN WRITTEN A.H.J. ACCEPTANCE OF DRAIN W/O WEEPS."
      : "CONFIRM FLANGE SUPPORT & ANCHORS BEFORE SLAB WORK.",
  );
  ln("an", [nx + 0.62, ny - 1.72], [nx + 5.6, ny - 1.72], ink, 0.13);
  let yy = ny - 3.21;

  for (const [i, rows] of body.entries()) {
    txt("an", nx + 1.1, yy, String(i + 1) + ".");
    layer("an", () =>
      d.paragraph(rows.join("\n"), {
        at: [nx + 3.8, yy + 1],
        height: h,
        style: nstyle,
        lineSpacing: 1,
      }),
    );
    yy -= 3.41;
  }

  // The two sheet numbers and the detail letter are editable attributes.
  const bname = "SH-HEAD-8";
  d.block(bname, {}, () => {
    const outer = 0.458456 * 8,
      inner = 0.424799 * 8;

    circ("title", [0, 0], outer, ink, 0.2);
    circ("title", [0, 0], inner, ink, 0.2);
    ln("title", [-inner, 0], [inner, 0], ink, 0.2);
    ln("title", [0, 0], [0, -inner], ink, 0.2);
    layer("title", () => {
      const center = { style: titleStyle, align: "center", valign: "middle" } as const;
      d.attribute("DETAIL", [0, 1.5674], {
        ...center,
        height: 2,
        value: sectionTag,
        prompt: "Detail letter",
      });
      d.attribute("SHEET", [-1.41, -1.6992], {
        ...center,
        height: 1,
        value: sectionNo,
        prompt: "This sheet",
      });
      d.attribute("REF", [1.41, -1.6992], {
        ...center,
        height: 1,
        value: planNo,
        prompt: "Referencing sheet",
      });
    });
  });
  const caption = s ? "RECESSED SHOWER W/ BONDED MEMBRANE" : "RECESSED SHOWER W/ PVC PAN LINER";

  const width = length(caption, 2),
    tx = X - (width + 1.14) / 2,
    ty = -44.52;

  layer("title", () =>
    d.insert(bname, [tx, ty], {
      attributes: { DETAIL: sectionTag, SHEET: sectionNo, REF: planNo },
    }),
  );
  ln("title", [tx + 0.458456 * 8, ty], [tx + 4.824 + width, ty], ink, 0.25);
  layer("title", () => d.text([tx + 4.824, ty + 0.464], caption, { style: titleStyle, height: 2 }));
  serif(tx + 5.092, ty - 1.884, "SCALE 1-1/2\" = 1'", 1);
  // Plot one detail cell. Only the viewport and the edge of the sheet bay live in paper space.
  d.layout(tabs[0], { paper: "ARCH B" }, (sheet) => {
    layer("crop", () =>
      sheet.viewport([0.65, 0.45], 16.7, 11.1, { center: [24, -7.4], ratio: 8, id: "section" }),
    );
    poly("grid", box(1, 0.63, 17, 11.37), ink, 0.3);
  });

  // Enlargements reference the model. Hide main notes, key plan and large-scale patterns.
  const hide: Key[] = [
    "wwf",
    "mat",
    "earth",
    "dim",
    "note",
    "guide",
    "slope",
    "an",
    "title",
    "scale",
    "plan",
  ];

  d.layout(tabs[1], { paper: "ARCH B" }, (sheet) => {
    const border = (x: number, y: number, xx: number, yy: number) =>
      poly("grid", box(x, y, xx, yy), ink, 0.3);

    border(1, 0.63, 17, 11.37);
    ln("grid", [9, 0.63], [9, 11.37], ink, 0.3);

    const drainY = 7.51,
      sillY = 7.79;

    const drain = (x: number, y: number): Pt => [5 + (x - X) / 2, drainY + (y - D) / 2];
    const sill = (x: number, y: number): Pt => [13 + (x - pane) / 2, sillY + (y - F) / 2];

    function crop(
      x: number,
      lo: number,
      hi: number,
      centerX: number,
      centerY: number,
      paperY: number,
      name: string,
    ) {
      const width = 7.15,
        cy = (lo + hi) / 2;

      layer("crop", () =>
        sheet.viewport([x - width / 2, lo], width, hi - lo, {
          center: [centerX, centerY + 2 * (cy - paperY)],
          ratio: 2,
          id: name,
          frozenLayers: hide.map((k) => layers[k]),
        }),
      );
    }

    crop(5, 3.72, 10.91, X, D, drainY, "drain");
    crop(13, 4.1, 10.97, pane, F, sillY, "sill");

    // Point those enlarged details at the original model and close the cuts on paper.
    // The aggregate pattern keeps its plotted size in each view.
    const dl = 1.425,
      dr = 8.575,
      sl = 9.425,
      sr = 16.575;

    const vBreak = (x: number, a: number, b: number, cy: number) => {
      pl(
        "paper",
        [
          [x, a],
          [x, cy + 0.097],
          [x + 0.112, cy + 0.031],
          [x - 0.112, cy - 0.029],
          [x, cy - 0.089],
          [x, b],
        ],
        ink,
        0.2,
      );
    };

    const hBreak = (x1: number, x2: number, y: number, cx: number) => {
      pl(
        "paper",
        [
          [x1, y],
          [cx - 0.097, y],
          [cx - 0.03, y + 0.112],
          [cx + 0.03, y - 0.112],
          [cx + 0.097, y],
          [x2, y],
        ],
        ink,
        0.2,
      );
    };

    const cropBase = 4.1,
      concreteY = drain(0, bottom)[1];

    // This cropped section passes through solid concrete for its full width.
    check.ok(
      pane + (sr - 13) * 2 <
        toe + ((rampEnd - toe) * (F + 2 * (cropBase - sillY) - bottom)) / (-3.5 - bottom),
    );

    for (const pts of [
      [
        [dl, concreteY],
        [drain(x0, 0)[0], concreteY],
        [drain(x0, 0)[0], drain(0, Y)[1]],
        [dl, drain(0, Y)[1]],
        [dl, 5.23],
        [2.34, 5.23],
        [2.34, 4.54],
        [dl, 4.54],
      ] satisfies Pt[],
      // Leave a clear patch for the support leader within the right-hand aggregate poche.
      [
        [drain(x1, 0)[0], concreteY],
        [dr, concreteY],
        [dr, 4.59],
        [7.15, 4.59],
        [7.15, 5.46],
        [dr, 5.46],
        [dr, drain(0, Y)[1]],
        [drain(x1, 0)[0], drain(0, Y)[1]],
      ] satisfies Pt[],
      [
        [sl, sill(0, Y)[1]],
        sill(w, Y),
        sill(w, seat(w)),
        sill(dry, seat(dry)),
        sill(dry, 0),
        [sr, sill(0, 0)[1]],
        [sr, cropBase],
        [sl, cropBase],
      ] satisfies Pt[],
    ])
      pat("paper", pts, "CONCRETE2", 0, gray, 0.9375);

    for (const x of [dl, dr]) vBreak(x, drainY + 0.33, concreteY - 0.24, 4.76);
    layer("paper", () =>
      d.polyline(
        [
          [5 - pipe / 2, 3.72],
          [5, 3.72],
          [5 + pipe / 2, 3.72],
        ],
        false,
        { bulges: [-0.36, 0.36], lineweight: 0.2 },
      ),
    );
    vBreak(sl, sill(0, top(42.6))[1] + 0.18, cropBase - 0.16, 4.92);
    vBreak(sr, sillY + 0.19, cropBase - 0.16, 5.82);
    hBreak(sl - 0.16, sr + 0.16, cropBase, 12.51);
    layer("dim", () => {
      d.linearDimension(drain(x0, bottom), drain(x1, bottom), [5, 3.44], { style: bigStyle });
      d.linearDimension([dl, concreteY], [dl, drain(0, Y)[1]], [2.12, concreteY], {
        style: bigStyle,
        along: "y",
      });
      d.linearDimension(sill(dry, seat(dry)), sill(dry, 0), [15.28, 7.04], {
        style: bigStyle,
        along: "y",
      });
    });

    const pc = (x: number, y: number, to: Pt, words: string, side: Side = "right") =>
      label([x, y], to, words, side, true);

    pc(
      3.65,
      10.31,
      drain(X - r + 0.12, D),
      s ? '4" S.S. KD4GRKE|SET FLUSH W/ TILE' : '4.26" SQ. STRAINER|SET FLUSH W/ TILE',
      "left",
    );
    pc(3.29, 9.26, drain(X - 4.12, bed(X - 4.12) + b / 2), "THIN-SET MORTAR", "left");
    pc(
      2.98,
      8.61,
      drain(X - 5.96, top(X - 5.96) - 0.08),
      s ? '3/8" MOSAIC TILE' : '1/4" MOSAIC TILE',
      "left",
    );
    pc(
      6.17,
      10.46,
      drain(X + 2.63, s ? bed(X + 2.63) : L + 0.455),
      s ? "BOND SHEET TO|FLEECE ON FLANGE" : "CLEAN PEA GRAVEL|AT WEEP HOLES",
    );
    pc(6.65, 9.26, drain(X + 4.01, pan(X + 4.01)), s ? "SHEET MEMBRANE" : "40 MIL PVC LINER");
    pc(
      7.08,
      8.61,
      drain(X + 5.35, s ? pan(X + 5.35) - 0.51 : bed(X + 5.35) - 0.58),
      s ? "MUD BED" : "REINF. BED",
    );
    pc(
      3.4,
      3.535,
      drain(X - (s ? 4.45 : 2.4), s ? pan(X + 4.45) - 0.085 : collarBase - 0.11),
      s ? '11 13/16" DIA.|BONDING FLANGE' : '5.90" BASE FLANGE|ANCHOR TO SLAB',
      "left",
    );
    pc(6.81, 3.575, drain(X + (s ? 1.29 : 1.415), collarBase - 2.53), '2" PVC HUB');
    // Leader picks the bearing material just outside the pipe void.
    pc(
      7.26,
      5.14,
      drain(X + (s ? 3.78 : 2.62), s ? pan(X + 3.78) - 0.55 : collarBase - 0.51),
      s ? "PACK SOLID|BELOW|FLANGE" : "SOLID|MORTAR|SUPPORT",
    );
    // A break through the glass, as in the main section.
    pl(
      "paper",
      [
        [12.6, 10.97],
        [12.91, 10.97],
        [12.975, 11.1],
        [13.04, 10.84],
        [13.1, 10.97],
        [13.4, 10.97],
      ],
      ink,
      0.18,
    );
    pc(
      11.78,
      10.29,
      sill(lip + 1.35, curb(lip + 1.35)),
      '5/8" SOLID SILL|SLOPE 1/8" TO SHOWER',
      "left",
    );
    pc(11.16, 9.21, sill(w - 0.32, shelfTop(w - 0.32) + 0.06), '1/8" THIN-SET', "left");
    pc(10.55, 8.59, sill(lip - 0.06, top(lip) - 0.02), "SEALANT", "left");
    pc(13.93, 10.49, sill(pane + 0.32, curb(pane) + 0.08), "SEALANT EA. SIDE OF GLASS");
    pc(14.88, 9.5, sill(dry + 0.07, F - 0.09), "SEALANT OVER|BACKER ROD");
    pc(15.56, 8.61, sill(dry + 1.4, F - 0.16), "BATH TILE");
    pc(
      11.15,
      3.55,
      sill(s ? w - fw : w, -1.87),
      s ? "WRAP SHEET|UP RISER" : "TURN LINER|UP RISER",
      "left",
    );
    pc(14.89, 3.68, sill(...bar), "#5 CONT. BAR|LOCATE IN FIELD");

    function keyed(x: number, key: string, title: string, rows: string[]) {
      const ht = 0.125,
        sz = 0.25,
        base = 1.31;

      const w = length(title, sz),
        left = x - (w + 0.1425) / 2;

      layer("title", () =>
        d.insert(bname, [left, base], {
          scale: 0.125,
          attributes: { DETAIL: key, SHEET: detailNo, REF: sectionNo },
        }),
      );
      ln("title", [left + 0.458456, base], [left + 0.603 + w, base], ink, 0.25);
      layer("title", () =>
        d.text([left + 0.603, base + 0.058], title, { style: titleStyle, height: sz }),
      );
      serif(left + 0.636, base - 0.2355, "SCALE 6\" = 1'", ht);

      const a = x - 3.48,
        ny = 3.075;

      poly("paper", box(a, ny - 1.186, x + 3.48, ny), ink, 0.18);
      txt("paper", a + 0.09, ny - 0.193, "NOTES", ht);
      ln("paper", [a + 0.09, ny - 0.22], [a + 0.71, ny - 0.22], ink, 0.13);

      for (const [i, t] of rows.entries()) {
        txt("paper", a + 0.13, ny - 0.413 - i * 0.213, i + 1 + ".", ht);
        txt("paper", a + 0.39, ny - 0.413 - i * 0.213, t, ht);
      }
    }

    keyed(
      5,
      drainTag,
      s ? "BONDING FLANGE DETAIL" : "CLAMPING DRAIN DETAIL",
      s
        ? [
            '2" PVC KERDI-DRAIN KD2FLKPVC. SEE ICC-ES PMG-1204.',
            "HOLD FOR WRITTEN A.H.J. ACCEPTANCE OF DRAIN W/O WEEPS.",
            'USE MFR. TEMPLATE. 5" MAX. OPENING. DRY PACK BOX-OUT.',
            "CONNECT FROM ABOVE. FULLY SUPPORT BONDING FLANGE.",
          ]
        : [
            'OATEY 42266. BASE TOP 1.585" NOM. ABOVE RECESS.',
            "DRY FIT BARREL W/ TILE. BED FLANGE SOLID. VERIFY TEMPLATE.",
            "OBTAIN MFR. & E.O.R. APPROVAL OF MASONRY ANCHORS.",
            "SEAL BELOW PVC AT FLANGE. KEEP WEEP HOLES CLEAR.",
          ],
    );
    keyed(
      13,
      sillTag,
      "SHOWER SILL DETAIL",
      s
        ? [
            "WRAP KERDI OVER SILL & RETURN UNDER BATH TILE.",
            "SEAL CORNERS PER MFR. NO FASTENERS THRU SILL TOP.",
            "FORM POCKET W/ SLAB. CHECK BAR COVER W/ STRUCT. E.O.R.",
            "RETAIN SOUND SILL AT REPAIR. DO NOT CUT TO FIT DETAIL.",
          ]
        : [
            "WRAP 40 MIL PVC OVER SILL. PROVIDE DAM CORNERS AT JAMBS.",
            'FLOAT 3/4" MORTAR OVER LATH. DO NOT PUNCTURE LINER.',
            "FORM POCKET W/ SLAB. CHECK BAR COVER W/ STRUCT. E.O.R.",
            "RETAIN SOUND SILL AT REPAIR. DO NOT CUT TO FIT DETAIL.",
          ],
    );
  });

  // Companion grading detail. Its viewport looks at a separate 1:1 drawing above the section.
  // Only the shared symbol is reduced in the section inset. All positions here remain inches.
  const ox = 24,
    oy = 134,
    midX = 6.0,
    midY = 6.3,
    ratio = 12;

  const pt = (u: number, v: number): Pt => [ox + u, oy + v];
  const pnt = (u: number, v: number): Pt => pt((u - midX) * ratio, (v - midY) * ratio);

  const pen = (u: number, v: number, u2: number, v2: number, lw = 0.18, k: Key = "an") =>
    ln(k, pnt(u, v), pnt(u2, v2), ink, lw);

  const word = (
    u: number,
    v: number,
    t: string,
    a: "left" | "center" | "right" = "left",
    k: Key = "an",
    size = 0.125,
  ) => {
    txt(k, ox + (u - midX) * ratio, oy + (v - midY) * ratio, t, size * ratio, a);
  };

  const title12 = (u: number, v: number, t: string, size = 0.17) => {
    const c = pnt(u, v);
    layer("title", () =>
      d.text(c, t, { height: ratio * size, align: "center", style: titleStyle }),
    );
  };

  function plabel(x: number, y: number, dest: Pt, note: string, side: Side = "right") {
    layer("note", () =>
      d.leader(note.split("|"), {
        style: "SH " + side.toUpperCase() + " 12",
        at: pnt(x, y),
        to: dest,
        side,
      }),
    );
  }

  function planDim(p1: Pt, p2: Pt, at: Pt, y = false) {
    layer("dim", () => d.linearDimension(p1, p2, at, { style: "SH IN 12", along: y ? "y" : "x" }));
  }

  layer("plan", () => d.insert(pname, pt(0, 0), { scale: 1 }));
  // Exterior wall below the window. Short returns at each end are schematic.
  const wallRim = ay + 7.625;
  const rear = box(ox - ax - 8, oy - wallRim, ox + ax + 8, oy - ay);
  pat("wall", rear, "CONCRETE2", 0, gray, 11.25);
  pl("wall", [pt(-ax - 8, -ay), pt(ax + 8, -ay)], ink, 0.25);
  pl("wall", [pt(-ax - 8, -wallRim), pt(ax + 8, -wallRim)], ink, 0.25);

  for (const side of [-1, 1]) {
    const end = side * (ax + 8);
    pl(
      "wall",
      breakV(end, -ay - 3.813)
        .map(([a, b]) => pt(a, b))
        .toSpliced(0, 0, pt(end, -ay + 1.4))
        .concat([pt(end, -wallRim - 1.4)]),
      ink,
      0.18,
    );
    const outerX = side * ax;
    // The dashed U is the plan extent of the structural thickening, not a saw cut.
    dash("steel", pt(end, -ay), pt(end, ay + g.edgeWidth), 3, 1.8, ink, 0.2);
    ln("wall", pt(outerX, -ay), pt(outerX, ay + 4.75), ink, 0.25);

    for (const ya of [-ay, ay + g.capWidth - wall])
      ln("wall", pt(outerX, ya), pt(side * cx, ya), ink, 0.2);
  }

  dash(
    "steel",
    pt(-ax - g.edgeWidth, ay + g.edgeWidth),
    pt(ax + g.edgeWidth, ay + g.edgeWidth),
    3,
    1.8,
    ink,
    0.2,
  );
  // Show the glass line on the finished sill and the outward swing. Verify handing and width.
  ln("glass", pt(-cx, glassY + g.glass), pt(doorX, glassY + g.glass), ink, 0.18);
  poly(
    "glass",
    box(ox + doorX - 0.9, oy + glassY - 0.46, ox + doorX + 0.08, oy + glassY + 0.81),
    ink,
    0.2,
  );
  const travel = Math.PI / 3;

  const doorEnd = (t: number): Pt =>
    pt(cx - g.doorSymbol * Math.cos(t), glassY + g.doorSymbol * Math.sin(t));

  const blade: Pt[] = [
    pt(cx, glassY),
    doorEnd(travel),
    [
      doorEnd(travel)[0] + g.glass * Math.sin(travel),
      doorEnd(travel)[1] + g.glass * Math.cos(travel),
    ],
    pt(cx + g.glass * Math.sin(travel), glassY + g.glass * Math.cos(travel)),
  ];

  poly("glass", blade, ink, 0.2);
  layer("glass", () =>
    d.polyline([doorEnd(0), doorEnd(travel)], false, {
      bulges: [-Math.tan(travel / 4)],
      lineweight: 0.15,
      color: gray,
    }),
  );
  circ("glass", pt(cx, glassY), 0.52, ink, 0.18);
  // Main drain centerline and face dimensions. All seven dimensions measure full-size geometry.
  planDim(pt(-ax, -ay), pt(0, -wallRim), pnt(midX, 3.18));
  planDim(pt(0, -wallRim), pt(ax, -ay), pnt(midX, 3.18));
  planDim(pt(-ax, -wallRim - 5.2), pt(ax, -wallRim - 5.2), pnt(midX, 2.71));
  planDim(pt(ax, -ay), pt(ax + g.edgeWidth, 0), pnt(10.5, midY), true);
  planDim(pt(ax + g.edgeWidth, 0), pt(ax, ay), pnt(10.5, midY), true);
  planDim(pnt(10.53, 4.3), pnt(10.53, 8.3), pnt(10.97, midY), true);
  planDim(pt(-ax, ay + g.edgeWidth), pt(-ax - g.edgeWidth, ay + g.edgeWidth), pnt(2.15, 9.35));

  // Section A or B passes through the drain and fixed glass. Face left on plan.
  function sectionHead(y: number) {
    const radius = 0.286;
    circ("guide", pnt(midX, y), radius * ratio, ink, 0.25);
    pen(midX - radius, y, midX + radius, y, 0.2, "guide");
    fill(
      "guide",
      [pnt(midX - radius, y + 0.144), pnt(midX - radius - 0.22, y), pnt(midX - radius, y - 0.144)],
      ink,
    );
    title12(midX, y + 0.046, sectionTag, 0.155);
    title12(midX, y - 0.178, sectionNo, 0.118);
  }

  sectionHead(9.7);
  sectionHead(2.13);
  pen(midX, 9.414, midX, 8.89, 0.35, "guide");
  pen(midX, 2.416, midX, 2.56, 0.35, "guide");
  dash("guide", pnt(midX, 8.89), pnt(midX, 8.1), 2.4, 1.42, gray, 0.15);
  dash("guide", pnt(midX, 3.67), pnt(midX, 4.5), 2.4, 1.42, gray, 0.15);
  dash("guide", pt(cx - 2.6, 0), pt(ax + g.edgeWidth, 0), 2.75, 1.5, gray, 0.15);
  // Set-out targets. The grate face is the only zero. No unverified absolute level is assigned.
  const val = (n: number) => n.toFixed(2) + '"';

  function spot(
    x: number,
    y: number,
    delta: number,
    dx: number,
    dy: number,
    align: "left" | "center" | "right" = "left",
  ) {
    const a = pt(x, y);
    circ("grades", a, 0.53, ink, 0.18);
    ln("grades", pt(x - 0.94, y), pt(x + 0.94, y), ink, 0.15);
    ln("grades", pt(x, y - 0.94), pt(x, y + 0.94), ink, 0.15);
    txt("grades", a[0] + dx, a[1] + dy, "+" + val(delta), 1.5, align);
  }

  const [near, far, corner] = elevations;
  spot(0, cy, near!, 1.22, -2.76);
  spot(0, -cy, near!, 1.22, 1.2);
  spot(-cx, 0, far!, 1.5, 1.12);
  spot(cx, 0, far!, -1.5, 1.12, "right");
  spot(-cx, cy, corner!, 2.0, -2.43);
  spot(cx, cy, corner!, -2.0, -2.43, "right");
  spot(cx, -cy, corner!, -2.0, 1.06, "right");

  // Key the exposed endpoints of the angled seat separately from the unobstructed corner.
  const seatWall = distFromGrate(-cx, -cy + seatLeg) * slope,
    seatRear = distFromGrate(-cx + seatLeg, -cy) * slope;

  spot(-cx, -cy + seatLeg, seatWall, 1.5, 0.8);
  spot(-cx + seatLeg, -cy, seatRear, 1.32, 1.05);

  for (let i = 0; i < 4; i++) {
    const u = (i - 1.5) * r * 0.39;
    ln("metal", pt(-r * 0.7, u), pt(r * 0.7, u), ink, 0.18);
  }

  const flow = (a: number, b: number, c: number, e: number) => {
    const angle = Math.atan2(b - e, a - c),
      q = 1.53;

    pl("slope", [pt(a, b), pt(c, e)], ink, 0.18);
    pl(
      "slope",
      [
        pt(c + q * Math.cos(angle - 0.46), e + q * Math.sin(angle - 0.46)),
        pt(c, e),
        pt(c + q * Math.cos(angle + 0.46), e + q * Math.sin(angle + 0.46)),
      ],
      ink,
      0.18,
    );
  };

  flow(-29, 0, -7.7, 0);
  flow(29, 0, 7.7, 0);
  flow(0, 16.7, 0, 6.4);
  flow(0, -16.7, 0, -6.4);

  for (const sideX of [-1, 1])
    for (const sideY of [-1, 1]) {
      const radialY = (a: number) => r + ((a - r) * (cy - r)) / (cx - r);
      flow(sideX * 16.75, sideY * radialY(16.75), sideX * 9.4, sideY * radialY(9.4));
    }

  for (const dir of [-1, 1]) {
    const tx = pt(18.2 * dir, 1.5);
    txt("slope", tx[0], tx[1], '3/8"/FT.', 1.5, "center");
  }

  // Bench top slopes to the compartment. Reference its two exposed intersections.
  const tri: Pt[] = [pt(-cx, -cy), pt(-cx + seatLeg, -cy), pt(-cx, -cy + seatLeg)];
  pat("plan", tri, 1.38, 45, gray);
  flow(-37.9, -19.86, -34.5, -16.46);
  plabel(3.1, 10.88, pt(-32, ay + g.edgeWidth), '8" x 8" THICKENED EDGE|W/ (1) #5 CONT.');
  plabel(4.2, 9.69, pt(-11, glassY), "FIXED|GLASS", "left");
  plabel(8.99, 10.74, doorEnd(travel), "GLASS DOOR|SWING OUT");
  plabel(6.78, 5.18, pt(r * 0.95, -r * 0.74), `GRATE = 0.00"|SEE ${drainTag}/${detailNo}`);
  plabel(3.89, 5.08, pt(-32.6, -15.3), "CORNER SEAT|SLOPE TO PAN");
  plabel(7.43, 7.66, pt(11.9, cy + 0.77), `SILL|SEE ${sillTag}/${detailNo}`);

  const captionG = "SHOWER GRADING PLAN",
    tw = length(captionG, 3) / 12,
    leftHead = midX - (tw + 0.1425) / 2,
    baseG = 1.31;

  layer("title", () =>
    d.insert(bname, pnt(leftHead, baseG), {
      scale: ratio / 8,
      attributes: { DETAIL: planTag, SHEET: planNo, REF: sectionNo },
    }),
  );
  pen(leftHead + 0.458456, baseG, leftHead + 0.603 + tw, baseG, 0.25, "title");
  layer("title", () =>
    d.text(pnt(leftHead + 0.603, baseG + 0.058), captionG, { height: 3, style: titleStyle }),
  );
  layer("scale", () =>
    d.text(pnt(leftHead + 0.635, baseG - 0.237), "SCALE 1\" = 1'", {
      height: 1.5,
      style: titleStyle,
    }),
  );

  // The set-out schedule is computed from the same grate and finish offsets as the section.
  const a0 = 11.52,
    b0 = 16.68;

  const rect12 = (x: number, y: number, x2: number, y2: number, lw = 0.18) => {
    const a = pnt(x, y),
      b = pnt(x2, y2);

    poly("an", box(a[0], a[1], b[0], b[1]), ink, lw);
  };

  const head = (a0 + b0) / 2,
    schTop = 10.97,
    row = 0.328;

  const rows: [string, string, string][] = [
    ["LOCATION", "RUN", "RISE"],
    ["GRATE EDGE", '0.00"', '0.00"'],
    ...[
      "SILL / REAR MIDPT.",
      "END WALL MIDPT.",
      "CLEAR CORNER",
      "SEAT AT END WALL",
      "SEAT AT REAR WALL",
    ].map((name, i) => {
      const v = [...runs, seatWall / slope, seatRear / slope][i]!;

      return [name, val(v), "+" + val(v * slope)] satisfies [string, string, string];
    }),
  ];

  const lineY = schTop - 0.4,
    gridBottom = lineY - rows.length * row;

  rect12(a0, gridBottom, b0, schTop, 0.25);
  title12(head, schTop - 0.268, "FINISH GRADES", 0.183);

  for (const x of [14.09, 15.35]) pen(x, lineY, x, gridBottom);

  for (const [i, rowData] of rows.entries()) {
    const y = lineY - i * row;
    pen(a0, y, b0, y, i < 2 ? 0.25 : 0.15);

    for (const [j, tx] of rowData.entries())
      word([a0 + 0.14, 14.72, 16.015][j]!, y - 0.222, tx, j === 0 ? "left" : "center");
  }

  function noteGroup(y: number, name: string, lines: string[][]) {
    const bottom = y - 0.52 - lines.reduce((t, v) => t + 0.226 * v.length + 0.106, 0);
    rect12(a0, bottom, b0, y);
    word(a0 + 0.135, y - 0.25, name);
    pen(a0 + 0.135, y - 0.285, a0 + 0.135 + length(name, 1.5, "Arial") / 12, y - 0.285);
    let cursor = y - 0.538;

    for (const [i, words] of lines.entries()) {
      word(a0 + 0.165, cursor, i + 1 + ".");

      for (const t of words) {
        word(a0 + 0.455, cursor, t);
        cursor -= 0.226;
      }

      cursor -= 0.106;
    }

    return bottom;
  }

  const first = noteGroup(gridBottom - 0.24, "SETTING OUT", [
    ["MEASURE RUN TO NEAREST GRATE EDGE.", 'ADD 3/8" PER FT. TO TOP OF GRATE.'],
    ['ALLOW 1 1/4" FROM RECESS TO FINISH.', "RESET GRADES FOR FIELD DIMS."],
    ["VARY PERIMETER ELEV. TO DRAIN.", 'HOLD 1/4" TO 1/2" PER FT. ALL RUNS.'],
  ]);

  const second = noteGroup(first - 0.22, "SILL & ENCLOSURE", [
    ["MAINTAIN EDGE DEPTH AT POCKET.", "VERIFY COVER & BAR W/ STRUCT. E.O.R."],
    [
      'VERIFY FIXED PANEL & 30" DOOR.',
      '16" SEAT LEGS ASSUMED. IF KNEE WALL',
      "REMAINS, DETAIL CAP & JAMB SEALS.",
    ],
  ]);

  const third = noteGroup(second - 0.22, "FIELD CHECKS", [
    ["SURVEY GRATE, SILL & CORNERS.", "VERIFY BASE BEFORE SETTING DRAIN."],
    s
      ? ["USE ONLY WITH A.H.J. ACCEPTANCE", "OF INTEGRATED DRAIN W/O WEEPS."]
      : ["CONFIRM BASE SUPPORT & ANCHORS", "BEFORE FORMING DRAIN OPENING."],
    ["FLOOD TEST LINER BEFORE TILE.", "CHECK FINISH FOR PONDING."],
  ]);

  check.ok(third > 0.68, "Plan notes encroach on border");
  d.layout(tabs[2], { paper: "ARCH B" }, (sheet) => {
    layer("crop", () =>
      sheet.viewport([0.65, 0.45], 16.7, 11.1, { center: pnt(9, 6), ratio, id: "grades" }),
    );
    poly("grid", box(1, 0.63, 17, 11.37), ink, 0.3);
  });

  return d.build();
}

export const pvc = makeShower(false);

export default pvc;

if (import.meta.main) {
  const out = new URL("../out/shower/", import.meta.url);
  mkdirSync(out, { recursive: true });

  for (const system of ["pvc", "bonded"]) {
    const drawing = system === "pvc" ? pvc : makeShower(true);
    check.deepEqual(lint(drawing), []);
    writeFileSync(new URL(system + ".dxf", out), toDXF(drawing));
    writeFileSync(new URL(system + ".pdf", out), toPDF(drawing, { deflate: deflateSync }));
  }
}
