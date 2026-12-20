import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const {Pool}=pg;
const seal='seal-saltwheel',bell='seal-campanero';
test('PostgreSQL atomic wallet: reward dedupe, purchasing, gifts, and private equip', {timeout:30000,skip:!process.env.TEST_DATABASE_URL},async t=>{
  const database=new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(database.hostname));
  const admin=new Pool({connectionString:database.href});
  const schema='liza_shop_'+randomUUID().replaceAll('-','');
  await admin.query('CREATE SCHEMA '+schema);t.after(async()=>{try{await admin.query('DROP SCHEMA '+schema+' CASCADE')}finally{await admin.end()}});
  database.searchParams.set('options','-c search_path='+schema);
  const {Accounts}=await import('../src/accounts.ts');
  const db=new Accounts(database.href,[seal,bell]), noArt=new Accounts(database.href);
  t.after(async()=>{await Promise.all([db.close(),noArt.close()])});
  await db.migrate();
  const accounts=await Promise.all(['Neblina','Ancla','Calima'].map(alias=>db.register(alias,'Faro sintético 2026')));
  const [a,b,c]=accounts.map(x=>x.id);
  const spend=(account,sku,key=randomUUID(),recipientId)=>{
    return db.shop.purchase(account,key,{sku,...(recipientId?{recipientId}:{})});
  };
  const makeResult=(seconds=240,eligible=[a,b,c])=>({
    id:randomUUID(),mode:'2v2',winner:0,endedAt:new Date().toISOString(),seconds,eligible,
    players:[{id:a,team:0,hero:'roller',kills:4,deaths:1},{id:b,team:0,hero:'boar',kills:1,deaths:2},{id:c,team:1,hero:'smith',kills:1,deaths:4}],
  });
  assert.equal((await db.shop.view(a)).balance,0);
  assert.equal((await spend(a,seal)).error,'insufficient-funds');
  // A single, short, idle, or bot-only result earns nothing.
  for(const match of [makeResult(179),makeResult(240,[a,b]),makeResult(240,[])])await db.record(match);
  assert.equal((await db.shop.view(a)).balance,0);
  const match=makeResult();
  await Promise.all([db.record(match),db.record(match),db.record(match)]);
  assert.equal((await db.shop.view(a)).balance,28);
  assert.equal((await db.shop.view(c)).balance,20);
  assert.equal((await db.shop.view(a)).ledger.length,1);
  // Same recipient+SKU cannot be granted twice, even if wallets are funded.
  await Promise.all(Array.from({length:3},()=>db.record(makeResult())));
  assert.equal((await db.shop.view(a)).balance,112);
  assert.equal((await noArt.shop.purchase(a,randomUUID(),{sku:seal})).error,'unavailable');
  assert.equal((await noArt.shop.view(a)).catalog.every(item=>!item.available),true);
  assert.equal((await spend(a,seal,randomUUID(),c)).error,'friendship-required');
  assert.equal(await db.request(a,'Calima'),204);
  assert.equal((await spend(a,seal,randomUUID(),c)).error,'friendship-required');
  assert.equal(await db.accept(c,a),204);
  assert.equal(await db.request(b,'Calima'),204);assert.equal(await db.accept(c,b),204);
  const key=randomUUID();
  const repeats=await Promise.all(Array.from({length:6},()=>spend(a,seal,key)));
  assert.equal(repeats[0].balance,72);assert.ok(repeats.every(x=>JSON.stringify(x)===JSON.stringify(repeats[0])));
  assert.equal((await spend(a,bell,key)).error,'idempotency-conflict');
  assert.equal((await spend(a,seal)).error,'already-owned');
  assert.equal(await db.shop.equip(c,{kind:'icon',sku:seal}),'not-owned');
  assert.equal(await db.shop.equip(a,{kind:'skin',sku:seal}),'invalid-request');
  assert.equal(await db.shop.equip(a,{kind:'icon',sku:seal}),null);
  assert.deepEqual((await db.shop.view(a)).equipped,{icon:seal});
  assert.equal(await db.shop.equip(a,{kind:'icon',sku:null}),null);
  assert.deepEqual((await db.shop.view(a)).equipped,{});
  const [ga,gb]=await Promise.all([spend(a,bell,randomUUID(),c),spend(b,bell,randomUUID(),c)]);
  assert.equal([ga,gb].filter(g=>g.kind==='gift').length,1);assert.equal([ga,gb].filter(g=>g.error==='already-owned').length,1);
  const own=await db.shop.view(c);
  assert.deepEqual(own.inventory,[bell]);assert.equal(own.balance,80);assert.equal(own.ledger.filter(x=>x.kind==='gift'&&x.coins===0).length,1);
  const payerAfter=(await db.shop.view(a)).balance+(await db.shop.view(b)).balance;
  assert.equal(payerAfter,112+112-40-50);
  await db.remove(c,a);assert.equal((await spend(a,seal,randomUUID(),c)).error,'friendship-required');
  // Reopening the pool leaves both entitlements and reward limits intact.
  assert.deepEqual((await noArt.shop.view(c)).inventory,[bell]);
  for(let i=0;i<8;i++)await db.record(makeResult());
  const newcomer=(await db.register('Rocio','Faro sintético 2026')).id;
  for(let i=0;i<2;i++){
    const game=makeResult();game.players[0].id=newcomer;game.players=game.players.filter(p=>p.id!==b);game.eligible=[newcomer,c];
    await db.record(game);
  }
  const simultaneous=await Promise.all([spend(newcomer,seal),spend(newcomer,bell)]);
  assert.equal(simultaneous.filter(x=>x.kind==='purchase').length,1);
  assert.equal(simultaneous.filter(x=>x.error==='insufficient-funds').length,1);
  const sole=await db.shop.view(newcomer);
  assert.equal(sole.inventory.length,1);assert.equal(sole.balance,56-(sole.inventory.includes(seal)?40:50));
  const rewardLimit=(await db.shop.view(c)).ledger.filter(x=>x.kind==='match-reward');
  assert.equal(rewardLimit.length,10);
});
