// Original rectangular repeat cells, in model feet. Each family repeats a
// single stroke on a square lattice. CAD keeps the material as one hatch.
import {
  d,
  type Point,
  type RGB,
  layer,
  white,
  ink,
  mid,
  line,
  box,
  fill,
  dashed,
  disk,
  seg,
  loop,
} from "../ref/Copperleaf/draft.mts";
type Stroke = [number, number, number, number];
function tile(name: string, description: string, n: number, strokes: Stroke[]) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  return {
    name,
    description,
    lines: strokes.map(([x, y, u, v]) => {
      const count = gcd(Math.abs(u - x), Math.abs(v - y));
      const a = (u - x) / count,
        b = (v - y) / count,
        length = Math.hypot(a, b);
      // A primitive lattice normal has Bezout offset (i,j).
      for (let j = -8; j <= 8; j++)
        for (let i = -8; i <= 8; i++) {
          if (a * j - b * i !== 1) continue;
          const along = (a * i + b * j) / length;
          return {
            angle: (360 + (Math.atan2(b, a) * 180) / Math.PI) % 360,
            base: [x / n, y / n] as Point,
            offset: [along - Math.round(along / length) * length, 1 / length] as Point,
            dashes: [(count * length) / n, -(1 - count / n) * length],
          };
        }
      throw new Error("Nonperiodic stroke in " + name);
    }),
  };
}
function edge(p: Point[]): Stroke[] {
  return p.map((a, i) => [...a, ...p[(i + 1) % p.length]] as Stroke);
}
d.patterns([
  tile("CL-CAST", "Section through cast concrete", 32, [
    ...edge([
      [2, 7],
      [7, 8],
      [4, 11],
    ]),
    ...edge([
      [21, 18],
      [22, 22],
      [18, 21],
    ]),
    ...edge([
      [30, 2],
      [26, 4],
      [27, 1],
    ]),
    [12, 4, 13, 4],
    [8, 16, 9, 16],
    [15, 23, 16, 23],
    [24, 29, 25, 30],
    [11, 26, 11, 27],
    [18, 6, 19, 7],
    [3, 24, 4, 24],
    [5, 29, 4, 29],
    [27, 13, 26, 14],
    [1, 17, 2, 17],
    [15, 13, 14, 12],
    [20, 12, 21, 12],
    [27, 24, 28, 24],
    [5, 2, 6, 2],
    [15, 30, 16, 30],
  ]),
  tile("CL-GRADE", "Natural material", 20, [
    [0, 0, 8, 0],
    [0, 3, 8, 3],
    [0, 6, 8, 6],
    [10, 10, 18, 10],
    [10, 13, 18, 13],
    [10, 16, 18, 16],
    [1, 9, 1, 17],
    [4, 9, 4, 17],
    [7, 9, 7, 17],
    [11, -1, 11, 7],
    [14, -1, 14, 7],
    [17, -1, 17, 7],
  ]),
  tile("CL-FILL", "Compacted granular fill", 24, [
    [0, 3, 5, 3],
    [9, 3, 10, 3],
    [15, 3, 16, 3],
    [6, 11, 13, 11],
    [2, 11, 3, 11],
    [18, 11, 19, 11],
    [13, 19, 17, 19],
    [21, 19, 22, 19],
    [5, 19, 6, 19],
  ]),
  tile("CL-BED", "Granular base below slab", 24, [
    ...edge([
      [1, 5],
      [3, 2],
      [7, 3],
      [8, 7],
      [4, 8],
    ]),
    ...edge([
      [12, 3],
      [17, 1],
      [20, 4],
      [19, 7],
      [14, 6],
    ]),
    ...edge([
      [7, 13],
      [13, 9],
      [16, 14],
      [14, 17],
      [10, 16],
    ]),
    ...edge([
      [1, 17],
      [3, 13],
      [7, 17],
      [6, 21],
      [2, 20],
    ]),
    ...edge([
      [17, 19],
      [21, 16],
      [23, 20],
      [20, 22],
    ]),
    [9, 21, 10, 21],
    [2, 10, 3, 10],
    [18, 10, 19, 10],
    [21, 12, 22, 12],
  ]),
  tile("CL-GROUT", "Grouted masonry core", 24, [
    [3, 3, 4, 3],
    [12, 3, 13, 3],
    [8, 12, 9, 12],
    [20, 12, 21, 12],
  ]),
]);
type Kind = "cast" | "earth" | "fill" | "gravel" | "grout" | "cut";
const style: Record<Kind, [string, number, number, RGB]> = {
  cast: ["CL-CAST", 0.535, 11, [103, 103, 103]],
  earth: ["CL-GRADE", 0.37, 45, [132, 132, 132]],
  fill: ["CL-FILL", 0.385, 34, [153, 153, 153]],
  gravel: ["CL-BED", 0.36, 12, [112, 112, 112]],
  grout: ["CL-GROUT", 0.197, 21, [113, 113, 113]],
  cut: ["CL-FILL", 0.35, 0, [110, 110, 110]],
};
export function pattern(p: Point[], kind: Kind, scale = 1, angle?: number, pen?: RGB) {
  const [name, sz, ang, c] = style[kind];
  layer(kind === "earth" || kind === "fill" ? "S-SOIL" : "S-HATCH", () =>
    d.hatch(p, {
      pattern: { name, scale: scale * sz, angle: angle ?? ang },
      color: pen ?? c,
      lineweight: 0.13,
    }),
  );
}
export function material(p: Point[], kind: Kind, stroke = 0.4, scale = 1, pen: RGB = ink) {
  d.hatch(p, { color: white });
  pattern(p, kind, scale);
  if (stroke) d.polyline(p, true, { color: pen, lineweight: stroke });
}
export function rect(x: number, y: number, w: number, h: number): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}
export function rc(x: number, y: number, w: number, h: number, stroke = 0.4, scale = 1) {
  material(rect(x, y, w, h), "cast", stroke, scale);
}
export function gravel(x: number, y: number, w: number, h: number, scale = 1) {
  material(rect(x, y, w, h), "gravel", 0.18, scale, mid);
}
// Zigzag break in a cut surface. A solid white sliver stops underlying hatches.
export function cut(
  a: number,
  b: number,
  c: number,
  e: number,
  size = 0.1,
  pen: RGB = ink,
  weight = 0.25,
) {
  const L = Math.hypot(c - a, e - b),
    ux = (c - a) / L,
    uy = (e - b) / L;
  const pt = (l: number, n: number): Point => [a + ux * l - uy * n, b + uy * l + ux * n];
  const r = Math.min(size, L / 5),
    m = L / 2;
  const path: Point[] = [
    pt(0, 0),
    pt(m - 1.24 * r, 0),
    pt(m - 0.63 * r, r),
    pt(m + 0.63 * r, -r),
    pt(m + 1.24 * r, 0),
    pt(L, 0),
  ];
  const edge: Point[] = [
    pt(0, -0.01),
    pt(m - 1.3 * r, -0.01),
    pt(m - 0.63 * r, -1.16 * r),
    pt(m + 1.3 * r, -0.01),
    pt(L, -0.01),
  ];
  loop(
    [
      ...edge,
      ...[
        pt(L, 0.01),
        pt(m + 1.3 * r, 0.01),
        pt(m + 0.63 * r, 1.15 * r),
        pt(m - 1.3 * r, 0.01),
        pt(0, 0.01),
      ],
    ],
    white,
    white,
    0.13,
  );
  seg(path, pen, weight);
}
// A centered broken reference line, with long dashes and stop marks.
export function axis(x: number, y: number, u: number, v: number, step = 0.59, pen: RGB = mid) {
  const n = Math.hypot(u - x, v - y),
    a = (u - x) / n,
    b = (v - y) / n;
  const count = Math.max(1, Math.round(n / step)),
    t = n / count;
  for (let j = 0; j < count; j++) {
    for (const [l, h] of [
      [0, 0.674],
      [0.766, 0.898],
    ]) {
      const r = (j + l) * t,
        s = (j + h) * t;
      line(x + a * r, y + b * r, x + a * s, y + b * s, pen, 0.13);
    }
  }
}
// Rolled steel in elevation or cross section. Keep the bolt hole visible.
export function bolt(x: number, z: number, r = 0.036) {
  disk(x, z, 1.84 * r, white, ink, 0.2);
  const q = Array.from(
    { length: 6 },
    (_, i) =>
      [
        x + r * 1.34 * Math.cos((i * Math.PI) / 3),
        z + r * 1.34 * Math.sin((i * Math.PI) / 3),
      ] as Point,
  );
  loop(q, ink, white, 0.18);
  disk(x, z, 0.578 * r, mid, ink, 0.15);
}
export function angleSteel(x: number, y: number, a: number, b: number, t: number, sgn = 1, up = 1) {
  loop(
    [
      [x, y],
      [x + a * sgn, y],
      [x + a * sgn, y + up * t],
      [x + sgn * 1.38 * t, y + up * t],
      [x + sgn * t, y + up * 1.38 * t],
      [x + sgn * t, y + up * b],
      [x, y + up * b],
    ],
    ink,
    [75, 75, 75],
    0.2,
  );
}
export function bearingPlate(
  x: number,
  z: number,
  w: number,
  h: number,
  holes: number[][] = [],
  pen: RGB = ink,
) {
  box(x, z, w, h, pen, white, 0.25);
  d.hatch(rect(x, z, w, h), {
    pattern: { angle: 51, spacing: 0.036 },
    color: [153, 153, 153],
    lineweight: 0.13,
  });
  for (const [a, b] of holes) bolt(a, b);
}
export function batts(x: number, y: number, w: number, h: number, vertical = false) {
  // The curves are tangent half-turns either side of the blanket center.
  layer("S-INSU", () => {
    const [a, b] = vertical ? [h, w] : [w, h];
    const n = Math.max(2, Math.ceil((2.5 * a) / b));
    const width = a / n;
    const p = (s: number, t: number): Point => (vertical ? [x + t, y + s] : [x + s, y + t]);
    const points: Point[] = [p(0, b / 2)];
    for (let j = 0; j < n; j++) {
      const top = j % 2 === 0;
      for (let i = 1; i <= 14; i++) {
        const t = (i * Math.PI) / 14,
          u = j * width + ((1 - Math.cos(t)) * width) / 2;
        points.push(p(u, b / 2 + (top ? 1 : -1) * Math.sin(t) * b * 0.465));
      }
    }
    seg(points, [109, 109, 109], 0.15);
  });
}
export function wood(x: number, y: number, w: number, h: number, pen: RGB = ink, wt = 0.3) {
  box(x, y, w, h, pen, white, wt);
  line(x, y, x + w, y + h, mid, 0.15);
  line(x, y + h, x + w, y, mid, 0.15);
}
export const barDia = (n: number) => (n === 10 ? 1.27 : n === 9 ? 1.128 : n / 8);
export function steelDot(x: number, z: number, n: number, weight = 0.15) {
  disk(x, z, barDia(n) / 24, ink, ink, weight);
}
export function stirrup(
  x: number,
  z: number,
  w: number,
  h: number,
  r: number,
  pen: RGB = ink,
  lw = 0.35,
) {
  const m = Math.min(r, w / 2.25, h / 2.25);
  const p: Point[] = [
    [x + m, z],
    [x + w - m, z],
    [x + w, z + m],
    [x + w, z + h - m],
    [x + w - m, z + h],
    [x + m, z + h],
    [x, z + h - m],
    [x, z + m],
  ];
  d.polyline(p, true, {
    bulges: [0, Math.SQRT2 - 1, 0, Math.SQRT2 - 1, 0, Math.SQRT2 - 1, 0, Math.SQRT2 - 1],
    color: pen,
    lineweight: lw,
  });
}
// Tangential quarter bend through one orthogonal corner. One stroke follows
// the bar centroid, the second follows it at the actual bar radius if requested.
export function bend(start: Point, corner: Point, end: Point, r: number, pen: RGB = ink, lw = 0.5) {
  const distance = (u: Point, v: Point) => Math.hypot(u[0] - v[0], u[1] - v[1]);
  const L = distance(start, corner),
    S = distance(end, corner);
  if (r >= Math.min(L, S) - 1e-6)
    throw new Error("bar bend past end " + [start, corner, end, r].flat().join("/"));
  const a = [(corner[0] - start[0]) / L, (corner[1] - start[1]) / L],
    b = [(end[0] - corner[0]) / S, (end[1] - corner[1]) / S];
  if (Math.abs(a[0] * b[0] + a[1] * b[1]) > 1e-7) throw new Error("bar angle");
  d.polyline(
    [
      start,
      [corner[0] - r * a[0], corner[1] - r * a[1]],
      [corner[0] + r * b[0], corner[1] + r * b[1]],
      end,
    ],
    false,
    {
      bulges: [0, (Math.SQRT2 - 1) * Math.sign(a[0] * b[1] - a[1] * b[0]), 0],
      color: pen,
      lineweight: lw,
    },
  );
}
