import {d,layer,block,put,box,disk,line,fill,txt,loop,ink,mid,white,edge,blue,steel,red,U,R,fmt} from "./common.mts";
import {Iso,e,n,z,move,len,lerp,slope,type P} from "./isometric-view.mts";
import assert from "node:assert/strict";
import A from "./risers.json" with {type:"json"};
type Leg="CW"|"HW";
const color={CW:blue,HW:red};
function shell(r:number,h:number,lw=.35){
 d.ellipse([0,0],[r,0],.501,{color:steel,lineweight:lw});
 for(const dir of [-1,1])line(dir*r,0,dir*r,-h,steel,lw);
 d.ellipse([0,-h],[r,0],.501,{startParameter:180,endParameter:360,color:steel,lineweight:lw});
}
block("ISO HEATER",()=>{
 shell(.736,2.412);
 for(const y of [-.087,-2.293])d.ellipse([0,y],[.736,0],.501,{startParameter:180,endParameter:360,color:mid,lineweight:.18});
 // Pan rim, drain cock and the two top connections.
 for(const y of [-2.472,-2.606]){
   d.ellipse([0,y],[.833,0],.501,{startParameter:151,endParameter:389,color:steel,lineweight:.30});
 }
 for(const i of [-1,1]){
    line(.833*i,-2.475,.833*i,-2.606,steel,.30);
    d.ellipse([.299*i,.0],[.071,0],.502,{color:i<0?red:blue,lineweight:.25});
    d.ellipse([.299*i,.0],[.036,0],.502,{color:i<0?red:blue,lineweight:.2});
 }
 line(.136,-2.384,.31,-2.48,mid,.35);
 line(.315,-2.48,.315,-2.592,mid,.35);
 line(.25,-2.553,.381,-2.553,mid,.3);
 line(.243,-2.434,.243,-2.311,mid,.25);
 line(.158,-2.311,.329,-2.311,mid,.3);
});
block("ISO EXPANSION",()=>{
 shell(.245,.542,.3);
 d.ellipse([0,-.207],[.245,0],.5,{startParameter:180,endParameter:360,color:mid,lineweight:.18});
 d.ellipse([0,0],[.048,0],.5,{color:blue,lineweight:.25});
 line(0,-.664,0,-.736,mid,.25);line(-.049,-.737,.049,-.737,mid,.3);
});
block("ISO PRIMER",()=>{
 loop([[-.109,.104],[.109,.104],[.109,-.053],[.059,-.124],[-.059,-.124],[-.109,-.053]],blue,white,.35);
 line(-.139,.054,.139,.054,blue,.25);
 line(-.054,-.165,.054,-.165,blue,.25);
 line(0,-.122,0,-.179,blue,.25);
});
block("ISO MIXER",()=>{
 disk(0,0,.134,white,ink,.35);disk(0,0,.077,white,ink,.25);
 line(.018,.017,-.098,-.105,ink,.5);
});
block("ISO HAND SPRAY",()=>{
 d.ellipse([0,0],[.161,0],.54,{color:steel,lineweight:.35});
 d.ellipse([0,0],[.102,0],.54,{color:steel,lineweight:.2});
 line(-.052,.082,0,.179,steel,.3);line(.052,.082,0,.179,steel,.3);
});
block("ISO BIBB",()=>{
 line(0,0,.261,-.15,blue,.4);line(.261,-.15,.261,-.306,blue,.4);
 for(const y of [-.237,-.27,-.304])line(.185,y,.338,y,blue,.25);
 disk(0,0,.082,white,blue,.3);line(0,.081,0,.189,blue,.3);
 d.ellipse([0,.198],[.129,0],.4,{lineweight:.25,color:blue});
 line(-.08,-.043,.08,.043,blue,.25);
});
block("ISO RELIEF",()=>{
 loop([[-.084,.061],[.076,.061],[.076,-.061],[-.084,-.061]],ink,white,.25);
 line(-.018,.061,-.018,.192,ink,.3);line(-.018,.192,.118,.269,ink,.25);
});
export function domestic(){
 const g=new Iso(1);
 const CW=(k:string,points:P[],w=.5,prio=5)=>g.pipe("CW","cw-"+k,points,w,prio);
 const HW=(k:string,points:P[],w=.4,prio=3)=>g.pipe("HW","hw-"+k,points,w,prio);
 const tee=(sys:Leg,k:string,p:P)=>g.tee(sys,sys.toLowerCase()+"-"+k,p);
 const tagKeys=new Set<string>();
 const stop=(tag:string,leg:Leg,at:P,style="STOP "+leg)=>{
   const key=Object.entries(R.water.measured.paths).find(([,a])=>a[0]===tag&&a[1]===(leg==="CW"?"cold":"hot"))?.[0];
   assert(key&&!tagKeys.has(key),tag+" "+leg);tagKeys.add(key);
   g.part("end-"+key,style,at);
 };
 function pair(tag:string,caption:string,c:P,h:P,y:number,face=0){
   const a=z(c,y),b=z(h,y+(tag.startsWith("L1")?-1:1)*(h[0]-c[0])*slope);
   CW(tag,[c,a],.4);HW(tag,[h,b],.4);
   stop(tag,"CW",a);stop(tag,"HW",b);
   g.tag(move(lerp(a,b,.5),face,-.436),tag,caption);
   const side=a[0]<b[0]?1:-1;
   if(tag==="L2"||tag==="L1A"||tag==="L1B"){
     g.along(a,c,'1/2"',side*.198,.573,.129,blue);
     g.along(b,h,'1/2"',-side*.181,tag==="L1B"?.367:.47,.129,red);
   }
 }
 function single(tag:string,caption:string,p:P,y:number){
   const a=z(p,y);
   CW(tag,[p,a],.4);
   stop(tag,"CW",a,tag.startsWith("HB")?"BIBB":"STOP CW");
   g.tag(move(a,0,tag.startsWith("HB")?-.639:-.419),tag,caption);
   if(tag.startsWith("WC"))g.along(p,a,'1/2"',tag==="WC2"?-.198:.198,.565,.134,blue);
 }
 function mix(tag:string,c:P,h:P,y:number,tub=false){
    const u=z(c,y+.321),v=z(h,y+.321),a=move(u,0,-.32),b=move(v,0,-.32);
    const m=move(lerp(a,b,.5),0,-.5*len(a,b)*slope);
    CW(tag,[c,u,a,m],.40);HW(tag,[h,v,b,m],.4);
    stop(tag,"CW",u);stop(tag,"HW",v);
    g.part("mix-"+tag,"MIXER",m);
    const side=tub?1:-1,elbow=move(m,0,1.61),out=move(elbow,.206*side,-.206*slope);
    g.pipe("MIX","mixed-"+tag,[m,elbow,out],.30,-7);
    g.part("shower-"+tag,"HAND SPRAY",move(out,0,-.179));
    if(tub){
      const down=move(m,0,-.613),spout=n(down,down[0]+.275);
      g.pipe("MIX","mixed-spout",[m,down,spout,move(spout,0,-.112)],.30,-7);
    }
    g.tag(move(m,0,tub?-1.197:-.463),tag,tub?"TUB / SHOWER":"SHOWER");
    g.along(u,c,'1/2"',.196,.524,.133,blue);
    g.along(v,h,'1/2"',-.196,.416,.133,red);
 }
 const C=(x:number)=>e([10.434,18.618],x),H=(x:number)=>move(C(x),0,-.489);
 // Inlet to the entry valve. The SH1 takeoff precedes the central fork.
 const top=n(C(10.434),12.019),valve=z(top,7.055),base=z(valve,5.612);
 const off=n(base,13.415),low=move(off,0,-.726),t33=n(low,14.887);
 CW("service",[t33,low,off,base,valve,top],.60,9);
 g.flow(t33,low,.58,blue,.188);g.flow(valve,top,.294,blue,.188);
 g.part("inlet-valve","ISOLATION",valve,90);
 g.art.push(()=>{
   const p=g.model(t33);line(...move(p,-.097,-.167),...move(p,.097,.167),blue,.50);
 });
 g.call("MAIN VALVE\n24 IN. AFF",move(valve,-.094,.134),move(valve,-.542,.604),"left");
 g.call("OFFSET UP",lerp(low,off,.5),move(low,-.925,-.144),"left");
 g.along(t33,low,'1 1/2" W',.215,.5,.154,blue);
 g.tag(move(t33,-.361,-.361),"T33","STUB-OUT");
 g.along(valve,top,'1 1/2" CW',.219,.427,.146,blue);
 const sh=n(top,11.429),fork=C(10.434),wh=C(9.627),kit=C(5.752),bib=C(4.989),bath=C(2.869);
 CW("entry",[top,sh,fork],.60);tee("CW","sh",sh);tee("CW","fork",fork);
 CW("trunk",[fork,wh,kit,bib,bath],.53,6);
 for(const [p,t] of [[wh,"tank"],[kit,"kitchen"],[bib,"hb1"],[bath,"wc2"]] as const)tee("CW",t,p);
 const hh=H(9.522),hk=H(5.731),hs=H(10.157),hb=H(2.238);
 HW("trunk",[hh,hk,hb],.50);
 tee("HW","tank",hh);tee("HW","kitchen",hk);
 g.along(bib,bath,'1" CW',.232,.472,.153,blue);
 g.along(hh,hs,'3/4"',-.223,.373,.137,red);
 g.flow(wh,kit,.814,blue);
 g.flow(hk,hb,.589,red);
 g.along(hk,hb,'3/4" HW',-.217,.534,.138,red);
 // The bathroom mains are high. Individual low fittings terminate at their stop.
 const a=C(12.086),b=C(14.329),end=C(14.738),ca=n(a,9.030),cb=n(b,11.684);
 const j=H(12.025),k=H(14.277),ha=n(j,9.451),hb1=n(k,12.105);
 CW("bath1",[fork,a,b,end],.5);
 HW("bath1",[hh,hs,j,k,hb1]);
 for(const [pos,tag] of [[a,"lavA"],[b,"lavB"]] as const)tee("CW",tag,pos);
 tee("HW","lavA",j);tee("HW","sh",hs);
 CW("A",[a,ca],.4);HW("A",[j,ha]);
 CW("B",[b,cb],.4);
 pair("L1A","LAVATORY",ca,ha,19.758);
 pair("L1B","LAVATORY",cb,hb1,21.026);
 const closet=n(end,15.076);
 CW("closet1",[end,closet],.4);
 single("WC1","",closet,9.125);
 const shower=e(sh,13.184),ang=n(hs,11.621),hot=e(ang,14.279);
 CW("shower",[sh,shower],.4);HW("shower",[hs,ang,hot]);
 mix("SH1",shower,hot,7.989);
 g.along(a,b,'3/4"',.22,.568,.138,blue);
 g.along(j,k,'3/4"',-.231,.477,.138,red);
 // Primary water heater and utility branch share the central takeoff.
 const tc=n(wh,8.105),th=n(hh,7.507);
 CW("tank",[wh,tc]);HW("tank",[hh,th]);
 tee("CW","heater",tc);tee("HW","heater",th);
 const tank:P=[7.806,10.042],cold=move(tank,.299,0),hotPort=move(tank,-.299,0);
 const check=z(tc,12.622),take=z(tc,11.734);
 CW("cylinder",[tc,check,take,cold],.50,1);
 HW("cylinder",[hotPort,th],.5,0);
 g.part("unit","HEATER",tank);
 g.text(move(tank,0,-1.085),"WH1",.199,ink,"center",0,"WH1","Book");
 g.text(move(tank,0,-1.48),U.heater.tank+" GAL",.121);
 g.text(move(tank,0,-1.79),U.heater.w/1000+" KW",.121);
 g.part("heater-valve","ISOLATION",check,90);
 tee("CW","expansion",take);
 const turn=e(take,9.117),bladder=move(turn,0,-.587);
 CW("expansion",[take,turn,bladder],.4);
 g.part("expansion-tank","EXPANSION",bladder);
 g.call("EXPANSION\nTANK",move(bladder,.248,-.339),move(bladder,.663,-.063),"right");
 g.call("COLD STOP",move(check,.092,.136),move(check,.542,.592),"right");
 g.along(check,tc,'3/4"',-.21,.28,.137,blue);
 g.along(hotPort,th,'3/4"',.198,.572,.137,red);
 g.flow(tc,check,.528,blue);g.flow(hotPort,th,.412,red);
 g.flow(fork,wh,.653,blue);
 const relief=move(tank,.738,-.491),span=e(relief,9.976),edgePan=move(tank,.831,-2.516),atSink=e(edgePan,9.534);
 const receptor:P=[9.755,6.146];
 for(const [id,p,q] of [["relief",relief,span],["pan",edgePan,atSink]] as const)
    g.pipe("REL","indirect-"+id,[p,q,z(q,6.691)],.35);
 g.part("tp","RELIEF",relief);
 g.part("indirect-sink","STRAINER",receptor,0,1.717);
 g.call("T&P RELIEF",lerp(span,z(span,6.691),.357),[10.369,8.926],"right");
 g.call("PAN DRAIN",lerp(edgePan,atSink,.43),[8.697,6.658],"left");
 g.tag(move(receptor,0,-.522),"FS1","AIR GAPS");
 const prime=n(tc,7.071),lc=n(tc,4.653),lh=n(th,5.127);
 CW("utility",[tc,prime,lc]);HW("utility",[th,lh]);
 tee("CW","prime",prime);
 g.along(prime,lc,'3/4"',.213,.55,.132,blue);
 g.along(lh,th,'3/4"',-.198,.252,.132,red);
 const pturn=e(prime,6.826),device=move(pturn,0,-2.064);
 CW("prime",[prime,pturn,device],.35);
 g.part("primer","PRIMER",device);
 g.call("PRIMER\nTO FS1",move(device,-.113,0),move(device,-.526,.169),"left");
 const lo=z(lc,19.962),hi=z(lh,19.237);
 CW("laundry-drop",[lc,lo],.4);HW("laundry-drop",[lh,hi]);
 tee("CW","WM",lo);tee("HW","WM",hi);
 const wmc=e(lo,3.485),wmh=e(hi,3.961),ltc=n(lo,5.793),lth=n(hi,6.239);
 for(const [tag,a,b,c,h] of [["WM",lo,hi,wmc,wmh],["LT",lo,hi,ltc,lth]] as const){
    CW(tag,[a,c],.4);HW(tag,[b,h]);
    stop(tag,"CW",c);stop(tag,"HW",h);
    g.tag(move(lerp(c,h,.5),0,-.725),tag,tag==="WM"?"WASHER":"TRAY");
 }
 // At the kitchen the exterior bibb tees off cold. DW is hot only.
 const kd=n(kit,1.654),hd=n(hk,2.082),ck=z(kd,16.965),ch=z(hd,16.504);
 CW("kitchen",[kit,kd,ck]);HW("kitchen",[hk,hd,ch]);
 g.along(kit,kd,'3/4"',.223,.545,.132,blue);
 g.along(hk,hd,'3/4"',-.21,.546,.132,red);
 tee("CW","bib",ck);tee("HW","dw",ch);
 const rear=n(ck,.812);CW("HB2",[ck,rear],.4);stop("HB2","CW",rear,"BIBB");
 g.tag(move(rear,0,-.716),"HB2","REAR");
 const dish=n(ch,3.021);HW("DW",[ch,dish]);stop("DW","HW",dish);
 g.tag(move(dish,.196,-.319),"DW","DISHWASHER");
 pair("KS","KITCHEN SINK",ck,ch,15.66);
 const front=n(bib,6.267);CW("porch",[bib,front]);
 single("HB1","PORCH",front,4.199);
 // Hall bath.
 const l=n(bath,4.615),o=n(hb,4.093),wcTurn=e(bath,1.677),wc=n(wcTurn,.842);
 CW("west",[bath,l,e(l,1.804)]);
 HW("west",[hb,o,e(o,2.926)]);
 tee("CW","L2",l);tee("HW","L2",o);
 CW("closet2",[bath,wcTurn,wc],.4);
 single("WC2","",wc,8.674);
 pair("L2","LAVATORY",l,o,6.437);
 mix("T2",e(l,1.804),e(o,2.926),5.892,true);
 assert.equal(tagKeys.size,Object.keys(R.water.measured.paths).length);
 return g;
}
