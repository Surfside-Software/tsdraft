// The porch and sprig are native solids in a paper-space symbol.
import { d, block, fill, type Point, type RGB } from "./draft.mts";
export const copper: RGB = [165, 73, 33];
const charcoal: RGB = [26, 31, 31];
const clear: RGB = [255, 255, 255];

block("COPPERLEAF MARK", () => {
  function form(points: Point[], color: RGB = charcoal) {
    d.hatch(points, { color });
  }
  function leaf(base: Point, tip: Point, width: number, skew: number) {
    const dx = tip[0] - base[0],
      dy = tip[1] - base[1];
    const length = Math.hypot(dx, dy);
    function at(t: number, offset: number): Point {
      const bend = 4 * t * (1 - t) * skew + offset;
      return [base[0] + dx * t - (bend * dy) / length, base[1] + dy * t + (bend * dx) / length];
    }
    const p: Point[] = [base];
    for (const side of [-1, 1]) {
      for (let i = 1; i < 28; i++) {
        const t = side === -1 ? i / 28 : 1 - i / 28;
        const bulge = width * 4 * t * (1 - t) * (1.14 - 0.32 * t);
        p.push(at(t, side * bulge));
      }
      if (side === -1) p.push(tip);
    }
    form(p, copper);
    const vein: Point[] = [];
    for (let i = 0; i <= 14; i++) vein.push(at(i / 18, -0.022 * (1 - i / 14)));
    for (let i = 13; i >= 0; i--) vein.push(at(i / 18, 0.022 * (1 - i / 14)));
    form(vein, clear);
  }
  leaf([0, 1.54], [0, 2.68], 0.314, 0);
  for (const s of [-1, 1]) leaf([s * 0.146, 1.421], [s * 1.228, 1.891], 0.273, 0.025 * s);
  // Deep eave and a framed gable with white light between the posts.
  form([
    [-1.34, 0.747],
    [0, 1.462],
    [1.34, 0.747],
    [1.276, 0.628],
    [0, 1.309],
    [-1.276, 0.628],
  ]);
  for (const s of [-1, 1]) {
    form([
      [s * 0.22, 0.802],
      [s * 0.86, 0.802],
      [s * 0.22, 1.146],
    ]);
    fill(s * 0.925 - 0.09, 0.1, 0.18, 0.23, charcoal);
    fill(s * 0.925 - 0.105, 0.328, 0.21, 0.048, charcoal);
    form([
      [s * 0.925 - 0.074, 0.398],
      [s * 0.925 + 0.074, 0.398],
      [s * 0.925 + 0.048, 0.685],
      [s * 0.925 - 0.048, 0.685],
    ]);
    fill(s * 0.925 - 0.095, 0.681, 0.19, 0.042, charcoal);
    for (let i = 0; i < 6; i++) fill(s * (0.355 + i * 0.08) - 0.016, 0.097, 0.032, 0.22, charcoal);
    fill(s < 0 ? -0.84 : 0.254, 0.31, 0.586, 0.05, charcoal);
  }
  fill(-1.17, 0.707, 2.34, 0.058, charcoal);
  fill(-1.125, 0.036, 2.25, 0.066, charcoal);
  fill(-0.171, 0.1, 0.342, 0.531, copper);
  for (const a of [-0.108, 0.017]) fill(a, 0.376, 0.091, 0.192, clear);
  for (const a of [-0.118, 0.022]) for (const b of [0.855, 0.992]) fill(a, b, 0.096, 0.096, copper);
});
