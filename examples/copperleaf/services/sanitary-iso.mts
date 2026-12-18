import {d,layer,block,put,box,disk,line,fill,txt,loop,ink,mid,white,edge,blue,steel,red,U,R,fmt} from "./common.mts";
import {Iso, e,n,z,move,len,lerp,dry,slope, type P} from "./isometric-view.mts";
import assert from "node:assert/strict";

const W=R.waste,B=W.branches;
for(const dir of [1,-1]){
  block("ISO P TRAP "+(dir===1?"R":"L"),()=>{
    // Two continuous formed bends. The outlet and inlet are fixed grip points.
    const point=(u:number,v:number):P=>[dir*u,v];
    d.polyline([[0,0],point(.102,-.059),point(.151,-.144),point(.151,-.21),point(.49,-.21),point(.49,.015)],false,
         {lineweight:.40,color:ink,bulges:[0,-dir*Math.tan(Math.PI/12),0,dir,0]});
    line(dir*.435,-.077,dir*.545,-.077,ink,.25);
    line(dir*.435,-.116,dir*.545,-.116,ink,.25);
  });
}
const inch=(q:number)=>(q===1.5?"1 1/2":q)+'"';
export function waste(){
 const g=new Iso(2);
 const san=(k:string,p:P[],w=.5,prio=3)=>g.pipe("DRAIN","dw-"+k,p,w,prio);
 const tee=(k:string,p:P)=>g.tee("DRAIN","dw-"+k,p);
 const dryPipe=(key:string,points:P[])=>g.pipe("VENT","dv-"+key,points,.35,-4);
 function vent(tag:string,points:P[],side=1){
   const outlet=points.at(-1)!,v=R.holes.find(v=>v.id===tag)!;
   dryPipe(tag,points);g.part("roof-"+tag,"VTR",outlet);
   g.text(move(outlet,0,.295),tag+'   /   '+inch(v.nom)+' VTR',.145,dry,"center",0,"vtr-"+tag);
 }
 function co(tag:string,p:P,dir:number,rise=.51){
   const end=move(p,dir*.324,.324*slope),top=move(end,0,rise);
   san("co-"+tag,[p,end,top],.35);tee("co-"+tag,p);
   g.part("co-"+tag,"CLEANOUT",top);g.text(move(top,0,.214),"CO",.117,mid);
 }
 function trap(tag:string,pt:P,dir:number,rise:number,kind:string,title:string,align=0){
   g.part("trap-"+tag,"P TRAP "+(dir===1?"R":"L"),pt);
   const base=move(pt,dir*.49,.015),rim=move(base,0,rise);
   san("tail-"+tag,[base,rim],.4);
   g.part("rim-"+tag,kind,rim);
   if(tag==="SH1"||tag==="T2")g.tag(move(rim,tag==="SH1"?.877:-1.439,tag==="SH1"?-.454:-.71),tag,title);
   else if(tag==="KS")g.tag(move(rim,-.374,.593),tag,title);
   else g.tag(move(rim,align,kind==="STRAINER"?.674:.642),tag,title);
   return rim;
 }
 function arm(tag:string,name:string,base:P,x:number,rise=.704,kind="RIM",label=0){
   const tip=x<base[0]?e(base,x):n(base,x);
   const size=W.arms.find(p=>p[0]===name)![1] as number;
   san("arm-"+tag,[base,tip],.4);tee("arm-"+tag,base);
   g.along(base,tip,inch(size),.18,.55,.127,ink,"arm-"+tag);
   return trap(tag,tip,Math.sign(x-base[0]),rise,kind,name==="UTILITY TUB"?"TRAY":name==="KITCHEN"?"KITCHEN SINK":name==="WASHER"?"WASHER":name==="FLOOR SINK"?"PRIMED FLOOR SINK":"LAVATORY",label);
 }
 function wc(tag:string,p:P,x:number,f:number,h=.47){
    const elbow=move(p,Math.sign(x-p[0])*f,0),at=n(elbow,x),top=move(at,0,h);
    tee(tag,p);san(tag,[p,elbow,at,top],.5,6);
    g.part("rim-"+tag,"FLANGE",top);
    g.along(elbow,at,'3"',-.18,.45,.129);
    g.text(move(top,0,.304),tag,.157,ink,"center",0,"label-"+tag);
 }
 const up:P=[3.706,12.193],down=n(up,14.66);
 const tap=(x:number)=>n(up,x);
 const [u,k,r,b1,b2]=[4.695,6.23,7.363,8.688,10.237].map(tap);
 const join=[up,u,k,r,b1,b2,down];
 san("main",join,.70,7);
 for(const [i,p] of join.slice(1,-1).entries()){
   tee(["U","K","FS1","B1","B2"][i],p);
   const q=join[i+2];g.flow(p,q,i===4?.43:.65,ink,.169);
   const load=W.heads.at(-1-i)![2];
   g.along(p,q,i===4?'4" SS    /    '+load+" DFU":load+" DFU",-.213,i===4?.44:i===0?.248:i===3?.338:.46,.134,ink,"load-"+i);
 }
 const head=move(up,0,.625);
 san("rear",[up,head],.5);g.part("co-head","CLEANOUT",head);
 g.text(move(head,0,.217),'4" CO',.125);
 const outfit=tap(13.62),outtop=move(outfit,0,.971);
 const left=tap(13.21),right=tap(14.03),split=move(outfit,0,.82*slope);
 san("access-L",[left,split],.4);san("access-R",[right,split],.4);
 san("access-top",[split,outtop],.4);
 for(const [i,p] of [left,right,split].entries())tee("out"+i,p);
 g.part("co-exit","CLEANOUT",outtop);
 g.text(move(outtop,0,.228),'4" TWO-WAY CO',.126);
 g.flow(b2,down,1,ink,.23);
 g.text(move(down,.219,-.295),"T33   /   SS",.16,ink,"right");
 g.text(move(down,.219,-.541),"HOLD AT INV. "+fmt(U.drain.inv),.117,steel,"right");
 g.along(b2,left,'1/8" PER FT',.21,.50,.127);
 // Utility stack. The tray enters above the standpipe inlet.
 const u0=move(u,0,.602),u1=e(u0,9.738),u2=n(u1,9.078);
 const wtee=z(u2,17.15),ltee=z(u2,18.727);
 san("U",[u,u0,u1,u2,wtee,ltee],.53);
 g.along(u0,u1,'3"    /    '+B.U.dfu+" DFU",.225,.622,.141,ink,"b-U");
 g.flow(u1,u0,.694);
 co("U",move(u2,0,.321),1,.342);
 g.along(u2,wtee,'3"',.205,.714);
 const wm=arm("WM","WASHER",wtee,7.036,1.718,"STANDPIPE");
 arm("LT","UTILITY TUB",ltee,10.56,.817);
 g.call('22" STANDPIPE\n12" WEIR AFF',move(wm,0,-.856),move(wm,.393,-.478),"right");
 const vu0=z(ltee,20.576),vu1=n(vu0,9.873);
 vent("VU",[ltee,vu0,vu1,z(vu1,22.146)]);
 // Sink tailpiece and high loop. Do not draw a separate branch to the main.
 const k0=move(k,-.733,0),k1=e(k0,2.761),k2=n(k1,1.288);
 const ktee=z(k2,17.175);
 san("K",[k,k0,k1,k2,ktee],.4);
 g.along(k0,k1,'2"    /    '+B.K.dfu+" DFU",.224,.616,.138,ink,"b-K");
 g.flow(k1,k0,.644);
 co("K",move(k2,0,1.062),1,.479);
 g.along(k2,ktee,'2"',.179,.693);
 const ks=arm("KS","KITCHEN",ktee,2.474,1.254);
 const sink=move(ks,0,-.518),hi=move(sink,0,1.107);
 const x=e(sink,3.542),h=z(x,hi[1]),p=n(h,4.299),tapDw=move(p,0,-.74);
 san("dw",[sink,x,h,p,tapDw],.35);tee("dw",sink);
 g.part("rim-DW","HOSE",tapDw);
 g.tag(move(tapDw,-.089,-.406),"DW","DISHWASHER");
 g.call("HIGH LOOP",lerp(h,p,.37),move(h,.561,.466),"right");
 const vk0=z(ktee,20.245),vk1=n(vk0,2.518);
 vent("VK",[ktee,vk0,vk1,z(vk1,21.447)]);
 g.call("OFFSET AT JAMB",lerp(vk0,vk1,.669),[2.405,19.021],"right");
 // Floor sink. Independently trapped and primed.
 const r0=move(r,0,.538),r1=n(r0,5.592),rs=z(r1,14.522);
 san("FS1",[r,r0,r1,rs],.4);
 g.along(r0,r1,'2"   /   '+B.FS1.dfu+" DFU",-.198,.57,.124,ink,"b-FS1");
 const fs=arm("FS1","FLOOR SINK",rs,4.427,.556,"STRAINER");
 const vr=z(rs,19.47),vr1=n(vr,5.144);
 vent("VR",[rs,vr,vr1,z(vr1,21.449)]);
 // Primary bathroom: only water closets and shower share the downstream wet vent.
 const s0=move(b1,0,.657),b=(x:number)=>e(s0,x);
 const [sh,c1,a,l]=[10.125,11.673,12.546,14.588].map(b);
 san("B1",[b1,s0,sh,c1,a,l],.53);
 const ac=n(a,11.845),bc=n(l,13.843);
 const sa=z(ac,16.745),sb=z(bc,17.952);
 san("L1A",[a,ac,sa],.4);san("L1B",[l,bc,sb],.4);
 tee("L1A",a);
 arm("L1A","LAV 1A",sa,12.672,.794);
 arm("L1B","LAV 1B",sb,14.447,.794);
 const link=z(sa,18.973),v1b=e(link,bc[0]),m=z(link,21.381),o=n(m,13.56);
 dryPipe("V1B",[sb,v1b,link]);g.tee("VENT","dv-V1",link);
 vent("V1",[sa,link,m,o,z(o,22.154)]);
 for(const [p,t] of [[ac,sa],[bc,sb]])g.along(p,t,'2"',.182,.52);
 for(const [p,t] of [[sa,link],[sb,v1b]])g.along(p,t,'2"',.188,.53,.121,dry);
 wc("WC1",c1,14.249,.646,.72);
 const sh0=move(sh,.488,0),sh1=n(sh0,11.988);
 tee("SH1",sh);san("SH1",[sh,sh0,sh1],.4);
 trap("SH1",sh1,1,.435,"STRAINER","SHOWER");
 g.along(sh0,sh1,'2"',-.172,.51,.125);
 co("B1",b(9.158),-1,.551);
 g.along(s0,sh,'3"   /   '+B.B1.dfu+" DFU",-.221,.589,.131,ink,"b-B1");
 g.flow(sh,s0,.506);
 g.along(sh,l,'3"   WET VENT',.221,.217,.131);
 // Hall bathroom: the tub and vented lavatory enter independently ahead of WC2.
 const h0=move(b2,-.795,0),hb=(x:number)=>e(h0,x),c2=hb(5.955),y=hb(3.849);
 san("B2",[b2,h0,c2,y],.53);
 co("B2",hb(8.019),-1,.476);
 g.flow(c2,h0,.712);
 g.along(c2,h0,'3"    /    '+B.B2.dfu+" DFU",-.23,.526,.14,ink,"b-B2");
 g.along(y,c2,'3" WET VENT',.209,.359,.125);
 wc("WC2",c2,4.233,.64,.563);
 const t20=e(y,2.185),t21=move(t20,0,-.501),t22=n(t21,2.799);
 san("T2",[y,t20,t21,t22],.4);tee("T2",y);
 g.along(y,t20,'2"',.183,.56);
 trap("T2",t22,1,.452,"STRAINER","BATH TUB");
 const a20=move(y,0,-.601),a21=n(a20,6.478),lav=z(a21,5.206);
 san("L2",[y,a20,a21,lav],.4);
 g.along(a20,a21,'2"',-.179);
 arm("L2","LAV 2",lav,7.692,.789);
 const v20=z(lav,7.765),v21=n(v20,5.842);
 vent("V2",[lav,v20,v21,z(v21,9.263)]);
 // Tie each roof penetration and service end to the coordinated layout.
 g.call("6 IN. SLEEVE AT BOTH STEMS\nSEE S-11",lerp(b2,down,.63),[12.016,5.286],"left");
 return g;
}
