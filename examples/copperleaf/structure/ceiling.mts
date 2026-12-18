// Elevations measured from the truss soffit at the seat. All dimensions
// in model feet. The perimeter steel takes the diaphragm directly to RC.
import {
  B,
  H,
  chord,
  box,
  line,
  disk,
  layer,
  seg,
  surface,
  ink,
  white,
  mid,
  steel,
  grey,
  blue,
  tone,
  pale,
  M,
} from "./drawing.mts";
const c = B.ceiling;
export const finish = B.wall.ceiling / 12 - H,
  board = finish + c.gypsum / 12,
  plyBase = board + c.channel / 12,
  rim = plyBase + c.skin / 12,
  woodTop = rim + c.frame / 12;
export const face = 5 / 6;
const plate = 0.25 / 12,
  edge = 2.5 / 12;
export function ceilingEdge(
  x: number,
  z: number,
  x2: number,
  along = false,
  enlarge = false,
  atPair = true,
) {
  const y = finish + z;
  const left = x + plate;
  const bot = z + rim;
  const r = left + edge;
  layer("S-FRAM", () => {
    box(x + 1 / 6, y, x2 - x - 1 / 6, c.gypsum / 12, ink, white, 0.25);
    for (const h of [y + c.gypsum / 12, z + plyBase]) line(x + 1 / 6, h, x2, h, mid, 0.18);
    box(x, z + plyBase, x2 - x, c.skin / 12, ink, tone, 0.25);
    line(x, z + plyBase + c.skin / 24, x2, z + plyBase + c.skin / 24, mid, 0.13);
    for (let a = x + 0.255; a < x2 - 0.087; a += 4 / 3) {
      seg(
        [
          [a - 0.094, z + plyBase],
          [a - 0.065, z + plyBase],
          [a - 0.05, z + board],
          [a + 0.05, z + board],
          [a + 0.065, z + plyBase],
          [a + 0.094, z + plyBase],
        ],
        mid,
        0.2,
      );
    }
    surface(left, bot, edge, c.frame / 12, "wood", 0.3);
    line(left, bot, r, z + woodTop, mid, 0.2);
    line(r, bot, left, z + woodTop, mid, 0.2);
    if (along) {
      box(r, bot, x2 - r, c.frame / 12, ink, white, 0.25);
      line(r + 0.026, bot + 0.033, x2, bot + 0.033, mid, 0.15);
      line(r + 0.026, z + woodTop - 0.033, x2, z + woodTop - 0.033, mid, 0.15);
    } else {
      for (let a of M.collectors.rows) {
        const j = x + a - face;
        if (j + 0.1 > x2) break;
        const w = (Math.abs(a % 4) < 0.001 ? 2.5 : 1.5) / 12;
        box(j - w / 2, bot, w, c.frame / 12, ink, white, 0.25);
        line(j - w / 2, bot, j + w / 2, z + woodTop, mid, 0.18);
        line(j + w / 2, bot, j - w / 2, z + woodTop, mid, 0.18);
        // Captive slide head transfers either vertical sign while the
        // chord moves in plan. Show the stop under the upper flange.
        if (!atPair) continue;
        seg(
          [
            [j - 0.046, z + woodTop],
            [j - 0.046, z - 0.053],
            [j + 0.044, z - 0.053],
            [j + 0.044, z],
          ],
          steel,
          0.25,
        );
        box(j - 0.083, z - 0.02, 0.166, 0.02, blue, white, 0.18);
        box(j - 0.103, z - 0.063, 0.206, 0.019, blue, pale, 0.2);
        for (const side of [-1, 1]) {
          const a = j + side * 0.095;
          line(a, z - 0.044, a, z, blue, 0.2);
          line(j + side * 0.046, z + woodTop, j + side * 0.046, z + woodTop - 0.085, blue, 0.2);
        }
      }
    }
  });
  layer("S-CONN", () => {
    box(x - plate, z + 8.85 - H, plate, 0.48, blue, grey, 0.3);
    box(x, z + plyBase - plate, plate, z + woodTop - (z + plyBase - plate), blue, pale, 0.25);
    box(x, z + plyBase - plate, plate + edge + 0.016, plate, blue, grey, 0.3);
    if (enlarge) {
      for (const d of [8.96, 9.21]) {
        const h = z + d - H;
        box(x - 0.385, h - 0.017, 0.365, 0.034, blue, white, 0.25);
        box(x - 0.408, h - 0.049, 0.023, 0.098, blue, grey, 0.3);
      }
      box(left, z + woodTop, edge, plate, blue, grey, 0.25);
      for (const a of [left + 0.055, r - 0.055]) {
        line(a, z + plyBase - plate, a, z + woodTop + plate, blue, 0.3);
        box(a - 0.019, z + woodTop + plate, 0.038, 0.021, blue, pale, 0.2);
        line(a - 0.024, z + plyBase - plate, a + 0.024, z + plyBase - plate, blue, 0.35);
      }
    }
  });
}
