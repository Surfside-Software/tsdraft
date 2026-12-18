import {
  d,
  layer,
  line,
  disk,
  box,
  txt,
  put,
  ink,
  mid,
  white,
  fog,
  inch,
  part,
  mark,
  hidden,
  above,
  loop,
  light,
  graphite,
  detail,
  wash,
} from "./draft.mts";

// The plan and the cabinet elevations share these limits, in feet from the house origin.
import sv from "../../services/basis.json" with {type:"json"};
import runs from "../../services/risers.json" with {type:"json"};
const {laundry:u,heater:h}=sv;
export const k = {
  west: 14.1875,
  back: 35,
  edge: 16.3125,
  north: 32.875,
  ref: [20.875, 24.125],
  range: [26.25, 29.25],
  sink: [21.5, 24.5],
  dw: [24.5, 26.5],
  topEnd: 29.5,
  island: sv.island,
  pantryLeft: 34.1875,
  pantryRight: 41.8125,
  pantryLow: 22.1875,
  pantryHigh: 27.8125,
  laundryLow: 28.1875,
  utilityFace: 32,
  broomDepth: 1.25,
  applianceBack: u.back,
  washer: u.washerAtTub ? u.right : u.left,
  dryer: u.washerAtTub ? u.left : u.right,
} as const;

part("K-REF-36", ({ b, l, round }) => {
  // 36-inch French-door fridge. The two handles stand proud of the cabinet face.
  b(-18, -28, 36, 28, graphite, wash);
  l(-17, -2, 17, -2, light);
  for (const x of [-18, 0.125]) {
    round(x, -30, 17.875, 3.4, 0.73, graphite, white);
    const grip = x < 0 ? -1.6 : 1.6;
    b(grip - 0.42, -31.85, 0.84, 1.85, mid, white);
  }
  txt(0, -inch(14), "REF.", inch(3.1), ink, "Book", "center", -90);
});
part("K-RANGE-36", ({ b, l, c, round, disc }) => {
  b(-18, -26.75, 36, 26.75, graphite, white, 0.3);
  b(-17.5, -23.6, 35, 22.4, mid, wash);
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      const x = i * 11.4,
        y = -12.5 + j * 5.45;
      disc(x, y, j < 0 ? 4.04 : 3.55, white, graphite, 0.2);
      c(x, y, j < 0 ? 2.8 : 2.46, detail);
      disc(x, y, 0.52, mid, mid);
      for (let t = 0; t < 4; t++) {
        const a = (t * Math.PI) / 2;
        l(
          x + Math.cos(a) * 2.85,
          y + Math.sin(a) * 2.85,
          x + Math.cos(a) * 4.56,
          y + Math.sin(a) * 4.56,
          mid,
        );
      }
    }
  }
  round(-4.45, -22.31, 8.9, 19.9, 1.1, detail, white);
  for (let y = -20.7; y < -3.1; y += 1.23) l(-3.36, y, 3.36, y, light, 0.15);
  for (const x of [-14, -9, -4.5, 4.5, 9, 14]) disc(x, -25.1, 0.87, white, mid);
  b(-2.25, -25.9, 4.5, 1.5, graphite, graphite);
  l(-14, -26.75, -14, -28.4);
  l(14, -26.75, 14, -28.4);
  round(-15.25, -29, 30.5, 0.8, 0.26, mid, white);
});
part("K-FAUCET", ({ disc, l, a }) => {
  disc(0, 0, 1.2, white, graphite);
  l(-0.38, 0, -0.38, -6.38, graphite, 0.25);
  l(0.38, 0, 0.38, -6.38, graphite, 0.25);
  a(0, -6.38, 0.39, 180, 0, graphite);
  disc(0, -6.55, 0.72, white, graphite);
  l(1, 0, 3.7, 0, mid, 0.3);
  disc(3.7, 0, 0.44, mid);
});
part("K-SINK-33", ({ round, l, c, insert }) => {
  round(-16.5, -23.5, 33, 19.5, 1.65, graphite, white, 0.25);
  round(-15.6, -22.55, 31.2, 17.6, 1.38, detail, wash, 0.18);
  for (const x of [-14.81, 14.81])
    for (const y of [-21.8, -5.7])
      l(x, y, Math.sign(x) * 1.43, -12.4 + Math.sign(y + 12.4) * 1.1, [187, 187, 187], 0.13);
  c(0, -12.4, 1.88, mid);
  c(0, -12.4, 1.12, mid);
  insert("K-FAUCET", 0, -2.3);
});
part("K-DISHWASHER-24", ({ l, b, round, text, dash }) => {
  b(-12, -25.5, 24, 25.5, mid, white);
  dash(-11.22, -1, -11.22, -23.82);
  dash(11.22, -1, 11.22, -23.82);
  dash(-11.22, -1, 11.22, -1);
  l(-11.9, -24, 11.9, -24, mid);
  round(-8.5, -26.3, 17, 0.7, 0.28, detail, white);
  text(0, -13.2, "D.W.", 3.1);
});
part("K-STOOL-18", ({ round, l }) => {
  // Slip the front rail beneath the overhang.
  round(-8.75, -8.5, 17.5, 17, 3.4, detail, white);
  round(-7.54, -6.98, 15.08, 14.25, 2.86, light, wash, 0.15);
  round(-7.75, -9.02, 15.5, 1.34, 0.65, mid, white);
  l(-6.48, -6.7, -6.48, -8.2, mid);
  l(6.48, -6.7, 6.48, -8.2, mid);
});
part("K-FLUSH",({disc,c,l})=>{
  const r=k.island.opening/2;
  disc(0,0,r,white,graphite,.25);
  c(0,0,r-.42,detail,.18);
  l(-.72,0,.72,0,mid,.18);
});
part("K-ISLAND-108", ({ b, l, dash, round,insert }) => {
  // 108 x 42 top. End cheeks support the clear seating overhang.
  round(0, 0, 108, 42, 1, graphite, white, 0.3);
  l(0.94, 40.5, 107.06, 40.5, mid, 0.18);
  for (const x of [1.5, 37.5, 70.5, 106.5]) l(x, 40.5, x, 42, mid, 0.18);
  for (const x of [0, 106.5]) b(x, 1.1, 1.5, 39.4, mid, wash);
  dash(1.5, 15, 106.5, 15);
  for (const x of k.island.centers) insert("K-FLUSH",x,k.island.offset);
  for (const x of [19.5, 54, 88.5]) round(x - 4.5, 40.89, 9, 0.65, 0.24, detail, wash, 0.18);
});
part("K-BOARD", ({ round, disc, path, l }) => {
  round(-7.75, -5.1, 15.5, 10.2, 1, light, wash);
  round(6.5, -1, 4.6, 2, 0.89, light, wash);
  disc(9.72, 0, 0.46, white, light);
  for (const y of [-3.74, 3.74]) l(-6, y, 6, y, fog, 0.13);
  for (const [x, y, r] of [
    [-3.65, 1.27, 1.62],
    [-0.8, -1.07, 1.48],
    [2.42, 1.35, 1.5],
  ]) {
    disc(x, y, r, white, detail);
    path(
      [
        [x - 0.31, y + 0.22],
        [x + 0.25, y - 0.27],
      ],
      light,
    );
  }
});
part("U-WASH-27", ({ b, round, disc, l, text }) => {
  b(-13.5, -32.5, 27, 32.5, graphite, white);
  round(-12.24, -27.8, 24.48, 25.2, 2, detail, wash);
  disc(0, -14.95, 10.46, white, mid);
  disc(0, -14.95, 9.15, white, light);
  text(0, -14.95, "W", 3.25);
  l(-13.5, -29, 13.5, -29);
  for (const x of [-11, -7.5]) disc(x, -30.75, 1.05, white);
  b(3, -31.63, 8.5, 1.58, mid, wash);
});
part("U-DRY-27", ({ b, l, round, disc, text }) => {
  b(-13.5, -32.5, 27, 32.5, graphite, white);
  round(-12.24, -27.8, 24.48, 25.2, 2, detail, wash);
  for (let i = 0; i < 6; i++) l(-5.8, -5.45 - 0.74 * i, 5.8, -5.45 - 0.74 * i, light, 0.13);
  text(0, -17.1, "D", 3.25);
  l(-13.5, -29, 13.5, -29);
  disc(-10, -30.75, 1.1, white);
  b(3, -31.63, 8.5, 1.58, mid, wash);
});
part("U-LAUNDRY-TUB", ({ round, disc, insert }) => {
  const {width:w,length:h,front:q,lip:r,radius:a}=u.tray;
  round(-w/2, -q, w, h, a, graphite, white);
  round(-w/2+r, -q+r, w-2*r, h-2*r, a-.34, mid, wash);
  disc(0, -u.basket, 1.32, white);
  insert("K-FAUCET", 0, -u.tray.tap);
});

layer("A-TOP", () => {
  const L = k.west,
    R = k.edge,
    T = k.back,
    F = k.north;
  loop(
    [
      [L, k.ref[1]],
      [R, k.ref[1]],
      [R, F],
      [k.topEnd, F],
      [k.topEnd, T],
      [L, T],
    ],
    graphite,
    white,
    0.3,
  );
  for (const x of [16.5, 19.5, 21.5, 24.5, 26.5, 29.375]) line(x, F, x, F + 0.128, mid, 0.15);
  for (const y of [24.25, 26.25, 29.25, 31.5, 32.8]) line(R - 0.126, y, R, y, mid, 0.15);
  line(R - 0.125, k.ref[1], R - 0.125, F + 0.125, detail, 0.15);
  line(R - 0.125, F + 0.125, k.topEnd, F + 0.125, detail, 0.15);
  for (const y of [k.ref[0], k.ref[1] - inch(0.75)]) box(L, y, 2.17, inch(0.75), graphite, wash);
  box(k.topEnd - 0.125, F, 0.125, T - F, detail, wash);
  // Pantry shelving stops before the pocket so the whole opening works.
  const l = k.pantryLeft,
    r = k.pantryRight,
    b = k.pantryLow,
    t = k.pantryHigh;
  for (const [a, c, w, h] of [
    [l, t - 1.25, r - l, 1.25],
    [r - 1.25, b+3, 1.25, t-b-4.25],
  ]) {
    box(a, c, w, h, mid, wash);
    if (w > h)
      line(
        a,
        c + (c === b ? h - 0.086 : 0.086),
        a + w,
        c + (c === b ? h - 0.086 : 0.086),
        detail,
        0.15,
      );
    else line(a + 0.086, c, a + 0.086, c + h, detail, 0.15);
  }
  for (const x of [36.4375, 38.6875, 40.5625]) line(x, t - 1.25, x, t, light);
  // Keep a continuous opening in each shelf for VR at the vertical takeoff.
  box(36.75,27,.5,.5,graphite,white,.25);
  disk(37,27.25,2.375/24,white,graphite);
  // Removable water heater via pantry door. Service faces grid south, toward -X.
  box(h.x-1.25,h.y-1.25,2.5,2.5,detail,white);
  disk(h.x,h.y,h.pan/24,wash,detail);
  disk(h.x,h.y,h.diameter/24,white,graphite);
  txt(h.x,h.y,"WH1",0.28,graphite,"Sans");
  const [fx,fy]=sv.sink;
  box(fx-1/3,fy-1/3,2/3,2/3,detail,white);
  for(let q=-2;q<=2;q++)line(fx+q*.1,fy-.3,fx+q*.1,fy+.3,light,.13);
  // Two 30 inch bays for nominal 27 inch units. Reserve the rear band for connections.
  const split = 39.4375,
    base = r - 3,
    depth = k.broomDepth,
    sill = k.laundryLow + depth;
  box(l, k.applianceBack, split - l, T - k.applianceBack, light, wash);
  box(split, k.utilityFace, r - split, T - k.utilityFace, graphite, white);
  line(split, 34.375, r, 34.375, detail);
  line(split, k.utilityFace + 0.125, r, k.utilityFace + 0.125, detail);
  line((r + split) / 2, k.utilityFace, (r + split) / 2, k.utilityFace + 0.125, detail);
  // Turn the broom cabinet to face north, keeping a standing space at the sink.
  box(base, k.laundryLow, 3, depth, mid, wash);
  line(base, sill - 0.12, r, sill - 0.12, mid);
  line(base + 1.5, k.laundryLow, base + 1.5, sill, mid);
  for (const offset of [1.26, 1.74])
    line(base + offset - 0.13, sill - 0.048, base + offset + 0.13, sill - 0.048, graphite, 0.25);
});
layer("A-OVER", () => {
  // A chain line at 12 inches is the face of each overhead cabinet.
  for (const [a, b] of [
    [k.ref[1], 26.14],
    [29.36, 34],
  ])
    mark([k.west + 1, a], [k.west + 1, b], detail, above);
  for (const [a, b] of [
    [k.west + 1, 19.875],
    [26.125, 29.5],
  ])
    mark([a, 34], [b, 34], detail, above);
  for (const x of [19.875, 26.125, 29.5]) mark([x, 34], [x, 35], detail, above);
  for (const y of [26.14, 29.36]) mark([k.west, y], [k.west + 1, y], detail, above);
});
layer("A-APPL", () => {
  put("K-REF-36", k.west, 22.5, 90, 1, "fridge");
  put("K-RANGE-36", k.west, 27.75, 90, 1, "range");
  put("K-DISHWASHER-24", 25.5, k.back, 0, 1, "dishwasher");
  put("U-WASH-27", k.washer, k.applianceBack, 0, 1, "washer");
  put("U-DRY-27", k.dryer, k.applianceBack, 0, 1, "dryer");
});
layer("A-PLMB", () => {
  const [x,y,x2,y2]=runs.chases.KS;
  d.rect([x,y],x2-x,y2-y,{color:graphite,lineweight:.25,id:"sink-chase"});
  for(const i of [-1,1])line(x+1+i*.94,y+.045,x+1-i*.94,y2-.045,detail,.13);
  put("K-SINK-33", 23, k.back, 0, 1, "kitchen-sink");
  const [p,q,s,t]=runs.chases.LT;
  d.rect([p,q],s-p,t-q,{color:graphite,lineweight:.25,id:"tub-chase"});
  for(const i of [0,1])line(p+.043,q+.043+i*(t-q-.086),s-.043,t-.043-i*(t-q-.086),detail,.13);
  put("U-LAUNDRY-TUB", 40.625, 34.375, 0, 1, "utility-tub");
});
layer("A-FURN", () => {
  for (let i = 0; i < 4; i++)
    put("K-STOOL-18", k.island.x + 1.125 + 2.25 * i, k.island.y - 0.39, 0, 1, "stool-" + (i + 1));
});
layer("A-TOP", () => put("K-ISLAND-108", k.island.x, k.island.y, 0, 1, "island"));
layer("A-FURN", () => put("K-BOARD", 26.335, 25.668, -12));
layer("A-ACCESS", () => {
  for (const [y, a, b] of [
    [21, 0, 90],
    [24, 270, 0],
  ]) {
    d.arc([k.west + 2.5, y], 1.5, a, b, { linetype: hidden, color: light });
    mark([k.west + 2.5, y], [k.west + 4, y]);
  }
  // The dashed extents are projected equipment positions. They print on B-2 only.
  for (const x of [24.5, 26.5]) mark([x, 32.775], [x, 30.75]);
  mark([24.5, 30.75], [26.5, 30.75]);
  for (const y of [26.25, 29.25]) mark([k.west + 2.24, y], [k.west + 4.02, y]);
  mark([k.west + 4.02, 26.25], [k.west + 4.02, 29.25]);
});
