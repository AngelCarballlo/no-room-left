import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import type {HeroId, Match, Team} from '../../../packages/sim/src/index.ts';
import {HZ} from '../../../packages/sim/src/index.ts';
import {CosmeticShop} from './shop.ts';

export type Profile = {id:string, alias:string};
export type Stats = {played:number,wins:number,kills:number,deaths:number};
type Result = {id:string,team:Team,hero:HeroId,kills:number,deaths:number};
export type MatchRecord = {id:string,mode:'2v2'|'3v3',winner:Team,endedAt:string,seconds:number,players:Result[],eligible?:string[]};
export const sessionSeconds=7*24*60*60;
const sessionToken=/^[A-Za-z0-9_-]{43}$/;
const cost=12;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const valid=(s:unknown):s is string=>typeof s==='string'&&sessionToken.test(s);
const summary = `count(m.id)::int AS played, count(m.id) FILTER (WHERE m.winner=p.team)::int AS wins,
 coalesce(sum(p.kills),0)::int AS kills, coalesce(sum(p.deaths),0)::int AS deaths`;

/** Only an authoritative terminal simulation, never client-supplied results, produces a record. */
export function resultRecord(game:Match,id:string,accounts:ReadonlyMap<string,string>,now = new Date()):MatchRecord|null {
 if(game.winner===null || !accounts.size)return null;
 const players:Result[]=[];
 for(const unit of game.units) {
  const account=accounts.get(unit.id);
  if(!account||!unit.hero||unit.kind!=='hero'||unit.team===2)continue;
  players.push({id:account,team:unit.team,hero:unit.hero,kills:unit.kills??0,deaths:unit.deaths??0});
 }
 if(!players.length)return null;
 return {id,mode:game.mode,winner:game.winner,endedAt:now.toISOString(),seconds:Math.floor(game.tick/HZ),players};
}

export class Accounts {
 readonly pool:pg.Pool;
 private dummy?:Promise<string>;
 private nextSweep=0;
 private pending=new Set<Promise<void>>();
 readonly shop:CosmeticShop;
 constructor(url:string,availableCosmetics:Iterable<string>=[]){
  this.pool=new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:4000,statement_timeout:5000});
  this.pool.on('error',()=>console.error('Account database: idle connection lost'));
  this.shop=new CosmeticShop(this.pool,availableCosmetics);
 }
 async migrate(){
  const migrations=await Promise.all(['001_accounts.sql','002_cosmetics.sql'].map(file=>
   readFile(new URL('../migrations/'+file,import.meta.url),'utf8')));
  const db=await this.pool.connect();
  try{
   await db.query('BEGIN');
   // Serialize dev/CI/startup migration, without changing PostgreSQL process configuration.
   await db.query('SELECT pg_advisory_xact_lock(711995502)');
   for(const sql of migrations)await db.query(sql);
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
 }
 async ready(){return this.pool.query('SELECT 1 FROM arena_accounts LIMIT 0').then(()=>true,()=>false)}
 async close(){await Promise.allSettled(this.pending);await this.pool.end()}
 async register(alias:string,password:string){
  const hash=await bcrypt.hash(password,cost);
  const r=await this.pool.query<Profile>(`INSERT INTO arena_accounts (id,alias,alias_key,password_hash)
  VALUES ($1,$2,$3,$4) ON CONFLICT (alias_key) DO NOTHING RETURNING id,alias`,[randomUUID(),alias,alias.toLowerCase(),hash]);
  return r.rows[0]??null;
 }
 async login(alias:string,password:string){
  const r=await this.pool.query<Profile&{password_hash:string}>('SELECT id,alias,password_hash FROM arena_accounts WHERE alias_key=$1',[alias.toLowerCase()]);
  const user=r.rows[0];
  const hash=user?.password_hash ?? await (this.dummy??=bcrypt.hash(randomBytes(32).toString('base64url'),cost));
  if(!await bcrypt.compare(password,hash)||!user)return null;
  return {id:user.id,alias:user.alias};
 }
 async issue(profile:Profile,previous?:string){
  const token=randomBytes(32).toString('base64url');const db=await this.pool.connect();
  try{
   await db.query('BEGIN');
   if(valid(previous))await db.query('DELETE FROM arena_sessions WHERE digest=$1',[digest(previous)]);
   await db.query('INSERT INTO arena_sessions VALUES ($1,$2,$3)',[digest(token),profile.id,new Date(Date.now()+sessionSeconds*1000)]);
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
  if(Date.now()>this.nextSweep){
   this.nextSweep=Date.now()+3600_000;
   void this.pool.query('DELETE FROM arena_sessions WHERE expires_at <= now()').catch(()=>{});
  }
  return token;
 }
 async profile(token?:string){
  if(!valid(token))return null;
  const r=await this.pool.query<Profile>(`SELECT a.id,a.alias FROM arena_sessions s JOIN arena_accounts a
   ON a.id=s.account_id WHERE s.digest=$1 AND s.expires_at>now()`,[digest(token)]);
  return r.rows[0]??null;
 }
 async revoke(token?:string){
  if(valid(token))await this.pool.query('DELETE FROM arena_sessions WHERE digest=$1',[digest(token)]);
 }
 async record(match:MatchRecord){
  const db=await this.pool.connect();
  try {
   await db.query('BEGIN');
   const r=await db.query(`INSERT INTO arena_matches VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (id) DO NOTHING RETURNING id`,[match.id,match.mode,match.winner,match.endedAt,match.seconds]);
   if(r.rowCount){
    for(const p of match.players)await db.query('INSERT INTO arena_match_players VALUES ($1,$2,$3,$4,$5,$6)',[match.id,p.id,p.team,p.hero,p.kills,p.deaths]);
    await this.shop.award(db,match);
   }
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
 }
 saveCompleted(match:MatchRecord) {
  // Room disposal does not cancel writes; all attempts keep the same UUID and payload.
  const write=(async()=>{
   for(const wait of [0,150,500,1300]){
    if(wait)await delay(wait);
    try {await this.record(match);return}catch{/* retry transient database failures */}
   }
   console.error('Account database: could not save a completed match');
  })();
  this.pending.add(write);void write.finally(()=>this.pending.delete(write));
 }
 async history(id:string){
  const [matches,stats]=await Promise.all([
   this.pool.query(`SELECT m.id,m.mode,m.winner,m.ended_at AS "endedAt",m.seconds,p.team,p.hero,p.kills,p.deaths
    FROM arena_match_players p JOIN arena_matches m ON m.id=p.match_id WHERE p.account_id=$1
    ORDER BY m.ended_at DESC,m.id DESC LIMIT 50`,[id]),
   this.pool.query<Stats>(`SELECT ${summary} FROM arena_match_players p JOIN arena_matches m ON m.id=p.match_id WHERE p.account_id=$1`,[id]),
  ]);
  return {matches:matches.rows,stats:stats.rows[0]};
 }
 async acceptedFriend(id:string,other:string){
  if(id===other)return false;
  const r=await this.pool.query(`SELECT 1 FROM arena_friendships WHERE lo=least($1::uuid,$2::uuid)
   AND hi=greatest($1::uuid,$2::uuid) AND accepted`,[id,other]);
  return !!r.rowCount;
 }
 async friends(id:string){
  const r=await this.pool.query<Profile&{accepted:boolean,requester:string}>(`SELECT a.id,a.alias,f.accepted,f.requester
  FROM arena_friendships f JOIN arena_accounts a
  ON a.id=CASE WHEN f.lo=$1 THEN f.hi ELSE f.lo END
  WHERE f.lo=$1 OR f.hi=$1 ORDER BY a.alias_key`,[id]);
  const out:{friends:Profile[],incoming:Profile[],outgoing:Profile[]}={friends:[],incoming:[],outgoing:[]};
  for(const p of r.rows)out[p.accepted?'friends':p.requester===id?'outgoing':'incoming'].push({id:p.id,alias:p.alias});
  return out;
 }
 async request(id:string,alias:string){
  const r=await this.pool.query<{id:string}>('SELECT id FROM arena_accounts WHERE alias_key=$1',[alias.toLowerCase()]);
  const other=r.rows[0]?.id;
  if(!other)return 404;
  if(other===id)return 409;
  const add=await this.pool.query(`INSERT INTO arena_friendships (lo,hi,requester)
   VALUES (least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),$1) ON CONFLICT DO NOTHING`,[id,other]);
  return add.rowCount?204:409;
 }
 async accept(id:string,other:string){
  const r=await this.pool.query(`UPDATE arena_friendships SET accepted=true
   WHERE lo=least($1::uuid,$2::uuid) AND hi=greatest($1::uuid,$2::uuid)
   AND requester=$2 AND NOT accepted`,[id,other]);return r.rowCount?204:404;
 }
 async remove(id:string,other:string){
  await this.pool.query('DELETE FROM arena_friendships WHERE lo=least($1::uuid,$2::uuid) AND hi=greatest($1::uuid,$2::uuid)',[id,other]);
 }
 async leaderboard(id:string){
  const r=await this.pool.query<Stats&Profile>(`WITH allowed AS (
   SELECT $1::uuid AS id UNION
   SELECT CASE WHEN lo=$1 THEN hi ELSE lo END FROM arena_friendships WHERE accepted AND (lo=$1 OR hi=$1)
  )
  SELECT a.id,a.alias,${summary} FROM allowed JOIN arena_accounts a USING(id)
  LEFT JOIN arena_match_players p ON p.account_id=a.id LEFT JOIN arena_matches m ON m.id=p.match_id
  GROUP BY a.id ORDER BY wins DESC,played ASC,kills DESC,a.alias_key`,[id]);
  return {ranking:r.rows};
 }
}
