import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {shippedCosmetics} from '../src/cosmetic-assets.ts';

test('only known profile icons with matching files in the release build can be sold',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'liza-shipped-art.'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const dist=pathToFileURL(dir+'/'), art=new URL('art/cosmetics/',dist);
  const allow=new URL('available.json',art);
  assert.deepEqual(await shippedCosmetics(dist),[]);
  await mkdir(art,{recursive:true});
  await writeFile(allow,JSON.stringify({version:1,skus:['seal-saltwheel','seal-campanero','rodel-guardamuelle','absent','seal-saltwheel']}));
  await writeFile(new URL('skin-rodel-guardamuelle.svg',art),'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
  await writeFile(new URL('icon-saltwheel.svg',art),'<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>');
  assert.deepEqual(await shippedCosmetics(dist),['seal-saltwheel']);
  await writeFile(new URL('icon-campanero.svg',art),'<!DOCTYPE html><html>This is not a cosmetic icon.</html>');
  assert.deepEqual(await shippedCosmetics(dist),['seal-saltwheel']);
  await writeFile(allow,'[]');
  assert.deepEqual(await shippedCosmetics(dist),[]);
});
