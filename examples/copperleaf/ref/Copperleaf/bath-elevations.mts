import { type Sheet } from "tsdraft";
import { white, mid, light, detail, graphite, wash, part } from "./draft.mts";
import { type Tools, elevation, label } from "./details.mts";
import { room, plinth, front, pair, drawers, bond, baseboard } from "./millwork.mts";
import { bath } from "./baths.mts";
import A0 from "../../services/risers.json" with {type:"json"};
const plate=A0.plate;
part("EL-BATH-DUPLEX",({round,l})=>{
  round(-plate.w/2,-plate.h/2,plate.w,plate.h,0.21,graphite,white,.2);
  for (const x of [-.86,.86]){
    round(x-.68,-.81,1.36,1.62,.48,detail,white,.15);
    for(const z of [-.28,.28])l(x-.08,z,x+.28,z,mid,.13);
  }
});
const primary = (bath.primary.east - bath.primary.west) * 12;
const hall = (bath.hall.east - bath.hall.west) * 12;
const tower = primary - 72,
  WC = primary - 48;

part("EL-FOLDED-TOWEL", ({ round, l }) => {
  round(0, 0, 11.26, 2.64, 1.28, detail, wash);
  l(1.36, 0.69, 9.93, 0.69, light, 0.13);
  for (const x of [2.92, 3.28]) l(x, 0.69, x, 2.58, light, 0.13);
});
part("EL-LAV-TAP", ({ l, round, b }) => {
  for (const u of [-4, 4]) {
    round(u - 0.79, 0, 1.58, 0.62, 0.18, mid, white);
    b(u - 0.46, 0.61, 0.92, 1.81, mid, white);
    round(u < 0 ? u - 1.94 : u - 0.54, 2.35, 2.48, 0.52, 0.2, mid, white);
  }
  round(-0.94, 0, 1.88, 0.78, 0.25, mid, white);
  b(-0.58, 0.76, 1.16, 4.44, mid, white);
  round(-0.74, 4.1, 1.48, 1.9, 0.69, graphite, wash);
  l(-0.64, 4.85, 0.64, 4.85, detail);
});
part("EL-VANITY-LIGHT", ({ l, round, disc, b }) => {
  disc(0, 0, 2.26, white, mid);
  disc(0, 0, 1.67, white, detail);
  round(-9.5, -1.21, 19, 2.42, 1.2, graphite, wash);
  b(-1.26, -1.29, 2.52, 2.58, mid, white);
  for (const u of [-8.39, 8.39]) l(u, -1.08, u, 1.08, detail);
});
for (const width of [24, 36]) {
  part("EL-MIRROR-" + width, ({ l, a }) => {
    const r = width / 2,
      center = 38 - r;
    // An arched metal frame with an inset reveal.
    for (const offset of [0, 0.68]) {
      const radius = r - offset,
        pen = offset ? detail : graphite;
      a(0, center, radius, 0, 180, pen, offset ? 0.15 : 0.25);
      for (const s of [-1, 1]) l(s * radius, center, s * radius, offset, pen, offset ? 0.15 : 0.25);
      l(-radius, offset, radius, offset, pen, offset ? 0.15 : 0.25);
    }
    for (const [x, y, len] of [
      [-5, 14, 7.5],
      [-2.62, 14.64, 4.53],
      [0.12, 14.67, 2.63],
    ])
      l(x, y, x + 0.58 * len, y + len, [186, 186, 186], 0.15);
  });
}
part("EL-SHOWER-HEAD", ({ disc, b, round, poly, l }) => {
  disc(0, 2.59, 1.69, white, mid);
  b(-0.47, 1.65, 0.94, 1.26, mid, white);
  poly(
    [
      [-1.03, 2.19],
      [1.03, 2.19],
      [3.74, 0.37],
      [-3.74, 0.37],
    ],
    mid,
    wash,
  );
  round(-3.87, -0.32, 7.74, 0.98, 0.44, graphite, white);
  for (let i = -3; i <= 3; i++) l(i, -0.34, i, -0.71, mid);
});
part("EL-SHOWER-VALVE", ({ disc, c, round, l }) => {
  disc(0, 0, 3.24, white, graphite);
  c(0, 0, 2.77, light);
  disc(0, 0, 1.21, wash, mid);
  round(-0.42, -3.05, 0.84, 3.72, 0.38, mid, white);
  for (let i = 0; i < 5; i++) l(-1.08 + i * 0.54, 1.94, -1.08 + i * 0.54, 2.31, light, 0.13);
});
part("EL-WATER-CLOSET", ({ round, l, poly }) => {
  round(-9, 14.8, 18, 15.31, 1.64, graphite, white);
  round(-9.35, 29.96, 18.7, 1.32, 0.58, graphite, wash);
  round(5.16, 27.12, 3.24, 0.72, 0.33, mid, white);
  poly(
    [
      [-5.74, 0],
      [5.74, 0],
      [4.72, 2.1],
      [3.76, 7.92],
      [6.76, 10.83],
      [7.35, 15.64],
      [-7.35, 15.64],
      [-6.76, 10.83],
      [-3.76, 7.92],
      [-4.72, 2.1],
    ],
    graphite,
    wash,
    0.25,
  );
  round(-7.58, 15.46, 15.16, 1.41, 0.67, mid, white);
  round(-7.27, 16.91, 14.54, 1.25, 0.61, mid, wash);
  l(-5.32, 0.91, 5.32, 0.91, detail);
});
function vanity(t: Tools, start: number, width: 60 | 72) {
  const { b, insert } = t;
  plinth(t, start, width);
  b(start, 36, width, 4, mid, wash);
  b(start, 0, 1, 34.5, mid, white);
  b(start + width - 1, 0, 1, 34.5, mid, white);
  if (width === 72) {
    drawers(t, start + 30, 12);
    for (const u of [start + 1, start + 42]) {
      front(t, u, 28, 29, 6.5);
      pair(t, u, 4, 29, 24);
    }
  } else {
    for (const u of [start + 1, start + 45]) drawers(t, u, 14);
    front(t, start + 15, 28, 30, 6.5);
    pair(t, start + 15, 4, 30, 24);
  }
  const P=plate.x;
  if(width===72){
    for(const pos of P.slice(0,2))insert("EL-BATH-DUPLEX",(pos-bath.primary.west)*12,plate.z);
  }else insert("EL-BATH-DUPLEX",(bath.hall.east-P[2])*12,plate.z);
  for (const c of width === 72 ? [18, 54] : [30]) {
    insert("EL-LAV-TAP", start + c, 36);
    insert(width === 72 ? "EL-MIRROR-24" : "EL-MIRROR-36", start + c, 45);
    insert("EL-VANITY-LIGHT", start + c, 90);
  }
}
const double = elevation("BATH-1-VANITY", [0, -47], primary, (t) => {
  const { b, insert } = t;
  room(t, primary);
  b(0, 0, tower, 96, mid, wash);
  b(0, 0, tower, 4, mid, [217, 217, 217]);
  front(t, 0.54, 4, tower - 1.08, 30.5, "right");
  b(0.77, 34.5, tower - 1.54, 60.68, mid, white);
  for (const [i, y] of [34.5, 49.5, 64.5, 79.5].entries()) {
    b(0.77, y, tower - 1.54, 1.04, detail, wash);
    for (let j = 0; j < [3, 2, 3, 2][i]; j++)
      insert("EL-FOLDED-TOWEL", 2.12 + (j % 2) * 0.42, y + 1.04 + 2.64 * j);
  }
  b(0, 96, tower + 0.8, 1.43, mid, wash);
  vanity(t, tower, 72);
});
const single = elevation("BATH-2-VANITY", [13, -47], hall, (t) => {
  const { b, l, insert, disc } = t;
  room(t, hall);
  const end = hall - 32,
    center = hall - 15.75;
  bond(t, end, 19, 32, 77, 4, 12);
  l(end, 96, hall, 96, mid);
  l(end, 0, end, 96, graphite, 0.25);
  b(60, 0, end - 60, 36, mid, wash);
  b(end, 0, 32, 17.75, mid, white);
  b(end, 17.75, 32, 1.25, graphite, wash);
  insert("EL-SHOWER-HEAD", center, 78);
  insert("EL-SHOWER-VALVE", center, 37);
  disc(center, 24, 1.74, white, detail);
  b(center - 0.96, 23.12, 1.92, 1.92, mid, wash);
  b(center - 0.38, 25, 0.76, 1.2, mid, white);
  disc(hall - 27.72, 78, 0.78, white, mid);
  vanity(t, 0, 60);
});
const shower = elevation("BATH-1-SHOWER", [26, -47], primary, (t) => {
  const { l, b, insert, disc, a, round } = t;
  room(t, primary);
  baseboard(t, 0, WC);
  insert("EL-WATER-CLOSET", WC / 2, 0);
  // South wall seen from the open side. Omit the near return to show the valves.
  for (let i = 1; i < 8; i++) l(WC, 12 * i, primary, 12 * i, [198, 198, 198], 0.13);
  l(WC + 24, 0, WC + 24, 96, [198, 198, 198], 0.13);
  l(WC, 96, primary, 96, mid);
  b(WC, 0, 0.53, 84, graphite, white, 0.25);
  for (const y of [6, 76]) b(WC - 0.5, y, 1.55, 2.64, mid, wash);
  const c = WC + 24;
  insert("EL-SHOWER-HEAD", c, 78);
  insert("EL-SHOWER-VALVE", c, 44);
  // Hand spray on a rail, with a looped flexible hose.
  const bar = c + 13;
  for (const y of [36, 68]) disc(bar, y, 1.34, white, mid);
  round(bar - 0.51, 35.5, 1.02, 33, 0.49, mid, white);
  disc(bar, 56, 1.5, white, detail);
  round(bar - 2.42, 53.88, 1.21, 7.12, 0.5, mid, white);
  disc(bar - 1.82, 62.44, 1.88, white, mid);
  for (const offset of [0, 0.44]) {
    l(c + 5.18 - offset, 33, c + 5.18 - offset, 19.65, detail);
    l(bar - 2.05 + offset, 53.88, bar - 2.05 + offset, 19.65, detail);
    a(c + 8.065, 19.65, 2.885 + offset, 180, 0, detail);
  }
  disc(c + 5, 33.31, 1.25, white, mid);
});
export function elevations(sheet: Sheet) {
  const a = double(sheet, [1.59, 1.72], 16);
  a.dx([0, tower, tower + 36, primary], 108, 114.73);
  a.dy([0, 36, 90, 108], 0, -9.14);
  a.dy([0,plate.z],[primary,(plate.x[1]-bath.primary.west)*12+plate.w/2],primary+7.33);
  a.lead('24" X 38"\nMIRROR', [92.33, 87.39], [tower + 54 + 12 * 0.8, 45 + (38 - 12) + 12 * 0.6]);
  label("B-3", 3, "PRIMARY VANITY", 1.34, 1.21, 6.38, 16);
  const b = single(sheet, [9.97, 1.72], 16);
  b.dx([0, 60, hall], 108, 114.73);
  b.dy([0, 36, 78, 108], 0, -9.14);
  b.dy([0,plate.z],[0,(bath.hall.east-plate.x[2])*12-plate.w/2],-16.42);
  b.lead("TUB\nVALVE", [98.78, 44.62], [80.1, 37.94]);
  label("B-3", 4, "HALL VANITY & TUB", 9.59, 1.21, 6.75, 16);
  const c = shower(sheet, [18.5, 1.72], 16);
  c.dx([0, WC, primary], 108, 114.73);
  c.dy([0, 44, 78, 108], primary, primary + 8.73);
  c.lead("FIXED\nGLASS", [24.58, 68.65], [WC, 59.27]);
  c.lead("MIXER", [24.58, 48.91], [WC + 21, 44]);
  label("B-3", 5, "SHOWER WALL", 18.1, 1.21, 6.29, 16);
}
