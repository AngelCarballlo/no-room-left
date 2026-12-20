/* Exercise the actual production server and built HTML/art, not the Vite dev server. */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
const file=new URL('../apps/client/dist/index.html',import.meta.url);
const expected=await readFile(file,'utf8');
const child=fork(new URL('../apps/server/src/index.ts',import.meta.url),[],{stdio:['ignore','inherit','inherit','ipc'],execArgv:[],env:{...process.env,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'production',DATABASE_URL:'',PUBLIC_ORIGIN:'',ARENA_PREVIEW_INVITE:'',ALLOW_GUEST_PLAY:'',ACCOUNT_TRUST_PROXY_HOPS:''}});
const deadline=setTimeout(()=>child.kill('SIGKILL'),30000);
try{
 const addr=await Promise.race([new Promise(r=>child.on('message',m=>{if(Number.isInteger(m?.port))r(m)})),once(child,'exit').then(([code])=>{throw Error('Server exited: '+code)})]);
 assert.ok(Number.isInteger(addr.port)&&addr.port>0);const origin=`http://127.0.0.1:${addr.port}`;
 async function get(path){const r=await fetch(new URL(path,origin),{signal:AbortSignal.timeout(6000)});assert.equal(r.status,200,path);return r}
 await get('/healthz');const unavailable=await fetch(origin+'/readyz');assert.equal(unavailable.status,503);assert.deepEqual(await unavailable.json(),{ok:false,protocol:1});const page=await get('/');assert.match(page.headers.get('content-type'),/text\/html/);assert.equal(await page.text(),expected);
 const assets=Array.from(expected.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/g),m=>m[1]);
 assert.ok(assets.some(a=>a.endsWith('.js')));for(const path of assets){const r=await get(path);assert.doesNotMatch(r.headers.get('content-type'),/html/);assert.ok((await r.arrayBuffer()).byteLength>0)}
 for(const id of ['roller','boar','scout','smith','tide','spark']){const r=await get(`/art/${id}.glb`);const bytes=Buffer.from(await r.arrayBuffer());assert.equal(bytes.toString('ascii',0,4),'glTF');assert.equal(bytes.readUInt32LE(8),bytes.length)}
 console.log('Production HTTP: health, exact Vite entry, hashed assets and six valid GLB responses.');
}finally{clearTimeout(deadline);child.kill('SIGTERM');}
