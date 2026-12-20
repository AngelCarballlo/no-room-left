import { randomInt, randomUUID } from 'node:crypto';
import { Room, ServerError, ErrorCode, type Client, type AuthContext } from '@colyseus/core';
import { HEROES, HZ, createMatch, command, snapshot, step } from '../../../packages/sim/src/index.ts';
import type { Command, HeroId, Match, Team } from '../../../packages/sim/src/index.ts';

import {resultRecord, type Accounts} from './accounts.ts';
import {MatchParticipation} from './participation.ts';
import {SpectatorFeed} from './spectator.ts';
import {matchReport,playerFrame} from '../../../packages/sim/src/match-report.ts';

type Seat = {id:string,team:Team,hero:HeroId,ready:boolean,bot:boolean,connected:boolean};
const roster = Object.keys(HEROES) as HeroId[];
const hero = (s:unknown): s is HeroId => typeof s === 'string' && Object.hasOwn(HEROES,s);
const team = (t:unknown): t is Team => t === 0 || t === 1;
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = ()=>Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join('');
const finite = (v:unknown):v is number=> typeof v === 'number' && Number.isFinite(v);
function input(m:any):m is Command{
 if (!m || typeof m!=='object')return false;
 if(m.type==='move')return finite(m.x)&&finite(m.z);
 if(m.type==='cast')return ['Q','W','E','R'].includes(m.slot)&&finite(m.x)&&finite(m.z)&&(m.target===undefined||(typeof m.target==='string'&&m.target.length<=40));
 if(m.type==='attack')return typeof m.target==='string'&&m.target.length<=40;
 return m.type==='buy'&&['blade','ward','tonic'].includes(m.item);
}

/** Sessions own seats; the wire carries intentions only. Simulation owns gold, health, visibility and movement. */
export class Arena extends Room {
 static accounts?:Accounts;
 static allowGuest=false;
 static accountCookie?: (header:string|undefined)=>string|undefined;
 static async onAuth(_token:string,_options:unknown,context:AuthContext) {
  const token=this.accountCookie?.(context.headers.cookie);
  const profile=token&&this.accounts?await this.accounts.profile(token).catch(()=>null):null;
  if(profile)return {accountId:profile.id};
  if(this.allowGuest)return {};
  throw new ServerError(ErrorCode.AUTH_FAILED,'Inicia sesión con una cuenta autorizada para jugar.');

 }
 private seatAccounts=new Map<string,string>();
 canResume(sessionId:string,accountId?:string){
  const seat=this.seats.get(sessionId);
  if(!seat||seat.connected||seat.bot)return false;
  const owner=this.seatAccounts.get(sessionId);
  return owner===undefined?Arena.allowGuest:owner===accountId;
 }

 private matchId=randomUUID();
 private activity=new MatchParticipation();
 private spectators?:SpectatorFeed;
 canInviteSpectator(actor:string,allowEnded=false){
  return !this.queued&&(allowEnded||this.phase!=='ended')&&this.seats.get(this.host)?.connected===true&&this.seatAccounts.get(this.host)===actor;
 }
 inviteSpectator(actor:string,viewer:string){
  if(!this.canInviteSpectator(actor))return 'not_found';
  if([...this.seatAccounts.values()].includes(viewer))return 'already_playing';
  const team=this.seats.get(this.host)!.team;
  const feed=this.spectators??=new SpectatorFeed(this.mode,team);
  return feed.invite(actor,viewer)?null:'spectator_limit';
 }
 revokeSpectator(actor:string,viewer:string){
  if(!this.canInviteSpectator(actor,true))return false;
  this.spectators?.revoke(viewer);
  return true;
 }
 onDispose(){this.spectators?.retire(this.roomId,this.seatAccounts.get(this.host))}

 queued=false;
 mode:'2v2'|'3v3'='2v2';
 phase:'lobby'|'playing'|'ended'='lobby';
 seats=new Map<string,Seat>();
 host='';
 game?:Match;
 budget=new Map<string,{second:number,count:number}>();
 social=new Map<string,number>();
 async onCreate(opts:any={}) {
  this.roomId=code();this.mode=opts.mode==='3v3'?'3v3':'2v2';
  this.maxClients=this.mode==='3v3'?6:4;
  if(!this.queued)await this.setPrivate(true);
  this.onMessage('sync', c=>{if(this.allow(c))this.sync(c)});
  this.onMessage('select',(c,o)=>{
   const p=this.seats.get(c.sessionId);
   if(!p||this.phase!=='lobby'||!o||!this.allow(c))return;
   if(team(o.team)&&o.team!==p.team){
    if(this.count(o.team)>=this.maxClients/2){this.notice(c,'Equipo completo.');return}
    p.team=o.team;
    if(p.id===this.host&&this.spectators)this.spectators.team=o.team;
   }
   if(hero(o.hero))p.hero=o.hero;
   if(typeof o.ready==='boolean')p.ready=o.ready;
   this.publish();
   if(this.queued && this.seats.size===this.maxClients && [...this.seats.values()].every(s=>s.ready&&s.connected))this.start(c,false);
  });
  this.onMessage('start',(c,o)=>{
   if(!this.queued&&c.sessionId===this.host&&this.allow(c))this.start(c,o?.fillBots===true);
  });
  this.onMessage('input',(c,o)=>{
   if(this.phase==='playing'&&this.game&&this.allow(c)&&input(o)){
    const applied=command(this.game,c.sessionId,o);
    if(applied&&this.seatAccounts.has(c.sessionId)&&o.type!=='buy'){
     const unit=this.game.units.find(x=>x.id===c.sessionId);
     if(unit&&(o.type!=='move'||Math.hypot(unit.x-o.x,unit.z-o.z)>=1))this.activity.accepted(c.sessionId,this.game.tick);
    }
    if(!applied&&o.type==='buy')this.notice(c,'No se ha aplicado la compra. Comprueba el oro, el espacio y la distancia a tu base; el tónico requiere vida o maná perdidos.');
   }
  });
  this.onMessage('ping',(c,o)=>{if(o&&finite(o.x)&&finite(o.z)&&['here','help','danger'].includes(o.kind))
    this.teammates(c,'ping',{kind:o.kind,x:Math.max(-64,Math.min(64,o.x)),z:Math.max(-64,Math.min(64,o.z))})});
  this.onMessage('chat',(c,o)=>{if(typeof o?.text==='string'){
    const text=o.text.replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,160);
    if(text)this.teammates(c,'chat',{text})}});
 }
 allow(c:Client){const second=Math.floor(Date.now()/1000), old=this.budget.get(c.sessionId);
  if(!old||old.second!==second){this.budget.set(c.sessionId,{second,count:1});return true}
  return ++old.count<=35;
 }
 teammates(c:Client,type:string,body:object){const s=this.seats.get(c.sessionId);
  if(!s||!this.allow(c)||(this.social.get(s.id)??0)>Date.now())return;
  this.social.set(s.id,Date.now()+700);
  for(const other of this.clients)if(this.seats.get(other.sessionId)?.team===s.team)other.send(type,{...body,sender:s.id,team:s.team});
 }
 count(team:Team){return [...this.seats.values()].filter(s=>s.team===team).length}
 onJoin(c:Client,opts:any={}) {
  if(this.phase!=='lobby')throw Error('La partida ya ha empezado.');
  const account=c.auth?.accountId;
  if(typeof account==='string'){
   if([...this.seatAccounts.values()].includes(account))throw Error('Esta cuenta ya ocupa una plaza.');
   this.spectators?.revoke(account);
   this.seatAccounts.set(c.sessionId,account);
  }
  const t=this.count(0)<=this.count(1)?0:1;
  this.seats.set(c.sessionId,{id:c.sessionId,team:t,hero:hero(opts.hero)?opts.hero:roster[0],ready:false,bot:false,connected:true});
  if(!this.host)this.host=c.sessionId;
  this.publish();
 }
 notice(c:Client,message:string){c.send('notice',{message})}
 start(c:Client,bots:boolean){
  if(this.phase!=='lobby')return;
  if([...this.seats.values()].some(p=>!p.connected||!p.ready)){this.notice(c,'Todos los jugadores deben estar listos.');return}
  if(!bots && this.seats.size!==this.maxClients){this.notice(c,'Faltan jugadores. Invita a tus amigos o completa con bots.');return}
  const used=new Set([...this.seats.values()].map(s=>s.hero));
  for(const t of [0,1] as const)while(this.count(t)<this.maxClients/2){
   const id='bot-'+t+'-'+this.count(t);
   const pick=roster.find(h=>!used.has(h))??roster.find(h=>![...this.seats.values()].some(s=>s.team===t&&s.hero===h))??roster[0];
   this.seats.set(id,{id,team:t,hero:pick,ready:true,bot:true,connected:false});used.add(pick);
  }
  this.game=createMatch([...this.seats.values()]);this.phase='playing';void this.lock();
  this.publish();this.frames();
  let remainder=0;const dt=1000/HZ;
  this.setSimulationInterval((elapsed)=>{
   if(this.phase!=='playing'||!this.game)return;
   remainder+=Math.min(elapsed,250);while(remainder>=dt&&this.game.winner===null){step(this.game);remainder-=dt}
   if(this.game.winner!==null){
    const record=resultRecord(this.game,this.matchId,this.seatAccounts);
    if(record){
     const endTick=this.game.tick;
     record.eligible=[...this.seatAccounts].filter(([seat])=>{
      const player=this.seats.get(seat);
      return this.activity.activeAtEnd(seat,endTick,!!player?.connected&&!player.bot);
     }).map(([,account])=>account);
     Arena.accounts?.saveCompleted(record);
    }
    this.phase='ended';this.publish();this.frames();this.setSimulationInterval();return}
   this.frames();
  },dt);
 }
 lobby(){return {code:this.roomId,host:this.host,mode:this.mode,queued:this.queued,phase:this.phase,players:[...this.seats.values()]}}
 publish(){this.broadcast('lobby',this.lobby())}
 sync(c:Client){const s=this.seats.get(c.sessionId);if(!s)return;c.send('lobby',this.lobby());if(this.game)c.send('snapshot',playerFrame(snapshot(this.game,s.team),matchReport(this.game),c.sessionId))}
 frames(){if(!this.game)return;
  const views=new Map<Team,ReturnType<typeof snapshot>>();
  const game=this.game, spectators=this.spectators;
  if(spectators)spectators.capture(()=>{
   const team=spectators.team;
   const view=snapshot(game,team);
   views.set(team,view);
   return view;
  },game.winner!==null);
  const report=matchReport(game);
  for(const c of this.clients){const t=this.seats.get(c.sessionId)?.team;if(t===undefined)continue;
   if(!views.has(t))views.set(t,snapshot(game,t));c.send('snapshot',playerFrame(views.get(t)!,report,c.sessionId))}
 }
 async onLeave(c:Client,consented:boolean){
  const p=this.seats.get(c.sessionId);if(!p)return;
  p.connected=false;this.publish();
  if(!consented)try{const next=await this.allowReconnection(c,45);p.connected=true;if(this.phase==='lobby'&&!this.host)this.host=p.id;this.publish();this.sync(next);return}catch{/* seat expired */}
  this.budget.delete(p.id);this.social.delete(p.id);
  if(this.phase==='lobby'){
   this.seatAccounts.delete(p.id);this.seats.delete(p.id);
   if(this.host===p.id){
    this.spectators?.clear();
    this.spectators=undefined;
    this.host=[...this.seats.values()].find(s=>s.connected)?.id??'';
   }
  }
  else if(this.phase==='playing'){p.bot=true;const u=this.game?.units.find(u=>u.id===p.id);if(u)u.bot=true}
  this.publish();
 }
}
export class QueueArena extends Arena {queued=true}
