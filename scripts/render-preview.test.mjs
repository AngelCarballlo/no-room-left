import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const project=new URL('../',import.meta.url);
const src='1234567890abcdef1234567890abcdef12345678';
const host='liza-preview-generated-xyz.onrender.com';
const origin=`https://${host}`;
const synthetic={RENDER:'true',RENDER_EXTERNAL_HOSTNAME:host,RENDER_EXTERNAL_URL:origin,RENDER_GIT_COMMIT:src,
 PUBLIC_ORIGIN:'',NODE_ENV:'test',HOST:'127.0.0.1',DATABASE_URL:'postgresql://test-only@127.0.0.1/fixture',
 ARENA_PREVIEW_INVITE:'test-only-invite-for-the-preview',ALLOW_GUEST_PLAY:''};
async function boot(overrides={},server=null){
 const dir=await mkdtemp(join(tmpdir(),'arena-render-preview-'));
 try {
  for(const name of ['ops','apps/server/src','apps/client/dist'])await mkdir(join(dir,name),{recursive:true});
  await copyFile(new URL('ops/render-preview.mjs',project),join(dir,'ops/render-preview.mjs'));
  await writeFile(join(dir,'apps/server/src/index.ts'),server??`console.log(JSON.stringify({origin:process.env.PUBLIC_ORIGIN,host:process.env.HOST,nodeEnv:process.env.NODE_ENV}));`);
  const result=spawnSync(process.execPath,['ops/render-preview.mjs'],{cwd:dir,env:{...process.env,...synthetic,...overrides},encoding:'utf8',timeout:8000});
  assert.ifError(result.error);
  const stamp=await readFile(join(dir,'apps/client/dist/version.json'),'utf8').then(JSON.parse,()=>null);
  for(const secret of [synthetic.DATABASE_URL,synthetic.ARENA_PREVIEW_INVITE])assert.ok(!(result.stdout+result.stderr).includes(secret));
  return {code:result.status,out:result.stdout,stamp};
 } finally {await rm(dir,{recursive:true,force:true})}
}

test('temporary Render manifest asks for only free workloads, no automatic updates or exposed Postgres',async()=>{
 const yaml=await readFile(new URL('ops/render-preview.yaml',project),'utf8');
 assert.equal([...yaml.matchAll(/^\s+plan:\s+([^\s]+)$/gm)].map(x=>x[1]).join(','),'free,free');
 assert.equal([...yaml.matchAll(/^\s+- name:\s+([^\s]+)$/gm)].length,2);
 assert.match(yaml,/autoDeployTrigger: 'off'/);assert.match(yaml,/generation: 'off'/);
 assert.match(yaml,/ipAllowList: \[\]/);assert.match(yaml,/property: connectionString/);
 assert.match(yaml,/healthCheckPath: \/readyz/);assert.match(yaml,/key: ARENA_PREVIEW_INVITE\s+generateValue: true/);
 assert.doesNotMatch(yaml,/password:|disk:|initialDeployHook:|domains:|PUBLIC_ORIGIN|ALLOW_GUEST_PLAY/);
});
test('first boot uses the runtime assigned origin and shows only a valid source SHA',async()=>{
 const result=await boot();assert.equal(result.code,0);
 assert.deepEqual(JSON.parse(result.out),{origin,host:'0.0.0.0',nodeEnv:'production'});
 assert.deepEqual(result.stamp,{source:src,protocol:1,build:'render-source'});
});
test('boot fails closed on malformed or mismatched origins, bad SHA and missing account configuration',async()=>{
 for(const overrides of [{RENDER:'false'},{RENDER_EXTERNAL_URL:''},{RENDER_EXTERNAL_URL:origin+'/path'},
    {RENDER_EXTERNAL_HOSTNAME:'lookalike.onrender.com.example.org'},{PUBLIC_ORIGIN:'https://stale.onrender.com'},
    {RENDER_GIT_COMMIT:'main'},{DATABASE_URL:''},{ARENA_PREVIEW_INVITE:'short'},{ALLOW_GUEST_PLAY:'1'}]){
  const result=await boot(overrides);assert.equal(result.code,1,JSON.stringify(overrides));assert.equal(result.stamp,null);assert.equal(result.out,'');
 }
});
test('the entrypoint never logs protected values when app startup throws',async()=>{
 const result=await boot({},'throw Error(process.env.DATABASE_URL+process.env.ARENA_PREVIEW_INVITE);');assert.equal(result.code,1);
});

test('read-only public verifier rejects a stale SHA, absent DB or open admission',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-preview-verify-'));
 try {
  const curl=join(dir,'curl');
  await writeFile(curl,`#!/bin/bash
  set -eu
  [[ "$*" == *"--proto =https"* ]] || exit 99
  case "\${!#}" in
    */version.json*) printf '{"source":"%s","protocol":1}' "$RETURN_SHA";;
    */readyz*) printf '{"ok":%s,"protocol":1}' "$READY_DB";;
    */api/v1/account/access*) printf '{"enabled":true,"requireAccount":%s,"requireInvite":true}' "$PRIVATE_ADMISSION";;
    *) exit 98;;
  esac
  `,{mode:0o700});
  for(const [code,vars] of [[0,{}],[1,{RETURN_SHA:'0'.repeat(40)}],[1,{READY_DB:'false'}],[1,{PRIVATE_ADMISSION:'false'}]]){
   const result=spawnSync('bash',['ops/verify-private-preview.sh',origin,src],{env:{...process.env,PATH:`${dir}:${process.env.PATH}`,RETURN_SHA:src,READY_DB:'true',PRIVATE_ADMISSION:'true',...vars},encoding:'utf8'});
   assert.equal(result.status,code,result.stderr);assert.match(result.stdout,code===0?/WSS gameplay remains a separate check/:/^$/);
  }
 } finally {await rm(dir,{recursive:true,force:true})}
});
