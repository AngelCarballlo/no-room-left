import {randomInt} from 'node:crypto';
import type {Snapshot,Team,ViewUnit} from '../../../packages/sim/src/index.ts';

export const SPECTATOR_DELAY=45;
const delay=SPECTATOR_DELAY*1000;
const interval=1000;
const watchAlphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const watchCodes=new Map<string,{feed:SpectatorFeed,viewer:string,host:string}>();
const endedFeeds=new Map<string,{feed:SpectatorFeed,host:string}>();
type Frame={at:number,snapshot:Snapshot};
type Grant={code:string,at:number};

function publicSnapshot(snapshot:Snapshot,alias:(id:string)=>string):Snapshot{
 const units=snapshot.units.map((unit):ViewUnit=>{
  const {id,kind,team,x,z,hp,maxHp,hero,level,kills,deaths,deadUntil,shield}=unit;
  return {id:kind==='hero'?alias(id):id,kind,team,x,z,hp,maxHp,
   ...(hero!==undefined?{hero}:{}),...(level!==undefined?{level}:{}),
   ...(kills!==undefined?{kills}:{}),...(deaths!==undefined?{deaths}:{}),
   ...(deadUntil!==undefined?{deadUntil}:{}),...(shield!==undefined?{shield}:{}),
  };
 });
 const visibleIds=new Map(snapshot.units.map((unit,i)=>[unit.id,units[i].id]));
 return {
  mode:snapshot.mode,tick:snapshot.tick,winner:snapshot.winner,units,
  effects:snapshot.effects.map(({actor,...effect})=>{
   const visibleActor=actor?visibleIds.get(actor):undefined;
   return visibleActor?{...effect,actor:visibleActor}:effect;
  }),
 };
}

/** In-memory, bounded, team-scoped and delayed. No game join IDs or credentials are returned. */
export class SpectatorFeed {
 private mode:'2v2'|'3v3';
 team:Team;
 private clock?:()=>number;
 private grants=new Map<string,Grant>();
 private frames:Frame[]=[];
 private heroIds=new Map<string,string>();
 private last=-Infinity;
 private archive?:{roomId:string,until:number,timer:ReturnType<typeof setTimeout>};
 constructor(mode:'2v2'|'3v3',team:Team,clock?:()=>number){
  this.mode=mode;this.team=team;this.clock=clock;
 }
 clockNow(){return this.clock?.()??performance.now()}
 invite(host:string,viewer:string){
  if(this.grants.has(viewer))return true;
  if(this.grants.size>=4)return false;
  let code:string;
  do code='S-'+Array.from({length:10},()=>watchAlphabet[randomInt(watchAlphabet.length)]).join('');
  while(watchCodes.has(code));
  this.grants.set(viewer,{code,at:this.clockNow()});
  watchCodes.set(code,{feed:this,viewer,host});
  return true;
 }
 revoke(viewer:string){
  const grant=this.grants.get(viewer);
  if(!grant)return;
  watchCodes.delete(grant.code);this.grants.delete(viewer);
  if(this.grants.size===0){
   this.frames=[];this.heroIds.clear();this.last=-Infinity;
   if(this.archive){
    clearTimeout(this.archive.timer);
    if(endedFeeds.get(this.archive.roomId)?.feed===this)endedFeeds.delete(this.archive.roomId);
    this.archive=undefined;
   }
  }
 }
 clear(){for(const viewer of this.grants.keys())this.revoke(viewer)}
 retire(roomId:string,host?:string){
  const final=this.frames.at(-1),now=this.clockNow();
  if(!host||!final||final.snapshot.winner===null){this.clear();return}
  // Keep the already-filtered final only: release at 45s, expire 30s later.
  const until=final.at+delay+30_000;
  if(now>=until){this.clear();return}
  this.frames=[final];
  endedFeeds.set(roomId,{feed:this,host});
  const timer=setTimeout(()=>this.clear(),until-now).unref();
  this.archive={roomId,until,timer};
 }
 capture(take:()=>Snapshot,terminal=false){
  if(!this.grants.size)return;
  const at=this.clockNow();
  if(!terminal&&at-this.last<interval)return;
  this.frames.push({at,snapshot:publicSnapshot(take(),id=>{
   if(!this.heroIds.has(id))this.heroIds.set(id,'view-hero-'+(this.heroIds.size+1));
   return this.heroIds.get(id)!;
  })});
  if(this.frames.length>SPECTATOR_DELAY+5)this.frames.shift();
  this.last=at;
 }
 meta(viewer:string){
  if(this.archive&&this.clockNow()>=this.archive.until){this.clear();return null}
  const grant=this.grants.get(viewer);
  return grant?{code:grant.code,mode:this.mode,team:this.team,delaySeconds:SPECTATOR_DELAY}:null;
 }
 view(viewer:string){
  const meta=this.meta(viewer),grant=this.grants.get(viewer);
  if(!meta||!grant)return null;
  const before=this.clockNow()-delay;
  let frame:Frame|undefined;
  for(let i=this.frames.length-1;i>=0;i--){
   const candidate=this.frames[i];
   if(candidate.at<grant.at)break;
   if(candidate.at<=before){frame=candidate;break}
  }
  if(!frame)return {...meta,phase:'waiting' as const};
  return {...meta,phase:frame.snapshot.winner===null?'playing' as const:'ended' as const,snapshot:frame.snapshot};
 }
}

export function watchGrant(code:string,viewer:string){
 const entry=watchCodes.get(code);
 return entry?.viewer===viewer&&entry.feed.meta(viewer)?entry:null;
}
export function invitationsFor(viewer:string,friends:ReadonlySet<string>){
 return [...watchCodes.values()].flatMap(e=>{
  if(e.viewer!==viewer||!friends.has(e.host))return [];
  const meta=e.feed.meta(viewer);
  return meta?[meta]:[];
 }).slice(0,30);
}

export function revokeFriendshipSpectators(a:string,b:string){
 for(const e of watchCodes.values()){
  if((e.host===a&&e.viewer===b)||(e.host===b&&e.viewer===a))e.feed.revoke(e.viewer);
 }
}

export function revokeEndedSpectator(roomId:string,host:string,viewer:string){
 const entry=endedFeeds.get(roomId);
 if(entry?.host!==host)return false;
 entry.feed.revoke(viewer);
 return true;
}
