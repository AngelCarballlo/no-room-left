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
async function aboveFold(page, selector) {
  const box=await page.locator(selector).boundingBox({timeout:3000});
  assert.ok(box && box.y+box.height<=568,selector+' must fit on 320×568: '+JSON.stringify(box));
}
async function ending(p,expected,route,rescued=false) {
  await touch(p,'[data-go="ending"]');
  assert.match(await p.locator('.epilogue h1').textContent(),expected);
  if(route){
    assert.equal(await p.locator('[data-destination]').count(),2,'Victory presents two playable destinations.');
    await aboveFold(p,'[data-destination="station"]');
    assert.equal(await p.locator('[data-go="restart"]').count(),0);
    const other=route==='train'?'station':'train';
    await touch(p,'[data-destination="'+other+'"]');
    assert.equal(await p.locator('[data-work="'+other+'"]').count(),1);
    await touch(p,'[data-destination="'+route+'"]');
    assert.equal(await p.locator('[data-destination="'+route+'"]').getAttribute('aria-pressed'),'true');
    const work=p.locator('[data-work="'+route+'"]');
    await aboveFold(p,'[data-work="'+route+'"]');
    assert.equal(await work.isDisabled(),!rescued);
    assert.equal(await p.locator('[data-interlock]').getAttribute('data-interlock'),rescued?'held':'free');
    if(!rescued){
      await touch(p,'[data-wedge]');
      assert.equal(await p.locator('[data-interlock]').getAttribute('data-interlock'),'wedged');
      assert.ok(await work.isEnabled());
    } else assert.equal(await p.locator('[data-wedge]').count(),0);
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,route+'-'+(rescued?'supported':'wedged')+'.png')});
    await work.tap({timeout:3000});
    assert.equal(await p.locator('[data-finale]').getAttribute('data-finale'),route);
    assert.match(await p.locator('[data-finale]').textContent(),route==='train'?/Subiste al tren/:/Andén protegido/);
    assert.match(await p.locator('.signal-board .green').textContent(),route==='train'?/Vía de servicio/:/Barrera cerrada/);
    assert.match(await p.locator('[data-finale] .lede').textContent(),rescued?/Lumbre (sube|escolta)/:/cierre de Lumbre|desagüe/);
    assert.equal(await p.locator('[data-destination]').count(),0);
    if(route==='train'){
      assert.equal(await p.locator('[data-go="freight"]').count(),1,'Boarding opens the playable freight-car scene.');
      await aboveFold(p,'[data-go="freight"]');
      await touch(p,'[data-go="freight"]');
      assert.match(await p.locator('.freight h1').textContent(),/Postigo/);
      assert.equal(await p.locator('.knock-track [data-lit="true"]').count(),0);
      assert.equal(await p.locator('[data-cargo]').count(),0);
      assert.equal(await p.locator('[data-knock-clue]').count(),0);
      assert.match(await p.locator('[data-read-knocks]').textContent(),rescued?/Escuchar a Lumbre/:/Mirar el cierre/);
      await touch(p,'[data-read-knocks]');
      assert.match(await p.locator('[data-knock-clue]').textContent(),/corto.*largo/i);
      await aboveFold(p,'[data-knock="long"]');
      await aboveFold(p,'[data-go="restart"]');
      if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'knocks-'+(rescued?'rescued':'empty')+'.png')});
      await touch(p,'[data-knock="short"]');
      assert.equal(await p.locator('.knock-track [data-lit="true"]').count(),1);
      await touch(p,'[data-knock="short"]');
      assert.equal(await p.locator('.knock-track [data-lit="true"]').count(),0);
      assert.match(await p.locator('[data-knock-status]').textContent(),/Sin respuesta/);
      assert.equal(await p.locator('[data-cargo]').count(),0);
      await touch(p,'[data-knock="short"]');
      await touch(p,'[data-knock="long"]');
      assert.equal(await p.locator('.knock-track [data-lit="true"]').count(),2);
      assert.match(await p.locator('[data-cargo]').textContent(),/Muelle 04/);
      assert.match(await p.locator('[data-cargo]').textContent(),/cinta/i);
      assert.equal(await p.locator('[data-knock]').count(),0);
      if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'freight-'+(rescued?'rescued':'empty')+'.png')});
    }
    await aboveFold(p,'[data-go="restart"]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,route+'-'+(rescued?'rescue':'empty')+'.png')});
  }else assert.equal(await p.locator('[data-destination]').count(),0);
  await touch(p,'[data-go="restart"]');
  assert.equal(await p.locator('[data-go="yard"]').count(),1);
  assert.equal(await p.locator('[data-interlock]').count(),0);
}
async function rescue(p){
  await intro(p,'drain');
  await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  await order(p,'unhook',1); await order(p,'anchor',0); await commit(p);
  await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
}
async function empty(p){
  await intro(p,'signal');
  await order(p,'cut',1); await order(p,'anchor',1); await commit(p);
  await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  assert.equal(await p.locator('[data-unit="captive"].down').count(),1);
  for(let i=0;i<5 && await p.locator('[data-go="ending"]').count()===0;i++){
    if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'cut',0);
    if(await p.locator('[data-actor="1"]').isEnabled()) await order(p,'anchor',0);
    await commit(p);
  }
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
    await ending(p,/Dos golpes/,'train',true);
    await empty(p);
    await ending(p,/Un asiento vacío/,'station');
    await rescue(p);
    await ending(p,/Dos golpes/,'station',true);
    await empty(p);
    await ending(p,/Un asiento vacío/,'train');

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
    await rescue(p);
    for(const key of ['[data-go="ending"]','[data-destination="train"]','[data-work="train"]','[data-go="freight"]','[data-knock="short"]']) await touch(p,key);
    assert.equal(await p.locator('.knock-track [data-lit="true"]').count(),1);
    await p.reload();
    assert.equal(await p.locator('[data-go="yard"]').count(),1);
    assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    assert.deepEqual(await compact.cookies(),[]);
    assert.deepEqual(errors,[]);
    assert.ok(localRequests.every(r=>r.startsWith(url())),'no remote requests');
    await compact.close();

    const offline=await wk.newContext({...devices['iPhone 13'], viewport:{width:320,height:568},
      screen:{width:320,height:568}, deviceScaleFactor:1, reducedMotion:'reduce', offline:true});
    const local=await offline.newPage();
    const offlineRequests=[];
    const offlineErrors=[];
    local.on('pageerror',err=>offlineErrors.push(err.message));
    local.on('request',request=>offlineRequests.push(request.url()));
    await local.setContent(await fs.readFile(path.join(root,'dist','marea-ciega.html'),'utf8'),{waitUntil:'load'});
    await rescue(local);
    await ending(local,/Dos golpes/,'train',true);
    assert.deepEqual(offlineRequests.filter(x=>/^https?:/.test(x)),[]);
    assert.deepEqual(offlineErrors,[]);
    console.log('PASS WebKit touch emulation 320×568: both combat routes, all four victory outcomes and defeat, restart, opt-in audio, zero storage; standalone file plays offline through rescue and freight-car puzzle (zero HTTP requests).');
  } finally {await wk.close();server.close();}
})().catch(err=>{console.error(err); server.close(); process.exitCode=1;});
