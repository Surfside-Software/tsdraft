import { d, layer, line, box, txt, block, polar, ink, type RGB } from "./draft.mts";

import { index, indexY, sheetsInSet, register } from "./key-plan.mts";
// Paper-space dimensions in inches on ARCH D.
const black: RGB = [0, 0, 0];
const titleBlock = "COPPERLEAF 24 X 36";
const data = {
  PROGRAM: "3 BED / 2 BATH",
  FLOOR: "2,016 SQ FT",
  PORCH: "672 SQ FT",
  SET: "RESIDENTIAL SET",
  FILE: "CL 2026-013",
  DATE: "12/15/2026",
  TITLE: "FLOOR PLAN",
  LEVEL: "1ST FLOOR",
  SCALE: "AS NOTED",
  SHEET: "B-1",
  PAGE: "01 / " + sheetsInSet,
  PREV: "09",
  PRIOR: "STRUCTURAL",
  PREVDATE: "12/12/26",
  REV: "13",
  CHANGE: "SHEET INDEX",
};
block(titleBlock, () => {
  const x = 0.22791,
    r = 35.76504,
    y = 0.21984,
    t = 23.72377,
    L = 32.80266,
    C = (L + r) / 2;
  const left = (s: string, v: number, h = 0.095) => txt(32.928, v, s, h, black, "Sans", "left");
  const center = (s: string, v: number, h: number, font = "Book", pen: RGB = black) =>
    txt(C, v, s, h, pen, font);
  const field = (
    key: keyof typeof data,
    v: number,
    h: number,
    centered = true,
    font = "Book",
    at = centered ? C : 32.99,
  ) =>
    d.attribute(key, [at, v], {
      value: data[key],
      height: h,
      style: font,
      align: centered ? "center" : "left",
      valign: "middle",
    });
  layer("G-TTLB-HEVY", () => {
    box(x, y, r - x, t - y, black, undefined, 0.4);
    line(L, y, L, t, black, 0.5);
    line(L, y + 0.25, r, y + 0.25, black);
  });
  layer("G-TTLB-FINE", () => {
    for (const i of [x + 0.25, L - 0.25]) line(i, y, i, t, black);
    for (const j of [y + 0.25, t - 0.25]) line(x, j, L, j, black);
    const dx = (L - x - 0.5) / 8,
      dy = (t - y - 0.5) / 6;
    for (let i = 0; i < 8; i++) {
      const u = x + 0.25 + i * dx;
      if (i) {
        line(u, y, u, y + 0.25, black);
        line(u, t - 0.25, u, t, black);
      }
      for (const h of [y + 0.125, t - 0.125])
        txt(u + dx / 2, h, String(i + 1), 0.125, black, "Sans");
    }
    for (let i = 0; i < 6; i++) {
      const u = t - 0.25 - i * dy;
      if (i) {
        line(x, u, x + 0.25, u, black);
        line(L - 0.25, u, L, u, black);
      }
      for (const a of [x + 0.125, L - 0.125]) txt(a, u - dy / 2, "ABCDEF"[i], 0.125, black, "Sans");
    }
  });
  layer("G-TTLB", () => {
    const a = L + 0.064,
      b = r - 0.064;
    const bar = (v: number, lw = 0.25) => line(a, v, b, v, black, lw);
    for (let y of [20.77, 18.19, 14.48, 13.743, 7.68, 6.08, 5.49, 4.9, 4.3, 2.69, 2.1]) bar(y);
    left("PROJECT", 23.515);
    center("COPPERLEAF BUNGALOW", 23.228, 0.157);
    left("SITE", 22.975);
    center("SAMPLE LOT", 22.701, 0.143);
    center("PORT CHARLOTTE, FL", 22.405, 0.118, "Sans");
    center("FOR REVIEW", 21.84, 0.222);
    center("JURISDICTION", 21.342, 0.098, "Sans");
    center("CHARLOTTE COUNTY", 21.052, 0.162);
    d.insert("COPPERLEAF MARK", [C, 19.533], { scale: 0.414 });
    field("PROGRAM", 19.202, 0.132);
    for (let [z, key, label] of [
      [-0.705, "FLOOR", "ENCLOSED"],
      [0.705, "PORCH", "PORCH"],
    ] as const) {
      txt(C + z, 18.845, label, 0.098, ink, "Sans");
      field(key, 18.515, 0.135, true, "Book", C + z);
    }
    line(C, 18.37, C, 18.937, black, 0.15);
    center("KEY PLAN", 17.816, 0.15);
    txt(35.33, 17.809, "N", 0.102, ink, "Sans");
    line(35.436, 17.81, 35.628, 17.81, ink, 0.25);
    d.hatch(
      [[35.66, 17.81],[35.526, 17.869],[35.526, 17.751]],
      { color: ink },
    );
    center("UNSEALED DEMONSTRATION", 14.269, 0.126);
    center("NOT FOR CONSTRUCTION OR PERMIT", 13.958, 0.101);
    index();
    field("SET", 13.558, 0.097, true, "Sans", 34.933);
    left("REVISIONS", 7.529);
    for (let [x, t] of [
      [32.916, "NO."],
      [33.323, "DATE"],
      [34.148, "DESCRIPTION"],
    ] as const)
      txt(x, 7.299, t, 0.094, black, "Sans", "left");
    for (let y of [7.165, 6.825, 6.485]) bar(y, 0.15);
    for (let x of [33.244, 34.062]) line(x, 6.485, x, 7.404, black, 0.15);
    for (let i of [0, 1]) {
      const y = 6.995 - i * 0.34;
      field(i === 0 ? "PREV" : "REV", y, 0.106, true, "Sans", 33.046);
      if (i === 0) field("PREVDATE", y, 0.101, true, "Sans", 33.646);
      else txt(33.646, y, "12/15/26", 0.101, ink, "Sans");
      field(i === 0 ? "PRIOR" : "CHANGE", y, 0.104, false, "Sans", 34.15);
    }
    center("PRINT IN COLOR AT FULL SIZE", 6.286, 0.096, "Sans");
    left("PROJECT REFERENCE", 5.944);
    field("FILE", 5.697, 0.128, false);
    left("DATE", 5.356);
    field("DATE", 5.098, 0.157, false);
    left("SHEET TITLE", 4.169);
    field("TITLE", 3.698, 0.197);
    field("LEVEL", 3.329, 0.174);
    center("DO NOT SCALE DRAWINGS", 2.868, 0.095, "Sans");
    left("SCALE", 2.55);
    field("SCALE", 2.301, 0.154, false);
    left("SHEET NUMBER", 1.963);
    field("SHEET", 1.289, 0.497);
    left('SHEET SIZE   36" x 24"', 0.652, 0.095);
    field("PAGE", 0.345, 0.095, true, "Sans", 35.367);
    left("DRAWING UNITS", 4.767);
    center("MODEL IN FEET", 4.518, 0.13);
  });
});
for (const [name, h] of [["PLAN NORTH", 0.167], ["PLAN NORTH SMALL", 0.249], ["PLAN NORTH MINI", 0.303]] as const) block(name, () => {
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      l = i % 2 ? 0.64 : 1;
    const tip = polar(0, 0, l, a),
      a1 = polar(0, 0, 0.214, a - Math.PI / 8),
      a2 = polar(0, 0, 0.214, a + Math.PI / 8);
    d.hatch([[0, 0], a1, tip], { color: ink });
    d.polyline([[0, 0], a1, tip, a2], true, { color: ink });
  }
  for (const [i, s] of ["N", "W", "S", "E"].entries())
    txt(...polar(0, 0, 1.056 + h * 0.7, (i * Math.PI) / 2), s, h);
});
export function symbol(
  x: number,
  y: number,
  n: string,
  name: string,
  scale: string,
  length: number,
  sheet = "B-1",
) {
  for (const r of [0.398, 0.447]) d.circle([x, y], r, { color: ink });
  line(x - 0.45, y, x + length, y, ink, 0.35);
  txt(x, y + 0.177, n, 0.211);
  txt(x, y - 0.177, sheet, 0.189);
  txt(x + 0.61, y + 0.181, name, 0.219, ink, "Book", "left");
  txt(x + 0.61, y - 0.148, scale, 3 / 32, ink, "Book", "left");
}

d.tableStyle({
  name: "B-SCHEDULE",
  textStyle: "Book",
  textHeight: 3 / 32,
  horizontalMargin: 0.074,
  verticalMargin: 0.045,
  title: { textHeight: 0.144 },
  header: { textHeight: 3 / 32 },
  data: { valign: "middle" },
});

export function border(sheet: string, title: string, level: string) {
  const two = (s: string) => s.padStart(2, "0");
  const n=register.findIndex(r=>r[0]===sheet);
  const latest:Record<string,string>={
    "G-1":"GENERAL NOTES", "C-2":"ASSUMPTIONS", "C-3":"DRIVE GRADES", "C-4":"DRIVE PROFILE",
    "C-5":"QUANTITIES", "C-6":"WATER LEVELS", "C-7":"CULVERT COVER", "B-4":"ENTRY REFERENCE", "S-2":"SERVICE SLEEVES", "S-3":"LATERAL NOTE",
    "S-11":"SERVICE SLEEVES", "M-1":"OUTDOOR AIR", "E-1":"SERVICE SLEEVE",
    "P-1":"HEATER TEE", "P-2":"SERVICE SLEEVE"
  };
  const page = two(String(n + 1)) + " / " + two(String(sheetsInSet));
  layer("G-SHEET", () =>
    d.insert(titleBlock, [0, 0], {
      attributes: {
        ...data,
        PREV: "12",
        PREVDATE: "12/15/26",
        PRIOR: ({"G-1":"SHEET LIST","P-1":"CONNECTIONS","P-2":"ISOMETRICS"} as Record<string,string>)[sheet]??"SET REISSUE",
        REV: "13",
        CHANGE: latest[sheet]??"SET REISSUE",
        SET: ({G:"GENERAL",C:"CIVIL",B:"BUILDING",S:"STRUCTURAL",M:"MECHANICAL",E:"ELECTRICAL",P:"PLUMBING"} as Record<string,string>)[sheet[0]],
        SHEET: sheet,
        TITLE: title,
        LEVEL: level,
        PAGE: page,
      },
      id: "border-" + sheet,
    }),
  );
  layer("G-KEY", () => {
    const y = indexY(n);
    d.hatch(
      [
        [32.94, y - 0.053],
        [33.07, y],
        [32.94, y + 0.053],
      ],
      { color: black },
    );
    if (n >= 8) return;
    const k = 0.0154,
      u = 34.284 - 37.5 * k,
      v = 15.235;
    box(u - 0.5, v - 35 * k, 75 * k + 1, 20 * k, ink, [235, 235, 235]);
    for (let i = -3; i <= 3; i++) line(34.21 + i * 0.3, v - 25 * k, 34.36 + i * 0.3, v - 25 * k);
    box(u, v, 75 * k, 135 * k, ink, undefined, 0.35);
    box(u + 10 * k, v - 15 * k, 20 * k, 40 * k, ink, [200, 200, 200]);
    box(u + 9.5 * k, v + 35 * k, 56 * k, 48 * k, ink, [233, 233, 233]);
    line(u + 9.5 * k, v + 47 * k, u + 65.5 * k, v + 47 * k);
    txt(34.284, 16.37, "B-1", 0.127);
    txt(u + 52.5 * k, v - 7.5 * k, "STREET", 0.1);
    if (n === 3 || n === 4) line(u - 0.2, v + 65 * k, u + 95 * k, v + 65 * k, [35, 70, 160], 0.35);
    if (n === 5) box(u + 7.5 * k, v + 34 * k, 60 * k, 58 * k, [35, 70, 160], undefined, 0.4);
    if (n === 6) box(u + 1 * k, v + 96 * k, 73 * k, 29 * k, [35, 70, 160], undefined, 0.4);
    if (n === 7) box(u - 26 * k, v - 15 * k, 101 * k, 23 * k, [35, 70, 160], undefined, 0.4);
  });
  if (n >= 8) layer("G-KEY", () => d.insert("KEY PLAN " + sheet, [0, 2.16], { id: "key-" + sheet }));
}
export const plot = { paper: "ARCH D", plotStyle: "acad.ctb" } as const;
