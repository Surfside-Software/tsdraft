// The same clipped end planes, half spans and openings used in the framing
// schedule, elevations and drainage area. Model feet. Paper leader tips at the
// projection of the actual feature. No equipment dimensions inferred from ink.
import {d, B, M, layer, model, view, ink, mid, white, line, box, disk, loop, seg,
  arrow, detailName, scaleBar, caps, put, type Point, type Sheet} from "./drawing.mts";
import R from "../services/results.json" with {type:"json"};
import assert from "node:assert/strict";
const edge=[32,74,102] as const, metal=[140,156,162] as const;
const r=B.roof, L=B.span[0], front=-12, back=B.span[1], gy=12, y0=gy-r.half, y1=gy+r.half;
const a=-r.over,b=L+r.over, ry=gy-(r.ridge-r.entryZ)/r.pitch;
const g=L/2, w=11.54, p=g-w, q=g+w, apron=r.entryY;
const entrySlope=(r.entryZ-M.roof.eave)/w;
const width=b-a, area=width*(y1-y0)+(y0-apron)*(q-p);
const h0=gy-r.clip/r.pitch,h1=gy+r.clip/r.pitch,l=a+r.clip,u=b-r.clip;
const shedA=r.dormerY, shedB=M.roof.dormerEnd;
assert(Math.abs(area-M.roof.area)<1e-6);
assert(Math.abs((ry-y0)*r.pitch-w*entrySlope)<.00001);
assert(Math.abs(r.ridge-(gy-shedB)*r.pitch-r.dormerZ-(shedB-shedA)*r.shed)<.00001);
const contour:Point[]=[[a,y0],[p,y0],[p,apron],[q,apron],[q,y0],[b,y0],[b,y1],[a,y1]];
const cap=.13;
const ventEnds=[3,53];
assert(ventEnds[0]>l&&ventEnds[1]<u);
d.layer("S-ROOF",{color:7,lineweight:.35});
d.layer("S-ROOF-DRAIN",{color:5,lineweight:.3});
d.layer("S-ROOF-BELOW",{color:8,lineweight:.15});
d.layer("S-ROOF-OPEN",{color:7,lineweight:.25});
model("ROOF","S-ROOF",()=>{
  layer("S-ROOF-BELOW",()=>{
    const style={name:"S-ROOF-HIDDEN",pattern:[.573,-.319]};
    for(const y of [front,back])d.line([.44,y],[L-.44,y],{linetype:style,color:[169,169,169],lineweight:.15});
    for(const x of [0,L])d.line([x,front+.44],[x,back-.44],{linetype:style,color:[169,169,169],lineweight:.15});
  });
  // Eave gutters stop short of the rakes. No gutter runs across the gable face.
  loop(contour,ink,undefined,.5);
  for(const [x,z] of [[a,l],[b,u]]){
    seg([[x,h0],[z,gy],[x,h1]],ink,.35);
  }
  box(l,gy-cap,u-l,2*cap,ink,white,.3);
  line(ventEnds[0],gy,ventEnds[1],gy,edge,.4);
  for (const x of ventEnds)line(x,gy-.32,x,gy+.32,ink,.25);
  for(const x of [p,q]){
    const dir=x===p?1:-1;
    line(x,y0,g,ry,ink,.4);
    line(x+dir*.307,y0,g,ry-.443,mid,.18);
    line(x-dir*.307,y0,g,ry+.443,mid,.18);
  }
  box(g-cap,apron,2*cap,ry-apron,ink,white,.25);
  for(const x of [6,38]){
    box(x,shedA,12,shedB-shedA,ink,white,.4);
    for(let j=1;j<8;j++)line(x+1.5*j,shedA+.23,x+1.5*j,shedB-.245,metal,.15);
    for(const y of [shedA+.23,shedB-.245])line(x,y,x+12,y,mid,.25);
  }
  layer("S-ROOF-OPEN",()=>{
    const m=14.25,n=17.1,t=14.5,center=(m+n)/2;
    box(m,t,n-m,2.5,ink,white,.4);
    line(m,t,n,t+2.5,mid,.18);line(n,t,m,t+2.5,mid,.18);
    const nose=t-(n-m)/2;
    seg([[m,t],[center,nose],[n,t]],ink,.35);
    line(center,nose,center,t,ink,.25);
    for(const {x,y,nom,id} of R.holes){
      if(["F1","F2","KH"].includes(id)){
        box(x-.622,y-.628,1.244,1.398,ink,white,.35);
        for(const v of [-.27,0,.27])line(x-.48,y+v,x+.48,y+v,mid,.18);
      }else disk(x,y,.42,white,ink,.3);
      disk(x,y,nom/24,white,ink,.25);
    }
  });
  layer("S-ROOF-DRAIN",()=>{
    const s=a+.25,t=b-.25;
    box(s,y1,t-s,.5,edge,white,.3);
    box(s,y0-.5,p-s,.5,edge,white,.3);
    box(q,y0-.5,t-q,.5,edge,white,.3);
    for(const x of [p,q]){
      line(x,y0,x,apron,edge,.35);
    }
    for(const x of [0,L]){
      const sign=x===0?1:-1;
      for(const [y,v] of [[y0-.25,front],[y1+.25,back]]){
        arrow(x+sign*8,y,x+sign*1.21,y,.48,edge,.3);
        line(x,y,x,v,edge,.25);
        disk(x,y,.23,white,edge,.35);
        disk(x,v,.281,white,edge,.35);
        line(x-.197,v-.197,x+.197,v+.197,edge,.25);
        line(x-.197,v+.197,x+.197,v-.197,edge,.25);
      }
    }
  });
});
export function weather(s:Sheet){
 const k=.25;
 const v=view(s,"ROOF",[3.59,12.235],[a-.151,apron-.149,b+.15,y1+.634],48), {X,Y,mark}=v;
 const slope=(x:number,y:number,x1:number,y2:number,tx:number,ty:number,text:string)=>{
   arrow(X(x),Y(y),X(x1),Y(y2),.149,edge,.35);
   mark(tx,ty,text,.118,edge,x===x1?90:0);
 };
 const ratio=(k:number)=>Math.abs(k*12-5.25)<1e-4?"5 1/4 : 12":Math.abs(k*12-1.25)<1e-4?"1 1/4 : 12":(k*12).toFixed(2)+" : 12";
 v.dx([a,b],y1,42.131);
 v.dx([p,q],apron,-16.102);
 v.dy([y0,gy,y1],a,-4.081);
 v.dy([y0,y1],b,60.156);
 mark(28,13.315,"VENTED RIDGE     /     EL. "+(B.floor+r.ridge).toFixed(2),.126);
 mark(28,10.74,"50 FT CONTINUOUS",.107,edge);
 for(const x of [0,56]){
   const s=x? -1:1;
   for(const [t,msg] of [[front,"T35"],[back,"T83"]] as const){
     const j=x+s*1.608;
     mark(j,t,"DS",.111,edge);
     mark(j,t+(t<0?.894:-.887),msg,.108,edge);
   }
   arrow(X(x+.643*s),Y(gy),X(x-.746*s),Y(gy),.11,edge,.25);
   mark(x-.604*s,gy+2.607,"12:12",.104,edge,90);
 }
 for(const x of [12,44]){
   slope(x,6.611,x,-2.597,x+.846,2.37,ratio(r.shed));
   mark(x,8.237,(x<g?"D1":"D2")+"   /   STANDING SEAM",.111);
 }
 for(const x of [4,35,52.5])slope(x,x===35?4.332:6.992,x,-3.773,x-.838,1.733,ratio(r.pitch));
 for(const x of [9.676,28,46.48])slope(x,22.363,x,30.996,x-.868,26.137,ratio(r.pitch));
 for(const x of [28-1.812,28+1.812]){
   const sign=x<28?-1:1;
   slope(x,-10.85,28+sign*6.633,-10.85,28+sign*4.25,-10.101,ratio(entrySlope));
 }
 mark(28,34.082,"ASPHALT SHINGLES",.138);
 mark(28,32.96,"TYPICAL MAIN SLOPES",.106,mid);
 for(const x of [12,44])arrow(X(x),Y(-7.169),X(x),Y(-10.988),.134,edge,.3);
 v.lead("WALL BELOW",[X(36.126),Y(33.943)],[34.896,36],"right");
 v.lead("6 IN. GUTTER",[X(23.003),Y(39.777)],[20.044,38],"right");
 const positions:Record<string,Point>={F2:[6.99,19.333],F1:[49.048,18],KH:[17.12,27.333],V2:[8.591,15.333],V1:[49.368,14],VK:[20.647,32.667],VU:[42.68,32.667],VR:[37.33,24.667]};
 for(const h of R.holes)mark(...positions[h.id],h.id,.116);
 v.lead("FLASHED CHASE",[X(19.965),Y(17.828)],[17.10,16.415],"right");
 v.lead("SADDLE",[X(19.675),Y(14.671)],[16.215,13.615],"right");
 v.lead("METAL VALLEY",[X(24.717),Y(1.915)],[23.667,ry+(23.667-g)*(ry-y0)/w],"left");
 v.lead("RIDGE",[X(29.443),Y(-7.619)],[g+cap,-6.517],"right");
 mark(28,7.062,"ROOF FRAMING   /   S-4",.117);
 detailName("S-1",1,"ROOF PLAN",1.538,7.677,5.237,48);
 caps(7.189,7.781,"DS    /    TO SIDE GRATES AT T35 AND T83",.113,"left",edge);
 caps(7.189,7.51,"COORDINATE WITH C-3 AND C-6",.11);
 scaleBar(14.024,7.536,4,k);
 put("PLAN NORTH MINI",19.014,7.717,0,.437);
}
