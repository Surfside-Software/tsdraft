// Full-size structural geometry is in feet. Text, leaders, dimensions and tables plot in inches.
import { type Sheet, measureText } from "tsdraft";
import {
  d,
  txt,
  layer,
  block,
  put,
  line,
  box,
  disk,
  ink,
  mid,
  white,
  sage,
  light,
  fill,
  seg,
  loop,
  dashed,
  type Point,
  type RGB,
} from "../ref/Copperleaf/draft.mts";
import { project, label, notes } from "../ref/Copperleaf/details.mts";
import { border, plot, symbol } from "../ref/Copperleaf/sheet.mts";
import M from "./results.json" with { type: "json" };
import { tags, viewTitles } from "../links.mjs";
export {
  M,
  d,
  txt,
  layer,
  line,
  box,
  disk,
  ink,
  mid,
  white,
  sage,
  light,
  fill,
  seg,
  loop,
  dashed,
  label,
  notes,
  border,
  plot,
  symbol,
  put,
  block,
  type Sheet,
  type Point,
  type RGB,
};
export const B = M.assumptions,
  H = B.wall.seat / 12,
  P = B.axes[0],
  E = B.axes[1],
  W = B.axes[2];
export const ply = B.truss.thickness / 12;
export const chord = 3.5 / 12;
// Pair station is the seam. Draw the actual adjoining faces of both plies.
export function pairEnd(x: number, z: number) {
  for (const dx of [-ply, 0]) box(x + dx, z, ply, chord, ink, white, 0.25);
}
// Monochrome structural plots. Construction beyond the cut is screened.
export const red: RGB = [25, 25, 25],
  blue: RGB = [51, 51, 51],
  pale: RGB = [250, 250, 250],
  grey: RGB = [234, 234, 234],
  steel: RGB = [16, 16, 16],
  tone: RGB = [253, 253, 253];
export const kip = (p: number) => (p / 1000).toFixed(2),
  fmt = (p: number) => p.toFixed(2),
  away = (p: number) => Math.ceil(p * 100) / 100;
export const foot = (n: number) => {
  const k = Math.round(n * 12 * 16);
  const a = k % 16,
    f = a % 8 === 0 ? 8 : a % 4 === 0 ? 4 : a % 2 === 0 ? 2 : 1;
  return (
    Math.floor(k / 192) +
    "'-" +
    Math.floor((k % 192) / 16) +
    (a ? " " + a / f + "/" + 16 / f : "") +
    '"'
  );
};
for (const [name, lw] of [
  ["S-SECT", 0.5],
  ["S-EDGE", 0.25],
  ["S-INSU", 0.13],
  ["S-SOIL", 0.13],
  ["S-BYND", 0.15],
  ["S-RBND", 0.18],
  ["S-TABL", 0.18],
  ["S-CONC", 0.4],
  ["S-RBAR", 0.35],
  ["S-MASN", 0.35],
  ["S-FNDN", 0.35],
  ["S-FRAM", 0.3],
  ["S-CONN", 0.3],
  ["S-HATCH", 0.13],
  ["S-DIMS", 0.18],
  ["S-LOAD", 0.2],
  ["S-ANNO", 0.2],
  ["S-GRID", 0.18],
  ["S-GRPH", 0.2],
  ["S-SECT", 0.4],
] as const)
  d.layer(name, { color: 7, lineweight: lw });
const scales = {
  4: '3"',
  6: '2"',
  8: '1 1/2"',
  12: '1"',
  16: '3/4"',
  24: '1/2"',
  32: '3/8"',
  48: '1/4"',
  64: '3/16"',
} as const;
for (const ratio of [4, 6, 8, 12, 16, 24, 32, 48, 64]) {
  d.dimensionStyle({
    name: "STR DIM " + ratio,
    units: "architectural",
    measurementScale: ratio,
    precision: 3,
    textStyle: "Sans",
    textHeight: 0.098,
    arrowhead: "architectural-tick",
    arrowSize: 0.083,
    extensionOffset: 0.069,
    extensionBeyond: 0.108,
    textGap: 0.041,
    scale: 1,
    extensionLineweight: 0.13,
    dimensionLineweight: 0.18,
  });
}
d.tableStyle({
  name: "STR SCHEDULE",
  textStyle: "Sans",
  textHeight: 0.094,
  horizontalMargin: 0.047,
  verticalMargin: 0.023,
  title: { textStyle: "Book", textHeight: 0.154, lineweight: 0.35 },
  header: { textHeight: 0.096, lineweight: 0.25 },
  data: { valign: "middle", lineweight: 0.15 },
});
d.leaderStyle({
  name: "STR NOTE",
  textStyle: "Sans",
  textHeight: 0.107,
  arrowSize: 0.155,
  landing: 0.22,
  gap: 0.073,
  scale: 1,
});
export function callout(id: string, at: Point, to: Point, msg: string, side?: "left" | "right") {
  layer("S-ANNO", () =>
    d.leader(msg.toUpperCase().split("\n"), {
      id,
      style: "STR NOTE",
      at,
      to,
      ...(side && { side }),
      color: "ByLayer",
      mask: { offsetFactor: 1.13 },
    }),
  );
}
export function table(
  x: number,
  y: number,
  widths: number[],
  title: string,
  header: string[],
  rows: string[][],
  rh = 0.365,
) {
  const bottom = y - 0.725 - rows.length * rh,
    w = widths.reduce((a, b) => a + b);
  layer("S-TABL", () => {
    d.table({
      at: [x, y],
      title,
      style: "STR SCHEDULE",
      header,
      columns: widths,
      titleHeight: 0.405,
      headerHeight: 0.32,
      rowHeights: rows.map(() => rh),
      rows: rows.map((row) =>
        row.map((text, j) => ({ text: String(text), align: j ? "center" : "left" })),
      ),
    });
    box(x, bottom, w, y - bottom, ink, undefined, 0.35);
    line(x, y - 0.725, x + w, y - 0.725, ink, 0.25);
  });
  return bottom;
}
export type View = {
  X: (x: number) => number;
  Y: (z: number) => number;
  p: (x: number, y: number) => Point;
  k: number;
  dx: (xs: number[], at: number | number[], where: number) => void;
  dy: (zs: number[], at: number | number[], where: number) => void;
  lead: (s: string, from: Point, to: Point, side?: "left" | "right") => void;
  mark: (x: number, y: number, s: string, height?: number, pen?: RGB, rotation?: number) => void;
};
const origins: Record<string, Point> = {};
export function model(id: string, lyr: string, fn: () => void) {
  const o: Point = [700 + 100 * Object.keys(origins).length, 0];
  origins[id] = o;
  const prefix=lyr.startsWith("D-") ? "MEP " : "STR ";
  block(prefix + id, fn);
  layer(lyr, () => put(prefix + id, ...o, 0, 1, (prefix==="STR "?"struct-":"mep-") + id.toLowerCase()));
}
export function taglink(
  sheet: string,
  n: number,
  dest: string,
  x: number,
  y: number,
  w = 0.65,
  h = 0.65,
) {
  tags.push({ sheet, number: n, dest, x, y, wd: w, ht: h });
}
export function view(
  sheet: Sheet,
  id: string,
  anchor: Point,
  bounds: number[],
  ratio: keyof typeof scales,
): View {
  const [left, base] = anchor,
    k = 12 / ratio;
  const X = (x: number) => left + x * k,
    Y = (z: number) => base + z * k,
    p = (x: number, z: number): Point => [X(x), Y(z)];
  project(
    sheet,
    "view-struct-" + id.toLowerCase(),
    p(bounds[0], bounds[1]),
    bounds.map((x) => x * 12) as [number, number, number, number],
    ratio,
    { elevation: origins[id], freeze: ["A-REF"] },
  );
  function chain(axis: "x" | "y", stops: number[], from: number | number[], offset: number) {
    const pt = (u: number, w: number) => (axis === "x" ? p(u, w) : p(w, u));
    const at = (i: number) => pt(stops[i], typeof from === "number" ? from : from[i]);
    layer("S-DIMS", () => {
      // Centered dimension text must interrupt hatch and projected work.
      // Keep the ticks and extension lines intact, including on close strings.
      for (let j = 1; j < stops.length; j++) {
        const length = Math.abs(stops[j] - stops[j - 1]);
        const rounded = Math.round(length * 96) / 96;
        const text = foot(rounded).replace(/^0'-/, "");
        const width = span(text, 0.098) + 0.078;
        if (length * k > width + 0.17) {
          const [mx, my] = pt((stops[j] + stops[j - 1]) / 2, offset);
          if (axis === "x") fill(mx - width / 2, my + 0.017, width, 0.146, white);
          else fill(mx - 0.163, my - width / 2, 0.146, width, white);
        }
        d.linearDimension(at(j - 1), at(j), pt(stops[j], offset), {
          style: "STR DIM " + ratio,
          along: axis,
          color: [38, 38, 38],
        });
      }
    });
  }
  let i = 0;
  return {
    X,
    Y,
    p,
    k,
    dx: (xs, from, where) => chain("x", xs, from, where),
    dy: (zs, from, where) => chain("y", zs, from, where),
    lead: (s, from, to, side) => callout("st-" + id + "-" + ++i, from, p(...to), s, side),
    mark: (x, z, s, h = 0.114, c = ink, r = 0) => mark(X(x), Y(z), s, h, c, r),
  };
}
export function mark(x: number, y: number, s: string, height = 0.114, c: RGB = ink, rotation = 0) {
  const w = measureText({ value: s, height, font: "Arial" }).length + 0.087,
    h = height * 1.56;
  const [a, b] = rotation % 180 ? [h, w] : [w, h];
  fill(x - a / 2, y - b / 2, a, b, white);
  txt(x, y, s, height, c, "Sans", "center", rotation);
}
export function caps(
  x: number,
  y: number,
  s: string,
  h = 0.119,
  align: "left" | "right" | "center" = "left",
  c: RGB = ink,
) {
  txt(x, y, s, h, c, "Sans", align);
}
// Use the plotted font metrics so all line breaks are common to PDF and CAD.
export function span(s: string, h: number, font = "Arial") {
  return measureText({ value: s, height: h, font }).length;
}
export function wrap(s: string, w: number, h: number) {
  const out: string[] = [];
  for (const text of s.toUpperCase().split("\n")) {
    let row = "";
    for (const word of text.trim().split(/\s+/)) {
      const trial = row ? row + " " + word : word;
      if (row && span(trial, h) > w) {
        out.push(row);
        row = word;
      } else row = trial;
    }
    out.push(row);
  }
  return out;
}
export function para(x: number, y: number, w: number, s: string, h = 0.117, c: RGB = ink) {
  const ht = Math.max(0.092, h * 0.903),
    rows = wrap(s, w - 0.012, ht);
  rows.forEach((t, i) => txt(x, y - ht * (0.55 + 1.63 * i), t, ht, c, "Sans", "left"));
  return y - ht * (1.63 * rows.length);
}
export function heading(x: number, y: number, w: number, s: string, ref = "") {
  const h = Math.min(0.179, (w - 0.15) / span(s, 1, "Times New Roman"));
  line(x, y, x + w, y, ink, 0.35);
  txt(x, y + 0.175, s, h, ink, "Book", "left");
  if (ref) caps(x + w, y + 0.153, ref, 0.099, "right", mid);
}
export function noteBlock(
  x: number,
  y: number,
  w: number,
  s: string,
  rows: string[],
  spacing = 0.55,
  start = 1,
  h = 0.112,
) {
  heading(x, y, w, s);
  // Retain the note area, distributing spare space between paragraphs.
  const height = spacing * rows.length;
  let sz = Math.max(0.097, h * 0.936);
  const format = () => rows.map((r) => wrap(r, w - 0.369, sz));
  const consumed = (p: string[][]) => p.reduce((a, b) => a + sz * 1.58 * b.length, 0);
  let lines = format();
  while (consumed(lines) + 0.064 * rows.length > height && sz > 0.094) {
    sz -= 0.002;
    lines = format();
  }
  const gap = Math.max(0.054, (height - consumed(lines)) / rows.length);
  let a = y - 0.166;
  for (const [i, section] of lines.entries()) {
    txt(x + 0.012, a - sz * 0.55, start + i + ".", sz, ink, "Sans", "left");
    for (const row of section) {
      txt(x + 0.332, a - sz * 0.55, row, sz, ink, "Sans", "left");
      a -= sz * 1.58;
    }
    a += -gap;
  }
  return Math.min(a, y - 0.166 - height);
}
export function hrect(
  x: number,
  y: number,
  w: number,
  h: number,
  space = 0.17,
  angle = 45,
  col: RGB = light,
) {
  d.hatch(
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    { pattern: { angle, spacing: space }, color: col, lineweight: 0.13 },
  );
}
export function surface(x: number, y: number, w: number, h: number, kind = "rc", lw = 0.4) {
  box(x, y, w, h, ink, kind === "rc" ? [241, 241, 241] : white, lw);
  if (kind === "plain") return;
  if (kind === "rc") {
    // Sparse aggregate symbols in concrete, clipped by construction.
    const step = Math.min(0.34, Math.max(0.16, h * 0.38));
    for (let j = 0; j < Math.floor(h / step); j++)
      for (let i = 0; i < Math.floor(w / step); i++) {
        const a = x + (i + 0.34 + 0.22 * Math.sin(i * 7 + j * 3)) * step + 0.04,
          b = y + (j + 0.45 + 0.19 * Math.cos(j * 4 + i * 5)) * step;
        if ((i * 2 + j) % 5 === 0)
          loop(
            [
              [a - 0.1 * step, b - 0.065 * step],
              [a + 0.072 * step, b + 0.1 * step],
              [a + 0.115 * step, b - 0.12 * step],
            ],
            light,
            undefined,
            0.13,
          );
        else line(a, b, a + 0.095 * step, b + 0.058 * step, light, 0.18);
      }
  } else
    hrect(
      x,
      y,
      w,
      h,
      kind === "soil" ? 0.135 : kind === "wood" ? 0.09 : 0.075,
      kind === "soil" ? 36 : kind === "wood" ? 50 : -43,
      kind === "soil" ? sage : light,
    );
}
export function arrow(
  x: number,
  y: number,
  a: number,
  b: number,
  size = 0.13,
  col: RGB = ink,
  lw = 0.25,
) {
  const len = Math.hypot(a - x, b - y),
    m = ((a - x) / len) * size,
    n = ((b - y) / len) * size;
  line(x, y, a - m * 0.6, b - n * 0.6, col, lw);
  d.hatch(
    [
      [a, b],
      [a - m + n * 0.235, b - n - m * 0.235],
      [a - m - n * 0.235, b - n + m * 0.235],
    ],
    { color: col },
  );
}
export function strut(
  x: number,
  y: number,
  a: number,
  b: number,
  depth: number,
  fill: RGB = white,
  lw = 0.3,
  c: RGB = ink,
) {
  const l = Math.hypot(a - x, b - y),
    m = (((b - y) / l) * depth) / 2,
    n = (((a - x) / l) * depth) / 2;
  loop(
    [
      [x + m, y - n],
      [a + m, b - n],
      [a - m, b + n],
      [x - m, y + n],
    ],
    c,
    fill,
    lw,
  );
}
export function bubble(x: number, y: number, t: string, r = 0.211, c: RGB = ink) {
  disk(x, y, r, white, c, 0.25);
  txt(x, y, t, Math.min(0.143, 1.05 * r), c, "Book");
}
export function refTag(
  x: number,
  y: number,
  num: number,
  sheet: string,
  source: string,
  dir = 0,
  r = 0.3,
) {
  disk(x, y, r, white, ink, 0.35);
  line(x - r, y, x + r, y, ink, 0.25);
  txt(x, y + 0.416 * r, String(num), r * 0.49, ink, "Book");
  txt(x, y - 0.388 * r, sheet, r * (sheet.length >= 4 ? 0.36 : 0.414), ink, "Book");
  if (dir) {
    const c = Math.sign(dir);
    const pt = (a: number, b: number): Point =>
      Math.abs(dir) === 2 ? [x - b * r, y + c * a * r] : [x + c * a * r, y + b * r];
    d.hatch(
      [
        pt(0.72, 0.732),
        pt(1.63, 0),
        pt(0.72, -0.732),
        pt(0.928, -0.393),
        pt(1, 0),
        pt(0.928, 0.393),
      ],
      { color: ink },
    );
  }
  taglink(source, num, sheet, x, y, 0.77, 0.73);
}
export function grid(x: number, y: number, v: string, c = ink) {
  bubble(x, y, v, 0.219, c);
}
export function scaleBar(x: number, y: number, n: number, k: number) {
  const dx = n * k;
  for (let i = 0; i < 3; i++) {
    box(x + i * dx, y, dx, 0.095, ink, i % 2 ? white : ink, 0.18);
    txt(x + i * dx, y + 0.23, String(i * n), 0.1);
  }
  txt(x + 3 * dx, y + 0.23, 3 * n + " FT", 0.1);
  txt(x + dx * 1.5, y - 0.16, "GRAPHIC SCALE", 0.095, mid, "Sans");
}
export function datum(x: number, y: number, b: number, name: string, val: string, c: RGB = ink) {
  line(x, y, b, y, mid, 0.18);
  txt(x, y + 0.135, name, 0.107, c, "Sans", "left");
  txt(x, y - 0.14, val, 0.103, c, "Sans", "left");
  const t = b - 0.13;
  d.hatch(
    [
      [t, y],
      [t - 0.081, y + 0.126],
      [t + 0.081, y + 0.126],
    ],
    { color: c },
  );
}
export function detailName(
  sheet: string,
  num: number,
  title: string,
  x: number,
  y: number,
  w: number,
  ratio: keyof typeof scales | 0,
) {
  viewTitles.push({ sheet, num, title, x, y, w, ratio });
  const font = "Times New Roman";
  const h = Math.min(0.231, (w - 0.66) / span(title, 1, font));
  const length = Math.max(w, 0.712 + span(title, h, font));
  const text = ratio ? "SCALE   " + scales[ratio] + " = 1'-0\"" : "NOT TO SCALE";
  layer("G-ANNO-TITL", () => {
    disk(x, y, 0.42, white, ink, 0.35);
    d.circle([x, y], 0.372, { color: ink, lineweight: 0.18 });
    line(x - 0.42, y, x + length, y, ink, 0.4);
    txt(x, y + 0.168, String(num), 0.185, ink, "Book");
    txt(x, y - 0.162, sheet, sheet.length >= 4 ? 0.143 : 0.164, ink, "Book");
    txt(x + 0.573, y + 0.089 + h / 2, title, h, ink, "Book", "left");
    txt(x + 0.58, y - 0.152, text, 0.106, ink, "Sans", "left");
  });
}

// Clipped west-heel sections use the same T05 nodes and true member
// depth as the profile. Render the complete diagonal behind the chords.
export const heelPair = M.frames.find((p) => p.id === "T05")!;
export const tcDepth = (5.5 / 12) * Math.hypot(1, B.roof.pitch),
  deckDepth = 0.3 - tcDepth / 2;
export function westWebs(axis: number, datum: number) {
  const pairs = heelPair.nodes;
  const n = pairs.length / 2;
  for (const [family, i, j, area] of heelPair.members) {
    if (family !== "DG" && family !== "VT") continue;
    const [a, b] = pairs[Number(i)],
      [c, d] = pairs[Number(j)];
    if (Math.min(a, c) < pairs[n - 2][0] - 0.001) continue;
    strut(
      axis + W - a,
      datum + b - H,
      axis + W - c,
      datum + d - H,
      Number(area) / B.truss.thickness / 12,
      white,
      0.3,
    );
  }
}
// W heel saddle in elevation. Horizontal slots are in steel only.
// The open portions of the keyway denote free axial movement.
export function westTie(axis: number, datum: number) {
  const X = (x: number) => x + axis,
    Z = (z: number) => z + datum;
  const shape = (p: Point[]) => p.map(([x, z]) => [X(x), Z(z)] as Point);
  const profile = (p: Point[], w = 0.25) => seg(shape(p), ink, w);
  for (const sign of [-1, 1]) {
    const u = sign * 0.072;
    box(X(u - 0.0156), Z(-0.62), 0.0312, 0.532, ink, white, 0.18);
    box(X(u - 0.053), Z(-0.661), 0.106, 0.041, ink, white, 0.25);
    line(X(u - 0.017), Z(-0.585), X(u + 0.018), Z(-0.544), mid, 0.13);
  }
  const bearing = B.truss.bearingLength[2] / 12;
  box(X(-bearing / 2), Z(-0.093), bearing, 0.023, ink, grey, 0.25);
  for (let j = 0; j < 3; j++)
    box(X(-bearing / 2), Z(-0.068 + j * 0.022), bearing, 0.022, ink, white, 0.18);
  loop(
    shape([
      [-0.173, -0.073],
      [0.173, -0.073],
      [0.173, 0.273],
      [0.151, 0.335],
      [0.092, 0.394],
      [-0.077, 0.337],
      [-0.173, 0.273],
    ]),
    ink,
    [249, 249, 249],
    0.35,
  );
  profile(
    [
      [-0.156, -0.028],
      [0.155, -0.028],
    ],
    0.2,
  );
  for (const h of [0.087, 0.224]) {
    const a = X(-0.079),
      b = X(0.079),
      z = Z(h),
      r = 0.025;
    const pts: Point[] = [
      [a, z - r],
      [b, z - r],
      [b, z + r],
      [a, z + r],
    ];
    d.polyline(pts, true, { bulges: [0, 1, 0, 1], color: ink, lineweight: 0.2 });
    disk(axis, z, 0.0365, white, ink, 0.18);
    loop(
      Array.from(
        { length: 6 },
        (_, j) =>
          [
            axis + 0.0278 * Math.cos((Math.PI * j) / 3),
            z + 0.0278 * Math.sin((Math.PI * j) / 3),
          ] as Point,
      ),
      ink,
      white,
      0.18,
    );
    disk(axis, z, 0.009, ink, ink, 0.15);
  }
  for (const s of [-1, 1])
    profile(
      [
        [s * 0.112, -0.062],
        [s * 0.133, -0.034],
        [s * 0.154, -0.062],
      ],
      0.18,
    );
}
