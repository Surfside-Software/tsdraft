// Shared cut conventions for the truss profiles and through sections.
// Points are the analysis panel points. Hatched plate envelopes locate a
// connection only. Never infer a plate schedule from the hatch limits.
import {
  B,
  M,
  H,
  P,
  E,
  W,
  d,
  deckDepth,
  tcDepth,
  ink,
  mid,
  light,
  white,
  layer,
  line,
  box,
  disk,
  seg,
  loop,
  strut,
  type Point,
  type RGB,
} from "./drawing.mts";
import { axis, cut, rect, wood, bend, bolt, steelDot, stirrup, rc, batts } from "./materials.mts";
const fine: RGB = [100, 100, 100],
  ghost: RGB = [137, 137, 137];
const p = B.roof.pitch;

export function webs(t: (typeof M.frames)[number], scale = 1) {
  const nodes = t.nodes as Point[];
  for (const [kind, i, j, area] of t.members) {
    if (kind === "BC" || kind === "TC") continue;
    const [a, z] = nodes[Number(i)],
      [b, h] = nodes[Number(j)];
    const depth = Number(area) / B.truss.thickness / 12,
      deep = Number(area) > 6;
    strut(a, z, b, h, depth, white, deep ? 0.35 : 0.25);
    if (deep) {
      const c = ((h - z) * depth) / (2 * Math.hypot(b - a, h - z)),
        s = ((b - a) * depth) / (2 * Math.hypot(b - a, h - z));
      const pts: Point[] = [
        [a + c, z - s],
        [b + c, h - s],
        [b - c, h + s],
        [a - c, z + s],
      ];
      d.hatch(pts, {
        pattern: { spacing: 0.102 * scale, angle: -32 },
        color: ghost,
        lineweight: 0.13,
      });
    }
  }
}
function plate(x: number, z: number, w: number, h: number, angle: number, scale = 1) {
  const u = Math.cos(angle),
    v = Math.sin(angle),
    tx = (a: number, b: number): Point => [x + u * a - v * b, z + v * a + u * b];
  const path = rect(-w / 2, -h / 2, w, h).map(([a, b]) => tx(a, b));
  loop(path, mid, [248, 248, 248], 0.18);
  for (const side of [1, -1])
    d.hatch(path, {
      pattern: { spacing: 0.071 * scale, angle: (angle * 180) / Math.PI + side * 45 },
      color: side === 1 ? [99, 99, 99] : [169, 169, 169],
      lineweight: 0.13,
    });
}
export function nodesAtChords(t: (typeof M.frames)[number], scale = 1) {
  const nodes = t.nodes as Point[],
    n = nodes.length / 2;
  layer("S-CONN", () => {
    for (let i = 0; i < n; i++) {
      const [x, z] = nodes[i],
        [a, b] = nodes[i + n],
        outer = i === 0 || i === n - 1,
        atE = Math.abs(x - E) < 0.001;
      const ridge = Math.abs(x - 12) < 0.001,
        slope =
          Math.abs(b - nodes[n + Math.floor(n / 2)][1]) < 0.0001
            ? 0
            : Math.sign(12 - a) * Math.atan(p);
      if (outer) {
        // Heel plate follows the sloping chord, just inboard of the seat.
        const dir = i === 0 ? 1 : -1;
        plate(a + 0.176 * dir, b - 0.108, 0.819, 0.526, slope, scale);
      } else {
        plate(a, b - 0.069, ridge ? 0.948 : 0.766, ridge ? 0.547 : 0.484, slope, scale);
      }
      plate(x, z + 0.067, outer ? 0.628 : atE ? 0.906 : 0.713, 0.39, 0, scale);
      for (const [u, v] of [
        [x, z],
        [a, b],
      ])
        disk(u, v, 0.033, ink, ink, 0.13);
    }
  });
}
export function beamSteel(x: number, z: number, width: number, depth: number) {
  // 1-1/2 in. formed cover to #3. The #5 bar centroids are 2-3/16 in. in.
  const hoop = 1.6875 / 12,
    bar = 2.1875 / 12;
  layer("S-RBAR", () => {
    stirrup(x + hoop, z + hoop, width - 2 * hoop, depth - 2 * hoop, 0.077, ink, 0.35);
    const a = x + width - hoop,
      h = z + depth - hoop;
    seg(
      [
        [a, h - 0.189],
        [a, h - 0.072],
        [a - 0.072, h],
        [a - 0.221, h - 0.149],
      ],
      mid,
      0.25,
    );
    for (const u of [x + bar, x + width - bar])
      for (const v of [z + bar, z + depth - bar]) steelDot(u, v, 5);
  });
}
export function band(x: number, z: number, w: number, h: number, scale = 1) {
  rc(x, z, w, h, 0.5, scale);
  beamSteel(x, z, w, h);
}
// Fascia shown at the nominal roof edge. Drainage is on the east and west
// faces only. No gutter projection beyond the north and south rake lines.
export function eaveEdge(x: number, z: number, sgn: number, width: number, small = false) {
  const X = (a: number) => x + a * sgn;
  const path = (q: Point[], c: RGB = ink, w = 0.25) =>
    seg(
      q.map(([dx, y]) => [X(dx), y]),
      c,
      w,
    );
  const rim = (
    l: number,
    y: number,
    w: number,
    h: number,
    a: RGB = ink,
    b: RGB = white,
    lw = 0.25,
  ) => box(Math.min(X(l), X(l + w)), y, w, h, a, b, lw);
  const y = z - 1.19375;
  rim(0, y, 0.13, 1.09375);
  rim(0.13, y + 0.087, 0.119, 0.673);
  rim(0.13, y, width - 0.13, 0.058, ink, white, 0.3);
  path([
    [0.094, z - 0.141],
    [0.094, y + 0.122],
    [0.132, y + 0.122],
  ]);
  path(
    [
      [0.072, z - 0.842],
      [0.284, z - 0.842],
      [0.284, y + 0.075],
      [0.768, y + 0.075],
    ],
    mid,
    0.18,
  );
  rim(width - 0.215, y + 0.06, 0.189, 0.16, mid, white, 0.18);
  path([
    [width - 0.207, y + 0.054],
    [width - 0.113, y + 0.053],
    [width - 0.113, y - 0.018],
    [width, y - 0.018],
    [width, y + 0.144],
  ]);
  for (let u = 0.38; u < Math.min(width - 0.212, 1.21); u += small ? 0.149 : 0.075) {
    line(X(u), y + 0.014, X(u + 0.025), y + 0.045, mid, 0.18);
  }
  // K-section and folded drip edge, with an internal hanger and hem.
  const edge: Point[] = [
    [-0.023, z - 0.195],
    [-0.438, z - 0.195],
    [-0.438, z - 0.229],
    [-0.38, z - 0.234],
    [-0.364, z - 0.314],
    [-0.298, z - 0.354],
    [-0.278, z - 0.453],
    [-0.283, z - 0.505],
    [-0.257, z - 0.541],
    [-0.015, z - 0.541],
    [-0.015, z - 0.117],
  ];
  path(edge, ink, small ? 0.25 : 0.35);
  path(
    [
      [-0.435, z - 0.226],
      [-0.401, z - 0.254],
      [-0.132, z - 0.248],
      [-0.04, z - 0.217],
      [0.158, z - 0.207],
    ],
    mid,
    0.2,
  );
  path(
    [
      [-0.057, z - 0.109],
      [-0.057, z - 0.238],
      [-0.103, z - 0.25],
      [-0.082, z - 0.268],
    ],
    ink,
    0.25,
  );
  path(
    [
      [-0.057, z - 0.11],
      [-0.057, z - 0.066],
      [0.289, z + 0.068],
    ],
    ink,
    0.25,
  );
  path(
    [
      [-0.086, z - 0.032],
      [-0.075, z - 0.058],
      [0.428, z + 0.156],
    ],
    ink,
    0.3,
  );
  if (!small) {
    path([
      [-0.33, z - 0.236],
      [-0.33, z - 0.215],
      [-0.108, z - 0.213],
      [-0.023, z - 0.181],
    ]);
    path(
      [
        [-0.431, z - 0.213],
        [-0.401, z - 0.218],
        [-0.388, z - 0.237],
      ],
      mid,
      0.15,
    );
    rim(0.009, z - 0.243, 0.054, 0.016, mid, white, 0.15);
    for (const b of [y + 0.079, y + 0.571])
      path(
        [
          [0.016, b],
          [0.197, b + 0.015],
        ],
        fine,
        0.15,
      );
    path(
      [
        [0.036, y + 0.053],
        [0.183, y + 0.201],
        [0.183, y + 0.434],
        [0.023, y + 0.286],
      ],
      fine,
      0.13,
    );
  }
}
export function heelZone(axis: number, z: number) {
  const s = Math.atan(B.roof.pitch);
  plate(axis + 0.158, z + 0.774, 0.865, 0.509, s, 0.74);
  plate(axis + 0.392, z + 0.221, 0.744, 0.385, 0, 0.74);
}
// Edge joint of the cast band to the two-sided steel saddle. Transfer from
// the timber is diagrammatic. Show a keyed seat at E and sliding ends.
export function seatInSection(x: number, z: number, key = false) {
  const w = B.truss.bearingLength[x === E ? 1 : x === W ? 2 : 0] / 24;
  const a = x - w;
  layer("S-CONN", () => {
    box(a, z - 0.052, 2 * w, 0.052, ink, white, 0.3);
    for (const s of [-1, 1]) {
      const u = x + s * w * 0.616;
      box(u - 0.019, z - 0.441, 0.038, 0.389, mid, white, 0.18);
      box(u - 0.049, z - 0.476, 0.098, 0.035, ink, white, 0.18);
      box(u - 0.061, z - 0.016, 0.122, 0.039, ink, white, 0.2);
    }
    if (key) box(x - 0.054, z - 0.23, 0.108, 0.23, ink, [123, 123, 123], 0.25);
    box(x - 0.113, z - 0.029, 0.226, 0.283, ink, white, 0.25);
    if (!key) stirrup(x - 0.086, z + 0.082, 0.172, 0.074, 0.033, mid, 0.18);
    bolt(x, z + 0.119, 0.022);
  });
}
