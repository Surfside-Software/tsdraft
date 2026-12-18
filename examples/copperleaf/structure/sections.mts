import {cheek, supportRows, mainRoof, shedRoof} from "./overframe.mts";
import {
  d,
  layer,
  line,
  box,
  disk,
  txt,
  seg,
  loop,
  dashed,
  fill,
  ink,
  mid,
  light,
  white,
  sage,
  steel,
  tone,
  blue,
  red,
  grey,
  B,
  M,
  pairEnd,
  westWebs,
  westTie,
  tcDepth,
  deckDepth,
  heelPair,
  taglink,
  H,
  P,
  E,
  W,
  fmt,
  kip,
  model,
  view,
  mark,
  arrow,
  datum,
  detailName,
  table,
  noteBlock,
  surface,
  strut,
  refTag,
  hrect,
  scaleBar,
  caps,
  para,
  grid,
  type Sheet,
  type Point,
  type View,
} from "./drawing.mts";
import { ceilingEdge, plyBase, board, rim, finish, woodTop } from "./ceiling.mts";
const joistAngle = B.roof.pitch;
const seat = H;
import {
  material,
  pattern,
  rect,
  rc,
  cut,
  axis,
  bend,
  barDia,
  steelDot,
  wood,
  batts,
  bolt,
  angleSteel,
  stirrup,
} from "./materials.mts";
import { houseCut, earthBase, gradeFace, slabEdge, dims, levels, bottom } from "./base-cuts.mts";
import {
  blockCut,
  lining,
  rainScreen,
  sill,
  head,
  glazingCut,
  elevationSash,
} from "./envelope.mts";
import {
  webs,
  nodesAtChords,
  band,
  heelZone,
  eaveEdge,
  seatInSection,
  beamSteel,
} from "./roofwork.mts";

// Section at W1 at the actual T05 cut, x = 8 ft, facing north.
model("WALL", "S-SECT", () => {
  const r = 4.55;
  layer("S-FNDN", () => {
    material(
      [
        [-3.5, bottom],
        [r, bottom],
        [r, -2 / 3],
        [1, -2 / 3],
        [0, -2],
        [-3.5, -2.175],
      ],
      "fill",
      0,
      1.04,
    );
    earthBase(-3.5, r, bottom, 0.556);
    gradeFace(-3.5, 0, -2.175, -2);
    slabEdge(1, r, 0, 0);
    cut(r - 0.001, -2 / 3, r - 0.001, 0, 0.072);
    houseCut("F1W", 0.5, false);
    seg(
      [
        [-0.016, 0.021],
        [-0.016, -2.693],
        [-0.062, -2.916],
        [-0.239, -2.916],
      ],
      ink,
      0.25,
    );
    line(-0.04, -2.049, -0.04, -2.826, mid, 0.18);
  });
  layer("S-MASN", () => {
    blockCut(1 / 6, 0, 2 / 3, 5 / 3);
    bend([0.5, 1.51], [0.5, bottom + 0.747], [-0.604, bottom + 0.747], 0.191, ink, 0.5);
    rainScreen(1 / 6, 0.156, 1.782);
    rainScreen(1 / 6, 8.333, 8.821);
    seg(
      [
        [0.142, 0.273],
        [0.142, 0.062],
        [-0.025, 0.012],
        [-0.045, -0.039],
        [-0.061, -0.034],
      ],
      ink,
      0.3,
    );
    lining(5 / 6, 0, 1.94);
    lining(5 / 6, 8, 9, 1, false);
    band(1 / 6, 8, 2 / 3, H - 8);
    sill(0.5, 2);
    head(0.5, 8);
    glazingCut(0.27, 2.063, 7.916, 5.18);
  });
  layer("S-FRAM", () => {
    const roof = (x: number) => 10.5 + x * joistAngle;
    westWebs(0.5, H);
    box(1 / 6, H, r - 1 / 6, 3.5 / 12, ink, white, 0.35);
    for (const a of [0.055, 0.207]) line(1.518, H + a, r, H + a, [162, 162, 162], 0.13);
    const slope = (a: number, b: number, dy: number, depth: number, w = 0.3, c = white) => {
      const z = (u: number) => roof(u) - dy;
      loop(
        [
          [a, z(a)],
          [b, z(b)],
          [b, z(b) - depth],
          [a, z(a) - depth],
        ],
        ink,
        c,
        w,
      );
    };
    slope(-1.5, r, deckDepth, tcDepth, 0.4);
    for (const a of [0.118, tcDepth - 0.042])
      line(-1.317, roof(-1.317) - deckDepth - a, r, roof(r) - deckDepth - a, [156, 156, 156], 0.13);
    slope(-1.5, r, 0, deckDepth, 0.25);
    line(-1.5, roof(-1.5) - 0.016, r, roof(r) - 0.016, mid, 0.18);
    for (let a = -1.492; a < r - 0.01; a += 0.49) {
      const stop = Math.min(r, a + 0.55);
      seg(
        [
          [a, roof(a) - 0.007],
          [a - 0.013, roof(a) + 0.031],
          [stop, roof(stop) + 0.012],
        ],
        ink,
        0.25,
      );
    }
    for (let a = -1.218; a < r - 0.1; a += 0.99) {
      const z = roof(a) - 0.032;
      line(a - 0.026, z, a + 0.053, z - 0.181, mid, 0.18);
      line(a - 0.042, z - 0.009, a + 0.006, z + 0.016, mid, 0.18);
    }
    eaveEdge(-1.5, roof(-1.5), 1, 1.5);
    heelZone(0.5, H);
    ceilingEdge(5 / 6, H, r, false, false, true);
    for (const [x, u] of [
      [1.411, 2.595],
      [2.742, 3.882],
      [4.113, r],
    ])
      batts(x, H + rim + 0.01, u - x, woodTop - rim - 0.015);
    cut(r - 0.006, 9, r - 0.006, H + 3.5 / 12, 0.081);
    cut(r - 0.006, roof(r) - tcDepth - deckDepth, r - 0.006, roof(r) + 0.031, 0.078);
    westTie(0.5, H);
  });
});
function wallView(s: Sheet) {
  const v = view(s, "WALL", [6.48, 8.82], [-3.72, -5.3, 4.55, 12.86], 12);
  const { X, Y, lead } = v;
  v.dy([-4.5, -3, 0, 2, 8, H], [-2, -2, 0, 0, 0, -2.037], -5.205);
  v.dx([-2, 3], -4.5, -5.6);
  v.dx([-1.5, 0], [9.9, 10.5], 13.11);
  v.dy([0, 9], 4.526, 5.24);
  datum(1.651, Y(H), X(-2.568), "TRUSS BEARING", "+9'-8\"  /  28.17");
  datum(1.651, Y(8), X(-2.568), "TIE BEAM SOFFIT", "+8'-0\"  /  26.50");
  datum(1.651, Y(0), X(-2.568), "FINISH FLOOR", "0'-0\"  /  18.50");
  datum(1.651, Y(-4.5), X(-2.568), "FOOTING BASE", "-4'-6\"  /  14.00");
  lead("SHINGLES OVER DECK\nAT 5 1/4 IN 12", [8.27, 22.38], [2.82, 11.75]);
  lead("FOLDED DRIP EDGE\nAND GUTTER", [3.44, 20.381], [-1.823, 9.64]);
  lead("VENTED SOFFIT", [3.685, 17.942], [-0.87, 8.685]);
  lead("HEAD FLASHING\nOVER TRIM", [3.629, 17.436], [-0.083, 8.354]);
  lead("SLOPED SILL PAN\nWITH END DAMS", [3.848, 10.381], [0.039, 1.956]);
  lead("BASE FLASHING", [3.662, 9.608], [-0.03, 0.009]);
  lead("GRADE 16.50", [3.817, 8.078], [-0.69, -2.036]);
  lead("DAMP PROOFING", [3.773, 6.121], [-0.025, -2.676]);
  lead("TIE AT HEEL\nSEE 1 / S-6", [8.658, 17.331], [0.506, H - 0.092]);
  lead("BLOCKED CEILING\nDIAPHRAGM PER S-9", [10.16, 16.48], [4.083, H + plyBase]);
  lead("TB1   8 x 20 IN.\nCONTINUOUS OVER R.O.", [8.452, 15.28], [0.647, 8.36]);
  lead("IMPACT GLAZING\nVERIFY BUCK & ANCHORS", [8.78, 13.03], [0.486, 4.72]);
  lead("PRECAST SILL\nPROVIDE POSITIVE FALL", [8.69, 11.067], [0.64, 1.822]);
  lead("8 IN. GROUTED CMU\nBELOW SILL", [8.84, 10.28], [0.69, 1.17]);
  lead("SLAB AND BASE\n4 IN. EACH", [9.44, 7.49], [2.55, -0.49]);
  lead("ENGINEERED FILL\nSEE C-4 AND S-2", [9.28, 6.35], [2.15, -1.81]);
  lead("12 IN. STEM\nON F1W", [9.619, 5.344], [0.801, -2.634]);
  refTag(3.248, 7.237, 2, "S-10", "S-5", 1);
  line(3.248, 6.947, 3.248, 6.669, ink, 0.18);
  detailName("S-5", 1, "WEST WALL AT W1", 1.51, 1.39, 6.48, 12);
  para(
    8.85,
    1.99,
    3.02,
    "Cut at " +
      heelPair.id +
      ", x = " +
      heelPair.x +
      " ft, looking north. Elevations in feet NAVD 88. See B-5 for the exterior.",
    0.11,
  );
}
const tr = M.frames.find((t) => t.x === 12)!;
function beyondT07() {
  // Profile looking south, B-1. The cut passes through two open doorways.
  const greyLine: [number, number, number] = [125, 125, 125],
    fine: [number, number, number] = [149, 149, 149];
  layer("S-BYND", () => {
    const outline = (a: number, z: number, w: number, h: number, c = greyLine) =>
      box(a, z, w, h, c, white, 0.18);
    const trm = (a: number, z: number, u: number, y: number) => line(a, z, u, y, fine, 0.15);
    for (const y of [0.316, 0.36]) trm(1, y, 35, y);
    for (const [a, b, room, bot, top] of B.openings.SOUTH) {
      if (String(room) === "BATH 2") continue;
      elevationSash(
        Number(a),
        Number(bot) / 12,
        Number(b) - Number(a),
        (Number(top) - Number(bot)) / 12,
        greyLine,
      );
    }
    for (const a of [11.4375, 24.5625]) line(a, 0.02, a, 9, greyLine, 0.2);
    const left = 16.125,
      w = 32 / 12,
      height = 7;
    outline(left - 0.207, 0, w + 0.414, height + 0.237);
    outline(left, 0, w, height);
    outline(left + 0.077, 0, w - 0.154, height - 0.113);
    for (const dx of [0.153, w - 0.155]) trm(left + dx, 0.071, left + dx, height - 0.158);
    outline(left + 0.181, 0.237, w - 0.362, height - 2.793, fine);
    outline(left + 0.181, height - 2.246, w - 0.362, 1.958, fine);
    outline(left + w - 0.23, 2.764, 0.104, 0.278, greyLine);
    for (const a of [14, 22]) {
      trm(a - 0.232, 0, a - 0.232, 7.146);
      trm(a + 0.232, 0, a + 0.232, 7.146);
      trm(a - 0.166, 0, a - 0.166, 7.146);
      trm(a + 0.166, 0, a + 0.166, 7.146);
    }
    // C2 is in projection only, 3.62 ft south of the cut, not a bearing here.
    const cap = (span: number, z: number, t: number) => outline(P - span / 2, z, span, t);
    cap(1.38, -0.344, 3.464);
    for (let i = 0; i < 11; i++) {
      const a = 3.12 - (i + 1) * 0.31;
      trm(P - 0.69, a, P + 0.69, a);
      for (const u of i % 2 === 0 ? [-0.385, 0.376] : [0]) trm(P + u, a, P + u, a + 0.31);
    }
    cap(1.66, 3.12, 0.36);
    cap(1.46, 3.48, 0.2);
    loop(
      [
        [P - 0.69, 3.68],
        [P + 0.69, 3.68],
        [P + 0.57, 8.37],
        [P - 0.57, 8.37],
      ],
      greyLine,
      white,
      0.2,
    );
    for (const s of [-1, 1]) trm(P + s * 0.38, 3.85, P + s * 0.18, 8.15);
    cap(1.18, 8.19, 0.24);
    cap(1.36, 8.43, 0.22);
  });
  // Short returns and top closure above the bedroom door openings.
  layer("S-MASN", () => {
    for (const a of [14, 22]) {
      box(a - 0.1875, 7, 0.375, 2, ink, white, 0.35);
      for (const s of [-1, 1]) line(a + s * 0.146, 7, a + s * 0.146, 9, mid, 0.18);
      for (const z of [7.053, 7.178, 8.823]) wood(a - 0.146, z, 0.292, 0.125, ink, 0.2);
      line(a - 0.07, 7.303, a - 0.07, 8.823, mid, 0.18);
      box(a - 0.245, 7, 0.49, 0.053, ink, white, 0.25);
      box(a - 0.245, 7.053, 0.059, 0.151, mid, white, 0.2);
      box(a + 0.186, 7.053, 0.059, 0.151, mid, white, 0.2);
      line(a - 0.073, 8.949, a - 0.073, 9.054, ink, 0.2);
    }
  });
}
function ceilingSection() {
  box(1, 9, 34, B.ceiling.gypsum / 12, ink, white, 0.25);
  box(5 / 6, H + plyBase, 36 - 10 / 6, B.ceiling.skin / 12, ink, white, 0.25);
  let end = 1.073;
  for (const x of M.collectors.rows) {
    const t = (Math.abs(x % 4) < 0.001 ? 2.5 : 1.5) / 12;
    wood(x - t / 2, H + rim, t, woodTop - rim, mid, 0.2);
    if (x - t / 2 - end > 0.43)
      batts(end + 0.03, H + rim + 0.006, x - t / 2 - end - 0.055, woodTop - rim - 0.019);
    end = x + t / 2;
    box(x - 0.092, H - 0.02, 0.184, 0.02, ink, white, 0.15);
    seg(
      [
        [x - 0.056, H + woodTop - 0.083],
        [x - 0.056, H - 0.055],
        [x + 0.053, H - 0.055],
        [x + 0.053, H + woodTop - 0.083],
      ],
      ink,
      0.2,
    );
    seg(
      [
        [x - 0.116, H + plyBase],
        [x - 0.071, H + plyBase],
        [x - 0.04, H + board],
        [x + 0.04, H + board],
        [x + 0.071, H + plyBase],
        [x + 0.116, H + plyBase],
      ],
      mid,
      0.18,
    );
  }
  for (const x of [5 / 6, 36 - 5 / 6 - 2.5 / 12]) {
    wood(x, H + rim, 2.5 / 12, woodTop - rim, ink, 0.25);
    for (const z of [H + plyBase - 0.018, H + woodTop])
      box(x, z, 2.5 / 12, 0.018, mid, white, 0.18);
  }
}
function sleeperRoof() {
  const edge = M.roof.dormerEnd,
    left = B.roof.dormerY,
    roof = shedRoof,
    main = mainRoof;
  const bottomAt = edge - 0.411 / (joistAngle - B.roof.shed);
  const {front:a,back:b}=cheek;
  // Opaque trim over a continuous enclosed cheek. No glazing, opening or vent.
  for (const u of supportRows) {
    const y = main(u);
    loop(
      [
        [u - 0.19, main(u - 0.19)],
        [u + 0.19, main(u + 0.19)],
        [u + 0.19, main(u + 0.19) + 0.125],
        [u - 0.19, main(u - 0.19) + 0.125],
      ],
      ink,
      white,
      0.2,
    );
    box(u - 0.061, y + 0.126, 0.122, roof(u) - y - 0.542, mid, white, 0.2);
    line(u - 0.153, y + 0.21, u + 0.173, y + 0.051, mid, 0.15);
    line(u - 0.08, roof(u) - 0.534, u + 0.094, roof(u) - 0.432, mid, 0.13);
  }
  loop([[a,main(a)],[b,main(b)],[b,roof(b)-.411],[a,roof(a)-.411]],ink,white,.35);
  for(const z of [13.867,17.165,roof(a)-.543])wood(a+.092,z,b-a-.092,.125,mid,.2);
  for(const t of [.048,.092])line(a+t,main(a+t),a+t,roof(a+t)-.411,mid,.20);
  for(const u of [a+.111,b-.028])line(u,14.00,u,17.166,light,.15);
  box(a,13.86,.048,3.33,ink,tone,.25);
  for(const z of [13.86,17.04])box(a-.045,z,.093,.15,ink,white,.25);
  line(a-.034,14.01,a-.034,17.04,ink,.18);
  seg(
    [
      [-5.498, main(-5.498) + 0.013],
      [a - 0.036, main(a) + 0.029],
      [a - 0.036, 13.853],
      [a + 0.024, 13.879],
    ],
    ink,
    0.25,
  );
  box(a - 0.138, 13.851, 0.221, 0.101, ink, white, 0.25);
  loop(
    [
      [left, roof(left)],
      [edge, roof(edge)],
      [bottomAt, main(bottomAt)],
      [left, roof(left) - 0.411],
    ],
    ink,
    white,
    0.35,
  );
  line(left, roof(left) - 0.069, edge - 0.213, roof(edge - 0.213) - 0.069, mid, 0.18);
  line(left, roof(left) - 0.021, edge - 0.073, roof(edge - 0.073) - 0.021, ink, 0.25);
  box(left, roof(left) - 0.48, 0.153, 0.48, ink, white, 0.25);
  box(left + 0.153, roof(left) - 0.48, a - left - 0.153, 0.055, ink, white, 0.2);
  seg(
    [
      [left - 0.071, roof(left) - 0.183],
      [left - 0.071, roof(left)],
      [left + 0.341, roof(left + 0.341)],
    ],
    ink,
    0.25,
  );
  line(edge - 0.632, roof(edge - 0.632) + 0.023, edge, roof(edge) + 0.023, mid, 0.18);
  line(edge, roof(edge) + 0.023, edge + 0.574, main(edge + 0.574) + 0.023, mid, 0.18);
}
function trussCut() {
  layer("S-FNDN", () => {
    const l = -15.26,
      r = 39.075,
      t = dims("F2P").h;
    // Exterior grade from C-4. Bottom of all strips at NAVD 14.00.
    material(
      [
        [l, bottom],
        [r, bottom],
        [r, -2.154],
        [36, -2],
        [35, -2 / 3],
        [1, -2 / 3],
        [0, -0.12 - 2 / 3],
        [P + t, -0.344 - 2 / 3],
        [P - t, -1.24],
        [-12, -1.24],
        [l, -1.403],
      ],
      "fill",
      0,
      2.0,
    );
    earthBase(l, r, bottom, 0.564, 1.484);
    gradeFace(l, -12, -1.403, -1.24, 0.131);
    gradeFace(-12, P - t, -1.24, -1.24, 0.13);
    gradeFace(36, r, -2, -2.154, 0.123);
    houseCut("F2P", P, false, 2.07);
    houseCut("F1E", E, false, 2.07);
    houseCut("F1W", W, false, 2.07);
    slabEdge(1, 35, 0, 0, "both", 2.05);
    slabEdge(P + t, 0, -0.344 + 0.02 * t, -0.12, "both", 1.856);
    material(
      [
        [-12, -0.36],
        [P + t, -0.344 + 0.02 * t],
        [P + t, -0.668],
        [P - t, -0.687],
        [-12, -0.694],
      ],
      "cast",
      0.3,
      1.46,
    );
    for (const x of [-1, 1]) steelDot(P + x * levels("F2P").main, levels("F2P").upper, 8);
  });
  beyondT07();
  layer("S-MASN", () => {
    for (const [x, s] of [
      [E, 1],
      [W, -1],
    ]) {
      blockCut(x - 1 / 3, 0, 2 / 3, 8, 1.93);
      lining(x + s / 3, 0, 9, s);
      rainScreen(x - s / 3, 0.187, 8.68, s, 2);
      band(x - 1 / 3, 8, 2 / 3, H - 8, 1.74);
      // The nearest vertical bar is beyond the T07 cut plane on both walls.
      dashed(x, bottom + 0.771, x, 8.864, mid, 0.25, 0.18);
    }
    band(P - 0.5, H - 1, 1, 1, 1.37);
    ceilingSection();
  });
  layer("S-FRAM", () => {
    webs(tr, 1.23);
    box(P - 0.5, H, W - P + 5 / 6, 3.5 / 12, ink, white, 0.4);
    for (const s of [-1, 1]) {
      const a = 12 + 25.5 * s,
        b = M.roof.eave;
      loop(
        [
          [a, b],
          [12, 21],
          [12, B.roof.ridge - deckDepth - tcDepth],
          [a, b - deckDepth - tcDepth],
        ],
        ink,
        white,
        0.4,
      );
      line(a, b - deckDepth, 12, B.roof.ridge - deckDepth, mid, 0.2);
      for (let j = 0; j < 40; j++) {
        const x = 12 + s * j * 0.63;
        line(
          x,
          21 - j * 0.63 * joistAngle + 0.024,
          x + s * 0.546,
          21 - (j * 0.63 + 0.546) * joistAngle + 0.024,
          mid,
          0.15,
        );
      }
      eaveEdge(a, b, -s, s === -1 ? 13.5 : 1.5, true);
    }
    // Ridge cap and closure over intact main rafters.
    seg(
      [
        [11.628, 20.913],
        [12, 21.075],
        [12.372, 20.913],
      ],
      ink,
      0.25,
    );
    nodesAtChords(tr, 1.213);
    for (const x of B.axes) seatInSection(x, H, x === E);
    sleeperRoof();
  });
}
model("TRUSS", "S-SECT", trussCut);
function trussView(s: Sheet) {
  const v = view(s, "TRUSS", [17.66, 14.17], [-15.45, -5.056, 39.18, 21.65], 32);
  const { X, Y, lead } = v;
  v.dx([P, E, W], [H, H, H], 22.4);
  v.dx([-12, 0, 36], [-0.36, 0, 0], -5.63);
  for (const [x, label] of [
    [-5.48, "PORCH"],
    [6.56, "BEDROOM 2"],
    [20.371, "HALL"],
    [29.41, "BEDROOM 3"],
  ] as const)
    v.mark(x, 2.407, label, 0.115, mid);
  for (const [x, label] of [
    [P, "F2P"],
    [E, "F1E"],
    [W, "F1W"],
  ] as const)
    v.mark(x, -4.97, label, 0.095, ink);
  for (const [i, x] of B.axes.entries()) {
    grid(X(x), Y(24.07), B.support[i], ink);
    dashed(X(x), Y(23.42), X(x), Y(22.57), mid, 0.12, 0.15);
  }
  lead("STANDING SEAM\nOVERBUILD", [15.92, 21.75], [-1.66, 19.01]);
  const u=supportRows[2];
  lead("SLEEPER AT NODE", [20.099,21.998], [u+.119,mainRoof(u+.119)+.122],"right");
  lead("OPAQUE TRIM\nCLOSED FACE",[15.156,19.838],[cheek.front-.034,15.53],"left");
  lead("RIDGE 39.50", [24.69, 22.05], [12, 21]);
  lead("T07   /   TWO PLIES\nTHREE BEARINGS", [27.68, 21.28], [23.72, 15.71]);
  lead("C2 BEYOND", [14.808, 14.691], [P, 2.658]);
  lead("TOP OF FILL\nEL. 17.83", [25.75, 13.55], [16, -0.666]);
  lead("9 FT CEILING", [19.665, 16.797], [5.485, 9], "right");
  lead("PARTITION HEAD", [25.333, 17.185], [22.122, 7.197], "left");
  detailName("S-5", 2, "TRANSVERSE SECTION AT T07", 12.88, 11.12, 8.3, 32);
  para(
    22.46,
    11.465,
    9.42,
    "Looking south at x = 12 ft. Closed face at D1. Seat sleepers above panel points. Design curb transfers, shims and anchors. Both plies coincide. Plates mark joints only. See 1 / S-7 for restraint and B-5 for trim.",
    0.108,
  );
}
function entryBeyond() {
  // Project the architectural insert with the glazing, rail and stiles
  // of B-5. No masonry or middle bearing between the door and sidelights.
  const pale: [number, number, number] = [122, 122, 122],
    fine: [number, number, number] = [157, 157, 157];
  const face = (x: number, z: number, w: number, h: number, lw = 0.15) =>
    box(x, z, w, h, pale, white, lw);
  const glass = (x: number, z: number, w: number, h: number, k: number) => {
    face(x - 0.061, z - 0.061, w + 0.122, h + 0.122);
    face(x, z, w, h, 0.18);
    for (let i = 1; i < k; i++) line(x + (i * w) / k, z, x + (i * w) / k, z + h, pale, 0.18);
    for (let i = 0; i < k; i++)
      for (let j = 0; j < 2; j++) {
        const a = x + (i * w) / k + 0.117 + j * 0.111;
        line(a, z + h - 0.601, a + 0.281, z + h - 0.212, fine, 0.15);
      }
  };
  layer("S-BYND", () => {
    for (const x of [3.75, 8.75]) {
      face(x, 0, 1.5, 8, 0.25);
      glass(x + 0.18, 0.875, 1.14, 8 - 0.875 - 0.22, 1);
      line(x + 0.18, 3.75, x + 1.32, 3.75, pale, 0.2);
      line(x + 0.18, 3.698, x + 1.32, 3.698, pale, 0.15);
      face(x + 0.131, 0.16, 1.238, 0.41);
    }
    const l = 5.25,
      r = 8.75;
    face(l, 0, r - l, 8, 0.25);
    face(l + 0.101, 0.071, r - l - 0.202, 7.81, 0.2);
    glass(l + 0.38, 3.75, r - l - 0.76, 3.83, 3);
    for (const y of [5.634, 5.692]) line(l + 0.38, y, r - 0.38, y, pale, 0.15);
    for (let j = 0; j < 3; j++) {
      const w = (r - l - 0.58) / 3,
        a = l + 0.36 + j * w;
      face(a, 0.47, w - 0.14, 2.83, 0.2);
      face(a + 0.08, 0.55, w - 0.3, 2.67);
      face(a + 0.137, 0.612, w - 0.414, 2.54);
    }
    for (const a of [l - 0.046, r + 0.046]) face(a - 0.044, 0.04, 0.088, 7.867);
    face(r - 0.308, 2.918, 0.14, 0.556);
    disk(r - 0.24, 3.1, 0.092, white, mid, 0.2);
    disk(r - 0.24, 3.37, 0.046, white, mid, 0.15);
    line(r - 0.246, 3.109, r - 0.489, 3.09, mid, 0.3);
    for (const a of [0, 0.036, 0.075]) line(3.739, a, 10.261, a, mid, 0.18);
  });
}
function masonryReturn(a: number, w: number) {
  box(a, 0, w, 8, ink, white, 0.4);
  for (let j = 0; j < 12; j++) {
    const z = (j * 2) / 3;
    for (const y of [z, z + 0.026]) line(a, y, a + w, y, light, 0.13);
    for (let x = a + (j % 2 ? 2 / 3 : 4 / 3); x < a + w - 0.158; x += 4 / 3) {
      line(x, z + 0.026, x, z + 2 / 3, light, 0.15);
      line(x + 0.026, z + 0.026, x + 0.026, z + 2 / 3, light, 0.13);
    }
  }
  for (const x of [a + 1 / 3, a + w - 1 / 3]) {
    pattern(rect(x - 0.221, 0, 0.442, 8), "grout", 1.25, 17, [139, 139, 139]);
    for (const i of [-1, 1]) dashed(x + i * 0.225, 0.02, x + i * 0.225, 7.98, mid, 0.154, 0.15);
  }
}
import { eastBars, eastAnchors } from "./wall-steel.mts";
model("ENTRY", "S-SECT", () => {
  rc(-0.2, -0.53, 14.4, 0.53, 0.4);
  line(-0.192, -0.25, 14.191, -0.25, ink, 0.5);
  entryBeyond();
  for (const x of [1, 10.25]) masonryReturn(x, 2.75);
  rc(-0.2, 8, 14.4, H - 8, 0.4);
  for (const z of [8 + 2.1875 / 12, H - 2.1875 / 12]) {
    line(-0.17, z, 14.17, z, ink, 0.5);
    for (const k of [-1, 1])
      line(-0.164, z + (k * 0.3125) / 12, 14.164, z + (k * 0.3125) / 12, mid, 0.15);
  }
  for (let i = 0; i <= 21; i++) {
    const a = (i * 2) / 3;
    box(a - 0.1875 / 12, 8.125, 0.375 / 12, H - 8 - 0.25, mid, undefined, 0.18);
  }
  eastBars(21, H, -0.508, [1, 13], "ENTRY");
  for (const x of [-0.193, 14.193]) {
    cut(x, 8, x, H, 0.086);
    cut(x, -0.53, x, 0, 0.074);
  }
  cut(-0.2, -0.528, 14.2, -0.528, 0.099);
  eastAnchors(21, H, -0.193, 14.193, 1);
});
function entryView(s: Sheet) {
  const v = view(s, "ENTRY", [12.93, 2.7], [-0.45, -0.78, 14.45, 10.24], 16);
  v.dx([1, 3.75, 10.25, 13], -0.515, -1);
  v.dy([0, 8, H], [0, 0, 0], -0.68);
  v.mark(7, 3.501, "E3   /   ENTRY", 0.111);
  v.mark(7, 8.834, "TB1", 0.113);
  v.lead("2 - #5\nT AND B", [15.287, 8.531], [3.827, 8.187], "left");
  v.lead("#3 AT 8 IN.", [21.014, 8.456], [11.314, 8.42], "right");
  v.lead("#6 AT JAMB", [15.375, 5.478], [3.4167, 3.07], "left");
  for (const [j, x] of [3, 5, 7, 9, 11].entries()) {
    arrow(v.X(x), v.Y(H + 0.75), v.X(x), v.Y(H + 0.345), 0.1, ink, 0.25);
    v.mark(x, H + 0.93, M.trusses[12 + j].id, 0.104);
  }
  detailName("S-5", 3, "EAST ENTRY LINTEL", 12.92, 1.35, 7.86, 16);
}
export function sections(s: Sheet) {
  wallView(s);
  trussView(s);
  entryView(s);
  const x = 24.43,
    q = M.beams.TB1;
  const b = table(
    x,
    10.21,
    [1.28, 1.34, 1.235, 1.253, 1.25, 1.242],
    "E3   /   EAST REACTIONS PER PAIR, LB",
    ["PAIR", "AT x (FT)", "S0", "U0 UP", "MAX. DN", "MAX. UP"],
    M.trusses
      .slice(13, 16)
      .map((t) => [
        t.id,
        String(t.x),
        Math.round(t.gravity[1]) + "",
        Math.ceil(-t.up[1]) + "",
        Math.ceil(t.high[1] + Math.abs(t.delta[1])) + "",
        Math.ceil(-t.low[1] + Math.abs(t.delta[1])) + "",
      ]),
    0.316,
  );
  para(
    x,
    b - 0.156,
    7.57,
    "S0 and U0 at level bearings. The last two columns include strength cases with both offsets. Uplift is printed as a positive demand. See S-4 and S-8.",
    0.106,
  );
  const a = table(
    x,
    b - 0.833,
    [2.036, 1.392, 1.392, 1.39, 1.39],
    "E3   /   MASONRY SPAN BETWEEN JAMB BARS",
    ["E SEAT", "M POS.", "M NEG.", "V MAX.", "M / CAP."],
    M.shifts.map((s, i) => {
      const f = s.simple.E3;
      return [
        ["LEVEL", "UP 1/8 IN.", "DOWN 1/8 IN."][i],
        fmt(f.Mpos),
        fmt(f.Mneg),
        fmt(f.Vu),
        fmt(Math.abs(f.Mu) / q.phiMn),
      ];
    }),
    0.317,
  );
  para(
    x,
    a - 0.161,
    7.58,
    "Factored moments in kip-ft and shears in kip. Flexural resistance " +
      fmt(q.phiMn) +
      " kip-ft. Shear requires ties. Concrete plus #3 ties gives " +
      fmt(q.phiVc + q.phiVs) +
      " kip in the section.",
    0.105,
  );
  noteBlock(
    x,
    a - 0.816,
    7.6,
    "LOAD TRANSFER AT THE OPENING",
    [
      "Carry the 8 x 20 in. band over the full 78 in. entry. The door and both sidelights are nonbearing. Set the jamb bars 4 in. past the opening for a 7 ft 2 in. span.",
      "Continue both pairs of longitudinal bars past the jambs. Use closed #3 ties at 8 in. through the supports. Verify development and anchor clearances. See 2 / S-6.",
      "Provide a shear key at E. Pair uplift and the horizontal force act together at this seat. See 3 / S-7 and 3 / S-9 for the connection and collector loads.",
      "Coordinate threshold support and sill waterproofing. The porch starts 1.44 in. below finish floor and falls 2 percent toward the walk. See 1 / S-10.",
    ],
    0.9,
    1,
    0.11,
  );
}
