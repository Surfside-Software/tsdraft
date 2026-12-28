import {
  d,
  layer,
  line,
  box,
  disk,
  loop,
  put,
  block,
  ink,
  mid,
  white,
  sage,
  bronze,
  sea,
  oak,
  type RGB,
  type Point,
} from "./draft.mts";
import { exteriorCuts, porchPiers, type Face } from "./plan.mts";

// Plan coordinates in feet. +X north, +Y west, +Z up. Orthographic
// projection onto the viewer's right and up axes discards depth only.
export const faces: Face[] = ["EAST", "WEST", "NORTH", "SOUTH"];
export const origin = (face: Face): Point => [200 + 100 * faces.indexOf(face), 0];
export const endView = (f: Face) => f === "NORTH" || f === "SOUTH";
function projectXYZ(f: Face, x: number, y: number, z: number): Point {
  return [{ EAST: x, WEST: 56 - x, NORTH: y + 12, SOUTH: 36 - y }[f], z];
}
import basis from "../../structure/basis.json" with { type: "json" };
export function openingsFor(f: Face) {
  const side = endView(f);
  const u = (t: number) => projectXYZ(f, side ? 0 : t, side ? t : 0, 0)[0];
  return exteriorCuts
    .filter((c) => c.face === f)
    .map(({ a, b, kind, reverse }, i) => {
      const row = basis.openings[f][i],
        room = String(row[2]),
        door = kind === "door",
        obscure = room.startsWith("BATH");
      const sill = Number(row[3]) / 12,
        head = Number(row[4]) / 12;
      return {
        room,
        door,
        obscure,
        sill,
        head,
        left: Math.min(u(a), u(b)),
        width: Math.abs(u(b) - u(a)),
        hingeLeft: u(reverse ? b : a) < u(reverse ? a : b),
      };
    })
    .sort((a, b) => a.left - b.left);
}
import services from "../../services/results.json" with {type:"json"};
const {assumptions:U,attic,holes}=services;
export const roof = basis.roof;
const { ridge, pitch, clip, half, over, dormerZ, dormerY, shed, entryZ, entryY } = roof;
const eave = ridge - half * pitch,
  hip = ridge - clip,
  cut = clip / pitch;
const below = (y: number) => ridge - Math.abs(12 - y) * pitch;
const valley = (ridge - 12 * pitch - dormerZ + dormerY * shed) / (shed - pitch);
const joinZ = below(valley);
const rect = (
  x: number,
  z: number,
  w: number,
  h: number,
  fill: RGB = white,
  lw = 0.25,
  edge: RGB = ink,
) => box(x, z, w, h, edge, fill, lw);
function shape(p: Point[], fill: RGB = white, lw = 0.35) {
  loop(p, ink, fill, lw);
}
function courses(
  a: number,
  b: number,
  z: number,
  top: number,
  pitch: number,
  material: "roof" | "lap" | "brick",
  inset = (h: number) => 0,
) {
  const seam = material === "roof" ? 3 : material === "brick" ? 0.73 : 0;
  for (let i = 1; z + i * pitch < top - 0.015; i++) {
    const h = z + i * pitch,
      m = inset(h);
    line(
      a + m,
      h,
      b - m,
      h,
      material === "brick" ? bronze : sage,
      material === "roof" ? 0.13 : 0.09,
    );
    if (seam)
      for (let j = a + seam * (i % 2 ? 0.5 : 1); j < b - m - 0.02; j += seam)
        if (j > a + m + 0.02) line(j, h - pitch, j, h, sage, 0.09);
  }
}
function stack(a: number, b: number, z = 15) {
  rect(a, z, b - a, 23.1 - z, oak, 0.4);
  courses(a, b, z, 23.1, 0.265, "brick");
  rect(a - 0.12, 22.44, b - a + 0.24, 0.25);
  rect(a - 0.25, 22.9, b - a + 0.5, 0.36, white, 0.35);
  rect(a - 0.28, 23.26, b - a + 0.56, 0.22, sea, 0.35);
}
function glazing(a: number, z: number, w: number, h: number, n: number, obscure = false) {
  rect(a, z, w, h, obscure ? [226, 226, 226] : [242, 245, 246], 0.18, mid);
  for (let i = 1; i < n; i++) line(a + (i * w) / n, z, a + (i * w) / n, z + h, mid, 0.18);
  if (!obscure && h > 1.1 && w > 0.82) {
    for (let i = 0; i < 2; i++)
      line(a + 0.13 + i * 0.18, z + h - 0.63, a + 0.47 + i * 0.18, z + h - 0.14, sage, 0.13);
  }
}
function opening(o: ReturnType<typeof openingsFor>[number]) {
  const { left: a, width: w, head: t, sill: s, room } = o;
  if (o.door) {
    if (room === "REAR DOOR") rect(a - 0.3, 0, w + 0.6, t + 0.31);
    rect(a, 0, w, t, oak, 0.35);
    rect(a + 0.11, 0.07, w - 0.22, t - 0.18, white, 0.25);
    if (room === "REAR DOOR") {
      const c = a + w / 2;
      rect(c - 14 / 12, 36.5 / 12, 28 / 12, 41.5 / 12);
      glazing(c - 13 / 12, 37.5 / 12, 26 / 12, 39.5 / 12, 2);
      line(c - 13 / 12, 63.5 / 12, c + 13 / 12, 63.5 / 12, mid, 0.2);
      for (const x of [c - 14.55 / 12, c + 1.29 / 12]) {
        rect(x, 6.75 / 12, 13.25 / 12, 24.57 / 12);
        rect(x + 0.085, 6.75 / 12 + 0.085, 13.25 / 12 - 0.17, 24.57 / 12 - 0.17, oak, 0.13, mid);
      }
      const handle = o.hingeLeft ? a + w - 3.18 / 12 : a + 3.18 / 12;
      disk(handle, 35.45 / 12, 1.16 / 12, mid);
      disk(handle, 40.75 / 12, 0.94 / 12, mid);
      line(handle, 35.45 / 12, handle + (o.hingeLeft ? -0.33 : 0.33), 35.45 / 12, ink, 0.5);
      return;
    }
    glazing(a + 0.38, 3.75, w - 0.76, t - 4.17, 3);
    line(a + 0.38, 3.75 + (t - 4.17) / 2, a + w - 0.38, 3.75 + (t - 4.17) / 2, mid, 0.18);
    const count = 3,
      D = (w - 0.58) / count;
    for (let i = 0; i < count; i++) {
      rect(a + 0.36 + i * D, 0.47, D - 0.14, 2.83);
      rect(a + 0.44 + i * D, 0.55, D - 0.3, 2.67, oak, 0.13, mid);
    }
    disk(o.hingeLeft ? a + w - 0.24 : a + 0.24, 3.1, 0.092, mid);
    return;
  }
  if (room === "SIDELIGHT") {
    rect(a, 0, w, t);
    glazing(a + 0.18, s, w - 0.36, t - s - 0.22, 1);
    line(a + 0.18, 3.75, a + w - 0.18, 3.75);
    return;
  }
  rect(a - 0.29, s - 0.21, w + 0.58, t - s + 0.5, white, 0.3);
  rect(a - 0.35, t + 0.24, w + 0.7, 0.12);
  rect(a - 0.4, s - 0.21, w + 0.8, 0.14, white, 0.3);
  const n = Math.ceil(w / 3.4),
    W = w / n;
  for (let i = 0; i < n; i++) {
    const x = a + i * W,
      b = s + (t - s) * 0.53;
    rect(x, s, W, t - s, white, 0.25);
    if (room === "KITCHEN") {
      const rail = s + 0.68 * (t - s);
      glazing(x + 1.33 / 12, s + 1.3 / 12, W - 2.66 / 12, t - s - 2.6 / 12, 1);
      for (const dz of [0, 0.62 / 12])
        line(x + 1.33 / 12, rail + dz, x + W - 1.33 / 12, rail + dz, mid, 0.18);
      line(x + W / 2, rail + 0.62 / 12, x + W / 2, t - 1.3 / 12, mid, 0.18);
      continue;
    }
    glazing(x + 0.14, s + 0.14, W - 0.28, b - s - 0.21, 1, o.obscure);
    glazing(x + 0.14, b + 0.07, W - 0.28, t - b - 0.21, W > 2.25 ? 3 : 2, o.obscure);
    line(x, b, x + W, b, ink, 0.2);
  }
}
function pier(u: number, z: number) {
  rect(u - 0.69, z, 1.38, 3.12 - z, oak, 0.35);
  courses(u - 0.69, u + 0.69, z, 3.12, 0.31, "brick");
  rect(u - 0.83, 3.12, 1.66, 0.36, white, 0.35);
  rect(u - 0.73, 3.48, 1.46, 0.2);
  shape([
    [u - 0.69, 3.68],
    [u + 0.69, 3.68],
    [u + 0.57, 8.37],
    [u - 0.57, 8.37],
  ]);
  for (let k of [-1, 1]) line(u + k * 0.38, 3.85, u + k * 0.18, 8.15, bronze, 0.15);
  rect(u - 0.59, 8.19, 1.18, 0.24);
  rect(u - 0.68, 8.43, 1.36, 0.22);
}
function rail(a: number, b: number) {
  const n = Math.ceil((b - a) / 0.45);
  for (let i = 1; i < n; i++)
    rect(a + ((b - a) * i) / n - 0.06, 0.25, 0.12, 2.52, white, 0.15, mid);
  rect(a, 0.08, b - a, 0.21);
  rect(a, 2.76, b - a, 0.27);
  rect(a - 0.04, 3.03, b - a + 0.08, 0.09);
}
function ground(a: number, b: number, z: number) {
  line(a, z, b, z, ink, 0.5);
  for (let x = a + 0.22; x < b; x += 0.44) line(x, z, x - 0.18, z - 0.18, bronze, 0.13);
}
function stairsFront(a: number, b: number, top: number, toe: number) {
  const r = (top - toe) / 4;
  for (let i = 0; i < 4; i++) {
    rect(a, top - (i + 1) * r, b - a, r, white, 0.3);
    line(a, top - i * r - 0.09, b, top - i * r - 0.09, mid, 0.13);
  }
  const front = top === -0.36;
  const cap = top + 3.05 - 2.82 * r;
  for (let x of front ? [a - 0.45, b + 0.45] : [a + 0.28, b - 0.28]) {
    if (!front) rect(x - 0.2, top, 0.4, 3.05);
    rect(x - 0.13, cap - 0.2, 0.26, top + 3.05 - (cap - 0.2), white, 0.25);
    rect(x - 0.27, toe, 0.54, cap - toe, white, 0.35);
    rect(x - 0.39, cap, 0.78, 0.2);
  }
  ground(a - (front ? 0.8 : 0), b + (front ? 0.8 : 0), toe);
}
// Exhaust caps and service equipment use the same centers as S-1 and S-11.
// In end views the roof silhouette conceals the cut edges below each flashing.
function roofCaps(f:Face,farSide=false){
 const side=endView(f);
 const order=holes.slice().sort((a,b)=>side?(f==="NORTH"?1:-1)*(a.x-b.x):(f==="EAST"?-1:1)*(a.y-b.y));
 for(const q of order) {
   const fan=["KH","F1","F2"].includes(q.id);
   if(side && (f==="NORTH"?q.x<14.25:q.x>17.10)!==farSide)continue;
   const [x,z]=projectXYZ(f,q.x,q.y,q.z);
   if(fan) {
     if(side){
       const u=(s:number)=>x+s*(f==="NORTH"?1:-1);
       shape([[u(-.38),z-.32],[u(.38),z-.32],[u(.38),z+.75],[u(-.38),z+.75]],sea,.25);
       shape([[u(-.628),z+.706],[u(-.628),z+1.519],[u(.77),z+1.37],[u(.77),z+.752],[u(.67),z+.752],[u(.67),z+1.29],[u(-.548),z+1.43],[u(-.548),z+.706]],oak,.25);
       line(u(-.53),z+.73,u(.66),z+.73,ink,.25);
     }else{
       rect(x-.59,z-.17,1.18,.24,mid,.2);
       rect(x-.403,z+.07,.806,.66,white,.25);
       rect(x-.622,z+.718,1.244,.65,sea,.3);
       for(let i=1;i<5;i++)line(x-.61,z+.71+.135*i,x+.61,z+.71+.135*i,mid,.18);
       rect(x-.69,z+1.369,1.38,.15,white,.3);
     }
   }else{
     const w=q.nom/12;
     rect(x-w/2,z-.04,w,1.04,white,.25);
     if(!side){
       rect(x-.42,z-.11,.84,.14,mid,.18);
       shape([[x-.29,z+.03],[x+.29,z+.03],[x+w*.54,z+.267],[x-w*.54,z+.267]],sea,.2);
     }
   }
 }
}
function swing(f:Face){
 const side=endView(f),S=basis.suspension;
 const stations=side?S.rows.map(t=>projectXYZ(f,5,t,0)[0]):S.pairs;
 const xc=(stations[0]+stations[1])/2, half=side?3.46:1.53;
 rect(xc-half,1.084,2*half,.297,oak,.25);
 rect(xc-half+.081,1.381,2*half-.162,.259,white,.2);
 if(side){
   rect(xc-half,1.636,2*half,1.234,sea,.25);
   for(let i=1;i<3;i++)line(xc-half+i*2*half/3,1.64,xc-half+i*2*half/3,2.857,mid,.18);
 }else{
   rect(xc-1.53,1.385,.639,1.604,sea,.25);
   rect(xc-1.12,1.704,2.31,.262,oak,.2);
 }
 for (const p of stations) {
   line(p,1.311,p,8.65,mid,.25);
   for (const z of [1.311,8.402])disk(p,z,.078,white,ink,.2);
 }
}
function buildingServices(f:Face){
 const east=f==="EAST",x=(s:number)=>projectXYZ(f,s,0,0)[0];
 for (const a of (east?[24.263,32.113]:[34.564])) {
   const t=x(a);
   rect(t-.182,5.973,.364,.75,sea,.25);
   rect(t-.25,6.628,.5,.108,oak,.25);
   rect(t-.24,5.9,.48,.105,oak,.25);
 }
 for(const n of east?[13.553,41.317]:[27.919,39.688]){
   rect(x(n)-.166,1.08,.332,.443,white,.25);
   rect(x(n)-.121,1.135,.242,.313,sea,.18);
 }
 const hb=x(east?11.915:18.639);
 disk(hb,1.83,.161,white,ink,.25);
 rect(hb-.072,1.582,.144,.427,white,.25);
 rect(hb-.179,1.988,.358,.059,mid,.18);
 if(east){
   const ox=U.air.x;
   rect(ox-.432,7.068,.864,.864,white,.3);
   for(let i=1;i<7;i++)line(ox-.362,7.068+.124*i,ox+.362,7.068+.124*i,mid,.18);
   const ec=U.meter[0];
   for(const dx of [-.1,.1])d.polyline([[ec+dx,-.124],[ec+dx,2.03],[ec-.76+dx,2.79],[ec-.76+dx,3.059]],false,{color:ink,lineweight:.25});
   rect(ec-1.25,3.059,2.5,3.38,white,.35);
   rect(ec-1.311,6.441,2.622,.071,white,.25);
   rect(ec-.274,3.148,1.441,3.198,white,.25);
   rect(ec-.212,3.843,1.311,2.189,sea,.2);
   disk(ec-.751,4.873,.354,white,ink,.3);
   disk(ec-.751,4.873,.303,white,mid,.18);
   rect(ec-.938,4.823,.376,.096,white,.2);
   swing(f);
 }else{
   const c=x(U.outdoor[0]);
   for(const t of [c-1.235,c+1.235]){
     rect(t-.107,-1.53,.214,1.64,sea,.25);
     rect(t-.136,-.04,.272,.15,white,.25);
     rect(t-.11,.11,.22,.144,mid,.2);
   }
   rect(c-1.75,.254,3.5,4,white,.35);
   disk(c-.347,2.24,1.21,white,ink,.25);
   for(let t=-.93;t<.98;t+=.144){
     const r=Math.sqrt(1.106**2-t**2);
     line(c-.347-r,2.24+t,c-.347+r,2.24+t,mid,.15);
   }
   rect(c+1.039,.44,.522,3.64,sea,.25);
   const t=x(41.375);
   disk(t,6.6,.167,white,ink,.2);
   d.polyline([[t,6.6],[t,5.127],[c+1.3,4.846],[c+1.3,4.254]],false,{color:mid,lineweight:.5});
   rect(x(53.748)-.355,3.371,.71,1.038,white,.25);
   rect(x(53.748)-.424,4.394,.848,.112,oak,.25);
 }
}
function endServices(f:Face){
 const hi=f==="NORTH",u=(t:number)=>projectXYZ(f,0,t,0)[0];
 const slab=(a:number,b:number,z:number,h:number,fill=white,w=.25)=>rect(Math.min(u(a),u(b)),z,b-a,h,fill,w);
 slab(36,36.123,-1.535,1.645,mid);
 slab(36.123,38.293,-.04,.15,white);
 shape([[u(36.12),-1.51],[u(36.12),-1.31],[u(37.82),-.04],[u(38.1),-.04]],sea,.25);
 for(const t of [36.74,37.85])slab(t,t+.21,.11,.144,mid);
 slab(36+7/12,36+25/12,.254,4,white,.35);
 for(let z=.48;z<4.13;z+=.18)line(u(37.79),z,u(38),z+.048,mid,.15);
 slab(36,36.48,3.371,1.038,white);
 slab(36,36.535,4.394,.112,oak);
 slab(36,36.62,5.976,.731,sea);
 slab(36,36.63,6.628,.108,white);
 slab(36,36.36,1.08,.443,white);
 if(!hi)slab(36,36.37,1.66,.342,white);
}


function longWall(f: Face) {
  const east = f === "EAST",
    x = (n: number) => projectXYZ(f, n, 0, 0)[0];
  rect(0, -2, 56, 2, oak, 0.4);
  for (let j = 0; j < 3; j++) line(0, -0.5 - j * 0.5, 56, -0.5 - j * 0.5, sage, 0.13);
  rect(0, 0, 56, 9.5, white, 0.4);
  courses(0, 56, 0, 9.5, 0.5, "lap");
  for (const a of [0, 55.55]) rect(a, 0, 0.45, 9.3);
  if (east) rect(24.46, 0, 7.08, 8.34);
  for (const o of openingsFor(f)) opening(o);
  rect(0, -0.26, 56, 0.26);
  buildingServices(f);
  if (east) {
    rect(0, -0.96, 56, 0.6);
    rect(0, -0.51, 56, 0.15, white, 0.35);
    rail(0.8, 23.55);
    rail(32.45, 55.2);
    for (const p of porchPiers) pier(x(p), -0.36);
    stairsFront(24, 32, -0.36, -1.6);
  } else {
    const a = x(34.375),
      b = x(29.375);
    rect(a, -2.5, b - a, 2.3, oak);
    rect(a, -0.58, b - a, 0.38);
    stairsFront(a, b, -0.2, -2.5);
  }
  ground(-1.55, east ? 23.2 : x(34.375), -2);
  ground(east ? 32.8 : x(29.375), 57.55, -2);
}
function longRoof(f: Face) {
  const east = f === "EAST",
    a = -over,
    b = 56 + over;
  if (east) {stack(14.25, 17.1);roofCaps(f);}
  shape(
    [
      [a, eave],
      [a, hip],
      [a + clip, ridge],
      [b - clip, ridge],
      [b, hip],
      [b, eave],
    ],
    oak,
    0.5,
  );
  courses(a, b, eave, ridge, 0.25, "roof", (z) => Math.max(0, z - hip));
  rect(a + clip, ridge, b - a - 2 * clip, 0.21, white, 0.35);
  if (!east) {
    roofCaps(f);
    const zz = below(17);
    stack(56 - 17.1, 56 - 14.25, zz);
    rect(56 - 17.1 - 0.15, zz - 0.11, 3.15, 0.27, mid);
    // The west slope conceals the portion below the flashing.
  }
  rect(a, 8.65, b - a, eave - 8.65, white, 0.4);
  rect(a, eave - 0.28, b - a, 0.28, sea, 0.35);
  line(a, 8.94, b, 8.94, mid, 0.2);
  if (!east) return;
  for (const u of [7, 39]) {
    const z = below(-5);
    rect(u, z, 10, dormerZ - z, white, 0.35);
    courses(u, u + 10, z, dormerZ, 0.43, "lap");
    for (let j = 0; j < 3; j++) {
      const X = u + 0.66 + 3 * j;
      rect(X, 13.86, 2.68, 3.33);
      rect(X + 0.15, 14, 2.38, 3.04, oak, 0.25);
      for (let j = 1; j < 6; j++) {
        const u = X + 0.15 + j * 2.38 / 6;
        line(u, 14, u, 17.04, bronze, 0.15);
      }
    }
    rect(u - 0.14, z - 0.07, 10.28, 0.16, sea);
    rect(u - 1, dormerZ, 12, joinZ - dormerZ, oak, 0.35);
    for (let j = 0; j < 8; j++)
      line(u - 0.5 + 1.56 * j, dormerZ, u - 0.5 + 1.56 * j, joinZ, bronze, 0.15);
    rect(u - 1, dormerZ - 0.48, 12, 0.48, white, 0.35);
  }
  const g = 11.54,
    slope = (entryZ - eave) / g;
  shape(
    [
      [28 - g, eave],
      [28, entryZ],
      [28 + g, eave],
    ],
    white,
  );
  courses(28 - g, 28 + g, eave, entryZ, 0.46, "lap", (z) => (z - eave) / slope);
  shape(
    [
      [28 - g, eave],
      [28, entryZ],
      [28 + g, eave],
      [28 + g, eave - 0.74],
      [28, entryZ - 0.74],
      [28 - g, eave - 0.74],
    ],
    white,
    0.4,
  );
  for (const k of [-1, 1])
    shape(
      [
        [28 + k * 4.9, eave],
        [28 + k * 4.3, eave],
        [28, 13.12],
        [28, 13.6],
      ],
      white,
      0.3,
    );
  rect(27.78, eave, 0.44, entryZ - 0.74 - eave, white, 0.35);
  rect(28 - g, 9.42, 2 * g, 0.43, white, 0.35);
}
// The two end views share every longitudinal section. The nearest rake,
// porch return and wall mask the features farther along the line of sight.
function end(f: Face) {
  const u = (y: number) => projectXYZ(f, 0, y, 0)[0];
  const p = (y: number, z: number): Point => [u(y), z];
  const span = (a: number, b: number) => [Math.min(u(a), u(b)), Math.max(u(a), u(b))] as const;
  const slab = (a: number, b: number, z: number, h: number, fill = white, lw = 0.3) =>
    rect(span(a, b)[0], z, Math.abs(a - b), h, fill, lw);
  const poly = (points: Point[], fill = white, lw = 0.35) =>
    shape(
      points.map(([y, z]) => p(y, z)),
      fill,
      lw,
    );
  const stroke = (a: number, z: number, b: number, h: number, lw = 0.2, color = mid) =>
    line(u(a), z, u(b), h, color, lw);
  const [left, right] = span(0, 36);
  const [east, west] = span(-13.5, 37.5);
  // Stack behind the ridge and the cheek of the nearer shed dormer.
  roofCaps(f,true);
  stack(...span(14.5, 17));
  roofCaps(f,false);
  poly(
    [
      [entryY, 9.1],
      [entryY, entryZ],
      [12 - (ridge - entryZ) / pitch, entryZ],
      [12, 8.65],
    ],
    oak,
  );
  for (let i = 1; i < 28; i++)
    stroke(
      entryY,
      entryZ - i * 0.25,
      12 - (ridge - entryZ + i * 0.25) / pitch,
      entryZ - i * 0.25,
      0.13,
      sage,
    );
  slab(entryY, -13.5, 9.1, entryZ - 9.1, white, 0.35);
  slab(entryY, -5, entryZ - 0.16, 0.16, white, 0.25);
  poly([
    [-5, below(-5)],
    [-5, dormerZ + 1.5 * shed],
    [valley, joinZ],
  ]);
  for (let y = -4.6; y < valley - 0.9; y += 0.55)
    stroke(y, below(y), y, dormerZ + (y - dormerY) * shed, 0.13, sage);
  poly([
    [dormerY, dormerZ],
    [valley, joinZ],
    [valley, joinZ - 0.48],
    [dormerY, dormerZ - 0.48],
  ]);
  // Profile of both flights and their end posts.
  for (const [start, dir, top, toe] of [
    [-12, -1, -0.36, -1.6],
    [40, 1, -0.2, -2.5],
  ]) {
    const r = (top - toe) / 4;
    for (let i = 0; i < 3; i++) {
      const y = start + i * dir,
        h = top - (i + 1) * r;
      slab(y, y + dir, toe, h - toe, oak);
      slab(y, y + dir * 1.04, h - 0.1, 0.1);
    }
    const a = start + 2.82 * dir,
      cap = top + 3.05 - 2.82 * r;
    slab(a - 0.27, a + 0.27, toe, cap - toe);
    slab(a - 0.39, a + 0.39, cap, 0.2);
    poly(
      [
        [start, top + 3.05],
        [a, cap],
        [a, cap - 0.2],
        [start, top + 2.85],
      ],
      white,
      0.25,
    );
  }
  if(f==="SOUTH")endServices(f);
  // Five-inch suspended rear landing, independent of the lower pad.
  stroke(36, -2, 40, -2.2, 0.4, ink);
  slab(39.26, 39.93, -2.2, 1.68, oak, 0.35);
  poly([
    [36, -0.12],
    [40, -0.2],
    [40, -0.2 - 5 / 12],
    [36, -0.12 - 5 / 12],
  ]);
  for (let y = 36.24; y < 39.6; y += 0.36) stroke(y, -0.12 - 0.02 * (y - 36), y, 2.68, 0.15);
  slab(39.6, 40, -0.2, 3.05);
  slab(36, 40, 2.68, 0.17);
  if(f==="NORTH")endServices(f);
  rect(left, -2, 36, 2, oak, 0.4);
  for (let j = 1; j < 4; j++) line(left, -j * 0.5, right, -j * 0.5, sage, 0.13);
  rect(left, 0, 36, 10, white, 0.4);
  courses(left, right, 0, 10, 0.5, "lap");
  for (const a of [left, right - 0.45]) rect(a, 0, 0.45, 9.2);
  for (const o of openingsFor(f)) opening(o);
  rect(left, -0.26, 36, 0.26);
  poly(
    [
      [-12, -0.36],
      [0, -0.12],
      [0, -2],
      [-12, -1.6],
    ],
    oak,
  );
  poly([
    [-12, -0.36],
    [0, -0.12],
    [0, -0.72],
    [-12, -0.96],
  ]);
  stroke(-12, -0.51, 0, -0.27);
  swing(f);
  rail(...span(-11.2, -0.85));
  pier(u(-11.2), -0.344);
  pier(u(-0.85), -0.137);
  slab(-12, 0, 8.65, 0.55);
  ground(...span(-16.2, -12), -1.6);
  stroke(-12, -1.6, 0, -2, 0.5, ink);
  ground(left, right, -2);
  stroke(40, -2.2, 43, -2.5, 0.5, ink);
  ground(...span(43, 44.1), -2.5);
  // Clipped gable. The end hip terminates at a horizontal rake at z=17.9.
  shape(
    [
      [east, eave],
      [24, ridge],
      [west, eave],
      [west, 9],
      [east, 9],
    ],
    white,
    0.5,
  );
  courses(east, west, eave, hip, 0.5, "lap", (z) => (z - eave) / pitch);
  shape(
    [
      [24 - cut, hip],
      [24, ridge],
      [24 + cut, hip],
    ],
    oak,
    0.4,
  );
  courses(24 - cut, 24 + cut, hip, ridge, 0.4, "roof", (z) => (z - hip) / pitch);
  rect(23.87, ridge, 0.26, 0.21, white, 0.3);
  rect(east, 8.65, west - east, 0.67, white, 0.35);

  for (const k of [-1, 1]) {
    const A = 24 + k * half,
      B = 24 + k * cut;
    shape(
      [
        [A, eave],
        [B, hip],
        [B, hip - 0.73],
        [A, eave - 0.73],
      ],
      white,
      0.4,
    );
    line(A, eave - 0.22, B, hip - 0.22, mid, 0.18);
  }
  rect(24 - cut, hip - 0.73, 2 * cut, 0.73, white, 0.35);
  line(24 - cut, hip - 0.22, 24 + cut, hip - 0.22, mid);
  if(f==="NORTH"){
    const [a,b,z,t]=attic.extents;
    const x=u(a),w=b-a;
    rect(x-.16,z-.16,w+.32,t-z+.32,white,.3);
    rect(x,z,w,t-z,sea,.3);
    rect(x-.19,t+.13,w+.38,.127,white,.25);
    for(const y of [z+.55,t-.55])disk(x+w-.174,y,.064,mid,ink,.25);
  }
  // Paired louver panels center on the main ridge.
  rect(20.84, 11.55, 6.32, 4.27, white, 0.3);
  for (let a of [21.14, 24.13]) {
    rect(a, 11.84, 2.73, 3.56, sea, 0.25);
    for (let j = 1; j < 16; j++) line(a, 11.84 + j * 0.22, a + 2.73, 11.84 + j * 0.22, mid, 0.18);
  }
  rect(20.66, 11.4, 6.68, 0.21);
  rect(20.66, 15.82, 6.68, 0.22);
}
for (const f of faces) {
  block("EXTERIOR " + f, () => {
    if (endView(f)) end(f);
    else {
      longWall(f);
      longRoof(f);
    }
  });
  layer("A-ELEV", () => put("EXTERIOR " + f, ...origin(f), 0, 1, "exterior-" + f.toLowerCase()));
}
// Both small references use the same geometry as 1/B-5.
export function facade(left = 26.64, base = 20.58, f = 0.091) {
  put("EXTERIOR EAST", left, base, 0, f);
}
