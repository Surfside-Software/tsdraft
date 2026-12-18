import { elevations } from "./bath-elevations.mts";
import { type Sheet } from "tsdraft";
import { d, inch } from "./draft.mts";
import { border, plot } from "./sheet.mts";
import { label, project, notes, table } from "./details.mts";
import { bath } from "./baths.mts";
import { linkSheet } from "../../links.mjs";

function primary(sheet: Sheet) {
  const a = project(sheet, "bath-primary", [2.35, 10.96], [41.8125, 10.8125, 56, 22.1875], 12);
  const { west, east, south, north, lavLeft, wcX } = bath.primary;
  a.dx([west, lavLeft, east], 22.1875, 22.83);
  a.dx([42.1875, 44.1875, 47.8125], south, 10.2);
  a.dx([west, west + 4, wcX, east], south, 10.2);
  a.dy([south, 12.4375, 16.8125], 42.1875, 41.11);
  a.dy([south, 14.75, 17.25, north], east, 56.68);
  a.dy([south, south + 5], west + 4, 52.75);
  a.dy([south + 5, north - 1.75], [51.72, 51.72], 51.35);
  a.dx([west, west + 2.5], [16.1875, 16.1875], 16.89);
  a.lead("OPEN TOWEL SHELVES", [46.88, 21.54], [48.68, 21.1]);
  a.lead('34" POCKET DOOR\n29" MIN. CLEAR', [46.88, 19.77], [48.01, 19.1]);
  a.lead('32" POCKET DOOR', [44.94, 18.33], [45.24, 17.02]);
  a.lead('24" DEEP\nHANGING', [45.11, 15.9], [44.17, 15.22]);
  a.lead('15" SHELVES', [45.44, 13.36], [44.99, 12.46]);
  a.lead('24" TOWEL BAR', [54.47, 18.57], [54.85, 19.05]);
  a.lead('FIXED GLASS\n18" RETURN', [53.38, 17.12], [51.93, 16.17]);
  a.name(45.85, 14.49, "W.I.C.");
  a.name(50.14, 14.82, "SHOWER");
  a.name(49.67, 18.37, "BATH 1");
  label("B-3", 1, "PRIMARY BATH & WALK-IN CLOSET", 1.34, 9.75, 8.27, 12);
}
function hall(sheet: Sheet) {
  const a = project(sheet, "bath-hall", [21.13, 12.09], [0, 13.8125, 9.1875, 22.1875], 12, {
    freeze: ["A-SYM"],
  });
  const { west, east, south, north, wcX, lavLeft } = bath.hall;
  a.dx([west, west + inch(32), wcX, east], north, 22.86);
  a.dx([west, east], north, 23.54);
  a.dx([west, lavLeft, east], south, 13.13);
  a.dy([south, 16.125, 16.125 + inch(32), north], east, 9.88);
  a.dy([south, north], east, 10.54);
  a.dy([south + 1.75, north - inch(28.5)], wcX, 6.98);
  a.lead('28" WIDE\nLINEN TOWER', [-0.57, 21.42], [1.12, 20.86]);
  a.lead("OBSCURE GLASS\nHIGH SILL", [-0.57, 18.44], [0.24, 17.75]);
  a.lead('60" X 32"\nALCOVE TUB', [-0.57, 15.31], [1.17, 15.81]);
  a.lead("TUB APRON", [4.03, 18.54], [3.67, 18.18]);
  a.name(2.26, 20.56, "LINEN");
  a.name(4.69, 17.32, "BATH 2");
  label("B-3", 2, "HALL BATH", 19.08, 9.75, 6.62, 12);
}
function bathData() {
  const x = 26.0,
    w = 6.07;
  const b = table(
    x,
    8.92,
    [2.71, 1.68, 1.68],
    "FIXTURE SCHEDULE",
    ["ITEM", "BATH 1", "BATH 2"],
    [
      ["VANITY TOP", '72" X 21"', '60" X 21"'],
      ["LAVATORY", '(2) 20"', '(1) 20"'],
      ["WATER CLOSET", "ELONGATED", "ELONGATED"],
      ["SHOWER / TUB", '48" X 60"', '60" X 32"'],
      ["POCKET OPENING", '34"', '32"'],
    ],
    0.397,
  );
  notes(x, b - 0.32, w, "BATHROOM NOTES", [
    [
      "BATH 1   /   FBC-R R320.1.1. KEEP 29 IN. CLEAR AT FULL RETRACTION, INCLUDING STOPS AND PULL.",
      0.71,
    ],
    [
      "KEEP PIPING AND MOUNTING SCREWS CLEAR OF DOOR POCKETS. USE A FREESTANDING PAPER HOLDER IN BATH 2.",
      0.8,
    ],
    [
      "VERIFY SLAB RECESS, WATERPROOFING, DRAIN LOCATION, THRESHOLD AND FINISHED FLOOR SLOPES AS A SYSTEM.",
      0.8,
    ],
    [
      "COORDINATE SAFETY GLAZING AT THE TUB AND SHOWER. USE OBSCURE GLASS AT BOTH BATHROOM WINDOWS.",
      0.8,
    ],
    [
      "CENTER MIRRORS AND LIGHTS ON LAVATORIES. SET LIGHTS AT 90 IN. SEE E-1.",
      0.8,
    ],
  ]);
}
d.layout("BATHROOMS", plot, (sheet) => {
  border("B-3", "BATHROOMS", "& CLOSET");
  primary(sheet);
  hall(sheet);
  bathData();
  elevations(sheet);
  linkSheet(sheet, "B-3");
});
