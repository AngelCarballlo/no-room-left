import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'colyseus.js';
import pg from 'pg';

function startServer(t,database,invite,accelerate=false){
  const preload=new URL('./fixtures/fast-first-room.mjs',import.meta.url);
  const processEnv={...process.env,DATABASE_URL:database.href,ARENA_PREVIEW_INVITE:invite,
    ALLOW_GUEST_PLAY:'0',PUBLIC_ORIGIN:'',NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0'};
  const child=fork(new URL('../src/index.ts',import.meta.url),[],{
    execArgv:accelerate?['--import',preload.href]:[],
    stdio:['ignore','pipe','inherit','ipc'],env:processEnv,
  });
  const exit=once(child,'exit');
  async function stop(){
    if(child.exitCode!==null||child.signalCode!==null)return;
    const fallback=setTimeout(()=>child.kill('SIGKILL'),2000);
    child.kill('SIGTERM');
    try{await exit}finally{clearTimeout(fallback)}
  }
  t.after(stop);
  return Promise.race([
    new Promise(resolve=>child.on('message',m=>{
      if(m?.port)resolve({origin:'http://127.0.0.1:'+m.port,stop});
    })),
    exit.then(([code])=>{throw Error('Arena process stopped: '+code)}),
  ]);
}
async function request(origin,path,cookie,body){
  const response=await fetch(origin+'/api/v1/account'+path,{
    method:body===undefined?'GET':'POST',
    headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(4500),
  });
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
function monitor(room){
  const messages={};
  for(const name of ['lobby','snapshot','notice'])room.onMessage(name,data=>{messages[name]=data});
  room.send('sync');
  return {
    room,
    async until(name,check,ms=5000){
      const stop=Date.now()+ms;
      while(Date.now()<stop){
        if(messages[name]&&check(messages[name]))return messages[name];
        await delay(15);
      }
      throw Error('Timed out waiting for '+name);
    },
  };
}
async function history(origin,cookie,predicate){
  const stop=Date.now()+4500;
  let last;
  while(Date.now()<stop){
    const r=await request(origin,'/matches',cookie);assert.equal(r.status,200);
    last=r.data;if(predicate(last))return last;
    await delay(30);
  }
  throw Error('History did not settle: '+JSON.stringify(last));
}

test('real room victory persists one history result; restart preserves it but not a live arena',{
  timeout:30000,skip:!process.env.TEST_DATABASE_URL,
},async t=>{
  const database=new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(database.hostname),'Use a dedicated local test PostgreSQL');
  const pool=new pg.Pool({connectionString:database.href});
  const schema='liza_terminal_'+randomUUID().replaceAll('-','');
  await pool.query('CREATE SCHEMA '+schema);
  t.after(async()=>{try{await pool.query('DROP SCHEMA '+schema+' CASCADE')}finally{await pool.end()}});
  database.searchParams.set('options','-c search_path='+schema);
  const invite=randomUUID();
  const first=await startServer(t,database,invite,true);
  async function register(alias){
    const reg=await request(first.origin,'/register',undefined,{alias,password:'Faro sintético 2026',inviteCode:invite});
    assert.equal(reg.status,201);assert.ok(reg.cookie);
    return {cookie:reg.cookie,client:new Client(first.origin,{headers:{cookie:reg.cookie}})};
  }
  const [a,b]=await Promise.all([register('Niebla'),register('Brasas')]);
  const host=monitor(await a.client.create('arena',{mode:'2v2',hero:'smith'}));
  const guest=monitor(await b.client.joinById(host.room.roomId,{hero:'scout'}));
  host.room.send('select',{team:1,ready:true});guest.room.send('select',{team:1,ready:true});
  await host.until('lobby',l=>l.players.length===2&&l.players.every(p=>p.team===1&&p.ready));
  host.room.send('start',{fillBots:true});
  await host.until('lobby',l=>l.phase==='playing'&&l.players.filter(p=>p.bot&&p.team===0).length===2);
  const [ha,hb]=await Promise.all([history(first.origin,a.cookie,h=>h.matches.length===0),history(first.origin,b.cookie,h=>h.matches.length===0)]);
  assert.equal(ha.stats.played,0);assert.equal(hb.stats.played,0);
  const [finalA,finalB]=await Promise.all([
    host.until('snapshot',s=>s.winner!==null,15000),
    guest.until('snapshot',s=>s.winner!==null,15000),
  ]);
  assert.equal(finalA.winner,0);assert.equal(finalB.winner,finalA.winner);assert.equal(finalA.tick,finalB.tick);
  assert.equal(finalA.units.find(u=>u.id==='core1')?.hp,0);
  await host.until('lobby',l=>l.phase==='ended');
  // Clients opening history or asking the same terminal room for another snapshot
  // cannot cause a second result entry.
  host.room.send('sync');guest.room.send('sync');host.room.send('sync');
  const [aRecord,bRecord]=await Promise.all([history(first.origin,a.cookie,h=>h.matches.length===1),history(first.origin,b.cookie,h=>h.matches.length===1)]);
  assert.equal(aRecord.matches[0].id,bRecord.matches[0].id);
  for(const [h,hero,snap,sessionId] of [[aRecord,'smith',finalA,host.room.sessionId],[bRecord,'scout',finalB,guest.room.sessionId]]){
    const match=h.matches[0],player=snap.units.find(u=>u.id===sessionId);
    assert.deepEqual({mode:match.mode,team:match.team,winner:match.winner,hero:match.hero,seconds:match.seconds,kills:match.kills,deaths:match.deaths},
      {mode:'2v2',team:1,winner:0,hero,seconds:Math.floor(snap.tick/20),kills:player.kills,deaths:player.deaths});
    assert.deepEqual(h.stats,{played:1,wins:0,kills:player.kills,deaths:player.deaths});
  }
  assert.deepEqual((await request(first.origin,'/matches',a.cookie)).data,aRecord);

  await host.room.leave();await guest.room.leave();
  const inFlight=monitor(await a.client.create('arena',{mode:'2v2',hero:'smith'}));
  inFlight.room.send('select',{ready:true});
  await inFlight.until('lobby',l=>l.players[0]?.ready);
  inFlight.room.send('start',{fillBots:true});
  await inFlight.until('snapshot',s=>s.tick>1&&s.winner===null);
  const ticket=inFlight.room.reconnectionToken,roomCode=inFlight.room.roomId;
  await first.stop();
  const second=await startServer(t,database,invite);
  assert.deepEqual((await request(second.origin,'/matches',a.cookie)).data,aRecord);
  assert.deepEqual((await request(second.origin,'/matches',b.cookie)).data,bRecord);
  const after=new Client(second.origin,{headers:{cookie:a.cookie}});
  await assert.rejects(()=>after.reconnect(ticket));
  await assert.rejects(()=>after.joinById(roomCode));
  console.log('Real 2v2 server: core destroyed via bot gameplay, same result on two clients and after restart, live room lost as designed.');

  const browserPath=process.env.ARENA_HISTORY_BROWSER;
  if(browserPath)await t.test('built browser shows exactly one defeat after restart',async()=>{
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:browserPath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    try{
      const ctx=await browser.newContext(),[name,value]=a.cookie.split('=');
      await ctx.addCookies([{url:second.origin,name,value,httpOnly:true,sameSite:'Strict'}]);
      await ctx.route('**/*',route=>new URL(route.request().url()).origin===second.origin?route.continue():route.abort());
      const page=await ctx.newPage();page.setDefaultTimeout(6000);await page.goto(second.origin);
      await page.locator('.account-open').click();
      await page.locator('[data-account-section="history"]').click();
      const entry=page.locator('.account-records li');
      await entry.first().waitFor();
      assert.equal(await entry.count(),1);assert.match(await entry.textContent(),/Derrota/);
      const again=await request(second.origin,'/matches',a.cookie);
      assert.deepEqual(again.data,aRecord);
      if(process.env.ARENA_HISTORY_SCREENSHOT)await page.screenshot({path:process.env.ARENA_HISTORY_SCREENSHOT});
    }finally{await browser.close()}
  });
});
