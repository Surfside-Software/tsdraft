import {d,layer,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,
 U,R,M,B,arrow,heading,para,noteBlock,view,model,surface,hrect,fmt,schedule,annotated,sub,divide,
 ring,limit,dot,center,dashed,pale,faint,edge,blue,steel,red,dashdot,grid,cabinet,north,
 path,pair,key,vcol,wcol,title,mark,k,coords,stops,type Point,type RGB} from "./common.mts";
import assert from "node:assert/strict";
const WH=U.heater, ss=U.drain, W=R.water, WS=R.cross.W, SS=R.cross.SS, V=R.waste, g=R.laundry;
const WHc:[number,number]=[WH.x,WH.y], f=U.sink as Point, roof=R.holes.filter(x=>x.id.startsWith("V"));
const t=coords, L=U.laundry;
import A from "./risers.json" with {type:"json"};
const wet=U.waterEntry;
const highPipe=A.routes;
const end=(n:keyof typeof highPipe)=>highPipe[n].at(-1)! as Point;
const first=(n:keyof typeof highPipe)=>highPipe[n][0] as Point;
const shC=end("cw-shower"),shH=end("hw-shower");
const W0:Point=[51.5,-14],W1:Point=[wet.x,wet.y];
const cw:Record<string,Point[]>={
 service:[W0,[51.5,-6.374],[51.5,-5.304],[51.5,wet.y],W1],
};
const hw:Record<string,Point[]>={};
for (const [n,vertices] of Object.entries(highPipe))if(!n.startsWith("dry-"))
 (n.startsWith("cw-")?cw:hw)[n.slice(3)]=vertices as Point[];
const primer=end("cw-prime");
const inlets=[[end("cw-trunk"),end("hw-trunk")],[end("cw-lav2"),end("hw-lav2")],
 [end("cw-wc2")],[shC,shH],[end("cw-bath1")],
 [end("cw-left"),end("hw-lavL")],[end("cw-right"),end("hw-lavR")],
 [end("cw-kit"),end("hw-west")],[L.CW,L.HW],
 [end("cw-washer"),end("hw-washer")],[end("cw-tank"),first("hw-tank")]];
const lower=A.lower as Record<string,{tag:string,z:number,up?:number,points:Point[]}>;
function atStop(k:string,defaultAt:Point){
  return lower[k]?.points.at(-1)??defaultAt;
}
const dwStop=atStop("hot-dw",[24.1875,33.625]);
// The high pipe terminates at an open diamond. Only the lower branch
// continues to the terminal circle. Preserve both as named polylines.
function stubs(hot:boolean){
 const seen=new Set<string>();
 const c=hot?red:blue;
 const turns:Point[]=[];
 for(const [k,r] of Object.entries(lower))if(k.startsWith("hot-")===hot){
   path("low-"+k,r.points,c,.2,hot?dashed:undefined);
   const p=r.points[0];
   if(!seen.has(p.join(",")))turns.push(p);
   seen.add(p.join(","));
 }
 for(const [x,y] of turns){
   const a=.124;
   loop([[x-a,y],[x,y+a],[x+a,y],[x,y-a]],c,white,.25);
 }
}
block("PLUMB SUPPLY",()=>{ring(0,0,.218,blue,.35);dot(0,0,.078,blue);});
block("PLUMB HOT",()=>{ring(0,0,.218,red,.35);line(-.158,-.158,.158,.158,red,.25);});
block("PLUMB BIBB",()=>{
 line(-.087,-.354,.566,-.354,blue,.35);line(.566,-.354,.566,-.669,blue,.35);
 box(.407,-.722,.313,.077,blue,white,.25);
 ring(0,0,.246,blue,.35);line(0,-.239,0,-.354,blue,.35);
});
block("PLUMB INLET",()=>{ring(0,0,.288,blue,.35);});
block("PLUMB VALVE",()=>{
 for(const a of [1,-1])loop([[.333*a,-.243],[.333*a,.243],[0,0]],ink,a===1?white:ink,.25);
});
block("PLUMB OUTLET",()=>{
 ring(0,0,.251,ink,.35);
 dot(0,0,.109,ink);
});
block("PLUMB VENT",()=>{
 ring(0,0,.311,blue,.35);ring(0,0,.218,blue,.18);
 line(-.156,-.107,0,.138,blue,.25);line(0,.138,.156,-.107,blue,.25);
});
block("PLUMB CO",()=>{
 ring(0,0,.317,ink,.35);
 box(-.143,-.143,.286,.286,ink,pale,.25);
});
block("PLUMB RECEPTOR",()=>{
 box(-1/3,-1/3,2/3,2/3,steel,white,.35);
 for(const i of [-2,-1,0,1,2])line(i*.11,-.278,i*.11,.278,mid,.25);
});
layer("P-EQPM",()=>{
 ring(...WHc,WH.pan/24,steel,.3);ring(...WHc,WH.diameter/24,steel,.3);
});
layer("P-CW",()=>{
 for(const [q,p] of Object.entries(cw))path("cw-"+q,p,blue,["service","trunk","riser"].includes(q)?.5:.3);
 for(const p of [cw.entry,cw.wc2,cw.lav2,cw.shower,cw.left,cw.right,cw.tank,cw.trunk,cw.west,cw.prime])
    dot(...p[0],.105,blue);
 stubs(false);
 put("PLUMB BIBB",...atStop("hb-east",[11.915,-.26]),0,1,"hb-east");put("PLUMB BIBB",...atStop("hb-west",[18.639,36.26]),180,1,"hb-west");
 put("PLUMB VALVE",...W1,90,1,"water-main-valve");
 box(51.5-.124,-6.374,.248,1.070,mid,white,.2);
 line(51.5,-6.374,51.5,-5.304,blue,.4);
 line(51.094,-14,51.906,-14,blue,.5);
 for(const [j,pts] of inlets.entries())put(j===10?"PLUMB INLET":"PLUMB SUPPLY",...atStop("cold-"+(j+1),pts[0] as Point),0,j===9?.747:1,"cold-"+(j+1));
 // WH1 cold leaves the overhead line at a tee. Its stop is on the drop (1 / P-2).
 dot(...end("cw-tank"),.105,blue);
 path("seal-feed",[primer,f],blue,.2,dashed);
 put("PLUMB RECEPTOR",...f,0,1,"floor-sink-prime");
 ring(...primer,.106,blue,.25);

 arrow(51.5,-10.87,51.5,-9.09,.313,blue,.35);
});
layer("P-HW",()=>{
 for(const [q,p] of Object.entries(hw))path("hw-"+q,p,red,["trunk","bath","tank"].includes(q)?.4:.3,dashed);
 for(const p of [hw.lav2,hw.bath,hw.shower,hw.lavL,hw.west])
    dot(...p[0],.105,red);
 stubs(true);
 for(const [j,pts] of inlets.entries())if(pts[1])put("PLUMB HOT",...atStop("hot-"+(j+1),pts[1] as Point),0,j===9?.747:1,"hot-"+(j+1));
 put("PLUMB HOT",...dwStop,0,1,"hot-dw");
});
function legend(x:number,y:number,rows:[string,string,RGB?][],step=.439){
 for(const [i,[tag,label,col]] of rows.entries()){
    const z=y-i*step;
    if(tag==="solid")line(x+.103,z,x+.92,z,col,.4);
    else if(tag==="dash"||tag==="vent")for(let j=0;j<3;j++){
       line(x+.103+j*.315,z,x+.273+j*.315,z,col,.35);
       if(j<2&&tag==="vent")dot(x+.35+j*.315,z,.014,col);
    }
    else if(tag==="rise")dot(x+.523,z,.06,col);
    else put("PLUMB "+tag,x+.536,z,0,tag==="BIBB"?.242:.36);
    sub(x+1.356,z,label,.108);
 }
}
const pn="P-1";

// Waste runs follow the graded vertices checked by the drainage calculation, including the
// 45 degree branch entries and the upstream bath-only sections of the line.
const runs=V.branches;
const endOf=(id:keyof typeof runs)=>runs[id].points.at(-1)! as Point;

const TR=(x:number,y:number):Point=>[x,y];
const V2=TR(7,15+1/3),V1=TR(51,14),VU=TR(41,32+2/3),VK=TR(19,32+2/3),VR=TR(39,24+2/3);
const rises:[string,Point[]][]=[
 ["V2",[endOf("L2"),[5.32,15+1/3],V2]],
 ["V1A",highPipe["dry-V1A"] as Point[]],
 ["V1B",highPipe["dry-V1B"] as Point[]],
 ["VU",[endOf("U"),[41,g.lane],VU]],
 ["VK",[endOf("K"),[18.269,34.6666666667],[18.269,32+2/3],VK]],
 ["VR",[endOf("FS1"),[39,27.25],VR]]
];
const swing:[string,Point[]][]=[];
for(const [key,v] of Object.entries(V.offsets)){
  const tag=key==="K"?"sink":key;
  swing.push([tag+"-tail",[v.outlet as Point,v.weir as Point]],[tag,[v.weir as Point,v.tee as Point]]);
}
const traps:[string,Point[]][]=[
 ["washer",[g.weir as Point,endOf("U")]],
 ["standpipe",[g.stand as Point,g.weir as Point]],
 ["tray",g.tray as Point[]],["tray-tail",[t.tubU,g.tray[0] as Point]],...swing,
 ["dw",[t.dw,t.sink]],["FS1",[V.fsWeir as Point,endOf("FS1")]],["FS1-tail",[f,V.fsWeir as Point]]
];
layer("P-SAN",()=>{
 path("san-main",[[ss.x,ss.stop],[ss.x,ss.start]],ink,.6);
 for(const p of Object.values(runs)){
    path("waste-"+p.id,p.points as Point[],ink,p.diam===3?.5:.35);
    dot(...p.points[0] as Point,.115);
 }
 for(const [name,pts] of traps)path("trap-"+name,pts,steel,.3);
 for(const [j,a] of [t.wc2,t.lav,t.tub,t.wc1,t.left,t.right,t.shower,t.sink,t.dw,t.tubU,traps[1][1][0]].entries())put("PLUMB OUTLET",...a,0,1,"trap-drain-"+j);
 for(const [u,w] of [[t.wc1,endOf("WC1")],[t.wc2,endOf("WC2")],[t.shower,endOf("SH1")],[t.tub,endOf("T2")]])
   assert(Math.hypot(u[0]-w[0],u[1]-w[1])<.001);
 put("PLUMB RECEPTOR",...f,0,1,"floor-sink");
 for(const [j,p] of [[ss.x,-13.823],[ss.x,31.25],endOf("K"),endOf("U"),[10.625,17.25],[45.625,20.06]].entries())put("PLUMB CO",p[0],p[1],0,1,"cleanout-"+(j+1));
 for(const [q,r] of [[-8.3,-9.2,0],[4,2.77,0],[13.75,12.65,0],[23.272,22.271,0],[28.32,27.12,0]])arrow(ss.x,q,ss.x,r,.306,ink,.4);
 arrow(13.998,17.25,15.248,17.25,.273,ink,.4);arrow(26.58,17.25,27.833,17.25,.296,ink,.4);
 arrow(42.111,20.06,40.93,20.06,.284,ink,.35);
 arrow(26.982,31.25,28.25,31.25,.306,ink,.35);
});
layer("P-VENT",()=>{
 for(const [tag,p] of rises)path("dry-"+tag,p,blue,.3,dashdot);
 for(const h of roof){
    const term=rises.find(([tag])=>tag.startsWith(h.id))![1].at(-1)!;
    assert(Math.abs(h.x-term[0])+Math.abs(h.y-term[1])<1e-6);
    put("PLUMB VENT",h.x,h.y,0,1,"roof-"+h.id);
 }
});

function supply(s:import("./common.mts").Sheet){
 const {lab,lead}=pair(s,pn,1,"DOMESTIC WATER",["P-CW","P-HW","P-EQPM"]);
 for(const [x,y,name] of [[6.5,6.448,"BEDROOM 2"],[6.5,29.62,"BEDROOM 3"],[50.59,7.508,"STUDY"],[48.5,28.677,"PRIMARY"],[26,9.25,"GREAT ROOM"],[25.518,26.425,"KITCHEN"],[20,-6,"COVERED PORCH"],[36.789,30.746,"LAUNDRY"],[36.33,22.693,"PANTRY"]] as const)lab(x,y,name,.117,edge);
 lab(38.006,23.515,"WH1",.109);
 lead("TEE DOWN TO WH1\nCOLD STOP ON DROP",43.391,23.6875,end("cw-tank")[0]+.288,WH.y);
 lab(24.021,21.383,'1" COLD',.124,blue);
 lab(24.021,19.121,'3/4" HOT',.124,red);
 lab(43.951,18.789,'3/4"',.097,red);
 lab(47.993,5.679,'1 1/2"',.115,blue);
 lab(52.366,-13.303,"W",.142,blue);
 lab(11.915,-1.963,"HB1",.126,blue);
 lab(18.631,37.958,"HB2",.126,blue);
 lab(36.012,26.182,"FS1",.109);
 lab(g.D,33.375,"DR1",.104,edge);lab(g.W,33.446,"WM",.101);
 lab(41.285,31.94,"LT",.102);
 lab(24.997,32.169,"DW",.106);lab(21.588,32.169,"KS",.106);
 lab(2.24,15.997,"T2",.107);lab(5.273,16.323,"L2",.109);lab(3.629,20.47,"WC2",.106);
 lab(51.96,19.034,"L1A    /    L1B",.112);lab(50.637,16.884,"SH1",.113);lab(52.98,14.45,"WC1",.112);
 lead("STUB OUT AT T33\nSEE S-11",44.832,-12.947,51.5,-14);
 lead("OFFSET UP",46.475,-6.416,51.381,-5.809);
 lead("MAIN VALVE\n24 IN. AFF",50.391,3.201,wet.x-.157,wet.y+.226);
 lead("MIXER\nB-3",50.942,9.62,shC[0]-.089,10.801);
 lead("PRIMER",37.805,24.672,primer[0]-.087,primer[1]-.056);
 const wm=lower["cold-9"];
 assert.equal(wm.tag,"WM");assert.equal(lower["cold-10"].tag,"LT");
 const [wx,wy]=wm.points.at(-1)!,dx=41.33-wx,dy=39.338-wy,reach=.218/Math.hypot(dx,dy);
 lead("WASHER STOPS\nIN LT BASE",wx+dx,wy+dy,wx+reach*dx,wy+reach*dy,"right");
 lead("INSULATE AND\nSUPPORT AT WALL",18.734,7.915,14.751,5.857);
 lead("VACUUM BREAKER",14.902,39.201,18.125,36.823);
 lead("DW\nSTOP",dwStop[0]+1.86,dwStop[1]+.771,dwStop[0]+.204,dwStop[1]+.077,"right");
 lead("SERVICE   /   1 1/2 IN.",49.096,-8.324,51.5,-8.335);

}
function drains(s:import("./common.mts").Sheet){
 const {lab,lead}=pair(s,pn,2,"SANITARY DRAINAGE AND VENTS",["P-SAN","P-VENT"]);
 for(const [x,y,name] of [[6.5,6.448,"BEDROOM 2"],[6.5,29.62,"BEDROOM 3"],[49,6.37,"STUDY"],[48.5,28.677,"PRIMARY"],[26,9.25,"GREAT ROOM"],[25.518,26.425,"KITCHEN"],[20,-6,"COVERED PORCH"],[38.522,30.276,"LAUNDRY"],[38.403,22.954,"PANTRY"]] as const)lab(x,y,name,.117,edge);
 for(const [x,y,label] of [[4.641,20.561,"WC2"],[7.953,14.72,"L2"],[2.42,16.842,"T2"],[52.778,13.584,"WC1"],[48.964,13.236,"SH1"],
 [23.18,32.336,"KS"],[25.492,32.34,"DW"],[39.692,32.917,"LT"],[g.W,33.446,"WM"],[g.D,33.423,"DR1"],[38.26,25.278,"FS1"]] as const)lab(x,y,label,.109);
 for(const [x,y,label] of [[7.699,15.798,"V2"],[51.838,14.725,"V1"],[19.873,32.507,"VK"],[41.227,31.778,"VU"],[40.096,25.185,"VR"]] as const)lab(x,y,label,.104,blue);
 lab(21.83,18.027,'3"   /   B2',.137);lab(21.83,16.557,"6 DFU",.111);
 lab(44.977,19.268,'3"   /   B1',.121);lab(44.977,18.63,"7 DFU",.106);
 lab(38.245,8.93,'4" MAIN',.124);
 lab(38.245,8.197,"23 DFU",.104);
 lab(28.036,30.526,'2"   /   K',.115);
 lab(38.772,31.89,'3"',.102);
 lab(34.667,-13.801,"SS",.127);
 lab(37.326,-12.744,"T33",.106);
 lab(36.194,31.963,"CO",.104);
 lab(10.625,18.017,"CO",.097);lab(45.625,20.722,"CO",.097);
 lead("STANDPIPE",38.61,40.836,g.stand[0],g.lane+.254,"right");
 lead("SEPARATE INLETS",44.241,38.918,40.847,g.lane+.221);
 lead("SINK ARM BELOW SILL\nVENT BESIDE JAMB",16.828,39.24,19.121,34.954);
 lead("B1 WYE",31.465,21.782,36.252,18.738);
 lead("TWO-WAY CLEANOUT\nAT STUB-OUT",30.685,-8.479,36.091,-13.527);
 lead("1/8 IN. PER FT\nTO T33",32.82,-3.042,36.254,-4.881);
 lead("WET\nVENT",6.744,18.73,7.646,17.246);
 lead("L1A",50.036,23.658,50.46,21.117);
 lead("L1B",53.045,23.658,53.458,21.117);
 lead("WET VENT",47.61,21.684,49.144,20.062);
 lead("SLEEVE AT BOTH STEMS\nSEE S-11",39.285,-7.391,36.249,-11.2);

}
annotated(pn,"WATER","& SANITARY",s=>{
 supply(s); drains(s);
 const lo=.962,midX=11.763,hi=22.195;
 divide(11.455,.792,11.455,7.33);divide(21.874,.792,21.874,7.33);
 const u=U.waterLoads;
 const wt=schedule(midX,7.065,[2.379,1.517,1.197,1.555,1.58,1.513],"FIXTURE GROUPS   /   PIPE SIZES IN INCHES",
 ["LOCATION","WSFU","DFU","DRAIN","VENT","VTR"],
 [...u.map(([tag,,,w,q],j)=>{
   const v=["V1","V2","VK","VU","","VR"][j];
   return [tag,w||"-",q||"-",[runs.B1.diam,runs.B2.diam,runs.K.diam,runs.U.diam,"-",runs.FS1.diam][j],v||"-",roof.find(t=>t.id===v)?.nom??"-"];
 }),["TOTAL",W.totals[2].toFixed(1),W.totals[3],4,"-","-"]],.33);
 heading(midX,3.37,9.74,"PIPE AND SYMBOL KEY");
 legend(midX,wt-.864,[["solid","COLD WATER",blue],["dash","HOT WATER",red],["SUPPLY","COLD OUTLET"],["HOT","HOT OUTLET"],["BIBB","HOSE BIBB"],["VALVE","VALVE"],["rise","CONNECTED TEE",blue]],.299);
 legend(midX+4.792,wt-.864,[["solid","DRAIN",ink],["vent","DRY VENT",blue],["OUTLET","WASTE OUTLET"],["VENT","VENT TO ROOF"],["CO","CLEANOUT"],["RECEPTOR","FLOOR SINK"]],.299);
 const y=wt-.864-6*.299,x=midX+5.319;
 loop([[x-.086,y],[x,y+.086],[x+.086,y],[x,y-.086]],ink,white,.25);
 sub(midX+6.148,y,"DROP TO LOW RUN",.108);
 para(midX,.999,9.74,"No dot at crossings. W and SS stub out at T33. Sleeve both stems per S-11. See C-2.",.113);
 schedule(lo,7.065,[2.395,1.257,6.542],"WATER DISTRIBUTION     /     1 ON P-2",
 ["SERVICE","SIZE  (IN.)","CONNECTION"],[
   ["W   /   T33","1 1/2","STUB-OUT   /   OFFSET UP AT PORCH"],
   ["ENTRY","1 1/2","FULL-OPEN MAIN VALVE WITH DRAIN   /   "+wet.valve*12+" IN. AFF"],
   ["COLD MAIN","1","HIGH DISTRIBUTION   /   CW"],
   ["HOT MAIN","3/4","WH1   /   "+WH.tank+" GAL   /   "+WH.w/1000+" KW   /   240 V"],
   ["GROUP FEED","3/4","BATHS, KITCHEN AND LAUNDRY"],
   ["FIXTURE STOP","1/2","WM STOPS IN LT BASE   /   DW AT KS"],
   ["WH1 COLD IN","3/4","FULL-OPEN VALVE AND EXPANSION CONTROL"],
 ],.33);
 schedule(hi,7.065,[2.197,2.178,1.672,3.965],"DRAIN CONNECTIONS     /     2 ON P-2",
 ["OUTLET","ARM  (IN.)","VENT","CONNECTION"],[
   ["L1A, L1B, L2","1 1/2","V1, V2","INDIVIDUAL DRY VENTS"],
   ["SH1, T2","2","V1, V2","WET VENT VIA LAV"],
   ["WC1, WC2","3","V1, V2","WET VENT VIA LAV"],
   ["KS, DW","2","VK","DW ABOVE KS TRAP"],
   ["LT","1 1/2","VU","ABOVE WM INLET"],
   ["WM","2","VU","3 IN. STACK"],
   ["FS1","2","VR","PRIMED TRAP"],
 ],.33);
 noteBlock(lo,3.37,10.194,"SUPPLY AND HOT WATER",[
   "Allow "+W.gpm.toFixed(1)+" gpm at "+U.water.source+" psi supply. Estimated residual "+Math.round(W.residual)+" psi. Verify static pressure at the meter. Insulate hot lines.",
   "Provide accessible stops, vacuum breakers at bibbs and arrestors at quick valves. Limit shower and tub to 120 F with compensating valves. WH1 full-open cold stop and expansion control. See E-1.",
   "Run relief full size, unvalved, visible unthreaded end 4 in. over FS1. Run pan drain and condensate separately. Air gaps at least two outlet diameters. Prime 2 in. FS1 trap. Keep access clear."
 ],.797,1,.13);
 noteBlock(hi,3.37,10.012,"DRAINAGE AND VENTING",[
  "Pitch 3 and 4 in. drains 1/8 in. per ft. Pitch smaller branches 1/4 in. per ft. Use wyes. Keep cleanouts accessible. Verify sewer availability, invert, cover and backwater protection.",
  "Dry vent lavatories. Wet vent remaining fixtures on separate bath branches. Rise 6 in. above highest flood rim before horizontal vent offsets. Terminate 12 in. above roof. See S-11.",
  "Connect DW above sink trap with high loop. Set 2 in. washer standpipe 22 in. above 12 in. trap weir. Provide air break. Connect separate 1 1/2 in. tray trap above washer at 3 in. stack."
 ],.797,4,.13);
});
