// Copperleaf. Plan coordinates are feet. Sheet coordinates are inches.
import { createDrawing, fromPaper, type Point } from "tsdraft";
export const d = createDrawing({ units: "ft" });
export const view = { units: "ft", ratio: 32 } as const;
export const paper = (inches: number) => fromPaper(inches, "in", view);
export type RGB = readonly [number, number, number];
export const ink: RGB = [0, 0, 0],
  pine: RGB = [26, 26, 26],
  mid: RGB = [72, 72, 72],
  rust: RGB = [162, 162, 162],
  bronze: RGB = [110, 110, 110],
  oak: RGB = [248, 248, 248],
  white: RGB = [255, 255, 255],
  bone = white,
  sand = white,
  pale = white,
  sea: RGB = [244, 244, 244],
  sage: RGB = [172, 172, 172],
  fog: RGB = [220, 220, 220],
  glass = white,
  clay: RGB = [229, 229, 229];
d.textStyle({ name: "Sans", font: "Arial" });
d.textStyle({ name: "Book", font: "Times New Roman" });
d.textStyle({ name: "Code", font: "Courier New" });
export const layer = (name: string, draw: () => void) => d.layer(name, {}, draw);
for (const [name, lineweight] of [
  ["A-WALL", 0.35],
  ["A-GLAZ", 0.25],
  ["A-DOOR", 0.25],
  ["A-FLOR", 0.13],
  ["A-DECK", 0.18],
  ["A-CASE", 0.25],
  ["A-PLMB", 0.2],
  ["A-FURN", 0.2],

  ["A-NOTE", 0.18],
  ["A-APPL", 0.25],
  ["A-CLST", 0.18],
  ["A-RUG", 0.13],
  ["A-SYM", 0.18],
  ["A-ANNO", 0.18],
  ["A-OVER", 0.18],
  ["A-TOP", 0.2],
  ["A-ELEV", 0.25],
  ["A-DETAIL", 0.25],
  ["A-REF", 0.18],
  ["A-ACCESS", 0.18],
  ["A-SECT", 0.25],
  ["A-GLASS", 0.25],
  ["A-ANNO-DIMS", 0.18],
  ["G-SHEET", 0.25],
  ["G-KEY", 0.2],
  ["G-ANNO-TEXT", 0.25],
  ["G-TTLB", 0.25],
  ["G-TTLB-FINE", 0.18],
  ["G-TTLB-HEVY", 0.35],
  ["G-TTLB-BOLD", 0.35],
  ["G-ANNO-TITL", 0.25],
  ["G-ANNO-NRTH", 0.25],
  ["A-ANNO-SCHD", 0.25],
  ["A-ANNO-NOTE", 0.25],
  ["G-VIGNETTE", 0.18],
] as const)
  d.layer(name, { lineweight, color: name === "A-ANNO-DIMS" ? 251 : 7 });
d.layer("G-VPORT", { plot: false, color: 8 });
export function line(
  x: number,
  y: number,
  X: number,
  Y: number,
  color: RGB = mid,
  lineweight = 0.2,
) {
  d.line([x, y], [X, Y], { color, lineweight });
}
export function points(x: number, y: number, w: number, h: number): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}
export function fill(x: number, y: number, w: number, h: number, color: RGB) {
  d.hatch(points(x, y, w, h), { color });
}
export function box(
  x: number,
  y: number,
  w: number,
  h: number,
  color: RGB = mid,
  bg?: RGB,
  lw = 0.2,
) {
  if (bg) fill(x, y, w, h, bg);
  d.rect([x, y], w, h, { color, lineweight: lw });
}
export function soft(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: RGB = mid,
  bg: RGB = white,
  lw = 0.2,
) {
  const p: Point[] = [
    [x + r, y],
    [x + w - r, y],
    [x + w, y + r],
    [x + w, y + h - r],
    [x + w - r, y + h],
    [x + r, y + h],
    [x, y + h - r],
    [x, y + r],
  ];
  d.hatch([{ points: p, bulges: [0, 0.414214, 0, 0.414214, 0, 0.414214, 0, 0.414214] }], {
    color: bg,
  });
  d.rect([x, y], w, h, { radius: r, color, lineweight: lw });
}
export function disk(x: number, y: number, r: number, bg: RGB, color: RGB = mid, lw = 0.18) {
  d.hatch(
    [
      {
        points: [
          [x + r, y],
          [x - r, y],
        ],
        bulges: [1, 1],
      },
    ],
    { color: bg },
  );
  d.circle([x, y], r, { color, lineweight: lw });
}
export function txt(
  x: number,
  y: number,
  v: string,
  height: number,
  color: RGB = ink,
  style = "Book",
  align: "left" | "center" | "right" = "center",
  rotation = 0,
) {
  d.text([x, y], v, { height, style, align, valign: "middle", color, rotation });
}
export function put(name: string, x: number, y: number, rotation = 0, scale = 1, id?: string) {
  d.insert(name, [x, y], { rotation, scale, ...(id && { id }) });
}
export function block(name: string, draw: () => void) {
  d.block(name, {}, draw);
}
export function polar(x: number, y: number, r: number, a: number): Point {
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
}

export type { Point } from "tsdraft";
export const inch = (n: number) => n / 12;
export const graphite: RGB = [40, 40, 40],
  detail: RGB = [93, 93, 93],
  light: RGB = [151, 151, 151],
  wash: RGB = [246, 246, 246];
export function dashed(
  x: number,
  y: number,
  X: number,
  Y: number,
  color: RGB = light,
  step = 0.24,
  lw = 0.13,
) {
  const length = Math.hypot(X - x, Y - y),
    n = Math.max(1, Math.round(length / step));
  for (let i = 0; i < n; i++) {
    const a = i / (n - 0.38),
      b = (i + 0.62) / (n - 0.38);
    line(x + (X - x) * a, y + (Y - y) * a, x + (X - x) * b, y + (Y - y) * b, color, lw);
  }
}
export function arc(
  x: number,
  y: number,
  r: number,
  a: number,
  b: number,
  col: RGB = mid,
  weight = 0.18,
) {
  d.arc([x, y], r, a, b, { color: col, lineweight: weight });
}
export function loop(p: Point[], col: RGB = mid, bg?: RGB, lw = 0.18) {
  if (bg) d.hatch(p, { color: bg });
  d.polyline(p, true, { color: col, lineweight: lw });
}
export function seg(p: Point[], col: RGB = mid, lw = 0.18) {
  d.polyline(p, false, { color: col, lineweight: lw });
}
export function tiny(x: number, y: number, v: string, h = 0.218) {
  txt(x, y, v, h, ink, "Sans");
}

// Detail blocks are described in inches and stored at full size in the foot-based model.
// A datum on the back edge makes the same appliance usable against any wall.
export const hidden = { name: "PLAN-HIDDEN", pattern: [0.095, -0.055] };
export const above = { name: "PLAN-OVERHEAD", pattern: [0.18, -0.05, 0.04, -0.05] };
d.linetype(hidden);
d.linetype(above);
export function mark(a: Point, b: Point, col: RGB = light, style = hidden) {
  d.line(a, b, { color: col, linetype: style, lineweight: 0.15 });
}
export function part(name: string, draw: (paths: ReturnType<typeof inchTools>) => void) {
  block(name, () => draw(inchTools()));
}
export function inchTools() {
  const p = (x: number, y: number): Point => [inch(x), inch(y)];
  return {
    l: (x: number, y: number, X: number, Y: number, col = mid, w = 0.18) =>
      line(inch(x), inch(y), inch(X), inch(Y), col, w),
    dash: (x: number, y: number, X: number, Y: number, col = light) => mark(p(x, y), p(X, Y), col),
    b: (x: number, y: number, w: number, h: number, col = graphite, bg?: RGB, lw = 0.2) =>
      box(inch(x), inch(y), inch(w), inch(h), col, bg, lw),
    round: (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
      col = mid,
      bg: RGB = white,
      lw = 0.2,
    ) => soft(inch(x), inch(y), inch(w), inch(h), inch(r), col, bg, lw),
    disc: (x: number, y: number, r: number, bg: RGB = white, col: RGB = mid, lw = 0.18) =>
      disk(inch(x), inch(y), inch(r), bg, col, lw),
    c: (x: number, y: number, r: number, col = mid, lw = 0.15) =>
      d.circle(p(x, y), inch(r), { color: col, lineweight: lw }),
    a: (x: number, y: number, r: number, start: number, end: number, col = mid, lw = 0.18) =>
      arc(inch(x), inch(y), inch(r), start, end, col, lw),
    path: (points: Point[], col = mid, lw = 0.18) =>
      seg(
        points.map(([x, y]) => p(x, y)),
        col,
        lw,
      ),
    poly: (points: Point[], col = mid, bg?: RGB, lw = 0.18) =>
      loop(
        points.map(([x, y]) => p(x, y)),
        col,
        bg,
        lw,
      ),
    ellipse: (x: number, y: number, rx: number, ry: number, col = mid) =>
      d.ellipse(p(x, y), rx > ry ? p(rx, 0) : p(0, ry), Math.min(rx, ry) / Math.max(rx, ry), {
        color: col,
        lineweight: 0.18,
      }),
    text: (x: number, y: number, label: string, h = 3) =>
      txt(inch(x), inch(y), label, inch(h), ink, "Book"),
    insert: (id: string, x: number, y: number, rotation = 0) => put(id, inch(x), inch(y), rotation),
    hatch: (
      x: number,
      y: number,
      w: number,
      h: number,
      spacing: number,
      col: RGB = fog,
      angle = 45,
    ) =>
      d.hatch(points(inch(x), inch(y), inch(w), inch(h)), {
        color: col,
        lineweight: 0.13,
        pattern: { spacing: inch(spacing), angle },
      }),
  };
}
