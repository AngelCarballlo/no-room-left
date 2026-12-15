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
async function order(p,a,i){
  await action(p,a);
  if(a==='guard'&&await p.locator('[data-cover="guard"]').count())await touch(p,'[data-cover="guard"]');
  if(a==='ward'&&await p.locator('[data-cover="ward"]').count())await touch(p,'[data-cover="ward"]');
  if(i!=null)await target(p,i);
}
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
async function openingPreflight(p,keyOnly=false){
  const back='[data-go="yard-return"]', clue='[data-clue]', drain='[data-route="drain"]', cabin='[data-route="signal"]';
  const press=keyOnly?async selector=>{
    for(let i=0;i<30;i++){
      const focus=p.locator(selector);
      if(await focus.count()&&await focus.evaluate(el=>el===document.activeElement)){
        await p.keyboard.press('Enter');
        return;
      }
      await p.keyboard.press('Tab');
    }
    assert.fail('Not reachable using Tab: '+selector);
  }:selector=>touch(p,selector);
  await press('[data-go="yard"]'); await press(clue); await press(drain);
  assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'27');
  assert.match(await p.locator('[data-skill="unhook"]').textContent(),/16 PV/);
  const backButton=p.locator(back);
  assert.equal(await backButton.count(),1,'Before playing any turn players can inspect then choose the other entry without resetting.');
  await aboveFold(p,back);
  assert.ok((await backButton.boundingBox()).height>=44);
  await press('[data-skill="cut"]'); await press('[data-target="1"]');
  await press('[data-skill="anchor"]');
  assert.equal(await p.locator('[data-target]').count(),2,'Leave with one queued order and another pending.');
  await press(back);
  assert.equal(await p.locator(clue).getAttribute('aria-pressed'),'true');
  assert.match(await p.locator('blockquote').textContent(),/abre el cierre/);
  assert.equal(await p.locator(drain).evaluate(el=>el===document.activeElement),true);
  assert.match(await p.locator(drain).textContent(),/Tajo/);
  assert.match(await p.locator(cabin).textContent(),/3 pulsos.*turno 1/i);
  await aboveFold(p,cabin);
  if(!keyOnly&&process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'opening-approaches.png')});
  await press(cabin);
  assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'34');
  assert.equal(await p.locator('[data-chain-plan]').count(),0,'The drain plan cannot leak into the cabin.');
  assert.ok(await p.locator('[data-commit]').isDisabled());
  assert.equal(await p.locator('[data-target]').count(),0);
  if(!keyOnly&&process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'opening-preflight.png')});
  await press('[data-skill="cut"]'); await press('[data-target="0"]'); await press('[data-skill="ground"]');
  await aboveFold(p,'[data-commit]');
  if(keyOnly){await press('[data-commit]');await p.waitForTimeout(110);}else await commit(p);
  assert.equal(await backButton.count(),0,'The first real attack locks the route.');
  assert.equal(await p.locator('[data-chain-state]').getAttribute('data-chain-state'),'loose');
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'18');
  console.log('PASS opening approach reconsideration:',keyOnly?'Tab/Enter':'trusted touch','before a turn only; order/clue checks');
}
async function protectRun(p){
  const opener=p.locator('[data-go="restart"]'), dialog=p.getByRole('dialog',{name:'¿Volver a la estación?'});
  const cancel=p.getByRole('button',{name:'Seguir jugando'});
  const level=p.locator('[data-lock-level]');
  const water=await level.textContent();
  const active=()=>opener.evaluate(el=>el===document.activeElement);
  await touch(p,'[data-go="restart"]');
  assert.equal(await dialog.count(),1,'One trusted tap must not discard an active run.');
  assert.equal(await cancel.evaluate(el=>el===document.activeElement),true);
  assert.match(await dialog.getAttribute('aria-describedby'),/restart/);
  const box=await dialog.boundingBox();
  assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=320&&box.y+box.height<=568);
  await p.locator('[data-lock-action="cross-low"]').evaluate(el=>el.focus());
  assert.equal(await cancel.evaluate(el=>el===document.activeElement),true,'The background is inert while modal.');
  await p.touchscreen.tap(4,12);
  assert.equal(await dialog.count(),1,'A stray backdrop tap neither resets nor closes.');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'restart-prompt-320.png')});
  await p.keyboard.press('Escape');
  assert.equal(await dialog.count(),0);
  assert.equal(await active(),true,'Escape returns keyboard focus to the opener.');
  assert.equal(await level.textContent(),water);
  await p.keyboard.press('Enter');
  assert.equal(await dialog.count(),1);
  await p.keyboard.press('Enter');
  assert.equal(await dialog.count(),0,'An immediate second Enter selects the safe action.');
  assert.equal(await active(),true);
  await touch(p,'[data-go="restart"]');
  await cancel.tap();
  assert.equal(await dialog.count(),0);
  assert.equal(await active(),true,'Touch cancel also restores focus.');
  assert.equal(await level.textContent(),water);
  assert.equal(await p.locator('[data-lock-result]').count(),0);
  assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
}
async function spool(p,reply,rescued,choice=reply&&process.env.QA_PRIVATE_RADIO!=='1'?'publish':'keep'){
  const play='[data-tape-play]';
  assert.equal(await p.locator(play).count(),1,'The recovered spool can be played from the existing coastal coda.');
  assert.equal(await p.locator('[data-go=registry]').count(),0);
  assert.equal(await p.locator(play).evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator('[data-spool-custody]').getAttribute('data-spool-custody'),'held');
  const reel=p.locator('.spool-reel');
  assert.ok(await reel.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  assert.equal(await p.locator('[data-tape-choice]').count(),0);
  await aboveFold(p,play); await touch(p,play);
  assert.match(await p.locator('[data-tape-transcript]').textContent(),/Iria.*Dos golpes.*mamá.*abrigo azul/s);
  assert.match(await p.locator('[data-tape-witness]').textContent(),rescued?/Lumbre.*golpes/:/(Ascua|Bruma).*abrigo/);
  assert.equal(await p.locator('[data-tape-witness]').getAttribute('data-tape-witness'),rescued?'rescued':'crew');
  assert.equal(await p.locator('[data-tape-choice]').count(),2);
  assert.equal(await p.locator('[data-spool-report]').count(),0);
  await aboveFold(p,'[data-tape-choice="keep"]');
  await aboveFold(p,'[data-tape-choice="publish"]');
  assert.match(await p.locator('[data-tape-choice="publish"]').textContent(),/original.*nombre.*llave.*Sonda/i);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'tape-listen.png')});
  await touch(p,'[data-tape-choice="'+choice+'"]');
  const report=p.locator('[data-spool-report]');
  assert.equal(await report.getAttribute('data-spool-report'),choice);
  if(choice==='publish') assert.equal(await p.locator('[data-go="registry"]').evaluate(el=>el===document.activeElement),true);
  assert.match(await report.textContent(),reply?/Rompiente Este/:/Barca/);
  assert.match(await report.textContent(),choice==='publish'?/Iria.*Abrí la reja/s:/Sin firma.*abrigo azul/s);
  assert.equal(await p.locator('[data-spool-custody]').getAttribute('data-spool-custody'),choice==='publish'?'sent':'held');
  assert.equal(await reel.count(),choice==='publish'?0:1);
  assert.equal(await p.locator('.spool-empty').count(),choice==='publish'?1:0);
  assert.equal(await p.locator('[data-tape-choice]').count(),0,'The transcript choice cannot be silently changed later.');
  assert.equal(await p.locator('[data-tape-transcript]').count(),0);
  if(choice==='keep'){
    const rewind=p.locator('[data-tape-replay]'), panel=p.locator('#private-transcript');
    assert.equal(await rewind.count(),1);
    assert.equal(await rewind.getAttribute('aria-controls'),'private-transcript');
    assert.equal(await rewind.evaluate(el=>el===document.activeElement),true);
    assert.ok(!await panel.isVisible());
    if(process.env.QA_TAPE_LANDSCAPE)await p.setViewportSize({width:568,height:270});
    await rewind.tap();
    assert.equal(await rewind.evaluate(el=>el===document.activeElement),true);
    assert.equal(await rewind.getAttribute('aria-expanded'),'true');
    assert.ok(await panel.isVisible());
    assert.ok(await panel.evaluate(el=>el.previousElementSibling.matches('[data-tape-replay]')&&el.nextElementSibling.matches('[data-go="registry"]')),'Reading order is disclosure, transcript, then progression.');
    const bounds=()=>panel.evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,viewport:innerHeight}));
    const b=await bounds();assert.ok(b.top>=0&&b.bottom<=b.viewport,'The opened transcript can be read in the current viewport.');
    if(process.env.QA_TAPE_LANDSCAPE){
      await p.keyboard.press('Enter');assert.equal(await rewind.getAttribute('aria-expanded'),'false');
      assert.ok(await rewind.evaluate(el=>el===document.activeElement));
      await rewind.tap();
      await p.setViewportSize({width:320,height:568});
    }
    assert.match(await p.locator('[data-tape-transcript]').textContent(),/Abrí la reja/);
    assert.equal(await report.getAttribute('data-spool-report'),'keep');
    assert.doesNotMatch(await report.textContent(),/Iria/);
    await touch(p,'[data-tape-replay]');
  }else assert.equal(await p.locator('[data-tape-replay]').count(),0);
  await aboveFold(p,'[data-go="restart"]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'tape-'+choice+'-'+(rescued?'rescued':'crew')+'.png')});
  const registry='[data-go="registry"]';
  assert.equal(await p.locator(registry).count(),1,'A filed alert opens the registry objective.');
  await aboveFold(p,registry); await touch(p,registry);
  assert.match(await p.locator('h1').textContent(),/Armario del refugio/);
  const cabinet=p.locator('[data-cabinet]');
  const reelState=()=>cabinet.getAttribute('data-reel-state');
  assert.equal(await reelState(),choice==='publish'?'sent':'held');
  assert.equal(await cabinet.getAttribute('data-cabinet'),'closed');
  assert.equal(await p.locator('.cabinet-paper').count(),1,'The actual sheet is visible inside the cabinet.');
  const hasTablet=!reply&&choice==='keep';
  assert.equal(await p.locator('[data-registry="tablet"]').count(),hasTablet?1:0,'Baliza must not offer a tablet it already spent on radio.');
  assert.equal(await cabinet.getAttribute('data-tablet-state'),reply?'spent':'held');
  if(hasTablet&&process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'registry-tablet-options.png')});
  if(choice==='keep'){
    for(const prop of hasTablet?['brace','tablet']:['brace']){
      await touch(p,'[data-registry="'+prop+'"]');
      const pull='[data-registry="retrieve"]';
      assert.equal(await p.locator(pull).count(),1,'The prop can be withdrawn before taking the paper.');
      await aboveFold(p,pull); await touch(p,pull);
      assert.equal(await cabinet.getAttribute('data-cabinet'),'closed');
      assert.equal(await reelState(),'held');
      assert.equal(await cabinet.getAttribute('data-tablet-state'),hasTablet?'held':'spent');
      assert.equal(await p.locator('[data-registry-item]').count(),0);
      assert.equal(await p.locator('[data-registry="'+prop+'"]').evaluate(el=>el===document.activeElement),true);
    }
  }
  const unlock=choice==='publish'?'unlock':process.env.QA_REGISTRY==='tablet'&&hasTablet?'tablet':process.env.QA_REGISTRY==='brace'?'brace':'copy';
  const action='[data-registry="'+unlock+'"]';
  await aboveFold(p,action);
  assert.equal(await p.locator('[data-registry="unlock"]').count(),choice==='publish'?1:0);
  assert.equal(await p.locator('[data-registry="brace"]').count(),choice==='publish'?0:1);
  await touch(p,action);
  if(unlock!=='copy'){
    assert.equal(await cabinet.getAttribute('data-cabinet'),'open');
    assert.equal(await reelState(),unlock==='brace'?'wedged':choice==='publish'?'sent':'held');
    await aboveFold(p,'[data-registry="take"]');
    assert.match(await p.locator('[data-registry="take"]').innerText(),
      unlock==='brace'?/Dejas la cinta/:unlock==='tablet'?/Dejas la tablilla/:/Recupera el itinerario completo/);
    await touch(p,'[data-registry="take"]');
  }
  assert.equal(await p.locator('[data-registry=retrieve]').count(),0,'No prop can be withdrawn after obtaining paper or note.');
  const item=p.locator('[data-registry-item]');
  assert.equal(await item.getAttribute('data-registry-item'),unlock==='copy'?'note':'plan');
  assert.match(await item.textContent(),/Esclusa 06.*al alba/s);
  if(unlock!=='copy') assert.match(await item.textContent(),/Pasarela de servicio/);
  else assert.doesNotMatch(await item.textContent(),/Pasarela de servicio/);
  assert.equal(await reelState(),unlock==='brace'?'wedged':choice==='publish'?'sent':'held');
  assert.equal(await p.locator('[data-registry]').count(),0);
  assert.equal(await cabinet.getAttribute('data-tablet-state'),unlock==='tablet'?'inserted':reply?'spent':'held');
  assert.equal(await p.locator('.cabinet-tablet').count(),unlock==='tablet'?1:0);
  assert.equal(await p.locator('.cabinet-paper').count(),unlock==='copy'?1:0,'Only physically retrieving the plan empties its slot.');
  await aboveFold(p,'[data-go="restart"]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'registry-'+unlock+'.png')});

  const lock='[data-go="lock"]';
  assert.equal(await p.locator(lock).count(),1,'The recovered instructions lead to a real traversal.');
  await aboveFold(p,lock); await touch(p,lock);
  assert.match(await p.locator('h1').textContent(),/Esclusa 06/);
  const level=p.locator('[data-lock-level]');
  const op=id=>'[data-lock-action="'+id+'"]';
  assert.equal(await level.textContent(),'1');
  assert.match(await p.locator(op('drain')).innerText(),/Agua 2 · gastas 1 purga/i);
  const plan=unlock!=='copy', useFloat=!plan&&process.env.QA_FLOAT==='1';
  const highEntry=plan||useFloat;
  assert.equal(await p.locator(op('bridge')).count(),plan?1:0);
  if(useFloat){
    await touch(p,op('drain')); await touch(p,op('raise'));
    await aboveFold(p,op('release-float'));
    assert.match(await p.locator(op('release-float')).textContent(),/Agua 6 · Arrastra/);
    await touch(p,op('release-float'));
    assert.equal(await level.textContent(),'6');
    assert.match(await p.locator(op('board-float')).textContent(),/Arrastra.*4–5/);
    await touch(p,op('board-float'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'swept');
    await touch(p,'[data-lock-retry]');
    assert.equal(await level.textContent(),'1');
    assert.equal(await p.locator(op('bridge')).count(),0);
    await touch(p,op('raise'));
    assert.match(await p.locator(op('release-float')).textContent(),/Agua 5 · Puedes subir/);
    await touch(p,op('release-float'));
    assert.equal(await level.textContent(),'5');
    await aboveFold(p,op('board-float')); await touch(p,op('board-float'));
    assert.equal(await p.locator('[data-lock-figure]').getAttribute('data-lock-figure'),'afloat');
    assert.equal(await p.locator('[data-lock-result]').count(),0);
    assert.equal(await level.textContent(),'7');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'lock-float-afloat.png')});
    await aboveFold(p,op('tie-float')); await touch(p,op('tie-float'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'float');
    assert.match(await p.locator('[data-lock-result]').textContent(),/por el flotador/);
    assert.equal(await p.locator('[data-lock-figure]').getAttribute('data-lock-figure'),'far-float');
  }else if(plan){
    if(process.env.QA_FLOAT_PLAN_FALLBACK==='1'){
      await touch(p,op('bridge')); await touch(p,op('raise')); await touch(p,op('release-float'));
      assert.equal(await level.textContent(),'7');
      assert.match(await p.locator(op('board-float')).textContent(),/Arrastra.*4–5/);
      await touch(p,op('board-float'));
      assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'swept');
      await touch(p,'[data-lock-retry]');
      assert.equal(await level.textContent(),'1');
    }
    await aboveFold(p,op('bridge')); await touch(p,op('bridge'));
    assert.equal(await level.textContent(),'3');
    assert.match(await p.locator(op('cross-high')).textContent(),/≤ 4/);
    await aboveFold(p,op('cross-high')); await touch(p,op('cross-high'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'high');
    assert.equal(await p.locator('[data-lock-figure]').getAttribute('data-lock-figure'),'far-high');
  }else{
    await touch(p,op('raise')); assert.equal(await level.textContent(),'3');
    assert.match(await p.locator(op('cross-low')).textContent(),/Arrastra/);
    await touch(p,op('cross-low'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'swept');
    await touch(p,'[data-lock-retry]');
    assert.equal(await level.textContent(),'1');
    assert.equal(await p.locator(op('bridge')).count(),0);
    await touch(p,op('raise'));
    assert.equal(await level.textContent(),'3');
    assert.match(await p.locator(op('drain')).innerText(),/Agua 2 · gastas 1 purga/i);
    await aboveFold(p,op('drain')); await touch(p,op('drain'));
    assert.equal(await level.textContent(),'2');
    assert.match(await p.locator(op('cross-low')).textContent(),/≤ 2/);
    if(process.env.QA_RETURN_TOUCH) await protectRun(p);
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'lock-plan-low.png')});
    await aboveFold(p,op('cross-low')); await touch(p,op('cross-low'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'low');
    assert.equal(await p.locator('[data-lock-figure]').getAttribute('data-lock-figure'),'far-low');
  }
  await aboveFold(p,'[data-go="restart"]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'lock-'+(useFloat?'float':plan?'high':'low')+'.png')});

  let useLumbre=rescued&&process.env.QA_LUMBRE==='1';
  const bank='[data-go="bank"]', partner='[data-bank-partner="'+(useLumbre?'captive':'mist')+'"]';
  assert.equal(await p.locator('[data-bank-partner]').count(),rescued?2:0,'Only a rescued Lumbre can join the Ribera team.');
  const entry=rescued?partner:bank;
  if(rescued){
    assert.equal(await p.locator('[data-bank-partner="mist"]').evaluate(el=>el===document.activeElement),true);
    assert.match(await p.locator('.bank-party-note').textContent(),/¿Quién entra con Ascua\? El otro se queda con los rezagados/);
    for(const id of ['mist','captive']) await aboveFold(p,'[data-bank-partner="'+id+'"]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'bank-team-choice-320.png')});
  }
  await aboveFold(p,entry);
  const crossed=await p.locator('[data-lock-result]').getAttribute('data-lock-result');
  const preservedWater=await level.textContent();
  await touch(p,entry);
  assert.match(await p.locator('h1').textContent(),/Ribera/);
  assert.equal(await p.locator('[data-unit="captive"].near-right').count(),useLumbre?1:0);
  assert.equal(await p.locator('[data-unit="mist"].near-right').count(),useLumbre?0:1);
  const side=highEntry?1:0, guard=highEntry?'sonda':'cimbra', other=highEntry?'cimbra':'sonda';
  for(const id of [guard,other]) assert.ok(await p.locator('[data-unit="'+id+'"] img').evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  assert.match(await p.locator('[data-forecast="'+guard+'"]').textContent(),highEntry?/−6/:/−8/);
  if(!rescued)assert.equal(await p.locator('[data-go="bank-party"]').count(),0);
  if(process.env.QA_BANK_PREVIEW&&rescued){
    const back='[data-go="bank-party"]', alt='[data-bank-partner="'+(useLumbre?'mist':'captive')+'"]';
    await order(p,'cut',side);
    await touch(p,'[data-skill="'+(useLumbre?'charge':'anchor')+'"]');
    assert.equal(await p.locator('[data-target]').count(),2);
    assert.ok(await p.locator('[data-commit]').isDisabled());
    await aboveFold(p,back);
    if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'bank-before-reconsider.png')});
    await touch(p,back);
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),crossed);
    assert.equal(await level.textContent(),preservedWater);
    assert.equal(await p.locator('[data-lock-action]').count(),0);
    assert.equal(await p.locator('[data-bank-partner]').count(),2);
    assert.equal(await p.locator(alt).evaluate(el=>el===document.activeElement),true);
    for(const id of ['mist','captive'])await aboveFold(p,'[data-bank-partner="'+id+'"]');
    if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'bank-companion-return.png')});
    await touch(p,alt);
    useLumbre=!useLumbre;
    assert.equal(await p.locator('[data-actor="1"] b').textContent(),useLumbre?'Lumbre':'Bruma');
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
    assert.equal(await p.locator('[data-unit="'+(useLumbre?'captive':'mist')+'"] .meter').getAttribute('value'),useLumbre?'34':'44');
    assert.equal(await p.locator('[data-target]').count(),0);
    assert.equal(await p.locator('[data-turn-review]').count(),0);
    assert.ok(await p.locator('[data-commit]').isDisabled());
    assert.match(await p.locator('[data-forecast="'+guard+'"]').textContent(),highEntry?/−6/:/−8/);
    await order(p,'escort',side);
    const threat=await p.locator('[data-forecast="sonda"]').textContent();
    if(choice==='publish')assert.match(threat,/Busca a Iria.*Ascua/);
    else assert.doesNotMatch(threat,/Busca a Iria/);
    await touch(p,'[data-actor="0"]');
    console.log('PASS reconsider companion before T1, same crossing/signature and no draft',useLumbre?'Lumbre':'Bruma');
  }

  if(process.env.QA_BANK_DEFEAT){
    for(let i=0;i<12&&await p.locator('[data-go="bank-end"]').count()===0;i++){
      if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'guard');
      if(await p.locator('[data-actor="1"]').isEnabled()) await order(p,'escort',side);
      await commit(p);
    }
    await touch(p,'[data-go="bank-end"]');
    assert.match(await p.locator('h1').textContent(),/La retirada se corta/);
    const swap='[data-go="bank-party"]';
    if(process.env.QA_BANK_SWAP==='1'&&rescued){
      if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'bank-defeat-'+(useLumbre?'lumbre':'bruma')+'.png')});
      assert.equal(await p.locator(swap).count(),1,'A rescued companion must be available to swap after a genuine loss.');
      await aboveFold(p,bank); await aboveFold(p,swap); await aboveFold(p,'[data-go="restart"]');
      await touch(p,swap);
      assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),useFloat?'float':highEntry?'high':'low');
      assert.equal(await p.locator('[data-lock-action]').count(),0,'Changing partner never repeats the crossing.');
      useLumbre=!useLumbre;
      const replacement='[data-bank-partner="'+(useLumbre?'captive':'mist')+'"]';
      assert.equal(await p.locator(replacement).evaluate(el=>el===document.activeElement),true);
      await aboveFold(p,replacement);
      await touch(p,replacement);
      assert.equal(await p.locator('[data-unit="'+(useLumbre?'mist':'captive')+'"].near-right').count(),0);
      assert.ok(await p.locator('[data-commit]').isDisabled());
      if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'bank-swapped-'+(useLumbre?'lumbre':'bruma')+'.png')});
    }else{
      if(!rescued)assert.equal(await p.locator(swap).count(),0,'The loss never makes an unrescued Lumbre appear.');
      await touch(p,bank);
    }
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
    assert.equal(await p.locator('[data-unit="'+(useLumbre?'captive':'mist')+'"] .meter').getAttribute('value'),useLumbre?'34':'44');
    assert.match(await p.locator('[data-forecast="'+guard+'"]').textContent(),highEntry?/−6/:/−8/);
    if(process.env.QA_BANK_SWAP==='1'&&rescued){
      await order(p,'escort',side);
      const threat=await p.locator('[data-forecast="sonda"]').textContent();
      if(choice==='publish')assert.match(threat,/Busca a Iria.*Ascua/);
      else assert.doesNotMatch(threat,/Busca a Iria/);
      await touch(p,'[data-actor="0"]');
    }
  }
  if(process.env.QA_BANK_COVER)await bankCoveredApproach(p,process.env.QA_BANK_COVER==='miss');
  else if(useLumbre){
    await order(p,'storm');
    assert.equal(await p.locator('[data-skill="ward"],[data-skill="mend"]').count(),0);
    await order(p,'follow',side);
    assert.match(await p.locator('[data-forecast="'+guard+'"]').textContent(),/Ataque interrumpido/);
    await aboveFold(p,'[data-commit]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'bank-lumbre-follow-320.png')});
    await commit(p);
    assert.equal(await p.locator('[data-unit="'+guard+'"] .meter').getAttribute('value'),'0');
    assert.equal(await p.locator('[data-unit="'+other+'"] .meter').getAttribute('value'),'15');
    assert.equal(await p.locator('[data-go="bank-party"]').count(),0);

    await order(p,'escort',side);
    await order(p,'charge',1-side);
  }else{
    await order(p,'cut',side); await order(p,'ward'); await commit(p);
    assert.equal(await p.locator('[data-unit="'+guard+'"] .meter').getAttribute('value'),'11');
    assert.equal(await p.locator('[data-go="bank-party"]').count(),0);
    if(process.env.QA_ESTUARY_KEEP==='1'){
      await touch(p,'[data-skill="guard"]');
      assert.equal(await p.locator('[data-cover="dress"]').count(),1,'Skipping the bandage at the estuary keeps a dressing for Ascua.');
      await touch(p,'[data-cover="guard"]'); await touch(p,'[data-actor="0"]');
    }
    if(process.env.QA_ESTUARY_SPEND==='1'){
      await touch(p,'[data-skill="guard"]');
      assert.equal(await p.locator('[data-cover="dress"]').count(),0,'The first real launch trip permanently uses the kit.');
      await touch(p,'[data-actor="0"]');
    }
    if(process.env.QA_BANK_SWAP==='1'&&rescued){
      await touch(p,'[data-skill="guard"]');
      assert.equal(await p.locator('[data-cover="dress"]').count(),0,'Swapping cannot replenish a Canal kit already used on the boats.');
      await touch(p,'[data-actor="0"]');
    }
    await order(p,'escort',side);
    assert.equal(await p.locator('[data-escort-preview]').getAttribute('data-escort-preview'),'blocked');
    const threat=await p.locator('[data-forecast="sonda"]').textContent();
    if(choice==='publish')assert.match(threat,/Busca a Iria.*Ascua/);
    else assert.doesNotMatch(threat,/Busca a Iria/);
    await order(p,'anchor',side);
  }
  if(!process.env.QA_BANK_COVER){
  assert.equal(await p.locator('[data-escort-preview]').getAttribute('data-escort-preview'),'safe');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'bank-escort-'+side+(useLumbre?'-lumbre':'')+'.png')});
  await commit(p);
  assert.ok(Number(await p.locator('[data-unit="'+other+'"] .meter').getAttribute('value'))>0,'Retreat does not require the other guard to fall.');
  }
  await touch(p,'[data-go="bank-end"]');
  assert.equal(await p.locator('[data-go="bank-party"]').count(),0);
  assert.equal(await p.locator('[data-bank-escape]').getAttribute('data-bank-escape'),String(side));
  const ending=p.locator('[data-bank-escape]');
  const continueStory=p.locator('[data-go="crate"]');
  assert.equal(await ending.locator('h1').evaluate(el=>el===document.activeElement),true,'After a touch, focus begins with the reunion heading, not Reset.');
  await p.keyboard.press('Tab');
  assert.equal(await continueStory.evaluate(el=>el===document.activeElement),true,'The first Tab offers the optional next chapter.');
  await p.keyboard.press('Tab');
  assert.equal(await p.locator('[data-go="restart"]').evaluate(el=>el===document.activeElement),true);
  assert.match(await ending.textContent(),/Iria.*dos golpes.*Lumbre.*caja/s);
  const scene=p.locator('[data-final-reunion]');
  assert.equal(await scene.getAttribute('data-final-reunion'),rescued?'rescued':'empty');
  assert.match(await scene.getAttribute('aria-label'),side===0?/Embarcadero/:/Escalera/);
  assert.match(await scene.getAttribute('aria-label'),rescued?/Lumbre descansa/:/queda vacío/);
  const lumbre=scene.locator('.bench-lumbre');
  assert.equal(await lumbre.count(),rescued?1:0,'The bench can never gain a Lumbre left at the station.');
  if(rescued) assert.ok(await lumbre.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  assert.match(await ending.locator('blockquote').textContent(),rescued?/ya no tiene que avisar/:/le dejo sitio/);
  const custody=unlock==='brace'?'wedged':choice==='publish'?'sent':'held';
  const reaction=ending.locator('[data-final-testimony]');
  assert.equal(await reaction.getAttribute('data-final-testimony'),custody);
  assert.match(await reaction.textContent(),{sent:/mañana.*abrí la reja/i,held:/pregúntame a mí/,wedged:/dónde quedó la cinta/}[custody]);
  assert.equal(await scene.locator('.bench-reel').count(),custody==='held'?1:0,'Do not resurrect a reel the player gave up.');
  await aboveFold(p,'[data-go="restart"]');
  assert.equal(await p.locator('.bank-end button').count(),2,'Cap.2 can end here; continuing is an explicit choice.');
  await aboveFold(p,'[data-go="crate"]');
  if(process.env.QA_BOX)await chapter3(p,rescued,process.env.QA_BOX,side);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'reunion-'+(rescued?'rescued':'empty')+'-'+custody+'.png')});

}
async function bankCoveredApproach(p,miss){
 const window='[data-bank-cover-window]', ward='[data-skill="ward"]', status=p.locator('[data-escort-preview]');
 const hp=async id=>Number(await p.locator('[data-unit="'+id+'"] .meter').getAttribute('value'));
 assert.equal(await p.locator(window).count(),0);
 await order(p,'guard');await order(p,'ward');await commit(p);
 assert.equal(await p.locator(window).count(),0);
 await order(p,'guard');await order(p,'anchor',1);await commit(p);
 assert.match(await p.locator('[data-forecast="cimbra"]').textContent(),/Remolino/);
 assert.match(await p.locator(window).textContent(),/Remolino.*Bruma.*Embarcadero/i);
 await aboveFold(p,window);await aboveFold(p,'[data-commit]');
 assert.ok(await p.locator('.battle-message').evaluate(e=>e.scrollWidth<=e.clientWidth),'The Remolino window is not clipped at 320px.');

 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'ribera-remolino-window.png')});
 await order(p,'escort',0);
 assert.equal(await status.getAttribute('data-escort-preview'),'blocked');
 assert.match(await status.textContent(),/falta cobertura/i);
 assert.ok(await p.locator(ward).isEnabled());
 assert.match(await p.locator(ward).textContent(),/2◇/);
 if(miss){
  await order(p,'anchor',1);
  assert.equal(await status.getAttribute('data-escort-preview'),'blocked');
  await commit(p);
  assert.equal(await p.locator('[data-go="bank-end"]').count(),0);
  assert.equal(await p.locator(window).count(),0);
  // Finish using the normal plan from this branch, without silently starting over.
  await order(p,'cut',1);await order(p,'mend',0);await commit(p);
  await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
  await order(p,'escort',0);await order(p,'ward');
  assert.equal(await status.getAttribute('data-escort-preview'),'safe');
  await commit(p);
 }else{
  await order(p,'ward');
  assert.equal(await status.getAttribute('data-escort-preview'),'safe');
  assert.match(await status.textContent(),/bajo cobertura/i);
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'ribera-remolino-plan.png')});
  await commit(p);
  assert.deepEqual([await hp('coal'),await hp('mist'),await hp('cimbra'),await hp('sonda')],[13,14,26,15]);
 }
 console.log('PASS actual Remolino turn',miss?'without cover fails, then regular exit':'both guardias live under cover');
}
async function chapter3(p,rescued,choice,side){
 const go='[data-go="crate"]', act=k=>'[data-crate-action="'+k+'"]';
 assert.equal(await p.locator(go).count(),1,'Cap.2 can end here or open the second crate scene.');
 await aboveFold(p,go);
 if(process.env.QA_REUNION_ENTER){
   await p.keyboard.press('Shift+Tab');
   assert.equal(await p.locator(go).evaluate(el=>el===document.activeElement),true);
   await p.keyboard.press('Enter');
   assert.equal(await p.locator('dialog[open]').count(),0);
   console.log('PASS touch into reunion, then Tab/Enter into the optional chapter rather than restarting.');
 }else await touch(p,go);
 assert.match(await p.locator('h1').textContent(),/La segunda caja/);
 const space=p.locator('[data-crate-stage]'), stage=()=>space.getAttribute('data-crate-stage');
 assert.equal(await stage(),'current');
 assert.equal(await space.getAttribute('data-crate-lane'),String(side));
 const river=p.locator('.crate-shore');
 assert.ok(await river.evaluate(async img=>{await img.decode();return img.naturalWidth>0&&Math.abs(img.naturalWidth/img.naturalHeight-2.25)<.02;}));
 assert.equal(await p.locator('.crate-lumbre').count(),rescued?1:0);
 assert.match(await p.locator('[data-crate-status]').textContent(),/garra.*anilla/s);
 assert.equal(await p.locator('[data-crate-companion]').getAttribute('data-crate-companion'),rescued?'lumbre':'iria');
 assert.equal(await p.locator('[data-crate-mimbre]').count(),0);
 assert.equal(await p.locator(act('keep')+','+act('release')).count(),0);
 await aboveFold(p,act('hook')); await touch(p,act('hook'));
 assert.equal(await stage(),'tied');
 await aboveFold(p,act('open')); await touch(p,act('open'));
 assert.equal(await stage(),'empty');
 assert.equal(await p.locator('[data-crate-mimbre]').count(),1);
 assert.match(await p.locator('[data-crate-status]').textContent(),/Mimbre.*fuera/);
 for(const id of ['keep','release'])await aboveFold(p,act(id));
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'crate-choice-'+(rescued?'rescued':'empty')+'.png')});
 await touch(p,act(choice));
 assert.equal(await stage(),choice==='keep'?'kept':'released');
 assert.equal(await p.locator('[data-crate-mimbre]').count(),1);
 assert.match(await p.locator('[data-crate-clue]').textContent(),choice==='keep'?/Dique 09/:/Canal 02/);
 assert.equal(await p.locator('[data-crate-plate]').count(),choice==='keep'?1:0);
 assert.equal(await p.locator('[data-crate-mark]').count(),choice==='release'?1:0);
 assert.equal(await p.locator('[data-crate-action]').count(),0);
 await aboveFold(p,'[data-go="restart"]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'crate-'+choice+'.png')});
 await exploreHarbor(p,choice,choice==='release'&&process.env.QA_SORT_APPROACH==='bajo');
}
async function exploreHarbor(p,choice,ropeSelected){
 const go='[data-go="harbor"]', select=id=>'[data-harbor-cell="'+id+'"]';
 assert.equal(await p.locator(go).count(),1,'The clue opens a spatial, playable dock, not a dead end.');
 await aboveFold(p,go);await touch(p,go);
 assert.match(await p.locator('h1').textContent(),/Dársena/);
 const field=p.locator('[data-harbor-at]'), at=()=>field.getAttribute('data-harbor-at');
 const line=()=>field.getAttribute('data-harbor-rope');
 await aboveFold(p,select('gancho'));
 const art=p.locator('.harbor-map img');
 assert.ok(await art.evaluate(async img=>{await img.decode();return img.naturalWidth>0}));
 if(p.url().startsWith('file:'))assert.match(await art.getAttribute('src'),/^data:image\/svg\+xml;base64,/);
 if(choice==='keep'){
  assert.equal(await at(),'dique');assert.equal(await line(),'none');
  assert.ok(await p.locator(select('taller')).isDisabled());
  await touch(p,select('pasarela'));assert.equal(await at(),'pasarela');
  assert.match(await p.locator('[data-harbor-status]').textContent(),/placa.*torno|torno.*placa/i);
  await touch(p,select('taller'));assert.equal(await at(),'taller');
 }else{
  assert.equal(await at(),'canal');assert.equal(await line(),'ready');
  assert.ok(await p.locator(select('pasarela')).isDisabled());
  assert.match(await p.locator(select('bajo')).getAttribute('aria-label'),/Escollera/i);
  assert.match(await p.locator('[data-harbor-status]').innerText(),/Bajo.*corriente.*Escollera/i);
  if(process.env.QA_SORT_APPROACH){
   const advice=p.locator('[data-harbor-approaches]');
   await aboveFold(p,'[data-harbor-approaches]');
   assert.match(await advice.textContent(),/Bajo con cabo.*Ascua.*Grúa.*Bruma/s);
   await aboveFold(p,select('bajo')); await aboveFold(p,select('escollera')); await aboveFold(p,'[data-harbor-line]');
   if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'harbor-approaches.png')});
  }
  if(ropeSelected){
   await aboveFold(p,'[data-harbor-line]');await touch(p,'[data-harbor-line]');assert.equal(await line(),'armed');
   assert.match(await p.locator('[data-harbor-status]').innerText(),/Bajo.*gastas el cabo/i);
  }
  await touch(p,select(process.env.QA_SORT_APPROACH==='grua'?'escollera':'bajo'));
  assert.equal(await at(),ropeSelected?'bajo':'escollera');
  assert.equal(await line(),ropeSelected?'spent':'ready');
  if(!ropeSelected){await touch(p,select('grua'));assert.equal(await at(),'grua');}
  await touch(p,select('gancho'));assert.equal(await at(),'gancho');
 }
 assert.equal(await p.locator('[data-harbor-found]').getAttribute('data-harbor-found'),choice==='keep'?'order':'hook');
 assert.equal(await p.locator('[data-harbor-cache]').count(),0);
 assert.equal(await p.locator('[data-harbor-inventory]').count(),1);
 await aboveFold(p,'[data-go="restart"]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'harbor-'+choice+(ropeSelected?'-line':'')+'.png')});
 console.log('PASS spatial route',choice,ropeSelected?'line spent':'no line spent');
 await sorting(p,choice);
}
async function sorting(p,choice){
 const go='[data-go="sorting"]';
 assert.equal(await p.locator(go).count(),1,'The recovered evidence leads to a playable double encounter.');
 await aboveFold(p,go);await touch(p,go);
 assert.match(await p.locator('h1').textContent(),/Apartadero 06/);
 const aim=p.locator('[data-sorting-step]'), step=()=>aim.getAttribute('data-sorting-step');
 for(const id of ['buril','roldana'])assert.ok(await p.locator('[data-unit="'+id+'"] img').evaluate(async img=>{await img.decode();return img.naturalWidth>0}));
 assert.equal(await step(),'1');
 const skill=choice==='keep'?'audit':'catch-cart', key=p.locator('[data-skill="'+skill+'"]');
 assert.ok(await key.isDisabled());
 assert.match(await p.locator('[data-sorting-deadline]').textContent(),choice==='keep'?/Sello/:/Bifurcación/);
 if(choice==='release'&&process.env.QA_PARAPET){
  const bajo=process.env.QA_SORT_APPROACH==='bajo';
  const hp=()=>Promise.all(['coal','mist'].map(id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value')));
  for(const later of [false,true]){
   await order(p,'cut',bajo?1:0);await order(p,'anchor',0);await commit(p);
   await order(p,bajo?'cut':'guard',bajo?1:undefined);
   await action(p,'ward');
   for(const selector of ['[data-cover="ward"]','[data-parapet="0"]','[data-parapet="1"]'])await aboveFold(p,selector);
   for(const hint of await p.locator('[data-parapet] small').allInnerTexts())assert.match(hint,/si Buril le ataca/i);
   await p.keyboard.press('Escape');
   assert.ok(await p.locator('[data-skill="ward"]').evaluate(el=>el===document.activeElement));
   assert.ok(await p.locator('[data-commit]').isDisabled());
   await action(p,'ward');
   await touch(p,later?'[data-parapet="'+(bajo?0:1)+'"]':'[data-cover="ward"]');
   assert.equal(await p.locator('[data-parapet-plan]').count(),later?1:0);
   await aboveFold(p,'[data-commit]');await commit(p);
   assert.deepEqual(await hp(),bajo?(later?['20','11']:['20','20']):(later?['6','16']:['6','22']));
   await order(p,bajo?'catch-cart':'guard');await order(p,bajo?'anchor':'catch-cart',bajo?0:undefined);
   assert.equal(await p.locator('[data-parapet-block]').count(),later?1:0);
   assert.equal(await p.locator('[data-sorting-claim]').getAttribute('data-sorting-claim'),later?'safe':'down');
   await aboveFold(p,'[data-commit]');await commit(p);
   if(later)assert.deepEqual(await hp(),bajo?['20','11']:['1','6']);
   else{
    await touch(p,'[data-go="sorting-end"]');
    assert.match(await p.locator('h1').textContent(),/La carga se va/);
    await touch(p,'[data-go="sorting-retry"]');assert.equal(await step(),'1');
   }
  }
  console.log('PASS single-target parapet changes real ' +(bajo?'Bajo':'Grúa')+' claim, same orders and retry');
 }else if(choice==='release'&&process.env.QA_SORT_APPROACH){
  await sortingApproach(p,process.env.QA_SORT_APPROACH,key,step);
 }else{
 if(choice==='keep'){
  await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
  assert.equal(await step(),'2'); assert.ok(await key.isEnabled());
  await order(p,'audit'); await order(p,'anchor',0);
  assert.equal(await p.locator('[data-sorting-claim]').getAttribute('data-sorting-claim'),'no-witness');
  await aboveFold(p,'[data-commit]');await commit(p);
  await touch(p,'[data-go="sorting-end"]');
  assert.match(await p.locator('h1').textContent(),/La carga se va/);
  await touch(p,'[data-go="sorting-retry"]');assert.equal(await step(),'1');
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
 }
 await order(p,'cut',1);await order(p,'anchor',1);await commit(p);
 await inspectTurn(p,'sorting');
 assert.equal(await step(),'2');
 if(choice!=='keep'){
  assert.ok(await key.isDisabled());
  await order(p,'guard');await order(p,'anchor',1);await commit(p);
  assert.equal(await step(),'3');
 }
 assert.ok(await key.isEnabled());
 if(process.env.QA_SORT_WINDOW==='1'){
  const warning=p.locator('[data-sorting-claim="missed"]');
  await order(p,'guard');
  assert.equal(await warning.count(),0,'One incomplete order cannot miss the window yet.');
  await order(p,'ward');
  assert.ok(await p.locator('[data-commit]').isEnabled());
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'sorting-omitted-'+choice+'.png')});
  assert.equal(await warning.count(),1,'The complete plan predicts that the cart will pass unstopped.');
  assert.match(await warning.textContent(),choice==='keep'?/Sin cotejar.*se iría el vagón/i:/Sin trabar.*se iría el vagón/i);
  await aboveFold(p,'[data-commit]');
  await touch(p,'[data-actor="0"]'); await action(p,'cut');
  assert.ok(await p.locator('[data-commit]').isDisabled());
  assert.equal(await warning.count(),0,'Choosing a replacement target invalidates the old forecast.');
  await touch(p,'[data-back]');
  assert.equal(await warning.count(),1);
  if(choice==='keep'){
   await touch(p,'[data-actor="0"]'); await order(p,skill);
   assert.equal(await warning.count(),0);
  }else{
   await commit(p);
   await touch(p,'[data-review-turn]');
   assert.match(await p.locator('[data-review-events] li').first().textContent(),/vagón pasó sin trabar/i);
   await touch(p,'[data-go="sorting-end"]');
   assert.match(await p.locator('h1').textContent(),/La carga se va/);
   await touch(p,'[data-go="sorting-retry"]'); assert.equal(await step(),'1');
   await order(p,'cut',1);await order(p,'anchor',1);await commit(p);
   await order(p,'guard');await order(p,'anchor',1);await commit(p);
   assert.equal(await step(),'3');
   await order(p,skill); await order(p,'ward');
  }
 }else{
  await order(p,skill);
  if(choice==='keep'){
   await order(p,'anchor',0);
   assert.equal(await p.locator('[data-sorting-claim]').getAttribute('data-sorting-claim'),'down');
   await touch(p,'[data-actor="1"]');
  }
  await order(p,'ward');
 }
 assert.equal(await p.locator('[data-sorting-claim]').getAttribute('data-sorting-claim'),'safe');
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'sorting-plan-'+choice+'.png')});
 await commit(p);
 }
 assert.equal(await step(),choice==='keep'?'2':'3','The stopped wagon must remain at the captured position.');
 assert.ok(await p.locator('[data-unit="buril"].up,[data-unit="roldana"].up').count()>0,'Interception is not a wipe objective.');
 await touch(p,'[data-go="sorting-end"]');
 assert.equal(await p.locator('[data-sorting-proof]').getAttribute('data-sorting-proof'),choice==='keep'?'order':'hook');
 assert.match(await p.locator('[data-sorting-proof]').textContent(),choice==='keep'?/Tren.*Farero/:/caja.*Farero/is);
 await aboveFold(p,'[data-go="restart"]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'sorting-win-'+choice+'.png')});
 await lastLoad(p,choice,process.env.QA_LAST_LET_GO==='1');
}
async function sortingApproach(p,side,key,step){
 const below=side==='bajo', hp=async id=>Number(await p.locator('[data-unit="'+id+'"] .meter').getAttribute('value'));
 const target=()=>p.locator('[data-forecast="buril"]').textContent();
 const claim=p.locator('[data-sorting-claim]');
 assert.match(await target(),below?/Bruma.*16/:/Ascua.*16/);
 assert.equal(await p.locator('[data-unit="coal"].'+(below?'near-right':'near-left')).count(),1);
 assert.equal(await hp('coal'),36);assert.equal(await hp('mist'),44);
 await order(p,'cut',1);await order(p,'anchor',1);await commit(p);
 await order(p,'cut',1);await order(p,'ward');await commit(p);
 assert.equal(await step(),'3');assert.ok(await key.isEnabled());
 await order(p,'catch-cart');await order(p,'mend',1);
 assert.equal(await claim.getAttribute('data-sorting-claim'),below?'down':'safe');
 assert.match(await target(),below?/Ascua cae.*20/:/Bruma.*22/);
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'sorting-cross-risk-'+side+'.png')});
 await commit(p);
 if(below){
  await touch(p,'[data-go="sorting-end"]');
  assert.match(await p.locator('h1').textContent(),/La carga se va/);
  await touch(p,'[data-go="sorting-retry"]');
  assert.equal(await step(),'1');assert.equal(await hp('coal'),36);assert.equal(await hp('mist'),44);
  assert.match(await target(),/Bruma.*16/);
  await order(p,'cut',1);await order(p,'ward');await commit(p);
  await order(p,'cut',1);await order(p,'anchor',0);await commit(p);
  await order(p,'guard');await order(p,'catch-cart');
  assert.equal(await claim.getAttribute('data-sorting-claim'),'safe');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'sorting-bajo-bruma.png')});
  await commit(p);
 }
 assert.deepEqual([await hp('coal'),await hp('mist')],below?[19,20]:[12,20]);
 console.log('PASS Sorting approach cross-plan',side);
}
async function lastLoad(p,choice,letGo){
 const start='[data-go="last-load"]', action=id=>'[data-load-action="'+id+'"]';
 assert.equal(await p.locator(start).count(),1,'The Farero proof now has a playable resolution.');
 await aboveFold(p,start);await touch(p,start);
 assert.match(await p.locator('h1').textContent(),/La última carga/);
 const board=p.locator('[data-last-load]');
 const cargo=()=>board.getAttribute('data-load-position'),farero=()=>board.getAttribute('data-farero');
 const art=p.locator('.last-load-art');
 assert.ok(await art.evaluate(async img=>{await img.decode();return img.naturalWidth>0}));
 if(p.url().startsWith('file:'))assert.match(await art.getAttribute('src'),/^data:image\/svg\+xml;base64,/);
 assert.equal(await cargo(),'up'); assert.equal(await farero(),'leaving');
 for(const id of ['prepare','lower','gate'])await aboveFold(p,action(id));
 assert.match(await p.locator(action('gate')).textContent(),/cae|caen/i);
 assert.match(await p.locator(action('lower')).textContent(),/El Farero se va\./,
   'Before touching the controls, the rescue-only consequence must be certain, not a chance.');
 assert.match(await p.locator('.last-load-status').textContent(),choice==='keep'?/retienen.*baja.*antes de cerrar/i:/sujeta.*cierra.*luego baja/i);

 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'last-load-start-'+choice+'.png')});
 if(process.env.QA_HANGAR_ROTATE==='1') return lastLoadLandscape(p,choice,action,board);

 if(choice==='keep'&&!letGo){
   await touch(p,action('gate'));
   assert.equal(await cargo(),'fallen'); assert.equal(await board.getAttribute('data-last-result'),'failed');
   assert.match(await p.locator('h1').textContent(),/Cede el bastidor/);
   await touch(p,'[data-go="last-retry"]');
   assert.equal(await cargo(),'up'); assert.equal(await farero(),'leaving');
 }
 await touch(p,action('prepare'));
 if(choice==='keep'){
   assert.equal(await farero(),'held');
   assert.match(await p.locator(action('lower')).textContent(),/La cuadrilla lo retiene/);
   await touch(p,action('lower'));
   assert.equal(await cargo(),'ground');
   assert.equal(await p.locator('[data-go="last-retry"]').count(),0);
   await touch(p,action(letGo?'release':'gate'));
 }else{
   assert.equal(await p.locator('[data-load-supported]').count(),1);
   assert.match(await p.locator(action('lower')).textContent(),/El Farero se va\./,'Support alone does not block the exit.');
   assert.match(await p.locator(action('gate')).textContent(),/queda dentro/);
   if(!letGo){
     await touch(p,action('gate')); assert.equal(await farero(),'caught'); assert.equal(await cargo(),'up');
     assert.match(await p.locator(action('lower')).textContent(),/La verja ya está cerrada/);
   }
   await touch(p,action('lower'));
 }
 assert.equal(await cargo(),'ground');
 assert.equal(await farero(),letGo?'gone':'caught');
 assert.equal(await board.getAttribute('data-last-result'),letGo?'rescued':'caught');
 assert.match(await p.locator('[data-chapter-03]').textContent(),/Fin.*capítulo 03/i);
 assert.equal(await p.locator('[data-load-action],[data-go="last-retry"]').count(),0);
 await aboveFold(p,'[data-go="restart"]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'last-load-end-'+choice+(letGo?'-let-go':'')+'.png')});
 console.log('PASS actual final',choice,letGo?'cages safe, Farero released':'cages safe, Farero stopped');
}
async function lastLoadLandscape(p,choice,action,board){
 const landscape={width:568,height:320},portrait={width:320,height:568};
 const reachable=async id=>p.locator(action(id)).evaluate(el=>{
   const r=el.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
   return y>=0&&y<innerHeight&&x>=0&&x<innerWidth&&el.contains(document.elementFromPoint(x,y));
 });
 const tapAt=async id=>{
   const r=await p.locator(action(id)).boundingBox();
   await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
 };
 await p.setViewportSize(landscape);
 await touch(p,action('prepare'));
 const next=choice==='keep'?'lower':'gate';
 if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'hangar-rotated-'+choice+'.png')});
 assert.equal(await reachable(next),true,'After the real preparation tap in landscape, the next control is still under a finger without rescrolling.');
 assert.equal(await reachable(choice==='keep'?'gate':'lower'),true,'The other action remains visible; focus does not force the suggested plan.');
 assert.equal(await p.locator(action(next)).evaluate(el=>el===document.activeElement),true);
 await tapAt(next);
 if(choice==='keep'){
   await p.setViewportSize(portrait);
   assert.equal(await reachable('gate'),true);
   await tapAt('gate');
 }else{
   await p.setViewportSize(portrait);
   assert.equal(await reachable('lower'),true);
   await tapAt('lower');
 }
 assert.equal(await board.getAttribute('data-last-result'),'caught');
 assert.equal(await board.getAttribute('data-load-position'),'ground');
 console.log('PASS rotated Hangar, no extra swipe after preparation',choice);
}
async function inspectTurn(p,scene){
 const row=p.locator('.battle-message'), button=p.locator('summary[data-review-turn]'), details=p.locator('[data-turn-review]');
 assert.equal(await button.count(),1);
 await aboveFold(p,'summary[data-review-turn]');
 const bounds=await button.boundingBox();
 assert.ok(bounds.width>=44&&bounds.height>=44);
 const actor=p.locator('[data-actor="0"] small');
 await order(p,'cut',scene==='station'?0:1);
 assert.match(await actor.textContent(),/Tajo/);
 const readyButton=p.locator('[data-commit]');
 assert.ok(await readyButton.isDisabled());
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'turn-compact-'+scene+'.png')});
 await button.tap();
 assert.equal(await details.getAttribute('open'),'');
 const lines=await p.locator('[data-review-events] li').allTextContents();
 assert.ok(lines.length>=4);
 assert.ok(lines.some(x=>x.startsWith((scene==='station'?'Lumbre':'Roldana')+' →')&&/−/.test(x)));
 assert.ok(lines.some(x=>x.startsWith('Ascua →')&&/−15/.test(x)));
 assert.match(await actor.textContent(),/Tajo/);
 const list=await p.locator('[data-review-events]').boundingBox();
 assert.ok(list.y>=0&&list.y+list.height<(await readyButton.boundingBox()).y);
 assert.ok(await readyButton.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'turn-review-'+scene+'.png')});
 await p.keyboard.press('Enter');
 assert.equal(await details.getAttribute('open'),null,'Native summary is keyboard operable.');
 assert.match(await actor.textContent(),/Tajo/);
 await button.tap();
 await touch(p,'[data-actor="1"]');
 await action(p,'anchor');
 assert.equal(await details.getAttribute('open'),null,'Existing combat controls remain active while the overlay is open.');
 await touch(p,'[data-back]'); await touch(p,'[data-actor="0"]');
 if(scene==='station'){
   const ally='[data-actor="1"]', skill='[data-skill="anchor"]', back='[data-back]';
   await touch(p,ally);await order(p,'anchor',1);await touch(p,ally);
   const allyOrder=await p.locator(ally+' small').textContent();
   const coalOrder=await actor.textContent();
   await action(p,'anchor');await button.tap();
   assert.equal(await details.getAttribute('open'),'');
   assert.ok(await readyButton.isDisabled());
   await p.keyboard.down('Escape');
   await p.keyboard.down('Escape');
   await p.keyboard.up('Escape');
   assert.equal(await details.getAttribute('open'),null,'Escape closes only the open review first.');
   assert.equal(await p.locator(back).evaluate(el=>el===document.activeElement),true);
   assert.equal(await p.locator('[data-target]').count(),2);
   assert.equal(await p.locator(ally+' small').textContent(),'Eligiendo…');
   assert.equal(await actor.textContent(),coalOrder);
   assert.ok(await readyButton.isDisabled());
   await p.keyboard.press('Escape');
   assert.equal(await p.locator(skill).evaluate(el=>el===document.activeElement),true);
   assert.equal(await p.locator('[data-target]').count(),0);
   assert.equal(await p.locator(ally+' small').textContent(),allyOrder);
   assert.equal(await actor.textContent(),coalOrder);
   assert.ok(await readyButton.isEnabled());
   assert.equal(await button.getAttribute('aria-label'),'Ver resultado del turno 1');
   await commit(p);
   await aboveFold(p,'summary[data-review-turn]');await button.tap();
   assert.match(await p.locator('[data-review-events]').textContent(),/Ascua → Vigía −15/);
   assert.match(await p.locator('[data-review-events]').textContent(),/Bruma → Lumbre −11/);
   console.log('PASS stacked Escape cancels the tentative selector; both restored orders execute');
 }
}
async function moorChoices(p,mode){
 const pick=i=>p.locator('[data-target="'+i+'"]');
 const trawl=p.locator('[data-forecast=trawl]');
 const hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
 await order(p,'cut',1);await order(p,'anchor',1);await commit(p);
 assert.deepEqual([await hp('coal'),await hp('mist'),await hp('trawl')],['20','32','2']);
 assert.match(await trawl.textContent(),/Arrastre.*Ascua/s);
 await p.locator('[data-skill=moor]').focus();await p.keyboard.press('Enter');
 assert.equal(await pick(0).evaluate(el=>el===document.activeElement),true);
 assert.match(await pick(0).textContent(),/Resguarda y ata a Rastra/);
 assert.match(await pick(1).textContent(),/Solo resguarda/);
 assert.match(await pick(0).getAttribute('aria-label'),/Ascua.*20.*36/);
 assert.match(await pick(1).getAttribute('aria-label'),/Bruma.*32.*44/);
 for(const i of [0,1]){
  await aboveFold(p,'[data-target="'+i+'"]');
  assert.ok(await pick(i).evaluate(e=>e.scrollHeight<=e.clientHeight),'Mooring details fit the target');
 }
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'moor-choice-live.png')});
 if(mode==='cover'){
  await touch(p,'[data-back]');
  await touch(p,'[data-actor="1"]');await order(p,'anchor',1);
  await action(p,'moor');
  assert.match(await trawl.textContent(),/Ataque interrumpido/);
  assert.match(await pick(0).textContent(),/Solo resguarda/);
  assert.match(await pick(1).textContent(),/Solo resguarda/);
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'moor-choice-cancelled.png')});
  await target(p,1);
 }else{
  await target(p,0);await order(p,'anchor',0);
  assert.match(await trawl.textContent(),/Rastra queda amarrada/);
 }
 await aboveFold(p,'[data-commit]');await commit(p);
 assert.deepEqual([await hp('coal'),await hp('mist'),await hp('trawl')],mode==='cover'?['10','32','0']:['20','22','2']);
 if(mode==='cover')assert.equal(await trawl.count(),0);
 else assert.match(await trawl.textContent(),/Suelta el cabo/);
 await order(p,'cut',mode==='cover'?0:1);await order(p,'anchor',0);await commit(p);
 await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
 assert.equal(await p.locator('[data-go=shore-end]').count(),1);
 console.log('PASS actual mooring turn:',mode,'different target and outcome');
}
async function breakwater(p,reply,rescued){
  const next=p.locator('[data-go="shore"]');
  assert.equal(await next.count(),1,'The relay unlocks an actual coastal tactical encounter.');
  assert.equal(await next.evaluate(el=>el===document.activeElement),true);
  await aboveFold(p,'[data-go="shore"]');
  await touch(p,'[data-go="shore"]');
  assert.equal(await p.locator('[data-shore="east"]').count(),reply?1:0);
  assert.equal(await p.locator('[data-shore="boat"]').count(),1);
  const mode=process.env.QA_COAST_TARP, saved=['canvas','canvas-rastra','rope','east'].includes(mode);
  const canvas='[data-shore="boat-tarp"]';
  if(mode){
    if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'shore-tarp-choice-'+mode+'.png')});
    assert.equal(await p.locator(canvas).count(),saved?1:0,'Only a retained tarp provides the second boat setup.');
  }
  if(saved){
    await aboveFold(p,canvas); await aboveFold(p,'[data-shore="boat"]');
    if(reply)await aboveFold(p,'[data-shore="east"]');
  }
  await touch(p,mode?.startsWith('canvas')?canvas:'[data-shore="'+(reply?'east':'boat')+'"]');
  assert.match(await p.locator('.encounter h1').textContent(),reply?/Rompiente Este/:/Costa baja/);
  for(const id of ['crusher','trawl']) assert.ok(await p.locator('[data-unit="'+id+'"] img').evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
  await aboveFold(p,'[data-commit]');
  if(!reply&&process.env.QA_MOOR_CHOICES)await moorChoices(p,process.env.QA_MOOR_CHOICES);
  else if(!reply&&['canvas','canvas-rastra','rope'].includes(mode)){
    const tarp=mode.startsWith('canvas'), rastraFirst=mode==='canvas-rastra', tactic=tarp?'tarp-boat':'moor';
    await order(p,'cut',0); await order(p,'anchor',1); await commit(p);
    assert.equal(await p.locator('[data-skill="'+tactic+'"]').count(),1);
    assert.equal(await p.locator('[data-skill="'+(tarp?'moor':'tarp-boat')+'"]').count(),0);
    await order(p,tactic,tarp?undefined:0); await order(p,'anchor',rastraFirst?1:0);
    const trawl=p.locator('[data-forecast="trawl"]');
    assert.match(await trawl.textContent(),tarp?/Ambos bajo la lona/:/Rastra queda amarrada/);
    await aboveFold(p,'[data-commit]');
    if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'shore-tarp-plan-'+mode+'.png')});
    if(tarp&&await p.evaluate(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)){
      await touch(p,'[data-commit]');
      assert.deepEqual(await p.locator('.figurine.effect.guard .impact').allTextContents(),['A CUBIERTO','A CUBIERTO']);
      if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'shore-tarp-live-'+mode+'.png')});
      await p.waitForFunction(()=>!!document.querySelector('[data-actor]:not([disabled])'),{},{timeout:2000});
    }else await commit(p);
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'20');
    assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),tarp?'32':'22');
    assert.equal(await p.locator('[data-skill="'+tactic+'"]').isDisabled(),true);
    if(tarp)assert.doesNotMatch(await trawl.textContent(),/Suelta el cabo/);
    else assert.match(await trawl.textContent(),/Suelta el cabo/);
    await order(p,'cut',0); await order(p,'anchor',1); await commit(p);
    const hp=rastraFirst?['20','14']:tarp?['12','24']:['20','22'];
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),hp[0]);
    assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),hp[1]);
    await order(p,'cut',rastraFirst?0:1); await order(p,'ward'); await commit(p);
    console.log('PASS coast charter exchange',mode,'Ascua '+hp[0]+' / Bruma '+hp[1]);
  }else if(reply&&process.env.QA_ECHO_ROCK){
    const pv=async()=>Promise.all(['coal','mist'].map(id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value')));
    await order(p,'guard');await order(p,'anchor',1);await commit(p);
    for(let i=0;i<2;i++){await order(p,'cut',1);await order(p,'mend',1);await commit(p);}
    assert.deepEqual(await pv(),['4','26']);
    assert.equal(await p.locator('[data-rock-cue]').count(),1);
    await order(p,'guard');await order(p,'anchor',0);
    assert.equal(await p.locator('[data-forecast-fall="coal"]').count(),1);
    await touch(p,'[data-actor="0"]');await action(p,'echo');
    assert.match(await p.locator('[data-target="0"]').textContent(),/roca · sin daño/);
    assert.ok(await p.locator('[data-target="1"]').isDisabled());
    await aboveFold(p,'[data-target="0"]');await target(p,0);
    assert.equal(await p.locator('[data-rock-block]').count(),1);
    assert.equal(await p.locator('[data-forecast-fall="coal"]').count(),0);
    assert.match(await p.locator('[data-actor="1"] small').textContent(),/Golpe de marea/);
    await aboveFold(p,'[data-commit]');await commit(p);
    assert.deepEqual(await pv(),['4','26']);
    assert.equal(await p.locator('[data-unit="crusher"] .meter').getAttribute('value'),'23');
    assert.ok(await p.locator('[data-skill="echo"]').isDisabled());
    await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
    assert.deepEqual(await pv(),['4','26']);
    console.log('PASS saved Eco at Costado keeps Ascua alive; actual victory at T5.');
  }else if(reply&&process.env.QA_ECHO_LOSS){
    await order(p,'cut',1); await order(p,'anchor',1); await commit(p);
    assert.equal(await p.locator('[data-unit="trawl"] .meter').getAttribute('value'),'2');
    await order(p,'echo',0);
    assert.match(await p.locator('[data-forecast="crusher"]').textContent(),/Rebota.*Rastra/);
    await order(p,'anchor',1);
    const warning=p.locator('[data-echo-lost]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'east-echo-plan-'+process.env.QA_ECHO_LOSS+'.png')});
    assert.equal(await warning.count(),1,'A live forecast warns when the paired blow prevents the one-shot echo.');
    assert.match(await warning.textContent(),/Eco perdido.*Rastra/);
    assert.match(await p.locator('[data-forecast="crusher"]').textContent(),/Ascua.*Bruma.*10/);
    assert.ok(await warning.evaluate(el=>{const r=el.getBoundingClientRect();return r.right<=el.parentElement.getBoundingClientRect().right;}));
    await aboveFold(p,'[data-commit]');
    if(process.env.QA_ECHO_LOSS==='spend'){
      await commit(p);
      assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'10');
      await touch(p,'[data-review-turn]');
      assert.match(await p.locator('[data-review-events] li').first().textContent(),/Eco gastado.*Rastra/);
      await touch(p,'[data-review-turn]');
      await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
    }else{
      await order(p,'anchor',0);
      assert.equal(await warning.count(),0);
      assert.match(await p.locator('[data-forecast="crusher"]').textContent(),/Rebota.*Rastra/);
      await commit(p);
      assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'20');
      assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'32');
    }
    assert.ok(await p.locator('[data-skill="echo"]').isDisabled());
  }else if(reply){
    await order(p,'echo',0);
    assert.ok(await p.locator('[data-skill="echo"]').isDisabled());
    assert.match(await p.locator('[data-forecast="crusher"]').textContent(),/Rebota.*Rastra.*16/);
    await order(p,'anchor',1); await commit(p);
    assert.equal(await p.locator('[data-unit="trawl"] .meter').getAttribute('value'),'1');
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
    assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'32');
    assert.ok(await p.locator('[data-skill="echo"]').isDisabled());
    await order(p,'cut',0); await order(p,'anchor',1); await commit(p);
  }else{
    await order(p,'cut',1); await order(p,'anchor',1); await commit(p);
    await action(p,'moor');
    assert.ok(await p.locator('.battle-message').evaluate(el=>getComputedStyle(el).textOverflow==='ellipsis'&&el.scrollHeight<=el.clientHeight),'Compact shore result must not slice its second line.');
    assert.equal(await p.locator('[data-target]').count(),2,'Choose which ally shelters aboard.');
    await aboveFold(p,'[data-target="1"]');
    await target(p,0);
    assert.match(await p.locator('[data-forecast="crusher"]').textContent(),/Ascua a cubierto.*Bruma.*10/);
    assert.match(await p.locator('[data-forecast="trawl"]').textContent(),/Rastra queda amarrada/);
    await order(p,'anchor',0);
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'shore-boat-brace.png')});
    await aboveFold(p,'[data-commit]'); await commit(p);
    assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'20');
    assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'22');
    assert.match(await p.locator('[data-forecast="trawl"]').textContent(),/Suelta el cabo/);
    assert.ok(await p.locator('[data-skill="moor"]').isDisabled());
    await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  }
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'shore-'+(reply?'east':'boat')+'.png')});
  if(await p.locator('[data-go="shore-end"]').count()===0){
    await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
  }
  await touch(p,'[data-go="shore-end"]');
  assert.match(await p.locator('[data-shore-end]').textContent(),/Carrete/);
  await spool(p,reply,rescued);
}
async function beacon(p,guide,rescued){
  const next=p.locator('[data-go="beacon"]');
  assert.equal(await next.count(),1,'The tablet opens a playable North Beacon relay.');
  assert.equal(await next.evaluate(el=>el===document.activeElement),true);
  await aboveFold(p,'[data-go="beacon"]');
  await touch(p,'[data-go="beacon"]');
  assert.match(await p.locator('.beacon h1').textContent(),/Baliza Norte/);
  assert.ok(await p.locator('.beacon img').first().evaluate(async img=>{await img.decode(); return img.naturalWidth>0;}));
  const lamp=p.locator('[data-lamp]'), pulse=p.locator('[data-beacon-pulse]');
  assert.equal(await lamp.textContent(),'0 / 3');
  assert.equal(await pulse.getAttribute('data-beacon-pulse'),'1');
  assert.match(await p.locator('[data-next-pulse]').textContent(),/Luego: 1/);
  assert.match(await p.locator('[data-route-power="lamp"]').textContent(),/\+2 luz/);
  const bridge=p.locator('[data-route-power="bridge"]');
  await aboveFold(p,'[data-route-power="bridge"]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'beacon-first-'+guide+'.png')});
  assert.equal(await bridge.isEnabled(),true,'The risky decision remains available.');
  assert.match(await bridge.textContent(),/tope 2\/3/i);
  if(guide==='mist'){
    await touch(p,'[data-route-power="bridge"]');
    assert.equal(await lamp.textContent(),'1 / 3');
    assert.equal(await pulse.getAttribute('data-beacon-pulse'),'1','The doomed attempt ends without showing a nonexistent second action.');
    assert.equal(await p.locator('[data-route-power]').count(),0);
    assert.equal(await p.locator('[data-beacon-result]').getAttribute('data-beacon-result'),'missed');
    assert.equal(await p.locator('[data-go="shore"]').count(),0);
    await aboveFold(p,'[data-beacon-retry]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'beacon-early-loss.png')});
    await touch(p,'[data-beacon-retry]');
    assert.equal(await lamp.textContent(),'0 / 3');
    assert.equal(await pulse.getAttribute('data-beacon-pulse'),'1');
  }
  await touch(p,'[data-route-power="lamp"]');
  assert.equal(await lamp.textContent(),'2 / 3');
  assert.equal(await pulse.getAttribute('data-beacon-pulse'),'2');
  assert.equal(await p.locator('[data-next-pulse]').count(),0);
  assert.match(await p.locator('[data-route-power="lamp"]').textContent(),/\+1 luz · guardas la tablilla/);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'beacon-plan-'+guide+'.png')});
  assert.doesNotMatch(await bridge.textContent(),/tope/);
  assert.match(await bridge.textContent(),/Derivar a la radio.*\+1 luz · gastas tablilla/s);
  await aboveFold(p,'[data-route-power="bridge"]');
  await aboveFold(p,'[data-route-power="lamp"]');
  const reply=guide!=='captive'&&process.env.QA_BEACON_KEEP!=='1';
  await touch(p,'[data-route-power="'+(reply?'bridge':'lamp')+'"]');
  assert.equal(await lamp.textContent(),'3 / 3');
  const result=p.locator('[data-beacon-result]');
  assert.equal(await result.getAttribute('data-beacon-result'),reply?'reply':'silent');
  assert.match(await result.textContent(),reply?/Rompiente Este/:/Sin respuesta/);
  assert.equal(await p.locator('[data-route-power]').count(),0);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'beacon-end-'+guide+'.png')});
  await breakwater(p,reply,rescued);
}
async function tidalPost(p,rescued,guide,catchFirst=false,cargo=false){
  const next=p.locator('[data-go="refuge"]');
  assert.equal(await next.count(),1,'The completed chapter offers an optional playable Chapter 2 opening.');
  assert.equal(await next.evaluate(el=>el===document.activeElement),true);
  await aboveFold(p,'[data-go="refuge"]');
  await touch(p,'[data-go="refuge"]');
  assert.match(await p.locator('.refuge h1').textContent(),/Puesto de mareas/);
  assert.equal(await p.locator('[data-guide="captive"]').count(),rescued?1:0);
  assert.ok(await p.locator('.refuge img').first().evaluate(async img=>{await img.decode(); return img.naturalWidth>0;}));
  await aboveFold(p,'[data-guide="'+guide+'"]');
  await touch(p,'[data-guide="'+guide+'"]');
  const tile=i=>'[data-watch-tile="'+i+'"]';
  const player=()=>p.locator('[data-watch-cell][data-here="true"]').getAttribute('data-watch-cell');
  const light=()=>p.locator('[data-watch-cell][data-lit="true"]').getAttribute('data-watch-cell');
  const talent='[data-watch-talent]';
  if(process.env.QA_WATCH_RECONSIDER==='1'){
    const swap='[data-watch-reconsider]';
    const choose=id=>'[data-guide="'+id+'"]';
    const other=guide==='mist'?'coal':'mist';
    for(const [previous,following] of [[guide,other],[other,guide]]){
      if(previous==='mist'){
        await touch(p,talent);
        assert.match(await p.locator(talent).textContent(),/Guardar cobertura/);
      }
      assert.equal(await p.locator(swap).count(),1,'The player can return after seeing the map without taking a real turn.');
      await aboveFold(p,swap);await touch(p,swap);
      assert.equal(await p.locator(choose(previous)).evaluate(el=>el===document.activeElement),true);
      assert.equal(await p.locator('[data-guide="captive"]').count(),rescued?1:0);
      await touch(p,choose(following));
      assert.equal(await player(),'6'); assert.equal(await light(),'4');
      assert.equal(await p.locator('[data-watch-tarp]').count(),cargo?1:0);
      assert.doesNotMatch(await p.locator(talent).textContent(),/Guardar cobertura|Ayuda usada/);
    }
    await touch(p,'[data-watch-wait]');
    assert.equal(await light(),'7');
    assert.equal(await p.locator(swap).count(),0,'A deliberately spent turn cannot be undone.');
    await touch(p,tile(7));
    assert.match(await p.locator('.watch-status').textContent(),/Te vieron/);
    await touch(p,'[data-watch-retry]');
    assert.equal(await light(),'4');
  }
  assert.equal(await player(),'6');
  assert.equal(await light(),'4');
  assert.ok(await p.locator(tile(2)).isDisabled());
  await aboveFold(p,'[data-watch-wait]');
  await aboveFold(p,talent);
  const marker=async()=>{
    const initial=p.locator('[data-watch-cell][data-lit="true"]');
    const amber=await initial.evaluate(el=>getComputedStyle(el).borderTopColor);
    await touch(p,tile(7)); assert.equal(await player(),'7'); assert.equal(await light(),'7');
    const current=p.locator(tile(7));
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'watch-overlap-'+(cargo?'tarp':'bare')+'.png')});
    assert.match(await current.textContent(),/●.*FOCO/,'The occupied tile must visibly carry the next-beam marker.');
    assert.equal(await current.evaluate(el=>getComputedStyle(el).borderTopColor),amber,'Current position must not hide the warning border.');
    assert.match(await current.getAttribute('aria-label'),/Estás aquí.*Próximo foco/);
    await aboveFold(p,'[data-watch-wait]');
  };
  if(!cargo&&guide==='coal'&&process.env.QA_WATCH_MARKERS==='1'){
    await marker();
    await touch(p,'[data-watch-wait]');
    assert.match(await p.locator('.watch-status').textContent(),/Te vieron/);
    await touch(p,'[data-watch-retry]');
    assert.equal(await player(),'6');
  }
  if(!cargo&&guide==='mist'&&process.env.QA_WATCH_HOLD){
    guide=await watchHold(p,process.env.QA_WATCH_HOLD);
  }else if(cargo){
    assert.equal(await p.locator('[data-watch-tarp]').count(),1);
    await marker();
    assert.match(await p.locator('[data-watch-wait]').textContent(),/Gastas lona/);
    const saved=['canvas','canvas-rastra','rope','east'].includes(process.env.QA_COAST_TARP);
    if(saved){
      await touch(p,tile(4)); await touch(p,'[data-watch-wait]');
      assert.equal(await p.locator('[data-watch-tarp]').count(),1,'Waiting in shade never spends the tarp.');
      await touch(p,tile(1));
    }else{
      await touch(p,'[data-watch-wait]');
      assert.equal(await player(),'7');
      assert.match(await p.locator('.watch-status').textContent(),/lona/i);
      assert.equal(await p.locator('[data-watch-retry]').count(),0);
      assert.equal(await p.locator('[data-watch-tarp]').count(),0);
      await touch(p,tile(4)); await touch(p,tile(1));
    }
  }else   if(guide==='coal'){
    assert.ok(await p.locator(talent).isDisabled());
    await touch(p,tile(7)); await touch(p,tile(4));
    assert.ok(await p.locator(tile(5)).isDisabled());
    assert.match(await p.locator(talent).textContent(),/^Cortar reja$/);
    await touch(p,talent);
    assert.equal(await player(),'5');
    assert.notEqual(await light(),'2','The cut from the Patio does not alter the focus.');
    assert.equal(await p.locator('[data-watch-cell="5"]').getAttribute('data-gate'),'open');
  }else if(guide==='captive'){
    await touch(p,talent);
    assert.equal(await player(),'0');
    assert.equal(await p.locator(tile(5)).isDisabled(),true);
    await touch(p,tile(1));
  }else{
    await touch(p,tile(3)); await touch(p,tile(0));
    assert.equal(await light(),'1');
    if(catchFirst){
      await touch(p,tile(1));
      assert.match(await p.locator('.watch-status').textContent(),/Te vieron/);
      assert.equal(await p.locator('[data-tidal-end]').count(),0);
      await touch(p,'[data-watch-retry]');
      assert.equal(await player(),'6');
      await touch(p,tile(3)); await touch(p,tile(0));
    }
    await touch(p,talent);
    assert.equal(await player(),'0');
    assert.equal(await light(),'1');
    await touch(p,tile(1));
    assert.equal(await player(),'1');
    assert.ok(await p.locator(talent).isDisabled());
    assert.match(await p.locator('.watch-status').textContent(),/Bruma/);
  }
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'tidal-'+guide+'.png')});
  if(await p.locator('[data-tidal-end]').count()===0)await touch(p,tile(2));
  assert.match(await p.locator('[data-tidal-end]').textContent(),/Baliza Norte/);
  assert.equal(await p.locator('[data-watch-tile]').count(),0);
  await aboveFold(p,'[data-go="restart"]');
  await beacon(p,guide,rescued);
}
async function watchHold(p,mode){
 const talent='[data-watch-talent]', tile=n=>'[data-watch-tile="'+n+'"]';
 const at=()=>p.locator('[data-watch-cell][data-here=true]').getAttribute('data-watch-cell');
 const next=()=>p.locator('[data-watch-cell][data-lit=true]').getAttribute('data-watch-cell');
 const cue=p.locator('.watch-status');
 await touch(p,talent);
 assert.match(await p.locator(talent).textContent(),/Guardar cobertura/);
 assert.equal(await at(),'6');assert.equal(await next(),'4');
 await aboveFold(p,talent);
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'watch-cover-primed.png')});
 if(mode==='cover'){
  await touch(p,talent);
  assert.match(await p.locator(talent).textContent(),/Cubrir el paso/);
  assert.equal(await at(),'6');assert.equal(await next(),'4');
  assert.match(await cue.textContent(),/guarda la cobertura/);
 }
 await touch(p,tile(7));await touch(p,tile(4));
 assert.equal(await at(),'4');assert.equal(await next(),'1');
 if(mode==='loss'){
   assert.ok(await p.locator(talent).isDisabled());
   await touch(p,tile(1));assert.match(await cue.textContent(),/Te vieron/);
   await aboveFold(p,'[data-go=refuge]');await touch(p,'[data-go=refuge]');
   await aboveFold(p,'[data-guide=captive]');await touch(p,'[data-guide=captive]');
   assert.equal(await at(),'6');assert.equal(await next(),'4');
   await touch(p,talent);await touch(p,tile(1));await touch(p,tile(2));
   console.log('PASS spent coverage does not rearm; real capture permits a clean change to Lumbre');
   return 'captive';
 }
 await touch(p,talent);
 await touch(p,tile(1));
 assert.equal(await at(),'1');assert.match(await cue.textContent(),/cubrió del foco/);
 assert.ok(await p.locator(talent).isDisabled());
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'watch-cover-saved.png')});
 await touch(p,tile(2));
 console.log('PASS a reserved Bruma cover crosses the marked beam without an extra step or reset');
 return 'mist';
}
async function cross(p,history,firstSkiff=false,rescued=true){
  const special={
    train:['Reproducir la cinta','Remolcador',3,3],
    canal:['Llamar al barquero','Lancha',3,6],
    customs:['Mostrar el registro','Barca 17',6,6]
  }[history];
  const [action,boat,seats,total]=special;
  const entry=p.locator('[data-go="crossing"]');
  assert.equal(await entry.count(),1,'Finishing a route opens the playable estuary crossing.');
  assert.equal(await entry.evaluate(el=>el===document.activeElement),true);
  await aboveFold(p,'[data-go="crossing"]');
  await touch(p,'[data-go="crossing"]');
  assert.match(await p.locator('.crossing h1').textContent(),/El estuario/);
  const shore=p.locator('[data-bank="safe"]');
  assert.equal(await shore.textContent(),'0');
  assert.equal(await p.locator('[data-bank="waiting"]').textContent(),String(total));
  assert.equal(await p.locator('[data-voyage="special"]').count(),0);
  assert.match(await p.locator('[data-use-crossing]').textContent(),new RegExp(action));
  assert.ok(await p.locator('.cross-map img').evaluate(async img=>{await img.decode(); return img.naturalWidth>0;}));
  assert.equal(await p.locator('[data-chapter-end]').count(),0);
  await aboveFold(p,'[data-voyage="skiff"]');
  const canalTrips=p.locator('[data-kit-trips]');
  if(history==='canal'){
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'estuary-plan-start.png')});
    assert.equal(await canalTrips.count(),1,'Before spending the Canal kit, the player sees how many crossings both choices require.');
    assert.match(await canalTrips.textContent(),/2 viajes en lancha.*3 en bote/);
    await aboveFold(p,'[data-use-crossing]');
  }else assert.equal(await canalTrips.count(),0);
  let safe=0;
  const cargo=history==='canal'&&rescued;
  assert.equal(await p.locator('[data-voyage="cargo"]').count(),1,'The first crossing can trade one place for the storm tarp.');
  if(cargo){
    await aboveFold(p,'[data-voyage="cargo"]');
    assert.equal(await p.locator('[data-voyage="cargo"]').getAttribute('data-seats'),'1');
    assert.match(await p.locator('[data-voyage="cargo"]').textContent(),/1 plaza.*cubre una espera en patio o a dos en costa/i);
    assert.equal(await shore.textContent(),'0','The tradeoff must be visible before committing cargo.');
    await touch(p,'[data-voyage="cargo"]'); safe=1;
    assert.equal(await shore.textContent(),'1');
    assert.equal(await p.locator('[data-bank="waiting"]').textContent(),String(total-1));
    assert.equal(await p.locator('[data-voyage="cargo"]').count(),0);
    assert.equal(await p.locator('[data-tarp-cargo]').count(),1);
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'estuary-lona-320.png')});
  }

  if(firstSkiff){
    await touch(p,'[data-voyage="skiff"]'); safe=2;
    assert.equal(await p.locator('[data-voyage="cargo"]').count(),0);
    assert.equal(await shore.textContent(),'2');
    assert.equal(await p.locator('[data-chapter-end]').count(),0);
  }
  if(history==='canal')assert.match(await p.locator('[data-voyage="skiff"]').textContent(),/guardas botiquín/);
  if(history==='canal'&&process.env.QA_ESTUARY_KEEP==='1'){
    const skiff='[data-voyage="skiff"]';
    const prepared=process.env.QA_ESTUARY_PREPARE==='1';
    if(prepared){
      await touch(p,'[data-use-crossing]');
      assert.equal(await shore.textContent(),String(safe));
      await aboveFold(p,'[data-voyage="special"]');
      await aboveFold(p,skiff);
      assert.match(await p.locator(skiff).textContent(),/guardas botiquín/);
      assert.match(await p.locator('[data-voyage="special"]').textContent(),/gastas botiquín/);
    }
    for(let i=0;i<3;i++){
      await touch(p,skiff);
      safe=Math.min(total,safe+2);
      assert.equal(await shore.textContent(),String(safe));
      if(safe<total){
        if(prepared)assert.match(await p.locator(skiff).textContent(),/guardas botiquín/);
        else if(cargo&&safe===3)assert.match(await canalTrips.textContent(),/1 viaje en lancha.*2 en bote/);
        else assert.match(await canalTrips.textContent(),(total-safe)<=2?/El mismo viaje.*gastas botiquín/:/Los mismos 2 viajes.*gastas botiquín/);
        if(!prepared)await aboveFold(p,'[data-use-crossing]'); await aboveFold(p,skiff);
        if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'estuary-plan-'+safe+'.png')});
      }
    }
    assert.equal(await p.locator('[data-voyage="special"]').count(),0);
    assert.equal(await p.locator('[data-kit-trips]').count(),0);
  }else{
    await touch(p,'[data-use-crossing]');
    assert.equal(await p.locator('[data-use-crossing]').count(),0);
    if(history==='canal'){
      assert.match(await p.locator('[data-voyage="skiff"]').textContent(),/guardas botiquín/);
      assert.match(await p.locator('[data-voyage="special"]').textContent(),/gastas botiquín/);
    }
    assert.match(await p.locator('[data-voyage="special"]').textContent(),new RegExp(boat));
    assert.equal(await p.locator('[data-voyage="special"]').getAttribute('data-seats'),String(seats));
    assert.equal(await shore.textContent(),String(safe),'Unlocking a boat does not magically move passengers.');
    if(history==='canal'){
      assert.equal(await canalTrips.count(),1,'Preparing the launch preserves the comparison until spending.');
      assert.match(await canalTrips.textContent(),/en ambos|en lancha.*en bote/);
      await aboveFold(p,'[data-kit-trips]');
    }
    await aboveFold(p,'[data-voyage="special"]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'estuary-ready-'+history+'.png')});
    while(safe<total){
      await touch(p,'[data-voyage="special"]');
      safe=Math.min(total,safe+seats);
      assert.equal(await shore.textContent(),String(safe));
      if(history==='canal'&&safe<total){
        assert.doesNotMatch(await p.locator('[data-voyage="skiff"]').textContent(),/guardas botiquín/);
        assert.doesNotMatch(await p.locator('[data-voyage="special"]').textContent(),/gastas botiquín/);
      }
      assert.equal(await p.locator('[data-bank="waiting"]').textContent(),String(total-safe));
      assert.equal(await p.locator('[data-chapter-end]').count(),safe===total?1:0);
    }
  }
  assert.match(await p.locator('.crossing h1').textContent(),/La otra orilla/);
  assert.match(await p.locator('[data-chapter-end]').textContent(),/tu hermana volvió/i);
  assert.equal(await p.locator('[data-voyage]').count(),0);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'estuary-end-'+history+'.png')});
  await tidalPost(p,rescued,history==='train'?'coal':history==='canal'&&rescued&&process.env.QA_COAST_TARP!=='east'?'captive':'mist',history==='customs',cargo);
}
async function evacuate(p,rescued,side,guide){
  assert.equal(await p.locator('[data-go="evac"]').count(),1,'Protecting the station opens a playable evacuation.');
  assert.equal(await p.locator('[data-go="evac"]').evaluate(el=>el===document.activeElement),true);
  await aboveFold(p,'[data-go="evac"]');
  await touch(p,'[data-go="evac"]');
  assert.match(await p.locator('.evac h1').textContent(),/Última salida/);
  const plan=p.locator('.evac-map img');
  await plan.evaluate(img=>img.decode());
  assert.ok(await plan.evaluate(img=>img.naturalWidth>0));
  const party=p.locator('[data-party]');
  const start=await party.boundingBox();
  assert.equal(await party.getAttribute('data-party'),'platform');
  assert.ok((await p.locator('.evac-roster').textContent()).startsWith(guide||(rescued?'Lumbre':'Ascua')));
  assert.equal(await p.locator('[data-evac-help]').count(),0);
  assert.ok(await p.locator('[data-escort]').isDisabled());
  const other=side==='canal'?'customs':'canal', pick=x=>'[data-exit="'+x+'"]';
  await touch(p,pick(other));
  assert.equal(await p.locator('.evac-map').getAttribute('data-path'),other);
  assert.equal(await party.getAttribute('data-party'),'platform');
  const preview=p.locator('.evac-lines path');
  const priorPath=await preview.getAttribute('d');
  await touch(p,pick(side));
  assert.notEqual(await preview.getAttribute('d'),priorPath,'The highlighted corridor changes before committing.');
  const previewStroke=await preview.evaluate(el=>getComputedStyle(el).stroke);
  assert.equal(await p.locator(pick(side)).getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('.evac-map').getAttribute('data-path'),side);
  assert.equal(await p.locator('[data-evac-help]').count(),0);
  await aboveFold(p,'[data-escort]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'evac-plan-'+side+'.png')});
  await touch(p,'[data-escort]');
  assert.equal(await party.getAttribute('data-party'),side);
  assert.notEqual(await preview.evaluate(el=>getComputedStyle(el).stroke),previewStroke,'A completed corridor switches from preview to safe.');
  assert.match(await p.locator('.evac-roster').textContent(),side==='canal'?/por el canal/:/por la aduana/);
  const end=await party.boundingBox();
  assert.ok(Math.abs(start.x-end.x)>50,'Party visibly moved to the selected exit.');
  assert.match(await p.locator('.evac h1').textContent(),/Seis a salvo/);
  assert.match(await p.locator('[data-evac-help]').textContent(),side==='canal'?/Botiquín a salvo/:/Registro recuperado/);
  assert.match(await p.locator('[data-evac-help]').textContent(),side==='canal'?/rezagados/:/Barca 17/);
  assert.equal(await p.locator(pick(side)).count(),0);
  assert.equal(await p.locator('[data-go="pier"],[data-go="freight"]').count(),0);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'evac-end-'+side+'.png')});
  await cross(p,side,side==='customs',rescued);
}

async function freightRotate(p,healthy,decoy){
  if(healthy)await rescueGrounded(p); else await rescue(p);
  for(const s of ['[data-go="ending"]','[data-destination="train"]','[data-work="train"]','[data-go="freight"]','[data-read-knocks]','[data-knock="short"]'])await touch(p,s);
  const landscape={width:568,height:320},portrait={width:320,height:568};
  await p.setViewportSize(landscape);
  const long='[data-knock="long"]'; await p.locator(long).evaluate(el=>el.scrollIntoView({block:"end"}));
  const tap=async selector=>{
    const r=await p.locator(selector).boundingBox();
    console.log(selector,r,'viewport',p.viewportSize());
    assert.ok(r.y>=0&&r.y+r.height<=p.viewportSize().height+1,selector+' not completely visible');
    await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  };
  await tap(long);
  assert.equal(await p.locator('[data-cargo]').count(),1);
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'postigo-unlocked-'+(healthy?'well':'hurt')+'.png')});
  const options=healthy?['[data-go="pier"]','[data-go="pier-decoy"]']:['[data-go="pier"]'];
  for(const s of options){
    const r=await p.locator(s).boundingBox();
    console.log('After second knock',s,r);
    assert.ok(r.y>=0&&r.y+r.height<=landscape.height+1,s+' is behind the landscape fold after opening the postigo');
  }
  if(healthy&&!decoy){
    assert.equal(await p.locator('[data-go="pier"]').evaluate(el=>el===document.activeElement),true);
    await p.keyboard.press('Enter');
  }else await tap('[data-go="'+(decoy?'pier-decoy':'pier')+'"]');
  await p.setViewportSize(portrait);
  assert.match(await p.locator('h1').textContent(),/Muelle 04/);
  const forecast=await p.locator('[data-forecast="lantern"]').textContent();
  if(decoy)assert.match(forecast,/Lumbre desvía el haz/);
  await action(p,'winch');
  assert.equal(await p.locator('[data-target="1"]').count(),healthy&&!decoy?1:0);
  if(healthy&&!decoy) await target(p,0);
  await order(p,'ward'); await commit(p);
  assert.equal(await p.locator('[data-grua] b').textContent(),'1 / 3');
  assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),decoy?'44':'37');
}
async function ending(p,expected,route,rescued=false,pierPlan='protect',exit=rescued?'canal':'customs',guide) {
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
    assert.match(await p.locator('[data-finale] .lede').textContent(),rescued?/Lumbre (sube|reúne)/:/cierre de Lumbre|Seis rezagados esperan/);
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
      assert.equal(await p.locator('[data-go="pier"]').count(),1,'The cargo seal leads to the playable Muelle 04.');
      assert.equal(await p.locator('[data-go="pier"]').evaluate(el=>el===document.activeElement),true,'Continue receives focus when the postigo opens.');
      await aboveFold(p,'[data-go="pier"]');
      const decoy='[data-go="pier-decoy"]';
      if(pierPlan==='decoy'||pierPlan==='handoff'){
        await aboveFold(p,decoy);
        assert.match(await p.locator(decoy).textContent(),/primer haz.*sin relevo/);
      }else if(!rescued)assert.equal(await p.locator(decoy).count(),0);
      const signal='[data-go="pier-signal"]', study=pierPlan==='wounded-signal';
      if(!rescued||pierPlan==='decoy'||pierPlan==='handoff')assert.equal(await p.locator(signal).count(),0);
      if(study){await aboveFold(p,signal);assert.match(await p.locator(signal).textContent(),/primer haz.*Bruma −1◇/);}
      await touch(p,pierPlan==='decoy'?decoy:study&&process.env.QA_WOUNDED_SIGNAL==='normal'?signal:'[data-go="pier"]');
      assert.match(await p.locator('.encounter h1').textContent(),/Muelle 04/);
      assert.equal(await p.locator('[data-grua] b').textContent(),'0 / 3');
      assert.equal(await p.locator('[data-unit="clamp"],[data-unit="lantern"]').count(),2);
      assert.ok(await p.locator('[data-unit="clamp"] img').evaluate(i=>i.complete&&i.naturalWidth>0));
      assert.ok(await p.locator('[data-unit="lantern"] img').evaluate(i=>i.complete&&i.naturalWidth>0));
      await aboveFold(p,'[data-commit]');
      if(study){
        const normal=process.env.QA_WOUNDED_SIGNAL==='normal';
        const lantern=p.locator('[data-forecast="lantern"]'), hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
        assert.match(await p.locator('[data-actor="1"] small').textContent(),normal?/2 pulsos/:/3 pulsos/);
        if(normal){
          assert.match(await lantern.textContent(),/Lumbre desvía el haz/);
          await order(p,'winch');await order(p,'ward');await commit(p);
          await touch(p,'[data-actor="1"]');
          assert.ok(await p.locator('[data-skill="mend"]').isDisabled());
          await touch(p,'[data-actor="0"]');await order(p,'guard');await order(p,'winch');await commit(p);
          await order(p,'winch');await order(p,'anchor',0);await commit(p);
        }else{
          await order(p,'cut',0);await order(p,'winch');await commit(p);
          await order(p,'winch');await order(p,'mend',0);await commit(p);
          assert.deepEqual([await hp('coal'),await hp('mist')],['20','0']);
        }
        await order(p,'winch');await commit(p);
        await touch(p,'[data-go="pier-end"]');assert.match(await p.locator('h1').textContent(),/La grúa se atasca/);
        const landscape=process.env.QA_SIGNAL_LANDSCAPE==='1';
        if(landscape)await p.setViewportSize({width:568,height:320});
        await touch(p,'[data-go="pier-postigo"]');
        assert.equal(await p.locator('.knock-track [data-lit=true]').count(),2);
        for(const selector of ['[data-go="pier"]',signal]){
          const rect=await p.locator(selector).evaluate(el=>({button:el.getBoundingClientRect().toJSON(),
            small:el.querySelector('small').getBoundingClientRect().toJSON(),viewport:innerHeight,
            fits:el.querySelector('small').scrollWidth<=el.querySelector('small').clientWidth}));
          assert.ok(rect.button.top>=0&&rect.button.bottom<=rect.viewport&&rect.small.bottom<=rect.button.bottom&&rect.fits,JSON.stringify(rect));
        }
        if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'wounded-postigo.png')});
        if(landscape)await p.setViewportSize({width:320,height:568});
        const alternate=normal?'[data-go="pier"]':signal;
        assert.ok(await p.locator(alternate).evaluate(el=>el===document.activeElement));
        await aboveFold(p,alternate);await touch(p,alternate);
        assert.equal(await p.locator('[data-grua] b').textContent(),'0 / 3');
        assert.match(await p.locator('[data-actor="1"] small').textContent(),normal?/3 pulsos/:/2 pulsos/);
        if(normal)assert.doesNotMatch(await lantern.textContent(),/Lumbre desvía el haz/);
        else assert.match(await lantern.textContent(),/Lumbre desvía el haz/);
        await order(p,normal?'winch':'cut',normal?undefined:0);
        await order(p,normal?'ward':'winch');await commit(p);
        assert.doesNotMatch(await lantern.textContent(),/Lumbre desvía el haz/);
        await order(p,'winch');assert.equal(await p.locator('[data-target="1"]').count(),0);
        await order(p,'mend',0);await commit(p);
        await order(p,'guard');await order(p,'winch');await commit(p);
        assert.deepEqual([await hp('coal'),await hp('mist')],normal?['12','6']:['6','13']);
        assert.equal(await p.locator('[data-grua] b').textContent(),'3 / 3');
        await touch(p,'[data-go="pier-end"]');await cross(p,'train',false,rescued);
        console.log('PASS hurt Lumbre: genuine loss/reassign and alternate '+(normal?'normal support':'wagon signal'));
      }else if(pierPlan==='decoy'){
        const crane=p.locator('[data-grua] b'), lantern=p.locator('[data-forecast="lantern"]');
        assert.match(await lantern.textContent(),/Lumbre desvía el haz/);
        await order(p,'winch');
        assert.equal(await p.locator('[data-target="1"]').count(),0,'Lumbre is at the wagon, not in reserve at the winch.');
        await order(p,'anchor',0); await commit(p);
        assert.equal(await crane.textContent(),'1 / 3');
        assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'44');
        assert.doesNotMatch(await lantern.textContent(),/Lumbre desvía el haz/);
        for(let i=0;i<2;i++){await order(p,'guard');await order(p,'winch');await commit(p);}
        assert.equal(await crane.textContent(),'3 / 3');
        assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'13');
        await touch(p,'[data-go="pier-end"]');
        await cross(p,'train',false,rescued);
      }else if(pierPlan==='handoff'){
        const crane=p.locator('[data-grua] b');
        await action(p,'winch');
        assert.equal(await p.locator('[data-arena-target]').count(),0,'Winch choices are modes, not physical creature targets.');
        assert.equal(await p.locator('[data-target="1"]').count(),1,'Unharmed Lumbre can visibly take one turn at the crank.');
        assert.match(await p.locator('[data-target="1"]').textContent(),/Con Lumbre/);
        if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-relevo-menu.png')});
        assert.match(await p.locator('[data-target="1"]').textContent(),/Gasta relevo.*Sostiene si caes/s);
        assert.ok(await p.locator('[data-target="1"]').evaluate(el=>el.scrollHeight<=el.clientHeight));
        await target(p,1); await order(p,'ward');
        const reserve=p.locator('[data-winch-spent]');
        assert.match(await reserve.textContent({timeout:800}),/relevo.*Ascua.*resistiría/i);
        await aboveFold(p,'[data-commit]');
        if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-relevo-cost.png')});
        if(process.env.QA_WINCH_COST==='spend'){
          await commit(p);
          assert.equal(await crane.textContent(),'1 / 3');
          assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'27');
          assert.match(await p.locator('.battle-message').textContent(),/^Relevo gastado.*Ascua/);
          for(let i=0;i<2;i++){
            await order(p,'guard'); await action(p,'winch');
            assert.equal(await p.locator('[data-target="1"]').count(),0,'The reserve is already spent; Bruma completes the swing instead.');
            await commit(p);
          }
          assert.equal(await crane.textContent(),'3 / 3');
          assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'6');
        }else{
          await touch(p,'[data-actor="0"]'); await order(p,'winch',0);
          assert.equal(await reserve.count(),0);
          await commit(p);
          assert.equal(await crane.textContent(),'1 / 3');
          assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'27');
          await order(p,'guard'); await order(p,'winch',0); await commit(p);
          assert.equal(await crane.textContent(),'2 / 3');
          await order(p,'winch',0);
          const forecast=p.locator('[data-winch-preview]');
          assert.equal(await forecast.getAttribute('data-winch-preview'),'risk');
          await touch(p,'[data-actor="0"]'); await order(p,'winch',1);
          assert.equal(await forecast.getAttribute('data-winch-preview'),'safe');
          assert.match(await forecast.textContent(),/Lumbre sostiene/);
          assert.equal(await crane.textContent(),'2 / 3');
          await order(p,'anchor',0);
          await aboveFold(p,'[data-commit]');
          if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-lumbre-320.png')});
          await commit(p);
          assert.equal(await crane.textContent(),'3 / 3');
          assert.equal(await p.locator('[data-unit="coal"].down').count(),1);
          assert.match(await p.locator('.battle-message').textContent(),/^Lumbre sostiene la manivela/);
        }
        await touch(p,'[data-go="pier-end"]');
        assert.match(await p.locator('.pier-finale h1').textContent(),/Pasarela abajo/);
        await cross(p,'train',false,rescued);
      }else if(pierPlan==='exposed'){
        for(let i=0;i<3;i++){
          await order(p,'winch');
          if(await p.locator('[data-actor="1"]').isEnabled()) await order(p,'anchor',0);
          await commit(p);
        }
        assert.equal(await p.locator('[data-grua] b').textContent(),'2 / 3');
        await touch(p,'[data-go="pier-end"]');
        assert.match(await p.locator('.pier-finale h1').textContent(),/La grúa se atasca/);
        const retry='[data-go="pier-retry"]';
        await aboveFold(p,retry);
        assert.equal(await p.locator(retry).evaluate(el=>el===document.activeElement),true);
        assert.equal(await p.locator('[data-go="crossing"]').count(),0,'A wipe cannot skip the winch.');
        await touch(p,retry);
        assert.equal(await p.locator('[data-grua] b').textContent(),'0 / 3');
        assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
        assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'44');
        assert.match(await p.locator('.encounter .eyebrow').textContent(),/Turno 01/i);
        await order(p,'winch'); await order(p,'ward'); await commit(p);
        await order(p,'guard'); await order(p,'winch'); await commit(p);
        await order(p,'winch'); await order(p,'ward'); await commit(p);
        assert.equal(await p.locator('[data-grua] b').textContent(),'3 / 3');
        await touch(p,'[data-go="pier-end"]');
        assert.match(await p.locator('.pier-finale h1').textContent(),/Pasarela abajo/);
        await cross(p,'train',false,rescued);
      }else{
        if(pierPlan==='clear'){
          for(const [a,b] of [[0,0],[0,1],[1,1]]){
            await order(p,'cut',a); await order(p,'anchor',b); await commit(p);
          }
          assert.match(await p.locator('.forecast').textContent(),/Sin ataques enemigos/);
          assert.equal(await p.locator('[data-go="pier-end"]').count(),0);
          assert.equal(await p.locator('[data-unit="clamp"].down,[data-unit="lantern"].down').count(),2);
        }
        if(pierPlan==='clear'&&process.env.QA_CRANE_SYNC){
          const solo=async()=>{await action(p,'winch'); if(await p.locator('[data-target="0"]').count())await target(p,0);};
          const assist='[data-skill="sync-winch"]', extra='[data-winch-extra]', crane=p.locator('[data-grua] b');
          assert.ok(await p.locator(assist).isDisabled(),'Help requires a queued solo operator.');
          await solo(); await aboveFold(p,assist);await touch(p,assist);
          assert.equal(await crane.textContent(),'0 / 3');assert.equal(await p.locator(extra).count(),1);
          await touch(p,'[data-actor="0"]');await order(p,'guard');
          assert.equal(await p.locator(extra).count(),0);
          assert.ok(await p.locator('[data-commit]').isDisabled(),'Replacing the operator removes orphaned help.');
          await touch(p,'[data-actor="0"]');await solo();await touch(p,assist);
          await aboveFold(p,'[data-commit]');await commit(p);
          assert.equal(await crane.textContent(),'2 / 3');
          assert.match(await p.locator('.encounter .eyebrow').textContent(),/Turno 05/i);
          assert.equal(await p.locator(assist).count(),0);
          await order(p,'guard');await solo();await commit(p);
          assert.equal(await crane.textContent(),'3 / 3');
          await touch(p,'[data-go="pier-end"]');await cross(p,'train',true,rescued);
          console.log('PASS clear yard: two explicit orders shorten cleanup, 0→2→3');
        }else{
        await order(p,'winch');
        assert.ok(await p.locator('[data-skill="winch"]').isDisabled(),'Only one operative can be assigned at a time.');
        assert.equal(await p.locator('[data-grua] b').textContent(),'0 / 3','Planning does not turn the crane.');
        await order(p,'ward'); await commit(p);
        await aboveFold(p,'[data-commit]');
        assert.equal(await p.locator('[data-grua] b').textContent(),'1 / 3');
        if(process.env.QA_OUT&&pierPlan==='protect') await p.screenshot({path:path.join(process.env.QA_OUT,'pier-320.png')});
        await order(p,'guard'); await order(p,'winch'); await commit(p);
        await aboveFold(p,'[data-commit]');
        assert.equal(await p.locator('[data-grua] b').textContent(),'2 / 3');
        await order(p,'winch');
        if(pierPlan==='protect'){
          const preview=p.locator('[data-winch-preview]');
          assert.equal(await preview.count(),1,'The lethal third turn must explicitly predict the lost crane pull.');
          assert.equal(await preview.getAttribute('data-winch-preview'),'risk');
          assert.match(await preview.textContent(),/Giro en riesgo/i);
          assert.match(await p.locator('.encounter .eyebrow').textContent(),/Turno 03/i);
          assert.equal(await p.locator('[data-grua] b').textContent(),'2 / 3');
          await aboveFold(p,'[data-commit]');
          if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-crane-risk.png')});
          await touch(p,'[data-actor="0"]'); await action(p,'cut');
          assert.equal(await preview.count(),0,'Choosing a replacement target suspends the obsolete winch plan.');
          assert.ok(await p.locator('[data-commit]').isDisabled());
          await touch(p,'[data-back]'); await touch(p,'[data-actor="1"]');
          assert.equal(await preview.getAttribute('data-winch-preview'),'risk');
          await order(p,'ward');
          assert.equal(await preview.getAttribute('data-winch-preview'),'safe');
          assert.match(await preview.textContent(),/Giro viable/i);
          await aboveFold(p,'[data-commit]');
          if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-crane-safe.png')});
        } else await order(p,'ward');
        await commit(p);
        assert.equal(await p.locator('[data-grua] b').textContent(),'3 / 3');
        if(pierPlan==='protect') assert.equal(await p.locator('[data-unit="clamp"].up,[data-unit="lantern"].up').count(),2);
        await touch(p,'[data-go="pier-end"]');
        assert.match(await p.locator('.pier-finale h1').textContent(),/Pasarela abajo/);
        await cross(p,'train',pierPlan==='clear',rescued);
        }
      }
      if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'pier-'+pierPlan+'-'+(rescued?'rescued':'empty')+'.png')});

    }
    if(route==='station') await evacuate(p,rescued,exit,guide);
    await aboveFold(p,'[data-go="restart"]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,route+'-'+(rescued?'rescue':'empty')+'.png')});
  }else assert.equal(await p.locator('[data-destination]').count(),0);
  await touch(p,route?'[data-go="restart"]':'#game-home');
  {
    const confirm=p.getByRole('dialog',{name:'¿Volver a la estación?'});
    assert.equal(await confirm.count(),1,'One tap on an advanced run must ask before going to intro.');
    assert.equal(await p.locator('[data-go="yard"]').count(),0);
    assert.equal(await p.getByRole('button',{name:'Seguir jugando'}).evaluate(el=>el===document.activeElement),true);
    if(process.env.QA_RETURN_TOUCH) await p.keyboard.press('Tab');
    if(process.env.QA_RETURN_TOUCH) {
      assert.equal(await p.getByRole('button',{name:'Abandonar partida'}).evaluate(el=>el===document.activeElement),true);
      await p.keyboard.press('Enter');
    }else await p.getByRole('button',{name:'Abandonar partida'}).tap();
    assert.equal(await confirm.count(),0);
    assert.equal(await p.locator('[data-go="yard"]').evaluate(el=>el===document.activeElement),true);
  }
  assert.equal(await p.locator('[data-go="yard"]').count(),1);
  assert.equal(await p.locator('[data-interlock]').count(),0);
}
async function rescue(p){
  await intro(p,'drain');
  await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  await order(p,'unhook',1); await order(p,'anchor',0); await commit(p);
  await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
}
async function rescueGrounded(p){
  await intro(p,'signal');
  await order(p,'cut',0);
  const skill=p.locator('[data-skill="ground"]');
  assert.equal(await skill.count(),1,'Cabina offers Bruma a non-injury chain choice.');
  assert.ok(await skill.isEnabled());
  assert.match(await skill.textContent(),/Poner a tierra/);
  assert.match(await skill.textContent(),/3◇/);
  assert.match(await skill.textContent(),/Turno 1/);
  await order(p,'ground');
  const chain=p.locator('[data-unit="captive"] [data-chain-state]'), hp=p.locator('[data-unit="captive"] .meter');
  assert.equal(await chain.getAttribute('data-chain-state'),'taut');
  assert.equal(await chain.getAttribute('data-chain-plan'),'loose');
  assert.equal(await hp.getAttribute('value'),'34');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'cabina-plan-320.png')});
  await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'loose');
  assert.equal(await hp.getAttribute('value'),'34');
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'18','The enemy attack is not secretly cancelled.');
  await order(p,'unhook',1);
  assert.equal(await skill.count(),0);
  assert.ok(await p.locator('[data-skill="mend"]').isDisabled(),'The diversion costs Bruma the next early heal.');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'cabina-full-health-rescue-320.png')});
  await order(p,'anchor',0); await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'freed');
  assert.equal(await hp.getAttribute('value'),'34');
  await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
}
async function cabinInjury(p,wound){
 const hp=p.locator('[data-unit="captive"] .meter'), warn=p.locator('[data-ground-injury]');
 const chain=p.locator('[data-chain-state]'), role=p.locator('[data-chain-role="mist"]');
 await intro(p,'signal');
 await order(p,'cut',1);await order(p,'ground');
 assert.equal(await chain.getAttribute('data-chain-plan'),'loose');
 assert.equal(await hp.getAttribute('value'),'34');
 assert.equal(await warn.getAttribute('data-ground-injury'),'19');
 assert.match(await warn.textContent(),/Bruma.*Lumbre.*19 PV/);
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'cabina-injury-preview.png')});
 await touch(p,'[data-actor="0"]');await action(p,'cut');
 assert.equal(await warn.count(),0);assert.ok(await p.locator('[data-commit]').isDisabled());
 await touch(p,'[data-back]');
 assert.equal(await warn.getAttribute('data-ground-injury'),'19');
 await action(p,'cut');await target(p,0);
 assert.equal(await warn.count(),0);
 assert.match(await role.textContent(),/Bruma aflojaría/);
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'cabina-healthy-preview.png')});
 if(wound){await action(p,'cut');await target(p,1);}
 await commit(p);
 assert.equal(await hp.getAttribute('value'),wound?'19':'34');
 assert.equal(await chain.getAttribute('data-chain-state'),'loose');
 await order(p,'unhook',1);await order(p,'anchor',0);await commit(p);
 assert.equal(await chain.getAttribute('data-chain-state'),'freed');
 await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
 if(wound){await order(p,'cut',0);await order(p,'anchor',0);await commit(p);}
 assert.equal(await p.locator('[data-go="ending"]').count(),1);
 for(const id of ['[data-go=ending]','[data-destination=train]','[data-work=train]','[data-go=freight]','[data-knock=short]','[data-knock=long]'])await touch(p,id);
 const decoy=p.locator('[data-go=pier-decoy]');
 assert.equal(await decoy.count(),wound?0:1);
 assert.match(await p.locator('[data-go=pier]').textContent(),wound?/Bajar sin señal/:/Bajar juntos.*relevo/s);
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'cabina-postigo-role.png')});
 assert.equal(await p.locator('[data-go=pier-signal]').count(),wound?1:0);
 console.log('PASS actual Cabina rescue',wound?'19 PV, signal but no relief':'34 PV, both Muelle roles');
}
async function empty(p){
  await intro(p,'signal');
  await order(p,'cut',1); await order(p,'anchor',1); await commit(p);
  await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  assert.equal(await p.locator('[data-unit="captive"].down').count(),1);
  assert.equal(await p.locator('[data-chain-link]').getAttribute('data-chain-link'),'down','Dropping Lumbre still takes an action and does not free her.');
  for(let i=0;i<5 && await p.locator('[data-go="ending"]').count()===0;i++){
    if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'cut',0);
    if(await p.locator('[data-actor="1"]').isEnabled()) await order(p,'anchor',0);
    await commit(p);
  }
}
async function stationDefeat(p,route){
  await intro(p,route);
  for(let turn=0;turn<20 && await p.locator('[data-go="ending"]').count()===0;turn++){
    if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'guard');
    if(await p.locator('[data-actor="1"]').isEnabled()){
      if(await p.locator('[data-skill="ward"]').isEnabled()) await order(p,'ward');
      else await order(p,'anchor',0);
    }
    await commit(p);
  }
  assert.equal(await p.locator('.team [data-actor]:not([disabled])').count(),0);
}
async function rescueConflict(p,route,reverse=false){
  const chain=p.locator('[data-chain-state]'), hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
  await intro(p,route);
  if(route==='signal'){await order(p,'cut',0);await order(p,'ground');}
  else {await order(p,'cut',1);await order(p,'anchor',0);}
  await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'loose');
  const attacker=route==='signal'?0:1, rescuer=1-attacker, move=attacker===0?'cut':'anchor', pick=i=>touch(p,'[data-actor="'+i+'"]');
  const before=Number(await hp('watch')), lig=await hp('captive');
  assert.equal(lig,route==='signal'?'34':'12');
  const attack=async i=>{await pick(attacker);await order(p,move,i);};
  const release=async()=>{await pick(rescuer);await order(p,'unhook',1);};
  if(reverse){await release();await attack(1);}else{await attack(1);await release();}
  const card=p.locator('[data-actor="'+attacker+'"] small');
  assert.equal(await card.innerText(),'Sin blanco');
  assert.match(await p.locator('[data-actor="'+attacker+'"]').getAttribute('aria-label'),attacker===0?/Ascua · Tajo brasa · Sin blanco/:/Bruma · Golpe de marea · Sin blanco/);
  assert.ok(await card.evaluate(el=>el.clientWidth>=el.scrollWidth),'The warning is not clipped.');
  await aboveFold(p,'[data-commit]');
  assert.ok(await p.locator('[data-commit]').isEnabled());
  if(reverse){
    await pick(attacker); await order(p,'storm');
    assert.doesNotMatch(await card.innerText(),/Sin blanco/i,'Abanico still reaches the Vigía.');
    await attack(1);
    assert.match(await card.innerText(),/Sin blanco/i);
    await commit(p);
    assert.equal(Number(await hp('watch')),before);
  }else{
    await attack(0);assert.doesNotMatch(await card.innerText(),/Sin blanco/i);
    assert.match(await card.innerText(),/Vigía/);
    await commit(p);assert.equal(Number(await hp('watch')),before-(attacker===0?15:11));
  }
  assert.equal(await chain.getAttribute('data-chain-state'),'freed');assert.equal(await hp('captive'),lig);
  console.log('PASS rescue conflict before commit',route,reverse?'kept original target':'retargeted');
}
async function stationRematch(p,route,key){
  await stationDefeat(p,route);
  await touch(p,'[data-go="ending"]');
  assert.match(await p.locator('h1').textContent(),/La puerta no se abre/);
  const retry='[data-go="station-retry"]';
  assert.equal(await p.locator(retry).count(),1,'A first loss allows a local rematch rather than going through the title and repeating the approach.');
  await aboveFold(p,retry);
  assert.equal(await p.locator(retry).evaluate(el=>el===document.activeElement),true);
  const change='[data-go="yard-return"]';
  assert.match(await p.locator(change).innerText(),/Cambiar de entrada/);
  assert.equal(await p.locator('[data-go="restart"]').count(),0,'The mast still returns to title without a duplicate button.');
  await aboveFold(p,change);
  await aboveFold(p,'#game-home');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'station-defeat-'+route+'.png')});
  if(key)await p.keyboard.press('Enter');
  else {
    await touch(p,change);
    assert.equal(await p.locator('[data-clue]').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('[data-commit]').count(),0);
    assert.ok(await p.locator('[data-route="'+route+'"]').evaluate(el=>el===document.activeElement));
    await touch(p,'[data-route="'+route+'"]');
  }
  const chain=p.locator('[data-chain-state]'), hp=p.locator('[data-unit="captive"] .meter');
  assert.equal(await chain.getAttribute('data-chain-state'),'taut');
  assert.equal(await hp.getAttribute('value'),route==='drain'?'27':'34');
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
  assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'44');
  assert.ok(await p.locator('[data-commit]').isDisabled(),'The previous plans are gone.');
  assert.equal(await p.locator('[data-turn-review]').count(),0);
  assert.equal(await p.locator('[data-go="yard-return"]').count(),1);
  if(key) assert.equal(await p.locator('[data-skill="cut"]').evaluate(el=>el===document.activeElement),true);
  await order(p,'cut',route==='drain'?1:0); if(route==='drain')await order(p,'anchor',0); else await order(p,'ground');
  await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'loose');
  await order(p,'unhook',1); await order(p,'anchor',0); await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'freed');
  console.log('PASS real first battle defeat and rematch with rescue',route,key?'keyboard':'touch');
}
async function practiceRun(p){
  const practice='[data-go="practice"]', retry='[data-go="practice-retry"]', leave='[data-go="practice-exit"]';
  const drill=p.locator('[data-practice-result]');
  const hp=p.locator('[data-unit="coal"] .meter');
  const key=async selector=>{
    // Focus traversal here tests the resting outcome, after its feedback rerender.
    if(selector===retry||selector==='[data-go="practice-begin"]'){
      await p.locator('.figurine.effect').first().waitFor({state:'detached'});
    }
    const focused=()=>p.locator(selector).evaluate(el=>el===document.activeElement);
    for(let i=0;i<15&&!await focused();i++) await p.keyboard.press('Tab');
    assert.equal(await focused(),true);
    await p.keyboard.press('Enter');
  };
  assert.equal(await p.locator(practice).count(),1,'The title offers an optional one-turn drill.');
  await aboveFold(p,practice);
  await aboveFold(p,'[data-go="yard"]');
  await touch(p,practice);
  assert.equal(await hp.getAttribute('value'),'7');
  assert.equal(await p.locator('[data-chain-state]').getAttribute('data-chain-state'),'loose');
  assert.equal(await p.locator('[data-go="yard-return"]').count(),0);
  await aboveFold(p,leave);
  await order(p,'cut',1); await order(p,'ward'); await touch(p,'[data-commit]');
  assert.equal(await drill.getAttribute('data-practice-result'),'practice-fail');
  assert.match(await p.locator('.battle-message').innerText(),/Lumbre cayó/);
  await key(retry);
  await order(p,'unhook',1); await order(p,'anchor',0);
  assert.match(await p.locator('[data-forecast="watch"]').textContent(),/Ascua cae/);
  await aboveFold(p,'[data-commit]');
  await touch(p,'[data-commit]');
  assert.equal(await drill.getAttribute('data-practice-result'),'practice-fail');
  assert.equal(await p.locator('[data-go="practice-begin"]').count(),0);
  assert.equal(await p.locator('[data-unit="captive"].freed').count(),1,'Releasing Lumbre alone does not win the drill.');
  assert.match(await p.locator('.battle-message').innerText(),/Lumbre libre.*Ascua cayó/);
  await aboveFold(p,retry);
  await key(retry);
  assert.equal(await hp.getAttribute('value'),'7');
  assert.equal(await p.locator('[data-skill="cut"]').evaluate(el=>el===document.activeElement),true);
  await key('[data-skill="unhook"]'); await p.keyboard.press('Escape');
  assert.equal(await p.locator('[data-skill="unhook"]').evaluate(el=>el===document.activeElement),true);
  assert.ok(await p.locator('[data-commit]').isDisabled());
  await key('[data-skill="unhook"]'); await key('[data-target="1"]'); await key('[data-skill="ward"]');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'practice-plan.png')});
  await key('[data-commit]');
  assert.equal(await drill.getAttribute('data-practice-result'),'practice-clear');
  assert.equal(await hp.getAttribute('value'),'2');
  assert.equal(await p.locator('[data-go="ending"],[data-destination]').count(),0);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'practice-clear.png')});
  const begin='[data-go="practice-begin"]';
  assert.equal(await p.locator(begin).count(),1,'A passed drill offers a real campaign without returning to title.');
  await aboveFold(p,begin);await aboveFold(p,retry);
  assert.equal(await p.locator(begin).evaluate(el=>el===document.activeElement),true);
  if(process.env.QA_PRACTICE_TOUCH){
    await touch(p,retry);
    assert.equal(await hp.getAttribute('value'),'7');
    await order(p,'unhook',1);await order(p,'ward');await touch(p,'[data-commit]');
    assert.equal(await drill.getAttribute('data-practice-result'),'practice-clear');
    await aboveFold(p,begin);await touch(p,begin);
  }else await key(begin);
  assert.equal(await drill.count(),0);
  assert.equal(await p.locator('[data-clue]').evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator('[data-go="yard"]').count(),0);
  assert.equal(await p.locator('[data-clue]').getAttribute('aria-pressed'),'false');
  await touch(p,'[data-route="drain"]');
  assert.equal(await hp.getAttribute('value'),'36');
  assert.equal(await p.locator('[data-chain-state]').getAttribute('data-chain-state'),'taut');
  assert.equal(await p.locator(practice+','+leave).count(),0);
  assert.equal(await p.locator('[data-commit]').isDisabled(),true);
  assert.match(await p.locator('[data-actor="1"] small').textContent(),/1 pulso/);
  await order(p,'cut',1);await order(p,'anchor',0);await commit(p);
  assert.equal(await p.locator('[data-chain-state]').getAttribute('data-chain-state'),'loose');
  await order(p,'unhook',1);await order(p,'ward');await commit(p);
  assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
  assert.equal(await p.locator('[data-actor]:not([disabled])').count(),2);
  console.log('PASS the drill transfers the rescue strategy, not its state.');
}
async function plannedTargets(p){
  const card=i=>p.locator('[data-actor="'+i+'"] small');
  const pick=i=>touch(p,'[data-actor="'+i+'"]');
  const chain=p.locator('[data-unit="captive"] [data-chain-state]');
  await intro(p,'drain');
  await order(p,'cut',1);await order(p,'anchor',0);
  assert.equal(await card(0).textContent(),'Lumbre · Tajo brasa');
  assert.equal(await card(1).textContent(),'Vigía · Golpe de marea');
  for(const i of [0,1]){
    assert.ok(await card(i).evaluate(el=>el.scrollWidth<=el.clientWidth),'Names and orders fit in the compact opening.');
    assert.ok((await p.locator('[data-actor="'+i+'"]').boundingBox()).height>=44);
  }
  await aboveFold(p,'[data-commit]');await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'loose');
  await order(p,'cut',0);await order(p,'anchor',0);
  assert.equal(await card(0).textContent(),'Vigía · Tajo brasa');
  await pick(0);await action(p,'cut');await target(p,1);
  assert.equal(await card(0).textContent(),'Lumbre · Tajo brasa');
  assert.equal(await card(1).textContent(),'Vigía · Golpe de marea');
  assert.equal(await chain.getAttribute('data-chain-plan'),'down');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'plan-target-risk.png')});
  await pick(0);await action(p,'cut');
  assert.doesNotMatch(await card(0).textContent(),/Lumbre/);
  assert.ok(await p.locator('[data-commit]').isDisabled());
  await touch(p,'[data-back]');
  assert.equal(await card(0).textContent(),'Lumbre · Tajo brasa');
  assert.equal(await chain.getAttribute('data-chain-plan'),'down');
  await action(p,'cut');await target(p,0);
  await pick(1);await order(p,'unhook',1);
  assert.equal(await card(0).textContent(),'Vigía · Tajo brasa');
  assert.equal(await card(1).textContent(),'Lumbre · Liberar');
  assert.equal(await chain.getAttribute('data-chain-plan'),'freed');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'plan-target-rescue.png')});
  await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'freed');
  await order(p,'cut',0);await order(p,'mend',0);
  assert.equal(await card(1).textContent(),'Ascua · Restituir');
  await pick(1);await order(p,'anchor',0);await commit(p);
  assert.equal(await p.locator('[data-go="ending"]').count(),1);
  console.log('PASS same drafted skills expose opposing targets, cancel restores, and corrected plan rescues Lumbre.');
}
async function drainWiring(p,mode){
 const prep='[data-drain-power]', back='[data-go="yard-return"]';
 const hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
 const arc=p.locator('[data-forecast="watch"]'), chain=p.locator('[data-chain-state]');
 const routed=x=>'[data-route="'+x+'"]';
 await touch(p,'[data-go="yard"]');assert.equal(await p.locator(prep).count(),0);
 await touch(p,'[data-clue]');
 assert.match(await p.locator(prep).textContent(),/Bruma.*Arco.*20/s);
 for(const id of [prep,routed('drain'),routed('signal')])await aboveFold(p,id);
 if(mode!=='plain'){
  await touch(p,prep);
  assert.equal(await p.locator(prep).getAttribute('aria-pressed'),'true');
  await touch(p,prep);
  assert.equal(await p.locator(prep).getAttribute('aria-pressed'),'false');
  await touch(p,prep);
  for(const id of [prep,routed('drain'),routed('signal')])await aboveFold(p,id);
  if(mode==='cover'){
   await touch(p,routed('signal'));
   assert.match(await arc.textContent(),/Arco de choque.*10/s);
   assert.match(await p.locator('[data-actor="1"] small').textContent(),/3 pulsos/);
   await aboveFold(p,back);await touch(p,back);
   assert.equal(await p.locator(prep).getAttribute('aria-pressed'),'true');
  }
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'drain-cable-prep.png')});
 }
 await touch(p,routed('drain'));
 if(mode!=='plain'){
  assert.match(await arc.textContent(),/Arco al cable.*Bruma.*−20/s);
  await touch(p,back);
  assert.equal(await p.locator(routed('drain')).evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator(prep).getAttribute('aria-pressed'),'true');
  await touch(p,routed('drain'));
 }
 assert.match(await p.locator('[data-actor="1"] small').textContent(),mode==='plain'?/1 pulso$/:/2 pulsos$/);
 await order(p,'cut',1);
 const ward=p.locator('[data-skill="ward"]');
 assert.equal(await ward.isEnabled(),mode!=='plain');
 if(mode==='cover'){
   await order(p,'ward');
   assert.match(await arc.textContent(),/Arco al cable.*Bruma.*−9/s);
 }else await order(p,'anchor',0);
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'drain-cable-plan.png')});
 await commit(p);
 assert.equal(await p.locator(back).count(),0);
 assert.equal(await chain.getAttribute('data-chain-state'),'loose');
 assert.match(await arc.textContent(),/Vía de impacto/);
 assert.deepEqual([await hp('coal'),await hp('mist'),await hp('watch')],
   mode==='plain'?['18','34','37']:mode==='attack'?['28','24','37']:['32','35','48']);
 await order(p,'unhook',1);
 assert.equal(await p.locator('[data-skill="mend"]').isEnabled(),mode!=='cover');
 await order(p,'anchor',0);await commit(p);
 assert.equal(await chain.getAttribute('data-chain-state'),'freed');
 await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
 if(mode==='cover'){await order(p,'cut',0);await order(p,'anchor',0);await commit(p);}
 assert.equal(await p.locator('[data-go="ending"]').count(),1);
 console.log('PASS real Desagüe preparation',mode,'and actual rescue');
}
async function stationWithdrawal(p,leave){
 const withdraw='[data-station-withdraw]', cancel='[data-station-withdraw-cancel]', yes='[data-station-withdraw-confirm]';
 const back=p.locator(cancel), chain=p.locator('[data-chain-state]'), hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
 await intro(p,'drain');
 for(let i=0;i<2;i++){
  assert.equal(await p.locator(withdraw).count(),0);
  await order(p,'cut',0);await order(p,'anchor',0);await commit(p);
 }
 assert.equal(await hp('watch'),'0');assert.equal(await hp('captive'),'27');
 assert.equal(await chain.getAttribute('data-chain-state'),'taut');
 const vitals=[await hp('coal'),await hp('mist'),await hp('captive')];
 assert.deepEqual(vitals,['11','27','27']);
 assert.match(await p.locator('.encounter .turn').textContent(),/03/);
 await order(p,'cut',1);await order(p,'ward');
 assert.equal(await chain.getAttribute('data-chain-plan'),'loose');
 await aboveFold(p,withdraw);await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'station-withdraw-option.png')});
 await touch(p,withdraw);
 assert.equal(await back.evaluate(el=>el===document.activeElement),true);
 await aboveFold(p,cancel);await aboveFold(p,yes);
 assert.match(await p.locator('.station-turn-controls').textContent(),/sigue encadenada/);
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'station-withdraw-confirm.png')});
 if(leave){
  await touch(p,yes);
  assert.equal(await chain.getAttribute('data-chain-state'),'taut');
  assert.deepEqual([await hp('coal'),await hp('mist'),await hp('captive')],vitals);
  assert.match(await p.locator('.encounter .turn').textContent(),/03/);
  assert.equal(await p.locator(withdraw).count(),0);
  await touch(p,'[data-go="ending"]');
  assert.match(await p.locator('.epilogue').textContent(),/Un asiento vacío.*Lumbre sigue encadenada/s);
  assert.doesNotMatch(await p.locator('.epilogue').textContent(),/cierre roto/);
 }else{
  await touch(p,cancel);
  assert.equal(await chain.getAttribute('data-chain-plan'),'loose');
  assert.match(await p.locator('[data-actor="0"] small').textContent(),/Lumbre · Tajo brasa/);
  assert.deepEqual([await hp('coal'),await hp('mist'),await hp('captive')],vitals);
  await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'loose');
  await order(p,'unhook',1);await order(p,'ward');await commit(p);
  assert.equal(await chain.getAttribute('data-chain-state'),'freed');
  assert.equal(await p.locator(withdraw).count(),0);
 }
 console.log('PASS real station withdrawal',leave?'leave alive without combat tick':'cancel then genuinely rescue');
}
async function stationInterpose(p){
  await intro(p,'drain');
  await order(p,'cut',1); await order(p,'anchor',0); await commit(p);
  await action(p,'guard'); await touch(p,'[data-cover="interpose"]');
  await order(p,'unhook',1);
  assert.match(await p.locator('[data-forecast="watch"]').textContent(),/Ascua intercepta.*−7/);
  assert.match(await p.locator('[data-forecast="captive"]').textContent(),/Liberar evita el ataque/);
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'interpose-station-plan.png')});
  await commit(p);
  assert.equal(await p.locator('[data-chain-state]').getAttribute('data-chain-state'),'freed');
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'11');
  assert.equal(await p.locator('[data-unit="mist"] .meter').getAttribute('value'),'34');
  await order(p,'guard'); await order(p,'mend',0); await commit(p);
  for(let i=0;i<2;i++){await order(p,'cut',0); await order(p,'anchor',0); await commit(p);}
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'8');
  assert.equal(await p.locator('[data-go="ending"]').count(),1);
  console.log('PASS Ascua intercepts Vigía while Bruma genuinely frees Lumbre.');
}
async function pierReassign(p,healthy){
 const pg='[data-go=pier]', lure='[data-go=pier-decoy]', adjust='[data-go=pier-postigo]', retry='[data-go=pier-retry]';
 const meter=p.locator('[data-grua] b'), lens=p.locator('[data-forecast=lantern]');
 const hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
 const focus=sel=>p.locator(sel).evaluate(el=>el===document.activeElement);
 if(healthy)await rescueGrounded(p);else await rescue(p);
 for(const el of ['[data-go=ending]','[data-destination=train]','[data-work=train]','[data-go=freight]','[data-knock=short]','[data-knock=long]'])await touch(p,el);
 await touch(p,healthy?lure:pg);
 async function firstTwo(reserve=false){
  assert.match(await p.locator('.encounter .eyebrow').textContent(),/Turno 01/i);
  assert.equal(await meter.textContent(),'0 / 3');
  assert.deepEqual([await hp('coal'),await hp('mist')],['36','44']);
  assert.ok(await p.locator('[data-commit]').isDisabled());
  assert.equal(await p.locator('[data-turn-review]').count(),0);
  if(healthy&&!reserve)assert.match(await lens.textContent(),/Lumbre desvía el haz/);
  else assert.doesNotMatch(await lens.textContent(),/Lumbre desvía el haz/);
  await order(p,'winch',reserve?0:undefined);await order(p,'ward');await commit(p);
  assert.equal(await meter.textContent(),'1 / 3');
  await order(p,'guard');await order(p,'winch',reserve?0:undefined);await commit(p);
  assert.equal(await meter.textContent(),'2 / 3');
 }
 async function lose(){
  await firstTwo();
  await action(p,'winch');assert.equal(await p.locator('[data-target="1"]').count(),0);
  await order(p,'anchor',0);await commit(p);
  assert.equal(await hp('coal'),'0');assert.equal(await meter.textContent(),'2 / 3');
  await order(p,'winch');await commit(p);
  assert.equal(await hp('mist'),'0');assert.equal(await meter.textContent(),'2 / 3');
  await touch(p,'[data-go=pier-end]');
  assert.match(await p.locator('h1').textContent(),/La grúa se atasca/);
  assert.equal(await focus(retry),true);
 }
 await lose();
 assert.equal(await p.locator(adjust).count(),1);
 await aboveFold(p,retry);
 if(!healthy){
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'pier-injured-no-reassign.png')});
  await touch(p,retry);assert.equal(await meter.textContent(),'0 / 3');
  await action(p,'winch');assert.equal(await p.locator('[data-target="1"]').count(),0);
  return;
 }
 await aboveFold(p,adjust);await aboveFold(p,'[data-go=restart]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'pier-defeat-reassign.png')});
 await touch(p,retry);
 // Direct retry still keeps the choice, even after a real wipe.
 await lose();
 const landscape=process.env.QA_PIER_LANDSCAPE==='1';
 if(landscape)await p.setViewportSize({width:568,height:320});
 await touch(p,adjust);
 assert.match(await p.locator('h1').textContent(),/Postigo/);
 assert.equal(await p.locator('.knock-track [data-lit=true]').count(),2);
 assert.equal(await p.locator('[data-knock]').count(),0);
 assert.match(await p.locator('[data-cargo]').textContent(),/Muelle 04.*cinta/s);
 assert.equal(await focus(pg),true);
 for(const sel of [pg,lure]){
  const r=await p.locator(sel).boundingBox();
  assert.ok(r.y>=0&&r.y+r.height<=(landscape?320:568),'Role must be on-screen: '+sel+' '+JSON.stringify(r));
 }
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'pier-reassign-open.png')});
 if(landscape){
  const r=await p.locator(pg).boundingBox();
  await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  await p.setViewportSize({width:320,height:568});
 }else await touch(p,pg);
 await firstTwo(true);
 await order(p,'winch',1);await order(p,'anchor',0);
 assert.match(await p.locator('[data-winch-preview]').textContent(),/Lumbre sostiene/);
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'pier-reassign-win.png')});
 await commit(p);
 assert.equal(await hp('coal'),'0');assert.equal(await hp('mist'),'6');
 assert.equal(await meter.textContent(),'3 / 3');
 await touch(p,'[data-go=pier-end]');
 assert.match(await p.locator('h1').textContent(),/Pasarela abajo/);
 assert.equal(await p.locator(adjust).count(),0);
 await cross(p,'train',false,true);
 console.log('PASS actual Muelle defeats at 2/3 with decoy, keep on direct retry, reopen and win with last-turn relief');
}
async function pierInterpose(p){
  const guard='[data-cover="guard"]', help='[data-cover="interpose"]', crane=p.locator('[data-grua] b');
  const hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
  await rescue(p);
  for(const s of ['[data-go="ending"]','[data-destination="train"]','[data-work="train"]','[data-go="freight"]',
    '[data-knock="short"]','[data-knock="long"]','[data-go="pier"]']) await touch(p,s);
  await action(p,'guard');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'interpose-menu.png')});
  assert.equal(await p.locator(help).count(),1,'When an aimed hit targets Bruma, covering herself is not Ascua’s only option.');
  await aboveFold(p,guard); await aboveFold(p,help);
  await touch(p,help);
  assert.match(await p.locator('[data-forecast="lantern"]').textContent(),/Ascua intercepta.*−7/);
  await touch(p,'[data-actor="0"]'); await order(p,'guard'); await order(p,'winch');
  assert.doesNotMatch(await p.locator('[data-forecast="lantern"]').textContent(),/intercepta/);
  await commit(p);
  assert.deepEqual([await hp('coal'),await hp('mist')],['27','30']);
  assert.equal(await crane.textContent(),'1 / 3');
  await order(p,'guard'); await order(p,'winch');
  assert.equal(await p.locator('[data-winch-preview]').getAttribute('data-winch-preview'),'risk');
  await touch(p,'[data-actor="0"]'); await action(p,'guard'); await touch(p,help);
  assert.match(await p.locator('[data-forecast="clamp"]').textContent(),/Ascua intercepta.*−10/);
  assert.match(await p.locator('[data-forecast="lantern"]').textContent(),/Ascua.*−5.*Bruma.*−10/);
  assert.equal(await p.locator('[data-winch-preview]').getAttribute('data-winch-preview'),'safe');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'interpose-plan.png')});
  await commit(p);
  assert.deepEqual([await hp('coal'),await hp('mist')],['12','20']);
  assert.equal(await crane.textContent(),'2 / 3');
  await order(p,'guard'); await order(p,'mend',0); await commit(p);
  await order(p,'guard'); await order(p,'winch'); await commit(p);
  assert.deepEqual([await hp('coal'),await hp('mist')],['3','6']);
  assert.equal(await crane.textContent(),'3 / 3');
  await touch(p,'[data-go="pier-end"]'); await cross(p,'train',false,true);
  console.log('PASS Muelle: guard preserved Ascua, later interception saved Bruma and the actual crank.');
}
async function firstKnockdown(p,cover){
  await intro(p,'signal');
  for(let turn=0;turn<2;turn++){
    await order(p,'cut',0); await order(p,'anchor',1); await commit(p);
  }
  const coal=p.locator('[data-unit="coal"]'), forecast=p.locator('[data-forecast="watch"]');
  assert.equal(await coal.locator('.meter').getAttribute('value'),'11');
  assert.equal(await forecast.locator('[data-forecast-fall="coal"]').count(),1,'Uncovered Knockout must be explicit before planning.');
  assert.match(await forecast.textContent(),/Ascua cae.*−11/);
  await order(p,'cut',0); await order(p,'anchor',1);
  assert.match(await forecast.textContent(),/Ascua cae.*−11/);
  assert.equal(await coal.locator('.meter').getAttribute('value'),'11','Preview never changes health.');
  await aboveFold(p,'[data-commit]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'forecast-lethal-320.png')});
  if(cover){
    await order(p,'ward');
    assert.equal(await forecast.locator('[data-forecast-fall]').count(),0);
    assert.match(await forecast.textContent(),/Ascua −7/);
    await aboveFold(p,'[data-commit]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'forecast-saved-320.png')});
  }
  await commit(p);
  assert.equal(await coal.locator('.meter').getAttribute('value'),cover?'4':'0');
  assert.equal(await coal.evaluate(el=>el.classList.contains('down')),!cover);
}
async function keyRescuePier(p) {
  const tabCounts=[];
  const fromFocus=selector=>p.evaluate(sel=>document.activeElement?.matches(sel),selector);
  async function key(sel){
    let n=0;
    for(;n<20&&!await fromFocus(sel);n++) await p.keyboard.press('Tab');
    assert.ok(n<20,'Tab cannot reach '+sel);
    tabCounts.push([sel,n]);
    await p.keyboard.press('Enter');
  }
  async function focus(sel, message){
    await p.waitForFunction(sel=>document.activeElement?.matches(sel),sel,{timeout:4000});
    assert.ok(await fromFocus(sel),message||sel);
  }
  async function orderK(id,t){
    await key('[data-skill="'+id+'"]');
    if(id==='guard'&&await p.locator('[data-cover="guard"]').count())await key('[data-cover="guard"]');
    if(t!=null){
      await focus('[data-target]:not([disabled])','A targeted skill must hand off to target selection');
      await key('[data-target="'+t+'"]');
    }
  }
  async function commitK(next){
    await key('[data-commit]');
    if(next)await focus(next);
    await p.waitForTimeout(110);
  }
  await p.evaluate(()=>{window.keyEvents=[];document.addEventListener('keydown',e=>{if(e.key==='Tab'||e.key==='Enter')window.keyEvents.push(e.isTrusted);},true);});
  await key('[data-go="yard"]'); await focus('[data-clue]');
  await key('[data-clue]'); await focus('[data-clue]');
  await key('[data-route="drain"]'); await focus('[data-skill="cut"]');
  await key('[data-skill="cut"]'); await focus('[data-target="0"]');
  await p.keyboard.press('Shift+Tab'); await focus('[data-back]');
  await key('[data-back]'); await focus('[data-skill="cut"]','Cancelling selection returns focus to the originating skill.');
  await key('[data-skill="cut"]'); await focus('[data-target="0"]');
  await p.setViewportSize({width:568,height:320});
  await focus('[data-target="0"]','Orientation change preserves the current target selector.');
  await key('[data-target="1"]'); await focus('[data-skill="anchor"]');
  const box=await p.locator('[data-skill="anchor"]').boundingBox();
  assert.ok(box&&box.y>=0&&box.y+box.height<=320,'Keyboard handoff must be visible after turning to landscape: '+JSON.stringify(box));
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'keyboard-landscape-anchor.png')});
  await p.setViewportSize({width:320,height:568});
  await orderK('anchor',0); await focus('[data-commit]');
  await commitK('[data-skill="cut"]');
  await orderK('unhook',1); await orderK('anchor',0); await focus('[data-commit]'); await commitK('[data-skill="cut"]');
  await orderK('cut',0); await orderK('anchor',0); await focus('[data-commit]'); await commitK('[data-go="ending"]');
  assert.equal(await p.locator('[data-go="ending"]').count(),1,'One Enter does not skip the finale after executing.');
  await key('[data-go="ending"]'); await focus('[data-destination="train"]');
  await key('[data-destination="train"]'); await key('[data-work="train"]'); await focus('[data-go="freight"]');
  await key('[data-go="freight"]'); await key('[data-read-knocks]'); await key('[data-knock="short"]'); await key('[data-knock="long"]');
  await focus('[data-go="pier"]'); await key('[data-go="pier"]');
  assert.match(await p.locator('h1').textContent(),/Muelle 04/);
  await orderK('winch',null); await focus('[data-skill="anchor"]');
  await orderK('ward',null); await focus('[data-commit]');
  await commitK('[data-skill="cut"]');
  assert.equal(await p.locator('[data-grua] b').textContent(),'1 / 3');
  assert.ok(await p.evaluate(()=>window.keyEvents.length>25&&window.keyEvents.every(Boolean)));
  const tabs=tabCounts.reduce((n,[,r])=>n+r,0)+1;
  assert.ok(tabs<45,'Keyboard navigation is still taking unnecessary Tab presses: '+tabs);
  console.log('PASS trusted Tab/Enter intro -> rescue -> freight -> first Muelle pull, '+tabs+' Tab presses; both orientations.');
}
async function lateKeys(p,radio) {
  const B='[data-go="', S='[data-skill="', T='[data-target="';
  const button=(prefix,id)=>prefix+id+'"]';
  const go=id=>button(B,id), skill=id=>button(S,id), target=id=>button(T,id);
  const registry=id=>'[data-registry="'+id+'"]';
  const lock=id=>'[data-lock-action="'+id+'"]';
  const lamp='[data-route-power="lamp"]', bridge='[data-route-power="bridge"]';
  const tabs=[];
  const focused=sel=>p.evaluate(s=>document.activeElement?.matches(s),sel);
  async function key(sel){
    let n=0;
    for(;n<25&&!await focused(sel);n++) await p.keyboard.press('Tab');
    assert.ok(n<25,'Keyboard could not reach '+sel);
    tabs.push(n);
    await p.keyboard.press('Enter');
  }
  async function check(sel){
    assert.ok(await focused(sel),'Focus is not on '+sel);
    const rect=await p.locator(sel).boundingBox(), height=p.viewportSize().height;
    assert.ok(rect&&rect.y>=-1&&rect.y+rect.height<=height+1,'Focused '+sel+' is outside '+height+'px: '+JSON.stringify(rect));
  }
  async function orderK(id,t){
    await key(skill(id));
    if(id==='guard'&&await p.locator('[data-cover="guard"]').count())await key('[data-cover="guard"]');
    if(t!=null)await key(target(t));
  }
  async function commitK(){
    await key('[data-commit]');
    await p.waitForFunction(()=>!document.querySelector('[data-commit]')||!!document.querySelector('.orders button[data-actor]:not([disabled])'),{},{timeout:2000});
  }
  await rescue(p);
  for(const s of [go('ending'),'[data-destination="train"]','[data-work="train"]',go('freight'),
    '[data-read-knocks]','[data-knock="short"]','[data-knock="long"]',go('pier')]) await touch(p,s);
  await order(p,'winch'); await order(p,'ward'); await commit(p);
  await order(p,'guard'); await order(p,'winch'); await commit(p);
  assert.equal(await p.locator('[data-grua] b').textContent(),'2 / 3');
  await p.evaluate(()=>{window.lateKeyEvents=[];document.addEventListener('keydown',e=>{if(e.key==='Tab'||e.key==='Enter')window.lateKeyEvents.push(e.isTrusted);},true);});
  await p.setViewportSize({width:568,height:320});
  await orderK('winch'); await orderK('ward');
  assert.equal(await p.locator('[data-winch-preview]').getAttribute('data-winch-preview'),'safe');
  await commitK();
  assert.equal(await p.locator('[data-grua] b').textContent(),'3 / 3');
  await check(go('pier-end')); await key(go('pier-end')); await check(go('crossing'));
  await key(go('crossing')); await check('[data-use-crossing]'); await key('[data-use-crossing]');
  await check('[data-voyage="special"]'); await key('[data-voyage="special"]');
  await check(go('refuge')); await key(go('refuge')); await check('[data-guide="coal"]');
  await key('[data-guide="captive"]'); await key('[data-watch-talent]');
  await key('[data-watch-tile="1"]'); await key('[data-watch-tile="2"]');
  await check(go('beacon')); await key(go('beacon')); await check(lamp);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'keyboard-late-beacon.png')});
  if(radio){
    await key(bridge); await check('[data-beacon-retry]');
    await key('[data-beacon-retry]'); await check(lamp);
  }
  await key(lamp); await check(lamp);
  await key(radio?bridge:lamp);
  assert.equal(await p.locator('[data-beacon-result]').getAttribute('data-beacon-result'),radio?'reply':'silent');
  await check(go('shore')); await key(go('shore'));
  const shore='[data-shore="'+(radio?'east':'boat')+'"]';
  await check(shore); await key(shore);
  if(radio){
    await orderK('echo',0); await orderK('anchor',1); await commitK();
    await orderK('cut',0); await orderK('anchor',1); await commitK();
  }else{
    await orderK('cut',1); await orderK('anchor',1); await commitK();
    await orderK('moor',0); await orderK('anchor',0); await commitK();
    await orderK('cut',1); await orderK('anchor',0); await commitK();
  }
  await orderK('cut',0); await orderK('anchor',0); await commitK();
  await check(go('shore-end')); await key(go('shore-end')); await check('[data-tape-play]');
  await key('[data-tape-play]'); await check('[data-tape-choice="publish"]'); await key('[data-tape-choice="keep"]');
  await check('[data-tape-replay]'); await key('[data-tape-replay]'); await check('[data-tape-replay]'); await key('[data-tape-replay]');
  await key(go('registry')); await check(registry('copy'));
  assert.equal(await p.locator(registry('tablet')).count(),radio?0:1);
  if(radio)await key(registry('copy'));
  else{
    await key(registry('tablet')); await check(registry('take')); await key(registry('take'));
  }
  await check(go('lock')); await key(go('lock')); await check(lock('raise'));
  if(radio){
    await key(lock('raise')); await check(lock('cross-low')); await key(lock('cross-low'));
    assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),'swept');
    await check('[data-lock-retry]'); await key('[data-lock-retry]');
    await key(lock('raise')); await key(lock('drain')); await check(lock('cross-low')); await key(lock('cross-low'));
  }else{
    await key(lock('bridge')); await check(lock('cross-high')); await key(lock('cross-high'));
  }
  assert.equal(await p.locator('[data-lock-result]').getAttribute('data-lock-result'),radio?'low':'high');
  await check('[data-bank-partner="mist"]');
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'keyboard-late-'+(radio?'low':'high')+'.png')});
  await key('[data-bank-partner="mist"]');
  const side=radio?0:1;
  await orderK('cut',side); await orderK('ward'); await commitK();
  await orderK('escort',side); await orderK('anchor',side); await commitK();
  await key(go('bank-end')); await check('[data-bank-escape] h1');
  assert.equal(await p.locator('[data-bank-escape]').getAttribute('data-bank-escape'),String(side));
  await p.keyboard.press('Tab'); await check(go('crate'));
  await p.keyboard.press('Tab'); await check(go('restart'));
  assert.ok(await p.evaluate(()=>window.lateKeyEvents.length>40&&window.lateKeyEvents.every(Boolean)));
  console.log('PASS '+(radio?'radio/low':'silent/high')+' decisive crank and later keyboard traversal; '+(tabs.reduce((a,b)=>a+b,0)+1)+' Tab; every tracked focus visible.');
}
async function arenaTouch(p,normalMotion=false){
  async function hit(id){
    const sprite=p.locator('[data-unit="'+id+'"] .sprite');
    assert.ok(await sprite.evaluate(async i=>{await i.decode();return i.naturalWidth>0;}));
    const box=await sprite.boundingBox(), viewport=p.viewportSize();
    const x=box.x+box.width/2, y=box.y+box.height/2;
    assert.ok(x>=0&&x<viewport.width&&y>=0&&y<viewport.height,id+' center must be physically visible');
    await p.touchscreen.tap(x,y);
  }
  await intro(p,'drain');
  await p.evaluate(()=>{window.arenaTouches=[];document.addEventListener('touchend',e=>window.arenaTouches.push(e.isTrusted));});
  await hit('captive');
  assert.match(await p.locator('[data-commit]').textContent(),/0 \/ 2/,'A creature does nothing when no skill is pending.');
  await action(p,'cut');
  await hit('mist');
  assert.equal(await p.locator('[data-target]').count(),2,'Tapping an ally is not a valid attack order.');
  await p.setViewportSize({width:568,height:320});
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'arena-target-landscape.png')});
  await hit('captive');
  assert.equal(await p.locator('[data-target]').count(),0,'The physical Lumbre tap assigns the attack while keeping its card available as an alternative.');
  await p.setViewportSize({width:320,height:568});
  assert.match(await p.locator('[data-commit]').textContent(),/1 \/ 2/);
  assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'27','An order preview never changes actual HP.');
  await order(p,'anchor',0);
  if(normalMotion){
    await touch(p,'[data-commit]');
    assert.ok(await p.locator('.figurine.effect').count()>0,'Tap the field while the turn is still animating.');
    await hit('captive');
    assert.equal(await p.locator('[data-arena-target]').count(),0);
    assert.match(await p.locator('[data-commit]').textContent(),/0 \/ 2/);
    await p.waitForFunction(()=>!!document.querySelector('.orders button[data-actor]:not([disabled])'),{},{timeout:3000});
  }else await commit(p);
  assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'12');

  await action(p,'unhook');
  assert.equal(await p.locator('[data-arena-target]').count(),1,'Only the creature with an available rescue can be tapped.');
  await hit('watch');
  assert.equal(await p.locator('[data-target]').count(),2);
  await hit('captive');
  assert.equal(await p.locator('[data-target]').count(),0);
  await action(p,'mend');
  assert.equal(await p.locator('[data-unit="watch"][data-arena-target]').count(),0,'Healing can never target a rival.');
  await hit('coal');
  assert.equal(await p.locator('[data-target]').count(),0);
  assert.match(await p.locator('[data-commit]').textContent(),/2 \/ 2/);
  await commit(p);
  assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
  assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'32');
  assert.equal(await p.locator('[data-arena-target]').count(),0);
  assert.ok(await p.evaluate(()=>window.arenaTouches.length>=6&&window.arenaTouches.every(Boolean)));
  console.log('PASS trusted direct arena touches: valid enemy after rotate, invalid ally/watch ignored, real rescue and 14 PV heal; fallback cards unchanged.');
}
async function reviewDuringFeedback(p,pier){
  if(pier){
    await rescue(p);
    for(const s of ['[data-go="ending"]','[data-destination="train"]','[data-work="train"]','[data-go="freight"]',
      '[data-knock="short"]','[data-knock="long"]','[data-go="pier"]']) await touch(p,s);
    await order(p,'winch'); await order(p,'ward');
  }else{
    await intro(p,'drain');
    await order(p,'cut',1); await order(p,'anchor',0);
  }
  await p.evaluate(()=>{
    window.reviewTimes=[];
    document.addEventListener('click',e=>{
      if(e.target.closest('[data-commit],[data-review-turn]'))window.reviewTimes.push([performance.now(),e.isTrusted]);
    },true);
  });
  const button=p.locator('[data-review-turn]'), details=p.locator('[data-turn-review]');
  await touch(p,'[data-commit]');
  assert.ok(await p.locator('.figurine.effect').count()>0,'Tap while normal-motion feedback is playing.');
  const r=await button.boundingBox();
  assert.ok(r.y>=0&&r.y+r.height<=568);
  await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  assert.equal(await details.getAttribute('open'),'','The recap opened while feedback was playing.');
  const [turn,review]=await p.evaluate(()=>window.reviewTimes);
  assert.ok(review[1]&&turn[1]&&review[0]-turn[0]<470,'Only real inputs before the animation timeout count.');
  const events=await p.locator('[data-review-events] li').allTextContents();
  assert.ok(events.length>2);
  const focused=await button.evaluate(el=>el===document.activeElement);
  await p.waitForFunction(()=>!document.querySelector('.figurine.effect')&&!!document.querySelector('[data-actor]:not([disabled])'),{},{timeout:2000});
  assert.equal(await details.getAttribute('open'),'','Finishing feedback must not close a recap that the player is reading.');
  assert.deepEqual(await p.locator('[data-review-events] li').allTextContents(),events);
  assert.equal(await button.evaluate(el=>el===document.activeElement),focused);
  if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'review-after-timer-'+(pier?'pier':'station')+'.png')});
  if(focused) await p.keyboard.press('Enter'); else await touch(p,'[data-review-turn]');
  assert.equal(await details.getAttribute('open'),null);
  await order(p,pier?'winch':'unhook',pier?undefined:1);
  assert.match(await p.locator('[data-commit]').textContent(),/1 \/ 2/);
  console.log('PASS actual recap survives feedback and next order at '+(pier?'Muelle':'Vía de carga')+'; tap '+Math.round(review[0]-turn[0])+' ms after commit.');
}
async function decisiveTouch(p){
  await intro(p,'drain');
  await order(p,'cut',1); await order(p,'anchor',0); await touch(p,'[data-commit]');
  assert.ok(await p.locator('[data-commit]').isDisabled(),'Ordinary turns cannot be committed twice during feedback.');
  await p.waitForFunction(()=>!!document.querySelector('[data-actor]:not([disabled])'),{},{timeout:3000});
  await order(p,'unhook',1); await order(p,'anchor',0); await commit(p);
  await order(p,'cut',0); await order(p,'anchor',0);
  await p.evaluate(()=>{
    window.turnTouchTimes=[];
    document.addEventListener('click',event=>{
      if(event.target.closest('[data-commit],[data-go="ending"]')){
        window.turnTouchTimes.push({stamp:performance.now(),trusted:event.isTrusted});
      }
    },true);
  });
  await touch(p,'[data-commit]');
  assert.ok(await p.locator('.figurine.effect').count()>0,'The decisive turn is still animating.');
  await touch(p,'[data-go="ending"]');
  assert.equal(await p.locator('.epilogue h1').count(),1,'A visible Continue must accept the first tap while hit feedback plays.');
  assert.match(await p.locator('.epilogue h1').textContent(),/Dos golpes/);
  const [turn,next]=await p.evaluate(()=>window.turnTouchTimes);
  assert.ok(turn.trusted&&next.trusted,'The interactions must be real browser taps.');
  assert.ok(next.stamp-turn.stamp<470,'Continuation was tapped before the original feedback timeout.');
  assert.equal(await p.locator('[data-destination="train"]').evaluate(el=>el===document.activeElement),true);
  await touch(p,'[data-destination="station"]');
  await p.waitForTimeout(600);
  assert.equal(await p.locator('[data-destination="station"]').getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('[data-destination="station"]').evaluate(el=>el===document.activeElement),true,'The old turn animation must not redraw the next scene.');
  console.log('PASS normal-motion decisive touch: first trusted tap at '+Math.round(next.stamp-turn.stamp)+' ms advances and retains next-scene selection/focus after the 470 ms timeout.');
}

async function protectHeader(p){
 const home='.mast #game-home', gate='[data-go="yard"]', clue='[data-clue]';
 const button=p.locator(home);
 const restart=p.getByRole('dialog',{name:'¿Volver a la estación?'});
 const cancel=p.getByRole('button',{name:'Seguir jugando'});
 const original=p.url();
 assert.equal(await button.count(),1);
 const homeBox=await button.boundingBox();
 assert.ok(homeBox.height>=44&&homeBox.y>=0&&homeBox.y+homeBox.height<=45);
 await p.keyboard.press('Tab');
 assert.equal(await button.evaluate(el=>el===document.activeElement&&el.matches(':focus-visible')),true);
 assert.equal(await button.evaluate(el=>getComputedStyle(el).outlineOffset),'-2px');
 await p.keyboard.press('Enter');
 assert.equal(await restart.count(),0);
 await button.tap();
 assert.equal(p.url(),original);
 assert.equal(await restart.count(),0,'No progress to lose from the title.');
 await touch(p,gate); await button.tap();
 assert.equal(await restart.count(),0,'An unread yard can be left without a confirmation.');
 assert.equal(await p.locator(gate).count(),1);
 await touch(p,gate);await touch(p,clue);
 const clueOpen=await p.locator(clue).getAttribute('aria-pressed');
 assert.equal(clueOpen,'true');
 await button.tap();
 assert.equal(await restart.count(),1);
 assert.equal(await cancel.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Escape');
 assert.equal(await restart.count(),0);
 assert.equal(await button.evaluate(el=>el===document.activeElement),true);
 assert.equal(await p.locator(clue).getAttribute('aria-pressed'),clueOpen);
 await touch(p,'[data-route="drain"]');await order(p,'cut',1);await action(p,'anchor');
 assert.equal(await p.locator('[data-target]').count(),2);
 const queued=p.locator('[data-actor="0"] small');
 assert.match(await queued.textContent(),/Tajo/);
 await button.tap();
 assert.equal(await restart.count(),1);
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'mast-confirm-320.png')});
 await cancel.tap();
 assert.equal(await restart.count(),0);
 assert.equal(p.url(),original);
 assert.equal(await button.evaluate(el=>el===document.activeElement),true);
 assert.match(await queued.textContent(),/Tajo/);
 assert.equal(await p.locator('[data-target]').count(),2);
 await p.keyboard.press('Enter');
 assert.equal(await restart.count(),1);
 await p.getByRole('button',{name:'Abandonar partida'}).tap();
 assert.equal(p.url(),original); assert.equal(await p.locator(gate).count(),1);
 assert.equal(await p.locator(gate).evaluate(el=>el===document.activeElement),true);
 await touch(p,gate);
 assert.equal(await p.locator(clue).getAttribute('aria-pressed'),'false');
 await touch(p,'[data-route="signal"]');
 assert.equal(await p.locator('[data-target]').count(),0);
 assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'34');
 assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
 assert.ok(await p.locator('[data-commit]').isDisabled());
 assert.doesNotMatch(await p.locator('[data-actor="0"] small').textContent(),/Tajo/);
 console.log('PASS header safely restarts on confirmation, keeps clue/pending/queued orders on cancel',original);
}

async function restartDuringFeedback(p){
 await intro(p,'drain');
 await order(p,'cut',1);await order(p,'anchor',0);
 const coords=async locator=>{
   const box=await locator.boundingBox(); assert.ok(box);
   return [box.x+box.width/2,box.y+box.height/2];
 };
 const execute=await coords(p.locator('[data-commit]')), home=await coords(p.locator('#game-home'));
 await p.evaluate(()=>{
   window.restartDuringActiveFeedback=[];
   document.addEventListener('click',event=>{
     if(event.target.closest('[data-commit],#game-home,[data-restart-confirm]')){
       window.restartDuringActiveFeedback.push({time:performance.now(),trusted:event.isTrusted,
         busy:document.querySelector('[data-commit]')?.textContent.includes('En curso')});
     }
   },true);
 });
 await p.touchscreen.tap(...execute);
 await p.touchscreen.tap(...home);
 const modal=p.getByRole('dialog',{name:'¿Volver a la estación?'});
 assert.equal(await modal.count(),1);
 await p.touchscreen.tap(...await coords(p.getByRole('button',{name:'Abandonar partida'})));
 const seen=await p.evaluate(()=>window.restartDuringActiveFeedback);
 assert.equal(seen.length,3);
 assert.ok(seen.every(e=>e.trusted)&&seen[1].busy);
 assert.ok(seen[2].busy&&seen[2].time-seen[0].time<470,'The actual confirmation landed inside the feedback interval.');
 await p.waitForTimeout(540);
 assert.equal(await p.locator('[data-go="yard"]').count(),1);
 assert.equal(await p.locator('[data-go="yard"]').evaluate(el=>el===document.activeElement),true);
 await intro(p,'signal');
 assert.equal(await p.locator('[data-target]').count(),0);
 assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'36');
 assert.ok(await p.locator('[data-commit]').isDisabled());
 console.log('PASS native restart during feedback returns to a clean title and fresh fight');
}

async function chainFromFirstOrders(p,route){
 const cabin=route==='signal';
 await intro(p,route);
 await order(p,'cut',cabin?0:1);
 if(cabin)await order(p,'ground');
 const help=p.locator('[data-skill="unhook"] small'), chain=p.locator('[data-chain-plan="loose"]');
 assert.equal(await chain.count(),1);
 assert.ok(await p.locator('[data-skill="unhook"]').isDisabled());
 const cue=p.locator('[data-chain-role]');
 assert.equal(await cue.count(),1);
 assert.match(await cue.textContent(),cabin?/Bruma.*tras ejecutar/:/Ascua.*tras ejecutar/);
 assert.match(await help.textContent(),/no en este turno/i);
 if(!cabin){
   await touch(p,'[data-actor="0"]'); await action(p,'cut');
   assert.equal(await cue.count(),0,'An unfinished replacement order no longer predicts an opening.');
   await target(p,1); assert.match(await cue.textContent(),/Ascua.*tras ejecutar/);
 }
 await aboveFold(p,'[data-commit]');
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'chain-open-'+route+'.png')});
 if(!cabin)await order(p,'anchor',0);
 await commit(p);
 assert.equal(await p.locator('[data-chain-state="loose"]').count(),1);
 await touch(p,'[data-actor="1"]');
 await order(p,'unhook',1);
 assert.match(await p.locator('[data-chain-role]').textContent(),/Bruma.*libera antes/);
 assert.match(await p.locator('[data-forecast="captive"]').textContent(),/evita el ataque/);
 if(!cabin){
   assert.ok(await p.locator('[data-skill="unhook"]').isDisabled(),'A second release is not a useful order.');
   assert.match(await p.locator('[data-skill="unhook"]').textContent(),/Ya libera Bruma/);
   if(process.env.QA_OPENING_RELEASE==='ascua'){
     await touch(p,'[data-actor="1"]');await order(p,'ward');
     await touch(p,'[data-actor="0"]');await order(p,'unhook',1);
     assert.match(await cue.textContent(),/Ascua.*libera antes/);
     await touch(p,'[data-actor="1"]');
     assert.ok(await p.locator('[data-skill="unhook"]').isDisabled());
     assert.match(await p.locator('[data-skill="unhook"]').textContent(),/Ya libera Ascua/);
   }else if(process.env.QA_OPENING_RELEASE==='bruma'){
     await action(p,'guard');await touch(p,'[data-cover="interpose"]');
     assert.match(await p.locator('[data-forecast="watch"]').textContent(),/Ascua intercepta.*−7/);
   }
   if(process.env.QA_OPENING_RELEASE){
     await aboveFold(p,'[data-commit]');await commit(p);
     assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
     const hp=id=>p.locator('[data-unit="'+id+'"] .meter').getAttribute('value');
     assert.deepEqual([await hp('coal'),await hp('mist')],process.env.QA_OPENING_RELEASE==='ascua'?['18','27']:['11','34']);
     console.log('PASS distinct protected release order',process.env.QA_OPENING_RELEASE);
     return;
   }
 }
 if(process.env.QA_OUT)await p.screenshot({path:path.join(process.env.QA_OUT,'chain-release-'+route+'.png')});
 await order(p,'cut',0);
 await commit(p);
 assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
 assert.equal(await p.locator('[data-unit="coal"] .meter').getAttribute('value'),'18');
 console.log('PASS',route,'actor opening after execution; real Bruma release before attack');
}

(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const wk=await webkit.launch();
  const out=process.env.QA_OUT||'/tmp/marea-ciega-proof';
  await fs.mkdir(out,{recursive:true});
  try {
    const normal=await wk.newContext({...devices['iPhone 13'], viewport:{width:320,height:568},
      screen:{width:320,height:568}, deviceScaleFactor:1, reducedMotion:'no-preference'});
    const moving=await normal.newPage(); await moving.goto(url());
    await arenaTouch(moving,true); await moving.reload();
    await decisiveTouch(moving);
    await moving.reload(); await restartDuringFeedback(moving);
    await moving.reload(); await reviewDuringFeedback(moving,false);
    await moving.reload(); await reviewDuringFeedback(moving,true);
    await moving.reload(); await practiceRun(moving);
    await normal.close();

    const keyboard=await wk.newContext({...devices['iPhone 13'], viewport:{width:320,height:568},
      screen:{width:320,height:568}, deviceScaleFactor:1, reducedMotion:'reduce'});
    const keys=await keyboard.newPage();
    await keys.goto(url()); await openingPreflight(keys,true);
    await keys.reload(); await keyRescuePier(keys);
    await keys.reload(); await lateKeys(keys,false);
    await keys.setViewportSize({width:320,height:568}); await keys.reload(); await lateKeys(keys,true);
    await keyboard.close();

    const testCabin=await wk.newContext({...devices['iPhone 13'], viewport:{width:320,height:568},
      screen:{width:320,height:568}, deviceScaleFactor:1, reducedMotion:'reduce'});
    const cabinPage=await testCabin.newPage(); await cabinPage.goto(url());
    await rescueConflict(cabinPage,'drain'); await cabinPage.reload();
    await rescueConflict(cabinPage,'signal',true); await cabinPage.reload();
    await chainFromFirstOrders(cabinPage,'drain');
    await cabinPage.reload(); await chainFromFirstOrders(cabinPage,'signal');
    await cabinPage.reload();
    await protectHeader(cabinPage); await cabinPage.reload();
    await intro(cabinPage,'drain');await order(cabinPage,'cut',1);await order(cabinPage,'anchor',0);await commit(cabinPage);
    await inspectTurn(cabinPage,'station');
    await cabinPage.reload(); await openingPreflight(cabinPage);
    await cabinPage.reload(); await firstKnockdown(cabinPage,false);
    await cabinPage.reload(); await firstKnockdown(cabinPage,true);
    if(process.env.QA_PIER_REASSIGN){
      await cabinPage.reload(); await pierReassign(cabinPage,true);
      await cabinPage.reload(); await pierReassign(cabinPage,false);
    }
    await cabinPage.reload(); await stationRematch(cabinPage,'signal',false);
    await cabinPage.reload(); await stationRematch(cabinPage,'drain',true);
    await cabinPage.reload(); await freightRotate(cabinPage,true,true);
    await cabinPage.reload(); await plannedTargets(cabinPage);
    await cabinPage.reload(); await drainWiring(cabinPage,'cover');
    await cabinPage.reload(); await stationWithdrawal(cabinPage,false);
    if(process.env.QA_CABIN_INJURY){
      await cabinPage.reload(); await cabinInjury(cabinPage,process.env.QA_CABIN_INJURY==='hurt');
    }
    await cabinPage.reload(); await stationInterpose(cabinPage);
    await cabinPage.reload(); await rescueGrounded(cabinPage);
    process.env.QA_BOX='keep';
    await ending(cabinPage,/Dos golpes/,'train',true,'handoff');
    delete process.env.QA_BOX;
    await rescueGrounded(cabinPage);
    await ending(cabinPage,/Dos golpes/,'train',true,'decoy');
    await testCabin.close();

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
    await order(p,'cut',1);
    assert.equal(await p.locator('[data-chain-plan="loose"]').textContent(),'Cedería');
    assert.equal(await p.locator('[data-chain-link]').getAttribute('data-chain-link'),'taut');
    await order(p,'anchor',0); await commit(p);
    assert.match(await p.locator('[data-unit="captive"] .unit-tag').textContent(),/12 \/ 34/);
    const chain=p.locator('[data-unit="captive"] [data-chain-state]');
    assert.equal(await chain.count(),1,'The actual rescue window needs a cue on Lumbre, not just a newly enabled action.');
    assert.equal(await chain.getAttribute('data-chain-state'),'loose');
    assert.match(await chain.textContent(),/Cierre cede/);
    const link=p.locator('[data-chain-link]');
    assert.equal(await link.getAttribute('data-chain-link'),'loose');
    await order(p,'cut',1);
    assert.equal(await chain.getAttribute('data-chain-state'),'loose');
    assert.equal(await chain.getAttribute('data-chain-plan'),'down');
    assert.match(await chain.textContent(),/Caería/);
    assert.equal(await p.locator('[data-unit="captive"] .meter').getAttribute('value'),'12');
    assert.equal(await link.getAttribute('data-chain-link'),'loose','Queuing a hit cannot physically break the chain.');
    assert.ok(await p.locator('.battle-message').evaluate(el=>getComputedStyle(el).textOverflow==='ellipsis'&&el.scrollHeight<=el.clientHeight),'Compact result uses a single full log line, with ellipsis rather than a clipped second line.');
    await aboveFold(p,'[data-commit]');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'lumbre-risk-320.png')});
    await touch(p,'[data-actor="0"]'); await action(p,'unhook');
    assert.equal(await chain.getAttribute('data-chain-plan'),null,'The unchosen target suspends the obsolete lethal order.');
    await target(p,1);
    assert.equal(await chain.getAttribute('data-chain-plan'),'freed');
    assert.match(await chain.textContent(),/Quedaría libre/);
    assert.ok(await chain.evaluate(el=>el.scrollWidth<=el.clientWidth),'The rescue prediction must fit inside the compact creature tag.');
    assert.equal(await link.getAttribute('data-chain-link'),'loose');
    if(process.env.QA_OUT) await p.screenshot({path:path.join(process.env.QA_OUT,'lumbre-rescue-plan-320.png')});
    assert.match(await p.locator('[data-forecast="captive"]').textContent(),/Liberar evita el ataque/);
    assert.equal(await p.locator('[data-unit="captive"].freed').count(),0);
    await order(p,'anchor',0);
    await touch(p,'[data-actor="1"]'); await action(p,'anchor');
    assert.ok(await p.locator('[data-commit]').isDisabled(),'Do not use the older order while choosing a replacement target.');
    await target(p,0); await commit(p);
    assert.equal(await p.locator('[data-unit="captive"].freed').count(),1);
    assert.equal(await chain.getAttribute('data-chain-state'),'freed');
    assert.equal(await p.locator('[data-chain-link]').count(),0);
    await order(p,'cut',0); await order(p,'anchor',0); await commit(p);
    await p.screenshot({path:path.join(out,'rescued-320.png')});
    await ending(p,/Dos golpes/,'train',true);
    await empty(p);
    process.env.QA_BOX='release';
    await ending(p,/Un asiento vacío/,'station');
    delete process.env.QA_BOX;
    await rescue(p);
    await ending(p,/Dos golpes/,'station',true);
    await empty(p);
    await ending(p,/Un asiento vacío/,'train');

    await intro(p,'signal');
    for(let i=0;i<5;i++){
      if(await p.locator('[data-actor="0"]').isEnabled()) await order(p,'cut',1);
      await order(p,'anchor',0); await commit(p);
    }
    assert.equal(await p.locator('[data-unit="coal"].down').count(),1);
    assert.equal(await p.locator('[data-unit="mist"].up').count(),1);
    await ending(p,/Un asiento vacío/,'station',false,'protect','customs','Bruma');

    await stationDefeat(p,'signal');
    await ending(p,/La puerta no se abre/);
    await rescue(p);
    await ending(p,/Dos golpes/,'train',true,'clear');
    await rescue(p);
    await ending(p,/Dos golpes/,'train',true,'exposed');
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
    await rescueGrounded(local);
    await ending(local,/Dos golpes/,'train',true,'handoff');
    await rescue(local);
    await ending(local,/Dos golpes/,'station',true,'protect','customs');
    await empty(local);
    await ending(local,/Un asiento vacío/,'station',false,'protect','canal');
    assert.deepEqual(offlineRequests.filter(x=>/^https?:/.test(x)),[]);
    assert.deepEqual(offlineErrors,[]);
    console.log('PASS WebKit touch emulation 320×568: both station routes with both histories and Bruma as sole survivor, freight puzzle, pier after clear and under fire, defeat, restart, opt-in audio, zero storage; all three signed crossings, exact offline through both branches (zero HTTP requests).');
  } finally {await wk.close();server.close();}
})().catch(err=>{console.error(err); server.close(); process.exitCode=1;});
