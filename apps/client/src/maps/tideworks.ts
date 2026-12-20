import {Sculpt,rgb,mix,type V,type C} from './mesh';
const cedar=rgb(0x875a40),dark=rgb(0x4a4941),slate=rgb(0x52636c),ice=rgb(0xb4c9bd),copper=rgb(0xbf7a43),brass=rgb(0xf0c78a);
function beam(b:Sculpt,p:V,q:V,w:number,v:number,t:C){
 const dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2],dl=Math.hypot(dx,dz);
 const side:V=dl?[dz/dl,0,-dx/dl]:[1,0,0],l=Math.hypot(dx,dy,dz);
 const n:V=[(-dy*side[2])/l,(dx*side[2]-dz*side[0])/l,(dy*side[0])/l];
 const pt=(a:V,k:number,j:number):V=>a.map((e,i)=>e+w*(j&1?.5:-.5)*side[i]+k*(j&2?.5:-.5)*n[i]) as V;
 for(const [a,d] of [[0,1],[1,3],[3,2],[2,0]])b.quad(pt(p,v,a),pt(q,v,a),pt(q,v,d),pt(p,v,d),t);
}
export function tideworks(b:Sculpt,rotor:Sculpt,compact:boolean,h:(x:number,z:number)=>number){
 if(compact){
  // The trip hammer drives ceramic sluices: two spoke wheels, twelve bronze paddles and a pitched brine house on piles.
  const x=1.1,z=20.6,y=1.78,r=2.31;
  const axle=(t:number,d:number,f:number):V=>[d,Math.sin(t)*f,Math.cos(t)*f];
  for(let i=0;i<12;i++){
   const t=i*Math.PI/6,u=t+Math.PI/6;
   for(const d of [-.49,.49]){
    beam(rotor,axle(t,d,r),axle(u,d,r),.16,.19,cedar);
    beam(rotor,axle(t,d,.18),axle(t,d,r),.12,.13,cedar);}
   beam(rotor,axle(t,-.69,r),axle(t,.69,r),.32,.14,i%3?copper:brass);
  }
  beam(b,[x-1.6,y,z],[x+3.1,y,z],.26,.27,brass);
  for(const d of [-1.22,1.53])for(const s of [-1,1])beam(b,[x+d,-.53,z+s*1.35],[x+d,2.1,z],.24,.24,dark);
  const hx=5,z0=z,base=2.3;
  for(const dx of [-1.55,1.55])for(const dz of [-1.2,1.2])b.panel(hx+dx,h(hx+dx,z0+dz)-.15,z0+dz,.26,Math.max(.4,base+.24-h(hx+dx,z0+dz)),.25,dark);
  b.panel(hx,base,z0,3.8,.24,3.2,cedar);
  b.panel(hx,base+.25,z0,3.3,1.88,2.75,mix(slate,ice,.38));
  for(const dz of [-1.39,1.39])for(const dx of [-1.55,0,1.55])b.panel(hx+dx,base+.27,z0+dz,.17,1.87,.14,cedar);
  for(const dz of [-1,1]){
   const A:V=[hx-2.03,base+2.07,z0+dz*1.7],B:V=[hx+2.03,base+2.07,z0+dz*1.7],C:V=[hx+2.03,base+3.02,z0],D:V=[hx-2.03,base+3.02,z0];
   b.quad(A,B,C,D,dz<0?slate:dark);
   for(let i=0;i<9;i++){const xx=hx-1.91+i*.47;beam(b,[xx,base+2.10,z0+dz*1.69],[xx,base+3.04,z0],.07,.06,ice);}
  }
  b.panel(hx+1.05,base+2.6,z0+.42,.56,1.24,.61,slate);
  b.panel(hx+1.05,base+3.79,z0+.42,.72,.19,.77,brass);
  // Stepped reflecting brine pans end in an evaporation bed, not another road.
  for(const s of [-1,1])for(let i=0;i<4;i++){const xx=s*(10+i*2.7),zz=19.2+i*.42,k=h(xx,zz)+.18;
   b.panel(xx,k-.51,zz,2.5,.51,2.7,slate);b.panel(xx,k+.005,zz,2.19,.04,2.38,mix(rgb(0x77aba3),ice,i/3));
   b.panel(xx+.65,k+.054,zz+.31,.43,.01,.09,ice);}
 }else{
  // Striped pilot beacons and two winches mark the lock at the mouth of the larger estuary.
  for(const side of [-1,1]){
   const x=side*5.7,z=side*24,y=h(x,z);
   b.rings(x,z,[[y-.5,1.8,1.8],[y+.2,1.74,1.74],[y+.37,1.27,1.27],[y+2.3,1.02,1.02],[y+3.35,.90,.90],[y+4.9,.8,.8],[y+5.1,1.17,1.17],[y+5.33,1.19,1.19],[y+5.42,.84,.84],[y+6.04,.81,.81],[y+6.2,1.15,1.15],[y+6.96,.07,.07]], [slate,dark,ice,copper,ice,slate,brass,dark,brass,slate,copper],10,.16);
   for(let k=0;k<8;k++){const a=k*Math.PI/4;b.panel(x+.82*Math.cos(a),y+5.37,z+.82*Math.sin(a),.08,.72,.08,dark);}
   const xx=-side*5.3,zz=side*24.4,base=h(xx,zz)+.12;
   b.panel(xx,base-.5,zz,2.7,.52,2.4,slate);
   beam(b,[xx,base,zz],[xx,base+3.3,zz],.38,.38,cedar);
   beam(b,[xx-side*.65,base+1.75,zz],[xx+side*2.5,base+3.99,zz],.28,.29,copper);
   beam(b,[xx,base+3.23,zz],[xx+side*2.5,base+3.99,zz],.16,.16,cedar);
   beam(b,[xx+side*2.4,base+3.97,zz],[xx+side*2.4,base+1.5,zz],.065,.065,dark);
   b.panel(xx+side*2.4,base+.90,zz,.89,.65,.87,cedar);
  }
 }
}
