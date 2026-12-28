// Draws a floor plan of a level at an origin in model space: the walls as their clean outline,
// openings, doors, windows, stairs and fixtures, and, for an architectural sheet, the tags and
// the dimension strings.
import type { Point } from "../../../src/index.ts";
import {
  ATTIC_ACCESS,
  ENTRY,
  GARAGE_STEPS,
  LANAI,
  LANAI_SLAB,
  POWDER,
  sf,
  STAIR,
  W,
  DEPTH,
  LEVELS,
  WINDOW_MARKS,
  type Level,
  type Opening,
  type Rect,
} from "../model/house.ts";
import { alongXOf as alongX, shift, widthOf as openingWidth } from "../model/geometry.ts";
import { dimString, H, LAYERS, width, put, type D, type View } from "./kit.ts";

export interface PlanLayers {
  wall: string;
  low: string;
  door: string;
  glaz: string;
  fixt: string;
  stair: string;
  ovhd: string;
}

export const ARCH_LAYERS: PlanLayers = {
  wall: LAYERS.wall,
  low: LAYERS.wallLow,
  door: LAYERS.door,
  glaz: LAYERS.glaz,
  fixt: LAYERS.fixt,
  stair: LAYERS.stair,
  ovhd: LAYERS.ovhd,
};

/** Every layer the base plan under the MEP sheets: one gray layer. */
const BASE_LAYERS: PlanLayers = {
  wall: LAYERS.base,
  low: LAYERS.base,
  door: LAYERS.base,
  glaz: LAYERS.base,
  fixt: LAYERS.base,
  stair: LAYERS.base,
  ovhd: LAYERS.base,
};

const inside = (r: Rect, x: number, y: number) => x > r[0] && x < r[2] && y > r[1] && y < r[3];

/** The stretches of the cells `0` to `count` that `holds` picks, each from its start to its end. */
function runs(count: number, holds: (i: number) => boolean): [number, number][] {
  const found: [number, number][] = [];
  let start: number | undefined;

  for (let i = 0; i <= count; i++) {
    const on = i < count && holds(i);

    if (on) start ??= i;
    else if (start !== undefined) {
      found.push([start, i]);
      start = undefined;
    }
  }

  return found;
}

/**
 * The outline of the union of wall rectangles, less the cuts, as lines merged along each run.
 * The walls are axis-aligned, so a grid of every x and y they hold decides each cell.
 */
export function wallOutline(walls: readonly Rect[], cuts: readonly Rect[]): [Point, Point][] {
  const xs = [...new Set([...walls, ...cuts].flatMap((r) => [r[0], r[2]]))].sort((a, b) => a - b);
  const ys = [...new Set([...walls, ...cuts].flatMap((r) => [r[1], r[3]]))].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const filled: boolean[][] = [];

  for (let i = 0; i < nx; i++) {
    filled.push([]);

    for (let j = 0; j < ny; j++) {
      const cx = (xs[i]! + xs[i + 1]!) / 2;
      const cy = (ys[j]! + ys[j + 1]!) / 2;
      filled[i]!.push(walls.some((r) => inside(r, cx, cy)) && !cuts.some((r) => inside(r, cx, cy)));
    }
  }

  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && filled[i]![j]!;
  const lines: [Point, Point][] = [];

  // Horizontal edges, then vertical.
  for (let j = 0; j <= ny; j++)
    for (const [a, b] of runs(nx, (i) => at(i, j - 1) !== at(i, j)))
      lines.push([
        [xs[a]!, ys[j]!],
        [xs[b]!, ys[j]!],
      ]);

  for (let i = 0; i <= nx; i++)
    for (const [a, b] of runs(ny, (j) => at(i - 1, j) !== at(i, j)))
      lines.push([
        [xs[i]!, ys[a]!],
        [xs[i]!, ys[b]!],
      ]);

  return lines;
}

export const openingCenter = (o: Opening): Point => [
  (o.cut[0] + o.cut[2]) / 2,
  (o.cut[1] + o.cut[3]) / 2,
];

/** Draws one door leaf and its swing. */
function leaf(d: D, o: Opening, hinge: "start" | "end", w: number, from: number): void {
  const [x0, y0, x1, y1] = o.cut;
  const s = o.swing ?? 1;

  const dir = hinge === "start" ? 1 : -1;

  if (alongX(o)) {
    const y = s > 0 ? y1 : y0;
    d.line([from, y], [from, y + s * w]);
    const a0 = s > 0 ? (dir > 0 ? 0 : 90) : dir > 0 ? 270 : 180;
    d.arc([from, y], w, a0, a0 + 90);
  } else {
    const x = s > 0 ? x1 : x0;
    d.line([x, from], [x + s * w, from]);
    const a0 = s > 0 ? (dir > 0 ? 0 : 270) : dir > 0 ? 90 : 180;
    d.arc([x, from], w, a0, a0 + 90);
  }
}

/** Draws an opening's door or window in its cut. */
function opening(d: D, o: Opening, L: PlanLayers): void {
  const [x0, y0, x1, y1] = o.cut;
  const ax = alongX(o);
  const w = openingWidth(o);
  const start = ax ? x0 : y0;
  const end = ax ? x1 : y1;
  const lo = ax ? y0 : x0;
  const hi = ax ? y1 : x1;
  const mid = (lo + hi) / 2;
  // A point `along` the wall and `across` it, and the line between two of them.
  const p = (along: number, across: number): Point => (ax ? [along, across] : [across, along]);
  const seg = (a: number, c: number, b: number, c2 = c): [Point, Point] => [p(a, c), p(b, c2)];

  switch (o.kind) {
    case "window": {
      d.layer(L.glaz, () => {
        for (const c of [lo, hi, mid - 0.75, mid + 0.75]) d.line(...seg(start, c, end));
      });

      return;
    }

    case "door":
      d.layer(L.door, () => leaf(d, o, o.hinge ?? "start", w, o.hinge === "end" ? end : start));

      return;
    case "double":
      d.layer(L.door, () => {
        leaf(d, o, "start", w / 2, start);
        leaf(d, o, "end", w / 2, end);
      });

      return;
    case "slider":
      d.layer(L.door, () => {
        // Four panels, two fixed outside and two that slide inside them.
        const q = w / 4;

        for (let k = 0; k < 4; k++) {
          const c = mid + (k === 1 || k === 2 ? -1.25 : 1.25);
          d.line(...seg(start + k * q, c, start + (k + 1) * q + (k < 3 ? 2 : 0)));
        }
      });
      d.layer(L.glaz, () => {
        d.line(...seg(start, lo, end));
        d.line(...seg(start, hi, end));
      });

      return;
    case "overhead":
      d.layer(L.door, () => {
        d.line(...seg(start, hi - 1, end));
        d.line(...seg(start, hi - 2.5, end));
      });
      d.layer(L.ovhd, () => {
        // The door's tracks overhead, back to its opener.
        d.line(...seg(start, hi, start, hi + 108));
        d.line(...seg(end, hi, end, hi + 108));
      });

      return;
    case "bifold":
      d.layer(L.door, () => {
        const n = 4;
        const q = w / n;
        const pts: Point[] = [];

        for (let k = 0; k <= n; k++) pts.push(p(start + k * q, hi + (k % 2 === 1 ? 6 : 0)));

        d.polyline(pts);
      });

      return;
    case "cased":
      d.layer(L.ovhd, () => {
        d.line(...seg(start, mid, end));
      });

      return;
  }
}

/** The drawing calls the stairs and fixtures make, so a plan can draw them at its origin. */
interface PlanPen {
  line(from: Point, to: Point): void;
  polyline(points: readonly Point[], closed?: boolean): void;
  rect(at: Point, width: number, height: number): void;
  circle(center: Point, radius: number): void;
  /** Draws what `draw` draws on layer `name`. */
  layer(name: string, draw: () => void): void;
}

type Xf = (p: Point) => Point;

const xf = (at: Point, rot: number): Xf => {
  const t = (rot * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);

  return ([x, y]) => [at[0] + x * c - y * s, at[1] + x * s + y * c];
};

const ring = (f: Xf, cx: number, cy: number, rx: number, ry: number, n = 20): Point[] => {
  const pts: Point[] = [];

  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    pts.push(f([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]));
  }

  return pts;
};

const box = (d: PlanPen, f: Xf, x0: number, y0: number, x1: number, y1: number) =>
  d.polyline([f([x0, y0]), f([x1, y0]), f([x1, y1]), f([x0, y1])], true);

/** Fixtures, each drawn from its back edge at `at`, facing the room at `rot` degrees. */
export const FIXTURES = {
  toilet(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -10, 0, 10, 8);
    d.polyline(ring(f, 0, 18, 7.5, 10), true);
  },
  lav(d: PlanPen, at: Point, rot: number, width: number) {
    const f = xf(at, rot);
    box(d, f, -width / 2, 0, width / 2, 22);
    d.polyline(ring(f, 0, 11, 8, 6), true);
  },
  doubleLav(d: PlanPen, at: Point, rot: number, width: number) {
    const f = xf(at, rot);
    box(d, f, -width / 2, 0, width / 2, 22);
    d.polyline(ring(f, -width / 4, 11, 8, 6), true);
    d.polyline(ring(f, width / 4, 11, 8, 6), true);
  },
  tub(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -30, 0, 30, 32);
    d.polyline(ring(f, 0, 16, 26, 12, 28), true);
  },
  shower(d: PlanPen, at: Point, rot: number, w: number, depth: number) {
    const f = xf(at, rot);
    box(d, f, -w / 2, 0, w / 2, depth);
    d.line(f([-w / 2, 0]), f([w / 2, depth]));
    d.line(f([w / 2, 0]), f([-w / 2, depth]));
    d.circle(f([0, depth / 2]), 2);
  },
  counter(d: PlanPen, x0: number, y0: number, x1: number, y1: number) {
    d.rect([x0, y0], x1 - x0, y1 - y0);
  },
  sink(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -16, 3, -1, 19);
    box(d, f, 1, 3, 16, 19);
  },
  range(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -15, 0, 15, 24);

    for (const [x, y] of [
      [-7, 7],
      [7, 7],
      [-7, 17],
      [7, 17],
    ] as const)
      d.circle(f([x, y]), 4);
  },
  fridge(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -18, 0, 18, 30);
    d.line(f([-18, 30]), f([18, 0]));
  },
  washerDryer(d: PlanPen, at: Point, rot: number) {
    const f = xf(at, rot);
    box(d, f, -28, 0, -1, 27);
    box(d, f, 1, 0, 28, 27);
    d.circle(f([-14.5, 13.5]), 10);
  },
  waterHeater(d: PlanPen, at: Point) {
    d.circle(at, 11);
  },
};

/** The main stair going north from `y0`, with the cut and the arrow. */
function stairs(d: PlanPen, level: "L1" | "L2", L: PlanLayers): void {
  const { x0, x1, y0, treads } = STAIR;
  const run = STAIR.tread;
  d.layer(L.stair, () => {
    for (let k = 0; k <= treads; k++) {
      const y = y0 + k * run;

      if (level === "L1" && k > 9) continue;
      d.line([x0, y], [x1, y]);
    }

    // The handrail and the arrow up the run.
    d.line([x0 + 3, y0], [x0 + 3, y0 + treads * run]);
    const mid = (x0 + x1) / 2;

    if (level === "L1") {
      d.line([x0, y0 + 9.6 * run], [x1, y0 + 8.4 * run]);
      d.polyline([
        [mid, y0 + 6],
        [mid, y0 + 8.4 * run],
      ]);
    } else {
      d.polyline([
        [mid, y0 + treads * run - 6],
        [mid, y0 + 6],
      ]);
    }
  });

  if (level === "L1") {
    d.layer(L.ovhd, () => {
      for (let k = 10; k <= treads; k++) d.line([x0, y0 + k * run], [x1, y0 + k * run]);
    });
  }
}

/** The fixtures of a level. */
function fixtures(d: PlanPen, level: "L1" | "L2", L: PlanLayers): void {
  d.layer(L.fixt, () => {
    if (level === "L1") {
      // Kitchen: counters on the north and west walls, the island, the sink under the window.
      // The west counter stops short of doors 105 and 107; the fridge stands past door 107.
      FIXTURES.counter(d, 172.5, 496, 379.5, 520);
      FIXTURES.counter(d, 136.5, 354, 160.5, 434);
      FIXTURES.counter(d, 204, 384, 312, 426);
      FIXTURES.sink(d, [252, 520], 180);
      FIXTURES.range(d, [136.5, 394], -90);
      FIXTURES.fridge(d, [136.5, 494], -90);
      // Laundry, powder and the water heater in the garage.
      FIXTURES.washerDryer(d, [70, 408], 180);
      // Powder room: the water closet's centerline 20" from the north wall and 15" from the
      // vanity south of it, with 36" clear in front (FBC-R P2705.1).
      FIXTURES.toilet(d, [8, POWDER.wc], -90);
      FIXTURES.lav(d, [8, POWDER.vanity], -90, POWDER.vanityWidth);
      FIXTURES.waterHeater(d, [240, 262]);
    } else {
      // Bath 2.
      FIXTURES.tub(d, [141, 312], 180);
      FIXTURES.toilet(d, [80, 240], -90);
      FIXTURES.lav(d, [141, 208.5], 0, 48);
      // Owner's bath.
      FIXTURES.doubleLav(d, [501, 168], 180, 96);
      FIXTURES.shower(d, [570, 6], 0, 84, 48);
      FIXTURES.tub(d, [430, 6], 0);
      FIXTURES.toilet(d, [618, 120], 90);
    }
  });
}

/** Draws a level's plan at `origin`. */
export function drawPlan(
  d: D,
  origin: Point,
  level: Level,
  L: PlanLayers,
  which: "L1" | "L2",
): void {
  const o = (p: Point): Point => [origin[0] + p[0], origin[1] + p[1]];

  const walls = level.walls.map((r) => shift(r, origin));
  const cuts = level.openings.map((x) => shift(x.cut, origin));
  d.layer(L.wall, () => {
    for (const [a, b] of wallOutline(walls, cuts)) d.line(a, b);
  });
  d.layer(L.low, () => {
    for (const [a, b] of wallOutline(
      level.low.map((r) => shift(r, origin)),
      [],
    ))
      d.line(a, b);
  });

  for (const op of level.openings) opening(d, { ...op, cut: shift(op.cut, origin) }, L);
  const shifted = shiftedPen(d, origin);
  stairs(shifted, which, L);
  fixtures(shifted, which, L);

  if (which === "L2") {
    d.layer(L.ovhd, () => {
      const [a0, b0, a1, b1] = shift(ATTIC_ACCESS, origin);
      d.rect([a0, b0], a1 - a0, b1 - b0);
      d.line([a0, b0], [a1, b1]);
      d.line([a0, b1], [a1, b0]);
    });

    return;
  }

  extras(d, origin, L);
  const [x0, y0, x1, y1] = shift(LANAI, origin);
  d.layer(L.wall, () => {
    // The lanai's slab edge and its columns.
    d.polyline([
      [x0, y0],
      [x0, y1],
      [x1, y1],
      [x1, y0],
    ]);

    for (const cx of [x0, x1 - 12]) d.rect([cx, y1 - 12], 12, 12);
  });
  d.layer(L.ovhd, () => {
    // The beam over the porch, and the lanai's beam.
    d.line(o([272, 4]), o([376, 4]));
    d.line([x0, y1 - 6], [x1, y1 - 6]);
  });
}

/** A straight stair from `y`, `dir` up or down the page: a line at each riser, and its two sides. */
export function stairOutline(
  d: D,
  stair: { x0: number; x1: number; risers: number; tread: number },
  y: number,
  dir: 1 | -1,
  o: (p: Point) => Point,
): void {
  const at = (k: number) => y + dir * k * stair.tread;

  for (let k = 0; k < stair.risers; k++) d.line(o([stair.x0, at(k)]), o([stair.x1, at(k)]));

  for (const x of [stair.x0, stair.x1]) d.line(o([x, y]), o([x, at(stair.risers - 1)]));
}

/** The first floor's steps and guards, all from the model. */
function extras(d: D, origin: Point, L: PlanLayers): void {
  const o = (p: Point): Point => [origin[0] + p[0], origin[1] + p[1]];
  d.layer(L.stair, () => {
    // Garage steps at door 103: the landing's edge, the treads and a handrail on the east.
    const g = GARAGE_STEPS;
    const edge = g.top - g.landing;

    for (let k = 0; k < g.risers; k++)
      d.line(o([g.x0, edge - k * g.tread]), o([g.x1, edge - k * g.tread]));
    d.line(o([g.x0, g.top]), o([g.x0, edge - (g.risers - 1) * g.tread]));
    d.line(o([g.x1, g.top]), o([g.x1, edge - (g.risers - 1) * g.tread]));
    d.line(o([g.x1 - 2, g.top - 6]), o([g.x1 - 2, edge - (g.risers - 1) * g.tread]));
    // The front entry stair, south of the porch, with a handrail each side.
    const e = ENTRY;
    stairOutline(d, e, 0, -1, o);

    for (const x of [e.x0 + 2, e.x1 - 2]) d.line(o([x, 6]), o([x, -(e.risers - 1) * e.tread - 12]));
    // Lanai steps down to the pool deck.
    const ls = LANAI_SLAB.steps;
    const top = LANAI[3];
    stairOutline(d, ls, top, 1, o);

    for (const x of [ls.x0 + 2, ls.x1 - 2])
      d.line(o([x, top - 6]), o([x, top + (ls.risers - 1) * ls.tread + 12]));
  });
  d.layer(L.low, () => {
    // 36" guards at the porch's open edge, each side of the stair, and on the lanai's open sides.
    // Each guard is drawn as the legend shows it, two lines 2" apart, and returns to the
    // stair's handrails.
    for (const [a, b] of [
      [272, ENTRY.x0 + 2],
      [ENTRY.x1 - 2, 376],
    ] as const)
      d.rect(o([a, 0]), b - a, 2);
    const [x0, y0, x1, y1] = LANAI;
    d.rect(o([x0, y0]), 2, y1 - y0);
    d.rect(o([x1 - 2, y0]), 2, y1 - y0);
    d.rect(o([x0, y1 - 2]), LANAI_SLAB.steps.x0 + 2 - x0, 2);
    d.rect(o([LANAI_SLAB.steps.x1 - 2, y1 - 2]), x1 - LANAI_SLAB.steps.x1 + 2, 2);
  });
}

/** A pen that draws on `d` shifted by `origin`. */
function shiftedPen(d: D, origin: Point): PlanPen {
  const s = (p: Point): Point => [p[0] + origin[0], p[1] + origin[1]];

  return {
    line: (from, to) => d.line(s(from), s(to)),
    polyline: (points, closed) => d.polyline(points.map(s), closed),
    rect: (at, width, height) => d.rect(s(at), width, height),
    circle: (center, radius) => d.circle(s(center), radius),
    layer: (name, draw) => d.layer(name, draw),
  };
}

/** Tags of rooms, doors and windows, sized for view `v`. */
export function planTags(d: D, origin: Point, level: Level, v: View): void {
  const o = (p: Point): Point => [origin[0] + p[0], origin[1] + p[1]];
  d.layer(LAYERS.tags, () => {
    for (const room of level.rooms) {
      const [x0, y0, x1, y1] = room.rect;
      const at = room.tagAt ?? [(x0 + x1) / 2, (y0 + y1) / 2];
      const area = Math.round(room.area ?? sf(room.rect));
      const small = x1 - x0 < 80 || y1 - y0 < 60;
      d.insert("ROOM TAG", o(at), {
        scale: v.p(1),
        attributes: {
          ROOM: room.name,
          AREA: small ? "" : room.ceiling ? `${area} SF  |  ${room.ceiling}` : `${area} SF`,
        },
      });
    }

    for (const op of level.openings) {
      if (!op.tag) continue;
      const [cx, cy] = openingCenter(op);
      const ax = alongX(op);
      // A tag sits off the wall on the inside of the opening's swing, or on the room side.
      const off = v.p(0.3);
      const sideX = cx > 312 ? -1 : 1;
      const sideY = cy > 264 ? -1 : 1;

      const at: Point = ax
        ? [cx, cy + (op.tagSide ?? sideY) * off]
        : [cx + (op.tagSide ?? sideX) * off, cy];

      if (op.kind === "window") {
        d.insert("WINDOW TAG", o(at), { scale: v.p(1), attributes: { WINDOW: op.tag } });
        const mark = WINDOW_MARKS.get(op);

        if (mark)
          put(d, [o(at)[0], o(at)[1] - v.p(0.17)], mark, v.p(H.small), {
            align: "center",
            valign: "top",
          });
      } else d.insert("DOOR TAG", o(at), { scale: v.p(1), attributes: { DOOR: op.tag } });
    }
  });
}

/** The exterior dimension strings of a level: openings, jogs and overall, on all four sides. */
export function planDims(d: D, origin: Point, level: Level, v: View): void {
  const o = (p: Point): Point => [origin[0] + p[0], origin[1] + p[1]];
  const ext = level.openings.filter((x) => x.exterior);
  const gap = v.p(0.375);
  const first = v.p(0.75);
  d.layer(LAYERS.dims, () => {
    for (const side of ["S", "N", "E", "W"]) {
      const horizontal = side === "S" || side === "N";
      const faceY = side === "S" ? 0 : DEPTH;
      const faceX = side === "W" ? 0 : W;

      const onFace = ext.filter((x) =>
        horizontal
          ? alongX(x) && (side === "S" ? x.cut[1] < 100 : x.cut[3] > DEPTH - 20)
          : !alongX(x) && (side === "W" ? x.cut[0] < 20 : x.cut[2] > W - 20),
      );

      const centers = onFace.map((x) => (horizontal ? openingCenter(x)[0] : openingCenter(x)[1]));
      const ends = horizontal ? [0, W] : [0, DEPTH];
      const jogs = horizontal && side === "S" && level.name === "FIRST FLOOR" ? [264, 376] : [];
      const dir = side === "S" || side === "W" ? -1 : 1;
      const line = (k: number) => (horizontal ? faceY : faceX) + dir * (first + gap * k);

      const pts = (values: number[]): Point[] =>
        values.map((a) => o(horizontal ? [a, faceY] : [faceX, a]));

      const strings = [
        [...ends, ...jogs, ...centers],
        ...(jogs.length ? [[...ends, ...jogs]] : []),
        ends,
      ];

      strings.forEach((values, k) => {
        const at = horizontal ? origin[1] + line(k) : origin[0] + line(k);
        dimString(d, v, pts(values), horizontal ? "x" : "y", at);
      });
    }
  });
}

/**
 * A floor's plan screened under an MEP sheet, with its room names. `nameAt` moves a name the
 * sheet's own work would cover, by floor and room. Returns where every name goes, the narrow
 * rooms' too, whose names are left out.
 */
export function screenedPlan(
  d: D,
  v: View,
  origin: Point,
  floor: "L1" | "L2",
  nameAt: ReadonlyMap<string, Point>,
): { name: string; at: Point }[] {
  const level = LEVELS[floor];
  drawPlan(d, origin, level, BASE_LAYERS, floor);

  const names = level.rooms.map(({ name, rect: [x0, y0, x1] }) => {
    const [x, y] = nameAt.get(`${floor}/${name}`) ?? [(x0 + x1) / 2, y0 + v.p(0.12)];

    return { name, at: [origin[0] + x, origin[1] + y] satisfies Point, room: x1 - x0 };
  });

  d.layer(LAYERS.base, () => {
    for (const { name, at, room } of names)
      if (room >= v.p(width(name, H.note) + 0.1))
        put(d, at, name, v.p(H.note), { align: "center" });
  });

  return names;
}
