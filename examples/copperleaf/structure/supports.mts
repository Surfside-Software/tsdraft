// Orthographic cuts in model feet. End walls are separated from the bottom
// chord between the two longitudinal bands. Only the P, E and W seats carry z.
import { ceilingEdge, plyBase, board, rim, finish, woodTop } from "./ceiling.mts";
import {
  B,
  M,
  H,
  E,
  W,
  chord,
  ply,
  model,
  view,
  box,
  line,
  layer,
  disk,
  seg,
  loop,
  surface,
  strut,
  hrect,
  dashed,
  arrow,
  grid,
  bubble,
  refTag,
  taglink,
  mark,
  detailName,
  table,
  noteBlock,
  para,
  fmt,
  kip,
  ink,
  white,
  mid,
  blue,
  red,
  steel,
  tone,
  grey,
  light,
  sage,
  pale,
  type Point,
  type Sheet,
} from "./drawing.mts";
import { band, seatInSection } from "./roofwork.mts";
import {
  wood,
  bolt,
  rc,
  rect,
  pattern,
  stirrup,
  bend,
  cut as sectionBreak,
  batts,
  axis,
  angleSteel,
} from "./materials.mts";
import { rainScreen, lining, elevationSash } from "./envelope.mts";
import { ps, pedestalElevation } from "./postwork.mts";
const gap = B.truss.endGap / 12,
  top = H - gap,
  end = M.collectors.end,
  flow = end.parallel;
const south = M.openings.filter((o) => o.face === "SOUTH");
const studs = Array.from({ length: end.count }, (_, j) => E + 1 / 3 + (j + 0.5) * end.step);
const trial = M.trial;
const peak = trial.posts.reduce((a, b) => (a.net >= b.net ? a : b));
const pin = chord / 2;

// Looking toward the south from the occupied side, y increases to the right.
model("END-WALL", "S-MASN", () => {
  layer("S-MASN", () => {
    box(1 / 6, 0, 36 - 1 / 3, 8, ink, white, 0.35);
    for (let i = 0; i < 12; i++) {
      const z = (i * 2) / 3;
      if (i) for (const c of [z, z + 0.026]) line(1 / 6, c, 36 - 1 / 6, c, [165, 165, 165], 0.13);
      for (let x = 1 / 6 + (i % 2 ? 2 / 3 : 4 / 3); x < 35.81; x += 4 / 3)
        line(x, z, x, z + 2 / 3, sage, 0.15);
    }
    for (const x of M.bars.SOUTH) {
      const sill = south.find((o) => x > o.a && x < o.b);
      const height = sill ? sill.sill / 12 : 8;
      box(x - 0.206, 0, 0.412, height, light, white, 0.13);
      pattern(rect(x - 0.206, 0, 0.412, height), "grout", 1.52);
      line(x, 0, x, height, ink, 0.3);
    }
    for (const o of south) {
      const z = o.sill / 12;
      box(o.a, z, o.width, 8 - z, ink, white, 0.4);
      elevationSash(o.a + 0.097, z + 0.094, o.width - 0.194, 8 - z - 0.19, [141, 141, 141]);
      box(o.a - 0.063, z - 0.136, o.width + 0.126, 0.136, mid, white, 0.25);
      for (const x of [o.a - 1 / 3, o.b + 1 / 3]) {
        box(x - 1 / 3, 0, 2 / 3, 8, mid, white, 0.2);
        pattern(rect(x - 0.215, 0, 0.43, 8), "grout", 1.43);
        line(x, 0, x, 8.84, steel, 0.25);
      }
    }
    for (const a of M.lateral.walls.SOUTH.piers)
      for (const x of [a.a, a.b - 2 / 3]) {
        rc(x, 0, 2 / 3, 8, 0.4, 1.31);
        for (const u of [x + 1 / 3 - 1.75 / 12, x + 1 / 3 + 1.75 / 12]) line(u, 0, u, 8, ink, 0.35);
        for (let z = 0.25; z < 8; z += 0.5) line(x + 0.125, z, x + 0.542, z, mid, 0.18);
      }
    rc(0, -1 / 3, 36, 1 / 3, 0.3, 1.4);
    line(0.041, -0.249, 35.96, -0.249, ink, 0.35);
    sectionBreak(0.01, -0.329, 35.99, -0.329, 0.109);
  });
  layer("S-CONC", () => {
    rc(E + 1 / 3, 8, W - E - 2 / 3, top - 8, 0.4, 1.33);
    for (const x of [E, W]) band(x - 1 / 3, 8, 2 / 3, H - 8, 1.014);
    for (const x of M.bars.SOUTH) {
      if (x === E || x === W) continue;
      const bound = M.lateral.walls.SOUTH.piers.some(
        (p) => Math.abs(p.a + 1 / 3 - x) < 0.001 || Math.abs(p.b - 1 / 3 - x) < 0.001,
      );
      for (const u of bound ? [x - 1.75 / 12, x + 1.75 / 12] : [x])
        line(u, 8, u, top - 0.32, ink, 0.25);
    }
    for (const z of [8.18, top - 0.18]) line(0.4, z, 35.6, z, steel, 0.35);
    for (let x = 1.14; x < 35.05; x += 2 / 3) line(x, 8.14, x, top - 0.14, mid, 0.18);
  });
  layer("S-FRAM", () => {
    const tr = M.frames[0],
      cut = H + 1.41;
    for (const [kind, i, j, a] of tr.members) {
      if (kind !== "DG" && kind !== "VT") continue;
      let [x, z] = tr.nodes[Number(i)],
        [u, v] = tr.nodes[Number(j)];
      if (z > v) {
        [x, u] = [u, x];
        [z, v] = [v, z];
      }
      if (x < E - 0.01 || x > W + 0.01) continue;
      const end = Math.min(cut, v);
      const xx = x + ((u - x) * (end - z)) / (v - z);
      strut(x, z, xx, end, Number(a) / 18, white, 0.25);
      if (v > cut) {
        const off = Number(a) / 36;
        sectionBreak(xx - off, end, xx + off, end, 0.047);
      }
    }
    // The short west vertical ends inside the cut. Keep the heel at the
    // actual upper chord elevation rather than extending the web to the cut.
    const zW = tr.nodes.at(-1)![1],
      dh = (5.5 / 24) * Math.hypot(1, B.roof.pitch);
    const edge = W + 1 / 3;
    loop(
      [
        [W - (cut - zW - dh) / B.roof.pitch, cut],
        [edge, zW - B.roof.pitch / 3 + dh],
        [edge, zW - B.roof.pitch / 3 - dh],
        [W - (cut - zW + dh) / B.roof.pitch, cut],
      ],
      ink,
      white,
      0.3,
    );
    box(0, H, W + 1 / 3, chord, ink, white, 0.35);
    for (const x of [E, W]) seatInSection(x, H, x === E);
    sectionBreak(0.002, H, 0.002, H + chord, 0.048);
  });
  layer("S-CONN", () => {
    box(E + 1 / 3, 8.85, end.clear, 0.48, blue, pale, 0.25);
    for (const z of [8.925, 9.266]) line(E + 1 / 3, z, W - 1 / 3, z, mid, 0.18);
    for (const x of studs) {
      box(x - 0.16, 8.855, 0.32, 0.47, blue, white, 0.2);
      for (const z of [8.96, 9.21]) {
        disk(x, z, 0.044, white, ink, 0.2);
        disk(x, z, 0.022, ink, ink, 0.15);
      }
    }
  });
});
function endWall(s: Sheet) {
  const v = view(s, "END-WALL", [2.22, 15.19], [-0.06, -0.41, 36.05, 11.53], 24);
  const { X, Y, lead } = v;
  v.dx([0, ...south.flatMap((o) => [o.a, o.b]), 36], -1 / 3, -1.29);
  v.dx([E, W], 11.42, 15.16);
  v.dy([0, 8, top], [1 / 6, 1 / 6, E + 1 / 3], -1.36);
  for (const x of [E, W]) {
    grid(X(x), Y(14.13), x === E ? "E" : "W", red);
    dashed(X(x), Y(11.15), X(x), Y(13.62), mid, 0.125, 0.18);
  }
  for (const o of south) bubble(X((o.a + o.b) / 2), Y((8 + o.sill / 12) / 2), o.mark, 0.211);
  for (const [j, a] of M.lateral.walls.SOUTH.piers.entries())
    v.mark((a.a + a.b) / 2, 3.25, "SW-S" + (j + 1), 0.119, blue);
  v.mark(10.02, 8.51, "TB2    /    TOP  28.00", 0.118);
  v.mark(24.47, 8.51, "8 x 18 IN. BAND    /    SOFFIT  26.50", 0.116);
  v.mark(19.21, 1.49, "8 IN. FULLY GROUTED C.M.U.", 0.125);
  lead("TB1 SEAT\nEL 28.17", [4.09, 21.71], [E + 0.082, H - 0.1]);
  lead("T01   /   PARTIAL VIEW", [7.13, 21.63], [7.72, H + pin]);
  lead("LEDGER AT TB2\nCEILING OMITTED", [15.65, 21.63], [studs[16], 9.21]);
  lead("TB1 SEAT", [18.94, 21.67], [W - 0.075, H - 0.11]);
  for (const side of [1, -1])
    arrow(X(18), Y(12.25), X(18 + side * 3.32), Y(12.25), 0.16, blue, 0.35);
  v.mark(18, 12.25, flow.toLocaleString("en-US") + " PLF   /   U", 0.138, blue);
  v.mark(18, 13.36, end.count + " EMBED GROUPS   /   24 IN. MAXIMUM", 0.118);
  refTag(X(22.79), Y(11.54), 2, "S-8", "S-8");
  line(X(22.79), Y(10.94), X(studs[13]), Y(9.21), ink, 0.2);
  detailName("S-8", 1, "SOUTH END WALL   /   INTERIOR ELEVATION", 1.53, 12.93, 8.85, 24);
  para(
    10.76,
    13.23,
    10.47,
    "At T29 use the north openings on S-3. Distribute the embed groups equally with half a space at each end. U is strength shear along TB2. Leave the 2 in. gap open. No ties from the ledger to the truss.",
    0.117,
  );
}

// Section at the end pair. The outside gable and inside ledger are
// separate from both truss plies. Local z=0 is the chord soffit.
model("WALL-LEDGER", "S-CONN", () => {
  const bot = -gap - 1.5;
  band(-1 / 3, bot, 2 / 3, 1.5, 0.482);
  lining(1 / 3, bot, finish, 1, false);
  rainScreen(-1 / 3, bot, -gap - 0.074, 1, 0.648);
  for (const x of [-ply, 0]) {
    wood(x, 0, ply, chord, ink, 0.35);
    line(x + 0.023, 0.131, x + 0.023, 0.248, [140, 140, 140], 0.13);
  }
  // Sliding closure is outboard of the bottom chord. The gable shoe
  // and shelf studs on opposite sides are staggered along the band.
  layer("S-CONN", () => {
    box(-0.49, -gap, 0.065, 0.778, mid, white, 0.2);
    line(-0.469, -gap, -0.469, 0.601, mid, 0.15);
    for (let z = -0.076; z < 0.579; z += 0.242) {
      line(-0.492, z, -0.385, z, mid, 0.18);
      line(-0.493, z - 0.016, -0.493, z + 0.016, mid, 0.2);
    }
    box(-5 / 12, -gap + 0.025, 2.5 / 12, 0.753, ink, white, 0.3);
    box(-5 / 12 + 0.011, -gap + 0.044, 2.5 / 12 - 0.022, 0.734, mid, white, 0.2);
    angleSteel(-0.356, -gap, 0.163, 0.746, 0.023, 1, -1);
    box(-0.437, -gap, 0.246, 0.024, ink, grey, 0.25);
    for (const z of [-gap - 0.287, -gap - 0.671]) {
      box(-0.336, z - 0.013, 0.226, 0.026, mid, white, 0.2);
      box(-0.127, z - 0.035, 0.022, 0.07, ink, grey, 0.2);
      line(-0.372, z - 0.043, -0.357, z - 0.017, ink, 0.18);
    }
    for (const z of [-gap + 0.059, -gap + 0.249]) bolt(-0.314, z, 0.015);
    seg(
      [
        [-0.491, -gap - 0.072],
        [-0.491, -gap - 0.035],
        [-0.438, -gap - 0.026],
        [-0.438, -gap + 0.126],
      ],
      ink,
      0.25,
    );
    sectionBreak(-0.493, 0.611, -0.209, 0.611, 0.032);
  });
  ceilingEdge(1 / 3, 0, 1.883, true, true);
  // Clamped timber rim and positive attachments on both pressure signs.
  layer("S-EDGE", () => {
    const a = 1 / 3 + 0.021,
      b = a + 2.5 / 12;
    for (const x of [a + 0.055, b - 0.055]) {
      box(x - 0.024, woodTop + 0.021, 0.048, 0.018, ink, white, 0.18);
      line(x - 0.026, woodTop + 0.011, x + 0.026, woodTop + 0.011, ink, 0.25);
      box(x - 0.007, plyBase - 0.028, 0.014, woodTop - plyBase + 0.049, mid, white, 0.15);
    }
    for (const u of [0.812, 1.503]) {
      line(u, board + 0.008, u, rim + 0.102, mid, 0.2);
      line(u - 0.022, board + 0.008, u + 0.022, board + 0.008, ink, 0.25);
      line(u - 0.041, plyBase + 0.03, u + 0.037, plyBase + 0.03, mid, 0.15);
    }
    for (const x of [0.954, 1.273, 1.733]) {
      line(x, finish + 0.018, x, board + 0.032, mid, 0.18);
      line(x - 0.011, finish + 0.016, x + 0.011, finish + 0.016, mid, 0.15);
    }
    sectionBreak(1.881, finish, 1.881, woodTop, 0.046);
  });
});
function ledger(s: Sheet) {
  const v = view(s, "WALL-LEDGER", [25.59, 20.83], [-0.54, -1.7, 1.902, 0.651], 4);
  const { X, Y, lead } = v;
  v.dx([-1 / 3, 1 / 3], -gap - 1.5, -1.866);
  v.dy([-gap - 1.5, -gap], -0.5, -1.166);
  v.dy([-gap, 0], [0.29, ply], 0.239);
  v.dx([-ply, ply], chord, 0.531);
  v.dy([finish, 0], [1.88, ply], 2.045);
  v.mark(0, -1.157, "TB2", 0.135);
  v.mark(0.176, 0.664, "T01 / T29", 0.113);
  v.mark(1.422, -1.352, "INTERIOR", 0.113);
  v.mark(-0.943, -1.39, "OUTSIDE", 0.106, mid, 90);
  lead("GABLE STUD", [23.397, 22.28], [-0.381, 0.373]);
  lead("STEEL SHOE", [23.897, 20.128], [-0.297, -gap + 0.012]);
  lead("2 - #5 T&B", [23.867, 17.6], [-0.151, -gap - 1.318]);
  lead("KEEP GAP CLEAR", [28.02, 22.34], [ply, 0]);
  lead("CLAMP AT 3x RIM", [28.166, 20.612], [0.465, -0.18]);
  lead("2x4 JOIST", [30.56, 20.612], [1.195, -0.219]);
  lead("CAST-IN PLATE", [28.02, 17.763], [0.32, -0.782]);
  lead("SHELF ANGLE", [27.935, 18.54], [0.573, plyBase - 0.016]);
  lead("23/32 IN. PLYWOOD", [29.782, 18.127], [1.514, plyBase + 0.03]);
  lead("GYPSUM ON CHANNELS", [30.916, 17.253], [1.815, finish + 0.02]);
  lead("#3 AT 8 IN.", [27.87, 16.86], [0.192, -1.236]);
  v.mark(1.084, -1.823, "CEILING   +9 FT   /   EL 27.50", 0.118, blue);
  para(
    22.04,
    14.57,
    9.78,
    "At 24 in. maximum, each TB2 group takes " +
      (end.along / 1000).toFixed(3) +
      " kip parallel and " +
      (end.across / 1000).toFixed(3) +
      " kip normal to the wall at strength. See S-9 for directions, framing and the separate gable supports.",
    0.116,
  );
  para(
    22.04,
    13.95,
    9.78,
    "Through-fasten the rim to the shelf for both pressure signs. Keep the truss clear. Stagger gable and shelf studs along TB2. Check welds, clearances and anchor interaction.",
    0.116,
  );
  detailName("S-8", 2, "END PAIR AND CEILING LEDGER AT TB2", 22.46, 12.93, 9.36, 4);
}

// Elevation parallel to P. The pad is a local thickening of the continuous
// strip. At a post the 10 in. stem returns locally to a 12 in. pedestal.
const padDepth = B.footings.F3[1] / 12,
  padTop = -4.5 + padDepth;
model("PAD-TIE", "S-FNDN", pedestalElevation);
function pad(s: Sheet) {
  const v = view(s, "PAD-TIE", [6.13, 8.31], [-3.69, -4.63, 3.69, 1.79], 12),
    { X, Y, lead } = v;
  v.dx([-1.75, 1.75], -4.5, -5.03);
  v.dy([-4.5, padTop, -0.344], [-3.43, -1.75, -3.43], -4.04);
  v.dx([-0.5, 0.5], 1.61, 2.174);
  for (const sign of [-1, 1]) {
    arrow(X(sign * 1.12), Y(-2.24), X(sign * 2.86), Y(-2.24), 0.172, blue, 0.35);
    v.mark(sign * 2.31, -1.91, "INTO F2P", 0.122, blue);
    arrow(X(sign * 0.804), Y(0.4), X(sign * 0.804), Y(1.594), 0.16, red, 0.4);
  }
  v.mark(0, -2.27, peak.mark, 0.136);
  v.mark(0, -3.57, "F3", 0.132);
  lead("4 - #5 VERTICAL\nTHROUGH JOINT", [4.67, 9.61], [-ps.bar, 0.51]);
  lead("POST CORE\nWRAP OMITTED", [7.75, 9.36], [0.49, 0.13]);
  lead("2 - #8 TOP AND\nBOTTOM THROUGH F3", [3.69, 8.916], [-2.06, -0.58]);
  lead("#3 CLOSED TIES\nAT 8 IN.", [9.31, 8.73], [2, -1.033]);
  lead("HOOK INTO PAD", [9.591, 5.651], [0.936, ps.hook]);
  v.mark(0, 3.042, "FACTORED BASE UPLIFT    " + kip(peak.net) + " KIP", 0.145, red);
  para(
    1.21,
    2.91,
    9.62,
    peak.mark +
      " example. Use post table for each base. Widen 10 in. stem to 12 in. at posts. Continue two #8 T&B through F3. At d = 40 in., F2P demand " +
      fmt(trial.porchStem.moment) +
      " kip-ft and " +
      fmt(trial.porchStem.transverse) +
      " kip. Design strengths " +
      fmt(trial.porchStem.flexure) +
      " kip-ft and " +
      fmt(trial.porchStem.shear) +
      " kip.",
    0.117,
  );
  para(
    1.21,
    2.29,
    9.62,
    "F3 two-way shear at d/2. With d = " +
      trial.local.post.d +
      " in. and perimeter " +
      trial.local.post.b0 +
      " in., " +
      kip(trial.local.post.direct) +
      " kip down and " +
      kip(trial.local.post.reverse) +
      " kip reverse vs " +
      kip(trial.local.post.phiVc) +
      " kip. Axial only. Verify joint shear, moment transfer, anchorage and hooks.",
    0.117,
  );
  detailName("S-8", 3, "TYPICAL POST UPLIFT   /   F3 INTO F2P", 1.53, 1.31, 9.18, 12);
}

// View looking down through the upper reinforcement. The projected tie
// legs are staggered clear of the grouped and single starters.
const outer = B.gradeBeam.stem / 24;
const barRad = B.gradeBeam.barDiameter / 24;
const offset = outer - (2 + 0.375) / 12 - barRad;
const tie = outer - (2 + 0.1875) / 12;
const group = 0.5;
model("STEM-PLAN", "S-RBAR", () => {
  rc(-1.25, -outer, 2.5, 2 * outer, 0.4, 0.54);
  for (const y of [-1 / 3, 1 / 3]) dashed(-1.25, y, 1.25, y, mid, 0.113, 0.2);
  for (const x of [-7 / 6, -0.5, 1 / 6, 5 / 6])
    box(x - 0.015625, -tie, 0.03125, 2 * tie, mid, white, 0.25);
  for (const z of [-offset, offset]) {
    box(-1.25, z - barRad, 2.5, 2 * barRad, steel, white, 0.3);
    hrect(-1.25, z - barRad, 2.5, 2 * barRad, 0.081, 44, sage);
  }
  dashed(-1.26, 0, 1.26, 0, mid, 0.15, 0.15);
  disk(-0.667, 0, 5 / 192, blue, blue, 0.2);
  for (const j of [-1, 1])
    for (const k of [-1, 1])
      disk(group + (j * 1.75) / 12, (k * 1.125) / 12, 6 / 192, blue, blue, 0.2);
  dashed(group - 1 / 3, -1 / 3, group - 1 / 3, 1 / 3, mid, 0.095, 0.18);
  dashed(group + 1 / 3, -1 / 3, group + 1 / 3, 1 / 3, mid, 0.095, 0.18);
  for (const x of [-1.248, 1.248]) sectionBreak(x, -0.499, x, 0.499, 0.037);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const x = group + (a * 1.75) / 12,
        y = (b * 1.125) / 12;
      line(x - 0.047, y, x + 0.047, y, mid, 0.15);
      line(x, y - 0.047, x, y + 0.047, mid, 0.15);
    }
});
function cage(s: Sheet) {
  const v = view(s, "STEM-PLAN", [16.55, 8.18], [-1.28, -0.53, 1.28, 0.53], 4),
    { X, Y, lead } = v;
  v.dy([-0.5, 0.5], -1.25, -1.466);
  v.dx([-7 / 6, -0.5, 1 / 6, 5 / 6], 0.5, 1.126);
  v.dy([-1 / 3, 1 / 3], [1.25, 1.25], 1.461);
  lead("2 IN. FORMED\nCOVER", [13.563, 10.904], [-7 / 6, 0.324]);
  lead("#3 TIE LEGS", [15.486, 10.813], [-0.5, 0.318]);
  lead("8 IN. WALL ABOVE", [19.65, 10.813], [0.95, 1 / 3]);
  lead("#5 SINGLE STARTER", [14.07, 6.11], [-0.667, 0]);
  lead("4 - #6 AT BOUNDARY", [19.17, 6.11], [group + 1.75 / 12, -1.125 / 12]);
  lead("#10 BARS", [15.74, 5.58], [-0.14, -offset]);
  const g = M.transfer.grade;
  const y = table(
    11.66,
    5.15,
    [2.21, 1.83, 1.904, 1.72, 1.815],
    "HOUSE STEM   /   FACTORED ACTIONS AND DESIGN STRENGTH",
    ["SECTION", "M, K-FT", "FLEXURE", "V, KIP", "SHEAR"],
    (["EAST", "WEST", "SOUTH", "NORTH"] as const).map((k, i) => {
      const a = trial.envelope[k];
      return [
        ["F1E", "F1W", "F2 SOUTH", "F2 NORTH"][i],
        fmt(a.Mu),
        fmt(g.M),
        fmt(a.Vu),
        fmt(g.Vc + g.Vs),
      ];
    }),
    0.284,
  );
  para(
    11.69,
    y - 0.17,
    9.44,
    "Top bars. Allow " +
      (12 * (offset - barRad - 5 / 192)).toFixed(2) +
      " in. to #5 and " +
      (12 * (offset - barRad) - 0.375).toFixed(2) +
      " in. to #6. Four #6 at 2 1/4 by 3 1/2 in. centers leave " +
      (12 * (offset - barRad) - 1.125 - 0.375).toFixed(2) +
      " in. to #10 at crossings. Stagger ties. Verify bends with 1/2 in. aggregate.",
    0.105,
  );
  para(
    11.69,
    y - 0.806,
    9.44,
    "At d = 44 in. take two #10 top and bottom and two #3 legs at 8 in. on a 12 in. web. Confirm shear transfer across the joint per 3 / S-6. Omit the footing wings in flexure.",
    0.105,
  );
  detailName("S-8", 4, "HOUSE STEM   /   STARTER LAYOUT", 12.03, 1.31, 9.1, 4);
}
function schedule() {
  const x = 22.02,
    w = 9.96;
  let y = table(
    x,
    11.792,
    [0.75, 1.07, 1.01, 1.18, 1.13, 1.014, 1.01, 1.407, 1.386],
    "SEATS   /   UPLIFT AND EAST-WEST SHEAR   /   POUNDS",
    ["LINE", "PAIR U", "PLY U", "PAIR ASD", "PLY ASD", "PAIR D", "PLY D", "V PAIR U", "V PLY U"],
    M.seats.map((q) => [
      q.axis,
      ...[q.moveLift, q.moveLift * B.truss.share, q.moveASD, q.moveASD * B.truss.share].map((n) =>
        String(Math.ceil(n)),
      ),
      String(Math.ceil(q.deadUp)),
      String(Math.ceil(q.deadPly)),
      String(Math.ceil(q.shear)),
      String(Math.ceil(q.shear * B.truss.share)),
    ]),
    0.362,
  );
  para(
    x,
    y - 0.16,
    w,
    "U is factored. Both offsets included. V at E is " +
      Math.ceil(M.seats[1].shearASD) +
      " lb ASD per pair and " +
      Math.ceil(0.6 * M.seats[1].shearASD) +
      " lb per ply. For sustained D use the larger of 60% net or half the shift less 40% dead load. At E, " +
      fmt(Math.abs(M.trusses[1].delta[1]) / 2) +
      " - " +
      fmt(0.4 * M.trusses[1].dead[1]) +
      " gives " +
      Math.ceil(M.seats[1].deadPly) +
      " lb rounded up. No wind increase for D.",
    0.118,
  );
  y = table(
    x,
    y - 1.015,
    [1.145, 1.965, 1.84, 1.59, 1.71, 1.71],
    "PORCH UPLIFT   /   FACTORED KIP   /   NO SOIL OR SLAB WEIGHT",
    ["POST", "AT PB1", "POST RELIEF", "AT BASE", "F3 RELIEF", "INTO F2P"],
    trial.posts.map((p) => [
      p.mark,
      kip(p.uplift),
      kip(p.uplift - p.net),
      kip(p.net),
      kip(p.net - p.afterPad),
      kip(p.afterPad),
    ]),
    0.34,
  );
  para(
    x,
    y - 0.156,
    w,
    "Vary E by pair. Credit 0.9 times the bare " +
      Math.round(M.postCore).toLocaleString("en-US") +
      " lb concrete shaft and F3 weight. Use 1,600 lb per post with trim for gravity. Last column gives uplift transferred to F2P.",
    0.116,
  );
  const b = M.beams.TB1;
  noteBlock(
    x,
    y - 1.26,
    w,
    "BEARING AND TRANSFER REQUIREMENTS",
    [
      "Use flush steel shim packs and adjustable, lockable ties. P and E can reverse into sustained tension. Limit E departure from the P-W line to 1/8 in. including shims, creep, connection slip and settlement.",
      "S0 at midspan, E drops " +
        trial.differential.toFixed(3) +
        " in. on 80 pci strips. With elastic pairs on a 40 pci plate, peak drop is " +
        trial.plates.soft.split.drop.toFixed(3) +
        " in. at T01 before creep and fill settlement. Survey after loading and storms. At 1/16 in. stop, shore and reassess.",
      "Peak vertical movement relative to the E-W line at TB2 is " +
        trial.endTravel.toFixed(3) +
        " in. Service slide along the chord reaches " +
        trial.axial[0].toFixed(3) +
        " in. at P and " +
        trial.axial[2].toFixed(3) +
        " in. at W. Add long-term and installation allowances.",
      "At TB1, V = " +
        fmt(trial.beams.TB1.Vu) +
        " kip. Concrete contribution " +
        fmt(b.phiVc) +
        " kip plus " +
        fmt(b.phiVs) +
        " kip from two #3 legs at 8 in. Check limits, spacing and development. Tie the recessed TB2 cage into TB1 at both ends.",
    ],
    0.886,
    1,
    0.117,
  );
}
export function supports(s: Sheet) {
  line(1, 12.34, 32.25, 12.34, mid, 0.2);
  line(21.64, 0.79, 21.64, 23.255, mid, 0.2);
  line(11.27, 0.79, 11.27, 12.34, mid, 0.2);
  endWall(s);
  ledger(s);
  pad(s);
  cage(s);
  schedule();
}
