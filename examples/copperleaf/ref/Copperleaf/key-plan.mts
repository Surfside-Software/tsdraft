// Key plans share the openings of the full-size plan. Each block is drawn in paper inches.
import { block, box, line, fill, txt, ink, type RGB } from "./draft.mts";
import { copper } from "./porch-mark.mts";
import { k as kitchen } from "./kitchen.mts";
import { wallRuns } from "./plan.mts";

type Zone = readonly [left: number, bottom: number, right: number, top: number];
const closet: Zone = [42, 11, 48, 17];
const sheets: { name: string; focus: string; zones: Zone[] }[] = [
  { name: "FLOOR PLAN", focus: "FRONT PORCH", zones: [[0, -12, 56, 0]] },
  {
    name: "KITCHEN & UTILITY",
    focus: "KITCHEN & UTILITY",
    zones: [
      [14, 21, 34, 36],
      [34, 22, 42, 36],
    ],
  },
  {
    name: "BATHROOMS & CLOSET",
    focus: "BATHS & CLOSET",
    zones: [[0, 14, 9, 22], [48, 11, 56, 22], closet],
  },
  {
    name: "LAYOUT & OPENINGS",
    focus: "OPENINGS",
    zones: [[0,0,56,1],[0,35,56,36],[0,1,1,35],[55,1,56,35]],
  },
  {
    name: "EAST & WEST ELEVATIONS",
    focus: "EAST / WEST",
    zones: [
      [0, -12, 56, -11],
      [0, 35, 56, 36],
    ],
  },
  {
    name: "NORTH & SOUTH ELEVATIONS",
    focus: "NORTH / SOUTH",
    zones: [
      [0, -12, 1, 36],
      [55, -12, 56, 36],
    ],
  },
  {
    name: "ROOF PLAN & CRITERIA",
    focus: "ROOF PLAN",
    zones: [[-1.5,-13.5,57.5,37.5]],
  },
  {
    name: "FOUNDATION PLAN",
    focus: "FOOTINGS",
    zones: [
      [0, -12, 56, -10.3],
      [0, 0, 56, 1.95],
      [0, 34, 56, 36],
      [0, -12, 1, 36],
      [55, -12, 56, 36],
    ],
  },
  {
    name: "MASONRY & LINTELS",
    focus: "WALLS",
    zones: [
      [0, -0.6, 56, 1.3],
      [0, 34.7, 56, 36.6],
      [-0.6, 0, 1.3, 36],
      [54.7, 0, 56.6, 36],
    ],
  },
  {
    name: "ROOF FRAMING PLAN",
    focus: "BEARING LINES",
    zones: [
      [0, -12, 56, -10],
      [0, -0.5, 56, 1.5],
      [0, 34.5, 56, 36.5],
    ],
  },
  {
    name: "STRUCTURAL SECTIONS",
    focus: "SECTIONS",
    zones: [
      [10.75, -12, 13.25, 36],
      [3.5, 34, 10.5, 36],
      [24, 0, 32, 2],
    ],
  },
  {
    name: "CONNECTION DETAILS",
    focus: "CONNECTIONS",
    zones: [
      [22, -12, 25, -9],
      [40, 0, 46, 1.1],
      [29.375, 34, 34.375, 43],
      [22, 0, 24.75, 1.1],
      [5, 34, 9, 36],
    ],
  },
  {
    name: "PAIRED TRUSSES",
    focus: "TYPICAL AND END PAIRS",
    zones: [
      [0, -12, 1.25, 36],
      [10.98, -12, 13.02, 36],
      [54.75, -12, 56, 36],
    ],
  },
  {
    name: "SUPPORT DETAILS",
    focus: "END WALLS AND BASES",
    zones: [
      [0, 0, 1, 36],
      [55, 0, 56, 36],
      [21.8, -12, 25.3, -9.4],
      [30.7, -12, 34.2, -9.4],
    ],
  },
  {
    name: "LATERAL FRAMING",
    focus: "CEILING AND EAVES",
    zones: [[0.83, 0.83, 55.17, 35.17]],
  },
  {
    name: "FOUNDATION DETAILS",
    focus: "STEMS AND FOOTINGS",
    zones: [
      [-1, -3.25, 57, 4.25],
      [-1, 33, 57, 38],
      [-1, 4.25, 2, 33],
      [54, 4.25, 57, 33],
      [-0.75, -12.45, 56.75, -9.95],
    ],
  },
  {name:"SUPPORTS & OPENINGS",focus:"RESERVATIONS",zones:[[3,-10,7,-1],[54,4,56,10],[34,-11.9,52,1]]},
  {name:"MECHANICAL PLAN",focus:"HEAT PUMP & AIR",zones:[[0,0,56,36],[40.5,36,44.5,38.5]]},
  {name:"ELECTRICAL PLANS",focus:"POWER & LIGHT",zones:[[0,-12,56,36]]},
  {name:"PLUMBING PLANS",focus:"WATER & WASTE",zones:[[0,14,9,22],[48,11,56,22],[19,32,27,36],[34,22,42,36],[50,-12,53,1],[35,-12,37.5,1]]},
  {name:"PLUMBING ISOMETRICS",focus:"DISTRIBUTION",zones:[[0,13,9,22],[47,10,56,22],[17,32,27,36],[34,22,42,36],[35,-12,37,21],[51,-12,53,2]]},
];
const sheetID = (i: number) => i < 6 ? "B-" + (i + 1) : i <= 16 ? "S-" + (i - 5) : ["M-1","E-1","P-1","P-2"][i-17];
const tint: RGB = [232, 161, 117];
const dim: RGB = [140, 145, 145];
const center = (32.80266 + 35.76504) / 2;

for (const [i, { focus, zones }] of sheets.entries()) {
  block("KEY PLAN " + sheetID(i), () => {
    const k = 0.042,
      x = (a: number) => center + k * (a - 28),
      y = (a: number) => 13.6 + k * a;
    const patch = ([a, b, c, e]: Zone, col: RGB) => fill(x(a), y(b), k * (c - a), k * (e - b), col);
    const path = (a: number, b: number, c: number, e: number, col: RGB, lw = 0.18) =>
      line(x(a), y(b), x(c), y(e), col, lw);
    for (const z of zones) patch(z, i < 6 ? tint : [194, 194, 194]);
    for (const [a, b, c, e] of wallRuns) patch([a, b, c, e], ink);
    box(x(0), y(0), k * 56, k * 36, ink, undefined, 0.25);
    path(0, -12, 56, -12, ink, 0.25);
    for (const a of [0, 56]) path(a, -12, a, 0, ink, 0.25);
    for (const a of [29.375, 34.375]) path(a, 36, a, 43, ink);
    for (const b of [40, 41, 42, 43]) path(29.375, b, 34.375, b, ink, 0.15);
    for (const a of [24, 32]) path(a, -15, a, -12, ink);
    for (const b of [-13, -14, -15]) path(24, b, 32, b, ink, 0.15);
    for (const a of [0.8, 8.38, 15.96, 23.55, 32.45, 40.04, 47.62, 55.2]) {
      patch([a - 0.77, -11.97, a + 0.77, -10.43], ink);
    }
    for (const a of [0.8, 55.2]) patch([a - 0.77, -1.62, a + 0.77, -0.08], ink);
    for (const b of [11.625, 24.375]) path(1.875, b, 7.875, b, dim);
    // The island and kitchen counters locate the open kitchen in the great room.
    for (const z of [
      [kitchen.west, kitchen.ref[0], kitchen.edge, kitchen.back],
      [kitchen.edge, kitchen.north, kitchen.topEnd, kitchen.back],
      [
        kitchen.island.x,
        kitchen.island.y,
        kitchen.island.x + kitchen.island.w,
        kitchen.island.y + kitchen.island.h,
      ],
    ] as const) {
      box(
        x(z[0]),
        y(z[1]),
        k * (z[2] - z[0]),
        k * (z[3] - z[1]),
        i === 1 ? copper : dim,
        undefined,
        0.15,
      );
    }
    txt(center, 12.645, focus, 0.104, i < 6 ? copper : ink, "Sans");
  });
}
export const register = [
  ["G-1", "COVER"],
  ["C-1", "EXISTING CONDITIONS"],
  ["C-2", "PROPOSED SITE PLAN"],
  ["C-3", "DRAINAGE & GRADING"],
  ["C-4", "SECTIONS & DETAILS"],
  ["C-5", "FOUNDATION GRADING"],
  ["C-6", "REAR DRAINAGE"],
  ["C-7", "DRIVEWAY & R/W"],
  ...sheets.map(({ name }, i) => [sheetID(i), name]),
];
/** The name of each discipline, by the letter its sheet numbers start with. */
export const disciplines: Record<string, string> = {
  G: "GENERAL",
  C: "CIVIL",
  B: "BUILDING",
  S: "STRUCTURAL",
  M: "MECHANICAL",
  E: "ELECTRICAL",
  P: "PLUMBING",
};
/** Whether sheet `i` of the register is the first of its discipline. */
export const startsDiscipline = (i: number) => i === 0 || register[i][0][0] !== register[i - 1][0][0];
export const sheetsInSet = register.length;
export const indexStep = 5.57 / (sheetsInSet - 1);
export const indexY = (i: number) => 13.34 - i * indexStep;
export function index() {
  txt(32.98, 13.558, "SHEET INDEX", 0.1, ink, "Sans", "left");

  register.forEach(([id, name], i) => {
    const y = indexY(i);
    if (startsDiscipline(i))
      line(32.93, y + indexStep / 2, 35.64, y + indexStep / 2, dim, 0.18);
    txt(33.126, y, id, 0.107, ink, "Book", "left");
    txt(33.57, y, name, 0.101, ink, "Book", "left");
  });
}
