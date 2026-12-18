import {
  d,
  layer,
  line,
  box,
  txt,
  put,
  ink,
  mid,
  white,
  paper,
  inch,
  type Point,
  part,
  detail,
  light,
  graphite,
  wash,
  mark,
  above,
} from "./draft.mts";

// The back of a fixture is its datum. A half turn changes a north-wall unit to face north.
export const bath = {
  primary: {
    west: 48.1875,
    east: 55,
    south: 11.1875,
    north: 21.8125,
    lavLeft: 49,
    wcX: 53.59375,
  },
  hall: { west: 1, east: 8.8125, south: 14.1875, north: 21.8125, lavLeft: 3.8125, wcX: 6.5625 },
} as const;
const A = bath.primary,
  B = bath.hall;
part("P-WC-ELONGATED", ({ l, b, round, ellipse, disc }) => {
  round(-9.3, -7.3, 18.6, 6.92, 1.3, graphite, white, 0.25);
  round(-8.64, -6.54, 17.28, 5.49, 0.98, detail, wash, 0.15);
  disc(-6.9, -7.51, 0.44, mid);
  // A tapered bowl and rounded nose, 28-1/2 inches from the finished wall.
  const outline: Point[] = [
    [-6.2, -7.22],
    [6.2, -7.22],
    [7.13, -11.9],
    [7.46, -21.04],
    [-7.46, -21.04],
    [-7.13, -11.9],
  ].map(([x, y]): Point => [inch(x), inch(y)]);
  const bulges = [0, 0, 0, -1, 0, 0];
  d.hatch([{ points: outline, bulges }], { color: white });
  d.polyline(outline, true, { bulges, color: graphite, lineweight: 0.25 });
  ellipse(0, -19.01, 6.36, 8.85, detail);
  ellipse(0, -19.13, 4.43, 7.01, mid);
  l(-3.68, -8.64, 3.68, -8.64, detail);
  for (const x of [-3.54, 3.54]) b(x - 0.58, -9.44, 1.16, 1.47, mid, wash);
});
part("P-LAV-20", ({ round, l, disc, c }) => {
  round(-10, -18.74, 20, 13.35, 2.23, graphite, white, 0.25);
  round(-9.2, -17.94, 18.4, 11.75, 1.83, detail, wash, 0.15);
  disc(0, -11.73, 0.97, white, mid);
  for (const x of [-4, 4]) {
    disc(x, -3.19, 0.81, white, mid);
    l(x, -3.19, x + Math.sign(x) * 1.47, -3.19, graphite, 0.3);
  }
  c(0, -3.17, 1.02);
  round(-0.4, -8.61, 0.8, 5.78, 0.34, graphite, white);
});
for (const n of [60, 72]) {
  part("A-VANITY-" + n, ({ b, insert, l, round, dash }) => {
    b(0, -21, n, 21, graphite, white, 0.3);
    l(0, -19.92, n, -19.92, mid);
    l(0, -0.91, n, -0.91, detail);
    const positions = n === 60 ? [30] : [18, 54];
    const cuts = n === 60 ? [1, 15, 45, 59] : [1, 30, 42, 71];
    for (const x of cuts) l(x, -19.92, x, -21, mid);
    for (const x of positions) insert("P-LAV-20", x, 0);
    for (const x of n === 60 ? [8, 52] : [36]) {
      round(x - 2.65, -20.77, 5.3, 0.51, 0.22, mid, white);
    }
    for (const x of positions) dash(x - 11, -1.86, x + 11, -1.86, light);
  });
}
part("P-TUB-60X32", ({ b, round, l, disc, c }) => {
  b(0, 0, 32, 60, graphite, white, 0.3);
  round(2.3, 2.15, 26.7, 55.7, 5.67, mid, wash);
  round(3.37, 3.51, 24.53, 52.86, 5.97, light, white, 0.15);
  l(30.81, 0, 30.81, 60, detail);
  disc(15.75, 8.56, 1.12, white, mid);
  disc(15.75, 1.36, 1.07, white, graphite);
  round(15.25, 1.2, 1, 4.92, 0.46, graphite, white);
  for (const x of [11.75, 19.75]) c(x, 1.62, 0.61, mid);
  for (const [x, y] of [
    [7.1, 47],
    [24.3, 47],
  ])
    l(x, y, x, y + 1.85, light);
});
part("P-ROLL-HOLDER", ({ b, round, l }) => {
  b(-0.61, -0.9, 1.22, 0.9, graphite, white);
  l(0, 0, 0, -3.23, mid);
  round(-2.63, -4.63, 5.26, 3.98, 0.62, mid, white);
});
part("P-ROLL-STAND", ({ round, disc, l }) => {
  // Freestanding stand, clear of the hall bath pocket frame.
  disc(0, 0, 4.42, wash, detail);
  disc(0, 0, 3.84, white, light);
  disc(0, 2.73, 0.49, mid, mid);
  l(0, 2.73, 0, -2.47, mid);
  round(-2.52, -2.51, 5.04, 4.33, 0.76, mid, white);
});
part("P-TOWEL-24", ({ round, l }) => {
  for (const x of [1.1, 22.9]) l(x, 0, x, -2.64, mid);
  round(0, -2.9, 24, 0.69, 0.26, mid, white);
  round(4, -3.67, 13.65, 1.88, 0.5, detail, wash);
});
part("P-SHOWER-48X60", ({ b, l, disc, c, hatch }) => {
  b(0, 0, 48, 60, graphite, white);
  // Keep the floor pattern distinct from the larger tile in the dry area.
  hatch(0.52, 0.52, 46.96, 58.96, 3.94, [220, 220, 220], 45);
  hatch(0.52, 0.52, 46.96, 58.96, 3.94, [220, 220, 220], 135);
  for (const x of [1.22, 46.78]) for (const y of [1.22, 58.78]) l(x, y, 24, 30, light, 0.18);
  b(21.75, 27.75, 4.5, 4.5, detail, white);
  for (const i of [-1, 0, 1]) l(22.54, 30 + i, 25.46, 30 + i, light);
  // Mixing valve and shower arm are on the east wall, clear of the sliding door pocket.
  disc(24, 1.25, 1.15, white, graphite);
  l(24, 1.25, 24, 8.1, graphite, 0.3);
  disc(24, 8.2, 3, white, mid);
  c(24, 8.2, 2.15, light);
  disc(24, 8.2, 0.51, light);
  // Hand spray and its rail sit 13 inches to the south of the fixed head.
  disc(11, 1.19, 0.93, white, mid);
  l(11, 1.19, 12.82, 2.58, detail);
  disc(12.82, 2.58, 1.74, white, detail);
  c(12.82, 2.58, 1.2, light);
  // Fixed east panel returns 18 inches. The first 30 inches of the north side stay open.
  layer("A-GLASS", () => {
    b(47.47, 0, 0.53, 60, graphite, white, 0.25);
    b(30, 59.47, 17.47, 0.53, graphite, white, 0.25);
    for (const y of [3, 55]) b(46.96, y, 1.49, 2.1, mid, wash);
    b(30, 59.1, 0.95, 1.27, mid, wash);
  });
});
layer("A-PLMB", () => {
  put("P-TUB-60X32", B.west, B.south, 0, 1, "tub-hall");
  put("P-WC-ELONGATED", B.wcX, B.north, 0, 1, "wc-hall");
  put("P-WC-ELONGATED", A.wcX, A.south, 180, 1, "wc-primary");
  put("P-SHOWER-48X60", A.west, A.south, 0, 1, "primary-shower");
  put("A-VANITY-72", A.lavLeft, A.north, 0, 1, "bath-double");
  put("A-VANITY-60", B.east, B.south, 180, 1, "bath-single");
  put("P-TOWEL-24", A.east, 19.77, -90);
  put("P-ROLL-HOLDER", A.east, 13.43, -90);
  put("P-ROLL-STAND", 8.33, 19.54, 90, 1, "paper-stand");
});
layer("A-CASE", () => {
  const end = B.south + 5,
    alcove = B.west + inch(32);
  // A full-height linen cabinet is built into the dry end of the tub bay.
  box(B.west, end, inch(32), inch(3.5), graphite, white);
  box(B.west, end + inch(3.5), inch(32), inch(28), graphite, wash);
  line(alcove - 0.12, end + inch(3.5), alcove - 0.12, B.north, mid);
  line(alcove - 0.12, B.north - inch(14), alcove, B.north - inch(14));
  for (const y of [B.north - inch(11), B.north - inch(17)])
    line(alcove + 0.05, y - 0.13, alcove + 0.05, y + 0.13, detail, 0.25);
  box(alcove, B.south, B.lavLeft - alcove, 1.75, graphite, wash);
  // Recessed towel shelving returns at the shallow end of the double vanity.
  box(A.west, A.north - 1, A.lavLeft - A.west, 1, graphite, wash);
  line(A.west, A.north - 0.9, A.lavLeft, A.north - 0.9, detail);
});
layer("A-OVER", () => {
  mark([B.west + 2.31, B.south + 0.15], [B.west + 2.31, B.south + 4.85], detail, above);
});
layer("A-SYM", () => {
  txt(2.35, 20.61, "LIN.", paper(3 / 32), ink);
});
