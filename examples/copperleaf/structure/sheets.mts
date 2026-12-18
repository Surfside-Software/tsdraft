import { foundationCuts } from "./footings.mts";
import { lateral } from "./lateral.mts";
import { supports } from "./supports.mts";
import { pairs } from "./pairs.mts";
import { details } from "./details.mts";
import { foundation, masonry, framing } from "./plans.mts";
import { d, layer, plot, border, type Sheet } from "./drawing.mts";
import { sections } from "./sections.mts";
import { criteria } from "./criteria.mts";
import { linkSheet } from "../links.mjs";
for (const [i, [title, sub, draw]] of (
  [
    ["ROOF PLAN", "& CRITERIA", criteria],
    ["FOUNDATION", "& SLAB PLAN", foundation],
    ["MASONRY PLAN", "& LINTELS", masonry],
    ["ROOF FRAMING", "& REACTIONS", framing],
    ["STRUCTURAL", "SECTIONS", sections],
    ["CONNECTIONS", "& DETAILS", details],
    ["PAIRED TRUSSES", "& BEARINGS", pairs],
    ["END WALLS", "& SUPPORTS", supports],
    ["LATERAL FRAMING", "& COLLECTORS", lateral],
    ["FOUNDATION", "DETAILS", foundationCuts],
  ] as const
).entries()) {
  const id = "S-" + (i + 1);
  d.layout(id, plot, (s) => {
    border(id, title, sub);
    layer("S-ANNO", () => draw(s));
    linkSheet(s, id);
  });
}
