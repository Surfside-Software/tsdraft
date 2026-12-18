import {
  d,
  layer,
  line,
  box,
  put,
  mid,
  white,
  sage,
  fog,
  inch,
  part,
  mark,
  hidden,
  detail,
  light,
  graphite,
  wash,
} from "./draft.mts";

import { furniturePen } from "./commons.mts";
export const beds = {
  primary: { x: 55, y: 28.875, mattress: 76, dresserX: 42.1875, dresserY: 27.625 },
  two: { x: 1, y: 6, mattress: 60 },
  three: { x: 1, y: 30, mattress: 60 },
} as const;
// Chair position is measured from the bed frame, along the route to the closet.
export const deskChair = {
  in: 1 + inch(83 + 40.5 + 10.2),
  out: 1 + inch(83 + 30 + 10.2),
  y: beds.three.y,
};
part("F-LAMP", ({ disc, c, l }) => {
  disc(0, 0, 5.65, white, detail);
  c(0, 0, 4.76, light);
  disc(0, 0, 1.08, detail, detail);
  for (const a of [0, 2.0944, 4.18879])
    l(Math.cos(a), Math.sin(a), Math.cos(a) * 4.67, Math.sin(a) * 4.67, sage, 0.13);
});
for (const width of [18, 22])
  part("F-NIGHT-" + width, ({ round, l, insert }) => {
    round(-width / 2, -19, width, 19, 1.05, detail, wash);
    l(-width / 2 + 0.55, -17.81, width / 2 - 0.55, -17.81, light);
    round(-2.94, -19.42, 5.88, 0.69, 0.3, detail, white);
    insert("F-LAMP", 0, -8.2);
  });
for (const [name, w] of [
  ["QUEEN", 60],
  ["KING", 76],
] as const) {
  part("F-BED-" + name, ({ l, round, path, poly }) => {
    // Pillow-top mattress, wood headboard, loose folded throw and piped shams.
    round(-w / 2 - 1.25, -83, w + 2.5, 81.25, 2.12, detail, wash);
    round(-w / 2 - 2, -2.5, w + 4, 2.5, 0.76, graphite, white);
    l(-w / 2 - 0.76, -1.11, w / 2 + 0.76, -1.11, light);
    round(-w / 2, -82.5, w, 80, 3.15, furniturePen, white);
    const pillow = w / 2 - 3;
    for (const i of [-1, 1]) {
      const x = (i * w) / 4;
      round(x - pillow / 2, -22.35, pillow, 17.7, 3.12, detail, white);
      round(x - pillow / 2 + 1.38, -20.97, pillow - 2.76, 14.94, 2.31, light, wash, 0.13);
      for (const s of [-1, 1]) {
        l(x + s * (pillow / 2 - 3.22), -7.48, x + s * (pillow / 2 - 5.26), -9.36, light, 0.13);
        l(x + s * (pillow / 2 - 3.22), -19.34, x + s * (pillow / 2 - 5.26), -17.54, light, 0.13);
      }
    }
    round(-w / 2 - 0.74, -82.72, w + 1.48, 58.94, 2.1, furniturePen, [243, 243, 243]);
    round(-w / 2 - 0.67, -32.36, w + 1.34, 8.81, 1.03, detail, white);
    l(-w / 2, -31.42, w / 2, -31.42, light, 0.13);
    const q = w / 2;
    for (const s of [-1, 1]) {
      path(
        [
          [s * (q - 2), -79],
          [s * (q - 3), -76],
          [s * (q - 4), -74],
        ],
        light,
        0.13,
      );
      l(s * (q - 2.15), -33.5, s * (q - 3.15), -36.37, light, 0.13);
    }
    // A narrow woven runner with a double selvage.
    poly(
      [
        [-q - 1, -58.1],
        [q + 1, -59.2],
        [q + 1, -73.15],
        [-q - 1, -72.05],
      ],
      detail,
      white,
    );
    for (const y of [-59.57, -61.42, -68.88, -70.73]) l(-q - 0.9, y, q + 0.9, y - 1.1, sage, 0.15);
  });
}
for (const n of [54, 66])
  part("F-CHEST-" + n, ({ l, round }) => {
    round(-n / 2, -19, n, 19, 0.92, detail, white);
    l(-n / 2 + 1, -17.5, n / 2 - 1, -17.5, light);
    l(0, -17.5, 0, -19, detail);
    for (const s of [-1, 1]) round((n * s) / 4 - 3, -19.75, 6, 0.94, 0.34, detail, wash);
  });
part("F-WRITING-DESK-54", ({ b, l, round, insert }) => {
  round(-27, -22, 54, 22, 0.92, detail, white);
  l(-26.4, -20.86, 26.4, -20.86, light);
  for (const x of [-14, 14]) l(x, -20.86, x, -22, detail);
  round(-7.52, -16.26, 15.04, 9.94, 0.64, detail, wash);
  l(-7.51, -7.28, 7.51, -7.28, detail);
  for (let i = 0; i < 4; i++) l(-6.22, -8.5 - i, 6.22, -8.5 - i, sage, 0.13);
  b(-1.98, -15.5, 3.96, 2.9, light, white);
  b(12, -15.26, 7.67, 10, light, wash);
  b(13.35, -16.83, 7.67, 10, detail, white);
  l(14.62, -16.83, 14.62, -6.83, light, 0.13);
  insert("F-LAMP", -18.5, -8.68);
});
part("F-DESK-CHAIR", ({ round }) => {
  round(-9.7, -9.37, 19.4, 18.74, 2.8, detail, wash);
  round(-8.25, -7.81, 16.5, 15.62, 2.41, light, white);
  round(-9.34, -10.2, 18.68, 2.4, 1.06, detail, white);
});
part("F-READING-CHAIR", ({ round, l }) => {
  round(-15.3, -15.5, 30.6, 31, 6.27, detail, wash);
  round(-11.9, -15, 23.8, 24.6, 3.86, light, white);
  round(-14.46, 7.36, 28.92, 7.27, 3.04, detail, white);
  round(-10.82, 1.78, 21.64, 6.07, 1.93, furniturePen, wash);
  for (const j of [-1, 1]) l(13.65 * j, 4.7, 13.65 * j, -10.7, sage, 0.13);
});
part("F-SIDE-TABLE", ({ disc, c }) => {
  disc(0, 0, 10.25, white, detail);
  c(0, 0, 9.35, light);
  disc(-1.9, 1.5, 3.88, wash, light);
  disc(-1.9, 1.5, 2.49, white, detail);
});
part("A-CLOSET-REACH-93_75", ({ l, b, dash, path }) => {
  // Origin at the left rear corner. Two independently accessible hanging bays.
  b(0, -24, 93.75, 24, detail, white);
  b(46.125, -23.68, 0.75, 23.68, detail, wash);
  for (const start of [0, 46.875]) {
    const end = start ? 93.75 : 46.125;
    dash(start, -14, end, -14, light);
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const a = start + 6 + i * 4.3;
      if (i === 4) continue;
      const offset = i % 2 === 0 ? 1.33 : 2.12;
      path(
        [
          [a - offset, -3.01],
          [a, -11.88],
          [a + offset, -20.77],
        ],
        furniturePen,
        0.15,
      );
    }
    l(start + 0.45, -11.5, end - 0.45, -11.5, detail, 0.18);
    l(start + 0.45, -12.5, end - 0.45, -12.5, detail, 0.18);
  }
});
part("A-CLOSET-WALK-IN", ({ b, l, path, dash }) => {
  // From the inside southwest corner. South shelving stops short of the hanging zone.
  b(0, 0, 24, 67.5, mid, white);
  b(0, 41.25, 14, 0.75, mid, wash);
  b(24, 0, 43.5, 15, mid, wash);
  l(24, 13.97, 67.5, 13.97, detail);
  l(45.75, 0, 45.75, 15, detail);
  dash(14, 0, 14, 67.5, light);
  for (const y of [4, 8, 12, 16, 20, 26.5, 30.5, 34.5, 38.5, 45.5, 49.5, 53.5, 57.5, 61.5]) {
    path(
      [
        [3.12, y - 1.12],
        [11.8, y],
        [20.88, y + 1.64],
      ],
      furniturePen,
      0.15,
    );
  }
  for (const x of [11.5, 12.5]) {
    l(x, 0.75, x, 41.25, detail);
    l(x, 42, x, 66.75, detail);
  }
});
layer("A-CLST", () => {
  put("A-CLOSET-REACH-93_75", 1, 13.8125, 0, 1, "wardrobe-2");
  put("A-CLOSET-REACH-93_75", 8.8125, 22.1875, 180, 1, "wardrobe-3");
  put("A-CLOSET-WALK-IN", 42.1875, 11.1875, 0, 1, "primary-closet");
});
layer("A-RUG", () => {
  // Wash and border only. The room names have a clear strip beyond the foot of each bed.
  for (const [x, y, w, h] of [
    [2.25, 2.125, 6.08, 7.75],
    [2.25, 26.125, 6.08, 7.75],
    [47.28, 23.875, 6.39, 10],
  ]) {
    box(x, y, w, h, fog, [252, 252, 252], 0.13);
    box(x + 0.135, y + 0.135, w - 0.27, h - 0.27, fog, undefined, 0.13);
    for (const edge of [x + 0.24, x + w - 0.24])
      line(edge, y + 0.15, edge, y + h - 0.15, fog, 0.15);
  }
});
layer("A-FURN", () => {
  for (const [id, x, y, rot, sz] of [
    ["2", beds.two.x, beds.two.y, 90, 60],
    ["3", beds.three.x, beds.three.y, 90, 60],
    ["1", beds.primary.x, beds.primary.y, -90, 76],
  ] as const) {
    const king = sz === 76,
      offset = king ? 53 : 43;
    put(king ? "F-BED-KING" : "F-BED-QUEEN", x, y, rot, 1, "bed-" + id);
    for (const s of [-1, 1])
      put(
        king ? "F-NIGHT-22" : "F-NIGHT-18",
        x,
        y + s * inch(offset),
        rot,
        1,
        "table-" + id + (s > 0 ? "-n" : "-s"),
      );
  }
  put("F-CHEST-54", 13.8125, 6, -90, 1, "chest-2");
  put("F-DESK-CHAIR", deskChair.in, deskChair.y, -90, 1, "chair-3");
  put("F-WRITING-DESK-54", 13.8125, 30, -90, 1, "desk-3");
  put("F-CHEST-66", beds.primary.dresserX, beds.primary.dresserY, 90, 1, "chest-1");
  put("F-READING-CHAIR", 44.25, 32.97, 28, 1, "chair-1");
  // Keep the center sash approach clear along the west wall.
  put("Plant", 12.89, 2.076, 0, 0.71);
  put("Plant", 12.47, 34.04, 0, 0.81);
});

layer("A-ACCESS", () => {
  // The chair can move out 10-1/2 inches before the passage drops below 30.
  d.rect([deskChair.out - inch(10.2), deskChair.y - inch(9.7)], inch(19.57), inch(19.4), {
    radius: inch(2.8),
    color: detail,
    linetype: hidden,
    lineweight: 0.18,
    id: "desk-occupied",
  });
  mark(
    [deskChair.out - inch(7.8), deskChair.y - inch(8.75)],
    [deskChair.out - inch(7.8), deskChair.y + inch(8.75)],
    detail,
  );
});
