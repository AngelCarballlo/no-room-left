import {clearance,type Arena} from '../../../../packages/maps/index.mjs';
export const smooth=(x:number)=>{const a=Math.max(0,Math.min(1,x));return a*a*(3-2*a);};
export const river=(z:number)=>.9*Math.sin(z*.145)+.35*Math.sin(z*.32);
export const bank=(x:number,z:number)=>Math.abs(x-river(z));
const fract=(x:number)=>x-Math.floor(x);
const rand=(x:number,z:number)=>{
 const n=Math.imul(x,1597334677)^Math.imul(z,3812015801);
 return (Math.imul(n^(n>>>16),2246822519)>>>0)/4294967296;
};
export function noise(x:number,z:number,period=0){
 const ix=Math.floor(x),iz=Math.floor(z),fx=smooth(fract(x)),fz=smooth(fract(z));
 const f=(a:number,b:number)=>period?rand(((a%period)+period)%period,((b%period)+period)%period):rand(a,b);
 const a=f(ix,iz),b=f(ix+1,iz),c=f(ix,iz+1),d=f(ix+1,iz+1);
 return a+(b-a)*fx+(c-a)*fz+(a-b-c+d)*fx*fz;
}
export function coastalGround(a:Arena){
 const compact=a.mode==='2v2';
 return {height(x:number,z:number,c=clearance(a,x,z)){
  if(c>=0)return -.025;
  const d=bank(x,z);
  if(d<2.8)return -1.35+1.33*smooth((d-1.6)/1.2);
  // Bands follow eroded slate bedrock and peter out into vegetation instead of rising as one smooth ramp.
  const westEast=compact?.115:.093,fold=noise(x*westEast,z*.21),breaks=noise(x*.31+z*.17,z*.43);
  const heightOut=.62+fold*1.52+breaks*.48;
  const toe=smooth((-c-.04)/1.12),face=smooth((-c-.52-.43*breaks)/1.22),shoulder=smooth((-c-1.42-.27*fold)/1.30);
  return -.025+heightOut*(.16*toe+.58*face+.26*shoulder);
 }};
}
export function grainPixels(size:number){
 const data=new Uint8Array(size*size*4);
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){
  const u=x/size,v=z/size;
  const coarse=noise(u*8,v*8,8),stones=noise(u*43,v*43,43),speck=noise(u*117,v*117,117);
  const chip=smooth((stones-.53)*3.2)*24, pit=smooth((.27-speck)*5.5)*12;
  const g=Math.min(255,Math.round(174+coarse*39+chip+speck*20-pit)),i=(z*size+x)*4;
  data[i]=data[i+1]=data[i+2]=g;data[i+3]=255;
 }
 return data;
}
