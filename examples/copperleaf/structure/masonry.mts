// Reinforced perimeter and east face. X = station from south and Y = depth
// from the east finish face. The enlargement at E1 looks down at its north jamb.
import {
  M,
  B,
  H,
  E,
  W,
  ply,
  d,
  ink,
  mid,
  light,
  white,
  layer,
  model,
  view,
  pairEnd,
  box,
  line,
  seg,
  loop,
  disk,
  hrect,
  dashed,
  detailName,
  para,
  type Sheet,
  type Point,
} from "./drawing.mts";
import { rect, material, pattern, rc, wood, steelDot, stirrup, cut } from "./materials.mts";

type Side = keyof typeof M.lateral.walls;
const ends = (f: Side) => M.lateral.walls[f].piers.flatMap((p) => [p.a + 1 / 3, p.b - 1 / 3]);
const isBoundary = (f: Side, t: number) => ends(f).some((x) => Math.abs(x - t) < 0.001);
const sides = ["EAST", "WEST", "SOUTH", "NORTH"] as const;
const axis = (f: Side, t: number, w: number = 0): Point =>
  f === "EAST" || f === "WEST"
    ? [t, (f === "EAST" ? E : W) + w]
    : [(f === "SOUTH" ? 0.5 : 55.5) + w, t];
function run(f: Side, a: number, b: number) {
  const pt = (x: number, y: number) => axis(f, x, y);
  const s = (x: number, y: number, u: number, z: number, c = mid, w = 0.18) =>
    line(...pt(x, y), ...pt(u, z), c, w);
  const rect = (x: number, y: number, u: number, z: number) => [
    pt(x, y),
    pt(u, y),
    pt(u, z),
    pt(x, z),
  ];
  const key = M.lateral.walls[f].piers.some((p) => Math.abs(a - p.a) < 0.001);
  const handed = f === "WEST" || f === "NORTH" ? -1 : 1;
  for (const sign of [-0.5, 0.5]) s(a, sign, b, sign, light, 0.15);
  loop(rect(a, -1 / 3, b, 1 / 3), ink, white, 0.4);
  // Separate face shells and cell webs with a diagonal screen at shear piers.
  const w = 2 / 3;
  const shell = 1 / 3 - 0.095;
  for (const y of [-shell, shell]) s(a, y, b, y, mid, 0.13);
  let x = a;
  for (let k = 0; x < b - 0.1; k++) {
    const u = Math.min(x + w, b),
      sz = u - x;
    s(x, -shell, x, shell, mid, 0.15);
    if (sz > 0.38) {
      s(x + 0.069, -shell, x + 0.069, shell, light, 0.13);
      s(u - 0.057, -shell, u - 0.057, shell, light, 0.13);
    }
    if (k % 2 === 1) s(x, -1 / 3, x, 1 / 3, mid, 0.15);
    x = u;
  }
  if (key)
    d.hatch(rect(a, -1 / 3, b, 1 / 3), {
      pattern: { angle: f === "SOUTH" || f === "NORTH" ? -45 : 45, spacing: 0.16 },
      color: [114, 114, 114],
      lineweight: 0.15,
    });
  s(a, 0.449 * handed, b, 0.449 * handed, light, 0.13);
}
function opening(f: Side, a: number, b: number, door: boolean) {
  const pt = (t: number, v: number = 0) => axis(f, t, v);
  const outside = f === "SOUTH" || f === "EAST" ? -1 : 1;
  for (const k of [-0.326, 0.326]) dashed(...pt(a, k), ...pt(b, k), mid, 0.285, 0.18);
  for (const t of [a, b]) {
    const u = t === a ? t + 0.149 : t - 0.149;
    loop([pt(t, -0.18), pt(t, 0.18), pt(u, 0.18), pt(u, -0.18)], mid, white, 0.18);
    line(...pt(t, -0.18), ...pt(u, 0.18), mid, 0.13);
  }
  const stroke = (x: number, u: number, v: number) => line(...pt(x, v), ...pt(u, v), light, 0.15);
  if (!door) {
    for (const v of [-0.11, 0.08]) stroke(a + 0.149, b - 0.149, outside * v);
    for (let x = a + 3; x < b - 0.6; x += 3) line(...pt(x, -0.1), ...pt(x, 0.08), light, 0.18);
  } else if (f === "EAST") {
    for (const sign of [-1, 1]) {
      const c = (a + b) / 2 + 1.5 * sign,
        t = sign === 1 ? b : a;
      for (const z of [-0.05, 0.05]) stroke(c, t, z);
      line(...pt(c, -0.127), ...pt(c, 0.128), mid, 0.2);
    }
  }
}
import { eastBars, eastAnchors } from "./wall-steel.mts";
model("MASONRY", "S-MASN", () => {
  for (const f of sides) {
    for (const [a, b] of M.lateral.walls[f].runs) run(f, a, b);
    for (const o of M.openings.filter((o) => o.face === f)) opening(f, o.a, o.b, o.sill === 0);
  }
  for (const f of sides) {
    for (const t of M.bars[f]) {
      if (isBoundary(f, t)) {
        const [x, y] = axis(f, t);
        box(x - 1 / 3, y - 1 / 3, 2 / 3, 2 / 3, ink, white, 0.35);
        const p = (a: number, b: number) => axis(f, t + a, b);
        loop(
          [p(-0.195, -0.144), p(0.195, -0.144), p(0.195, 0.144), p(-0.195, 0.144)],
          mid,
          undefined,
          0.18,
        );
        for (const sign of [-1, 1])
          for (const cross of [-1, 1])
            disk(...p((sign * 1.75) / 12, (cross * 1.125) / 12), 0.044, ink, ink, 0.13);
      } else {
        const [x, y] = axis(f, t);
        if ((x === 0.5 || x === 55.5) && (y === E || y === W)) continue;
        const row = M.trial.local.walls[f].stations.find((v) => Math.abs(v.station - t) < 0.0001);
        if (!row) throw Error("Missing masonry seat");
        if (row.size === 6) disk(x, y, 0.167, white, ink, 0.25);
        disk(x, y, 0.071, ink, ink, 0.18);
      }
    }
  }
  for (const x of [0.5, 55.5])
    for (const y of [E, W]) {
      box(x - 1 / 3, y - 1 / 3, 2 / 3, 2 / 3, ink, white, 0.35);
      box(x - 0.227, y - 0.227, 0.454, 0.454, mid, undefined, 0.18);
      if (y === E) disk(x, y, 0.167, white, ink, 0.25);
      disk(x, y, 0.075, ink, ink, 0.18);
    }
});
const openingEast = M.openings.filter((o) => o.face === "EAST");
model("BAND", "S-MASN", () => {
  layer("S-BYND", () => {
    box(1 / 6, 0, 56 - 1 / 3, 8, mid, white, 0.35);
    for (let i = 0; i < 12; i++) {
      const z = (i * 2) / 3;
      line(1 / 6, z, 56 - 1 / 6, z, light, 0.15);
      for (let x = 1 / 6 + (i % 2 ? 2 / 3 : 4 / 3); x < 55.782; x += 4 / 3)
        line(x, z, x, z + 2 / 3, light, 0.15);
    }
    for (const o of openingEast) {
      const z = o.sill / 12;
      box(o.a, z, o.width, 8 - z, ink, white, 0.3);
      if (z > 0) {
        box(o.a, z - 0.25, o.width, 0.25, mid, white, 0.2);
        line(o.a + 0.055, z - 0.195, o.b - 0.055, z - 0.195, ink, 0.25);
        line(o.a, z + 0.073, o.b, z + 0.073, mid, 0.13);
      }
    }
  });
  layer("S-CONC", () => {
    rc(1 / 6, 8, 56 - 1 / 3, H - 8, 0.4, 1.665);
    rc(0.016, -1 / 3, 55.968, 1 / 3, 0.3, 1.556);
    line(0.19, -0.263, 55.81, -0.263, mid, 0.25);
    for (const z of [8.18, H - 0.18]) line(0.29, z, 55.71, z, ink, 0.35);
    for (let x = 0.5; x < 55.725; x += 2 / 3) line(x, 8.136, x, H - 0.136, mid, 0.15);
    for (const x of M.bars.EAST) {
      if (isBoundary("EAST", x)) {
        rc(x - 1 / 3, 0, 2 / 3, 8, 0.35, 1.51);
        for (let z = 0.25; z < 8; z += 0.5) line(x - 0.214, z, x + 0.214, z, mid, 0.18);
      } else {
        box(x - 0.225, 0, 0.45, 8, light, white, 0.15);
        pattern(rect(x - 0.225, 0, 0.45, 8), "grout", 1.735);
      }
    }
    eastBars(0, H, -0.329, [0, 56], "BAND");
  });
  eastAnchors(0, H, 0, 56);
  line(0, 0, 56, 0, ink, 0.5);
});
model("JAMB-E1", "S-MASN", () => {
  // Nominal 8 x 8 formed element. The four anchors at the wall base are the
  // same bar centers seen at 4/S-8. No glazing fastener is drilled through it.
  rc(0, -1 / 3, 2 / 3, 2 / 3, 0.5, 0.715);
  const x = 1 / 3,
    u = 1.75 / 12,
    v = 1.125 / 12,
    h = 0.5625 / 12;
  for (const a of [-1, 1]) for (const b of [-1, 1]) steelDot(x + a * u, b * v, 6);
  stirrup(x - u - h, -v - h, 2 * (u + h), 2 * (v + h), 0.073);
  seg(
    [
      [x + u, -v - h],
      [x + u - 0.099, -v - h],
      [x + u - 0.232, -v + 0.09],
    ],
    ink,
    0.3,
  );
  box(2 / 3, -1 / 3, 0.777, 2 / 3, ink, white, 0.4);
  material(rect(2 / 3, -1 / 3, 0.777, 0.101), "cast", 0.35, 0.62);
  material(rect(2 / 3, 1 / 3 - 0.101, 0.777, 0.101), "cast", 0.35, 0.62);
  for (const a of [2 / 3 + 0.031, 4 / 3]) box(a, -0.232, 0.079, 0.464, mid, white, 0.25);
  pattern(rect(2 / 3 + 0.11, -0.232, 0.559, 0.464), "grout", 0.566);
  for (const sign of [-1, 1]) {
    const k = sign > 0 ? 1 / 3 : -0.5,
      z = sign > 0 ? 1 / 3 : -0.415;
    box(-0.099, k, 1.55, 1 / 6, mid, white, 0.25);
    hrect(-0.095, z, 1.542, 0.082, 0.046, sign * 47, light);
    for (const a of [0, 1.218]) wood(a, sign > 0 ? 0.415 : -0.46, 0.2, 0.045, mid, 0.2);
    line(-0.097, sign * 0.459, 1.446, sign * 0.459, mid, 0.15);
    line(-0.097, sign * 0.5, 1.446, sign * 0.5, ink, 0.35);
    cut(1.442, k, 1.442, k + 1 / 6, 0.027);
  }
  cut(1.442, -1 / 3, 1.442, 1 / 3, 0.042);
  // Buck, joint, return, window frame and glazing, looking down.
  wood(-0.125, -0.328, 0.125, 0.647);
  box(-0.167, 0.127, 0.042, 0.373, mid, white, 0.18);
  box(-0.235, 0.5, 0.341, 0.057, ink, white, 0.25);
  box(-0.193, -0.554, 0.469, 0.054, ink, white, 0.25);
  box(-0.164, -0.501, 0.039, 0.209, mid, white, 0.2);
  box(-0.369, -0.291, 0.194, 0.429, ink, white, 0.35);
  for (const a of [-0.272, -0.144, -0.011]) box(-0.349, a, 0.151, 0.1, mid, undefined, 0.18);
  for (const a of [-0.226, 0.038]) box(-0.421, a, 0.052, 0.08, ink, white, 0.2);
  for (const z of [-0.211, -0.191, 0.058, 0.079]) line(-0.888, z, -0.373, z, mid, 0.2);
  for (const z of [-0.21, 0.065]) cut(-0.873, z - 0.031, -0.873, z + 0.037, 0.017);
  seg(
    [
      [-0.173, -0.291],
      [-0.145, -0.316],
      [-0.125, -0.291],
    ],
    ink,
    0.3,
  );
  line(-0.144, -0.309, -0.144, -0.421, mid, 0.18);
});
export function jamb(s: Sheet) {
  const v = view(s, "JAMB-E1", [16.123, 14.039], [-0.925, -0.578, 1.475, 0.603], 6);
  v.dx([0, 2 / 3], 0.31, 1.113);
  v.dy([-1 / 3, 1 / 3], 1.413, 1.782);
  v.lead("E1 FRAME", [14.97, 15.646], [-0.301, 0.101], "left");
  v.lead("4 - #6", [16.535, 15.855], [0.474, 0.096], "right");
  v.lead("GROUT", [18.441, 15.608], [1.006, 0.109], "right");
  v.lead("SEALANT", [15.244, 12.507], [-0.148, -0.3], "left");
  v.lead("#3 TIE", [17.923, 12.53], [0.415, -0.141], "right");
  detailName("S-3", 3, "JAMB AT SW-E1", 14.266, 11.791, 5.019, 6);
  para(
    13.904,
    11.179,
    5.84,
    "North jamb of E1. 2 1/4 by 3 1/2 in. bar centers. Ties at 6 in. at the jamb. Coordinate buck and frame attachments with the supplier. See 4 / S-8.",
    0.109,
  );
}
