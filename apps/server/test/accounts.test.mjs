import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'colyseus.js';
import pg from 'pg';
const {Pool}=pg;
async function boot(t,env={}) {
 const child=fork(new URL('../src/index.ts',import.meta.url),[],{execArgv:[],stdio:['ignore','pipe','inherit','ipc'],env:{...process.env,DATABASE_URL:'',ARENA_PREVIEW_INVITE:'',ALLOW_GUEST_PLAY:'0',NODE_ENV:'test',...env,PORT:'0',HOST:'127.0.0.1'}});
 t.after(()=>child.kill('SIGTERM'));
 return await new Promise((resolve,reject)=>{
  child.on('message',m=>{if(m?.port)resolve('http://127.0.0.1:'+m.port)});
  child.once('exit',code=>reject(Error('server exited '+code)));
 });
}
function api(origin,jar={}) {
 return async(path='',body,overrides={})=>{
  const response=await fetch(origin+'/api/v1/account'+path,{
   method:body===undefined?'GET':'POST',
   headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(jar.cookie?{cookie:jar.cookie}:{}),...overrides},
   body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000),
  });
  const cookie=response.headers.get('set-cookie');if(cookie)jar.cookie=cookie.split(';')[0];
  const data=response.status===204?null:await response.json();
  return {status:response.status,data,cookie};
 };
}
test('accounts are unavailable, without breaking the guest server, when no database is configured',{timeout:10000},async t=>{
 const url=await boot(t);assert.equal((await fetch(url+'/healthz')).status,200);
 const ready=await fetch(url+'/readyz');assert.equal(ready.status,503);assert.deepEqual(await ready.json(),{ok:false,protocol:1});
 assert.deepEqual((await api(url)('/access')).data,{enabled:false,requireAccount:true,requireInvite:true});
 assert.deepEqual(await api(url)(),{status:503,data:{error:'accounts_unavailable'},cookie:null});
});

test('PostgreSQL account lifecycle, friends, and exactly-once history',{timeout:30000,skip:!process.env.TEST_DATABASE_URL},async t=>{
 const admin=new Pool({connectionString:process.env.TEST_DATABASE_URL}); const schema='liza_test_'+randomUUID().replaceAll('-','');
 await admin.query('CREATE SCHEMA '+schema);t.after(async()=>{await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end()});
 const database=new URL(process.env.TEST_DATABASE_URL);database.searchParams.set('options','-c search_path='+schema);
 const invite=randomUUID();
 const origin=await boot(t,{DATABASE_URL:database.href,ARENA_PREVIEW_INVITE:invite});
 const ready=await fetch(origin+'/readyz');assert.equal(ready.status,200);assert.deepEqual(await ready.json(),{ok:true,protocol:1});const jar={},bJar={},a=api(origin,jar),b=api(origin,bJar),guest=api(origin,{}),c=api(origin,{});
 const account=alias=>({alias,password:'Faro de Sal 012345',inviteCode:invite});
 assert.deepEqual((await guest('/access')).data,{enabled:true,requireAccount:true,requireInvite:true});
 assert.equal((await a('/register',{...account('Bruma'),inviteCode:''})).status,403);
 const matchmake=async(method,room,cookie)=>{const r=await fetch(origin+'/matchmake/'+method+'/'+room,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify({mode:'2v2'})});return await r.json()};
 assert.equal((await matchmake('create','arena')).code,4215);
 assert.equal((await matchmake('joinOrCreate','queue')).code,4215);
 assert.equal((await guest()).status,401);assert.equal((await a('/register',{alias:'__',password:'short'})).status,400);
 assert.equal((await a('/register',account('Bruma'),{origin:'https://elsewhere.invalid'})).status,403);
 const registered=await a('/register',account('Bruma'));assert.equal(registered.status,201);
 assert.match(registered.cookie,/HttpOnly/i);assert.match(registered.cookie,/SameSite=Strict/i);
 const me=registered.data.profile;assert.deepEqual((await a()).data,{profile:me});
 const catalog=await a('/shop');
 assert.equal(catalog.status,200);assert.equal(catalog.data.balance,0);
 const unshipped=catalog.data.catalog.find(item=>!item.available);assert.ok(unshipped);
 if(process.env.ARENA_EXPECT_SEALS==='1'){
  assert.deepEqual(catalog.data.catalog.filter(item=>item.available).map(item=>item.id).sort(),['seal-campanero','seal-saltwheel']);
  assert.equal((await a('/shop/purchase',{sku:'seal-saltwheel'},{'Idempotency-Key':randomUUID()})).data.error,'insufficient-funds');
 }
 assert.equal((await guest('/shop')).status,401);
 assert.equal((await a('/shop/purchase',{sku:'seal-saltwheel'})).status,400);
 assert.equal((await a('/shop/purchase',{sku:unshipped.id},{'Idempotency-Key':randomUUID()})).data.error,'unavailable');
 assert.equal((await a('/shop/equip',{kind:'icon',sku:'seal-saltwheel'})).status,403);
 assert.equal((await a('/shop/equip',{kind:'icon',sku:null})).status,204);
 assert.equal((await guest('/register',account('BRUMA'))).status,409);
 assert.equal((await guest('/login',{alias:'Bruma',password:'Contraseña que falla'})).status,401);
 const reserved=await matchmake('create','arena',jar.cookie);
 assert.ok(reserved.room?.roomId);
 assert.equal((await matchmake('joinById',reserved.room.roomId)).code,4215);
 const other=(await b('/register',account('Farallon'))).data.profile;
 await c('/register',account('Chispa'));
 assert.equal((await a('/friends/request',{alias:other.alias})).status,204);
 assert.deepEqual((await a('/friends')).data.outgoing,[other]);
 assert.deepEqual((await b('/friends')).data.incoming,[me]);
 assert.equal((await b('/friends/accept',{id:me.id})).status,204);
 assert.deepEqual((await a('/friends')).data.friends,[other]);
 assert.equal((await c('/friends/accept',{id:me.id})).status,404);
 assert.deepEqual((await a('/leaderboard')).data.ranking.map(p=>p.id).sort(),[me.id,other.id].sort());
 const {Accounts,resultRecord}=await import('../src/accounts.ts');
 const {createMatch,step}=await import('../../../packages/sim/src/index.ts');
 const db=new Accounts(database.href);
 try{
  await db.migrate();
  const id=randomUUID(),endedAt=new Date(),bindings=new Map([['pilot0',me.id],['pilot2',other.id]]);
  const sim=createMatch([
   {id:'pilot0',team:0,hero:'roller',bot:true},{id:'pilot1',team:0,hero:'boar',bot:true},
   {id:'pilot2',team:1,hero:'smith'},{id:'pilot3',team:1,hero:'scout'},
  ]);
  assert.equal(resultRecord(sim,id,bindings,endedAt),null);
  for(let i=0;i<24000&&sim.winner===null;i++)step(sim);
  assert.equal(sim.winner,0);
  const match=resultRecord(sim,id,bindings,endedAt);assert.equal(match.players.length,2);
  await Promise.all([db.record(match),db.record(match),db.record(match)]);
  const own=match.players.find(p=>p.id===me.id);
  const saved={matches:[{id,mode:'2v2',winner:0,endedAt:endedAt.toISOString(),seconds:match.seconds,team:0,hero:'roller',kills:own.kills,deaths:own.deaths}],
   stats:{played:1,wins:1,kills:own.kills,deaths:own.deaths}};
  assert.deepEqual((await a('/matches')).data,saved);
  assert.equal((await b('/matches')).data.stats.wins,0);assert.equal((await c('/matches')).data.matches.length,0);
  assert.equal((await a('/leaderboard')).data.ranking[0].wins,1);
  const second=await boot(t,{DATABASE_URL:database.href,ARENA_PREVIEW_INVITE:invite});
  assert.deepEqual((await api(second,{cookie:jar.cookie})('/matches')).data,saved);
 }finally{await db.close()}
 const old=jar.cookie; assert.equal((await a('/logout',{})).status,204);assert.equal((await api(origin,{cookie:old})()).status,401);
 assert.equal((await a('/login',account('BRUMA'))).status,200);assert.deepEqual((await a()).data,{profile:me});
 assert.equal((await b('/friends/remove',{id:me.id})).status,204);
 assert.deepEqual((await a('/leaderboard')).data.ranking.map(p=>p.id),[me.id]);
 // Colyseus SDK uses a separate matchmaking route for resume.
 function sdk(cookie){return new Client(origin,{headers:{cookie}})}
 async function drop(r){
  const closed=new Promise(res=>r.onLeave(res));r.connection.close(4001);
  await closed;await delay(60);
 }
 const first=await sdk(jar.cookie).create('arena',{mode:'2v2'});
 const seat=first.sessionId;let token=first.reconnectionToken;await drop(first);
 await assert.rejects(()=>sdk('liza_session=invalid').reconnect(token));
 await assert.rejects(()=>sdk(bJar.cookie).reconnect(token));
 const same=await sdk(jar.cookie).reconnect(token);assert.equal(same.sessionId,seat);
 token=same.reconnectionToken;await drop(same);
 const orphanCookie=jar.cookie;assert.equal((await a('/logout',{})).status,204);
 await assert.rejects(()=>sdk(orphanCookie).reconnect(token));
 await a('/login',account('Bruma'));
 const relog=await sdk(jar.cookie).reconnect(token);assert.equal(relog.sessionId,seat);
 token=relog.reconnectionToken;await drop(relog);
 const expire=new Pool({connectionString:database.href});
 try{await expire.query("UPDATE arena_sessions SET expires_at=now()-interval '1 second' WHERE account_id=$1",[me.id]);}
 finally{await expire.end()}
 await assert.rejects(()=>sdk(jar.cookie).reconnect(token));

});
