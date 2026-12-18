// Service sleeves through F2P and F1E. All detail coordinates and bend radii are feet.
// Face bars offset at 1:6 around each sleeve. No bar is cut.
import {d,layer,box,line,loop,ring,dot,ink,mid,white,light,hrect,U,R,M,B,fill,
  arrow,para,noteBlock,view,model,surface,fmt,schedule,annotated,heading,lined,limit,
  sub,divide,pale,edge,blue,steel,center,dashed,red,faint,mark,type Point} from "./common.mts";
import {detailName} from "../structure/drawing.mts";
import {material,rc} from "../structure/materials.mts";
import {houseCut,porchNose,slabEdge,dims} from "../structure/base-cuts.mts";

const id="S-11";
const exact=(value:number)=>value.toFixed(3);
const {ec,cage,water}=R.entries,c=U.conduit,e=U.waterEntry;
const f=B.floor,F=B.base-f,wall=B.axes[1],pier=B.axes[0];
const {W,EC}=R.cross;
const lo=c.lo-f,hi=c.hi-f,neck=ec.knee-f,cut=ec.cut-f;
const r=c.radius,b=c.od/24,z=(y:number)=>18.14+.02*(y+12)-f;
const wd=water.cl-f,shift=e.x-W.x;
const width=c.reserve/24;
function offset(p:Point,q:Point){d.line(p,q,{color:edge,lineweight:.13,linetype:center});}
function endx(x:number,y:number,l:number){
 d.polyline([[x,y],[x,y+l*.41],[x-.062,y+l*.45],[x+.062,y+l*.55],[x,y+l*.6],[x,y+l]],false,{color:ink,lineweight:.25});
}
const L=34.241,H=53.596;
const bottomBase=-5.571;
const fine=(x:number,z:number,r:number)=>{
 d.circle([x,z],r,{color:ink,lineweight:.4});
 offset([x-r-.148,z],[x+r+.148,z]);offset([x,z-r-.153],[x,z+r+.153]);
};
// Trim a bar path to the partial elevation between the break lines.
function clip(pts:Point[],lo:number,hi:number):Point[]{
 const at=(p:Point,q:Point,x:number):Point=>[x,p[1]+(q[1]-p[1])*(x-p[0])/(q[0]-p[0])];
 const out:Point[]=[];
 for(let i=1;i<pts.length;i++){
   let [p,q]=[pts[i-1],pts[i]];
   if(q[0]<=lo||p[0]>=hi)continue;
   if(p[0]<lo)p=at(p,q,lo);
   if(q[0]>hi)q=at(p,q,hi);
   if(!out.length)out.push(p);
   out.push(q);
 }
 return out;
}
model("ENTRY-CAGE","S-RBAR",()=>{
 for(const mark of ["F2P","F1E"] as const){
   const sec=cage.filter(q=>q.mark===mark),lift=mark==="F2P"?0:bottomBase;
   const {z,cap}=dims(mark);
   box(L,F+lift,H-L,cap-F,mid,undefined,.35);
   hrect(L+.024,F+lift+.029,H-L-.048,z-F-.058,.344,55,faint);
   line(L,z+lift,H,z+lift,mid,.2);
   for(const [j,[v,t]] of sec[0].levels.entries()){
     const a=(v-f)+lift;
     if(t>.64){box(L+.023,a-t/24,H-L-.046,t/12,ink,steel,.25);continue;}
     const pts:Point[]=[[L+.022,a]];
     for(const m of [...(sec[0].moves[String(j)]??[])].sort((p,q)=>p.x-q.x)){
       const b=m.level-f+lift,run=Math.abs(m.shift)/2;
       pts.push([m.x-m.half-run,a],[m.x-m.half,b],[m.x+m.half,b],[m.x+m.half+run,a]);
     }
     pts.push([H-.022,a]);
     d.polyline(clip(pts,L+.022,H-.022),false,{id:"cage-"+mark+"-"+j,color:ink,lineweight:.5});
   }
   for(const q of sec)fine(q.x,q.z-f+lift,q.od/24);
   for(const x of [L,H])endx(x,F+lift,cap-F);
 }
});

export function sleeves(s:import("./common.mts").Sheet){
 const q=view(s,"ENTRY-CAGE",[16.324-(L+H)/4,11.056],[L-.218,F+bottomBase-.212,H+.218,.104],24);
 q.dx([R.cross.SS.x,EC.x,W.x],[R.cross.SS.sections.F2P.center-f,lo,lo],.854);
 for(const [mark,shift] of [["F2P",0],["F1E",bottomBase]] as const){
    const {cap,z}=dims(mark);
    q.dy([F+shift,z+shift,cap+shift],L,L-.95);
    q.mark(L+1.031,F+shift+(mark==="F2P"?.792:.791),mark,.121);
    
    for(const u of cage.filter(v=>v.mark===mark)){
       const h=u.z-f+shift;
       const side=u.id==="W"?-1:1;
       q.mark(u.x+side*1.187,h+((u.id==="SS"&&mark==="F2P")?.37:u.id==="W"&&mark==="F1E"?-.23:.11),u.id==="EC"?"EC1":u.id,.12);
    }
 }

 detailName(id,4,"SERVICE SLEEVES",11.042,1.42,5.432,24);
 para(16.91,2.106,4.202,"View west. Both faces projected. Offset face bars at 1:6 to clear sleeves. Do not cut bars. See 4 / S-10.",.12);
 const y=schedule(10.964,5.526,[1.27,1.56,1.482,1.191,1.599,1.53,1.498],"STEM REINFORCING   /   SLEEVE CLEARANCES",
 ["STEM","SERVICE","S FT","SLEEVE OD","CL EL.","BAR EL.","CLEAR IN."],
 cage.map(q=>[q.mark,q.id==="EC"?"EC1":q.id,fmt(q.S),q.od,exact(q.z),exact(q.steel),fmt(q.gap)]),.357);
 para(10.964,y-.2,10.13,"Bar EL. is the nearest No. 5 face bar after offset. Clear is sleeve to bar, including sewer fall through the stem.",.118);
}
