import services from "../services/results.json" with {type:"json"};
import utility from "../services/basis.json" with {type:"json"};
import {cheek,supportRows} from "./overframe.mts";
import offsets from "../data/footprint.json" with { type: "json" };
import civil from "../data/design.json" with { type: "json" };
import {
  M,
  ply,
  pairEnd,
  B,
  H,
  P,
  E,
  W,
  model,
  view,
  layer,
  put,
  grid,
  bubble,
  d,
  line,
  box,
  ink,
  mid,
  blue,
  red,
  steel,
  fill,
  tone,
  caps,
  txt,
  white,
  sage,
  pale,
  grey,
  disk,
  seg,
  dashed,
  loop,
  light,
  detailName,
  table,
  refTag,
  mark,
  kip,
  fmt,
  foot,
  heelPair,
  heading,
  noteBlock,
  para,
  hrect,
  arrow,
  surface,
  scaleBar,
  taglink,
  type Point,
  type RGB,
  type Sheet,
  type View,
} from "./drawing.mts";
const holds=[...B.services,{id:"EC1",stop:[utility.meter[0]+M.site.s0,33]}];
const L = 3.03;
const sideX = 25.98,
  right = 32.06,
  wide = right - sideX;
const note = (x: number, y: number, s: string, h = 0.107) => txt(x, y, s, h, ink, "Book", "left");
const faces = ["EAST", "WEST", "SOUTH", "NORTH"] as const;
const flat = (f: string) => f === "EAST" || f === "WEST";
const at = (f: string, t: number, w = 0): Point =>
  flat(f) ? [t, (f === "EAST" ? E : W) + w] : [(f === "SOUTH" ? 0.5 : 55.5) + w, t];
const axis = (v: View, mode = "plan") => {
  for (let [i, y] of [P, E, W].entries()) {
    if (i === 0 && mode === "mason") continue;
    for (let [x, sign] of [
      [-4.92, 1],
      [60.09, -1],
    ]) {
      const a = v.X(x),
        b = v.Y(y);
      grid(a, b, B.support[i], red);
      dashed(a + 0.22 * sign, b, v.X(sign === 1 ? -0.1 : 56.1), b, light, 0.21, 0.15);
    }
  }
};
function bottom(s: string, title: string, top: number, bar = true) {
  detailName(s, 1, title, 1.53, 1.32, s==="S-2"?6.88:8.38, 32);
  if (bar) scaleBar(s === "S-2" ? 9.155 : 18.53, s === "S-2" ? 1.24 : 1.35, s==="S-2"?2:3, 0.375);
  put("PLAN NORTH SMALL", 24.99, 1.411, 0, 0.429);
  caps(24.99, 0.729, "GRID NORTH", 0.095, "center");
}
function call(s: string, n: number, x: number, y: number, dx: number, dy: number, to = "S-6") {
  refTag(x, y, n, to, s);
  const len = Math.hypot(dx, dy);
  if (len > 0.6)
    arrow(x + (dx * 0.30) / len, y + (dy * 0.30) / len, x + dx, y + dy, 0.134, ink, 0.18);
}
function cutLine(v: View, x: number, lo: number, hi: number, n: number, dir: number, s: string) {
  const X = v.X(x);
  for (let [y, dy] of [
    [v.Y(lo), 1],
    [v.Y(hi), -1],
  ]) {
    refTag(X, y, n, "S-5", s, dir);
    line(X, y + dy * 0.3, X, y + dy * 0.72, ink, 0.5);
    line(X, y + dy * 0.72, X + 0.168 * dir, y + dy * 0.72, ink, 0.35);
  }
}
function dimFace(v: View, face: string, pos: number) {
  const stops = [
    0,
    ...M.openings.filter((o) => o.face === face).flatMap((o) => [o.a, o.b]),
    flat(face) ? 56 : 36,
  ];
  const wall = face === "WEST" ? 36 : face === "NORTH" ? 56 : 0;
  if (flat(face)) v.dx(stops, wall, pos);
  else v.dy(stops, wall, pos);
}
function stripe(x: number, y: number, w: number, h: number, col: RGB = steel) {
  box(x, y, w, h, col, white, 0.4);
  hrect(x, y, w, h, 0.245, 45, light);
}
function footing(x: number, y: number, w: number, h: number, code: string) {
  box(x, y, w, h, ink, white, 0.35);
  // Distinguish the mat from the cut concrete stem and return thickening.
  const end = code === "F3" || code === "F4";
  hrect(
    x + 0.041,
    y + 0.041,
    w - 0.082,
    h - 0.082,
    end ? 0.41 : 0.55,
    end ? -34 : 34,
    [184, 184, 184],
  );
  if (code === "F3") hrect(x + 0.04, y + 0.04, w - 0.08, h - 0.08, 0.41, 56, [197, 197, 197]);
  for (let a of [x + 0.27, x + w - 0.27]) dashed(a, y + 0.27, a, y + h - 0.27, mid, 0.53, 0.15);
  for (let a of [y + 0.27, y + h - 0.27]) dashed(x + 0.27, a, x + w - 0.27, a, mid, 0.53, 0.15);
}
model("FOUNDATION", "S-FNDN", () => {
  layer("S-FNDN", () => {
    for (const [code, x, y, right, top] of M.site.panels) footing(x, y, right - x, top - y, code);
    for (let x of [0.5, 55.5]) {
      stripe(x - 0.5, E, 1, W - E);
      stripe(x - 5 / 12, P, 10 / 12, E - P);
    }
    for (let y of [E, W]) stripe(0, y - 0.5, 56, 1);
    stripe(0.5 - 5 / 12, P - 5 / 12, 55 + 10 / 12, 10 / 12);
    for (let y of B.rearCross) stripe(29.375, y - 1 / 3, 5, 2 / 3);
    for (const p of B.piers) {
      box(p - 0.64, P - 0.64, 1.28, 1.28, ink, white, 0.3);
      box(p - 0.5, P - 0.5, 1, 1, ink, grey, 0.35);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) disk(p + i * ps.bar, P + j * ps.bar, 0.042, ink, ink, 0.18);
    }
    for (let a of [0.8, 55.2]) box(a - 0.59, -1.44, 1.18, 1.18, ink, white, 0.3);
    for (const ut of holds) {
      const x = ut.stop[0] - M.site.s0,
        y = ut.stop[1] - M.site.t0;
      line(x, y - 1.05, x, y, blue, 0.3);
      line(x - 0.7, y, x + 0.7, y, blue, 0.4);
    }
  });
  layer("S-CONC", () => {
    for (let x of [14, 28, 42]) dashed(x, 0.85, x, 35.15, mid, 0.63, 0.2);
    for (let y of utility.jointY) dashed(0.88, y, 55.12, y, mid, 0.63, 0.2);
    for (let x of [8, 16, 24, 32, 40, 48]) dashed(x, P + 0.44, x, 0, mid, 0.56, 0.18);
    dashed(0.9, -6, 55.1, -6, mid, 0.56, 0.18);
    for (let x of [6, 18, 38, 50]) arrow(x, -2.55, x, -8.86, 0.45, mid, 0.25);
    box(24, -15, 8, 3, ink, white, 0.35);
    for (let j = 1; j < 3; j++) line(24, -12 - j, 32, -12 - j, mid, 0.2);
    box(29.375, 36, 5, 7, ink, undefined, 0.3);
    for (let j = 0; j < 3; j++) line(29.375, 40 + j, 34.375, 40 + j, ink, 0.25);
    arrow(31.875, 36.52, 31.875, 39.18, 0.38);
    for (let i = 0; i < 3; i++) line(24, -14.8 + i, 32, -14.8 + i, light, 0.13);
    for (let [x, y] of [
      [0, 0],
      [0, -12],
    ]) {
      box(x, y, 56, y === 0 ? 36 : 12, ink, undefined, 0.3);
    }
  });
});
// Plan at the closest shoring gap. The post is 3.6 in. south of the PN
// return axis and the exterior channel eases toward the house beyond T37.
import { cut as breakLine, rc, axis as centerline, steelDot, stirrup } from "./materials.mts";
import { ps } from "./postwork.mts";
const c8 = B.piers.at(-1)!;
const postS = B.origin[0] + c8,
  postT = B.origin[1] + P;
const pad = B.footings.F3[0] / 24;
const returnX = B.span[0] - 0.5 - c8;
const gapX = civil.collectors[1].at(-1)![0] - postS;
const local = (y: number) => {
  const z = Math.min(1, Math.max(0, (y + postT - 37) / 7));
  const [p, q] = civil.collectors[1].slice(2, 4);
  const [v, u] = civil.collectors[1].slice(6, 8);
  return { a: u[0] + z * (v[0] - u[0]) - postS, b: p[0] + z * (q[0] - p[0]) - postS };
};
const yCut = 37 - postT;
const leftCut = -2.94,
  upperCut = 2.641,
  lowerCut = -1.938;
d.dimensionStyle({
  name: "STR CLEAR INCH",
  units: "decimal",
  measurementScale: 24,
  precision: 1,
  suffix: '"',
  textStyle: "Sans",
  textHeight: 0.098,
  arrowhead: "architectural-tick",
  arrowSize: 0.083,
  extensionOffset: 0.067,
  extensionBeyond: 0.085,
  textGap: 0.04,
  scale: 1,
  extensionLineweight: 0.13,
  dimensionLineweight: 0.18,
});
model("END-PAD", "S-FNDN", () => {
  const stem = 5 / 12,
    strip = B.footings.F2P[0] / 24;
  // Widened mat overlaps both continuous runs. Show steps below each stem.
  footing(leftCut, -strip, -leftCut, 2 * strip, "F2P");
  footing(returnX - strip, 0, 2 * strip, upperCut, "F2P");
  footing(-pad, -pad, 2 * pad, 2 * pad, "F3");
  stripe(leftCut, -stem, -leftCut, 2 * stem);
  stripe(returnX - stem, 0, 2 * stem, upperCut);
  rc(-0.5, -0.5, 1, 1, 0.4, 0.643);
  stirrup(-ps.tie, -ps.tie, 2 * ps.tie, 2 * ps.tie, 0.083, ink, 0.18);
  for (const x of [-ps.bar, ps.bar]) for (const y of [-ps.bar, ps.bar]) steelDot(x, y, 5);
  centerline(-2.78, 0, 2.25, 0, 0.487);
  centerline(returnX, 0.839, returnX, 2.646, 0.393);
  breakLine(leftCut, -strip, leftCut, strip, 0.097);
  breakLine(returnX - strip, upperCut, returnX + strip, upperCut, 0.091);
  const y = [lowerCut, yCut, upperCut];
  const side = (k: "a" | "b", off: number) => y.map((t) => [local(t)[k] + off, t] as Point);
  loop([...side("a", 0), ...side("b", 0).reverse()], ink, white, 0.35);
  for (const [k, off] of [
    ["a", 1 / 12],
    ["b", -1 / 12],
  ] as const)
    seg(side(k, off), mid, 0.18);
  for (let i = 0; i <= 29; i++) {
    const t = lowerCut + 0.075 + i * 0.153;
    const { a, b } = local(t);
    line(a + 1 / 12, t, b - 1 / 12, t, [120, 120, 120], 0.15);
  }
  for (const t of [lowerCut, upperCut]) breakLine(local(t).a, t, local(t).b, t, 0.092);
});
function c8plan(s: Sheet) {
  const v = view(s, "END-PAD", [15.728, 13.923], [-3.069, -2.061, 4.49, 2.773], 24);
  v.dx([-pad, pad], -pad, -2.471);
  layer("S-DIMS", () =>
    d.linearDimension(v.p(pad, -pad), v.p(gapX, lowerCut), v.p(pad, -2.471), {
      along: "x",
      style: "STR CLEAR INCH",
      color: ink,
    }),
  );
  v.dx([gapX, local(0).b], lowerCut, -2.471);
  v.mark(-1.156, -0.939, "F3", 0.116);
  v.mark(0.978, 0.025, "C8", 0.121);
  v.mark(-2.41, 0.684, "F2P", 0.102);
  v.mark(0.33, 2.18, "PN", 0.103);
  v.mark(3.424, 0.31, "DRAIN  /  C-3", 0.105, ink, 90);
  v.mark(2.207, 0.245, "CLEAR", 0.096, mid, 90);
  detailName("S-2", 2, "END PAD AT C8", 14.251, 11.947, 3.865, 24);
}

function fplan(s: Sheet) {
  const v = view(s, "FOUNDATION", [L, 6.66], [-2.3, -15.37, 58.22, 44.43], 32);
  const { X, Y, lead } = v;
  // Finish faces, strip limits and slab joint lines use distinct strings.
  v.dy([-12, 0, 36], -0.84, -2.82);
  v.dy([-12, 36], 56.91, 58.88);
  v.dx([0, 14, 28, 42, 56], 33.04, 31.53);
  v.dx([0, 56], 33.04, 30.21);
  v.dx([-1, 57], 33, 28.89);
  v.dy([0, ...utility.jointY, 36], 2.1, 4.04);
  axis(v);
  for (const xx of [12, 46]) {
    v.dy([-3.25, 4.25], xx, xx + 0.99);
    v.dy([33, 38], xx, xx + 0.99);
  }
  v.dx([-1, 2], 11, 9.78);
  v.dx([54, 57], 10.2, 9.13);
  // Provide full dimensions on the pad, typical, and on the closing strip.
  v.dy([-12.95, -9.45], B.piers[2] + 1.75, 19.29);
  v.dy([-12.45, -9.95], 35.99, 37.1);
  cutLine(v, heelPair.x, 27.14, 38.99, 1, 1, "S-2");
  v.mark(21, 19.52, '4" CONC. SLAB ON GRADE', 0.149);
  v.mark(21, 18.5, "FINISH FLOOR  EL. 18.50", 0.122);
  v.mark(21, 17.54, '4" GRANULAR BASE', 0.106, mid);
  v.mark(21, 16.79, "TOP OF FILL  EL. 17.83", 0.106, mid);
  v.mark(34.36, 8.12, "COMPACTED FILL", 0.122);
  v.mark(34.36, 7.28, "TEST EACH LIFT PER C-5", 0.103, mid);
  for (const [x, y, t] of [
    [20.92, 34.11, "F1W"],
    [49.68, 34.11, "F1W"],
    [16.01, 2.78, "F1E"],
    [41, 2.78, "F1E"],
    [1.48, 16.52, "F2"],
    [54.49, 22.15, "F2"],
    [11.71, -11.2, "F2P"],
    [44.16, -11.2, "F2P"],
  ] as const)
    v.mark(x, y, t, 0.117);
  for (const [j, p] of B.piers.entries()) {
    v.mark(p, -8.39, "C" + (j + 1), 0.115);
    v.mark(p, -9.06, fmt(p), 0.098, mid);
    if ([1, 3, 6].includes(j)) v.mark(j === 1 ? p + 0.766 : p, -12.46, "F3", 0.103);
  }
  for (const ut of holds) {
    const x = ut.stop[0] - M.site.s0;
    v.mark(x + 1.18, -14.38, ut.id, 0.113, blue);
  }
  lead("SUSPENDED STOOP\nF4 BELOW", [X(38.62), Y(42.03)], [34.01, 39.7]);
  lead("F4 AT TOE\nSEE C-3", [X(25.62), Y(42.49)], [29.375, 43.333]);
  lead("FOOTING LIMITS\n18 IN. PAST CORE AXIS", [X(55.259), Y(40.698)], [57, 37.43], "left");
  lead("CONTROL JOINTS\nBOTH DIRECTIONS", [X(18.761), Y(22.158)], [14, 21.33]);
  lead("12 IN. STEM\nON F2", [X(49.7), Y(14.64)], [55.36, 15.5]);
  lead("F1E CONTINUOUS\nBELOW OPENINGS", [X(8.401), Y(7.95)], [6.17, 1.62]);
  lead("F3 AT EACH POST\n8 LOCATIONS", [X(46.14), Y(-4.71)], [46.61, -9.85]);
  v.mark(11.71, -4.68, "PORCH SLAB", 0.121);
  for (const x of [6, 18, 38, 50]) v.mark(x, -6.1, "2%", 0.115);
  v.mark(28, -3.91, "EL. 18.38", 0.119);
  v.mark(28, -9.07, "EL. 18.14", 0.119);
  v.mark(28, -13.46, "DN", 0.116);
  // Actual section and detail contacts. Section directions are in plan.
  function cut(n: number, x: number, y: number, end: number, dir: number, dest = "S-10") {
    const [a, b] = v.p(x, y),
      vertical = Math.abs(dir) === 1;
    const [u, w] = vertical ? v.p(x, end) : v.p(end, y);
    const len = Math.hypot(u - a, w - b);
    const dx = (u - a) / len,
      dy = (w - b) / len;
    refTag(a, b, n, dest, "S-2", dir);
    line(a + 0.3 * dx, b + 0.3 * dy, a + 0.67 * dx, b + 0.67 * dy, ink, 0.5);
    if (len > 1.2)
      dashed(a + 0.67 * dx, b + 0.67 * dy, u - 0.31 * dx, w - 0.31 * dy, mid, 0.24, 0.18);
    const sgn = Math.sign(dir);
    line(u - 0.31 * dx, w - 0.31 * dy, u, w, ink, 0.5);
    line(u, w, u + (vertical ? 0.164 * sgn : 0), w + (vertical ? 0 : 0.164 * sgn), ink, 0.5);
  }
  cut(1, 24.75 - 1 / 3, 7.61, -3.46, -1);
  cut(2, 42.5, 27.29, 38.55, 1);
  cut(3, 50.5, 20, 57.38, -2);
  cut(4, 10.7, -7.58, -12.85, -1);
  refTag(X(3.25), Y(39.03), 5, "S-10", "S-2");
  arrow(X(2.726), Y(38.426), X(0.83), Y(36.25), 0.16, ink, 0.2);
  cut(
    3,
    7.38,
    M.bars.SOUTH.find((u) => u > 20)!,
    -1.34,
    2,
    "S-6",
  );
  cut(4, B.piers[1], -4.74, -13.05, -1, "S-6");
  call("S-2", 3, X(3.51), Y(-6.96), X(7.863) - X(3.51), Y(-10.72) - Y(-6.96), "S-8");
  call("S-2", 6, X(36.1), Y(38.67), -0.74, 0.24);
  call("S-2", 2, X(52.426), Y(-6.93), X(55.289) - X(52.426), Y(-10.537) - Y(-6.93), "S-2");
  bottom("S-2", "FOUNDATION AND SLAB PLAN", 7.04);
  c8plan(s);
}
export function foundation(s: Sheet) {
  fplan(s);
  const x = sideX,
    trial = M.trial,
    study = trial.soilBounds;
  let y = 23.02;
  const marks = ["F1E", "F1W", "F2", "F2P", "F3", "F4"] as const;
  y = table(
    x,
    y,
    [0.64, 1.21, 0.76, 0.96, 2.51],
    "CONTINUOUS FOOTINGS AND PADS",
    ["MARK", "WIDTH", "THK.", "TOP EL.", "USE"],
    marks.map((id, i) => [
      id,
      B.footings[id][0] + '"' + (id === "F3" ? " SQ." : ""),
      B.footings[id][1] + '"',
      fmt(M.site.takeoff[id].top),
      [
        "EAST BEARING",
        "WEST BEARING",
        "END WALLS",
        "PORCH & RETURNS",
        "POSTS C1 THRU C8",
        "REAR STAIR",
      ][i],
    ]),
    0.324,
  );
  y = noteBlock(
    x,
    y - 0.573,
    wide,
    "FOUNDATION LAYOUT",
    [
      "Bottom of footings EL. 14.00. Found on accepted native material. Step the top at changes in thickness. See S-10 for mats and cages.",
      "Set wall axes 6 in. inside finish. Limit F1E and F1W ends to 18 in. beyond end wall axes. Hold 58 ft overall. Verify by survey before excavation.",
      `Nearest footing ${fmt(offsets.offsets.ALL[3])} ft from north GIS line. Allow ${fmt(offsets.clearance)} ft over the 7.50 ft side yard on this base. Check recorded easements per C-2.`,
      "Stub SS, W and EC1 out at T33. Sleeve the stems at C5-C6, C6-C7 and C7-C8 per 4 / S-11. See P-1 and E-1.",
    ],
    0.795,
  );
  y = table(
    x,
    y - 0.193,
    [1.23, 1.18, 1.25, 1.33, 1.09],
    "STRIP DEMAND ENVELOPE",
    ["LINE", "GRAV.", "MAX. Q", "Mu, K-FT", "Vu, K"],
    (["EAST", "WEST", "SOUTH", "NORTH", "PORCH", "PS", "PN"] as const).map((f) => {
      const q = trial.envelope[f];
      return [f, Math.ceil(q.gravity) + "", Math.ceil(q.q) + "", fmt(q.Mu), fmt(q.Vu)];
    }),
    0.31,
  );
  y = para(
    x,
    y - 0.138,
    wide,
    "Service psf. M and V factored. Both overturning models, common shifts and 34 mixed patterns. PS and PN are returns.",
    0.11,
  );
  const soilrow = (k: number, b: number, p: number, q: typeof trial.plates.soft) => [
    k + "",
    ...[b, p, q.peak, q.split.peak].map((v) => Math.ceil(v) + ""),
  ];
  y = table(
    x,
    y - 0.228,
    [0.925, 1.399, 1.26, 1.235, 1.261],
    "BEARING BY SUBGRADE MODULUS  /  PSF",
    ["k, PCI", "STEM + MAT", "MAT ONLY", "PLATE", "MIXED"],
    [
      soilrow(40, study.soft, study.stripSoft, trial.plates.soft),
      soilrow(80, study.normal, study.stripOnly, trial.plates.mid),
      soilrow(160, study.stiff, study.stripStiff, trial.plates.coarse),
    ],
    0.302,
  );
  y = para(
    x,
    y - 0.151,
    wide,
    `PLATE AND MIXED USE A 6 IN. GRID. MIXED VARIES E BY PAIR. POINT LOADS ON THE 2 IN. GRID GIVE ${Math.ceil(trial.governing)} PSF. SEE 6 / S-10.`,
    0.113,
  );
  y = noteBlock(
    x,
    y - 0.466,
    wide,
    "BEARING AND SLAB NOTES",
    [
      "Assume 1,500 psf gross service bearing per FBC-R Table R401.4.1, subject to soils verification. Use 80 pci subgrade modulus. Verify fill, groundwater and settlement.",
      "Compression-only springs. Test E level or 1/8 in. up or down. For strips use 35% mat and 0 or 15% stem stiffness. See S-8 for movement limits.",
      `Place 4 in. slab over vapor retarder and 4 in. granular base. Engineered fill exceeds 24 in. over ${Math.round(civil.earth.deepSF).toLocaleString("en-US")} sf after stripping. See C-5.`,
      "Isolate posts and steps. Keep sawcuts off WH1 base and WC flanges. See P-1. Check joint spacing, mix and slab capacity for all equipment loads.",
    ],
    0.812,
    5,
  );
  const f = M.foot;
  y = table(
    x,
    y - 0.124,
    [3.812, 2.268],
    "FOUNDATION QUANTITIES",
    ["ITEM", "QUANTITY"],
    [
      ["CONTACT AREA EXCL. F4", fmt(f.geometry) + " SF"],
      ["ALL FOOTINGS INCL. F4", fmt(M.site.area) + " SF"],
      ["BASE CONC. INCL. F4", fmt(f.concrete + M.site.takeoff.F4.cy) + " CY"],
      ["HOUSE / PORCH SLAB, CY", fmt((56 * 36) / 81) + " / " + fmt((56 * 12) / 81)],
    ],
    0.304,
  );
  y = para(
    x,
    y - 0.146,
    wide,
    "Net bases at stepped depths, counting intersections once. Slabs are gross. Exclude stems, stairs and waste.",
    0.11,
  );
  y = table(
    x,
    y - 0.24,
    [1.27, 1.31, 1.37, 2.13],
    "SERVICE STUB-OUTS  /  LOT COORDINATES",
    ["SERVICE", "S, FT", "DEPTH, FT", "RESERVED BAY"],
    holds.map((u, i) => [
      u.id === "SS" ? "SANITARY" : u.id === "W" ? "WATER" : "EC1",
      fmt(u.stop[0]),
      fmt(u.stop[1]),
      i===2 ? "C6 TO C7" : i ? "C7 TO C8" : "C5 TO C6",
    ]),
    0.315,
  );
  para(
    x,
    y - 0.16,
    wide,
    "Tie southeast house corner to S 9.50 FT, depth 47.00 FT. Post stations in feet from south finish face. Elevations NAVD 88. Refer to C-2 and C-5.",
    0.111,
  );
}

import { jamb } from "./masonry.mts";
export function masonry(s: Sheet) {
  const v = view(s, "MASONRY", [L, 7.49], [-1, -1, 57, 37], 32),
    { X, Y } = v;
  dimFace(v, "EAST", -1.13);
  dimFace(v, "WEST", 37.22);
  dimFace(v, "NORTH", 57.2);
  dimFace(v, "SOUTH", -1.2);
  v.dx([0, 56], 36, 39.08);
  v.dy([0, 36], 0, -2.9);
  axis(v, "mason");
  for (let o of M.openings) {
    let [x, y] = at(
      o.face,
      (o.a + o.b) / 2,
      o.face === "EAST" || o.face === "SOUTH" ? 1.63 : -1.63,
    );
    bubble(X(x), Y(y), o.mark, 0.204);
  }
  for (let f of faces) {
    const g = M.lateral.walls[f];
    for (let [j, p] of g.piers.entries()) {
      const [x, y] = at(f, (p.a + p.b) / 2, f === "EAST" || f === "SOUTH" ? 1.59 : -1.59);
      v.mark(x, y, "SW-" + f[0] + (j + 1), 0.103, blue, flat(f) ? 0 : 90);
    }
  }
  cutLine(v, heelPair.x, 30.71, 38.225, 1, 1, "S-3");
  // Entry E3, south jamb. The adjacent E2 core lies on the other side of this pier.
  const entryJamb=M.openings.find(o=>o.mark==="E3")!.a-1/3;
  call("S-3", 2, X(22.33), Y(6.916), X(entryJamb) - X(22.33), Y(.5+.167) - Y(6.916));
  call("S-3", 5, X(49.17), Y(7.06), X(45.67) - X(49.17), Y(0.92) - Y(7.06));
  call("S-3", 3, X(25.88), Y(6.02), X(27.386) - X(25.88), Y(0.791) - Y(6.02), "S-5");
  v.lead("8 IN. C.M.U.\nGROUTED CELLS", [X(10.76), Y(8.26)], [0.54, 4.96]);
  v.lead("TB1 CONTINUOUS\nOVER OPENINGS", [X(42.23), Y(28.38)], [47, 35.5]);
  v.lead("TB2 RECESSED\nAT END WALLS", [X(4.89), Y(24.15)], [0.54, 22.44]);
  call("S-3", 1, X(6.3), Y(14.37), X(0.86) - X(6.3), Y(14.37) - Y(14.37), "S-8");
  v.lead("JAMB CORE\nBOTH SIDES", [X(12.22), Y(28.58)], [10.32, 35.5]);
  v.lead("WET WALL\nNO CHASES IN CORE", [X(48.27), Y(14.3)], [55.18, 13.83]);
  const u = 7.15,
    j = 17.7;
  const panelWidth = 6.074;
  let bot = table(
    u,
    j,
    [0.983, 0.81, 0.99, 1.092, 1.091, 1.108],
    "IN-PLANE WALL DEMANDS",
    ["LINE", "PIERS", "NET FT", "V, K", "K / FT", "TIE, K"],
    faces.map((f) => {
      const w = M.lateral.walls[f];
      return [f, String(w.piers.length), fmt(w.length), kip(w.react), kip(w.shear), kip(w.hold)];
    }),
    0.334,
  );
  bot = para(
    u,
    bot - 0.165,
    panelWidth,
    "Hatch marks shear piers. Distribute reaction by credited length. Tie is gross end force before gravity relief. See 5 / S-6.",
    0.114,
  );
  const local = M.trial.local;
  bot = table(
    u,
    bot - 0.205,
    [0.983, 1.287, 1.228, 1.292, 1.284],
    "BAND REACTIONS AT WALLS",
    ["LINE", "ASD, K", "ASD, PSI", "DOWN, K", "LIFT, K"],
    faces.map((f) => {
      const a = local.walls[f];
      return [f, kip(a.service), String(Math.ceil(a.psi)), kip(a.down), kip(a.lift)];
    }),
    0.32,
  );
  bot = para(
    u,
    bot - 0.16,
    panelWidth,
    "One 7 5/8 in. square seat. Limit 0.25 f'm = " +
      local.target +
      " psi. Vary E by pair. Check simple and continuous spans. Down and lift precede wall overturning. Include both bands at corners.",
    0.113,
  );
  const key = bot - 0.279;
  disk(u + 0.116, key, 0.036, ink, ink, 0.18);
  caps(u + 0.302, key, "ONE #5", 0.104);
  disk(u + 1.517, key, 0.087, white, ink, 0.25);
  disk(u + 1.517, key, 0.036, ink, ink, 0.18);
  caps(u + 1.703, key, "ONE #6", 0.104);
  box(u + 2.828, key - 0.134, 0.268, 0.268, ink, white, 0.35);
  for (const a of [-0.061, 0.061])
    for (const b of [-0.046, 0.046]) disk(u + 2.962 + a, key + b, 0.021, ink, ink, 0.13);
  caps(u + 3.266, key, "FOUR #6 AT PIER END", 0.104);
  call("S-3", 3, X(12.43), Y(5.741), X(10.333) - X(12.43), Y(0.858) - Y(5.741), "S-3");
  jamb(s);
  const b = view(s, "BAND", [L, 1.96], [-0.25, -0.48, 56.25, 10.28], 32);
  for (const o of M.openings.filter((o) => o.face === "EAST")) {
    const u = (o.a + o.b) / 2;
    b.mark(u, 5.94, o.mark, 0.129);
    b.mark(u, 5.16, foot(o.width) + " R.O.", 0.117);
    b.mark(u, 4.348, o.sill ? "SILL  +2'-0\"" : "FULL HEIGHT", 0.098, mid);
  }
  b.mark(28, 8.85, "TB1   /   8 x 20 CONT.", 0.112);
  b.mark(7, 8.84, "2 - #5 T & B", 0.108);
  b.mark(49, 8.84, "#3 AT 8 IN.", 0.108);
  b.dy([0, 8, H], 0.16, -1.25);
  b.dy([0, 2, 8], 55.82, 57.19);
  b.lead("SW-E1   /   5 ON S-6", [9.426, 3.081], [15.66, 3.903], "right");
  b.lead("SW-E2", [17.327, 3.081], [40.33, 3.966], "left");
  for (const t of [
    M.trusses[0],
    M.trusses[6],
    M.trusses[13],
    M.trusses[14],
    M.trusses[15],
    M.trusses[22],
    M.trusses[28],
  ]) {
    b.mark(t.x, 10.63, t.id, 0.094);
    line(b.X(t.x), b.Y(10.043), b.X(t.x), b.Y(10.312), ink, 0.18);
  }

  detailName("S-3", 2, "EAST MASONRY ELEVATION", 1.52, 1.19, 7.58, 32);
  detailName("S-3", 1, "MASONRY AND LINTEL PLAN", 1.52, 6.37, 7.58, 32);
  scaleBar(18.45, 1.14, 3, 0.375);
  put("PLAN NORTH SMALL", 24.953, 6.204, 0, 0.503);
  const x = sideX;
  let y = table(
    x,
    22.92,
    [0.69, 1.03, 1.08, 1.12, 1.1, 1.06],
    "TB1 AND TB2   /   MASONRY OPENINGS",
    ["MARK", "START", "END", "CLEAR", "M, K-FT", "V, K"],
    M.openings.map((o) => [
      o.mark,
      fmt(o.a),
      fmt(o.b),
      foot(o.width),
      fmt(M.trial.simple[o.mark].Mu),
      fmt(M.trial.simple[o.mark].Vu),
    ]),
    0.342,
  );
  y = noteBlock(
    x,
    y - 0.65,
    wide,
    "MASONRY AND LINTELS",
    [
      "Stations in feet, north from south finish face at E and W, west from east face on end walls. Dimension strings govern. E3 includes both sidelights. See B-1.",
      "Soffit at 8 ft. TB1 east and west, 8 x 20 in. TB2 north and south, 8 x 18 in. Keep a 2 in. gap below the end pairs. Infill at W2, W3 and W4.",
      "M and V are factored moment and shear between cell centers 4 in. past jambs. Vary E by pair at the bands. TB2 carries trim and self-weight, with no vertical truss load.",
      "Grout cores solid. Fit block modules and bond at corners. Form closures where centers miss layout. Check bearing on actual bed joints and cell geometry.",
    ],
    0.89,
  );
  y = table(
    x,
    y - 0.27,
    [1.58, 1.46, 1.59, 1.45],
    "CONTINUOUS BAND   /   ENVELOPES",
    ["WALL", "M+, K-FT", "M-, K-FT", "V, KIP"],
    faces.map((f) => {
      const n = M.trial.bands[f];
      return [f, fmt(n.Mpos), fmt(n.Mneg), fmt(n.Vu)];
    }),
    0.319,
  );
  noteBlock(
    x,
    y - 0.64,
    wide,
    "WALL RESTRAINT",
    [
      "Verticals at 32 in. maximum. Use #6 at east jambs and east corners. Develop into TB1 and F1E. For single bars take 0.75 Fy As, 19.80 kip for #6 and 13.95 kip for #5.",
      "At both ends of each hatched pier use four #6 in an 8 in. square formed end. Take tension at 0.90 Fy As. See 5 / S-6 for overturning and direct bearing.",
      "Anchor for continued uplift. Check laps, hooks and ties. Partition framing and glazing are nonbearing. Brace walls during erection.",
      "Short returns carry gravity only. No in-plane lateral credit is taken for them.",
    ],
    0.82,
    5,
  );
}
// Framing is projected in plan. Members and load areas share the extents used
// in the tributary analysis. The roof starts 18 in. beyond each end frame face.
const R = B.roof,
  clip = R.clip / R.pitch;
const ridgeY = 12,
  gableY = ridgeY - (R.ridge - R.entryZ) / R.pitch;
model("FRAMING", "S-FRAM", () => {
  layer("S-LOAD", () => {
    box(-1.5, -13.5, 59, 51, mid, tone, 0.25);
    for (let x of [6, 38]) {
      box(x, R.dormerY, 12, M.roof.dormerEnd - R.dormerY, light, white, 0.18);
      hrect(x, R.dormerY, 12, M.roof.dormerEnd - R.dormerY, 0.552, 45, [184, 184, 184]);
    }
    const apron: Point[] = [
      [16.46, -14],
      [39.54, -14],
      [39.54, -13.5],
      [28, gableY],
      [16.46, -13.5],
    ];
    loop(apron, mid, tone, 0.25);
    d.hatch(apron, {
      pattern: { spacing: 0.48, angle: -45 },
      color: [189, 189, 189],
      lineweight: 0.13,
    });
  });
  layer("S-CONC", () => {
    for (let y of B.axes) {
      const b = y < 0 ? 0.5 : 1 / 3;
      const edge = y < 0 ? 0 : 1 / 6;
      box(edge, y - b, 56 - 2 * edge, 2 * b, ink, white, 0.4);
      hrect(edge, y - b, 56 - 2 * edge, 2 * b, 0.18, 53, light);
      dashed(-1.35, y, 57.35, y, mid, 0.33, 0.18);
    }
    for (let x of [0.5, 55.5])
      for (let y of [0.167, 0.833]) dashed(x + y - 0.5, E, x + y - 0.5, W, mid, 0.34, 0.2);
    for (let x of B.piers) {
      box(x - 0.5, P - 0.5, 1, 1, steel, white, 0.4);
      box(x - 0.371, P - 0.368, 0.742, 0.736, mid, undefined, 0.18);
      for (const u of [-0.294, 0.294])
        for (const y of [-0.295, 0.295]) disk(x + u, P + y, 0.047, ink, ink, 0.13);
    }
  });
  layer("S-FRAM", () => {
    // Fully supported trusses with a shallow clip at each end.
    for (let t of M.trusses) {
      const x = t.x,
        ln = t.kind === "HIP" ? 0.4 : 0.25;
      for (let dx of [-ply, 0, ply])
        line(
          x + dx,
          -13.5,
          x + dx,
          37.5,
          dx === 0 ? light : t.kind === "HIP" ? ink : [50, 50, 50],
          dx === 0 ? 0.15 : ln,
        );
      for (let y of B.axes) {
        const span = B.truss.bearingLength[B.axes.indexOf(y)] / 24;
        for (const s of [-1, 1]) line(x - 0.182, y + s * span, x + 0.182, y + s * span, ink, 0.3);
        disk(x, y, 0.154, white, ink, 0.3);
        if (y === E) disk(x, y, 0.073, ink, ink, 0.15);
        else line(x, y - 0.158, x, y + 0.158, ink, 0.18);
      }
      if (t.kind === "STD") for (let y of [11.75, 12.25]) line(x - ply, y, x + ply, y, mid, 0.2);
    }
    // Trial continuous lateral restraint across the repeated truss set.
    layer("S-CONN", () => {
      // X marks between paired seats are the individual eave frames on S-9.
      for (const [i, y] of [E, W].entries())
        for (const b of M.collectors.sides[i].bays) {
          box(b.left, y - 0.118, b.arm, 0.236, ink, white, 0.2);
          for (const s of [-1, 1]) line(b.left, y + 0.118 * s, b.right, y - 0.118 * s, mid, 0.18);
        }
      for (const y of new Set(M.bracing.lines.map((r) => r.y)))
        dashed(2, y, 54, y, mid, 0.34, 0.15);
    });
    // Splice across each intact end pair between webs. Stop timber at the chord faces.
    for (let x of [0, 56])
      for (let y = -12.95; y < 37.4; y += 2) {
        let dir = x === 0 ? 1 : -1;
        for (const [l, r] of [
          [-1.35, 0.375],
          [0.625, 1.875],
        ]) {
          line(x + dir * l, y, x + dir * r, y, mid, 0.18);
          line(x + dir * l, y + 0.125, x + dir * r, y + 0.125, mid, 0.15);
        }
      }
    for (let y of [-13.5, 37.5]) {
      line(-1.5, y, 57.5, y, ink, 0.5);
      line(-1.5, y + (y < 0 ? 0.16 : -0.16), 57.5, y + (y < 0 ? 0.16 : -0.16), mid, 0.25);
    }
    for (let x of [-1.5, 57.5]) {
      let dir = x < 0 ? 1 : -1;
      for (let s of [-1, 1]) line(x, 12 + s * clip, x + dir * R.clip, 12, ink, 0.4);
      line(x, -13.5, x, 37.5, ink, 0.5);
      line(x + dir * 0.148, -13.5, x + dir * 0.148, 37.5, mid, 0.25);
    }
    line(1.6, 12, 54.4, 12, ink, 0.4);
    for (let x of [6, 38]) {
      for (let u of [x, x + 12]) line(u, -6.5, u, M.roof.dormerEnd, ink, 0.4);
      for (let u = x; u <= x + 12; u += 2)
        for (const z of supportRows) {
          for (let t of [-1, 1])
            line(u - 0.089, z - t * 0.082, u + 0.089, z + t * 0.082, ink, 0.25);
        }
      for(const u of supportRows){
        for (const s of [-.19,.19])line(x,u+s,x+12,u+s,mid,.18);
      }
      for(const u of [R.dormerY,M.roof.dormerEnd])line(x,u,x+12,u,mid,.35);
      for(const u of [cheek.front,cheek.back])line(x+1,u,x+11,u,mid,.25);
      for(const t of [x+1,x+11])line(t,cheek.front,t,cheek.back,mid,.2);
    }
    for (let a of [-0.063, 0.063]) line(28 + a, gableY, 28 + a, -14, ink, 0.35);
    for (const x of [16.46, 39.54]) {
      line(x, -13.5, 28, gableY, ink, 0.4);
      const sign = x < 28 ? 1 : -1;
      line(x + sign * 0.177, -13.5, 28, gableY - 0.25, mid, 0.2);
      for (let u = -12; u < gableY - 0.5; u += 2) {
        const end = 28 + ((x - 28) * (gableY - u)) / (gableY + 13.5);
        for (const dz of [-0.063, 0.063])
          line(28 + sign * 0.086, u + dz, end + sign * 0.151, u + dz, light, 0.15);
      }
    }
    line(16.46, -14, 39.54, -14, ink, 0.5);
    box(14.25, 14.5, 2.85, 2.5, ink, white, 0.4);
    for (let y of [14.33, 17.06]) box(14, y, 4, 0.17, ink, grey, 0.25);
    line(14.25, 14.5, 17.1, 17, mid, 0.2);
    line(14.25, 17, 17.1, 14.5, mid, 0.2);
    for (const {x,y,diam,nom} of services.holes) {
      disk(x,y,diam/24,white,ink,.35);
      disk(x,y,nom/24,white,blue,.25);
      line(x-.412,y,x+.412,y,mid,.18);line(x,y-.412,x,y+.412,mid,.18);
    }
    const [a,b]=services.attic.extents;
    line(56,a,56,b,blue,.6);
    line(56,a,55.62,a,blue,.3);line(56,b,55.62,b,blue,.3);
    for (const x of B.suspension.pairs) {
      for (const y of B.suspension.rows) {
        disk(x,y,0.204,white,ink,0.35);
        disk(x,y,0.121,ink,ink,0.2);
      }
    }
    layer("S-CONN", () => {
      for (const t of M.trusses.filter((q) => q.kind === "HIP"))
        for (const r of M.bracing.endLines) disk(t.x, r.y, 0.101, white, blue, 0.25);
    });
  });
});
export function framing(s: Sheet) {
  const v = view(s, "FRAMING", [L, 7.76], [-1.72, -14.2, 57.75, 37.72], 32),
    { X, Y, lead } = v;
  const { dx, dy } = v;
  axis(v);
  dy([-13.5, P, E, W, 37.5], -1.5, -2.83);
  dy([-13.5, 37.5], 57.5, 60.793);
  dx([-1.5, 57.5], 37.51, 40);
  for (let t of M.trusses) {
    v.mark(t.x, 38.46, t.id, 0.116);
    line(X(t.x), Y(37.51), X(t.x), Y(38.07), mid, 0.18);
    v.mark(t.x, -14.82, t.id, 0.108, mid);
  }
  for (const y of new Set(M.bracing.lines.map((r) => r.y))) {
    const rows = M.bracing.lines.filter((r) => r.y === y);
    for (const x of [3, 53])
      v.mark(x, y, rows.map((r) => r.mark).join("/"), rows.length > 1 ? 0.098 : 0.107, blue);
  }
  for (let [j, x] of B.piers.entries()) v.mark(x, -12.38, "C" + (j + 1), 0.107);
  for (let x of [10.3, 45.7]) v.mark(x, 35.5, "TB1", 0.121);
  for (let x of [5, 51]) v.mark(x, 0.5, "TB1", 0.123);
  for (let x of [12, 44]) v.mark(x, P, "PB1", 0.123);
  for(const q of services.holes)v.mark(q.x,q.y+(q.id==="KH"?-.795:.73),q.id,.109,blue);
  const [aa,bb]=services.attic.extents;
  lead("AH1", [X(58.252),Y(5.143)],[56,(aa+bb)/2]);
  v.mark(28, 12, "MAIN RIDGE    EL 39.50", 0.14);
  v.mark(28, 25.67, "PAIRED WOOD TRUSSES", 0.193);
  v.mark(28, 24.61, "T02 TO T28   /   PAIRS AT 2 FT O.C.", 0.152);
  v.mark(28, 23.67, "TWO 1 1/2 IN. PLIES   /   THREE BEARINGS", 0.114);
  dx([20, 22, 24, 26, 28, 30, 32, 34, 36], 23.03, 22.15);
  dx([0.5, 2, 4, 6, 8], 35.823, 36.683);
  dx([48, 50, 52, 54, 55.5], 35.823, 36.683);
  dx([6, 18], M.roof.dormerEnd, 11.125);
  dx([38, 50], M.roof.dormerEnd, 11.125);
  for (let x of [9.05, 47.03]) {
    arrow(X(x), Y(22.4), X(x), Y(27.1), 0.144, mid, 0.3);
    v.mark(x, 21.64, "5 1/4 : 12", 0.124);
    arrow(X(x), Y(8.27), X(x), Y(4.98), 0.145, mid, 0.3);
    v.mark(x, 8.95, "1 1/4 : 12", 0.112);
  }
  for (let [x, y, r] of [
    [12, 3.54, "D1"],
    [44, 3.54, "D2"],
    [28, -6.37, "G1"],
  ] as const) {
    v.mark(x, y, r + "    /    OVERBUILD", 0.137);
    v.mark(x, y - 0.77, r[0] === "D" ? "12 FT SHED" : "ENTRY GABLE", 0.107);
  }
  // The note lies inside one clear bay. Use the modeled hanger as the witness.
  for(const [x,y,u,z,t,side] of [
    [19.621,17.208,17.10,16.95,"CHASE\n800 LB","right"],
    [3.718,28.894,0.5,27.66,"T01\n5 / S-9","right"],
    [39.674,30.396,38,35.5,"TIE\n1 / S-6","right"],
    [54.203,17.243,56.50,16.8,"CLIP\nHIP","left"],
    [4.372,-7.077,B.suspension.pairs[1],B.suspension.rows[0],"SWING\n4 PTS","left"],
    [19.677,9.047,18,supportRows[3],"D1\nSEAT","right"],
  ] as const) lead(t,[X(x),Y(y)],[u,z],side);
  call("S-4", 1, X(49.4), Y(31.66), X(52) - X(49.4), Y(W - 0.26) - Y(31.66));
  call("S-4", 4, X(5.91), Y(-5.73), X(8.38) - X(5.91), Y(-10.76) - Y(-5.73));
  call("S-4", 3, X(34.616), Y(4.703), X(32) - X(34.616), Y(0.817) - Y(4.703), "S-7");
  call("S-4", 4, X(41.33), Y(-8.13), X(38) - X(41.33), Y(-10.75) - Y(-8.13), "S-7");
  lead("EAVE\n3 / S-9", [X(19.68), Y(-3.21)], [19, 0.55],"right");
  v.mark(28, 31.33, "SOLID CENTER  =  KEY AT E      /      LINE  =  SLIDE AT P AND W", 0.109);
  v.mark(28, 30.56, "E-W SHEAR AT E ONLY   /   SEE S-9", 0.103, mid);
  for (const [y, sign] of [
    [33.22, -1],
    [-8.8, 1],
  ]) {
    refTag(X(12), Y(y), 2, "S-5", "S-4", -1);
    line(X(12), Y(y + sign * 0.8), X(12), Y(y + sign * 2.43), ink, 0.4);
    line(X(12), Y(y + sign * 2.43), X(11.56), Y(y + sign * 2.43), ink, 0.35);
  }
  refTag(X(0.5), Y(22.5), 1, "S-8", "S-4", -1);
  refTag(X(28), Y(28.7), 1, "S-7", "S-4", -1);
  refTag(X(55.5), Y(26.9), 2, "S-7", "S-4", -1);
  bottom("S-4", "ROOF FRAMING PLAN", 7.76);
  const x = sideX;
  let y = table(
    x,
    22.97,
    [0.83, 0.96, 0.97, 0.97, 0.97, 1.38],
    "S0 AND PEAK LIFT   /   LB PER PAIR",
    ["ID", "x, FT", "P", "E", "W", "LIFT / LINE"],
    M.trusses.map((t) => {
      const lift = t.low.map((q, i) => -q + Math.abs(t.delta[i]));
      const k = lift.indexOf(Math.max(...lift));
      return [
        t.id,
        fmt(t.x),
        ...t.gravity.map((r) => Math.round(r) + ""),
        Math.ceil(lift[k]) + "  " + B.support[k],
      ];
    }),
    0.315,
  );
  y = noteBlock(
    x,
    y - 0.67,
    wide,
    "REACTION SCHEDULE",
    [
      "P, E and W show S0 at level seats, positive down. Lift is peak factored uplift at one bearing, including both E offsets on S-7.",
      "Measure x north from the south face to the ply seam. T01 and T29 sit 6 in. inboard. Keep both clear of TB2 per 1 / S-8.",
      "Each row covers both plies. See S-1 for totals, S-8 for ties and shear at E, and S-9 for the wind load path.",
    ],
    0.93,
    1,
    0.114,
  );
  y = table(
    x,
    y - 0.23,
    [1.21, 1.57, 1.54, 1.76],
    "PORCH FRAME   /   PB1 ON C1 TO C8",
    ["COLUMN", "x, FT", "DOWN, K", "LIFT, K"],
    M.trial.posts.map((p) => [p.mark, fmt(p.x), kip(p.max), kip(p.uplift)]),
    0.306,
  );
  noteBlock(
    x,
    y - 0.62,
    wide,
    "ROOF ASSEMBLY",
    [
      "At PB1 vary E by pair for each column. Carry factored uplift through F3 to F2P. See 4 / S-6 and 3 / S-8.",
      "Keep deck and pairs intact. Frame to panel points. X marks on D1 and D2 show sleeper seats. Block for 800 lb at chase. See S-1.",
      "Four swing loads at 150 lb each on T03 and T04. See S-11. Rake 18 in. beyond face. Outriggers at 24 in. o.c. See 1 / S-1 and 5 / S-9.",
      "R1 to R22 mark restraint rows. A slash pairs two heights. Open dots mark local end restraints. See 1 and 2 / S-7. No field cuts.",
    ],
    0.823,
    4,
    0.111,
  );
}
