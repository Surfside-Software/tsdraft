// Local coordinates are those of the north end frame. X on this view
// is Y on the building plan. Heights are from the finished house floor.
import {d,box,line,loop,ring,dot,ink,mid,white,light,hrect,U,R,M,B,
  arrow,para,noteBlock,view,model,surface,fmt,schedule,annotated,
  sub,divide,pale,edge,blue,steel,center,dashed,type Point} from "./common.mts";
import {detailName} from "../structure/drawing.mts";
const A=R.attic,[a,b,sill,head]=A.extents;
const truss=M.frames.at(-1)!;
const ys=truss.nodes;
const [lo,hi]=[4+4/12,8+2/12];
const belt=B.wall.head/12+B.beams.TB2[1]/12;
const gage=(p:Point,q:Point,depth:number)=>{
  const [ux,uz]=[q[0]-p[0],q[1]-p[1]],length=Math.hypot(ux,uz);
  const dx=-uz/length*depth/24,dz=ux/length*depth/24;
  loop([[p[0]+dx,p[1]+dz],[q[0]+dx,q[1]+dz],[q[0]-dx,q[1]-dz],[p[0]-dx,p[1]-dz]],ink,pale,.25);
  line(...p,...q,edge,.13);
};
model("GABLE-HATCH","S-FRAM",()=>{
  surface(3.18,8,6.28,1.5,"rc",.35);
  for (const i of [12,15,14,17,47,46]){
    const [,j,k,area]=truss.members[i];
    gage(ys[j] as Point,ys[k] as Point,Number(area)/B.truss.thickness);
  }
  gage([3.18,ys[4][1]],[lo,ys[4][1]],3.5);
  for(const r of M.bracing.endLines.filter(q=>q.y>3.6&&q.y<9.4)){
    ring(r.y,r.z,.106,mid,.25);dot(r.y,r.z,.041);
  }
  // Interrupted stud beside, clear outline through the T29 web bay.
  for(const x of [a-.26,b+.01]) {
    d.rect([x,belt],.25,8,{color:mid,linetype:dashed,lineweight:.18});
    d.line([x+.125,belt],[x+.125,17.5],{color:mid,linetype:dashed,lineweight:.15});
  }
  for(const z of [sill-.146,head+.021])d.rect([a,z],b-a,.125,{color:mid,linetype:dashed,lineweight:.2});
  box(a,sill,b-a,head-sill,ink,white,.5);
  line(a+.02,sill+.02,b-.02,head-.02,light,.18);line(a+.02,head-.02,b-.02,sill+.02,light,.18);
});

export function access(s:import("./common.mts").Sheet){
 const p=view(s,"GABLE-HATCH",[5.69-(a+b)/2,4.11-belt],[3.14,8.45,9.51,16.31],12);
 p.dx([a,b],head,13.53);p.dy([sill,head],b,9.688);
 p.lead("H7   /   BRACE",[2.592,7.793],[5.611,12.984]);
 p.lead("T29   /   WEB",[2.536,6.433],[4.868,11.684]);
 p.lead("TB2\nNO CUT",[1.774,3.757],[4.093,9.034]);
 p.lead("GABLE STUDS\nBEYOND",[8.834,9.599],[b+.138,14.71]);
 p.lead("BOTTOM\nCHORD",[8.764,4.445],[9.313,9.813]);
 p.mark((a+b)/2,11.619,"AH1",.153);p.mark((a+b)/2,11.211,"ROUGH",.1);
 detailName("S-11",3,"NORTH GABLE ACCESS",1.364,1.41,5.008,12);
 para(6.637,2.226,3.49,"View south at T29. Sill 10 ft 1 1/2 in. above floor. Frame 23 x 31 in. rough for 22 x 30 in. clear. See B-6.",.114);
}
