import { d, layer, fill, box, txt, put, ink, white, paper, view, type Point } from "./draft.mts";
import { openings } from "./plan.mts";
import { symbol, border, plot } from "./sheet.mts";
import { facade } from "./facade.mts";
import { linkSheet } from "../../links.mjs";
function tag(x: number, y: number, name: string, size = "") {
  d.paragraph(name, {
    at: [x, y + (size ? 0.31 : 0)],
    style: "Book",
    height: paper(0.131),
    align: "center",
    valign: "middle",
    mask: true,
    color: "ByLayer",
  });
  if (size)
    d.paragraph(size, {
      at: [x, y - 0.34],
      style: "Book",
      height: paper(0.103),
      align: "center",
      valign: "middle",
      mask: { offsetFactor: 1.24 },
      color: "ByLayer",
    });
}
layer("A-NOTE", () => {
  tag(10.1, 6, "BEDROOM 2");
  tag(10.1, 32.18, "BEDROOM 3");
  tag(45.58, 28.78, "PRIMARY", "BEDROOM");
  tag(49.22, 5.7, "STUDY");
  tag(5.22, 17.77, "BATH 2");
  tag(52.03, 18.14, "BATH 1");
  tag(46, 14.91, "W.I.C.");
  tag(11.35, 18, "HALL");
  tag(37.27, 30.77, "LAUNDRY");
  tag(37.5, 24.78, "PANTRY");
  tag(24.95, 21.3, "KITCHEN");
  tag(20.63, 16.59, "LIVING ROOM");
  tag(34.5, 15.9, "DINING ROOM");
  tag(28.76, 7.128, "FOYER");
  fill(23.3, -6.85, 9.4, 1.7, white);
  tag(28, -6.02, "COVERED FRONT PORCH", "56' X 12'");
});
d.dimensionStyle({
  name: "Architectural",
  units: "architectural",
  measurementScale: 12,
  precision: 2,
  textStyle: "Book",
  textHeight: 0.109375,
  arrowhead: "architectural-tick",
  arrowSize: 0.072,
  extensionOffset: 0.087,
  extensionBeyond: 0.11,
  textGap: 0.062,
  scale: paper(1),
  extensionLineweight: 0.15,
  dimensionLineweight: 0.2,
});
function chain(stops: number[], base: number, at: number, vertical = false) {
  const pt = (a: number, b: number): Point => (vertical ? [b, a] : [a, b]);
  for (let i = 1; i < stops.length; i++)
    d.linearDimension(pt(stops[i - 1], base), pt(stops[i], base), pt(stops[i], at), {
      style: "Architectural",
      along: vertical ? "y" : "x",
      color: [80, 80, 80],
    });
}
layer("A-ANNO-DIMS", () => {
  const stops = [0, 14, 34, 42, 56];
  for (let i = 1; i < stops.length; i++) {
    const x = stops[i - 1],
      X = stops[i];
    d.linearDimension([x, x === 34 ? 43 : 36], [X, X === 34 ? 43 : 36], [X, 43.75], {
      style: "Architectural",
      along: "x",
      color: [80, 80, 80],
    });
  }
  chain([0, 56], 36, 44.48);
  chain([24, 32], -12, -9.09);
  chain([0, 14, 22, 36], 0, -2.36, true);
  chain([0, 11, 22, 36], 56, 58.42, true);
  chain([0, 36], 56, 60.78, true);
  chain([-12, 0], 56, 60.78, true);
});

d.leaderStyle({
  name: "FLOOR PLAN NOTES",
  textStyle: "Book",
  textHeight: 0.12,
  arrowSize: 0.164,
  landing: 0.18,
  gap: 0.065,
  scale: paper(1),
});
layer("A-ANNO-NOTE", () => {
  function note(v: string[], at: Point, to: Point) {
    d.leader(v, {
      style: "FLOOR PLAN NOTES",
      at,
      to,
      color: "ByLayer",
      mask: { offsetFactor: 1.2 },
    });
  }
  note(["9'-0\" ISLAND", '4 SEATS AT 27" O.C.'], [31.42, 20.9], [29.49, 25.3]);
  note(["BUILT-IN SHELVES"], [16.22, 15.36], [15.25, 13.65]);
  note(["36 IN. POCKET"], [39.65, 17.11], [42, 20.78]);
  note(["PORCH SWING", "SEE 1 / S-11"], [7.863, -5.422], [6.53, -5.422]);
  note(["TAPERED COLUMN", "ON BASE, TYP."], [17.85, -14.35], [16.35, -11.74]);
  note(["8'-0\" WIDE STAIR", '(3) 12" TREADS'], [35.3, -14.35], [31.56, -13.04]);
  note(["5 FT WIDE REAR STAIR", "SEE 6 / S-6"], [26.232, 39.37], [29.485, 40.968]);
  note(["5 x 4 FT LANDING", "2% FALL"], [36.53, 38.44], [34.045, 37.91]);
  note(["PORCH RAILING", "BETWEEN POSTS"], [47.29, -14.35], [44.3, -11.35]);
});
const scheduleX = 26.16,
  scheduleW = 6.03;
function schedule(
  title: string,
  top: number,
  header: string[],
  widths: number[],
  rows: string[][],
  depth = 0.311,
) {
  d.table({
    style: "B-SCHEDULE",
    title,
    header,
    at: [scheduleX, top],
    columns: widths,
    titleHeight: 0.373,
    headerHeight: 0.3,
    rowHeights: rows.map(() => depth),
    rows: rows.map((row) =>
      row.map((text, i) => ({ text, align: i === 0 ? ("left" as const) : ("center" as const) })),
    ),
  });
  return top - 0.673 - depth * rows.length;
}
function widthLabel(n: number) {
  const inch = n % 48,
    part = ["", " 1/4", " 1/2", " 3/4"][n % 4];
  return Math.floor(n / 48) + "'-" + Math.floor(inch / 4) + part + '"';
}
function openingRows(window: boolean) {
  const groups = new Map<string, [string, number, number]>();
  const where: Record<string, string> = window
    ? {
        "336": "PRIMARY BEDROOM",
        "288": "BEDS 2 & 3, LIVING, DINING,\\PKITCHEN, STUDY",
        "240": "STUDY",
        "192": "LAUNDRY",
        "144": "BATH 2",

        "120": "PRIMARY, BATH 1",

        "96": "BEDROOMS 2 & 3",
        "72": "FOYER",
      }
    : {
        "CLOSET BYPASS288": "BEDROOMS 2 & 3",
        "FRONT ENTRY168": "FOYER",
        "REAR ENTRY156": "KITCHEN",
        "INTERIOR SWING144": "BEDS 2 & 3, STUDY",
        POCKET144: "PRIMARY SUITE, LAUNDRY",
        POCKET136: "BATH 1",
        POCKET128: "W.I.C., PANTRY, BATH 2",
      };
  for (const { width, kind } of openings) {
    if ((kind === "window") !== window) continue;
    const name =
      kind === "window"
        ? width === 72
          ? "SIDELIGHT"
          : width > 163
            ? "GROUP"
            : "SINGLE"
        : kind === "door"
          ? width === 168
            ? "FRONT ENTRY"
            : width === 156
              ? "REAR ENTRY"
              : "INTERIOR SWING"
          : kind === "pocket"
            ? "POCKET"
            : "CLOSET BYPASS";
    const key = name + "-" + width;
    const row = groups.get(key) ?? [name, width, 0];
    row[2]++;
    groups.set(key, row);
  }
  return [...groups.values()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, width, n]) => {
      const place = where[window ? String(width) : name + width];
      if (!place) throw Error("Missing schedule location for " + name + " " + width);
      return [
        name.replace("INTERIOR SWING", "SWING").replace("CLOSET BYPASS", "BYPASS"),
        place,
        widthLabel(width),
        String(n),
      ];
    });
}
function notes() {
  let y = 19.04;
  const areas = schedule(
    "SQUARE FOOTAGE",
    y,
    ["AREA", "DIMENSIONS", "SQ. FT."],
    [2.95, 1.86, 1.22],
    [
      ["ENCLOSED FLOOR", "56' X 36'", "2,016"],
      ["COVERED FRONT PORCH", "56' X 12'", "672"],
      ["TOTAL UNDER ROOF", "56' X 48'", "2,688"],
    ],
  );
  const doors = schedule(
    "DOOR SCHEDULE",
    areas - 0.27,
    ["TYPE", "LOCATION", "WIDTH", "QTY."],
    [1.55, 2.7, 1.19, 0.59],
    openingRows(false),
  );
  const windows = schedule(
    "WINDOW SCHEDULE   /   WALLS",
    doors - 0.27,
    ["TYPE", "LOCATION", "WIDTH", "QTY."],
    [1.55, 2.7, 1.19, 0.59],
    openingRows(true),
  );
  y = windows - 0.27;
  const list = [
    "DIMENSIONS ARE TO EXTERIOR WALL FACES AND INTERIOR PARTITION CENTERLINES, U.N.O. DO NOT SCALE DRAWINGS.",
    "SEE B-4 FOR ROUGH OPENINGS AND JAMB LOCATIONS. FIT BUCKS AND JOINTS WITHIN ROUGH LIMITS. DORMER PANELS ARE OPAQUE.",
    "ACCESSIBLE BATH 1   /   DOOR 10 ON B-4, 29 IN. CLEAR MIN. KEEP E1, W1, W5 AND PORCH EXIT CLEAR. ALARMS ON E-1.",
    "12 INCH EXTERIOR WALL INCLUDES AN 8 INCH REINFORCED CORE. SEE S-3 AND S-5. SWING HANGERS ON T03 AND T04. SEE S-4.",
    "VERIFY FINISHED GRADE AND FLOOR ELEVATIONS BEFORE SETTING STAIR RISERS, HANDRAILS AND GUARDS.",
    "ALL ELECTRIC. DECORATIVE HEARTH ONLY, NO FIREBOX OR FLUE. L1-21 AT BOTH BOOKCASE STILES. SEE E-1.",
    "NONRATED EXTERIOR WALLS AND PROJECTIONS. MIN. 9.35 FT FROM WALL TO SIDE LINE. VERIFY SURVEY. FBC-R TABLE R302.1.",
  ];
  const x = scheduleX;
  box(x, y - 0.39, scheduleW, 0.39, ink);
  txt(x + scheduleW / 2, y - 0.195, "FLOOR PLAN NOTES", 0.144);
  const bottom = y - 0.39 - 3.92;
  box(x, bottom, scheduleW, 3.92, ink);
  let cursor = y - 0.55;
  for (const [i, value] of list.entries()) {
    d.text([x + 0.12, cursor], String(i + 1) + ".", {
      style: "Book",
      height: 3 / 32,
      valign: "top",
      color: ink,
    });
    d.paragraph(value, {
      at: [x + 0.43, cursor],
      width: scheduleW - 0.57,
      style: "Book",
      height: 3 / 32,
      color: ink,
    });
    cursor -= 0.532;
  }
}
d.layout("FLOOR PLAN - 1ST FLOOR", plot, (sheet) => {
  layer("G-VPORT", () =>
    sheet.viewport([0.52, 0.53], 25.42, 22.86, {
      center: [(13.23 - 2.78) / 0.375, (11.96 - 6.42) / 0.375],
      ratio: view.ratio,
      id: "floor-plan",
      frozenLayers: ["A-ACCESS"],
    }),
  );
  border("B-1", "FLOOR PLAN", "1ST FLOOR");
  layer("G-VIGNETTE", () => facade());
  layer("G-ANNO-TITL", () => {
    symbol(1.36, 1.34, "1", "FLOOR PLAN - 1ST FLOOR", 'SCALE 3/8" = 1\'-0"', 5.85);
    symbol(26.74, 19.83, "2", "FRONT ELEVATION", "NOT TO SCALE   /   SEE 1 ON B-5", 4.68);
  });
  layer("A-ANNO-SCHD", () => {
    notes();
    schedule(
      "RELATED DRAWINGS",
      5.97,
      ["DRAWING", "SHEET", "VIEW"],
      [3.93, 1.0, 1.1],
      [
        ["KITCHEN, PANTRY & LAUNDRY", "B-2", "1 - 4"],
        ["BATHROOMS & W.I.C.", "B-3", "1 - 5"],
        ["LAYOUT & OPENINGS", "B-4", "1"],
        ["EAST AND WEST ELEVATIONS", "B-5", "1 - 2"],
        ["NORTH AND SOUTH ELEVATIONS", "B-6", "1 - 2"],
      ],
      0.33,
    );
  });
  layer("G-ANNO-NRTH", () => {
    put("PLAN NORTH", 30.64, 2.13);
    txt(30.64, 0.774, "GRID NORTH", 3 / 32);
  });
  linkSheet(sheet, "B-1");
});
