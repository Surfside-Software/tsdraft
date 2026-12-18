// Roof grid is in feet. Use uncut dormer deck and keep all added weight in
// the existing overframe allowance. Blocking and connections remain a design hold.
import {B,M} from "./drawing.mts";
const cut=M.frames.find(t=>t.id==="T07")!;
const R=B.roof;
export const cheek={front:-5,back:-4.578,leftRight:[[7,17],[39,49]] as const};
export const mainRoof=(u:number)=>R.ridge+R.pitch*(u-12);
export const shedRoof=(u:number)=>R.dormerZ+(u-R.dormerY)*R.shed;
export const supportRows=cut.nodes.slice(cut.nodes.length/2)
  .map(p=>p[0]).filter(y=>y>cheek.back && shedRoof(y)-mainRoof(y)>.60);
if(supportRows.length!==4)throw Error("Revisit dormer blocking and headroom.");
for(const pair of M.frames.filter(t=>(t.x>=6&&t.x<=18)||(t.x>=38&&t.x<=50))) {
 const top=pair.nodes.slice(pair.nodes.length/2);
 for (const u of supportRows)
   if(!top.some(n=>Math.abs(n[0]-u)<1e-6))throw Error("Sleeper not over node "+pair.id);
}
