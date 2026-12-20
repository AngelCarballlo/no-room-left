import {readFile,stat} from 'node:fs/promises';
import {getCosmetic} from '../../../packages/cosmetics/src/index.ts';

/** Availability comes only from reviewed art shipped in the same client build. */
export async function shippedCosmetics(dist:URL):Promise<string[]>{
 const base=new URL('art/cosmetics/',dist);
 try{
  const path=new URL('available.json',base);
  if((await stat(path)).size>8192)return [];
  const manifest:unknown=JSON.parse(await readFile(path,'utf8'));
  if(!manifest||typeof manifest!=='object'||!('version' in manifest)||manifest.version!==1
   ||!('skus' in manifest)||!Array.isArray(manifest.skus)||manifest.skus.length>128)return [];
  const checked=await Promise.all([...new Set(manifest.skus)].map(async id=>{
   const product=getCosmetic(id);
   // Only SVG profile icons are supported by this release.
   if(!product||product.kind!=='icon')return null;
   try{
    const file=new URL(product.artKey+'.svg',base), info=await stat(file);
    if(!info.isFile()||info.size<40||info.size>64*1024)return null;
    const image=await readFile(file,'utf8');
    return /^\s*<svg(?:\s|>)/.test(image)&&/<\/svg>\s*$/.test(image)?product.id:null;
   }catch{return null}
  }));
  return checked.filter((id):id is string=>id!==null);
 }catch{return []}
}
