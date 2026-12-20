import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
const childOptions = {stdio:['ignore','pipe','pipe','ipc'],execArgv:[]};
function peer(t,url) {
  const p=fork(new URL('./peer.mjs',import.meta.url),[],{...childOptions,env:{...process.env,ARENA_URL:url}});
  t.after(()=>p.kill());
  let last=[];
  p.on('message',m=>{last.push(m);if(last.length>240)last.shift();});
  return {send:(op,data)=>p.send({op,data}),wait: async (type,pred=()=>true)=>{
    const deadline=Date.now()+4500;
    while(Date.now()<deadline) {
      const match=last.findIndex(m=>m.type===type && pred(m.data));
      if(match!==-1) return last.splice(match,1)[0].data;
      const err=last.find(m=>m.type==='peer-error');if(err)throw Error(err.data);
      await new Promise(r=>setTimeout(r,15));
    }
    throw Error('Timed out waiting for '+type+'; messages='+last.map(m=>m.type).slice(-8));
  }};
}
async function server(t){
  const srv=fork(new URL('../src/index.ts',import.meta.url),[],{...childOptions,env:{...process.env,PORT:'0',HOST:'127.0.0.1',ALLOW_GUEST_PLAY:'1',NODE_ENV:'test',DATABASE_URL:''}});
  t.after(()=>srv.kill());
  return await new Promise((resolve,reject)=>{
    srv.once('exit',n=>reject(Error('server exited '+n)));
    srv.stderr.on('data',d=>process.stderr.write(d));
    srv.on('message',m=>{if(m?.port)resolve('http://127.0.0.1:'+m.port)});
  });
}
test('real isolated players share a private match, move and resume in the same seat', {timeout:30000}, async t=>{
  const url=await server(t);
  assert.equal((await fetch(url+'/healthz')).status,200);
  const a=peer(t,url), b=peer(t,url);
  a.send('create',{mode:'2v2',hero:'roller'});
  const sa=await a.wait('seat');
  assert.match(sa.code,/^[A-Z2-9]{8}$/);
  b.send('join',{code:sa.code,hero:'smith'});
  const sb=await b.wait('seat');
  await a.wait('lobby',l=>l.players.length===2);
  b.send('select',{hero:'smith',team:1,ready:true});
  await a.wait('lobby',l=>l.players.some(p=>p.id===sb.id && p.ready));
  a.send('select',{hero:'roller',team:0,ready:true});a.send('start',{fillBots:true});
  const l=await b.wait('lobby',l=>l.phase==='playing');
  assert.equal(l.queued,false);assert.equal(l.players.length,4);assert.equal(l.players.filter(p=>p.bot).length,2);
  const ah=await a.wait('snapshot',s=>s.units.some(u=>u.id===sa.id));
  const self=ah.units.find(u=>u.id===sa.id);
  a.send('input',{type:'buy',item:'tonic'});await a.wait('notice',n=>n.message.includes('compra'));
  a.send('input',{type:'move',x:0,z:0});
  await a.wait('snapshot',s=>s.tick>ah.tick && s.units.some(u=>u.id===sa.id && Math.hypot(u.x-self.x,u.z-self.z)>0.1));
  assert.ok((await b.wait('snapshot',s=>s.tick>ah.tick)).units.some(u=>u.id===sb.id));
  b.send('drop');
  await a.wait('lobby',l=>l.players.some(p=>p.id===sb.id && !p.connected));
  const c=peer(t,url);c.send('reconnect',sb.token);
  const sc=await c.wait('seat');assert.equal(sc.id,sb.id);
  await c.wait('snapshot',s=>s.tick>ah.tick);
  await a.wait('lobby',l=>l.players.some(p=>p.id===sb.id && p.connected));
  console.log('2v2 separate processes: joined, 2 bots, authoritative movement, shared tick progression, same-seat reconnect');
});

test('six independent queue clients fill a 3v3, choose a team, and exchange a team signal', {timeout:30000}, async t=>{
  const url=await server(t), peers=[], seats=[];
  // A 2v2 queue and a private invite at the same time must not receive the 3v3 clients.
  const pair=peer(t,url);pair.send('queue',{mode:'2v2'});const p=await pair.wait('seat');
  const solo=peer(t,url);solo.send('create',{mode:'3v3'});const privateSeat=await solo.wait('seat');
  for(const hero of ['roller','boar','scout','smith','tide','spark']){
    const client=peer(t,url);peers.push(client);client.send('queue',{mode:'3v3',hero});
    seats.push(await client.wait('seat'));
  }
  assert.equal(new Set(seats.map(s=>s.code)).size,1);assert.notEqual(seats[0].code,p.code);assert.notEqual(seats[0].code,privateSeat.code);
  await Promise.all(peers.map(c=>c.wait('lobby',l=>l.players.length===6)));
  peers.forEach(c=>c.send('select',{ready:true}));
  const playing=await Promise.all(peers.map(c=>c.wait('lobby',l=>l.phase==='playing')));
  assert.equal(playing[0].players.filter(s=>s.team===0).length,3);assert.equal(playing[0].players.filter(s=>s.team===1).length,3);
  assert.ok(playing[0].queued);assert.ok(playing[0].players.every(s=>!s.bot));
  assert.equal(new Set(playing[0].players.map(p=>p.hero)).size,6);
  const snaps=await Promise.all(peers.map(c=>c.wait('snapshot',s=>s.tick>0)));
  for(let i=0;i<6;i++){assert.equal(snaps[i].mode,'3v3');assert.ok(snaps[i].units.some(u=>u.id===seats[i].id));}
  peers[0].send('ping',{kind:'help',x:3,z:-2});
  const teammate=playing[0].players.find(x=>x.team===playing[0].players[0].team&&x.id!==seats[0].id);
  const tc=peers[seats.findIndex(s=>s.id===teammate.id)];
  assert.deepEqual(await tc.wait('ping'),{kind:'help',x:3,z:-2,sender:seats[0].id,team:teammate.team});
  console.log('3v3: 6 isolated SDK processes; distinct queues/invites, balanced start, per-seat snapshots, team signal');
});
