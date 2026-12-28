// Helpers the structural sheets share: their own layers and blocks (defined once per drawing,
// since the kit has none for rebar or connectors), rebar in section, concrete and CMU in
// section, span arrows and level marks.
import type { Point } from "../../../src/index.ts";
import type { Rect } from "../model/house.ts";
import { arrowhead, earth, hatch, seededRandom, stipple, type Box } from "../../lib/drafting.ts";
import { H, LAYERS, put, type D, type View } from "../lib/kit.ts";

/** Layers the kit does not have. Defined on first use in a drawing. */
export const SL = {
  rebar: "S-REBR",
  below: "S-WALL-BLOW",
  conn: "S-ANNO-CONN",
} as const;

const ready = new WeakSet<D>();

/** Defines the structural sheets' own layers and blocks, once per drawing. */
export function structureSetup(d: D): void {
  if (ready.has(d)) return;
  ready.add(d);
  d.layer(SL.rebar, { color: 7, lineweight: 0.5 });
  d.layer(SL.below, { color: 7, lineweight: 0.18, linetype: "HIDDEN" });
  d.layer(SL.conn, { color: 7, lineweight: 0.25 });
  // A vertical bar in a grouted cell, for plans: a dot in a square cell.
  d.block("S-VERT BAR", {}, () => {
    d.rect([-0.045, -0.045], 0.09, 0.09);

    for (const r of [0.03, 0.02, 0.01]) d.circle([0, 0], r);
  });
  // A connector tag: a mark in a diamond.
  d.block("S-CONN TAG", {}, () => {
    const r = 0.12;
    d.polyline(
      [
        [r, 0],
        [0, r],
        [-r, 0],
        [0, -r],
      ],
      true,
    );
    d.attribute("CONN", [0, 0], {
      value: "C1",
      height: 0.075,
      style: "NOTES",
      align: "center",
      valign: "middle",
    });
  });
}

export const grow = (r: Rect, by: number): Rect => [r[0] - by, r[1] - by, r[2] + by, r[3] + by];

export const box = (x0: number, y0: number, x1: number, y1: number): Box => [
  x0,
  y0,
  x1 - x0,
  y1 - y0,
];

/** A #5 bar in section: three circles, near solid at the pen of the rebar layer. */
export function barDot(d: D, c: Point): void {
  d.layer(SL.rebar, () => {
    for (const k of [0.5, 0.33, 0.16]) d.circle(c, 0.625 * k);
  });
}

/** Concrete cut in section: the outline, a stipple and the aggregate. */
export function concrete(d: D, b: Box, seed: number, v: View): void {
  d.layer(LAYERS.sect, () => d.rect([b[0], b[1]], b[2], b[3]));
  d.layer(LAYERS.patt, () => {
    stipple(d, b, [], { spacing: v.p(0.09), stroke: v.p(0.06), seed, margin: v.p(0.03) });
    // The aggregate: small triangles, as AR-CONC draws them.
    const rnd = seededRandom(seed);
    const step = v.p(0.32);

    for (let y = b[1] + step / 2; y < b[1] + b[3] - step / 3; y += step) {
      for (let x = b[0] + step / 2; x < b[0] + b[2] - step / 3; x += step) {
        const c: Point = [x + (rnd() - 0.5) * step * 0.5, y + (rnd() - 0.5) * step * 0.5];
        const r = v.p(0.035);
        const a = rnd() * Math.PI;

        const pts: Point[] = [0, 1, 2].map((k) => [
          c[0] + r * Math.cos(a + (k * 2 * Math.PI) / 3),
          c[1] + r * Math.sin(a + (k * 2 * Math.PI) / 3),
        ]);

        d.polyline(pts, true);
      }
    }
  });
}

/** A grouted CMU wall cut in section: outline, mortar joints at 8" and the 45 degree hatch. */
export function cmu(d: D, b: Box, v: View): void {
  d.layer(LAYERS.sect, () => d.rect([b[0], b[1]], b[2], b[3]));
  d.layer(LAYERS.patt, () => {
    hatch(d, b, v.p(0.06), 1);

    for (let y = b[1] + 8; y < b[1] + b[3] - 0.5; y += 8) d.line([b[0], y], [b[0] + b[2], y]);
  });
}

/** Earth and compacted fill. Earth is the kit's line weave; fill is a sparse stipple. */
export function soil(d: D, b: Box, holes: readonly Box[], v: View): void {
  d.layer(LAYERS.patt, () => earth(d, b, holes, v.p(0.22)));
}

export function fill(d: D, b: Box, v: View, seed: number): void {
  d.layer(LAYERS.patt, () => stipple(d, b, [], { spacing: v.p(0.16), stroke: v.p(0.08), seed }));
}

/** A double-headed arrow up a truss span from `a` to `b`, its label along it, for framing plans. */
export function spanArrow(d: D, v: View, a: Point, b: Point, lines: readonly string[]): void {
  d.layer(LAYERS.strAnno, () => {
    d.line(a, b);
    arrowhead(d, a, b, v.p(0.14));
    arrowhead(d, b, a, v.p(0.14));
    const h = v.p(H.note);
    lines.forEach((line, k) => {
      const off = v.p(0.06) + (lines.length - 1 - k) * h * 1.6;
      put(d, [a[0] - off, (a[1] + b[1]) / 2], line, h, { align: "center", rotation: 90 });
    });
  });
}

/** The mark at `at` of detail `no` on S-501, with its cut line from `from` to `to`. */
export function detailMark(d: D, v: View, at: Point, from: Point, to: Point, no: string): void {
  d.layer(LAYERS.strAnno, () => {
    d.line(from, to, { lineweight: 0.5 });
    d.insert("SECTION MARK", at, { scale: v.p(1), attributes: { SECT: no, SHEET: "S-501" } });
  });
}

/** A level mark (the kit's LEVEL block) for a detail, on the structural annotation layer. */
export function level(d: D, v: View, at: Point, name: string, el: string): void {
  d.layer(LAYERS.strAnno, () => {
    d.insert("LEVEL", at, { scale: v.p(1), attributes: { NAME: name, EL: el } });
  });
}
