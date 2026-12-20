import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Color3} from '@babylonjs/core/Maths/math.color';
import type {Scene} from '@babylonjs/core/scene';
import type {TransformNode} from '@babylonjs/core/Meshes/transformNode';
export type V=[number,number,number];
export type C=[number,number,number];
export const rgb=(n:number):C=>[(n>>>16)/255,((n>>8)&255)/255,(n&255)/255];
export const mix=(a:C,b:C,f:number):C=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
export function random(seed=456){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
/** Single vertex-colour draw per authored batch; no textures or external art. */
export class Sculpt {
 p:number[]=[];c:number[]=[];i:number[]=[];
 tri(a:V,b:V,d:V,t:C,shade=true){
  // Bake directional contrast for legible small silhouettes irrespective of client lighting preset.
  const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[d[0]-a[0],d[1]-a[1],d[2]-a[2]];
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const len=Math.hypot(...n)||1,k=shade?.79+.20*Math.abs(n[1])/len+.12*(n[0]-n[2])/(1.42*len):1;
  const j=this.p.length/3;this.p.push(...a,...b,...d);this.i.push(j,j+1,j+2);
  for(let i=0;i<3;i++)this.c.push(t[0]*k,t[1]*k,t[2]*k,1);
 }
 quad(a:V,b:V,c:V,d:V,t:C,shade=true){this.tri(a,b,c,t,shade);this.tri(a,c,d,t,shade)}
 rings(x:number,z:number,profile:[number,number,number,number?,number?][],col:C[],sides=9,twist=0){
  const at=(j:number,i:number):V=>{const [y,rx,rz,dx=0,dz=0]=profile[j],ang=twist+i*Math.PI*2/sides;
   return [x+dx+Math.cos(ang)*rx,y,z+dz+Math.sin(ang)*rz]};
  for(let j=1;j<profile.length;j++)for(let i=0;i<sides;i++)this.quad(at(j-1,i),at(j,i),at(j,i+1),at(j-1,i+1),col[(j-1)%col.length]);
  const j=profile.length-1;for(let i=0;i<sides;i++)this.tri([x+(profile[j][3]??0),profile[j][0],z+(profile[j][4]??0)],at(j,i),at(j,i+1),col[(j-1)%col.length]);
 }
 panel(x:number,y:number,z:number,w:number,h:number,l:number,c:C,rotation=0){
  const p=(a:number,b:number,d:number):V=>[x+a*Math.cos(rotation)-d*Math.sin(rotation),y+b,z+a*Math.sin(rotation)+d*Math.cos(rotation)];
  const corners=[[-w,-l],[w,-l],[w,l],[-w,l]].map(([a,b])=>p(a/2,0,b/2));const top=corners.map(v=>[v[0],y+h,v[2]] as V);
  this.quad(top[0],top[1],top[2],top[3],c); for(let i=0;i<4;i++){const j=(i+1)%4;this.quad(corners[i],corners[j],top[j],top[i],c);}
 }
 build(scene:Scene,id:string,parent:TransformNode,material:StandardMaterial){const mesh=new Mesh(id,scene),v=new VertexData();
  v.positions=this.p;v.indices=this.i;v.colors=this.c;const norms:number[]=[];VertexData.ComputeNormals(this.p,this.i,norms);v.normals=norms;v.applyToMesh(mesh);
  mesh.material=material;mesh.parent=parent;mesh.isPickable=false;return mesh;}
}
export function paint(scene:Scene,name:string){const m=new StandardMaterial(name,scene);m.disableLighting=true;m.emissiveColor=Color3.White();m.backFaceCulling=false;return m;}
