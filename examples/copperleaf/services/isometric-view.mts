// Developed isometrics in feet. The viewport plots one paper inch per diagram
// foot. Carry connectivity and diameters here. Actual runs and elevations stay
// in the coordinate model, never measured from this view.
import {d,layer,block,put,box,disk,line,fill,txt,loop,ink,mid,white,edge,blue,steel,red,
   leader,annotated,title,divide,arrow,type Sheet,type Point,type RGB} from "./common.mts";
import assert from "node:assert/strict";
export type P=Point;
export const slope=1/Math.sqrt(3);
export const e=([x,y]:P,u:number):P=>[u,y+slope*(u-x)];
export const n=([x,y]:P,u:number):P=>[u,y-slope*(u-x)];
export const z=([x,y]:P,v:number):P=>[x,v];
export const move=([x,y]:P,a:number,b:number):P=>[x+a,y+b];
export const lerp=(a:P,b:P,t:number):P=>move(a,t*(b[0]-a[0]),t*(b[1]-a[1]));
export const len=(a:P,b:P)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const unit=(a:P,b:P)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
export const dry:RGB=[26,83,97];
const hw={name:"ISO HOT",pattern:[.155,-.068]};
const dv={name:"ISO VENT",pattern:[.235,-.056,.03,-.056]};
for(const l of [hw,dv])d.linetype(l);
d.leaderStyle({name:"ISOMETRIC NOTE",textStyle:"Sans",textHeight:.122,arrowSize:.148,landing:.185,gap:.104,scale:1});
export const colors={CW:blue,HW:red,DRAIN:ink,VENT:dry,MIX:steel,REL:mid};
type Type=keyof typeof colors;
type Pipe={key:string,sys:Type,weight:number,a:P,b:P,gaps:[number,number][],priority:number};
type Label={at:P,text:string,h:number,c:RGB,angle:number,anchor:"center"|"left"|"right",id?:string,style:string};
const axis=(pt:P,v:P)=>pt[0]*v[1]-pt[1]*v[0];
const minus=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1]];
const isoLayers=Object.keys(colors).map(k=>"D-ISO-"+k);
const ids=["CW","HW","DRAIN","VENT"] as Type[];
for(const id of ids){
 const col=colors[id];
 block("ISO TEE "+id,()=>disk(0,0,.05,col,col,.18));
}
for(const sys of ["CW","HW"] as const){
 const c=colors[sys];
 block("ISO STOP "+sys,()=>{
   disk(0,0,.068,white,c,.35);
   if(sys==="CW")disk(0,0,.024,c,c,.15);
   else line(-.048,-.048,.048,.048,c,.25);
 });
}
block("ISO ISOLATION",()=>{
 for(const sign of [-1,1])loop([[0,0],[sign*.137,.096],[sign*.137,-.096]],ink,sign<0?ink:white,.3);
 line(0,0,0,.145,ink,.25);line(-.077,.145,.077,.145,ink,.3);
});
block("ISO VTR",()=>{
 // Open pipe with a short roof witness, differentiated from an outlet.
 const c=dry;
 for(const s of [-1,1]){
    line(.043*s,-.224+s*.025,.27*s,-.224+.27*s*slope,mid,.2);
    line(s*.043,-.224,s*.043,0,c,.25);
 }
 d.ellipse([0,0],[.043,0],.55,{color:c,lineweight:.3});
});
block("ISO CLEANOUT",()=>{
 d.ellipse([0,0],[.124,0],.52,{color:ink,lineweight:.3});
 d.ellipse([0,-.04],[.124,0],.52,{startParameter:180,endParameter:360,color:ink,lineweight:.25});
 for(const i of [-1,1])line(.124*i,-.04,.124*i,0,ink,.25);
 loop([[-.065,0],[0,.037],[.065,0],[0,-.037]],ink,white,.2);
});
block("ISO FLANGE",()=>{
 d.ellipse([0,0],[.175,0],.565,{lineweight:.35,color:ink});
 d.ellipse([0,0],[.112,0],.565,{lineweight:.25,color:ink});
 for(const i of [-1,1])disk(.143*i,0,.012,ink,ink,.15);
});
block("ISO STRAINER",()=>{
 loop([[-.216,0],[0,.216*slope],[.216,0],[0,-.216*slope]],ink,white,.35);
 for(let i=-2;i<3;i++){
   const k=i*.032;
   line(-.09+k,(.09+k)*slope,.09+k,(-.09+k)*slope,ink,.18);
 }
});
block("ISO STANDPIPE",()=>{
 d.ellipse([0,0],[.086,0],.55,{color:ink,lineweight:.3});
 for(const s of [-1,1])line(s*.086,0,s*.086,-.106,ink,.25);
 d.ellipse([0,-.106],[.086,0],.55,{color:ink,lineweight:.25,startParameter:180,endParameter:360});
});
block("ISO HOSE",()=>{
  d.ellipse([0,0],[.048,0],.55,{color:ink,lineweight:.25});
  for(const t of [-.065,-.124])line(-.067,t,.067,t,ink,.25);
  line(0,0,0,-.165,ink,.35);
});
block("ISO RIM",()=>{
 d.ellipse([0,0],[.099,0],.56,{color:ink,lineweight:.3});
 d.ellipse([0,0],[.053,0],.56,{color:ink,lineweight:.18});
});
export const left=[.824,16.529],right=[16.529,32.234];
export class Iso{
 index:1|2;
 origin:number;
 base:number;
 pipes:Pipe[]=[];
 labels:Label[]=[];
 parts:({key:string,pt:P,name:string,r:number,s:number})[]=[];
 art:(()=>void)[]=[];
 calls:{text:string,at:P,to:P,side?:"left"|"right"}[]=[];
 events:{through:string,under:string,point:P,width:number}[]=[];
 constructor(i:1|2){
   this.index=i;this.origin=i===1?6800:6900;this.base=(i===1?left:right)[0];
 }
 model(pt:P):P{return move(pt,this.origin,0);}
 sheet(pt:P):P{return move(pt,this.base,0);}
 pipe(sys:Type,key:string,points:P[],weight=.5,priority=0){
   for(const [i,a] of points.slice(0,-1).entries()){
     const b=points[i+1];assert(len(a,b)>.001,key);
     this.pipes.push({key:key+"_"+(i+1),sys,weight,a,b,priority,gaps:[]});
   }
 }
 part(key:string,name:string,pt:P,r=0,s=1){
    this.parts.push({key,pt,name:"ISO "+name,r,s});
 }
 tee(sys:Type,key:string,p:P){this.part("tee-"+key,"TEE "+sys,p);}
 text(at:P,text:string,h=.129,c:RGB=ink,anchor:Label["anchor"]="center",angle=0,id?:string,style="Sans"){
   this.labels.push({at,text,h,c,anchor,angle,id,style});
 }
 along(a:P,b:P,text:string,offset=.19,t=.5,h=.13,c:RGB=ink,id?:string){
   let angle=unit(a,b);
   if(angle>Math.PI/2+.0001||angle<=-Math.PI/2+.0001)angle+=Math.PI;
   if(angle>Math.PI)angle-=2*Math.PI;
   this.text(move(lerp(a,b,t),-offset*Math.sin(angle),offset*Math.cos(angle)),text,h,c,"center",angle*180/Math.PI,id);
 }
 tag(at:P,t:string,name="",anchor:Label["anchor"]="center"){
   this.text(at,t,.165,ink,anchor,0,"label-"+t);
   if(name)this.text(move(at,0,-.237),name,.116,steel,anchor);
 }
 call(text:string,at:P,to:P,side?:"left"|"right"){this.calls.push({text,at,to,side});}
 flow(a:P,b:P,t:number,c:RGB=ink,size=.158){
   const tip=this.model(lerp(a,b,t)),ang=unit(a,b);
   this.art.push(()=>d.hatch([tip,...[-1,1].map(i=>move(tip,-size*Math.cos(ang)+i*.253*size*Math.sin(ang),-size*Math.sin(ang)-i*.253*size*Math.cos(ang)))],{color:c}));
 }
 // Break the lower run at a crossing. Do not mask the front pipe or draw
 // a false tee. An intermediate connection always has its own named insert.
 cross(){
   for(const [i,p] of this.pipes.entries())for(const q of this.pipes.slice(0,i)){
     const v=minus(p.b,p.a),w=minus(q.b,q.a),g=minus(q.a,p.a),det=axis(v,w);
     if(Math.abs(det)<1e-7)continue;
     const t=axis(g,w)/det,u=axis(g,v)/det;
     if(Math.min(t,u,1-u,1-t)<-1e-6)continue;
     const point=lerp(p.a,p.b,t);
     if((Math.min(t,1-t)<1e-6&&Math.min(u,1-u)<1e-6)||this.parts.some(s=>s.key.startsWith("tee-")&&len(s.pt,point)<1e-6))continue;
     const [lo,hi,f]=p.priority<=q.priority?[p,q,t] as const:[q,p,u] as const;
     const sine=Math.abs(det)/len(p.a,p.b)/len(q.a,q.b);
     const half=.092/sine;
     this.events.push({point,under:lo.key,through:hi.key,width:2*half});
     lo.gaps.push([f-half/len(lo.a,lo.b),f+half/len(lo.a,lo.b)]);
   }
 }
 draw(){
   this.cross();
   for(const {sys,key,a,b,gaps,weight} of this.pipes){
     const linetype=sys==="VENT"?dv:sys==="HW"?hw:undefined;
     let start=0,no=0;
     for(const [end,next] of [...gaps.sort(([a],[b])=>a-b),[1,1]]){
       if(end>start+1e-6){
         const id="iso-"+key+"."+(++no);
         layer("D-ISO-"+sys,()=>d.line(this.model(lerp(a,b,start)),this.model(lerp(a,b,end)),
              {id,color:colors[sys],lineweight:weight,...(linetype?{linetype}:{})}));
       }
       start=next;
     }
   }
   layer("D-ISO-FIT",()=>{
     for(const draw of this.art)draw();
     for(const p of this.parts)put(p.name,...this.model(p.pt),p.r,p.s,"iso-"+p.key);
   });
   layer("D-ISO-MARK",()=>{
     for(const [j,l] of this.labels.entries()){
        d.text(this.model(l.at),l.text,{id:"iso-"+this.index+"-"+(l.id??"note-"+j),height:l.h,style:l.style,
           color:l.c,rotation:l.angle,align:l.anchor,valign:"middle"});
     }
   });
 }
 viewport(s:Sheet){
   const viewLayers=isoLayers.slice(this.index===1?0:2,this.index===1?2:4);
   if(this.index===1)viewLayers.push("D-ISO-REL","D-ISO-MIX");
   const frozenLayers=d.build().layers.map(l=>l.name).filter(n=>n!=="0"&&n!=="D-ISO-FIT"&&n!=="D-ISO-MARK"&&!viewLayers.includes(n));
   layer("G-VPORT",()=>s.viewport([this.base+.035,1.85],15.635,21.345,
     {id:"sv-iso-"+this.index,ratio:12,center:[this.origin+7.8525,12.5225],frozenLayers}));
   for(const [j,c] of this.calls.entries())d.leader(c.text.split("\n"),{id:"sv-ld-P-2-"+this.index+"-"+(j+1),at:this.sheet(c.to),to:this.sheet(c.at),style:"ISOMETRIC NOTE",color:"ByLayer",...(c.side?{side:c.side}:{})});
 }
}
