import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/instancedMesh';
import type {Scene} from '@babylonjs/core/scene';
import type {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Sculpt,paint,rgb,mix,type V,type C} from './mesh';
const steel=rgb(0x3c545c),edge=rgb(0x8e9b91),rock=rgb(0x525b65),brick=rgb(0x85694d),gold=rgb(0xe4b16b),brass=rgb(0xb5804c),ivory=rgb(0xe4ceb0);
const accents=[rgb(0x42c7b9),rgb(0xf17c64),rgb(0xc9a3e6)];
// Oriented tapered section for limbs, claws and the flying buttresses.
function spar(b:Sculpt,start:V,end:V,w:number,v:number,t:C){
 const dx=end[0]-start[0],dy=end[1]-start[1],dz=end[2]-start[2],len=Math.hypot(dx,dy,dz)||1;
 const up=Math.abs(dy)/len>.88?[1,0,0]:[0,1,0];
 let ax=dy*up[2]-dz*up[1],ay=dz*up[0]-dx*up[2],az=dx*up[1]-dy*up[0];const norm=Math.hypot(ax,ay,az)||1;ax/=norm;ay/=norm;az/=norm;
 const bx=(dy*az-dz*ay)/len,by=(dz*ax-dx*az)/len,bz=(dx*ay-dy*ax)/len;
 const pt=(p:V,r:number,i:number):V=>{const a=i*2*Math.PI/6;return [p[0]+r*(ax*Math.cos(a)+bx*Math.sin(a)),p[1]+r*(ay*Math.cos(a)+by*Math.sin(a)),p[2]+r*(az*Math.cos(a)+bz*Math.sin(a))];};
 for(let i=0;i<6;i++)b.quad(pt(start,w,i),pt(end,v,i),pt(end,v,i+1),pt(start,w,i+1),t);
}
function sculpt(kind:string,team:number){
 const b=new Sculpt(),a=accents[team]??accents[2];
 if(kind==='tower'||kind==='turret'){
  b.rings(0,0,[[0,1.3,1.3],[.2,1.43,1.43],[.38,1.18,1.18],[.57,1.12,1.12],[1.9,.76,.76],[2.12,.84,.84],[2.28,1.10,1.10],[2.46,1.09,1.09],[2.62,.76,.76]],[rock,edge,brick,rgb(0x677a79),brass,edge,steel,gold],8,.39);
  for(let i=0;i<4;i++){const t=i*Math.PI/2+.39,dx=Math.cos(t),dz=Math.sin(t);
   spar(b,[1.22*dx,.09,1.22*dz],[.83*dx,1.8,.83*dz],.26,.17,edge);
   spar(b,[.67*dx,2.38,.67*dz],[.90*dx,3.54,.9*dz],.18,.10,brass);
   spar(b,[.90*dx,3.54,.9*dz],[.41*dx,3.95,.41*dz],.10,.035,gold);}
  b.rings(0,0,[[2.50,.24,.24],[2.74,.47,.47],[3.3,.52,.52],[3.69,.06,.06]], [steel,a,mix(a,ivory,.3)],7);
 }else if(kind==='core'){
  b.rings(0,0,[[0,2.02,2.02],[.2,2.18,2.18],[.39,1.92,1.92],[.56,1.85,1.85],[.85,1.53,1.53],[.97,1.36,1.36]],[rock,edge,steel,brass,gold],12,.26);
  b.rings(0,0,[[.92,.1,.1],[1.34,.66,.66],[2.65,.99,.99],[3.22,.69,.69],[4.28,.035,.035]],[brass,a,mix(a,ivory,.19),a],6,.2);
  for(let i=0;i<6;i++){const t=i*Math.PI/3,dx=Math.cos(t),dz=Math.sin(t),s=i%2?.83:1;
    spar(b,[1.6*dx,.39,1.6*dz],[1.95*dx,1.21*s,1.95*dz],.24,.19,brick);
    spar(b,[1.95*dx,1.21*s,1.95*dz],[1.48*dx,2.25*s,1.48*dz],.19,.13,brass);
    spar(b,[1.48*dx,2.25*s,1.48*dz],[1.25*dx,2.55*s,1.25*dz],.135,.015,gold);}
 }else if(kind==='neutral'||kind==='monster'){
  // Hermit 'Campanero': a tidal scavenger living under a barnacled bronze bell.
  for(let i=0;i<3;i++)for(const s of [-1,1]){
    const z=-.64+i*.49;
    spar(b,[.53*s,.64,z],[1.21*s,.67,z-.13],.13,.14,brass);
    spar(b,[1.21*s,.67,z-.13],[1.54*s,.07,z-.32],.15,.035,brick);}
  b.rings(0,0,[[.33,.68,.92],[.50,.98,1.08],[.79,1.13,1.12],[.91,1.06,1.04],[1.09,.77,.84],[1.56,.63,.66],[1.79,.45,.53],[1.9,.25,.3]], [brick,steel,gold,brass,brick,brass,gold],10,.17);
  for(const s of [-1,1]){
   spar(b,[.38*s,.75,.73],[.48*s,1.03,1.08],.11,.12,brick);
   b.rings(.48*s,1.08,[[.94,.12,.12],[1.05,.15,.13],[1.14,.075,.08]],[ivory,steel],6);
   spar(b,[.6*s,.6,.51],[1.23*s,.73,.92],.14,.18,brick);
   spar(b,[1.23*s,.73,.92],[1.25*s,.65,1.45],.25,.25,brass);
   spar(b,[1.25*s,.65,1.45],[1.12*s,.66,1.81],.15,.023,gold);
   spar(b,[1.36*s,.71,1.47],[1.46*s,.8,1.76],.12,.015,ivory);}
  b.rings(0,-.12,[[1.83,.24,.22],[1.98,.22,.21],[2.05,.12,.13]], [gold,brass],7);
 }else if(kind==='minion'){
  // Tide porter: two stubby boots under a scalloped kettle-helmet, enamel shield and pike.
  for(const s of [-1,1])b.rings(s*.18,.015,[[.015,.15,.22],[.12,.16,.22],[.30,.105,.14]],[steel,brick],6);
  b.rings(0,0,[[.24,.29,.26],[.32,.37,.31],[.59,.31,.26],[.79,.39,.33],[.85,.23,.22]],[a,brick,a,brass],7,.2);
  b.rings(0,.01,[[.73,.26,.23],[.93,.31,.29],[1.07,.43,.39],[1.12,.41,.38],[1.29,.29,.25],[1.36,.1,.09]],[steel,steel,gold,a,gold],8,.17);
  b.panel(0,.87,.265,.26,.065,.028,ivory);
  b.rings(-.36,.11,[[.46,.17,.13],[.59,.25,.18],[.86,.24,.17],[.91,.12,.09]], [brass,a,gold],6);
  spar(b,[.37,.25,.1],[.48,1.44,.2],.047,.048,brick);spar(b,[.48,1.4,.2],[.49,1.69,.21],.12,.012,ivory);
 }else throw new RangeError('Unrecognized world entity '+kind);
 return b;
}
const atlases=new WeakMap<Scene,{mat:StandardMaterial,base:Map<string,Mesh>}>();
export function createWorldEntity(scene:Scene,kind:string,team:number):TransformNode{
 let atlas=atlases.get(scene);if(!atlas){atlas={mat:paint(scene,'faction-ink'),base:new Map()};atlases.set(scene,atlas);}
 const root=new TransformNode(kind,scene),key=kind+':'+team;let template=atlas.base.get(key);
 if(!template){template=sculpt(kind,team).build(scene,key,root,atlas.mat);template.parent=null;template.isVisible=false;atlas.base.set(key,template);}
 const clone=template.createInstance(key+'-unit');clone.isPickable=true;clone.parent=root;return root;
}
