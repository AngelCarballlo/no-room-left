import {createHash,timingSafeEqual} from 'node:crypto';
import {Router, json} from 'express';
import {matchMaker} from '@colyseus/core';
import {Arena} from './arena.ts';
import {invitationsFor,watchGrant,revokeFriendshipSpectators,revokeEndedSpectator} from './spectator.ts';
import type {Request,Response,NextFunction} from 'express';
import {sessionSeconds} from './accounts.ts';
import type {Accounts,Profile} from './accounts.ts';

const cookieName='liza_session';
const aliasFormat=/^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function readSession(header:string|undefined){
 return header?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
}
const isAlias=(value:unknown):value is string=> typeof value==='string' && aliasFormat.test(value);
const err=(res:Response,status:number,error:string)=>res.status(status).json({error});
function passwords(value:unknown):value is string{
 return typeof value==='string'&&value.length>=12&&Buffer.byteLength(value,'utf8')<=72;
}
const tenMinutes=600_000;

export function accountApi(store:Accounts|undefined,{publicOrigin,secure,allowGuest,invite}:{
 publicOrigin?:string,secure:boolean,allowGuest:boolean,invite?:string,
}){
 const inviteDigest=invite?createHash('sha256').update(invite).digest():undefined;
 const validInvite=(value:unknown)=>typeof value==='string'&&value.length<=512&&inviteDigest!==undefined&&
  timingSafeEqual(createHash('sha256').update(value).digest(),inviteDigest);
 const router=Router();
 router.get('/access',(_req,res)=>res.set('Cache-Control','no-store').json({
  enabled:!!store,requireAccount:!allowGuest,requireInvite:!allowGuest||!!inviteDigest,
 }));
 router.use((_req,res,next)=>{res.set('Cache-Control','no-store');if(!store){err(res,503,'accounts_unavailable');return}next()});
 if(!store)return router;
 const db=store;
 const cookie={httpOnly:true,sameSite:'strict' as const,secure,path:'/'};
 let throttles=new Map<string,{count:number,until:number}>();
 let sweep=0,busy=0;
 function isAllowed(req:Request,res:Response) {
  const ip=req.ip??req.socket.remoteAddress??'';
  const now=Date.now();
  if(now>=sweep){
   sweep=now+tenMinutes;throttles=new Map([...throttles].filter(([,v])=>v.until>now));
  }
  const cap=throttles.get(ip);
  if(busy>=4||(cap&&cap.until>now&&cap.count>=12)||(!cap&&throttles.size>=2000)){
   res.set('Retry-After','60');err(res,429,'try_later');return false;
  }
  if(!cap||cap.until<=now)throttles.set(ip,{count:1,until:now+tenMinutes});
  else cap.count++;
  return true;
 }
 type Async=(req:Request,res:Response)=>Promise<unknown>;
 const safe=(action:Async)=>(req:Request,res:Response,next:NextFunction)=>void action(req,res).catch(next);
 const authorized=(action:(req:Request,res:Response,profile:Profile)=>Promise<unknown>)=>safe(async(req,res)=>{
  const profile=await db.profile(readSession(req.headers.cookie));
  return profile?action(req,res,profile):err(res,401,'not_signed_in');
 });
 router.use((req,res,next)=>{
  if(req.method!=='GET'&&req.method!=='HEAD'){
   const allowed=publicOrigin??`${req.protocol}://${req.get('host')}`;
   if((req.headers.origin&&req.headers.origin!==allowed)||req.headers['sec-fetch-site']==='cross-site'){
    err(res,403,'origin_rejected');return;
   }
   if(!req.is('application/json')){err(res,415,'json_required');return}
  }
  next();
 });
 router.use(json({limit:'2kb',strict:true}));
 router.get('/',authorized(async(_req,res,profile)=>res.json({profile})));
 for(const op of ['register','login'] as const)router.post('/'+op,safe(async(req,res)=>{
  const {alias,password,inviteCode}=req.body??{};
  if(!isAlias(alias)||!passwords(password))return err(res,400,'invalid_credentials');
  if(!isAllowed(req,res))return;
  if(op==='register'&&(!allowGuest||inviteDigest)&&!validInvite(inviteCode))return err(res,403,'invite_required');
  busy++;
  try {
   const profile=await db[op](alias,password);
   if(!profile)return op==='register'?err(res,409,'alias_taken'):err(res,401,'invalid_credentials');
   const token=await db.issue(profile,readSession(req.headers.cookie));
   return res.cookie(cookieName,token,{...cookie,maxAge:sessionSeconds*1000}).status(op==='register'?201:200).json({profile});
  }finally{busy--}
 }));
 router.post('/logout',safe(async(req,res)=>{
  await db.revoke(readSession(req.headers.cookie));
  res.clearCookie(cookieName,cookie).status(204).end();
 }));
 router.get('/matches',authorized(async(_req,res,p)=>res.json(await db.history(p.id))));
 router.get('/spectate',authorized(async(_req,res,p)=>{
  const relations=await db.friends(p.id);
  return res.json({invites:invitationsFor(p.id,new Set(relations.friends.map(f=>f.id)))});
 }));
 for(const op of ['invite','revoke'] as const)router.post('/spectate/'+op,authorized(async(req,res,p)=>{
  const {code,friendId}=req.body??{};
  if(typeof code!=='string'||!/^[A-HJ-NP-Z2-9]{8}$/.test(code)||typeof friendId!=='string'||!uuid.test(friendId))
   return err(res,400,'invalid_request');
  const room=matchMaker.getLocalRoomById(code), viewer=friendId.toLowerCase();
  if(op==='revoke'){
   const allowed=(room instanceof Arena&&room.revokeSpectator(p.id,viewer))||revokeEndedSpectator(code,p.id,viewer);
   return allowed?res.status(204).end():err(res,404,'not_found');
  }
  if(!(room instanceof Arena)||!room.canInviteSpectator(p.id))return err(res,404,'not_found');
  if(!await db.acceptedFriend(p.id,viewer))return err(res,403,'friendship_required');
  const result=room.inviteSpectator(p.id,viewer);
  return result?err(res,result==='not_found'?404:409,result):res.status(204).end();
 }));
 router.get('/spectate/:code',authorized(async(req,res,p)=>{
  const grant=watchGrant(req.params.code,p.id);
  if(!grant||!await db.acceptedFriend(p.id,grant.host))return err(res,404,'not_found');
  const view=watchGrant(req.params.code,p.id)===grant?grant.feed.view(p.id):null;
  return view?res.json(view):err(res,404,'not_found');
 }));
 router.post('/spectate/:code/decline',authorized(async(req,res,p)=>{
  watchGrant(req.params.code,p.id)?.feed.revoke(p.id);
  return res.status(204).end();
 }));
 router.get('/shop',authorized(async(_req,res,p)=>res.json(await db.shop.view(p.id))));
 router.post('/shop/purchase',authorized(async(req,res,p)=>{
  const result=await db.shop.purchase(p.id,req.get('Idempotency-Key'),req.body);
  if(!('error' in result))return res.json(result);
  const statuses:Record<string,number>={
   'invalid-request':400,'unknown-sku':404,'friendship-required':403,'gift-limit':429,
  };
  return err(res,statuses[result.error]??409,result.error);
 }));
 router.post('/shop/equip',authorized(async(req,res,p)=>{
  const error=await db.shop.equip(p.id,req.body);
  return error?err(res,error==='invalid-request'?400:error==='not-owned'?403:409,error):res.status(204).end();
 }));
 router.get('/friends',authorized(async(_req,res,p)=>res.json(await db.friends(p.id))));
 router.get('/leaderboard',authorized(async(_req,res,p)=>res.json(await db.leaderboard(p.id))));
 router.post('/friends/request',authorized(async(req,res,p)=>{
  const {alias}=req.body??{};
  if(!isAlias(alias))return err(res,400,'invalid_alias');
  const status=await db.request(p.id,alias);
  return status===204?res.status(status).end():err(res,status,status===404?'alias_not_found':'friendship_exists');
 }));
 for(const op of ['accept','remove'] as const)router.post('/friends/'+op,authorized(async(req,res,p)=>{
  const {id}=req.body??{};
  if(typeof id!=='string'||!uuid.test(id))return err(res,400,'invalid_id');
  if(op==='remove'){await db.remove(p.id,id);revokeFriendshipSpectators(p.id,id.toLowerCase());return res.status(204).end()}
  const status=await db.accept(p.id,id);
  return status===204?res.status(status).end():err(res,status,'request_not_found');
 }));
 router.use((_req,res)=>err(res,404,'not_found'));
 router.use((e:{status?:number},_req:Request,res:Response,_next:NextFunction)=>{
  if(e.status===400||e.status===413){err(res,e.status,'invalid_body');return}
  console.error('Account database: request failed');err(res,503,'accounts_unavailable');
 });
 return router;
}
