import {clearance,type Arena} from '../../../../packages/maps/index.mjs';
import {Sculpt,rgb,mix,random,type V,type C} from './mesh';
import {bank,noise} from './coast';
const clay=rgb(0x9b8c76),limestone=rgb(0xe1d2b5),basalt=rgb(0x838981),drySilt=rgb(0xa6a489);
export function stonework(b:Sculpt,a:Arena,height:(x:number,z:number)=>number){
 const compact=a.mode==='2v2',rng=random(compact?57_311:10_172);
 // Limestone flags on Lúa, larger basalt and limestone patchwork where the Estuario was rebuilt.
 for(const path of a.lanes){
  for(let n=1;n<path.length;n++){
   const p=path[n-1],q=path[n],len=Math.hypot(q.x-p.x,q.z-p.z),dx=(q.x-p.x)/len,dz=(q.z-p.z)/len;
   const width=compact?5.27:4.55,cols=5,rowWidth=width/cols,stride=compact?1.32:1.55;
   for(let j=0;j<cols;j++){
    const offset=-width*.5+rowWidth*(j+.5);
    for(let d=(j%2?.94:.63);d<len-.44;d+=stride){
     const x=p.x+dx*d-dz*offset,z=p.z+dz*d+dx*offset;
     if(bank(x,z)<4.34||clearance(a,x,z)<.62||a.cores.some(c=>Math.hypot(c.x-x,c.z-z)<4.65)||a.towers.some(c=>Math.hypot(c.x-x,c.z-z)<2.13))continue;
     const broken=noise(x*.15,z*.30),outer=j===0||j===cols-1;
     if(rng()<.13+(outer?.23:.04)*broken)continue;
     const half=(stride*.47)*(.85+rng()*.15),w=rowWidth*(.39+rng()*.08),y=.005+rng()*.008;
     const edge=(u:number,v:number,t=0):V=>[x+u*dx-v*dz,y+t,z+u*dz+v*dx];
     const border=[edge(-half,-w*.58),edge(-half*.73,-w),edge(half*.78,-w),edge(half,-w*.53),edge(half*.92,w*.73),edge(half*.43,w),edge(-half*.73,w),edge(-half,w*.54)];
     const color=mix(compact?clay:mix(basalt,drySilt,broken),limestone,.29+rng()*.54);
     for(let k=1;k+1<border.length;k++)b.tri(border[0],border[k],border[k+1],color,false);
    }
   }
  }
 }
 // Cracked exposed shoreline: local slabs are decor only and never straddle a playable shoulder.
 const sites=compact?[[-18,6.6],[-18,-6.8],[18,6.6],[18,-6.8],[-36,9.7],[36,-9.6]]:[[-37,9.1],[-37,-9.1],[37,9.1],[37,-9.1],[-11,8.5],[11,8.5]];
 const beds=compact?[rgb(0x667670),rgb(0x828a73),rgb(0xa3a68a),rgb(0xb5b39a)]:
  [rgb(0x4e6768),rgb(0x6a807c),rgb(0x899487),rgb(0xaaa994)];
 for(const [x,z] of sites)for(let i=0;i<5;i++){
  const px=x+(i-2)*.91,pz=z+(rng()-.5)*1.32;
  const r=.57+rng()*.5;
  if(clearance(a,px,pz)>-r-.31||bank(px,pz)<3.05)continue;
  const y=height(px,pz),h=.44+rng()*.64, lean=(rng()-.5)*.49;
  b.rings(px,pz,[[y-.48,r*.91,r*.70],[y+.06,r,r*.75],[y+h*.37,r*.87,r*.68,lean*.45],[y+h*.58,r*.91,r*.58,lean],[y+h*.71,r*.68,r*.55,lean],[y+h,r*.42,r*.42,lean]],beds,7,rng()*.73);
  // Lichen growing perpendicular to the bedding planes.
  for(let k=0;k<5;k++){const lx=px+lean+(rng()-.5)*r*.25,lz=pz+(rng()-.5)*r*.25,scale=r*.095;
   b.tri([lx-scale,y+h+.003,lz],[lx+scale,y+h+.003,lz-scale*.4],[lx+scale*1.3,y+h+.003,lz+scale],mix(beds[2],rgb(0xc3b97f),rng()),false);}
 }
}
