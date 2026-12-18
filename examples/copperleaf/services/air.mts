import {d,layer,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,
 U,R,M,B,arrow,heading,para,noteBlock,view,model,surface,hrect,fmt,schedule,annotated,sub,divide,
 ring,limit,dot,center,dashed,pale,faint,edge,blue,steel,red,dashdot,grid,cabinet,north,
 path,plan,key,vcol,wcol,title,mark,k,type Point} from "./common.mts";
import routes from "./lines.json" with {type:"json"};
import assert from "node:assert/strict";
assert.deepEqual(routes,R.routing);
const env=R.env, gp=R.laundry, sf=2016;
block("MECH HEAD",()=>{
 cabinet(-.36,-1.5,.72,3,ink);
 for(let i=-5;i<=5;i++)line(-.21,.219*i,.092,.219*i,mid,.15);
 box(-.353,-1.31,.112,2.62,ink,ink,.18);
 for(const z of [-.85,0,.85])arrow(-.47,z,-1.8,z*1.48,.25,steel,.25);
});
block("MECH FAN",()=>{
 box(-.55,-.55,1.1,1.1,steel,white,.30);
 ring(0,0,.445,steel,.25);
 for(let i=0;i<3;i++){
  const a=i*2*Math.PI/3;
  const p=(x:number,y:number):Point=>[x*Math.cos(a)-y*Math.sin(a),y*Math.cos(a)+x*Math.sin(a)];
  loop([p(0,0),p(.35,.05),p(.26,.26),p(.082,.205)],steel,steel,.18);
 }
 dot(0,0,.081);
});
block("MECH OUTDOOR UNIT",()=>{
 cabinet(-1.75,-.75,3.5,1.5);
 grid(-1.55,.31,2.31,.32,.15,mid);
 line(.86,-.69,.86,.69,mid,.2);line(-1.65,.31,.86,.31,mid,.25);
 for(const j of [-1,0,1])arrow(j,.87,j,1.75,.25,mid,.25);
});
const oid=U.outdoor as Point;
layer("M-REFR",()=>{
 // Common portions are one drawn segment. The schedule counts each branch independently.
 path("ref-south",routes.ref[1] as Point[],blue,.35);
 path("ref-bedroom3",routes.ref[2].slice(0,3) as Point[],blue,.35);
 path("ref-north",routes.ref[3] as Point[],blue,.35);
 path("ref-great",routes.ref[0].slice(0,2) as Point[],blue,.35);
 path("ref-primary",routes.ref[4] as Point[],blue,.35);
 path("ref-main",routes.line as Point[],blue,.50);
 for(const [x,y] of [[43,14],[17.25,18.75]])dot(x,y,.12,blue);
});
layer("M-DRAIN",()=>{
 for(const [i,q] of routes.drains.entries()){
  const pp=i===0?q.slice(0,3):i===2?q.slice(0,4):i===4?[...q.slice(0,3),[38.25,R.interfaces.rear]]:q;
  path("condensate-"+(i+1),pp as Point[],red,.3,dashed);
 }
 for(const [x,y] of [[43.75,14.75],[16.625,18],[38.25,R.interfaces.rear]])dot(x,y,.115,red);
 for(const [x,y,X,Y] of [[23,18,24,18],[16.625,24,16.625,23],[16.625,11.5,16.625,12.5],[31,22,31,23],[43.75,9.2,43.75,10.2],[40,22.2,40,23.2],[39.66,28.625,38.66,28.625]])arrow(x,y,X,Y,.25,red,.25);
 box(37.917,25.667,2/3,2/3,red,white,.3);grid(37.917,25.667,2/3,2/3,.16,red);
});
layer("M-AIR",()=>{
 for(const [num,,x,y,,dir] of U.inside)put("MECH HEAD",Number(x),Number(y),dir==="S"?0:180,1,"head-"+num);
 const {x,y}=U.air;
 box(x-.81,-.22,1.62,.22,ink,white,.3);grid(x-.81,-.22,1.62,.22,.17,mid);
 box(x-.36,0,.72,1,mid,white,.25);
 cabinet(x-.81,1,1.62,.96,ink);
 for(const j of [-.47,0,.47])arrow(x+j,2.09,x+j*1.68,3.36,.25,ink,.25);
 arrow(x,-2.41,x,-.36,.295,ink,.25);
 const [bx,by]=U.overhead.box,[bw,bd]=U.overhead.caseIn;
 cabinet(bx-bw/24,by-bd/24,bw/12,bd/12,ink);
 line(36.4,26.54,37.60,27.06,ink,.25);line(37.60,26.54,36.4,27.06,ink,.25);
 put("MECH OUTDOOR UNIT",...oid,0,1,"hp1");
 limit(40.25,38.13,4.5,3.0,edge);
});
layer("M-EXH",()=>{
 for(const [tag,,x,y] of U.exhaust.slice(0,2))put("MECH FAN",Number(x),Number(y),0,1,"vent-"+tag);
 box(14.21,26.25,1.91,3,mid,white,.3);grid(14.21,26.25,1.91,3,.21,light);
 ring(15,27+1/3,.33,ink,.35);dot(15,27+1/3);
 box(k.dryer-1.125,32,2.25,32.5/12,ink,white,.3);
 ring(k.dryer,33.4,.734,mid,.25);
 box(k.dryer-.732,34.412,1.464,.161,steel,white,.2);
});
const id="M-1";
annotated(id,"HEAT PUMP","& AIR PLAN",(s)=>{
 const v=plan(s,id,"HEAT PUMP, VENTILATION AND EXHAUST",["M-REFR","M-AIR","M-DRAIN","M-EXH"]);
 const {lab,lead}=v;
 for(const [x,y,name] of [[6.9,8.9,"BEDROOM 2"],[6.9,31.3,"BEDROOM 3"],[48.5,7.35,"STUDY"],[49.1,31.25,"PRIMARY"],[33.5,10,"GREAT ROOM"],[25.04,30.62,"KITCHEN"],[20.4,-6,"COVERED PORCH"],[37.48,31.13,"LAUNDRY"],[35.93,23.1,"PANTRY"]] as const)lab(x,y,name,.119,edge);
 for(const [i,[,name,x,y,bt]] of U.inside.entries()){
   const q=Number(x)+(i<=2?-3.17:3.17);
   lab(q,Number(y)+.23,"FC"+(i+1),.14);
   lab(q,Number(y)-.31,String(bt)+" MBH",.1,mid);
 }
 lab(5,18.035,"F2",.133);lab(52.91,18.04,"F1",.133);
 lab(15.1,25.56,"KH",.119);
 lab(23.375,-3.19,"OA1   /   60 CFM",.128);
 lab(k.dryer,33.4,"DR1",.114);lab(k.washer,33.4,"W",.106,edge);
 lab(42.5,40.39,"36 IN. CLEAR",.103);
 lead("HP1   /   30 MBH\nWALL BRACKETS",48.01,39.17,44.25,37.62);
 lead("SEALED WALL ENTRY",39.56,37.55,41.375,35.5);
 lead("BB1",36.251,25.83,36.831,26.8-U.overhead.caseIn[1]/24);
 lead("FS1",36.74,24.88,37.98,25.667);
 lead("2 PAIRS TO BB1\nINSULATE SEPARATELY",24.71,21.77,25.12,18.75);
 lead('1 1/4" DRAIN\nSLOPE TO FS1',23.47,14.55,25.27,18);
 lead("200 CFM",17.36,30.95,16.104,29.23);
 lead("INTAKE UNDER\nPORCH ROOF",19.41,-2.31,22.565,-.13);
 
 const x=vcol,w=wcol;
 let y=schedule(x,23.07,[1.01,2.26,.94,1.0,.98],"HEAT PUMP   /   ROOM UNITS",["TAG","ROOM","MBH","PAIR FT","CD FT"],
 R.routes.map((r,i)=>["FC"+(i+1),r.room,U.inside[i][4],r.ref.toFixed(1),r.cd.toFixed(1)]),.398);
 para(x,y-.19,w,"Branch lengths are plan runs to BB1. Add "+fmt(R.pairMain)+" ft to HP1 plus rises and fitting allowances. CD is drain length in plan to FS1.",.124);
 y=schedule(x,19.17,[1.18,2.04,1.1,1.87],"AIR TERMINALS",["MARK","SERVICE","CFM","CONTROL"],
 [["OA1","8 IN. INTAKE",U.air.cfm,"CONTINUOUS"],["KH","6 IN. HOOD","200","LOCAL"],["F1","4 IN. BATH 1","70","TIMER"],["F2","4 IN. BATH 2","70","TIMER"],["DR1","DRYER","-","CLOSED LOOP"]],.381);
 heading(x,y-.66,w,"SYMBOLS");
 const yy=y-1.036;
 for(const [i,what] of ["HIGH WALL UNIT AND THROW","EXHAUST FAN TO ROOF","REFRIGERANT ROUTE","CONDENSATE TO FS1","BRANCH SELECTOR BOX"].entries()){
  const t=yy-i*.415;
  if(i<2)put(i===0?"MECH HEAD":"MECH FAN",x+.575,t,0,i===0?.103:.23);
  else if(i===4){cabinet(x+.21,t-.092,.474,.184);line(x+.21,t-.091,x+.684,t+.091,ink,.15);line(x+.21,t+.091,x+.684,t-.091,ink,.15);}
  else if(i===2)line(x+.066,t,x+.846,t,blue,.35);
  else for(let j=0;j<4;j++){line(x+.066+j*.208,t,x+.192+j*.208,t,red,.25);if(i===4)dot(x+.231+j*.208,t,.012,red);}
  sub(x+1.17,t,what,.111);
 }

 noteBlock(x,12.39,w,"HEAT PUMP AND CONDENSATE",[
  "HP1   /   30 MBH nominal, 36 MBH connected. Five independently controlled high wall units. No strip heat. Check 120% connection, latent duty and 5,400 VA allowance on E-1.",
  "Reserve 42 x 18 x 48 in. at HP1 with 7 in. behind and 36 in. clear in front. Anchor for wind above grade and required flood level. See B-5 and C-2.",
  "Run insulated pairs and controls below ceiling. Keep 7 ft clear. Support BB1 above pantry shelves. Allow front service and heater removal clear of vent VR.",
  "Pitch drains 1/8 in. per ft to FS1. Insulate. Provide cleanouts, overflow shutoff at each head and indirect connection with air gap. See P-1."
 ],1.02,1,.131);
 noteBlock(x,7.803,w,"VENTILATION AND EXHAUST",[
  "OA1   /   Supply 60 cfm continuously after filter and grille losses. MERV "+U.air.filter+" filter, motor damper, labeled manual override at the controller and indoor access. Keep intake clear of exhaust and vehicle sources.",
  "Vent each fan and the hood independently to west roof in smooth metal duct. Provide dampers, flashings and weather caps. Maintain air seals. See S-11 for reserved centers.",
  "Balance at installed pressure. Check bedroom air transfer with doors closed and concurrent kitchen and bath exhaust. No discharge into attic.",
  "DR1   /   Ventless condensing dryer with front reservoir and full-tank shutoff. No piped discharge. See B-2."
 ],.926,5,.13);
 heading(x,3.402,w,"DESIGN CONDITIONS");
 para(x,3.136,w,"Cooling "+U.envelope.summer+" F outside, "+U.envelope.inside+" F inside. Heating "+U.envelope.winter+" F outside, "+U.envelope.room+" F inside. Four occupants. 2,016 sq ft. Estimated cooling "+(env.total/1000).toFixed(2)+" MBH including "+(env.latent/1000).toFixed(2)+" latent. Heating "+(env.winter/1000).toFixed(2)+" MBH. See B-4 for envelope.",.132);
 para(x,1.912,w,"Confirm room loads, efficiencies, airflow and equipment at design conditions by Manual J and S. Verify line limits, charge, branch kit and electrical ratings with selected system.",.13);
});
