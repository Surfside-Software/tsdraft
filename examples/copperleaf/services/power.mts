import {d,layer,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,
 U,R,M,B,arrow,heading,para,noteBlock,view,model,surface,hrect,fmt,schedule,annotated,sub,divide,
 ring,limit,dot,center,dashed,pale,faint,edge,blue,steel,red,dashdot,grid,cabinet,north,
 path,pair,key,vcol,wcol,title,mark,k,coords,stops,type Point,type RGB} from "./common.mts";
import assert from "node:assert/strict";
const colors=[blue,steel,red];
const power=R.power,GP=R.laundry,EC=R.cross.EC;
const circuits=U.panel.circuits;
import A0 from "./risers.json" with {type:"json"};
const names=new Map(circuits.map(([i,n,a,name])=>[Number(i),String(name)]));
const HP=U.outdoor as Point;
const P=U.meter as Point;
const HW:[number,number]=[U.heater.x,U.heater.y];
const eqp=([x,y]:Point,j:number,k:number)=>[x+j,y+k] as Point;
function deviceKey(x:number,y:number,rows:[string,string][],step=.462) {
 for (const [i,[a,b]] of rows.entries()){
   const yy=y-i*step;
   put("ELEC "+a,x+.47,yy,0,a==="TUBE"?.101:.293);
   sub(x+1.06,yy,b,.107);
 }
}
for(const name of ["DUPLEX","RANGE","WEATHER","FIXED","POPUP"]){
 block("ELEC "+name,()=>{
    if(name==="FIXED"){
       box(-.32,-.32,.64,.64,blue,white,.35);
       for(const h of [-1,1])line(-.32,.32*h,.32,-.32*h,blue,.25);
       return;
    }
    if(name==="POPUP")box(-.4,-.4,.8,.8,steel,white,.25);
    ring(0,0,.315,blue,.35);
    if(name==="RANGE")line(0,-.454,0,.454,blue,.3);
    for(const x of [-.099,.099])line(x,-.413,x,.413,blue,.25);
    if(name==="WEATHER"){
       line(-.473,-.398,.473,-.398,ink,.4);
       for(const x of [-.473,.473])line(x,-.398,x,-.063,ink,.25);
    }
 });
}
block("ELEC DISC",()=>{
 box(-.405,-.292,.81,.584,steel,white,.35);
 loop([[-.405,-.292],[-.405,.292],[.405,.292]],steel,steel,.18);
});
block("ELEC OUTDOOR",()=>{
 cabinet(-1.75,-.75,3.5,1.5,mid);
 grid(-1.56,.17,2.32,.41,.149,mid);
 line(.945,-.695,.945,.695,mid,.25);
});
block("ELEC SERVICE",()=>{
 box(-1.25,-1/3,2.5,2/3,ink,white,.4);
 box(-1.18,-.27,.87,.531,mid,pale,.25);
 box(-.25,-.27,1.43,.531,ink,steel,.25);
 ring(-.74,-.155,.237,ink,.25);
});
type Out=[number,number,number?,string?,number?,number?];
const splash=U.backsplash, [a1,a2,a3]=splash.south, [b1,b2,b3,b4]=splash.west;
const popup=(n:number):Out[]=>R.power.island.points.filter(p=>p[2]===n).map(([x,y])=>[x,y,0,"POPUP",0,1.041]);
const shelves=U.casework;
const bookcaseOutlets:Out[]=shelves.starts.map(y=>[shelves.x+shelves.depth+.425,y+shelves.length/2,90]);
const points:Record<string,Out[]>={
 // Unit symbols are diagrammatic. First two fields are insertion feet,
 // then orientation and type, then optional paper-tag offset in feet.
 "1":[[14.881,27.75,90,"RANGE",1.255,0]],
 "2":[[53.748,36.397,0,"DISC",0,1.08]],
 "5":[[GP.D,U.laundry.plugY,0,"RANGE",0,-1.312]],
 "6":[[HW[0],HW[1],0,"FIXED",0,-.827]],
 "9":[[14.775,a1,90,"DUPLEX",1.238,0],[14.775,a3,90,"DUPLEX",.168,-1.043],[b2,34.571],[b4,34.571],...popup(9)],
 "10":[[14.775,a2,90,"DUPLEX",1.412,-.323],[b1,34.571],[b3,34.571],...popup(10)],
 "11":[[GP.W,U.laundry.plugY]],"12":[[24.014,34.522,0,"FIXED",0,-1.175]],
 "13":[[14.817,22.571,90,"DUPLEX",1.485,0]],
 "14":[[14.875,28.984,90,"FIXED",1.465,.158]],
 "15":[[A0.plate.x[0],21.396],[A0.plate.x[1],21.396]],
 "16":[[A0.plate.x[2],14.619,180]],
 "17":[[1.438,3.372,90],[1.438,8.987,90],[5,1.43,180],[11.09375,1.43,180],[13.383,6.86,-90],[9.682,11.012,0]],
 "18":[[1.438,26.96,90],[1.438,32.126,90],[5,34.572],[11.63,34.572],[13.383,30.502,-90],[9.649,24.982,180]],
 "19":[[42.611,23.867,90],[42.611,31.86,90],[46.512,34.572],[52.782,34.572],[54.565,29.9,-90],[54.565,23.758,-90],[49.347,22.606,180]],
 "20":[[42.61,2.705,90],[45.104,1.427,180],[54.452,1.427,180],[54.56,6.638,-90],[51.729,10.38],[45.19,10.38]],
 "21":[...bookcaseOutlets,[16.452,1.429,180,"DUPLEX",1.126,0],[22.854,1.429,180],[32.522,1.429,180],[41.385,5.428,-90],[41.385,11.98,-90],[13.411,15.458,-90],[13.358,20.611,-90],[33.382,27.982,-90]],
 "22":[[13.553,-.459,0,"WEATHER",0,-1.054],[41.317,-.459,0,"WEATHER",0,-1.054],[27.919,36.455,180,"WEATHER",0,1.16],[39.688,36.455,180,"WEATHER",0,1.16]],
 "28":[[38.63,1.427,180],[41.397,15.718,-90]],
};
type Plug={i:number,x:number,y:number,angle:number,symbol:string,lx:number,ly:number};
const positions:Plug[]=[];
for (const [tag,arr] of Object.entries(points)){
 const i=Number(tag);
 assert(names.has(i));
 for (const [x,y,angle=0,symbol="DUPLEX",a,b] of arr){
   positions.push({i,x,y,angle,symbol,lx:x+(a??(Math.sin(angle*Math.PI/180)*1.14)),ly:y+(b??(-Math.cos(angle*Math.PI/180)*1.051))});
 }
}
block("LIVING ROOM CASES",()=>{
 const a=shelves;
 for (const y of a.starts){
   box(a.x,y,a.depth,a.length,faint,undefined,.15);
   box(a.x+a.depth-a.boxDepth/12,y+a.length/2-a.stile/24,a.boxDepth/12,a.stile/12,faint,undefined,.15);
 }
 box(a.x,4.7,2.26,5.85,faint,undefined,.15);
 box(a.x+2.26,4.7,1.16,5.85,faint,undefined,.15);
});
layer("E-POWR",()=>{
 put("LIVING ROOM CASES",0,0,0,1,"living-cases");
 path("island-feed",U.island.feed as Point[],steel,.25,dashed);
 ring(...U.island.feed[0] as Point,.122,steel,.25);
 const counts=new Map();
 for(const p of positions){
  const j=(counts.get(p.i)??0)+1;
  counts.set(p.i,j);
  put("ELEC "+p.symbol,p.x,p.y,p.angle,1,"power-L1-"+p.i+"-"+j);
 }
});
layer("E-EQPM",()=>{
 put("ELEC SERVICE",...P,0,1,"service-combination-md1");
 put("ELEC OUTDOOR",...HP,0,1,"elec-unit-hp1");
 limit(P[0]-1.5,-3-2/3,3,3,mid);
 limit(52.248,36+.702,3,3,mid);
 path("ec1-below-porch",[-14,U.conduit.first,R.entries.ec.end,R.entries.ec.sweep,U.conduit.rise].map(y=>[EC.x,y] as Point),red,.35,dashed);
 line(EC.x-.337,-14,EC.x+.337,-14,red,.4);
 path("unit-whip",[[53.343,36.41],[52.705,36.41],[52.705,36.283],[44.572,36.283],[44.572,37.33],[44.25,37.33]],steel,.25);
 const near=Math.max(GP.W,GP.D),far=Math.min(GP.W,GP.D);
 path("laundry-feed",[[P[0],0],[P[0],31.145],[near,31.145],[far,31.145]],light,.2,dashed);
 for(const [id,x,y] of [["w",GP.W,U.laundry.plugY-.431],["d",GP.D,U.laundry.plugY-.423]] as const)
   path("laundry-feed-"+id,[[x,31.145],[x,y]],light,.2,dashed);
});
const A="E-1";
// Reflected ceiling plan and switching groups. Every endpoint is an insert.
block("ELEC LIGHT",()=>{
 ring(0,0,.395,ink,.35);
 for (const a of [-1,1])line(-.335,a*.335,.335,-a*.335,ink,.25);
});
block("ELEC WET",()=>{
 ring(0,0,.416,ink,.35);
 ring(0,0,.305,steel,.2);
 for(const a of [-1,1])line(-.191,a*.191,.191,-a*.191,ink,.25);
});
block("ELEC TUBE",()=>{
 box(-1.5,-.25,3,.5,ink,white,.35);
 for(const a of [-1,1])line(-1.325,a*.078,1.325,a*.078,ink,.2);
});
const ll=U.lighting;
const gt:Point=[ll.bath1[0]+.32,ll.bath1[1]];
const ct:Point=[ll.bath2[0]-.32,ll.bath2[1]];
block("ELEC PAIR",()=>{
 ring(0,0,.204,blue,.35);
 line(-.237,-.184,.237,.184,blue,.35);
 dot(0,0,.052,red);
});
block("ELEC MIRROR",()=>{
 const [w,h]=ll.barIn;
 box(-w/24,-h/24,w/12,h/12,ink,white,.35);
 line(-w/24+.059,0,w/24-.059,0,ink,.18);
 box(-.138,-h/24,.276,h/12,ink,ink,.25);
});
block("ELEC WALL",()=>{
 ring(0,0,.386,ink,.35);
 box(-.479,-.357,.958,.351,ink,ink,.25);
});
block("ELEC ALARM",()=>{
 ring(0,0,.462,red,.35);
 ring(0,0,.36,red,.18);
 dot(0,0,.138,red);
 for(const a of [-1,1])for(const b of [-1,1])line(.33*a,.33*b,.509*a,.509*b,red,.25);
});
block("ELEC CONTROL",()=>{
 ring(0,0,.289,blue,.25);
 line(-.234,-.388,.234,.388,blue,.35);
});
type Control={bars?:Point[],tag:string,load:number,type:string,points:Point[],switches:Point[],way?:Point[],room:string,rot?:number};
export const groups:Control[]=[
 {tag:"A",room:"BED 2",load:24,type:"LIGHT",points:[[6.34,6.135]],switches:[[9.78,13.378]]},
 {tag:"B",room:"BED 3",load:24,type:"LIGHT",points:[[6.34,29.56]],switches:[[9.78,22.61]]},
 {tag:"C",room:"BATH 2",load:24,type:"WET",points:[A0.devices["light-C-1"] as Point,[coords.tub[0],16.6875]],switches:[ct],bars:[[coords.lav[0],14.1875+ll.barIn[1]/24]]},
 {tag:"D",room:"HALL",load:24,type:"LIGHT",points:[[10.67,17.617]],switches:[[13.36,14.773],[13.36,21.47]]},
 {tag:"E",room:"STUDY",load:23,type:"LIGHT",points:[[49.934,5.921]],switches:[[ll.study[0]+.409,ll.study[1]]]},
 {tag:"F",room:"PRIMARY",load:23,type:"LIGHT",points:[[49.588,28.684]],switches:[[42.658,17.591]]},
 {tag:"G",room:"BATH 1",load:23,type:"WET",points:[[52.793,17.743],coords.shower],switches:[gt],bars:[coords.left,coords.right].map(([x])=>[x,21.8125-ll.barIn[1]/24] as Point)},
 {tag:"H",room:"WARDROBE",load:23,type:"STRIP",points:[ll.wardrobe as Point],switches:[],rot:90},
 {tag:"J",room:"PANTRY",load:25,type:"STRIP",points:[ll.pantry as Point],switches:[]},
 {tag:"K",room:"LAUNDRY",load:25,type:"TUBE",points:[[37.759,30.805]],switches:[[34.883,28.682]]},
 {tag:"L",room:"KITCHEN",load:25,type:"LIGHT",points:[[18.833,29.92],[23.863,29.92],[28.88,29.92]],switches:[[splash.switch[0],34.359]]},
 {tag:"M",room:"ISLAND",load:25,type:"LIGHT",points:[[22.35,26.50],[27.657,26.5]],switches:[[splash.switch[1],34.359]]},
 {tag:"N",room:"LIVING",load:25,type:"LIGHT",points:[[18.67,7.67],[26.084,7.67],[26.084,14.812],[18.67,14.812]],switches:[[23.955,1.57],[14.653,15.374]]},
 {tag:"P",room:"DINING",load:25,type:"LIGHT",points:[[35.135,7.983]],switches:[[32.217,1.597]]},
 {tag:"Q",room:"PORCH",load:27,type:"WET",points:[[12,-6],[20,-6],[28,-6],[36,-6],[44,-6],[52,-6],[28,-10.493]],switches:[[22.584,1.57]]},
 {tag:"R",room:"REAR",load:27,type:"WALL",points:[[34.564,36.405]],switches:[[33.51,34.242]]},
 {tag:"V",room:"ENTRY",load:27,type:"WALL",points:[[24.263,-.451],[32.113,-.451]],switches:[[33.099,1.597]],rot:180},
];
const alarms:Point[]=[[10.302,8.598],[5.438,26.452],[12.589,18.035],[45.075,27.321],A0.devices["alarm-5"] as Point];
function sep([x,y]:Point,l:number,b:number,r:number,t:number){
 return Math.hypot(Math.max(0,l-x,x-r),Math.max(0,b-y,y-t));
}
const toBath=Math.min(...alarms.flatMap(p=>[sep(p,8.8125,16.125,9.1875,18.792),sep(p,47.8125,17.25,48.1875,20.084)]));
const toRange=Math.min(...alarms.map(p=>sep(p,14.1875,26.25,16.5225,29.25)));
assert(toBath>=3&&toRange>=6);
const fanControls:Point[]=[ct,gt];
layer("E-CTRL",()=>{
 for (const g of groups){
   if(!g.switches.length)continue;
   const [a,b]=g.switches;
   const l=g.points;
   let links:Point[]=[a,...l,...(b?[b]:[])];
   if(g.tag==="G"){
     links=[a,[49.615,19.911],[52.793,19.911],l[0],l[1]];
     path("light-G-vanity",[links[1],[49.615,20.831],...g.bars!],blue,.2,dashed);
   }
   if(g.tag==="C"){
     links=[a,[7.37,16.119],l[0],l[1]];
     path("light-C-vanity",[links[1],...g.bars!],blue,.2,dashed);
   }
   if(g.tag==="F")links=[a,[44.13,18.258],[44.13,23.774],l[0]];
   if(g.tag==="N")links=[a,[23.955,4.151],l[1],l[0],l[3],l[2]];
   if(g.tag==="Q")links=[a,[20.476,-2.993],l[1],l[0]];
   if(g.tag==="V")links=[a,l[1],l[0]];
   path("light-"+g.tag+"-control",links,blue,.2,dashed);
   if(g.tag==="Q")path("light-Q-link",l.slice(1,6),blue,.2,dashed);
   if(g.tag==="Q")path("light-Q-entry",[l[2],l[6]],blue,.2,dashed);
   if(g.tag==="N")path("light-N-return",[b,l[3]],blue,.2,dashed);
 }
 for (const [j,p] of fanControls.entries()){
    const u=U.exhaust[j];
    const b=[Number(u[2]),Number(u[3])] as Point;
    path("vent-switch-"+u[0],j?[p,[48.745,19.152],[50.277,18],b]:[p,[8.056,17.573],[8.056,b[1]],b],red,.18,dashdot);
 }
});
layer("E-FA",()=>{
 for(const [i,a] of alarms.entries())put("ELEC ALARM",...a,0,1,"alarm-"+(i+1));
});
layer("E-LITE",()=>{
 for (const g of groups) {
    for(const [i,a] of g.points.entries())put("ELEC "+g.type,...a,g.rot??0,1,"light-"+g.tag+"-"+(i+1));
    for(const [i,a] of (g.bars??[]).entries())put("ELEC MIRROR",...a,g.tag==="G"?0:180,1,"light-"+g.tag+"-"+(i+3));
    for(const [i,a] of g.switches.entries())put(g.bars?"ELEC PAIR":"ELEC CONTROL",...a,0,["E","R"].includes(g.tag)?.8:1,"switch-"+g.tag+"-"+(i+1));
 }
 for (const [j,pos] of fanControls.entries()){
   const [id,,x,y]=U.exhaust[j];
   put("MECH FAN",Number(x),Number(y),0,1,"elec-"+id);
   // F1 and F2 share two-gang plates with their respective lighting controls.
 }
 cabinet(22.946,-.208,.822,.235,mid);
});

function outlets(s:import("./common.mts").Sheet){
 const v=pair(s,A,1,"POWER AND EQUIPMENT",["E-POWR","E-EQPM"]);
 const {lab,lead}=v;
 for(const p of positions){
   const i=p.i,t=[1,2,5,6].includes(i)?i+"/"+(i+2):String(i);
   lab(p.lx,p.ly,t,.104,blue);
 }
 for(const [x,y,name] of [[7,6.2,"BEDROOM 2"],[7,29.62,"BEDROOM 3"],[48,5.656,"STUDY"],[49.19,28.677,"PRIMARY"],[25,11.25,"GREAT ROOM"],[6.017,18.683,"BATH 2"],[51.63,17.71,"BATH 1"],[24.995,30.384,"KITCHEN"],[20,-6,"COVERED PORCH"],[37.49,30.152,"LAUNDRY"],[36.683,23,"PANTRY"]] as const)lab(x,y,name,.119,edge);
 lab(42.444,37.172,"HP1",.131);
 lab(53.73,39.004,"CLEAR",.097);
 lead("36 IN. CLEAR",P[0]-3.327,-3.861,P[0]-1.172,-3.629);
 lab(24.997,25.277,"ISLAND",.12);
 lab(GP.W,32.536,"W",.1);
 lab(GP.D,32.536,"DR1",.1);
 lab(36.589,6.555,"DINING",.119,edge);
 
 lead("HP1 DISCONNECT\nLOCKABLE",50.881,39.873,53.394,36.551);
 lab(17.354,27.759,"RANGE",.107,ink,"left");
 lab(17.354,29.146,"KH ABOVE",.107,ink,"left");
 lab(17.354,22.571,"REF.",.107,ink,"left");
 lead("WH1",38.046,24.637,39.961,23.947);
 lead("OVERHEAD TO\nLAUNDRY",46.66,26.297,43.75,25.805);
 lead("EC1   /   STUB OUT AT T33\nSEE S-11",47.613,-12.965,EC.x,-14);
 lead("MD1   /   L1\n200 A OUTDOOR",48.253,-2.934,44.951,-.503);
 lead("DW SWITCH\nUNDER SINK",22.111,39.224,24.009,34.806);

}
function lighting(s:import("./common.mts").Sheet){
 const {lab,lead}=pair(s,A,2,"LIGHTING, SWITCHING AND ALARMS",["E-LITE","E-CTRL","E-FA"]);
 for(const g of groups){
    const [p,q]=g.points[0];
    const off:Record<string,Point>={A:[-1.38,0],B:[-1.372,0],C:[.083,1.037],D:[-.218,1.043],E:[1.449,0],F:[1.425,0],
     G:[1.141,.772],H:[-1.425,.003],J:[0,-.813],K:[.962,-.906],L:[-1.192,.555],M:[0,-.9],N:[0,-.932],P:[1.325,.172],Q:[0,-.987],R:[2.229,.057],V:[1.144,-.683]};
    const [dx,dy]=off[g.tag];
    lab(p+dx,q+dy,g.tag+" / "+g.load,.11);
    for(const [i,[x,y]] of g.switches.entries()){
     const [a,b]=({A:[.548,-.546],B:[.548,.546],C:[-.287,-.794],D:[-1.092,i?.004:-.026],E:[1.091,.676],F:[.28,1.104],
       G:[1.408,-1.069],K:[1.059,.049],L:[.266,-.809],M:[-.825,0],N:i?[.864,-.791]:[-.645,.896],P:[0,.932],Q:[-.988,.619],R:[-.938,.057],V:[.128,1.009]} as Record<string,number[]>)[g.tag];
     lab(x+a,y+b,g.tag+(g.bars?" + T":g.switches.length===2?"3":""),.101,blue);
    }
 }
 for(const [i,a] of alarms.entries())lab(a[0]+(i===2?0:1.29),a[1]+(i===2?-1.124:0),"SA"+(i+1),.107,red);
 for(const [i,[x,y]] of fanControls.entries()){

    const [t,,p,q]=U.exhaust[i];lab(Number(p)+(i===0?-.963:.061),Number(q)+(i===0?0:-1.041),String(t),.114,red);
 }
 lead("OA1",22.818,-2.891,23.388,-.20,"right");
 
 lab(5,-5.857,"SWING",.122,edge);
 lead("WET LOCATION\nREAR LIGHT",37.066,40.648,34.884,36.569);


 lead("STEP LIGHTING",31.642,-8.859,28.258,-10.271);

}
annotated(A,"POWER","& LIGHTING",s=>{
 outlets(s);lighting(s);
 const left=.949,leg=14.638,right=23.231,q=power;
 divide(14.327,.788,14.327,7.333);divide(22.902,.788,22.902,7.333);
 const rows=new Map<number,Array<string|number>>();
 for(const [i,n,a,name,va,code] of circuits){
   rows.set(Number(i),[name,va||((code==="S")?"-":"GL"),String(a)+" / "+n,code]);
   if(n===2)rows.set(Number(i)+2,["POLE 2   /   "+i,"-","-","-"]);
 }
 const at=(i:number)=>rows.get(i)??["SPACE","-","-","-"];
 const parts=Array.from({length:16},(_,j)=>{const i=j*2+1;return [...at(i),i,j%2?"B":"A",i+1,...[...at(i+1)].reverse()];});
 const y=schedule(left,7.069,[2.47,1.116,.957,.806,.771,.786,.771,.806,.957,1.116,2.47],
 "L1   /   200 A MAIN AND BUS    /    120 / 240 V    /    SINGLE PHASE    /    3 WIRE",
 ["BRANCH","VA","A / P","TRIP","NO.","LEG","NO.","TRIP","A / P","VA","BRANCH"],parts,.282);
 para(left,y-.202,13.07,"A / P = amperes / poles. A = arc fault. G = ground fault. D = both. S = surge protection. Spaces 32 to 40 spare. VA once per circuit. GL = "+q.general.toLocaleString("en-US")+" VA at 3 VA/sq ft for general lighting and receptacles.",.12);
 para(left,1.011,13.07,"Cu AWG 14 at 15 A, 12 at 20 A, 10 at 30 A, 8 for HP1 and 6 for range. Check ampacity, lockout and motor ratings. Ground each circuit.",.115);
 heading(leg,6.803,7.916,"SERVICE ONE-LINE","DIAGRAM   /   NTS");
 const u=leg+.135,v=5.831;
 const tag=(x:number,y:number,t:string,h=.109)=>mark(u+x,v+y,t,h,ink);
 line(u,v,u+3.036,v,ink,.35);
 for(const a of [0,.12])line(u+a+.054,v-.111,u+a+.206,v+.111,ink,.25);
 ring(u+1.877,v,.315,ink,.35);tag(1.877,.002,"M",.166);
 tag(.691,.301,"EC1");tag(.74,-.314,"STUB");tag(1.877,-.563,"METER");
 box(u+2.751,v-.549,3.289,1.098,ink,undefined,.3);
 line(u+3.026,v,u+3.292,v,ink,.35);
 ring(u+3.292,v,.042,ink,.25);ring(u+3.876,v,.042,ink,.25);
 line(u+3.31,v+.018,u+3.845,v+.244,ink,.25);
 line(u+3.917,v,u+5.108,v,ink,.35);
 tag(3.579,-.282,"MD1");
 line(u+5.108,v-.32,u+5.108,v+.324,ink,.5);
 for(const z of [-.29,0,.29])arrow(u+5.108,v+z,u+6.807,v+z,.133,ink,.25);
 tag(4.695,.232,"L1");tag(7.207,.005,"LOADS");
 line(u+4.336,v,u+4.336,v-.963,ink,.25);dot(u+4.336,v,.037);
 for(let j=0;j<3;j++)line(u+4.069+j*.086,v-.963-.076*j,u+4.603-j*.086,v-.963-.076*j,ink,.25);
 tag(3.7,-.961,"GEC");
 line(u+5.108,v-.32,u+5.108,v-.953,ink,.25);
 box(u+4.894,v-1.136,.864,.37,ink,white,.25);tag(5.326,-.949,"SPD");
 tag(4.367,.731,"OUTDOOR SERVICE   /   200 A");
 const single=q.leg.map(v=>fmt(v/120));
 noteBlock(leg,4.178,7.916,"SERVICE AND GROUNDING",[
 "Connected "+q.va.toLocaleString("en-US")+" VA before diversity. A "+single[0]+" A and B "+single[1]+" A. Confirm demand, conductors, available fault current and required ratings with final loads and utility.",
 "Mark MD1 emergency disconnect. Bond neutral, enclosure, grounding electrode system and metal piping at service. Include concrete-encased electrode. Isolate downstream neutrals.",
 "Stub EC1 out at T33. Set the 3 in. sleeve for 2 in. conduit before concrete. Confirm meter location with the utility. Keep 36 in. clear in front. See C-2 and S-11.",
 "Use tamper-resistant outlets. Set general outlets at 16 in., counters 44 in., vanities 42 1/2 in. and laundry 24 in. Set L1-21 on bookcase stiles. Use in-use covers outside."
 ],.797,1,.13);
 heading(right,6.803,8.949,"DEVICE KEY","NUMBERS REFER TO L1");
 deviceKey(right-.068,6.462,[["DUPLEX","DUPLEX"],["RANGE","125/250 V OUTLET"],["WEATHER","WEATHER RESISTANT"],["FIXED","FIXED OR SWITCHED"],["DISC","DISCONNECT"],["POPUP","COUNTER UNIT"],["CONTROL","WALL CONTROL"],["PAIR","SWITCH AND TIMER"]],.346);
 deviceKey(right+4.21,6.462,[["LIGHT","SURFACE LED"],["WET","WET LOCATION LED"],["STRIP","SENSOR LIGHT"],["TUBE","LINEAR TASK LIGHT"],["WALL","OUTDOOR SCONCE"],["MIRROR","VANITY BAR   /   90 IN."],["ALARM","SMOKE ALARM   /   30"]],.346);
 noteBlock(right,3.367,8.949,"LIGHTING AND LIFE SAFETY",[
  "First light gives group / circuit. Dashes show switch control. Suffix 3 marks three-way. T is a separate fan timer. Controls at 48 in. clear of pockets. Keep enclosed closet lights 12 in. from storage.",
  "SA1 to SA5   /   Photoelectric, hardwired, interconnected with battery backup. Keep clear of supply air. Test all five from each device. Use unswitched L1-30.",
  "Feed F1, F2 and continuous OA1 on L1-26. Time each bath exhaust separately. Use wet-rated shower and tub lights. Confirm fixture output, clearances and ratings. See M-1."
 ],.83,5,.134);
});
