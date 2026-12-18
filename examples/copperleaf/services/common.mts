// All services are in the same full-size coordinate system as the architectural plan.
// A screen of its real walls, outlines and swing arcs sits under the utility layers.
import {measureText,type Sheet,type Point} from "tsdraft";
import {d,layer,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,type RGB} from "../ref/Copperleaf/draft.mts";
import {border,plot} from "../ref/Copperleaf/sheet.mts";
import {linkSheet} from "../links.mjs";
import {wallRuns,porchPiers} from "../ref/Copperleaf/plan.mts";
import {k} from "../ref/Copperleaf/kitchen.mts";
import {bath} from "../ref/Copperleaf/baths.mts";
import {arrow,heading,para,noteBlock,span,scaleBar,view,model,surface,hrect,foot,fmt,M,B} from "../structure/drawing.mts";
import U from "./basis.json" with {type:"json"};
import lines from "./risers.json" with {type:"json"};
import R from "./results.json" with {type:"json"};
import assert from "node:assert/strict";
assert.deepEqual(U,R.assumptions);
assert.equal(k.washer,R.laundry.W);assert.equal(k.dryer,R.laundry.D);
export {d,layer,block,put,box,disk,line,fill,txt,loop,soft,ink,mid,white,light,graphite,sage,k,bath,border,plot,U,R,M,B,arrow,heading,para,noteBlock,span,scaleBar,view,model,surface,hrect,foot,fmt,type Sheet,type Point,type RGB};
export const faint:RGB=[189,192,194],pale:RGB=[238,239,239], edge:RGB=[123,129,133],steel:RGB=[45,55,62],blue:RGB=[26,66,104],red:RGB=[125,56,35],warm:RGB=[159,93,57];
const layers={
 "U-BASE":.15,"U-FIXT":.13,"U-SITE":.15,"U-ANNO":.18,"U-TABLE":.18,
 "M-AIR":.30,"M-REFR":.25,"M-DRAIN":.25,"M-EXH":.35,"M-DET":.25,
 "E-POWR":.25,"E-LITE":.25,"E-CTRL":.18,"E-FA":.30,"E-EQPM":.30,"E-DET":.25,
 "P-CW":.35,"P-HW":.30,"P-SAN":.40,"P-VENT":.25,"P-EQPM":.30,"P-DET":.25,
 "D-ISO-MIX":.35,"D-ISO-REL":.35,"D-ISO-CW":.50,"D-ISO-HW":.40,"D-ISO-DRAIN":.50,"D-ISO-VENT":.35,"D-ISO-MARK":.25,"D-ISO-FIT":.30,
 "D-M-DET":.25,"D-P-DET":.25,"D-E-DET":.25
};
for (const [name,lineweight] of Object.entries(layers))d.layer(name,{color:7,lineweight});
d.tableStyle({name:"SYSTEM SCHEDULE",textStyle:"Sans",textHeight:.102,horizontalMargin:.055,verticalMargin:.026,
  title:{textStyle:"Book",textHeight:.161,lineweight:.35},header:{textHeight:.10,lineweight:.25},data:{valign:"middle",lineweight:.15}});
d.leaderStyle({name:"SERVICE NOTE",textStyle:"Sans",textHeight:.109,arrowSize:.144,landing:.188,gap:.066,scale:1});
export const dashed={name:"SERVICE HIDDEN",pattern:[.39,-.165]};
export const center={name:"SERVICE LIMIT",pattern:[.54,-.10,.08,-.10]};
export const dashdot={name:"SERVICE VENT",pattern:[.27,-.11,.055,-.11]};
for (const p of [dashed,center,dashdot])d.linetype(p);
export const stops = {SS:R.cross.SS.x,W:R.cross.W.x,EC:R.cross.EC.x};
const original=d.build().entities;
const oldLayers=[...new Set(original.map(e=>e.layer))];
const a=bath.primary,b=bath.hall;
export const coords={
 tub:[b.west+15.75/12,b.south+8.56/12],
 lav:[b.east-2.5,b.south+11.73/12],wc2:[b.wcX,b.north-1],
 shower:[a.west+2,a.south+2.5],wc1:[a.wcX,a.south+1],
 left:[a.lavLeft+1.5,a.north-11.73/12],right:[a.lavLeft+4.5,a.north-11.73/12],
 sink:[23,35-12.4/12],dw:[25.5,33.92],tubU:R.laundry.drain as Point
} satisfies Record<string,Point>;

block("SERVICE WALLS",()=>{
 for(const [x,y,r,t] of wallRuns)box(x,y,r-x,t-y,edge,[229,230,231],.15);
 for (const ent of original) {
   if(!["A-DOOR","A-GLAZ"].includes(ent.layer))continue;
   if(ent.kind==="arc") d.arc(ent.center,ent.radius,ent.startAngle,ent.endAngle,{color:faint,lineweight:.13});
   else if(ent.kind==="polyline")d.polyline(ent.points,ent.closed,{color:ent.layer==="A-GLAZ"?faint:edge,lineweight:.13});
   else if(ent.kind==="line")d.line(ent.from,ent.to,{color:faint,lineweight:.13});
 }
});
block("SERVICE SITE",()=>{
 box(0,-12,56,12,faint,undefined,.18);
 for(const x of porchPiers)box(x-.69,-11.89,1.38,1.38,edge,pale,.18);
 for(const x of [.8,55.2])box(x-.69,-1.54,1.38,1.38,edge,pale,.18);
 for(const x of [.8,55.2])line(x,-11.2,x,-.85,faint,.15);
 line(.8,-11.2,23.55,-11.2,faint,.15);line(32.45,-11.2,55.2,-11.2,faint,.15);
 box(24,-15,8,3,faint,undefined,.2);box(29.375,36,5,7,faint,undefined,.2);
 for(let j=0;j<3;j++){
   line(24,-12-j,32,-12-j,faint,.15);line(29.375,40+j,34.375,40+j,faint,.15);
 }
});
block("SERVICE FIXTURES",()=>{
 const e=U.waterEntry;
 box(e.x-e.width/2,e.face,e.width,e.depth,edge,undefined,.18);
 line(e.x-e.width/2,e.face+e.depth-.062,e.x+e.width/2,e.face+e.depth-.062,edge,.18);
 const outline=(x:number,y:number,w:number,h:number)=>box(x,y,w,h,faint,undefined,.13);
 for(const [x,y] of [coords.left,coords.right,coords.lav])soft(x-.84,y-.562,1.68,1.124,.18,faint,white,.13);
 for(const [x,y,s] of [[b.wcX,b.north,-1],[a.wcX,a.south,1]]){
   outline(x-.77,Math.min(y,y+s*.6),1.54,.6);
   soft(x-.68,Math.min(y+s*.58,y+s*2.38),1.36,1.8,.62,faint,white,.13);
 }
 outline(1,b.south,32/12,5);soft(1.19,b.south+.19,32/12-.38,4.62,.5,faint,white,.13);
 outline(1,b.south+5,32/12,2.625);outline(b.lavLeft,b.south,5,1.75);outline(a.lavLeft,a.north-1.75,6,1.75);
 outline(a.west,a.north-1,a.lavLeft-a.west,1);
 outline(a.west,a.south,4,5);
 for(const x of [a.west,a.west+4])for(const y of [a.south,a.south+5])line(x,y,...coords.shower,faint,.13);
 const i=k.island;outline(i.x,i.y,i.w,i.h);
 outline(k.west,20.875,2.125,14.125);outline(k.edge,k.north,k.topEnd-k.edge,2.125);
 outline(k.west,26.25,2.33,3);outline(k.west,20.875,2.64,3.25);
 for(const yy of [26.91,28.59])for(const xx of [14.8,15.89])d.circle([xx,yy],.38,{color:faint,lineweight:.13});
 soft(21.625,33.18,2.75,1.59,.112,faint,white,.13);outline(24.5,32.875,2,2.125);
 outline(k.pantryLeft,26.5625,k.pantryRight-k.pantryLeft,1.25);
 outline(k.pantryRight-1.25,25.1875,1.25,1.375);
 const {x,y}=U.heater;outline(x-1.25,y-1.25,2.5,2.5);d.circle([x,y],1,{color:faint,lineweight:.13});
 outline(U.sink[0]-1/3,U.sink[1]-1/3,2/3,2/3);
 for(const xx of [k.washer,k.dryer]){outline(xx-1.125,32,2.25,32.5/12);d.circle([xx,33.46],.78,{color:faint,lineweight:.13});}
 outline(39.4375,32,2.375,3);soft(39.70833,U.laundry.tubBack-23/12,22/12,18.3/12,.15,faint,white,.13);
 outline(38.8125,28.1875,3,1.25);
 for(const [x,y,a,b] of Object.values(lines.chases))outline(x,y,a-x,b-y);
 for(const yy of [11.625,22.1875])outline(1,yy,7.8125,2.1875);
 outline(42.1875,11.1875,2,5.625);outline(44.1875,11.1875,3.625,1.25);
 for(const yy of [14.1875,20.15])outline(9.1875,yy,1.63,1.65);
});
for(const [lyr,what] of [["U-BASE","WALLS"],["U-SITE","SITE"],["U-FIXT","FIXTURES"]])
 layer(lyr,()=>put("SERVICE "+what,0,0,0,1,"screen-"+what.toLowerCase()));
export function path(id:string,points:Point[],color:RGB=ink,lineweight=.35,linetype?:typeof dashed){
 d.polyline(points,false,{id,color,lineweight,...(linetype?{linetype}:{})});
}
export function limit(x:number,y:number,w:number,h:number,c:RGB=light){
 d.rect([x,y],w,h,{color:c,lineweight:.18,linetype:center});
}
export function dot(x:number,y:number,r=.11,c=ink){disk(x,y,r,c,c,.18);}
export function ring(x:number,y:number,r=.19,c=ink,w=.25){disk(x,y,r,white,c,w);}
export function cross(x:number,y:number,r:number,c=ink,w=.25){
 line(x-r,y,x+r,y,c,w);line(x,y-r,x,y+r,c,w);
}
export function grid(x:number,y:number,w:number,h:number,dx:number,c:RGB=mid){
 for(let t=x+dx;t<x+w-.01;t+=dx)line(t,y,t,y+h,c,.13);
}
export function cabinet(x:number,y:number,w:number,h:number,c:RGB=ink){
 box(x,y,w,h,c,white,.35);box(x+.08,y+.08,w-.16,h-.16,c,undefined,.15);
}
let seq=0;
export const widths:{table:string;row:number;col:number;cell:string;required:number;allow:number}[]=[];
export function schedule(x:number,y:number,widthsIn:number[],title:string,header:string[],rows:(string|number)[][],rh=.384) {
 const w=widthsIn.reduce((a,b)=>a+b,0);
 const bottom=y-.78-rh*rows.length;
 for(const [r,cells] of [header,...rows].entries()){
   assert.equal(cells.length,widthsIn.length,title);
   for(const [j,t] of cells.entries()){
     const length=span(String(t),r?.102:.1);
     if(length>widthsIn[j]-.103)widths.push({table:title,row:r,col:j,cell:String(t),required:length+.11,allow:widthsIn[j]});
   }
 }
 if(span(title,.161,"Times New Roman")>w-.12)widths.push({table:title,row:-1,col:0,cell:title,required:span(title,.161,"Times New Roman")+.12,allow:w});
 layer("U-TABLE",()=>{
   d.table({id:"sv-table-"+ ++seq,style:"SYSTEM SCHEDULE",title,columns:widthsIn,at:[x,y],header,headerHeight:.35,
       titleHeight:.43,rowHeights:rows.map(()=>rh),rows:rows.map(row=>row.map((text,j)=>({text:String(text),align:j?"center":"left"})))});
   box(x,bottom,w,y-bottom,ink,undefined,.35);line(x,y-.78,x+w,y-.78,ink,.25);
 });
 return bottom;
}
export function rail(x:number=25.61){line(x,.77,x,23.18,edge,.25);}
export function divide(x:number,y:number,a:number,b:number){line(x,y,a,b,edge,.25);}
export function sub(x:number,y:number,text:string,ht=.117,c:RGB=ink){
 txt(x,y,text,ht,c,"Sans","left");
}
export function mark(x:number,y:number,text:string,h=.103,c:RGB=ink,align:"left"|"center"|"right"="center",mask=true){
 if(mask){const w=span(text,h)+.062;fill(align==="center"?x-w/2:align==="right"?x-w+.03:x-.03,y-h*.73,w,h*1.46,white);}
 txt(x,y,text,h,c,"Sans",align);
}
export function title(sheet:string,n:number,name:string,x:number,y:number,w:number,scale=32){
 const inch:Record<string,string>={4:"3",6:"2",8:"1 1/2",12:"1",16:"3/4",24:"1/2",32:"3/8",48:"1/4"};
 const cap=scale?'SCALE   '+inch[scale]+'" = 1\'-0"':"DIAGRAM   /   NOT TO SCALE";
 layer("G-ANNO-TITL",()=>{
  disk(x,y,.394,white,ink,.35);d.circle([x,y],.352,{color:ink,lineweight:.18});
  line(x-.394,y,x+w,y,ink,.4);txt(x,y+.164,String(n),.179,ink);txt(x,y-.151,sheet,.154,ink);
  const h=Math.min(.231,(w-.6)/span(name,1,"Times New Roman"));
  assert(h>.16,name);txt(x+.56,y+.095+h/2,name,h,ink,"Book","left");sub(x+.57,y-.147,cap,.102,mid);
 });
}
export function north(x:number,y:number){
 d.circle([x,y],.263,{color:mid,lineweight:.15});line(x-.47,y,x+.47,y,ink,.25);
 loop([[x-.29,y],[x-.04,y+.096],[x+.53,y]],ink,ink,.18);
 loop([[x-.29,y],[x-.04,y-.096],[x+.53,y]],ink,white,.18);
 line(x,y-.32,x,y+.32,mid,.13);
 txt(x+.67,y,"N",.15);txt(x,y-.48,"GRID NORTH",.094,mid,"Sans");
}
export function leader(id:string,message:string,at:Point,to:Point,side?:"left"|"right"){
 layer("U-ANNO",()=>d.leader(message.toUpperCase().split("\n"),{id:"sv-ld-"+id,at,to,style:"SERVICE NOTE",color:"ByLayer",...(side?{side}:{}),mask:{offsetFactor:1.11}}));
}
export function plan(s:Sheet,id:string,label:string,visible:string[],at:Point=[2.74,6.66]){
 const show=["U-BASE","U-FIXT","U-SITE",...visible];
 const freeze=[...new Set([...oldLayers,...Object.keys(layers).filter(n=>!show.includes(n))])].filter(n=>n!=="0");
 const k=12/32,X=(x:number)=>at[0]+k*x,Y=(y:number)=>at[1]+k*y;
 const p=(x:number,y:number):Point=>[X(x),Y(y)];
 layer("G-VPORT",()=>s.viewport(p(-1.35,-15.45),58.7*k,59.1*k,{id:"sv-plan-"+id,ratio:32,center:[28,14.1],frozenLayers:freeze}));
 title(id,1,label,1.22,1.247,8.56,32);
 scaleBar(17.11,1.235,4,k); north(23.62,1.465); rail();
 let n=0;
 const lab=(x:number,y:number,m:string,h=.104,c=ink,a:"left"|"center"|"right"="center",mask=true)=>mark(X(x),Y(y),m,h,c,a,mask);
 const lead=(m:string,x:number,y:number,u:number,v:number,side?:"left"|"right")=>leader(id+"-"+ ++n,m,p(x,y),p(u,v),side);
 return {p,k,X,Y,lab,lead};
}
export type Plan=ReturnType<typeof plan>;
export function annotated(id:string,name:string,level:string,fn:(s:Sheet)=>void){
 d.layout(id,plot,(s)=>{border(id,name,level);layer("U-ANNO",()=>fn(s));linkSheet(s,id);});
}
export function key(x:number,y:number,w:number,list:[string,string][],step=.375){
 for(const [i,[a,b]] of list.entries()){
  const yy=y-step*i;sub(x,yy,a,.115);sub(x+w,yy,b,.108,mid);
 }
}
export const vcol=25.942, wcol=6.19;


export const lined=(points:Point[],n:number,color:RGB=ink)=>{
 const q=(a:Point,b:Point)=>{const t=Math.atan2(b[1]-a[1],b[0]-a[0]);return [-Math.sin(t)*n/24,Math.cos(t)*n/24];};
 function face(h:number){
    const p:Point[]=[];
    for(const [i,[x,y]] of points.entries()){
       const a=q(points[i-1]??points[i],points[i-1]?points[i]:points[i+1]),b=q(points[i+1]?points[i]:points[i-1],points[i+1]??points[i]);
       const c=1+(a[0]*b[0]+a[1]*b[1])/((n/24)**2);
       assert(c>.01,"pipe reversal");
       p.push([x+h*(a[0]+b[0])/c,y+h*(a[1]+b[1])/c]);
    }
    return p;
 }
 loop([...face(1),...face(-1).reverse()],color,white,.25);
};

block("ELEC STRIP",()=>{
 const [w,h]=U.lighting.stripIn;
 box(-w/24,-h/24,w/12,h/12,ink,white,.35);
 line(-.864,0,.864,0,ink,.18);
});

// Matched plans. Same north, scale and model origins on both systems sheets.
export function pair(s:Sheet,id:string,n:1|2,label:string,visible:string[]){
 const offset=(n-1)*16.011, xc=8.513+offset;
 const show=["U-BASE","U-SITE","U-FIXT",...visible];
 const frozenLayers=[...new Set([...oldLayers,...Object.keys(layers).filter(t=>!show.includes(t))])].filter(t=>t!=="0");
 const k=.25,X=(x:number)=>xc+(x-28)*k,Y=(y:number)=>12.156+y*k;
 const p=(x:number,y:number):Point=>[X(x),Y(y)];
 layer("G-VPORT",()=>s.viewport(p(-1.35,-15.45),58.7*k,59.1*k,
  {id:"sv-plan-"+id+"-"+n,ratio:48,center:[28,14.1],frozenLayers}));
 title(id,n,label,1.256+offset,7.887,7.385,48);
 scaleBar(9.916+offset,7.82,4,k);north(14.962+offset,8.04);
 if(n===1){divide(16.529,7.333,16.529,23.164);divide(.827,7.333,32.212,7.333);}
 let j=0;
 const lab=(x:number,y:number,m:string,h=.108,c=ink,a:"left"|"center"|"right"="center",mask=true)=>mark(X(x),Y(y),m,h,c,a,mask);
 const lead=(m:string,x:number,y:number,u:number,v:number,side?:"left"|"right")=>leader(id+"-"+n+"-"+ ++j,m,p(x,y),p(u,v),side);
 return {p,k,X,Y,lab,lead};
}
