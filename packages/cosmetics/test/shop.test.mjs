import test from 'node:test';
import assert from 'node:assert/strict';
import * as shop from '../src/index.ts';
const id='seal-saltwheel';
const user='acct-1',friend='acct-2';
const facts={actorId:user,recipientId:user,balance:1000,recipientOwns:false,acceptedFriendship:false,giftsToday:0,available:true};
const reward={accountId:user,matchId:'match-1',outcome:'win',mode:'2v2',durationSeconds:600,humanPlayers:2,opposingHumans:1,participated:true,completed:true,awardsToday:0,balance:0};
test('catalog is a unique deep-frozen cosmetic-only whitelist for all five collectible kinds',()=>{
 const {CATALOG,validateCatalog}=shop;
 assert.ok(Object.isFrozen(CATALOG));
 assert.equal(Object.keys(CATALOG).length,new Set(CATALOG.map(i=>i.id)).size);
 assert.deepEqual([...new Set(CATALOG.map(i=>i.kind))].sort(),['dance','emote','icon','skin','victory-effect']);
 for(const row of CATALOG){
  assert.ok(Object.isFrozen(row));
  assert.equal(shop.getCosmetic(row.id),row);
  assert.doesNotThrow(()=>validateCatalog([row]));
  for(const field of ['attack','mana','speed','health','hitbox','priceFiat','url']){
   assert.throws(()=>validateCatalog([{...row,[field]:1}]));
  }
 }
 assert.equal(shop.getCosmetic('__proto__'),undefined);
 assert.throws(()=>validateCatalog([CATALOG[0],CATALOG[0]]));
 assert.throws(()=>validateCatalog([{...CATALOG[0],price:0}]));
 assert.throws(()=>validateCatalog([{...CATALOG[0],id:"trailing\n"}]));
 assert.throws(()=>validateCatalog([{...CATALOG[0],get price(){throw new Error("never invoke caller getter")}}]),/Invalid or duplicate cosmetic/);
 assert.throws(()=>validateCatalog([{...CATALOG[0],get kind(){throw new Error("never invoke caller getter")}}]),/Invalid or duplicate cosmetic/);
});
test('purchase uses catalog price only and grants at most one copy to its authorized recipient',()=>{
 const result=shop.decidePurchase({sku:id},facts);
 assert.deepEqual(result,{ok:true,kind:'purchase',sku:id,recipientId:user,debit:shop.getCosmetic(id).price,quantity:1});
 assert.deepEqual(shop.decidePurchase({sku:id,quantity:2},facts),{ok:false,code:'invalid-request'});
 for(const key of ['price','balance','payment','acceptedFriendship','actorId'])
  assert.deepEqual(shop.decidePurchase({sku:id,[key]:1},facts),{ok:false,code:'invalid-request'});
 for(const [patch,code] of [[{recipientOwns:true},'already-owned'],[{balance:1},'insufficient-funds'],[{available:false},'unavailable'],[{balance:Infinity},'invalid-facts'],[{recipientId:friend},'invalid-facts']])
  assert.deepEqual(shop.decidePurchase({sku:id},{...facts,...patch}),{ok:false,code});
 assert.deepEqual(shop.decidePurchase({sku:'not-in-store'},facts),{ok:false,code:'unknown-sku'});
});
test('gifts are direct acquisitions for accepted friends, not transfers or gifts of currency',()=>{
 const gift={sku:id,recipientId:friend,quantity:1},trusted={...facts,recipientId:friend,acceptedFriendship:true};
 assert.equal(shop.decidePurchase(gift,trusted).kind,'gift');
 for(const [patch,code] of [[{acceptedFriendship:false},'friendship-required'],[{giftsToday:shop.LIMITS.giftsPerDay},'gift-limit'],[{recipientOwns:true},'already-owned']])
  assert.deepEqual(shop.decidePurchase(gift,{...trusted,...patch}),{ok:false,code});
 assert.deepEqual(shop.decidePurchase({sku:id,recipientId:user},facts),{ok:false,code:'invalid-request'});
 assert.deepEqual(shop.decidePurchase({...gift,sku:'coin-pouch'},trusted),{ok:false,code:'unknown-sku'});
});
test('rewards come only from completed games with opposing humans and persistable match/account keys',()=>{
 const win=shop.decideMatchReward(reward),loss=shop.decideMatchReward({...reward,outcome:'loss'});
 assert.ok(win.ok&&loss.ok&&win.coins>loss.coins);
 assert.equal(win.rewardKey,'match:match-1');
 assert.equal(win.accountId,user);
 assert.deepEqual(win,shop.decideMatchReward(reward));
 for(const patch of [{humanPlayers:1,opposingHumans:0},{opposingHumans:0},{participated:false},{completed:false},{durationSeconds:179},{mode:'3v3',durationSeconds:239}])
  assert.deepEqual(shop.decideMatchReward({...reward,...patch}),{ok:false,code:'ineligible-match'});
 assert.deepEqual(shop.decideMatchReward({...reward,awardsToday:shop.LIMITS.rewardsPerDay}),{ok:false,code:'reward-limit'});
 assert.deepEqual(shop.decideMatchReward({...reward,balance:shop.LIMITS.maxBalance}),{ok:false,code:'wallet-full'});
 assert.deepEqual(shop.decideMatchReward({...reward,balance:shop.LIMITS.maxBalance-1}),{...win,coins:1});
});
test('invalid game facts never mint coins',()=>{
 for(const patch of [{humanPlayers:5},{opposingHumans:3},{humanPlayers:4,opposingHumans:1},{mode:'3v3',humanPlayers:6,opposingHumans:2},{humanPlayers:NaN},{outcome:'draw'},{mode:'ranked'},{awardsToday:-1},{matchId:'../wrong'},{matchId:'game-1\n'},{balance:1.9}])
  assert.deepEqual(shop.decideMatchReward({...reward,...patch}),{ok:false,code:'invalid-facts'});
});
