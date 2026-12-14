const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../combat.js');
const {start, play, intentions, can, result} = game;

test('two distinct approach routes alter the first battle mechanically', () => {
  const drain = start('drain'), signal = start('signal');
  assert.equal(drain.allies.length, 2);
  assert.equal(drain.foes.length, 2);
  assert.ok(drain.foes[1].hp < signal.foes[1].hp);
  assert.ok(signal.allies[1].focus > drain.allies[1].focus);
  assert.equal(intentions(signal).length, 2);
});
test('guard blocks a forecast; damage and medics resolve in explicit order', () => {
  const a = start('signal'), b = start('signal');
  play(a,[{id:'cut',target:0},{id:'anchor',target:0}]);
  play(b,[{id:'guard'},{id:'ward'}]);
  assert.ok(b.allies[0].hp > a.allies[0].hp);
  assert.ok(b.allies[1].hp > a.allies[1].hp);
  assert.equal(a.turn, 2);
  assert.equal(b.turn, 2);
  assert.ok(a.foes[0].hp<a.foes[0].max);
});
test('invalid or partial plan is atomic, cannot free a creature at full tension', () => {
  const s=start('signal'), clone=JSON.stringify(s);
  assert.equal(can(s,0,'unhook',1),false);
  assert.equal(play(s,[{id:'unhook',target:1},{id:'ward'}]),false);
  assert.equal(play(s,[{id:'guard'}]),false);
  assert.equal(JSON.stringify(s),clone);
});
test('opening the lock costs an action and creature is gone before it can hit', () => {
  const s=start('drain');
  play(s,[{id:'cut',target:1},{id:'anchor',target:0}]);
  assert.equal(can(s,0,'unhook',1),true);
  play(s,[{id:'unhook',target:1},{id:'anchor',target:0}]);
  assert.equal(s.foes[1].state,'freed');
  assert.equal(s.foes[0].hp,26);
  while (result(s)===null) play(s,[{id:'cut',target:0},{id:'anchor',target:0}]);
  assert.equal(result(s),'rescue');
});
test('choosing brute force wins without rescue; no substitution at an invalid target', () => {
  const s=start('signal');
  play(s,[{id:'cut',target:1},{id:'anchor',target:1}]);
  play(s,[{id:'cut',target:1},{id:'anchor',target:0}]);
  assert.equal(s.foes[1].state,'down');
  assert.equal(can(s,0,'unhook',1),false);
  while (result(s)===null) play(s,s.allies.map(x=>x.hp>0?{id:x.id==='coal'?'cut':'anchor',target:0}:null));
  assert.equal(result(s),'empty');
});
test('trying to wait forever can lose and reset; focus governs support', () => {
  const s=start('signal');
  for(let i=0;i<18 && result(s)===null;i++) play(s,s.allies.map((x,j)=>x.hp>0?{id:j?(x.focus>=2?'ward':'anchor'):'guard',target:0}:null));
  assert.equal(result(s),'defeat');
  assert.equal(start('signal').turn,1);
});
test('Bruma can spend pulses to heal a real ally before forecast damage', () => {
  const heal=start('signal'), strike=start('signal');
  for(const s of [heal,strike]) play(s,[{id:'cut',target:0},{id:'anchor',target:0}]);
  const before=heal.allies[0].hp;
  assert.ok(can(heal,1,'mend',0));
  assert.ok(play(heal,[{id:'guard'},{id:'mend',target:0}]));
  assert.ok(play(strike,[{id:'guard'},{id:'anchor',target:0}]));
  assert.equal(heal.allies[0].hp,strike.allies[0].hp+14);
  assert.ok(heal.allies[0].hp>before);
  assert.ok(heal.events.some(e=>e.kind==='heal'&&e.target==='coal'&&e.amount===14));
  assert.equal(heal.allies[1].focus,2);
});

test('partial cover predicts both enemies without playing the turn', () => {
  const s=start('drain'), prior=JSON.stringify(s);
  const a=game.preview(s,[{id:'guard'},null]);
  assert.deepEqual(a.map(x=>x.hits),[[{target:0,loss:5},{target:1,loss:10}],[{target:0,loss:4}]]);
  assert.equal(JSON.stringify(s),prior);
  play(s,[{id:'guard'},{id:'anchor',target:0}]);
  assert.deepEqual(s.allies.map(x=>x.hp),[27,34]);
});

test('plan can avert an attack by rescue, but never changes the creature before execution', () => {
  const s=start('drain');
  play(s,[{id:'cut',target:1},{id:'anchor',target:0}]);
  const prior=JSON.stringify(s);
  const a=game.preview(s,[{id:'unhook',target:1},null]);
  assert.equal(a[1].interrupted,'freed');
  assert.deepEqual(a[1].hits,[]);
  assert.equal(JSON.stringify(s),prior);
  assert.equal(s.foes[1].state,'up');
});

test('two converging hits preview the cancelled foe action, matching the played turn', () => {
  const s=start('signal'), attack=[{id:'cut',target:0},{id:'anchor',target:0}];
  play(s,attack);
  const a=game.preview(s,attack);
  assert.equal(a[0].interrupted,'down');
  assert.deepEqual(a[0].hits,[]);
  assert.equal(s.foes[0].hp,22);
  play(s,attack);
  assert.equal(s.foes[0].state,'down');
  assert.ok(!s.events.some(e=>e.actor==='watch'));
  assert.deepEqual(s.events.filter(e=>!e.ally&&e.kind==='attack').map(e=>e.amount),a[1].hits.map(h=>h.loss));
});

test('the pier requires three protected crane pulls against two new enemies', () => {
  assert.equal(typeof game.startPier,'function','the train opens a second encounter');
  const s=game.startPier(false), rescued=game.startPier(true);
  assert.deepEqual(s.foes.map(x=>x.id),['clamp','lantern']);
  assert.equal(rescued.allies[1].focus,s.allies[1].focus+1);
  assert.equal(can(s,0,'unhook',1),false);
  assert.equal(can(start('drain'),0,'winch'),false);
  const winch={id:'winch'}, ward={id:'ward'}, guard={id:'guard'};
  const before=JSON.stringify(s);
  assert.equal(play(s,[winch,winch]),false);
  assert.equal(JSON.stringify(s),before);
  assert.ok(play(s,[winch,ward]));
  assert.equal(s.progress,1);
  assert.ok(play(s,[guard,winch]));
  assert.equal(s.progress,2);
  assert.equal(result(s),null);
  assert.ok(play(s,[winch,ward]));
  assert.equal(result(s),'escaped');
  assert.ok(s.foes.every(game.up),'survival and progress win without dropping the guards');
});

test('the operator must survive and eliminating the guards is not victory', () => {
  assert.equal(typeof game.startPier,'function');
  const s=game.startPier(false), winch={id:'winch'}, anchor={id:'anchor',target:0};
  s.allies[0].hp=10;
  assert.ok(play(s,[winch,anchor]));
  assert.equal(s.allies[0].state,'down');
  assert.equal(s.progress,0);
  assert.match(s.log.join(' '),/manivela/);
  s.foes.forEach(x=>{x.hp=0;x.state='down';});
  assert.equal(result(s),null);
  for(let i=0;i<3;i++) assert.ok(play(s,[null,winch]));
  assert.equal(result(s),'escaped');
  assert.equal(game.startPier(false).progress,0);
});

test('crane preview warns of a knocked-out operator and cover changes the result without committing', () => {
  const s=game.startPier(false), winch={id:'winch'}, ward={id:'ward'}, guard={id:'guard'};
  play(s,[winch,ward]);
  play(s,[guard,winch]);
  assert.equal(s.progress,2);
  assert.equal(s.allies[0].hp,22);
  const prior=JSON.stringify(s);
  assert.equal(typeof game.forecast,'function','the battle needs a projected winch result');
  const exposed=game.forecast(s,[winch,null]);
  assert.deepEqual(exposed.winch,{actor:'coal',hp:0,advances:false});
  assert.deepEqual(exposed.threats,game.preview(s,[winch,null]));
  const covered=game.forecast(s,[winch,ward]);
  assert.deepEqual(covered.winch,{actor:'coal',hp:8,advances:true});
  assert.equal(game.forecast(s,[guard,ward]).winch,null);
  assert.equal(JSON.stringify(s),prior);
  play(s,[winch,ward]);
  assert.equal(s.allies[0].hp,covered.winch.hp);
  assert.equal(result(s),'escaped');
  assert.equal(game.forecast(s,[winch,ward]).winch,null);
});

test('the tidal post telegraphs the next beam and each companion opens a different route', () => {
  const watch=game.lookout;
  assert.ok(watch,'chapter two needs a deterministic lookout model');
  const coal=watch.start('coal',false), mist=watch.start('mist',false);
  assert.throws(()=>watch.start('captive',false),/Guía/);
  const captive=watch.start('captive',true);
  assert.equal(watch.light(coal),4);
  assert.equal(watch.play(coal,'tile',2),false);
  assert.equal(coal.turn,0);
  assert.equal(watch.play(coal,'talent'),false);
  assert.ok(watch.play(coal,'tile',7));
  assert.ok(watch.play(coal,'tile',4));
  assert.ok(watch.play(coal,'talent'));
  assert.equal(coal.at,5);
  assert.equal(coal.gate,true);
  assert.ok(watch.play(coal,'tile',2));
  assert.equal(coal.done,true);
  for(const s of [mist,watch.start('mist',false)]){
    watch.play(s,'tile',3);
    watch.play(s,'tile',0);
    assert.equal(watch.light(s),1);
    if(s===mist){
      assert.ok(watch.play(s,'talent'));
      assert.equal(s.at,0);
      assert.equal(s.turn,2);
    }
    assert.ok(watch.play(s,'tile',1));
    assert.equal(s.caught,s!==mist);
    if(s!==mist) assert.equal(watch.play(s,'tile',2),false);
  }
  assert.equal(mist.shroud,false);
  assert.ok(watch.play(mist,'tile',2));
  assert.equal(mist.done,true);
  assert.ok(watch.play(captive,'talent'));
  assert.equal(captive.at,0);
  assert.equal(captive.turn,1);
  assert.equal(watch.play(captive,'talent'),false);
  assert.ok(watch.play(captive,'tile',1));
  assert.ok(watch.play(captive,'tile',2));
  assert.equal(captive.done,true);
});

test('the beacon rewards planning the tablet bypass for the weak pulse, not simply having it', () => {
  const B=game.beacon;
  assert.ok(B,'Baliza Norte needs playable power routing');
  const dual=B.start(true), plain=B.start(false), early=B.start(true);
  assert.equal(B.power(dual),2);
  assert.equal(B.power(dual,1),1,'future supply is announced by the same model');
  assert.equal(B.can(plain,'bridge'),false);
  assert.equal(B.play(plain,'bridge'),false);
  assert.equal(plain.turn,0);
  assert.ok(B.play(dual,'lamp'));
  assert.equal(dual.lamp,2);
  assert.equal(B.power(dual),1);
  assert.equal(B.result(dual),null);
  assert.ok(B.play(dual,'bridge'));
  assert.equal(dual.lamp,3);
  assert.equal(B.result(dual),'reply');
  assert.equal(B.play(dual,'lamp'),false);
  assert.ok(B.play(plain,'lamp'));
  assert.ok(B.play(plain,'lamp'));
  assert.equal(B.result(plain),'silent');
  const before=JSON.stringify(early);
  assert.equal(B.preview(early,'bridge'),2);
  assert.equal(B.preview(early,'lamp'),3);
  assert.equal(JSON.stringify(early),before);
  assert.ok(B.play(early,'bridge'));
  assert.equal(early.lamp,1);
  assert.equal(early.turn,1);
  assert.equal(early.tablet,false);
  assert.equal(early.lamp+B.power(early),2,'Even spending the entire remaining pulse cannot guide the boat.');
  assert.equal(B.result(early),'missed');
  assert.equal(B.can(early,'bridge'),false);
  assert.equal(B.play(early,'lamp'),false);
  const retry=B.start(true);
  assert.ok(B.play(retry,'lamp'));
  assert.equal(B.preview(retry,'bridge'),3);
  assert.equal(B.preview(retry,'lamp'),3);
  assert.ok(B.play(retry,'lamp'));
  assert.equal(retry.tablet,true);
  assert.equal(B.result(retry),'silent');
  assert.equal(dual.tablet,false);
});

test('East needs the reply and one tactical echo redirects the actual attack', () => {
  const B=game.startBreakwater;
  assert.equal(typeof B,'function');
  assert.throws(()=>B('east',false),/Ruta/);
  const s=B('east',true), echo={id:'echo',target:0}, strike={id:'anchor',target:1};
  assert.equal(game.can(s,0,'moor'),false);
  assert.equal(game.play(s,[echo,echo]),false);
  const prior=JSON.stringify(s);
  const f=game.preview(s,[echo,strike]);
  assert.deepEqual(f[0].redirected,{foe:1,loss:16});
  assert.equal(JSON.stringify(s),prior);
  assert.ok(game.play(s,[echo,strike]));
  assert.equal(s.foes[1].hp,1);
  assert.equal(s.allies[0].hp,36);
  assert.equal(game.can(s,0,'echo',0),false);
  assert.ok(game.play(s,[{id:'cut',target:0},strike]));
  assert.ok(game.play(s,[{id:'cut',target:0},{id:'anchor',target:0}]));
  assert.equal(game.result(s),'shore');
  const gone=B('east',true);
  gone.foes[1].hp=11;
  assert.equal(game.preview(gone,[echo,strike])[0].redirected,undefined);
  assert.equal(game.preview(gone,[echo,strike])[0].echoLost,1);
  assert.ok(game.play(gone,[echo,strike]));
  assert.equal(gone.allies[0].hp,20);
  assert.equal(gone.used,true);
  assert.match(gone.log[0],/Eco gastado.*Rastra/);
  const mute=B('east',true); mute.foes[0].hp=11;
  const silence=[echo,{id:'anchor',target:0}];
  const blocked=game.preview(mute,silence)[0];
  assert.equal(blocked.echoLost,0);
  assert.equal(blocked.interrupted,'down');
  assert.deepEqual(blocked.hits,[]);
  assert.ok(game.play(mute,silence));
  assert.equal(mute.used,true);
  assert.equal(mute.allies[0].hp,36,'A defeated emitter does not hit its original target.');
  assert.match(mute.log[0],/Eco gastado.*Quebranto/);
});

test('the boat rope can shelter either ally, but not both; waiting can stop two attacks on the same ally', () => {
  const B=()=>game.startBreakwater('boat',false);
  const a={id:'anchor',target:1}, t={id:'cut',target:1};
  const cover=(target)=>({id:'moor',target});
  const first=B();
  assert.equal(game.can(first,0,'echo',0),false);
  assert.equal(game.can(first,0,'moor'),false,'Choose who takes shelter');
  assert.equal(game.play(first,[cover(0),cover(1)]),false);
  for(const [target,hp] of [[0,[36,32]],[1,[20,44]]]){
    const s=B();
    assert.ok(game.play(s,[cover(target),a]));
    assert.deepEqual(s.allies.map(x=>x.hp),hp);
    assert.equal(game.can(s,1,'moor',target),false);
  }
  const s=B();
  assert.ok(game.play(s,[t,a]));
  assert.deepEqual(s.allies.map(x=>x.hp),[20,32]);
  const plan=[cover(0),{id:'anchor',target:0}];
  const before=JSON.stringify(s);
  const f=game.preview(s,plan);
  assert.equal(JSON.stringify(s),before);
  assert.deepEqual(f.map(e=>[e.sheltered,e.hits]),[[0,[{target:1,loss:10}]],[0,[]]]);
  assert.ok(game.play(s,plan));
  assert.deepEqual(s.allies.map(x=>x.hp),[20,22]);
  assert.ok(game.play(s,[t,plan[1]]));
  assert.ok(game.play(s,[{id:'cut',target:0},plan[1]]));
  assert.equal(game.result(s),'shore');
});

test('the opening chain distinguishes a live rescue window from a projected knockout', () => {
  const s=game.start('drain');
  assert.equal(typeof game.chainState,'function');
  assert.equal(game.chainState(s),'taut');
  assert.ok(game.play(s,[{id:'cut',target:1},{id:'anchor',target:0}]));
  assert.equal(s.foes[1].hp,12);
  assert.equal(game.chainState(s),'loose');
  const snapshot=JSON.stringify(s);
  assert.equal(game.forecast(s,[{id:'cut',target:1},null]).chain,'down');
  assert.equal(game.forecast(s,[{id:'unhook',target:1},null]).chain,'freed');
  assert.equal(game.forecast(s,[{id:'guard'},null]).chain,'loose');
  assert.equal(JSON.stringify(s),snapshot);
  assert.ok(game.play(s,[{id:'unhook',target:1},{id:'anchor',target:0}]));
  assert.equal(game.chainState(s),'freed');
  assert.equal(game.chainState(game.startPier(true)),null);
});

test('the signal booth can spend Bruma’s first full charge to open the chain without injury', () => {
  const cabin=game.start('signal'), drain=game.start('drain');
  const ground={id:'ground'}, cutWatch={id:'cut',target:0}, release={id:'unhook',target:1};
  assert.ok(game.actions(cabin,1).includes('ground'),'Cabina should offer a distinct first order rather than just extra focus');
  assert.equal(game.can(cabin,0,'ground'),false);
  assert.equal(game.can(drain,1,'ground'),false);
  assert.equal(game.can(cabin,0,release.id,release.target),false);
  const old=JSON.stringify(cabin);
  assert.equal(game.forecast(cabin,[cutWatch,ground]).chain,'loose');
  assert.equal(JSON.stringify(cabin),old);
  assert.ok(game.play(cabin,[cutWatch,ground]));
  assert.equal(cabin.foes[1].hp,34);
  assert.deepEqual(cabin.allies.map(x=>x.hp),[18,34]);
  assert.equal(cabin.allies[1].focus,1);
  assert.equal(game.chainState(cabin),'loose');
  assert.ok(game.actions(cabin,1).includes('mend'));
  assert.equal(game.can(cabin,1,'mend',0),false);
  assert.equal(game.can(cabin,1,'ground'),false);
  assert.ok(game.play(cabin,[release,{id:'anchor',target:0}]));
  assert.equal(cabin.foes[1].state,'freed');
  assert.equal(cabin.foes[1].hp,34);
  assert.ok(game.play(cabin,[{id:'cut',target:0},{id:'anchor',target:0}]));
  assert.equal(game.result(cabin),'rescue');
});

test('unharmed Lumbre can save one crane pull but never a wiped party', () => {
  const B=game.startPier, solo={id:'winch'}, assist={id:'winch',target:1};
  const guard={id:'guard'}, ward={id:'ward'}, attack={id:'anchor',target:0};
  const healthy=B(true,true), hurt=B(true,false);
  assert.equal(healthy.allies[1].focus,hurt.allies[1].focus);
  assert.equal(game.can(healthy,0,assist.id,assist.target),true);
  assert.equal(game.can(hurt,0,assist.id,assist.target),false);
  assert.equal(game.can(B(false,true),0,assist.id,assist.target),false);
  for(const s of [healthy,hurt]){
    assert.ok(game.play(s,[solo,ward]));
    assert.ok(game.play(s,[guard,solo]));
    assert.equal(s.progress,2);
  }
  const earlier=JSON.stringify(healthy);
  assert.deepEqual(game.forecast(healthy,[assist,attack]).winch,{actor:'coal',hp:0,advances:true,spent:true,relevo:true});
  assert.equal(JSON.stringify(healthy),earlier);
  assert.ok(game.play(hurt,[solo,attack]));
  assert.equal(hurt.progress,2);
  assert.ok(game.play(healthy,[assist,attack]));
  assert.equal(healthy.allies[0].state,'down');
  assert.equal(game.result(healthy),'escaped');
  assert.equal(healthy.relevo,false);
  assert.equal(healthy.log[0],'Lumbre sostiene la manivela','The compact report opens with the decisive action.');
  const waste=B(true,true), snapshot=JSON.stringify(waste);
  assert.deepEqual(game.forecast(waste,[assist,ward]).winch,{actor:'coal',hp:27,advances:true,spent:true});
  assert.deepEqual(game.forecast(waste,[solo,ward]).winch,{actor:'coal',hp:27,advances:true});
  assert.equal(JSON.stringify(waste),snapshot,'Forecasting reserve spending never spends it.');
  assert.ok(game.play(waste,[assist,ward]));
  assert.equal(waste.progress,1);
  assert.match(waste.log[0],/Relevo gastado.*Ascua/);
  assert.equal(game.can(waste,0,assist.id,assist.target),false);
  const wiped=B(true,true);
  wiped.progress=2;
  for(const ally of wiped.allies) ally.hp=1;
  assert.deepEqual(game.forecast(wiped,[assist,attack]).winch,{actor:'coal',hp:0,advances:false,spent:true});
  assert.ok(game.play(wiped,[assist,attack]));
  assert.equal(wiped.progress,2);
  assert.equal(game.result(wiped),'defeat');
});

test('the salvaged tarp hides one exposed wait, not movement or a second exposure', () => {
  const B=game.lookout;
  const bare=B.start('coal',false), tarp=B.start('coal',false,true);
  for(const s of [bare,tarp]){
    assert.ok(B.play(s,'tile',7));
    assert.equal(B.light(s),7);
    assert.ok(B.play(s,'wait'));
  }
  assert.equal(bare.caught,true);
  assert.equal(tarp.caught,false);
  assert.equal(tarp.tarp,false);
  assert.equal(tarp.at,7);
  assert.match(tarp.cue,/lona/i);
  assert.ok(B.play(tarp,'tile',4));
  assert.equal(B.light(tarp),4);
  assert.ok(B.play(tarp,'wait'));
  assert.equal(tarp.caught,true);
  const moving=B.start('coal',false,true);
  B.play(moving,'tile',3); B.play(moving,'tile',0); B.play(moving,'tile',1);
  assert.equal(moving.caught,true);
  assert.equal(moving.tarp,true);
});

test('the registry trades physical evidence against custody, with no free anonymous extraction', () => {
  const R=game.registry;
  assert.ok(R,'The testimony opens a playable registry objective');
  assert.throws(()=>R.start(''),/testimonio/);
  const signed=R.start('publish');
  assert.equal(R.play(signed,'brace'),false);
  assert.equal(R.play(signed,'take'),false);
  assert.ok(R.play(signed,'unlock'));
  assert.ok(R.play(signed,'take'));
  assert.deepEqual([signed.item,signed.reel],['plan','sent']);
  assert.equal(R.play(signed,'take'),false);

  const copy=R.start('keep');
  assert.equal(R.play(copy,'unlock'),false);
  assert.ok(R.play(copy,'copy'));
  assert.deepEqual([copy.item,copy.reel],['note','held']);
  assert.equal(R.play(copy,'brace'),false);

  const wedge=R.start('keep');
  assert.equal(R.play(wedge,'take'),false);
  assert.ok(R.play(wedge,'brace'));
  assert.deepEqual([wedge.item,wedge.reel],['','wedged']);
  assert.equal(R.play(wedge,'copy'),false);
  assert.ok(R.play(wedge,'take'));
  assert.deepEqual([wedge.item,wedge.reel],['plan','wedged']);
});

test('the lock is crossable with just the note, but the complete plan opens a faster upper traversal', () => {
  const L=game.lock;
  assert.ok(L,'Esclusa 06 must be a playable objective');
  assert.throws(()=>L.start(''),/esclusa/i);
  const a=L.start('note');
  assert.equal(L.play(a,'bridge'),false);
  assert.equal(L.play(a,'cross-low'),false);
  assert.ok(L.play(a,'raise'));
  assert.equal(a.water,3);
  assert.ok(L.play(a,'cross-low'));
  assert.equal(a.result,'swept');
  assert.equal(L.play(a,'drain'),false);
  const retry=L.start('note');
  assert.ok(L.play(retry,'raise'));
  assert.ok(L.play(retry,'drain'));
  assert.deepEqual([retry.water,retry.turn,retry.purges],[2,2,1]);
  assert.ok(L.play(retry,'cross-low'));
  assert.equal(retry.result,'low');
  assert.equal(L.play(retry,'cross-low'),false);

  const high=L.start('plan');
  assert.ok(L.play(high,'bridge'));
  assert.ok(L.play(high,'cross-high'));
  assert.deepEqual([high.result, high.turn, high.raised],['high',2,false]);
  const late=L.start('plan');
  assert.ok(L.play(late,'raise'));
  assert.ok(L.play(late,'bridge'));
  assert.equal(late.water,5);
  assert.ok(L.play(late,'cross-high'));
  assert.equal(late.result,'swept');
  const drained=L.start('plan');
  assert.ok(L.play(drained,'drain'));
  assert.ok(L.play(drained,'drain'));
  assert.equal(L.play(drained,'drain'),false);
});

test('the bank wins by escorting Iria through either lane, not by killing everyone; the escort must stand', () => {
  const B=game.startBank;
  assert.ok(B,'The far bank should be a playable double encounter');
  assert.throws(()=>B('swept'),/ribera/i);
  const a=B('low'), up=B('high');
  const escort=target=>({id:'escort',target}), cut=target=>({id:'cut',target}), anchor=target=>({id:'anchor',target});
  assert.deepEqual(game.intentions(a).map(x=>x.power),[8,12]);
  assert.deepEqual(game.intentions(up).map(x=>x.power),[14,6]);
  assert.equal(game.play(a,[escort(0),escort(1)]),false);
  assert.equal(game.forecast(a,[escort(0),anchor(0)]).escort.state,'blocked');
  assert.ok(game.play(a,[cut(0),{id:'ward'}]));
  assert.equal(a.foes[0].hp,11);
  const plan=[escort(0),anchor(0)], before=JSON.stringify(a);
  assert.equal(game.forecast(a,plan).escort.state,'safe');
  assert.equal(JSON.stringify(a),before);
  assert.ok(game.play(a,plan));
  assert.equal(game.result(a),'bank');
  assert.equal(a.escaped,0);
  assert.ok(game.up(a.foes[1]));
  assert.equal(game.play(a,plan),false);

  assert.ok(game.play(up,[cut(1),{id:'ward'}]));
  up.allies[0].hp=8;
  up.allies[1].hp=10;
  const unsafe=[cut(1),escort(1)];
  assert.equal(game.forecast(up,unsafe).escort.state,'down');
  assert.ok(game.play(up,unsafe));
  assert.equal(game.result(up),null);
  assert.equal(game.can(up,0,'escort',1),true);
  assert.equal(up.escaped,null);
  assert.ok(game.play(up,[escort(1),null]));
  assert.equal(game.result(up),'bank');

  const all=B('low');
  all.foes.forEach(x=>{x.hp=0;x.state='down';});
  assert.equal(game.result(all),null);
});

test('the forecast identifies the exact hit that drops an ally, including two hits whose sum equals their HP',()=>{
  const risky=game.start('signal');
  risky.allies[0].hp=18;
  const attacks=[{id:'cut',target:0},{id:'anchor',target:1}];
  const before=JSON.stringify(risky);
  const hits=game.preview(risky,attacks);
  assert.deepEqual(hits[0].hits[0],{target:0,loss:10});
  assert.deepEqual(hits[1].hits[0],{target:0,loss:8,falls:true});
  assert.deepEqual(game.forecast(risky,[null,null]).threats[1].hits[0],{target:0,loss:8,falls:true});
  assert.equal(JSON.stringify(risky),before);
  const ward=[attacks[0],{id:'ward'}];
  assert.ok(game.preview(risky,ward).every(x=>x.hits.every(h=>!h.falls)));
  assert.ok(game.play(risky,attacks));
  assert.equal(risky.allies[0].hp,0);

  const protectedRun=game.start('signal');
  protectedRun.allies[0].hp=18;
  assert.ok(game.play(protectedRun,ward));
  assert.equal(protectedRun.allies[0].hp,9);
});

test('Lumbre trades the medic slot for follow-through and only combos on a target already hit this turn',()=>{
  const B=game.startBank, plan=(t)=>[{id:'storm'},{id:'follow',target:t}];
  const assisted=B('low','captive'), stock=B('low');
  assert.deepEqual(assisted.allies.map(x=>x.id),['coal','captive']);
  assert.deepEqual(stock.allies.map(x=>x.id),['coal','mist']);
  assert.equal(game.can(assisted,1,'ward'),false);
  assert.equal(game.can(assisted,1,'mend',0),false);
  assert.equal(game.can(stock,1,'follow',0),false);
  assert.ok(game.play(stock,[{id:'storm'},{id:'anchor',target:0}]));
  assert.equal(stock.foes[0].hp,4);
  const before=JSON.stringify(assisted);
  assert.equal(game.preview(assisted,plan(0))[0].interrupted,'down');
  assert.equal(JSON.stringify(assisted),before);
  assert.ok(game.play(assisted,plan(0)));
  assert.deepEqual(assisted.foes.map(x=>x.hp),[0,15]);
  assert.match(assisted.log.join(' '),/Tirón conjunto/);
  const split=B('high','captive');
  assert.ok(game.play(split,[{id:'cut',target:0},{id:'follow',target:1}]));
  assert.deepEqual(split.foes.map(x=>x.hp),[11,18]);
  assert.ok(game.play(split,[{id:'guard'},{id:'follow',target:0}]));
  assert.equal(split.foes[0].hp,3,'A strike from last turn cannot start the combo.');
});

test('a silent relay keeps a physical tablet that can open the registry while retaining anonymous testimony and tape',()=>{
  const B=game.beacon, R=game.registry;
  const silent=B.start(true), radio=B.start(true);
  for(const s of [silent,radio])assert.ok(B.play(s,'lamp'));
  assert.ok(B.play(silent,'lamp'));
  assert.ok(B.play(radio,'bridge'));
  assert.deepEqual([B.result(silent),B.result(radio)],['silent','reply']);
  assert.deepEqual([silent.tablet,radio.tablet],[true,false]);

  const open=R.start('keep',silent.tablet);
  assert.equal(open.tablet,'held');
  assert.equal(R.play(open,'unlock'),false);
  assert.ok(R.play(open,'tablet'));
  assert.deepEqual([open.tablet,open.gate,open.reel],['inserted','open','held']);
  assert.equal(R.play(open,'tablet'),false);
  assert.ok(R.play(open,'take'));
  assert.deepEqual([open.item,open.reel],['plan','held']);

  const used=R.start('keep',radio.tablet);
  assert.equal(R.play(used,'tablet'),false);
  assert.ok(R.play(used,'copy'));
  assert.deepEqual([used.item,used.reel],['note','held']);

  const retain=R.start('keep',true);
  assert.ok(R.play(retain,'copy'));
  assert.deepEqual([retain.tablet,retain.reel],['held','held']);
  assert.equal(R.play(R.start('publish',true),'tablet'),false);
});

test('the inspection float uses a narrow high-water window and longer preparation even with only the note',()=>{
  const L=game.lock;
  const at=L.start('note');
  assert.equal(L.play(at,'release-float'),false);
  assert.ok(L.play(at,'raise'));
  assert.ok(L.play(at,'release-float'));
  assert.equal(at.water,5);
  assert.ok(L.play(at,'board-float'));
  assert.deepEqual([at.float,at.water,at.result],['aboard',7,'']);
  assert.equal(L.play(at,'drain'),false);
  assert.ok(L.play(at,'tie-float'));
  assert.deepEqual([at.result,at.turn,at.purges],['float',4,2]);

  const late=L.start('note');
  for(const a of ['drain','raise','release-float'])assert.ok(L.play(late,a));
  assert.equal(late.water,6);
  assert.ok(L.play(late,'board-float'));
  assert.equal(late.result,'swept');
  assert.equal(L.play(late,'tie-float'),false);

  const under=L.start('note');
  for(const a of ['raise','release-float','drain','board-float'])assert.ok(L.play(under,a));
  assert.equal(under.result,'swept');

  const even=L.start('plan');
  for(const a of ['raise','release-float','drain','bridge'])assert.ok(L.play(even,a));
  assert.equal(even.water,4);
  assert.ok(L.play(even,'board-float'));
  assert.ok(L.play(even,'tie-float'));
  assert.equal(even.result,'float');

  const map=L.start('plan');
  for(const a of ['bridge','raise','release-float','board-float'])assert.ok(L.play(map,a));
  assert.equal(map.result,'swept');
  const quicker=L.start('plan');
  assert.ok(L.play(quicker,'bridge'));
  assert.ok(L.play(quicker,'cross-high'));
  assert.deepEqual([quicker.result,quicker.turn],['high',2]);
});

test('only catching Arrastre at the mooring pins Rastra through its next attack', () => {
  const B=()=>game.startBreakwater('boat',true);
  const a={id:'anchor',target:0}, cut={id:'cut',target:0};
  const cover=target=>({id:'moor',target});
  const setup=()=>{const s=B(); assert.ok(game.play(s,[cut,a])); return s;};
  const s=setup(), plan=[cover(0),{id:'mend',target:0}];
  const initial=JSON.stringify(s);
  assert.equal(game.preview(s,plan)[1].tethered,true);
  assert.equal(JSON.stringify(s),initial);
  assert.ok(game.play(s,plan));
  assert.deepEqual(s.allies.map(x=>x.hp),[34,22]);
  const third=[{id:'cut',target:1},{id:'anchor',target:1}];
  assert.equal(game.preview(s,third)[1].interrupted,'moored');
  assert.ok(game.play(s,third));
  assert.deepEqual(s.allies.map(x=>x.hp),[34,4]);
  assert.equal(s.foes[1].hp,2);
  assert.ok(game.preview(s,[{id:'guard'},{id:'guard'}]).every(e=>e.interrupted===null));
  const wrong=setup();
  assert.equal(game.preview(wrong,[cover(1),{id:'mend',target:0}])[1].tethered,undefined);
  assert.ok(game.play(wrong,[cover(1),{id:'mend',target:0}]));
  assert.notEqual(game.preview(wrong,third)[1].interrupted,'moored');
  const early=B();
  assert.ok(game.play(early,[cover(0),a]));
  assert.ok(game.preview(early,[cut,a]).every(x=>x.interrupted!=='moored'));
});

test('the reserved canal kit allows one protective dressing in Ribera with either partner', () => {
  const B=game.startBank, o=(id,target)=>({id,target});
  for (const partner of ['mist','captive']){
    const s=B('low',partner,true), plain=B('low',partner);
    const hit=partner==='mist'?'anchor':'charge';
    assert.equal(game.can(s,0,'dress'),false,'Do not waste a dressing when Ascua is unhurt.');
    assert.ok(game.play(s,[o('cut',0),o(hit,1)]));
    assert.ok(game.play(plain,[o('cut',0),o(hit,1)]));
    assert.equal(s.allies[0].hp,28);
    assert.equal(game.can(plain,0,'dress'),false,'An already spent box is not equipment.');
    assert.equal(game.can(s,0,'dress'),true);
    const saved=structuredClone(s);
    assert.ok(game.play(saved,[o('guard'),o(hit,1)]));
    assert.equal(saved.allies[0].hp,20);
    assert.equal(game.can(saved,0,'dress'),true,'Plain cover retains the dressing for a later turn.');
    const plan=[o('dress'),o(hit,1)];
    const pre=JSON.stringify(s);
    assert.equal(game.forecast(s,plan).threats[1].hits[0].loss,8);
    assert.equal(JSON.stringify(s),pre,'Preview cannot consume a bandage or apply healing.');
    assert.ok(game.play(s,plan));
    assert.equal(s.allies[0].hp,28,'Heal eight, then brace against eight.');
    assert.equal(game.can(s,0,'dress'),false);
    assert.equal(game.can(s,0,'guard'),true);
    assert.equal(game.can(s,1,'dress'),false);
  }
});

test('healthy Lumbre can draw Farol away instead of staying for a reserve pull', () => {
  const B=game.startPier, o=(id,target)=>({id,target}), normal=B(true,true), front=B(true,true,true);
  assert.equal(normal.relevo,true);
  assert.equal(front.relevo,false);
  assert.equal(game.can(front,0,'winch',1),false);
  assert.equal(game.can(normal,0,'winch',1),true);
  const first=[o('winch'),o('anchor',0)], second=[o('guard'),o('winch')];
  const before=JSON.stringify(front);
  const preview=game.preview(front,first);
  assert.equal(preview[0].hits[0].loss,20);
  assert.equal(preview[1].interrupted,'diverted');
  assert.equal(JSON.stringify(front),before);
  for(const s of [normal,front]) assert.ok(game.play(s,first));
  assert.deepEqual(normal.allies.map(x=>x.hp),[16,30]);
  assert.deepEqual(front.allies.map(x=>x.hp),[16,44]);
  assert.equal(game.preview(front,second)[1].interrupted,null);
  assert.ok(game.play(normal,second));
  assert.ok(game.play(front,second));
  assert.equal(normal.allies[1].hp,0);
  assert.equal(normal.progress,1);
  assert.equal(front.allies[1].hp,13);
  assert.equal(front.progress,2);
  assert.ok(game.play(front,second));
  assert.equal(game.result(front),'escaped');
  for(const rescued of [false,true]) assert.equal(game.preview(B(rescued,false,true),first)[1].interrupted,null);
});

test('the iron run from Cobertizo lights Archivo once after Ascua cuts, while the central approach stays quiet', () => {
  const B=game.lookout;
  const get=(moves,s=B.start('coal',false))=>{
    for(const i of moves)assert.ok(i==null?B.play(s,'wait'):B.play(s,'tile',i));
    return s;
  };
  const south=get([7,8]);
  const centre=get([7,4]);
  for(const s of [south,centre]) assert.ok(B.play(s,'talent'));
  assert.equal(south.at,5); assert.equal(centre.at,5);
  assert.equal(B.light(south),2);
  assert.equal(B.light(centre),4);
  assert.ok(B.play(south,'tile',2)); assert.equal(south.caught,true); assert.equal(south.done,false);
  assert.ok(B.play(centre,'tile',2)); assert.equal(centre.done,true);

  const ramp=get([null,null,7]);
  assert.equal(B.light(ramp),4,'The central approach is exposed at this moment.');
  const exposed=structuredClone(ramp);
  assert.ok(B.play(exposed,'tile',4)); assert.equal(exposed.caught,true);
  get([8],ramp); assert.equal(ramp.caught,false,'The offset route still has a use if the centre is under the focus.');
  assert.ok(B.play(ramp,'talent')); assert.equal(B.light(ramp),2);
  assert.ok(B.play(ramp,'wait')); assert.equal(B.light(ramp),4);
  assert.ok(B.play(ramp,'tile',2)); assert.equal(ramp.done,true);
});

test('a named testimony draws Sonda to the assigned escort only while alive and ordered', () => {
  const B=game.startBank, o=(id,target)=>({id,target});
  const setup=s=>{
    assert.ok(game.play(s,[o('cut',0),o('charge',1)]));
    assert.ok(game.play(s,[o('guard'),o('charge',1)]));
    assert.deepEqual(s.allies.map(x=>x.hp),[14,8]);
  };
  const pub=B('high','captive',false,true), priv=B('high','captive',false,false);
  setup(pub); setup(priv);
  const plan=[o('cut',0),o('escort',0)], snapshot=JSON.stringify(pub);
  assert.equal(game.forecast(pub,[o('cut',0),null]).threats[1].title,'Látigo de junco');
  const heard=game.forecast(pub,plan), silent=game.forecast(priv,plan);
  assert.equal(heard.threats[1].title,'Busca a Iria');
  assert.deepEqual(heard.threats[1].targets,[1]);
  assert.equal(heard.escort.state,'down');
  assert.deepEqual(silent.threats[1].targets,[0]);
  assert.equal(silent.escort.state,'safe');
  assert.equal(JSON.stringify(pub),snapshot);
  const rescued=structuredClone(pub), newPass=[o('escort',1),o('charge',1)];
  assert.equal(game.forecast(rescued,newPass).escort.state,'safe');
  assert.ok(game.play(rescued,newPass));
  assert.equal(rescued.escaped,1);
  assert.ok(game.play(pub,plan)); assert.ok(game.play(priv,plan));
  assert.deepEqual(pub.allies.map(x=>x.hp),[14,0]); assert.equal(game.result(pub),null);
  assert.deepEqual(priv.allies.map(x=>x.hp),[0,8]); assert.equal(priv.escaped,0);
});

test('the second crate must be secured and its occupant out before choosing what happens to the shell', () => {
  const box=game.secondCrate;
  assert.ok(box);
  assert.throws(()=>box.start(2,false),/Ribera/);
  for(const [lane,rescued,choice,out] of [[0,true,'keep','kept'],[1,false,'release','released']]){
    const s=box.start(lane,rescued);
    assert.deepEqual(s,{lane,rescued,stage:'current'});
    assert.equal(box.play(s,choice),false);
    assert.equal(box.play(s,'open'),false);
    assert.ok(box.play(s,'hook')); assert.equal(s.stage,'tied');
    assert.equal(box.play(s,choice),false);
    assert.ok(box.play(s,'open')); assert.equal(s.stage,'empty');
    assert.ok(box.play(s,choice)); assert.equal(s.stage,out);
    assert.equal(box.play(s,choice==='keep'?'release':'keep'),false);
    assert.equal(s.stage,out);
  }
});

test('the dock plan uses the crate evidence for different routes and a real one-use canal line', () => {
  const H=game.harbor;
  assert.ok(H);
  assert.throws(()=>H.start('empty'),/caja/i);
  const dock=H.start('kept'), canal=H.start('released'), tether=H.start('released');
  assert.equal(dock.at,'dique'); assert.equal(canal.at,'canal');
  assert.equal(H.play(dock,'move','taller'),false);
  assert.equal(H.play(dock,'rope'),false);
  assert.ok(H.play(dock,'move','pasarela')); assert.ok(H.play(dock,'move','taller'));
  assert.equal(dock.found,'order'); assert.equal(H.play(dock,'move','pasarela'),false);
  assert.equal(H.play(canal,'move','dique'),false);
  assert.ok(H.play(canal,'move','bajo')); assert.equal(canal.at,'escollera');
  assert.equal(canal.rope,'ready');
  assert.ok(H.play(canal,'move','grua')); assert.ok(H.play(canal,'move','gancho'));
  assert.equal(canal.found,'hook'); assert.equal(canal.rope,'ready');
  assert.ok(H.play(tether,'rope')); assert.equal(tether.rope,'armed');
  assert.ok(H.play(tether,'move','bajo')); assert.equal(tether.at,'bajo');
  assert.equal(tether.rope,'spent');
  assert.equal(H.play(tether,'rope'),false);
  assert.ok(H.play(tether,'move','gancho')); assert.equal(tether.found,'hook');
});

test('the sorting siding has distinct evidence windows, and verification needs Buril present', () => {
  const B=game.startSorting,o=(id,target)=>({id,target});
  assert.equal(typeof B,'function');
  assert.throws(()=>B(''),/pista/i);
  const papers=B('order');
  assert.equal(game.can(papers,0,'audit'),false);
  assert.ok(game.play(papers,[o('cut',0),o('anchor',0)]));
  assert.equal(game.can(papers,0,'audit'),true);
  assert.equal(game.can(papers,1,'catch-cart'),false);
  assert.equal(game.forecast(papers,[o('audit'),o('anchor',0)]).claim,'no-witness');
  assert.ok(game.play(papers,[o('audit'),o('anchor',0)]));
  assert.equal(game.result(papers),'missed');
  const valid=B('order');
  assert.equal(game.forecast(valid,[o('guard'),o('ward')]).claim,null,'Plans before the window cannot miss it yet.');
  assert.ok(game.play(valid,[o('cut',1),o('anchor',1)]));
  assert.equal(game.forecast(valid,[o('guard'),o('ward')]).claim,'missed');
  assert.equal(game.forecast(valid,[o('audit'),o('ward')]).claim,'safe');
  assert.ok(game.play(valid,[o('audit'),o('ward')]));
  assert.equal(game.result(valid),'sorting');
  const hook=B('hook');
  assert.ok(game.play(hook,[o('cut',1),o('anchor',1)]));
  assert.equal(game.can(hook,0,'catch-cart'),false);
  assert.ok(game.play(hook,[o('guard'),o('anchor',1)]));
  assert.equal(game.can(hook,0,'catch-cart'),true);
  assert.equal(game.forecast(hook,[o('catch-cart'),o('ward')]).claim,'safe');
  assert.ok(game.play(hook,[o('catch-cart'),o('ward')]));
  assert.equal(game.result(hook),'sorting');

  const defended=B('hook');
  assert.ok(game.play(defended,[o('guard'),o('anchor',1)]));
  assert.ok(game.play(defended,[o('guard'),o('mend',1)]));
  const tooLate=structuredClone(defended), snapshot=JSON.stringify(tooLate);
  assert.equal(game.forecast(tooLate,[o('guard'),null]).claim,null,'Partial orders do not falsely commit the player to missing the window.');
  assert.equal(game.forecast(tooLate,[o('guard'),o('ward')]).claim,'missed');
  assert.equal(JSON.stringify(tooLate),snapshot);
  const wipe=structuredClone(defended);
  for(const ally of wipe.allies) ally.hp=1;
  assert.equal(game.forecast(wipe,[o('guard'),o('ward')]).claim,null);
  assert.ok(game.play(wipe,[o('guard'),o('ward')]));
  assert.equal(game.result(wipe),'defeat');
  assert.ok(game.play(tooLate,[o('guard'),o('ward')]));
  assert.equal(game.result(tooLate),'missed','Let the cart pass and even a surviving team loses the window.');
  assert.match(tooLate.log[0],/vagón pasó sin trabar/);
  assert.ok(game.play(defended,[o('catch-cart'),o('ward')]));
  assert.equal(game.result(defended),'sorting');
  assert.ok(defended.foes.every(game.up),'No opponent must be defeated to hook the cart.');
});

test('the last load can be rescued outright or secured with opposite orders for each proof', () => {
  const L=game.lastLoad;
  assert.ok(L);
  const rescue=L.start('hook');
  assert.ok(L.play(rescue,'lower'));
  assert.equal(rescue.load,'ground');
  assert.equal(rescue.farero,'gone');
  assert.equal(L.result(rescue),'rescued');
  assert.equal(L.play(rescue,'gate'),false);

  const bad=L.start('order');
  assert.ok(L.play(bad,'prepare'));
  assert.ok(L.play(bad,'gate'));
  assert.equal(bad.load,'fallen');
  assert.equal(L.result(bad),'failed');
  assert.equal(L.play(bad,'lower'),false);

  const proof=L.start('order');
  assert.ok(L.play(proof,'prepare'));
  assert.equal(proof.farero,'held');
  assert.ok(L.play(proof,'lower'));
  assert.equal(L.result(proof),null);
  const mercy=structuredClone(proof);
  assert.ok(L.play(mercy,'release'));
  assert.equal(L.result(mercy),'rescued');
  assert.ok(L.play(proof,'gate'));
  assert.equal(L.result(proof),'caught');
  const hook=L.start('hook');
  assert.ok(L.play(hook,'prepare'));
  assert.ok(L.play(hook,'gate'));
  assert.equal(hook.farero,'caught');
  assert.equal(L.result(hook),null);
  assert.ok(L.play(hook,'lower'));
  assert.equal(L.result(hook),'caught');
});

test('the opening forecast records the ally that actually loosens or releases the chain', () => {
  const d=game.start('drain'), c=game.start('signal'), o=(id,target)=>({id,target});
  const drill=[o('cut',1),o('anchor',0)], ground=[o('cut',0),o('ground')];
  assert.equal(game.forecast(d,drill).chainActor,'coal');
  assert.equal(game.forecast(c,ground).chainActor,'mist');
  assert.equal(game.chainState(d),'taut');
  assert.equal(game.can(d,1,'unhook',1),false);
  assert.ok(game.play(d,drill)); assert.equal(game.can(d,1,'unhook',1),true);
  assert.equal(game.forecast(d,[o('cut',0),o('unhook',1)]).chainActor,'mist');
  assert.equal(game.forecast(d,[o('cut',0),null]).chainActor,null);
  assert.equal(game.forecast(c,[o('storm'),o('anchor',1)]).chainActor,'mist');
  const gone=game.start('drain');gone.foes[1].hp=24;
  assert.equal(game.forecast(gone,[o('cut',1),o('anchor',1)]).chain,'down');
});

test('the stand-alone rescue drill needs both allies standing and Lumbre freed after one real turn',()=>{
  assert.equal(typeof game.startPractice,'function');
  const drill=game.startPractice;
  const rescue={id:'unhook',target:1};
  const guard={id:'guard'}, ward={id:'ward'}, attack={id:'anchor',target:0};
  for(const plan of [[guard,rescue],[rescue,ward]]){
    const s=drill(), before=JSON.stringify(s);
    assert.equal(game.result(s),null);
    assert.equal(game.chainState(s),'loose');
    assert.equal(s.allies[0].hp,7);
    assert.equal(game.forecast(s,plan).chain,'freed');
    assert.equal(JSON.stringify(s),before);
    assert.ok(game.play(s,plan));
    assert.equal(game.result(s),'practice-clear');
    assert.equal(s.allies[0].hp,2);
    assert.equal(game.play(s,plan),false,'The drill only plays one turn.');
  }
  const fallen=drill();
  assert.ok(game.play(fallen,[rescue,attack]));
  assert.equal(game.chainState(fallen),'freed');
  assert.equal(game.result(fallen),'practice-fail');
  const chained=drill();
  assert.ok(game.play(chained,[guard,ward]));
  assert.equal(game.result(chained),'practice-fail');
  const story=game.start('drain');
  assert.equal(story.allies[0].hp,36);
  assert.equal(game.chainState(story),'taut');
  assert.equal(story.practice,undefined);
});

test('the retained tarp replaces the boat rope: both allies sheltered once, but Rastra never tied',()=>{
  const move=(id,target)=>({id,target}), B=game.startBreakwater;
  const rope=B('boat',false), tarp=B('boat',false,true);
  assert.throws(()=>B('east',true,true),/Ruta/);
  assert.equal(game.can(rope,0,'tarp-boat'),false);
  assert.equal(game.can(tarp,0,'moor',0),false);
  assert.equal(game.can(tarp,0,'tarp-boat'),true);
  for(const s of [rope,tarp])assert.ok(game.play(s,[move('cut',0),move('anchor',1)]));
  const ropePlan=[move('moor',0),move('anchor',0)], tarpPlan=[move('tarp-boat'),move('anchor',0)];
  const before=JSON.stringify(tarp);
  const projected=game.preview(tarp,tarpPlan);
  assert.ok(projected.every(e=>e.canopy&&e.hits.length===0&&!e.tethered));
  assert.equal(JSON.stringify(tarp),before);
  assert.ok(game.play(rope,ropePlan));
  assert.ok(game.play(tarp,tarpPlan));
  assert.deepEqual(rope.allies.map(x=>x.hp),[20,22]);
  assert.deepEqual(tarp.allies.map(x=>x.hp),[20,32]);
  assert.deepEqual(tarp.events.filter(e=>e.kind==='guard').map(e=>e.target),['coal','mist']);
  assert.equal(game.can(tarp,0,'tarp-boat'),false);
  const split=[move('cut',0),move('anchor',1)];
  assert.equal(game.preview(rope,split)[1].interrupted,'moored');
  assert.equal(game.preview(tarp,split)[1].interrupted,null);
  assert.ok(game.play(rope,split)&&game.play(tarp,split));
  assert.deepEqual(rope.allies.map(x=>x.hp),[20,22]);
  assert.deepEqual(tarp.allies.map(x=>x.hp),[12,24]);
  // Redirecting Bruma's T2 strike to Rastra sets up its defeat before T3;
  // the tarp then protects Bruma's HP going into the still-live Quebranto hit.
  for(const canvas of [false,true]){
    const s=B('boat',false,canvas);
    assert.ok(game.play(s,[move('cut',0),move('anchor',1)]));
    assert.ok(game.play(s,[canvas?move('tarp-boat'):move('moor',0),move('anchor',1)]));
    assert.ok(game.play(s,split));
    assert.deepEqual(s.allies.map(x=>x.hp),canvas?[20,14]:[20,4]);
  }
});

test('Ascua may intercept one aimed hit for Bruma at a cost without redirecting area attacks',()=>{
  const move=(id,target)=>({id,target}), normal=move('guard'), intercept=move('interpose'), crank=move('winch');
  const B=()=>game.startPier(true,false);
  const a=B(), b=B();
  assert.equal(game.can(game.startPractice(),0,'interpose'),false);
  assert.equal(game.can(game.startPier(true,true,true),0,'interpose'),false,'The decoy already diverts the only aimed blow.');
  assert.equal(game.can(game.startBreakwater('boat',false),0,'interpose'),false);
  assert.equal(game.can(a,1,'interpose'),false);
  assert.equal(game.can(a,0,'interpose'),true);
  assert.ok(game.play(a,[normal,crank])&&game.play(b,[intercept,crank]));
  assert.deepEqual(a.allies.map(x=>[x.hp,x.focus]),[[27,3],[30,3]]);
  assert.deepEqual(b.allies.map(x=>[x.hp,x.focus]),[[20,2],[44,3]]);
  const lost=B(); lost.allies[0].hp=1;
  const beforeIntercept=game.forecast(lost,[intercept,crank]).threats;
  assert.equal(beforeIntercept[0].hits[0].falls,true);
  assert.equal(beforeIntercept[1].interposed,undefined,'An ally who already fell cannot intercept.');
  assert.deepEqual(beforeIntercept[1].hits,[{target:1,loss:14}]);
  const stamp=JSON.stringify(a);
  const guarded=game.forecast(a,[normal,crank]), covered=game.forecast(a,[intercept,crank]);
  assert.equal(JSON.stringify(a),stamp);
  assert.equal(guarded.winch.advances,false);
  assert.equal(covered.winch.advances,true);
  assert.deepEqual(covered.threats[0].interposed,{target:0,from:1});
  assert.deepEqual(covered.threats[0].hits,[{target:0,loss:10}]);
  assert.deepEqual(covered.threats[1].hits,[{target:0,loss:5},{target:1,loss:10}]);
  const pier=structuredClone(a);
  assert.ok(game.play(pier,[normal,crank]));
  assert.equal(pier.allies[1].hp,0);
  assert.equal(pier.progress,1);
  assert.ok(game.play(a,[intercept,crank]));
  assert.deepEqual(a.allies.map(x=>x.hp),[12,20]);
  assert.equal(a.progress,2);
  assert.ok(game.play(a,[normal,move('mend',0)]));
  assert.ok(game.play(a,[normal,crank]));
  assert.deepEqual(a.allies.map(x=>x.hp),[3,6]);
  assert.equal(game.result(a),'escaped');
  const station=game.start('drain');
  assert.equal(game.can(station,0,'interpose'),false);
  assert.ok(game.play(station,[move('cut',1),move('anchor',0)]));
  assert.equal(game.can(station,0,'interpose'),true);
  assert.ok(game.play(station,[intercept,move('unhook',1)]));
  assert.equal(game.chainState(station),'freed');
  assert.deepEqual(station.allies.map(x=>x.hp),[11,34]);
});

test('Bajo and Grúa shift single-target sorting blows and reward different crane-side operators', () => {
  const H=game.harbor, o=(id,target)=>({id,target});
  function arrive(side){
    const s=H.start('released');
    if(side==='bajo') {
      assert.ok(H.play(s,'rope')); assert.ok(H.play(s,'move','bajo'));
    } else {
      assert.ok(H.play(s,'move','escollera')); assert.ok(H.play(s,'move','grua'));
    }
    assert.ok(H.play(s,'move','gancho'));
    assert.equal(s.approach,side);
    return game.startSorting(s.found,s.approach);
  }
  const plans={
    grua:[[o('cut',1),o('anchor',1)],[o('cut',1),o('ward')],[o('catch-cart'),o('mend',1)]],
    bajo:[[o('cut',1),o('ward')],[o('cut',1),o('anchor',0)],[o('guard'),o('catch-cart')]]
  };
  for(const [side,strategy,result,hp,claim] of [
    ['grua','grua','sorting',[12,20],'safe'],['bajo','grua','missed',[0,34],'down'],
    ['bajo','bajo','sorting',[19,20],'safe'],['grua','bajo','sorting',[12,15],'safe']
  ]){
    const s=arrive(side), base=game.startSorting('hook');
    assert.deepEqual(s.allies,base.allies); assert.deepEqual(s.foes,base.foes);
    for(const [i,pair] of plans[strategy].entries()){
      if(i===2)assert.equal(game.forecast(s,pair).claim,claim);
      assert.ok(game.play(s,pair));
    }
    assert.equal(game.result(s),result);
    assert.deepEqual(s.allies.map(x=>x.hp),hp);
    assert.ok(game.up(s.foes[0]));
  }
  const left=arrive('bajo'), right=arrive('grua');
  for(const turn of [1,2,3]){
    left.turn=right.turn=turn;
    assert.deepEqual(game.intentions(left),game.intentions(right).map(hit=>({
      ...hit,targets:hit.targets.length===1?[1-hit.targets[0]]:hit.targets
    })));
  }
  const order=game.startSorting('order','bajo');
  assert.deepEqual(order,game.startSorting('order'));
  assert.equal(game.sortingWindows.order,2);
});

test('you may leave conscious chained Lumbre only after Vigía falls, without resolving another turn', () => {
  const attack=[{id:'cut',target:0},{id:'anchor',target:0}];
  const s=start('drain');
  assert.equal(game.canWithdraw(s),false);
  assert.equal(game.withdraw(s),false);
  assert.ok(play(s,attack)); assert.equal(game.canWithdraw(s),false);
  assert.ok(play(s,attack)); assert.equal(game.canWithdraw(s),true);
  const stayed=structuredClone(s);
  assert.ok(game.withdraw(s));
  assert.equal(result(s),'empty'); assert.equal(game.chainState(s),'taut');
  for(const key of ['turn','allies','foes','log','events'])assert.deepEqual(s[key],stayed[key]);
  assert.equal(game.canWithdraw(s),false); assert.equal(game.withdraw(s),false);
  assert.ok(play(stayed,[{id:'cut',target:1},{id:'ward'}]));
  assert.equal(game.chainState(stayed),'loose'); assert.equal(game.canWithdraw(stayed),true);
  assert.ok(play(stayed,[{id:'unhook',target:1},{id:'ward'}]));
  assert.equal(result(stayed),'rescue'); assert.equal(game.canWithdraw(stayed),false);
  const practice=game.startPractice();practice.foes[0].hp=0;
  assert.equal(game.canWithdraw(practice),false);
  const stage=game.startPier(false);stage.foes[0].hp=0;
  assert.equal(game.canWithdraw(stage),false);
});

test('Bruma can open the low Embarcadero in Remolino only with two living allies and the paired cover', () => {
  const B=game.startBank, o=(id,target)=>({id,target}), clone=structuredClone;
  const s=B('low'), quick=B('low'), ward=o('ward'), anchor=o('anchor',1), guard=o('guard');
  assert.equal(game.bankCoverWindow(s),false);
  assert.ok(play(quick,[o('cut',0),ward]));
  assert.ok(play(quick,[o('escort',0),o('anchor',0)]));
  assert.equal(result(quick),'bank');
  assert.ok(play(s,[guard,ward]));
  assert.equal(game.bankCoverWindow(s),false);
  assert.equal(game.forecast(s,[o('escort',0),anchor]).escort.state,'blocked');
  assert.ok(play(s,[guard,anchor]));
  assert.equal(game.bankCoverWindow(s),true);
  const solo=clone(s), drained=clone(s);
  solo.allies[0].hp=0; drained.allies[1].focus=game.skills.ward.cost-1;
  assert.equal(game.bankCoverWindow(solo),false,'No window when the required escort has already fallen.');
  assert.equal(game.bankCoverWindow(drained),false,'A coalition that cannot pay for coverage cannot open the lower lane.');
  assert.equal(game.intentions(s)[0].title,'Remolino');
  const cover=[o('escort',0),ward], before=JSON.stringify(s);
  const plain=clone(s), other=clone(s), high=clone(s), brumaFalls=clone(s), escortFalls=clone(s);
  const late=clone(s); high.route='high'; brumaFalls.allies[1].hp=4; escortFalls.allies[0].hp=4;
  assert.equal(game.forecast(s,[o('escort',0),anchor]).escort.state,'blocked');
  const prediction=game.forecast(s,cover);
  assert.equal(prediction.escort.state,'safe');
  assert.equal(prediction.escort.cover,true);
  assert.equal(JSON.stringify(s),before);
  assert.ok(play(s,cover));
  assert.equal(result(s),'bank');
  assert.deepEqual(s.allies.map(x=>x.hp),[13,14]);
  assert.deepEqual(s.foes.map(x=>x.hp),[26,15]);
  assert.ok(play(plain,[o('escort',0),anchor]));
  assert.equal(result(plain),null);
  assert.equal(plain.escort.state,'blocked');
  assert.equal(game.forecast(other,[o('escort',1),ward]).escort.state,'blocked');
  assert.equal(game.forecast(high,cover).escort.state,'blocked');
  assert.equal(game.forecast(brumaFalls,cover).escort.state,'blocked');
  assert.equal(game.forecast(escortFalls,cover).escort.state,'down');
  assert.ok(play(late,[guard,anchor]));
  assert.equal(game.bankCoverWindow(late),false);
  const captive=B('low','captive');captive.turn=3;
  assert.equal(game.bankCoverWindow(captive),false);
});

test('wiring Desagüe funds first-turn coverage but concentrates the same Arc on Bruma', () => {
  const B=game.start, o=(id,target)=>({id,target});
  const plain=B('drain'), wired=B('drain',true), defended=B('drain',true);
  assert.deepEqual(B('signal',true),B('signal'));
  assert.equal(plain.allies[1].focus,1);
  assert.equal(wired.allies[1].focus,2);
  assert.equal(game.can(plain,1,'ward'),false);
  assert.equal(game.can(wired,1,'ward'),true);
  assert.deepEqual(intentions(plain)[0],{foe:0,title:'Arco de choque',power:10,targets:[0,1]});
  assert.deepEqual(intentions(wired)[0],{foe:0,title:'Arco al cable',power:20,targets:[1]});
  assert.deepEqual(intentions(wired)[1],intentions(plain)[1]);
  const offense=[o('cut',1),o('anchor',0)], cover=[o('cut',1),o('ward')];
  for(const [s,p,hp,watch,pulse] of [
    [plain,offense,[18,34],37,2],[wired,offense,[28,24],37,3],[defended,cover,[32,35],48,1]
  ]){
    const future=game.forecast(s,p);
    assert.ok(play(s,p));
    assert.deepEqual(s.allies.map(x=>x.hp),hp);
    assert.equal(s.foes[0].hp,watch); assert.equal(s.allies[1].focus,pulse);
    assert.equal(future.chain,'loose');
    assert.equal(game.chainState(s),'loose');
    assert.equal(intentions(s)[0].title,'Vía de impacto','No continuing cable charge.');
  }
  assert.equal(game.can(defended,1,'mend',0),false);
  const rescue=[o('unhook',1),o('anchor',0)], finish=[o('cut',0),o('anchor',0)];
  for(const s of [plain,wired,defended]){
    assert.ok(play(s,rescue)); assert.ok(play(s,finish));
    if(s===defended)assert.ok(play(s,finish));
    assert.equal(result(s),'rescue');
    assert.equal(s.foes[1].hp,12);
  }
  assert.equal(game.startPractice().allies[1].focus,2);
  assert.equal(intentions(game.startPractice())[0].title,'Arco de choque');
});

test('the same late crane plan fails with the decoy but succeeds using a reserved Lumbre relay', () => {
  const B=game.startPier,o=(id,target)=>({id,target}), decoy=B(true,true,true), reserve=B(true,true,false);
  for(const s of [decoy,reserve]){
    assert.ok(play(s,[o('winch',0),o('ward')]));
    assert.ok(play(s,[o('guard'),o('winch',0)]));
    assert.equal(s.progress,2);
  }
  assert.equal(game.forecast(decoy,[o('winch',0),o('anchor',0)]).winch.advances,false);
  assert.ok(play(decoy,[o('winch',0),o('anchor',0)]));
  assert.equal(decoy.allies[0].hp,0);
  assert.ok(play(decoy,[null,o('winch',0)]));
  assert.equal(result(decoy),'defeat');
  assert.equal(decoy.progress,2);
  const relief=game.forecast(reserve,[o('winch',1),o('anchor',0)]).winch;
  assert.equal(relief.relevo,true);
  assert.ok(play(reserve,[o('winch',1),o('anchor',0)]));
  assert.equal(result(reserve),'escaped');
  assert.deepEqual(reserve.allies.map(x=>x.hp),[0,6]);
  assert.equal(reserve.relevo,false);
});

test('Bruma can unprepare coverage before moving, but still only covers one step and never a wait', () => {
  const H=game.lookout, s=H.start('mist',true), lost=H.start('mist',true), waiting=H.start('mist',true);
  assert.ok(H.play(s,'talent'));assert.equal(H.can(s,'talent'),true);
  assert.equal(s.shroud,true);assert.equal(s.spent,false);assert.equal(s.turn,0);assert.equal(H.light(s),4);
  assert.ok(H.play(s,'talent'));assert.equal(s.shroud,false);assert.equal(s.spent,false);
  assert.equal(s.turn,0);assert.equal(H.light(s),4);
  assert.ok(H.play(s,'tile',7));assert.ok(H.play(s,'tile',4));
  assert.equal(H.light(s),1);assert.ok(H.play(s,'talent'));assert.ok(H.play(s,'tile',1));
  assert.equal(s.caught,false);assert.match(s.cue,/cubrió/);
  assert.equal(s.shroud,false);assert.equal(s.spent,true);assert.equal(H.can(s,'talent'),false);
  assert.ok(H.play(s,'tile',2));assert.equal(s.done,true);assert.equal(s.turn,4);
  assert.ok(H.play(lost,'talent'));assert.ok(H.play(lost,'tile',7));assert.ok(H.play(lost,'tile',4));
  assert.ok(H.play(lost,'tile',1));assert.equal(lost.caught,true);
  assert.ok(H.play(waiting,'tile',7));assert.ok(H.play(waiting,'talent'));
  assert.ok(H.play(waiting,'wait'));assert.equal(waiting.caught,true);
});

test('the draft forecast identifies which boat ally can trap a standing Rastra before selection', () => {
  const B=game.startBreakwater,o=(id,target)=>({id,target}), s=B('boat',false);
  assert.ok(play(s,[o('cut',1),o('anchor',1)]));
  const next=p=>game.forecast(s,p).threats.find(t=>t.grabsCabo);
  assert.deepEqual(next([null,null]).targets,[0]);
  assert.equal(next([null,o('anchor',0)]).interrupted,null);
  assert.equal(next([null,o('anchor',1)]).interrupted,'down');
  assert.equal(next([o('moor',0),o('anchor',0)]).tethered,true);
  assert.equal(next([o('moor',1),o('anchor',0)]).tethered,undefined);
  assert.equal(s.used,false);
});

test('Cabina previews damage to Lumbre only if the grounded opening also hits her', () => {
  const B=game.start, o=(id,target)=>({id,target}), cabin=B('signal'), ground=o('ground');
  const hp=cabin.foes[1].hp;
  assert.equal(game.forecast(cabin,[o('cut',0),ground]).groundInjury,undefined);
  assert.equal(game.forecast(cabin,[null,ground]).groundInjury,undefined);
  const wound=game.forecast(cabin,[o('cut',1),ground]);
  assert.equal(wound.chain,'loose');
  assert.equal(wound.chainActor,'mist');
  assert.equal(wound.groundInjury,19);
  assert.equal(game.forecast(cabin,[o('storm'),ground]).groundInjury,23);
  assert.equal(game.forecast(cabin,[o('cut',1),o('anchor',1)]).groundInjury,undefined);
  assert.equal(game.forecast(B('drain'),[o('cut',1),null]).groundInjury,undefined);
  assert.equal(cabin.foes[1].hp,hp);
  assert.ok(play(cabin,[o('cut',1),ground]));
  assert.equal(cabin.foes[1].hp,wound.groundInjury);
  assert.ok(play(cabin,[o('unhook',1),o('anchor',0)]));
  assert.equal(game.chainState(cabin),'freed');
});

test('private cabinet only commits an inserted prop when the paper is taken',()=>{
  const {start,play}=game.registry;
  for(const [put,slot] of [['brace','reel'],['tablet','tablet']]){
    const s=start('keep',true), fresh=structuredClone(s);
    assert.ok(play(s,put));
    assert.notEqual(s[slot],'held');
    assert.ok(play(s,'retrieve'));
    assert.deepEqual(s,fresh);
    assert.equal(play(s,'retrieve'),false);
    assert.ok(play(s,put));
    assert.ok(play(s,'take'));
    assert.equal(play(s,'retrieve'),false);
    assert.notEqual(s[slot],'held');
  }
  const signed=start('publish',true);
  assert.ok(play(signed,'unlock'));
  assert.equal(play(signed,'retrieve'),false);
});

test('Hook parapet trades immediate survival for the T3 operator; Roldana still deals area damage',()=>{
  const G=game, o=(id,target)=>({id,target}), hp=s=>s.allies.map(x=>x.hp);
  const base=G.startSorting('hook','grua');
  assert.equal(G.can(base,1,'brace-cart',1),false);
  assert.ok(G.play(base,[o('cut',0),o('anchor',0)]));
  const later=structuredClone(base), now=structuredClone(base), risky=structuredClone(base);
  const signed=G.startSorting('order');
  G.play(signed,[o('cut',1),o('anchor',1)]);
  assert.equal(G.can(signed,1,'brace-cart',1),false);
  assert.equal(G.can(base,0,'brace-cart',0),false);
  const prep=[o('guard'),o('brace-cart',1)];
  assert.equal(G.forecast(later,prep).parapet,1);
  assert.equal(later.braceCart,undefined);
  assert.ok(G.play(later,prep)); assert.deepEqual(hp(later),[6,16]); assert.equal(later.allies[1].focus,2);
  assert.ok(G.play(now,[o('guard'),o('ward')])); assert.deepEqual(hp(now),[6,22]);
  const final=[o('guard'),o('catch-cart')];
  const forecast=G.forecast(later,final);
  assert.equal(forecast.threats[0].parapet,1); assert.equal(forecast.threats[1].parapet,undefined);
  assert.ok(G.play(later,final));assert.deepEqual(hp(later),[1,6]);assert.equal(G.result(later),'sorting');
  assert.ok(G.play(now,final));assert.deepEqual(hp(now),[1,0]);assert.equal(G.result(now),'missed');
  assert.ok(G.play(risky,[o('cut',1),o('brace-cart',1)]));assert.deepEqual(hp(risky),[0,16]);
  assert.ok(G.play(risky,[null,o('catch-cart')]));assert.deepEqual(hp(risky),[0,6]);
  const wrong=structuredClone(base);
  assert.ok(G.play(wrong,[o('guard'),o('brace-cart',0)]));assert.ok(G.play(wrong,final));
  assert.equal(G.result(wrong),'missed');
});

test('Acompasar only adds one actual crane advance after the yard is clear',()=>{
  const G=game, o=(id,target)=>({id,target}), s=G.startPier(true,true);
  const together=[o('winch',0),o('sync-winch')];
  assert.equal(G.play(s,together),false);
  for(const [a,b] of [[0,0],[0,1],[1,1]])assert.ok(G.play(s,[o('cut',a),o('anchor',b)]));
  assert.equal(s.progress,0); assert.equal(G.result(s),null);
  const lone=structuredClone(s);lone.allies[1].hp=0;lone.allies[1].state='down';
  assert.equal(G.can(lone,0,'sync-winch'),false);
  assert.ok(G.play(lone,[o('winch',0),null]));assert.equal(lone.progress,1);
  assert.equal(G.play(s,[o('winch',0),o('winch',0)]),false);
  assert.equal(G.play(s,[o('winch',1),o('sync-winch')]),false);
  assert.equal(G.play(s,[o('guard'),o('sync-winch')]),false);
  assert.equal(G.forecast(s,together).winch.extra,1);
  assert.equal(s.progress,0);
  assert.ok(G.play(s,together));assert.equal(s.progress,2);assert.equal(s.relevo,true);
  assert.equal(G.play(s,together),false);
  assert.ok(G.play(s,[o('guard'),o('winch',0)]));
  assert.equal(G.result(s),'escaped');assert.equal(s.turn-1,5);
});

test('a saved Eco catches solo Quebranto at the rock only on his Costado angle',()=>{
  const G=game, o=(id,target)=>({id,target}), echo=[o('echo',0),o('anchor',0)], hp=s=>s.allies.map(x=>x.hp);
  const reach=route=>{const s=G.startBreakwater(route,true);G.play(s,[o('guard'),o('anchor',1)]);for(let t=0;t<2;t++)G.play(s,[o('cut',1),o('mend',1)]);return s;};
  const s=reach('east'), plain=structuredClone(s);
  assert.deepEqual(hp(s),[4,26]); assert.equal(s.foes[1].hp,0);
  assert.ok(G.can(s,0,'echo',0));
  assert.equal(G.forecast(s,echo).threats[0].rock,true);
  const emitterFalls=structuredClone(s);emitterFalls.foes[0].hp=11;
  assert.equal(G.forecast(emitterFalls,echo).threats[0].echoLost,0);

  assert.equal(s.used,false);
  assert.ok(G.play(s,echo));assert.deepEqual(hp(s),[4,26]);assert.equal(s.foes[0].hp,23);assert.equal(s.used,true);
  assert.ok(G.play(s,[o('cut',0),o('anchor',0)]));assert.equal(G.result(s),'shore');
  assert.ok(G.play(plain,[o('guard'),o('anchor',0)]));assert.deepEqual(hp(plain),[0,26]);
  const wrongAngle=reach('east');wrongAngle.turn=5;assert.equal(G.can(wrongAngle,0,'echo',0),false);
  assert.equal(G.can(reach('boat'),0,'echo',0),false);
  const receiverFalls=G.startBreakwater('east',true);receiverFalls.turn=4;receiverFalls.foes[1].hp=4;
  const loses=G.forecast(receiverFalls,[o('echo',0),o('anchor',1)]).threats[0];
  assert.equal(loses.rock,undefined);assert.equal(loses.echoLost,1);
});

test('one rescuer holds the release order; either partner can still coordinate a different protection',()=>{
  const G=game, o=(id,target)=>({id,target}), s=G.start('drain');
  assert.ok(G.play(s,[o('cut',1),o('anchor',0)]));
  const clone=structuredClone(s);
  assert.equal(G.play(s,[o('unhook',1),o('unhook',1)]),false);
  assert.deepEqual(s,clone);
  assert.ok(G.play(s,[o('unhook',1),o('ward')]));
  assert.ok(G.play(clone,[o('interpose'),o('unhook',1)]));
  assert.equal(s.foes[1].state,'freed');assert.equal(clone.foes[1].state,'freed');
  assert.deepEqual(s.allies.map(x=>[x.hp,x.focus]),[[18,3],[27,1]]);
  assert.deepEqual(clone.allies.map(x=>[x.hp,x.focus]),[[11,3],[34,2]]);
});

test('Postigo signal trades one initial pulse for the first Farol without healing or granting relief',()=>{
  const G=game, o=(id,target)=>({id,target}), s=G.startPier(true,false,'signal'), normal=G.startPier(true,false);
  assert.equal(s.allies[1].focus,2);assert.equal(normal.allies[1].focus,3);
  assert.equal(s.relevo,false);assert.equal(s.pierDecoy,true);
  assert.equal(G.startPier(false,false,'signal').pierDecoy,false);
  const inverse=structuredClone(s);
  for(const x of [s,normal]){
    assert.ok(G.play(x,[o('cut',0),o('winch',0)]));
    if(x===s)assert.match(x.log[0],/golpes de Lumbre/);
    assert.ok(G.play(x,[o('winch',0),o('mend',0)]));
  }
  assert.deepEqual(normal.allies.map(x=>x.hp),[20,0]);
  assert.ok(G.play(s,[o('guard'),o('winch',0)]));
  assert.deepEqual(s.allies.map(x=>x.hp),[6,13]);assert.equal(G.result(s),'escaped');
  assert.ok(G.play(inverse,[o('winch',0),o('ward')]));
  assert.equal(G.can(inverse,1,'mend',0),false);
});
