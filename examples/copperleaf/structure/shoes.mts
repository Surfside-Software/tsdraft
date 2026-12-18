// Interface envelopes, in feet. The steel supplier designs the connection
// inside these separate footprints. The timber soffit is local elevation 0.
import {
  B,
  ply,
  chord,
  d,
  ink,
  white,
  mid,
  grey,
  line,
  seg,
  box,
  dashed,
  layer,
} from "./drawing.mts";
import { bearingPlate, bend, axis, angleSteel, cut, wood } from "./materials.mts";
export const shoeHalf = 2.75 / 12,
  postHalf = 1.25 / 12,
  stud = 2.125 / 12;
export const clearAtShoe = B.ceiling.postInset - 12 * (shoeHalf + postHalf);
if (clearAtShoe < 0.5 - 1e-7) throw Error("Seat / post interface");
function head(x: number, z: number, s: number) {
  box(x - 0.016, z, 0.032, s - z, ink, white, 0.25);
  box(x - 0.042, z - 0.026, 0.084, 0.026, ink, grey, 0.25);
  line(x - 0.026, s - 0.02, x - 0.016, s, ink, 0.18);
  line(x + 0.016, s, x + 0.026, s - 0.02, ink, 0.18);
}
export function postFoot(a: number, upper = 0.38, short = false) {
  box(a - 1 / 12, 0.047, 1 / 6, upper - 0.047, ink, white, 0.3);
  for (const s of [-1, 1]) {
    line(a + s * 0.071, 0.056, a + s * 0.071, upper, mid, 0.18);
    seg(
      [
        [a + s * 0.069, 0.113],
        [a + s * 0.069, 0.047],
        [a + s * 0.097, 0.047],
      ],
      ink,
      0.25,
    );
  }
  bearingPlate(a - postHalf, 0, postHalf * 2, 0.047);
  if (short) {
    box(a - 0.017, -0.555, 0.034, 0.555, ink, white, 0.25);
    cut(a - 0.023, -0.541, a + 0.023, -0.541, 0.012);
  } else {
    box(a - 0.017, -0.792, 0.034, 0.792, ink, white, 0.25);
    box(a - 0.051, -0.828, 0.102, 0.036, ink, grey, 0.25);
  }
  cut(a - 1 / 12, upper, a + 1 / 12, upper, 0.021);
}
// At the ends the centerline head develops into the corner cage. Do not
// place a field anchor toward the outboard edge. Studs are beyond the key.
export function fixedSeat(x: number, end = false) {
  layer("S-CONN", () => {
    if (end) {
      box(x - 0.027, -0.683, 0.054, 0.58, ink, white, 0.25);
      bearingPlate(x - 0.092, -0.72, 0.184, 0.04);
      for (let z = -0.652; z < -0.298; z += 0.051)
        line(x - 0.026, z, x + 0.026, z + 0.027, mid, 0.18);
    } else {
      for (const i of [-1, 1]) head(x + i * stud, -0.465, -0.103);
    }
    // Below the shim is the embedded steel key, engaging across the wall.
    box(x - 0.037, -0.269, 0.074, 0.188, ink, [64, 64, 64], 0.25);
    box(x - 0.081, -0.267, 0.162, 0.022, ink, grey, 0.25);
    for (const z of [-0.21, -0.157]) dashed(x - 0.048, z, x + 0.048, z, white, 0.032, 0.18);
    bearingPlate(x - shoeHalf, -0.103, 2 * shoeHalf, 0.032);
    for (let j = 0; j < 3; j++) box(x - 0.131, -0.066 + j * 0.022, 0.262, 0.022, ink, white, 0.18);
    for (const i of [-1, 1]) {
      angleSteel(x + i * 0.128, -0.071, shoeHalf - 0.13, 0.319, 0.024, i, 1);
      box(x + (i < 0 ? -0.129 : 0.125), 0, 0.004, 0.235, mid, white, 0.15);
      seg(
        [
          [x + i * 0.152, 0.044],
          [x + i * 0.21, -0.046],
          [x + i * 0.152, -0.046],
        ],
        ink,
        0.25,
      );
    }
  });
  layer("S-FRAM", () => {
    for (const u of [x - ply, x]) wood(u, 0, ply, chord, ink, 0.4);
    // Connection symbols are for the load path, not a fastener selection.
    box(x - 0.198, 0.119, 0.398, 0.034, ink, white, 0.18);
    for (const i of [-1, 1]) {
      box(x + (i < 0 ? -0.166 : 0.152), 0.084, 0.014, 0.104, ink, grey, 0.18);
      box(x + (i < 0 ? -0.198 : 0.166), 0.092, 0.032, 0.087, ink, white, 0.25);
      line(x + i * 0.166, 0.112, x + i * 0.198, 0.112, mid, 0.15);
      line(x + i * 0.166, 0.161, x + i * 0.198, 0.161, mid, 0.15);
    }
    axis(x - 0.232, 0.136, x + 0.232, 0.136, 0.067);
    axis(x, 0.299, x, 0.349, 0.069);
  });
}
