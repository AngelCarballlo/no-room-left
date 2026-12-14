(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.Marea=factory();
})(globalThis,()=>{
  const units={
    coal:{name:'Ascua', role:'Hostigadora', hp:36}, mist:{name:'Bruma', role:'Custodio', hp:44},
    watch:{name:'Vigía', role:'Máquina de andén', hp:48}, captive:{name:'Lumbre', role:'Criatura encadenada', hp:34},
    clamp:{name:'Mordaza', role:'Vigila la grúa', hp:32}, lantern:{name:'Farol', role:'Patrulla flotante', hp:35},
    crusher:{name:'Quebranto', role:'Centinela de la piedra', hp:34}, trawl:{name:'Rastra', role:'Arrastra los cabos', hp:28},
    cimbra:{name:'Cimbra', role:'Vigila el embarcadero', hp:26}, sonda:{name:'Sonda', role:'Vigila la escalera', hp:26},
    buril:{name:'Buril',role:'Sello vivo',hp:34}, roldana:{name:'Roldana',role:'Guardagujas',hp:30}
  };
  const sets=[['cut','storm','guard','unhook'],['anchor','mend','ward','unhook']];
  const sortingWindows={order:2,hook:3};
  const actions=(s,who)=>s.stage==='sorting'?[...sets[who].slice(0,-1),s.route==='order'?'audit':'catch-cart',...(s.route==='hook'&&s.turn===2&&who===1?['brace-cart']:[])]:
    s.stage==='pier'?[...sets[who].slice(0,-1).map(id=>craneSync(s)&&['cut','anchor'].includes(id)?'sync-winch':id),'winch',...(who===0?['interpose']:[])]:
    s.stage==='shore'?[...sets[who].slice(0,-1),s.route==='east'?'echo':s.boatTarp?'tarp-boat':'moor']:
    s.stage==='bank'?(s.allies[who].id==='captive'?['charge','follow','guard','escort']:
      [...sets[who].slice(0,-1),'escort',...(who===0&&s.kit&&s.allies[0].hp<s.allies[0].max?['dress']:[])]):
    s.route==='signal'&&s.turn===1&&who===1?['anchor','ground','ward','unhook']:
    who===0&&!s.practice?[...sets[who],'interpose']:sets[who];
  const releaseAt=16;
  const skills={
    cut:{name:'Tajo brasa', help:'15 daño · un blanco', target:true, cost:0, kind:'attack', power:15},
    charge:{name:'Embate', help:'12 daño · un blanco', target:true, cost:0, kind:'attack', power:12},
    follow:{name:'Tirón de cadena', help:'8 · +7 al mismo blanco', target:true, cost:1, kind:'follow', power:8},
    storm:{name:'Abanico', help:'11 daño por rival', cost:2, kind:'attack', power:11},
    ground:{name:'Poner a tierra', help:'Turno 1 · sin herir', cost:3, kind:'ground'},
    echo:{name:'Eco cruzado', help:'Rebota al otro rival', target:true, cost:0, kind:'tactic'},
    moor:{name:'Amarrar barca', help:'Un aliado · todo el turno', target:true, ally:true, cost:0, kind:'tactic'},
    'tarp-boat':{name:'Izar lona', help:'Ambos a cubierto · un turno', cost:0, kind:'tactic'},
    escort:{name:'Escoltar a Iria', help:'Abre un paso y resiste', target:true, cost:0, kind:'escort'},
    'sync-winch':{name:'Acompasar',help:'Con un giro aliado · +1',cost:0,kind:'winch'},
    winch:{name:'Girar grúa', help:'Cuenta si sobrevives', cost:0, kind:'winch'},
    audit:{name:'Cotejar orden',help:'En Sello · Buril en pie',cost:0,kind:'claim'},
    'brace-cart':{name:'Parapeto',help:'Bloquea a Buril en Bifurcación',target:true,ally:true,cost:2,kind:'brace'},
    'catch-cart':{name:'Trabar carro',help:'En Bifurcación · resiste',cost:0,kind:'claim'},
    guard:{name:'Cubrirse', help:'Reduce daño recibido', cost:0, kind:'guard'},
    interpose:{name:'Interponerse',help:'Recibe un golpe por Bruma',cost:1,kind:'guard'},
    dress:{name:'Vendaje', help:'Cúbrete y cura hasta 8 PV', cost:0, kind:'guard', power:8},
    unhook:{name:'Liberar', help:'Lumbre: '+releaseAt+' PV o menos', target:true, cost:1, kind:'rescue'},
    anchor:{name:'Golpe de marea', help:'11 daño · un blanco', target:true, cost:0, kind:'attack', power:11},
    mend:{name:'Restituir', help:'+14 PV a un aliado', target:true, ally:true, cost:2, kind:'heal', power:14},
    ward:{name:'Dar cobertura', help:'Protege a los dos', cost:2, kind:'ward'}
  };
  const shared=id=>id==='winch'||id==='escort'||['tactic','claim','rescue'].includes(skills[id]?.kind);
  function unit(id,focus=0) { const {hp} = units[id]; return {id,hp,max:hp,focus,state:'up'}; }
  function start(route,wired=false) {
    if(!['drain','signal'].includes(route)) throw Error('Ruta desconocida');
    const fedDrain=route==='drain'&&wired;
    const allies=[unit('coal',2),unit('mist',route==='signal'?3:fedDrain?2:1)];
    const foes=[unit('watch'),unit('captive')];
    if(route==='drain') foes[1].hp=27;
    return {route,...(fedDrain?{fedDrain}:{}),allies,foes,turn:1,log:[],events:[]};
  }
  function startPractice(){
    const s=start('drain');
    s.practice=true; s.allies[0].hp=7; s.allies[1].focus=2; s.foes[1].hp=12;
    return s;
  }
  const craneGoal=3;
  const craneSync=s=>s.stage==='pier'&&s.progress<craneGoal-1&&s.allies.every(up)&&!s.foes.some(up);
  const plainWinch=p=>p?.id==='winch'&&p.target!==1;
  function startPier(rescued, lumbreWell=false, lure=false){
    const healthy=rescued&&lumbreWell, signal=rescued&&!lumbreWell&&lure==='signal';
    return {stage:'pier', progress:0, relevo:healthy&&lure!==true, pierDecoy:healthy&&lure===true||signal,
      ...(signal?{pierSignal:true}:{}),allies:[unit('coal',2),unit('mist',rescued&&!signal?3:2)],
      foes:[unit('clamp'),unit('lantern')], turn:1, log:[], events:[]};
  }
  function startBreakwater(route,heard,boatTarp=false){
    if(route!=='boat'&&!(route==='east'&&heard&&!boatTarp))throw Error('Ruta desconocida');
    return {stage:'shore',route,boatTarp,used:false,allies:[unit('coal',2),unit('mist',2)],
      foes:[unit('crusher'),unit('trawl')],turn:1,log:[],events:[]};
  }
  const bankLanes=['Embarcadero','Escalera'];
  function startBank(route,partner='mist',kit=false,signed=false){
    if(route!=='low'&&route!=='high')throw Error('No has cruzado a la ribera');
    if(partner!=='mist'&&partner!=='captive')throw Error('Compañero desconocido');
    return {stage:'bank',route,kit,signed,escaped:null,escort:null,allies:[unit('coal',2),unit(partner,2)],
      foes:[unit('cimbra'),unit('sonda')],turn:1,log:[],events:[]};
  }
  function startSorting(route,approach){
    if(!Object.hasOwn(sortingWindows,route))throw Error('Pista no recuperada');
    return {stage:'sorting',route,...(route==='hook'&&['bajo','grua'].includes(approach)?{approach}:{}),claim:null,allies:[unit('coal',2),unit('mist',2)],
      foes:[unit('buril'),unit('roldana')],turn:1,log:[],events:[]};
  }
  const up=x=>!!x&&x.state==='up'&&x.hp>0;
  const bankCoverWindow=s=>s.stage==='bank'&&s.route==='low'&&s.turn===3&&
    s.allies[1].id==='mist'&&s.allies.every(up)&&s.allies[1].focus>=skills.ward.cost&&up(s.foes[0]);
  const chainState=s=>{
    const unit=s.foes[1];
    if(unit.id!=='captive')return null;
    return up(unit)?(s.grounded||unit.hp<=releaseAt?'loose':'taut'):unit.state;
  };
  const amount=(x,n)=>{const prev=x.hp; x.hp=Math.max(0, Math.min(x.max,x.hp+n)); if(x.hp===0) x.state='down'; return Math.abs(x.hp-prev);};
  const canWithdraw=s=>!s.stage&&!s.practice&&!s.withdrew&&s.allies.some(up)&&!up(s.foes[0])&&s.foes[1].id==='captive'&&up(s.foes[1]);
  function withdraw(s){
    if(!canWithdraw(s))return false;
    s.withdrew=true;
    return true;
  }
  function result(s){
    if(s.practice&&s.turn>1)return s.allies.every(up)&&chainState(s)==='freed'?'practice-clear':'practice-fail';
    if(!s.allies.some(up)) return 'defeat';
    if(s.withdrew)return 'empty';
    if(s.stage==='bank') return s.escaped===null?null:'bank';
    if(s.stage==='sorting') return s.claim==='safe'?'sorting':s.turn>sortingWindows[s.route]?'missed':null;
    if(s.stage==='pier') return s.progress===craneGoal?'escaped':null;
    if(s.foes.some(up)) return null;
    if(s.stage==='shore') return 'shore';
    return s.foes[1].state==='freed'?'rescue':'empty';
  }
  const patterns=[
    [{title:'Arco de choque',targets:[0,1],power:10},{title:'Zarpazo tenso',targets:[0],power:8}],
    [{title:'Vía de impacto',targets:[1],power:15},{title:'Eco de cadenas',targets:[0,1],power:7}],
    [{title:'Garra de freno',targets:[0],power:15},{title:'Zarpazo tenso',targets:[1],power:9}]
  ];
  const pierPatterns=[
    [{title:'Pinza de proa',targets:[0],power:20},{title:'Haz cerrado',targets:[1],power:14}],
    [{title:'Arrastre',targets:[1],power:21},{title:'Destello',targets:[0,1],power:10}],
    [{title:'Pinza de proa',targets:[0],power:18},{title:'Haz rasante',targets:[0],power:12}]
  ];
  const shorePatterns=[
    [{title:'Golpe de costado',targets:[0],power:16},{title:'Cabo tenso',targets:[1],power:12}],
    [{title:'Resaca',targets:[0,1],power:10},{title:'Arrastre',targets:[0],power:15,grabsCabo:true}],
    [{title:'Espolón',targets:[1],power:18},{title:'Barrido',targets:[0,1],power:8}]
  ];
  const bankPatterns=[
    [{title:'Viga baja',targets:[0],power:14},{title:'Aguja de junco',targets:[1],power:12}],
    [{title:'Ola en la rampa',targets:[1],power:20},{title:'Gancho tenso',targets:[0],power:18}],
    [{title:'Remolino',targets:[0,1],power:7},{title:'Látigo de junco',targets:[0],power:16}]
  ];
  const sortingPatterns=[
    [{title:'Pico de tinta',targets:[0],power:16},{title:'Topetazo',targets:[1],power:16}],
    [{title:'Golpe de sello',targets:[0],power:17},{title:'Eje giratorio',targets:[0,1],power:12}],
    [{title:'Mordida de cuño',targets:[1],power:22},{title:'Rueda suelta',targets:[0,1],power:10}]
  ];
  const rockEchoWindow=s=>s.stage==='shore'&&s.route==='east'&&(s.turn-1)%shorePatterns.length===0&&up(s.foes[0])&&!up(s.foes[1]);
  function intentions(s){
    const cycle=s.stage==='sorting'?sortingPatterns:s.stage==='pier'?pierPatterns:s.stage==='shore'?shorePatterns:s.stage==='bank'?bankPatterns:patterns, row=cycle[(s.turn-1)%cycle.length];
    return s.foes.flatMap((f,i)=>{
      if(!up(f)) return [];
      const planned=s.fedDrain&&s.turn===1&&i===0?{title:'Arco al cable',power:20,targets:[1]}:row[i];
      const crossed=s.stage==='sorting'&&s.approach==='bajo'&&planned.targets.length===1;
      const targets=(crossed?[1-planned.targets[0]]:planned.targets).filter(j=>up(s.allies[j]));
      if(!targets.length) { const alive=s.allies.findIndex(up); if(alive>=0) targets.push(alive); }
      const flank=s.stage==='bank'&&s.turn===1&&i===(s.route==='low'?0:1);
      return [{foe:i,title:flank?'Fuera de ángulo':planned.title,power:planned.power-(flank?6:0),targets,...(planned.grabsCabo?{grabsCabo:true}:{})}];
    });
  }
  function can(s,who,id,target){
    const actor=s.allies[who], k=skills[id];
    if(result(s)!==null||!up(actor)||!k||!actions(s,who).includes(id)||k.cost>actor.focus) return false;
    if(k.kind==='tactic'&&(s.used||(id==='echo'&&!s.foes.every(up)&&!rockEchoWindow(s)))) return false;
    if(id==='interpose')return up(s.allies[1])&&intentions(s).some(e=>e.targets.length===1&&e.targets[0]===1&&
      !(s.pierDecoy&&s.turn===1&&s.foes[e.foe].id==='lantern'));
    if(k.kind==='claim') return s.turn===sortingWindows[s.route];
    if(id==='escort') return target===0||target===1;
    if(id==='winch') return target==null||target===0||target===1&&s.relevo;
    if(k.kind==='rescue') return target===1&&chainState(s)==='loose';
    if(!k.target) return true;
    return up((k.ally?s.allies:s.foes)[target]);
  }
  function play(s,plan){
    if(result(s)!==null||!Array.isArray(plan)||plan.length!==2) return false;
    if(!s.allies.every((a,i)=>up(a)?!!plan[i]&&can(s,i,plan[i].id,plan[i].target):plan[i]===null)) return false;
    if(plan.every(p=>shared(p?.id))||plan.some((p,i)=>p?.id==='sync-winch'&&!plainWinch(plan[1-i]))) return false;
    resolve(s,plan);
    return true;
  }
  function forecast(s,plan){
    if(result(s)!==null) return {threats:[],winch:null,chain:chainState(s)};
    const copy={...s,allies:s.allies.map(x=>({...x})),foes:s.foes.map(x=>({...x}))};
    const orders=s.allies.map((_,i)=>plan[i]&&can(s,i,plan[i].id,plan[i].target)?plan[i]:null);
    const threats=resolve(copy,orders);
    const operator=orders.findIndex(p=>p?.id==='winch');
    const winch=operator<0||orders.every(p=>p?.id==='winch')?null:{
      actor:copy.allies[operator].id, hp:copy.allies[operator].hp, advances:copy.progress>s.progress,
      ...(copy.progress-s.progress===2?{extra:1}:{}),
      ...(s.relevo&&!copy.relevo?{spent:true}:{}),
      ...(orders[operator].target===1&&copy.allies[operator].hp===0&&copy.progress>s.progress?{relevo:true}:{})
    };
    const chain=chainState(copy);
    let chainActor=null, groundInjury;
    if(chain!==chainState(s)){
      if(chain==='freed')chainActor=copy.events.find(e=>e.kind==='rescue')?.actor||null;
      if(chain==='loose'){
        const grounder=orders.findIndex(p=>p?.id==='ground');
        if(grounder>=0){
          chainActor=s.allies[grounder].id;
          if(copy.foes[1].hp<s.foes[1].hp)groundInjury=copy.foes[1].hp;
        }else{
          let hp=s.foes[1].hp;
          const loosens=copy.events.find(e=>e.ally&&e.kind==='attack'&&e.target==='captive'&&(hp-=e.amount)<=releaseAt);
          chainActor=loosens?.actor||null;
        }
      }
    }
    const missed=!copy.claim&&result(copy)==='missed'&&orders.every((p,i)=>!up(s.allies[i])||p);
    return {threats,winch,chain,chainActor,...(groundInjury?{groundInjury}:{}),escort:copy.escort,parapet:copy.braceCart,claim:missed?'missed':copy.claim};
  }
  const preview=(s,plan)=>forecast(s,plan).threats;
  function resolve(s,plan){
    const rockReady=rockEchoWindow(s);
    const sync=craneSync(s);
    const escorting=s.stage==='bank'?plan.findIndex(p=>p?.id==='escort'):-1;
    const coverWindow=escorting===0&&plan[0].target===0&&bankCoverWindow(s);
    const forecast=intentions(s).map(threat=>s.signed&&escorting>=0&&threat.foe===1?
      {...threat,targets:[escorting],title:'Busca a Iria'}:threat);
    const guard=[false,false], notes=[], events=[], threatened=[];
    const parapet=s.stage==='sorting'&&s.route==='hook'&&s.turn===3?s.braceCart:undefined;
    delete s.braceCart;
    const name=x=>units[x.id].name;
    function impact(by,victim,k,hits,ally){
      if(!up(victim)) return;
      const damage=amount(victim,-hits);
      notes.push(name(by)+' → '+name(victim)+' −'+damage);
      events.push({actor:by.id,target:victim.id,kind:k,amount:damage,ally});
    }
    const queue=plan.map((p,i)=>p?{...p,i}:null).filter(Boolean);
    const priority={brace:0,ward:0,guard:0,heal:1,ground:1,rescue:2,tactic:2,attack:3,follow:4,winch:5,escort:5,claim:5};
    let echo=-1, sheltered=-1, canopy=false, interpose=-1;
    queue.sort((a,b)=>priority[skills[a.id].kind]-priority[skills[b.id].kind]);
    for(const {id,target,i} of queue){
      const actor=s.allies[i], k=skills[id];
      actor.focus-=k.cost;
      if(k.kind==='guard'||k.kind==='ward') {
        if(k.kind==='ward') guard.fill(true); else guard[i]=true;
        if(id==='interpose')interpose=i;
        if(id==='dress'){
          s.kit=false;
          const healed=amount(actor,k.power);
          notes.push('Vendaje de Canal · '+name(actor)+' +'+healed+' PV');
          events.push({actor:actor.id,target:actor.id,kind:'heal',amount:healed});
        } else notes.push(name(actor)+' · '+k.name);
        events.push({actor:actor.id,kind:'guard'});
      } else if(k.kind==='brace'){
        s.braceCart=target;
        notes.push('Parapeto para '+name(s.allies[target])+' en Bifurcación');
      } else if(k.kind==='ground'){
        s.grounded=true;
        notes.push('Bruma afloja el cierre sin herir a Lumbre');
      } else if(k.kind==='heal'&&up(s.allies[target])){
        const patient=s.allies[target], healed=amount(patient,k.power);
        notes.push(name(patient)+' recupera '+healed+' PV');
        events.push({actor:actor.id,target:patient.id,kind:'heal',amount:healed});
      } else if(k.kind==='rescue'&&up(s.foes[1])){
        s.foes[1].state='freed';
        notes.push('Lumbre está libre.');
        events.push({actor:actor.id,target:'captive',kind:'rescue'});
      } else if(k.kind==='tactic'&&!s.used){
        s.used=true;
        if(id==='echo'){
          echo=target;
          notes.push(name(actor)+' · '+k.name);
        } else if(id==='tarp-boat'){
          canopy=true;
          notes.push('Ambos bajo la lona');
          for(const ally of s.allies)if(up(ally)) events.push({actor:actor.id,target:ally.id,kind:'guard'});
        } else {
          sheltered=target;
          notes.push(name(s.allies[target])+' se resguarda en la barca');
          events.push({actor:actor.id,target:s.allies[target].id,kind:'guard'});
        }
      } else if(k.kind==='follow'){
        const victim=s.foes[target];
        const together=up(victim)&&events.some(e=>e.ally&&e.kind==='attack'&&e.actor!==actor.id&&e.target===victim.id);
        if(together)notes.unshift('Tirón conjunto');
        impact(actor,victim,'attack',k.power+(together?7:0),true);
      } else if(k.kind==='attack'){
        const targets=k.target?[s.foes[target]]:s.foes;
        for(const victim of targets) impact(actor,victim,'attack',k.power,true);
      }
    }
    const rock=echo===0&&rockReady;
    const echoLost=echo<0?undefined:(rock?[echo]:[echo,1-echo]).find(i=>!up(s.foes[i]));
    if(echoLost!=null)notes.unshift('Eco gastado: '+name(s.foes[echoLost])+' cayó');
    for(const command of forecast){
      const enemy=s.foes[command.foe];
      const hits=[];
      const untying=enemy.id==='trawl'&&s.rastraTiedOn===s.turn;
      const diverted=enemy.id==='lantern'&&s.pierDecoy&&s.turn===1;
      const projected={...command,hits,interrupted:up(enemy)?(untying?'moored':diverted?'diverted':null):enemy.state};
      if(command.foe===echo&&echoLost!=null)projected.echoLost=echoLost;
      threatened.push(projected);
      if(!up(enemy)) continue;
      if(untying){notes.push('Rastra se suelta del cabo'); continue;}
      if(diverted){notes.unshift(s.pierSignal?'Los golpes de Lumbre atraen el haz':'Lumbre lleva el haz al vagón'); continue;}
      if(rock&&command.foe===0){
        projected.rock=true;
        notes.push('Eco · el costado de Quebranto rompe contra la roca');
        continue;
      }
      if(echo===command.foe){
        const other=1-echo, decoy=s.foes[other];
        if(up(decoy)){
          projected.redirected={foe:other,loss:Math.min(decoy.hp,command.power)};
          impact(enemy,decoy,'attack',command.power,false);
          continue;
        }
      }
      if(canopy){projected.canopy=true;continue;}
      let targets=command.targets;
      if(interpose>=0&&targets.length===1&&targets[0]===1&&up(s.allies[interpose])){
        projected.interposed={target:interpose,from:1};
        targets=[interpose]; interpose=-1;
        notes.push(name(s.allies[targets[0]])+' intercepta '+command.title.toLowerCase());
      }
      for(const i of targets) {
        if(i===sheltered){
          projected.sheltered=i;
          if(command.grabsCabo){
            projected.tethered=true;
            s.rastraTiedOn=s.turn+1;
            notes.unshift('Rastra queda amarrada');
          }
          continue;
        }
        if(i===parapet&&command.foe===0&&up(s.allies[i])){
          projected.parapet=i;
          notes.push('Parapeto protege a '+name(s.allies[i])+' de Buril');
          events.push({actor:s.allies[i].id,kind:'guard'});
          continue;
        }
        const damage=guard[i]?Math.ceil(command.power*.43):command.power;
        const loss=up(s.allies[i])?Math.min(s.allies[i].hp,damage):0;
        if(!loss) continue;
        impact(enemy,s.allies[i],'attack',damage,false);
        hits.push({...(!up(s.allies[i])?{falls:true}:{}),target:i,loss});
      }
    }
    if(s.stage==='pier'){
      const operator=plan.findIndex(p=>p?.id==='winch');
      if(operator>=0){
        const relief=plan[operator].target===1&&s.relevo;
        const standing=up(s.allies[operator]);
        if(relief){
          s.relevo=false;
          if(standing)notes.unshift('Relevo gastado: '+name(s.allies[operator])+' aguantó');
        }
        if(standing||(relief&&s.allies.some(up))){
          const joined=sync&&!relief&&plan[1-operator]?.id==='sync-winch';
          s.progress+=joined?2:1;
          if(joined)notes.push('Giro acompasado · dos avances');
          if(relief&&!standing)notes.unshift('Lumbre sostiene la manivela');
          notes.push('Grúa '+s.progress+' / '+craneGoal);
        } else notes.push('Se soltó la manivela');
      }
    }
    if(s.stage==='bank'){
      const i=escorting;
      s.escort=null;
      if(i>=0){
        const lane=plan[i].target, sentry=up(s.foes[lane]);
        const cover=coverWindow&&sentry&&plan[1]?.id==='ward'&&up(s.allies[1])&&up(s.allies[i]);
        const state=!up(s.allies[i])?'down':sentry&&!cover?'blocked':'safe';
        const needsCover=coverWindow&&state==='blocked'&&plan[1]?.id!=='ward';
        s.escort={state,lane,actor:s.allies[i].id,...(cover?{cover:true}:needsCover?{needsCover:true}:{})};
        if(state==='safe')s.escaped=lane;
        notes.unshift(state==='safe'?(cover?'Bruma cubre a Iria en el remolino':'Iria cruza por '+(lane===0?'el ':'la ')+bankLanes[lane].toLowerCase()):
          state==='blocked'?'El centinela cierra el paso':name(s.allies[i])+' cae antes de escoltar');
      }
    }
    if(s.stage==='sorting'){
      const i=plan.findIndex(p=>skills[p?.id]?.kind==='claim');
      if(i>=0){
        s.claim=!up(s.allies[i])?'down':s.route==='order'&&!up(s.foes[0])?'no-witness':'safe';
        notes.unshift({safe:'Carga interceptada',down:'Cae antes de alcanzar el carro','no-witness':'Buril no puede sellar la orden'}[s.claim]);
      }else if(s.turn===sortingWindows[s.route]&&s.allies.some(up)){
        notes.unshift('El vagón pasó sin '+(s.route==='order'?'cotejar':'trabar'));
      }
    }
    for(const ally of s.allies) if(up(ally)) ally.focus=Math.min(3,ally.focus+1);
    s.log=notes;
    s.events=events;
    s.turn++;
    return threatened;
  }
  const lookout=(()=>{
    const beam=[4,7,1];
    const roster=rescued=>rescued?['coal','mist','captive']:['coal','mist'];
    const adjacent=(a,b)=>Math.abs(a%3-b%3)+Math.abs(Math.floor(a/3)-Math.floor(b/3))===1;
    const light=s=>s.archiveSweep?2:beam[s.turn%beam.length];
    const noisyCut=s=>s.guide==='coal'&&s.at===8&&can(s,'talent');
    function start(guide,rescued,tarp=false){
      if(!roster(rescued).includes(guide)) throw Error('Guía no disponible');
      return {guide, at:6, turn:0, gate:false, shroud:false, tarp, spent:false, caught:false, done:false, cue:'', archiveSweep:false};
    }
    function can(s,kind,target){
      if(s.caught||s.done)return false;
      if(kind==='tile')return Number.isInteger(target)&&target>=0&&target<9&&adjacent(s.at,target)&&(s.gate||target!==5);
      if(kind==='wait')return true;
      if(kind!=='talent'||s.spent)return false;
      if(s.guide==='coal')return !s.gate&&adjacent(s.at,5);
      if(s.guide==='captive')return s.at===6;
      return true;
    }
    function play(s,kind,target){
      if(!can(s,kind,target))return false;
      const rings=kind==='talent'&&noisyCut(s);
      s.cue='';
      if(kind==='talent'){
        if(s.guide==='mist'){
          s.shroud=!s.shroud;
          s.cue=s.shroud?'Bruma cubre el siguiente paso.':'Bruma guarda la cobertura.';
          return true;
        }
        s.spent=true;
        if(s.guide==='coal'){s.gate=true;s.at=5;s.cue=rings?'El hierro suena al cortar.':'Ascua abre la reja.';}
        else {s.at=0;s.cue='Lumbre te guía por el desagüe.';}
      } else if(kind==='tile'){
        s.at=target;
      }
      const covered=kind==='tile'&&s.shroud;
      if(s.at===light(s)){
        if(covered)s.cue='Bruma te cubrió del foco.';
        else if(kind==='wait'&&s.tarp){s.tarp=false;s.cue='Te cubres con la lona.';}
        else s.caught=true;
      }
      if(kind==='tile'){if(covered)s.spent=true;s.shroud=false;}
      s.turn++;
      s.archiveSweep=rings;
      s.done=!s.caught&&s.at===2;
      return true;
    }
    return {start,roster,light,noisyCut,can,play};
  })();
  const beacon=(()=>{
    const supply=[2,1], goal=3;
    const start=tablet=>({turn:0,lamp:0,heard:false,tablet});
    const power=(s,ahead=0)=>supply[s.turn+ahead]||0;
    const ceiling=s=>s.lamp+supply.slice(s.turn).reduce((total,charge)=>total+charge,0);
    const result=s=>ceiling(s)<goal?'missed':power(s)?null:s.heard?'reply':'silent';
    const can=(s,path)=>result(s)===null&&(path==='lamp'||path==='bridge'&&s.tablet);
    function play(s,path){
      if(!can(s,path))return false;
      if(path==='bridge'){s.tablet=false;s.heard=true;s.lamp++;}
      else s.lamp+=power(s);
      s.turn++;
      return true;
    }
    function preview(s,path){
      const copy={...s};
      return play(copy,path)?ceiling(copy):null;
    }
    return {start,power,result,can,play,preview,goal};
  })();
  const registry=(()=>{
    function start(choice,tablet=false){
      if(choice!=='publish'&&choice!=='keep')throw Error('Falta el testimonio');
      return {gate:'closed',reel:choice==='publish'?'sent':'held',item:'',tablet:tablet?'held':'spent'};
    }
    function play(s,action){
      if(s.item)return false;
      if(s.gate==='open'){
        if(action==='take')s.item='plan';
        else if(action==='retrieve'&&(s.reel==='wedged'||s.tablet==='inserted')){
          if(s.reel==='wedged')s.reel='held';
          else s.tablet='held';
          s.gate='closed';
        }else return false;
      }else if(action==='unlock'&&s.reel==='sent')s.gate='open';
      else if(action==='brace'&&s.reel==='held'){
        s.reel='wedged'; s.gate='open';
      }else if(action==='tablet'&&s.reel==='held'&&s.tablet==='held'){
        s.tablet='inserted'; s.gate='open';
      }else if(action==='copy'&&s.reel==='held')s.item='note';
      else return false;
      return true;
    }
    return {start,play};
  })();
  const lock=(()=>{
    const limits={low:2,high:4}, floatWindow=[4,5];
    const canBoard=s=>s.water>=floatWindow[0]&&s.water<=floatWindow[1];
    function start(clue){
      if(clue!=='plan'&&clue!=='note')throw Error('Falta la cita de la esclusa');
      return {clue,water:1,turn:0,raised:false,bridge:false,float:'moored',purges:2,result:''};
    }
    function play(s,action){
      if(s.result)return false;
      if(s.float==='aboard'){
        if(action!=='tie-float')return false;
        s.result='float';
      }else if(action==='release-float'&&s.raised&&s.float==='moored')s.float='adrift';
      else if(action==='board-float'&&s.float==='adrift'){
        if(canBoard(s))s.float='aboard';
        else s.result='swept';
      }else if(action==='raise'&&!s.raised)s.raised=true;
      else if(action==='bridge'&&s.clue==='plan'&&!s.bridge)s.bridge=true;
      else if(action==='drain'&&s.purges){
        s.purges--;
        s.water=Math.max(0,s.water-5);
      }else if(action==='cross-low'&&s.raised)s.result=s.water<=limits.low?'low':'swept';
      else if(action==='cross-high'&&s.bridge)s.result=s.water<=limits.high?'high':'swept';
      else return false;
      s.turn++;
      if(!s.result)s.water+=2;
      return true;
    }
    return {start,play,limits,floatWindow,canBoard};
  })();
  const secondCrate=(()=>{
    function start(lane,rescued){
      if(![0,1].includes(lane))throw Error('Ribera no cruzada');
      return {lane,rescued,stage:'current'};
    }
    const moves={current:{hook:'tied'},tied:{open:'empty'},empty:{keep:'kept',release:'released'}};
    function play(s,action){
      const legal=moves[s.stage];
      if(!legal||!Object.hasOwn(legal,action))return false;
      s.stage=legal[action];
      return true;
    }
    return {start,play};
  })();
  const harbor=(()=>{
    const paths={dique:['pasarela','canal'],pasarela:['dique','taller'],taller:['pasarela'],
      canal:['dique','bajo','escollera'],bajo:['canal','gancho'],gancho:['bajo','grua'],
      escollera:['canal','grua'],grua:['escollera','gancho']};
    const nodes=Object.keys(paths);
    function start(source){
      if(!['kept','released'].includes(source))throw Error('Caja sin investigar');
      return {source,at:source==='kept'?'dique':'canal',rope:source==='kept'?'none':'ready',found:'',cue:''};
    }
    function can(s,kind,target){
      if(s.found)return false;
      if(kind==='rope')return ['ready','armed'].includes(s.rope)&&paths[s.at].includes('bajo');
      return kind==='move'&&paths[s.at].includes(target)&&(s.source==='kept'||!['dique','pasarela'].includes(target));
    }
    function play(s,kind,target){
      if(!can(s,kind,target))return false;
      if(kind==='rope'){s.rope=s.rope==='armed'?'ready':'armed'; return true;}
      s.cue='';
      if(target==='bajo'){
        const moored=s.rope==='armed';
        s.at=moored?'bajo':'escollera';
        if(moored)s.rope='spent';
        s.cue=moored?'El cabo te sujeta en el bajo.':'La corriente te deja en Escollera.';
      }else{
        if(target==='pasarela')s.cue='La placa abre el torno.';
        if(target==='gancho')s.approach=s.at;
        s.at=target;
        if(s.rope==='armed')s.rope='ready';
      }
      if(s.at==='taller'&&s.source==='kept')s.found='order';
      if(s.at==='gancho'&&s.source==='released')s.found='hook';
      return true;
    }
    return {start,nodes,can,play};
  })();
  const lastLoad=(()=>{
    function start(proof){
      if(!['order','hook'].includes(proof))throw Error('Prueba no recuperada');
      return {proof,load:'up',farero:'leaving',prepared:false};
    }
    function result(s){
      if(s.load==='fallen')return 'failed';
      if(s.load==='ground')return s.farero==='gone'?'rescued':s.farero==='caught'?'caught':null;
      return null;
    }
    function can(s,action){
      if(result(s))return false;
      if(action==='prepare')return !s.prepared&&s.load==='up'&&s.farero==='leaving';
      if(action==='lower')return s.load==='up';
      if(action==='gate')return s.farero==='leaving'||s.farero==='held';
      return action==='release'&&s.load==='ground'&&s.farero==='held';
    }
    function play(s,action){
      if(!can(s,action))return false;
      if(action==='prepare'){
        s.prepared=true;
        if(s.proof==='order')s.farero='held';
      }else if(action==='lower'){
        s.load='ground';
        if(s.farero==='leaving')s.farero='gone';
      }else if(action==='gate'){
        if(s.load==='up'&&!(s.proof==='hook'&&s.prepared))s.load='fallen';
        else s.farero='caught';
      }else s.farero='gone';
      return true;
    }
    return {start,result,can,play};
  })();
  return {units,sets,actions,skills,up,start,startPractice,startPier,startBreakwater,startBank,startSorting,sortingWindows,bankLanes,bankCoverWindow,craneGoal,plainWinch,rockEchoWindow,shared,play,intentions,forecast,preview,can,result,canWithdraw,withdraw,chainState,lookout,beacon,registry,lock,secondCrate,harbor,lastLoad};
});
