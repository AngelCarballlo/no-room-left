import test from 'node:test';
import assert from 'node:assert/strict';
import {getArena,isWalkable} from '../../../packages/maps/index.mjs';
import {coastalGround,grainPixels} from '../src/maps/coast.ts';

test('visual erosion never raises the playable floor above unit feet',()=>{
 for(const mode of ['2v2','3v3']){
  const a=getArena(mode), ground=coastalGround(a);
  let flats=0,tall=0;
  for(let x=-a.bounds.x;x<=a.bounds.x;x+=.65)for(let z=-a.bounds.z;z<=a.bounds.z;z+=.65){
   const y=ground.height(x,z);
   assert.ok(Number.isFinite(y)&&y<3.25);
   if(isWalkable(a,x,z)){assert.equal(y,-.025);flats++}
   if(y>1.3)tall++;
  }
  assert.ok(flats>900&&tall>100);
 }
});
test('repeating material uses one compact grayscale texture with neutral opacity',()=>{
 const tile=grainPixels(128);
 assert.equal(tile.length,128*128*4);
 const histogram=new Set();
 for(let i=0;i<tile.length;i+=4){assert.equal(tile[i],tile[i+1]);assert.equal(tile[i],tile[i+2]);assert.equal(tile[i+3],255);histogram.add(tile[i]);}
 assert.ok(histogram.size>20);
 assert.deepEqual(tile,grainPixels(128));
});
