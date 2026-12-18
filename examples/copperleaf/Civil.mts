import services from "./services/basis.json" with {type:"json"};
// Copperleaf | Charlotte County. Model feet, ARCH D paper inches.
// Keep the architectural model in its own coordinates. s = across the lot toward
// grid north, t = inland from the Arno St lot line toward grid west.
import {
  d,
  layer,
  line as drawLine,
  box as drawBox,
  txt,
  put,
  fill,
  block,
  disk as drawDisk,
  white,
} from "./ref/Copperleaf/draft.mts";
import architecture from "./ref/Copperleaf/Copperleaf.mts";
import { border, plot, symbol } from "./ref/Copperleaf/sheet.mts";
import { register } from "./ref/Copperleaf/key-plan.mts";
import { coverRows, linkSheet } from "./links.mjs";
import { facade } from "./ref/Copperleaf/facade.mts";
import map from "./data/map-features.json" with { type: "json" };
import { measureText } from "tsdraft";
import data from "./data/base.json" with { type: "json" };
import assert from "node:assert/strict";
import structural from "./structure/basis.json" with { type: "json" };
import surface from "./data/design.json" with { type: "json" };
import setback from "./data/footprint.json" with { type: "json" };
import approach from "./data/approach.json" with { type: "json" };
import obstructions from "./data/obstructions.json" with { type: "json" };
// Select the closest available CAD pen for each nominal stroke (mm).
const pens = [
  0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1,
  1.06, 1.2, 1.4, 1.58, 2, 2.11,
];
const pen = (w) =>
  w === undefined ? undefined : pens.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
const line = (x, y, u, v, c, w) => drawLine(x, y, u, v, c, pen(w));
const box = (x, y, u, v, c, f, w) => drawBox(x, y, u, v, c, f, pen(w));
const disk = (x, y, r, f, c, w) => drawDisk(x, y, r, f, c, pen(w));
const dark = [0, 0, 0],
  slate = [48, 48, 48],
  gray = [117, 117, 117],
  faint = [182, 182, 182],
  cloud = [233, 233, 233],
  mint = [247, 247, 247],
  teal = [22, 67, 160],
  water = [15, 100, 167],
  brick = [144, 37, 109];
const T = (x, y, s, h = 0.125, c = dark, a = "left", f = "Sans", rot = 0) =>
  txt(x, y, s, h, c, f, a, rot);
const center = (x, y, s, h = 0.125, c = dark, f = "Sans") => T(x, y, s, h, c, "center", f);
const L = (x, y, u, v, c = faint, w = 0.18) => line(x, y, u, v, c, w);
const rule = (x, y, w, c = slate, lw = 0.25) => L(x, y, x + w, y, c, lw);
const measure = (value, height, font = "Arial") => measureText({ value, height, font }).length;
const poly = (pts, color = dark, lineweight = 0.25, closed = false) =>
  d.polyline(pts, closed, { color, lineweight: pen(lineweight) });
const P = (x, y) => [x - 9.5, y - 47];
const path = (pts, c = dark, w = 0.25, close = false) =>
  poly(
    pts.map(([x, y]) => P(x, y)),
    c,
    w,
    close,
  );
const ln = (x, y, u, v, c = dark, w = 0.25) =>
  path(
    [
      [x, y],
      [u, v],
    ],
    c,
    w,
  );
const rect = (x, y, w, h, c = dark, bg, lw = 0.25) => box(...P(x, y), w, h, c, bg, lw);
function dash(x, y, u, v, c = slate, w = 0.2, step = 2.5) {
  let n = Math.ceil(Math.hypot(u - x, v - y) / step);
  for (let i = 0; i < n; i++)
    ln(
      x + ((u - x) * i) / n,
      y + ((v - y) * i) / n,
      x + ((u - x) * (i + 0.63)) / n,
      y + ((v - y) * (i + 0.63)) / n,
      c,
      w,
    );
}
const mk = (x, y, s, h = 1.16, c = dark, r = 0, mask = true) => {
  if (mask) {
    const a = measure(s, h) + Math.min(0.92, 0.82 * h),
      b = h * 1.6;
    fill(...P(x - (r ? b : a) / 2, y - (r ? a : b) / 2), r ? b : a, r ? a : b, white);
  }
  T(...P(x, y), s, h, c, "center", "Sans", r);
};
function arr(x, y, u, v, c = teal, w = 0.3, k = 1.42) {
  const a = Math.atan2(v - y, u - x),
    b = Math.cos(a) * k,
    e = Math.sin(a) * k;
  ln(x, y, u - b / 2, v - e / 2, c, w);
  d.hatch([P(u, v), P(u - b + e * 0.34, v - e - b * 0.34), P(u - b - e * 0.34, v - e + b * 0.34)], {
    color: c,
  });
}
function dim(a, b, offset, txt, vert = false, end = null, c = slate) {
  const f = (u, v) => (vert ? [v, u] : [u, v]);
  ln(...f(a, offset), ...f(b, offset), c, 0.18);
  for (let i of [a, b]) {
    ln(...f(i - 0.56, offset - 0.56), ...f(i + 0.56, offset + 0.56), c, 0.35);
    if (end !== null) ln(...f(i, offset + Math.sign(offset - end)), ...f(i, end), gray, 0.13);
  }
  mk(...f((a + b) / 2, offset), txt, 1.16, c, vert ? 90 : 0);
}
const eg = (x, y) => data.grid[y + 40][x];
function scale(x, y, n = 10) {
  for (let i = 0; i < 4; i++) {
    box(x + i * 0.5, y, 0.5, 0.105, dark, i % 2 ? white : dark, 0.18);
  }
  for (let t of [0, 1, 2, 4]) center(x + t * 0.5, y - 0.21, String((t * n) / 2), 0.105);
  T(x + 2.27, y + 0.035, "FT", 0.107);
}

// Building offsets use the four original county edges. The design grid
// remains rectangular and keeps S = 0 at the southeast corner.
const prop = [setback.corners[1], setback.corners[0], setback.corners[3], setback.corners[2]];
const yards = [setback.limits[1], setback.limits[0], setback.limits[3], setback.limits[2]];
function atDepth(ab, n, t) {
  const [x, z] = ab[n],
    [v, w] = ab[3 - n];
  return x + ((v - x) * (t - z)) / (w - z);
}
const northTie = (t) => interpolate(setback.northTies, t, 1);
function breaks(points, c, w, p) {
  for (let j = 1; j < points.length; j++) dash(...points[j - 1], ...points[j], c, w, p);
}
// The northing and depth of each control are independent of paper scale.
const nw = [62.12, 76.0, 75.96, 93.32];
const enlargedAt = [13.6, 18.095];
const nwFoot = surface.earth.panels.find(([code]) => code === "F1W");
const footPoint = [nwFoot[3] + structural.origin[0], nwFoot[4] + structural.origin[1]];
const eavePoint = setback.roofEdge.reduce((m, p) => (p[0] + p[1] > m[0] + m[1] ? p : m));
const wallPoint = [
  structural.origin[0] + structural.span[0],
  structural.origin[1] + structural.span[1],
];
function normal(point) {
  const [p, q] = [prop[1], prop[2]],
    dx = q[0] - p[0],
    dy = q[1] - p[1],
    length = Math.hypot(dx, dy);
  const nx = dy / length,
    ny = -dx / length;
  return [(p[0] - point[0]) * nx + (p[1] - point[1]) * ny, nx, ny];
}

const porch = [
  [9.5, 35],
  [33.5, 35],
  [33.5, 32],
  [41.5, 32],
  [41.5, 35],
  [65.5, 35],
  [65.5, 83],
  [9.5, 83],
];
const walk = [
  [30, 21],
  [41.5, 21],
  [41.5, 32],
  [33.5, 32],
  [33.5, 25],
  [30, 25],
];
const apron = [
  [10, 0],
  [10, -10],
  [7, -15],
  [33, -15],
  [30, -10],
  [30, 0],
];
const rear = [
  [38.875, 83],
  [43.875, 83],
  [43.875, 93],
  [38.875, 93],
];
function slab(p, bg, pen = slate) {
  d.hatch(
    p.map(([x, y]) => P(x, y)),
    { color: bg },
  );
  path(p, pen, 0.35, true);
}
function area(p) {
  return (
    Math.abs(
      p.reduce((s, [x, y], i) => {
        let [u, v] = p[(i + 1) % p.length];
        return s + x * v - y * u;
      }, 0),
    ) / 2
  );
}
assert.ok(Math.abs(area(prop) - 10125) < 0.05);
assert.equal(area(porch), 2712);
const drainArea = surface.collectors.reduce((v, p) => v + area(p), 0);
// Wall tops: stall edge wall and return (8 in.) and the north lip to the flume (6 in.).
const wallTops =
  (8 / 12) * (25 + 8 / 12) + (10 - 8 / 12 - 7.625) * (8 / 12) + 0.5 * (20 - surface.walls.north[0][0]);
const imperv = area(porch) + area(walk) + area(rear) + 500 + drainArea + wallTops;
assert.equal(drainArea, surface.q.channel.sf);
assert.ok(Math.abs(imperv - 3559.5) < 1e-9);
assert.equal(area(apron), 315);
const floor = 18.5;
assert.ok(porch.every(([x, y]) => x >= 7.5 && x <= 67.5 && y >= 25 && y <= 115));
const frame = (x, y, w, h) => box(x, y, w, h, dark, undefined, 0.7);
const book = (x, y, s, h = 0.18) => center(x, y, s, h, dark, "Book");
function panel(x, t, w, b, label, h = 0.279, band = 0.61) {
  const titleHeight = Math.min(h, (w - 0.29) / measure(label, 1, "Times New Roman"));
  frame(x, b, w, t - b);
  rule(x, t - band, w, dark, 0.5);
  book(x + w / 2, t - band / 2, label, titleHeight);
  const span = measure(label, titleHeight, "Times New Roman");
  rule(x + (w - span) / 2, t - band / 2 - 0.713 * titleHeight, span, dark, 0.18);
}
function notes(x, y, w, items, h = 0.124, gap = 0.118, numbered = true, font = "Sans") {
  const indent = numbered ? 0.3 : 0;
  for (let [i, s] of items.entries()) {
    if (numbered) T(x, y, String(i + 1) + ".", h, dark, "left", font);
    let words = s.toUpperCase().split(" "),
      row = "";
    for (let a of words) {
      if (measure(row + " " + a, h, font === "Book" ? "Times New Roman" : "Arial") > w - indent) {
        T(x + indent, y, row, h, dark, "left", font);
        y -= h * 1.65;
        row = "";
      }
      row += (row ? " " : "") + a;
    }
    T(x + indent, y, row, h, dark, "left", font);
    y -= h * 1.65 + gap;
  }
  return y + gap + h * 0.95;
}
function noteBox(x, t, w, name, items, h = 0.123, gap = 0.13, num = true) {
  const b = notes(x + 0.17, t - 0.865, w - 0.34, items, h, gap, num) - 0.19;
  panel(x, t, w, b, name);
  return b;
}
function pointer(x, y, u, v, c = dark, size = 0.113) {
  const a = Math.atan2(v - y, u - x),
    b = Math.cos(a) * size,
    e = Math.sin(a) * size;
  L(x, y, u - b / 2, v - e / 2, c, 0.2);
  d.hatch(
    [
      [u, v],
      [u - b + 0.25 * e, v - e - 0.25 * b],
      [u - b - 0.25 * e, v - e + 0.25 * b],
    ],
    { color: c },
  );
}
function label(x, y, s, h = 0.109, c = dark, bg = white) {
  let w = measure(s, h) + 0.155;
  box(x - w / 2, y - h * 0.96, w, h * 1.92, c, bg, 0.2);
  center(x, y, s, h, c);
  return w;
}
function flag(x, y, u, v, s, h = 0.11, c = dark) {
  let w = measure(s, h) + 0.155,
    sign = Math.sign(u - x);
  const e = x + sign * (w / 2 + 0.18);
  pointer(e, y, u, v, c);
  rule(e, y, -sign * 0.19, c, 0.18);
  label(x, y, s, h, c);
}
// The maps are drawn from local map data: roads, canals and the effective flood
// zones, north up, in feet from the lot's southwest corner. Parcels come from
// the site model.
const toMap = ([s, t]) => [
  s * data.basis[0][0] + t * data.basis[1][0] + data.origin[0],
  s * data.basis[0][1] + t * data.basis[1][1] + data.origin[1],
];
const lotCorners = prop.map(toMap);
const mapCenter = [0, 1].map((i) => lotCorners.reduce((a, q) => a + q[i], 0) / 4);
const ground = [227, 240, 223],
  roadEdge = [175, 184, 172],
  pin = [175, 25, 16];
function clipLine(pts, [x0, y0, x1, y1]) {
  const runs = [];
  let run = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i],
      dx = bx - ax,
      dy = by - ay;
    let lo = 0,
      hi = 1;
    for (const [q, r] of [
      [-dx, ax - x0],
      [dx, x1 - ax],
      [-dy, ay - y0],
      [dy, y1 - ay],
    ]) {
      if (q === 0) {
        if (r < 0) lo = 2;
      } else if (q < 0) lo = Math.max(lo, r / q);
      else hi = Math.min(hi, r / q);
    }
    if (lo > hi) {
      if (run.length > 1) runs.push(run);
      run = [];
      continue;
    }
    const a = [ax + lo * dx, ay + lo * dy],
      b = [ax + hi * dx, ay + hi * dy];
    if (!run.length) run.push(a);
    run.push(b);
    if (hi < 1) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}
function clipRing(pts, [x0, y0, x1, y1]) {
  let ring = pts;
  for (const [axis, limit, keep] of [
    [0, x0, (v, l) => v >= l],
    [0, x1, (v, l) => v <= l],
    [1, y0, (v, l) => v >= l],
    [1, y1, (v, l) => v <= l],
  ]) {
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        ina = keep(a[axis], limit),
        inb = keep(b[axis], limit);
      if (ina) out.push(a);
      if (ina !== inb) {
        const f = (limit - a[axis]) / (b[axis] - a[axis]);
        out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
      }
    }
    ring = out;
    if (ring.length < 3) return [];
  }
  return ring;
}
// A map window centred on the lot: half width and height in feet.
function mapWindow(x, y, w, h, halfW) {
  const k = w / (2 * halfW),
    halfH = h / 2 / k,
    cx = x + w / 2,
    cy = y + h / 2;
  return {
    k,
    cx,
    cy,
    p: ([u, v]) => [cx + (u - mapCenter[0]) * k, cy + (v - mapCenter[1]) * k],
    rect: [mapCenter[0] - halfW, mapCenter[1] - halfH, mapCenter[0] + halfW, mapCenter[1] + halfH],
  };
}
function roads(m, width, bigWidth = width) {
  for (const edge of [true, false])
    for (const [name, pts] of map.roads) {
      const big = /Sorrel|Tamber|Calder|Wexford/.test(name);
      for (const run of clipLine(pts, m.rect))
        d.polyline(run.map(m.p), false, {
          color: edge ? roadEdge : big ? [253, 228, 165] : white,
          width: (big ? bigWidth : width) + (edge ? 0.021 : 0),
        });
    }
}
function canals(m) {
  for (const [, pts] of map.canals) {
    const ring = clipRing(pts, m.rect);
    if (ring.length) d.hatch(ring.map(m.p), { color: [160, 207, 226] });
  }
}
function streets(cx, cy, w) {
  const m = mapWindow(cx - w / 2, cy - w / 2, w, w, 2700);
  fill(cx - w / 2, cy - w / 2, w, w, ground);
  canals(m);
  roads(m, 0.042, 0.079);
  for (let [x, y, s, r] of [
    [-1550, 2260, "TAMBER BLVD", 0],
    [-1510, -1600, "SORREL BLVD", 0],
    [1240, 1330, "CALDER DR", 84],
    [-264, 1318, "WEXFORD BLVD", 90],
    [-1050, 1075, "BRISCO AVE", 0],
    [-1020, 1678, "ELVER AVE", 0],
    [-1098, -690, "MABRY AVE", 0],
    [80, -924, "ARNO ST", 90],
  ]) {
    // Label positions are feet from the lot centre.
    T(...m.p([mapCenter[0] + x, mapCenter[1] + y]), s, 0.104, slate, "center", "Sans", r);
  }
  disk(cx, cy, 0.105, white, pin, 0.53);
  disk(cx, cy, 0.046, pin, pin);
  flag(cx + 1.5, cy + 0.44, cx + 0.1, cy + 0.06, "SITE", 0.118, pin);
  box(cx - w / 2, cy - w / 2, w, w, gray);
  pointer(cx - w / 2 + 0.27, cy - w / 2 + 0.24, cx - w / 2 + 0.27, cy - w / 2 + 0.68, dark, 0.22);
  center(cx - w / 2 + 0.27, cy - w / 2 + 0.83, "N", 0.115);
}
// Flood map colors, shared with the map key on C-2.
const floodKey = { site: pin, ae: [22, 120, 170], shaded: [214, 128, 36], aeFill: [200, 229, 240] };
function northArrow(x, y) {
  pointer(x + 0.27, y + 0.21, x + 0.27, y + 0.65, dark, 0.22);
  center(x + 0.27, y + 0.81, "N", 0.115);
}
function vicinity(x, y, w) {
  const m = mapWindow(x, y, w, w, 170);
  fill(x, y, w, w, ground);
  for (const parcel of data.context) {
    const ring = clipRing(parcel.map(toMap), m.rect);
    if (ring.length) {
      d.hatch(ring.map(m.p), { color: [246, 249, 244] });
      poly(ring.map(m.p), [150, 160, 148], 0.18, true);
    }
  }
  roads(m, 20 * m.k);
  d.hatch(lotCorners.map(m.p), { color: [255, 241, 196] });
  poly(lotCorners.map(m.p), dark, 0.8, true);
  pointer(m.cx - 0.98, m.cy + 1.63, m.cx - 0.52, m.cy + 0.64, dark, 0.19);
  label(m.cx - 0.99, m.cy + 1.72, "SAMPLE LOT", 0.116);
  const [, street] = map.roads.find(([name]) => name === "Arno St");
  const along = (street[0][0] + street[1][0]) / 2;
  T(m.p([along, 0])[0], m.cy - 0.45, "A R N O   S T", 0.155, slate, "center", "Sans", 90);
  box(x, y, w, w, dark);
  northArrow(x, y);
}
function floodMap(x, y, w) {
  const h = (w * 11) / 16,
    m = mapWindow(x, y, w, h, 1600);
  fill(x, y, w, h, ground);
  for (const [z, pts, holes] of map.flood)
    if (z === "AE")
      d.hatch(clipRing(pts, m.rect).map(m.p), { color: floodKey.aeFill });
  canals(m);
  roads(m, 0.03, 0.05);
  for (const [z, pts, holes] of map.flood)
    for (const ring of [pts, ...holes])
      poly(
        clipRing(ring, m.rect).map(m.p),
        z === "AE" ? floodKey.ae : floodKey.shaded,
        z === "AE" ? 0.53 : 0.35,
        true,
      );
  d.hatch(lotCorners.map(m.p), { color: floodKey.site });
  poly(lotCorners.map(m.p), floodKey.site, 0.5, true);
  pointer(m.cx + 0.8, m.cy + 0.73, m.cx + 0.13, m.cy + 0.1, floodKey.site, 0.14);
  label(m.cx + 1.07, m.cy + 0.78, "SITE", 0.124, floodKey.site);
  label(m.cx - 0.82, m.cy - 0.56, "ZONE X", 0.102);
  box(x, y, w, h, dark);
  northArrow(x, y);
}
function cover() {
  // The elevation and drawing index share a bay. The two north-up maps share a baseline.
  const x = 1.43,
    c = 15.18,
    m = x + c / 2,
    w = 7.18,
    l = x + c + 0.25,
    r = l + w + 0.25,
    end = r + w;
  const left = (a, b, s, h = 0.128) => T(a, b, s, h, dark, "left", "Book");
  const midL = l + w / 2,
    midR = r + w / 2;
  const cap = 23.037,
    foot = 19.888;
  rule(x, cap, end - x, dark, 0.7);
  rule(x, cap - 0.081, end - x, dark, 0.18);
  rule(x, foot, end - x, dark, 0.7);
  rule(x, foot + 0.081, end - x, dark, 0.18);
  book(m, 22.227, "COPPERLEAF BUNGALOW", 0.699);
  book(m, 21.356, "SINGLE-FAMILY RESIDENCE", 0.366);
  book(m, 20.592, "SAMPLE LOT, PORT CHARLOTTE, FLORIDA", 0.242);
  rule(x + 3.15, 20.955, c - 6.3, slate, 0.18);
  const schedule = [
    ["PROPERTY", "SAMPLE LOT, PORT CHARLOTTE, FL"],
    ["JURISDICTION", "CHARLOTTE COUNTY, FLORIDA"],
    ["OCCUPANCY", "ONE-STORY DWELLING  /  GROUP R-3"],
    ["SCOPE", "SITE, GRADING, BUILDING, STRUCTURE AND MEP"],
    ["ISSUE", "13   /   FOR REVIEW ONLY"],
  ];
  const col = l + 2.862,
    yt = cap - 0.191,
    yb = foot + 0.191,
    pitch = (yt - yb) / schedule.length;
  L(l, yt, l, yb, dark, 0.5);
  L(col, yt, col, yb, dark, 0.2);
  for (const [i, [key, value]] of schedule.entries()) {
    const y = yt - i * pitch;
    if (i) rule(l, y, end - l, dark, 0.18);
    left(l + 0.205, y - pitch / 2, key, 0.167);
    left(col + 0.25, y - pitch / 2, value, 0.171);
  }
  T(end - 0.17, yb + pitch / 2, "DECEMBER 15, 2026", 0.158, dark, "right", "Book");
  for (const [a, width, heading] of [
    [x, c, "EAST ELEVATION"],
    [l, w, "LOCATION MAP"],
    [r, w, "VICINITY MAP"],
  ])
    panel(a, 19.511, width, 12.258, heading, 0.294, 0.641);
  const mapSize = 5.987;
  streets(midL, 15.718, mapSize);
  vicinity(midR - mapSize / 2, 12.7245, mapSize);
  center(midL, 12.488, "CHARLOTTE COUNTY GIS     /     NORTH UP     /     N.T.S.", 0.105);
  center(midR, 12.488, "CHARLOTTE COUNTY GIS PARCELS     /     NORTH UP     /     N.T.S.", 0.105);
  const factor = 0.1815,
    base = 13.952,
    a = m - 28 * factor,
    u = a + 56 * factor;
  facade(a, base, factor);
  // Locate the exterior walls and datum, without assigning unverified roof heights.
  const dimY = 18.484;
  for (let xx of [a, u]) {
    L(xx, base + 10.65 * factor, xx, dimY + 0.09, gray, 0.15);
    L(xx - 0.065, dimY - 0.065, xx + 0.065, dimY + 0.065, dark, 0.25);
  }
  rule(a, dimY, u - a, slate, 0.2);
  fill(m - 1.531, dimY - 0.117, 3.062, 0.234, white);
  center(m, dimY, "56'-0\"   OUTSIDE OF WALLS", 0.117);
  const grade = base - 2 * factor;
  rule(x + 0.73, grade, c - 1.46, dark, 0.4);
  const at = u + 0.54;
  rule(u, base, 2.145, slate, 0.18);
  d.hatch(
    [
      [at, base],
      [at - 0.105, base + 0.157],
      [at + 0.105, base + 0.157],
    ],
    { color: dark },
  );
  T(at + 0.18, base + 0.177, "FFE 18.50", 0.114);
  T(at + 0.18, base - 0.165, "NAVD 88", 0.099);
  book(m, 13.149, "PROPOSED RESIDENCE", 0.216);
  center(
    m,
    12.794,
    "FLOOR PLAN B-1     /     EAST ELEVATION 1 ON B-5     /     GRADING C-3",
    0.114,
  );
  center(m, 12.5, "NOT TO SCALE", 0.101);
  // The cover index and the PDF links use the same row extents.
  const top = 12.035,
    iw = 8.139,
    sx = x + iw + 0.205,
    sw = x + c - sx;
  const entries = [
    "COVER AND GENERAL NOTES",
    "EXISTING CONDITIONS & EROSION CONTROL",
    "PROPOSED SITE PLAN",
    "DRAINAGE AND GRADING PLAN",
    "SECTIONS AND DETAILS",
    "FOUNDATION GRADING AND FILL CONTROL",
    "REAR DRAINAGE AND HYDRAULIC CHECKS",
    "DRIVEWAY AND ROADSIDE DRAINAGE",
    "FIRST FLOOR PLAN",
    "KITCHEN, PANTRY AND UTILITY",
    "BATHROOMS AND WALK-IN CLOSET",
    "PARTITION LAYOUT AND OPENINGS",
    "EAST AND WEST ELEVATIONS",
    "NORTH AND SOUTH ELEVATIONS",
    "ROOF PLAN AND STRUCTURAL CRITERIA",
    "FOUNDATION AND SLAB PLAN",
    "MASONRY PLAN AND LINTEL SCHEDULE",
    "ROOF FRAMING PLAN AND REACTIONS",
    "WALL, TRUSS AND OPENING SECTIONS",
    "REINFORCEMENT AND CONNECTION DETAILS",
    "PAIRED TRUSSES AND BEARING DETAILS",
    "END WALLS, TIES AND FOUNDATION DETAILS",
    "CEILING DIAPHRAGM AND COLLECTORS",
    "FOOTING SECTIONS AND REINFORCEMENT",
    "HANGERS, ACCESS AND SERVICE OPENINGS",
    "MECHANICAL PLAN AND SCHEDULES",
    "POWER, LIGHTING AND ALARMS",
    "WATER, SANITARY AND VENTS",
    "PLUMBING ISOMETRICS",
  ];
  assert.equal(entries.length,register.length);
  const band = 0.596, baseY = top - band, y = 1.35;
  const headerHeight=0.339, row=(baseY - y - headerHeight)/register.length;
  assert(row>=.216, "Reflow the drawing index before adding further sheets");
  const groups={G:"GENERAL",C:"CIVIL",B:"BUILDING",S:"STRUCTURAL",M:"MECHANICAL",E:"ELECTRICAL",P:"PLUMBING"};
  panel(x, top, iw, y, "INDEX OF DRAWINGS", 0.275, band);
  const indexColumns=[0.793,1.585,iw-2.378];
  d.table({
    id:"issued-register",style:"DRAWING REGISTER",
    at:[x,baseY], columns:indexColumns,headerHeight,
    header:["SHEET","DISCIPLINE","ISSUE 13     /     15 DEC 2026"],
    rowHeights:register.map(()=>row),
    rows:register.map(([id],i)=>{
      const yy=baseY-headerHeight-i*row;
      const first= i===0 || id[0]!==register[i-1][0][0];
      coverRows.push([x,yy-row,x+iw,yy]);
      return [{text:id,align:"center"},{text:first?groups[id[0]]:"",align:"left"},{text:entries[i],align:"left"}];
    })
  });
  for (const [i, [id]] of register.entries()) {
    if (i === 0 || id[0] !== register[i-1][0][0]) rule(x, baseY-headerHeight-i*row, iw, dark, 0.4);
  }
  panel(sx, top, sw, 7.61, "DRAWING SYMBOLS", 0.266, band);
  // Use the actual plan reference convention at a reduced size.
  const k = sx + 1.08,
    by = 10.625;
  for (let radius of [0.325, 0.356]) d.circle([k, by], radius, { color: dark, lineweight: 0.25 });
  rule(k - 0.355, by, 3.73, dark, 0.25);
  book(k, by + 0.141, "1", 0.155);
  book(k, by - 0.141, "C-2", 0.145);
  left(k + 0.515, by + 0.164, "DRAWING TITLE", 0.172);
  left(k + 0.515, by - 0.156, "SCALE AS NOTED", 0.104);
  T(sx + 4.57, by + 0.4, "VIEW NUMBER", 0.094);
  T(sx + 4.57, by - 0.4, "SHEET NUMBER", 0.094);
  for (const sign of [-1, 1]) {
    const yy = by + sign * 0.4;
    rule(k + 0.553, yy, 2.826, slate, 0.15);
    pointer(k + 0.553, yy, k + 0.173, by + sign * 0.153, slate, 0.08);
  }
  cutSymbol(k, 9.404, "A", 0.302);
  rule(k + 0.302, 9.404, 0.38, dark, 0.25);
  left(k + 0.791, 9.404, "SECTION CUT", 0.115);
  flag(sx + 4.802, 9.653, sx + 4.09, 9.203, "16.50", 0.117, teal);
  left(sx + 4.57, 9.08, "SPOT GRADE", 0.114);
  // Keep the two grade symbols consistent with C-1 and C-3.
  for (const sign of [-1, 1])
    L(k - 0.052, 8.268 + sign * 0.052, k + 0.052, 8.268 - sign * 0.052, slate, 0.18);
  center(k + 0.35, 8.268, "15.4", 0.118, slate);
  left(k + 0.791, 8.268, "EXISTING GRADE", 0.115);
  pointer(sx + 4.015, 8.454, sx + 5.462, 8.454, teal, 0.144);
  left(sx + 4.109, 8.048, "DIRECTION OF FALL", 0.114);
  panel(sx, 7.388, sw, 5.438, "ZONING NOTE", 0.266, 0.596);
  notes(
    sx + 0.144,
    6.506,
    sw - 0.288,
    [
      "Width at mid-depth is 75 ft on GIS. RSF-3.5 requires 80 ft. Designed as a lawful nonconforming lot of record under 3-9-9(c) and 3-9-33, with 7.50 ft side yards per 3-9-5.3(2). See the design basis on C-2.",
    ],
    0.139,
    0,
    false,
    "Book",
  );
  panel(sx, 5.209, sw, y, "SURVEY AND ELEVATION DATUM", 0.221, 0.57);
  const datumFoot=notes(
    sx + 0.154,
    4.405,
    sw - 0.308,
    [
      "GIS dimensions are approximate. Obtain the recorded plat, title exceptions and a signed, sealed boundary and topographic survey less than one year old. Locate utilities, easements, encroachments, trees and adjacent grades.",
      "Existing ground is interpolated from USGS 3DEP LiDAR, December 2018. Elevations are in US survey feet, NAVD 88, GEOID12B. Establish a site benchmark before construction. Do not stake from these drawings.",
      "Arno Street is east of the site. North is to the right on lot plans and up on the maps. The site model uses local coordinates in US survey feet from the southwest lot corner. Reconcile cadastral coordinates to survey control.",
    ],
    0.12,
    0.132,
    true,
    "Book",
  );
  assert(datumFoot>y+.102,"Datum notes exceed the cover panel");
  panel(l, top, w, 9.895, "APPLICABLE CODES", 0.273, 0.59);
  notes(
    l + 0.152,
    11.238,
    w - 0.304,
    [
      "Florida Building Code, 8th edition (2023). Residential, Building Ch. 1 and Energy Conservation. FFPC 8th edition. NFPA 70, 2020. County Code 3-9-5.3, 3-9-9, 3-9-33, 3-9-79, 3-5-113 and 3-5-477 to 479. Ordinance 2021-009. County ROW Standards, Ex. A.",
    ],
    0.126,
    0.12,
    false,
    "Book",
  );
  panel(l, 9.669, w, 1.35, "ABBREVIATIONS", 0.271, 0.592);
  const columns = [
    [
      "AC|ACRE",
      "BFE|BASE FLOOD ELEVATION",
      "BLK|BLOCK",
      "CCU|COUNTY UTILITIES",
      "CF|CUBIC FEET",
      "CL|CENTERLINE",
      "CONC|CONCRETE",
      "CY|CUBIC YARDS",
      "DIA|DIAMETER",
      "EG|EXISTING GROUND",
      "EL|ELEVATION",
      "EOP|EDGE OF PAVEMENT",
      "EX|EXISTING",
      "FAC|FLORIDA ADMIN. CODE",
      "FBC|FLORIDA BUILDING CODE",
      "FEMA|FEDERAL EMERGENCY",
      "|MANAGEMENT AGENCY",
      "FFE|FINISHED FLOOR ELEV.",
      "FG|FINISHED GRADE",
      "FIRM|FLOOD INSURANCE",
      "|RATE MAP",
      "FL|FLOW LINE",
      "FT|FEET",
      "GIS|GEOGRAPHIC INFORMATION",
      "|SYSTEM",
      "GPD|GALLONS PER DAY",
      "H|HORIZONTAL",
    ],
    [
      "IN|INCHES",
      "INV|INVERT",
      "LF|LINEAR FEET",
      "MAX|MAXIMUM",
      "MIN|MINIMUM",
      "NAVD|NORTH AMERICAN",
      "|VERTICAL DATUM",
      "NFHL|NATIONAL FLOOD",
      "|HAZARD LAYER",
      "NO.|NUMBER",
      "NTS|NOT TO SCALE",
      "OSTDS|ON-SITE SEWAGE",
      "|TREATMENT AND",
      "|DISPOSAL SYSTEM",
      "PB|PLAT BOOK",
      "PG|PAGE",
      "PL|PROPERTY LINE",
      "PROP|PROPOSED",
      "R/W|RIGHT-OF-WAY",
      "SF|SQUARE FEET",
      "SS|SANITARY SEWER",
      "STA|STATION",
      "TYP|TYPICAL",
      "V|VERTICAL",
      "V.E.|VERTICAL EXAGGERATION",
      "W|WATER",
      "W/|WITH",
    ],
  ];
  for (let [j, col] of columns.entries())
    for (let [i, pair] of col.entries()) {
      const [short, definition] = pair.split("|"),
        a = l + 0.184 + j * 3.511,
        b = 8.768 - 0.273 * i;
      if (short) left(a, b, short, 0.117);
      left(a + 0.724, b, definition, 0.116);
    }
  panel(r, top, w, 1.35, "GENERAL NOTES", 0.275, 0.59);
  notes(
    r + 0.192,
    11.148,
    w - 0.384,
    [
      "Coordinate B-1 to B-6 with S-1 to S-11. See M-1, E-1, P-1 and P-2 for services. Sleeve foundation penetrations per 4 / S-11.",
      "Lot status, access, utilities, outfall and soils follow the design basis on C-2.",
      "Obtain the County right-of-way permit for the C-7 crossing. Keep roadside drainage open.",
      "Submit geotechnical, fill and foundation design. Flood zone X, no mapped BFE. See C-2. See C-3 through C-7 for drainage.",
      "Obtain permits before clearing. Locate utilities. Protect monuments, trees and adjacent improvements. Provide energy calculations and product approvals with the building plans.",
      "Maintain drainage and access. Stabilize disturbed areas, restore the right-of-way and furnish a signed as-built drainage and floor survey tied to the approved benchmark.",
      "Submit ordinary slab fill with the building plans. Obtain separate earthmoving approval before advance fill or clearing. The single-home stormwater exemption does not waive drainage review.",
    ],
    0.141,
    0.222,
    true,
    "Book",
  );
}
function cutSymbol(x, y, s, r = 0.28, side = false) {
  disk(x, y, r, white, dark, 0.35);
  rule(x - r, y, r * 2, dark, 0.2);
  book(x, y + r * 0.42, s, r * 0.58);
  book(x, y - r * 0.42, s === "F" ? "C-7" : ["D", "E"].includes(s) ? "C-6" : "C-4", r * 0.45);
  const tip = [
    [-1.13, 0],
    [0, 1.53],
    [1.13, 0],
    [0.71, 0.68],
    [0, 1.04],
    [-0.71, 0.68],
  ];
  d.hatch(
    tip.map(([u, v]) => (side ? [x - v * r, y + u * r] : [x + u * r, y + v * r])),
    { color: dark },
  );
}

// Full-scale site. Each viewport shows only the layers assigned to it.
const active = {};
function model(name, sheets, fn) {
  active[name] = sheets;
  d.layer(name, { color: 7 });
  layer(name, fn);
}
function call(x, y, u, v, text, c = dark, h = 1.14) {
  const rows = text.split("|"),
    w = Math.max(...rows.map((s) => measure(s, h))) + 1.44,
    height = h * (1.6 * rows.length + 0.38),
    dir = Math.sign(u - x) || 1;
  const a = u - dir * (w / 2 + 2);
  arr(a, v, x, y, c, 0.2, 1.26);
  ln(a, v, a + dir * 2, v, c, 0.2);
  rect(u - w / 2, v - height / 2, w, height, c, white, 0.25);
  rows.forEach((s, i) => mk(u, v + ((rows.length - 1) / 2 - i) * h * 1.6, s, h, c, 0, false));
}
function pattern(x, y, w, h, step, c = gray, lw = 0.13) {
  for (let m = step; m < w + h; m += step) {
    const l = Math.max(0, m - h),
      r = Math.min(w, m);
    L(x + l, y + h - m + l, x + r, y + h - m + r, c, lw);
  }
}
function spots(x, y, dir = 1) {
  ln(x - 0.41, y - 0.41, x + 0.41, y + 0.41, slate, 0.15);
  ln(x - 0.41, y + 0.41, x + 0.41, y - 0.41, slate, 0.15);
  mk(x + dir * 3.14, y, eg(x, y).toFixed(1), 1.145, slate);
}
model("V-ADJOIN", [1, 2, 3], () => {
  for (let b of data.buildings) slab(b, mint, faint);
  for (let t of [0, 135]) {
    ln(-27, t, atDepth(prop, 0, t), t, gray, 0.18);
    ln(atDepth(prop, 1, t), t, t ? 81.03 : 102, t, gray, 0.18);
  }
  for (let n of [0, 1]) ln(atDepth(prop, n, 135), 135, atDepth(prop, n, 149), 149, gray, 0.18);
});
model("V-TOPO", [1], () => {
  for (let [z, p] of data.contours)
    path(p, z % 1 === 0 ? [142, 142, 142] : [193, 193, 193], z % 1 === 0 ? 0.2 : 0.13);
});
model("V-TOPO-SCRN", [3], () => {
  for (const [z, p] of data.contours)
    path(p, z % 1 === 0 ? [154, 154, 154] : [207, 207, 207], z % 1 === 0 ? 0.18 : 0.13);
});
model("V-ROAD", [1, 2, 3], () => {
  for (let t of [-15, -35]) ln(-28, t, 103, t, slate, 0.25);
  dash(-28, -25, 103, -25, gray, 0.18, 6);

  mk(37.5, -25, "A R N O   S T R E E T", 1.68);
  mk(40, -29, "50' R/W  -  20' PAVEMENT  (ASSUMED)", 1.13);
});
model("V-ROAD-EX", [1], () => dash(-28, -7, 103, -7, slate, 0.2, 2.6));
model("C-EC", [1], () => {
  for (let [a, b, w, h] of [
    [9.5, 35, 56, 48],
    [10, 0, 20, 25],
    [38.875, 83, 5, 10],
  ]) {
    rect(a, b, w, h, gray);
    pattern(...P(a, b), w, h, 2.15, faint);
  }
  for (let r of [walk, apron]) path(r, gray, 0.18, true);
  for (let [a, b, u, v] of [
    [8, 2, 2, 2],
    [2, 2, 2, 70],
    [2, 82, 2, 94],
    [2, 106, 2, 131],
    [2, 131, 73, 131],
    [73, 131, 73, 67],
    [73, 55, 73, 2],
    [73, 2, 32, 2],
  ]) {
    dash(a, b, u, v, dark, 0.35, 3.2);
    let n = Math.round(Math.hypot(u - a, v - b) / 18);
    for (let i = 0; i < n; i++) {
      const t = b === 131 && v === 131 ? ([14, 27, 40, 62.5][i] - a) / (u - a) : a === 2 && b === 2 && i === 0 ? 0.175 : (i + 0.5) / n;
      mk(a + t * (u - a), b + t * (v - b), "SF", 1.145, dark, a === u ? 90 : 0);
    }
  }
});
model("V-PROP", [1, 2, 3], () => {
  path(prop, dark, 0.5, true);
  for (let [a, b] of prop) {
    disk(...P(a, b), 0.48, white, dark, 0.25);
    ln(a - 0.88, b, a + 0.88, b, dark, 0.18);
    ln(a, b - 0.88, a, b + 0.88, dark, 0.18);
  }
});
model("V-ANNO", [1, 2], () => {
  dim(prop[3][0], prop[2][0], 140, "75.00'  (GIS)", false, 135.5);
  dim(0, 135, -4.5, "135.00'  (GIS)", true, -0.6);

  mk(-16, 73, "ADJOINING LOT", 1.4);
  mk(92, 73, "ADJOINING LOT", 1.4);
});
model("V-SPOT", [1], () => {
  mk(37.5, -1.88, "75.00'  (GIS)", 1.14);
  for (let t of [5, 17, 34, 49, 66, 82, 99, 117, 132])
    for (let s of [6, 19, 32, 45, 55, 70]) spots(s, t, s === 70 ? -1 : 1);
  for (let t of [-10, -17, -22]) for (let s of [0, 20, 55, 75]) spots(s, t);
  for (let [x, y, z] of [
    [-16.4, 109.2, 15],
    [56.3, 103.9, 16],
    [8.9, 52.7, 16],
    [61.8, 38.9, 17],
    [62, 7.5, 16],
    [19.4, 127.8, 16],
    [42.6, 129.8, 17],
  ])
    mk(x, y, String(z), 1.19, slate);
  mk(37.5, 60, "SAMPLE LOT", 1.58);
  mk(37.5, 56.5, "VACANT RESIDENTIAL", 1.28);
  mk(37.5, 110, "REAR GRADING   /   SEE C-3", 1.19);
  call(2, 55, -31, 65, "SILT FENCE|SEE A & B / C-1");
  for (let [s, t] of [
    [2, 76],
    [2, 100],
    [73, 61],
  ]) {
    const r = s === 2 ? 1 : -1;
    for (let u of [t - 6, t + 6]) ln(s, u, s + r * 2.91, u, dark, 0.33);
    for (let j = -5; j <= 5; j += 2) {
      ln(s + r * 0.45, t + j - 0.76, s + r * 1.55, t + j + 0.45, [53, 77, 104], 0.24);
      ln(s + r * 1.55, t + j - 0.76, s + r * 0.45, t + j + 0.45, [53, 77, 104], 0.24);
    }
    call(
      s + r,
      t,
      s === 2 ? -31 : 105,
      t + 6,
      "FILTERED OPENING|KEEP FLOW PATH",
      [53, 77, 104],
      1.14,
    );
  }
  call(9.5, 38, -29, 47, "BUILDING FOOTPRINT|SEE C-2");
  call(10, 8, -31, 15, "STABILIZED ACCESS|AT FUTURE DRIVE");
  call(58, -7, 109, -2, "EX. ROADSIDE SWALE|MAINTAIN FLOW");
  call(75, 135, 107, 142, "MAPPED CORNER|TYP. OF FOUR");
  call(73, 2, 103, 18, "RETURN FENCE ENDS|UPHILL");
  mk(80, 67, "135.00'  (GIS)", 1.14, slate, 90);
});
model("C-PAVE", [2, 3], () => {
  slab(apron, cloud);
  rect(10, 0, 20, 25, dark, [200, 200, 200], 0.35);
  ln(20, 0, 20, 25, slate, 0.18);
  for (let t of [-5, -10]) ln(10, t, 30, t, gray, 0.18);
  slab(walk, cloud);
  slab(rear, cloud);
  for (let y of [87, 88, 89, 90]) ln(38.875, y, 43.875, y);
  const [p0, p1] = surface.road.pipe;
  for (let t of [-3.95, -2.05]) ln(p0, t, p1, t, slate, 0.3);
  for (let s of [p0, p1]) ln(s, -4.4, s, -1.6);
});
// Retaining walls hold every earth bank at 4H:1V or flatter. The stall-edge wall
// stands outside the drive, 8 in. thick. The north lip is 6 in. thick behind its
// low face on the channel's outer face line. See detail 3 on C-4.
const wallT = 8 / 12,
  lipT = 6 / 12;
model("C-WALL", [2, 3], () => {
  const f = 10 - wallT;
  slab([[f, 0], [10, 0], [10, 25 + wallT], [f, 25 + wallT]], cloud, dark);
  slab([[7.625, 25], [f, 25], [f, 25 + wallT], [7.625, 25 + wallT]], cloud, dark);
  const north = surface.walls.north;
  slab(
    [
      ...north.map(([t, s]) => [s, t]),
      ...north
        .slice()
        .reverse()
        .map(([t, s]) => [s + lipT, t]),
    ],
    cloud,
    dark,
  );
});
model("C-HOUSE", [2, 3], () => {
  slab(porch, white, dark);
  rect(9.5, 47, 56, 36, dark, white, 0.5);
  rect(9.5, 35, 56, 12, dark, mint, 0.35);
  for (let y of [33, 34]) ln(33.5, y, 41.5, y);
  for (let x of [0.8, 8.38, 15.96, 23.55, 32.45, 40.04, 47.62, 55.2])
    rect(x + 8.9, 35.2, 1.2, 1.2, dark, dark);
  mk(37.5, 41, "COVERED PORCH", 1.28);
});
model("C-UTIL", [2], () => {
  // Stop short of the porch stem. The original 34.8 ft limits hit F2P and C7.
  for (const {
    id: s,
    front: x,
    stop: [u, t],
  } of structural.services) {
    const c = s === "SS" ? brick : water;
    dash(x, 1.8, x, 29, c, 0.35, 3.2);
    if (x !== u) {
      ln(x, 29, u, 31.25, c, 0.35);
      ln(u, 31.25, u, t, c, 0.35);
    } else ln(x, 29, u, t, c, 0.35);
    ln(u - 0.82, t, u + 0.82, t, c, 0.4);
    rect(x - 1, 1, 2, 2, c, white, 0.35);
    mk(x, 14, s, 1.25, c);
  }
  const e=9.5+services.meter[0];
  ln(e-.82,33,e+.82,33,dark,.4);ln(e,33,e,34.14,dark,.35);
  mk(e,31.32,"EC1",1.05,dark);
  const hx=9.5+services.outdoor[0], hy=47+services.outdoor[1];
  rect(hx-1.75,hy-.75,3.5,1.5,dark,white,.35);
  arr(hx+2.4,hy+3.83,hx+.24,hy+.75,dark,.25,.81);
  mk(hx+2.4,hy+4.9,"HP1",1.04,dark);
  dash(-18, -9.49, 95, -9.3, water, 0.35, 3.5);
  mk(63, -9.4, '4" WATER  (GIS)', 1.16, water);
  for (let x of [12, 63]) dash(x, 98, x, 121, brick, 0.25);
  for (let y of [98, 121]) dash(12, y, 63, y, brick, 0.25);
  mk(37.5, 108, "REAR FLOW PATH   /   C-6", 1.24, brick);
});
// C-3. Keep the cut plane, blue breaklines and spot elevations on separate layers.
// Elevations are in survey feet. Do not assign a civil surface through the house.
const blue = [15, 56, 115],
  secondary = [66, 103, 148];
const fmt = (z, digits = 2) =>
  (Math.round((z + 1e-9) * 10 ** digits) / 10 ** digits).toFixed(digits);

// The two conveyance systems are drawn separately. The depressed rear ground
// connects the low areas on adjoining parcels. No roof drain discharges to it.
const along = (side, t) => surface.sections[side].find((a) => a[0] === t);
const spotAt = (s, t) => surface.grades.find((a) => a[0] === s && a[1] === t);
const fillData = surface.earth,
  hyd = surface.drainage,
  road = surface.road;
const drainLine = (k, t) => {
  const id = k ? "N" : "S",
    pts = surface.collectors[k];
  const path = (n) =>
    pts
      .slice(n, n + 5)
      .map(([x, t]) => [t, x])
      .sort((a, b) => a[0] - b[0]);
  const z = Math.max(20, Math.min(95.5, t));
  const outer = interpolate(path(0), z, 1),
    inside = interpolate(path(5), z, 1);
  const axis = (inside + outer) / 2;
  if (along(id, z)) assert.ok(Math.abs(along(id, z)[6] - axis) < 1e-5);
  return { outer, inside, axis, width: Math.abs(inside - outer) };
};
const inside = (k, t) => drainLine(k, t).inside;
// Every sheet plots the same flow line per side: the modelled swale bottom from
// the ditch tie through each plan bend, clipped at depth end.
const flowLine = (k, end) => {
  const pts = surface.flow[k ? "N" : "S"].map(([s, t]) => [s, t]),
    out = [pts[0]];
  for (const [s, t] of pts.slice(1)) {
    const [a, b] = out[out.length - 1];
    if (t < end) out.push([s, t]);
    else {
      out.push([a + ((s - a) * (end - b)) / (t - b), end]);
      break;
    }
  }
  return out;
};
// A point on the flow line at depth t, and an arrow from depth a down to depth
// b that stays on one straight leg.
const flowAt = (k, t) => [interpolate(flowLine(k, 95.5).map(([s, u]) => [u, s]), t, 1), t];
const flowArrow = (k, a, b, draw) => {
  assert.ok(!flowLine(k, 95.5).some(([, t]) => t > b + 1e-9 && t < a - 1e-9), "arrow crosses a bend");
  draw(...flowAt(k, a), ...flowAt(k, b));
};
function drainPlan(k, start, finish, tint) {
  const cuts = [start, 37, 44, finish];
  slab(
    [
      ...cuts.map((t) => [drainLine(k, t).outer, t]),
      ...cuts.reverse().map((t) => [inside(k, t), t]),
    ],
    tint,
    blue,
  );
  for (let t = Math.max(start, 25); t < finish; t += 1)
    ln(drainLine(k, t).outer, t, inside(k, t + 0.34), t + 0.34, secondary, 0.13);
}
model("C-SITE-CHAN", [2, 3], () => {
  for (let k of [0, 1]) {
    drainPlan(k, 20, 95.5, [237, 242, 247]);
    const c = drainLine(k, 95.5);
    ln(drainLine(k, 25).outer, 25, inside(k, 25), 25, dark, 0.37);
    ln(c.outer, 95.5, c.outer, 103.5, blue, 0.38);
    for (let t = 26; t < 103; t += 3.2) {
      let p = k ? -0.4 : 0.4,
        b = drainLine(k, t).outer;
      ln(b - p, t - 0.29, b, t, blue, 0.22);
      ln(b - p, t + 0.29, b, t, blue, 0.22);
    }
    const pts = flowLine(k, 20);
    for (let j = 1; j < pts.length; j++) dash(...pts[j - 1], ...pts[j], blue, 0.3, 2);
  }
  for (const k of [0, 1])
    for (const t of [35, 83]) {
      const { axis: s, width } = drainLine(k, t),
        a = width / 2 - 0.038;
      rect(s - a, t - 0.72, 2 * a, 1.44, blue, white, 0.3);
      for (const i of [-1, 1])
        ln(s - a + 0.03, t - i * 0.64, s + a - 0.03, t + i * 0.64, blue, 0.2);
    }
  // The ditch runs to each culvert end and to each swale tie.
  for (let [a, b] of [
    [-26, 0],
    [0, road.pipe[0]],
    [road.pipe[1], 47],
    [47, 66],
  ]) {
    const t = (s) => interpolate(surface.sections.R, s, 3);
    dash(a, t(a), b, t(b), a < 0 ? gray : blue, 0.32, 2);
  }
});
model("C-SITE", [2], () => {
  for (const ring of fillData.footprint) {
    for (let i = 1; i < ring.length; i++) {
      const [s, t] = ring[i - 1],
        [u, v] = ring[i];
      dash(s, t, u, v, [123, 123, 123], 0.18, 0.93);
    }
  }
  breaks([...yards, yards[0]], gray, 0.2, 2.5);
  breaks(setback.roofEdge, [81, 81, 81], 0.2, 1.36);
  for (const ring of setback.gutters) breaks(ring, [115, 115, 115], 0.13, 1.104);
  // Front newel caps project 3 in. beyond the first tread on B-1.
  for (const s of [33.05, 41.95]) rect(s - 0.43, 31.75, 0.86, 0.86, dark, white, 0.17);
  mk(37.5, 115, "20' REAR SETBACK", 1.1, slate);
  mk(54, 25, "25' FRONT", 1.06, slate);
  for (let n of [0, 1]) mk(atDepth(yards, n, 101), 101, "7.5' SIDE", 1.06, slate, 90);
  for (const [a, b] of [
    [atDepth(prop, 0, 83), 9.5],
    [65.5, atDepth(prop, 1, 83)],
  ])
    dim(a, b, 87.3, fmt(b - a) + "'", false, 83.4);
  dim(9.5, 65.5, 95.6, "56.00'", false, 84);
  for (let [a, b] of [
    [0, 35],
    [35, 47],
    [47, 83],
    [83, 135],
  ])
    dim(a, b, 80, (b - a).toFixed(2) + "'", true, 66.4);
  dim(10, 30, 5.38, "20.00'");
  dim(0, 75, -18.68, "75.00'   (GIS)", false, -15.82);
  dim(0, 25, 5, "25.0'", true);
  dim(0, 10, 4, "10.0'");
  mk(15, 13, "10' x 20'", 1.18, slate, 90);
  mk(25, 13, "10' x 20'", 1.18, slate, 90);
  mk(37.5, 128, "SAMPLE LOT", 1.43);
  mk(37.5, 69, "PROPOSED RESIDENCE", 1.59);
  mk(37.5, 65, "56' x 36'    /    2,016 SF", 1.32);
  mk(37.5, 61.3, "FLOOR PLAN  1 / B-1", 1.12);
  mk(37.5, 38, "56' x 12'", 1.1);
  call(12, 117, -27, 122, "DRAINAGE CONSTRAINT|SEE OSTDS NOTE", brick);
  call(drainLine(0, 73.5).axis, 73.5, -29, 78, "SIDE COLLECTOR|SEE C-3 AND C-6", [15, 56, 115]);
  call(66.5, 49, 101, 55, "FOOTING LIMIT|SEE C-5 AND S-2", slate);
  call(drainLine(1, 67).axis, 67, 101, 76, "SIDE COLLECTOR|KEEP ACCESS CLEAR", [15, 56, 115]);
  call(43.5, 91.5, 101, 92.5, "5' x 3' LOWER LANDING|42' TO REAR LINE");
  call(atDepth(yards, 0, 56), 56, -29, 53, "REQUIRED YARD|VERIFY EAVES & HVAC");
  call(66.5, 85, 100.34, 84.082, "NORTH CORNER|SEE 2 / C-2", slate, 1.054);
  call(32.62, 31.75, -28, 30, "FRONT STEPS|31.75' TO POST");
  call(10, 16, -29, 18, "TWO PARKING SPACES|20' x 25' CONCRETE");
  call(9.67, 6, -29, 5, "STALL EDGE WALL|SEE 3 / C-4");
  call(68.625, 15, 100, 15, "NORTH LIP|SEE 3 / C-4");
  call(9, -12, -29, -12, "FLARED APRON|26' AT PAVEMENT");
  call(36, -3, 98, -5.6, "CULVERT APPROACH|SEE C-7");
  call(61, 6, 100, 8, "WATER SERVICE|VERIFY TAP", water);
  call(48, 20, 100, 22, "SEWER ROUTE|SEE DESIGN BASIS", brick);
  call(41.5, 28, 100, 34, "ENTRY WALK|8' WIDE AT STEPS");
});
model("C-TOPO-FNSH", [3], () => {
  for (const [z, points] of surface.contours) {
    const major = z % 1 === 0;
    path(
      points,
      major ? [38, 77, 120] : z % 0.5 === 0 ? [84, 117, 145] : [130, 151, 171],
      major ? 0.33 : z % 0.5 === 0 ? 0.22 : 0.16,
    );
  }
  for (let k of [0, 1]) {
    const p = k ? 70 : 5,
      start = k ? 34 : 31;
    if (!k) dash(p, start, p, 103.5, secondary, 0.28, 2.1);
    const sc = k ? "N" : "S";
    if (k) flowArrow(k, 11, 3.5, (x, y, u, v) => arr(x, y, u, v, blue, 0.36, 1.21));
    else flowArrow(k, 13.8, 10.2, (x, y, u, v) => arr(x, y, u, v, blue, 0.36, 1.21));
    for (let t of [29, 43, 60, 78, 92])
      arr(along(sc, t)[6], t, along(sc, t - 6.5)[6], t - 6.5, blue, 0.45, 1.38);
    for (let t of [52, 73, 88]) {
      if (t === 73) continue;
      arr(p, t - 4, p, t + 3, secondary, 0.3, 1.05);
    }
    for (let t of [42, 57, 73]) arr(k ? 65.55 : 9.45, t, drainLine(k, t).axis, t, blue, 0.32, 0.92);
    for (let t of [35, 83]) {
      const u = k ? 65.5 : 9.5;
      ln(u, t, along(sc, t)[6], t, blue, 0.32);
      disk(...P(u, t), 0.36, white, blue, 0.3);
    }
  }
  for (let x of [14, 28, 52, 61]) {
    arr(x, 83.7, x, 92.4, blue, 0.3, 1.23);
    arr(x, 119.1, x, 110.4, secondary, 0.25, 1.24);
  }
  for (let [a, b] of [
    [36.9, 8.1],
    [38.1, 67],
  ])
    arr(a, 94, b, 94, blue, 0.35, 1.41);
  ln(6.25, 95.5, 68.75, 95.5, blue, 0.4);
  for (let s = 7.4; s < 68.75; s += 2.55) {
    ln(s - 0.43, 95.15, s, 95.5, blue, 0.17);
    ln(s + 0.43, 95.15, s, 95.5, blue, 0.17);
  }
  for (let [s, b] of [
    [34, 12],
    [39, 65],
  ])
    dash(s, 103.5, b, 103.5, secondary, 0.26, 2);
  for (let s of [14.35, 25.5]) arr(s, 22.5, s, 3.4, blue, 0.35, 1.58);
  for (let s of [15, 28.5, 48.5, 60]) arr(s, 34.5, s, 27.5, blue);
  for (let s of [48.5, 60]) arr(s, 21.9, s, 3.7, blue);
  for (let s of [23, 54]) arr(s, 46.35, s, 36.9, blue, 0.35, 1.42);
  // Each tag is projected to the actual contour.
  for (let [z, x, y] of [
    [17, 27, 30],
    [16.75, 51, 29],
    [16.5, 54, 22],
    [16.25, 52, 15],
    [16, 55, 8],
    [16.25, 18, 88],
    [16.25, 54, 88],
    [15.5, 20, 100],
    [15.5, 53, 100],
    [15.25, 46, 122],
    [15.5, 23, 122],
    [16, 28, 124],
  ]) {
    const xy = surface.contours
      .filter(([v]) => v === z)
      .flatMap(([, p]) =>
        p.slice(1).map(([u, v], i) => {
          let [a, b] = p[i],
            dx = u - a,
            dy = v - b,
            s = Math.min(1, Math.max(0, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
          let l = a + s * dx,
            r = b + s * dy;
          return [l, r, Math.hypot(x - l, y - r)];
        }),
      )
      .sort((a, b) => a[2] - b[2])[0];
    if (xy && xy[2] < 4) mk(xy[0], xy[1], fmt(z), 1.02, secondary);
  }
});
model("C-SECT-CUT", [3], () => {
  for (let t of [25, 125]) {
    ln(70, t, 78.6, t, slate, 0.2);
    cutSymbol(...P(78.6, t), "E", 2.25, true);
  }
  dash(70, 25, 70, 125, slate, 0.24, 2.86);

  for (let [a, b, u, v, n] of [
    [-26, 65, 101, 65, "A"],
    [-26, 15, 101, 15, "C"],
    [40, -36.1, 40, 144, "B"],
    [20, -33, 20, 29, "2"],
    [-26, 103.5, 101, 103.5, "D"],
  ]) {
    const vert = a === u;
    if (n === "B") {
      for (let [lo, hi] of [
        [-34, -31.2],
        [-23.2, 38.5],
        [43, 139.8],
      ])
        dash(40, lo, 40, hi, dark, 0.25, 2.85);
    } else if (n === "2") {
      dash(20, -30.5, 20, -26.5, dark, 0.25, 2.85);
      dash(20, -23.6, 20, 26, dark, 0.25, 2.85);
    } else dash(a, b, u, v, n === "D" ? slate : dark, 0.25, 2.85);
    cutSymbol(...P(a, b), n, 2.66, vert);
    cutSymbol(...P(u, v), n, 2.66, vert);
  }
});

function leaderAt(x, y, u, v, text, c = blue, h = 1.14, dot = true) {
  const lines = text.split("|"),
    sgn = Math.sign(u - x) || 1,
    w = Math.max(...lines.map((s) => measure(s, h))) + 0.85,
    e = u - sgn * (w / 2 + 1.58),
    off = h * 0.84;
  if (dot) {
    ln(e, v, x, y, c, 0.18);
    disk(...P(x, y), 0.32, white, c, 0.25);
    disk(...P(x, y), 0.135, c, c);
  } else arr(e, v, x, y, c, 0.2, 1.13);
  ln(e, v, e + sgn * 1.5, v, c, 0.18);
  lines.forEach((s, i) => mk(u, v + ((lines.length - 1) / 2 - i) * off * 2, s, h, c));
}

model("C-GRAD", [3], () => {
  const both = (s, t, u, v) => {
    let [, , e, z] = spotAt(s, t);
    leaderAt(s, t, u, v, fmt(z) + " FG", blue, 1.15);
    mk(u, v - 1.98, "(" + fmt(e) + ")", 1.04, slate);
  };
  for (let k of [0, 1]) {
    const sc = k ? "N" : "S",
      dx = k ? 1 : -1,
      s = k ? 75 : 0,
      mid = s + dx * 15.85;
    for (let [t, y] of [
      [0, 2.2],
      [20, 20.15],
      [25, 30.7],
      [35, 37.5],
      [47, 49.7],
      [65, 68.8],
      [83, 84.8],
      [94, 94.7],
    ]) {
      let r = along(sc, t);
      leaderAt(r[6], t, mid, y, t < 25 ? fmt(r[2]) + " FL" : fmt(r[3]) + " GR", blue, 1.12);
    }
    for (let t of [0, 15, 35, 47, 65, 83, 96, 117, 135]) {
      const z = t === 15 || t === 65 ? -2.63 : t === 0 ? -1.61 : -1.92;
      ln(s, t, s + dx * 0.64, t + z * 0.64, slate, 0.16);
      mk(s + dx * 4.62, t + z, "(" + fmt(eg(s, t)) + ")", 1.03, slate);
    }
    for (let t of [47, 83]) both(k ? 65.5 : 9.5, t, k ? 57.8 : 17.2, t === 47 ? 52.82 : 79.4);
    both(k ? 65.5 : 9.5, 35, k ? 59.95 : 15.05, 40.6);
    const [tx, ty, tz] = surface.flow[sc][0];
    leaderAt(tx, ty, s + dx * 15.8, -10.5, "FL " + fmt(tz, 3) + "|SEE C-7", blue, 1.11);
    leaderAt(
      drainLine(k, 58).outer,
      58,
      s + dx * 19.2,
      57.5,
      '12" GRATED DRAIN|' + (k ? "NORTH   /   A ON C-4" : "SOUTH   /   1 ON C-4"),
      dark,
      1.1,
      false,
    );
    leaderAt(
      k ? 70 : 5,
      k ? 74 : 75,
      s + dx * 17.7,
      75.2,
      (k ? "NORTH" : "SOUTH") + " RELIEF|TO REAR   /   C-6",
      secondary,
      1.06,
      false,
    );
    leaderAt(k ? 70 : 5, 103.5, s + dx * 17.8, 110.75, "14.95  FL|OUTSIDE DRAIN", secondary, 1.11);
    leaderAt(k ? 67 : 8, 95.5, s + dx * 14.9, 99.3, "16.01  BERM", blue, 1.09);
    leaderAt(
      k ? 63 : 12,
      125,
      s + dx * 15.52,
      k ? 130.44 : 127.34,
      "MATCH EG|AT 125 FT",
      dark,
      1.1,
      false,
    );
  }
  mk(26.35, 71.9, "PROPOSED RESIDENCE", 1.49, dark);
  mk(26.35, 68.6, "56' x 36'    /    B-1", 1.14, slate);
  mk(26.35, 60.9, "FFE  18.50", 1.74, dark);
  mk(26.35, 57.15, "TOP OF FILL  17.83", 1.18, blue);
  mk(52.9, 71.9, "PAD SECTION", 1.14);
  mk(52.9, 69.3, "SEE A / C-4", 1.12);
  mk(52.9, 60.8, "FILL AND TESTS", 1.14);
  mk(52.9, 58.02, "SEE C-5", 1.12);
  mk(31.95, 88.45, "5.0%", 1.12, blue, 90);
  mk(21, 94, "0.33%", 1.06, blue);
  mk(53.8, 94, "0.33%", 1.06, blue);
  leaderAt(37.5, 94, 28.5, 97.7, "15.91  HP", blue, 1.06);
  leaderAt(38, 103.5, 48, 106.8, "SILL 15.275", secondary, 1.1);
  mk(37.5, 113.8, "REAR FLOW PATH", 1.34);
  mk(37.5, 110.8, "SEE SECTION D-D ON C-6", 1.12, slate);
  mk(53.62, 130.6, "10'   /   RETAIN EXISTING GRADE", 1.055, slate);
  leaderAt(40, 93, 47.2, 97.99, "15.94", blue, 1.06);
  leaderAt(41.38, 90, 49.02, 90.1, "16.00", blue, 1.06);
  leaderAt(41.38, 87, 47.84, 84.4, "18.30", blue, 1.06);
  leaderAt(41.38, 83, 47.8, 79.71, "18.38", blue, 1.06);
  leaderAt(37.5, 47, 31.5, 45, "18.38", blue, 1.06);
  leaderAt(37.5, 35, 29.3, 37.7, "18.14", blue, 1.06);
  leaderAt(37.5, 32, 31.2, 30.7, "16.90", blue, 1.12);
  mk(51.78, 41.1, "2.0%", 1.1, blue, 90);
  mk(17.6, 7.8, "0.50%", 1.1, blue, 90);
  leaderAt(20, 25, 28.18, 26.38, "16.865  GB");
  leaderAt(20, 0, 27.5, 2.5, "16.74");
  leaderAt(20, -15, 28.3, -18.4, "15.96");
  leaderAt(34, -3, 89, -18, "DRIVEWAY CULVERT|SEE C-7", dark, 1.16, false);
  leaderAt(-4, 0, -19.4, 8.57, "FRONT LOT LINE|DEPTH = 0 FT", dark, 1.1, false);
  leaderAt(63, 7.5, 94.4, 8.62, "REINFORCED TURF|TO RIGHT-OF-WAY", dark, 1.1, false);
  leaderAt(10 - wallT / 2, 17.2, -15.85, 17.5, "STALL EDGE WALL|3 ON C-4", dark, 1.0, false);
  leaderAt(68.625, 18.5, 91, 17.5, "NORTH LIP|3 ON C-4", dark, 1.0, false);
  leaderAt(38, 125, 17.2, 140.22, "LIMIT OF REAR CUT|SEE C-6", dark, 1.09, false);
  leaderAt(67, 135, 83, 141.35, "REAR LOT LINE", dark, 1.11, false);
});

function view(sheet, i) {
  let n = i === 1 ? 12 : 10,
    cx = [0, 20.73, 9.12, 8.47][i],
    cy = i === 1 ? 5.82 : 6.34;
  let w = i === 1 ? 19.7 : i === 3 ? 15.5 : 16.2;
  layer("G-VPORT", () =>
    sheet.viewport([cx - w / 2, cy - 40 / n], w, 190 / n, {
      center: P(37.5, 55),
      ratio: 12 * n,
      id: "civil-" + i,
      frozenLayers: [
        ...buildingLayers,
        ...Object.keys(active).filter((k) => !active[k].includes(i)),
      ],
    }),
  );
  let x = i === 1 ? 16.91 : 5.11;
  symbol(
    x,
    1.76,
    "1",
    [
      "",
      "EXISTING CONDITIONS / EROSION CONTROL PLAN",
      "PROPOSED SITE PLAN",
      "DRAINAGE & GRADING PLAN",
    ][i],
    'SCALE 1" = ' + n + "'  AT 36 x 24",
    i === 1 ? 10.58 : 7.57,
    "C-" + i,
  );
  scale(x + 0.63, 1.03, n);
  if (i === 3) put("PLAN NORTH", 14.08, 1.64, 0, 0.75);
  else put("PLAN NORTH", 31.01, 1.95, 0, 0.92);
}

function legend(x, t, w, rows, pitch = 0.5, heading = "LEGEND") {
  const b = t - 0.96 - rows.length * pitch,
    mid = x + w * 0.33;
  if (heading === "GRADING LEGEND") {
    panel(x, t, 2 * w, b, "LEGEND", 0.274, 0.54);
    L(x + w, t - 0.54, x + w, b, dark, 0.35);
  } else if (heading !== "PLAN LEGEND") panel(x, t, w, b, heading, 0.254, 0.54);
  L(mid, t - 0.54, mid, b, dark, 0.25);
  rule(x, t - 0.96, w, dark);
  center((x + mid) / 2, t - 0.75, "SYMBOL", 0.115);
  center((mid + x + w) / 2, t - 0.75, "DESCRIPTION", 0.115);
  rows.forEach(([id, name], i) => {
    const y = t - 0.96 - pitch * (i + 0.5),
      a = x + 0.13,
      u = mid - 0.13,
      m = (a + u) / 2;
    if (i) rule(x, y + pitch / 2, w, dark, 0.2);
    T(mid + 0.14, y, name, 0.117);
    if (id === "hatch") pattern(a, y - pitch * 0.39, u - a, pitch * 0.78, 0.155);
    if (id === "parcel") rule(a, y, u - a, dark, 0.5);
    if (id === "line") rule(a, y, u - a, gray, 0.18);
    if (id === "pave") box(a, y - 0.12, u - a, 0.24, slate, [200, 200, 200]);
    if (id === "spot") {
      center(m, y, "x  15.4", 0.115, slate);
    }
    if (id === "grade") {
      center(m + 0.25, y + 0.09, "16.50 FG", 0.113, blue);
      center(m + 0.25, y - 0.093, "(15.84)", 0.104, slate);
      L(m - 0.19, y + 0.088, a + 0.16, y - 0.07, blue, 0.2);
      disk(a + 0.16, y - 0.07, 0.036, white, blue, 0.25);
    }
    if (id === "proposed") {
      rule(a, y, u - a, blue, 0.3);
      fill(m - 0.27, y - 0.095, 0.54, 0.19, white);
      center(m, y, "16.00", 0.105, blue);
    }
    if (id === "ridge") {
      rule(a, y, u - a, blue, 0.3);
      for (let s = a + 0.135; s < u; s += 0.26)
        poly(
          [
            [s - 0.052, y - 0.024],
            [s, y + 0.021],
            [s + 0.052, y - 0.024],
          ],
          blue,
          0.15,
        );
    }
    if (id === "flow") pointer(a, y, u, y, teal, 0.145);
    if (id === "cut") {
      rule(a, y, u - a, dark);
      cutSymbol(m, y - 0.024, "A", 0.210);
    }
    if (["SF", "SS", "W", "yard", "swale"].includes(id)) {
      let c = id === "SS" ? brick : id === "W" ? water : id === "swale" ? teal : slate;
      for (let j = 0; j < 7; j++) rule(a + (j * (u - a)) / 7, y, (u - a) / 11, c, 0.25);
      if (id === "swale") pointer(u - 0.18, y, u, y, c);
      if (["SF", "SS", "W"].includes(id)) {
        fill(m - 0.152, y - 0.113, 0.304, 0.226, white);
        center(m, y, id, 0.107, c);
      }
    }
  });
  return b;
}
function erosion(sheet) {
  view(sheet, 1);
  const x = 1.01,
    w = 8.27;
  frame(x, 12.11, w, 10.95);
  frame(x, 2.21, w, 9.59);
  // Section through post and filter fabric
  const a = 5.15;
  box(a, 16.86, 0.13, 5.37, dark, white, 0.35);
  poly(
    [
      [1.68, 18.89],
      [4.45, 18.34],
      [4.45, 17.35],
      [a, 17.35],
      [a, 18.23],
      [8.6, 17.64],
    ],
    dark,
    0.25,
  );
  poly(
    [
      [a - 0.09, 21.92],
      [a - 0.09, 17.5],
      [4.54, 17.5],
    ],
    dark,
    0.6,
  );
  for (let y of [19, 20.23, 21.46]) rule(a - 0.14, y, 0.32, dark, 0.3);
  for (let i = 0; i < 29; i++) {
    let u = 1.78 + i * 0.24;
    if (u > 4.39 && u < 5.4) continue;
    let v = u < 5 ? 18.89 - (u - 1.68) * 0.198 : 18.23 - (u - a) * 0.171;
    L(u, v, u - 0.09, v - 0.15, gray, 0.15);
  }
  pointer(2.04, 20.09, 3.62, 19.77);
  T(2.14, 20.28, "RUNOFF", 0.126);
  flag(7.18, 22.42, a + 0.07, 22.03, "SUPPORT POST", 0.129);
  flag(3.13, 21.17, a - 0.1, 20.71, "FILTER FABRIC", 0.128);
  flag(7.38, 20.21, a + 0.12, 20.23, "FASTENER", 0.125);
  flag(7.54, 17.16, 6.65, 17.97, "EXISTING GRADE", 0.121);
  flag(3.07, 17.12, 4.62, 17.52, "BURIED TOE", 0.129);
  notes(
    1.44,
    16.14,
    7.39,
    [
      "Set posts on the downhill side. Keep fabric taut. Turn ends uphill to contain sediment.",
      "Bury the fabric toe continuously. Backfill and compact the trench. See detail B below.",
      "Use an approved system for fabric strength, post spacing, embedment and fasteners. Keep clear of concentrated flow.",
    ],
    0.132,
    0.143,
  );
  symbol(1.72, 12.89, "A", "SILT FENCE (STAKED FABRIC)", "SCALE  N.T.S.", 6.89, "C-1");
  // Elevation and toe section
  for (let i = 0; i < 41; i++) L(2.19 + i * 0.095, 9.16, 2.19 + i * 0.095, 10.98, gray, 0.13);
  for (let i = 0; i <= 19; i++) rule(2.19, 9.16 + i * 0.095, 3.8, gray, 0.13);
  for (let u of [2.13, 5.97]) {
    box(u, 8.57, 0.109, 2.62, dark, white, 0.3);
    for (let j = 0; j < 3; j++) rule(u - 0.06, 9.49 + j * 0.66, 0.241, dark, 0.35);
  }
  poly(
    [
      [1.45, 9.16],
      [3.41, 9.11],
      [4.7, 9.19],
      [6, 9.16],
      [8.77, 9.41],
    ],
    slate,
    0.25,
  );
  flag(7.82, 10.85, 6.04, 10.8, "FASTENER", 0.121);
  flag(7.81, 9.86, 5.61, 9.75, "FABRIC", 0.121);
  book(3.98, 8.324, "ELEVATION", 0.196);
  rule(3.15, 8.153, 1.66, dark);
  box(4.72, 4.53, 0.142, 3.09, dark, white, 0.35);
  poly(
    [
      [1.56, 5.59],
      [4.13, 5.38],
      [4.13, 4.78],
      [4.72, 4.78],
      [4.72, 5.34],
      [8.51, 5.06],
    ],
    dark,
  );
  pattern(4.14, 4.79, 0.55, 0.54, 0.083);
  poly(
    [
      [4.26, 4.858],
      [4.64, 4.858],
      [4.64, 7.44],
    ],
    dark,
    0.53,
  );
  flag(6.94, 7.5, 4.63, 7.15, "FILTER FABRIC", 0.126);
  pointer(1.76, 6.51, 3.69, 6.33);
  T(1.83, 6.75, "DIRECTION OF FLOW", 0.12);
  flag(7.23, 5.98, 6.71, 5.21, "UNDISTURBED SOIL", 0.119);
  flag(6.99, 4.49, 4.45, 5, "COMPACT BACKFILL", 0.121);
  flag(2.71, 4.24, 4.25, 4.84, "TRENCH", 0.123);
  symbol(1.72, 2.95, "B", "FABRIC ANCHORAGE", "SCALE  N.T.S.", 6.89, "C-1");
  noteBox(
    10.05,
    23.06,
    15.81,
    "SURVEY AND EROSION CONTROL",
    [
      "Parcel dimensions are approximate. Obtain a signed boundary and topographic survey with adjoining grades, recorded easements, pavement, ditch inverts, utility locations and benchmark before staking.",
      "Existing elevations in feet, NAVD 88, from USGS 3DEP LiDAR, 2018. Ground returns were interpolated on a one-foot grid. The 0.25 ft contour interval is for visualization. Verify the 0.33 ft difference at the county check spot.",
      "Check soil, trees and easements before clearing. Stage work from the pad. Preserve the low paths at the three openings. Turn fabric ends uphill and stabilize with permeable inlet protection. Avoid ponding against adjoining lots.",
      "Inspect controls after rain. Remove sediment, repair undermining and clean the street. Stabilize exposed soils promptly. Remove controls after final stabilization.",
    ],
    0.123,
    0.111,
  );
  legend(
    26.16,
    23.06,
    5.69,
    [
      ["hatch", "PROPOSED WORK"],
      ["SF", "SILT FENCE"],
      ["parcel", "PROPERTY LINE"],
      ["line", "EX. CONTOUR"],
      ["spot", "LIDAR SPOT GRADE"],
    ],
    0.554,
  );
}
function siteData() {
  const x = 22.24,
    w = 9.59,
    t = 23.08;
  const rows = [
    ["PROJECT", "COPPERLEAF BUNGALOW   /   SAMPLE LOT"],
    ["LOCATION", "PORT CHARLOTTE, CHARLOTTE COUNTY, FL"],
    ["LEGAL", "PLATTED LOT, PORT CHARLOTTE"],
    ["PLAT", "RECORDED 1955"],
    ["FUTURE LAND USE", "LOW DENSITY RESIDENTIAL"],
    ["FLOOD ZONE", "X   /   FEMA FIRM   /   EFF. 12-15-2022"],
    ["SITE CRITERIA", "EXISTING", "PROPOSED", "REQUIRED"],
    ["ZONING / USE", "RSF-3.5  VACANT", "ONE DWELLING", "RSF-3.5"],
    ["LOT AREA", "10,125 SF", "10,125 SF", "10,000 SF MIN."],
    ["LOT WIDTH", "75 FT", "75 FT *", "80 FT MIN."],
    ["LOT DEPTH", "135 FT", "135 FT", "-"],
    ["ENCLOSED AREA", "-", "2,016 SF", "-"],
    ["COVERED PORCH", "-", "672 SF", "-"],
    ["BUILDING COVERAGE", "-", "2,688 SF   (26.55%)", "40% MAX."],
    ["FRONT YARD", "-", "35 FT TO PORCH", "25 FT MIN."],
    ["SIDE YARDS", "-", "9.35 FT MIN. WALL", "7.5 FT MIN."],
    ["REAR YARD", "-", "52 FT TO WALL", "20 FT MIN."],
    ["HEIGHT", "-", "21 FT ABOVE FFE *", "38 FT MAX."],
    ["PARKING", "-", "2 AT 10 x 20 FT", "2 AT 9 x 18 FT"],
    ["PAVING, DRAINS, WALLS", "-", "871.5 SF", "-"],
    ["ON-LOT IMPERVIOUS", "-", "3,559.5 SF   (35.16%)", "-"],
  ];
  let step = 0.282,
    b = t - 0.53 - step * rows.length;
  panel(x, t, w, b - 0.63, "SITE DATA", 0.253, 0.53);
  rows.forEach((row, i) => {
    let y = t - 0.53 - i * step;
    rule(x, y, w, dark, [4, 6, 7, 11, 14, 19].includes(i) ? 0.5 : 0.18);
    if (i === 6) book(x + 1.25, y - step / 2, row[0], 0.14);
    else T(x + 0.117, y - step / 2, row[0], 0.112);
    L(x + 2.5, y, x + 2.5, y - step, dark);
    if (row.length === 2) T(x + 2.62, y - step / 2, row[1], 0.114);
    else
      for (let j = 1; j < 4; j++) {
        let a = x + 2.5 + (j - 1) * 2.363;
        if (j > 1) L(a, y, a, y - step, dark);
        if (i === 6) book(a + 1.18, y - step / 2, row[j], 0.14);
        else center(a + 1.18, y - step / 2, row[j], 0.114);
      }
  });
  rule(x, b, w, dark);
  T(
    x + 0.13,
    b - 0.163,
    "* WIDTH IS 5 FT BELOW MINIMUM. HEIGHT IS FROM FFE.  SEE DESIGN BASIS.",
    0.105,
  );
  T(
    x + 0.13,
    b - 0.427,
    "FRONT STAIR POST 31.75 FT. REAR LANDING 42 FT. APRON IN R/W EXCLUDED (315 SF).",
    0.105,
  );
  return b;
}

// Detail 2 shares the GIS line, the foundation perimeter, roof edge and
// finished wall geometry with detail 1. Dimensions are perpendicular to
// the north line. The small slope is retained through the witness lines.
model("C-YARD-DTL", [22], () => {
  const [l, b, r, t] = nw;
  const tx = (x, y, s, h = 0.427, c = dark, u = 0) => mk(x, y, s, h, c, u, false);
  const X = (t) => atDepth(prop, 1, t);
  const limits = (t) => atDepth(yards, 1, t);
  ln(X(b), b, X(t), t, dark, 0.5);
  dash(limits(b), b, limits(85.8), 85.8, slate, 0.25, 1.06);
  dash(limits(85.8), 85.8, limits(92), 92, slate, 0.18, 0.84);
  const [xw, yw] = wallPoint,
    [xf, yf] = footPoint,
    [xe, ye] = eavePoint;
  const fstart = nwFoot[2] + structural.origin[1];
  const f2 = surface.earth.panels.find(([code, a]) => code === "F2" && a > 30);
  const f2x = f2[1] + structural.origin[0];
  const outline = [
    [l, yf],
    [xf, yf],
    [xf, b],
    [f2x, b],
    [f2x, fstart],
    [l, fstart],
  ];
  slab(outline, [248, 248, 248], slate);
  pattern(...P(l, fstart), xf - l, yf - fstart, 0.65, [184, 184, 184], 0.13);
  pattern(...P(f2x, b), xf - f2x, fstart - b, 0.65, [184, 184, 184], 0.13);
  path(
    [
      [l, yw],
      [xw, yw],
      [xw, b],
    ],
    dark,
    0.5,
  );
  path(
    [
      [l, yw - 1],
      [xw - 1, yw - 1],
      [xw - 1, b],
    ],
    dark,
    0.35,
  );
  breaks(
    [
      [l, ye],
      [xe, ye],
      [xe, b],
    ],
    dark,
    0.3,
    0.685,
  );
  const gutter = setback.gutters[1];
  const end = Math.max(...gutter.map((p) => p[0]));
  const back = Math.max(...gutter.map((p) => p[1]));
  breaks(
    [
      [l, back],
      [end, back],
      [end, ye],
    ],
    slate,
    0.18,
    0.419,
  );
  const { inside: drainL, outer: drainR } = drainLine(1, 82);
  rect(drainL, b, drainR - drainL, 86.04 - b, blue, [243, 246, 249], 0.28);
  for (let y = b + 0.04; y < 85.93; y += 0.25) ln(drainL + 0.128, y, drainR - 0.128, y, blue, 0.13);
  ln(drainL + 0.128, b, drainL + 0.128, 86.04, blue, 0.18);
  ln(drainR - 0.128, b, drainR - 0.128, 86.04, blue, 0.18);
  ln(drainL, 86.04, drainR, 86.04, white, 0.5);
  path(
    [
      [drainL - 0.09, 86.04],
      [drainL + 0.33, 86.04],
      [drainL + 0.397, 86.19],
      [drainL + 0.63, 85.89],
      [drainL + 0.7, 86.04],
      [drainR + 0.09, 86.04],
    ],
    blue,
    0.25,
  );
  function distance(point, y, title, dst) {
    const [len, nx, ny] = normal(point);
    assert.ok(Math.abs(len - dst) < 0.0001);
    const a = point[0] - ((y - point[1]) * ny) / nx;
    const c = a + len * nx,
      z = y + len * ny;
    ln(point[0] - 0.051 * ny, point[1] + 0.051 * nx, a - 0.24 * ny, y + 0.24 * nx, slate, 0.15);
    ln(a, y, c, z, slate, 0.2);
    for (const [i, j] of [
      [a, y],
      [c, z],
    ])
      ln(i - 0.204, j - 0.204, i + 0.204, j + 0.204, dark, 0.35);
    disk(...P(...point), 0.073, dark, dark, 0.25);
    mk((a + c) / 2, (y + z) / 2, fmt(len) + "'  " + title, 0.429, dark);
  }
  distance(eavePoint, 87.33, "EAVE", setback.offsets.EAVES[3]);
  distance(footPoint, 88.85, "F1W", setback.offsets.F1W[3]);
  distance(wallPoint, 90.37, "WALL", setback.offsets.WALL[3]);
  const y = 91.89;
  const j = limits(y),
    k = X(y);
  ln(j, y, k, y, slate, 0.2);
  for (const s of [j, k]) ln(s - 0.205, y - 0.205, s + 0.205, y + 0.205, dark, 0.35);
  mk((j + k) / 2, y, "7.50'  REQD.", 0.418);
  mk(63.33, 81.19, "F1W", 0.49);
  mk(f2x + 0.5, 77.92, "F2", 0.398);
  tx(63.722, 86.438, "T = 85.00", 0.414, slate);
  arr(63.712, 86.035, 63.712, 85.039, slate, 0.15, 0.369);
  tx(74.18, 81.13, "NORTH GIS LINE", 0.475, dark, 90);
  tx(69.931, 81.08, "SIDE DRAIN", 0.432, blue, 90);
  tx(71.15, 81.08, "VERIFY EASEMENT", 0.404, blue, 90);
  // Subdivision-code comparison only. The historic plat still controls.
  const [, nx, ny] = normal([drainR, 80]);
  const check = (t) => X(t) - 6 / nx;
  const yTest = 76.89,
    xTest = check(yTest);
  assert.ok(check(85.5) > drainR);
  dash(check(b), b, check(84.82), 84.82, blue, 0.18, 0.391);
  ln(xTest, yTest, xTest + 6 * nx, yTest + 6 * ny, blue, 0.18);
  for (const [a, c] of [
    [xTest, yTest],
    [xTest + 6 * nx, yTest + 6 * ny],
  ])
    ln(a - 0.184, c - 0.184, a + 0.184, c + 0.184, blue, 0.3);
  mk(xTest + 3 * nx, yTest + 3 * ny, "6.00'  TEST", 0.414, blue);
  tx(64.3, 91.86, "AT REAR", 0.424);
  tx(64.3, 91.13, "CORNER", 0.424);
  // Leader turns to the line before entering the crowded north strip.
  ln(71.23, 85.53, 69.474, 85.53, slate, 0.18);
  arr(69.474, 85.53, limits(85.09), 85.09, slate, 0.18, 0.366);
  tx(71.538, 86.211, "YARD LINE", 0.397);
  // The stakeout drawing is held to the field check below.
});
function cornerCheck(sheet) {
  const [x, y] = enlargedAt;
  const [l, b, r, t] = nw;
  const w = (r - l) / 4,
    h = (t - b) / 4;

  layer("G-VPORT", () =>
    sheet.viewport([x, y], w, h, {
      center: P((r + l) / 2, (t + b) / 2),
      ratio: 48,
      id: "civil-2-yard",
      frozenLayers: [
        ...buildingLayers,
        ...Object.keys(active).filter((k) => !active[k].includes(22)),
      ],
    }),
  );
  frame(x, y, w, h);
  notes(
    x + 0.03,
    y - 0.222,
    w - 0.062,
    [
      "GIS margins above 7.50 ft are 0.34 ft at the eave and 0.84 ft at F1W. No projection allowance used. Verify by survey.",
    ],
    0.106,
    0.1,
    false,
  );
  symbol(x + 0.44, 16.493, "2", "NORTH YARD", 'SCALE 1" = 4 FT', w - 0.439, "C-2");
}
function frontAndRear() {
  const x = 1.02,
    w = 4.014;
  const levels = [
    ["MAIN WALL", "WALL"],
    ["PORCH", "PORCH"],
    ["FOOTINGS", "ALL"],
    ["EAVE + GTR", "EAVES"],
    ["STAIRS *", "STEPS"],
  ];
  const b = schedule(
    x,
    23.118,
    w,
    "YARD OFFSETS   /   FEET",
    [1.68, 1.15, 1.15],
    [
      ["LIMIT", "FRONT", "REAR"],
      ["REQUIRED", "25.00", "20.00"],
      ...levels.map(([title, key]) => [
        title,
        fmt(setback.offsets[key][0]),
        fmt(setback.offsets[key][2]),
      ]),
    ],
    0.299,
    0.11,
    { left: [0], strong: [1], band: 0.448, title: 0.205 },
  );
  notes(
    x + 0.02,
    b - 0.192,
    w - 0.038,
    ["* Post cap and rear landing. Offsets normal to mapped lines. See detail 2 for north side."],
    0.108,
    0.12,
    false,
  );
}

function site(sheet) {
  view(sheet, 2);
  cornerCheck(sheet);
  frontAndRear();
  let x = 22.24,
    w = 9.59;
  let b = siteData() - 0.63;
  b = noteBox(
    x,
    b - 0.18,
    w,
    "SITE PLAN NOTES",
    [
      "Hold rakes within 18 in. of wall. Allow 6 in. for east and west gutters. Stop 3 in. short of rakes. Survey all projections. See C-5 and S-2.",
      "Keep the entrance clear of the two parking stalls. Coordinate risers, landings and door thresholds with B-1. Establish grades per C-3 before framing.",
      "Obtain a County right-of-way permit under Ordinance 2021-009. Apply County ROW Standards, Exhibit A. See section 2 on C-4 and plan 1 on C-7.",
    ],
    0.125,
    0.133,
  );
  const t = b - 0.19;
  panel(x, t, w, t - 5.92, "FEMA FLOOD ZONE MAP");
  floodMap(x + 0.18, t - 5.28, 6.4);
  T(x + 0.21, t - 5.59, "FEMA NFHL  /  COUNTY GIS  /  NORTH UP  /  N.T.S.", 0.11);
  const a = x + 6.84;
  T(a, t - 1.045, "MAP KEY", 0.154, dark, "left", "Book");
  rule(a, t - 1.21, 2.48, dark);
  for (let [i, [name, c]] of [
    ["SITE", floodKey.site],
    ["AE LIMIT", floodKey.ae],
    ["0.2% LIMIT", floodKey.shaded],
  ].entries()) {
    fill(a, t - 1.72 - 0.46 * i, 0.51, 0.28, ground);
    // The map fills the site; the limits are lines.
    if (name === "SITE") fill(a + 0.105, t - 1.66 - 0.46 * i, 0.3, 0.16, c);
    else rule(a + 0.06, t - 1.58 - 0.46 * i, 0.39, c, 0.53);
    T(a + 0.7, t - 1.58 - 0.46 * i, name, 0.111);
  }
  for (let [i, s] of [
    "FEMA FIRM",
    "EFF. 12/15/2022",
    "ZONE X",
    "MINIMAL HAZARD",
    "NO BFE ASSIGNED",
  ].entries())
    T(a, t - 3.25 - 0.376 * i, s, 0.124);
  noteBox(
    x,
    t - 6.11,
    w,
    "DRAINAGE NARRATIVE",
    [
      "Retain the raised slab fill behind the stems. Collect roof and yard runoff in two covered drains to Arno Street. Keep the exterior side paths and rear saddle open. Design tailwater EL 15.50 at the front line. See C-3 through C-7.",
    ],
    0.129,
    0.1,
    false,
  );
  // The house rows are building offsets, apart from the drain and lip line.
  const building = {
    WALL: "BLDG. WALL",
    "EAVE LIMIT": "BLDG. EAVE",
    "FRONT F1E": "BLDG. FTG. F1E",
    "REAR F1W": "BLDG. FTG. F1W",
  };
  const bottom = schedule(
    x,
    5.12,
    7.36,
    "SIDE CLEARANCES   /   FEET",
    [1.45, 1.38, 1.04, 1.12, 1.12],
    [
      ["LIMIT", "DEPTH", "NOMINAL", "S GIS", "N GIS"],
      ...setback.rows.map(([name, a, b, n, s, r], j) => [
        building[name] ?? name,
        a + " - " + b,
        j === 4 ? n.toFixed(3) : fmt(n),
        fmt(s),
        fmt(r),
      ]),
    ],
    0.311,
    0.114,
    { left: [0], strong: [4] },
  );
  const noteBottom = notes(
    x + 0.04,
    bottom - 0.242,
    7.31,
    [
      "County parcel lines skew " +
        fmt(setback.skew) +
        " ft across the depth. Values are perpendicular to each mapped side.",
      `Minimum building footing offset ${fmt(setback.offsets.ALL[3])} ft at the rear north corner. Margin over 7.50 ft is ${fmt(setback.clearance)} ft. Minimum eave offset ${fmt(setback.offsets.EAVES[3])} ft. Verify all projections.`,
    ],
    0.112,
    0.106,
    false,
  );
  notes(
    x + 0.04,
    noteBottom - 0.195,
    7.31,
    [
      `At T37 the north lip enters the yard by ${fmt(setback.yard[3] - setback.drainReserve)} ft. Gap to 6 ft test line is ${fmt(setback.drainReserve - 6, 3)} ft per 3-7-103(a). From T${fmt(surface.walls.north[0][0], 1)} to T20 the lip and its footing stay outside the strip, which is regraded only. Obtain County Engineer approval for work in drainage easements per 3-9-5.3(4)h.`,
    ],
    0.109,
    0.091,
    false,
  );
  assert.ok(noteBottom > 1.292);
  let a1 = 17.28,
    w1 = 4.67;
  let y = legend(
    a1,
    23.08,
    w1,
    [
      ["parcel", "PROPERTY LINE"],
      ["yard", "SETBACK"],
      ["pave", "DRIVEWAY"],
      ["swale", "DRAINAGE ROUTE"],
      ["W", "WATER"],
      ["SS", "SANITARY ROUTE"],
    ],
    0.46,
  );
  y = noteBox(
    a1,
    y - 0.19,
    w1,
    "OSTDS",
    [
      "CCU sewer is assumed. No lateral is mapped. Stop water and sewer at T33. See P-1. Electrical service per E-1.",
      "An onsite system needs plat-date eligibility under F.S. 381.0065(4)(i)2, soil profiles, wet season water level, nearby well locations and a permitted layout. FAC 62-6.008, Table I: 300 GPD for three bedrooms, 400 GPD for four.",
      "The rear flow path on C-6 occupies the soil test area. An onsite system requires a revised drainage layout.",
    ],
    0.126,
    0.171,
    false,
  );
  y = noteBox(
    a1,
    y - 0.19,
    w1,
    "UTILITY COORDINATION",
    [
      'CCU mapping shows a 4" water main in the frontage. Verify main depth, pressure and meter location. Tap by CCU.',
      "Both routes stop 33 ft from the front line. Reserve crossings between pads C5 and C6 for sewer and C7 and C8 for water. Sleeve F2P and F1E per 4 / S-11.",
    ],
    0.123,
    0.1,
    false,
  );
  const rest = noteBox(
    a1,
    y - 0.19,
    w1,
    "DESIGN BASIS",
    [
      "Survey. Lines and grades are from County GIS and 2018 LiDAR. A signed boundary and topographic survey tied to a NAVD 88 benchmark governs lines, grades and quantities.",
      "Lot status. A lawful nonconforming lot of record under 3-9-9(c), existing on Oct. 22, 1990, with 7.50 ft side yards per 3-9-5.3(2).",
      "Access. Single-family driveway per County ROW Standards III.B.1, 20 ft wide with 3 ft flares. The two stalls back onto Arno Street, as on the adjoining lots.",
      "Utilities. CCU water and sewer serve the lot. Culvert separation from the main on C-7. Main depth by pothole before the crossing.",
      "Outfall. The roadside swale drains south past S = -26 to the public system at tailwater EL 15.50.",
      "Soils. 1,500 psf gross bearing on natural material at EL 14.00. Fill under 3-5-478 and 3-5-479. Stormwater under the 3-5-113 single dwelling exception, existing flow preserved under 3-5-477.",
    ],
    0.119,
    0.134,
    true,
  );
  assert.ok(rest > 0.85, "Permit notes outside border");
}

// Line schedules use the same paper units as the border. Keep the reference
// lettering readable when the sheet is plotted at half size.
function schedule(x, t, w, title, widths, rows, step = 0.338, h = 0.116, opt = {}) {
  const band = opt.band ?? 0.51,
    b = t - band - rows.length * step;
  const split = [0];
  for (const s of widths) split.push(split.at(-1) + s);
  const col = split.map((s) => x + (w * s) / split.at(-1));
  panel(x, t, w, b, title, opt.title ?? 0.225, band);
  for (let l of col.slice(1, -1)) L(l, t - band, l, b, dark, 0.18);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.length, widths.length, title + " " + i);
    const high = opt.strong?.includes(i) || i === 0,
      yy = t - band - step * i;
    if (i) rule(x, yy, w, dark, i === 1 || opt.strong?.includes(i) ? 0.42 : 0.17);
    row.forEach((entry, j) => {
      const s = String(entry),
        f = high ? "Book" : "Sans",
        span = col[j + 1] - col[j],
        ts = Math.min(
          h * (high ? 1.07 : 1),
          (span - 0.12) / Math.max(0.1, measure(s, 1, high ? "Times New Roman" : "Arial")),
        );
      const pos =
        i && opt.left?.includes(j) ? "left" : i && opt.right?.includes(j) ? "right" : "center";
      if (ts < 0.09) console.warn("Narrow column", title, i, j, ts, s);
      T(
        pos === "left"
          ? col[j] + 0.105
          : pos === "right"
            ? col[j + 1] - 0.105
            : (col[j + 1] + col[j]) / 2,
        yy - step * 0.5,
        s,
        ts,
        high ? dark : opt.blue?.includes(j) ? blue : dark,
        pos,
        f,
      );
    });
  }
  return b;
}
function boxedNotes(x, t, w, b, title, body, h = 0.124, numbered = true) {
  const measureLines = (text, sz) => {
    const lines = [];
    let a = "";
    for (const word of text.toUpperCase().split(" ")) {
      let q = a ? a + " " + word : word;
      if (a && measure(q, sz) > w - 0.39 - (numbered ? 0.31 : 0)) {
        lines.push(a);
        a = word;
      } else a = q;
    }
    if (a) lines.push(a);
    return lines;
  };
  const bodyHeight = t - b - 0.93;
  let lines, count, gap;
  for (;;) {
    lines = body.map((s) => measureLines(s, h));
    count = lines.flat().length;
    gap = (bodyHeight - (count - 1) * h * 1.64) / Math.max(1, body.length - 1);
    if (gap >= 0.122 || h <= 0.1001) break;
    h -= 0.002;
  }
  if (gap < 0.025 || h < 0.104) console.warn("Notes fit", title, h, gap);
  const pitch =
    h * 1.64 +
    Math.max(0, Math.min(0.048, ((gap - 0.42) * (body.length - 1)) / Math.max(1, count - 1)));
  gap = Math.min(0.42, gap);
  let y = t - 0.733;
  panel(x, t, w, b, title, 0.227, 0.51);
  for (const [i, row] of lines.entries()) {
    if (numbered) T(x + 0.164, y, String(i + 1) + ".", h);
    for (let line of row) {
      T(x + (numbered ? 0.471 : 0.17), y, line, h);
      y -= pitch;
    }
    y += pitch - gap;
  }
  if (y + gap < b + 0.107) console.warn("Low note", title, y + gap - b);
  return b;
}
function prof3(x, t, w, side) {
  const s = surface.sections[side],
    south = side === "S";
  const top = t - 0.84,
    left = x + 1.15,
    H = 8,
    V = 1.25,
    bot = top - 4 / V;
  const X = (t) => left + (t + 6) / H,
    Y = (z) => bot + (z - 14) / V,
    end = X(95.5);
  const curve = (j, lo, hi) =>
    s.filter((a) => a[0] >= lo && a[0] <= hi).map((a) => [X(a[0]), Y(a[j])]);
  frame(x, bot - 0.55, w, t - bot + 0.55);
  book(x + w / 2, t - 0.27, (south ? "SOUTH" : "NORTH") + " SIDE DRAIN   /   PROFILE", 0.217);
  rule(x, t - 0.52, w, dark, 0.36);
  for (let z = 14; z <= 18; z++) {
    rule(left, Y(z), end - left, faint, 0.15);
    for (const a of [left - 0.23, end + 0.23]) center(a, Y(z), String(z), 0.105);
  }
  for (let j of [-6, 0, 10, 20, 25, 35, 47, 55, 65, 75, 83, 94, 95.5]) {
    L(X(j), bot, X(j), top, [0, 20, 25, 94, 95.5].includes(j) ? gray : faint, 0.14);
    if (j !== 94) center(X(j), bot - 0.18, String(j), 0.103);
  }
  box(left, bot, end - left, top - bot, dark, undefined, 0.28);
  dashPaper(curve(1, -6, 95.5), 0.12, 0.061, gray, 0.27);
  poly(curve(2, -6, 95.5), blue, 0.51);
  const wet = surface.drainage.wet[south ? 0 : 1];
  assert.equal(wet[130][0], 65);
  dashPaper(
    wet.map(([t, z]) => [X(t), Y(z)]),
    0.093,
    0.041,
    water,
    0.35,
  );
  poly(curve(3, 25, 95.5), dark, 0.42);
  poly(curve(4, 25, 95.5), slate, 0.22);
  for (const d of [25, 95.5]) L(X(d), Y(along(side, d)[2]), X(d), Y(along(side, d)[4]), dark, 0.25);
  for (let [a, b, v] of [
    [0.5, 19.5, "TURF"],
    [26, 93, "70.5 FT   /   GRATED SECTION"],
  ]) {
    let z = Y(17.59);
    L(X(a), z, X(b), z, slate, 0.2);
    for (let u of [a, b]) L(X(u) - 0.041, z - 0.044, X(u) + 0.041, z + 0.044, slate, 0.28);
    wrap((X(a) + X(b)) / 2, z, v, 0.111);
  }
  for (let d of [0, 20, 25, 47, 83, 94]) {
    const a = along(side, d),
      c = Y(a[2]);
    disk(X(d), c, 0.029, white, blue, 0.25);
    if (d !== 20) wrap(X(d) + (d === 94 ? -0.034 : 0), c - 0.2, fmt(a[2], 3), 0.102, blue);
  }
  wrap(X(12.24), Y(14.45), south ? "0.30%" : "0.26%", 0.103, blue);
  wrap(X(65), Y(14.55), "0.25%   TO STREET", 0.107, blue);
  wrap(X(62), Y(16.92), "OUTER CURB ABOVE GRATE", 0.102);
  pointer(X(60), Y(16.82), X(58), Y(16.52), slate, 0.09);
  const ground = along(side, 4)[1];
  pointer(X(3), Y(16.8), X(4), Y(ground), slate, 0.096);
  wrap(X(3), Y(16.96), "EX. GROUND", 0.103, slate);
  dashPaper(
    [
      [X(19), Y(14.43)],
      [X(23), Y(14.43)],
    ],
    0.093,
    0.041,
    water,
    0.35,
  );
  wrap(X(38.7), Y(14.43), "W.S.   25 YR / 5 MIN   C = 0.60   TW AT PL 15.50", 0.103, water);
  pointer(X(85), Y(16.79), X(88), Y(wet[176][1]), water, 0.088);
  wrap(X(85), Y(16.94), "W.S.  " + fmt(wet[176][1]), 0.105, water);
  T(
    left,
    bot - 0.394,
    "PROJECTED DEPTH FROM FRONT LINE (FT)      /      NEGATIVE DEPTH IN ARNO STREET R/W",
    0.099,
  );
  T(end, bot - 0.394, '1" = 8 FT H     /     1" = 1.25 FT V', 0.102, dark, "right");
  return bot - 0.55;
}
function grading(sheet) {
  view(sheet, 3);
  const x = 16.61,
    w = 15.19;
  let b = legend(
    x,
    23.07,
    w / 2,
    [
      ["grade", "FINISH GRADE / EXISTING BELOW"],
      ["proposed", "PROPOSED CONTOUR   /   0.25 FT"],
      ["swale", "SURFACE FLOW LINE  (FL)"],
      ["ridge", "BERM OR RETAINING EDGE"],
    ],
    0.415,
    "GRADING LEGEND",
  );
  legend(
    x + w / 2,
    23.07,
    w / 2,
    [
      ["parcel", "PROPERTY LINE  (PL)"],
      ["line", "EXISTING CONTOUR   /   0.25 FT"],
      ["flow", "DIRECTION OF SURFACE FLOW"],
      ["cut", "SECTION REFERENCE"],
    ],
    0.415,
    "PLAN LEGEND",
  );
  b = prof3(x, b - 0.177, w, "S");
  b = prof3(x, b - 0.177, w, "N");
  const cols = [0, 20, 25, 35, 47, 65, 83, 90, 94, 95.5];
  const line = (name, side, idx, prec = 2) => [
    name,
    ...cols.map((d) => (d < 25 && idx !== 2 ? "-" : fmt(along(side, d)[idx], prec))),
  ];
  let rows = [
    ["DEPTH  (FT)", ...cols],
    line("SOUTH   /   GRATE", "S", 3),
    line("SOUTH   /   INVERT", "S", 2, 3),
    line("NORTH   /   GRATE", "N", 3),
    line("NORTH   /   INVERT", "N", 2, 3),
    line("OUTER CURB   /   S", "S", 4),
    line("OUTER CURB   /   N", "N", 4),
  ];
  b = schedule(
    x,
    b - 0.176,
    w,
    "DRAIN ELEVATIONS   /   NAVD 88",
    [2.51, ...cols.map(() => 1.09)],
    rows,
    0.292,
    0.112,
    { left: [0] },
  );
  const cw = (w - 0.19) / 2;
  boxedNotes(
    x,
    b - 0.19,
    cw,
    0.93,
    "FINISH GRADING",
    [
      "FFE 18.50. Top of fill 17.83. Survey all corners, adjacent floors, breaks and receiving grades before construction. Verify every tie against the site NAVD 88 benchmark.",
      'Pitch rear lawn 6" in 10 ft. Side drains per FBC Residential R401.3. Fall to grates 8.9% at house, 10.7% at porch front. Landings fall 2% out. Walk falls 0.50% from step to break at T25, then 0.50% through turn to street line.',
      "Set the rear divide at depth 95.5 ft. The intercepting swale at 94 ft falls each way from the crown at station 37.50. Protect the lower landing at EL 15.94. Maintain both overflows and the rear flow path on C-6.",
      "From the southeast corner measure S north along the front line and T west at right angles. Match existing grade at S = 0 and S = 75 - 0.002 T. Hold all work inside surveyed lines. GR is grate, HP high point, ( ) existing.",
      "Provide a sealed channel and shoring design. Check the base, walls, grates, soil pressure, water, uplift and construction traffic. Allow 1 in. each side. The outer lip stands up to 1.78 ft above the cut. Design the stall edge wall, its return and the north lip for vehicle surcharge, saturated backfill, and footing sliding, overturning and bearing.",
      "Earth slopes 4H:1V or flatter unless noted.",
    ],
    0.126,
  );
  boxedNotes(
    x + cw + 0.19,
    b - 0.19,
    cw,
    0.93,
    "COLLECTION AND DISCHARGE",
    [
      "Outer face S = 6.125 and 68.875 ft at T20 to 37. Taper to S = 6.25 and 68.75 by T44. Hold to T95.5 and return to T103.5. Reduce clear width from 16 to 10 in. through taper.",
      "Route four eave leaders over splash pans to the marked grates at depths 35 and 83. Add the entry gable to the front leaders. Keep flow inside the lips. Confirm gutter, leader and grate intake ratings before fabrication.",
      "Grate from depth 25 to 95.5. Use a 5 ft open flume to a 16 in. flat turf bottom at 20. Keep this width to depth 10 and taper to a V at the front line. The north lip takes the outer 4 to 5 in. of the north bottom. See C-7. Sod both banks.",
      "Set the outer lip 0.20 ft above grate or higher to hold existing soil. Return it from depth 95.5 to the low at 103.50. Clean removable covers, flumes and leaders before storms. Repair displaced turf and joint leakage.",
      `Build the stall edge wall outside the drive edge at S = 10 from T0 to T25 and return it along T25 to the flume. Carry the north outer lip forward on the face line S = 68.875 from T20 to T${fmt(surface.walls.north[0][0], 1)}, top at the high-side grade. From T20 to T25 the outer side of the 16 in. clear lined flume retains the strip. See 3 on C-4.`,
    ],
    0.126,
  );
}

// C-4. Horizontal and vertical scales are feet per plotted inch. The ground
// model stops at each stem. A separate grade defines the contained pad.
const tile = 0.128,
  topFill = floor - 8 / 12;
d.patterns([
  {
    name: "SITE_EARTH",
    lines: [0, 90].flatMap((angle) =>
      [0.022, 0.064, 0.106].map((offset) => ({
        angle,
        base: angle === 0 ? [0, offset] : [tile + offset, 0],
        offset: [tile, tile],
        dashes: [tile, -tile],
      })),
    ),
  },
  {
    name: "CRUSHED_BASE",
    lines: [
      { angle: 0, base: [0, 0], offset: [0.054, 0.073], dashes: [0.022, -0.111, 0.015, -0.091] },
      {
        angle: 45,
        base: [0.045, 0.02],
        offset: [0.04, 0.069],
        dashes: [0.013, -0.125, 0.034, -0.08],
      },
      { angle: 115, base: [0.073, 0.025], offset: [0.07, 0.078], dashes: [0.029, -0.094] },
    ],
  },
  {
    name: "CAST_CONC",
    lines: [
      { angle: 0, base: [0, 0], offset: [0.1, 0.13], dashes: [0.066, -0.184] },
      { angle: 60, base: [0, 0], offset: [0.1625833, -0.0216025], dashes: [0.066, -0.184] },
      { angle: 120, base: [0.066, 0], offset: [0.0625833, -0.1516025], dashes: [0.066, -0.184] },
      {
        angle: 35,
        base: [0.054, 0.084],
        offset: [0.08, 0.075],
        dashes: [0.013, -0.064, 0.019, -0.1],
      },
    ],
  },
]);
const soilPattern = { name: "SITE_EARTH" },
  fillPattern = { spacing: 0.105, angle: 45 },
  cutPattern = { spacing: 0.081, angle: 135 },
  basePattern = { name: "CRUSHED_BASE" },
  concrete = { name: "CAST_CONC" };
function wrap(x, y, s, h = 0.114, c = dark, font = "Sans") {
  const w = measure(s, h, font === "Book" ? "Times New Roman" : "Arial") + 0.13;
  fill(x - w / 2, y - h * 0.915, w, h * 1.83, white);
  center(x, y, s, h, c, font);
}
function dashPaper(points, run = 0.14, gap = 0.063, c = slate, w = 0.25) {
  let on = true,
    left = run;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1],
      [u, v] = points[i],
      distance = Math.hypot(u - x, v - y);
    while (distance > 1e-8) {
      const a = Math.min(left, distance),
        xx = x + ((u - x) * a) / distance,
        yy = y + ((v - y) * a) / distance;
      if (on && a > 1e-6) L(x, y, xx, yy, c, w);
      left -= a;
      distance -= a;
      x = xx;
      y = yy;
      if (left < 1e-8) {
        on = !on;
        left = on ? run : gap;
      }
    }
  }
}
function cleanPts(points) {
  let v = [];
  for (let q of points) {
    if (v.length && Math.hypot(q[0] - v.at(-1)[0], q[1] - v.at(-1)[1]) < 1e-6) continue;
    if (v.length >= 2) {
      let [x, y] = v.at(-2),
        [u, z] = v.at(-1);
      if (Math.abs((u - x) * (q[1] - y) - (q[0] - x) * (z - y)) < 1e-9) v.pop();
    }
    v.push(q);
  }
  if (v.length > 2 && Math.hypot(v[0][0] - v.at(-1)[0], v[0][1] - v.at(-1)[1]) < 1e-6) v.pop();
  return v;
}
function material(points, pattern, color = gray, bg = white, weight = 0, edge = dark) {
  const coords = cleanPts(points);
  if (coords.length < 3 || area(coords) < 0.000002) return;
  if (bg) d.hatch(coords, { color: bg });
  if (pattern) d.hatch(coords, { pattern, color, lineweight: 0.13 });
  if (weight) poly(coords, edge, weight, true);
}
function interpolate(v, n, j) {
  const i = v.findIndex((p) => p[0] >= n - 1e-8);
  if (i === -1) return v.at(-1)[j];
  if (!i || Math.abs(n - v[i][0]) < 1e-8) return v[i][j];
  const a = v[i - 1],
    b = v[i];
  return a[j] + ((b[j] - a[j]) * (n - a[0])) / (b[0] - a[0]);
}
function sectionFrame(id, x, y, start, end, z0, z1, H, V, ss = 5, zstep = 1, grid = true) {
  const axis = surface.sections[id],
    X = (s) => x + (s - start) / H,
    Y = (z) => y + (z - z0) / V,
    at = (s, z) => [X(s), Y(z)],
    C = (s) => interpolate(axis, s, 1),
    F = (s) => interpolate(axis, s, 2);
  const right = X(end),
    top = Y(z1);
  const stations = (l, r) => [l, ...axis.map((p) => p[0]).filter((j) => j > l && j < r), r];
  const pts = (rows) => rows.map(([a, b]) => at(a, b));
  const stroke = (path, c = dark, w = 0.35) => poly(pts(path), c, w);
  const mark = (l, z, r, u, c = dark, w = 0.25) => L(...at(l, z), ...at(r, u), c, w);
  const hatch = (path, p, c, bg = white, weight = 0, edge = dark) =>
    material(pts(path), p, c, bg, weight, edge);
  const block = (l, b, r, t, p = concrete, c = gray, lw = 0.35, bg = [239, 239, 239]) =>
    hatch(
      [
        [l, b],
        [r, b],
        [r, t],
        [l, t],
      ],
      p,
      c,
      bg,
      lw,
    );
  const mask = (j, z, v, h = 0.114, c = dark, f = "Sans") => wrap(...at(j, z), v, h, c, f);
  const spot = (u, z, s, h = 0.113, c = dark) => label(...at(u, z), s, h, c);
  function leader(s, z, a, b, text, h = 0.117, c = dark, boxed = false) {
    const [x0, y0] = at(s, z),
      [x1, y1] = at(a, b),
      dir = Math.sign(x0 - x1) || 1;
    const lines = text.split("|"),
      wid = Math.max(...lines.map((r) => measure(r, h))) + 0.13;
    const shoulder = x1 + dir * (wid / 2 + 0.16);
    pointer(shoulder, y1, x0, y0, c, 0.117);
    L(shoulder, y1, shoulder - dir * 0.175, y1, c, 0.2);
    if (boxed) label(x1, y1, text, h, c);
    else
      for (let [i, s] of lines.entries())
        wrap(x1, y1 + ((lines.length - 1) / 2 - i) * h * 1.76, s, h, c);
  }
  function band(
    l,
    r,
    z,
    thick,
    pattern = concrete,
    color = gray,
    weight = 0.3,
    bg = [240, 240, 240],
  ) {
    let keys = stations(l, r);
    hatch(
      [
        ...keys.map((u) => [u, z(u)]),
        ...keys
          .slice()
          .reverse()
          .map((u) => [u, z(u) - thick]),
      ],
      pattern,
      color,
      bg,
      weight,
    );
  }
  // Mark every zero crossing before constructing contiguous polygons. The
  // quantity surface is the soil envelope below concrete and granular base.
  function soil(l, r, grade = F) {
    const seq = stations(l, r),
      a = [l];
    for (let j = 1; j < seq.length; j++) {
      const l = seq[j - 1],
        r = seq[j],
        p = grade(l) - C(l),
        q = grade(r) - C(r);
      if (p * q < -1e-12) a.push(l + ((r - l) * p) / (p - q));
      a.push(r);
    }
    const native = a.map((u) => [u, Math.min(C(u), grade(u))]);
    hatch([[l, z0], [r, z0], ...native.slice().reverse()], soilPattern, [178, 178, 178], white);
    let m = 0;
    while (m < a.length - 1) {
      let i = m;
      const sign = (j) => {
        let p = (a[j] + a[j + 1]) / 2,
          val = grade(p) - C(p);
        return Math.abs(val) < 1e-7 ? 0 : Math.sign(val);
      };
      const k = sign(i);
      while (
        i < a.length - 2 &&
        sign(i + 1) === k &&
        Math.abs(C(a[i + 1]) - grade(a[i + 1])) > 1e-7
      )
        i++;
      if (k !== 0) {
        const u = a.slice(m, i + 2);
        hatch(
          [...u.map((j) => [j, C(j)]), ...u.reverse().map((j) => [j, grade(j)])],
          k > 0 ? fillPattern : cutPattern,
          k > 0 ? [111, 125, 141] : [147, 147, 147],
          k > 0 ? [248, 250, 252] : [248, 248, 248],
        );
      }
      m = i + 1;
    }
  }
  function gridlines() {
    if (!grid) return;
    for (let j = Math.ceil(z0 / zstep - 1e-9) * zstep; j <= z1 + 0.001; j += zstep) {
      rule(x, Y(j), right - x, j % 2 === 0 ? [176, 176, 176] : [197, 197, 197], 0.13);
      for (let u of [x - 0.218, right + 0.218]) center(u, Y(j), String(j), 0.11);
    }
    for (let j = Math.ceil(start / ss) * ss; j <= end; j += ss) {
      L(X(j), y, X(j), top, j % 10 === 0 ? faint : [207, 207, 207], 0.13);
      center(X(j), y - 0.204, String(j), 0.106);
    }
    box(x, y, right - x, top - y, dark, undefined, 0.3);
  }
  function surf(l, r, grade = F, w = 0.5, c = dark) {
    poly(cleanPts(stations(l, r).map((s) => at(s, grade(s)))), c, w);
  }
  function old(l = start, r = end) {
    dashPaper(
      stations(l, r).map((s) => at(s, C(s))),
      0.136,
      0.054,
      slate,
      0.3,
    );
  }
  function pl(s, name, ceiling = z1) {
    L(X(s), y, X(s), Y(ceiling) + 0.115, dark, 0.35);
    wrap(X(s), Y(ceiling) + 0.247, name, 0.111);
  }
  function hdim(a, b, z, str, left = null, right = null, h = 0.114) {
    let y1 = Y(z),
      xx = X(a),
      u = X(b);
    L(xx, y1, u, y1, slate, 0.18);
    for (let [p, off] of [
      [xx, left],
      [u, right],
    ]) {
      if (off !== null) L(p, Y(off), p, y1 + 0.097 * Math.sign(z - off), slate, 0.15);
      L(p - 0.049, y1 - 0.052, p + 0.049, y1 + 0.052, dark, 0.35);
    }
    wrap((xx + u) / 2, y1, str, h);
  }
  function vdim(s, a, b, text, barA = null, barB = null, h = 0.109) {
    let lo = Y(a),
      hi = Y(b),
      u = X(s);
    L(u, lo, u, hi, slate, 0.18);
    for (let [v, ext] of [
      [lo, barA],
      [hi, barB],
    ]) {
      if (ext !== null) L(X(ext), v, u + 0.062 * Math.sign(s - ext), v, slate, 0.15);
      L(u - 0.067, v, u + 0.067, v, dark, 0.25);
    }
    const length = measure(text, h) + 0.11;
    if (length + 0.155 < hi - lo) {
      fill(u - 0.09, (lo + hi - length) / 2, 0.18, length, white);
      T(u, (lo + hi) / 2, text, h, dark, "center", "Sans", 90);
    } else wrap(u, (lo + hi) / 2, text, h);
  }
  function stem(a, dir, topZ, baseZ = null, small = false) {
    const porch = a === 35,
      m = a + dir * (porch ? 0.8 : 0.5);
    const bot = baseZ ?? structural.base;
    const key = porch ? "F2P" : a === 47 ? "F1E" : a === 83 ? "F1W" : "F2";
    const [b, t] = structural.footings[key];
    const half = porch ? 5 / 12 : structural.gradeBeam.stem / 24,
      z = bot + t / 12;
    block(m - b / 24, bot, m + b / 24, z, concrete, gray, 0.4);
    block(m - half, z, m + half, topZ, concrete, gray, 0.4);
    if (!small)
      for (const x of [m - 0.25, m + 0.25]) mark(x, bot + 0.28, x, topZ - 0.19, slate, 0.18);
  }
  function pavement(l, r, depth = 0.667) {
    if (depth > 0.34)
      band(l, r, (a) => F(a) - 4 / 12, depth - 4 / 12, basePattern, gray, 0.18, [231, 231, 231]);
    band(l, r, F, 4 / 12, concrete, gray, 0.25);
    surf(l, r, F, 0.5);
  }
  return {
    x,
    y,
    X,
    Y,
    at,
    pts,
    right,
    top,
    stations,
    C,
    F,
    stroke,
    mark,
    hatch,
    block,
    mask,
    spot,
    leader,
    band,
    soil,
    gridlines,
    surf,
    old,
    pl,
    hdim,
    vdim,
    stem,
    pavement,
  };
}
function legendSections(x, t, w) {
  const names = [
    "NATIVE SOIL",
    "SELECT FILL",
    "CUT TO FORMATION",
    "GRANULAR BASE",
    "CONCRETE / MASONRY",
    "EXISTING GROUND",
    "PROPOSED SURFACE",
  ];
  const pats = [soilPattern, fillPattern, cutPattern, basePattern, concrete];
  const b = t - 0.53 - 7 * 0.454;
  for (let [i, n] of names.entries()) {
    const y = t - 0.53 - 0.454 * (i + 0.5),
      a = x + 0.12;
    if (i) rule(x, y + 0.227, w, dark, 0.18);
    if (i < 5)
      material(
        [
          [a, y - 0.124],
          [a + 1.01, y - 0.124],
          [a + 1.01, y + 0.124],
          [a, y + 0.124],
        ],
        pats[i],
        i === 1 ? secondary : gray,
        white,
        0.18,
      );
    if (i === 5)
      dashPaper(
        [
          [a, y],
          [a + 1.01, y],
        ],
        0.136,
        0.054,
        slate,
        0.3,
      );
    if (i === 6) rule(a, y, 1.01, dark, 0.5);
    T(x + 1.37, y, n, 0.111);
  }
  panel(x, t, w, b, "SECTION KEY", 0.231, 0.53);
  return b;
}

function drawCollector(g, k, detail = false) {
  const [, e, inv, gr, top, outer] = along(k ? "N" : "S", 65);
  const a = drainLine(k, 65).axis - 0.5,
    b = a + 1;
  const { mark, block, hatch } = g;
  g.soil(a, b, () => inv - 0.5);
  block(a, inv - 0.5, b, inv - 1 / 6, basePattern, gray, 0.22, [243, 243, 243]);
  block(a, inv - 1 / 6, b, inv, null, gray, 0.3, [193, 201, 207]);
  block(a, inv, a + 1 / 12, k ? gr : top, null, gray, 0.31, [203, 211, 218]);
  block(b - 1 / 12, inv, b, k ? top : gr, null, gray, 0.31, [203, 211, 218]);
  block(a + 1 / 12, inv, b - 1 / 12, gr - 0.068, null, gray, 0.2, white);
  const z = surface.drainage.wet[k][130][1];
  assert.ok(z > inv && z < gr - 0.068);
  block(a + 0.085, inv, b - 0.085, z, null, water, 0, [221, 237, 248]);
  mark(a + 0.085, z, b - 0.085, z, water, 0.28);
  mark(a + 0.084, inv, b - 0.084, inv, blue, 0.39);
  for (let y of [gr, gr - 0.068]) mark(a, y, b, y, dark, 0.34);
  for (let j = 1; j <= 8; j++) mark(a + j / 9, gr - 0.068, a + j / 9, gr, slate, 0.22);
  mark(k ? b : a, outer, k ? b : a, top, dark, 0.39);
  if (detail) {
    mark(a + 0.19, z, b - 0.19, z, water, 0.26);
    mark(a + 0.34, z - 0.055, b - 0.34, z - 0.055, blue, 0.23);
    mark(a + 0.42, z - 0.11, b - 0.42, z - 0.11, blue, 0.2);
  }
}
function drivePipe(p, s, detail = false) {
  const inv = 14.41 + 0.003 * s,
    cy = inv + 0.5,
    pos = -3;
  function ell(b) {
    return Array.from({ length: 96 }, (_, i) => {
      let f = (i * Math.PI) / 48;
      return [pos + (0.75 + b) * Math.cos(f), cy + (0.5 + b) * Math.sin(f)];
    });
  }
  const wall = 2.5 / 12;
  p.hatch(ell(wall), concrete, gray, [234, 234, 234], 0.39, dark);
  p.hatch(ell(0), null, dark, white, 0.34, dark);
  if (detail) {
    const v = Math.acos(1 - 2 * 0.5),
      r = Array.from({ length: 51 }, (_, i) => {
        let a = -Math.PI / 2 - v + (2 * v * i) / 50;
        return [pos + 0.75 * Math.cos(a), cy + 0.5 * Math.sin(a)];
      });
    p.hatch(r, cutPattern, gray, [229, 229, 229], 0.2, slate);
    dashPaper([p.at(-4.35, inv + 0.5), p.at(-1.76, inv + 0.5)], 0.13, 0.044, blue, 0.28);
  }
  p.mark(pos, cy - 0.075, pos, cy + 0.075, blue, 0.22);
  p.mark(pos - 0.12, cy, pos + 0.12, cy, blue, 0.22);
}

function transverse() {
  const g = sectionFrame("A", 1.52, 17.33, 0, 75, 13, 21, 3, 1.5, 5),
    r = along("S", 65);
  const { X, Y, mask, spot, leader, hdim, vdim, mark, block } = g;
  g.soil(0, 6.25);
  g.soil(7.25, 9.5);
  g.soil(9.5, 65.5, () => topFill);
  g.soil(65.5, 67.75);
  g.soil(68.75, 75);
  g.gridlines();
  g.old();
  g.surf(0, 6.25);
  g.surf(7.25, 9.5);
  drawCollector(g, 0);
  g.surf(65.5, 67.75);
  g.surf(68.75, 75);
  drawCollector(g, 1);
  g.band(9.5, 65.5, () => floor - 4 / 12, 4 / 12, basePattern, gray, 0.18, [232, 232, 232]);
  g.band(9.5, 65.5, () => floor, 4 / 12, concrete, slate, 0.25, [246, 246, 246]);
  mark(9.5, 18.5, 65.5, 18.5, dark, 0.53);
  for (let [s, dir] of [
    [9.5, 1],
    [65.5, -1],
  ]) {
    g.stem(s, dir, 18.5);
    let edge = s + dir * 1;
    block(
      Math.min(s, edge),
      18.5,
      Math.max(s, edge),
      20.27,
      { angle: 45, spacing: 0.057 },
      slate,
      0.35,
      white,
    );
    for (let i = 0; i < 5; i++)
      mark(s, 18.77 + i * 0.31, s - dir * 0.115, 18.74 + i * 0.31, slate, 0.18);
    const X0 = X(s),
      y = Y(20.29);
    fill(X0 - 0.24, y - 0.035, 0.48, 0.082, white);
    poly(
      [
        [X0 - dir * 0.12, y],
        [X0 + dir * 0.026, y],
        [X0 + dir * 0.063, y + 0.089],
        [X0 + dir * 0.111, y - 0.089],
        [X0 + dir * 0.14, y],
        [X0 + dir * 0.29, y],
      ],
      dark,
      0.25,
    );
  }
  g.pl(0, "S = 0");
  g.pl(northTie(65), "N TIE");
  hdim(0, 9.5, 20.54, "9.50'", 20.23, 20.23);
  hdim(9.5, 65.5, 20.54, "56.00'   OUTSIDE OF WALLS", 20.23, 20.23, 0.12);
  hdim(65.5, northTie(65), 20.54, fmt(northTie(65) - 65.5) + "'", 20.23, 20.23);
  leader(9.5, 16.5, 6.15, 19.55, "16.50  FG");
  leader(65.5, 16.5, 68.91, 19.55, "16.50  FG");
  for (const k of [0, 1]) {
    const a = along(k ? "N" : "S", 65),
      t = a[6];
    leader(t, a[3], k ? 72.28 : 2.79, 18.3, "GR  " + fmt(a[3]));
    leader(t, a[2], k ? 71.6 : 3.4, 14.27, "INV  " + fmt(a[2], 3), 0.112, blue, true);
    mask(k ? 66.81 : 8.09, 16.99, "8.9%", 0.108);
    pointer(X(k ? 65.7 : 9.3), Y(16.65), X(t), Y(16.44), blue, 0.117);
  }
  leader(15.66, 18.34, 19.3, 19.61, '4" CONCRETE SLAB', 0.116);
  leader(24, 18.0, 28.45, 19.29, '4" GRANULAR BEDDING', 0.116);
  leader(50, topFill, 54.08, 19.33, "TOP OF FILL  17.83", 0.116);
  leader(65.08, 18.04, 60.27, 19.59, "STEM WALL", 0.116);
  spot(37.5, 19.3, "FINISH FLOOR    EL 18.50", 0.167);
  mask(35.0, 16.92, "COMPACTED SELECT FILL", 0.16, dark, "Book");
  mask(35.0, 16.53, "TEST IN LIFTS PER GEOTECHNICAL REPORT", 0.107);
  leader(22, g.C(22), 24, 14.35, "EXISTING GROUND", 0.117, dark, true);
  leader(65.34, 14.54, 59, 13.78, "F2   /   BASE EL 14.00", 0.113, dark, true);
  leader(9.86, 15.16, 15.03, 14.0, "SEE DETAIL 1 / C-4", 0.112, dark, true);
  for (let s of [15, 28, 43, 59]) vdim(s, g.C(s), topFill, fmt(topFill - g.C(s)) + "'");
  for (let s of [15, 28, 43, 59]) mask(s, g.C(s) - 0.37, "(" + fmt(g.C(s)) + ")", 0.105);
  symbol(
    1.63,
    16.545,
    "A",
    "SECTION A-A   /   BUILDING PAD",
    "SCALE   1\" = 3' HORIZ.     1\" = 1.5' VERT.     V.E. = 2",
    8.04,
    "C-4",
  );
  T(
    10.36,
    16.57,
    "LOOKING WEST AT T = 65 FT.   S = 0 AND 74.87 ARE GRADE TIES.   FOR YARDS SEE C-2.   ELEVATIONS IN FEET, NAVD 88.",
    0.113,
  );
  T(
    10.36,
    16.28,
    "DEPTHS AND HATCHES SHOW GROSS CHANGE FROM EXISTING GROUND.   SEE C-5 FOR STRIPPING, FOUNDATION DISPLACEMENT AND LIFTS.",
    0.106,
  );
  let b = legendSections(27.28, 23.03, 4.55);
  noteBox(
    27.28,
    b - 0.17,
    4.55,
    "PAD PREPARATION",
    [
      "Strip organic material. Verify bearing strata and groundwater by borings. Obtain fill approval, lift thickness, moisture limits and test frequency before placement.",
      "Stem and slab sections on S-5 and S-6. Verify bearing and engineered fill with the geotechnical engineer.",
    ],
    0.118,
    0.117,
    false,
  );
}

// The longitudinal cut uses a single scale, so that the house reads at its
// actual height and width. B-1 positions the cut through a sidelight and back door.
function buildingCut(g) {
  const { at, X, Y, mark, mask, block, stroke, band, hatch, stem } = g;
  const F = 18.5;
  const q = (l, b, r, t, bg = white, w = 0.3, c = dark) =>
    box(X(l), Y(b), X(r) - X(l), Y(t) - Y(b), c, bg, w);
  const solid = (a, b, u, v) => q(a, b, u, v, [93, 93, 93], 0.3);
  const porchZ = (t) => 18.14 + 0.02 * (t - 35);
  // Continuous fill under both slabs, retained by the exterior stems.
  band(35, 47, (t) => porchZ(t) - 4 / 12, 4 / 12, basePattern, gray, 0.18, [224, 224, 224]);
  band(35, 47, porchZ, 4 / 12, concrete, slate, 0.25);
  band(47, 83, () => F - 4 / 12, 4 / 12, basePattern, gray, 0.18, [224, 224, 224]);
  band(47, 83, () => F, 4 / 12, concrete, slate, 0.25);
  stem(35, 1, 18.14, null, true);
  stem(47, 1, 18.5, null, true);
  stem(83, -1, 18.5, null, true);
  mark(47, F, 83, F, dark, 0.5);
  // Four risers, three 12-inch treads. Retain the distinct upper and lower pads.
  function risers(left, dir, top, toe) {
    let r = (top - toe) / 4,
      ps = [[left, top]];
    for (let i = 1; i <= 4; i++) {
      ps.push([left + (i - 1) * dir, top - i * r]);
      if (i !== 4) ps.push([left + i * dir, top - i * r]);
    }
    const a = left + dir * 3;
    hatch(
      [...ps, [a, toe - 0.33], [a - dir * 0.62, toe - 0.33], [left, top - r - 0.56]],
      concrete,
      gray,
      [239, 239, 239],
      0.3,
    );
    stroke(ps, dark, 0.4);
    // Handrail in projection. Verify clearances and guard requirements separately.
    for (let [x, z] of [
      [left, top],
      [a, toe],
    ]) {
      q(x - 0.085, z, x + 0.085, z + 2.93, white, 0.2, slate);
    }
    stroke(
      [
        [left - dir * 0.39, top + 3],
        [left, top + 3],
        [a, toe + r + 3],
        [a + dir * 0.33, toe + r + 3],
      ],
      slate,
      0.25,
    );
    stroke(
      [
        [left, top + 2.88],
        [a, toe + r + 2.88],
      ],
      slate,
      0.18,
    );
    mark(a, toe + 2.7, a, toe + r + 3.0, slate, 0.2);
  }
  risers(35, -1, 18.14, 16.9);
  band(83, 87, (t) => 18.38 - 0.02 * (t - 83), 5 / 12, concrete, slate, 0.3);
  q(86.6 - 1 / 3, 15, 86.6 + 1 / 3, 18.31 - 5 / 12, [225, 225, 225], 0.3);
  block(85.6, 14, 87.6, 15, concrete, gray, 0.3);
  block(83 - 1 / 6, 17.31, 83 + 5 / 12, 18.38 - 5 / 12, concrete, gray, 0.25);
  const lowerF4 = 47 + structural.rearCross[1];
  block(lowerF4 - 1, 14, lowerF4 + 1, 15, concrete, gray, 0.3);
  block(lowerF4 - 1 / 3, 15, lowerF4 + 1 / 3, 16 - 4 / 12, concrete, gray, 0.25);
  risers(87, 1, 18.3, 16);
  q(86.69, 18.3, 86.87, 21.27, white, 0.2, slate);
  mark(83, 21.33, 86.77, 21.33, slate, 0.25);
  mark(83, 21.19, 86.77, 21.19, slate, 0.15);
  for (let t = 83.4; t < 86.6; t += 0.44) mark(t, 18.38 - (t - 83) * 0.02, t, 21.18, gray, 0.15);
  // Porch pier and rail are projected behind this cut, not load-bearing at s=40.
  q(35.11, 18.14, 36.49, 21.62, [238, 238, 238], 0.25, slate);
  for (let i = 1; i <= 10; i++) mark(35.11, 18.14 + i * 0.31, 36.49, 18.14 + i * 0.31, gray, 0.13);
  q(34.97, 21.62, 36.63, 21.98, white, 0.25);
  q(35.17, 21.98, 36.43, 22.18, white, 0.2);
  hatch(
    [
      [35.11, 22.18],
      [36.49, 22.18],
      [36.37, 26.87],
      [35.23, 26.87],
    ],
    null,
    gray,
    white,
    0.25,
  );
  for (let s of [-1, 1]) mark(35.8 + s * 0.38, 22.34, 35.8 + s * 0.18, 26.68, gray, 0.15);
  q(35.12, 26.69, 36.48, 27.15, white, 0.25);
  const seat = F + structural.wall.seat / 12;
  q(34.82, 27.15, 47, 27.34, [238, 238, 238], 0.25);
  solid(35.3, seat - 1, 36.3, seat);
  // x=30.50 crosses an entry sidelight and W3. The structural opening
  // continues across both sidelights. Over W3 the bottom foot is light infill.
  q(47.09, F, 47.49, F + 8, white, 0.25);
  for (const z of [F + 0.875, F + 3.75, F + 7.9]) mark(47.09, z, 47.49, z, dark, 0.25);
  solid(47 + 1 / 6, F + 8, 48 - 1 / 6, seat);
  for (let x of [47, 48]) mark(x, F + 8, x, seat, slate, 0.25);
  q(82.54, F, 82.88, F + 7, white, 0.25);
  q(82, F + 7, 83, F + 8, white, 0.25);
  mark(82, F + 7, 83, F + 8, slate, 0.18);
  solid(82 + 1 / 6, F + 8, 83 - 1 / 6, seat);
  for (let x of [82, 83]) mark(x, F + 8, x, seat, slate, 0.25);
  mark(82.4, F + 2.95, 82.96, F + 2.95, dark, 0.35);
  q(48, 27.5, 82, 27.63, [236, 236, 236], 0.25);
  q(35.3, seat, 82.84, seat + 3.5 / 12, [238, 238, 238], 0.25);
  q(71.8, 18.5, 75.15, 21.39, [246, 246, 246], 0.18, slate);
  q(71.52, 21.39, 75.47, 21.5, [239, 239, 239], 0.2, slate);
  q(72.15, 18.92, 74.84, 21.04, white, 0.13, gray);
  q(79.9, 18.5, 81.95, 21.39, [245, 245, 245], 0.18, slate);
  q(79.76, 21.39, 81.98, 21.5, white, 0.2);
  q(80.81, 23, 81.98, 27.37, white, 0.18, slate);
  q(81.15, 23.33, 81.74, 27.07, white, 0.13, gray);
  mark(48, F + 0.42, 71.8, F + 0.42, gray, 0.15);
  mark(75.15, F + 0.42, 79.9, F + 0.42, gray, 0.15);
  mask(54.8, 23.09, "FOYER", 0.121, dark, "Book");
  mask(66.2, 23.09, "KITCHEN", 0.121, dark, "Book");
  mask(41.77, 23.66, "PORCH", 0.117, dark, "Book");
  // Cut the roof at x=30.50 in B-1 coordinates. Entry roof runs east-west;
  // its sloping face meets the main 5.25:12 plane ahead of the 21 ft ridge.
  const ridge = 39.5,
    pitch = 5.25 / 12,
    eave = ridge - 25.5 * pitch,
    entry = 35.48 - ((35.48 - eave) * 2.5) / 11.54,
    meet = 59 - (ridge - entry) / pitch;
  // Background projection of chimney and the ridge of the cross-gable.
  hatch(
    [
      [61.5, ridge - 2.5 * pitch],
      [64, ridge - 5 * pitch],
      [64, 41.6],
      [61.5, 41.6],
    ],
    null,
    gray,
    [243, 243, 243],
    0.2,
    slate,
  );
  for (let z = 37.5; z < 41.6; z += 0.32)
    mark(Math.max(61.5, 59 + (ridge - z) / pitch), z, 64, z, gray, 0.13);
  q(61.32, 40.94, 64.18, 41.36, white, 0.18);
  q(61.22, 41.4, 64.28, 41.83, white, 0.25);
  stroke(
    [
      [33, entry],
      [33, 35.48],
      [59 - (39.5 - 35.48) / pitch, 35.48],
    ],
    slate,
    0.25,
  );
  for (let z = entry + 0.24; z < 35.41; z += 0.26)
    mark(33, z, 59 - (39.5 - z) / pitch, z, gray, 0.13);
  q(33, 27.6, 33.45, entry, [231, 231, 231], 0.3);
  q(33, 27.5, 35.58, 27.77, white, 0.2);
  // Roof and ceiling are a sectional envelope, without assigning truss webs.
  hatch(
    [
      [33, entry],
      [meet, entry],
      [59, ridge],
      [84.5, eave],
      [84.5, eave - 0.52],
      [59, ridge - 0.52],
      [meet, entry - 0.52],
      [33, entry - 0.52],
    ],
    { angle: 45, spacing: 0.057 },
    gray,
    [228, 228, 228],
    0.4,
  );
  stroke(
    [
      [33, entry + 0.1],
      [meet, entry + 0.1],
      [59, ridge + 0.1],
      [84.5, eave + 0.1],
    ],
    dark,
    0.25,
  );
  q(58.89, ridge - 0.1, 59.14, ridge + 0.23, white, 0.25);
  q(84.19, eave - 0.85, 84.52, eave + 0.05, [235, 235, 235], 0.25);
  q(83, 27.15, 84.52, 27.29, [234, 234, 234], 0.25);
  q(84.34, 27.15, 84.52, eave, white, 0.25);
  // The gable overframe and chase ride above the continuous main deck.
  mark(33.5, eave, meet, entry, slate, 0.3);
  mark(33.5, eave - 0.52, meet, entry - 0.52, slate, 0.2);
  for (let s = 36; s < meet - 0.6; s += 3.9)
    mark(s, eave + (s - 33.5) * pitch, s, entry - 0.52, gray, 0.15);
  g.vdim(78.3, 18.5, 27.5, "9.00' CLG.", null, null, 0.1);
  mask(57.98, 31.03, "ROOF SPACE", 0.119, slate, "Book");
  // Shingle slope mark at the main roof, referenced in profile.
  let z = ridge - (69 - 59) * pitch + 0.4;
  stroke(
    [
      [69, z],
      [75, z],
      [75, z - 2.625],
    ],
    slate,
    0.18,
  );
  mask(72, z + 0.88, "12", 0.103);
  mask(76.6, z - 1.38, "5.25", 0.103);
}
function longitudinal() {
  const g = sectionFrame("B", 1.52, 10.37, -25, 135, 12, 42, 6, 6, 5, 3);
  const { leader, hdim, mask, spot, mark, X, Y, old } = g;
  g.soil(-25, 21);
  g.soil(21, 32, (s) => g.F(s) - 4 / 12);
  g.soil(32, 35);
  g.soil(35, 47, (s) => 18.14 + (s - 35) * 0.02 - 8 / 12);
  g.soil(47, 83, () => topFill);
  g.soil(83, 90);
  g.soil(90, 93, (s) => g.F(s) - 4 / 12);
  g.soil(93, 135);
  g.gridlines();
  // Screen the grid within the house, retaining station control in the earth.
  g.hatch(
    [
      [33, 29],
      [35, 27.5],
      [35, 18.14],
      [47, 18.38],
      [47, 18.5],
      [83, 18.5],
      [83, 28.5],
      [59, 39.5],
      [46, 34],
      [33, 34],
    ],
    null,
    gray,
    white,
    0,
  );
  g.surf(-25, -15, g.C, 0.4);
  g.surf(-15, 21);
  g.pavement(21, 32, 4 / 12);
  g.surf(32, 35);
  g.surf(83, 90);
  g.pavement(90, 93, 4 / 12);
  g.surf(93, 135);
  g.old(-15, 125);
  buildingCut(g);
  g.pl(0, "FRONT PL");
  g.pl(135, "REAR PL");
  hdim(-25, 0, 39.63, "25' HALF R/W", 35.55, 38);
  hdim(0, 35, 39.63, "35.00' TO PORCH EDGE", 38, 36.17);
  hdim(83, 135, 39.63, "52.00' REAR YARD", 30.15, 38);
  hdim(93, 135, 36, "42.00'  CLEAR TO LOWER LANDING", 31.85, 35);
  // Extension and leader feet stop at the actual grade-break station.
  leader(-25, g.C(-25), -18.43, 29.25, "ARNO STREET|CROWN  " + fmt(g.C(-25)));
  leader(-15, g.C(-15), -14, 23.15, "PAVEMENT  " + fmt(g.C(-15)), 0.111);
  leader(-4.090909, 15.03, -7.45, 26.4, "R/W SWALE|15.03 FL", 0.113);
  leader(0, g.F(0), 5.55, 32.4, "FRONT TIE|" + fmt(g.F(0)) + " FG");
  leader(14, g.C(14), 13.9, 20.37, "EG", 0.107);
  leader(22, g.F(22), 16.8, 26.66, "ENTRY WALK|0.50%");
  leader(32, 16.9, 25.22, 22.54, "16.90  WALK", 0.114);
  leader(35, 18.14, 25.0, 30.48, "18.14 PORCH EDGE", 0.118);
  leader(47, 18.38, 42.33, 20.7, "18.38", 0.11, blue);
  spot(59, 20.88, "FFE  18.50", 0.135);
  pointer(X(59), Y(20.05), X(59), Y(18.5), dark, 0.11);
  leader(59, 39.5, 49.66, 40.72, "RIDGE  39.50", 0.115);
  leader(83, 18.38, 91.84, 32.35, "18.38  AT DOOR", 0.112);
  leader(87, 18.3, 95.68, 28.98, "18.30  LANDING", 0.112);
  leader(90, 16.0, 96.77, 25.55, "16.00  TOE", 0.117);
  leader(93, 15.94, 97.19, 22.53, "15.94  EDGE", 0.117);
  leader(95.5, g.F(95.5), 113.136, 29.82, "16.01 BERM|DIVIDE AT 95.5 FT", 0.119, blue);
  leader(105, g.F(105), 113.82, 21.71, "REAR RELIEF   /   C-6", 0.112);
  leader(125, g.F(125), 126.5, 25.55, "TIE AT 125 FT|" + fmt(g.F(125)) + " EG", 0.115);
  // Trace the support beneath the raised slabs in the true-scale view, too.
  leader(69, 16.95, 65.8, 13.53, "FILL   /   SEE A-A", 0.108, dark, true);
  leader(39, 16.85, 36.4, 13.53, "PORCH FILL", 0.106, dark, true);
  symbol(
    1.63,
    9.585,
    "B",
    "SECTION B-B   /   STREET TO REAR LOT LINE",
    "SCALE   1\" = 6' HORIZ. AND VERT.     TRUE PROPORTIONS",
    10.05,
    "C-4",
  );
  T(
    12.6,
    9.65,
    "LOOKING SOUTH AT S = 40 FT ON THE SITE GRID.   DEPTH FROM FRONT PL.   NEGATIVE STATIONS IN R/W.",
    0.112,
  );
  T(
    12.6,
    9.36,
    "SECTION THROUGH ENTRY SIDELIGHT AND REAR DOOR.   PORCH POST AND CHASE BEYOND.   SEE B-1, S-5 AND S-6.",
    0.106,
  );
  const x = 28.92,
    w = 2.91;
  let b = noteBox(
    x,
    15.78,
    w,
    "ENTRY LEVELS",
    [
      'Front porch falls 2% from the wall. Four equal rises of 3.72" connect to the walk.',
      'Rear landing falls 2% to the top step. Four rises of 6.90" connect to a 5 ft by 3 ft lower pad.',
      'Each flight has three 12" treads. Verify thresholds, nosings, landings, rails and guards per FBC Residential R311 and R312.',
    ],
    0.116,
    0.134,
    false,
  );
  let bottom = noteBox(
    x,
    b - 0.18,
    w,
    "FLOOR CHECK",
    [
      "R403.1.7.3 screen at B-B. FL 15.03 plus 1 ft and 2% of 87.09 ft gives EL 17.77. Confirm the approved inlet datum, run and top of foundation.",
    ],
    0.115,
    0.08,
    false,
  );
  assert.ok(bottom > 9);
}

function padDetail() {
  // Actual south half-section at s=0..14.5, depth 65 ft. Equal horizontal
  // and vertical scales preserve the slope, the wall reveal and fill thickness.
  const p = sectionFrame("A", 1.39, 2.04, 0, 14.5, 13.6, 22.25, 4 / 3, 4 / 3, 1, 1, false);
  const { at, X, Y, mark, block, mask, leader, hdim, vdim, hatch, stroke, spot } = p;
  p.soil(0, 6.25);
  p.soil(7.25, 9.5);
  p.soil(9.5, 14.5, () => topFill);
  p.old();
  p.surf(0, 6.25);
  p.surf(7.25, 9.5);
  drawCollector(p, 0, true);
  p.band(9.5, 14.5, () => floor - 4 / 12, 4 / 12, basePattern, gray, 0.25, [244, 244, 244]);
  p.band(9.5, 14.5, () => floor, 4 / 12, concrete, slate, 0.35, [247, 247, 247]);
  mark(9.5, 18.5, 14.5, 18.5, dark, 0.53);
  mark(10.16, 18.1667, 14.5, 18.1667, dark, 0.5);
  p.stem(9.5, 1, 18.5);
  // Exterior cut at the foundation line with broken wall above. Siding and
  // sill are schematic. No reinforcement or footing schedule is implied.
  block(9.5, 18.5, 10.5, 21.05, null, gray, 0.25, white);
  block(9.5 + 1 / 6, 18.5, 10.5 - 1 / 6, 21.05, { spacing: 0.073, angle: 45 }, gray, 0.35, white);
  for (let i = 1; i < 4; i++)
    mark(9.5 + 1 / 6, 18.5 + (i * 2) / 3, 10.5 - 1 / 6, 18.5 + (i * 2) / 3, slate, 0.15);
  mark(9.497, 18.5, 9.497, 21.05, dark, 0.25);
  mark(10.5, 18.5, 10.5, 21.05, dark, 0.25);
  for (let i = 0; i < 5; i++) {
    let z = 18.66 + i * 0.46;
    stroke(
      [
        [9.49, z],
        [9.37, z],
        [9.49, z + 0.46],
      ],
      slate,
      0.2,
    );
  }
  stroke(
    [
      [9.2, 21.05],
      [9.62, 21.05],
      [9.68, 21.18],
      [9.79, 20.92],
      [9.86, 21.05],
      [10.27, 21.05],
    ],
    dark,
    0.25,
  );
  // Match break at the right-hand drawing limit.
  stroke(
    [
      [14.5, 13.6],
      [14.5, 16.72],
      [14.37, 16.77],
      [14.63, 16.89],
      [14.5, 16.94],
      [14.5, 18.58],
    ],
    dark,
    0.25,
  );
  mark(0, 13.6, 14.5, 13.6, slate, 0.25);
  mark(0, 13.6, 0, 22.2, dark, 0.35);
  mask(0.13, 22.36, "S = 0", 0.114);
  mask(9.54, 22.36, "WALL", 0.114);
  for (const s of [6.25, 7.25, 9.5])
    mark(s, s === 9.5 ? 20.9 : 16.7, s, 21.96, [159, 159, 159], 0.15);
  hdim(0, 9.5, 21.92, "9.50'  GRID TO WALL", null, null, 0.126);
  hdim(0, 6.25, 21.44, "6.25'   /   RELIEF STRIP");
  hdim(6.25, 7.25, 21.44, '12"');
  hdim(7.25, 9.5, 21.44, "2.25'");
  for (let s = 0.12; s < 9.45; s += 0.196) {
    if (s > 6.19 && s < 7.37) continue;
    const z = p.F(s);
    mark(s, z, s - 0.062, z - 0.086, slate, 0.13);
  }
  leader(0.02, p.C(0), 1.18, 17.62, "MATCH EG|" + fmt(p.C(0)), 0.113);
  leader(5, p.F(5), 2.84, 16.84, "SOUTH FLOW LINE|" + fmt(p.F(5), 3), 0.113, blue);
  leader(6.25, 16.5, 4.21, 19.38, "OUTER LIP  16.50", 0.114);
  leader(6.75, 16.3, 4.18, 18.38, "GRATE  16.30", 0.117, blue, true);
  leader(9.5, 16.5, 7.84, 19.65, "16.50  FG", 0.115);
  leader(
    6.75,
    surface.drainage.wet[0][130][1],
    4.38,
    14.975,
    "W.S.  " + fmt(surface.drainage.wet[0][130][1]),
    0.109,
    water,
    true,
  );
  leader(
    6.75,
    along("S", 65)[2],
    4.16,
    14.28,
    "INV  " + fmt(along("S", 65)[2], 3),
    0.114,
    blue,
    true,
  );
  leader(4.1, p.C(4.1), 1.74, 15.98, "EXISTING GROUND", 0.107, dark);
  hdim(7.25, 8.5, 13.97, "1.25'", 14.59, 14.28, 0.111);
  leader(10.76, 14.62, 11.63, 14.28, "F2   /   BASE 14.00", 0.116, dark, true);
  leader(9.89, 16.38, 11.93, 15.46, "12 IN. STEM", 0.114, dark, true);
  leader(14.04, 18.35, 11.85, 20.92, '4" SLAB   /   EL 18.50', 0.12);
  leader(12.4, 18.16, 11.78, 20.09, "VAPOR RETARDER", 0.112);
  leader(10.85, 18.02, 11.82, 19.36, '4" BEDDING', 0.116);
  mask(12.4, 17.39, "SELECT FILL", 0.147, dark, "Book");
  mask(12.4, 16.99, "TOP EL 17.83", 0.109);
  vdim(8.75, 16.5, 18.5, "2.00' TO FFE", 9.45, 9.45, 0.113);
  vdim(13.69, p.C(13.69), topFill, fmt(topFill - p.C(13.69)) + "'", null, null, 0.112);
  pointer(...at(8.81, p.F(8.81) + 0.17), ...at(7.26, p.F(7.26) + 0.17), blue, 0.124);
  mask(8.05, 16.84, "8.9%", 0.109, blue);
  mask(3, 20.71, '10" CLEAR   /   0.25% TO FRONT', 0.116);
  mask(3, 20.32, "W.S.   /   25 YR ON C-3", 0.108);
  mask(3.2, 13.84, 'F2   36" x 18"   /   SEE C-5 AND S-10', 0.104);
  symbol(
    1.51,
    1.34,
    "1",
    "SOUTH COLLECTOR AND FOUNDATION AT A-A",
    'SCALE   3/4" = 1\'-0"     NO EXAGGERATION     /     CIVIL GRADES ONLY.   STRUCTURAL SECTION SCHEMATIC.',
    10.62,
    "C-4",
  );
}
function driveSections() {
  // The parked car bay occupies s=10..30. The apron is outside the lot
  // and is deliberately excluded from the quantities on C-3.
  const c = sectionFrame("C", 13.32, 6.26, 0, 75, 13.5, 18.5, 8, 2, 5, 1);
  c.soil(0, 10);
  c.soil(10, 30, (s) => c.F(s) - 8 / 12);
  c.soil(30, 75);
  c.gridlines();
  c.surf(0, 10 - wallT);
  c.pavement(10, 30, 8 / 12);
  c.surf(30, 75);
  c.old();
  edgeWalls(c, 15);
  c.pl(0, "S = 0");
  c.pl(northTie(15), "N TIE");
  c.hdim(10, 30, 18.07, "20.00'  PARKING", 16.98, 16.98);
  c.leader(20, c.F(20), 20.12, 17.31, fmt(c.F(20)) + "  PAVING", 0.111);
  for (const k of [0, 1]) {
    const [t, e, z, r, u, g, s] = along(k ? "N" : "S", 15);
    c.leader(s, z, k ? 63.4 : 7.2, 14.64, "FL " + fmt(z), 0.105, blue, true);
  }
  c.leader(9.6, 17.1, 4.6, 17.7, "STALL EDGE|WALL|3 ON C-4", 0.105);
  const nw = surface.walls.north.find(([t]) => t === 15);
  c.leader(nw[1] + lipT / 2, nw[3], 66, 17.7, "NORTH LIP|3 ON C-4", 0.105);
  c.leader(34, c.C(34), 40, 17.74, "EXISTING GROUND", 0.11);
  c.leader(51, c.F(51), 57.4, 17.38, "FINISH GRADE", 0.11);
  c.leader(25, 16.03, 33, 14.87, '4" SHELL BASE', 0.107, dark, true);
  c.leader(47, c.F(47), 51.2, 14.84, "CUT TO GRADE", 0.108, dark, true);
  symbol(
    13.4,
    5.551,
    "C",
    "SECTION C-C   /   FRONT YARD",
    "SCALE   1\" = 8' HORIZ.     1\" = 2' VERT.     V.E. = 4",
    6.3,
    "C-4",
  );
  T(20.0, 5.62, "LOOKING WEST AT DEPTH 15 FT.", 0.106);
  T(20.0, 5.35, "SITE GRID PER C-3.", 0.106);
  wallDetail();
  const p = sectionFrame("2", 13.32, 2.04, -25, 25, 13, 18, 4, 2, 5, 1);
  p.soil(-25, -15);
  p.soil(-15, 25, (t) => p.F(t) - 8 / 12);
  p.gridlines();
  p.surf(-25, -15, p.C, 0.35);
  p.pavement(-15, 25, 8 / 12);
  p.old(-15, 25);
  p.pl(0, "FRONT PL");

  drivePipe(p, 20);
  p.leader(-15, p.F(-15), -19.6, 17.31, "15.96  EOP", 0.111);
  p.leader(-5, p.F(-5), -9.6, 17.58, "16.70  GB", 0.111);
  p.leader(0, p.F(0), 3.71, 17.39, "16.74  PL", 0.111);
  p.leader(25, p.F(25), 21.2, 17.52, "16.865", 0.11);
  p.leader(-3, 14.47, -9.3, 13.88, "INV  14.470", 0.109, blue, true);
  p.leader(-2.35, 15.52, 3.91, 14.15, '12" x 18" RCP', 0.11, dark, true);
  p.leader(10, p.C(10), 13.42, 17.39, "EXISTING GRADE", 0.106);
  p.mask(-11.7, 16.63, "7.40%", 0.106);
  p.mask(-2.5, 17.18, "0.80%", 0.105);
  p.mask(7.5, 17, "0.50%", 0.107);
  p.mask(-19.76, 13.81, "ARNO STREET", 0.112);
  p.mask(15.35, 14.08, "BARREL SECTION AT S = 30 ON C-7", 0.112);
  symbol(
    13.4,
    1.248,
    "2",
    "DRIVEWAY PROFILE   /   STREET TO PARKING",
    "SCALE   1\" = 4' HORIZ.     1\" = 2' VERT.     V.E. = 2",
    8.81,
    "C-4",
  );
  T(22.76, 1.41, "AT S = 20 FT ON GRID.", 0.107);
  T(22.76, 1.14, "DEPTH FROM FRONT PL.", 0.107);
  const x = 26.56,
    w = 5.27;
  boxedNotes(
    x,
    8.91,
    w,
    5.14,
    "APPROACH GRADES",
    [
      "Meet the surveyed pavement. At station 20, climb 0.74 ft in the first 10 ft. Hold the last 5 ft at 0.80% to the front line.",
      "Carry 0.50% through the parking bay. Set the walk at EL 16.865 at the turn and rise 0.50% to the lower step at EL 16.90. GB denotes grade break.",
      "Survey the roadway crossfall and test vehicle clearance at both flares. Do not carry a drive slope across the yard to a side line.",
    ],
    0.119,
    false,
  );
  boxedNotes(
    x,
    4.95,
    w,
    0.84,
    "CULVERT CONTROL",
    [
      "Minimum cover over the " + fmt(road.pipe[1] - road.pipe[0]) + " ft culvert is at the north paving edge, station 30. See section F on C-7.",
      "Set the invert 0.50 ft below the swale flow line. Keep both ends free of sediment. Submit pipe wall, bell, bedding and loading.",
      'Locate the 4" water main before test pits. Obtain written CCU clearance and the County right-of-way permit before excavation.',
    ],
    0.119,
    false,
  );
}

// Walls at depth t: the stall edge wall at S = 10 with a 6 in. curb and its
// heel under the drive, and the north lip with its footing flush at the back
// of the stem and the toe under the swale.
const wallFooting = { width: 2, thick: 10 / 12, cover: 1, curb: 0.5, toe: 1 / 3 };
const lipFooting = { width: 16 / 12, thick: 8 / 12, cover: 1 };
function edgeWalls(c, t, bars = false) {
  const { block, mark, at } = c,
    { width, thick, cover, curb, toe } = wallFooting,
    f = 10 - wallT;
  const [, foot, drive] = surface.walls.stall.find((a) => a[0] === t);
  const ft = foot - cover;
  block(f - toe, ft - thick, f - toe + width, ft);
  block(f, ft, 10, drive + curb);
  const north = surface.walls.north.find((a) => a[0] === t);
  if (north) {
    const [, face, low, high] = north,
      nt = low - lipFooting.cover;
    block(face + lipT - lipFooting.width, nt - lipFooting.thick, face + lipT, nt);
    block(face, nt, face + lipT, high);
  }
  if (bars) {
    const m = f + wallT / 2;
    c.stroke(
      [
        [m, drive + curb - 0.17],
        [m, ft - thick + 0.25],
        [f - toe + width - 0.25, ft - thick + 0.25],
      ],
      dark,
      0.3,
    );
    for (const z of [ft + 0.5, drive - 0.15]) disk(...at(m - 0.13, z), 0.028, dark, dark, 0.2);
    for (const u of [f - toe + 0.3, f - toe + 1, f - toe + width - 0.3])
      disk(...at(u, ft - thick + 0.37), 0.028, dark, dark, 0.2);
    mark(10, drive - 0.67, 10, drive, dark, 0.5);
  }
  return { foot, drive, ft, f };
}
// Detail 3: equal scales so the 4H:1V bank and the wall reveal read true.
function wallDetail() {
  const l = 6.1,
    r = 12.9,
    z0 = 12.9;
  const c = sectionFrame("C", 23.05, 5.6, l, r, z0, 17.6, 2, 2, 1, 1, false);
  const { leader, vdim, hdim, hatch, stations, F } = c;
  const earth = (a, b, top) =>
    hatch(
      [[a, z0], [b, z0], ...stations(a, b).reverse().map((u) => [u, top(u)])],
      soilPattern,
      [178, 178, 178],
      white,
    );
  earth(l, 10 - wallT, F);
  earth(10 - wallT, r, (u) => Math.min(F(u), c.F(10) - 8 / 12));
  c.surf(l, 10 - wallT);
  c.pavement(10, r, 8 / 12);
  const { foot, drive, ft, f } = edgeWalls(c, 15, true);
  const { width, thick, curb, toe } = wallFooting;
  const [, , fl, , , , sw] = along("S", 15);
  leader(f + wallT / 2, drive + curb, 7.9, 17.52, '8" WALL, 6" CURB|TW ' + fmt(drive + curb), 0.098);
  leader(f, foot, 7.5, 16.98, "GRADE  " + fmt(foot), 0.098);
  leader(8.4, foot - 0.22, 7.3, 16.2, "SOD 4H:1V", 0.098, blue);
  leader(sw, fl, 7.0, 14.55, "FL " + fmt(fl), 0.098, blue, true);
  leader(f - toe + 0.1, ft - thick / 2, 7.6, 13.55, '24" x 10" FTG|3 #4 CONT.', 0.098);
  leader(11.2, drive, 11.95, 17.45, "DRIVE  " + fmt(drive), 0.098);
  leader(10, drive - 0.45, 11.95, 15.7, '1/2" EXP. JT.', 0.098);
  leader(f + wallT / 2 + 0.05, ft + 1.2, 11.95, 14.95, '#4 @ 12" VERT.|2 #4 HORIZ.', 0.098);
  vdim(8.75, foot, drive, fmt(drive - foot) + "'", f, f, 0.095);
  vdim(8.75, ft, foot, '12"', f - toe, null, 0.095);
  hdim(f - toe, f - toe + width, 13.15, "2'-0\"", ft - thick, ft - thick, 0.095);
  symbol(23.12, 4.92, "3", "EDGE WALLS", 'SCALE  1/2" = 1\'-0"', 3.25, "C-4");
  const held = surface.walls.stall.filter(([t]) => t < 25).map(([, f, z]) => z - f);
  const lip = surface.walls.north.filter(([t]) => t <= 20).map(([, , lo, hi]) => hi - lo);
  const range = (v) => fmt(Math.min(...v)) + " TO " + fmt(Math.max(...v));
  const notes = [
    "STALL EDGE WALL AT DEPTH 15. RETAINED",
    "HEIGHT " + range(held) + " FT, T0 TO T25, PLUS",
    "6 IN. CURB. RETURN: SAME BODY, NO CURB.",
    "NORTH LIP: BACK OF STEM AT S 68.875.",
    '6" STEM ON 16" x 8" FTG FLUSH AT BACK,',
    '10" TOE UNDER SWALE. #4 @ 12" VERT. WITH',
    "90 DEG. HOOK INTO TOE, 2 #4 CONT. TOP AT",
    "HIGH-SIDE GRADE. RETAINED HEIGHT",
    range(lip) + " FT, T" + fmt(surface.walls.north[0][0], 1) + " TO T20.",
    "ENDS AT T20 ON THE FLUME'S OUTER SIDE.",
  ];
  assert.ok(Math.max(...surface.walls.north.map(([t]) => t)) === 20);
  notes.forEach((row, i) => T(23.17, 9.95 - i * 0.19, row, 0.098));
}

function sections() {
  transverse();
  longitudinal();
  padDetail();
  driveSections();
}

// C-5. Same site origin as the grading plan. The two sets of markers are
// proposed explorations and representative density locations, never field data.
const padMark = (x, y, s, h = 0.465, c = dark, r = 0, mask = true) => mk(x, y, s, h, c, r, mask);
function padDim(a, b, t, txt, vert = false, end = null) {
  const f = (u, v) => (vert ? [v, u] : [u, v]);
  ln(...f(a, t), ...f(b, t), slate, 0.18);
  for (let i of [a, b]) {
    ln(...f(i - 0.22, t - 0.22), ...f(i + 0.22, t + 0.22), dark, 0.33);
    if (end !== null) ln(...f(i, t + 0.35 * Math.sign(t - end)), ...f(i, end), gray, 0.15);
  }
  padMark(...f((a + b) / 2, t), txt, 0.482, slate, vert ? 90 : 0);
}
function padCall(s, t, u, v, name, c = dark, h = 0.47) {
  const dir = Math.sign(s - u) || 1,
    end = u + dir * (measure(name, h) * 0.5 + 1.02);
  arr(end, v, s, t, c, 0.2, 0.52);
  ln(end, v, end - dir * 0.67, v, c, 0.19);
  padMark(u, v, name, h, c);
}
function boring(s, t, id, side = 1) {
  disk(...P(s, t), 0.54, white, dark, 0.34);
  for (const a of [0, Math.PI]) {
    const pts = [P(s, t)];
    for (let j = 0; j <= 8; j++)
      pts.push(
        P(s + 0.52 * Math.cos(a + (j * Math.PI) / 16), t + 0.52 * Math.sin(a + (j * Math.PI) / 16)),
      );
    d.hatch(pts, { color: dark });
  }
  ln(s - 0.81, t, s + 0.81, t, dark, 0.2);
  ln(s, t - 0.81, s, t + 0.81, dark, 0.2);
  padMark(s + side * 1.73, t, id, 0.54);
}
function samplePoint(s, t, id) {
  const d1 = 0.56;
  path(
    [
      [s, t + d1],
      [s + d1, t],
      [s, t - d1],
      [s - d1, t],
    ],
    blue,
    0.32,
    true,
  );
  disk(...P(s, t), 0.1, blue, blue);
  padMark(s + 1.58, t, id, 0.5, blue);
}
d.leaderStyle({name:"PAD DIM NOTE",textStyle:"Sans",textHeight:0.475,arrowSize:0.525,landing:0.68,gap:0.24,scale:1});
model("C-PAD-CNTL", [5], () => {
  for (let n of [0, 1]) ln(atDepth(prop, n, 27), 27, atDepth(prop, n, 95), 95, dark, 0.45);
  for (let s of [6, 68]) {
    drainPlan(s === 6 ? 0 : 1, 27, 95, [243, 246, 248]);
    for (let t of [41, 62, 86]) {
      const sc = s === 6 ? "S" : "N";
      arr(along(sc, t + 3)[6], t + 3, along(sc, t - 3)[6], t - 3, blue, 0.33, 0.63);
    }
  }
  for (let s of [5, 70]) dash(s, s === 5 ? 31 : 34, s, 95, secondary, 0.28, 1.2);
  // F1E is wide across the lot depth only. Locate every joint from the civil takeoff.
  for (const [code, u, v, r, t] of fillData.panels) {
    if (code === "F3") continue;
    const [a, b, w, h] = [u + structural.origin[0], v + structural.origin[1], r - u, t - v];
    rect(a, b, w, h, [233, 233, 233], [240, 240, 240], 0.13);
    pattern(...P(a, b), w, h, 0.76, [187, 187, 187], 0.13);
  }
  for (const pts of fillData.piers) {
    slab(pts.slice(0, -1), [220, 220, 220], slate);
  }
  for (let r of fillData.footprint) path(r.slice(0, -1), slate, 0.39, true);
  for (let r of fillData.walls) path(r.slice(0, -1), dark, 0.47, true);
  for (let t of [47, 83]) ln(9.5, t, 65.5, t, dark, 0.39);
  for (let s of [9.5, 65.5]) ln(s, 35, s, 83, dark, 0.39);
  for (let x of structural.piers) rect(9.5 + x - 0.5, 35.3, 1, 1, dark, [193, 193, 193], 0.28);
  for (let s of [9.5 + 56 / 3, 9.5 + 112 / 3]) dash(s, 51.25, s, 80, gray, 0.22, 1.1);
  dash(11.5, 65, 63.5, 65, gray, 0.22, 1.1);
  dash(37.5, 37, 37.5, 43.75, gray, 0.22, 1.1);
  for (const [depth, p] of surface.fillContours)
    path(
      p,
      depth === 2 ? blue : depth === 3 ? secondary : [143, 158, 176],
      depth === 2 ? 0.41 : depth === 3 ? 0.31 : 0.19,
    );
  for (const [id, s, t] of fillData.tests) boring(s, t, id, s > 50 ? -1 : 1);
  for (const [id, s, t] of fillData.samples) samplePoint(s, t, id);
  for (const [s, t, txt] of [
    [24, 47.5, "F1E"],
    [51, 47.5, "F1E"],
    [24, 82.5, "F1W"],
    [51, 82.5, "F1W"],
    [10, 61, "F2"],
    [65, 61, "F2"],
  ])
    padMark(s, t, txt, 0.51);
  // Identify the strip between individual post pads. Keep the full post outlines.
  for (const [i,j] of [[2,3],[4,5]]) {
    const bay = 9.5 + (structural.piers[i] + structural.piers[j]) / 2 - (i === 4 ? 0.63 : 0);
    d.leader(["F2P"], {id:"pad-front-strip-"+i,style:"PAD DIM NOTE",
      at:P(bay - 1.9,32.98), to:P(bay,35.8-structural.footings.F2P[0]/24),
      side:"left",color:dark});
  }
  for (const [s, t, txt] of [
    [atDepth(prop, 0, 61), 61, "SOUTH GIS LINE"],
    [atDepth(prop, 1, 61), 61, "NORTH GIS LINE"],
    [3.15, 57, "EXTERIOR RELIEF"],
    [71.87, 57, "EXTERIOR RELIEF"],
    [6.75, 71, "SOUTH DRAIN"],
    [68.25, 71, "NORTH DRAIN"],
  ])
    padMark(s, t, txt, 0.465, s < 1 || s > 74 ? dark : blue, 90);
  padDim(atDepth(prop, 0, 85), 8.5, 95.8, fmt(atDepth(prop, 0, 85) * -1 + 8.5) + "'", false, 85.15);
  padDim(8.5, 66.5, 95.8, "58.00'   /   FOOTING LIMITS", false, 85.15);
  padDim(66.5, atDepth(prop, 1, 85), 95.8, fmt(atDepth(prop, 1, 85) - 66.5) + "'", false, 85.15);
  padDim(9.5, 65.5, 31.24, "56.00'  OUTSIDE WALLS", false, 34.22);
  padDim(atDepth(prop, 0, 35), 9.5, 31.24, fmt(9.5 - atDepth(prop, 0, 35)) + "'", false, 34.22);
  padDim(65.5, atDepth(prop, 1, 35), 31.24, fmt(atDepth(prop, 1, 35) - 65.5) + "'", false, 34.22);
  padDim(35, 47, 2, "12.00'", true, 8.25);
  padDim(47, 83, 2, "36.00'", true, 7.24);
  padDim(34.05, 43.75, 73, "9.70'", true, 67.3);
  padDim(43.75, 51.25, 73, "7.50'", true, 67.3);
  padDim(51.25, 80, 73, "28.75'", true, 67.3);
  padDim(80, 85, 73, "5.00'", true, 67.3);
  for (let n of [0, 1]) padMark(atDepth(prop, n, 85), 97.5, "AT T = 85", 0.44);
  // Locate the actual ends of the rear strip. Both side collectors are
  // straight here. Compare the profile gap to the footprint polygon minimum.
  const yRear = [nwFoot[2], nwFoot[4]].map(t => t + structural.origin[1]);
  for (const k of [0, 1]) {
    const end = nwFoot[1 + k * 2] + structural.origin[0];
    const gap = Math.min(...yRear.map(t => Math.abs(inside(k,t) - end)));
    assert.ok(Math.abs(gap - setback.drainGaps.F1W) < 1e-6);
    const msg = Number((12 * gap).toFixed(2)) + '" CLEAR TO DRAIN   /   SHORE';
    d.leader([msg], {id:"pad-rear-gap-" + (k ? "N" : "S"), style:"PAD DIM NOTE",
      at:P(k ? 62.35 : 12.65, 88.3), to:P(end, yRear[1]),
      side:k ? "left" : "right", color:dark});
  }
  padCall(38.875, 86.6, 32.2, 89.1, "F4   /   STOOP");
  padCall(43.875, 85.3, 50.25, 87.04, "0.60' F1W TO F4");
  padCall(43.875, 47 + structural.rearCross[1], 50, 92.48, "F4   /   TOE");
  padCall(9.87, 34.25, 17.6, 32.95, "F3   /   TYP. AT EIGHT POSTS");
  padCall(61, 33.0, 58.87, 32.06, "T33", water);
  const ec=9.5+services.meter[0];
  ln(ec-.54,33,ec+.54,33,dark,.32);ln(ec,33,ec,33.87,dark,.3);
  padMark(ec+1.15,32.65,"EC1",.42,dark);
  for (let {
    id,
    stop: [sx, ty],
  } of structural.services) {
    const c = id === "W" ? water : brick;
    ln(sx, ty - 0.9, sx, ty, c, 0.3);
    ln(sx - 0.54, ty, sx + 0.54, ty, c, 0.32);
    padMark(sx + 1.04, ty - 0.35, id, 0.42, c);
  }
  padMark(37.5, 59.7, "HOUSE   /   TOP OF FILL 17.83", 0.6, dark);
  padMark(37.5, 58.48, '4" SLAB AND 4" BEDDING', 0.457, slate);
  padMark(37.5, 69.96, "TEST AT EACH LIFT", 0.583, dark);
  padMark(37.5, 68.82, "SIX ZONES BELOW ENCLOSED SLAB", 0.446, slate);
  padMark(37.5, 42.0, "PORCH   /   TWO ZONES", 0.536, dark);
  padMark(37.5, 40.67, "2% FALL TO FRONT", 0.44, slate);
  padMark(16.7, 92.45, "DEPTH OF FILL   /   SEE A ON C-4", 0.445, slate);
  padMark(37.5, 28.9, "FRONT   /   ARNO STREET", 0.573);
  for (const [z, pts] of surface.fillContours) {
    let lens = pts
      .slice(1)
      .reduce((a, [xx, yy], j) => a + Math.hypot(xx - pts[j][0], yy - pts[j][1]), 0);
    if (lens < 5) continue;
    for (const f of [0.48, 0.82, 0.18, 0.68, 0.33]) {
      let [xx, yy] = pts[Math.round((pts.length - 1) * f)];
      if (
        xx < 12 ||
        xx > 63 ||
        yy > 79 ||
        yy < 38 ||
        (yy > 43.0 && yy < 51.99) ||
        (xx > 28 && xx < 47 && (yy < 44 || (yy > 57 && yy < 71)))
      )
        continue;
      if (
        [...fillData.samples, ...fillData.tests].some(
          ([, a, b]) => Math.hypot(xx - a, yy - b) < 4.0,
        )
      )
        continue;
      padMark(xx, yy, fmt(z, 1) + "'", 0.441, z === 2 ? blue : secondary);
      break;
    }
  }
});
function fillPlan(sheet) {
  const X0 = 1.4,
    Y0 = 4.41,
    sz = 4;
  layer("G-VPORT", () =>
    sheet.viewport([X0 - 0.78, Y0 - 0.3], 75 / sz + 1.56, 18.67, {
      center: P(37.5, 26 + (18.67 / 2 - 0.3) * sz),
      ratio: 12 * sz,
      id: "civil-5",
      frozenLayers: [
        ...buildingLayers,
        ...Object.keys(active).filter((k) => !active[k].includes(5)),
      ],
    }),
  );
  symbol(
    1.51,
    3.717,
    "1",
    "FOUNDATION GRADING AND TEST LOCATIONS",
    'SCALE   1" = 4 FT      /      TEST LOCATIONS ARE PROPOSED',
    9.91,
    "C-5",
  );
  scale(12.1, 3.58, 4);
  put("PLAN NORTH", 18.9, 3.582, 0, 0.603);
  const x = 20.98,
    w = 10.98;
  let b = schedule(
    x,
    23.08,
    w,
    "PLACEMENT CHECKS   /   FEET",
    [1, 1, 1, 1.24, 1.26, 1.22, 1.1],
    [
      ["TEST", "S", "DEPTH", "EG", "STRIPPED", "TOP FILL", "FILL"],
      ...fillData.samples.map(([id, s, t, e, z, depth]) => [
        id,
        fmt(s, 1),
        fmt(t, 1),
        fmt(e),
        fmt(e - 0.5),
        fmt(z),
        fmt(depth),
      ]),
    ],
    0.306,
    0.116,
    { blue: [6] },
  );
  const wanted = ["house", "porch", "drive", "walk", "steps", "channel", "yard", "site"];
  const names = ["HOUSE", "PORCH", "PARKING", "WALKS", "STEPS", "DRAINS", "YARD", "TOTAL"];
  b = schedule(
    x,
    b - 0.182,
    w,
    "EARTHWORK BY STAGE   /   IN-PLACE CUBIC YARDS",
    [1.56, 1.09, 1.1, 1.13, 1.11, 1.14, 1.16],
    [
      ["AREA", "STRIP", "CUT", "CONC.", "FILL", "RETURN", "NET"],
      ...wanted.map((n, i) => [
        names[i],
        ...["strip", "cut", "displ", "fill", "soil", "net"].map((k) =>
          fmt(fillData.stages[n][k], 1),
        ),
      ]),
    ],
    0.308,
    0.114,
    { left: [0], strong: [8] },
  );
  b = schedule(
    x,
    b - 0.182,
    w,
    "EFFECT OF STRIPPING DEPTH",
    [1.14, 1.45, 1.34, 1.47, 1.5],
    [
      ["STRIP", "LOW EG *", "PAD CY", "MAX FILL", "NET CY"],
      ...surface.strip.map(([s, e, r, c, p, sf, f]) => [
        s + " IN",
        fmt(e),
        fmt(p, 1),
        fmt(f) + " FT",
        fmt(c, 1),
      ]),
    ],
    0.306,
    0.116,
  );
  b = boxedNotes(
    x,
    b - 0.18,
    w,
    9.54,
    "QUANTITY BASIS",
    [
      "Strip 6 in. over disturbed ground. Return 4 in. of suitable topsoil under sod. Separate mineral cut from organics. FILL excludes footing and stem displacement. NET equals FILL less CUT. Totals use unrounded values.",
      "Allow " +
        fmt(fillData.stages.site.net, 1) +
        " CY compacted import with full mineral reuse or " +
        fmt(fillData.stages.site.fill, 1) +
        " CY without reuse. Exclude road work, temporary slopes, overdig, shrinkage, losses and dewatering. Survey and classify stockpiles before haul.",
      "* Low EG is the lowest stripped elevation under a footing. PAD covers the house and porch. Maximum fill is beneath the house. Notify the engineer if stripping under a footing reaches below EL 14.00.",
      "Quantities are from 2018 LiDAR. Recalculate from the signed survey.",
      "The NRCS map shows Oldsmar sand and urban land, unit 125. The mapped sand drains poorly. Do not assign a bearing value or infiltration rate from soil mapping.",
    ],
    0.119,
    false,
  );
  b = boxedNotes(
    x,
    b - 0.18,
    w,
    5.67,
    "EXPLORATION AND BEARING",
    [
      "B1 to B6 are proposed borings. Add shallow profiles at each drain and rear low. Locate utilities first. Have the geotechnical engineer set depths, log soil and organics, measure seasonal groundwater and check settlement and bearing.",
      "Use EL 14.00 on accepted natural material. Confirm the assumed 1,500 psf gross bearing and 80 pci soil modulus by site investigation. Verify differential settlement at P, E and W. See S-2 and S-10.",
      "Drain to footing gaps are " + setback.drainGaps.F3.toFixed(3) + " ft at F3, " + fmt(setback.drainGaps.F1E) + " ft at F1E taper and " + fmt(setback.drainGaps.F1W) + " ft at F2 and F1W. Leave 0.60 ft between F1W and F4. At depth 45 ft, south channel base EL 14.67 is 0.67 ft above bearing. Design shoring and dewatering before excavation.",
    ],
    0.121,
  );
  boxedNotes(
    x,
    b - 0.18,
    w,
    0.9,
    "FILL PLACEMENT AND ACCEPTANCE",
    [
      "Obtain written approval of the deep-fill design under FBC Residential R401.2 and R506.2.1. No footing may bear on replacement soil without a tested, engineered design. Remove roots and organics. Have exposed soils accepted before placing fill.",
      "Clean graded sand in 6 in. maximum loose lifts. Compact to at least 95% of ASTM D1557 maximum dry density, within two moisture points of optimum. Geotechnical recommendations govern.",
      "Test each active H and P zone each lift. Stagger locations and add tests at edges, service trenches and repairs. Use ASTM D6938 with D1556 correlation as directed. Rework and retest failures. Record location, elevation, density, moisture and lift.",
      "Verify formation and the additional 4 in. base. Provide the vapor retarder and sealed penetrations per R506.2.3. Obtain the geotechnical acceptance report and as-built floor survey before closeout.",
      "Check differential movement at seats P, E and W during fill settlement and after storms. At 1/16 in. departure of E from the P-W line, stop, shore and reassess under S-8. Confirm the movement limits with the geotechnical engineer and truss supplier.",
    ],
    0.121,
  );
  const bottom = 0.89;
  frame(1.05, bottom, 18.97, 1.85);
  const a = 1.4;
  for (let [j, name] of ["EXPLORATION", "DENSITY CHECK", "FILL DEPTH", "FOOTING LIMIT"].entries()) {
    const x = a + 4.58 * j,
      y = 2.32;
    if (j === 0) {
      disk(x, y, 0.12, white, dark, 0.3);
      for (let phi of [0, Math.PI])
        d.hatch(
          [
            [x, y],
            ...Array.from({ length: 9 }, (_, k) => [
              x + 0.118 * Math.cos(phi + (k * Math.PI) / 16),
              y + 0.118 * Math.sin(phi + (k * Math.PI) / 16),
            ]),
          ],
          { color: dark },
        );
      L(x - 0.17, y, x + 0.17, y, dark);
      L(x, y - 0.17, x, y + 0.17, dark);
    }
    if (j === 1)
      poly(
        [
          [x - 0.13, y],
          [x, y + 0.13],
          [x + 0.13, y],
          [x, y - 0.13],
        ],
        blue,
        0.3,
        true,
      );
    if (j === 2) rule(x - 0.19, y, 0.42, blue, 0.41);
    if (j === 3) {
      box(x - 0.16, y - 0.092, 0.38, 0.184, slate, [240, 240, 240], 0.3);
      pattern(x - 0.16, y - 0.092, 0.38, 0.184, 0.095, gray);
    }
    T(x + 0.39, y, name, 0.123);
  }
  rule(1.05, 1.97, 18.97, dark);
  T(
    1.26,
    1.7,
    "DEPTH CONTOURS EVERY 0.50 FT FROM STRIPPED GROUND TO FORMATION. EXCLUDE CONCRETE AND FOUNDATION TRENCHES WHEN READING THE CONTOURS.",
    0.114,
  );
  T(
    1.26,
    1.405,
    "ABOUT " +
      Math.round(fillData.deepSF).toLocaleString("en-US") +
      " SF OF ENCLOSED FILL EXCEEDS 24 IN. AFTER STRIPPING AND FOUNDATION DEDUCTIONS. PEAK THICKNESS " +
      fmt(fillData.fillMax) +
      " FT. SEE A-A AND 1 ON C-4.",
    0.115,
  );
  T(
    1.26,
    1.113,
    "GRID ORIGIN AT SOUTHEAST CORNER. S NORTH ALONG FRONT LINE, T WEST AT RIGHT ANGLES. STRUCTURAL ORIGIN AT S = 9.50 FT, T = 47 FT.",
    0.113,
  );
}

// The grading and the large-scale working details call the same controls.
function smallPlan(x, y, s0, t0, n) {
  const X = (s) => x + (s - s0) / n,
    Y = (t) => y + (t - t0) / n,
    at = (s, t) => [X(s), Y(t)];
  function run(a, b, u, v, c = dark, l = 0.27) {
    L(...at(a, b), ...at(u, v), c, l);
  }
  function dot(a, b, r = 0.036, c = blue) {
    disk(...at(a, b), r, white, c, 0.25);
    disk(...at(a, b), r * 0.41, c, c, 0.2);
  }
  function seg(pts, c = dark, l = 0.3, closed = false) {
    poly(
      pts.map((v) => at(...v)),
      c,
      l,
      closed,
    );
  }
  function area(pts, c, edge = slate, l = 0.25) {
    const a = pts.map((v) => at(...v));
    d.hatch(a, { color: c });
    poly(a, edge, l, true);
  }
  function broken(pts, c = slate, l = 0.24, run = 0.129, gap = 0.062) {
    dashPaper(
      pts.map((v) => at(...v)),
      run,
      gap,
      c,
      l,
    );
  }
  function dir(a, b, u, v, c = blue, sz = 0.133) {
    pointer(...at(a, b), ...at(u, v), c, sz);
  }
  function msg(a, b, s, h = 0.113, c = dark) {
    wrap(...at(a, b), s, h, c);
  }
  function guide(s, t, u, v, name, c = dark, ht = 0.113, point = true) {
    const xx = X(s),
      yy = Y(t),
      tx = X(u),
      ty = Y(v),
      lines = name.split("|"),
      wd = Math.max(...lines.map((s) => measure(s, ht))) + 0.12;
    const sign = Math.sign(xx - tx) || 1,
      shoulder = tx + sign * (wd / 2 + 0.14);
    if (point) {
      L(xx, yy, shoulder, ty, c, 0.18);
      dot(s, t, 0.033, c);
    } else pointer(shoulder, ty, xx, yy, c, 0.104);
    L(shoulder, ty, shoulder - 0.153 * sign, ty, c, 0.19);
    lines.forEach((s, i) => wrap(tx, ty + ((lines.length - 1) / 2 - i) * ht * 1.77, s, ht, c));
  }
  function dimension(a, b, t, str, vert = false, from = null, h = 0.11) {
    const points = (s, t) => (vert ? at(t, s) : at(s, t));
    L(...points(a, t), ...points(b, t), slate, 0.19);
    for (let s of [a, b]) {
      const [u, v] = points(s, t);
      L(u - 0.053, v - 0.053, u + 0.053, v + 0.053, dark, 0.34);
      if (from !== null)
        L(...points(s, t + n * 0.088 * Math.sign(t - from)), ...points(s, from), gray, 0.15);
    }
    let [u, v] = points((a + b) / 2, t);
    if (vert) {
      const r = 0.06 + measure(str, h) / 2;
      fill(u - 0.085, v - r, 0.17, 2 * r, white);
      T(u, v, str, h, dark, "center", "Sans", 90);
    } else wrap(u, v, str, h);
  }
  return { X, Y, at, run, dot, seg, area, broken, dir, msg, guide, dimension };
}
function rearDiagram() {
  const p = smallPlan(1.395, 2.18, 0, 92, 4);
  const { X, Y, at, run, broken, dir, guide, msg, dimension } = p;
  // Clip contours at the exact detail limits.
  function lines(curves, proposed) {
    for (const [z, pts] of curves) {
      const pen = proposed ? (z % 1 ? secondary : blue) : z % 1 ? [202, 202, 202] : [175, 175, 175];
      let a = [];
      for (const [s, t] of pts) {
        if (s < 0 || s > 75 || t < 92 || t > 126.5) {
          if (a.length > 1) p.seg(a, pen, proposed ? 0.22 : 0.14);
          a = [];
        } else a.push([s, t]);
      }
      if (a.length > 1) p.seg(a, pen, proposed ? 0.22 : 0.14);
    }
  }
  lines(data.contours, false);
  lines(surface.contours, true);
  for (const i of [0, 1])
    run(atDepth(prop, i, 91.5), 91.5, atDepth(prop, i, 127.2), 127.2, dark, 0.45);
  for (let s of [6.25, 67.75]) {
    p.area(
      [
        [s, 92],
        [s + 1, 92],
        [s + 1, 95.5],
        [s, 95.5],
      ],
      [235, 240, 244],
      blue,
      0.31,
    );
    for (let t = 92.22; t < 95.5; t += 0.48) run(s, t, s + 1, t + 0.12, slate, 0.14);
    const x = s < 37.5 ? s : s + 1;
    run(x, 95.5, x, 103.5, dark, 0.35);
  }
  p.area(
    [
      [38.875, 92],
      [43.875, 92],
      [43.875, 93],
      [38.875, 93],
    ],
    cloud,
    dark,
  );
  run(7.25, 94, 67.75, 94, blue, 0.35);
  dir(37.4, 94, 7.58, 94);
  dir(37.6, 94, 67.42, 94);
  for (const a of [5, 70]) {
    broken(
      [
        [a, 92],
        [a, 103.5],
      ],
      secondary,
      0.33,
    );
    dir(a, 94.5, a, 101, secondary);
    dir(a, 118, a, 106, secondary);
  }
  run(6.25, 95.5, 68.75, 95.5, dark, 0.39);
  for (let s = 6.67; s < 68.75; s += 1.4) {
    run(s - 0.244, 95.27, s, 95.5, dark, 0.17);
    run(s + 0.244, 95.27, s, 95.5, dark, 0.17);
  }
  for (let [s, t] of [
    [5, 103.5],
    [70, 103.5],
    [34, 103.5],
    [38, 103.5],
    [29, 103.5],
    [43, 103.5],
  ])
    p.dot(s, t);
  for (let s of [34, 38])
    broken(
      [
        [s, 103.5],
        [s, 121],
      ],
      slate,
      0.25,
    );
  for (let s of [14, 24, 48, 59]) {
    dir(s, 97.4, s, 102.4);
    dir(s, 118.6, s, 106.1);
  }
  dir(29, 103.5, 7.6, 103.5, secondary);
  dir(43, 103.5, 67.4, 103.5, secondary);
  msg(19, 104.31, "0.20%", 0.111, secondary);
  msg(55, 104.31, "0.20%", 0.111, secondary);
  for (let s of [19, 55]) msg(s, 94, "0.33%", 0.115, blue);
  msg(20, 95.5, "BERM   16.01", 0.115, dark);
  msg(53, 95.5, "BERM   16.01", 0.115, dark);
  guide(37.5, 94, 32.8, 92.34, "15.91  HP", blue, 0.112);
  guide(7.25, 94, 11.18, 92.3, "GR  15.81", blue);
  guide(67.75, 94, 63.8, 92.3, "GR  15.81", blue);
  guide(43.875, 93, 49.04, 92.16, "15.94 TOE", dark, 0.108);
  guide(34, 103.5, 27.38, 100.6, "15.275 SILL", dark);
  guide(38, 103.5, 43.7, 100.6, "15.275 SILL", dark);
  guide(29, 103.5, 25.7, 106.9, "14.998", secondary);
  guide(43, 103.5, 46.1, 106.9, "15.004", secondary);
  for (let [a, b, k] of [
    [5, 9, "SOUTH"],
    [70, 66, "NORTH"],
  ]) {
    guide(a, 103.5, b, 106.76, "14.950 FL", blue);
    msg(b, 115.77, k + " RELIEF", 0.114);
  }
  dimension(34, 38, 109, "4.0'", false, 104.1);
  msg(36, 112.68, "CROSS-LOT SILL", 0.128);
  msg(36, 111.64, "KEEP OPEN", 0.106, slate);
  msg(19, 110.88, "0.20% TO LOW LINE", 0.111, secondary);
  msg(54, 110.88, "0.20% TO LOW LINE", 0.111, secondary);
  broken(
    [
      [0, 125],
      [75, 125],
    ],
    dark,
    0.29,
    0.225,
    0.09,
  );
  msg(37.5, 125, "MATCH EXISTING TERRAIN    /    10 FT TO REAR LINE", 0.117);
  msg(37.5, 117.9, "LIMIT THE REAR SLOPE TO 6H TO 1V   /   VARY TOE WITH SURVEY", 0.111, slate);
  const ls = atDepth(prop, 0, 121.96),
    rn = atDepth(prop, 1, 121.96);
  dimension(ls, 5, 121.96, fmt(5 - ls) + "'", false, 119.54);
  dimension(5, 34, 121.96, "29.00'", false, 119.54);
  dimension(34, 38, 121.96, "4.00'", false, 119.54);
  dimension(38, 70, 121.96, "32.00'", false, 119.54);
  dimension(70, rn, 121.96, fmt(rn - 70) + "'", false, 119.54);
  broken(
    [
      [-1, 103.5],
      [76, 103.5],
    ],
    slate,
    0.22,
    0.19,
    0.095,
  );
  for (let a of [-1.12, 76.12]) cutSymbol(...at(a, 103.5), "D", 0.236, false);
  broken(
    [
      [70, 92.04],
      [70, 126.5],
    ],
    slate,
    0.22,
    0.17,
    0.071,
  );
  for (let t of [92.04, 126.5]) cutSymbol(...at(70, t), "E", 0.236, true);
  symbol(
    1.52,
    1.407,
    "1",
    "REAR FLOW PATH AND SILL",
    'SCALE   1" = 4 FT     /     FROM DEPTH 92 TO 126 FT',
    8.8,
    "C-6",
  );
  scale(11, 1.18, 4);
  put("PLAN NORTH", 17.83, 1.28, 0, 0.571);
}
function drainageCheck(sheet) {
  const p = sectionFrame("D", 1.41, 18.22, 0, 75, 14, 17.5, 4, 0.8, 5, 0.5);
  p.soil(0, 75);
  p.gridlines();
  p.old();
  p.surf(0, 75);
  p.pl(0, "S = 0");
  p.pl(northTie(103.5), "N TIE");
  dashPaper([p.at(0, 15.275), p.at(75, 15.275)], 0.155, 0.052, blue, 0.25);
  p.hdim(5, 34, 16.98, "29.00'", 16.58, 16.58);
  p.hdim(34, 38, 16.98, "4.00'", 16.58, 16.58);
  p.hdim(38, 70, 16.98, "32.00'", 16.58, 16.58);
  p.leader(35.8, 15.275, 29.14, 16.39, "EL 15.275|BROAD SILL", 0.115, blue);
  p.leader(56, p.C(56), 60.59, 16.45, "2018 GROUND", 0.115);
  p.leader(5, 14.95, 9.11, 16.37, "SOUTH   14.950", 0.115);
  p.leader(70, 14.95, 66.38, 16.47, "NORTH   14.950", 0.115);
  for (let [u, a] of [
    [5, 8.17],
    [29, 25.85],
    [43, 45.73],
    [70, 66.71],
  ])
    p.leader(u, p.F(u), a, 14.46, fmt(p.F(u), 3), 0.107, blue, true);
  p.mask(18.3, 15.78, "0.20% TO SOUTH", 0.11);
  p.mask(50, 15.78, "0.20% TO NORTH", 0.11);
  p.mask(16, 15.275, "EXCHANGE LEVEL", 0.108, blue);
  symbol(
    1.51,
    17.37,
    "D",
    "D-D   /   CROSS-LOT RELIEF",
    'SCALE   1" = 4 FT H     /     1" = 0.8 FT V     /     V.E. = 5',
    8.42,
    "C-6",
  );
  T(10.38, 17.49, "LOOKING WEST AT T = 103.50 FT.   GRADE TIES AT S = 0 AND 74.793 FT.", 0.11);
  T(10.38, 17.23, "THE SILL REPLACES THE MODELED LOW CONNECTION BENEATH THE HOUSE.", 0.11);
  const e = sectionFrame("E", 2.38, 12.43, 25, 125, 14, 16.75, 6, 0.8, 5, 0.5);
  e.soil(25, 125);
  e.gridlines();
  e.old();
  e.surf(25, 125);
  e.leader(34, e.F(34), 39.5, 14.46, "FL 15.089", 0.109, blue, true);
  e.leader(103.5, e.F(103.5), 97.54, 14.42, "14.950  LOW", 0.11, blue, true);
  e.leader(120, e.F(120), 114.5, 14.49, "MATCH BANK", 0.11);
  e.leader(70, e.C(70), 61.9, 16.11, "EXISTING TERRAIN", 0.11);
  e.leader(91, e.F(91), 83.51, 16.1, "EXTERIOR LOW LINE", 0.11);
  e.mask(40.75, 15.74, "6H TO 1V", 0.112);
  e.mask(108, 16.02, "6H TO 1V AT REAR", 0.11);
  pointer(...e.at(57, 14.61), ...e.at(88, 14.61), blue, 0.142);
  e.mask(72.6, 14.61, "0.20% WEST", 0.122, blue);
  symbol(
    1.51,
    11.61,
    "E",
    "E-E   /   NORTH RELIEF PROFILE",
    'SCALE   1" = 6 FT H     /     1" = 0.8 FT V     /     V.E. = 7.5',
    8.42,
    "C-6",
  );
  T(10.42, 11.77, "AT STATION 70.00 FT, LOOKING SOUTH.  DEPTH FROM FRONT LINE.", 0.108);
  T(10.42, 11.51, "NO CONNECTION THROUGH THE GRATED DRAIN.  KEEP BOTH ENDS OPEN.", 0.108);
  rearDiagram();
  const x = 21.04,
    w = 10.91;
  assert.equal(obstructions.length, 20);
  assert.ok(obstructions.every((a) => a[2] < 1e-6));
  const singlePond = Math.max(
    ...obstructions
      .filter((a) => a[1] === "south blocked" || a[1] === "north blocked")
      .map((a) => a[7]),
  );
  const pairPond = Math.max(...obstructions.map((a) => a[7]));
  const landingPond = Math.max(...obstructions.map((a) => a[8]));
  const st = surface.stages.filter((a) =>
    [15.15, 15.27, 15.28, 15.4, 15.5, 15.6, 15.66, 15.75].includes(a[0]),
  );
  const opening = surface.stages.find((r) => r[0] === 15.28)[3];
  const signed = (z) => (z > 0 ? "+" : "") + fmt(z, 1);
  let b = schedule(
    x,
    23.08,
    w,
    "CONNECTED VOLUME   /   CUBIC FEET",
    [1.06, 1.37, 1.37, 1.18, 1.31, 1.35],
    [
      ["LEVEL", "EXISTING", "PROPOSED", "CHANGE", "LIVE +/-", "PATH"],
      ...st.map(([z, a, b, delta, link, v]) => [
        fmt(z),
        fmt(a, 1),
        fmt(b, 1),
        signed(delta),
        z > 15.28 ? signed(delta - opening) : "-",
        link && v ? "SHARED" : "SEPARATE",
      ]),
    ],
    0.289,
    0.114,
    { strong: [5, 7] },
  );
  b = boxedNotes(
    x,
    b - 0.17,
    w,
    16.13,
    "HISTORIC DRAINAGE",
    [
      "Keep both lot lines intact. Match at S = 0 and S = 75 - 0.002 T per C-3. Tie at depth 26 ft and drop at 6H to 1V. South line S = 5 at EL 15.32 at depth 36, 15.24 at 76 and 14.94 at 100. North line S = 70 at EL 15.089 at depth 34. Match both to 14.95 at D-D.",
      "Preserve the two-way connection near existing EL 15.28. Keep paved and roof flow separate. Confirm historic paths under county code 3-5-477. Hold outer swale banks beyond depth 26 to 6H to 1V or flatter.",
      "Count connected ground on the lot behind depth 25 once. LIVE +/- is the change in storage above a common starting level of 15.28. No infiltration or recovery credit.",
    ],
    0.119,
    false,
  );
  const a = hyd.rates;
  b = schedule(
    x,
    b - 0.17,
    w,
    "LOCAL RUNOFF   /   RATIONAL METHOD",
    [1.08, 1.04, 1, 1, 1, 1, 1, 1],
    [
      ["YR / MIN", "IN / HR", "LAWN C", "PRE", "POST", "S OUT", "N OUT", "LEADER"],
      ...a.map((r) => [
        r.years + " / " + r.min,
        fmt(r.i, 3),
        fmt(r.cp),
        fmt(r.pre, 3),
        fmt(r.site, 3),
        ...r.per.map((v) => fmt(v.developed, 3)),
        fmt(r.per[0].leader, 3),
      ]),
    ],
    0.315,
    0.114,
  );
  b = schedule(
    x,
    b - 0.17,
    w,
    "WATER LEVEL CHECK   /   FREEBOARD (FT)",
    [1.38, 1.18, 1.16, 1.16, 1.16, 1.16, 1.16],
    [
      ["YR / MIN", "LAWN C", "TW AT PL", "S GRATE", "N GRATE", "S BANK", "N BANK"],
      ...[2, 8, 14, 20].map((i) => {
        const s = hyd.runs[i],
          n = hyd.runs[i + 1];
        return [
          s.year + " / " + s.min,
          fmt(s.cp),
          fmt(s.tw),
          fmt(s.minC, 3),
          fmt(n.minC, 3),
          fmt(s.minV, 3),
          fmt(n.minV, 3),
        ];
      }),
    ],
    0.305,
    0.113,
  );
  b = boxedNotes(
    x,
    b - 0.175,
    w,
    5.3,
    "HYDRAULIC BASIS",
    [
      "Design storm 25 yr / 5 min, 0.947 in., with tailwater EL 15.50 at the front line. 10 yr / 10 min is 1.22 in. NOAA Atlas 14, volume 9, version 2, partial duration at the site. Least freeboard is " +
        fmt(Math.min(...[2, 8, 14, 20].flatMap((i) => [hyd.runs[i].minV, hyd.runs[i + 1].minV])), 2) +
        " ft at the banks and " +
        fmt(Math.min(...[2, 8, 14, 20].flatMap((i) => [hyd.runs[i].minC, hyd.runs[i + 1].minC])), 2) +
        " ft at the grates. North approach levels on C-7.",
      "Q in cfs = intensity times sum of C times area in SF divided by 43,200. Use C = 0.95 on hard area. The 3,020.54 SF roof including the gable gives " +
        fmt(hyd.areas.effective, 1) +
        " SF total effective hard area after removing overlaps. Apply lawn C to the remaining area and all existing ground.",
      "Split at S = 37.5 ft. Leader areas are 758.02 SF front and 752.25 rear. Table shows the larger rate. Parking drains to street. PRE and POST cover the lot. Side flows exclude the outer strips and rear.",
      "Standard step upstream from the tailwater in 0.5 ft steps with a critical depth limit. Manning n = 0.015 for the 10 to 16 in. channel and 0.040 for the flared sod section. Outlet loss coefficient 0.5. Run-on from adjoining lots is excluded. Culvert and roadside ditch per C-7.",
    ],
    0.117,
    false,
  );
  boxedNotes(
    x,
    b - 0.177,
    w,
    0.91,
    "RELEASE CONDITIONS",
    [
      "Off-site escape levels do not rise for a free street or street stages 15.30 to 15.75. With one drain blocked, " +
        fmt(singlePond) +
        " ft ponds in the rear yard. With both blocked, " +
        fmt(pairPond) +
        " ft ponds in the yard and " +
        fmt(landingPond) +
        " ft over the lower landing.",
      "Provide at least 6 ft of active grate at each leader. At 50% effective length and 1 in. head, Q = 3.0 L H to the 3/2 power gives 0.217 cfs. Submit inlet spread and debris rating. Keep overflow away from walls.",
      "Keep the 6 ft side and 10 ft rear drainage strips per subdivision standard 3-7-103(a) and the side swales per 3-5-477(a)(11)a. Walls and lips stay outside the strips. The front strips are regraded only. See C-2.",
    ],
    0.121,
  );
}

// Driveway plan, profile along the R/W drainage axis, and section at the
// high station under pavement. F-F is a real section through the barrel.
function frontage() {
  const p = smallPlan(1.49, 15.08, -26, -18, 4);
  // Pipe ends at the toes of the 4H:1V drive side slopes on the ditch axis.
  const [p0, p1] = road.pipe,
    inv = (s) => 14.41 + 0.003 * s,
    bendT = -3 - (3 * (p1 - 36)) / 11;
  const { X, Y, at, seg, area, dir, run, broken, guide, msg, dimension } = p;
  for (const s of [0, 75]) {
    run(s, 0, s, 13.0, dark, 0.51);
    broken(
      [
        [s, 0],
        [s, -15],
      ],
      slate,
      0.2,
      0.25,
      0.079,
    );
  }
  run(-26, -15, 75, -15, dark, 0.38);
  run(-26, 0, 75, 0, dark, 0.41);
  run(-26, -14.85, 75, -14.85, gray, 0.15);
  const plan = [
    [10, 12.87],
    [10, -10],
    [7, -15],
    [33, -15],
    [30, -10],
    [30, 12.87],
  ];
  area(plan, [246, 246, 246], slate, 0.25);
  for (let t of [-10, -5, 0, 5, 10])
    run(10, t, 30, t, t === 0 ? dark : gray, t === 0 ? 0.42 : 0.19);
  run(20, -15, 20, 12.83, gray, 0.22);
  for (let s of [7, 33]) run(s, -15, s, -14.52, dark, 0.24);
  for (let [a, b] of [
    [7, 10],
    [30, 33],
  ]) {
    for (let j = 1; j <= 3; j++)
      run(a + ((b - a) * j) / 4, -15, a + ((b - a) * j) / 4, -14.66, slate, 0.16);
  }
  // Existing ditch reconnaissance follows the lowest LiDAR return in each band.
  broken(
    road.extended.map((a) => [a[0], a[4]]),
    gray,
    0.29,
    0.2,
    0.096,
  );
  const xy = road.water;
  const wm = (s) => interpolate(xy, s, 1);
  broken(
    [
      [-26, wm(-26)],
      [75, wm(75)],
    ],
    water,
    0.43,
    0.27,
    0.088,
  );
  for (let s of [-21, -10, 2, 14, 26, 43, 51, 64, 73]) msg(s, wm(s), "W", 0.113, water);
  broken(
    [
      [-26, -6],
      [0, -3],
    ],
    secondary,
    0.4,
    0.16,
    0.076,
  );
  for (let [a, b, u, v] of [
    [0, -3, p0, -3],
    [p1, bendT, 47, -6],
    [47, -6, 66, -6],
  ])
    run(a, b, u, v, blue, 0.37);
  for (let [s, t, a, b] of [
    [-7, -3 - (7 * 3) / 26, -18, -3 - (18 * 3) / 26],
    [45, -3 - (9 * 3) / 11, 39, -3 - (3 * 3) / 11],
    [59, -6, 51, -6],
  ])
    dir(s, t, a, b, blue);
  for (const k of [0, 1]) {
    const line = flowLine(k, 12.76);
    seg(line, blue, 0.31);
    // One arrow on a straight leg of the lot swale, one on the leg to the tie.
    flowArrow(k, k ? 9.5 : 9.6, k ? 5.2 : 7.4, dir);
    dir(...line[1], ...line[0]);
  }
  // The inner dimension and intended flow direction are shown independently of the
  // assumed body envelope. Final miter and joint geometry require shop drawings.
  for (let a of [1, -1]) {
    run(p0, -3 + a * 0.95833, p1, -3 + a * 0.95833, dark, 0.37);
    run(p0, -3 + a * 0.75, p1, -3 + a * 0.75, slate, 0.18);
  }
  for (let s of [p0, p1]) {
    run(s, -4.16, s, -1.84, dark, 0.37);
    let dx = s === p0 ? 1 : -1;
    for (let [t, j] of [
      [-3.95, -1],
      [-2.05, 1],
    ])
      run(s, t, s + dx * 1.5, t + j * 0.46, slate, 0.19);
  }
  for (let s of [12, 20, 28]) run(s, -3.95, s, -2.05, dark, 0.22);
  for (const [s, k] of [
    [p0, 1],
    [p1, -1],
  ]) {
    const tip = s + k * 5.42;
    const corner = 0.7 * k;
    broken(
      [
        [s, -1.24],
        [s + corner, -0.54],
        [tip, -0.54],
        [tip, -5.46],
        [s + corner, -5.46],
        [s, -4.76],
        [s, -1.24],
      ],
      secondary,
      0.26,
      0.079,
      0.04,
    );
  }
  guide(6.9, -5.46, 12.58, -7.26, "MITERED END|INDEX 430-022", secondary, 0.104, false);
  dimension(wm(37.61), -5.46, 37.61, fmt(-5.46 - wm(37.61)) + "'", true, 36.0, 0.103);
  dir(33, -3, 6.5, -3, blue, 0.19);
  msg(20, -3, '12" x 18" RCP     /     0.30%', 0.121, blue);
  for (let s of [15, 25]) {
    dir(s, 5.95, s, 1.6);
    dir(s, -5.71, s, -8.64);
  }
  for (let s of [p0, p1])
    broken(
      [
        [s, -1.75],
        [s, 7.4],
      ],
      gray,
      0.16,
    );
  dimension(p0, p1, 7.34, fmt(p1 - p0) + "'   /   PIPE LENGTH AT FLOW LINE");
  dimension(p0, 10, 4.07, fmt(10 - p0) + "'");
  dimension(10, 30, 4.07, "20.00'   DRIVE");
  dimension(30, p1, 4.07, fmt(p1 - 30) + "'");
  dimension(0, 10, 10.91, "10.00'   SIDE", false, 7.91);
  dimension(10, 30, 10.91, "20.00'  AT LOT LINE", false, 7.91);
  dimension(30, 75, 10.91, "45.00'  TO NORTH LINE", false, 7.91);
  dimension(7, 33, -17.33, "26.00'   /   3 FT FLARE EACH SIDE", false, -15.12);
  dimension(-15, -5, 40.15, "10.00'", true, 36.79);
  dimension(-5, 0, 40.15, "5.00'", true, 36.79);
  dimension(-3, 0, -3.17, "3.00'", true, 0.37);
  dimension(-6, 0, 72.1, "6.00'", true, 66.17);
  dimension(-15, 0, -23.33, "15.00'  TO PAVEMENT", true);
  msg(-12.55, 1.01, "FRONT LOT LINE   /   R/W", 0.115);
  msg(48.6, 1.01, "FRONT LOT LINE   /   R/W", 0.115);
  msg(51.81, -16.79, "ARNO STREET     /     ASSUMED 20 FT PAVEMENT", 0.128);
  msg(-11.27, -16.76, "EDGE OF PAVEMENT", 0.115);
  guide(-26, -6, -20.1, -2.51, "VERIFY OUTLET|EG 14.82", dark, 0.111);
  guide(-12, -3 - (12 * 3) / 26, -9.72, -7.57, "SWALE REGRADE|26 FT AS DIRECTED", secondary, 0.112);
  const [tieS, tieT, tieZ] = surface.flow.S[0];
  guide(tieS, tieT, -6.2, 3.81, "SOUTH TIE|FL " + fmt(tieZ, 3), blue, 0.115);
  guide(p0, -3, 1.77, -6.72, "OUT  " + fmt(inv(p0), 3), dark, 0.113);
  guide(p1, -3, 34.49, -6.58, "IN  " + fmt(inv(p1), 3), dark, 0.113);
  guide(62, -6, 59.4, 4.25, "NORTH TIE|FL 15.096", blue, 0.114);
  guide(66, -6, 64.15, -12.88, "MATCH DITCH|VERIFY 15.37", dark, 0.112);
  guide(
    48,
    wm(48),
    51.8,
    -12.86,
    '4" POTABLE MAIN   /   CCU GIS|POTHOLE AND SURVEY',
    water,
    0.111,
    false,
  );
  guide(52, -6, 49.4, -3.15, "PROPOSED SWALE|0.30% TO SOUTH", blue, 0.109, false);
  guide(-15, wm(-15), -9, -12.74, "EXISTING WATER|VERIFY DEPTH", water, 0.109, false);
  guide(7, -15, 3.14, -12.41, "FLARE   /   R-3", dark, 0.107, false);
  guide(20, -15, 15.86, -12.4, "15.96 EOP", dark, 0.114);
  guide(30, -5, 25.06, -7.01, "16.70 GB", dark, 0.108);
  guide(20, 0, 16.15, 1.61, "16.74", dark, 0.109);
  broken(
    [
      [30, -13.58],
      [30, 2],
    ],
    dark,
    0.23,
    0.16,
    0.081,
  );
  // Offset the upper flag so it clears the edge of pavement.
  run(30, 2, 31.82, 2, dark, 0.25);
  cutSymbol(...at(31.82, 2), "F", 0.251, true);
  cutSymbol(...at(30, -13.54), "F", 0.251, true);
  for (let s of [0, 75]) {
    p.dot(s, 0, 0.054, dark);
    msg(s === 0 ? -1.62 : 73.5, 9.13, "S = " + s, 0.106);
  }
  put("PLAN NORTH SMALL", 2.05, 22.34, 0, 0.385);
  symbol(
    1.54,
    14.29,
    "1",
    "ARNO STREET   /   DRIVEWAY APPROACH",
    'SCALE   1" = 4 FT     /     STATIONS INCREASE NORTH FROM THE SOUTHEAST CORNER',
    10.5,
    "C-7",
  );
  scale(12.7, 14.12, 4);
  T(
    16.63,
    14.39,
    "EXISTING DITCH TRACE FROM 2018 LIDAR.  SURVEY BANKS AND BOTH ADJOINING DRIVES.",
    0.107,
  );
  T(
    16.63,
    14.11,
    "RIGHT-OF-WAY LINE, PAVEMENT EDGE AND WATER MAIN FROM COUNTY GIS.",
    0.106,
  );
}
function roadProfile() {
  const p = sectionFrame("R", 1.49, 9.96, -26, 75, 14, 17.5, 4, 1, 5, 0.5);
  const inv = (s) => 14.41 + 0.003 * s,
    fl = (s) => inv(s) + 0.5;
  const [p0, p1] = road.pipe;
  const z = 16.716,
    a = 2.5 / 12,
    edge = (s) => inv(s) + 1 + a;
  // Side slopes fall 1 on 4 from the pavement edge to the toes at the flow line.
  const arm = (s) =>
    s <= 10
      ? fl(p0) + ((s - p0) * (z - fl(p0))) / (10 - p0)
      : fl(p1) + ((p1 - s) * (z - fl(p1))) / (p1 - 30);
  p.soil(-26, p0);
  p.soil(p0, 10, arm);
  p.soil(10, 30, () => z - 8 / 12);
  p.soil(30, p1, arm);
  p.soil(p1, 66);
  p.soil(66, 75, p.C);
  p.gridlines();
  p.old();
  let axis = surface.sections.R;
  const pp = (k, lo, hi) =>
    axis.filter((u) => u[0] >= lo && u[0] <= hi).map((a) => p.at(a[0], a[k]));
  poly(pp(4, -26, 75), gray, 0.23);
  poly(pp(2, 0, p0), blue, 0.42);
  poly(pp(2, p1, 66), blue, 0.42);
  dashPaper(pp(2, -26, 0), 0.167, 0.07, secondary, 0.43);
  dashPaper(pp(2, p0, p1), 0.105, 0.053, blue, 0.23);
  // Each end is cut on the 1 on 4 side slope from the toe at the flow line
  // to the crown. Below the flow line the end is square in the sump.
  const eL = (z - fl(p0)) / (10 - p0) - 0.003,
    eR = (z - fl(p1)) / (p1 - 30) + 0.003;
  const u = (s) => [s, inv(s)];
  const shell = (b) => {
    const L = p0 + (0.5 + b) / eL,
      R = p1 - (0.5 + b) / eR;
    return [
      [p0, inv(p0) - b],
      [p1, inv(p1) - b],
      [p1, arm(p1)],
      [R, arm(R)],
      [L, arm(L)],
      [p0, arm(p0)],
    ];
  };
  p.hatch(shell(a), concrete, gray, [233, 233, 233], 0.36);
  p.hatch(shell(0), null, slate, white, 0.28);
  p.hatch(
    [[p0, inv(p0) + 0.5], [p1, inv(p1) + 0.5], u(p1), u(p0)],
    cutPattern,
    gray,
    [240, 240, 240],
    0.22,
  );
  for (let j of [12, 20, 28]) {
    p.mark(j, inv(j) - a, j, inv(j), slate, 0.2);
    p.mark(j, inv(j) + 1, j, edge(j), slate, 0.2);
  }
  p.mark(p0, fl(p0), 10, z, dark, 0.42);
  p.mark(30, z, p1, fl(p1), dark, 0.42);
  p.block(10, z - 8 / 12, 30, z - 4 / 12, basePattern, gray, 0.22, [245, 245, 245]);
  p.block(10, z - 4 / 12, 30, z, concrete, gray, 0.35, [235, 235, 235]);
  p.mark(10, z, 30, z, dark, 0.5);
  p.hdim(10, 30, 17.08, "20.00'   /   EL 16.716", 16.81, 16.81);
  dashPaper(
    approach.barrel.map(([s, z]) => p.at(s, z)),
    0.106,
    0.047,
    water,
    0.32,
  );
  dashPaper(
    approach.street.map(([s, z]) => p.at(s, z)),
    0.106,
    0.047,
    water,
    0.32,
  );
  dashPaper([p.at(0, 15.5), p.at(p0, 15.5)], 0.106, 0.047, water, 0.32);
  p.leader(
    40,
    interpolate(approach.street, 40, 1),
    42.15,
    16.46,
    "W.S.   /   " + fmt(approach.profile.flow, 3) + " CFS",
    0.108,
    water,
  );
  p.leader(p0, 15.5, 4.54, 16.21, "TW  15.50", 0.103, water);
  pointer(...p.at(28, 15.24), ...p.at(11.4, 15.19), blue, 0.14);
  p.mask(20, 15.23, "0.30% SOUTH", 0.112, blue);
  p.mask(20, 14.72, "0.50 FT SUMP", 0.108, slate);
  p.leader(34.2, arm(34.2), 37.68, 16.75, "4H:1V SLOPE|AND MITER", 0.109);
  p.leader(10.77, z - 0.65, 6, 17.165, '4" SHELL', 0.105);
  for (const s of [0, 75]) p.mark(s, 14, s, 17.5, dark, 0.34);
  p.leader(-26, 14.82, -21, 16.82, "S = -26|MATCH 14.82", 0.11);
  p.leader(-13, p.F(-13), -11.78, 15.68, "0.34% EXTENSION", 0.11, secondary);
  p.leader(0, 14.91, 2.19, 16.79, "FL 14.910", 0.111, blue);
  p.leader(p0, inv(p0), 9.97, 14.2, "INV " + fmt(inv(p0), 3), 0.11, dark, true);
  p.leader(p1, inv(p1), 30.41, 14.2, "INV " + fmt(inv(p1), 3), 0.11, dark, true);
  p.leader(52, p.C(52), 48.53, 16.78, "GROUND AT NEW AXIS", 0.112);
  p.leader(61, interpolate(axis, 61, 4), 59.34, 16.69, "PAVEMENT EDGE", 0.11, gray);
  p.leader(62, p.F(62), 54.11, 14.59, "FL 15.096", 0.11, blue, true);
  p.leader(66, p.F(66), 68.78, 16.67, "NORTH TIE|15.37", 0.11);
  p.mask(49.14, 15.16, "0.30%   /   STATION BASIS", 0.106, blue);
  p.mask(-10, 14.39, "BEYOND FRONTAGE", 0.106, slate);
  symbol(
    1.54,
    9.124,
    "2",
    "ROADSIDE PROFILE   /   LOOKING WEST",
    'SCALE   1" = 4 FT H     /     1" = 1 FT V     /     V.E. = 4',
    10.3,
    "C-7",
  );
  T(
    12.45,
    9.23,
    "ELEVATIONS IN FEET, NAVD 88.  SUMP IS BELOW THE SWALE FLOW LINE.  SIDE SLOPES AND MITERED ENDS 4H:1V FROM THE PAVEMENT EDGE.",
    0.111,
  );
  T(
    12.45,
    8.97,
    "THE 11 FT NORTH TRANSITION FALLS 0.289% ALONG THE SWALE.",
    0.108,
  );
}

function approachPlan(sheet) {
  frontage();
  roadProfile();
  const p = sectionFrame("F", 1.43, 2.12, -6, 0, 13.25, 17.75, 0.75, 0.75, 1, 1, false);
  p.soil(-6, 0, (u) => p.F(u) - 8 / 12);
  p.pavement(-6, 0, 8 / 12);
  p.old();
  drivePipe(p, 30, true);
  p.pl(0, "FRONT PL", 17.54);
  p.mark(-6, 13.25, 0, 13.25, slate, 0.24);
  p.mark(-6, 13.25, -6, 16.5, dark, 0.25);
  p.hdim(-3, 0, 17.45, "3.00'   AXIS TO PL", 16.76, 16.93);
  p.leader(-5, p.F(-5), -4.85, 17.137, "16.70  GB", 0.113);
  p.leader(-3, p.F(-3), -2.13, 17.08, "16.716", 0.112);
  p.leader(-4.4, p.F(-4.4) - 0.18, -4.95, 15.9, '4" CONC.', 0.113);
  p.leader(-4.38, p.F(-4.38) - 0.5, -5.01, 15.58, '4" BASE', 0.113);
  p.leader(-3, 15.70833, -4.72, 15.167, "TOP 15.708", 0.113);
  p.leader(-3, 14.5, -4.62, 13.896, "INV 14.500", 0.114, blue, true);
  p.leader(-2.25, 15.0, -1.115, 14.446, "FL 15.000|SILT LIMIT", 0.112, blue);
  p.leader(-2.1, 15.135, -1.17, 15.647, '2.5" WALL', 0.107);
  const dim = -0.69,
    crown = 14.5 + 1 + 2.5 / 12;
  for (let v of [crown, 16.716]) {
    p.mark(-2.99, v, dim + 0.066, v, slate, 0.16);
    p.mark(dim - 0.057, v - 0.05, dim + 0.057, v + 0.05, dark, 0.32);
  }
  p.mark(dim, crown, dim, 17.029, slate, 0.24);
  p.mask(dim, 17.116, fmt(road.trialCover) + '" COVER', 0.106);
  p.mask(-3, 15.254, '18" SPAN', 0.12);
  p.hdim(-3.75, -2.25, 13.57, "1.50' CLEAR", 14.37, 14.37);
  p.mask(-1.17, 13.81, '12" CLEAR RISE', 0.11);
  symbol(
    1.51,
    1.388,
    "F",
    "F-F   /   NORTH EDGE OF PAVEMENT",
    'SCALE   1" = 0.75 FT H AND V     /     AT STATION 30.00 FT',
    7.95,
    "C-7",
  );
  const tx = 27.32,
    tw = 4.73;
  let y = boxedNotes(
    tx,
    23.08,
    tw,
    18.45,
    "PUBLIC RIGHT-OF-WAY",
    [
      "Apply County ROW Engineering Design and Construction Standards, Exhibit A, parts I to III and detail R-3, under Ordinance 2021-009. Verify jurisdiction, intersection offsets, speed and posted access conditions.",
      "Obtain a separate temporary entrance permit. Keep the swale operating through construction. Provide a temporary pipe where directed. Restore sod and remove temporary fill.",
      "Do not work beyond the frontage without written direction. Survey at least to station -26 and continue to the first positive downstream control.",
    ],
    0.118,
    false,
  );
  y = boxedNotes(
    tx,
    y - 0.18,
    tw,
    14.28,
    "SURVEY AND SOD",
    [
      "Locate the 4 in. water line, all laterals, edge of pavement and swale at both adjoining drives. Check water level and utility depth by test holes.",
      "Sod all disturbed shoulders. Maintain at least 3% away from pavement, banks 4H to 1V or flatter and 0.20% minimum flow line. Hold 0.5 to 2.5 ft below pavement and above water table.",
      "Keep the clear zone open. Verify posted speed. Check the miter requirement per II.E and spacing to adjoining pipes. Keep at least 5 ft open.",
    ],
    0.118,
    false,
  );
  boxedNotes(
    tx,
    y - 0.18,
    tw,
    8.76,
    "DRIVEWAY SECTION",
    [
      "Place 4 in. minimum 3,000 psi fiber concrete with broom finish and joints over 4 in. minimum compacted shell. Minimum LBR 70. Compact base to 98% AASHTO T 180.",
      "Provide the 10 x 6 in. R-3 edge footer with two No. 5 bars across the drive. Verify bar cover. Check the full-width flare against surveyed road grades.",
      "Approach rises " +
        fmt(road.frontMin, 1) +
        " to " +
        fmt(road.frontMax, 1) +
        "% from the pavement edge to the grade break, then " +
        fmt(road.backSlope) +
        "% over the inner 5 ft. Maximum grade break " +
        fmt(road.maxBreak, 1) +
        "%, 12% allowed.",
      "Seat concrete pipe on approved bedding. Seal watertight joints. Observe the County inspection, grade tolerance and 24 hour minimum wait after cementing seams.",
    ],
    0.117,
    false,
  );
  const x = 10.21,
    w = 10.34;
  const control = [road.pipe[0], 10, 20, 30, road.pipe[1]];
  const rows = road.stations.filter((r) => control.some((v) => Math.abs(v - r[0]) < 1e-6));
  assert.equal(rows.length, 5);
  // Least gap from the mitered end outlines, T -5.46, to the main centerline.
  const mainGap = Math.min(
    ...[
      [road.pipe[0], road.pipe[0] + 5.42],
      [road.pipe[1] - 5.42, road.pipe[1]],
    ].flatMap(([lo, hi]) =>
      Array.from({ length: 101 }, (_, i) => -5.46 - interpolate(road.water, lo + ((hi - lo) * i) / 100, 1)),
    ),
  );
  let b = schedule(
    x,
    8.295,
    w,
    "PIPE CONTROL   /   NAVD 88",
    [1, 1.23, 1.26, 1.23, 1.27, 1.23, 1.1],
    [
      ["S (FT)", "SWALE", "INVERT", "CROWN *", "PAVING", "COVER IN", "NET IN"],
      ...rows.map(([s, fl, inv, top, e, front, back, br, mid, c, d, after]) => [
        Number.isInteger(s) ? s : fmt(s),
        fmt(fl, 3),
        fmt(inv, 3),
        s >= 10 && s <= 30 ? fmt(top, 3) : "-",
        s >= 10 && s <= 30 ? "16.716" : "-",
        s >= 10 && s <= 30 ? fmt(c) : "-",
        s >= 10 && s <= 30 ? fmt(after) : "-",
      ]),
    ],
    0.31,
    0.113,
    { strong: [4] },
  );
  b = boxedNotes(
    x,
    b - 0.18,
    w,
    3.12,
    "COVER AND END TREATMENTS",
    [
      "* Crown is the outside top of barrel at centerline. COVER is the least cover over the outer barrel under the sloped pavement. NET is cover below the 8 in. pavement and base. Exhibit A, Part III.B.1.b requires 4 in. This design applies it below the base.",
      "Install " +
        fmt(road.pipe[1] - road.pipe[0]) +
        " ft of Class III 12 x 18 in. oval RCP at 0.30%, invert 0.50 ft below the swale flow line. Side slopes and miter faces fall 1 on " +
        fmt(Math.min(...road.ends)) +
        " from the pavement edge to the toes at S = " +
        fmt(road.pipe[0]) +
        " and " +
        fmt(road.pipe[1]) +
        ".",
      "Use flush tongue-and-groove joints. No projecting bell under the drive or its base. Keep wheel and construction loads off the barrel until the drive is placed.",
    ],
    0.115,
    false,
  );
  boxedNotes(
    x,
    b - 0.18,
    w,
    0.86,
    "WATER MAIN",
    [
      "At S = " +
        fmt(road.pipe[1]) +
        " the barrel and main centers are " +
        fmt(-3 - interpolate(road.water, road.pipe[1], 1)) +
        " ft apart, " +
        fmt(road.clear) +
        " ft clear between a 24 in. barrel joint and a 6 in. main envelope. Separation per CCU manual, section 2, and the assumptions on C-2.",
      "Keep 36 in. cover over the main. At S = 47, FG 15.39 sets the top of main at EL 12.39 or lower. Pothole the main at both pipe ends, the drive and the deepest cut. Submit elevations to CCU.",
    ],
    0.117,
    false,
  );
  const u = 20.76,
    q = 11.286;
  let t = schedule(
    u,
    8.295,
    q,
    "NORTH APPROACH   /   DESIGN WATER LEVELS",
    [0.82, 1.09, 1.1, 1.12, 1.14, 1.16, 1.14],
    [
      [
        "SILT FT",
        "Q CFS",
        "TW S" + fmt(road.pipe[0], 1),
        "HW S" + fmt(road.pipe[1], 1),
        "W.S. S62",
        "BANK *",
        "GRATE *",
      ],
      ...[2, 8].map((i) => {
        const [sed, tw, upper, Q, dc, HW, drop, ws, marg, gr, bnk] = approach.runs[i];
        return [fmt(sed), fmt(Q, 3), fmt(tw), fmt(HW, 3), fmt(ws, 3), fmt(bnk, 3), fmt(gr, 3)];
      }),
    ],
    0.292,
    0.115,
    { strong: [2], blue: [4] },
  );
  t = boxedNotes(
    u,
    t - 0.175,
    q,
    3.01,
    "DESIGN BASIS",
    [
      "Design flow is the north 25 yr / 5 min rate with lawn C = 0.60 on C-6, " +
        fmt(approach.runs[8][3], 3) +
        " cfs, with tailwater EL 15.50 at the outlet, S = " +
        fmt(road.pipe[0]) +
        ". Rows show a clean barrel and silt to the swale flow line, 0.50 ft above the invert.",
      "Standard step upstream through the barrel at 0.25 ft and up the V ditch to S62 at 0.5 ft, critical depth limit. Manning n = 0.013 for the pipe with the silt bed in the wetted perimeter and 0.040 for the ditch. Entrance K = 0.5, exit K = 1.0.",
      "* Freeboard in feet to the north bank and grate with the S62 level carried to the lot. South flow joins below the outlet. Remove deposits above the swale flow line. Full-flow barrel capacity with silt to the flow line is " +
        fmt(road.energy[1].mann) +
        " cfs at 0.30%.",
    ],
    0.114,
    false,
  );
  boxedNotes(
    u,
    t - 0.18,
    q,
    0.86,
    "OUTFALL AND END CLEARANCES",
    [
      "Regrade the swale south of the frontage to S = -26 at 0.34% where the County directs, cutting up to " +
        fmt(road.extensionCut) +
        " ft through the downstream rise. Survey ditch sections, adjoining pipe inverts, groundwater and the first receiving structure before construction.",
      "Mitered ends per FDOT Index 430-022, sheets 2 and 3, within the dashed 5.42 x 4.92 ft outlines. Clearance is 0.54 ft to the lot line and " +
        fmt(mainGap - 0.25) +
        " ft to the water main envelope.",
    ],
    0.122,
    false,
  );
}

d.tableStyle({
  name:"DRAWING REGISTER", textStyle:"Sans", textHeight:0.122,
  horizontalMargin:0.08, verticalMargin:0.013, header:{textHeight:0.134},
  data:{valign:"middle"}
});
const draw = [cover, erosion, site, grading, sections, fillPlan, drainageCheck, approachPlan];
const titles = [
  ["COVER", "GENERAL NOTES"],
  ["EXISTING", "CONDITIONS"],
  ["PROPOSED SITE", "PLAN"],
  ["DRAINAGE &", "GRADING PLAN"],
  ["SECTIONS", "& DETAILS"],
  ["FOUNDATION", "GRADING & FILL"],
  ["REAR DRAINAGE", "& FLOW CHECKS"],
  ["DRIVEWAY", "& R/W DRAINAGE"],
];
const buildingLayers = [...new Set(architecture.entities.map((e) => e.layer))];
for (let [i, [t, l]] of titles.entries()) {
  const id = register[i][0];
  d.layout(id, plot, (sheet) => {
    border(id, t, l);
    layer("G-ANNO-TEXT", () => draw[i](sheet));
    linkSheet(sheet, id);
  });
}
const all = d.build();
export default {
  ...all,
  layouts: [
    ...all.layouts.slice(architecture.layouts.length),
    ...all.layouts.slice(0, architecture.layouts.length).map((l, i) => ({
      ...l,
      name: register[titles.length + i][0],
      viewports: l.viewports.map((v) => ({
        ...v,
        frozenLayers: [...new Set([...(v.frozenLayers ?? []), ...Object.keys(active),
          ...(!(v.id??"").startsWith("sv-plan-") ? buildingLayers.filter(n=>/^(U-|M-|E-|P-)/.test(n)) : [])
        ])],
      })),
    })),
  ],
};
