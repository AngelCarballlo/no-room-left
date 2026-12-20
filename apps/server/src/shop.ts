import type pg from 'pg';
import {CATALOG, COIN, KINDS, LIMITS, decideMatchReward, decidePurchase, getCosmetic} from '../../../packages/cosmetics/src/index.ts';
import {plainRecord} from '../../../packages/cosmetics/src/catalog.ts';
import type {CosmeticKind} from '../../../packages/cosmetics/src/index.ts';
import type {MatchRecord} from './accounts.ts';

type BuyerResult={kind:'purchase'|'gift',sku:string,recipientId:string,balance:number};
type Failure={error:string};
type StoredOperation={kind:'purchase'|'gift',sku:string,recipient_id:string|null,balance_after:number};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const utcDay="date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);

export class CosmeticShop {
 private available:ReadonlySet<string>;
 constructor(pool:pg.Pool,available:Iterable<string> = []){
  this.pool=pool; this.available=new Set(available);
 }
 private pool:pg.Pool;
 private async transaction<T>(work:(db:pg.PoolClient)=>Promise<T>,mode=''):Promise<T>{
  const db=await this.pool.connect();
  try{
   await db.query('BEGIN '+mode);const out=await work(db);await db.query('COMMIT');return out;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
 }
 /** Serialize all wallet/inventory operations for these accounts in fixed UUID order. */
 private async lock(db:pg.PoolClient,ids:string[]){
  const r=await db.query<{id:string}>(`SELECT id FROM arena_accounts WHERE id=ANY($1::uuid[])
   ORDER BY id FOR NO KEY UPDATE`,[[...new Set(ids)]]);
  return new Set(r.rows.map(x=>x.id));
 }
 private async funds(db:pg.PoolClient,id:string){
  const r=await db.query<{balance:number}>('SELECT balance FROM arena_wallets WHERE account_id=$1',[id]);
  return r.rows[0]?.balance??0;
 }
 private async countToday(db:pg.PoolClient,id:string,kind:'gift'|'match-reward'){
  const r=await db.query<{total:number}>(`SELECT count(*)::int AS total FROM arena_wallet_ledger
   WHERE account_id=$1 AND kind=$2 AND created_at>=${utcDay}`,[id,kind]);return r.rows[0].total;
 }
 async view(id:string){
  return this.transaction(async db=>{
   const balance=await this.funds(db,id);
   const stock=await db.query<{sku:string}>('SELECT sku FROM arena_inventory WHERE account_id=$1 ORDER BY sku',[id]);
   const equips=await db.query<{kind:CosmeticKind,sku:string}>('SELECT kind,sku FROM arena_equipped WHERE account_id=$1',[id]);
   const ledger=await db.query(`SELECT kind,sku,match_id AS "matchId",CASE WHEN account_id=$1 THEN coins ELSE 0 END AS coins,
    created_at AS "createdAt" FROM arena_wallet_ledger
    WHERE account_id=$1 OR (kind='gift' AND recipient_id=$1)
    ORDER BY created_at DESC,id DESC LIMIT 50`,[id]);
   return {
    coin:COIN,balance,catalog:CATALOG.map(item=>({...item,available:this.available.has(item.id)})),
    inventory:stock.rows.map(i=>i.sku),equipped:Object.fromEntries(equips.rows.map(i=>[i.kind,i.sku])),ledger:ledger.rows,
   };
  },'ISOLATION LEVEL REPEATABLE READ READ ONLY');
 }
 async purchase(actor:string,key:unknown,request:unknown):Promise<BuyerResult|Failure>{
  if(!isUuid(key)||!plainRecord(request))return {error:'invalid-request'};
  const gifting=Object.hasOwn(request,'recipientId');
  if(gifting&&!isUuid(request.recipientId))return {error:'invalid-request'};
  if(Reflect.ownKeys(request).some(k=>typeof k!=='string'||!['sku','recipientId','quantity'].includes(k))
   || !Object.hasOwn(request,'sku') || typeof request.sku!=='string'
   || (Object.hasOwn(request,'quantity')&&request.quantity!==1))return {error:'invalid-request'};
  const to=gifting?(request.recipientId as string).toLowerCase():actor;
  if(gifting&&to===actor)return {error:'invalid-request'};
  const sku=request.sku;
  return this.transaction(async db=>{
   const locked=await this.lock(db,[actor,to]);
   if(!locked.has(actor))return {error:'invalid-request'};
   const existing=await db.query<StoredOperation>(`SELECT kind,sku,recipient_id,balance_after FROM arena_wallet_ledger
    WHERE account_id=$1 AND operation_key=$2`,[actor,key]);
   const previous=existing.rows[0];
   if(previous){
    if(previous.sku!==sku||previous.recipient_id!==to||previous.kind!==(gifting?'gift':'purchase'))
     return {error:'idempotency-conflict'};
    return {sku,recipientId:to,kind:previous.kind,balance:previous.balance_after};
   }
   if(!getCosmetic(sku))return {error:'unknown-sku'};
   if(!this.available.has(sku))return {error:'unavailable'};
   let accepted=false;
   if(gifting&&locked.has(to)){
    // FOR SHARE blocks accept/remove changing the friendship during this purchase.
    const relation=await db.query(`SELECT 1 FROM arena_friendships WHERE lo=least($1::uuid,$2::uuid)
     AND hi=greatest($1::uuid,$2::uuid) AND accepted FOR SHARE`,[actor,to]);
    accepted=!!relation.rowCount;
   }
   const ownership=await db.query('SELECT 1 FROM arena_inventory WHERE account_id=$1 AND sku=$2',[to,sku]);
   const decision=decidePurchase({sku,...(gifting?{recipientId:to}:{}),quantity:1},{
    actorId:actor,recipientId:to,balance:await this.funds(db,actor),recipientOwns:!!ownership.rowCount,
    acceptedFriendship:accepted,giftsToday:gifting?await this.countToday(db,actor,'gift'):0,available:true,
   });
   if(!decision.ok)return {error:decision.code};
   const grant=await db.query('INSERT INTO arena_inventory VALUES ($1,$2) ON CONFLICT DO NOTHING',[to,sku]);
   if(!grant.rowCount)return {error:'already-owned'};
   const debit=await db.query<{balance:number}>(`UPDATE arena_wallets SET balance=balance-$2
    WHERE account_id=$1 AND balance >= $2 RETURNING balance`,[actor,decision.debit]);
   if(!debit.rowCount)throw Error('Wallet balance changed during a locked transaction');
   const balance=debit.rows[0].balance;
   await db.query(`INSERT INTO arena_wallet_ledger (account_id,kind,sku,recipient_id,operation_key,coins,balance_after)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`,[actor,decision.kind,sku,to,key,-decision.debit,balance]);
   return {sku,recipientId:to,kind:decision.kind,balance};
  });
 }
 async equip(actor:string,request:unknown){
  if(!plainRecord(request)||Reflect.ownKeys(request).length!==2||!Object.hasOwn(request,'kind')||!Object.hasOwn(request,'sku')
   ||!(KINDS as readonly unknown[]).includes(request.kind))return 'invalid-request';
  const kind=request.kind as CosmeticKind;
  const sku=request.sku;
  if(sku!==null&&getCosmetic(sku)?.kind!==kind)return 'invalid-request';
  return this.transaction(async db=>{
   await this.lock(db,[actor]);
   if(sku===null){await db.query('DELETE FROM arena_equipped WHERE account_id=$1 AND kind=$2',[actor,kind]);return null}
   const owned=await db.query('SELECT 1 FROM arena_inventory WHERE account_id=$1 AND sku=$2',[actor,sku]);
   if(!owned.rowCount)return 'not-owned';
   if(!this.available.has(sku as string))return 'unavailable';
   await db.query(`INSERT INTO arena_equipped VALUES ($1,$2,$3) ON CONFLICT (account_id,kind) DO UPDATE SET sku=EXCLUDED.sku`,[actor,kind,sku]);
   return null;
  });
 }
 /** Called only by Accounts.record during the authoritative terminal match transaction. */
 async award(db:pg.PoolClient,record:MatchRecord){
  const eligible=new Set(record.eligible??[]);
  const players=record.players.filter(p=>eligible.has(p.id));
  const competing=players.length>=2&&new Set(players.map(p=>p.team)).size===2;
  if(!competing||record.seconds<LIMITS.minimumMatchSeconds[record.mode])return;
  await this.lock(db,players.map(p=>p.id));
  for(const p of players){
   const balance=await this.funds(db,p.id);
   const decision=decideMatchReward({accountId:p.id,matchId:record.id,outcome:p.team===record.winner?'win':'loss',
    mode:record.mode,durationSeconds:record.seconds,humanPlayers:players.length,
    opposingHumans:players.filter(o=>o.team!==p.team).length,completed:true,participated:true,balance,
    awardsToday:await this.countToday(db,p.id,'match-reward'),
   });
   if(!decision.ok)continue;
   const next=balance+decision.coins;
   const applied=await db.query(`INSERT INTO arena_wallet_ledger (account_id,kind,match_id,coins,balance_after)
    VALUES ($1,'match-reward',$2,$3,$4) ON CONFLICT (account_id,match_id) DO NOTHING`,[p.id,record.id,decision.coins,next]);
   if(applied.rowCount)await db.query(`INSERT INTO arena_wallets (account_id,balance) VALUES ($1,$2)
    ON CONFLICT (account_id) DO UPDATE SET balance=EXCLUDED.balance`,[p.id,next]);
  }
 }
}
