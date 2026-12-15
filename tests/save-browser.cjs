const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const files={'/index.html':'text/html','/style.css':'text/css','/combat.js':'text/javascript','/game.js':'text/javascript'};
const wrapper=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{display:block;width:100vw;height:100dvh;border:0}</style>
<script>
let latest=null, reads=0, writes=0, bad=0, fail=false, failWrite=false;
window.GherkinSave={async load(){reads++; if(fail)throw Error('offline'); return structuredClone(latest);},
async save(x){writes++; if(failWrite)throw Error('offline'); latest=structuredClone(x);}, incompatible(){bad++;}};
function launch(){document.querySelector('iframe').src='/index.html';}
</script><iframe title="Marea"></iframe>`;
const server=http.createServer(async(req,res)=>{
  const file=req.url;
  if(file==='/'){res.setHeader('content-type','text/html');return res.end(wrapper);}
  const type=files[file]||(/^\/art\/[a-z0-9-]+\.svg$/.test(file)?'image/svg+xml':null);
  if(!type){res.statusCode=404;return res.end();}
  res.setHeader('content-type',type);res.end(await fs.readFile(root+file));
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await webkit.launch();
    const p=await browser.newPage({...devices['iPhone 13'],viewport:{width:320,height:568},screen:{width:320,height:568},deviceScaleFactor:1,reducedMotion:'reduce'});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const game=p.frameLocator('iframe'), el=s=>game.locator(s);
    async function tap(s){
      const target=el(s);
      await target.waitFor({state:'visible',timeout:4000});
      const hit=await target.evaluate(e=>{e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
      assert.ok(hit,s);const r=await target.boundingBox();await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
    }
    const url='http://127.0.0.1:'+server.address().port;
    await p.goto(url);await p.evaluate(()=>launch());await el('[data-go=yard]').waitFor();
    assert.equal(await p.evaluate(()=>reads),1,'asks the same-origin signed-in wrapper once');
    await tap('[data-go=yard]');await tap('[data-clue]');await tap('[data-drain-power]');await tap('[data-route=drain]');
    await tap('[data-skill=cut]');await tap('[data-target="0"]');await tap('[data-skill=ward]');await tap('[data-commit]');
    await p.waitForFunction(()=>latest!=null);
    const hp=el('[data-unit=mist] .meter');
    const realHP=await hp.getAttribute('value');
    assert.match(await el('.encounter').textContent(),/Turno 02/i);
    assert.equal(realHP,'35','wired Bruma actually takes 9 HP after covering');
    const snapshot=await p.evaluate(()=>latest);
    assert.equal(snapshot.version,1);
    const writesAfterTurn=await p.evaluate(()=>writes);
    await tap('[data-skill=cut]');
    assert.equal(await p.evaluate(()=>writes),writesAfterTurn,'does not persist unconfirmed plans');
    await p.evaluate(()=>launch());await hp.waitFor();
    assert.equal(await hp.getAttribute('value'),realHP);
    assert.equal(await el('[data-target]').count(),0);
    assert.match(await el('.encounter').textContent(),/Turno 02/i);
    assert.equal(await p.evaluate(()=>writes),writesAfterTurn,'no writes during replay');
    await p.evaluate(()=>{latest.version=99;launch();});await el('[data-go=yard]').waitFor();
    assert.equal(await p.evaluate(()=>bad),1);
    await tap('[data-go=yard]');assert.equal(await p.evaluate(()=>writes),writesAfterTurn);
    await p.evaluate(x=>{latest=x;latest.data.actions.splice(1,0,['go','beacon']);launch();},snapshot);
    await el('[data-go=yard]').waitFor();
    assert.equal(await p.evaluate(()=>bad),2,'well-shaped but unreachable action is rejected');
    assert.equal(await p.evaluate(()=>writes),writesAfterTurn);
    await p.evaluate(x=>{latest=x;fail=true;launch();},snapshot);await el('[data-go=yard]').waitFor();
    await tap('[data-go=yard]');
    assert.equal(await p.evaluate(()=>bad),2,'load outage is not an incompatible save');
    assert.equal(await p.evaluate(()=>writes),writesAfterTurn,'load outage cannot overwrite');
    await p.evaluate(()=>{latest=null;fail=false;failWrite=true;launch();});await el('[data-go=yard]').waitFor();
    await tap('[data-go=yard]');
    assert.equal(await p.evaluate(()=>latest),null,'failed write does not create a durable checkpoint');
    await p.evaluate(()=>{failWrite=false;});
    await tap('[data-clue]');
    await p.waitForFunction(()=>latest!=null);
    assert.equal(await p.evaluate(()=>latest.data.phase),'yard','next write recovers without discarding the earlier action');
    assert.deepEqual(errors,[]);
    const standalone=await browser.newPage();
    await standalone.goto(url+'/index.html');await standalone.locator('[data-go=yard]').click();
    assert.equal(await standalone.locator('[data-clue]').count(),1);
    console.log('PASS Marea account checkpoints, invalid version, network, guest');
  } finally {await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
