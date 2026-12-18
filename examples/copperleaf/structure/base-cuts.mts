// Sections are cut through the actual stepped foundation schedule. All
// elevations here are relative to the slab at +0'-0", not paper space.
import {
  M,
  B,
  d,
  ink,
  mid,
  light,
  white,
  layer,
  box,
  line,
  fill,
  seg,
  loop,
  dashed,
  hrect,
  type Point,
} from "./drawing.mts";
import {
  pattern,
  material,
  rect,
  rc,
  gravel,
  axis,
  bend,
  stirrup,
  steelDot,
  barDia,
  wood,
  cut,
  batts,
} from "./materials.mts";
import grades from "../data/design.json" with { type: "json" };

export const bottom = B.base - B.floor;
export type FoundationMark = keyof typeof B.footings;
export const dims = (mark: FoundationMark) => {
  const c = M.trial.cross[mark],
    h = c.stem / 24,
    s = mark === "F2P" || mark === "F3";
  return {
    h,
    b: c.width / 24,
    z: bottom + c.depth / 12,
    mat: c.pitch,
    cap: s ? -0.344 : 0,
    size: s ? 8 : 10,
  };
};
export const levels = (code: FoundationMark) => {
  const { h, z, size, cap } = dims(code);
  const radius = barDia(size) / 24;
  const tie = h - 2.1875 / 12;
  const main = h - 2.375 / 12 - radius;
  return {
    tie,
    main,
    upper: cap - 2.375 / 12 - radius,
    lower: bottom + 5.875 / 12 + radius,
    lo: bottom + 3.3125 / 12,
    hi: z - 2.3125 / 12,
  };
};
export function matSection(code: FoundationMark, x = 0, scale = 1) {
  const { z, mat, b } = dims(code),
    { lo, hi } = levels(code);
  rc(x - b, bottom, 2 * b, z - bottom, 0.5, scale);
  layer("S-RBAR", () => {
    // Main mat rods cross the footing. Dots cut the distribution layer.
    const usable = 2 * b - (2 * 3.3125) / 12;
    const n = Math.ceil((usable * 12) / mat - 1e-7);
    for (const [u, side] of [
      [lo, 1],
      [hi, -1],
    ]) {
      const transverse = code === "F2" ? u + (side * 0.625) / 12 : u;
      const other = code === "F2" ? u : u + (side * 0.625) / 12;
      line(x - b + 0.25, transverse, x + b - 0.25, transverse, ink, 0.5);
      const rods =
        code === "F3"
          ? [-usable / 2, -0.9739583333, -0.458, 0, 0.458, 0.9739583333, usable / 2]
          : code === "F2P"
            ? [-usable / 2, -0.458, 0, 0.458, usable / 2]
            : Array.from({ length: n + 1 }, (_, i) => -usable / 2 + (i * usable) / n);
      for (const a of rods) steelDot(x + a, other, 5);
    }
  });
}
// Closed web cage. Cross ties are staggered longitudinally relative to mats
// and masonry starters. Extension development and joint design remain open.
export function beamStem(code: FoundationMark, x = 0, showStarter = true, scale = 1) {
  const { h, z, size, cap } = dims(code);
  const { tie, main, upper, lower } = levels(code);
  rc(x - h, z, 2 * h, cap - z, 0.4, scale);
  line(x - h, z, x + h, z, mid, 0.25);
  layer("S-RBAR", () => {
    const lowTie = bottom + 5.6875 / 12,
      highTie = cap - 2.1875 / 12;
    stirrup(x - tie, lowTie, 2 * tie, highTie - lowTie, 0.08, ink, 0.35);
    const rad = 0.081;
    // Return of closed tie at top corner.
    seg(
      [
        [x + tie, highTie - 0.24],
        [x + tie, highTie - rad],
        [x + tie - rad, highTie],
        [x + tie - 0.31, highTie - 0.232],
      ],
      ink,
      0.3,
    );
    const sides = code === "F2P" ? 3 : 4;
    for (const sign of [-1, 1]) {
      for (const z of [upper, lower]) steelDot(x + sign * main, z, size);
      for (let j = 1; j <= sides; j++)
        steelDot(x + sign * (h - 2.6875 / 12), upper + ((lower - upper) * j) / (sides + 1), 5);
    }
    // Standard centerline bend envelope for a No. 5. Tail is carried along
    // the base, separate from both face mats. Do not scale for cut length.
    if (showStarter) {
      const kick = Math.min(dims(code).b - 0.29, 1.14);
      bend([x, cap + 1.17], [x, bottom + 0.731], [x - kick, bottom + 0.731], 0.19, ink, 0.5);
    }
  });
}
export function houseCut(code: FoundationMark, x = 0, showStarter = true, scale = 1) {
  matSection(code, x, scale);
  beamStem(code, x, showStarter, scale);
}
export function earthBase(l: number, r: number, z = bottom, depth = 0.54, scale = 1) {
  layer("S-SOIL", () => {
    pattern(rect(l, z - depth, r - l, depth), "earth", scale);
    line(l, z, r, z, mid, 0.18);
  });
}
export function gradeFace(a: number, b: number, za: number, zb: number, length = 0.089) {
  line(a, za, b, zb, ink, 0.4);
  const count = Math.ceil(Math.abs(b - a) / 0.123);
  for (let i = 0; i < count; i++) {
    const s = (i + 0.5) / count,
      x = a + (b - a) * s,
      z = za + (zb - za) * s;
    line(x, z, x - 0.058, z - length, mid, 0.15);
  }
}
export function slabEdge(
  l: number,
  r: number,
  z1: number,
  z2: number,
  seal: "left" | "right" | "both" = "left",
  scale = 1,
) {
  const p = (drop: number): Point[] => [
    [l, z1 - drop],
    [r, z2 - drop],
  ];
  const band = (a: number, b: number): Point[] => [...p(a), ...p(b).reverse()];
  material(band(4 / 12, 8 / 12), "gravel", 0.2, scale);
  material(band(0, 4 / 12), "cast", 0.35, scale);
  layer("S-EDGE", () => {
    seg(p(0.349), ink, 0.35);
    for (const sign of seal === "both" ? [1, -1] : seal === "left" ? [1] : [-1]) {
      const a = sign > 0 ? l : r,
        z = sign > 0 ? z1 : z2;
      box(a - (sign < 0 ? 0.028 : 0), z - 0.3334, 0.028, 0.3334, mid, white, 0.18);
      seg(
        [
          [a, z - 0.347],
          [a, z - 0.131],
          [a + sign * 0.028, z - 0.104],
        ],
        ink,
        0.3,
      );
      line(a, z - 0.022, a + sign * 0.028, z - 0.022, ink, 0.5);
    }
  });
  // Reinforcement is nominal for the demonstration slab, subject to joint design.
  const cnt = Math.max(1, Math.ceil(r - l));
  const at = (x: number) => z1 + ((z2 - z1) * (x - l)) / (r - l) - 0.151;
  line(l + 0.112, at(l + 0.112), r - 0.112, at(r - 0.112), mid, 0.25);
  for (let i = 0; i < cnt; i++) {
    const x = l + ((i + 0.5) * (r - l)) / cnt;
    steelDot(x, at(x) - 0.015625, 3);
  }
}
export function wallBase(x = 0, rows = 3, scale = 1, starter = true) {
  // Section through the center of a grouted cell. Show webs, bedding,
  // closure, isolation and the exterior drainage plane separately.
  const h = (rows * 2) / 3,
    w = 1 / 3,
    skin = 1 / 6;
  layer("S-MASN", () => {
    box(x - w, 0, 2 * w, h, ink, white, 0.35);
    pattern(rect(x - w + 0.101, 0, 2 * w - 0.202, h), "grout", scale);
    for (const j of [-1, 1]) {
      const a = j < 0 ? x - w : x + w - 0.101;
      for (let i = 0; i < rows; i++) {
        const z = (i * 2) / 3;
        material(rect(a, z + 0.026, 0.101, 2 / 3 - 0.026), "cast", 0.2, 0.68 * scale);
        line(a, z + 0.026, a + 0.101, z + 0.026, ink, 0.2);
      }
    }
    line(x - w, 0, x - w, h, ink, 0.4);
    line(x + w, 0, x + w, h, ink, 0.4);
    // Interior furring on continuous insulation and gypsum.
    box(x + w, 0, skin, h, mid, white, 0.2);
    box(x + 0.454, 0, 0.046, h, ink, white, 0.25);
    hrect(x + w, 0, 0.084, h, 0.052, 48, light);
    wood(x + 0.4167, 0.051, 0.037, 0.252, mid, 0.18);
    box(x + 0.5, 0.018, 0.044, 0.292, mid, white, 0.2);
    // Exterior furring, rainscreen gap and lap cladding.
    box(x - 0.452, 0.124, 0.118, h - 0.124, mid, white, 0.2);
    hrect(x - 0.427, 0.158, 0.073, h - 0.158, 0.064, 48, light);
    line(x - 0.346, 0.032, x - 0.346, h, ink, 0.25);
    for (let z = 0.182; z < h - 0.055; z += 0.45) {
      const t = Math.min(z + 0.51, h);
      loop(
        [
          [x - 0.463, z],
          [x - 0.5, z],
          [x - 0.463, t],
          [x - 0.437, t],
        ],
        ink,
        white,
        0.2,
      );
    }
    seg(
      [
        [x - 0.357, 0.307],
        [x - 0.357, 0.12],
        [x - 0.5, 0.085],
        [x - 0.543, 0.063],
        [x - 0.541, 0.014],
      ],
      ink,
      0.3,
    );
    if (starter) {
      line(x, 0, x, h - 0.069, ink, 0.5);
      line(x + 0.054, 0.183, x + 0.054, h - 0.042, mid, 0.3);
    }
    cut(x - 0.535, h, x + 0.55, h, 0.068);
  });
}
export function collectorAtDepth(depth: number) {
  const [, eg, invert, grate, lip, grade, s] = grades.sections.N.find((t) => t[0] === depth)!;
  const axis = B.origin[0] + B.span[0] - 0.5 - s;
  if (depth < 44 || depth >= 95.5) throw Error("Outside the 12 in. collector");
  return {
    l: axis - 0.5,
    r: axis + 0.5,
    z: invert - B.floor,
    rim: grate - B.floor,
    top: lip - B.floor,
    outside: grade - B.floor,
    axis,
    eg,
  };
}
export function sideDrain(depth = 67) {
  const { l, r, z, rim, top } = collectorAtDepth(depth);
  gravel(l, z - 0.5, 1, 1 / 3, 0.86);
  rc(l, z - 1 / 6, 1, 1 / 6, 0.3, 0.84);
  for (const m of [l, r - 1 / 12]) {
    const high = m === l ? top : rim;
    box(m, z, 1 / 12, high - z, ink, white, 0.3);
    hrect(m, z, 1 / 12, high - z, 0.06, 45, [128, 128, 128]);
    line(m + 0.015, z + 0.02, m + 0.015, high - 0.023, mid, 0.15);
  }
  for (const s of [-1, 1]) {
    const x = s === 1 ? r - 1 / 12 : l + 1 / 12;
    seg(
      [
        [x, rim - 0.181],
        [x, rim - 0.082],
        [x - s * 0.069, rim - 0.082],
      ],
      ink,
      0.2,
    );
  }
  box(l, rim - 0.068, 1, 0.068, ink, white, 0.25);
  for (let i = 1; i < 12; i++) line(l + i / 12, rim - 0.068, l + i / 12, rim, ink, 0.2);
  line(l, rim, l, top, ink, 0.4);
  return z;
}

export function porchNose(x0:number,fg:number){
  const corner=x0-.8,z=-.36, t=dims("F2P").h;
  const outside=x0-t, inside=x0+t;
  // Wet cast nosing is monolithic with stem. A reveal and drip are beneath it.
  material(
    [
      [corner, z],
      [inside, -.344+.02*t],
      [inside, -0.68],
      [outside, -0.68],
      [outside, z - 1 / 3],
      [corner + 0.143, z - 1 / 3],
      [corner + 0.124, z - 0.294],
      [corner + 0.086, z - 0.294],
      [corner + 0.068, z - 1 / 3],
      [corner, z - 1 / 3],
    ],
    "cast",
    0.3,
    0.72,
  );
  // Keep steel visible through the pour at the face of the new edge.
  for (const x of [-1, 1]) steelDot(x0+x * levels("F2P").main, levels("F2P").upper, 8);
  bend([x0-0.642, -0.54], [x0-0.07, -0.54], [x0-0.07, -1.64], 0.142, ink, 0.35);
  seg(
    [
      [outside - 0.019, fg - 0.39],
      [outside - 0.019, -0.721],
      [x0-0.58, -0.721],
    ],
    mid,
    0.25,
  );
}
