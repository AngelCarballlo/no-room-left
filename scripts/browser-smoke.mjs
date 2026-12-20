// Real DOM controls, two independent Chromium sessions and the production server.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {isolatedEnv,makeAccountFixture} from './browser-fixture.mjs';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright-core';
const authenticated=process.argv.includes('--authenticated');
let browser,server,fixture,deadline;
const shotDir=process.env.ARENA_SCREENSHOTS;
try {
 fixture=authenticated?await makeAccountFixture():null;
 server=fork(new URL('../apps/server/src/index.ts',import.meta.url),[],{stdio:['ignore','inherit','inherit','ipc'],execArgv:[],env:{...process.env,...(fixture?.env??isolatedEnv)}});
 deadline=setTimeout(()=>server.kill('SIGKILL'),150000);
 const port=await Promise.race([new Promise(res=>server.on('message',m=>{if(Number.isInteger(m?.port))res(m.port)})),once(server,'exit').then(()=>{throw Error('Server exited')})]);
 const local=`http://127.0.0.1:${port}`;fixture?.pointAt(port);const origin=fixture?.origin??local;
 const fetchLocal=path=>fetch(local+path,{signal:AbortSignal.timeout(7000)});
 const ready=await fetchLocal('/readyz');assert.equal(ready.status,200);assert.deepEqual(await ready.json(),{ok:true,protocol:1});
 assert.deepEqual(await (await fetchLocal('/api/v1/account/access')).json(),{enabled:authenticated,requireAccount:authenticated,requireInvite:authenticated});
 browser=process.env.WEBKIT_PATH?await webkit.launch({executablePath:process.env.WEBKIT_PATH,headless:true}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const errors=[], net=[], signed=new WeakSet(), signedOutChecks=new Set(), secureSockets=new Set();
 const viewport=process.env.CI?{width:900,height:560}:{width:1100,height:690};
 async function open(){const ctx=await browser.newContext({viewport,deviceScaleFactor:1,ignoreHTTPSErrors:authenticated});const page=await ctx.newPage();page.setDefaultTimeout(25000);page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});page.on('crash',()=>console.error('Chromium renderer crashed'));page.on('response',r=>{
   const path=new URL(r.url()).pathname;
   if(authenticated&&!signed.has(page)&&!signedOutChecks.has(page)&&r.status()===401&&path==='/api/v1/account'&&r.request().method()==='GET'){signedOutChecks.add(page);return}
   if(r.status()>=400)net.push(r.status()+' '+path);
  });
  page.on('websocket',ws=>{const url=new URL(ws.url());if(url.protocol==='wss:'&&url.host===new URL(origin).host)secureSockets.add(page)});await page.goto(origin);return page}
 const [a,b]=await Promise.all([open(),open()]);
 if(fixture){
  for(const [i,page] of [a,b].entries()){
   const alias=`CITest_${randomUUID().slice(0,8)}_${i}`, password=randomUUID();
   await page.locator('.account-open').click();await page.locator('#account-join-tab').click();
   await page.locator('#account-alias').fill(alias);await page.locator('#account-password').fill(password);
   await page.locator('#account-repeat').fill(password);await page.locator('#account-invite').fill(fixture.invite);
   await page.locator('#account-auth button[type=submit]').click();await page.getByText(alias,{exact:true}).waitFor();
   const cookie=(await page.context().cookies(origin)).find(c=>c.name==='liza_session');
   assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Strict','Secure account session is set');signed.add(page);
   await page.getByRole('button',{name:'Cerrar mi cuenta'}).click();
  }
 }
 if(shotDir){await mkdir(shotDir,{recursive:true});await a.screenshot({path:`${shotDir}/01-home.png`})}
 await a.locator('[data-create]').click();const code=(await a.locator('#copy b').textContent()).trim();assert.match(code,/^[A-Z2-9]{8}$/);
 await b.locator('#code').fill(code);await b.locator('#join button').click();await b.locator('#ready').waitFor();await b.locator('[data-hero="smith"]').click();await b.locator('[data-hero="smith"][aria-pressed="true"]').waitFor();await b.locator('#ready').click();await a.getByText('Listo',{exact:true}).first().waitFor();
 await a.locator('#ready').click();await a.getByText('Cancelar listo',{exact:true}).waitFor();if(shotDir) await a.screenshot({path:`${shotDir}/02-lobby.png`});await a.locator('#start').click();
 for(const page of [a,b]){await page.locator('#field').waitFor();await page.waitForFunction(()=>document.querySelector('.unit-labels')&&document.querySelector('#clock')?.textContent!=='00:00');await page.locator('#vitals').waitFor();assert.equal(await page.locator('[data-key]').count(),4)}
 // The canvas fills the window; avoid locator auto-scrolling while two software WebGL contexts render.
 const bounds=await a.locator('#field').boundingBox();assert.ok(bounds,'Arena canvas has visible bounds');
 const point={x:Math.round(bounds.x+bounds.width*.60),y:Math.round(bounds.y+bounds.height*.50)};
 await a.waitForFunction(({x,y})=>document.elementFromPoint(x,y)?.id==='field',point);
 await a.mouse.click(point.x,point.y,{button:'right'});await a.keyboard.press('q');
 await a.waitForFunction(()=>Number(document.querySelector('[data-key="Q"] b')?.textContent)>0);
 await a.keyboard.press('b');await a.locator('#shop [data-item]').first().waitFor({state:'visible'});
 await a.keyboard.press('b');await a.locator('#shop').waitFor({state:'hidden'});
 if(shotDir) await a.screenshot({path:`${shotDir}/03-match.png`});
 if(authenticated){assert.equal(signedOutChecks.size,2,'Each context was signed out before enrollment');assert.equal(secureSockets.size,2,'Both authenticated browsers used same-origin WSS');}
 assert.deepEqual(errors,[],'Uncaught browser errors');assert.deepEqual(net,[],'HTTP errors');console.log(authenticated?'Two invitation-only accounts used HTTPS/WSS backed by PostgreSQL; match, Q and shop verified.':'Loopback guests without PostgreSQL: two browsers, match, authoritative Q cooldown and shop verified.');
} finally {
 clearTimeout(deadline);
 try {await browser?.close()}finally{
  if(server&&server.exitCode===null&&server.signalCode===null){
   const exited=once(server,'exit');const kill=setTimeout(()=>server.kill('SIGKILL'),5000);server.kill('SIGTERM');
   try{await exited}finally{clearTimeout(kill)}
  }
  await fixture?.close();
 }
}
