import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'colyseus.js';
import pg from 'pg';

test('private spectators get a separate read-only delayed team view, not a seat',{
 timeout:85000,skip:!process.env.TEST_DATABASE_URL,
},async t=>{
 const database=new URL(process.env.TEST_DATABASE_URL);
 assert.ok(['127.0.0.1','localhost','[::1]'].includes(database.hostname));
 const pool=new pg.Pool({connectionString:database.href});
 const schema='liza_watch_'+randomUUID().replaceAll('-','');
 await pool.query('CREATE SCHEMA '+schema);
 database.searchParams.set('options','-c search_path='+schema);
 const invite=randomUUID(),realDelay=process.env.ARENA_WATCH_REAL_DELAY==='1';
 const child=fork(new URL('../src/index.ts',import.meta.url),[],{
  execArgv:realDelay?[]:['--import',new URL('./fixtures/fast-spectator-clock.mjs',import.meta.url).href],
  stdio:['ignore','pipe','inherit','ipc'],
  env:{...process.env,DATABASE_URL:database.href,ARENA_PREVIEW_INVITE:invite,ALLOW_GUEST_PLAY:'0',
   NODE_ENV:'test',PUBLIC_ORIGIN:'',HOST:'127.0.0.1',PORT:'0'},
 });
 const exit=once(child,'exit');
 t.after(async()=>{
  if(child.exitCode===null&&child.signalCode===null){
   const fallback=setTimeout(()=>child.kill('SIGKILL'),2000);
   child.kill('SIGTERM');try{await exit}finally{clearTimeout(fallback)}
  }
  try{await pool.query('DROP SCHEMA '+schema+' CASCADE')}finally{await pool.end()}
 });
 const origin=await Promise.race([
  new Promise(res=>child.on('message',m=>{if(m?.port)res('http://127.0.0.1:'+m.port)})),
  exit.then(([code])=>{throw Error('Server exited: '+code)}),
 ]);
 function api(cookie){
  return async(path,body)=>{
   const response=await fetch(origin+'/api/v1/account'+path,{
    method:body===undefined?'GET':'POST',
    headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000),
   });
   return {status:response.status,body:response.status===204?null:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
 }
 async function signUp(alias){
  const r=await api()('/register',{alias,inviteCode:invite,password:'Faro sintético 2026'});
  assert.equal(r.status,201);const cookie=r.cookie;assert.ok(cookie);
  return {id:r.body.profile.id,alias,api:api(cookie),sdk:new Client(origin,{headers:{cookie}})};
 }
 async function until(fn,ms=5500,step=25){
  const end=Date.now()+ms;while(Date.now()<end){const result=await fn();if(result)return result;await delay(step)}
  throw Error('Timed out waiting for expected arena state');
 }
 function channels(room){
  const data={};for(const name of ['lobby','snapshot','notice'])room.onMessage(name,x=>{data[name]=x});
  room.send('sync');return data;
 }
 async function friends(a,b){
  assert.equal((await a.api('/friends/request',{alias:b.alias})).status,204);
  assert.equal((await b.api('/friends/accept',{id:a.id})).status,204);
 }
 const [a,b,watcher]=await Promise.all([signUp('Timon'),signUp('Niebla'),signUp('Observa')]);
 const host=await a.sdk.create('arena',{mode:'2v2',hero:'roller'}), h=channels(host);
 const code=host.roomId, toWatch={code,friendId:watcher.id};
 assert.equal((await a.api('/spectate/invite',toWatch)).status,403);
 await friends(a,watcher);await friends(a,b);
 assert.equal((await a.api('/spectate/invite',{code,friendId:b.id})).status,204);
 const pending=(await b.api('/spectate')).body.invites[0];
 const foe=await b.sdk.joinById(code,{hero:'smith'}), f=channels(foe);
 assert.equal((await b.api('/spectate/'+pending.code)).status,404);
 assert.equal((await a.api('/spectate/invite',{code,friendId:b.id})).status,409);
 assert.equal((await b.api('/spectate/invite',toWatch)).status,404);
 assert.equal((await a.api('/spectate/invite',toWatch)).status,204);
 let plan=(await watcher.api('/spectate')).body.invites;
 assert.equal(plan.length,1);assert.match(plan[0].code,/^S-[A-Z2-9]{10}$/);assert.notEqual(plan[0].code,code);
 assert.equal((await watcher.api('/spectate/'+plan[0].code+'/decline',{})).status,204);
 assert.deepEqual((await watcher.api('/spectate')).body.invites,[]);
 assert.equal((await a.api('/spectate/invite',toWatch)).status,204);
 plan=(await watcher.api('/spectate')).body.invites;
 const watchCode=plan[0].code,path='/spectate/'+watchCode;
 assert.equal((await api()(path)).status,401);
 assert.equal((await b.api(path)).status,404);
 await assert.rejects(()=>watcher.sdk.joinById(watchCode));
 assert.deepEqual((await watcher.api(path)).body,{code:watchCode,mode:'2v2',team:0,delaySeconds:45,phase:'waiting'});
 assert.equal((await watcher.api(path,{type:'move',x:0,z:0})).status,404);
 host.send('select',{ready:true});foe.send('select',{ready:true});
 await until(()=>h.lobby?.players?.length===2&&h.lobby.players.every(p=>p.ready));
 const checkedAt=performance.now();host.send('start',{fillBots:true});
 await until(()=>h.lobby?.phase==='playing');
 assert.equal(h.lobby.players.length,4);assert.equal(h.lobby.players.filter(p=>p.bot).length,2);
 assert.equal((await watcher.api(path)).body.phase,'waiting');
 const feed=await until(async()=>{
  const r=await watcher.api(path);assert.equal(r.status,200);
  return r.body.phase==='playing'&&r.body;
 },realDelay?55000:8000,realDelay?300:80);
 if(realDelay)assert.ok(performance.now()-checkedAt>=45000);
 assert.equal(feed.team,0);assert.equal(feed.delaySeconds,45);
 assert.ok(h.snapshot.tick>feed.snapshot.tick);
 assert.ok(feed.snapshot.units.some(u=>u.hero==='roller'&&u.team===0));
 assert.ok(!feed.snapshot.units.some(u=>u.id===host.sessionId||u.id===foe.sessionId));
 assert.ok(!feed.snapshot.units.some(u=>u.hero==='smith'&&u.team===1),'opponent hidden by the real team fog');
 for(const u of feed.snapshot.units)for(const key of ['gold','items','cooldowns','xp','attack','range','mana'])
  assert.equal(Object.hasOwn(u,key),false);
 assert.equal(f.lobby.phase,'playing');
 assert.equal((await watcher.api('/shop')).body.balance,0);
 assert.equal((await a.api('/spectate/revoke',toWatch)).status,204);
 assert.equal((await watcher.api(path)).status,404);
 assert.equal((await a.api('/spectate/invite',toWatch)).status,204);
 const reissued=(await watcher.api('/spectate')).body.invites[0].code;
 assert.notEqual(reissued,watchCode);
 assert.equal((await watcher.api('/friends/remove',{id:a.id})).status,204);
 await friends(a,watcher);
 assert.equal((await watcher.api('/spectate/'+reissued)).status,404);
 assert.equal((await a.api('/spectate/invite',toWatch)).status,204);
 const last=(await watcher.api('/spectate')).body.invites[0].code;
 await host.leave();await foe.leave();
 await until(async()=>(await watcher.api('/spectate/'+last)).status===404);
 // In a second lobby, ownership naturally passes to the other team's player.
 const outgoing=await a.sdk.create('arena',{mode:'2v2'});channels(outgoing);
 const next=await b.sdk.joinById(outgoing.roomId);const transfer=channels(next);
 await friends(b,watcher);
 const inviteAfterTransfer={code:outgoing.roomId,friendId:watcher.id};
 assert.equal((await a.api('/spectate/invite',inviteAfterTransfer)).status,204);
 const oldGrant=(await watcher.api('/spectate')).body.invites[0];
 assert.equal(oldGrant.team,0);
 await outgoing.leave();
 await until(()=>transfer.lobby?.host===next.sessionId);
 assert.equal((await watcher.api('/spectate/'+oldGrant.code)).status,404);
 assert.equal((await b.api('/spectate/invite',inviteAfterTransfer)).status,204);
 const newGrant=(await watcher.api('/spectate')).body.invites[0];
 assert.equal(newGrant.team,1);assert.notEqual(newGrant.code,oldGrant.code);
 await next.leave();
 console.log(realDelay?'Real 45-second delayed PvP view confirmed.':'Delayed team view and spectator restrictions confirmed with an isolated clock fixture.');
});
