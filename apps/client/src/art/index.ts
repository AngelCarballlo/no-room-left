import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import '@babylonjs/loaders/glTF';
export {playCue,unlockArtAudio} from './sound';
export const heroIds = ['roller','boar','scout','smith','tide','spark'] as const;
export type ArtHero = typeof heroIds[number];
export type HeroClip = 'idle'|'walk'|'run'|'attack'|'q'|'w'|'e'|'r'|'hit'|'stun'|'death'|'respawn'|'celebrate'|'dance'|'taunt';
export interface HeroArt {root:TransformNode;play(clip:HeroClip):void;dispose():void;}
const looping = new Set<HeroClip>(['idle','walk','run','stun','dance']);
const colors:Record<ArtHero,string>={roller:'#a6e4dc',boar:'#ff926f',scout:'#c7ee81',smith:'#ffb958',tide:'#78ebe7',spark:'#ffcd73'};

/** Local ornamental effect, never used for targeting, collisions or hit confirmation. */
function bloom(scene:Scene,parent:TransformNode,id:ArtHero,ultimate:boolean){
 if(typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 const m=new StandardMaterial('cast-ink',scene);
 m.disableLighting=true;m.emissiveColor=Color3.FromHexString(colors[id]);
 const group=new TransformNode('cast-flourish',scene);
 group.position.copyFrom(parent.getAbsolutePosition());group.rotation.y=parent.rotation.y;
 const parts = Array.from({length:ultimate?7:4},(_,i)=>{
  const mesh=MeshBuilder.CreatePolyhedron('cast-mark',{type:1,size:.10},scene);
  mesh.isPickable=false;mesh.parent=group;mesh.material=m;
  const angle=i*Math.PI*2/(ultimate?7:4);const dx=Math.cos(angle),dz=Math.sin(angle);
  const scale = id==='smith'?new Vector3(.74,2.1,.74):id==='scout'?new Vector3(.56,2.75,.56):new Vector3(1,.70,1);
  mesh.scaling.copyFrom(scale);return {mesh,dx,dz,scale};
 });
 let elapsed=0;
 const sub=scene.onBeforeRenderObservable.add(()=>{
  elapsed+=Math.min(.10,scene.getEngine().getDeltaTime()/1000);
  const t=elapsed/(ultimate?.55:.31);
  if(t>=1){scene.onBeforeRenderObservable.remove(sub);group.dispose();m.dispose();return;}
  for(const {mesh,dx,dz,scale} of parts){
   const radius=(.42+t*(ultimate?1.7:.72));
   mesh.position.set(dx*radius,.25+.60*Math.sin(t*Math.PI)+.09*dz,dz*radius);
   mesh.rotation.z=-dx*(.4+t);mesh.rotation.x=dz*(.4+t);
   mesh.scaling.copyFrom(scale).scaleInPlace(1-t*.85);
  }
 });
}
export async function createHeroArt(scene:Scene,heroId:ArtHero,assetBase?:string):Promise<HeroArt>{
 if(!heroIds.includes(heroId)) throw Error('Unsupported art hero');
 const base=(assetBase??(import.meta.env.BASE_URL+'art/')).replace(/\/?$/,'/');
 const container=await SceneLoader.LoadAssetContainerAsync(base,heroId+'.glb',scene);
 if(scene.isDisposed){container.dispose();throw Error('Hero scene was disposed');}
 const root=new TransformNode(heroId+'-visual',scene);
 container.addAllToScene();
 for(const node of container.rootNodes) node.parent=root;
 for(const mesh of container.meshes) mesh.isPickable=false;
 const clips=new Map(container.animationGroups.map(g=>[g.name,g]));
 let active:AnimationGroup|undefined, current:HeroClip|undefined, dead=false;
 // Sparse GLB channels leave other joints unchanged. Restore *only* our rig pose between clips.
 const rest=container.transformNodes.map(n=>({n,p:n.position.clone(),q:n.rotationQuaternion?.clone(),s:n.scaling.clone()}));
 const play=(clip:HeroClip)=>{
  if(dead || (current===clip && looping.has(clip))) return;
  const g=clips.get(clip);if(!g)return;
  if(active){active.stop();active=undefined;}
  for(const {n,p,q,s} of rest){n.position.copyFrom(p);n.scaling.copyFrom(s);if(q)n.rotationQuaternion?.copyFrom(q);}
  current=clip;active=g;g.start(looping.has(clip),1,g.from,g.to);
  const battlefieldCue = (heroId==='boar'&&['q','e','r'].includes(clip))
    || (heroId==='roller'&&['q','r'].includes(clip)) || (heroId==='scout'&&clip==='q');
  if(!battlefieldCue&&['q','w','e','r'].includes(clip)) bloom(scene,root,heroId,clip==='r');
 };
 for(const g of clips.values())g.stop();
 play('idle');
 return {root,play,dispose(){if(dead)return;dead=true;container.dispose();root.dispose();}};
}
