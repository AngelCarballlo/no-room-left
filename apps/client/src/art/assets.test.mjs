import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const directory=new URL('../../public/art/',import.meta.url);
const clipNames='idle walk run attack q w e r hit stun death respawn celebrate dance taunt'.split(' ').sort();
for(const id of ['roller','boar','scout','smith','tide','spark']){
 test(id+': playable skin and complete clip library',()=>{
  const glb=readFileSync(new URL(id+'.glb',directory));
  assert.equal(glb.toString('ascii',0,4),'glTF');assert.equal(glb.readUInt32LE(4),2);
  assert.equal(glb.readUInt32LE(8),glb.length);assert.ok(glb.length<320_000);
  const bytes=glb.readUInt32LE(12);const gl=JSON.parse(glb.toString('utf8',20,20+bytes));
  const body=glb.subarray(28+bytes);assert.equal(gl.buffers[0].byteLength,body.length);
  for(const view of gl.bufferViews){assert.equal(view.byteOffset%4,0);assert.ok(view.byteOffset+view.byteLength<=body.length);}
  assert.deepEqual(gl.animations.map(a=>a.name).sort(),clipNames);
  assert.equal(gl.meshes.length,1);assert.equal(gl.meshes[0].primitives.length,1);assert.equal(gl.materials.length,1);
  assert.equal(gl.skins.length,1);assert.equal(gl.skins[0].joints.length,id==='roller'?9:id==='boar'?8:7);
  const primitive=gl.meshes[0].primitives[0], attr=primitive.attributes;
  const count=gl.accessors[attr.POSITION].count;
  assert.ok(count>1300&&count<6500);assert.ok(gl.accessors[primitive.indices].count/3<11000);
  for(const key of ['NORMAL','COLOR_0','WEIGHTS_0','JOINTS_0'])assert.equal(gl.accessors[attr[key]].count,count);
  for(const anim of gl.animations){
   assert.ok(anim.channels.length>0);
   for(const sampler of anim.samplers){
    const src=gl.accessors[sampler.input],dest=gl.accessors[sampler.output];
    assert.equal(src.count,dest.count);assert.equal(src.min[0],0);assert.ok(src.max[0]>0);
    const start=gl.bufferViews[src.bufferView].byteOffset;
    for(let i=1;i<src.count;i++)assert.ok(body.readFloatLE(start+i*4)>body.readFloatLE(start+(i-1)*4));
   }
  }
  const portrait=readFileSync(new URL(id+'.webp',directory));
  assert.equal(portrait.toString('ascii',8,12),'WEBP');assert.ok(portrait.length<20_000);
 });
}
test('original score is a compressed Ogg stream',()=>{
 const score=readFileSync(new URL('arena-theme.ogg',directory));assert.equal(score.toString('ascii',0,4),'OggS');assert.ok(score.length<140_000);
});
