// TB1 south-to-north elevations. Reserve the upper ten inches of the
// center plane for the key, headed anchors and eave-frame hold-downs.
// These are coordination envelopes; development is still a design check.
import { M, ink, mid, layer, box, line, seg, white, ply, chord, pairEnd } from "./drawing.mts";
import { bend } from "./materials.mts";
import { shoeHalf, stud, postHalf } from "./shoes.mts";
export const returnDepth = 11.5 / 12;
export function starter(
  x: number,
  base: number,
  t: number,
  sign: number,
  size = 6,
  outline = false,
  lw = 0.5,
) {
  // Bend diameter 6db inside plus 12db straight. Opposing hook tails
  // turn away from one another at four-bar boundary groups.
  const z = t - (size === 5 ? 14 / 12 : returnDepth),
    dia = size / 96,
    r = 3.5 * dia,
    end = x + sign * (r + 12 * dia);
  bend([x, base], [x, z], [end, z], r, ink, lw);
  if (outline)
    for (const k of [-1, 1]) {
      const off = (k * dia) / 2; // outward radial offset for both legs
      bend([x - sign * off, base], [x - sign * off, z + off], [end, z + off], r + off, ink, 0.18);
    }
}
export function eastBars(
  origin: number,
  wallTop: number,
  base: number,
  range: [number, number],
  mode: "BAND" | "ENTRY" | "HEAD" | "PIER",
) {
  const fine = mode === "BAND";
  for (const row of M.trial.local.walls.EAST.stations) {
    const x = row.station - origin;
    if (x < range[0] || x > range[1]) continue;
    const dir =
      row.tag === "CORNER"
        ? row.station < 28
          ? 1
          : -1
        : row.tag === "FIELD"
          ? 1
          : row.tag.endsWith("A")
            ? -1
            : 1;
    if (row.bars === 4)
      for (const j of [-1, 1])
        starter(x + (j * 1.75) / 12, base, wallTop, j, 6, !fine, fine ? 0.3 : 0.5);
    else starter(x, base, wallTop, dir, row.size, !fine, fine ? 0.3 : 0.5);
  }
}
export function eastAnchors(origin: number, top: number, left: number, right: number, detail = 0) {
  layer("S-CONN", () => {
    for (const t of M.trusses) {
      const x = t.x - origin;
      if (x - shoeHalf < left || x + shoeHalf > right) continue;
      const end = t.id === "T01" || t.id === "T29";
      if (detail >= 0) {
        pairEnd(x, top);
        for (const u of [x - ply, x]) {
          line(u, top, u + ply, top + chord, mid, 0.13);
          if (detail > 0) line(u + ply, top, u, top + chord, mid, 0.13);
        }
        box(x - shoeHalf, top - 0.103, 2 * shoeHalf, 0.103, ink, white, 0.25);
        for (const i of [-1, 1]) {
          const edge = x + i * ply;
          seg(
            [
              [x + i * shoeHalf, top - 0.071],
              [edge, top - 0.071],
              [edge, top + 0.235],
            ],
            ink,
            0.2,
          );
          if (detail > 0)
            line(edge + i * 0.023, top - 0.073, edge + i * 0.023, top + 0.235, mid, 0.18);
        }
      }
      box(x - 0.037, top - 0.269, 0.074, 0.166, ink, white, 0.2);
      if (end) {
        box(x - 0.027, top - 0.683, 0.054, 0.58, ink, white, 0.2);
        box(x - 0.092, top - 0.72, 0.184, 0.04, ink, white, 0.2);
      } else
        for (const k of [-1, 1]) {
          const u = x + k * stud;
          box(u - 0.016, top - 0.465, 0.032, 0.362, mid, white, 0.18);
          box(u - 0.042, top - 0.491, 0.084, 0.026, ink, white, 0.2);
        }
    }
    for (const frame of M.collectors.sides[0].bays)
      for (const u of [frame.left, frame.right]) {
        const x = u - origin;
        if (x - postHalf < left || x + postHalf > right) continue;
        if (detail >= 0) box(x - postHalf, top, 2 * postHalf, 0.047, ink, white, 0.2);
        if (detail > 0) {
          box(x - 1 / 12, top + 0.047, 1 / 6, 0.241, mid, white, 0.18);
          for (const i of [-1, 1])
            line(x + i * 0.066, top + 0.047, x + i * 0.066, top + 0.288, mid, 0.15);
        }
        box(x - 0.017, top - 0.792, 0.034, 0.792, mid, white, 0.18);
        box(x - 0.051, top - 0.828, 0.102, 0.036, ink, white, 0.2);
      }
  });
}
