// Enlargements use the very same model as B-1. Dimension endpoints and leader
// tips come from the projection, so a new plot scale moves both with the view.
import { type Sheet } from "tsdraft";
import { d, layer, txt, box, ink, part, inchTools, put, type Point } from "./draft.mts";
import { symbol } from "./sheet.mts";

const scales = {
  4: '3"',
  6: '2"',
  8: '1 1/2"',
  48: '1/4"',
  64: '3/16"',
  12: '1"',
  16: '3/4"',
  24: '1/2"',
  32: '3/8"',
} as const;
type Ratio = keyof typeof scales;
for (const ratio of [4, 6, 8, 12, 16, 24, 32, 48, 64] as const) {
  d.dimensionStyle({
    name: "DETAIL " + ratio,
    units: "architectural",
    measurementScale: ratio,
    precision: 3,
    textStyle: "Book",
    textHeight: 0.108,
    arrowhead: "architectural-tick",
    arrowSize: 0.072,
    extensionOffset: 0.067,
    extensionBeyond: 0.089,
    textGap: 0.045,
    scale: 1,
    extensionLineweight: 0.15,
    dimensionLineweight: 0.2,
  });
}
d.leaderStyle({
  name: "INTERIOR NOTES",
  textStyle: "Book",
  textHeight: 0.116,
  arrowSize: 0.15,
  landing: 0.17,
  gap: 0.068,
  scale: 1,
});
export function label(
  sheet: string,
  n: number,
  title: string,
  x: number,
  y: number,
  length: number,
  ratio: Ratio,
) {
  layer("G-ANNO-TITL", () =>
    symbol(x, y, String(n), title, "SCALE " + scales[ratio] + " = 1'-0\"", length, sheet),
  );
}
export function callout(
  id: string,
  at: Point,
  to: Point,
  message: string,
  side?: "left" | "right",
) {
  layer("A-ANNO", () =>
    d.leader(message.split("\n"), {
      id,
      style: "INTERIOR NOTES",
      at,
      to,
      ...(side && { side }),
      color: "ByLayer",
      mask: { offsetFactor: 1.16 },
    }),
  );
}
export function tag(x: number, y: number, title: string, h = 0.134) {
  layer("A-ANNO", () =>
    d.paragraph(title, {
      at: [x, y],
      height: h,
      style: "Book",
      align: "center",
      valign: "middle",
      color: "ByLayer",
      mask: { offsetFactor: 1.24 },
    }),
  );
}
type ViewBox = readonly [number, number, number, number];
export function project(
  sheet: Sheet,
  id: string,
  at: Point,
  bounds: ViewBox,
  ratio: Ratio,
  options: { equipment?: boolean; elevation?: Point; freeze?: string[] } = {},
) {
  const [x0, y0, x1, y1] = bounds;
  const unit = options.elevation ? 1 : 12;
  const step = unit / ratio,
    [L, B] = at;
  const origin = options.elevation ?? [0, 0];
  const w = step * (x1 - x0),
    h = step * (y1 - y0);
  const x = (v: number) => L + (v - x0) * step,
    y = (v: number) => B + (v - y0) * step;
  const p = (a: number, b: number): Point => [x(a), y(b)];
  const map = ([a, b]: Point) => p(a, b);
  const frozenLayers = [
    "A-ANNO-DIMS",
    "A-ANNO-NOTE",
    "A-NOTE",
    "A-STAIR",
    ...(options.equipment ? [] : ["A-ACCESS"]),
    ...(options.freeze ?? []),
  ];
  layer("G-VPORT", () =>
    sheet.viewport(at, w, h, {
      center: [origin[0] + ((x0 + x1) * unit) / 24, origin[1] + ((y0 + y1) * unit) / 24],
      id,
      ratio,
      frozenLayers,
    }),
  );
  let serial = 0;
  const lead = (message: string, elbow: Point, tip: Point, side?: "left" | "right") =>
    callout(id + "-note-" + ++serial, map(elbow), map(tip), message, side);
  const name = (a: number, b: number, value: string, height = 0.134) =>
    tag(x(a), y(b), value, height);
  function chain(
    axis: "x" | "y",
    stops: readonly number[],
    base: number | readonly number[],
    pos: number,
  ) {
    const pt = (a: number, b: number) => (axis === "x" ? p(a, b) : p(b, a));
    const offset = (i: number) => (typeof base === "number" ? base : base[i]);
    layer("A-DETAIL", () => {
      for (let j = 1; j < stops.length; j++) {
        d.linearDimension(
          pt(stops[j - 1], offset(j - 1)),
          pt(stops[j], offset(j)),
          pt(stops[j], pos),
          { style: "DETAIL " + ratio, along: axis, color: [80, 80, 80] },
        );
      }
    });
  }
  const dx = (stops: readonly number[], from: number | readonly number[], where: number) =>
    chain("x", stops, from, where);
  const dy = (stops: readonly number[], from: number | readonly number[], where: number) =>
    chain("y", stops, from, where);
  return {
    id,
    x,
    y,
    p,
    map,
    w,
    h,
    left: L,
    bottom: B,
    right: L + w,
    top: B + h,
    step,
    ratio,
    lead,
    name,
    dx,
    dy,
  };
}
export type Projection = ReturnType<typeof project>;
export type Tools = ReturnType<typeof inchTools>;
// Each assembly also carries its plotted reference under the full-size
// block in model space, below the crop limit of the viewports.
const refs: Record<string, string> = {
  "SINK-WALL": "2 / B-2   SINK WALL",
  "RANGE-WALL": "3 / B-2   RANGE WALL",
  "ISLAND-SECTION": "4 / B-2   ISLAND",
  "BATH-1-VANITY": "3 / B-3   PRIMARY VANITY",
  "BATH-2-VANITY": "4 / B-3   HALL VANITY & TUB",
  "BATH-1-SHOWER": "5 / B-3   SHOWER WALL",
  "WEST-CLOSET": "4 / B-4   W.I.C. SOUTH",
  "REACH-IN": "5 / B-4   REACH-IN",
  "WRITING-DESK": "6 / B-4   WRITING DESK",
};
export function elevation(
  id: string,
  origin: Point,
  span: number,
  draw: (t: Tools) => void,
  height = 108,
  below = 3,
) {
  const block = "EL-" + id;
  part(block, draw);
  layer(id === "ISLAND-SECTION" ? "A-SECT" : "A-ELEV", () =>
    put(block, ...origin, 0, 1, "elevation-" + id),
  );
  layer("A-REF", () =>
    d.text([origin[0] + span / 24, origin[1] - 0.81], refs[id], {
      height: 0.26,
      style: "Book",
      color: "ByLayer",
      align: "center",
      valign: "middle",
    }),
  );
  return (sheet: Sheet, at: Point, ratio: Ratio = 24) =>
    project(sheet, "view-" + id, at, [-4, -below, span + 4, height + 3], ratio, { elevation: origin, freeze: ["A-REF"] });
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
  layer("A-ANNO-SCHD", () =>
    d.table({
      at: [x, y],
      title,
      style: "B-SCHEDULE",
      header,
      columns: widths,
      titleHeight: 0.405,
      headerHeight: 0.32,
      rowHeights: rows.map(() => rh),
      rows: rows.map((row) =>
        row.map((text, index) => ({
          text,
          align: index ? ("center" as const) : ("left" as const),
        })),
      ),
    }),
  );
  return y - 0.725 - rows.length * rh;
}
export function notes(
  x: number,
  y: number,
  w: number,
  title: string,
  lines: readonly [string, number][],
  start = 1,
) {
  const h = 0.403;
  layer("A-ANNO-SCHD", () => {
    box(x, y - h, w, h, ink);
    txt(x + w / 2, y - h / 2, title, 0.144);
    const bottom = y - h - lines.reduce((a, entry) => a + entry[1], 0) - 0.16;
    box(x, bottom, w, y - bottom - h, ink);
    let v = y - h - 0.155;
    for (const [i, [value, space]] of lines.entries()) {
      d.text([x + 0.137, v], i + start + ".", {
        height: 0.1,
        style: "Book",
        valign: "top",
        color: ink,
      });
      d.paragraph(value, {
        at: [x + 0.468, v],
        width: w - 0.61,
        height: 0.1,
        style: "Book",
        color: ink,
      });
      v -= space;
    }
  });
}
