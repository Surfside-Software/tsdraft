// Full-size plan in the same axes as B-1. Door stations refer to the lower
// coordinate jamb. Read east-west walls from east and north-south from south.
import assert from "node:assert/strict";
import { d, txt, line, put, box, fill, layer, ink, mid, white, dashed, type Point } from "./draft.mts";
import { border, plot } from "./sheet.mts";
import { project, label, table } from "./details.mts";
import { doorCuts } from "./plan.mts";
import { M, noteBlock, para, heading, scaleBar } from "../../structure/drawing.mts";
import data from "../../services/basis.json" with {type:"json"};
import { linkSheet } from "../../links.mjs";

const inches=(value:number)=>{
  const t=Math.round(value*192),f=Math.floor(t/192),i=Math.floor((t%192)/16);
  const m=t%16,k=m%8===0?8:m%4===0?4:m%2===0?2:1;
  return f+"'-"+i+(m?" "+m/k+"/"+16/k:"")+'"';
};
const doors:[string,number,number,number,number][]=[
 ["BEDROOM 2",1,14,11.87,14.98],
 ["BEDROOM 2 CLOSET",4,11.625,5.337,10.527],
 ["BEDROOM 3",2,22,11.933,21.042],
 ["BEDROOM 3 CLOSET",5,24.375,5.337,25.508],
 ["BATH 2",3,9,10.072,17.488],
 ["PANTRY",10,34,32.931,23.72],
 ["LAUNDRY",11,34,32.931,29.893],
 ["STUDY",6,42,40.914,8.73],
 ["PRIMARY SUITE",7,42,40.914,19.5],
 ["BATH 1",8,48,46.98,18.703],
 ["WALK-IN CLOSET",9,17,46.37,16.071],
 ["HALL",0,14,15.018,18]
];
assert.equal(doors.length,doorCuts.length);
const num=(n:number)=>String(n+1).padStart(2,"0");
const rows=doors.map(([name,index,c],j)=>{
  const {vertical,c:station,a,b,kind}=doorCuts[index];
  assert.equal(station,c);assert.equal(kind,j===0||j===2||j===7?"door":j===1||j===3?"bypass":j===11?"open":"pocket");
  return [num(j),name,kind==="door"?"SWING":kind==="open"?"CASED":kind.toUpperCase(),
    (vertical?"S + ":"E + ")+inches(c),(vertical?"E + ":"S + ")+inches(a),inches(b-a)];
});
const edge=[33,80,99] as const;
const widths=[.87,3.35,1.739,2.251,2.442,1.283];
const freeze=["A-FLOR","A-DECK","A-CASE","A-PLMB","A-FURN","A-APPL","A-CLST","A-RUG",
 "A-OVER","A-TOP","A-SYM","A-ANNO","A-REF","A-ELEV","A-SECT","A-GLASS"];
d.layout("LAYOUT AND OPENINGS",plot,s=>{
 border("B-4","LAYOUT","& OPENINGS");
 const a=project(s,"partition-layout",[2.74-.375*.4,6.981-.375*.4],[-.4,-.4,56.4,36.4],32,{freeze});
 const ex=M.openings;
 const stops=(face:string,L:number)=>[0,...ex.filter(o=>o.face===face).flatMap(o=>[o.a,o.b]),L];
 a.dx(stops("WEST",56),36,38.177);
 a.dx([0,14,34,42,56],36,39.85);
 a.dx([0,56],36,41.521);
 a.dx(stops("EAST",56),0,-2.423);
 a.dx([0,14,42,56],0,-3.878);
 a.dy(stops("SOUTH",36),0,-2.014); a.dy([0,14,22,36],0,-3.722);
 a.dy(stops("NORTH",36),56,58.542);a.dy([0,11,22,36],56,60.102);
 // Interior setout. The header/sill groups use the same marks and rough
 // dimensions as the structural openings, including the complete entry E3.
 // Dimension to finished faces in rooms. The jamb table separately gives
 // centerline control, so none of the witnesses land in a wall cavity.
 a.dx([1,9.1875,13.8125],[9.375,11.4375,9.375],8.184);
 a.dx([1,9.1875,13.8125],[26.5625,24.5625,26.5625],27.614);
 a.dy([1,11.4375],1.47,1.64);a.dy([24.5625,35],1.47,1.64);
 a.dx([14.1875,33.8125],26.121,26.493);
 a.dx([34.1875,41.8125],26.121,26.493);
 a.dy([22.1875,27.8125],38.37,39.707);a.dy([28.1875,35],38.37,39.707);
 a.dx([42.1875,47.8125],12.99,13.298);a.dx([48.1875,55],12.99,13.298);
 a.dy([11.1875,16.8125],44.47,43.936);
 a.dy([1,10.8125],51.224,52.375);
 a.dy([22.1875,35],51.442,52.375);
 layer("A-ANNO",()=>{
  const p=a.p;
  // Exterior air and thermal boundary, keyed to the wall section. Paper trace.
  const x0=a.x(-.415),x1=a.x(56.415),y0=a.y(-.415),y1=a.y(36.415);
  for(const x of [x0,x1])dashed(x,y0,x,y1,edge,.264,.35);
  for(const y of [y0,y1])dashed(x0,y,x1,y,edge,.264,.35);
  const gate=(x:number,y:number,i:number)=>{
    const X=a.x(x),Y=a.y(y);
    const pts:Point[]=[[X-.258,Y],[X,Y-.241],[X+.258,Y],[X,Y+.241]];
    d.hatch(pts,{color:white});d.polyline(pts,true,{color:ink,lineweight:.25});
    txt(X,Y,num(i),.111,ink,"Sans");
  };
  doors.forEach(([,k,c,x,y],j)=>gate(x,y,j));
  for(const o of ex){
   const u=(o.a+o.b)/2,t=o.mark;
   const [x,y]=o.face==="EAST"?[u,-1.105]:o.face==="WEST"?[u,37.128]:o.face==="NORTH"?[57.12,u]:[-1.102,u];
   const [X,Y]=p(x,y),escape=["E1","W1","W5"].includes(t);
   d.circle([X,Y],.19,{color:escape?edge:ink,lineweight:escape?.4:.18});
   if(escape)d.circle([X,Y],.25,{color:edge,lineweight:.2});
   txt(X,Y,t,.106,escape?edge:ink,"Sans");
  }
 });
 for(const [x,y,n] of [
  [8.789,4.778,"BEDROOM 2"],[8.789,31.25,"BEDROOM 3"],[4.774,18.027,"BATH 2"],
  [12.019,17.08,"HALL"],[23.901,31.361,"KITCHEN"],[23.938,16.055,"LIVING ROOM"],
  [32.774,7.008,"DINING"],[37.011,24.495,"PANTRY"],[37.053,31.608,"LAUNDRY"],
  [47.843,5.367,"STUDY"],[46.216,14.73,"W.I.C."],[51.757,17.741,"BATH 1"],[47.22,28.38,"PRIMARY"]
 ] as const)a.name(x,y,n,.131);
 a.lead("29 IN. CLEAR MIN.",[49.986,19.661],[48.008,18.229]);
 a.lead("4 1/2 IN. PARTITION",[18.402,11.061],[14.1875,11.333]);
 a.lead("12 IN. EXTERIOR WALL",[18.669,4.477],[15.557,1]);
 label("B-4",1,"PARTITION AND OPENING PLAN",1.388,4.482,7.624,32);
 dashed(10.038,4.497,11.255,4.497,edge,.239,.35);
 txt(11.471,4.479,"THERMAL BOUNDARY",.113,edge,"Sans","left");
 scaleBar(16.211,4.424,4,.375);
 put("PLAN NORTH MINI",24.227,4.561,0,.392);
 const x=25.96,w=6.186;
 line(25.644,.848,25.644,23.128,mid,.2);
 const t=table(x,23.067,[1.047,1.799,1.757,1.583],"EXTERIOR ROUGH OPENINGS",
  ["MARK","WIDTH","HEIGHT","SILL"],ex.map(o=>[o.mark,inches(o.b-o.a),inches((o.head-o.sill)/12),o.sill?inches(o.sill/12):"FLOOR"]),.351);
 para(x,t-.188,w,"Match masonry marks on S-3. E3 includes 42 in. entry door and two 18 in. sidelights. See B-5 and B-6 for projected elevations.",.124);
 noteBlock(x,14.546,w,"EGRESS AND BATH ACCESS",[
   "Double rings mark escape windows. Use north unit at E1 and W1, center unit at W5. Keep full opening and route clear at porch. Operate from inside without keys or tools.",
   "Provide 5.7 sq ft net clear, 20 in. minimum width and 24 in. minimum height. Bottom of clear opening 44 in. maximum above floor. Verify selected sash. FBC-R R310.",
   "E3   /   Provide 32 in. clear with entry open 90 degrees and 78 in. clear height. Threshold, porch slope and risers per section B-B on C-4, 1 / B-5 and 1 / S-10. Jamb per 2 / S-6.",
   "Bath 1   /   Keep 29 in. clear at door 10 including stops and pull. Full privacy at primary suite. See B-3. FBC-R R320.1.1."
 ],1.051,1,.13);
 noteBlock(x,9.753,w,"WINDOWS AND DOORS",[
   "Provide impact-rated exterior assemblies with approved anchors and bucks. Verify sizes, safety glass, design pressures and labels. Use integral impact glazing.",
   "Lap head flashing over jambs and into drainage plane. Turn up sloped pan at jambs and inside edge. Drain outward. Keep weeps open. See 1 / S-5.",
   "Room dimensions to faces. Set wall centers and first jambs from exterior face indicated. S is south, E is east. Widths are wall cuts. Keep boxes and piping clear of pockets."
 ],1.084,5,.129);
 const U=data.envelope;
 noteBlock(x,5.802,w,"THERMAL BOUNDARY",[
   "Conditioned area 2,016 sq ft. Keep porch, overframes and vented attic outside. Enclose slab perimeter, exterior walls and flat ceiling. See S-5.",
   "Load basis   /   U factors of "+U.wallU+" at opaque walls, "+U.ceilingU+" at ceiling, "+U.glassU+" at glass and "+U.doorU.toFixed(2)+" at doors. Glass SHGC "+U.shgc+". See M-1.",
   "Continuously seal top and bottom plates, bucks, penetrations and all transitions. Return insulation around openings. Keep eave flow clear.",
   "Confirm installed R values, weighted glazing performance, air sealing and equipment efficiencies with final energy calculations."
 ],1.099,8,.13);
 const hd=["NO.","LOCATION","TYPE","WALL CL","FIRST JAMB","WIDTH"];
 table(.965,3.768,widths,"INTERIOR OPENINGS    /    01 TO 06",hd,rows.slice(0,6),.365);
 table(13.417,3.768,widths,"INTERIOR OPENINGS    /    07 TO 12",hd,rows.slice(6),.365);
 linkSheet(s,"B-4");
});
