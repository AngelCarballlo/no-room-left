import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, ErrorCode, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Accounts } from './accounts.ts';
import { shippedCosmetics } from './cosmetic-assets.ts';
import { accountApi, readSession } from './account-api.ts';
import { Arena, QueueArena } from './arena.ts';
const host=process.env.HOST??'0.0.0.0';
const allowGuest=process.env.ALLOW_GUEST_PLAY==='1';
if(allowGuest&&(!['127.0.0.1','::1','localhost'].includes(host)||process.env.NODE_ENV==='production'))
 throw Error('Guest demo requires local mode and a loopback HOST.');
const invite=process.env.ARENA_PREVIEW_INVITE;
if(invite&&(invite.length<24||invite.length>512))throw Error('Preview invitation must be between 24 and 512 characters.');
Arena.allowGuest=allowGuest;
const app=express();app.disable('x-powered-by');
const publicOrigin=process.env.PUBLIC_ORIGIN?new URL(process.env.PUBLIC_ORIGIN).origin:undefined;
const proxyHops=Number(process.env.ACCOUNT_TRUST_PROXY_HOPS??0);
if(Number.isInteger(proxyHops)&&proxyHops>0)app.set('trust proxy',proxyHops);
const dist=new URL('../../client/dist/',import.meta.url);
const accounts=process.env.DATABASE_URL?new Accounts(process.env.DATABASE_URL,await shippedCosmetics(dist)):undefined;
if(accounts){
 if(process.env.NODE_ENV==='production'&&!publicOrigin?.startsWith('https://')){
  throw Error('Accounts in production require an HTTPS PUBLIC_ORIGIN.');
 }
 await accounts.migrate();
 Arena.accounts=accounts;
 Arena.accountCookie=readSession;
}
app.use('/api/v1/account',accountApi(accounts,{publicOrigin,secure:publicOrigin?.startsWith('https://')??process.env.NODE_ENV==='production',allowGuest,invite}));
app.get('/healthz',(_req,res)=>res.json({ok:true,protocol:1}));
let readiness:Promise<boolean>|undefined, nextReadiness=0;
app.get('/readyz',async(_req,res)=>{
 if(!readiness||Date.now()>=nextReadiness){
  nextReadiness=Infinity;
  readiness=(accounts?accounts.ready():Promise.resolve(allowGuest)).finally(()=>{nextReadiness=Date.now()+1500});
 }
 const ok=await readiness;
 res.set('Cache-Control','no-store').status(ok?200:503).json({ok,protocol:1});
});
app.use(express.static(fileURLToPath(dist)));
const http=createServer(app);
async function accountId(req:IncomingMessage){
 const token=readSession(req.headers.cookie);
 if(!accounts||!token)return undefined;
 return (await accounts.profile(token).catch(()=>null))?.id;
}
class PrivateMatchServer extends Server {
 protected async handleMatchMakeRequest(req:IncomingMessage,res:ServerResponse){
  // The SDK's HTTP reconnect route is separate from Room.onAuth.
  if(req.method==='POST'&&!allowGuest&&!await accountId(req)){
   req.resume();
   res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify({code:ErrorCode.AUTH_FAILED,error:'Inicia sesión con una cuenta autorizada para jugar.'}));
   return;
  }
  await super.handleMatchMakeRequest(req,res);
 }
}
const transport=new WebSocketTransport({
 server:http,maxPayload:16*1024,
 verifyClient:({req},done)=>{
  let url:URL;
  try {url=new URL(req.url??'/','http://arena.invalid')}
  catch {done(false,400,'Invalid request');return}
  if(!url.searchParams.has('reconnectionToken')){done(true);return}
  // The transport still validates the original Colyseus ticket and its 45-second lifetime.
  // Independently bind the WebSocket to the current session's identity.
  const roomId=url.pathname.match(/\/[A-Za-z0-9_-]+\/([A-Za-z0-9_-]+)$/)?.[1];
  const seat=url.searchParams.get('sessionId');
  const room=roomId?matchMaker.getLocalRoomById(roomId):undefined;
  if(!(room instanceof Arena)||!seat){done(false,403,'Session unavailable');return}
  void accountId(req).then(id=>done(room.canResume(seat,id),403,'Session unavailable'),()=>done(false,403,'Session unavailable'));
 },
});
const server=new PrivateMatchServer({greet:false,transport});
if(accounts)server.onShutdown(()=>accounts.close());
server.define('arena',Arena);
server.define('queue',QueueArena).filterBy(['mode']);
const port=Number(process.env.PORT??2567);
await server.listen(port,host);
const addr=http.address();if(addr && typeof addr==='object'){
 console.log('Arena listening on port',addr.port);process.send?.({port:addr.port});
}
