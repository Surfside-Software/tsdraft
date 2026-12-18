// PDF links between sheets, written by tsdraft with sheet.link: the sheet index on every page,
// the cover list, detail and section callouts, the civil zoom windows and the printed sheet
// references. Each sheet calls linkSheet at the end of its draw, once the tags and titles it
// links are drawn. Rectangles and views are paper inches from the lower-left corner. The text
// reference boxes come from text-references.json, measured from the plotted characters of
// this set, because most references are a few characters inside a longer note.
import assert from "node:assert/strict";
import { indexStep, indexY, register } from "./ref/Copperleaf/key-plan.mts";
import textReferences from "./text-references.json" with { type: "json" };

// The cover's drawing register rows, filled as the cover draws them.
export const coverRows = [];
// Structural reference tags and view titles, filled as structure/drawing.mts draws them.
export const tags = [];
export const viewTitles = [];
const sheets = register.map(([id]) => id);
const pageOf = (id) => {
  const i = sheets.indexOf(id);
  assert.ok(i >= 0, "Missing navigation target " + id);
  return i;
};

// FitR targets use the plotted detail extents in paper inches.
const panels = {
  "S-11":[[0.83,12.12,11.68,23.3],[11.68,12.12,21.61,23.3],[0.83,0.7,10.46,12.12],[10.46,0.7,21.61,12.12]],
  "S-1": [[.83,7.091,20.421,23.28]],
  "S-2": [
    [0.83, 0.67, 25.92, 23.3],
    [13.655, 11.282, 18.681, 15.632],
  ],
  "S-3": [
    [0.8, 5.97, 25.95, 23.25],
    [0.82, 0.57, 25.94, 6.093],
    [13.695, 10.494, 20.021, 16.695],
  ],
  "S-4": [[0.82, 0.86, 25.89, 23.2]],
  "S-5": [
    [0.91, 0.75, 12.3, 23.25],
    [12.39, 10.61, 32.26, 23.62],
    [12.27, 0.7, 32.25, 10.59],
  ],
  "S-6": [
    [0.86, 12.06, 11.246, 23.37],
    [11.22, 12.06, 21.686, 23.37],
    [21.681, 12.06, 32.29, 23.37],
    [0.86, 0.64, 11.246, 12.08],
    [11.22, 0.64, 21.686, 12.08],
    [21.68, 0.64, 32.29, 12.08],
  ],
  "S-7": [
    [0.88, 15.18, 27.01, 23.36],
    [0.88, 7.23, 27.01, 15.18],
    [0.88, 0.71, 11.24, 7.23],
    [11.24, 0.71, 21.65, 7.23],
  ],
  "S-8": [
    [0.9, 12.34, 21.64, 23.37],
    [21.64, 12.34, 32.26, 23.37],
    [0.9, 0.75, 11.27, 12.34],
    [11.27, 0.75, 21.64, 12.34],
  ],
  "S-9": [
    [0.93, 7.274, 24.353, 23.38],
    [0.93, 0.75, 11.27, 7.274],
    [11.27, 0.75, 21.65, 7.274],
    [21.65, 0.75, 32.26, 7.274],
    [24.353, 7.274, 32.26, 11.623],
  ],
  "S-10": [
    [0.83, 12.08, 12.805, 23.285],
    [12.805, 12.08, 22.662, 23.285],
    [22.662, 12.08, 32.285, 23.285],
    [0.833, 0.782, 11.235, 12.077],
    [11.235, 0.782, 21.522, 12.077],
    [21.522, 0.782, 32.284, 12.077],
  ],
};
const servicePanels = {
  "P-1": [[.83,7.33,16.53,23.3],[16.53,7.33,32.29,23.3]],
  "P-2": [[.83,.70,16.53,23.3],[16.53,.70,32.29,23.3]],
};
// Where each structural view title returns to, as sheet.view.
const returns = {
  "S-11":["4.1","4.1","4.1","10.4"],
  "S-1": ["4.1"],
  "S-2": ["1", "2.1"],
  "S-3": ["1", "3.1", "3.1"],
  "S-4": ["1"],
  "S-5": ["3.1", "4.1", "3.2"],
  "S-6": ["5.1", "5.3", "2.1", "4.1", "3.1", "2.1"],
  "S-7": ["4.1", "4.1", "4.1", "4.1"],
  "S-8": ["4.1", "8.1", "2.1", "6.3"],
  "S-9": ["4.1", "9.1", "9.1", "9.1", "9.1"],
  "S-10": ["2.1", "2.1", "2.1", "2.1", "2.1", "2.1"],
};
// Civil detail windows: target page, then lower-left and upper-right corners.
const referenceWindows = {
  site: [2, 0.6, 1.0, 17.17, 23.31, "Site plan"],
  yard: [2, 13.52, 15.956, 17.152, 22.597, "North yard and bearing offsets"],
  plan: [3, 1.25, 2.22, 15.73, 21.42, "Grading plan"],
  profiles: [3, 16.52, 8.13, 31.97, 20.45, "Drain profiles"],
  pad: [4, 1.0, 16.0, 26.95, 23.32, "Building section A"],
  drain: [4, 0.85, 0.8, 12.65, 9.05, "Drain section 1"],
  padNorth: [4, 17.5, 16.0, 26.95, 23.32, "Section A north drain"],
  drive: [4, 12.77, 0.8, 31.99, 5.12, "Driveway profile 2"],
  earth: [5, 0.85, 2.98, 20.21, 23.08, "Proposed test locations"],
  check: [5, 20.87, 0.77, 32.1, 23.25, "Earthwork quantities and requirements"],
  rear: [6, 0.76, 0.7, 20.97, 11.03, "Rear grading"],
  D: [6, 0.85, 16.67, 20.88, 23.42, "Cross-lot relief D"],
  E: [6, 0.85, 11.08, 20.92, 16.46, "North side profile E"],
  road: [7, 0.85, 13.62, 27.15, 23.38, "Driveway and ditch plan"],
  ditch: [7, 0.85, 8.67, 27.15, 13.59, "Roadside profile"],
  F: [7, 0.88, 0.73, 9.98, 8.59, "Pipe section F"],
  east: [12, 0.8, 12.11, 26.91, 23.4, "Front elevation"],
  floor: [8, 0.8, 1, 26.08, 23.06, "Floor plan"],
  footings: [15, 0.83, 0.97, 25.92, 23.3, "Foundation plan"],
  f2: [23, 22.662, 12.08, 32.285, 23.285, "End wall and collector"],
  watch: [21, 21.58, 0.7, 32.33, 12.36, "Movement at supports"],
  mats: [23, 21.522, 0.782, 32.284, 12.077, "Footing design schedules"],
  crossing: [7, 20.64, 0.76, 32.22, 8.39, "Backwater check"],
  response: [6, 20.91, 0.76, 32.14, 16.1, "Runoff and water limits"],
  limits: [2, 17.15, 0.64, 32.27, 11.25, "Survey controls and review"],
};
// Sheet references that open a civil window instead of the whole sheet.
const zoom = {"G-1>C-2":"site","G-1>C-7":"road","G-1>C-3":"plan","G-1>C-6":"rear",
  "C-6>C-7":"crossing","C-6>C-2":"limits","C-6>C-3":"plan"};

// C-3 callouts open the C-4 views. Each C-4 title returns to the grading plan.
const sectionViews = {
  A: [1.0, 16.0, 26.95, 23.32],
  B: [1.0, 9.06, 28.65, 16.0],
  C: [12.77, 5.1, 26.3, 9.1],
  1: [0.85, 0.8, 12.65, 9.05],
  2: [12.77, 0.8, 31.99, 5.12],
  plan: [1.4, 2.25, 15.42, 21.4],
};
function sectionLinks(page) {
  const out = [];
  const link = (to, name, rect) =>
    out.push({
      at: rect,
      to,
      view: sectionViews[name],
      title: name === "plan" ? "C-3 Grading plan" : "C-4 View " + name,
    });
  if (page === 3) {
    for (const [view, x, y] of [
      ["A", 2.12, 12.84],
      ["A", 14.82, 12.84],
      ["B", 8.72, 2.73],
      ["B", 8.72, 20.74],
      ["C", 2.12, 7.84],
      ["C", 14.82, 7.84],
      ["2", 6.72, 3.04],
      ["2", 6.72, 9.24],
    ])
      link(4, view, [x - 0.32, y - 0.32, x + 0.32, y + 0.32]);
    link(4, "A", [10.01 - 0.58, 13.27 - 0.1, 10.01 + 0.58, 13.27 + 0.1]);
  }
  if (page === 4) {
    link(4, "1", [6.08, 17.84, 7.38, 18.11]);
    for (const [x, y, w] of [
      [1.63, 16.545, 8.04],
      [1.63, 9.585, 10.05],
      [1.51, 1.34, 10.6],
      [13.4, 5.551, 7.94],
      [13.4, 1.248, 8.81],
    ])
      link(3, "plan", [x - 0.44, y - 0.42, x + w, y + 0.42]);
  }
  return out;
}

// Civil zoom callouts: page, center, window and size.
const civilCallouts = [
  ...[2.12, 14.82].map((x) => [3, x, 16.69, "D"]),
  ...[8.84, 18.84].map((y) => [3, 12.58, y, "E", 0.54, 0.53]),
  ...[1.115, 20.425].map((x) => [6, x, 5.055, "D"]),
  ...[2.19, 10.805].map((y) => [6, 18.895, y, "E", 0.51, 0.51]),
  [7, 15.945, 20.08, "F"],
  [7, 15.49, 16.195, "F"],
  ...[[2.8, "drain"], [14.14, "padNorth"]].flatMap(([x, view]) => [
    [3, x, 12.09, view, 1.61, 0.405],
    [3, x, 13.86, "rear", 1.43, 0.39],
  ]),
  ...[3.14, 13.8].map((x) => [3, x, 5.29, "ditch", 1.1, 0.38]),
  [0, 11.55, 12.79, "plan", 1.16, 0.19],
  [0, 7.21, 12.79, "floor", 1.57, 0.19],
  [0, 9.29, 12.79, "east", 2.34, 0.19],
  [1, 21.56, 14.97, "plan", 0.36, 0.192],
  [2, 15.404, 14.749, "yard", 1.46, 0.417],
  [2, 14.041, 16.491, "site", 0.899, 0.899],
  [2, 10.05, 17.12, "rear", 1.71, 0.221],
  [2, 9.12, 12.46, "floor", 1.89, 0.21],
  [2, 2.31, 14.04, "profiles", 0.38, 0.16],
  [2, 2.98, 14.04, "rear", 0.38, 0.16],
  [2, 15.158, 5.746, "road", 1.85, 0.39],
  [2, 26.693, 14.732, "earth", 0.39, 0.19],
  [2, 15.316, 11.738, "check", 0.39, 0.19],
  [2, 25.18, 14.187, "floor", 0.41, 0.195],
  [2, 27.73, 14.187, "plan", 0.39, 0.195],
  [2, 26.644, 13.641, "drive", 0.41, 0.198],
  [2, 28.37, 13.641, "road", 0.41, 0.197],
  [2, 27.421, 5.773, "plan", 0.42, 0.195],
  [2, 28.747, 5.773, "road", 0.42, 0.195],
  [2, 19.919, 16.078, "rear", 0.41, 0.19],
  [3, 7.67, 13.19, "floor", 0.83, 0.23],
  [3, 10.01, 12.142, "earth", 1.23, 0.21],
  [3, 8.47, 17.418, "D", 2.48, 0.22],
  [3, 13.62, 4.54, "road", 1.83, 0.4],
  [3, 6.44, 20.264, "rear", 1.12, 0.212],
  [3, 18.64, 4.43, "rear", 0.415, 0.2],
  [3, 26.88, 4.68, "ditch", 0.42, 0.2],
  [4, 16.34, 16.27, "check", 0.422, 0.2],
  [4, 24.88, 11.97, "rear", 1.42, 0.23],
  [4, 4.31, 7.073, "profiles", 1.04, 0.201],
  [4, 4.18, 2.21, "earth", 0.39, 0.187],
  [4, 4.84, 2.21, "f2", 0.492, 0.187],
  [4, 24.14, 2.57, "F", 1.62, 0.218],
  [4, 31.412, 3.96, "F", 0.42, 0.207],
  [5, 6.41, 21.014, "pad", 1.1, 0.201],
  [5, 6.2, 3.72, "plan", 10.32, 0.86],
  [5, 29.31, 7.454, "footings", 0.411, 0.18],
  [5, 30.07, 7.454, "mats", 0.494, 0.18],
  [5, 28.123, 2.075, "watch", 0.436, 0.18],
  [3, 25.46, 20.56, "pad", 0.39, 0.19],
  [7, 26.809, 5.988, "response", 0.41, 0.18],
  [5, 13.25, 1.395, "drain", 0.401, 0.185],
  [6, 5.5, 17.37, "plan", 9, 0.831],
  [6, 5.5, 11.61, "plan", 9, 0.812],
  [6, 5.57, 1.407, "plan", 9.12, 0.815],
  [7, 6.42, 14.29, "plan", 10.77, 0.843],
  [7, 6.4, 9.123, "road", 10.76, 0.848],
  [7, 5.25, 1.388, "road", 8.44, 0.852],
];
function civilLinks(page) {
  return civilCallouts
    .filter(([index]) => index === page)
    .map(([index, x, y, name, w = 0.6, h = 0.6]) => {
      const [to, l, b, r, t, description] = referenceWindows[name];
      const rect = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      assert.ok(l >= 0 && r <= 36 && t <= 24 && b >= 0);
      assert.ok(rect[0] >= 0 && rect[2] < 32.8 && rect[1] > 0 && rect[3] < 24);
      return {
        at: rect,
        to,
        view: [l, b, r, t],
        title: register[to][0] + "   " + description,
        civil: { page: index, rect, to, view: name },
      };
    });
}

// A link from a sheet reference: a detail's panel, a civil window, a table or the whole sheet.
function reference(sender, dest, number, rect, bearingTable = false) {
  const idx = pageOf(dest);
  const tieTable = dest === "S-8" && !number && bearingTable;
  const region = referenceWindows[zoom[sender + ">" + dest]];
  if (region) assert.equal(region[0], idx);
  const box = region
    ? region.slice(1, 5)
    : tieTable
      ? [21.64, 0.75, 32.26, 12.34]
      : bearingTable
        ? [21.65, 0.75, 32.31, 7.23]
        : number
          ? (servicePanels[dest] ?? panels[dest])[number - 1]
          : null;
  assert.ok(!number || box, [sender, dest, number].join(" "));
  return {
    at: rect,
    to: idx,
    view: box ?? undefined,
    title: tieTable
      ? "S-8   Tie forces and porch uplift"
      : bearingTable
        ? "S-7   Bearing demands and support movement"
        : (number ? number + " / " : "") + dest + "  " + register[idx][1],
    set: { src: sender, dst: dest, number, rect, box, bearingTable },
  };
}

function setLinks(id) {
  const out = [];
  const entry = (...args) => out.push(reference(...args));
  for (const { sheet, number, dest, x, y, wd, ht } of tags)
    if (sheet === id) entry(sheet, dest, number, [x - wd / 2, y - ht / 2, x + wd / 2, y + ht / 2]);
  for (const { sheet, num, title, x, y, w } of viewTitles) {
    if (sheet !== id) continue;
    const [t, a] = returns[sheet][num - 1].split(".").map(Number);
    const bounds = panels[sheet][num - 1];
    assert.ok(x >= bounds[0] && x < bounds[2] && y >= bounds[1] && y < bounds[3], title);
    entry(sheet, "S-" + t, a ?? 0, [x - 0.437, y - 0.43, x + w, y + 0.434]);
  }
  if (id === "B-1") {
    entry("B-1", "S-6", 6, [10.35, 20.74, 12.84, 21.416]);
    entry("B-1", "B-5", 0, [26.12, 19.37, 32.14, 22.947]);
    for (let i = 0; i < 5; i++)
      entry("B-1", "B-" + (i + 2), 0, [26.145, 5.297 - 0.33 * (i + 1), 32.185, 5.297 - 0.33 * i]);
  }
  if (id === "B-5" || id === "B-6") {
    entry(id, id === "B-6" ? "S-8" : "S-5", id === "B-6" ? 2 : 1, [27.13, 2.394, 32.05, 3.09]);
    entry(id, "S-3", 1, [27.12, 9.816, 32.07, 11.66]);
    entry(id, "S-3", 1, [27.12, 20.17, 32.07, 22.93]);
  }
  for (const [src, dest, x, y, w] of [
    ["M-1", "S-11", 1.22, 1.247, 8.56],
    ["E-1", "B-1", 1.256, 7.887, 7.385],
    ["E-1", "B-1", 17.267, 7.887, 7.385],
    ["P-1", "S-11", 1.256, 7.887, 7.385],
    ["P-1", "S-11", 17.267, 7.887, 7.385],
  ])
    if (src === id) entry(src, dest, 0, [x - 0.4, y - 0.408, x + w, y + 0.404]);
  return out;
}

/** Every link on a sheet, in the order the PDF lists them. */
export function sheetLinks(id) {
  const page = pageOf(id);
  const out = [...sectionLinks(page)];
  for (let j = 0; j < sheets.length; j++) {
    const y = indexY(j);
    out.push({ at: [32.93, y - indexStep / 2, 35.65, y + indexStep / 2], to: j });
  }
  if (page === 0) {
    assert.equal(coverRows.length, sheets.length);
    coverRows.forEach((rect, to) => out.push({ at: rect, to }));
  }
  out.push(...civilLinks(page), ...setLinks(id));
  // A printed reference already covered by a tag, a title or a civil window gets no second link.
  const overlaps = ([l, b, r, t], [x, y, u, v]) =>
    Math.max(l, x) + 0.005 < Math.min(r, u) && Math.max(b, y) + 0.008 < Math.min(t, v);
  const reserved = out.map((link) => link.at);
  for (const [sender, dest, num, box, label] of textReferences) {
    if (sender !== id || reserved.some((r) => overlaps(r, box))) continue;
    const useTable =
      !num &&
      ["S-7", "S-8"].includes(dest) &&
      /SEAT|MOVEMENT|BEARING|UPLIFT|PLY LOAD|TIE|SHEAR|FORCES/.test(label);
    out.push(reference(sender, dest, num, box, useTable));
    reserved.push(box);
  }
  return out;
}

const options = ({ to, view, title }) => ({
  layout: sheets[to],
  ...(view && { view }),
  ...(title !== undefined && { title }),
});

/** Draws the links of the sheet `id` with sheet.link. Call it last in the layout's draw. */
export function linkSheet(sheet, id) {
  for (const link of sheetLinks(id)) sheet.link(link.at, options(link));
}

/**
 * Checks that each sheet drew all of its links, with every structural tag and view title drawn
 * first, and returns the link map for checks/navigation.json.
 */
export function checkLinks(drawing) {
  assert.deepEqual(
    drawing.layouts.map((layout) => layout.name),
    sheets,
  );
  assert.equal(viewTitles.length, Object.values(panels).flat().length);
  const navigation = { set: [], civil: [] };
  for (const layout of drawing.layouts) {
    const links = sheetLinks(layout.name);
    assert.deepEqual(
      layout.links ?? [],
      links.map((link) => ({ at: link.at, ...options(link) })),
      "Draw the links of " + layout.name + " last",
    );
    for (const link of links) {
      if (link.set) navigation.set.push(link.set);
      if (link.civil) navigation.civil.push(link.civil);
    }
  }
  return navigation;
}
