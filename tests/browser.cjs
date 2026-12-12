const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try{
    const key=new URL(req.url,'http://127.0.0.1').pathname;
    const file=path.join(root,key==='/'?'index.html':key);
    if(!file.startsWith(root+path.sep))throw Error();
    res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');
    res.setHeader('content-security-policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'");
    res.end(await fs.readFile(file));
  }catch{res.statusCode=404;res.end('Not found');}
});
const url=()=> 'http://127.0.0.1:'+server.address().port+'/';
async function touch(page,selector){await page.locator(selector).tap({timeout:3000});}
const action=(p,a)=>touch(p,'[data-skill="'+a+'"]');
const target=(p,i)=>touch(p,'[data-target="'+i+'"]');
async function order(p,a,i){await action(p,a); if(i!=null)await target(p,i);}
async function commit(p){
  await touch(p,'[data-commit]');
  if(await p.locator('[data-go="ending"]').count()===0) await p.waitForFunction(()=>!document.querySelector('[data-commit]')||!document.querySelector('.orders button[data-actor]:not([disabled])')===false,{}, {timeout:3000});
  await p.waitForTimeout(110);
}
async function intro(p,route){
  await touch(p,'[data-go="yard"]');
  await touch(p,'[data-clue]');
  assert.match(await p.locator('blockquote').textContent(),/abre el cierre/);
  await touch(p,'[data-route="'+route+'"]');
}
async function ending(p,expected){
  await touch(p,'[data-go="ending"]');
  assert.match(await p.locator('.epilogue h1').textContent(),expected);
  await touch(p,'[data-go="restart"]');
  assert.equal(await p.locator('[data-go="yard"]').count(),1);
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const wk=await webkit.launch();
  const out=process.env.QA_OUT||'/tmp/marea-ciega-proof';
  await fs.mkdir(out,{recursive:true});
  try {
    const wide=await wk.newContext({viewport:{width:1280,height:800}});
    const screen=await wide.newPage();
    await screen.goto(url()); await screen.locator('.hero-scene img').first().waitFor();
    await screen.screenshot({path:path.join(out,'cover.png')});
    await wide.close();

    const compact=await wk.newContext({...devices['iPhone 13'], viewport:{width:320,height:568},
      screen:{width:320,height:568}, deviceScaleFactor:1, reducedMotion:'reduce'});
    const p=await compact.newPage();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const localRequests=[];
    p.on('request',r=>localRequests.push(r.url()));
    await p.goto(url());
    assert.match(await p.title(),/Marea Ciega/);
    await touch(p,'#audio');
    assert.equal(await p.locator('#audio').getAttribute('aria-pressed'),'true');
    await touch(p,'#audio');
    await intro(p,'drain');
    assert.equal(await p.locator('[data-forecast]').count(),2);
    assert.ok(await p.locator('[data-commit]').isDisabled());
    assert.ok(await p.locator('[data-skill="unhook"]').isDisabled());
    const bodyWidth=await p.evaluate(()=>document.documentElement.scrollWidth);
    const commitBox=await p.locator('[data-commit]').boundingBox();
    await p.screenshot({path:path.join(out,"combat-320.png")});
    console.log("COMPACT",await p.evaluate(()=>Object.fromEntries([".mast",".encounter",".arena",".forecast",".battle-message",".team",".skills"].map(s=>[s,[document.querySelector(s).getBoundingClientRect().y,document.querySelector(s).getBoundingClientRect().height]]))));
    assert.equal(bodyWidth,320);
    assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'27');
    assert.ok(commitBox.y+commitBox.height<=568,'First compact turn button must fit: '+JSON.stringify(commitBox));

    await order(p,'guard');
    assert.match(await p.locator('[data-forecast="watch"]').textContent(),/Ascua −5/);
    assert.match(await p.locator('[data-forecast="captive"]').textContent(),/Ascua −4/);
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
    const plannedTurn=await p.locator('[data-commit]').boundingBox();
    assert.ok(plannedTurn.y+plannedTurn.height<=568,'Forecast cannot push turn off screen.');
    await p.screenshot({path:path.join(out,'forecast-320.png')});
    await touch(p,'[data-actor="0"]');
    await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
    assert.match(await p.locator('[data-unit="captive"] .unit-tag').textContent(),/12 \/ 34/);
    await order(p,'unhook',1);
    assert.match(await p.locator('[data-forecast="captive"]').textContent(),/Liberar evita el ataque/);
    assert.equal(await p.locator('[data-unit="captive"].freed').count(),0);
    await order(p,'anchor',0);
    await touch(p,'[data-actor="1"]'); await action(p,'anchor');
    assert.ok(await p.locator('[data-commit]').isDisabled(),'Do not use the older order while choosing a replacement target.');
    await target(p,0); await commit(p);
    assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
    await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
    await p.screenshot({path:path.join(out,'rescued-320.png')});
    await ending(p,/Dos golpes/);

    await intro(p,'signal');
    await order(p,'cut',1); await order(p,'anchor',1); await commit(p);
    await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
    assert.equal(await p.locator('[data-unit="captive"].down').count(),1);
    for(let i=0;i<5 && await p.locator('[data-go="ending"]').count()===0;i++){
      if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'cut',0);
      if(await p.locator('[data-actor="1"]').isEnabled()) await order(p,'anchor',0);
      await commit(p);
    }
    await ending(p,/Un asiento vacío/);

    await intro(p,'signal');
    for(let i=0;i<20 && await p.locator('[data-go="ending"]').count()===0;i++){
      if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'guard');
      if(await p.locator('[data-actor="1"]').isEnabled()){
        if(await p.locator('[data-skill="ward"]').isEnabled()) await order(p,'ward');
        else await order(p,'anchor',0);
      }
      await commit(p);
    }
    await ending(p,/La puerta no se abre/);
    assert.deepEqual(errors,[]);
    assert.ok(localRequests.every(r=>r.startsWith(url())),'no remote requests');
    await compact.close();

    const offline=await wk.newContext({offline:true});
    const local=await offline.newPage();
    const offlineRequests=[];
    local.on('request',request=>offlineRequests.push(request.url()));
    await local.setContent(await fs.readFile(path.join(root,'dist','marea-ciega.html'),'utf8'),{waitUntil:'load'});
    await local.locator('[data-go="yard"]').click();
    await local.locator('[data-route="drain"]').click();
    assert.equal(await local.locator('[data-unit]').count(),4,'Offline standalone HTML plays without a server.');
    assert.deepEqual(offlineRequests.filter(x=>/^https?:/.test(x)),[]);
    console.log('PASS WPE real touch 320×568: both routes, combat, rescue, empty victory, defeat/restart, opt-in audio; offline embedded build (zero HTTP requests)');
  } finally {await wk.close();server.close();}
})().catch(err=>{console.error(err); server.close(); process.exitCode=1;});
