import { elevations } from "./kitchen-elevations.mts";
import { type Sheet } from "tsdraft";
import { d } from "./draft.mts";
import { border, plot } from "./sheet.mts";
import { project, label, table, notes } from "./details.mts";
import U from "../../services/basis.json" with { type:"json" };
import { k } from "./kitchen.mts";
import { linkSheet } from "../../links.mjs";

function kitchenPlan(sheet: Sheet) {
  const a = project(sheet, "kitchen-enlarged", [3.44, 9.57], [13.8125, 20.5, 42.1875, 36.17], 16, {
    equipment: true,
  });
  // Horizontal control from the finished wall to the tall cabinet and utility partitions.
  a.dx([k.west, 20, 26, k.topEnd, 33.8125, k.pantryRight], 36, 36.92);
  a.dx([k.west, 33.8125], 36, 37.77);

  a.dy([22.1875, 28, 35], 41.8125, 42.97);
  // Counter-to-counter dimensions, recorded separately from equipment projections.
  const island = k.island;
  a.dx([k.edge, island.x], [25.23, island.y], 24.36);
  a.dx([island.x, island.x + island.w], island.y, 23.0);
  a.dx([island.x + island.w, 33.8125], [27.23, 27.23], 27.56);
  a.dy([island.y, island.y + island.h, k.north], [20.5, 20.5, 19.72], 19.17);
  a.dy([island.y + island.h, 30.75], [24.5, 24.5], 23.78);
  const h=U.heater;
  a.dx([k.pantryLeft,h.x-1.25,h.x+1.25],[k.pantryLow,h.y-1.25,h.y-1.25],21.43);
  a.lead('36" REFRIGERATOR\nIN 39" BAY', [13.02, 21.56], [14.28, 22.18]);
  a.lead('36" RANGE\nHOOD ABOVE', [13.02, 26.67], [14.28, 27.61]);
  a.lead('12" DEEP\nWALL CABINETS', [13.02, 31.26], [15.19, 32.36]);
  a.lead('SERVICE CHASE',[18.771,31.807],[18.997,34.458333333333336]);
  a.lead('33" SINK\nCENTER ON GLASS', [22.99, 31.78], [23.5, 33.17]);
  a.lead("OPEN D.W.\nDOOR", [27.85, 29.8], [26.5, 30.75]);
  a.lead('15" OVERHANG\nSEE 4 / B-2', [24.25, 27.43], [23.27, 25.43]);
  a.lead('15" SHELVES', [36.1, 25.43], [35.04, 26.59]);
  a.lead("VR", [37.61,27.334], [37.249,27.268]);
  a.lead("FS1", [37.405,26.074], [U.sink[0]-1/3,U.sink[1]]);
  a.lead("PAN AND BASE\nSEE P-1", [37.57, 24.37], [39.15, 23.73]);
  a.lead('15" DEEP BROOM\nCABINET', [38.22, 30.17], [39.29, 29.45]);
  a.dy([k.laundryLow + k.broomDepth, k.utilityFace], [41.26, 41.26], 40.86);
  a.lead("UTILITY SINK", [39.452, 31.62], [39.99, 32.98]);
  a.name(22.173, 27.461, "ISLAND");
  a.name(36.68, 31.02, "LAUNDRY");
  a.name(35.64, 23.64, "PANTRY");
  label("B-2", 1, "KITCHEN, PANTRY & LAUNDRY", 1.33, 8.31, 7.95, 16);
}
function kitchenData() {
  const x = 26.04,
    w = 6.01;
  const bot = table(
    x,
    22.82,
    [2.81, 1.43, 1.77],
    "APPLIANCE LAYOUT",
    ["ITEM", "WIDTH", "LOCATION"],
    [
      ["FRENCH DOOR REFRIGERATOR", '36"', "SOUTH"],
      ["SLIDE-IN RANGE", '36"', "SOUTH"],
      ["EXHAUST HOOD", '36"', "SOUTH"],
      ["SINGLE BOWL SINK", '33"', "WEST"],
      ["DISHWASHER", '24"', "WEST"],
      [k.washer < k.dryer ? "WASHER  /  DRYER" : "DRYER  /  WASHER", '27" EA.', "S TO N"],
    ],
    0.396,
  );
  const clr = table(
    x,
    bot - 0.33,
    [3.09, 1.31, 1.61],
    "CLEARANCES",
    ["FROM ISLAND TO", "DISTANCE", "BASIS"],
    [
      ["RANGE SIDE COUNTER", '50 1/4"', "TOP EDGE"],
      ["RANGE HANDLE", '46 3/4"', "CLOSED"],
      ["SINK SIDE COUNTER", '55 1/2"', "TOP EDGE"],
      ["DISHWASHER DOOR", '30"', "OPEN"],
      ["PANTRY PARTITION", '51 3/4"', "WALL FACE"],
    ],
    0.396,
  );
  notes(x, clr - 0.33, w, "KITCHEN NOTES", [
    [
      "DIMENSIONS ON THIS SHEET ARE TO FINISHED FACES, COUNTERTOP EDGES AND OPENING LIMITS AS SHOWN.",
      0.64,
    ],
    [
      "DASHED LINES IN THE AISLES INDICATE OPEN APPLIANCES. CHECK THE SELECTED DOOR SWINGS AND HANDLE PROJECTIONS BEFORE ORDERING CABINETS.",
      0.8,
    ],
    [
      "LOCATE THE DISHWASHER TO THE RIGHT OF THE SINK. RESERVE THE 24 INCH BASE TO THE LEFT FOR A WASTE AND RECYCLING PULL-OUT.",
      0.77,
    ],
    [
      "CENTER THE HOOD ON THE RANGE. VERIFY CABINET CLEARANCES, DUCT ROUTING AND MAKEUP AIR WITH THE SELECTED EQUIPMENT.",
      0.79,
    ],
    ["KEEP A 30 IN. PATH TO WH1. SET TOP SHELF AT 72 IN. SEE M-1.", 0.62],
    ["VENTLESS DRYER. KEEP 3 1/2 INCHES FOR HOOKUPS. SEE M-1, E-1 AND P-1.", 0.57],
    [
      "9 FOOT CEILINGS. SEE E-1. CENTER THREE FLUSH OUTLETS ON DRAWER BANKS AND TOP DEPTH. KEEP RAILS BETWEEN BOXES.",
      0.8,
    ],
    [
      'SEE 4 / B-2. LIMIT EACH CLOSED UNIT TO 4" DIAMETER BY 8" DEEP. VERIFY THE LISTED PRODUCT AND COUNTER CUTOUT BEFORE FABRICATION.',
      0.71,
    ],
    [
      'USE SHALLOW TOP DRAWERS. ROUTE WIRING BEHIND LOWER DRAWERS TO THE CENTER BASE. VERIFY SLIDE TRAVEL, SUPPORT SPACING AND SERVICE ACCESS.',
      0.74,
    ],
  ]);
}
d.layout("KITCHEN AND UTILITY", plot, (sheet) => {
  border("B-2", "KITCHEN", "& UTILITY");
  kitchenPlan(sheet);
  kitchenData();
  elevations(sheet);
  linkSheet(sheet, "B-2");
});
