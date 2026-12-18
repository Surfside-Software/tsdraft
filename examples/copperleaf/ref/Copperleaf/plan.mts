import {
  d,
  layer,
  line,
  fill,
  box,
  disk,
  txt,
  put,
  block,
  polar,
  ink,
  pine,
  mid,
  bronze,
  oak,
  white,
  sand,
  pale,
  sea,
  sage,
  fog,
  glass,
  paper,
  inch,
  type RGB,
  type Point,
} from "./draft.mts";
import basis from "../../structure/basis.json" with { type: "json" };
function tile(x: number, y: number, w: number, h: number, pitch = 1) {
  for (let i = 1; i < w; i += pitch) line(x + i, y, x + i, y + h, fog, 0.09);
  for (let i = 1; i < h; i += pitch) line(x, y + i, x + w, y + i, fog, 0.09);
}
layer("A-FLOR", () => {
  tile(0, 14, 9, 8);
  tile(48, 11, 8, 11);
  tile(34, 28, 8, 8);
});

// Planters on the porch and inside the house.
block("Fern", () => {
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4,
      r = 0.65 + 0.34 * Math.sin(i * 6.88) ** 2;
    const p: Point[] = [
      [0, 0],
      polar(0, 0, r * 0.58, a - 0.22),
      polar(0, 0, r, a),
      polar(0, 0, r * 0.61, a + 0.19),
    ];
    d.hatch(p, { color: [sage, sea, pale][i % 3] });
    d.polyline(p, true, { color: mid, lineweight: 0.09 });
  }
  disk(0, 0, 0.09, bronze);
});
block("Pier", () => {
  box(-0.69, -0.69, 1.38, 1.38, ink, white, 0.4);
  box(-0.55, -0.55, 1.1, 1.1, ink, oak, 0.25);
  box(-0.5, -0.5, 1, 1, ink, ink);
  line(-0.4, -0.4, 0.4, 0.4, white, 0.15);
  line(-0.4, 0.4, 0.4, -0.4, white, 0.15);
});
export const porchPiers = basis.piers;
layer("A-DECK", () => {
  box(0, -12, 56, 12, ink, undefined, 0.5);
  // Sloped porch slab on retained fill. Sawcuts stop at each perimeter.
  for (const x of [8, 16, 24, 32, 40, 48]) line(x, -12, x, 0, sage, 0.13);
  line(0, -6, 56, -6, sage, 0.13);
  box(24, -15, 8, 3, ink, sand, 0.3);
  for (const y of [-15, -14, -13, -12]) {
    line(24, y, 32, y, ink, 0.3);
    line(24, y + 0.14, 32, y + 0.14, bronze, 0.13);
  }
  for (const x of [23.55, 32.45]) {
    box(x - 0.35, -15.1, 0.7, 3.5, ink, oak);
    box(x - 0.43, -15.25, 0.86, 0.86, ink, white, 0.3);
    box(x - 0.27, -15.09, 0.54, 0.54, ink, ink);
  }
  for (const x of [0.8, 32.45]) box(x, -11.35, 22.75, 0.3, mid, white);
  for (const x of [0.8, 55.2]) box(x - 0.15, -11.2, 0.3, 11.2, mid, white);
  for (const x of porchPiers) put("Pier", x, -11.2);
  for (const x of [0.8, 55.2]) put("Pier", x, -0.85);
  line(28, -14.63, 28, -12.4, ink, 0.35);
  d.hatch(
    [
      [28, -12.25],
      [27.78, -12.95],
      [28.22, -12.95],
    ],
    { color: ink },
  );
  fill(27.46, -14.766, 1.08, 0.555, white);
  txt(28, -14.489, "UP", paper(3 / 32), ink);
});
d.layer("A-STAIR", { color: 7, lineweight: 0.3 });
layer("A-STAIR", () => {
  const left = 29.375,
    right = 34.375,
    x = 31.875;
  box(left, 36, 5, 7, ink, white, 0.4);
  for (let i = 0; i < 3; i++) {
    line(left, 40 + i, right, 40 + i, ink, 0.3);
    line(left, 40.095 + i, right, 40.095 + i, mid, 0.15);
  }
  for (let u of [left + 0.16, right - 0.16]) {
    box(u - 0.079, 36, 0.158, 7, mid, white, 0.2);
    for (let y of [36.24, 39.82, 42.83]) box(u - 0.14, y - 0.14, 0.28, 0.28, ink, white, 0.3);
  }
  line(x, 38.35, x, 42.51, ink, 0.3);
  d.hatch(
    [
      [x, 42.73],
      [x - 0.197, 42.09],
      [x + 0.197, 42.09],
    ],
    { color: ink },
  );
  txt(x, 37.971, "DN", paper(0.109), ink);
});

// Openings are intervals along a wall. The sign selects which side a door opens to.
type Cut = [number, number, "window" | "door" | "pocket" | "bypass" | "open", number?, boolean?];
export type Face = "EAST" | "WEST" | "NORTH" | "SOUTH";
export const exteriorCuts: { face: Face; a: number; b: number; kind: Cut[2]; reverse: boolean }[] =
  [];

export const doorCuts:{vertical:boolean,c:number,a:number,b:number,kind:Cut[2],reverse:boolean}[]=[];
export const openings: { kind: Cut[2]; width: number }[] = [];
// Draw only the exposed faces of each wall. Adjacent and intersecting runs share open joints.
type Run = [number, number, number, number];
export const wallRuns: Run[] = [];
const runs = wallRuns;
const pockets: (() => void)[] = [];
function outlineWalls() {
  for (const [x, y, X, Y] of runs) {
    fill(x, y, X - x, Y - y, [228, 228, 228]);
    if (Math.abs(X - x - 1) < 1e-7 && (x === 0 || X === 56)) {
      fill(x + 1 / 6, y, 2 / 3, Y - y, [185, 185, 185]);
      for (let a of [x + 1 / 6, X - 1 / 6]) line(a, y, a, Y, mid, 0.18);
    } else if (Math.abs(Y - y - 1) < 1e-7 && (y === 0 || Y === 36)) {
      fill(x, y + 1 / 6, X - x, 2 / 3, [185, 185, 185]);
      for (let a of [y + 1 / 6, Y - 1 / 6]) line(x, a, X, a, mid, 0.18);
    }
  }
  for (const run of runs) {
    const [x, y, X, Y] = run;
    function side(vertical: boolean, axis: number, low: number, high: number, direction: number) {
      const outside = axis + direction * 0.000001;
      let spans = [[low, high]];
      for (const other of runs) {
        if (other === run) continue;
        const [a, c, b, C] = vertical ? [other[1], other[0], other[3], other[2]] : other;
        if (outside < c || outside > C) continue;
        spans = spans.flatMap(([i, j]) =>
          j <= a || i >= b
            ? [[i, j]]
            : [
                [i, a],
                [b, j],
              ].filter(([p, q]) => q > p),
        );
      }
      for (const [a, b] of spans) {
        if (vertical) line(axis, a, axis, b, ink, 0.3);
        else line(a, axis, b, axis, ink, 0.3);
      }
    }
    side(false, y, x, X, -1);
    side(false, Y, x, X, 1);
    side(true, x, y, Y, -1);
    side(true, X, y, Y, 1);
  }
}

function wall(
  vertical: boolean,
  c: number,
  start: number,
  end: number,
  t: number,
  cuts: Cut[] = [],
) {
  const P = (a: number, b: number): Point => (vertical ? [c + b, a] : [a, c + b]);
  const stroke = (a: number, b: number, A: number, B: number, col: RGB = ink, w = 0.25) =>
    d.line(P(a, b), P(A, B), { color: col, lineweight: w });
  function panel(
    a: number,
    b: number,
    A: number,
    B: number,
    col: RGB,
    border: RGB = ink,
    lw = 0.25,
  ) {
    const p = [P(a, b), P(A, b), P(A, B), P(a, B)];
    d.hatch(p, { color: col });
    d.polyline(p, true, { color: border, lineweight: lw });
  }
  const h = t / 2;
  function segment(a: number, b: number) {
    runs.push(vertical ? [c - h, a, c + h, b] : [a, c - h, b, c + h]);
  }
  let next = start;
  for (const [a, b, kind, sign = 1, reverse = false] of cuts) {
    if (a < next || b > end || a >= b) throw Error("Opening outside wall " + c);
    if (next < a) segment(next, a);
    next = b;
    if (kind === "open") { doorCuts.push({vertical,c,a,b,kind,reverse}); continue; }
    const face: Face | null =
      t !== 1 ? null : vertical ? (c === 0.5 ? "SOUTH" : "NORTH") : c === 0.5 ? "EAST" : "WEST";
    if (face) exteriorCuts.push({ face, a, b, kind, reverse });
    else doorCuts.push({vertical,c,a,b,kind,reverse});
    openings.push({ kind, width: Math.round((b - a) * 48) });
    if (kind === "window") {
      layer("A-GLAZ", () => {
        panel(a, -h, b, h, white);
        panel(a, -0.11, b, 0.11, glass, pine, 0.18);
        stroke(a, 0, b, 0, mid, 0.13);
        const count = Math.ceil((b - a) / 3.4);
        for (let i = 0; i <= count; i++) {
          const x = a + ((b - a) * i) / count;
          panel(x - 0.058, -h, x + 0.058, h, ink);
        }
        stroke(a - 0.12, h + 0.07, b + 0.12, h + 0.07, mid, 0.18);
      });
      continue;
    }
    layer("A-DOOR", () => {
      panel(a, -h, a + 0.08, h, oak);
      panel(b - 0.08, -h, b, h, oak);
      if (kind === "bypass") {
        panel(a + 0.08, -0.13, (a + b) / 2 + 0.13, -0.01, oak);
        panel((a + b) / 2 - 0.13, 0.01, b - 0.08, 0.13, oak);
        return;
      }
      const p = reverse ? b - 0.08 : a + 0.08,
        s = reverse ? -1 : 1,
        span = b - a - 0.16;
      if (kind === "pocket") {
        pockets.push(() => panel(p, -0.065, p - s * (span - 0.18), 0.065, white, mid, 0.15));
        panel(p, -0.07, p + s * 0.23, 0.07, oak);
        const tip = p + s * 0.46;
        stroke(p + s * (span - 0.2), 0, tip, 0, mid, 0.13);
        stroke(tip, 0, tip + 0.24 * s, 0.112, mid, 0.13);
        stroke(tip, 0, tip + 0.24 * s, -0.112, mid, 0.13);
        return;
      }
      const k = h * sign;
      panel(p, k, p + s * 0.13, k + sign * span, oak);
      const hinge = P(p, k),
        u = P(p + s * span, k),
        v = P(p, k + sign * span);
      const angle = ([x, y]: Point) =>
        ((Math.atan2(y - hinge[1], x - hinge[0]) * 180) / Math.PI + 360) % 360;
      const [f, g] = [angle(u), angle(v)];
      d.arc(hinge, span, ...((g - f + 360) % 360 === 90 ? ([f, g] as const) : ([g, f] as const)), {
        color: mid,
        lineweight: 0.18,
      });
    });
  }
  if (next < end) segment(next, end);
}
const H = (y: number, x: number, X: number, cuts: Cut[] = [], t = 0.375) =>
  wall(false, y, x, X, t, cuts);
const V = (x: number, y: number, Y: number, cuts: Cut[] = [], t = 0.375) =>
  wall(true, x, y, Y, t, cuts);
layer("A-WALL", () => {
  const cuts = (face: Face): Cut[] =>
    basis.openings[face].map(([a, b, name]) => [
      Number(a),
      Number(b),
      String(name).endsWith("DOOR") ? "door" : "window",
      face === "WEST" ? -1 : 1,
    ]);
  const t = basis.wall.thickness / 12;
  H(t / 2, 0, 56, cuts("EAST"), t);
  H(36 - t / 2, 0, 56, cuts("WEST"), t);
  V(t / 2, t, 36 - t, cuts("SOUTH"), t);
  V(56 - t / 2, t, 36 - t, cuts("NORTH"), t);
  V(14, 1, 35, [[16, 20, "open"]]);
  H(14, 1, 14, [[10.5, 13.5, "door", -1, true]]);
  H(22, 1, 14, [[10.5, 13.5, "door", 1, true]]);
  V(9, 11.4375, 24.5625, [[16.125, 16.125 + inch(32), "pocket", 1, true]]);
  for (const y of [11.625, 24.375]) H(y, 1, 9, [[1.875, 7.875, "bypass"]]);
  V(42, 1, 35, [
    [7.25, 10.25, "door", 1, true],
    [18, 21, "pocket", 1, true],
  ]);
  H(11, 42, 55);
  V(48, 11, 22.1875, [[17.25, 17.25 + inch(34), "pocket"]]);
  H(17, 42, 48, [[45, 45 + inch(32), "pocket"]]);
  H(22, 48, 55);
  V(34, 21.8125, 35, [
    [22.375, 22.375 + inch(32), "pocket", 1, true],
    [28.375, 31.375, "pocket", 1, true],
  ]);
  H(22, 34, 42);
  H(28, 34, 42);
  outlineWalls();
  layer("A-DOOR", () => pockets.forEach((draw) => draw()));
});
