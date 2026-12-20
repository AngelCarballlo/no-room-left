import type {Scene} from '@babylonjs/core/scene';
import type {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import type {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {VertexBuffer} from '@babylonjs/core/Buffers/buffer';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {RawTexture} from '@babylonjs/core/Materials/Textures/rawTexture';
import {Texture} from '@babylonjs/core/Materials/Textures/texture';
import type {Arena} from '../../../../packages/maps/index.mjs';
export type Sight={x:number,z:number,radius:number};
/** Continuous world-space visibility ink on the terrain, quays and scenery. Server filters enemy state independently. */
export function createVision(scene:Scene,parent:TransformNode,arena:Arena,mat:StandardMaterial,groundMat:StandardMaterial){
 const w=2*(arena.bounds.x+5),h=2*(arena.bounds.z+5),nx=Math.ceil(w),nz=Math.ceil(h),n=nx*nz;
 const pixels=new Uint8Array(n*4).fill(255),seen=new Uint8Array(n),reveal=new Float32Array(n);
 const ink=RawTexture.CreateRGBATexture(pixels,nx,nz,scene,false,false,Texture.BILINEAR_SAMPLINGMODE);ink.wrapU=ink.wrapV=Texture.CLAMP_ADDRESSMODE;
 for(const mesh of parent.getChildMeshes()){
  if(!(mesh instanceof Mesh)||(mesh.material!==mat&&mesh.material!==groundMat))continue;
  const pos=mesh.getVerticesData(VertexBuffer.PositionKind);if(!pos)continue;
  const uv=new Float32Array(pos.length/3*2);
  for(let i=0,k=0;i<pos.length;i+=3){uv[k++]=.5+(pos[i]+mesh.position.x)/w;uv[k++]=.5+(pos[i+2]+mesh.position.z)/h;}
  mesh.setVerticesData(VertexBuffer.UVKind,uv,false);
 }
 mat.diffuseTexture=groundMat.diffuseTexture=ink;
 let last=-Infinity,active=false;
 return {update(sources:readonly Sight[]|null){
  if(sources===null){if(active){pixels.fill(255);ink.update(pixels);active=false;}last=-Infinity;return;}
  const now=performance.now();if(now-last<150)return;last=now;active=true;reveal.fill(0);
  for(const s of sources){if(!(s.radius>0)||!Number.isFinite(s.x)||!Number.isFinite(s.z)||!Number.isFinite(s.radius))continue;
   const ix=(.5+s.x/w)*nx-.5,iz=(.5+s.z/h)*nz-.5,rx=s.radius*nx/w,rz=s.radius*nz/h;
   for(let z=Math.max(0,Math.floor(iz-rz));z<=Math.min(nz-1,Math.ceil(iz+rz));z++)for(let x=Math.max(0,Math.floor(ix-rx));x<=Math.min(nx-1,Math.ceil(ix+rx));x++){
    const d=Math.hypot((x-ix)*w/nx,(z-iz)*h/nz);if(d>s.radius)continue;
    const i=z*nx+x;seen[i]=1;reveal[i]=Math.max(reveal[i],Math.min(1,(s.radius-d)/2));
   }
  }
  for(let i=0;i<n;i++){const f=reveal[i],v=seen[i]?128:90;
   pixels[4*i]=v+(255-v)*f;pixels[4*i+1]=v+13+(242-v)*f;pixels[4*i+2]=v+30+(225-v)*f;}
  ink.update(pixels);
 },dispose(){mat.diffuseTexture=groundMat.diffuseTexture=null;ink.dispose();}};
}
