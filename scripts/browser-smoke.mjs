// Real DOM controls, two independent Chromium sessions and the production server.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright-core';
const server=fork(new URL('../apps/server/src/index.ts',import.meta.url),[],{stdio:['ignore','inherit','inherit','ipc'],execArgv:[],env:{...process.env,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'production'}});
const deadline=setTimeout(()=>server.kill('SIGKILL'),150000);
let browser;
const shotDir=process.env.ARENA_SCREENSHOTS;
try {
 const port=await Promise.race([new Promise(res=>server.on('message',m=>{if(Number.isInteger(m?.port))res(m.port)})),once(server,'exit').then(()=>{throw Error('Server exited')})]);const origin=`http://127.0.0.1:${port}`;
 browser=process.env.WEBKIT_PATH?await webkit.launch({executablePath:process.env.WEBKIT_PATH,headless:true}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const errors=[], net=[];
 const viewport=process.env.CI?{width:900,height:560}:{width:1100,height:690};
 async function open(){const ctx=await browser.newContext({viewport,deviceScaleFactor:1});const page=await ctx.newPage();page.setDefaultTimeout(25000);page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});page.on('crash',()=>console.error('Chromium renderer crashed'));page.on('response',r=>{if(r.status()>=400)net.push(r.status()+' '+new URL(r.url()).pathname)});await page.goto(origin);return page}
 const [a,b]=await Promise.all([open(),open()]);if(shotDir){await mkdir(shotDir,{recursive:true});await a.screenshot({path:`${shotDir}/01-home.png`})}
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
 assert.deepEqual(errors,[],'Uncaught browser errors');assert.deepEqual(net,[],'HTTP errors');console.log('Two isolated browser sessions joined through the shipped UI, readied, entered the same match and rendered their own HUD/3D views. Right-click and shop exercised; authoritative Q cooldown confirmed.');
} finally {clearTimeout(deadline);await browser?.close();server.kill('SIGTERM');}
