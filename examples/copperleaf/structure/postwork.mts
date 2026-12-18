// Orthogonal cuts through the same 12 in. porch post and footing cage.
// Use 2 in. cover to the #3 post hoop continuously down the formed shaft.
import {
  B,
  M,
  d,
  layer,
  line,
  box,
  seg,
  loop,
  dashed,
  ink,
  mid,
  light,
  white,
  hrect,
  type Point,
} from "./drawing.mts";
import { material, rect, pattern, rc, wood, bend, steelDot, stirrup, cut } from "./materials.mts";
import { bottom, levels, matSection, dims } from "./base-cuts.mts";

export const ps = {
  z: dims("F3").z,
  b: dims("F3").b,
  cap: dims("F2P").cap,
  bar: (6 - 2.6875) / 12,
  tie: (6 - 2.1875) / 12,
  hook: bottom + 8 / 12,
  ...levelsOfStem(),
};
function levelsOfStem() {
  const { main, tie, upper, lower } = levels("F2P");
  return { main, web: tie, upper, lower };
}
export function corePlan() {
  for (const w of [0.69, 0.584, 0.5]) box(-w, -w, 2 * w, 2 * w, mid, white, 0.25);
  for (const s of [-1, 1]) {
    hrect(-0.69, s > 0 ? 0.584 : -0.69, 1.38, 0.106, 0.061, 45, light);
    hrect(s > 0 ? 0.584 : -0.69, -0.584, 0.106, 1.168, 0.061, 45, light);
  }
  rc(-0.5, -0.5, 1, 1, 0.4, 0.615);
  const { tie, bar } = ps;
  stirrup(-tie, -tie, tie * 2, tie * 2, 0.083, ink, 0.35);
  seg(
    [
      [tie, tie - 0.268],
      [tie, tie - 0.083],
      [tie - 0.083, tie],
      [tie - 0.198, tie - 0.116],
    ],
    ink,
    0.25,
  );
  for (const u of [-bar, bar]) for (const v of [-bar, bar]) steelDot(u, v, 5);
}
export function pedestalBars(top: number, along: boolean) {
  const { bar, tie, cap, hook } = ps;
  // Local ties perpendicular to the post, including the joint below the slab.
  for (let z = cap - 2.755; z < top - 0.063; z += 0.5) {
    box(-tie, z - 0.015625, 2 * tie, 0.03125, mid, white, 0.18);
  }
  for (const s of [-1, 1]) {
    const u = s * bar;
    if (along) {
      const r = 0.183;
      bend([u, top], [u, hook], [s * 1.224, hook], r, ink, 0.5);
      for (const k of [-1, 1])
        bend(
          [u + k * s * 0.026, top],
          [u + k * s * 0.026, hook + k * 0.026],
          [s * 1.224, hook + k * 0.026],
          r - k * 0.026,
          ink,
          0.18,
        );
    } else {
      line(u, hook, u, top, ink, 0.4);
      steelDot(u, hook, 5);
    }
  }
}
export function postBase(scale = 1) {
  const { z, cap, upper, lower, main, web } = ps;
  matSection("F3", 0, scale);
  rc(-0.5, z, 1, cap - z, 0.4, scale);
  layer("S-RBAR", () => {
    // The F2P longitudinal mat passes through the pad. The upper F3
    // steel is supplemental, at the increased depth of the pad.
    for (const x of [-0.974, -0.458, 0.458, 0.974]) {
      steelDot(x, levels("F2P").hi - 5 / 96, 5);
    }
    steelDot(0, levels("F2P").hi - 5 / 96, 5);
    // The strip remains on its original axis through the widened pedestal.
    stirrup(-web, bottom + 5.6875 / 12, 2 * web, cap - bottom - 7.875 / 12, 0.081, ink, 0.3);
    for (const s of [-1, 1]) {
      for (const h of [upper, lower]) steelDot(s * main, h, 8);
      for (let i = 1; i <= 3; i++)
        steelDot((s * 2.3125) / 12, upper + ((lower - upper) * i) / 4, 5);
    }
  });
}
// Side face of the continuous F2P tie at F3. The two outer rows are the
// transverse mat. The web ties surround the #8 bars clear of the mat.
export function pedestalElevation() {
  const a = -3.43,
    b = 3.43,
    { z, b: w, cap, upper, lower } = ps;
  const q = dims("F2P"),
    h = levels("F2P");
  layer("S-CONC", () => {
    rc(a, bottom, b - a, 1, 0.4);
    rc(-w, q.z, w * 2, z - q.z, 0.35);
    rc(a, q.z, -w - a, cap - q.z, 0.35);
    rc(w, q.z, b - w, cap - q.z, 0.35);
    rc(-w, z, 2 * w, cap - z, 0.35);
    for (const x of [-w, w]) dashed(x, bottom, x, z, mid, 0.137, 0.2);
    rc(-0.5, cap, 1, 1.6 - cap, 0.4);
    for (const x of [-0.5, 0.5]) dashed(x, cap, x, z, mid, 0.167, 0.2);
    for (const x of [a, b]) cut(x, bottom, x, cap, 0.074);
    line(a, cap, b, cap, ink, 0.35);
  });
  layer("S-RBAR", () => {
    // Project transverse rods as circles and the common F2P mat as a line.
    for (const [l, r, h] of [
      [a, -w, levels("F2P").hi],
      [-w, w, levels("F3").hi],
      [w, b, levels("F2P").hi],
    ]) {
      const n = Math.ceil((r - l - 0.552) / (10 / 12));
      for (const [z, s] of [
        [levels("F2P").lo, 1],
        [h, -1],
      ]) {
        line(
          l + (l === -w && s < 0 ? 0.25 : 0),
          z + (s * 5) / 96,
          r - (r === w && s < 0 ? 0.25 : 0),
          z + (s * 5) / 96,
          ink,
          0.35,
        );
        for (let i = 0; i <= n; i++) steelDot(l + 0.276 + (i * (r - l - 0.552)) / n, z, 5);
      }
    }
    line(-w, h.hi - 5 / 96, w, h.hi - 5 / 96, ink, 0.35);
    for (const y of [upper, lower]) {
      for (const k of [-1, 1]) line(a, y + k / 24, b, y + k / 24, ink, 0.2);
      line(a, y, b, y, ink, 0.5);
    }
    for (let i = 1; i <= 3; i++)
      line(a, upper + ((lower - upper) * i) / 4, b, upper + ((lower - upper) * i) / 4, mid, 0.25);
    // A tie at x=0, clear of the four projecting bars.
    for (let i = -5; i <= 5; i++) {
      const u = (i * 2) / 3;
      box(u - 0.015625, bottom + 5.5 / 12, 0.03125, cap - bottom - 7.5 / 12, mid, white, 0.2);
    }
    pedestalBars(1.592, true);
    cut(-0.5, 1.6, 0.5, 1.6, 0.073);
  });
}
