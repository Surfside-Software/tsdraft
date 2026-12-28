import { type Sheet } from "tsdraft";
import { d, layer, txt, line, ink, mid, bronze, type Point } from "./draft.mts";
import { border, plot } from "./sheet.mts";
import { project, label, table, notes, callout } from "./details.mts";
import { faces, origin, endView, openingsFor, roof } from "./exterior.mts";
import { type Face } from "./plan.mts";
import { linkSheet } from "../../links.mjs";

const names = {
  EAST: "EAST ELEVATION - STREET",
  WEST: "WEST ELEVATION - REAR",
  NORTH: "NORTH ELEVATION",
  SOUTH: "SOUTH ELEVATION",
};
const descriptions: Record<Face, string[]> = {
  EAST: [
    "Read wall openings from left to right behind the porch. Sizes are rough limits. Fit units and bucks below the 8 ft tie beam soffit.",
    "E3 combines a 42 in. door and two sidelights. OA1 above left sconce. Keep the meter on the wall between dining and study. See E-1.",
    "Pitch the porch from EL 18.38 to EL 18.14 at the edge. Four risers descend to the walk at EL 16.90. See C-3 and section B on C-4.",
    "D1 and D2 each have three opaque trim panels on a closed face above the roof deck. Standing seam metal. See S-1 and S-4.",
  ],
  WEST: [
    "View looks east. The rear door aligns with the 5 ft wide landing on C-2. Allow 4 ft of landing and 3 ft of stair run beyond the wall.",
    "Coordinate the sink window with B-2. Maintain a 42 in. sill and 90 in. head above the finish floor. The rear door head is 84 in.",
    "Slope the landing from EL 18.38 to EL 18.30. Four risers descend to EL 16.00. Verify rails, risers, thresholds and landing clearances.",
    "Chase above deck only, no flue or appliance. See S-1 for roof caps and M-1 for HP1 between the primary and laundry windows.",
  ],
  NORTH: [
    "View looks south. The porch is at the left. The two bedroom windows are on the same wall as the study and bath 1 windows.",
    "Ridge 24 ft from porch edge. Louvers on furring, no vent credit. AH1 between webs of T29 to left of louvers. See 3 / S-11.",
    "Provide obscure glazing at bath 1. Confirm sill clearance and safety glazing against the bath layout on B-3.",
    "Sills above primary headboard at 48 in. Use center unit at W5 for bedroom escape. Clear opening criteria on B-4.",
  ],
  SOUTH: [
    "View looks north. Bedroom 3 is at the rear, left of bath 2. Bedroom 2 faces the porch end of the house. Refer to B-4 for opening sizes.",
    "Center the high obscure window on the bath 2 opening shown on B-1. Verify finish dimensions at the tub and shower surround on B-3.",
    "Use north units at E1 and W1 for bedroom escape. Keep the path from E1 to the front steps clear. See B-4.",
    "Keep gable louver panels outside T01. Do not cut webs or plates. Verify wall drainage and exposed foundation height against C-3 and C-4.",
  ],
};
function dimension(v: number) {
  const n = Math.round(v * 24);
  return Math.floor(n / 24) + "'-" + Math.floor((n % 24) / 2) + (n % 2 ? " 1/2" : "") + '"';
}
function view(sheet: Sheet, id: string, n: number, f: Face, base: number) {
  const side = endView(f),
    width = side ? 48 : 56,
    k = 12 / 32,
    L = 14.52 - (width * k) / 2;
  const X = (a: number) => L + k * a,
    Y = (z: number) => base + k * z;
  const v = project(sheet, "outside-" + f, [X(-8), Y(-3)], [-96, -36, (width + 8) * 12, 288], 32, {
    elevation: origin(f),
    freeze: ["A-REF"],
  });
  const stops = side ? (f === "NORTH" ? [0, 12, 48] : [0, 36, 48]) : [0, 56];
  const openings = openingsFor(f);
  const centers = openings
    .filter((o) => o.room !== "SIDELIGHT")
    .map((o) => o.left + o.width / 2);
  const wallStart = f === "NORTH" ? 12 : 0,
    wallEnd = f === "SOUTH" ? 36 : width;
  v.dx(
    [wallStart, ...centers, wallEnd].map((q) => q * 12),
    [wallStart, ...centers, wallEnd].map(q => f === "WEST" && Math.abs(q - (56 - 31.875)) < 1e-6 ? -30 : -24),
    -37,
  );
  v.dx(
    stops.map((q) => q * 12),
    -24,
    -49,
  );
  const dimX = side ? -8.16 : -2.58;
  v.dy(
    [0, 108, 252],
    [(side ? dimX - 0.35 : -0.1) * 12, -18, side ? 24 * 12 : 1.6 * 12],
    dimX * 12,
  );
  layer("A-ANNO", () => {
    for (const [z, name, value] of [
      [21, "MAIN RIDGE", "+21'-0\""],
      [9, "CEILING", "+9'-0\""],
      [0, "FINISH FLOOR", "0'-0\""],
      [-2, "WALL GRADE", "-2'-0\""],
    ] as const) {
      const y = Y(z),
        a = 1.02,
        b = X(dimX - 0.62);
      txt(a, y + 0.13, name, 0.106, ink, "Book", "left");
      txt(a, y - 0.139, value, 0.106, ink, "Book", "left");
      line(a, y, b, y, mid, 0.18);
      d.hatch(
        [
          [b, y],
          [b - 0.08, y + 0.125],
          [b + 0.08, y + 0.125],
        ],
        { color: ink },
      );
      for (let x = b + 0.08; x < X(dimX); x += 0.13) line(x, y, x + 0.075, y, bronze, 0.13);
    }
  });
  let i = 0;
  function lead(s: string, at: Point, x: number, z: number) {
    callout("ext-" + f + "-" + ++i, at, [X(x), Y(z)], s);
  }
  if (!side) {
    if (f === "EAST") {
      lead("D1   /   OPAQUE PANELS", [X(7.6), Y(22.56)], 9.413, 16.792);
      lead("ENTRY GABLE", [X(32.6), Y(22.56)], 28, 16.92);
      lead("RIDGE CAP", [X(45.6), Y(22.56)], 43.3, 21.1);
    } else {
      lead("RIDGE CAP", [X(8), Y(22.56)], 10.2, 21.12);
      lead("SHINGLE ROOF", [X(22.1), Y(22.56)], 25.1, 17.13);
      lead("FRAMED CHASE", [X(44.8), Y(22.56)], 41.47, 22.13);
    }
  } else {
    const mirror = f === "SOUTH",
      sx = (x: number) => (mirror ? 48 - x : x);
    lead("ENTRY GABLE", [X(sx(-1)), Y(20.02)], sx(-1.86), 16.92);
    if(!mirror)lead("AH1   /   S-11",[X(14.05),Y(11.906)],17.797,11.416);
    lead("SHED DORMER", [X(sx(8)), Y(mirror?22.52:20.33)], sx(11.88), 18.96);
    lead("CLIPPED HIP", [X(sx(mirror?20:24.44)), Y(mirror?22.52:22.64)], sx(mirror?23.1:24.971), mirror?19.07:20.052);
    lead("RAKE TRIM", [X(sx(45)), Y(18.8)], sx(42.18), 12.77);
    // Pitch triangle is drawn to the same horizontal and vertical scales.
    const a = 36.5,
      b = a + 4,
      h = roof.ridge - (a - 24) * roof.pitch + 2.444;
    layer("A-ANNO", () => {
      line(X(sx(a)), Y(h), X(sx(b)), Y(h), ink, 0.25);
      line(X(sx(b)), Y(h), X(sx(b)), Y(h - 4 * roof.pitch), ink, 0.25);
      txt(X(sx((a + b) / 2)), Y(h) + 0.15, "12", 0.12);
      txt(
        X(sx(b)) + (mirror ? -0.09 : 0.09),
        Y(h - 2 * roof.pitch),
        "5 1/4",
        0.11,
        ink,
        "Book",
        mirror ? "right" : "left",
      );
    });
  }
  label(id, n, names[f], 1.55, base - 2.08, 7.25, 32);
  const x = 27.11,
    y = base + 8.62;
  const bottom = table(
    x,
    y,
    [1.97, 1.08, 0.955, 0.955],
    f + " WALL OPENINGS",
    ["LOCATION", "WIDTH", "SILL", "HEAD"],
    [...openings.map((o) => [o.room, dimension(o.width), dimension(o.sill), dimension(o.head)]),
     ...(f==="NORTH"?[["ATTIC   /   AH1",dimension(23/12),dimension(121.5/12),dimension(152.5/12)]]:[])],
    0.372,
  );
  notes(
    x,
    bottom - 0.33,
    4.96,
    f + " ELEVATION NOTES",
    descriptions[f].map((s) => [s, 0.75]),
  );
}
for (const [i, id] of ["B-5", "B-6"].entries()) {
  d.layout(i ? "NORTH AND SOUTH" : "EAST AND WEST", plot, (sheet) => {
    border(id, "ELEVATIONS", i ? "NORTH & SOUTH" : "EAST & WEST");
    view(sheet, id, 1, faces[i * 2], 14.18);
    view(sheet, id, 2, faces[i * 2 + 1], 3.1);
    notes(27.11, 4.17, 4.96, "ELEVATION BASIS", [
      [
        "Finish floor 0'-0\" corresponds to EL 18.50 ft NAVD 88. Wall grade is EL 16.50. Grade lines are schematic between spot elevations.",
        0.72,
      ],
      [
        i
          ? "Ceiling 9 ft. TB2 soffit 8 ft, top 9 ft 6 in. Leave 2 in. below the end pairs. Keep finishes free to move. See S-3 and 2 / S-8."
          : "Ceiling 9 ft. Structural bearing 9 ft 8 in. Tie beam soffit 8 ft. Frame down to lower heads. See S-3 for group widths and S-5 for the wall section.",
        0.72,
      ],
      [
        "Chains locate centers from wall faces. Use impact-rated assemblies without shutters. Verify net clearances, anchorage and design pressures.",
        0.72,
      ],
    ]);
    linkSheet(sheet, id);
  });
}
