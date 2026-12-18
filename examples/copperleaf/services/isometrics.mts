import {d,layer,block,put,box,disk,line,fill,txt,loop,ink,mid,white,edge,blue,steel,red,
   leader,annotated,title,divide,arrow,sub,R} from "./common.mts";
import {Iso,dry} from "./isometric-view.mts";
import {waste} from "./sanitary-iso.mts";
import {domestic} from "./water-iso.mts";
export const supply=domestic();
export const drainage=waste();
for(const graph of [supply,drainage])graph.draw();
annotated("P-2","PLUMBING","ISOMETRICS",s=>{
 divide(16.529,.792,16.529,23.164);
 for(const g of [supply,drainage]){
    const x=g.base,first=g===supply;
    g.viewport(s);
    title("P-2",g.index,first?"DOMESTIC WATER ISOMETRIC":"SANITARY AND VENT ISOMETRIC",x+.432,1.29,8.455,0);
    txt(x+8.884,1.127,"PLAN   /   "+g.index+" ON P-1",.121,steel,"Sans","right");
    if(first)txt(x+9.294,1.519,'1/2" STOPS',.127,steel,"Sans","left");
    txt(x+15.367,1.52,first?R.water.totals[2].toFixed(1)+" WSFU    /    "+R.water.gpm+" GPM":R.water.totals[3]+" DFU    /    INDIVIDUAL FIXTURES",.148,ink,"Sans","right");
    line(x+9.288,1.29,x+15.367,1.29,ink,.35);
    sub(x+10.155,1.081,first?"COLD":"DRAIN",.117);
    sub(x+12.344,1.081,first?"HOT":"VENT",.117);
    sub(x+14.514,1.081,first?"TEE":"WYE",.117);
    line(x+9.317,1.081,x+9.982,1.081,first?blue:ink,.50);
    d.line([x+11.485,1.081],[x+12.139,1.081],{color:first?red:dry,lineweight:.4,linetype:first?"ISO HOT":"ISO VENT"});
    line(x+13.659,1.081,x+14.313,1.081,ink,.4);
    line(x+13.988,1.081,x+13.988-(first?0:.158),1.213,ink,.35);
    disk(x+13.988,1.081,.041,ink,ink,.18);
 }
});
