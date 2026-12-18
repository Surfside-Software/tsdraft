// Paired frames, in the same full-size feet as the framing plan and sections.
// Axial geometry comes directly from the panel model. A common plane represents
// the aligned faces of two independent plies in the transverse elevations.
import {
  M,
  B,
  H,
  P,
  E,
  W,
  ply,
  chord,
  model,
  view,
  layer,
  box,
  disk,
  loop,
  line,
  strut,
  dashed,
  hrect,
  surface,
  seg,
  arrow,
  txt,
  para,
  heading,
  mark,
  detailName,
  grid,
  refTag,
  taglink,
  noteBlock,
  table,
  kip,
  fmt,
  ink,
  white,
  grey,
  blue,
  red,
  mid,
  light,
  sage,
  pale,
  tone,
  type Sheet,
  type Point,
  type View,
} from "./drawing.mts";
import { fixedSeat, postFoot, clearAtShoe, shoeHalf, postHalf, stud } from "./shoes.mts";
import { webs, nodesAtChords, seatInSection } from "./roofwork.mts";
import {
  rc,
  wood,
  cut,
  bolt,
  angleSteel,
  bend,
  axis,
  stirrup,
  rect,
  bearingPlate,
  pattern,
} from "./materials.mts";

const t = B.truss,
  peak = M.bracing.peak;
const deep = (area: number) => area / t.thickness / 12;
const webName = (i: number) => "D" + String(i);
const definitions = [
  { name: "PAIR-TYP", frame: M.frames[6], marks: M.bracing.lines, z: 16.9 },
  { name: "PAIR-HIP", frame: M.frames[0], marks: M.bracing.endLines, z: 8.95 },
];

for (const [idx, def] of definitions.entries()) {
  const tr = def.frame,
    nodes = tr.nodes as Point[],
    n = nodes.length / 2;
  model(def.name, "S-FRAM", () => {
    layer("S-FRAM", () => {
      // Extend bottom chord to the far edges of the actual end bearings.
      for (const x of [P, E, W]) {
        const length = x === P ? 1 : 2 / 3;
        rc(x - length / 2, H - 0.48, length, 0.48, 0.35, 1.096);
        line(x - length / 2, H - 0.14, x + length / 2, H - 0.14, mid, 0.18);
        cut(x - length / 2, H - 0.478, x + length / 2, H - 0.478, 0.066);
      }
      webs(tr);
      box(P - 0.5, H, W - P + 0.5 + 1 / 3, chord, ink, white, 0.4);
      // The slope changes at the model's actual hip breaks. Intersect the
      // offset lines at those breaks so the chord depth is normal to its face.
      const top = nodes.slice(n),
        cap = top[n >> 1][1];
      const end = M.roof.eave - 0.3;
      const outline = (sign: number): Point[] => {
        const d = (sign * 5.5) / 24,
          h = d * Math.hypot(1, B.roof.pitch);
        const mid: Point[] =
          idx === 0
            ? [[12, cap + h]]
            : [
                [top[(n >> 1) - 1][0] + (d - h) / B.roof.pitch, cap + d],
                [top[(n >> 1) + 1][0] - (d - h) / B.roof.pitch, cap + d],
              ];
        return [[-13.5, end + h], ...mid, [37.5, end + h]];
      };
      loop([...outline(1), ...outline(-1).reverse()], ink, white, 0.4);
      // Ridge and clip joints terminate at the panel point.
      for (const i of idx === 0 ? [n >> 1] : [(n >> 1) - 1, (n >> 1) + 1]) {
        const [a, b] = top[i];
        line(a, b - 0.205, a, b + 0.219, mid, 0.2);
      }
      nodesAtChords(tr);
      for (const x of [P, E, W]) seatInSection(x, H, x === E);
    });
    layer("S-CONN", () => {
      for (const r of def.marks) {
        disk(r.y, r.z, 0.115, white, blue, 0.35);
        disk(r.y, r.z, 0.033, blue, blue, 0.18);
      }
    });
  });
}

function profile(s: Sheet, index: number) {
  const def = definitions[index],
    hip = index === 1,
    tr = def.frame;
  const v = view(s, def.name, [8.01, def.z - H / 2], [-13.7, H - 0.56, 37.7, 21.32], 24);
  const { X, Y, lead } = v;
  const nodes = tr.nodes as Point[],
    n = nodes.length / 2;
  const y = def.z;
  v.dx([P, E, 12, W], [H - 0.48, H - 0.48, H, H - 0.48], H - 0.937);
  v.dx([P, W], H - 0.48, H - 1.501);
  for (const [j, axis] of B.axes.entries()) {
    const z = nodes[n + nodes.slice(0, n).findIndex((q) => q[0] === axis)][1];
    const stop = Y(z) + 0.85;
    grid(X(axis), stop, B.support[j], red);
    dashed(X(axis), stop - 0.229, X(axis), Y(z) + 0.186, mid, 0.115, 0.18);
    dashed(X(axis), Y(H - 0.51), X(axis), Y(H + 0.38), mid, 0.093, 0.18);
  }
  // Markers are keyed in order along the roof, including the two adjacent
  // verticals immediately beside the clipped top chord.
  for (const [j, r] of def.marks.entries()) {
    const arr = hip
      ? [
          0.47, -0.52, -0.578, 0.58, -0.62, -0.58, 0.57, -0.57, -0.58, 0, 0, 0, 0, 0, 0, 0, 0.58,
          0.61, 0.61, 0.61, 0.61, -0.59,
        ]
      : [
          0.47, -0.52, -0.578, 0.58, -0.62, -0.58, 0.57, -0.57, -0.58, 0.572, 0.59, -0.61, 0.641,
          0.61, -0.614, 0.612, -0.611, 0.609, 0.613, 0.62, 0.61, -0.59,
        ];
    let dx = arr[j] ?? 0.619;
    let dz = hip && j >= 9 && j <= 15 ? (j % 2 === 0 ? 0.699 : -0.744) : 0;
    if (j === 0) {
      dx = 0.46;
      dz = -0.42;
    }
    if (j === def.marks.length - 1) {
      dx = -0.52;
      dz = -0.39;
    }
    if (dx === 0)
      line(X(r.y), Y(r.z + Math.sign(dz) * 0.12), X(r.y), Y(r.z + dz * 0.72), blue, 0.2);
    v.mark(r.y + dx, r.z + dz, r.mark, 0.108, ink);
  }
  for (const id of t.deepWebs) {
    if (hip && id === 18) continue;
    const [, a, b] = tr.members[id - 1];
    const [ax, az] = nodes[Number(a)],
      [bx, bz] = nodes[Number(b)];
    const f = id === 18 ? 0.215 : 0.158;
    const xx = ax + f * (bx - ax),
      zz = az + f * (bz - az);
    v.mark(xx + 0.8, zz - 0.24, webName(id), 0.122, ink);
    line(X(xx + 0.204), Y(zz - 0.09), X(xx + 0.47), Y(zz - 0.221), ink, 0.18);
  }
  if (hip) {
    const c = nodes[n + (n >> 1) - 1],
      d = nodes[n + (n >> 1) + 1];
    v.dx([c[0], d[0]], c[1] + 5.5 / 24, c[1] + 1.18);
    lead(
      "FLAT AT PAIR AXIS\nHIP BLOCKING ABOVE",
      [17.69, y + 5.318],
      [d[0] - 0.72, d[1] + 5.5 / 24],
    );
    v.mark(11.22, 12.09, "D21", 0.112, ink);
    line(X(10.1), Y(11.94), X(10.87), Y(12.08), ink, 0.18);
    lead("D18 TO FIRST BREAK", [9.42, y + 5.1], [8.98, 15.84]);
    lead("LOCAL RESTRAINTS\nSEE NOTES 7 AND 8", [21.27, y + 4.07], [19.83, 13.54]);
    lead("TIE BOTH PLIES\nTO PB1", [3.62, y + 2.78], [P + 0.39, H + 0.1]);
  } else {
    lead("2 x 6 TOP CHORD\n5 1/4 IN. PER FT", [9.45, y + 5.09], [4.29, 17.58]);
    lead("2 x 4 BOTTOM CHORD", [21.73, y + 3.02], [22.36, H + 0.2]);
    lead("WEB RESTRAINT", [18.85, y + 4.53], [15.998, 15.974]);
    lead("RIDGE AT y = 12 FT", [15.97, y + 5.8], [12, 20.92]);
    lead("JOINT PLATE ZONE", [4.21, y + 2.93], [-3.4, 13.96]);
    for (const [x, axis, num] of [
      [4.07, P, 4],
      [7.46, E, 3],
    ]) {
      const dir = axis === P ? -1 : 1;
      const tagY = y + (axis === P ? 1.97 : 0.703);
      refTag(x, tagY, num, "S-7", "S-7", dir);
      line(x + dir * 0.48, tagY, X(axis) - dir * 0.11, y + 0.18, mid, 0.2);
    }
    refTag(24.12, y + 1.97, 1, "S-6", "S-7", 1);
    line(24.59, y + 1.97, X(W) - 0.11, y + 0.18, mid, 0.2);
  }
  const band = hip ? 7.81 : 15.74;
  if (!hip) {
    for (const sign of [-1, 1])
      arrow(X(E), Y(16.33), X(E + sign * 1.6), Y(16.33), 0.121, blue, 0.35);
    v.mark(E - 2.27, 17.05, "E / W INPUT", 0.111, blue);
    line(X(E - 1.16), Y(16.93), X(E - 0.78), Y(16.36), blue, 0.2);
  }
  detailName(
    "S-7",
    index + 1,
    hip ? "CLIPPED END PAIRS   /   T01 AND T29" : "TYPICAL PAIR   /   T02 THROUGH T28",
    1.53,
    band,
    8.05,
    24,
  );
  para(
    10.08,
    band + 0.23,
    11.22,
    hip
      ? "At the seam between plies. Brace each end pair at H1 to H22. Maintain 2 in. clearance above TB2 at rest. No vertical reactions between E and W. See 1 / S-8."
      : "Looking south along the pair axes. The plies coincide in projection. Crosshatch locates joints. Plate sizes, fasteners and brace connections by truss designer.",
    0.116,
  );
  disk(22.06, band + 0.1, 0.065, white, blue, 0.35);
  disk(22.06, band + 0.1, 0.019, blue, blue, 0.18);
  txt(
    22.26,
    band + 0.1,
    hip ? "H    LOCAL RESTRAINT" : "R    CONTINUOUS RESTRAINT",
    0.104,
    blue,
    "Book",
    "left",
  );
  box(21.96, band - 0.19, 0.21, 0.107, ink, white, 0.2);
  hrect(21.96, band - 0.19, 0.21, 0.107, 0.051, -32, mid);
  txt(22.26, band - 0.14, "HATCHED    2 x 6 DIAGONAL", 0.104, ink, "Book", "left");
}

// Transverse section at an intermediate east bearing. The shoulder at E
// keys the seat into the band. P and W have captive sliding shoes instead.
// The recessed bearing assembly is conceptual, not a fastener schedule.
model("PAIR-END", "S-CONN", () => {
  layer("S-CONC", () => {
    rc(-0.81, -0.557, 1.62, 0.557, 0.4, 0.529);
    for (const z of [-2.1875 / 12]) {
      for (const h of [z - 0.026, z + 0.026]) line(-0.809, h, 0.809, h, ink, 0.25);
      line(-0.809, z, 0.809, z, mid, 0.2);
    }
    for (const x of [-2 / 3, 0, 2 / 3]) {
      box(x - 0.015625, -0.554, 0.03125, 0.421, mid, white, 0.2);
    }
    // Embedded hairpins behind the two anchors, in projection.
    for (const s of [-1, 1]) {
      const x = s * stud;
      bend(
        [x - s * 0.076, -0.545],
        [x - s * 0.076, -0.132],
        [x + s * 0.188, -0.132],
        0.083,
        mid,
        0.3,
      );
      line(x + s * 0.083, -0.553, x + s * 0.083, -0.131, mid, 0.25);
    }
    cut(-0.81, -0.557, 0.81, -0.557, 0.041);
    for (const x of [-0.81, 0.81]) cut(x, -0.557, x, 0, 0.044);
  });
  fixedSeat(0);
  for (const i of [-1, 1]) postFoot((i * B.ceiling.postInset) / 12, 0.336, true);
});
model("PAIR-PLAN", "S-CONN", () => {
  const a = B.truss.bearingLength[0] / 24;
  layer("S-CONC", () => {
    rc(-0.933, -0.5, 1.866, 1, 0.4, 0.452);
    for (const x of [-0.933, 0.933]) cut(x, -0.5, x, 0.5, 0.053);
    for (const z of [-0.318, 0.318]) {
      for (const y of [z - 0.026, z + 0.026]) dashed(-0.933, y, 0.933, y, mid, 0.053, 0.13);
    }
    for (const x of [-2 / 3, -1 / 3, 1 / 3, 2 / 3]) dashed(x, -0.361, x, 0.361, mid, 0.066, 0.15);
  });
  layer("S-CONN", () => {
    box(-0.177, -a, 0.354, 2 * a, ink, white, 0.25);
    for (const s of [-1, 1]) {
      const u = s * 0.313;
      box(s < 0 ? -0.425 : 0.127, -0.167, 0.298, 0.334, ink, white, 0.3);
      box(s < 0 ? -0.158 : 0.128, -0.153, 0.03, 0.306, ink, grey, 0.25);
      for (const y of [-0.113, 0.095])
        box(s < 0 ? -0.242 : 0.155, y, 0.087, 0.018, ink, white, 0.18);
      // Captive slot runs in the direction of the chord axis.
      stirrup(u - 0.024, -0.099, 0.048, 0.198, 0.024, ink, 0.25);
      bolt(u, 0, 0.022);
      for (const k of [-1, 1]) {
        line(u - 0.022, k * 0.072, u + 0.021, k * 0.072, mid, 0.13);
        line(s * 0.192, k * 0.122, s * 0.231, k * 0.077, mid, 0.13);
      }
      box(s < 0 ? -0.191 : 0.158, -0.029, 0.033, 0.058, ink, white, 0.25);
    }
  });
  layer("S-FRAM", () => {
    for (const [i, x] of [-ply, 0].entries()) {
      box(x, -0.5, ply, 1.267, ink, white, 0.4);
      hrect(x, -a, ply, 2 * a, 0.055, i === 0 ? 45 : -45, mid);
      for (let y of [-a, a]) line(x, y, x + ply, y, ink, 0.25);
      for (let u of [0.029, 0.087]) line(x + u, 0.558, x + u, 0.757, [123, 123, 123], 0.13);
    }
    cut(-ply, 0.766, ply, 0.766, 0.041);
    axis(-0.936, 0, 0.978, 0, 0.198);
    axis(0, 0.832, 0, -0.531, 0.163);
  });
});

function bearings(s: Sheet) {
  const a = view(s, "PAIR-END", [5.96, 4.38], [-0.9, -0.623, 0.9, 0.36], 4);
  a.dx([-ply, ply], chord, 0.529);
  a.dy([0, chord], -0.472, -0.572);
  a.lead("TWO 1 1/2 IN. PLIES\nALIGN PANEL POINTS", [4.453, 6.357], [-ply * 0.53, chord * 0.76]);
  a.lead("TIE BOTH PLIES\nCLEAR JOINT PLATE", [7.782, 6.633], [0.169, 0.144]);
  a.lead("FLUSH SHIM PACK", [3.144, 3.913], [-0.102, -0.039]);
  a.lead("KEY AT E ONLY", [3.299, 3.118], [-0.032, -0.228]);
  a.lead("HEADED ANCHOR\nVERIFY DEVELOPMENT", [8.462, 3.45], [0.18, -0.457]);
  a.lead("EAVE FRAME POST", [8.347, 5.409], [0.417, 0.199]);
  a.mark(-0.584, -0.321, "TB1");
  for (const x of [-0.064, 0.064]) arrow(a.X(x), a.Y(0.31), a.X(x), a.Y(0.452), 0.11, ink, 0.3);
  para(
    1.133,
    2.356,
    9.62,
    "E seat, interior pairs. Center a 5 1/2 in. shoe. Hold 1/2 in. clear of each 2 1/2 in. post plate. Set shims flush. Check combined actions, cover and anchor groups. See 4 / S-9 at ends and 1 / S-6 for W.",
    0.108,
  );
  detailName("S-7", 3, "KEYED BEARING AT E", 1.53, 1.22, 9.21, 4);
  const p = view(s, "PAIR-PLAN", [16.26, 4.34], [-1.055, -0.565, 1.056, 0.842], 4);
  p.dx([-ply, ply], -0.5, -0.704);
  p.dy([-0.5, 0.5], -0.944, -1.293);
  p.dy([-t.bearingLength[0] / 24, t.bearingLength[0] / 24], -0.179, -1.102);
  p.lead("SHIM PACK\n11 IN. NET", [15.756, 6.543], [-0.072, 0.237]);
  p.lead("SEAM ON\nSTATION x", [17.339, 6.67], [0, 0.614]);
  p.lead("SLOT ALONG SPAN", [19.35, 5.329], [0.309, 0.079]);
  p.lead("EDGE OF BEAM", [19.73, 3.12], [0.54, -0.5]);
  p.mark(-0.591, -0.288, "PB1");
  grid(p.X(1.125), p.Y(0), "P", ink);
  for (const s of [-1, 1])
    arrow(p.X(-0.629), p.Y(0), p.X(-0.629), p.Y(0.162 * s), 0.121, ink, 0.25);
  para(
    11.552,
    2.016,
    9.65,
    "Hatch shows net bearing. Allow 1/2 in. travel margin per end. Use lockable ties rated for sustained tension at P and E. Free the span axis at P and W. See S-8.",
    0.105,
  );
  detailName("S-7", 4, "SLIDING BEARING AT P", 12.02, 1.22, 8.97, 4);
}
function schedules() {
  const x = 27.23,
    w = 4.9;
  let y = table(
    x,
    22.975,
    [2.81, 2.09],
    "MEMBERS IN EACH PLY",
    ["MEMBER", "ACTUAL, IN."],
    [
      ["TOP CHORD", "1 1/2 x 5 1/2"],
      ["BOTTOM CHORD", "1 1/2 x 3 1/2"],
      ["D12, D15, D18 + D21*", "1 1/2 x 5 1/2"],
      ["ALL OTHER WEBS", "1 1/2 x 3 1/2"],
    ],
    0.354,
  );
  noteBlock(
    x,
    y - 0.65,
    w,
    "PAIR ASSEMBLY",
    [
      "29 pairs, 58 plies. *D21 is a 2 x 6 at T01 and T29 only. Diagonal hatch indicates the deeper webs.",
      "Assume 60 / 40 load sharing in either order. Engineer ply fastening and force transfer. No composite bending credit.",
      "Additional dead load uses 40 pcf lumber plus 10 percent for fittings and bracing. Include the deeper webs on both plies.",
      "No. 1 Southern Pine, dry. Mean E = 1.60 million psi. Peak S0 chord deflection " +
        Math.max(...M.trusses.map((q) => q.down)).toFixed(3) +
        " in. before slip and creep.",
      "Resolve combined bending, net sections, fasteners and plate design. Apply concentrated loads to both plies. See truss calculations.",
    ],
    0.925,
    1,
    0.111,
  );
  y = noteBlock(
    x,
    14.57,
    w,
    "BRACING AND END PAIRS",
    [
      "Use the marked positions on each ply. One mark divides a web in halves. Two marks divide it in thirds. Brace chords at 24 in. maximum.",
      "Run R1 to R22 from T02 to T28. Brace to the deck. Offset R3 and H3 toward the porch on stand-offs clear of the eave frames.",
      "H1 to H22 at T01 and T29. Brace to the first common pair. Design blocking, diagonal bracing and anchorage.",
      "Profile 2 shows the center of the clip. The hip slopes across the pair. Detail top chord offsets and tapered blocking at the plant. No field cuts.",
      "K = 1. Adjusted Emin at least 580 ksi. Full length in plane, marked intervals out of plane. Peak Le/d = " +
        M.bracing.wood.slenderness.toFixed(1) +
        " against 50.",
      "Peak at " +
        peak.truss +
        " / " +
        M.bracing.endLines.find((r) => r.member === peak.member)!.mark +
        ", " +
        peak.velocity +
        " mph, E " +
        (peak.move_in > 0 ? "low" : "high") +
        ". Compression " +
        (peak.demand_lb / 1000).toFixed(3) +
        " kip / Euler " +
        ((peak.weak_lb * peak.panels ** 2) / 1000).toFixed(3) +
        " kip = " +
        peak.ratio.toFixed(3) +
        ". Check axial stability separately with Cp.",
    ],
    1.12,
    6,
    0.112,
  );
  const left = 21.99;
  y = table(
    left,
    6.835,
    [1.14, 1.1, 1.3, 1.27, 1.26, 1.38, 1.37, 1.38],
    "BEARING DEMANDS   /   KIP PER PAIR UNLESS NOTED",
    ["LINE", "NET IN.", "DOWN", "UP", "UP 160", "DOWN *", "UP *", "PSI / PLY"],
    M.seats.map((r, j) => [
      r.axis,
      String(M.transfer.seatBearing[j].length),
      kip(r.max),
      kip(r.up),
      kip(r.v160),
      kip(r.moveDown),
      kip(r.moveLift),
      String(Math.ceil(r.moveStress)),
    ]),
    0.304,
  );
  para(
    left,
    y - 0.14,
    10.18,
    "Factored peaks at level seats, 150 mph. Up 160 changes speed only. Starred loads and service pressure include both offsets. Use 60% on one ply over net length with an adjusted 400 psi minimum across grain.",
    0.113,
  );
  y = table(
    left,
    4.485,
    [1.38, 1.12, 1.16, 1.21, 1.24, 1.28, 1.34, 1.37],
    "1/8 IN. OFFSET OF LINE E   /   150 MPH   /   KIP AND KIP-FT",
    ["E SEATS", "E3 M", "TB1 V", "POST D", "POST U", "F1E M", "q, PSF", "CONTACT"],
    M.shifts.map((r, j) => [
      ["LEVEL", "RAISED", "LOWERED"][j],
      fmt(r.entryM),
      fmt(r.bandV),
      fmt(r.postDown),
      fmt(r.postUp),
      fmt(r.M),
      String(Math.round(r.pressure)),
      (100 * r.contact).toFixed(1) + "%",
    ]),
    0.303,
  );
  para(
    left,
    y - 0.135,
    10.18,
    "Shift all E seats together. Raising E can lift P. Lowering E can lift E. Keep ties engaged. Net uplift puts the E3 top steel in tension.",
    0.111,
  );
  para(
    left,
    y - 0.754,
    10.18,
    "Shift E as one line. M and V are factored at E. D and U are PB1 post extremes. Soil columns give peak service psf and least contact at 80 pci. For mixed offsets see S-8 and S-10.",
    0.111,
  );
  para(
    left,
    y - 1.354,
    10.18,
    "TB1 shear exceeds the concrete contribution of " +
      fmt(M.beams.TB1.phiVc) +
      " kip. At E = 2.00 million psi, offset forces rise 25 percent. Limit like-for-like travel to " +
      M.collectors.scaleTravel.toFixed(3) +
      " in. and reanalyze.",
    0.112,
    red,
  );
}
export function pairs(s: Sheet) {
  line(1.01, 15.18, 32.23, 15.18, mid, 0.2);
  line(1.01, 7.23, 32.23, 7.23, mid, 0.2);
  line(27.04, 7.23, 27.04, 23.16, light, 0.2);
  for (const x of [11.24, 21.65]) line(x, 0.83, x, 7.23, mid, 0.2);
  profile(s, 0);
  profile(s, 1);
  bearings(s);
  schedules();
}
