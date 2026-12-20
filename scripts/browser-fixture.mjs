// Test-only HTTPS loopback proxy and ephemeral PostgreSQL schema. No production config is inherited.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {request} from 'node:http';
import {createServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';

export const isolatedEnv={DATABASE_URL:'',PUBLIC_ORIGIN:'',ARENA_PREVIEW_INVITE:'',ACCOUNT_TRUST_PROXY_HOPS:'',HOST:'127.0.0.1',PORT:'0',NODE_ENV:'test',ALLOW_GUEST_PLAY:'1'};

export async function makeAccountFixture(){
 const value=process.env.TEST_DATABASE_URL;
 assert.ok(value,'Authenticated browser smoke requires a dedicated loopback TEST_DATABASE_URL');
 const url=new URL(value);
 assert.ok(['postgresql:','postgres:'].includes(url.protocol)&&['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Browser fixture accepts only a loopback PostgreSQL service');
 const schema='liza_browser_'+randomUUID().replaceAll('-','');
 const pool=new pg.Pool({connectionString:url.href,connectionTimeoutMillis:4000,statement_timeout:5000,max:1});
 let created=false,dir,proxy,target;
 const active=new Set();
 const close=async()=>{
  if(proxy){for(const socket of active)socket.destroy();await new Promise(r=>proxy.close(r))}
  try{if(created)await pool.query('DROP SCHEMA '+schema+' CASCADE')}finally{await pool.end();if(dir)await rm(dir,{recursive:true,force:true})}
 };
 try {
  await pool.query('CREATE SCHEMA '+schema);created=true;
  url.searchParams.set('options','-c search_path='+schema);
  dir=await mkdtemp(join(tmpdir(),'arena-browser-tls-'));
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-noenc','-keyout',key,'-out',cert,'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const upstream=req=>request({hostname:'127.0.0.1',port:target,method:req.method,path:req.url,headers:{...req.headers,'x-forwarded-proto':'https'}});
  proxy=createServer({key:await readFile(key),cert:await readFile(cert)},(req,res)=>{
   if(!target){res.writeHead(503).end();return}
   const local=upstream(req);
   local.once('response',incoming=>{res.writeHead(incoming.statusCode,incoming.headers);incoming.pipe(res)});
   local.once('error',()=>res.destroy());req.once('aborted',()=>local.destroy());req.pipe(local);
  });
  proxy.on('connection',s=>{active.add(s);s.on('close',()=>active.delete(s))});
  proxy.on('upgrade',(req,socket,head)=>{
   if(!target){socket.destroy();return}
   const local=upstream(req);
   local.once('upgrade',(reply,peer,tail)=>{
    const lines=['HTTP/1.1 101 Switching Protocols'];
    for(let i=0;i<reply.rawHeaders.length;i+=2)lines.push(`${reply.rawHeaders[i]}: ${reply.rawHeaders[i+1]}`);
    active.add(peer);peer.on('close',()=>{active.delete(peer);socket.destroy()});socket.on('close',()=>peer.destroy());
    peer.on('error',()=>socket.destroy());socket.on('error',()=>peer.destroy());
    socket.write(lines.join('\r\n')+'\r\n\r\n');if(tail.length)socket.write(tail);if(head.length)peer.write(head);
    socket.pipe(peer).pipe(socket);
   });
   local.once('response',r=>{r.resume();socket.destroy()});local.once('error',()=>socket.destroy());local.end();
  });
  proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
  const origin=`https://127.0.0.1:${proxy.address().port}`,invite=randomUUID();
  return {origin,invite,env:{...isolatedEnv,DATABASE_URL:url.href,ARENA_PREVIEW_INVITE:invite,PUBLIC_ORIGIN:origin,NODE_ENV:'production',ALLOW_GUEST_PLAY:''},pointAt:port=>target=port,close};
 } catch(err){await close();throw err}
}
