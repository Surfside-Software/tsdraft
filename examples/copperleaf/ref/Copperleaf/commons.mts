import {
  layer,
  line,
  box,
  soft,
  disk,
  txt,
  put,
  block,
  ink,
  mid,
  bronze,
  oak,
  white,
  bone,
  sand,
  pale,
  sea,
  sage,
  fog,
  paper,
  type RGB,
} from "./draft.mts";
import U from "../../services/basis.json" with {type:"json"};
import lines from "../../services/risers.json" with {type:"json"};
const ent=U.waterEntry;
const [a,b,c,e]=lines.chases.HB1;
block("HOSE RISER",()=>{
 box(0,0,c-a,e-b,mid,white,.25);
 line(0,0,c-a,e-b,mid,.15);line(0,e-b,c-a,0,mid,.15);
});
layer("A-CASE",()=>put("HOSE RISER",a,b,0,1,"hb1-chase"));
block("MAIN VALVE CHASE",()=>{
 box(-ent.width/2,0,ent.width,ent.depth,mid,white,.25);
 line(-ent.width/2,.04,ent.width/2,ent.depth-.06,mid,.15);
 line(ent.width/2,.04,-ent.width/2,ent.depth-.06,mid,.15);
 line(-ent.width/2,ent.depth-.062,ent.width/2,ent.depth-.062,ink,.25);
});
layer("A-CASE",()=>put("MAIN VALVE CHASE",ent.x,ent.face,0,1,"main-valve-chase"));
block("Cab", () => {
  box(-1, 0, 2, 1.83, mid, sand);
  line(-0.86, 0.14, 0.86, 1.69, bronze, 0.13);
  line(-0.86, 1.69, 0.86, 0.14, bronze, 0.13);
});
layer("A-CASE", () => {
  // Hearth, log grate and built-in bookcases.
  const a=U.casework;
  for (const y of a.starts) {
    const face=a.x+a.depth, edge=face-a.boxDepth/12;
    box(a.x,y,a.depth,a.length,mid,oak);
    for (let i = 1; i < 16; i++)
      line(14.44 + 0.16 * Math.cos(i), y + i * 0.21, Math.abs(i*.21-a.length/2)<a.stile/24?edge:15.46, y + i * 0.21, bronze, 0.15);
    box(edge,y+a.length/2-a.stile/24,a.boxDepth/12,a.stile/12,ink,pale,.25);
  }
  box(14.2, 4.7, 2.26, 5.85, ink, sea, 0.35);
  box(16.46, 4.7, 1.16, 5.85, mid, pale);
  box(15.07, 5.69, 1.39, 3.87, ink, ink);
  for (let j = 0; j < 11; j++) line(15.46, 5.87 + j * 0.344, 16.23, 5.87 + j * 0.344, oak, 0.18);
});

// Furniture blocks are centered on their insertion points. Beds have the head at local north.
export const furniturePen: RGB = [136, 136, 136];
export function rug(x: number, y: number, w: number, h: number) {
  box(x, y, w, h, fog, pale, 0.13);
  box(x + 0.21, y + 0.21, w - 0.42, h - 0.42, sage, undefined, 0.13);
  for (let i = 0.36; i < w - 0.25; i += 0.34)
    for (const edge of [y, y + h])
      line(x + i, edge, x + i, edge + (edge === y ? -0.16 : 0.16), sage, 0.13);
}
block("Plant", () => {
  disk(0, 0, 0.73, sand, bronze, 0.25);
  disk(0, 0, 0.6, bronze);
  put("Fern", 0, 0, 20, 1.15);
});
block("Chair", () => {
  soft(-0.82, -0.8, 1.64, 1.55, 0.19, furniturePen, white);
  soft(-0.86, 0.49, 1.72, 0.31, 0.12, bronze, oak);
});
block("Club", () => {
  soft(-1.36, -1.35, 2.72, 2.7, 0.31, furniturePen, sea, 0.25);
  soft(-1.08, -1.31, 2.16, 2.12, 0.23, furniturePen, white);
  soft(-1.24, 0.7, 2.48, 0.57, 0.22, furniturePen, pale);
  soft(-0.64, 0.27, 1.28, 0.59, 0.14, bronze, oak);
});
block("Settee", () => {
  soft(-3.65, -1.48, 7.3, 2.96, 0.29, furniturePen, sea, 0.3);
  for (let j = -1; j <= 1; j++) {
    soft(2.16 * j - 1.06, -1.44, 2.12, 2.26, 0.17, furniturePen, white);
    soft(2.16 * j - 1.07, 0.84, 2.14, 0.56, 0.14, furniturePen, pale);
  }
  for (const side of [-1, 1]) soft(side * 2.8 - 0.32, -0.68, 0.64, 1.3, 0.18, bronze, oak);
});
import building from "../../structure/basis.json" with {type:"json"};
const suspension=building.suspension;
const xc=(suspension.pairs[0]+suspension.pairs[1])/2;
const yc=(suspension.rows[0]+suspension.rows[1])/2;
block("Swing", () => {
  soft(-3.46, -1.53, 6.92, 3.06, 0.21, furniturePen, oak, 0.35);
  for (let i = -1; i <= 1; i++) soft(2.11 * i - 1.03, -1.44, 2.06, 2.44, 0.18, furniturePen, bone);
  for (const i of [-1, 1]) {
    soft(i * 2.72 - 0.32, -0.84, 0.64, 1.68, 0.17, furniturePen, sea);
    // Rotated through 90 degrees in the plan, so these points land
    // directly below the four bottom-chord hanger positions.
    for (const u of suspension.pairs) {
      const row=suspension.rows[(i+1)/2] - yc;
      disk(row, xc-u, 0.104, ink);
      disk(row, xc-u, 0.041, white);
    }
    soft(i * 1.52 - 1.48, 0.79, 2.96, 0.56, 0.17, furniturePen, pale);
  }
});
block("Table8", () => {
  for (let i = -1; i <= 1; i++) {
    put("Chair", i * 2.42, 2.35);
    put("Chair", i * 2.42, -2.35, 180);
  }
  for (const i of [-1, 1]) put("Chair", i * 4.58, 0, -90 * i);
  soft(-4, -1.79, 8, 3.58, 0.19, bronze, oak, 0.3);
  for (let i = -1; i <= 1; i++)
    for (const j of [-1, 1]) {
      disk(i * 2.42, j * 1.12, 0.445, bone, bronze, 0.15);
      disk(i * 2.42, j * 1.12, 0.326, white, bronze, 0.13);
    }
  disk(0, 0, 0.44, white);
  put("Fern", 0, 0, 0, 0.57);
});
block("Books", () => {
  box(-0.68, -0.48, 0.91, 0.96, furniturePen, sea);
  box(-0.48, -0.35, 0.96, 0.89, furniturePen, white);
  line(-0.34, -0.35, -0.34, 0.54, furniturePen, 0.13);
  line(-0.17, 0.23, 0.27, 0.23, bronze, 0.18);
  disk(0.92, -0.07, 0.22, white, bronze);
  disk(0.92, -0.07, 0.15, bronze);
});
layer("A-FURN", () => {
  // Study with a writing desk, window seat and book wall.
  // 48 in. desk. Leave a clear approach to the valve in the east corner.
  const edge=ent.face+ent.depth+ent.clear;
  block("STUDY DESK",()=>box(0,0,2.26,4,furniturePen,oak));
  put("STUDY DESK",52.74,edge,0,1,"study-desk");
  put("Chair", 52.11, 6.162, 90,1,"study-chair");
  box(53.1, 5.33, 1.14, 1.65, furniturePen, white);
  line(54.08, 5.33, 54.08, 6.98, ink, 0.35);
  put("Books", 53.78, 7.911, -90, 0.57);
  box(46, 1, 6, 1.82, furniturePen, oak);
  for (const x of [46.08, 49.04]) soft(x, 1.13, 2.88, 1.58, 0.17, furniturePen, white);
  put("Plant", 43.34, 2.037, 0,.736,"study-green");
  put("Club", 44.99, 4.51, 133);
  for (let i = 0; i < 4; i++) put("Cab", 46.96 + 2 * i, 10.81, 180);
  // Furniture held clear of the straight run from front entry to kitchen.
  rug(26.69, 4.966, 4.14, 4.324);
  box(9.2, 14.2, 1.62, 1.65, furniturePen, oak);
  box(9.2, 20.15, 1.62, 1.65, furniturePen, oak);
  for (const y of [15.03, 20.96]) txt(10.01, y, "LIN.", paper(3 / 32), mid);
  rug(17.95, 3.31, 7.24, 8.68);
  put("Settee", 24.17, 7.65, -90);
  soft(19.28, 5.42, 1.97, 4.46, 0.44, bronze, oak, 0.25);
  put("Books", 20.26, 7.9, 90);
  put("Club", 19.775, 2.952, 164,1,"living-east");
  put("Club", 19.775, 13.08, 16,1,"living-west");
  for (const y of [2.9, 12.4]) {
    disk(23.87, y, 0.88, oak);
    disk(23.87, y, 0.67, bone);
  }
  put("Table8", 34.5, 8.52, 90);
  box(40.46, 1.32, 1.32, 5.42, bronze, oak);
  put("Fern", 40.94, 2.23, 0, 0.69);
  put("Plant", 31.627, 2.101, 0, .739,"foyer-green");

  // Outdoor rooms leave the middle of the deck free.
  rug(4.41, -9.48, 10.57, 7.2);
  put("Swing", xc, yc, 90, 1, "porch-swing");
  // Leave the north leaf of E1 and the turn to the front steps clear.
  put("Club", 13.5, -2.43, -66,1,"porch-c1");
  put("Club", 13.5, -9.25, -114,1,"porch-c2");
  for (const x of [1.89, 21.98, 34.02, 53.95]) put("Plant", x, -9.92, 0, 0.77);
  put("Table8", 42.17, -7.0);
  put("Club", 52.19, -3.86, -52);
  put("Club", 52.19, -7.97, -128);
  disk(50.59, -5.89, 0.86, oak, bronze);
  put("Fern", 50.59, -5.89, 0, 0.63);
  for (const x of [17.5, 37.4]) put("Plant", x, -1.49, 0, 0.8);
});
