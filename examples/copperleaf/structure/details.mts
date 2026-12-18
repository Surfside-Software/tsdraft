// S-6. All section models are in feet, with the same datum stack used on S-5.
import {
  B,
  M,
  pairEnd,
  taglink,
  H,
  model,
  view,
  layer,
  d,
  line,
  box,
  ink,
  mid,
  blue,
  red,
  steel,
  tone,
  grey,
  fill,
  txt,
  white,
  sage,
  disk,
  seg,
  dashed,
  loop,
  light,
  detailName,
  table,
  mark,
  kip,
  fmt,
  noteBlock,
  para,
  hrect,
  arrow,
  surface,
  strut,
  datum,
  grid,
  refTag,
  type Point,
  type Sheet,
} from "./drawing.mts";
const uw = 1 / 3,
  isol: Point = [0, 0];
const rebar = (x: number, z: number, size = 5) => disk(x, z, size / 192, ink, ink, 0.18);
const tab = (
  a: number,
  b: number,
  r: number,
  w: number,
  s: string,
  ratio: 6 | 8 | 12 | 16 | 24,
) => {
  detailName("S-6", r, s, a + 0.48, b, w - 0.48, ratio);
};
import { westWebs, westTie, tcDepth, deckDepth } from "./drawing.mts";
import { ceilingEdge } from "./ceiling.mts";
const slope = B.roof.pitch,
  heel = M.roof.heel / 12;
import {
  material,
  pattern,
  rect,
  rc,
  cut,
  axis,
  bend,
  steelDot,
  wood,
  batts,
  bolt,
  stirrup,
  angleSteel,
} from "./materials.mts";
import {
  houseCut,
  earthBase,
  gradeFace,
  slabEdge,
  matSection,
  dims,
  levels,
  bottom,
  wallBase,
} from "./base-cuts.mts";
import { blockCut, lining, rainScreen, head } from "./envelope.mts";
import { band, heelZone, eaveEdge, seatInSection, beamSteel } from "./roofwork.mts";
import { rim, woodTop } from "./ceiling.mts";
import { eastBars, eastAnchors } from "./wall-steel.mts";
model("HEEL", "S-CONN", () => {
  const roof = (u: number) => heel + u * slope;
  const right = 2.03;
  layer("S-CONC", () => {
    band(-uw, -5 / 3, 2 * uw, 5 / 3, 0.64);
    lining(uw, -5 / 3, 9 - H, 1, false);
    rainScreen(-uw, -5 / 3 + 0.333, 8.82 - H, 1, 0.77);
    head(0, -5 / 3);
    box(-0.228, -1.894, 0.343, 0.144, ink, white, 0.25);
    for (const u of [-0.208, -0.074, 0.039]) box(u, -1.869, 0.063, 0.1, mid, white, 0.18);
    box(-0.151, -2, 0.096, 0.116, ink, white, 0.2);
    box(-0.129, -2.041, 0.059, 0.155, mid, white, 0.2);
    cut(-0.155, -2, 0.103, -2, 0.021);
  });
  layer("S-FRAM", () => {
    westWebs(0, 0);
    box(-uw, 0, right + uw, 3.5 / 12, ink, white, 0.4);
    for (const z of [0.045, 0.227]) line(0.714, z, right, z, [142, 142, 142], 0.13);
    for (const [b, h, w] of [
      [0, 0.012, 0.35],
      [0.012, deckDepth - 0.012, 0.25],
      [deckDepth, tcDepth, 0.4],
    ]) {
      loop(
        [
          [-2, roof(-2) - b],
          [right, roof(right) - b],
          [right, roof(right) - b - h],
          [-2, roof(-2) - b - h],
        ],
        ink,
        white,
        w,
      );
    }
    for (let a = -1.972; a < right - 0.005; a += 0.481) {
      const z = Math.min(right, a + 0.53);
      seg(
        [
          [a, roof(a)],
          [a - 0.012, roof(a) + 0.028],
          [z, roof(z) + 0.014],
        ],
        ink,
        0.25,
      );
    }
    for (let a = -1.719; a < 1.711; a += 0.945) {
      const z = roof(a) - 0.027;
      line(a - 0.024, z, a + 0.053, z - 0.177, mid, 0.18);
      line(a - 0.044, z - 0.009, a + 0.003, z + 0.011, ink, 0.2);
    }
    // Keep a few fine longitudinal lines on the uncut face of the chord.
    for (const d of [0.089, 0.197, 0.453])
      line(-1.815, roof(-1.815) - d, right, roof(right) - d, [167, 167, 167], 0.13);
    eaveEdge(-2, roof(-2), 1, 1.5);
    heelZone(0, 0);
    ceilingEdge(1 / 3, 0, right, false, false, true);
    for (const [u, v] of [
      [0.586, 0.75],
      [0.913, right],
    ])
      batts(u, rim + 0.01, v - u, woodTop - rim - 0.015);
    cut(right - 0.005, roof(right) - tcDepth - deckDepth, right - 0.005, roof(right), 0.055);
    cut(right - 0.005, 9 - H, right - 0.005, 3.5 / 12, 0.067);
  });
  layer("S-CONN", () => westTie(0, 0));
});
function heelView(s: Sheet) {
  const v = view(s, "HEEL", [5.94, 18.55], [-2.49, -2.03, 2.03, 2.04], 6);
  const { X, Y, lead } = v;
  v.dx([-2, -0.5], [0.18, 0.88], 1.33);
  v.dx([-uw, uw], -5 / 3, -2.108);
  v.dy([-5 / 3, 0], -uw, -0.793);
  v.dy([0, heel], 0, 2.386);
  lead("DECK AND ROOFING", [4.99, 22.55], [0.53, 1.279]);
  lead("HEEL PLATE ZONE", [8.049, 19.619], [0.193, 0.748]);
  lead("SHIM BOTH PLIES\nALLOW AXIAL SLIP", [8.07, 16.981], [0.227, -0.032]);
  lead("VENT STRIP", [2.53, 15.68], [-1.16, -0.991]);
  lead("CAST-IN ANCHOR\nVERIFY EMBEDMENT", [8.05, 16.45], [0.079, -0.626]);
  lead("2 - #5 TOP AND BOTTOM\n#3 TIES AT 8 IN.", [8.06, 15.23], [0.149, -1.48]);
  v.mark(-0.085, -1.089, "TB1", 0.121);
  lead("GUTTER\nHANGER", [1.793, 20.213], [-2.211, -0.071], "left");
  datum(1.15, Y(-5 / 3), 3.77, "R.O. HEAD", "EL 26.50");
  para(
    1.14,
    13.94,
    9.43,
    "Gross heel 12 5/8 in. at W. With E movement, factored uplift per pair is " +
      kip(M.seats[2].moveLift) +
      " kip at W and " +
      kip(M.seats[1].moveLift) +
      " kip at E. Use a sliding tie at W per 4 / S-7. See S-8 for ply loads and 4 / S-9 for corner hairpins.",
    0.113,
  );
  tab(1.04, 12.82, 1, 9.87, "WEST HEEL OF PAIR AT TB1", 6);
}
model("HEAD", "S-CONN", () => {
  // E3 south jamb. x=0 at the opening, z=0 is the underside of TB1.
  const a = -3.006,
    b = 1.84,
    t = 5 / 3,
    jamb = -2.75;
  layer("S-MASN", () => {
    box(jamb, -2.045, 2.75, 2.045, ink, white, 0.4);
    for (let i = 1; i <= 3; i++) {
      const z = (-i * 2) / 3;
      for (const y of [z, z + 0.027]) line(jamb, y, 0, y, mid, 0.18);
      for (let x = -(2 / 3) * ((i % 2) + 1); x > -2.682; x -= 4 / 3) {
        line(x, z + 0.027, x, z + 2 / 3, mid, 0.18);
        line(x - 0.027, z + 0.027, x - 0.027, z + 2 / 3, mid, 0.15);
      }
    }
    for (const x of [jamb, -2 / 3]) {
      pattern(rect(x + 0.091, -2.04, 2 / 3 - 0.182, 2.04), "grout", 0.94, 20);
      for (const c of [x + 0.091, x + 2 / 3 - 0.091]) dashed(c, -2.03, c, 0, mid, 0.077, 0.18);
    }
    // Window frame, bearing isolation, shimmed buck and metal head flashing.
    box(0.019, -2.038, 0.069, 2.038, ink, white, 0.25);
    hrect(0.019, -2.038, 0.069, 2.038, 0.074, 45, [117, 117, 117]);
    box(0.09, -2.04, 0.102, 1.837, mid, white, 0.25);
    box(0.104, -0.195, b - 0.104, 0.116, ink, white, 0.25);
    box(0.161, -0.242, b - 0.161, 0.046, mid, white, 0.18);
    box(1.312, -2.039, 0.187, 1.807, mid, white, 0.25);
    box(1.512, -2.041, 0.113, 1.816, mid, white, 0.2);
    box(1.627, -2.041, 0.167, 1.837, ink, white, 0.2);
    for (const u of [0.222, 1.28, 1.734]) line(u, -2.04, u, -0.242, mid, 0.18);
    for (const z of [-0.447, -1.571]) {
      line(-0.271, z, 0.109, z, mid, 0.2);
      for (let k = 0; k < 7; k++)
        line(-0.253 + k * 0.028, z - 0.018, -0.235 + k * 0.028, z + 0.019, mid, 0.15);
      line(0.109, z - 0.031, 0.109, z + 0.031, ink, 0.35);
      box(0.086, z - 0.061, 0.031, 0.122, mid, white, 0.18);
    }
    for (const z of [-0.001, -0.037]) line(0.006, z, b, z, mid, 0.18);
    seg(
      [
        [0.014, -0.388],
        [0.014, -0.054],
        [0.19, -0.054],
        [0.208, -0.031],
        [b, -0.031],
      ],
      ink,
      0.25,
    );
    for (let i = 0; i < 3; i++)
      line(0.713 + i * 0.101, -1.126, 0.905 + i * 0.101, -0.869, [143, 143, 143], 0.15);
  });
  layer("S-CONC", () => rc(a, 0, b - a, t, 0.4, 0.87));
  layer("S-RBAR", () => {
    for (const z of [2.1875 / 12, t - 2.1875 / 12]) {
      for (const c of [-0.026, 0.026]) line(a, z + c, b, z + c, steel, 0.25);
      line(a, z, b, z, steel, 0.35);
    }
    for (let x = -2.75; x < b; x += 2 / 3) {
      box(x - 0.015625, 0.125, 0.03125, t - 0.25, mid, white, 0.18);
      line(x - 0.014, 0.142, x + 0.076, 0.142, mid, 0.2);
      line(x - 0.014, t - 0.142, x + 0.076, t - 0.142, mid, 0.2);
    }
    eastBars(24.75, t, -2.038, [jamb, 0], "HEAD");
    eastAnchors(24.75, t, a, b, 1);
    cut(a, 0, a, t, 0.074);
    cut(b, 0, b, t, 0.074);
    cut(jamb, -2.044, b, -2.044, 0.066);
    cut(b, -0.4, b, 0.002, 0.043);
  });
});
function headView(s: Sheet) {
  const v = view(s, "HEAD", [17.25, 18.33], [-3.045, -2.12, 1.9, 2.14], 8);
  const { X, Y, lead } = v;
  v.dx([-2.75, 0], -2.044, -2.42);
  v.dx([-uw, 0], -2.046, -2.706);
  v.dy([0, 5 / 3], -3.006, -3.3);
  v.dx([-0.75, 1.25], 1.96, 2.52);
  lead("TWO #5 CONTINUOUS\nTOP AND BOTTOM", [14.44, 22.58], [-1.566, 1.488]);
  lead("CLOSED #3 TIES", [17.948, 21.557], [0.583, 1.405], "left");
  lead("HOOK #6\nAT JAMB", [17.956, 19.019], [-0.921, 0.7083]);
  lead("FULLY GROUT\nJAMB CORES", [14.423, 17.065], [-2.312, -1.257]);
  lead("IMPACT UNIT\nAND BUCK", [17.862, 16.044], [0.094, -0.931]);
  lead("HEAD DRIP", [17.985, 17.667], [0.467, -0.038], "right");
  v.mark(-1.394, -1.478, "33 IN. PIER", 0.114);
  v.mark(-1.39, 0.405, "TB1   /   8 x 20", 0.121);
  arrow(X(1.246), Y(2.317), X(1.246), Y(1.959), 0.138, red, 0.35);
  arrow(X(-0.75), Y(2.317), X(-0.75), Y(1.959), 0.138, red, 0.35);
  para(
    11.64,
    13.94,
    9.45,
    "South jamb at E3. See S-3 for bearing. Reserve upper 10 in. of band center for anchors. Check hook development or use headed bars. Allow for frame movement. Design buck anchors for both pressure signs.",
    0.113,
  );
  tab(11.54, 12.82, 2, 9.75, "MASONRY JAMB AND ENTRY LINTEL", 8);
}
model("STEM", "S-FNDN", () => {
  const l = -2.439,
    r = 2.894;
  const { hi, lo } = levels("F2");
  // S-2 cut at the intermediate grouted cell, between formed ends.
  material(
    [
      [l, bottom],
      [r, bottom],
      [r, -2 / 3],
      [0.5, -2 / 3],
      [-0.5, -2],
      [l, -2 - ((Math.abs(l) - 0.5) * 0.2) / 2.25],
    ],
    "fill",
    0,
    0.733,
  );
  earthBase(l, r, bottom, 0.361, 0.788);
  gradeFace(l, -0.5, -2 - ((Math.abs(l) - 0.5) * 0.2) / 2.25, -2, 0.074);
  slabEdge(0.5, r, 0, 0, "left", 0.678);
  cut(r - 0.003, -2 / 3, r - 0.003, 0, 0.064);
  houseCut("F2", 0, false, 0.748);
  wallBase(0, 1, 0.669);
  layer("S-RBAR", () => {
    bend([0, 0.598], [0, bottom + 0.748], [-1.12, bottom + 0.748], 0.185, ink, 0.5);
    for (const k of [-1, 1])
      bend(
        [k * 0.026, 0.598],
        [k * 0.026, bottom + 0.748 - k * 0.026],
        [-1.12, bottom + 0.748 - k * 0.026],
        0.185 + k * 0.026,
        ink,
        0.18,
      );
    for (const z of [hi - 5 / 96, lo + 5 / 96])
      for (const y of [z - 0.026, z + 0.026]) line(-1.25, y, 1.25, y, mid, 0.18);
    // Joint and membrane against the outside face.
    line(-0.516, 0.046, -0.516, -2.949, mid, 0.25);
    seg(
      [
        [-0.544, -2.073],
        [-0.544, -2.894],
        [-0.601, -2.976],
        [-0.795, -2.976],
      ],
      mid,
      0.2,
    );
    for (let x = -0.443; x < 0.433; x += 0.073) line(x, -3.011, x + 0.034, -2.988, mid, 0.18);
  });
  cut(-0.535, 0.665, 0.546, 0.665, 0.071);
});
function stemView(s: Sheet) {
  const v = view(s, "STEM", [26.98, 21.53], [-2.486, -4.917, 2.928, 0.795], 8);
  const { X, Y, lead } = v;
  v.dx([-1.5, 1.5], -4.5, -4.889);
  v.dx([-0.5, 0.5], 0.666, 0.985);
  v.dy([-4.5, -3, 0], [-1.5, -1.5, -0.5], -2.826);
  lead("#5 STARTER", [25.21, 22.62], [0.001, 0.417]);
  lead("VAPOR RETARDER\nLAP & SEAL", [30.41, 21.87], [1.72, -0.35]);
  lead("SEALED EDGE JOINT", [29.23, 22.55], [0.5, -0.074]);
  lead("2 - #10 TOP\n2 - #10 BOTTOM", [25.223, 21.148], [-0.249, -0.251]);
  lead("4 - #5 EACH FACE", [25.18, 20.543], [-0.276, -0.993]);
  lead("CLOSED #3 TIES\nAT 8 IN.", [28.95, 19.46], [0.318, -1.553]);
  lead("ENGINEERED FILL", [29.26, 18.57], [1.09, -2.392]);
  lead("TRANSFER SHEAR\nACROSS JOINT", [25.06, 17.616], [-0.197, -3]);
  lead("3 IN. CLEAR\nTO EARTH", [29.497, 15.491], [1.204, -4.229]);
  lead("#5 AT 8 IN. E.W.\nEACH FACE", [29.49, 16.891], [1.044, -3.239]);
  lead("90° HOOK\nIN BASE", [24.895, 16.519], [-0.841, -3.752]);
  v.mark(0.791, -3.691, "F2", 0.131);
  v.mark(-1.323, -1.792, "16.50 FG", 0.109);
  para(
    22.09,
    13.94,
    9.54,
    "South end wall. Provide 2 in. cover at formed faces of stem and 3 in. against earth. Keep bars continuous through corners. See 4 / S-8 for bar fit, 5 / S-10 for mat layout and 3 / S-10 for collector clearance.",
    0.112,
  );
  tab(21.99, 12.82, 3, 9.93, "SOUTH WALL STEM AND F2 FOOTING", 8);
}
import { ps, postBase, corePlan, pedestalBars } from "./postwork.mts";
model("PORCH", "S-CONN", () => {
  const l = -2.766,
    r = 2.54,
    { cap } = ps;
  const top = (x: number) => cap + x * 0.02;
  layer("S-FNDN", () => {
    material(
      [
        [l, bottom],
        [r, bottom],
        [r, top(r) - 2 / 3],
        [0.5, top(0.5) - 2 / 3],
        [-0.5, -1.24],
        [l, -1.338],
      ],
      "fill",
      0,
      1.413,
    );
    earthBase(l, r, bottom, 0.37, 1.315);
    gradeFace(l, -0.8, -1.338, -1.24, 0.127);
    gradeFace(-0.8, -0.5, -1.24, -1.24, 0.125);
    slabEdge(0.5, r, top(0.5), top(r), "left", 1.435);
    postBase(1.382);
    cut(r - 0.003, top(r) - 2 / 3, r - 0.003, top(r), 0.087);
  });
  layer("S-CONC", () => {
    rc(-0.5, cap, 1, H - 1 - cap, 0.4, 1.245);
    band(-0.5, H - 1, 1, 1, 1.33);
    pedestalBars(H - 0.381, false);
    for (const s of [-1, 1]) {
      steelDot(s * ps.bar, H - 0.381, 5);
      // Drainage and separated veneer wrap beyond the structural core.
      const x = s < 0 ? -0.69 : 0.567;
      box(x, cap, 0.123, 3.12 - cap, ink, white, 0.25);
      for (let j = 0; j < 11; j++) {
        const z = 3.12 - 0.31 * (j + 1);
        line(x, z, x + 0.123, z, mid, 0.18);
        line(x + 0.018, z + 0.021, x + 0.093, z + 0.113, light, 0.13);
      }
      for (const [a, h, b] of [
        [3.12, 0.36, 0.83],
        [3.48, 0.2, 0.73],
        [8.19, 0.24, 0.59],
        [8.43, 0.22, 0.68],
      ]) {
        const u = s < 0 ? -b : 0.5;
        box(u, a, b - 0.5, h, ink, white, 0.25);
      }
      for (const d of [0, 0.036]) line(s * (0.69 - d), 3.68, s * (0.57 - d), 8.19, mid, 0.25);
      for (let j = 0; j < 4; j++) {
        const z = 3.921 + j * 1.303;
        line(s * 0.502, z, s * (0.643 - 0.033 * j), z, mid, 0.15);
      }
    }
    seg(
      [
        [-0.5, cap],
        [-0.794, cap - 0.014],
        [-0.794, cap - 0.315],
        [-0.5, cap - 0.315],
      ],
      ink,
      0.25,
    );
    seg(
      [
        [-0.5, cap + 0.072],
        [-0.5, cap - 0.001],
        [-0.746, cap - 0.021],
        [-0.756, cap - 0.057],
      ],
      ink,
      0.25,
    );
    dashed(-0.5, cap, 0.5, cap, mid, 0.064, 0.18);
  });
  // The T05 line is 4.56 in. south of this post. Show its heel in projection.
  layer("S-BYND", () => {
    const a = (u: number) => 21 - (23.2 - u) * slope;
    box(-0.5, H, r + 0.5, 3.5 / 12, mid, white, 0.25);
    loop(
      [
        [-2.3, a(-2.3)],
        [r, a(r)],
        [r, a(r) - deckDepth - tcDepth],
        [-2.3, a(-2.3) - deckDepth - tcDepth],
      ],
      mid,
      white,
      0.3,
    );
    line(-2.3, a(-2.3) - deckDepth, r, a(r) - deckDepth, mid, 0.18);
    line(-0.049, H + 0.29, -0.049, a(-0.049) - 0.546, mid, 0.2);
    line(0.104, H + 0.29, 0.104, a(0.104) - 0.546, mid, 0.2);
    eaveEdge(-2.3, a(-2.3), 1, 2.3, true);
    seatInSection(0, H);
    cut(r - 0.005, H, r - 0.005, H + 3.5 / 12, 0.071);
    cut(r - 0.005, a(r) - deckDepth - tcDepth, r - 0.005, a(r), 0.075);
  });
});
model("CORE", "S-CONC", corePlan);
function porchView(s: Sheet) {
  const v = view(s, "PORCH", [4.48, 4.37], [-2.79, -4.94, 2.61, 12.2], 24),
    { X, Y, lead } = v;
  v.dx([-1.75, 1.75], -4.5, -5.35);
  v.dy([-4.5, -10 / 3, -0.344, H - 1, H], [-1.75, -1.75, -0.69, -2.31, -2.31], -3.13);
  lead("PB1   /   12 x 12\n2 - #5 TOP AND BOTTOM", [6.33, 10.94], [0.28, H - 0.49]);
  lead("#3 TIES AT 4 IN.", [6.33, 10.25], [0.357, H - 0.73]);
  lead("T05 BEYOND", [2.79, 10.345], [0.261, H + 0.197], "left");
  lead("WRAP CLEAR OF CORE", [6.26, 9.48], [0.602, 7.252]);
  lead("CAP AND VENEER", [6.26, 4.99], [0.788, 3.392]);
  lead("ISOLATE SLAB", [6.26, 4.43], [0.559, -0.376]);
  lead("HOOK ALONG F2P\nSEE 3 / S-8", [6.25, 3.533], [0.276, -3.8333]);

  grid(X(0), Y(13.578), "P", red);
  dashed(X(0), Y(13.09), X(0), Y(10.944), mid, 0.13, 0.18);
  const f = view(s, "CORE", [8.55, 7.34], [-0.75, -0.75, 0.75, 0.75], 6);
  f.dx([-0.5, 0.5], -0.71, -0.922);
  f.dy([-0.5, 0.5], 0.71, 0.931);
  f.mark(0, 0, "4 - #5", 0.12);
  mark(8.55, 9.077, "COLUMN PLAN    /    2 IN. = 1 FT", 0.108);
  para(
    6.26,
    2.86,
    4.44,
    "Maximum factored bearing at F3, " +
      kip(M.trial.local.post.down) +
      " kip on 12 x 12 in. or " +
      Math.ceil(M.trial.local.post.bearing) +
      " psi vs " +
      M.trial.local.post.stress.toLocaleString("en-US") +
      " psi. Use 0.65 x 0.85 f'c without confinement. Check sway. For uplift and two-way shear see 3 / S-8.",
    0.112,
  );

  tab(1.04, 1.197, 4, 9.87, "PORCH COLUMN C2 AND PAD F3", 24);
}
model("PIER", "S-MASN", () => {
  const b = 2 / 3;
  // View toward the west. South on the left, north on the right.
  box(0, 0, 6, 8, ink, white, 0.4);
  pattern(rect(b, 0, 6 - 2 * b, 8), "grout", 2.14, 16, [179, 179, 179]);
  for (let j = 0; j < 12; j++) {
    const z = (j * 2) / 3;
    for (const y of [z, z + 0.027]) line(b, y, 6 - b, y, [129, 129, 129], 0.15);
    for (let x = j % 2 ? 4 / 3 : 2; x < 5.29; x += 4 / 3)
      for (const u of [x, x + 0.027]) line(u, z + 0.027, u, z + 2 / 3, [144, 144, 144], 0.15);
  }
  for (const x of [0, 6 - b]) {
    rc(x, 0, b, 8, 0.4, 0.899);
    for (let j = 0; j < 16; j++) {
      const z = 0.25 + j * 0.5;
      box(x + 0.125, z - 0.015625, b - 0.25, 0.03125, mid, white, 0.18);
    }
  }
  rc(-0.4, 8, 6.8, H - 8, 0.4, 0.92);
  rc(-0.4, -0.91, 6.8, 0.91, 0.4, 0.92);
  for (const x of [-0.4, 6.4]) {
    cut(x, 8, x, H, 0.081);
    cut(x, -0.91, x, 0, 0.074);
  }
  for (let x = 0; x < 6.1; x += 2 / 3) {
    box(x - 0.015625, 8.125, 0.03125, H - 8 - 0.25, mid, white, 0.18);
    box(x - 0.015625, -0.903, 0.03125, 0.734, mid, white, 0.18);
  }
  for (const x of [uw, 6 - uw]) {
    axis(x, -0.876, x, H + 0.647, 0.553);
  }
  eastBars(10, H, -0.893, [0, 6], "PIER");
  for (const z of [8 + 2.1875 / 12, H - 2.1875 / 12, -3.01 / 12])
    line(-0.398, z, 6.398, z, steel, 0.5);
  eastAnchors(10, H, -0.4, 6.4, -1);
  cut(-0.4, -0.908, 6.4, -0.908, 0.104);
});
function boundaryView(s: Sheet) {
  const v = view(s, "PIER", [12.37, 3.34], [-0.51, -1.04, 6.48, 10.41], 16),
    { X, Y, lead } = v;
  v.dx([0, 6], -1, -1.681);
  v.dx([uw, 6 - uw], H + 0.444, H + 0.975);
  v.dy([0, 8, H], -0.406, -0.878);
  v.mark(3, 8.798, "CONTINUOUS TB1", 0.131);
  v.mark(1.87, 4.56, "SW-E1", 0.174);
  v.mark(1.87, 4.106, "FULL GROUT", 0.114);
  v.mark(4.504, -0.445, "GRADE BEAM", 0.109);
  arrow(X(4.97), Y(8.406), X(1), Y(8.406), 0.152, red, 0.35);
  arrow(X(uw), Y(3.629), X(uw), Y(1.28), 0.161, red, 0.4);
  arrow(X(6 - uw), Y(1.28), X(6 - uw), Y(3.629), 0.161, blue, 0.4);
  v.mark(1.296, 2.38, "C", 0.146, red);
  v.mark(4.713, 2.38, "T", 0.146, blue);
  const x = 17.63;
  lead("8 x 8 FORMED END\n4 - #6", [x + 0.19, 10.34], [5.693, 7.379]);
  const p = M.trial.boundary;
  const y = table(
    x,
    9.18,
    [2.292, 1.48],
    "EAST PIER ENVELOPE",
    ["EFFECT", "VALUE"],
    [
      ["SHEAR", fmt(p.shear_k) + " K"],
      ["COUPLE", fmt(p.couple_k) + " K"],
      ["BAND LIFT", fmt(p.uplift_k) + " K"],
      ["SUM", fmt(p.tension_k) + " K"],
      ["STEEL AREA", p.As_req.toFixed(3) + " SQ IN"],
    ],
    0.349,
  );
  para(
    x,
    y - 0.232,
    3.75,
    "One direction shown. Reverse for opposite wind. SW-E1 north and SW-E2 south tie for peak with independent E offsets. Omit wall weight relief.",
    0.114,
  );
  para(
    x,
    y - 1.469,
    3.75,
    "Four #6 bars provide 1.76 sq in. Toe bearing on F1E, " +
      kip(M.trial.local.toe.toe) +
      " kip vs " +
      kip(M.trial.local.toe.toeLimit) +
      " kip on net concrete. Use peak band, couple and full pier weight at one end.",
    0.114,
  );
  para(
    x,
    y - 2.88,
    3.77,
    "Verify anchorage, bond, interaction, confinement, shear and breakout. See S-9 for seat keys and eave posts.",
    0.114,
  );
  tab(11.54, 1.197, 5, 9.75, "EAST SHEAR PIER AND END RESTRAINT", 16);
}
const unitRise = (18.3 - 16) / 4;
model("STOOP", "S-FNDN", () => {
  // W3 cut looking north. Exterior is to the right. Grade and risers
  // match C-4. The truss forces never enter the separated landing slab.
  const a = (u: number) => -0.12 - 0.02 * u;
  const [upper, toe] = B.rearCross.map((y) => y - 36);
  const t = 5 / 12;
  const left = -1.474,
    right = 8.827;
  const seat = (q: number) => (q === upper ? a(upper) - t : -2.5 - 1 / 3);
  const waist = (x: number) => -0.2 - unitRise * (x - 3) - 0.5 * Math.hypot(1, unitRise);
  const end = 3 + (2.5 + 1 / 3 - 0.2 - 0.5 * Math.hypot(1, unitRise)) / unitRise;
  const q: Point[] = [
    [left, bottom],
    [right, bottom],
    [right, -2.87],
    [7.582, -2.841],
    [6.756, -2.911],
    [5.055, -2.377],
    [4, -2.2],
    [0, -2],
    [0, -2 / 3],
    [left, -2 / 3],
  ];
  material(q, "fill", 0, 1.164);
  earthBase(left, right, bottom, 0.322, 0.86);
  gradeFace(0, 3.266, -2, -2.163);
  gradeFace(3.933, 5.055, -2.196, -2.377);
  gradeFace(5.055, 6.756, -2.377, -2.911);
  houseCut("F1W", -0.5, false, 1.097);
  slabEdge(left, -1, 0, 0, "right");
  cut(left, -2 / 3, left, 0, 0.061);
  cut(left, bottom, left, -3, 0.085);
  // Threshold, capillary break and sliding bearing below the suspended slab.
  material(
    [
      [0, -0.568],
      [5 / 12, -0.568],
      [5 / 12, -0.984],
      [0, -1.19],
    ],
    "cast",
    0.4,
    0.766,
  );
  seg(
    [
      [-0.616, -0.738],
      [0.209, -0.738],
      [0.209, -0.826],
      [-0.472, -1.366],
    ],
    ink,
    0.4,
  );
  box(0.025, -0.57, 0.2, 0.034, ink, grey, 0.25);
  box(-0.532, 0, 0.352, 1.83, ink, white, 0.3);
  box(-0.481, 0.141, 0.245, 1.625, mid, white, 0.2);
  for (const y of [0.251, 0.309, 1.36, 1.432]) line(-0.479, y, -0.241, y, mid, 0.15);
  box(-0.66, 0.016, 0.621, 0.072, ink, white, 0.25);
  seg(
    [
      [-0.664, 0.134],
      [-0.664, 0.008],
      [-0.004, 0.008],
      [0.028, -0.014],
      [0.028, -0.068],
      [0.066, -0.071],
    ],
    ink,
    0.3,
  );
  seg(
    [
      [-0.538, 0.139],
      [-0.164, 0.139],
      [-0.048, 0.097],
      [-0.025, 0.062],
    ],
    ink,
    0.25,
  );
  cut(-0.532, 1.829, -0.18, 1.829, 0.041);
  box(0, -0.535, 0.024, 0.418, mid, white, 0.18);
  // Independent F4 strips. Stem starters shown in projection above mat.
  for (const x of [upper, toe]) {
    matSection("F4", x, 0.838);
    const top = seat(x);
    rc(x - uw, -3.5, 2 * uw, top + 3.5, 0.4, 0.824);
    for (const s of [-1, 1]) {
      const u = x + s * 0.135;
      bend([u, top - 0.069], [u, -3.884], [x + s * 0.714, -3.884], 0.159, ink, 0.35);
    }
    for (let y = -3.34; y < top - 0.056; y += 0.666667) {
      for (const s of [-1, 1]) steelDot(x + s * 0.091, y, 4);
    }
    line(x - uw, top, x + uw, top, ink, 0.35);
    dashed(x, -4.456, x, top + 0.059, mid, 0.173, 0.13);
  }
  // Five inch landing and a six inch normal waist. Leave a construction
  // joint at the toe and make the walk structurally independent.
  const points: Point[] = [
    [0.024, a(0.024)],
    [4, a(4)],
  ];
  for (let i = 0; i < 4; i++) {
    const z = a(4) - unitRise * (i + 1);
    points.push([4 + i, z]);
    if (i < 3) points.push([5 + i, z]);
  }
  points.push(
    [7.627, -2.513],
    [7.627, -2.83333],
    [end, -2.83333],
    [4, waist(4)],
    [3.933, waist(4)],
    [3.933, a(3.933) - t],
    [0.024, a(0.024) - t],
  );
  material(points, "cast", 0.4, 0.815);
  const zWalk = (x: number) => -2.5 - 0.02 * (x - 7);
  material(
    [
      [7.658, zWalk(7.658)],
      [right, zWalk(right)],
      [right, zWalk(right) - 1 / 3],
      [7.658, zWalk(7.658) - 1 / 3],
    ],
    "cast",
    0.35,
    0.833,
  );
  box(7.628, -2.84, 0.03, 0.327, mid, white, 0.18);
  cut(right, zWalk(right) - 1 / 3, right, zWalk(right), 0.043);
  for (const x of [upper, toe]) box(x - 0.232, seat(x) - 0.021, 0.464, 0.021, ink, grey, 0.18);
  // Show the bar paths for both moment signs. Development is not inferred.
  layer("S-RBAR", () => {
    line(0.141, a(0.141) - 0.268, 3.797, a(3.797) - 0.268, ink, 0.4);
    line(0.146, a(0.146) - 0.129, 1.199, a(1.199) - 0.129, mid, 0.3);
    seg(
      [
        [2.319, a(2.319) - 0.128],
        [3.809, a(3.809) - 0.128],
        [3.826, -0.604],
      ],
      ink,
      0.4,
    );
    seg(
      [
        [3.241, -0.402],
        [3.808, -0.402],
        [4.059, waist(4.059) + 0.21],
        [end + 0.07, -2.646],
        [7.434, -2.646],
      ],
      ink,
      0.4,
    );
    for (let i = 0; i < 5; i++) steelDot(0.421 + i * 0.755, a(0.421 + i * 0.755) - 0.258, 4);
    for (let i = 0; i < 4; i++) steelDot(4.186 + i * 0.73, waist(4.186 + i * 0.73) + 0.257, 4);
    line(7.771, -2.681, 8.794, -2.709, mid, 0.25);
  });
  layer("S-BYND", () => {
    const c: [number, number, number] = [102, 102, 102];
    const rail = (x: number) => 2.8 - unitRise * (x - 4);
    for (const x of [0.127, 3.811, 7.118]) {
      const z = x < 5 ? a(x) : -2.505;
      const h = x < 5 ? 2.784 : rail(7);
      box(x - 0.067, z, 0.134, h - z, c, white, 0.2);
      box(x - 0.122, z + 0.009, 0.244, 0.046, c, white, 0.18);
      line(x, z + 0.083, x, h - 0.036, [156, 156, 156], 0.13);
    }
    for (let i = 1; i <= 10; i++) {
      const x = 0.13 + (3.675 * i) / 11;
      box(x - 0.027, a(x) + 0.095, 0.054, 2.663 - a(x) - 0.095, [140, 140, 140], white, 0.15);
    }
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const u = 4 + i + 0.158 + j * 0.332,
          v = -0.2 - unitRise * (i + 1);
        box(u - 0.026, v + 0.018, 0.052, rail(u) - v - 0.149, [135, 135, 135], white, 0.15);
      }
    box(0.016, 2.672, 3.982, 0.129, c, white, 0.2);
    for (const z of [0, -0.132])
      seg(
        [
          [3.901, 2.8 + z],
          [4, 2.8 + z],
          [7, rail(7) + z],
          [7.346, rail(7) + z],
        ],
        c,
        0.2,
      );
    line(7.346, rail(7), 7.346, rail(7) - 0.132, c, 0.2);
  });
});
function rearView(s: Sheet) {
  const v = view(s, "STOOP", [23.51, 6.85], [-1.54, -4.874, 8.89, 3.1], 12),
    { X, Y, lead } = v;
  v.dx([0, 4, 5, 6, 7], [-0.12, -0.2, -0.779, -1.35, -1.917], 3.627);
  v.dx([2, 2.6, 4.6], -4.5, -5.056);
  v.dy([-4.5, -3.5], 4.6, 5.28);
  v.mark(3.604, -4.015, "F4", 0.132);
  v.mark(7.33, -4.018, "F4", 0.13);
  v.mark(2.046, 0.625, "2% FALL", 0.111);
  arrow(X(0.778), Y(0.299), X(3.16), Y(0.227), 0.119, mid, 0.25);
  lead("DOOR SILL\nEL 18.50", [23.419, 9.568], [-0.119, 0.06], "left");
  lead("5 IN. SLAB\nEL 18.38", [24.67, 5.88], [0.502, -0.274]);
  lead("LANDING\nEL 18.30", [26.686, 10.039], [3.752, -0.195]);
  lead("4 RISERS\n6.9 IN. EACH", [31.196, 6.066], [7, -2.181]);
  lead("EL 16.00", [31.37, 5.16], [7.394, -2.509]);
  lead("8 IN. STEM", [25.03, 4.19], [3.29, -2.16]);
  lead("F1W AT W3", [24.211, 3.231], [0.182, -3.926]);
  lead("LEDGE", [24.77, 5.348], [0.214, -0.752]);
  lead("6 IN. WAIST", [29.039, 3.665], [5.433, waistLine(5.433)]);
  const q = M.masonry.landing;
  para(
    22.09,
    11.49,
    9.54,
    "Rear landing at W3. Keep 0.60 ft clear between F1W and the upper F4. Service pressure " +
      Math.ceil(q.soil) +
      " psf at the landing and " +
      Math.ceil(q.toe) +
      " psf at the toe, including the 300 lb stair test. Allow for relative movement. Confirm end bearing, flashing, rail anchors and stair bars. See C-4.",
    0.109,
  );
  para(
    28.82,
    1.971,
    3.287,
    "Factored flight moment " + fmt(q.stairFlex / 1000) + " kip-ft per ft. F4 per S-2.",
    0.105,
  );
  tab(21.99, 1.197, 6, 9.93, "REAR LANDING AND STAIR", 12);
}
function waistLine(x: number) {
  return -0.2 - unitRise * (x - 3) - 0.5 * Math.hypot(1, unitRise);
}
export function details(s: Sheet) {
  for (let u of [11.225, 21.683]) line(u, 1.041, u, 23.049, sage, 0.18);
  line(0.91, 12.073, 32.187, 12.073, sage, 0.18);
  heelView(s);
  headView(s);
  stemView(s);
  porchView(s);
  boundaryView(s);
  rearView(s);
}
