import { type Sheet } from "tsdraft";
import { ink, graphite, mid, detail, light, white, wash, part } from "./draft.mts";
import { elevation, label } from "./details.mts";
import {
  room,
  plinth,
  front,
  pair,
  uppers,
  drawers,
  bond,
  windowUnit,
  outlet,
  archTap,
  baseboard,
} from "./millwork.mts";
import { k } from "./kitchen.mts";

import U from "../../services/basis.json" with {type:"json"};
import runs from "../../services/risers.json" with {type:"json"};
const splash=U.backsplash;
part("EL-COUNTER-DUPLEX",t=>outlet(t,0,0));
part("EL-COUNTER-SWITCH",({round,b})=>{
  round(-1.35,-2.2,2.7,4.4,.23,detail,white);
  b(-.56,-1.39,1.12,2.78,mid,wash,.18);
  b(-.411,-.31,.822,.62,detail,white,.18);
});
// Individual appliance fronts remain available as nested block references.
part("EL-REFRIGERATOR-36", ({ b, l, round }) => {
  b(-17.9, 1, 35.8, 68.8, graphite, wash, 0.25);
  b(-16.5, 0, 33, 2, graphite, detail, 0.18);
  for (const x of [-17.95, 0.12]) {
    round(x, 23.66, 17.83, 46.22, 0.95, graphite, white);
    const u = x < 0 ? -1.65 : 1.65;
    round(u - 0.43, 33.1, 0.86, 26.52, 0.42, mid, wash, 0.2);
  }
  round(-17.92, 2.5, 35.84, 20.9, 0.9, graphite, white);
  round(-13.8, 20.4, 27.6, 0.86, 0.41, mid, wash);
  round(-15.39, 34.63, 11.44, 16, 1.2, detail, wash);
  round(-14.4, 35.77, 9.46, 10.93, 1, mid, white);
  b(-13.93, 48.33, 8.52, 1.07, detail, detail);
  b(-10.54, 44.82, 1.68, 1.94, mid, wash);
  for (const y of [36.6, 37.15]) l(-14, y, -5.4, y, light);
});
part("EL-RANGE-36", ({ b, l, round, c, disc }) => {
  b(-17.83, 2, 35.66, 33.63, graphite, white, 0.25);
  b(-17.93, 30.67, 35.86, 4.86, graphite, wash, 0.25);
  for (const x of [-14, -9.2, -4.7, 4.7, 9.2, 14]) {
    disc(x, 33.06, 1.45, white, mid);
    c(x, 33.06, 1.16, detail);
    l(x, 33.42, x, 34.3, mid, 0.2);
  }
  b(-2.49, 32, 4.98, 2.01, mid, mid);
  for (const x of [-14.48, 14.48]) b(x - 1.34, 0, 2.68, 2.0, mid, [78, 78, 78]);
  b(-17.96, 35.53, 35.92, 0.75, graphite, white);
  for (let x = -16; x < 17; x += 4) b(x - 0.38, 36.28, 0.76, 1.2, detail, white);
  round(-17.23, 7.56, 34.46, 22.5, 1.37, mid, white);
  round(-15.82, 9.29, 31.64, 15.66, 1.28, graphite, [93, 93, 93]);
  round(-14.37, 10.71, 28.74, 12.78, 0.89, light, [166, 166, 166]);
  for (const y of [13.7, 17.86]) l(-14.36, y, 14.36, y, [128, 128, 128], 0.15);
  for (const x of [-6.7, -3.9]) l(x, 12.36, x + 5.38, 21.9, [221, 221, 221], 0.15);
  round(-15.4, 27.14, 30.8, 1.41, 0.53, graphite, white);
  b(-17.38, 2.54, 34.76, 4.43, detail, wash);
  for (let x = -12; x < 12; x += 1.02) l(x, 3.42, x, 5.93, light, 0.15);
});
part("EL-HOOD-36", ({ b, l, poly, disc }) => {
  // Bottom edge at the hood datum. Final mounting height depends on the equipment.
  b(-7.15, 10, 14.3, 30, mid, wash, 0.25);
  l(5.98, 11, 5.98, 40, light);
  poly(
    [
      [-17.65, 2.4],
      [17.65, 2.4],
      [7.25, 12.3],
      [-7.25, 12.3],
    ],
    graphite,
    wash,
    0.25,
  );
  l(-16.58, 2.38, -6.23, 12.2, detail);
  l(16.58, 2.38, 6.23, 12.2, detail);
  b(-18, 0, 36, 2.54, graphite, white);
  for (let x = 9; x < 15; x += 1.62) disc(x, 1.26, 0.36, detail, mid, 0.13);
});
part("EL-DISHWASHER-24", ({ b, l, round }) => {
  b(-11.92, 0.3, 23.84, 34, graphite, wash);
  b(-11.5, 0.4, 23, 3.4, mid, [202, 202, 202]);
  round(-11.61, 4.07, 23.22, 29.86, 0.65, graphite, white);
  b(-11.42, 30, 22.84, 3.7, mid, wash);
  round(-8.92, 27.7, 17.84, 0.95, 0.35, mid, wash);
  b(-2.31, 31.22, 4.62, 1.27, mid, mid);
  for (const x of [5.5, 7, 8.5]) l(x, 31.73, x + 0.77, 31.73, detail, 0.2);
});

const north = (x: number) => (x - k.west) * 12;
const west = (y: number) => (y - k.ref[0]) * 12;
const nWidth = north(33.8125),
  wWidth = west(k.back);
const counter = north(k.topEnd),
  rightJamb = north(33.5),
  leftJamb = north(30.25);
const leftSink = north(k.sink[0]),
  rightSink = north(k.sink[1]),
  rightDW = north(k.dw[1]);
const startRange = west(k.range[0]),
  endRange = west(k.range[1]),
  fridge = west(k.ref[1]);
const sinkFront = elevation("SINK-WALL", [0, -34], nWidth, (t) => {
  const { l, b, insert, disc, round } = t;
  room(t, nWidth);
  baseboard(t, 0, nWidth);
  // The tile runs to the underside of the wall cabinets and the window stool.
  bond(t, 0, 36, counter, 16.7);
  const [left,,right]=runs.chases.KS;
  b(north(left),36,(right-left)*12,16.68,mid,white);
  for(const dx of [north(left)+.5,north(right)-.5])l(dx,36,dx,52.68,detail);
  windowUnit(t, north(20), 42, 72, 48, 2);
  b(north(20) - 1.4, 40.27, 74.8, 1.81, graphite, white);
  // South return at the left of the west wall.
  b(0, 52.68, 12, 46, mid, wash);
  uppers(t, 12, north(19.875) - 12, 3);
  uppers(t, north(26.125), counter - north(26.125), 2);
  plinth(t, 0, counter);
  b(0, 4, 25.5, 30.5, mid, wash);
  l(24.58, 4, 24.58, 34.5, detail);
  b(25.5, 4, north(16.5) - 25.5, 30.5, detail, white);
  drawers(t, north(16.5), north(19.5) - north(16.5));
  front(t, leftSink - 24, 4, 24, 30.5, "drawer");
  front(t, leftSink, 28, 36, 6.5);
  pair(t, leftSink, 4, 36, 24);
  insert("EL-DISHWASHER-24", rightSink + 12, 0);
  drawers(t, rightDW, counter - 1.5 - rightDW);
  b(counter - 1.5, 0, 1.5, 34.5, detail, white);
  archTap(t, (rightSink + leftSink) / 2 - 3.5, 36);
  for(const x of splash.west)insert("EL-COUNTER-DUPLEX",north(x),splash.receptacle);
  for(const x of splash.switch)insert("EL-COUNTER-SWITCH",north(x),splash.controls);
  // Glazed back door. The jamb dimensions follow the group in the north wall.
  b(leftJamb - 2.43, 0, 43.86, 86.43, mid, white, 0.25);
  b(leftJamb, 0, rightJamb - leftJamb, 84, graphite, wash, 0.25);
  b(leftJamb + 0.96, 0.36, 37.08, 82.72, mid, white);
  const m = (leftJamb + rightJamb) / 2;
  b(m - 14, 36.5, 28, 41.5, mid, wash);
  b(m - 13, 37.5, 26, 39.5, detail, white);
  l(m, 37.5, m, 77, detail);
  l(m - 13, 63.5, m + 13, 63.5, detail);
  for (const x of [m - 14.55, m + 1.29]) front(t, x, 6.75, 13.25, 24.57);
  disc(rightJamb - 3.18, 35.45, 1.16, white, mid);
  round(rightJamb - 7.08, 35.01, 4.28, 0.9, 0.43, mid, wash);
  disc(rightJamb - 3.17, 40.75, 0.94, white, mid);
});
const rangeFront = elevation("RANGE-WALL", [24, -34], wWidth, (t) => {
  const { l, b, insert } = t;
  room(t, wWidth);
  const center = (startRange + endRange) / 2;
  bond(t, fridge, 36, wWidth - fridge, 16.7);
  bond(t, startRange - 1.32, 52.7, 38.64, 15.3);
  plinth(t, fridge, startRange - fridge);
  plinth(t, endRange, wWidth - endRange);
  b(0, 0, 0.75, 96, mid, white);
  b(fridge - 0.75, 0, 0.75, 96, mid, white);
  insert("EL-REFRIGERATOR-36", fridge / 2, 0);
  uppers(t, 0, fridge, 2, 73.5);
  uppers(t, fridge, startRange - 1.32 - fridge, 1);
  uppers(t, endRange + 1.32, wWidth - 12 - endRange - 1.32, 3);
  b(wWidth - 12, 52.68, 12, 46, mid, wash);
  b(fridge, 4, 1.5, 30.5, detail, white);
  drawers(t, fridge + 1.5, 24);
  insert("EL-RANGE-36", center, 0);
  insert("EL-HOOD-36", center, 68);
  drawers(t, endRange, 27);
  front(t, endRange + 27, 4, wWidth - 25.5 - endRange - 27, 30.5, "left");
  b(wWidth - 25.5, 4, 25.5, 30.5, mid, wash);
  l(wWidth - 24.5, 4, wWidth - 24.5, 34.5, detail);
  for(const y of splash.south)insert("EL-COUNTER-DUPLEX",west(y),splash.receptacle);
});

const top = 17,
  back = top + 15,
  end = top + k.island.h * 12;
const section = elevation(
  "ISLAND-SECTION",
  [45, -34],
  63,
  (t) => {
    const { b, l, hatch, poly, round } = t;
    b(-2, -4, 65, 4, mid, white);
    hatch(-2, -4, 65, 4, 1.43, light);
    l(-2, 0, 63, 0, ink, 0.4);
    // Section through drawer bank and flush receptacle. Support beyond.
    b(back, 0, 1.5, 34.5, graphite, white);
    hatch(back, 0, 1.5, 34.5, 1.16, light);
    b(back + 1.5, 0, 20.5, 4, mid, wash);
    for (const x of [back + 1.5, back + 21]) b(x, 0, 1, 4, mid, white);
    b(back + 1.5, 4, 23.12, 30.5, graphite, white);
    for (const [bottom, height] of [
      [4, 12],
      [16, 12],
      [28, 6.5],
    ]) {
      b(back + 24.62, bottom + 0.12, 0.88, height - 0.24, graphite, wash);
      const inset=bottom===28?9:5;
      b(back + inset, bottom + 1.25, 24.62-inset, height - 3.25, detail, white);
      l(back + inset, bottom + 2, back + 24.62, bottom + 2, light);
      round(back + 25.5, bottom + height - 2.1, 1.2, 0.66, 0.31, mid, white);
    }
    b(top, 34.5, end - top, 1.5, ink, white, 0.3);
    hatch(top, 34.5, end - top, 1.5, 1.27, mid);
    b(top + 3.8, 34.03, 25.1, 0.47, mid, mid);
    const px=top+k.island.offset,w=k.island.opening,z=36-k.island.depth;
    // Reserve the centered 4 x 8 envelope and an accessible route behind drawers.
    b(px-w/2,z,w,36-z,graphite,white,.3);
    b(px-w/2-.16,35.56,w+.32,.44,ink,wash,.25);
    b(px-w/2+.49,z+.67,w-.98,6.13,detail,wash,.15);
    b(back+1.835,-4.7,.83,32.83,mid,white,.2);
    b(back+1.84,27.405,px-back-2.18,.725,mid,white,.2);
    // Counter stool in profile, matching the plan block.
    const seat = top - 4.68;
    for (const s of [-1, 1]) {
      const a = seat + s * 5.42;
      poly(
        [
          [a - 0.8, 22],
          [a + 0.8, 22],
          [a + 0.67 + s * 2.13, 0],
          [a - 0.67 + s * 2.13, 0],
        ],
        detail,
        wash,
      );
    }
    b(seat - 6.16, 7.14, 12.32, 0.87, detail, white);
    b(seat - 7.07, 20.68, 14.14, 1.66, detail, white);
    round(seat - 8.5, 22.17, 17, 1.83, 0.84, mid, wash);
    poly(
      [
        [seat - 9, 22],
        [seat - 7.66, 22],
        [seat - 8.33, 31.9],
        [seat - 9.67, 31.9],
      ],
      mid,
      wash,
    );
    round(seat - 10, 30.86, 2.07, 1.88, 0.64, mid, wash);
  },
  52, 6,
);

export function elevations(sheet: Sheet) {
  const n = sinkFront(sheet, [1.76, 2.1]);
  n.dx([0, north(20), north(26), counter], [108, 90, 90, 98.76], 119);
  n.dx([counter, nWidth], [98.76, 108], 119);
  n.dy([0, 36, 54, 96], [0, 0, 0, 0], -10);
  n.lead("SHORT DRAWERS\nCLEAR OF PIPES", [31.7, -8.25], [47.376, 10.591]);
  n.lead("BIN CLEAR\nOF STOPS", [85.941, -8.25], [76, 10]);
  n.lead('24" D.W.', [151, -10], [133.75, 9.37]);
  label("B-2", 2, "SINK WALL", 1.33, 1.21, 5.54, 24);
  const w = rangeFront(sheet, [14.16, 2.1]);
  w.dx([0, fridge, startRange, endRange, wWidth], [108, 98.76, 98.76, 98.76, 108], 119);
  w.dy([0, 36, 68, 108], wWidth, wWidth + 11.6);
  w.lead('36" RANGE', [64.5, -10], [77.25, 6.2]);
  label("B-2", 3, "RANGE WALL", 13.68, 1.21, 5.62, 24);
  const i = section(sheet, [25.21, 1.99], 12);
  i.dx([top, back, end], [36, 36, 36], 41.42);
  i.dx([top, end], 36, 47.05);
  i.dy([0, 24], [3.86, 3.86], -4.77);
  i.dy([0, 36], [end, end], 65.8);
  i.lead("SUPPORT\nBEYOND", [17.55, 29.73], [22.17, 34.04]);
  i.lead("L1-9, 10   /   E-1",[42.5,-6.82],[34.64,-4.55]);
  label("B-2", 4, "ISLAND SECTION", 23.77, 1.21, 6.36, 12);
}
