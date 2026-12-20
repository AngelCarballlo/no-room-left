import test from 'node:test';
import assert from 'node:assert/strict';
import { getArena,isWalkable,canTraverse,routePath,brushAt } from './index.mjs';
for (const mode of ['2v2','3v3']) {
const a=getArena(mode);
test(mode+' competitive symmetry',()=>{
 for(let x=-a.bounds.x;x<=a.bounds.x;x+=.75) for(let z=-a.bounds.z;z<=a.bounds.z;z+=.75){
  assert.equal(isWalkable(a,x,z,.55),isWalkable(a,-x,z,.55));
  assert.equal(Boolean(brushAt(a,x,z)),Boolean(brushAt(a,-x,z)));
 }
});
test(mode+' spawns reach every lane, camp, objective and concealment both ways',()=>{
 for(const s of a.spawns) for(const t of [...a.camps,...a.bushes,...a.towers,...a.cores,...a.routes.flatMap(r=>r.points)]) {
  const way=routePath(a,s,t,.65);assert.ok(way.length,'no route to '+JSON.stringify(t));
  let p=s;for(const q of way){assert.equal(canTraverse(a,p,q,.65),true);p=q;}
  assert.deepEqual({x:p.x,z:p.z},{x:t.x,z:t.z});
 }
});
test(mode+' solids and invalid destinations are denied',()=>{
 const p={x:a.bounds.x+10,z:0};assert.ok(!isWalkable(a,p.x,p.z));
 assert.deepEqual(routePath(a,a.spawns[0],p),[]);
 assert.ok(!isWalkable(a,NaN,0));assert.ok(!isWalkable(a,Infinity,0));
});
}
test('compact routes offer distinct midpoints without walking straight across enclosed banks',()=>{
 const a=getArena('2v2');assert.equal(a.lanes.length,1);assert.equal(getArena('3v3').lanes.length,2);
 assert.ok(isWalkable(a,0,13,.65));assert.ok(isWalkable(a,0,-12,.65));assert.ok(!isWalkable(a,15,-6,.65));
});
test('arbitrary floor pairs have safe intermediate segments',()=>{
 let seed=17;const R=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const mode of ['2v2','3v3']){
  const a=getArena(mode),pts=[];
  while(pts.length<250){const x=(2*R()-1)*a.bounds.x,z=(2*R()-1)*a.bounds.z;if(isWalkable(a,x,z,.4))pts.push({x,z});}
  for(let i=1;i<pts.length;i++){let p=pts[i-1];const way=routePath(a,p,pts[i],.4);assert.ok(way.length);
   for(const q of way){assert.ok(canTraverse(a,p,q,.4));p=q;}assert.deepEqual(p,pts[i]);}
 }
});
