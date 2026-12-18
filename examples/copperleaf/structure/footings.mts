// S-10. Common datum and a common plot scale across the three house sections.
import {
  B,
  M,
  d,
  layer,
  model,
  view,
  line,
  box,
  ink,
  light,
  mid,
  grey,
  white,
  fill,
  seg,
  dashed,
  loop,
  disk,
  table,
  txt,
  mark,
  caps,
  para,
  fmt,
  detailName,
  noteBlock,
  datum,
  refTag,
  arrow,
  hrect,
  put,
  type Point,
  type Sheet,
  type View,
} from "./drawing.mts";
import {
  material,
  rect,
  pattern,
  cut,
  bend,
  axis,
  steelDot,
  barDia,
  stirrup,
  rc,
} from "./materials.mts";
import {
  bottom,
  dims,
  levels,
  houseCut,
  slabEdge,
  porchNose,
  earthBase,
  wallBase,
  sideDrain,
  gradeFace,
  collectorAtDepth,
} from "./base-cuts.mts";
const hz = 20.26;
const sheetside = [6.91, 17.6, 28.08] as const;
const commonTitle = 12.78;
const full = "S-10";
const small = 0.111;
const collector = collectorAtDepth(67);
const codes = ["F1E", "F1W", "F2"] as const;
for (const [i, code] of codes.entries()) {
  model("BASE-" + code, "S-FNDN", () => {
    const [l, r] = [
      [-4.34, 4.34],
      [-3.05, 3.05],
      [-5.21, 2.71],
    ][i];
    const left = i === 0 ? -0.12 + 0.02 * (l + 0.5) : i === 1 ? -2 + (l + 0.5) * 0.05 : -2.2;
    const z = i === 0 ? -0.12 : -2;
    // North side at T = 67.00. Local x = 65.0 minus the lot station.
    const q: Point[] = [
      [l, bottom],
      [r, bottom],
      [r, -2 / 3],
      [0.5, -2 / 3],
      [0.5, 0],
      [-0.5, 0],
      [-0.5, z],
      ...(i === 2 ? [[collector.r, collector.rim] as Point] : []),
      [l, left],
    ];
    material(q, "fill", 0, 1.05);
    earthBase(l, r, bottom, 0.428);
    slabEdge(0.5, r, 0, 0);
    if (i === 0) {
      slabEdge(l, -0.5, left, z, "right");
      cut(l, left - 2 / 3, l, left, 0.064);
      // Recess and sealant at the exterior slab.
      seg(
        [
          [-0.5, 0.23],
          [-0.531, -0.056],
          [-0.566, -0.101],
          [-0.591, -0.104],
        ],
        ink,
        0.3,
      );
    } else if (i === 1) {
      gradeFace(l, -0.5, left, z);
      line(-0.54, -0.024, -0.54, -2.56, ink, 0.25);
    } else {
      const { l: a, r: b, outside, rim, z: inv } = collector;
      gradeFace(b, -0.5, rim, -2);
      fill(l, bottom, b - l, rim - bottom + 0.012, white);
      const low = outside - 0.002 * 1.249;
      const end = low + 0.002 * (-l - 5);
      material(
        [
          [l, bottom],
          [b, bottom],
          [b, inv - 0.5],
          [a, inv - 0.5],
          [a, outside],
          [-5, low],
          [l, end],
        ],
        "fill",
        0,
        0.933,
      );
      gradeFace(l, -5, end, low);
      gradeFace(-5, a, low, outside);
      sideDrain(67);
    }
    cut(r, -2 / 3, r, 0, 0.064);
    houseCut(code, 0, false);
    wallBase(0, 3);
    const { z: top, h } = dims(code);
    // Single grouted starter. Resolve the bend above the lower cage.
    const toe = bottom + 0.743;
    bend(
      [0, 1.87],
      [0, toe],
      [-Math.min(1.157, dims(code).b - 0.284), toe],
      code === "F1E" ? 0.219 : 0.1875,
      ink,
      0.5,
    );
    dashed(-h, top, h, top, mid, 0.088, 0.15);
    axis(0, 2.075, 0, 2.34, 0.25);
  });
}
function houseView(s: Sheet, i: number) {
  const code = codes[i],
    { b, z, h } = dims(code),
    { main, upper, lower, lo, hi } = levels(code);
  const [l, r] = [
    [-4.44, 4.44],
    [-3.16, 3.16],
    [-5.245, 2.83],
  ][i];
  const v = view(s, "BASE-" + code, [sheetside[i], hz], [l, -4.966, r, 2.39], 12);
  const { lead, X, Y } = v;
  v.dx([-b, -h, h, b], [bottom, z, z, bottom], -4.956);
  v.dx([-b, b], bottom, -5.392);
  const slabLimit = [4.34, 3.05, 2.71][i];
  v.dy([bottom, z, 0], [b, b, slabLimit], r + 0.255);
  if (i < 2) v.dy([bottom, 0], [b, slabLimit], r + 0.701);
  v.mark(b * 0.618, -3.749, code, 0.114);
  if (!i) {
    lead("8 IN. GROUTED BLOCK\nSEE WALL PLAN", [4.69, 22.56], [-0.319, 1.33]);
    lead("LAP CLADDING\nFLASH AT BASE", [4.37, 21.934], [-0.485, 0.245]);
    lead("PORCH SLAB\n2% TO FRONT", [3.94, 20.947], [-2.52, -0.186], "left");
    lead("SEALED JOINT", [5.51, 20.646], [-0.525, -0.107]);
    lead("2 - #10 T&B", [4.583, 19.105], [-main, upper]);
    lead("CLOSED #3 AT 8 IN.", [4.35, 18.645], [-0.32, -1.184]);
    lead("#5 EACH FACE\n4 ROWS", [4.41, 18.156], [-0.275, -1.796]);
    lead("TWO MATS", [3.483, 17.725], [-3.19, hi], "left");
    lead("FIN. FLOOR\nEL. 18.50", [9.704, 21.31], [3.339, 0], "right");
    lead("4 IN. BASE", [9.88, 19.293], [2.368, -0.581], "right");
    lead("VAPOR RETARDER", [8.877, 18.838], [1.031, -0.347]);
    lead("#6 STARTER\nAT E3 JAMB", [8.973, 22.464], [0.05, 1.138]);
    lead("FURRING AND\nINTERIOR FINISH", [8.936, 21.848], [0.481, 0.57]);
    lead("ROUGHEN JOINT\nTRANSFER SHEAR", [8.934, 18.025], [0.368, z]);
    lead("#5 AT 8 IN. E.W.\nTOP & BOTTOM", [9.536, 16.942], [3.27, lo]);
    v.mark(3.36, -1.861, "SELECT FILL", 0.103, mid);
    detailName(full, 1, "EAST WALL AT PORCH", 1.425, commonTitle, 6.073, 12);
    para(
      1.072,
      14.463,
      11.476,
      "Align the 12 in. stem under the 8 in. core. Continue the mat and longitudinal cage beneath openings. Form the porch recess separately. At E3 see B-1 for nominal width and S-5 for porch level. Set sill, threshold and clear width with door selection.",
      small,
    );
  } else if (i === 1) {
    lead("WALL REINF.\nSEE S-3", [15.865, 22.594], [0.02, 1.096]);
    lead("DRIP AND\nBASE FLASHING", [15.894, 21.78], [-0.519, 0.03]);
    lead("DAMPPROOFING", [15.629, 20.037], [-0.522, -0.91]);
    lead("FINISH GRADE\nEL. 16.50", [15.22, 19.225], [-1.867, -2.067], "left");
    lead("24 IN. TOE", [15.931, 17.97], [-2.39, z]);
    lead("12 IN. STEM", [15.491, 19.637], [-h, -1.448]);
    lead("FURRING AND\nTHERMAL LINER", [19.41, 22.445], [0.394, 1.184]);
    lead("SLAB EDGE\nISOLATION", [19.653, 21.582], [0.513, -0.12]);
    lead("4 IN. SLAB", [20.23, 20.938], [2.073, -0.06], "right");
    lead("2 - #10 T&B", [19.362, 19.152], [main, upper]);
    lead("#3 TIES AT 8 IN.", [19.441, 18.432], [0.318, -1.251]);
    lead("STARTER", [19.214, 18.019], [0.006, -2.178]);
    lead("#5 AT 8 IN. E.W.", [19.266, 17.533], [1.157, hi], "right");
    v.mark(2.521, -2.439, "FILL", 0.105, mid);
    para(
      13.156,
      14.464,
      9.225,
      "Typical between rear stair and building corners. Slope grade away from the wall. Keep the rear landing structurally separate from the slab. For the stoop, toe and F4 strips see 6 / S-6.",
      small,
    );
    detailName(full, 2, "WEST EXTERIOR WALL", 13.536, commonTitle, 6.683, 12);
  } else {
    lead("8 IN. CMU", [26.413, 22.389], [-0.28, 1.38]);
    lead("FINISH GRADE\nEL. 16.50", [26.708, 20.301], [-0.697, -2.0175]);
    lead("CURB 16.50", [23.987, 19.235], [collector.l + 0.047, collector.top], "left");
    lead("15.02 FL", [23.262, 17.648], [-5, -3.477], "right");
    lead("GRATE 16.30", [25.764, 19.03], [-2.923, -2.227]);
    lead("STARTER", [26.763, 21.346], [0.013, 0.839]);
    lead("WALL FINISH", [29.801, 22.419], [0.483, 1.163]);
    lead("SLAB ON GRADE", [30.11, 20.839], [1.239, -0.042]);
    lead("JOINT FILLER", [29.82, 21.488], [0.514, -0.084]);
    lead("2 - #10 T&B", [29.682, 19.117], [main, upper]);
    lead("#3 AT 8 IN.", [29.819, 18.396], [0.318, -1.507]);
    lead("FACE STEEL", [29.825, 17.812], [0.281, -2.478]);
    lead("#5 E.W.", [30.039, 17.153], [1.013, hi]);
    v.dx([collector.l, collector.r, -1.5], [collector.z - 0.5, collector.z - 0.5, -4.5], -4.198);
    v.mark(collector.axis, -1.674, "NORTH", 0.097, mid);
    lead("INV. 15.295", [25.658, 17.351], [collector.axis, collector.z], "right");
    detailName(full, 3, "END WALL AT COLLECTOR", 23.392, commonTitle, 7.44, 12);
    para(
      22.963,
      14.464,
      9.117,
      "North at depth 67 ft. Base of drain bed EL 14.795. Leave 15 in. to F2. Design shoring for the grade break and pad surcharge. See 2 / S-2 for reduced clearance at F3. Compare the south side at 1 / C-4 and 3 / S-6.",
      small,
    );
  }
}

model("BASE-F2P", "S-FNDN", () => {
  const l = -2.45,
    r = 2.61,
    corner = -0.8;
  const surface = (x: number) => -0.344 + 0.02 * x,
    fg = 17.26 - B.floor;
  const t = dims("F2P").h;
  // At S=20.20 ft. The finished porch projects 4.6 in. past the edge stem.
  const z = surface(corner),
    outer = surface(r);
  material(
    [
      [l, bottom],
      [r, bottom],
      [r, outer - 2 / 3],
      [t, surface(t) - 2 / 3],
      [-t, z - 1 / 3],
      [-t, fg],
      [corner, fg],
      [l, fg - 0.0825],
    ],
    "fill",
    0,
    0.9,
  );
  earthBase(l, r, bottom, 0.31, 0.78);
  gradeFace(l, corner, fg - 0.0825, fg);
  gradeFace(corner, -t, fg, fg);
  houseCut("F2P", 0, false, 0.811);
  slabEdge(t, r, surface(t), outer, "left", 0.77);
  porchNose(0,fg);
  cut(r, outer - 2 / 3, r, outer, 0.065);
  axis(0, -0.28, 0, 0.102, 0.22);
});
function front(s: Sheet) {
  const v = view(s, "BASE-F2P", [6.039, 10.459], [-2.53, -4.86, 2.684, 0.22], 8),
    { lead } = v;
  const { b, z, h } = dims("F2P");
  v.dy([bottom, z, -0.36], [-b, -b, -0.8], -3.053);
  v.dx([-b, b], bottom, -4.969);
  v.dx([-h, h], -0.345, 0.204);
  lead("PORCH EDGE\nEL. 18.14", [3.642, 11.166], [-0.786, -0.35972]);
  lead("FORM DRIP", [3.821, 9.694], [-0.702, -0.668]);
  lead("GRADE AT S = 20.20\nEL. 17.26", [3.919, 9.119], [-1.672, -1.28], "left");
  lead("10 IN. STEM\nBETWEEN POSTS", [3.696, 7.14], [-h, -1.805]);
  lead("CLOSED TIES\n#3 AT 8 IN.", [3.496, 6.274], [-0.234, -2.49]);
  lead("2 - #8 BOTTOM", [3.777, 4.843], [-0.176, -3.973]);
  lead("2% FALL TO EDGE", [8.552, 11.203], [1.483, -0.314], "right");
  lead("4 IN. SLAB\nON 4 IN. BED", [8.936, 10.646], [2.15, -0.466], "right");
  lead("ISOLATION JOINT", [8.556, 8.373], [0.432, -0.52], "right");
  lead("2 - #8 TOP", [8.214, 7.804], [0.178, -0.584]);
  lead("#5 SIDE BARS\nBOTH FACES", [8.23, 6.836], [0.192, -2.277]);
  lead("#5 AT 10 IN. E.W.\nT&B", [8.48, 4.621], [1.008, -4.223]);
  v.mark(0.628, -3.902, "F2P", 0.119);
  detailName(full, 4, "PORCH EDGE BETWEEN POSTS", 1.476, 1.301, 8.864, 8);
  para(
    1.111,
    2.579,
    9.764,
    "Section between C2 and C3. Keep top and bottom steel continuous through the widened F3 pads. For post anchorage see 4 / S-6 and 3 / S-8. Verify the nosing, joint and drip with the finish system.",
    small,
  );
}
// Plan of the southwest junction. The Y bars are the outer mat layer
// throughout F1W and F2. X bars pass continuously on the inside layer.
model("MAT-CORNER", "S-RBAR", () => {
  const l = -1.5,
    r = 3.44,
    t = 2.5,
    base = -3.33;
  const outer: Point[] = [
    [l, base],
    [1.5, base],
    [1.5, -2.5],
    [r, -2.5],
    [r, t],
    [l, t],
  ];
  material(outer, "cast", 0.5, 1.52, [33, 33, 33]);
  // The stem above is dashed and its edges are each 6 in. from the axis.
  for (const z of [-0.5, 0.5]) {
    dashed(-z, z, r, z, mid, 0.181, 0.25);
    dashed(-z, base, -z, z, mid, 0.181, 0.25);
  }
  axis(0, base - 0.041, 0, t + 0.34, 0.58);
  axis(l - 0.18, 0, r + 0.123, 0, 0.58);
  layer("S-RBAR", () => {
    const c = 3.3125 / 12;
    const west = -1.5 + c,
      east = 1.5 - c;
    const increment = (east - west) / 4;
    const north = t - c,
      south = -2.5 + c;
    for (let i = 0; i <= 7; i++) {
      const x = west + increment * i,
        stop = x <= east + 0.0001 ? base : south;
      line(x, stop, x, north, ink, 0.4);
      for (const k of [-1, 1]) line(x + (k * 5) / 192, stop, x + (k * 5) / 192, north, mid, 0.15);
    }
    for (let j = 0; j <= 7; j++) {
      const y = south + ((north - south) * j) / 7;
      line(west - 0.025, y, r, y, ink, 0.35);
      for (const k of [-1, 1])
        line(west - 0.025, y + (k * 5) / 192, r, y + (k * 5) / 192, mid, 0.15);
    }
    for (const y of [-2.78, -3.226]) {
      line(west - 0.025, y, east + 0.025, y, ink, 0.35);
      for (const k of [-1, 1])
        line(west - 0.025, y + (k * 5) / 192, east + 0.025, y + (k * 5) / 192, mid, 0.15);
    }
  });
  cut(l, base, 1.5, base, 0.087);
  cut(r, -2.5, r, t, 0.098);
});
function corner(s: Sheet) {
  const v = view(s, "MAT-CORNER", [14.571, 7.156], [-1.743, -3.61, 3.61, 2.89], 8),
    { lead, X, Y } = v;
  v.dy([-2.5, 0, 2.5], -1.5, -1.867);
  v.dx([-1.5, 0, 1.5], 2.5, 2.863);
  v.mark(2.143, 0.769, "F1W", 0.126);
  v.mark(-0.928, -2.997, "F2", 0.121);
  v.mark(2.143, -0.656, "STEM", 0.102);
  v.mark(2.143, -0.792, "ABOVE", 0.102);
  lead("SOUTH WALL AXIS", [17.81, 11.402], [0.012, 1.728], "right");
  lead("NO. 5 E-W\nOUTSIDE LAYER", [19.893, 9.728], [2.447, 1.192], "right");
  lead("NO. 5 N-S\nINSIDE LAYER", [19.893, 4.563], [2.563, -1.586], "right");
  lead("EXTEND BARS\nINTO F2", [18.246, 2.675], [1.217, -3.088], "right");
  put("PLAN NORTH MINI", 20.674, 11.037, 0, 0.315);
  detailName(full, 5, "BOTTOM MAT AT SOUTHWEST CORNER", 11.983, 1.301, 9.271, 8);
}
function schedules() {
  const start = 21.837,
    s = 10.246;
  const q = M.trial.cross;
  let y = table(
    start,
    11.709,
    [0.773, 1.224, 1.121, 1.157, 1.138, 1.194, 1.236, 1.17, 1.233],
    "TRANSVERSE STRIP CHECKS  /  ONE FOOT OF WIDTH",
    ["ID", "NO. 5", "As", "As MIN.", "d, IN.", "Mu", "CAP. M", "Vu", "CAP. V"],
    Object.values(q).map((v) => [
      v.mark,
      "@ " + v.pitch + '"',
      v.As.toFixed(3),
      v.minimum.toFixed(3),
      v.d + "",
      fmt(v.Mu),
      fmt(v.phiM),
      v.length <= v.d / 12 ? "-" : fmt(v.Vu),
      fmt(v.phiV),
    ]),
    0.323,
  );
  y = para(
    start,
    y - 0.189,
    s,
    "As in sq in. per foot each way at each face. Flexure in kip-ft and one-way shear in kip, with strength reductions of 0.90 and 0.75. Dash indicates the d-section falls at or beyond the edge. Check shear locally at supports.",
    0.114,
  );
  y = noteBlock(
    start,
    y - 0.476,
    s,
    "REINFORCEMENT AND SUPPORT",
    [
      `Assume 4,000 psi concrete and Grade 60 steel. Uniform factored pressure ${q.F1E.q.toFixed(2)} ksf bounds the strip reactions. Take no credit for weight above the toe. Use 0.0018 bh as the mat minimum.`,
      "Provide 3 in. clear against earth and 2 in. at formed faces. In the house cage allow 12 in. for two #10 bars top and bottom and closed #3 ties at 8 in. For starter spacing and the boundary group see 4 / S-8.",
      "Carry bars through the junction. At the top mat reverse the order vertically. Keep east-west rods closest to each outer face. Maintain cover through changes in depth. Support reinforcement during placement.",
      "Mat plan omits the stem cage. Resolve corner development, laps, confinement, construction joints, punching and local bearing before detailing. Locate dowels and sleeves before placing either mat.",
    ],
    0.635,
    1,
    0.112,
  );
  const t = M.trial.plates;
  y = table(
    start,
    y - 0.034,
    [1.202, 1.116, 1.202, 1.174, 1.153, 1.195, 1.846, 1.358],
    "ELASTIC PLATE ANALYSIS  /  160 PCI  /  MAXIMUM SERVICE PSF",
    ["GRID", "F1E", "F1W", "F2", "F2P", "F3", "LOAD AREA", "MIXED"],
    [t.coarse, t.medium, t.fine, t.point].map((c) => [
      (c.step * 12).toFixed(0) + " IN.",
      ...["F1E", "F1W", "F2", "F2P", "F3"].map(
        (k) => Math.ceil(c.byMark[k as keyof typeof c.byMark]) + "",
      ),
      c.bearing ? '8" SQUARE' : "POINT",
      String(Math.ceil(c.split.peak)),
    ]),
    0.287,
  );
  y = para(
    start,
    y - 0.163,
    s,
    `Mixed bearing includes independent 1/8 in. offsets at all 29 pairs. Full contact under gravity. Reduced dead load with uplift and partial contact gives ${Math.ceil(t.uplift.peak).toLocaleString("en-US")} psf maximum.`,
    0.109,
  );
  para(
    start,
    y - 0.081,
    s,
    `Check ${M.trial.patterns.count} mixed post, jamb, alternating and half-span patterns. Peak over three soil moduli and two stem stiffnesses is ${Math.ceil(M.trial.patterns.peak)} psf. See S-1 for the governing offset case and S-2 for strip forces.`,
    0.109,
  );
  detailName(full, 6, "FOOTING DESIGN SCHEDULES", 22.324, 1.301, 8.916, 0);
}
export function foundationCuts(s: Sheet) {
  layer("S-ANNO", () => {
    line(0.92, 12.082, 32.221, 12.082, mid, 0.2);
    for (const x of [12.808, 22.662]) line(x, 12.257, x, 23.081, mid, 0.18);
    for (const x of [11.235, 21.522]) line(x, 0.93, x, 11.887, mid, 0.18);
  });
  codes.forEach((a, i) => houseView(s, i));
  front(s);
  corner(s);
  schedules();
}
