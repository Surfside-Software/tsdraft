// A distinct horizontal load path at the head of the masonry. The end
// pairs have no diaphragm pins or lateral support reactions at TB2.
import {
  B,
  M,
  deckDepth,
  tcDepth,
  H,
  E,
  W,
  ply,
  box,
  loop,
  seg,
  line,
  disk,
  mark,
  layer,
  dashed,
  hrect,
  ink,
  light,
  mid,
  white,
  steel,
  blue,
  red,
  sage,
  tone,
  pale,
  grey,
  view,
  model,
  grid,
  detailName,
  scaleBar,
  refTag,
  taglink,
  put,
  caps,
  para,
  arrow,
  table,
  noteBlock,
  kip,
  fmt,
  away,
  foot,
  heading,
  strut,
  surface,
  type Point,
  type Sheet,
  type View,
} from "./drawing.mts";
import { band, eaveEdge } from "./roofwork.mts";
import { lining, rainScreen, head } from "./envelope.mts";
import { fixedSeat, postHalf, postFoot } from "./shoes.mts";
import {
  rc,
  steelDot,
  bearingPlate,
  pattern,
  rect,
  bolt,
  wood,
  cut as sectionBreak,
  batts,
  bend,
} from "./materials.mts";
import { ceilingEdge, plyBase, rim, finish, woodTop } from "./ceiling.mts";
const C = M.collectors,
  A = C.end,
  B1 = C.side;
const half = B.wall.core / 24,
  L = E + half,
  R = 56 - L,
  T = 36 - L;
const strength = (f: number) => (Math.ceil(f) / 1000).toFixed(3);
const asK = (f: number) => (Math.ceil(f / 10) / 100).toFixed(2);
const lp = (f: number) => Math.ceil(f).toLocaleString("en-US");
// Stagger the cross joints by four feet. Every such joint lands on a
// widened row of framing. The long seams are continuously blocked.
model("DIAPHRAGM", "S-FRAM", () => {
  layer("S-CONC", () => {
    for (const z of [E, W]) {
      box(1 / 6, z - half, 56 - 1 / 3, 2 * half, ink, tone, 0.35);
      hrect(1 / 6, z - half, 56 - 1 / 3, 2 * half, 0.195, 45, sage);
    }
    for (const x of [0.5, 55.5]) {
      box(x - half, L, 2 * half, T - L, ink, tone, 0.35);
      hrect(x - half, L, 2 * half, T - L, 0.195, 45, sage);
    }
    for (const x of [0.5, 55.5])
      for (const y of [E, W]) {
        box(x - 0.242, y - 0.242, 0.484, 0.484, blue, white, 0.3);
        disk(x, y, 0.129, blue, blue, 0.2);
      }
  });
  layer("S-FRAM", () => {
    box(L, L, R - L, T - L, ink, white, 0.25);
    for (const y of C.rows) {
      const wide = Math.abs(y % 4) < 0.0001;
      const width = (wide ? 2.5 : 1.5) / 12;
      box(L, y - width / 2, R - L, width, wide ? light : sage, white, 0.13);
    }
    for (const x of C.joints) {
      const a = x - 2.5 / 24;
      box(a, L, 2.5 / 12, T - L, light, tone, 0.15);
      line(x, L, x, T, ink, 0.3);
    }
    const cols = [L, ...C.joints, R];
    for (let j = 0; j + 1 < cols.length; j++) {
      for (let y = j % 2 === 0 ? 4 : 8; y < 35; y += 8) line(cols[j], y, cols[j + 1], y, ink, 0.3);
    }
    // 3x framing at the boundaries. Show steel embeds separate from
    // the independent roof-to-band shear frames in the truss bays.
    for (const x of [L, R - 2.5 / 12]) box(x, L, 2.5 / 12, T - L, mid, white, 0.25);
    for (const y of [L, T - 2.5 / 12]) box(L, y, R - L, 2.5 / 12, mid, white, 0.25);
  });
  layer("S-CONN", () => {
    for (const y of [L, T]) {
      line(L, y, R, y, blue, 0.5);
      for (const x of B1.positions) disk(x, y, 0.107, white, blue, 0.25);
    }
    for (const x of [L, R]) {
      line(x, L, x, T, blue, 0.5);
      for (const y of A.positions) disk(x, y, 0.107, white, blue, 0.25);
    }
    for (const y of [E, W]) {
      for (const bay of C.sides[y === E ? 0 : 1].bays) {
        const x = bay.left,
          end = bay.right;
        box(x, y - 0.117, end - x, 0.234, ink, grey, 0.25);
        line(x, y - 0.117, end, y + 0.117, ink, 0.18);
        line(x, y + 0.117, end, y - 0.117, ink, 0.18);
      }
    }
    for (const p of M.trusses) {
      box(p.x - ply, E - 0.144, 2 * ply, 0.288, blue, white, 0.25);
      line(p.x, E - 0.144, p.x, E + 0.144, blue, 0.35);
    }
    // Mark hanger locations at the intersections of each joist
    // with T02 to T28. The two end rows bear on the steel ledger.
    for (const p of M.trusses.slice(1, -1))
      for (const y of C.rows) {
        line(p.x - 0.079, y, p.x + 0.079, y, mid, 0.18);
        line(p.x, y - 0.08, p.x, y + 0.08, mid, 0.18);
      }
  });
});
function cut(v: View, n: number, dest: string, x: number, y: number, u: number, z: number) {
  const a = v.X(x),
    b = v.Y(y),
    du = v.X(u) - a,
    dv = v.Y(z) - b,
    len = Math.hypot(du, dv);
  refTag(a, b, n, dest, "S-9");
  arrow(a + (0.31 * du) / len, b + (0.31 * dv) / len, v.X(u), v.Y(z), 0.145, ink, 0.25);
}
function plan(s: Sheet) {
  const v = view(s, "DIAPHRAGM", [2.11, 8.78], [-0.05, -0.05, 56.05, 36.05], 32);
  const { X, Y, lead } = v;
  v.dx([L, R], T, 37.883);
  v.dy([L, T], L, -1.705);
  for (const y of [E, W]) {
    dashed(X(55.85), Y(y), X(57.33), Y(y), mid, 0.167, 0.18);
    grid(X(58), Y(y), y === E ? "E" : "W", red);
  }
  // Short chains witness a full panel and the stagger without hiding
  // the adjoining support line.
  v.dx([20, 24, 28, 32, 36], 32, 33.49);
  v.dy([4, 12, 20, 28], 52, 53.56);
  for (const x of [10, 46]) {
    for (const y of [E, W]) {
      const sign = y === E ? 1 : -1;
      v.mark(x, y + sign * 1.66, "TB1   /   " + (sign > 0 ? "EAST" : "WEST"), 0.133);
    }
  }
  for (const x of [2.14, 50.75]) {
    v.mark(x, 18, x < 3 ? "TB2   /   SOUTH" : "TB2   /   NORTH", 0.124, ink, 90);
    for (const y of [10, 26]) {
      for (const sign of [1, -1]) arrow(X(x), Y(y), X(x), Y(y + sign * 2.51), 0.158, blue, 0.35);
      v.mark(x, y, lp(A.parallel) + " PLF", 0.111, blue, 90);
    }
  }
  for (const x of [8, 14, 42, 48]) {
    arrow(X(x), Y(1.01), X(x), Y(4.73), 0.159, blue, 0.4);
    arrow(X(x), Y(4.68), X(x), Y(1.07), 0.16, blue, 0.35);
  }
  for (const y of [2.06, 31.48]) {
    for (const sign of [-1, 1]) arrow(X(28), Y(y), X(28 + sign * 10.97), Y(y), 0.17, blue, 0.4);
    v.mark(
      28,
      y,
      (y < 10 ? "EAST" : "WEST") +
        " EAVE   /   " +
        lp(C.sides[y < 10 ? 0 : 1].parallel) +
        " PLF ALONG BAND",
      0.127,
      blue,
    );
  }
  v.mark(28, 3.57, "E / W SHEAR AT E SEATS   /   " + lp(C.feedMax) + " PLF MAXIMUM", 0.122, blue);
  v.mark(28, 19.42, "BLOCKED PLYWOOD DIAPHRAGM", 0.198);
  v.mark(28, 18.27, "23/32 IN. STRUCTURAL PANELS   /   4 x 8 FT TYPICAL", 0.135);
  v.mark(28, 17.37, "JOISTS AT 16 IN. O.C.   /   STAGGER ENDS 4 FT", 0.127);
  v.mark(28, 16.46, "FINISHED CEILING  +9 FT   /   EL 27.50", 0.119);
  for (const x of [14, 42]) {
    for (const o of [-1, 1]) arrow(X(x), Y(18), X(x), Y(18 + o * 2.28), 0.14, ink, 0.3);
    v.mark(x, 18, "PANEL AXIS", 0.115, ink, 90);
  }
  const plus = M.trusses.find(t=>t.x===26)!;
  const butt = 28, seam = 18.73;
  // A butt line is present on alternate rows only. A hanger is a cross at a pair.
  const bay=C.joints.filter(x=>x<seam).length;
  if((butt-(bay%2===0?4:8))%8!==0 || !C.rows.includes(butt))throw Error("Missing joint at leader");
  for (const [x,y,u,z,words,side] of [
    [12.182,23.581,16,25.79,"3x BLOCKING\nAT LONG EDGES","left"],
    [19.843,26.248,seam,butt,"BUTT JOINT\nON 3x JOIST","right"],
    [39.741,24.912,38,24,"T20 HANGER\nCAPTIVE SLIDE","right"],
    [43.875,12.668,47.07,10.667,"2x4 JOISTS","left"],
    [8.49,12.82,10.13,12,"3x4 JOIST\nAT 4 FT O.C.","left"],
    [23.814,7.57,20,4.04,"BLOCK BOTH\nPANEL EDGES","right"],
    [32.269,8.91,37,L,"COLLECTOR\nBAND EMBEDS","left"],
    [27.56,23.57,plus.x,C.rows[15],"+   HANGER\nT02 TO T28","right"],
  ] as const)lead(words,[X(x),Y(y)],[u,z],side);
  cut(v, 2, "S-9", 13.31, 30.65, 13, 35.5);
  cut(v, 3, "S-9", 16.89, 5.37, 17, E);
  cut(v, 4, "S-9", 4.09, 4.52, 0.5, 0.5);
  cut(v, 2, "S-8", 5.55, 14.95, 0.83, 14.95);
  cut(v, 5, "S-9", 49.03, 30.13, 55.5, 31.17);
  detailName("S-9", 1, "CEILING DIAPHRAGM PLAN", 1.53, 7.921, 7.64, 32);
  para(
    9.59,
    8.186,
    7.73,
    "Grid north is right. Open circles mark ledger embeds. Crosses on TB1 mark eave bays. Split squares at E mark the truss shear keys. Arrows give strength demands.",
    0.112,
  );
  scaleBar(18.03, 7.94, 3, 0.375);
  put("PLAN NORTH SMALL", 22.94, 8.118, 0, 0.417);
  caps(22.94, 7.4, "GRID NORTH", 0.096, "center");
}

// Independent shear block at W, cut midway between a pair of stations.
// x is positive toward the house. z=0 is top of TB1.
const slope = B.roof.pitch,
  west = (x: number) => C.sides[1].rise + slope * x;
model("WEST-FEED", "S-CONN", () => {
  layer("S-CONC", () => {
    band(-half, -5 / 3, 2 * half, 5 / 3, 0.684);
    lining(half, -5 / 3, 9 - H, 1, false);
    rainScreen(-half, -5 / 3, -0.34, 1, 0.824);
    head(0, -5 / 3);
    ceilingEdge(1 / 3, 0, 1.575, false, true, false);
    for (const [a, b] of [
      [0.58, 0.756],
      [0.905, 1.568],
    ])
      batts(a, rim + 0.008, b - a, woodTop - rim - 0.012);
    sectionBreak(1.571, 9 - H, 1.571, 0, 0.053);
  });
  layer("S-EDGE", () => {
    const strip = (a: number, b: number, z: number, g: number, stroke = 0.3, c = white) => {
      const p: Point[] = [
        [a, west(a) - z],
        [b, west(b) - z],
        [b, west(b) - z - g],
        [a, west(a) - z - g],
      ];
      loop(p, ink, c, stroke);
      return p;
    };
    strip(-2, 1.58, 0, 0.013, 0.3, grey);
    strip(-2, 1.58, 0.013, deckDepth - 0.013, 0.35);
    line(-2, west(-2) - 0.032, 1.58, west(1.58) - 0.032, light, 0.15);
    for (let u = -1.98; u < 1.529; u += 0.463) {
      const a = Math.min(u + 0.48, 1.58);
      seg(
        [
          [u, west(u)],
          [u - 0.003, west(u) + 0.021],
          [a, west(a) + 0.017],
        ],
        ink,
        0.25,
      );
      if (u > -0.32 && u < 0.229) {
        line(u + 0.008, west(u) + 0.013, u + 0.068, west(u) - 0.145, ink, 0.18);
        line(u - 0.018, west(u) + 0.006, u + 0.026, west(u) + 0.026, ink, 0.2);
      }
    }
    eaveEdge(-2, west(-2), 1, 1.5);
    sectionBreak(1.569, west(1.569) - deckDepth, 1.569, west(1.569) + 0.033, 0.035);
    const p = strip(-0.314, 0.32, deckDepth, 0.247 - deckDepth, 0.4);
    line(...p[0], ...p[2], mid, 0.18);
    line(...p[3], ...p[1], mid, 0.18);
    strip(-0.242, 0.244, 0.247, 0.032, 0.3, grey);
    // Fixed block above, guide tongue in front and out-of-plane flanges.
    // Show uninterrupted sliding faces. No through bolt binds the two.
    loop(
      [
        [-0.18, west(-0.18) - 0.279],
        [0.18, west(0.18) - 0.279],
        [0.18, 0.38],
        [-0.18, 0.38],
      ],
      ink,
      white,
      0.35,
    );
    line(-0.159, 0.387, -0.159, west(-0.159) - 0.286, mid, 0.18);
    line(0.159, 0.387, 0.159, west(0.159) - 0.286, mid, 0.18);
    for (const i of [-1, 1]) {
      const u = i * 0.126;
      line(u, 0.607, u, west(u) - 0.106, ink, 0.2);
      box(u - 0.026, 0.597, 0.052, 0.023, ink, white, 0.2);
      bolt(u, 0.544, 0.019);
    }
    dashed(-0.171, 0.424, 0.171, 0.424, mid, 0.038, 0.18);
    dashed(-0.171, 0.47, 0.171, 0.47, mid, 0.038, 0.15);
    box(-0.078, 0.249, 0.156, 0.35, ink, white, 0.35);
    for (const u of [-0.056, 0.056]) line(u, 0.273, u, 0.583, mid, 0.18);
    for (const i of [-1, 1]) {
      strut(i * 0.216, 0.058, i * 0.063, 0.321, 0.034, grey, 0.25, ink);
      const x = i * 0.066;
      // Headed shanks in projection. Offset the ledger embed along the beam.
      box(x - 0.016, -0.706, 0.032, 0.734, ink, white, 0.25);
      box(x - 0.044, -0.74, 0.088, 0.034, ink, grey, 0.25);
      for (let m = 0; m < 5; m++)
        line(x - 0.016, -0.697 + m * 0.011, x + 0.016, -0.683 + m * 0.011, mid, 0.13);
    }
    bearingPlate(-0.274, 0, 0.548, 0.041);
    box(-0.173, 0.041, 0.346, 0.215, ink, grey, 0.35);
    box(-0.149, 0.061, 0.298, 0.175, mid, white, 0.25);
    seg(
      [
        [-0.128, 0.078],
        [-0.101, 0.058],
        [0.102, 0.058],
        [0.127, 0.078],
      ],
      mid,
      0.15,
    );
  });
});

function westCut(s: Sheet) {
  const v = view(s, "WEST-FEED", [5.486, 4.449], [-2.494, -1.993, 1.599, 1.84], 8);
  const { X, Y, lead } = v;
  v.dx([-half, half], -5 / 3, -1.838);
  v.dy([0, C.sides[1].rise], 0, -2.708);
  v.mark(0, -0.988, "TB1", 0.119);
  grid(X(-1.192), Y(-0.464), "W", red);
  for (const side of [-1, 1])
    arrow(X(-0.51), Y(0.496), X(-0.51 + side * 0.263), Y(0.496), 0.088, blue, 0.3);
  v.mark(-0.56, 0.652, "SLIP", 0.096, blue);
  lead("ROOF DECK", [3.204, 5.714], [-0.87, west(-0.87) - 0.056]);
  lead("BLOCK IN BAY", [8.03, 6.638], [0.215, west(0.215) - 0.133]);
  lead("LAPPED GUIDE", [8.43, 5.521], [0.16, 0.531]);
  lead("SHEAR STOOL", [8.293, 4.853], [0.169, 0.144]);
  lead("HEAD ANCHOR", [3.079, 2.657], [-0.067, -0.713]);
  lead("CEILING LEDGER", [8.954, 2.943], [0.431, plyBase - 0.021]);
  lead("BAND CAGE", [2.824, 2.129], [-0.194, -1.396]);
  para(
    8.096,
    4.242,
    2.919,
    "Shear along W only. Allow E-W and vertical slip here and at E. Ledger shown beyond.",
    0.108,
  );
  para(
    8.096,
    2.556,
    2.917,
    "Allow 1/2 in. each way on both axes. Peak head slip " +
      Math.max(...M.trial.guideTravel.flat()).toFixed(3) +
      " in. Verify drift and tolerances.",
    0.109,
  );
  detailName("S-9", 2, "WEST EAVE   /   SLIDING GUIDE", 1.53, 1.213, 9.22, 8);
}
// Four east eave bays. The light strips indicate the paired trusses in
// projection. The trusses pass through the wall plane between panels.
const rise = C.sides[0].rise;
model("EAST-SCREEN", "S-FRAM", () => {
  layer("S-CONC", () => {
    rc(-0.5, -5 / 3, 9, 5 / 3, 0.4, 1.18);
    for (const z of [-0.1823, -5 / 3 + 0.1823]) line(-0.5, z, 8.5, z, ink, 0.35);
    for (let x = -0.218; x < 8.5; x += 2 / 3) line(x, -1.522, x, -0.14, mid, 0.15);
    for (const x of [-0.493, 8.493]) sectionBreak(x, -5 / 3, x, 0, 0.074);
  });
  box(-0.5, rise - deckDepth, 9, deckDepth, ink, white, 0.4);
  line(-0.5, rise - 0.024, 8.5, rise - 0.024, mid, 0.15);
  for (let x = 0; x <= 8; x += 2) {
    fixedSeat(x);
    for (const a of [x - ply, x]) wood(a, rise - deckDepth - tcDepth, ply, tcDepth, mid, 0.25);
    for (const a of [x - ply, x + ply])
      dashed(a, 0.3, a, rise - deckDepth - tcDepth, light, 0.14, 0.15);
    if (x === 8) break;
    const inset = B.ceiling.postInset / 12,
      one = x + inset,
      two = x + 2 - inset;
    const l = one - 1 / 12,
      r = two + 1 / 12,
      high = rise - 0.48;
    box(l, rise - 0.345, r - l, 0.345 - deckDepth, ink, white, 0.3);
    for (const a of [0.085, 0.232]) line(l + 0.026, rise - a, r - 0.026, rise - a, light, 0.13);
    // Show the lapped faces and the lower shoe. The head can slide
    // vertically and across TB1. Vertical and EW shear come only from seats.
    bearingPlate(l + 0.08, high - 0.18, r - l - 0.16, 0.309);
    for (const a of [l + 0.226, r - 0.226]) {
      box(a - 0.071, high - 0.109, 0.142, 0.181, ink, white, 0.25);
      line(a - 0.045, high - 0.093, a - 0.045, high + 0.06, mid, 0.18);
      line(a + 0.045, high - 0.093, a + 0.045, high + 0.06, mid, 0.18);
    }
    box(l, 0.107, r - l, 0.158, ink, white, 0.3);
    box(l, high - 0.158, r - l, 0.158, ink, white, 0.3);
    for (const a of [one, two]) {
      box(a - 1 / 12, 0.265, 1 / 6, high - 0.423, ink, white, 0.35);
      for (const i of [-1, 1]) line(a + i * 0.065, 0.265, a + i * 0.065, high - 0.158, light, 0.13);
      box(a - 1 / 12, 0.047, 1 / 6, 0.06, ink, white, 0.2);
      bearingPlate(a - postHalf, 0, 2 * postHalf, 0.047);
      box(a - 0.017, -0.792, 0.034, 0.792, ink, white, 0.2);
      box(a - 0.053, -0.828, 0.106, 0.036, ink, grey, 0.25);
      for (const u of [0.15, high - 0.265]) {
        const i = a === one ? 1 : -1;
        loop(
          [
            [a - i * 0.067, u - 0.069],
            [a + i * 0.077, u - 0.069],
            [a + i * 0.077, u + 0.158],
            [a - i * 0.067, u + 0.158],
          ],
          mid,
          white,
          0.18,
        );
        disk(a, u + 0.025, 0.032, ink, ink, 0.18);
      }
    }
    strut(one, 0.191, two, high - 0.222, 0.09, white, 0.25, ink);
    strut(two, 0.191, one, high - 0.222, 0.09, white, 0.25, ink);
    for (const a of [one, two]) for (const z of [0.191, high - 0.222]) bolt(a, z, 0.028);
  }
  layer("S-BYND", () => {
    for (const z of [-0.635, -0.411]) dashed(-0.5, z, 8.5, z, mid, 0.137, 0.15);
    for (const x of [1, 3, 5, 7]) {
      box(x - 0.155, -0.635, 0.31, 0.224, mid, white, 0.2);
      for (const a of [x - 0.076, x + 0.076]) disk(a, -0.523, 0.029, ink, ink, 0.13);
    }
  });
});

function screen(s: Sheet) {
  const v = view(s, "EAST-SCREEN", [13.518, 3.03], [-0.57, -1.741, 8.57, rise + 0.08], 24);
  const { X, Y, lead } = v;
  v.dx([0, 2, 4, 6, 8], rise, rise + 0.774);
  v.dy([0, rise], -0.51, -1.374);
  v.mark(4, -1.113, "TB1   /   EAST WALL", 0.112);

  for (const a of [0, 2, 4, 6, 8])
    v.mark(a, -2.115, "T" + String(7 + a / 2).padStart(2, "0"), 0.11, mid);
  for (const side of [-1, 1])
    arrow(X(4), Y(7.431), X(4 + side * 3.713), Y(7.431), 0.14, blue, 0.35);
  lead("SLIP GUIDE", [19.42, 6.51], [7.42, rise - 0.374]);
  lead("X STRAPS", [19.33, 5.488], [7.235, 3.95]);
  lead("PAIRED TRUSS", [19.61, 4.68], [8.055, 2.39]);
  lead("LEDGER BEYOND", [19.581, 3.586], [7, -0.541]);
  para(
    18.347,
    3.002,
    2.969,
    "Each bay acts alone. Set post centers 4 1/2 in. from each pair axis. Reverse post tension and compression for opposite wind. Keep trusses clear.",
    0.112,
  );
  detailName("S-9", 3, "EAST EAVE FRAMES   /   PORCH ELEVATION", 12.02, 1.213, 9.12, 24);
}

// Section along TB1 at the southeast wall end. The two ply ties and
// the eave collector have separate attachments into a common corner cage.
import { starter } from "./wall-steel.mts";
model("CORNER-TIE", "S-CONN", () => {
  const end = 2.453,
    base = -5 / 3;
  layer("S-MASN", () => {
    box(-half, -2.24, end + half, 2.24 - 5 / 3, ink, white, 0.35);
    for (let x = -half; x < end - 0.21; x += 2 / 3) {
      const far = Math.min(x + 2 / 3, end);
      pattern(rect(x + 0.069, -2.24, far - x - 0.138, 2.24 - 5 / 3), "grout", 0.817);
      for (const u of [x + 0.069, far - 0.069]) line(u, -2.24, u, base, mid, 0.18);
      line(x, -2.24, x, base, mid, 0.25);
    }
    sectionBreak(-half, -2.238, end, -2.238, 0.044);
  });
  layer("S-CONC", () => {
    rc(-half, base, half + end, 5 / 3, 0.5, 0.59);
    sectionBreak(end - 0.003, base, end - 0.003, 0, 0.038);
    dashed(-half, -2 / 12, half, -2 / 12, mid, 0.059, 0.18);
    // Return bars below the seat. Half of each pair is behind this projection.
    for (const z of [-0.1823, base + 0.1823]) {
      const s = z < -1 ? 1 : -1;
      bend([end, z], [-0.147, z], [-0.147, z + s * 0.721], 0.137, ink, 0.4);
      bend(
        [end, z + 0.024 * s],
        [-0.115, z + 0.024 * s],
        [-0.115, z + s * 0.721],
        0.132,
        mid,
        0.18,
      );
    }
    for (let x = 0.524; x < 2.45; x += 2 / 3)
      box(x - 0.015625, -1.526, 0.03125, 1.385, mid, white, 0.18);
    starter(0, -2.24, 0, 1, 6, true, 0.4);
    // Developed anchor reinforcement. Detail a common cage at the junction
    // and individually check the adjacent frame anchor on the inboard side.
    for (const i of [-1, 1]) {
      const x = i * 0.148;
      bend([x, -2.233], [x, -0.509], [-x * 0.73, -0.509], 0.091, ink, 0.4);
      line(-x * 0.73, -0.509, -x * 0.73, -0.691, ink, 0.35);
      bend([-x * 0.73, -0.691], [-x * 0.73, -0.775], [x * 0.479, -0.775], 0.061, ink, 0.35);
      dashed(i * 0.193, -0.845, i * 0.193, -2.22, mid, 0.071, 0.18);
    }
    for (const z of [-0.889, -1.226, -1.564, -1.904, -2.127]) line(-0.211, z, 0.211, z, mid, 0.25);
  });
  // Alternate end seat with a central cast-in head in place of the standard
  // two-stud shoe. The eave post has a separate plate and anchor.
  fixedSeat(0, true);
  fixedSeat(1.5);
  for (const x of [0.375, 1.125, 1.875]) postFoot(x);
  layer("S-BYND", () => {
    for (const z of [-0.635, -0.411]) dashed(0.424, z, end, z, mid, 0.077, 0.15);
    for (const a of [0.75, 2.5]) {
      if (a > end) continue;
      box(a - 0.171, -0.635, 0.342, 0.224, ink, white, 0.25);
      for (const u of [a - 0.073, a + 0.073]) bolt(u, -0.523, 0.029);
    }
  });
});

function corner(s: Sheet) {
  const v = view(s, "CORNER-TIE", [24.89, 5.52], [-0.381, -2.291, 2.472, 0.561], 8);
  const { X, Y, lead } = v;
  v.dx([-half, 0, 1.5], [0, 0.303, 0.303], 0.881);
  v.dy([-5 / 3, 0], -0.333, -1.625);
  v.mark(2.173, -1.138, "TB1", 0.123);
  v.mark(1.43, -2.042, "GROUTED CORE", 0.103);
  for (const x of [-0.062, 0.062]) arrow(X(x), Y(0.321), X(x), Y(0.741), 0.13, red, 0.35);
  arrow(X(0.139), Y(-1.994), X(0.139), Y(-2.555), 0.115, blue, 0.35);
  lead("ADJUSTABLE\nTIES", [25.673, 6.63], [0.149, 0.216]);
  lead("BAY POST", [29.738, 6.639], [1.102, 0.254]);
  lead("ANCHOR\nHEAD", [23.976, 4.785], [-0.06, -0.668]);
  lead("HAIRPINS", [23.899, 3.626], [-0.148, -1.103]);
  lead("TO F1E", [23.147, 2.121], [-0.13, -2.045]);
  lead("E SHEAR KEY", [29.947, 4.928], [0.028, -0.237]);
  lead("LEDGER\nGROUP", [26.579, 3.892], [0.804, -0.54]);
  para(
    29.068,
    4.507,
    2.967,
    "T01 at E. Use a centered cast-in head at the end. Recess the key. Lock ties after shimming. See S-8 for demand.",
    0.112,
  );
  para(
    29.068,
    3.119,
    2.976,
    "Develop hairpins and #6 corner bar. Check breakout with post, key and ledger. Mirror at T29.",
    0.112,
  );
  detailName("S-9", 4, "END SEAT   /   LOAD TRANSFER AT CORNER", 22.46, 1.213, 9.279, 8);
}
// Normal to the south rake away from the hip. Join the outlooker to
// inboard blocking over and under the intact top chord between web nodes.
// Relative to the underside of the deck. Positive x points north.
const rakeLength = B.roof.over + 0.5,
  rakeSpacing = 2;
const rakeW = Math.abs(M.pressures["150"]["Overhang Z3"][1]) * rakeSpacing * rakeLength;
model("GABLE-GUIDE", "S-CONN", () => {
  const z = -tcDepth;
  box(-0.925, 0, 2.75, deckDepth, ink, white, 0.35);
  line(-0.925, deckDepth * 0.49, 1.825, deckDepth * 0.49, mid, 0.15);
  box(-0.925, deckDepth, 2.75, 0.022, ink, white, 0.25);
  for (const a of [-ply, 0]) wood(a, z, ply, -z, ink, 0.35);
  for (const [a, b] of [
    [-0.92, -ply],
    [ply, 1.822],
  ]) {
    box(a, z + 0.02, b - a, -z - 0.04, ink, white, 0.3);
    for (const v of [0.088, 0.344]) line(a + 0.013, z + v, b - 0.013, z + v, [151, 151, 151], 0.15);
  }
  // Fabricated bridge shown in elevation. Keep connector plates, web
  // joints and positive as well as negative moment transfer in the design.
  for (const y of [0, z - 0.024]) {
    bearingPlate(-0.718, y, 1.507, 0.022);
    for (const x of [-0.622, -0.497, 0.463, 0.662]) {
      const dir = y === 0 ? -1 : 1;
      box(x - 0.011, y < 0 ? y + 0.021 : y - 0.157, 0.022, 0.157, mid, white, 0.18);
      line(x - 0.027, y, x + 0.027, y, ink, 0.25);
    }
  }
  for (const x of [-0.913, 1.818]) sectionBreak(x, z + 0.021, x, deckDepth + 0.023, 0.038);
  // Track is tied to the rake block, not the truss. The stud slips up
  // and down and parallel to the wall. Only normal load transfers here.
  const t = z - 0.052;
  box(-0.474, t, 0.313, 0.026, ink, grey, 0.25);
  for (const x of [-0.456, -0.197]) box(x, t - 0.341, 0.023, 0.341, ink, white, 0.25);
  box(-5 / 12, -1.348, 2.5 / 12, 1.348 + t - 0.134, ink, white, 0.35);
  for (const x of [-0.397, -0.228]) line(x, -1.348, x, t - 0.153, mid, 0.2);
  line(-0.396, t - 0.151, -0.228, t - 0.151, mid, 0.2);
  for (const x of [-0.411, -0.221]) {
    line(x, t, x, z + 0.155, ink, 0.25);
    line(x - 0.024, z + 0.155, x + 0.024, z + 0.155, ink, 0.25);
  }
  box(-0.49, -1.349, 0.066, 0.394, mid, white, 0.25);
  for (const z of [-0.98, -1.128, -1.274]) line(-0.549, z - 0.093, -0.492, z, mid, 0.2);
  sectionBreak(-0.502, -1.339, -0.215, -1.339, 0.03);
});
function gable(s: Sheet) {
  const v = view(s, "GABLE-GUIDE", [27.296, 10.918], [-0.978, -1.374, 1.851, 0.119], 8);
  const { X, Y, lead } = v;
  lead("RAKE BLOCK", [25.648, 11.305], [-0.622, -0.098]);
  lead("SLIP TRACK", [25.678, 9.841], [-0.441, -0.771]);
  lead("STUD", [25.872, 9.287], [-0.365, -1.112]);
  lead("INBOARD BLOCK", [30.719, 11.147], [1.023, -0.211], "right");
  lead("SPLICE", [29.154, 9.715], [0.601, -tcDepth - 0.017], "right");
  lead("INTACT PAIR", [28.554, 9.235], [0.091, -0.406], "right");
  arrow(X(-0.17), Y(-0.897), X(0.378), Y(-0.897), 0.113, ink, 0.25);
  para(
    30.408,
    10.637,
    1.65,
    "Transfer normal load only. Allow vertical and in-plane travel.",
    0.109,
  );
  para(
    24.75,
    8.739,
    7.353,
    "Rake arms at 2 ft o.c., 2 ft from wall axis. " +
      Math.ceil(rakeW) +
      " lb and " +
      Math.ceil((rakeW * rakeLength) / 2) +
      " lb-ft per arm, ASD wind only. Splice for reversal. Base at 2 / S-8.",
    0.106,
  );
  detailName("S-9", 5, "GABLE HEAD AT RAKE", 25.139, 7.854, 6.893, 8);
}

function tables() {
  const x = 24.747,
    w = 7.394;
  let y = table(
    x,
    23.076,
    [1.016, 1.173, 1.393, 1.18, 1.265, 1.367],
    "DIAPHRAGM   /   STRENGTH AT CLEAR FACES",
    ["WIND", "BAND", "CLEAR", "V, KIP", "PLF", "CHORD, K"],
    [A, B1].map((a, j) => [
      j === 0 ? "E / W" : "N / S",
      a.wall,
      foot(a.clear),
      kip(a.shear),
      lp(a.parallel),
      kip(a.chord),
    ]),
    0.329,
  );
  para(
    x,
    y - 0.148,
    w,
    "Use full base shear and 5 percent eccentricity per S-1. V is the peak edge reaction. Chord forces act along the span on the two perpendicular edges.",
    0.112,
  );
  y = table(
    x,
    y - 0.956,
    [1.001, 0.862, 1.245, 1.468, 1.476, 1.342],
    "LEDGER GROUPS   /   STRENGTH KIP AT 24 IN.",
    ["LINE", "QTY.", "MAX. IN.", "ALONG", "NORMAL", "VECTOR"],
    [A, B1].map((a) => [
      a.wall,
      String(a.count),
      fmt(12 * a.step),
      strength(a.along),
      strength(a.across),
      strength(a.vector),
    ]),
    0.328,
  );
  para(
    x,
    y - 0.153,
    w,
    "Per edge. TB2 starts at half a space. Center TB1 groups between pairs at x = 1.25, 3, 5 through 53 and 54.75 ft. Vector combines separate maxima. Check interaction.",
    0.111,
  );
  y = table(
    x,
    y - 0.963,
    [1.414, 1.19, 1.17, 1.19, 1.21, 1.22],
    "EAVE BAY   /   N-S WIND   /   STRENGTH KIP",
    ["LINE", "BAY, IN.", "ARM, IN.", "SHEAR", "POST", "BRACE"],
    C.sides.flatMap((s) =>
      [1, 0].map((i) => {
        const p = s.bays[i];
        return [
          s.line + (i ? "   TYP." : "   END"),
          i ? "24" : "18",
          String(Math.round(p.arm * 12)),
          strength(p.shear),
          strength(p.post),
          strength(p.diagonal),
        ];
      }),
    ),
    0.304,
  );
  para(
    x,
    y - 0.143,
    w,
    "Post = shear x rise / arm at each base. Brace is the active diagonal or equivalent. Apply both base reactions to TB1. Add end post to pair uplift at the corner.",
    0.111,
  );
  const [east, west] = M.trial.corners;
  noteBlock(
    x,
    y - 1.016,
    w,
    "TRANSFER AND RESTRAINT",
    [
      "E / W wind enters the top chord above E at " +
        lp(C.feedMin) +
        " to " +
        lp(C.feedMax) +
        " plf. Carry through the pair to the E key, TB1, ceiling and TB2. P and W slide along the chord.",
      "N / S wind enters each frame above TB1. Allow 60 plf at E and 35 plf at W for steel and trim. Corner tension bounds " +
        strength(east.total) +
        " kip E and " +
        strength(west.total) +
        " kip W. See 4 below.",
      "End wall at " +
        C.edge.toFixed(2) +
        " psf. CMU and gable give " +
        lp(C.cmu) +
        " and " +
        lp(C.gable) +
        " plf at TB2. Rake takes " +
        lp(C.gable) +
        " plf. Stud moment " +
        asK(C.studM) +
        " kip-ft per foot at 11 ft 6 in.",
      "Ceiling in psf, " +
        fmt(C.ply) +
        " plywood, " +
        fmt(C.wood) +
        " wood and " +
        fmt(C.finish) +
        " finishes. Total " +
        fmt(C.weight) +
        " within 8. Use captive sliding hangers in " +
        fmt(C.headroom) +
        " in. clear.",
      "Opposing 0.18 pressures give +/-" +
        fmt(C.pressure) +
        " psf. Allow 4 psf dead load for " +
        fmt(C.net) +
        " psf net uplift. Design each hanger for " +
        Math.ceil(C.hanger) +
        " lb up and " +
        Math.ceil(C.hangerDown) +
        " lb down. Clamp each shelf group for " +
        Math.ceil(C.shelf) +
        " lb up and " +
        Math.ceil(C.shelfDown) +
        " lb down.",
      "Keep bracing separate per S-7. Verify panels, nailing, straps, anchor groups, splices and drift. Frame penetrations.",
    ],
    0.633,
    1,
    0.11,
  );
}
export function lateral(s: Sheet) {
  line(0.978, 7.274, 32.25, 7.274, mid, 0.2);
  line(24.353, 7.274, 24.353, 23.256, mid, 0.2);
  line(24.353, 11.623, 32.25, 11.623, mid, 0.2);
  for (const x of [11.27, 21.65]) line(x, 0.795, x, 7.274, mid, 0.2);
  plan(s);
  westCut(s);
  screen(s);
  corner(s);
  gable(s);
  tables();
}
