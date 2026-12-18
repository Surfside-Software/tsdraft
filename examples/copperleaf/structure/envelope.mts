// Envelope profiles are nominal sections. The exterior is at left.
// Keep the rough opening and head clear of all framing above the band.
import {
  B,
  M,
  d,
  line,
  layer,
  box,
  disk,
  loop,
  seg,
  ink,
  mid,
  white,
  light,
  grey,
  blue,
  hrect,
  type RGB,
  type Point,
} from "./drawing.mts";
import {
  material,
  rect,
  rc,
  wood,
  batts,
  steelDot,
  stirrup,
  barDia,
  pattern,
  cut,
} from "./materials.mts";
export function blockCut(x: number, y: number, w: number, h: number, m = 1, core = true) {
  const a = x + 0.105,
    b = x + w - 0.105;
  layer("S-MASN", () => {
    box(x, y, w, h, ink, white, 0.4);
    if (core) pattern(rect(a, y, b - a, h), "grout", m);
    for (let z = y; z < y + h - 0.005; z += 2 / 3) {
      const t = Math.min(2 / 3, y + h - z);
      for (const u of [x, b]) {
        if (t > 0.029) material(rect(u, z + 0.026, 0.105, t - 0.026), "cast", 0.2, 0.767 * m, mid);
        line(u, z, u + 0.105, z, mid, 0.2);
        line(u, z + 0.026, u + 0.105, z + 0.026, mid, 0.18);
      }
    }
    for (const u of [x, x + w]) line(u, y, u, y + h, ink, 0.4);
  });
}
export function lining(x: number, a: number, b: number, sign = 1, trim = true) {
  // Measured inward from the masonry face. Under a sill the stop is
  // actually visible. The ceiling terminates at the gypsum above.
  const X = (v: number) => x + sign * v;
  const strip = (l: number, r: number, z: number, h: number) =>
    box(Math.min(X(l), X(r)), z, r - l, h, mid, white, 0.2);
  strip(0, 0.082, a, b - a);
  hrect(Math.min(X(0), X(0.082)), a, 0.082, b - a, 0.061, -38 * sign, [134, 134, 134]);
  strip(0.082, 0.125, a, b - a);
  strip(0.125, 1 / 6, a, b - a);
  for (const k of [a + 0.051, b - 0.259]) {
    const f = Math.min(X(0.082), X(0.125));
    wood(f, k, 0.043, 0.201, mid, 0.18);
  }
  if (trim) {
    strip(1 / 6, 0.207, a + 0.01, 0.305);
    strip(1 / 6, 0.193, a + 0.315, 0.031);
    line(X(0.207), a + 0.315, X(0.193), a + 0.346, mid, 0.18);
  }
  line(X(1 / 6), a, X(1 / 6), b, ink, 0.3);
}
export function rainScreen(x: number, a: number, b: number, sign = 1, m = 1) {
  const X = (v: number) => x - sign * v;
  const l = 1 / 6;
  box(Math.min(x, X(0.11)), a, 0.11, b - a, mid, white, 0.2);
  line(X(0.018), a, X(0.018), b, ink, 0.25);
  hrect(Math.min(X(0.022), X(0.078)), a, 0.056, b - a, 0.063 * m, 45 * sign, [136, 136, 136]);
  for (let z = a; z < b - 0.011; z += 0.475) {
    const t = Math.min(b, z + 0.548);
    loop(
      [
        [X(0.088), z],
        [X(l), z],
        [X(0.12), t],
        [X(0.083), t],
      ],
      ink,
      white,
      0.2,
    );
    if (t - z > 0.424) {
      line(X(0.137), z + 0.395, X(-0.038), z + 0.395, mid, 0.15);
      line(X(0.142), z + 0.373, X(0.142), z + 0.419, mid, 0.18);
    }
  }
}
// Frames in cut. The vertical and horizontal pocket offsets distinguish
// the fixed and moving sash. Keep the outer unit dimensions invariant.
export function glazingCut(x: number, b: number, t: number, rail: number) {
  const shade: RGB = [96, 96, 96];
  const cap = (z: number, bot: boolean) => {
    const Y = (y: number) => (bot ? z + y : z - y);
    const l = bot ? x + 0.159 : x + 0.061;
    box(x, bot ? z : z - 0.134, 0.342, 0.134, ink, white, 0.25);
    for (const a of [x + 0.024, x + 0.228])
      box(a, bot ? z + 0.021 : z - 0.111, 0.086, 0.09, mid, white, 0.15);
    for (const s of [0, 0.124])
      box(l + s - 0.017, bot ? Y(0.082) : Y(0.193), 0.025, 0.111, ink, white, 0.2);
    line(x + 0.098, Y(0.039), x + 0.225, Y(0.039), shade, 0.15);
    seg(
      [
        [x + 0.032, Y(-0.006)],
        [x + 0.032, Y(-0.028)],
        [x + 0.089, Y(-0.028)],
        [x + 0.092, Y(-0.01)],
      ],
      ink,
      0.2,
    );
    line(x + 0.166, Y(-0.116), x + 0.166, Y(0.057), mid, 0.18);
    line(x + 0.139, Y(0.057), x + 0.193, Y(0.057), ink, 0.25);
  };
  cap(b, true);
  cap(t, false);
  for (const [a, l, h] of [
    [x + 0.183, b + 0.131, rail - 0.028],
    [x + 0.083, rail + 0.03, t - 0.13],
  ]) {
    box(a, l, 0.061, h - l, mid, white, 0.25);
    line(a + 0.019, l, a + 0.019, h, shade, 0.13);
    for (const dx of [-0.041, 0.073]) {
      for (const z of [l, h - 0.075]) box(a + dx, z, 0.029, 0.075, ink, white, 0.18);
    }
    for (let i = 0; i < 2; i++)
      line(
        a - 0.054,
        l + (h - l) * 0.39 + i * 0.094,
        a + 0.117,
        l + (h - l) * 0.39 + 0.182 + i * 0.094,
        shade,
        0.15,
      );
  }
  for (const [u, y] of [
    [x + 0.015, rail - 0.011],
    [x + 0.146, rail - 0.155],
  ]) {
    box(u, y, 0.166, 0.168, ink, white, 0.25);
    box(u + 0.02, y + 0.032, 0.118, 0.118, mid, white, 0.18);
    line(u + 0.079, y + 0.032, u + 0.079, y + 0.15, mid, 0.13);
  }
  seg(
    [
      [x + 0.301, rail - 0.008],
      [x + 0.307, rail + 0.061],
      [x + 0.339, rail + 0.063],
      [x + 0.34, rail + 0.087],
      [x + 0.241, rail + 0.087],
      [x + 0.208, rail + 0.134],
    ],
    ink,
    0.25,
  );
}
export function sill(x: number, z: number) {
  // z is the sill rough-opening line at the top of a nominal 4 in. cap.
  rc(x - 1 / 3, z - 1 / 3, 2 / 3, 1 / 3, 0.35, 0.7);
  for (const c of [-0.153, 0.153]) steelDot(x + c, z - 2 / 12, 4);
  loop(
    [
      [x - 0.609, z - 0.245],
      [x - 0.356, z - 0.245],
      [x - 0.354, z - 0.139],
      [x - 0.071, z - 0.019],
      [x - 0.071, z + 0.013],
      [x - 0.609, z - 0.089],
    ],
    ink,
    white,
    0.3,
  );
  seg(
    [
      [x - 0.563, z - 0.251],
      [x - 0.563, z - 0.215],
      [x - 0.526, z - 0.215],
      [x - 0.526, z - 0.251],
    ],
    mid,
    0.2,
  );
  wood(x - 0.229, z - 0.006, 0.39, 0.065, mid, 0.2);
  seg(
    [
      [x - 0.625, z - 0.14],
      [x - 0.625, z - 0.077],
      [x - 0.198, z + 0.024],
      [x + 0.164, z + 0.023],
      [x + 0.164, z + 0.133],
    ],
    ink,
    0.35,
  );
  box(x + 0.151, z - 0.045, 0.462, 0.093, ink, white, 0.25);
  box(x + 0.499, z - 0.201, 0.047, 0.154, mid, white, 0.18);
  line(x + 0.142, z + 0.009, x + 0.142, z + 0.076, ink, 0.25);
}
export function head(x: number, z: number) {
  wood(x - 0.31, z - 0.078, 0.629, 0.078, ink, 0.25);
  box(x - 0.502, z - 0.028, 0.255, 0.028, mid, white, 0.2);
  box(x - 0.527, z + 0.014, 0.162, 0.245, ink, white, 0.25);
  box(x - 0.574, z + 0.256, 0.212, 0.081, ink, white, 0.3);
  seg(
    [
      [x - 0.607, z + 0.224],
      [x - 0.607, z + 0.349],
      [x - 0.35, z + 0.362],
      [x - 0.35, z + 0.578],
    ],
    ink,
    0.3,
  );
  seg(
    [
      [x - 0.542, z - 0.065],
      [x - 0.535, z + 0.016],
      [x - 0.277, z + 0.016],
      [x - 0.277, z + 0.138],
    ],
    ink,
    0.3,
  );
  box(x + 0.087, z - 0.075, 0.404, 0.04, mid, white, 0.25);
  box(x + 0.497, z - 0.056, 0.052, 0.255, ink, white, 0.2);
  for (const dx of [-0.145, 0.088]) {
    line(x + dx, z - 0.067, x + dx, z + 0.154, mid, 0.18);
    line(x + dx - 0.019, z - 0.061, x + dx + 0.019, z - 0.061, ink, 0.3);
  }
}
export function elevationSash(
  a: number,
  z: number,
  w: number,
  h: number,
  c: RGB = [112, 112, 112],
) {
  box(a - 0.22, z - 0.16, w + 0.44, h + 0.38, c, white, 0.18);
  box(a - 0.29, z - 0.178, w + 0.58, 0.119, c, white, 0.18);
  box(a, z, w, h, c, white, 0.18);
  const rail = z + 0.53 * h;
  for (const [y, t] of [
    [z + 0.128, rail - 0.07],
    [rail + 0.07, z + h - 0.126],
  ]) {
    box(a + 0.131, y, w - 0.262, t - y, c, white, 0.15);
    for (let k = 0; k < 2; k++)
      line(a + 0.26 + k * 0.165, t - 0.51, a + 0.519 + k * 0.165, t - 0.161, [160, 160, 160], 0.13);
  }
  line(a, rail, a + w, rail, c, 0.18);
  line(a + w / 2, rail + 0.07, a + w / 2, z + h - 0.126, c, 0.15);
  box(a - 0.307, z + h + 0.207, w + 0.614, 0.084, c, white, 0.15);
}
