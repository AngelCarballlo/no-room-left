import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import type {Scene} from '@babylonjs/core/scene';
import {RawTexture} from '@babylonjs/core/Materials/Textures/rawTexture';
import {Texture} from '@babylonjs/core/Materials/Textures/texture';
import {VertexBuffer} from '@babylonjs/core/Buffers/buffer';
import {clearance,getArena, type Mode} from '../../../../packages/maps/index.mjs';
import {Sculpt,paint,rgb,mix,random,type V,type C} from './mesh';
import {createVision,type Sight} from './vision';
import {tideworks} from './tideworks';
import {bank,coastalGround,grainPixels,noise,river,smooth} from './coast';
import {stonework} from './stonework';
export {createWorldEntity} from './entities';

const grass=rgb(0x50724c),sage=rgb(0x749168),moss=rgb(0x344c45),slate=rgb(0x526561),cliff=rgb(0x3c5454);
const bronze=rgb(0xba864f),brass=rgb(0xe7bd78),wood=rgb(0x755941),salt=rgb(0xcdcab0);
const teamMark=[rgb(0x57dbcc),rgb(0xea8b7b)];
export function buildArena(scene:Scene,mode:Mode){
 const a=getArena(mode),compact=mode==='2v2',root=new TransformNode(a.label,scene),mat=paint(scene,'map-ink');
 const terrain=new Sculpt(),props=new Sculpt(),lights=new Sculpt(),shadows=new Sculpt(),rng=random(compact?8311:60319);
 const groundMat=paint(scene,'weathered-bank');
 const grain=RawTexture.CreateRGBATexture(grainPixels(128),128,128,scene,true,false,Texture.LINEAR_LINEAR_MIPNEAREST);
 grain.coordinatesIndex=1;grain.wrapU=grain.wrapV=Texture.WRAP_ADDRESSMODE;
 groundMat.ambientTexture=grain;
 const wav=(x:number,z:number)=>noise(x*.29,z*.38)*.7+noise(x*.095,z*.10)*.30;
 const {height}=coastalGround(a);
 // Sample continuous road shoulders and tonal slopes at vertices, not one flat colour per triangle.
 const step=.72,nx=Math.ceil((a.bounds.x+4)*2/step),nz=Math.ceil((a.bounds.z+4)*2/step);
 const uvs:number[]=[];
 for(let iz=0;iz<=nz;iz++)for(let ix=0;ix<=nx;ix++){
  const x=(ix-nx/2)*step,z=(iz-nz/2)*step,c=clearance(a,x,z),d=bank(x,z),y=height(x,z,c);
  const j=wav(x,z),sand=noise(x*.64,z*.54),fold=noise(x*.18+z*.10,z*.27);
  const turf=mix(compact?rgb(0x466653):rgb(0x35585a),compact?rgb(0x98a37b):rgb(0x859780),j*.94);
  const gx=(height(x+.21,z)-height(x-.21,z))/.42,gz=(height(x,z+.21)-height(x,z-.21))/.42;
  const slope=Math.hypot(gx,gz);
  const stratum=smooth((Math.sin(y*17+fold*2.7+x*.16)*.5+.5)*1.4);
  const ledge=mix(rgb(0x54645d),compact?rgb(0xbabd9f):rgb(0x9fb2a7),.24+stratum*.58);
  const heath=mix(turf,ledge,smooth((slope-.12)*1.24)*(.38+fold*.61));
  const shore=mix(rgb(0x6f7a68),rgb(0xc5bb91),.22+.65*sand);
  const side=mix(z>0?rgb(0xa3b193):rgb(0x9d986e),z>0?rgb(0xc3c8a9):rgb(0xcbba96),j*.77);
  const main=compact?1-smooth((Math.abs(z)-3)/1.7):smooth((Math.abs(z)-9)/4);
  const road=mix(side,mix(rgb(0xb4a38d),rgb(0xe2cdb1),.29+j*.53),main);
  let u=mix(heath,shore,smooth((c+1.00)/.96)*.86);u=mix(u,road,smooth((c+.38)/1.03));
  if(d<3.12&&c<0)u=mix(u,mix(rgb(0x2a6670),rgb(0x6b8982),j),smooth((3.12-d)/.85)*smooth(-c));
  const light=(1-.64*gx+.51*gz)/Math.hypot(gx,1,gz);
  const diffuse=(.69+.36*Math.max(0,Math.min(1,light)));
  terrain.p.push(x,y,z);terrain.c.push(u[0]*diffuse,u[1]*diffuse,u[2]*diffuse,1);uvs.push(x/8.2,z/8.2);
 }
 for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const i=z*(nx+1)+x,down=i+nx+1;terrain.i.push(i,down+1,i+1,i,down,down+1);}
 const floor=terrain.build(scene,'pickable-terrain',root,groundMat);floor.setVerticesData(VertexBuffer.UV2Kind,uvs,false);floor.isPickable=true;floor.metadata={arenaGround:true};
 // Meandering cut, coloured water and long foam threads. Raise only the three actual crossings.
 const water=new Sculpt();
 for(let z=-a.bounds.z-4;z<a.bounds.z+4;z+=.75){
  const k=river(z),l=river(z+.75),w=2.12;
  water.quad([k-w,-.57,z],[k+w,-.57,z],[l+w,-.57,z+.75],[l-w,-.57,z+.75],mix(rgb(0x307b83),rgb(0x399098),wav(0,z)),false);
  for(let j=0;j<3;j++){const v=rng()*3.8-1.9;water.tri([k+v,-.55,z],[k+v+.06,-.55,z],[l+v-.08,-.55,z+.65],rgb(0x79b2ac),false);}
 }
 water.build(scene,'eelgrass-channel',root,mat);
 function crossing(z:number,half:number,stone:boolean){
  const L=4.2,k=river(z),c=stone?slate:wood;
  for(let i=0;i<14;i++){const x=k-L+(i+.5)*(2*L/14);
   props.panel(x,-.25,z,2*L/14+.012,.27,half*2, mix(c,stone?salt:bronze,.09+rng()*.25));}
  for(const s of [-1,1]){props.panel(k,-.35,z+s*(half+.18),8.65,.42,.3,c);
   for(const f of [-1,-.38,.38,1]){props.rings(k+f*L,z+s*(half+.18),[[-.45,.24,.24],[.24,.24,.24],[.33,.16,.16],[.58,.13,.13]],[c,bronze,brass],6);}}
 }
 if(compact){crossing(0,3.55,true);crossing(12,3.9,false);crossing(-12,2.1,false)}
 else {crossing(16,3.25,true);crossing(-16,3.25,true);crossing(0,4,true)}
 const rotor=new Sculpt();tideworks(props,rotor,compact,height);
 const wheel=compact?rotor.build(scene,'lúa-tidewheel',root,mat):null;if(wheel)wheel.position.set(1.1,1.78,20.6);
 // Tapered amber medallion and irregular stone courses keep the main lock visible during combat.
 const deckZ=compact?0:16,deckX=river(deckZ);
 for(let i=0;i<13;i++)for(let j=0;j<4;j++){
  const x=deckX-3.85+i*.62+(j%2)*.14,z=deckZ+(j-1.5)*1.62;
  props.panel(x,.024,z,.55,.013,1.53,mix(slate,salt,.12+rng()*.23));
 }
 props.rings(deckX,deckZ,[[.040,.95,.95],[.047,.95,.95],[.054,.76,.76],[.057,.65,.65]],[brass,brass,slate],14);
 for(let k=0;k<4;k++){const a=k*Math.PI/2+.24,at=(n:number,v:number):V=>[deckX+Math.cos(a)*n-Math.sin(a)*v,.066,deckZ+Math.sin(a)*n+Math.cos(a)*v];
  props.tri(at(.70,0),at(.16,.11),at(.16,-.11),brass,false);}
 stonework(props,a,height);
 // Weather-worn paving follows each route; paired fragments make a broken course rather than confetti.
 for(const road of a.routes){if(road.radius<2.1)continue;
  const isStone=road.id==='procession'||road.id.endsWith('quay');
  for(let n=1;n<road.points.length;n++){const p=road.points[n-1],q=road.points[n],len=Math.hypot(q.x-p.x,q.z-p.z),dx=(q.x-p.x)/len,dz=(q.z-p.z)/len;
   for(let t=1.2;t<len;t+=isStone?1.55:2.55)for(const side of [-1,1]){
    if(rng()<.20)continue;const off=side*(road.radius*(.53+rng()*.18)),x=p.x+t*dx-off*dz,z=p.z+t*dz+off*dx;
    if(bank(x,z)<4.4||a.cores.some(c=>Math.hypot(c.x-x,c.z-z)<4.3))continue;
    const k=(isStone?.51:.32)+rng()*.23,d=.12+rng()*.19,ang=Math.atan2(dz,dx)+rng()*.52-.26;
    const edge=(u:number,v:number):V=>[x+u*Math.cos(ang)-v*Math.sin(ang),.013,z+u*Math.sin(ang)+v*Math.cos(ang)];
    const col=mix(isStone?rgb(0xb19d83):rgb(0x88936d),isStone?rgb(0xe0ceab):rgb(0xc0be90),rng()*.75);
    props.quad(edge(-k,-d*.52),edge(k*.63,-d),edge(k,d*.03),edge(k*.62,d),col,false);props.tri(edge(-k,-d*.52),edge(k*.62,d),edge(-k*.66,d*.91),col,false);
   }}
 }
 // Glaucous grasses and tiny thrift flowers break up ground without masking the designated reeds.
 for(let i=0;i<(compact?1500:2100);i++){const x=(rng()*2-1)*a.bounds.x,z=(rng()*2-1)*a.bounds.z,c=clearance(a,x,z);
  if(c>.05||c<-4.3||bank(x,z)<3||wav(x*.7,z*.7)<.36)continue;const y=height(x,z,c)+.015;
  for(let j=0;j<4;j++){const v=x+rng()*.47-.22,w=z+rng()*.38-.18,h=.12+rng()*.32;
   props.tri([v-.045,y,w],[v+.055,y,w],[v+.13,y+h,w+.045],mix(grass,sage,rng()),false);
   if(j===0&&rng()<.22)props.tri([v+.02,y+h-.04,w],[v+.15,y+h+.04,w],[v+.18,y+h-.05,w],rgb(0xd8ae94),false);}
 }
 const castShadow=(x:number,z:number,r:number)=>{
  const cx=x+.2*r,cz=z-.24*r;
  const v=(k:number,t:number):V=>{const xx=cx+Math.cos(t)*r*k,zz=cz+Math.sin(t)*r*k*.73;return [xx,height(xx,zz)+.065,zz];};
  for(let i=0;i<9;i++){const t=i*6.283/9,u=(i+1)*6.283/9,m=shadows.c.length;
   shadows.tri(v(0,t),v(1,t),v(1,u),rgb(0x172b32),false);shadows.c[m+3]=.4;shadows.c[m+7]=0;shadows.c[m+11]=0;}
 };
 // Salt-crusted outcrops and wind-pared coastal pines; restricted to solid banks.
 for(let i=0;i<(compact?390:530);i++){
  const x=(rng()*2-1)*(a.bounds.x+1),z=(rng()*2-1)*(a.bounds.z+1),d=clearance(a,x,z),y=height(x,z,d),h=.55+rng()*1.35;
  const reserved=compact?(z>16&&z<24&&Math.abs(x)<20):(Math.abs(Math.abs(z)-24)<3&&Math.abs(x)<8);
  if(d>-1.9||bank(x,z)<3.6||reserved)continue;
  if(rng()<.45){castShadow(x,z,h*1.23);
   props.rings(x,z,[[y-.22,h*.77,h*.64],[y+h*.37,h,h*.7],[y+h*.78,h*.75,h*.54,.12,-.1],[y+h,h*.31,h*.32,.23,-.09]],
    [cliff,slate,mix(slate,sage,.47)],5+rng()*3|0,rng()*Math.PI);
  }else if(d<-2.7&&rng()<.28){
   castShadow(x,z,2.1);const f=.85+.65*rng(),m=mix(rgb(0x294e44),rgb(0x3a6652),rng());
   props.rings(x,z,[[y-.15,.19*f,.18*f],[y+1.2*f,.13*f,.12*f,.12],[y+2.9*f,.04,.05,.38]],[wood,wood],5);
   for(let j=0;j<3;j++){const r=(1.34-j*.26)*f,b=y+(1+j*.68)*f;
    props.rings(x+.15+j*.12,z,[[b,r*.61,r*.5],[b+.17,r,r*.75],[b+.62*f,r*.72,r*.51,.11],[b+1.05*f,.08,.08,.3]],[m,m,mix(m,sage,.25)],7,j*.32);}
  }else {
   for(let j=0;j<4;j++){const xx=x+rng()*.65,zz=z+rng()*.7;props.tri([xx,y,zz],[xx+.14,y,zz+.05],[xx+.12,y+.28+rng()*.42,zz-.07],sage)}
  }
 }
 for(const b of a.bushes){for(let i=0;i<115;i++){
  const t=rng()*6.283,r=Math.sqrt(rng())*b.radius,x=b.x+Math.cos(t)*r,z=b.z+Math.sin(t)*r,h=.47+rng()*.7;
  const color=mix(rgb(0x356454),rgb(0x99a76d),rng());
  props.tri([x-.12,-.012,z],[x+.11,-.012,z+.04],[x+.24,h,z-.14],color);
  if(i%5===0)props.rings(x+.18,z-.09,[[h*.72,.055,.05],[h*.97,.065,.06],[h+.05,.02,.02]],[bronze,salt],4);
 }}
 // Carved waystones, ceramic salt pans and astronomical tide gauges flank but never occupy the road.
 for(const side of [-1,1]){
  const bx=side*(compact?40:55);
  props.rings(bx,0,[[-.1,4.4,4.4],[.012,4.4,4.4],[.025,4.05,4.05],[.033,3.86,3.86]], [slate,brass,moss],16,.1);
  for(let i=0;i<10;i++){let t=i*2*Math.PI/10;
   props.panel(bx+3.46*Math.cos(t),.037,3.46*Math.sin(t),.37,.018,.14,teamMark[side>0?1:0],t);}
  for(const s of [-1,1]){
   const x=bx+side*2.7,z=s*6.7,y=height(x,z);
   props.rings(x,z,[[y-.2,.72,.68],[y+.2,.74,.72],[y+.4,.51,.5],[y+1.45,.45,.43],[y+1.6,.68,.65],[y+1.85,.61,.62],[y+2.35,.17,.19,.12]],
    [slate,salt,slate,bronze,teamMark[side>0?1:0],brass],8,.2);
  }
  for(const s of [-1,1]){const x=side*(compact?16:37),z=s*(compact?8:17),y=height(x,z);
    if(clearance(a,x,z)>-.9)continue;
    for(let i=0;i<3;i++){const xx=x+.57*i;props.rings(xx,z+.14*i,[[y,.35,.29],[y+.17,.52,.45],[y+.22,.47,.42],[y+.19,.39,.33]],[wood,bronze,salt],8,i);}}
 }
 for(const t of a.towers)props.rings(t.x,t.z,[[-.11,2,2],[.02,2,2],[.04,1.8,1.8]], [slate,bronze],10,.16);
 for(let i=0;i<120;i++){let x=(rng()*2-1)*a.bounds.x,z=(rng()*2-1)*a.bounds.z;
  if(clearance(a,x,z)<.45||bank(x,z)<3)continue;
  props.panel(x,-.015,z,.25+rng()*.65,.015,.1+rng()*.24,rgb(0xb1a78e),rng());}
 props.build(scene,'quays-causeways-and-saltpine',root,mat);
 const smat=paint(scene,'bank-shading');smat.alpha=.98;const shade=shadows.build(scene,'bank-shadows',root,smat);shade.hasVertexAlpha=true;
 for(let i=0;i<42;i++){const z=(rng()*2-1)*a.bounds.z,x=river(z)+(rng()*2-1)*2.8,y=.5+rng()*1.25;
  lights.tri([x-.045,y,z],[x+.045,y,z],[x,y+.12,z],rgb(0xf8df93),false);}
 const motes=lights.build(scene,'brine-motes',root,mat);let time=0;
 const vision=createVision(scene,root,a,mat,groundMat);
 const sub=scene.onBeforeRenderObservable.add(()=>{time=Math.min(time+Math.min(70,scene.getEngine().getDeltaTime())*.001,1e8);if(wheel)wheel.rotation.x=time*.29;motes.position.y=Math.sin(time*1.25)*.21;motes.position.x=Math.sin(time*.41)*.19;});
 return {setVision(sources:readonly Sight[]|null){vision.update(sources);},dispose(){vision.dispose();scene.onBeforeRenderObservable.remove(sub);root.dispose();mat.dispose();smat.dispose();groundMat.dispose();grain.dispose();}};
}
