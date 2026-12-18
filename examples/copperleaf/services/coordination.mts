import {d,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,
  U,R,M,B,arrow,heading,para,noteBlock,view,model,surface,hrect,fmt,schedule,annotated,sub,divide,
  ring,limit,dot,center,dashed,pale,faint,edge,blue,steel,north} from "./common.mts";
import {detailName} from "../structure/drawing.mts";
const h=B.suspension;
const [u,v]=h.pairs, [a,b]=h.rows;
const r=(u+v)/2,c=(a+b)/2,seat=B.wall.seat/12;
model("SWING-PLAN","S-FRAM",()=>{
 box(0,-12,9.6,12,light,undefined,.18);
 box(0,-11.7,9.6,1,mid,pale,.25);box(0,0,9.6,.56,mid,pale,.25);
 for(const x of B.piers.slice(0,2))box(x-.5,-11.7,1,1,mid,white,.3);
 for(const x of h.pairs){
   box(x-.125,-11.7,.25,12.26,ink,white,.25);
   line(x,-11.7,x,.56,light,.15);
   for(const z of [-7.3,-3.4])box(x-.124,z-.07,.248,.14,ink,pale,.2);
 }
 d.rect([r-1.53,c-3.46],3.06,6.92,{color:edge,lineweight:.2,linetype:dashed});
 for(const q of R.hang){
   box(q.x-.212,q.y-.333,.424,.666,ink,white,.35);
   disk(q.x,q.y,.14,ink,ink,.2);disk(q.x,q.y,.055,white,white,.13);
 }
 line(0,-12,0,.56,ink,.3);
});
model("SWING-SEAT","S-CONN",()=>{
 for(const x of [-.125,0]){surface(x,0,.125,3.5/12,"wood",.3);}
 // Jacket spans both plies. No drill through the bottom chord.
 box(-.19,3.5/12,.38,.045,ink,pale,.3);
 for(const k of [-1,1]){
  const x=k<0?-.176:.15;
  box(x,-.27,.026,.56,ink,edge,.25);
  box(x-.024,-.04,.074,.04,ink,pale,.2);
  const t=k<0?-.94:.21;
  box(t,-.667,.73,.046,mid,pale,.25);
  box(t,-.621,.73,.046,light,undefined,.18);
  d.line([k*.196,-.696],[k*.196,-.542],{lineweight:.18,color:mid});
 }
 box(-.15,-.25,.30,.065,ink,steel,.25);
 box(-.205,-.25,.055,.065,ink,pale,.25);
 box(.15,-.25,.055,.065,ink,pale,.25);
 box(-.048,-.89,.096,.661,ink,white,.35);
 disk(0,-.219,.106,white,ink,.35);
 disk(0,-.219,.044,pale,ink,.25);
 disk(0,-.93,.112,white,ink,.35);d.circle([0,-.93],.061,{color:ink,lineweight:.25});
 box(-.088,-1.203,.176,.216,ink,pale,.35);
 for(let j=0;j<3;j++)soft(-.041,-1.37-j*.132,.082,.177,.033,ink,white,.25);
 line(0,-1.652,0,-1.777,ink,.35);
 arrow(0,-1.765,0,-2.011,.072,ink,.35);
});
import {access} from "./access.mts";
import {sleeves} from "./entries.mts";
annotated("S-11","HANGERS","& OPENINGS",(s)=>{
 divide(.9,12.1,21.62,12.1);divide(11.68,12.1,11.68,23.16);divide(10.46,.8,10.46,12.1);divide(21.63,.8,21.63,23.16);
 const p=view(s,"SWING-PLAN",[3.425,21.59],[-.22,-12.33,9.93,.73],24);
 p.dx([0,u,v],.56,2); p.dy([-11.2,a,b,0],[8.88,v+.212,v+.212,9.55],10.89);
 p.mark(u,-.675,"T03");p.mark(v,-.675,"T04");
 p.mark(5,c,"SEAT",.106);p.mark(5,c-.42,"BELOW",.106);
 p.lead("WRAP BOTH PLIES\nSEE 2 / S-11",[3.12,20.24],[u-.212,b]);
 p.lead("PANEL POINT",[3.12,19.1],[u-.125,-3.4]);
 p.lead("SEAT LIMIT",[3.12,18.15],[r-1.53,-6.5]);
 p.lead("EAST ROW",[3.12,17.05],[u-.212,a]);
 p.lead("C2",[9.69,15.46],[8.88,-11.2]);north(10.23,21.64);
 detailName("S-11",1,"SWING SUPPORT PLAN",1.36,13.16,5.03,24);
 para(6.78,13.698,4.52,"View up. Four hangers share 600 lb. Set out from wall faces on B-1. See S-4.",.118);
 const t=view(s,"SWING-SEAT",[16.55,20.54],[-.99,-2.05,.99,.39],4);
 t.dx([-.125,.125],.335,.62);
 t.lead("BRIDGE BOTH\nBOTTOM CHORDS",[14.81,21.76],[-.19,.316]);
 t.lead("STEEL CHEEK",[14.82,20.29],[-.176,-.082]);
 t.lead("PORCH SOFFIT",[14.68,17.84],[-.49,-.667]);
 t.lead("KEEP FINISH\nOFF ROD",[18.37,17.97],[.196,-.69]);
 t.lead("RETAINED PIN",[18.37,19.71],[.204,-.215]);
 t.lead("CLOSED EYE",[18.37,17.13],[.102,-.931]);
 t.lead("RATED LINK",[18.37,16.45],[.041,-1.31]);
 t.mark(.44,-1.928,"150 LB",.124);t.mark(.44,-2.019,"STATIC",.103);
 detailName("S-11",2,"SUSPENSION SECTION",12.23,13.16,4.71,4);

 para(17.36,13.7,3.89,"Connection intent. Select a rated assembly for swing arc and cyclic loading. See demands at right.",.118);
 access(s);sleeves(s);
 const x=22,w=10.12;
 schedule(x,23.03,[1.12,.97,1,1.53,1.36,1.36,1.42,1.36],"SWING HANGERS   /   STATIC LOADS",
 ["PAIR","X FT","Y FT","NODES FT","R1 LB","R2 LB","M LB-FT","60% M"],
 R.hang.map(q=>[q.pair,fmt(q.x),fmt(q.y),q.a.toFixed(1)+" / "+q.b.toFixed(1),q.left.toFixed(1),q.right.toFixed(1),q.M.toFixed(1),q.ply.toFixed(1)]),.393);
 noteBlock(x,20.025,w,"SUSPENSION DEMANDS",[
 "X is north from the south face. Y is west from the east face. Apply 150 lb at each eye. R1 and R2 are equivalent bottom node forces in order of increasing Y. Each pair takes 300 lb.",
 "Local moment = P a b / L for one point on a simple chord panel. Add ply bending to concurrent axial and gravity actions. See S-1 and S-7. Confirm seat weight, eccentric occupancy, acceleration, horizontal force and fatigue before selecting hardware.",
 "Reserve 8 in. along each pair for a captive saddle. Obtain a sealed reinforcement and connector layout. Check bearing, splitting, lateral restraint, web plate clearance, corrosion and pullout. No field drilling or notching."
 ],.8,1,.126);
 schedule(x,17.25,[1.03,1.17,1.36,1.46,1.16,1.36,1.21,1.37],"CEILING & ROOF RESERVATIONS   /   S-4 AND S-9",
 ["MARK","X FT","Y FT","ROOF +FT","OD IN.","PAIR IN.","JOIST IN.","EDGE IN."],
 R.holes.map(q=>[q.id,fmt(q.x),fmt(q.y),fmt(q.z),q.diam,fmt(q.truss),fmt(q.joist),fmt(q.joint)]),.343);

 para(x,13.464,w,"Roof levels are feet above finished floor. Clearances run from edge of each reserved hole to nearest truss ply, cross joist and panel edge block. Check all curbs, plates, seams, bracing and flashing.",.121);
 const A=R.attic;
 noteBlock(x,12.038,w,"ROOF, ACCESS AND SUPPORTS",[
 "Center openings between pairs. Block and flash each opening. Keep chords, collectors, blocking and edge straps intact. Support stacks independently. See M-1 and P-1.",
 "AH1   /   Weather-seal the removable panel. Return drainage plane at head, jambs and sill. Double jamb studs. Verify net wind, impact, anchors and truss plates at H7. No attic storage.",
 "Common roof volume "+A.area+" sq ft. Provide "+fmt(A.need)+" sq in. net free area at 1:300. Ridge 50 ft at 12.5 sq in./ft. Each eave 50 ft at 8 sq in./ft. Total "+fmt(A.avail)+" sq in. with "+fmt(A.share)+"% of required at ridge.",
 "Center vents between X 3 and 53 ft. Keep 1 in. air path over insulation. Screen and protect against rain. Vent overframes separately. Coordinate ridge slot and blocking with S-9.",
 "Carry HP1 on designed west wall brackets. No veneer support. WH1 base load 650 lb on 6.25 sq ft. Check actual reactions, anchorage, slab and floor sink reinforcing."
 ],.75,4,.125);
 schedule(x,7.959,[1.9,1.08,1.07,1.24,1.25,1.14,1.26,1.18],"FRONT SERVICE CROSSINGS   /   SLEEVES",
 ["STATION","S FT","STEM","CL EL.","SLEEVE OD","MAT IN.","FILL IN.","PAD FT"],
 Object.entries(R.cross).flatMap(([key,q])=>Object.entries(q.sections).map(([f,r])=>[(key==="EC"?"EC1":key)+"   /   T"+fmt(47+r.y),fmt(q.S),f,fmt(r.center),q.OD,fmt(r.gap),fmt(r.fill),fmt(q.clearToPad)])),.365);

 para(x,5.083,w,"Mat and fill are clearances to top of footing and underside of bedding. Pad is plan clear to nearest F3. EC1 rises at the porch. See C-2, E-1 and P-1.",.118);
 noteBlock(x,4.064,w,"SERVICE SLEEVES",[
 "Schedule 40 PVC sleeves. SS 6 in. and W 3 in., two pipe sizes or more over the carrier per FBC-R P2603.4. EC1 3 in. over 2 in. conduit. Set and brace sleeves before concrete. Seal annular space watertight.",
 "Offset No. 5 face bars at 1:6 to clear each sleeve by 1 in. minimum. See 4 / S-11. Do not cut bars. Shift ties to clear and add one tie each side of each sleeve.",
 "Stub SS, W and EC1 out at T33. Connect after the utility confirms main locations and depths. See C-2, E-1 and P-1."
 ],.929,9,.13);
});
