(() => {
  'use strict';
  const G=globalThis.Marea;
  const host=document.getElementById('game'), audio=document.getElementById('audio');
  let phase='intro', selectedRoute='', game=null, plan=[], actor=0, pending='', showing=false, feedbackTimer=0,
      sound=false, ctx=null, seenClue=false, lastEvents=[], departure=null, withdrawConfirm=false, drainPower=false;
  // This format records accepted campaign actions, never executable code or engine objects.
  const saveVersion=1, maxActions=1000, maxBytes=65536;
  let bridge=null, saving=false, replaying=false, actions=[], queuedSave=null, writing=false;
  try {
    if(window.parent!==window){
      const api=window.parent.GherkinSave;
      if(api&&typeof api.load==='function'&&typeof api.save==='function')bridge=api;
    }
  } catch { /* Cross-origin embeds and standalone play do not use account saves. */ }

  const names=x=>G.units[x.id].name, alive=x=>G.up(x);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const icons={attack:'✷',follow:'⌁',guard:'◇',ward:'◇',heal:'＋',ground:'⌁',rescue:'↔',winch:'↻',escort:'↗',tactic:'⌁',claim:'⌑'};
  const E={
    rescue:{label:'LUMBRE A SALVO',head:'Dos golpes en el cristal',body:'Lumbre golpea dos veces el cristal. Es la señal de la cinta de tu hermana.'},
    empty:{label:'SALIDA SIN LUMBRE',head:'Un asiento vacío',body:'Recoges el cierre roto de Lumbre. Al dorso, una dirección: Muelle 04.'},
    defeat:{label:'MISIÓN INTERRUMPIDA',head:'La puerta no se abre',body:'Bruma te arrastra hacia la primera salida antes de que baje la reja. Al otro lado de las vías, una voz golpea el cristal dos veces.',art:'mist'}
  };
  const destinations={
    train:{label:'Seguir el tren',work:'Cambiar la aguja',circuit:'Vía de servicio',done:'Subiste al tren',
      rescue:'Lumbre sube contigo. Golpea dos veces la puerta del siguiente vagón.',
      empty:'Llevas el cierre de Lumbre. El siguiente vagón va precintado.'},
    station:{label:'Proteger el andén',work:'Bajar la barrera',circuit:'Andén de carga',done:'Andén protegido',
      rescue:'Lumbre reúne a seis rezagados detrás de la verja.',
      empty:'Seis rezagados esperan detrás de la verja.'}
  };
  const knocks=['short','long'];
  const freightEntrance='<button class="primary" data-go="freight">Ir al postigo <span>→</span></button>';
  const revealPierChoices=()=>host.querySelector('.pier-approaches,[data-go="pier"]').scrollIntoView({block:'nearest'});
  const evacEntrance='<button class="primary" data-go="evac">Guiar a los rezagados <span>→</span></button>';
  const exits={
    canal:{name:'Canal',via:'el canal',item:'Botiquín',saved:'Botiquín a salvo',effect:'Ya hay vendas para los rezagados.',
      line:'M180 104 V76 H52 V52'},
    customs:{name:'Aduana',via:'la aduana',item:'Registro de salidas',saved:'Registro recuperado',effect:'Barca 17 · Firma de tu hermana.',
      line:'M180 104 V76 H308 V52'}
  };
  const crossingEntrance='<button class="primary" data-go="crossing">Ir al embarcadero <span>→</span></button>';
  const ferry={
    train:{action:'Reproducir la cinta',clue:'Dos golpes. El remolcador se acerca.',name:'Remolcador',seats:3},
    customs:{action:'Mostrar el registro',clue:'La firma coincide. La Barca 17 toma el relevo.',name:'Barca 17',seats:6},
    canal:{action:'Llamar al barquero',clue:'El barquero ya puede llevar su lancha.',name:'Lancha',seats:3}
  };
  const skiff={name:'Bote de servicio',seats:2};
  const tarpBoat={name:'Bote con lona',seats:1};
  const refugeEntrance='<button class="primary" data-go="refuge">Seguir la firma <span>→</span></button>';
  const chapterReturn='<button class="quiet chapter-return" data-go="restart">Volver a la estación ↺</button>';
  const talents={
    coal:{label:'Cortar reja',hint:'Abre el paso al este'},
    mist:{label:'Cubrir el paso',hint:'Oculta un paso bajo el foco'},
    captive:{label:'Usar desagüe',hint:'Atajo desde el refugio'}
  };
  const court=['Pasillo','Patio alto','Archivo','Soportal','Patio','Reja','Refugio','Rampa','Cobertizo'];
  const hints={
    drain:'Lumbre ya está herida. Un Tajo y cede la cadena.',
    signal:'Descarga sin herir: 3 pulsos de Bruma · turno 1.'
  };
  const svg=(id,cls='')=>'<img class="'+cls+'" src="'+(globalThis.MAREA_ART?.[id]||'art/'+id+'.svg')+'" alt="" draggable="false">';
  const bar=u=>'<progress class="meter" aria-hidden="true" value="'+u.hp+'" max="'+u.max+'"></progress>';
  const chainBadge=(state,plan)=>{
    const label={taut:'Cadena tensa',loose:'Cierre cede',freed:'Cadena rota',down:'No responde'};
    const predicted={loose:'Cedería',freed:'Quedaría libre',down:'Caería'}[plan];
    return '<small class="chain-badge" data-chain-state="'+state+'"'+(predicted?' data-chain-plan="'+plan+'"':'')+'>'+
      (predicted||label[state])+'</small>';
  };
  const chainLink=state=>state&&state!=='freed'?'<svg class="chain-link" data-chain-link="'+state+'" viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true"><path d="'+
    (state==='taut'?'M2 12 L98 15':'M2 12 C24 31 64 44 98 15')+'"/><circle cx="2" cy="12" r="2"/><circle cx="98" cy="15" r="2"/></svg>':'';
  const position=(u,slot,chain,arenaTarget)=> {
    const event=lastEvents.filter(e=>e.target===u.id).at(-1);
    const cue=event ? (event.kind==='rescue'?'LIBRE':event.kind==='guard'?'A CUBIERTO':(event.kind==='heal'?'+':'−')+event.amount) : '';
    return '<div class="figurine '+slot+' '+u.state+(event?' effect '+event.kind:'')+'" data-unit="'+u.id+'"'+
      (arenaTarget!=null?' data-arena-target="'+arenaTarget+'"':'')+'>'+
      '<div class="unit-tag"><b>'+names(u)+'</b><span>'+ (u.state==='freed'?'Libre':u.hp+' / '+u.max)+'</span>'+bar(u)+(chain||'')+'</div>'+
      svg(u.id,'sprite')+(cue?'<i class="impact" aria-hidden="true">'+cue+'</i>':'')+'</div>';
  };
  const header=(sup,title,focusable=false)=>'<div class="scene-heading"><p class="eyebrow">'+sup+'</p><h1'+(focusable?' tabindex="-1"':'')+'>'+title+'</h1></div>';
  function story(){
    if(phase==='intro'){
      host.innerHTML='<section class="story opening"><div class="hero-scene">'+svg('coal','hero-coal')+svg('mist','hero-mist')+'<span class="plate">47 M / BAJAMAR</span></div><article>'+
        header('INI / ÚLTIMO TREN','Marea<br>ciega')+'<p class="lede">El último cargamento de la Estación 07 lleva una criatura viva. En la cinta que te dejó tu hermana se oye algo más: dos golpes desde dentro de la caja.</p>'+
        '<button class="primary" data-go="yard">Bajar al andén <span>↘</span></button>'+
        '<button class="quiet chapter-return" data-go="practice">Ensayo de rescate</button></article></section>';
    } else if(phase==='yard'){
      host.innerHTML='<section class="story yard"><div class="hero-scene"><span class="plate">ESTACIÓN 07 / VÍA DE CARGA</span>'+svg('captive','hero-captive')+'</div><article>'+
        header('ANDÉN DE CARGA','La reja')+'<p class="lede">Un Vigía cierra el paso. La cadena que arrastra Lumbre va soldada a su armadura.</p>'+
        '<blockquote>'+(seenClue?'«No derribes a Lumbre. Cuando cede la cadena, se abre el cierre».':'«Dos caminos. Los dos llegan al mismo vagón».')+'</blockquote>'+
        '<div class="dispatch'+(seenClue||drainPower?' paired':'')+'"><button class="quiet" data-clue="1" aria-pressed="'+seenClue+'">▱ '+(seenClue?'Interfono escuchado':'Escuchar interfono')+'</button>'+
        (seenClue||drainPower?'<button class="quiet" data-drain-power aria-pressed="'+drainPower+'"><b>Derivar al desagüe</b><small>Bruma +1 pulso · Arco 20 a Bruma</small></button>':'')+'</div>'+
        '<div class="routes"><button data-route="drain"><b>Desagüe'+(drainPower?' con corriente':'')+'</b><small>'+hints.drain+'</small></button><button data-route="signal"><b>Cabina de señales</b><small>'+hints.signal+'</small></button></div></article></section>';
    } else if(phase==='pier-end'){
      pierEnd();
    } else if(phase==='refuge'){
      refuge();
    } else if(phase==='shore-entry'){
      shoreEntry();
    } else if(phase==='shore-end'){
      shoreEnd();
    } else if(phase==='registry'){
      registry();
    } else if(phase==='lock'){
      lock();
    } else if(phase==='bank-end'){
      bankEnd();
    } else if(phase==='crate'){
      crateScene();
    } else if(phase==='harbor'){
      harborScene();
    } else if(phase==='sorting-end'){
      sortingEnd();
    } else if(phase==='last-load'){
      lastLoadScene();
    } else if(phase==='beacon'){
      beacon();
    } else if(phase==='lookout'){
      lookout();
    } else if(phase==='crossing'){
      crossing();
    } else if(phase==='evac'){
      evacuation();
    } else if(phase==='freight'){
      freight();
    } else if(departure){
      epilogue();
    } else {
      const ending=E.defeat;
      host.innerHTML='<section class="story epilogue"><div class="hero-scene">'+svg(ending.art,'hero-ending')+'<span class="plate">ESTACIÓN 07 / EPÍLOGO</span></div><article>'+
        header(ending.label,ending.head)+'<p class="lede">'+ending.body+'</p>'+
        '<button class="primary" data-go="station-retry">Reintentar combate <span>↺</span></button>'+
        '<button class="quiet chapter-return" data-go="yard-return">Cambiar de entrada</button></article></section>';
    }
  }
  function epilogue(){
    const {outcome,route,interlock,done,leftChained}=departure;
    const ending=E[outcome], destination=destinations[route], rescued=outcome==='rescue';
    const lockLabel={free:'Sin apoyo',held:'Lo sujeta Lumbre',wedged:'Calzado'}[interlock];
    host.innerHTML='<section class="story epilogue departure"><div class="hero-scene departure-scene">'+(rescued?svg('captive','hero-ending'):'')+
      '<div class="signal-board" aria-label="Panel de señales"><span'+(done&&route==='train'?' class="green"':'')+'>'+ (done&&route==='train'?'Vía de servicio':'Vía principal') +'</span><span'+(done&&route==='station'?' class="green"':'')+'>Barrera '+(done&&route==='station'?'cerrada':'abierta')+'</span></div><span class="plate">ESTACIÓN 07 / CONTROL MANUAL</span></div><article>'+
      (done?'<div class="departure-finale" data-finale="'+route+'">'+header(destination.circuit,destination.done)+'<p class="lede">'+(leftChained&&route==='train'?'El siguiente vagón va precintado.':destination[outcome])+'</p>'+(route==='train'?freightEntrance:evacEntrance)+'</div>':
        header(ending.label,ending.head)+'<p class="lede">'+(leftChained?'Lumbre sigue encadenada. Antes de irte lees Muelle 04 en el cierre.':ending.body)+'</p>'+
        '<div class="destinations" role="group" aria-label="Destino">'+Object.entries(destinations).map(([id,item])=>
          '<button data-destination="'+id+'" aria-pressed="'+(route===id)+'">'+item.label+'</button>').join('')+'</div>'+
        (destination?'<div class="switchgear"><div class="interlock" data-interlock="'+interlock+'"><b>Contrapeso</b><span>'+lockLabel+'</span></div>'+
          (interlock==='free'?'<button data-wedge="1">Calzar contrapeso</button>':'')+
          '<button class="primary" data-work="'+route+'" '+(interlock==='free'?'disabled':'')+'>'+destination.work+' <span>→</span></button></div>':'')
      )+'</article></section>';
  }
  function evacuation(){
    const {outcome,evacPath,evacDone}=departure, exit=exits[evacPath], rescued=outcome==='rescue';
    const guideId=rescued?'captive':game.allies.find(alive).id;
    const guide=G.units[guideId].name;
    host.innerHTML='<section class="story evac"><div class="evac-plan">'+
      '<div class="evac-map" data-path="'+evacPath+'" data-arrived="'+evacDone+'" aria-hidden="true">'+svg('evac','evac-floor')+
        '<svg class="evac-lines" viewBox="0 0 360 140">'+(exit?'<path d="'+exit.line+'"/>':'')+'</svg>'+
        '<span class="evac-party" data-party="'+(evacDone?evacPath:'platform')+'">6</span>'+
      '</div></div><article>'+
      header('ANDÉN CERRADO',evacDone?'Seis a salvo':'Última salida')+
      '<p class="evac-roster">'+svg(guideId,'evac-guide')+'<span>'+guide+(evacDone?' guio al grupo por ':' guía a seis rezagados.')+(evacDone?exit.via+'.':'')+'</span></p>'+
      (evacDone?'<div class="evac-stamp" data-evac-help><b>'+exit.saved+'</b><p>'+exit.effect+'</p></div>'+crossingEntrance:
        '<div class="evac-exits" role="group" aria-label="Rutas de evacuación">'+Object.entries(exits).map(([id,path])=>
          '<button data-exit="'+id+'" aria-pressed="'+(evacPath===id)+'"><b>'+path.name+'</b><small>'+path.item+'</small></button>').join('')+'</div>'+
        '<button class="primary" data-escort="1" '+(exit?'':'disabled')+'>Evacuar <span>→</span></button>')+
      '</article></section>';
  }
  function freight(){
    const {outcome,knockCount,knockMiss,knockClue}=departure;
    const rescued=outcome==='rescue', open=knockCount===knocks.length;
    const message=open?'Postigo abierto.':knockMiss?'Sin respuesta. Prueba desde el primer golpe.':knockCount?'Se encendió el primer testigo.':'El cierre escucha dos golpes.';
    const clue=rescued?'Lumbre lo repite: un golpe corto y otro largo.':'Bajo el óxido hay dos marcas: un trazo corto, seguido de uno largo.';
    const approach=rescued?'<div class="pier-approaches" role="group" aria-label="Qué hace Lumbre">'+
      (departure.lumbreWell?
        '<button class="primary" data-go="pier"><b>Bajar juntos</b><small>Lumbre: un relevo en la grúa</small></button>'+
        '<button data-go="pier-decoy"><b>Lumbre al vagón</b><small>Desvía el primer haz · sin relevo</small></button>':
        '<button class="primary" data-go="pier"><b>Bajar sin señal</b><small>Bruma empieza con 3 pulsos</small></button>'+
        '<button data-go="pier-signal"><b>Señal desde el vagón</b><small>Desvía el primer haz · Bruma −1◇</small></button>')+'</div>':
      '<button class="primary" data-go="pier">Bajar al Muelle 04 <span>→</span></button>';
    host.innerHTML='<section class="story freight"><div class="freight-art" aria-hidden="true"><div class="hatch '+(open?'open':'')+'"></div><span class="plate">VAGÓN 04 / POSTIGO</span></div><article>'+
      header('VÍA DE SERVICIO','Postigo')+
      '<ol class="knock-track" aria-label="Testigos del cierre">'+knocks.map((_,i)=>'<li data-lit="'+(i<knockCount)+'"><span>'+(i<knockCount?'✓':'·')+'</span> Golpe '+(i+1)+'</li>').join('')+'</ol>'+
      '<p class="knock-status" role="status" data-knock-status>'+message+'</p>'+
      (open?'<div class="cargo-label" data-cargo><b>Muelle 04 · Grúa 6</b><p>El sello lleva el número de la cinta de tu hermana.</p></div>'+approach:
        '<div class="knock-keys" role="group" aria-label="Golpear el metal"><button data-knock="short"><span aria-hidden="true">·</span> Golpe corto</button><button data-knock="long"><span aria-hidden="true">—</span> Golpe largo</button></div>'+
        '<button class="quiet knock-read" data-read-knocks="1" aria-expanded="'+knockClue+'">'+(rescued?'Escuchar a Lumbre':'Mirar el cierre')+'</button>'+
        (knockClue?'<p class="knock-clue" data-knock-clue>'+clue+'</p>':''))+
      '<button class="quiet freight-return" data-go="restart">Volver a la estación ↺</button></article></section>';
  }
  function pierEnd(){
    const escaped=G.result(game)==='escaped';
    const title=escaped?'Pasarela abajo':'La grúa se atasca';
    const body=escaped?'Recuperas el fragmento de cinta del remolcador. Al final se oyen los dos golpes.':
      'La manivela se te escurre entre los dedos. La pasarela vuelve a subir.';
    host.innerHTML='<section class="story epilogue pier-finale"><div class="hero-scene"><span class="plate">MUELLE 04 / GRÚA 6</span></div><article>'+
      header(escaped?'PASO ABIERTO':'A OSCURAS',title)+'<p class="lede">'+body+'</p>'+
      (escaped?crossingEntrance:'<button class="primary" data-go="pier-retry">Volver a la grúa <span>↺</span></button>'+
        (departure.outcome==='rescue'?'<button class="quiet chapter-return" data-go="pier-postigo">Cambiar papel de Lumbre</button>':'')+chapterReturn)+'</article></section>';
  }
  const keepsCanalKit=trip=>trip?.source==='canal'&&!trip.kitSpent;
  function crossing(){
    const trip=departure.crossing, {source,total,safe,ready,last,tarp}=trip;
    const boat=ferry[source], done=safe===total, kit=keepsCanalKit(trip);
    const ordinaryTrips=Math.ceil((total-safe)/skiff.seats), launchTrips=Math.ceil((total-safe)/boat.seats);
    const sameTrips=launchTrips===ordinaryTrips;
    const kitTrips=sameTrips?(ordinaryTrips===1?'El mismo viaje':'Los mismos '+ordinaryTrips+' viajes'):
      launchTrips+(launchTrips===1?' viaje':' viajes')+' en lancha · '+ordinaryTrips+' en bote';
    const voyage=(id,craft)=>'<button data-voyage="'+id+'" data-seats="'+craft.seats+'"><b>'+craft.name+'</b><small>'+craft.seats+
      (id==='cargo'?' plaza · cubre una espera en Patio o a dos en Costa':kit&&id==='skiff'?' plazas · guardas botiquín':kit&&id==='special'?' plazas · gastas botiquín':' plazas ↗')+'</small></button>';
    host.innerHTML='<section class="story crossing"><div class="cross-chart"><div class="cross-map">'+svg('crossing','cross-art')+
      '<span class="cross-count left" data-bank="waiting" aria-label="Personas en el embarcadero">'+(total-safe)+'</span>'+
      '<span class="cross-count right" data-bank="safe" aria-label="Personas a salvo">'+safe+'</span>'+
      (tarp?'<span class="cross-cargo" data-tarp-cargo>▧ Lona</span>':'')+
      (last?'<svg class="cross-boat '+last+'" aria-hidden="true" viewBox="0 0 64 32"><path d="M4 20h56l-10 9H14zM22 18V8h20v10m-13-8V5h6v5"/><path class="boat-light" d="M28 12h8"/></svg>':'')+
      '</div></div><article>'+header(done?'CAPÍTULO 01 / A SALVO':'ÚLTIMO ATRAQUE',done?'La otra orilla':'El estuario')+
      '<p class="cross-status" role="status">'+safe+' de '+total+' a salvo</p>'+
      (done?'<p class="chapter-note" data-chapter-end>En el libro del refugio está su firma: tu hermana volvió por los rezagados.</p>'+refugeEntrance+chapterReturn:
        (ready?'<p class="ferry-clue"'+(kit?' data-kit-trips':'')+'>'+(kit?kitTrips+(sameTrips?' en ambos':''):boat.clue)+'</p>':'<button class="quiet cross-use" data-use-crossing="1">'+boat.action+
          (kit?'<small data-kit-trips>'+kitTrips+(sameTrips?' · en lancha gastas botiquín':'')+'</small>':'')+'</button>')+
        '<div class="cross-boats" role="group" aria-label="Llevar pasajeros a la otra orilla">'+voyage('skiff',skiff)+(ready?voyage('special',boat):'')+(safe===0?voyage('cargo',tarpBoat):'')+'</div>')+
      '</article></section>';
  }
  function refuge(){
    const roster=G.lookout.roster(departure.outcome==='rescue');
    host.innerHTML='<section class="story refuge"><div class="refuge-art">'+svg('refuge','refuge-drawing')+'</div><article>'+
      header('CAPÍTULO 02 / AL ALBA','Puesto de mareas')+
      '<p class="lede">La firma apunta al archivo del otro lado del patio. Elige quién te acompaña.</p>'+
      '<div class="refuge-guides" role="group" aria-label="Guía">'+roster.map(id=>
       '<button data-guide="'+id+'">'+svg(id,'guide-portrait')+'<b>'+G.units[id].name+'</b><small>'+talents[id].hint+'</small></button>').join('')+
      '</div>'+chapterReturn+'</article></section>';
  }
  function lookout(){
    const state=departure.lookout, {guide,at,gate,caught,done,spent,shroud,tarp,cue}=state;
    const light=G.lookout.light(state);
    const status=caught?'Te vieron desde el puesto.':cue||'El foco se mueve tras cada paso.';
    const board='<div class="watch-grid" aria-label="Patio">'+court.map((name,i)=>{
      const here=i===at, lit=i===light&&!caught;
      const label=name+(here?' · Estás aquí':'')+(lit?' · Próximo foco':'');
      const marker=here?(lit?'● FOCO':'●'):lit?'FOCO':i===5&&!gate?'CERRADA':'';
      return '<button data-watch-cell="'+i+'" data-watch-tile="'+i+'" data-here="'+here+'" data-lit="'+lit+'"'+
        (i===5?' data-gate="'+(gate?'open':'locked')+'"':'')+' aria-label="'+label+'" '+(G.lookout.can(state,'tile',i)?'':'disabled')+'><b>'+name+'</b>'+
        (marker?'<i>'+marker+'</i>':'')+'</button>';
    }).join('')+'</div>';
    host.innerHTML='<section class="lookout"><header class="encounter"><div>'+
      header('CAPÍTULO 02 / '+G.units[guide].name,done?'Archivo abierto':'Cruzar el patio')+'</div><span class="watch-guide">'+svg(guide,'guide-portrait')+'</span></header>'+
      (done?'<div class="tidal-end"><div class="refuge-art">'+svg('refuge','refuge-drawing')+'</div><p data-tidal-end><b>Baliza Norte</b><br>La tablilla muestra la derivación de la baliza.</p><button class="primary" data-go="beacon">Llegar a la baliza <span>→</span></button>'+chapterReturn+'</div>':
        '<p class="watch-forecast">'+(caught?'Patio bajo vigilancia':'Próximo foco: '+court[light])+'</p>'+board+
        '<div class="watch-status" role="status">'+status+'</div>'+
        (caught?'<button class="primary" data-watch-retry="1">Reintentar el cruce <span>↺</span></button><button class="quiet chapter-return" data-go="refuge">Cambiar de guía</button>':
          '<div class="watch-controls"><button class="quiet" data-watch-wait="1"'+(tarp?' data-watch-tarp="1"':'')+'>'+(tarp?(at===light?'Esperar · Gastas lona':'Esperar · Lona lista'):'Esperar')+'</button>'+
          '<button class="quiet" data-watch-talent="1" '+(G.lookout.can(state,'talent')?'':'disabled')+'>'+
          (shroud?'Guardar cobertura':spent?'Ayuda usada':G.lookout.noisyCut(state)?'Cortar · Foco al archivo':talents[guide].label)+'</button></div>'+
          (state.turn===0?'<button class="quiet chapter-return" data-go="refuge" data-watch-reconsider>Cambiar de guía</button>':'')))+
      '</section>';
  }
  function beacon(){
    const s=departure.beacon, power=G.beacon.power(s), next=G.beacon.power(s,1), outcome=G.beacon.result(s);
    const pulse=outcome?s.turn:s.turn+1, bridge=G.beacon.preview(s,'bridge');
    const short=bridge!=null&&bridge<G.beacon.goal;
    const stories={
      missed:['Luz insuficiente','Con el pulso que queda no llegas a '+G.beacon.goal+'.'],
      silent:['Barca guiada · Sin respuesta','La barca cruza el canal. La frecuencia queda en silencio.'],
      reply:['Barca guiada · Mensaje recibido','«Rompiente Este», dice tu hermana antes de que se corte la señal.']
    };
    host.innerHTML='<section class="story beacon" data-lit="'+(s.lamp===G.beacon.goal)+'"><div class="beacon-art">'+svg('beacon','beacon-drawing')+'</div><article>'+
      header('CAPÍTULO 02 / ESTACIÓN COSTERA','Baliza Norte')+
      '<div class="beacon-telemetry"><div><b data-beacon-pulse="'+pulse+'">PULSO '+pulse+' / 2'+(outcome?'':' · '+power+' de carga')+'</b>'+(next?'<small data-next-pulse>Luego: '+next+'</small>':'')+'</div>'+
      '<div><span>Faro <b data-lamp>'+s.lamp+' / '+G.beacon.goal+'</b></span><span>Radio <b>'+(s.heard?'Activa':'Apagada')+'</b></span></div></div>'+
      (outcome?'<div class="beacon-result" data-beacon-result="'+outcome+'"><b>'+stories[outcome][0]+'</b><p>'+stories[outcome][1]+'</p></div>'+
        (outcome==='missed'?'<button class="primary" data-beacon-retry="1">Reintentar señal <span>↺</span></button>'+chapterReturn:'<button class="primary" data-go="shore">Bajar a la costa <span>→</span></button>'+chapterReturn):
        '<p class="beacon-instruction">Guía la barca: 3 de luz antes de la ola. La tablilla permite derivar una vez.</p>'+
        '<div class="beacon-routes"><button data-route-power="lamp"><b>Enviar al faro</b><small>+'+power+' luz'+(power===1&&s.tablet?' · guardas la tablilla':'')+'</small></button>'+
        '<button data-route-power="bridge" '+(bridge==null?'disabled':'')+'><b>Derivar a la radio</b><small'+(short?' data-beacon-shortfall':'')+'>'+
        (s.tablet?(short?'+1 luz · tope '+bridge+'/'+G.beacon.goal:'+1 luz · gastas tablilla'):'Derivación usada')+'</small></button></div>')+
      '</article></section>';
  }
  function shoreEntry(){
    const heard=G.beacon.result(departure.beacon)==='reply', tarp=departure.lookout.tarp;
    host.innerHTML='<section class="story shore-entry"><div class="hero-scene"><span class="plate">COSTA / BAJAMAR</span></div><article>'+
      header('CAPÍTULO 02 / BAJAMAR','Rumbo al carrete')+
      '<p class="lede">La barca ha visto un carrete entre dos criaturas.</p><div class="shore-routes">'+
      (heard?'<button data-shore="east"><b>Rompiente Este</b><small>La señal revela el eco de la roca. Rebota un golpe.</small></button>':'')+
      '<button data-shore="boat"><b>'+(tarp?'Barca con cabo':'Seguir la barca')+'</b><small>Resguarda a un aliado. El cabo puede trabar a Rastra.</small></button>'+
      (tarp?'<button data-shore="boat-tarp"><b>Barca con lona</b><small>Resguarda a los dos. No traba a Rastra.</small></button>':'')+
      '</div>'+chapterReturn+'</article></section>';
  }
  function shoreEnd(){
    if(G.result(game)==='shore'){spool();return;}
    host.innerHTML='<section class="story shore-entry"><div class="hero-scene"><span class="plate">COSTA / BAJAMAR</span></div><article>'+
      header('SUBE LA MAREA','La orilla se cierra')+
      '<p class="lede">La barca vuelve a la baliza sin el carrete.</p><button class="primary" data-go="shore">Reintentar desde la costa <span>↺</span></button>'+chapterReturn+
      '</article></section>';
  }
  function spool(){
    const {played,choice,replay}=departure.tape;
    const rescued=departure.outcome==='rescue', witness=rescued?'captive':game.allies.find(alive).id;
    const channel=game.route==='east'?'Relevo de Rompiente Este':'Barca del refugio';
    const sent=choice==='publish', showingTape=played&&!choice;
    const transcript='<blockquote data-tape-transcript><b>Iria · tu hermana</b><p>«Dos golpes, como en la cocina para no despertar a mamá. Se lo enseñé a Lumbre. Abrí la reja del refugio sin permiso. Dejé el registro en el bolsillo de tu abrigo azul.»</p></blockquote>';
    host.innerHTML='<section class="story shore-entry spool-coda"><div class="hero-scene spool-scene">'+
      '<div class="spool-case" data-spool-custody="'+(sent?'sent':'held')+'">'+
      (sent?'<span class="spool-empty" aria-hidden="true"></span>':svg('spool','spool-reel'))+
      '<span class="plate">'+(sent?'ORIGINAL ENTREGADO':'CARRETE / ORIGINAL')+'</span></div></div><article>'+
      '<div data-shore-end>'+header(channel,'Carrete recuperado')+'</div>'+
      (showingTape?transcript:'')+
      (played&&!choice?'<p class="tape-witness" data-tape-witness="'+(rescued?'rescued':'crew')+'">'+
        svg(witness,'tape-guide')+(rescued?'Lumbre da dos golpes en la madera.':G.units[witness].name+': «Ese abrigo sigue en el refugio».')+'</p>'+
        '<div class="tape-choices" role="group" aria-label="Qué recibe el refugio">'+
          '<button data-tape-choice="publish"><b>Entregar el original</b><small>Con su nombre: llave, pero Sonda sigue al escolta.</small></button>'+
          '<button data-tape-choice="keep"><b>Guardar la voz</b><small>Solo el aviso sin firma. Conservas la cinta.</small></button></div>':
        choice?'<div class="spool-report" data-spool-report="'+choice+'"><b>'+channel+' · Aviso recibido</b>'+
          '<p>'+(sent?'Iria: «Abrí la reja del refugio sin permiso». ':'Sin firma. ')+'Registro en el bolsillo del abrigo azul.</p></div>'+
          '<div class="tape-next">'+(sent?'':'<button class="quiet spool-replay" data-tape-replay="1" aria-controls="private-transcript" aria-expanded="'+replay+'">'+(replay?'Cerrar transcripción':'Rebobinar mi cinta')+'</button>'+
            '<div id="private-transcript"'+(replay?'':' hidden')+'>'+(replay?transcript:'')+'</div>')+
          '<button class="primary" data-go="registry">Ir al armario <span>→</span></button></div>':
        '<button class="primary" data-tape-play="1">Reproducir carrete <span>▷</span></button>')+
      chapterReturn+'</article></section>';
  }
  function registry(){
    const {gate,reel,item,tablet}=departure.registry;
    const label={sent:'Original entregado',held:'Original contigo',wedged:'Carrete atrapado'};
    const takeCost=reel==='wedged'?'Dejas la cinta en la reja':tablet==='inserted'?'Dejas la tablilla en el cierre':'Recupera el itinerario completo';
    const option=(id,title,help)=>'<button data-registry="'+id+'"><b>'+title+'</b><small>'+help+'</small></button>';
    host.innerHTML='<section class="story registry"><div class="registry-scene" data-cabinet="'+gate+'" data-reel-state="'+reel+'" data-tablet-state="'+tablet+'">'+
      svg('cabinet','cabinet-shell')+
      (item==='plan'?'':'<svg class="cabinet-paper" viewBox="0 0 360 172" aria-hidden="true"><path d="m173 53 29 5-7 54-32-3z" fill="#253b48" stroke="#759098" stroke-width="2"/><path d="m176 65 21 3-3 29-20-3z" fill="#d3bf91" stroke="#98815b"/><path d="m179 72 15 2m-16 5 15 2m-16 5 11 2" stroke="#725d48" fill="none"/></svg>')+
      '<svg class="cabinet-grille" viewBox="0 0 360 172" aria-hidden="true"><path d="M104 29h152v105H104zm0 74h152M121 29v105m18-105v105m18-105v105m18-105v105m18-105v105m18-105v105m18-105v105m18-105v105"/></svg>'+
      (reel==='wedged'?svg('spool','cabinet-wedge'):'')+
      (tablet==='inserted'?'<svg class="cabinet-tablet" viewBox="0 0 360 172" aria-hidden="true"><path d="M239 95h19v12h-19z" fill="#121d1c" stroke="#a59975" stroke-width="2"/><path d="m219 117 23-22 8 7-22 23z" fill="#8cae95" stroke="#233d36" stroke-width="2"/><path d="m225 115 7 6m-2-10 6 5m-2-10 5 5" stroke="#edf0bd" stroke-width="1.2"/></svg><span class="tablet-caption">Tablilla en el cierre</span>':'')+
      '<span class="plate">'+label[reel]+'</span></div><article>'+
      header('REFUGIO / CONSIGNA','Armario del refugio')+
      (item?'<div class="registry-item" data-registry-item="'+item+'"><b>'+(item==='plan'?'Plano de la esclusa':'Cita copiada')+'</b>'+
        '<p>Esclusa 06 · puerta baja · al alba.</p>'+(item==='plan'?'<p>Pasarela de servicio marcada al dorso.</p>':'')+'</div>'+
        '<button class="primary" data-go="lock">Ir a Esclusa 06 <span>→</span></button>':
        (gate==='open'?'<p class="lede">El plano ya pasa por la abertura.</p><div class="registry-orders">'+option('take','Sacar el plano',takeCost)+
          (reel==='wedged'?option('retrieve','Retirar la cinta','Cierra la reja sin sacar el plano'):
            tablet==='inserted'?option('retrieve','Retirar la tablilla','Cierra la reja sin sacar el plano'):'')+'</div>':
          reel==='sent'?'<p class="lede">La encargada oyó a Iria y te prestó la llave.</p><div class="registry-orders">'+option('unlock','Abrir con la llave','Sin dejar nada en la reja')+'</div>':
          '<p class="lede">Iria metió el plano en tu abrigo azul. Por la reja solo se lee el margen.</p><div class="registry-orders">'+
          option('copy','Copiar el margen','Solo la cita · conservas la cinta')+option('brace','Calzar la reja','Plano entero · cinta como cuña')+
          (tablet==='held'?option('tablet','Encajar tablilla','Se queda en el cierre · conservas la cinta'):'')+'</div>'))+
      chapterReturn+'</article></section>';
  }
  function bankEntry(){
    if(departure.outcome!=='rescue')return '<button class="primary" data-go="bank">Seguir los golpes <span>→</span></button>';
    return '<p class="bank-party-note">¿Quién entra con Ascua? El otro se queda con los rezagados.</p>'+
      '<div class="registry-orders" role="group" aria-label="Compañero para la ribera">'+
      '<button data-bank-partner="mist"><b>Con Bruma</b><small>Cura y da cobertura</small></button>'+
      '<button data-bank-partner="captive"><b>Con Lumbre</b><small>Refuerza el golpe de Ascua</small></button></div>';
  }
  function lock(){
    const s=departure.lock, L=G.lock.limits, swept=s.result==='swept';
    const safe=l=>s.water<=L[l];
    const move=(id,label,hint,warning=false)=>'<button data-lock-action="'+id+'" '+(warning?'class="lock-risk"':'')+'><b>'+label+'</b><small>'+hint+'</small></button>';
    const crossing=(l,name)=>move('cross-'+l,name,(safe(l)?'':'Arrastra · ')+'≤ '+L[l]+' marcas',!safe(l));
    const level=139-Math.min(s.water,8)*8;
    const figure=s.result==='high'?'far-high':s.result==='low'?'far-low':s.result==='float'?'far-float':
      swept?'water':s.float==='aboard'?'afloat':'near';
    const dot={near:[57,106],'far-high':[297,73],'far-low':[297,106],'far-float':[311,73],
      water:[164,level-6],afloat:[199,level-9]}[figure];
    const raftX=s.result==='float'?247:s.float==='aboard'?168:82;
    const raft=s.raised?'<g data-lock-float="'+s.float+'" transform="translate('+raftX+' '+(level-3)+')">'+
      '<path class="lock-raft-line" d="M56-2q28-15 '+(289-raftX)+' '+(83-level)+'"/>'+
      '<path class="lock-raft" d="M0-6h65l-8 12H8zM13-6V1m13-7V1m13-7V1m13-7V1"/></g>':'';
    const floatRisk=state=>G.lock.canBoard(state)?'':state.water<G.lock.floatWindow[0]?'No alcanza':'Arrastra';
    function after(action){
      const next={...s};
      G.lock.play(next,action);
      return next;
    }
    function drainMove(){
      const drained=after('drain');
      return move('drain','Purgar agua','Agua '+drained.water+' · gastas '+(s.purges-drained.purges)+' purga');
    }
    function floatMove(){
      if(s.float==='moored'){
        const released=after('release-float');
        const risk=floatRisk(released);
        return move('release-float','Soltar flotador','Agua '+released.water+' · '+(risk||'Puedes subir'),!!risk);
      }
      const risk=floatRisk(s);
      return move('board-float','Subir al flotador',(risk?risk+' · ':'')+G.lock.floatWindow.join('–')+' marcas',!!risk);
    }
    const viewport='<div class="lock-scene">'+svg('lock','lock-shell')+'<svg viewBox="0 0 360 172" class="lock-overlay" aria-hidden="true">'+
      '<path class="lock-water" d="M75 '+level+'h210v'+(172-level)+'H75z"/><path class="lock-current" d="M77 '+level+'h206"/>'+
      '<path class="lock-gate" d="M176 '+(s.raised?57:96)+'v40"/>'+
      (s.bridge?'<path class="lock-bridge" d="M73 80h214"/>':'')+raft+
      '<g data-lock-figure="'+figure+'" transform="translate('+dot[0]+' '+dot[1]+')"><circle cy="-12" r="4"/><path d="M-5-7h10l4 14h-18z"/></g></svg></div>';
    const stats='<div class="lock-gauge"><span>Agua <b data-lock-level>'+s.water+'</b></span><span>Purga <b>'+s.purges+'</b>/2</span>'+(s.result||s.float==='aboard'?'':'<span>+2 por maniobra</span>')+'</div>';
    host.innerHTML='<section class="story registry lock">'+viewport+'<article>'+
      header('CITA / ANTES DEL ALBA','Esclusa 06')+stats+
      (s.result?'<div class="registry-item" data-lock-result="'+s.result+'"><b>'+(swept?'Te arrastró la corriente':'Al otro lado')+'</b>'+
        '<p>'+(swept?'Vuelves a la orilla. Conservas '+(s.clue==='plan'?'el plano':'la cita')+'.':'Llegas a la marca de Iria por '+(s.result==='float'?'el flotador.':s.result==='high'?'la pasarela.':'la puerta baja.'))+'</p></div>'+
        (swept?'<button class="primary" data-lock-retry="1">Volver a intentar <span>↺</span></button>':bankEntry()):
        '<div class="registry-orders lock-orders">'+(s.float==='aboard'?move('tie-float','Tensar amarra','Cabo de la orilla alta'):
          (s.raised?crossing('low','Cruzar puerta baja'):move('raise','Izar puerta baja','Prepara el cruce ≤ '+L.low))+
          (s.clue==='plan'?(s.bridge?crossing('high','Cruzar pasarela'):move('bridge','Bajar pasarela','El plano muestra la palanca')):'')+
          (s.purges?drainMove():'')+(s.raised?floatMove():''))+'</div>')+
      chapterReturn+'</article></section>';
  }
  function bankEnd(){
    if(G.result(game)!=='bank'){
      host.innerHTML='<section class="story bank-end"><div class="hero-scene"><span class="plate">RIBERA / ESCLUSA 06</span></div><article>'+
        header('RIBERA / PASO CERRADO','La retirada se corta')+
        '<p class="lede">Iria sigue bajo el muelle. Puedes volver desde la orilla.</p><button class="primary" data-go="bank">Reintentar retirada <span>↺</span></button>'+
        (departure.outcome==='rescue'?'<button class="quiet chapter-return" data-go="bank-party">Cambiar compañero</button>':'')+
        chapterReturn+'</article></section>';
      return;
    }
    const rescued=departure.outcome==='rescue', reel=departure.registry.reel, lane=G.bankLanes[game.escaped];
    const reaction={
      sent:'«Mañana diré por qué abrí la reja. En persona».',
      held:'Iria toca el carrete. «La próxima vez, pregúntame a mí».',
      wedged:'Iria escucha dónde quedó la cinta. «Lo que falta te lo cuento yo».'
    };
    host.innerHTML='<section class="story bank-end reunited">'+
      '<div class="hero-scene" data-final-reunion="'+(rescued?'rescued':'empty')+'" role="img" aria-label="'+
        lane+'. '+(rescued?'Lumbre descansa en el banco':'El sitio de Lumbre queda vacío')+'">'+
        (rescued?svg('captive','bench-lumbre'):'')+(reel==='held'?svg('spool','bench-reel'):'')+
        '<span class="plate">RIBERA / '+lane.toUpperCase()+'</span></div><article>'+
      '<div data-bank-escape="'+game.escaped+'">'+header('FIN / CAPÍTULO 02','Iria cruza',true)+
        '<blockquote>Iria deja la taza. «Los dos golpes los dio Lumbre desde la caja. '+
        (rescued?'Aquí ya no tiene que avisar':'Todavía le dejo sitio')+'».</blockquote>'+
        '<p class="reunion-testimony" data-final-testimony="'+reel+'">'+reaction[reel]+'</p></div>'+
      '<button class="primary" data-go="crate">Bajar a la segunda caja <span>→</span></button>'+chapterReturn+'</article></section>';
  }
  function crateScene(){
    const {stage,lane,rescued}=departure.crate;
    const free=['empty','kept','released'].includes(stage), released=stage==='released', kept=stage==='kept';
    const place={current:[161,100],tied:[100,102],empty:[100,102],kept:[94,120],released:[256,73]}[stage];
    const clue=kept?'Dique 09':released?'Canal 02':'';
    const status={
      current:'Una garra raspa la tabla. La anilla suelta da el segundo golpe.',
      tied:'Iria sujeta el cabo. El cierre ya no tira bajo el agua.',
      empty:'Iria reconoce a Mimbre. Ya está fuera. Bajo la caja hay una placa.',
      kept:'Iria gira la caja y arranca la placa.',
      released:'Al otro lado, un gancho recoge la caja marcada.'
    }[stage];
    const shell='<g transform="translate('+place.join(' ')+')"><path d="M-39 0h78l-4 28h-70z" fill="#805d43" stroke="#392e2b" stroke-width="2"/>'+
      '<path d="M-35 9h70m-69 11h68M-23 0l2 28m42-28-2 28" stroke="#b48b5e" fill="none"/>'+
      (free?'<path d="M-38 0h76l-14-17h-57z" fill="#4a3e34" stroke="#bb9b73" stroke-width="2"/>':'<path d="M-39 0h78l-8-7h-60z" fill="#b79064" stroke="#392e2b" stroke-width="2"/><circle cx="0" cy="10" r="4.5" stroke="#d3bb94" fill="none"/>')+
      (released?'<path data-crate-mark d="M7 10l9 8m-9 0 9-8" stroke="#f8e6ab" stroke-width="2.5"/>':'')+'</g>';
    const illustration='<div class="crate-scene" role="img" aria-label="'+
      (kept?'Caja en tierra, placa del Dique 09':released?'La caja marcada llega al Canal 02':stage==='current'?'Caja a la deriva':free?'Mimbre fuera de la caja':'Caja sujeta al embarcadero')+'">'+
      svg('second-crate','crate-shore')+'<svg class="crate-overlay" viewBox="0 0 360 160" aria-hidden="true">'+
      (stage==='tied'||stage==='empty'?'<path d="M68 76q4 24 25 36" fill="none" stroke="#e8c18c" stroke-width="2"/>':'')+
      (released?'<path d="M142 109q37-38 93-31m62 1 11-2V67" fill="none" stroke="#d6b580" stroke-width="1.5" stroke-dasharray="3 4"/><circle cx="321" cy="50" r="4" fill="#f3cb7e"/>':'')+
      shell+(free?'<g data-crate-mimbre transform="translate(32 109)"><path d="M-17 11l-2-9 6-14 8 4 8-7 11 8 5 14-8 9h-22z" fill="#779481" stroke="#1b3532" stroke-width="2"/><path d="m-20 1-7-8 3 19 9 2m31-11 8-8-2 16-8 4" fill="#536f62" stroke="#244842"/><path d="M-8 0h3m8 0h3" stroke="#f7daa0" stroke-width="2"/></g>':'')+
      (kept?'<g data-crate-plate transform="translate(65 105)"><rect width="29" height="15" rx="2" fill="#cab189" stroke="#484943"/><text x="6" y="11" fill="#32342d" font-size="9">09</text></g>':'')+'</svg>'+
      (rescued&&stage==='current'?svg('captive','crate-lumbre'):'')+
      '<span class="plate">'+(lane===0?'EMBARCADERO':'ESCALERA')+'</span></div>';
    const action=(id,label)=>'<button class="primary" data-crate-action="'+id+'">'+label+' <span>→</span></button>';
    host.innerHTML='<section class="story crate" data-crate-stage="'+stage+'" data-crate-lane="'+lane+'">'+illustration+'<article>'+
      header('CAPÍTULO 03 / LA DERIVA','La segunda caja',true)+
      '<p class="crate-status" data-crate-status role="status">'+status+'</p>'+
      (stage==='current'?'<p class="crate-companion" data-crate-companion="'+(rescued?'lumbre':'iria')+'">'+
        (rescued?'Lumbre responde desde el tablón.':'Iria acerca la mano al agua.')+'</p>'+action('hook','Echar el cabo'):
        stage==='tied'?action('open','Abrir la tapa'):
        stage==='empty'?'<div class="crate-choices" role="group" aria-label="Qué haces con la caja vacía">'+
          '<button data-crate-action="keep"><b>Guardar la caja</b><small>La placa queda aquí.</small></button>'+
          '<button data-crate-action="release"><b>Soltarla marcada</b><small>Ves dónde la recogen. La placa se va.</small></button></div>':
        '<p class="crate-clue" data-crate-clue>'+clue+'</p><button class="primary" data-go="harbor">Seguir la pista <span>→</span></button>')+
      chapterReturn+'</article></section>';
  }
  function harborScene(){
    const s=departure.harbor, H=G.harbor;
    const labels={dique:'Dique 09',pasarela:'Pasarela',taller:'Taller',canal:'Canal 02',bajo:'Bajo',gancho:'Gancho',escollera:'Escollera',grua:'Grúa'};
    const goal=s.source==='kept'?'taller':'gancho';
    const token=s.source==='kept'?'▤':'⌝';
    const crossing=H.can(s,'move','bajo')?(s.rope==='armed'?'Gastas el cabo.':'La corriente te lleva a Escollera.'):'';
    const inventory=s.found?'<div class="harbor-inventory" data-harbor-inventory><i aria-hidden="true">'+token+'</i><div data-harbor-found="'+s.found+'"><b>'+
      (s.found==='order'?'Orden de carga':'Gancho de la caja')+'</b><p>'+
      (s.found==='order'?'«Vagón 06 · tres cajas sin declarar»':'Dos muescas iguales a las de la anilla de Mimbre.')+'</p></div></div>':'';
    const cells=H.nodes.map(id=>{
      const here=s.at===id, reach=H.can(s,'move',id), seen=id==='bajo'&&crossing?' · '+crossing:'';
      return '<button data-harbor-cell="'+id+'" data-here="'+here+'" aria-label="'+labels[id]+(here?' · Estás aquí':'')+seen+'" '+(reach?'':'disabled')+'>'+
        '<b>'+labels[id]+'</b>'+(here?'<i>●</i>':id===goal&&!s.found?'<i data-harbor-cache>'+token+'</i>':id==='bajo'?'<i>'+(s.rope==='armed'?'⌁':'↓')+'</i>':id==='pasarela'&&s.source!=='kept'?'<i>CERRADA</i>':'')+'</button>';
    }).join('');
    const lineText={ready:'Cabo listo',armed:'Cabo extendido',spent:'Cabo gastado'};
    host.innerHTML='<section class="harbor" data-harbor-at="'+s.at+'" data-harbor-rope="'+s.rope+'">'+
      header('CAPÍTULO 03 / '+(s.source==='kept'?'PLACA 09':'MARCA 02'),'Dársena de arrastre',true)+
      '<div class="harbor-map" role="group" aria-label="Plano de la dársena">'+svg('drag-dock','harbor-drawing')+cells+
        (s.rope==='spent'?'<svg class="harbor-mooring" viewBox="0 0 300 210" aria-hidden="true"><path d="M106 115q34 24 92 42" stroke="#f1ca8a" stroke-width="2.4" fill="none"/></svg>':'')+'</div>'+
      (s.source==='released'&&!s.found?'<p class="harbor-status" data-harbor-approaches><b>Buril en Bifurcación:</b> Bajo con cabo → Ascua · Grúa → Bruma.</p>':'')+
      (inventory||'<p class="harbor-status" data-harbor-status role="status">'+(s.cue||(crossing?'<b>Bajo</b> · '+crossing:s.source==='kept'?'Busca el torno marcado con tu placa.':'Sigue la marca hasta el gancho.'))+'</p>')+
      (s.rope==='none'?'':'<div class="harbor-line">'+
        '<span class="harbor-token"><i aria-hidden="true">'+(s.rope==='spent'?'×':'⌁')+'</i> '+lineText[s.rope]+'</span>'+
        (H.can(s,'rope')?'<button class="quiet" data-harbor-line="1" aria-pressed="'+(s.rope==='armed')+'">'+
          (s.rope==='armed'?'Recoger cabo':'Tender cabo del canal')+'</button>':'')+'</div>')+
      (s.found?'<button class="primary" data-go="sorting">Ir al Apartadero 06 <span>→</span></button>':'')+chapterReturn+'</section>';
  }
  function sortingEnd(){
    const won=G.result(game)==='sorting', order=game.route==='order';
    host.innerHTML='<section class="story sorting-end"><div class="hero-scene"><span class="plate">APARTADERO / VÍA 06</span></div><article>'+
      header(won?'CAPÍTULO 03 / APARTADERO':'APARTADERO / VÍA VACÍA',won?'Prueba recuperada':'La carga se va',true)+
      (won?'<div class="harbor-inventory" data-sorting-proof="'+game.route+'"><i aria-hidden="true">'+(order?'▤':'⌂')+'</i><div><b>'+
        (order?'Tren del Farero':'Una caja del Farero')+'</b><p>'+
        (order?'Buril imprimió el destino oculto en la orden de carga.':'Bajo el sello de la caja está grabado el nombre del Farero.')+'</p></div></div>'+
        '<button class="primary" data-go="last-load">Al hangar del Farero <span>→</span></button>':
        '<p class="lede">'+(game.claim==='no-witness'?'Buril cae y la orden sale sin cotejar.':'La vagoneta cruza la última aguja.')+'</p>'+
        '<button class="primary" data-go="sorting-retry">Volver a la entrada <span>↺</span></button>')+chapterReturn+'</article></section>';
  }
  function lastLoadScene(){
    const L=G.lastLoad,s=departure.lastLoad,end=L.result(s),order=s.proof==='order';
    const grounded=s.load==='ground',hooked=s.proof==='hook'&&s.prepared,retained=s.farero==='held',stopped=s.farero==='caught';
    const pos=s.load==='up'?'translate(104 63)':grounded?'translate(104 113)':'translate(128 145) rotate(19)';
    const tag='<svg class="last-load-overlay" viewBox="0 0 360 160" aria-hidden="true">'+
      (s.load==='up'?'<path d="M118 33v30m50-30v30" stroke="#baaa8a" stroke-width="2.5"/>':'')+
      (hooked&&!grounded?'<path data-load-supported d="M64 30q8 20 53 45" stroke="#efc581" stroke-width="3" fill="none"/>'+
        '<path d="m55 105 3-10 6 3 6-5 8 7 3 8-7 6H61z" fill="#789281" stroke="#253c36" stroke-width="2"/><path d="M64 103h3m5 0h3" stroke="#f4d492" stroke-width="2"/>':'')+
      '<g transform="'+pos+'" stroke="#28342e" stroke-width="2"><path d="M0 0h69v30H0z" fill="#8a6547"/><path d="M8 5h53v20H8zm18 0v20m16-20v20" fill="#433f33" stroke="#b69163"/>'+
        (grounded?'<path d="M0 3l10-17h63L69 3z" fill="#ad8861"/>':'<circle cx="19" cy="14" r="2" fill="#f2d489"/><circle cx="51" cy="14" r="2" fill="#f2d489"/>')+'</g>'+
      (grounded?'<g data-load-rescued><path d="m93 136-9-13 6-7 11 2 7 11-2 9zm89-25 11-5 10 5 5 10-4 8-16 2-8-10z" fill="#90aa86" stroke="#243c36" stroke-width="2"/><path d="M93 125h4m93-8h4" stroke="#ffe096" stroke-width="2"/></g>':'')+
      (s.farero==='gone'?'':'<g data-farero-figure fill="#2f3c40" stroke="#a48e75" stroke-width="1.5"><circle cx="290" cy="83" r="8"/><path d="m283 91 15 0 10 28-35 2z"/><path d="M279 80h21l-4-7h-11z" fill="#7e6a56"/></g>')+
      (retained?'<g stroke="#d4b77a" stroke-width="3"><path d="M249 97v24m63-24v24"/><circle cx="249" cy="93" r="3" fill="#d4b77a"/><circle cx="312" cy="93" r="3" fill="#d4b77a"/></g>':'')+
      (stopped?'<path data-farero-gate d="M245 54v68m13-68v68m13-68v68m13-68v68m13-68v68m13-68v68m13-68v68m13-68v68m-91-59h91m-91 46h91" stroke="#c5a77e" stroke-width="2.5"/>':'')+'</svg>';
    const action=(id,label,risk)=>L.can(s,id)?'<button data-load-action="'+id+'"><b>'+label+'</b><small>'+risk+'</small></button>':'';
    const prepare=action('prepare',order?'Mostrar la orden':'Dar el gancho a Mimbre',order?'La cuadrilla retiene al Farero.':'Sujeta el bastidor.');
    const lower=action('lower','Bajar las jaulas',s.farero==='leaving'?'El Farero se va.':retained?'La cuadrilla lo retiene.':'La verja ya está cerrada.');
    const gate=action('gate','Cerrar la salida',s.load==='up'&&!hooked?'Sin apoyo, cae la carga.':'El Farero queda dentro.');
    const release=action('release','Dejarlo ir','Las jaulas ya están a salvo.');
    const hint=end==='failed'?'La carga cae fuera del alcance. Iria te aparta del cable.':
      end==='caught'?'Las jaulas quedan abiertas. El Farero se queda con la cuadrilla.':
      end==='rescued'?'El Farero se va sin carga. Todas las jaulas están abiertas.':
      retained&&!grounded?'Iria: «Lo sujetan. Baja las jaulas antes de cerrar».':
      hooked&&!stopped?'Iria: «Mimbre tiene el bastidor. Cierra y luego baja».':
      stopped&&!grounded?'Iria: «Ya no tiene salida. Baja las jaulas».':
      grounded?'Iria abre la primera jaula. La cuadrilla todavía lo retiene.':
      order?'Iria: «Con la orden lo retienen. Baja antes de cerrar».':
      'Iria: «Mimbre reconoce la anilla. Sujeta, cierra y luego baja».';
    host.innerHTML='<section class="story last-load" data-last-load="'+s.proof+'" data-load-position="'+s.load+'" data-farero="'+s.farero+'" data-last-result="'+(end||'')+'">'+
      '<div class="last-load-scene" role="img" aria-label="'+
        (grounded?'Jaulas abiertas en tierra':s.load==='fallen'?'El bastidor cayó':'Jaulas suspendidas')+'. '+
        (stopped?'Farero tras la verja':s.farero==='gone'?'Farero se fue':'Salida abierta')+'">'+svg('farero-bay','last-load-art')+tag+'</div><article>'+
      (end&&end!=='failed'?'<div class="eyebrow" data-chapter-03>FIN / CAPÍTULO 03</div><h1 tabindex="-1">Todos a tierra</h1>':
        header('CAPÍTULO 03 / HANGAR',end==='failed'?'Cede el bastidor':'La última carga',true))+
      '<p class="last-load-status" role="status">'+hint+'</p>'+
      (end==='failed'?'<button class="primary" data-go="last-retry">Rehacer la maniobra <span>↺</span></button>':
        end?'<p class="last-load-close">Iria: «Esta vez no hay que abrir a escondidas».</p>':
        '<div class="last-load-actions">'+prepare+lower+gate+release+'</div>')+chapterReturn+'</article></section>';
  }
  const battleExit=()=>game.practice?(G.result(game)==='practice-clear'?'practice-begin':'practice-retry'):game.stage==='sorting'?'sorting-end':game.stage==='bank'?'bank-end':game.stage==='pier'?'pier-end':game.stage==='shore'?'shore-end':'ending';
  function stopFeedback(){
    clearTimeout(feedbackTimer);
    feedbackTimer=0;
    showing=false;
    lastEvents=[];
  }
  const beforeFirstTurn=()=>phase==='battle'&&game&&!game.stage&&!game.practice&&game.turn===1;
  const beforeFirstBankTurn=()=>phase==='battle'&&game?.stage==='bank'&&game.turn===1&&departure.outcome==='rescue';
  function orderLabel(order){
    const {id,target}=order, k=G.skills[id];
    if(id==='winch'&&target===1)return 'Giro con Lumbre';
    if(id==='moor')return 'Amarre: '+names(game.allies[target]);
    if(!k.target)return k.name;
    const mark=id==='escort'?G.bankLanes[target]:names((k.ally?game.allies:game.foes)[target]);
    return mark+' · '+k.name;
  }
  function turnControls(planned,required){
    const mayLeave=!pending&&!showing&&G.canWithdraw(game);
    const execute='<button class="commit primary" data-commit="1" '+(planned!==required||showing||pending?'disabled':'')+'>'+
      (showing?'En curso…':mayLeave?'Ejecutar':'Ejecutar turno')+' <span>'+planned+' / '+required+'</span></button>';
    if(!mayLeave)return execute;
    return '<div class="station-turn-controls">'+(withdrawConfirm?
      '<button data-station-withdraw-cancel>Seguir aquí</button>'+
      '<button data-station-withdraw-confirm>Dejar a Lumbre<small>sigue encadenada</small></button>':
      '<button data-station-withdraw>Salir sin Lumbre</button>'+execute)+'</div>';
  }
  function battle(){
    const scouting=beforeFirstTurn(), bankScouting=beforeFirstBankTurn();
    const pier=game.stage==='pier', shore=game.stage==='shore', bank=game.stage==='bank', sorting=game.stage==='sorting';
    const dockOrder=game.route==='order', cartStep=Math.min(game.turn-(game.claim==='safe'?1:0),4);
    const visibleOrders=pending?plan.map((step,i)=>i===actor?null:step):plan;
    const projected=G.result(game)?null:G.forecast(game,visibleOrders);
    const forecast=projected?.threats||G.intentions(game);
    const rockEcho=G.rockEchoWindow(game)&&!game.used;
    const rockCue=rockEcho?'<strong data-rock-cue>Quebranto arremete junto a la roca.</strong>':'';
    const echoLost=forecast.find(e=>e.echoLost!=null)?.echoLost;
    const echoWarning=echoLost==null?'':'<strong data-echo-lost>Eco perdido: '+names(game.foes[echoLost])+' caería.</strong>';
    const winch=projected?.winch, escort=projected?.escort, claim=projected?.claim;
    const parapetCue=projected?.parapet==null?'':'<strong data-parapet-plan>Parapeto: '+names(game.allies[projected.parapet])+' en Bifurcación</strong>';
    const winchCost=winch?.spent&&!winch.relevo?'<strong data-winch-spent>Gastas relevo: '+
      (winch.advances?G.units[winch.actor].name+' resistiría.':'no salva el giro.')+'</strong>':'';
    const claimText=claim?'<strong data-sorting-claim="'+claim+'">'+
      ({safe:'Carga al alcance',down:'Quien interviene caería','no-witness':'Buril no podrá sellar',
        missed:dockOrder?'Sin cotejar: se iría el vagón.':'Sin trabar: se iría el vagón.'})[claim]+'</strong>':'';
    const escapeText=escort?'<strong data-escort-preview="'+escort.state+'">'+G.bankLanes[escort.lane]+' · '+
      (escort.cover?'bajo cobertura':escort.needsCover?'falta cobertura':
        {safe:'paso franco',blocked:'centinela en pie',down:G.units[escort.actor].name+' caería'}[escort.state])+'</strong>':'';
    const bankCover=G.bankCoverWindow(game)?'<strong data-bank-cover-window>Remolino: Bruma puede cubrir Embarcadero.</strong>':'';

    const chain=G.chainState(game), chainPlan=projected?.chain!==chain?projected?.chain:null;
    const wound=projected?.groundInjury;
    const chainRole=projected?.chainActor?'<strong data-chain-role="'+projected.chainActor+'"'+(wound?' data-ground-injury="'+wound+'"':'')+'>'+G.units[projected.chainActor].name+
      (wound?' aflojaría · Lumbre herida: '+wound+' PV.':chainPlan==='loose'?' aflojaría el cierre tras ejecutar.':' libera antes del ataque.')+'</strong>':'';
    const objective=winch?'<strong class="winch-preview" data-winch-preview="'+(winch.advances?'safe':'risk')+'"'+(winch.extra?' data-winch-extra':'')+'>'+
      (winch.extra?'Giro acompasado · +2':winch.relevo?'Lumbre sostiene':winch.advances?'Giro viable':'Giro en riesgo')+'<span class="winch-detail">. '+G.units[winch.actor].name+': '+winch.hp+' PV previstos.</span></strong>':'PASARELA';
    const routeName=selectedRoute==='drain'?(game.fedDrain?'DESAGÜE + CABLE':'DESAGÜE'):'CABINA';
    const planned=game.allies.reduce((n,a,i)=>n+(alive(a)&&plan[i]?1:0),0), required=game.allies.filter(alive).length;
    const person=game.allies[actor];
    const outcome=G.result(game), ended=!!outcome, practice=game.practice;
    const practiceFall=practice&&outcome==='practice-fail'&&game.allies.find(u=>!alive(u));
    const practiceCue=practice?(outcome==='practice-clear'?'Lumbre libre. Ambos en pie.':
      outcome==='practice-fail'?({freed:'Lumbre libre.',down:'Lumbre cayó.'}[chain]||'Lumbre sigue atada.')+
        (practiceFall?' '+names(practiceFall)+' cayó.':''):'Libera a Lumbre sin perder a nadie.'):'';
    const selectedSkill=G.skills[pending];
    const arenaTarget=(i,ally)=>!showing&&selectedSkill?.target&&pending!=='escort'&&pending!=='winch'&&
      !!selectedSkill.ally===ally&&G.can(game,actor,pending,i)?i:null;
    const turn=String(game.turn).padStart(2,'0'), fromBajo=sorting&&game.approach==='bajo';
    const review=game.log.length?'<details class="turn-review" data-turn-review><summary data-review-turn aria-label="Ver resultado del turno '+(game.turn-1)+'"><span>Ver turno</span></summary>'+
      '<div class="turn-review-panel"><b>Turno '+String(game.turn-1).padStart(2,'0')+'</b>'+
      '<ol data-review-events>'+game.log.map(line=>'<li>'+line+'</li>').join('')+'</ol></div></details>':'';
    host.innerHTML='<section class="combat'+(sorting?' sorting-combat':pier?' pier-combat':shore?' shore-combat':bank?' bank-combat':' station-combat')+'"'+
      (practice?' data-practice-result="'+(outcome||'')+'"':'')+(rockEcho?' data-rock-angle':'')+'><header class="encounter"><div><p class="eyebrow">'+
      (practice?'ENSAYO / 1 TURNO':sorting?(game.approach?'VÍA 06 / '+(fromBajo?'BAJO':'GRÚA'):'CAPÍTULO 03 / VÍA 06'):pier?'TURNO '+turn+' / '+objective:shore?'CAPÍTULO 02 / COSTA':bank?(bankScouting?'RETIRADA / TURNO '+turn:'CAPÍTULO 02 / RETIRADA'):
        scouting?routeName+' / TURNO '+turn:'EST. 07 / '+routeName)+'</p><h1>'+(practice?'Rescate':sorting?'Apartadero 06':pier?'Muelle 04':shore?(game.route==='east'?'Rompiente Este':'Costa baja'):bank?'Ribera':'Vía de carga')+'</h1></div>'+
      (pier?'<span class="turn crane" data-grua aria-label="Progreso de la grúa">Grúa <b>'+game.progress+' / '+G.craneGoal+'</b></span>':
        sorting?'<span class="sorting-step" data-sorting-step="'+cartStep+'"><b>'+['Entrada','Sello','Bifurcación','Salida'][cartStep-1]+'</b>'+
          '<small data-sorting-deadline>'+(dockOrder?'Cotejar en Sello':'Trabar en Bifurcación')+'</small></span>':
        practice?'<button class="quiet to-gate" data-go="practice-exit" aria-label="Salir del ensayo">Salir</button>':
        scouting?'<button class="quiet to-gate" data-go="yard-return" aria-label="Volver a la reja">← La reja</button>':
        bankScouting?'<button class="quiet to-gate" data-go="bank-party" aria-label="Cambiar compañero antes de ejecutar el turno">← Compañero</button>':
        '<span class="turn">Turno <b>'+turn+'</b></span>')+'</header>'+
      '<div class="arena" aria-label="'+(pier?'Muelle con dos compañeros y dos rivales':shore?'Costa con dos compañeros y dos rivales':bank?'Ribera con dos salidas':'Andén con dos compañeros y dos rivales')+'">'+
        (sorting&&cartStep<4?'<svg class="sorting-cart" data-cart-step="'+cartStep+'" viewBox="0 0 42 21" aria-hidden="true"><path d="M3 3h36l-4 12H7zM0 16h42"/><circle cx="11" cy="17" r="3"/><circle cx="31" cy="17" r="3"/></svg>':'')+
        '<span class="field-mark">'+(sorting?'APARTADERO / VÍA 06':pier?'GRÚA 6 / REMOLCADOR':shore?'BAJAMAR':bank?'EMBARCADERO / ESCALERA':'P-03 / 07')+'</span>'+chainLink(chain)+position(game.foes[0],'far-left','',arenaTarget(0,false))+
        position(game.foes[1],'far-right',chain?chainBadge(chain,chainPlan):'',arenaTarget(1,false))+
        position(game.allies[0],fromBajo?'near-right':'near-left','',arenaTarget(0,true))+position(game.allies[1],fromBajo?'near-left':'near-right','',arenaTarget(1,true))+
      '</div>'+
      '<div class="forecast" aria-label="Intenciones enemigas">'+(forecast.length?forecast.map(e=>{
        const target=e.targets.map(i=>names(game.allies[i])).join(' + ');
        let danger=target+' <i>−'+e.power+'</i>';
        if(e.redirected) danger='<strong class="averted">Rebota → '+names(game.foes[e.redirected.foe])+' −'+e.redirected.loss+'</strong>';
        else if(e.rock) danger='<strong class="averted" data-rock-block>Rompe en la roca · sin daño</strong>';
        else if(e.parapet!=null) danger='<strong class="averted" data-parapet-block>'+names(game.allies[e.parapet])+' · Parapeto</strong>';
        else if(e.canopy) danger='<strong class="averted">Ambos bajo la lona</strong>';
        else if(e.tethered) danger='<strong class="averted">Rastra queda amarrada</strong>';
        else if(e.interrupted) danger='<strong class="averted">'+(e.interrupted==='moored'?'Suelta el cabo':e.interrupted==='diverted'?'Lumbre desvía el haz':e.interrupted==='freed'?'Liberar evita el ataque':'Ataque interrumpido')+'</strong>';
        else if(e.interposed || e.sheltered!=null || e.hits && (e.hits.length!==e.targets.length || e.hits.some(h=>h.falls||h.loss!==e.power))){
          const hits=e.hits.map(h=>{
            const ally=game.allies[h.target], label=names(ally)+(e.interposed?' intercepta':'');
            return (h.falls?'<strong data-forecast-fall="'+ally.id+'">'+label+(e.interposed?' y cae':' cae')+'</strong>':label)+' <i>−'+h.loss+'</i>';
          });
          if(e.sheltered!=null) hits.unshift('<strong class="averted">'+names(game.allies[e.sheltered])+' a cubierto</strong>');
          danger=hits.join(' · ')||'Sin blanco';
        }
        return '<div data-forecast="'+game.foes[e.foe].id+'"><span>'+names(game.foes[e.foe])+' · '+e.title+'</span><b>'+danger+'</b></div>';
      }).join(''):'<div><b>'+((pier||bank||sorting)&&!ended?'Sin ataques enemigos':'Fin del combate')+'</b></div>')+'</div>'+
      '<div class="turn-recap-row'+(review?' reviewable':'')+'"><div class="battle-message '+ (game.turn>1?'has-result':'') +'" role="status">'+
      (practiceCue||chainRole||claimText||escapeText||bankCover||echoWarning||rockCue||winchCost||parapetCue||(sorting?(dockOrder?'Buril debe seguir en pie para cotejar.':'El gancho solo alcanza en la bifurcación.'):game.turn===1?(pier?'Baja la pasarela: tres giros, uno por turno.':shore?'Recupera el carrete. Tu táctica se usa una vez.':bank?(game.signed?'Aviso con firma: Sonda busca al escolta.':game.allies[1].id==='captive'?'Bruma cubre a Iria. Abre un paso.':departure.outcome==='rescue'?'Lumbre cubre a Iria. Abre un paso.':'Iria espera abajo. Abre un paso y escolta.'):game.route==='drain'?'La compuerta del desagüe aflojó la cadena.':'Bruma puede descargar la cabina en el cierre.'):game.log.join(' · ')))+'</div>'+review+'</div>'+
      (ended?'<div class="panel finale"><button class="primary" data-go="'+battleExit()+'">'+
        (outcome==='practice-clear'?'Empezar partida <span>→</span>':practice?'Repetir ensayo <span>↺</span>':'Continuar <span>→</span>')+'</button>'+
        (outcome==='practice-clear'?'<button class="quiet chapter-return" data-go="practice-retry">Repetir ensayo</button>':'')+'</div>':
        '<div class="panel orders"><div class="team">'+game.allies.map((u,i)=>{
          const order=visibleOrders[i], skill=order&&G.skills[order.id];
          const misses=chainPlan==='freed'&&skill?.kind==='attack'&&skill.target&&order.target===1;
          return '<button data-actor="'+i+'" aria-pressed="'+(actor===i)+'" '+
            (misses?'aria-label="'+names(u)+' · '+skill.name+' · Sin blanco" ':'')+(!alive(u)||showing?'disabled':'')+'><span>'+svg(u.id)+'<b>'+names(u)+'</b></span>'+
            '<small>'+(alive(u)?(pending&&i===actor?'Eligiendo…':misses?'Sin blanco':order?orderLabel(order):u.focus+' pulso'+(u.focus===1?'':'s')):'Fuera de combate')+'</small></button>';
        }).join('')+'</div>'+
        (pending?targetOptions(forecast):actionOptions(person,chainPlan))+
        turnControls(planned,required)+'</div>')+
    '</section>';
  }
  function actionOptions(u,chainPlan){
    return '<div class="skills" aria-label="Acciones de '+names(u)+'">'+G.actions(game,actor).filter(id=>id!=='dress'&&id!=='interpose'&&id!=='brace-cart').map(id=>{
      const k=G.skills[id], possible=k.target?Array.from({length:2},(_,i)=>G.can(game,actor,id,i)).some(Boolean):G.can(game,actor,id);
      const chosen=plan[actor]?.id===id||id==='ward'&&plan[actor]?.id==='brace-cart'||id==='guard'&&['dress','interpose'].includes(plan[actor]?.id), reserved=G.shared(id)&&G.shared(plan[1-actor]?.id)||id==='sync-winch'&&!G.plainWinch(plan[1-actor]);
      const help=id==='unhook'&&plan[1-actor]?.id==='unhook'?'Ya libera '+names(game.allies[1-actor]):id==='echo'&&G.rockEchoWindow(game)&&!game.used?'Desvía el golpe a la roca':id==='unhook'&&chainPlan==='loose'?'No en este turno':id==='unhook'&&game.grounded?'Cierre a tierra':id==='winch'&&game.relevo?'Lumbre puede relevarte':id==='guard'&&G.can(game,actor,'dress')?'Normal o con vendaje':
        id==='guard'&&G.can(game,actor,'interpose')?'A ti o por Bruma':id==='ward'&&G.bankCoverWindow(game)?'Abre el paso bajo':id==='ward'&&G.can(game,actor,'brace-cart',actor)?'Ahora o parapeto T3':k.help;
      return '<button data-skill="'+id+'" '+(!possible||showing||reserved?'disabled':'')+' aria-pressed="'+chosen+'"><span aria-hidden="true">'+icons[k.kind]+'</span><b>'+k.name+'</b>'+
        (k.cost?'<em class="cost" aria-label="'+k.cost+' pulsos">'+k.cost+'◇</em>':'')+'<small>'+help+'</small></button>';
    }).join('')+'</div>';
  }
  function targetOptions(forecast){
    if(pending==='ward')return '<div class="target-line"><b>Cobertura · 2◇</b><button class="quiet" data-back="1">Cambiar</button></div><div class="targets parapet-options">'+
      '<button data-cover="ward"><span><b>Ambos</b><small>Cubrir ahora</small></span></button>'+
      game.allies.map((u,i)=>'<button data-parapet="'+i+'" '+(G.can(game,actor,'brace-cart',i)?'':'disabled')+'><span><b>'+names(u)+'</b><small>Si Buril le ataca · T3</small></span></button>').join('')+'</div>';

    if(pending==='guard'){
      const intercept=G.can(game,actor,'interpose');
      return '<div class="target-line"><b>Cubrirse</b><button class="quiet" data-back="1">Cambiar</button></div><div class="targets">'+
        '<button data-cover="guard"><span><b>Solo cubrirse</b><small>'+(intercept?'Reduce tu daño':'Conserva el botiquín')+'</small></span></button>'+
        (intercept?'<button data-cover="interpose"><span><b>Interponerse · 1◇</b><small>Recibe un golpe por Bruma</small></span></button>':
          '<button data-cover="dress"><span><b>Usar vendaje</b><small>Cúbrete y cura hasta 8 PV</small></span></button>')+'</div>';
    }
    if(pending==='winch')return '<div class="target-line"><b>Girar grúa</b><button class="quiet" data-back="1">Cambiar</button></div><div class="targets">'+
      '<button data-target="0">'+svg(game.allies[actor].id)+'<span><b>Girar solo</b><small>Guarda el relevo</small></span></button>'+
      '<button data-target="1">'+svg('captive')+'<span><b>Con Lumbre</b><small>Gasta relevo<br>Sostiene si caes</small></span></button></div>';
    if(pending==='escort')return '<div class="target-line"><b>Retirada</b><button class="quiet" data-back="1">Cambiar</button></div><div class="targets">'+
      game.foes.map((u,i)=>'<button data-target="'+i+'">'+svg(u.id)+'<span><b>'+G.bankLanes[i]+'</b><small>'+
        (alive(u)?names(u)+' en pie':'Paso abierto')+'</small></span></button>').join('')+'</div>';
    const k=G.skills[pending], list=k.ally?game.allies:game.foes;
    const binding=pending==='moor'?forecast.find(e=>e.grabsCabo&&!e.interrupted)?.targets[0]:null;
    return '<div class="target-line"><b>'+k.name+'</b><button class="quiet" data-back="1">Cambiar</button></div><div class="targets">'+list.map((u,i)=>{
      const available=G.can(game,actor,pending,i), hp=u.hp+' / '+u.max+' PV';
      const moor=pending==='moor'&&available, rock=pending==='echo'&&available&&G.rockEchoWindow(game), hint=moor?(i===binding?'Resguarda y ata a Rastra':'Solo resguarda'):rock?'Golpe a la roca · sin daño':hp;
      return '<button data-target="'+i+'" '+(available?'':'disabled')+(moor||rock?' aria-label="'+names(u)+' · '+hp+' · '+hint+'"':'')+
        '>'+svg(u.id)+'<span><b>'+names(u)+'</b><small>'+hint+'</small></span></button>';
    }).join('')+'</div>';
  }
  const draw=()=>phase==='battle'?battle():story();
  function note(freq=.0, stamp=.0, type='sine', len=.125, volume=.06){
    if(replaying||!sound||!ctx)return;
    const osc=ctx.createOscillator(), gain=ctx.createGain(), now=ctx.currentTime+stamp;
    osc.type=type; osc.frequency.setValueAtTime(freq,now);
    gain.gain.setValueAtTime(.0001,now); gain.gain.exponentialRampToValueAtTime(volume,now+.017);
    gain.gain.exponentialRampToValueAtTime(.0001,now+len); osc.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now+len+.01);
  }
  const firstSkill='[data-skill]:not([disabled])';
  function choose(id,target,keyboard){
    if(!G.can(game,actor,id,target)||id==='sync-winch'&&!G.plainWinch(plan[1-actor]))return;
    plan[actor]={id,target};
    if(plan[1-actor]?.id==='sync-winch'&&!G.plainWinch(plan[actor]))plan[1-actor]=null;
    const next=game.allies.findIndex((u,i)=>i!==actor&&alive(u)&&!plan[i]);
    if(next>=0) actor=next;
    pending=''; note(293.66);
    drawKeyboardFocus(next>=0?firstSkill:'[data-commit]',keyboard);
  }
  function redrawFocus(selector,scroll=false,top=false){
    draw();
    if(replaying)return;
    if(top)window.scrollTo(0,0);
    const control=host.querySelector(selector);
    control?.focus({preventScroll:true});
    if(scroll)control?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function drawKeyboardFocus(selector,keyboard){
    if(keyboard)redrawFocus(selector,true);
    else draw();
  }
  function enterBattleFocus(keyboard){
    window.scrollTo(0,0);
    redrawFocus(keyboard?firstSkill:'[data-actor="0"]',keyboard);
  }
  function startStation(route,keyboard,practice=false){
    withdrawConfirm=false; selectedRoute=route; game=practice?G.startPractice():G.start(route,drainPower); phase='battle'; actor=0; pending=''; plan=[null,null]; lastEvents=[];
    note(156,0,'triangle',.38); note(220,.11,'sine',.44); window.scrollTo(0,0); drawKeyboardFocus(firstSkill,keyboard);
  }
  const restartDialog=document.getElementById('restart-dialog'), homeButton=document.getElementById('game-home');
  let restartOpener=null;
  function restartRun(scene='intro'){
    actions=[];
    stopFeedback();
    phase=scene; selectedRoute=''; game=null; plan=[]; actor=0; pending=''; seenClue=false; departure=null; withdrawConfirm=false; drainPower=false;
    redrawFocus(scene==='yard'?'[data-clue]':'[data-go="yard"]',false,true);
  }
  function requestRestart(opener){
    if(restartDialog.open)return;
    restartOpener=opener;
    restartDialog.showModal();
    restartDialog.querySelector('[data-restart-cancel]').focus({preventScroll:true});
  }
  homeButton.addEventListener('click',()=>{
    if(phase==='intro')return;
    if(game?.practice||phase==='yard'&&!seenClue)restartRun();
    else requestRestart(homeButton);
  });
  function finishRestart(confirmed){
    if(!restartDialog.open)return;
    const opener=restartOpener;
    restartOpener=null;
    restartDialog.close();
    if(confirmed)restartRun();
    else opener?.focus({preventScroll:true});
  }
  restartDialog.addEventListener('cancel',event=>{
    event.preventDefault();
    finishRestart(false);
  });
  restartDialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(button)finishRestart(button.hasAttribute('data-restart-confirm'));
  });
  host.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.repeat||phase!=='battle'||restartDialog.open)return;
    const review=host.querySelector('[data-turn-review][open]');
    if(review){
      e.preventDefault();
      review.open=false;
      (pending?host.querySelector('[data-back]'):review.querySelector('summary'))?.focus({preventScroll:true});
    }else if(pending&&!showing){
      e.preventDefault();
      host.querySelector('[data-back]')?.click();
    }
  });
  host.addEventListener('click',e=>{
    const figure=e.target.closest('[data-arena-target]');
    if(figure){
      if(phase==='battle'&&pending&&!showing)choose(pending,Number(figure.dataset.arenaTarget),false);
      return;
    }
    const button=e.target.closest('button');
    if(!button||button.disabled)return;
    const record=saving&&!game?.practice&&button.dataset.go!=='practice'&&button.dataset.go!=='restart'&&button.dataset.tapeReplay==null;
    const before=record?campaignState():null;
    const command=record&&(button.dataset.commit?['turn',plan.map(p=>p?[p.id,p.target??null]:null)]:controlKey(button));
    applyControl(button,e.detail===0);
    if(game?.practice||phase==='intro')return;
    if(record&&before!==campaignState())checkpoint(command);
    else if(saving&&button.dataset.go==='practice-begin')checkpoint(['go','yard']);
  });
  function applyControl(button,keyboard){
    const d=button.dataset;
    if(phase==='battle'&&!pending&&!showing&&G.canWithdraw(game)){
      if(d.stationWithdraw!=null){withdrawConfirm=true;redrawFocus('[data-station-withdraw-cancel]',keyboard);return;}
      if(withdrawConfirm){
        withdrawConfirm=false;
        if(d.stationWithdrawConfirm!=null&&G.withdraw(game)){redrawFocus('[data-go="ending"]',keyboard);return;}
        if(d.stationWithdrawCancel!=null){redrawFocus('[data-station-withdraw]',keyboard);return;}
      }
    }
    if(d.go==='practice-exit'&&game?.practice){restartRun();return;}
    if(showing){
      if(phase!=='battle'||!G.result(game)||(d.go!==battleExit()&&!(game.practice&&d.go==='practice-retry')))return;
      stopFeedback();
    }
    if(d.go==='practice'&&phase==='intro'||d.go==='practice-retry'&&game?.practice&&G.result(game)) startStation('drain',keyboard,true);
    else if(d.go==='practice-begin'&&game?.practice&&G.result(game)==='practice-clear'){restartRun('yard');note(196);}
    else if(d.go==='yard') { phase='yard'; note(196); drawKeyboardFocus('[data-clue]',keyboard); }
    else if(d.go==='yard-return'&&(beforeFirstTurn()||phase==='epilogue'&&game&&!game.stage&&G.result(game)==='defeat')){
      const from=selectedRoute;
      phase='yard'; selectedRoute=''; game=null; plan=[]; pending='';
      redrawFocus('[data-route="'+from+'"]',keyboard,true);
    }
    else if(d.go==='station-retry'&&phase==='epilogue'&&!game.stage&&G.result(game)==='defeat'){
      startStation(game.route,keyboard);
    }
    else if(d.go==='restart'){
      if(!departure){restartRun();return;}
      requestRestart(button);
    }
    else if(d.go==='ending') {
      const outcome=G.result(game);
      if(!outcome)return;
      if(outcome!=='defeat') departure={outcome,leftChained:!!game.withdrew,lumbreWell:outcome==='rescue'&&game.foes[1].hp===game.foes[1].max,route:'',interlock:outcome==='rescue'?'held':'free',done:false};
      phase='epilogue'; redrawFocus(outcome==='defeat'?'[data-go="station-retry"]':'[data-destination]',keyboard,true);
    }
    else if(d.destination&&departure&&!departure.done&&Object.hasOwn(destinations,d.destination)){
      departure.route=d.destination; note(196); redrawFocus('[data-destination="'+d.destination+'"]');
    }
    else if(d.wedge&&departure?.route&&departure.interlock==='free'){
      departure.interlock='wedged'; note(155); redrawFocus('[data-work]');
    }
    else if(d.work&&departure?.route===d.work&&!departure.done&&departure.interlock!=='free'){
      departure.done=true; note(294); note(392,.12); redrawFocus(d.work==='train'?'[data-go="freight"]':'[data-go="evac"]');
    }
    else if(d.go==='evac'&&phase==='epilogue'&&departure?.done&&departure.route==='station'){
      departure.evacPath=''; departure.evacDone=false;
      phase='evac'; redrawFocus('[data-exit]'); window.scrollTo(0,0);
    }
    else if(d.exit&&phase==='evac'&&!departure.evacDone&&Object.hasOwn(exits,d.exit)){
      departure.evacPath=d.exit; note(196); redrawFocus('[data-exit="'+d.exit+'"]');
    }
    else if(d.escort&&phase==='evac'&&departure.evacPath&&!departure.evacDone){
      departure.evacDone=true; note(233); note(311,.14); redrawFocus('[data-go="crossing"]');
    }
    else if(phase==='freight'&&departure.knockCount===knocks.length&&(d.go==='pier'||d.go==='pier-decoy'&&departure.lumbreWell||d.go==='pier-signal'&&departure.outcome==='rescue'&&!departure.lumbreWell)||
      d.go==='pier-retry'&&phase==='pier-end'&&game.stage==='pier'&&G.result(game)==='defeat'){
      if(phase==='freight')departure.pierRole=d.go;
      game=G.startPier(departure.outcome==='rescue',departure.lumbreWell,departure.pierRole==='pier-signal'?'signal':departure.pierRole==='pier-decoy');
      phase='battle'; actor=0; pending=''; plan=[null,null]; lastEvents=[];
      note(120,0,'triangle',.29); enterBattleFocus(keyboard);
    }
    else if(d.go==='pier-end'&&game?.stage==='pier'&&G.result(game)){
      phase='pier-end'; redrawFocus(G.result(game)==='escaped'?'[data-go="crossing"]':'[data-go="pier-retry"]',keyboard,true);
    }
    else if(d.go==='pier-postigo'&&phase==='pier-end'&&departure.outcome==='rescue'&&G.result(game)==='defeat'){
      phase='freight'; redrawFocus(departure.pierRole==='pier'?(departure.lumbreWell?'[data-go="pier-decoy"]':'[data-go="pier-signal"]'):'[data-go="pier"]',keyboard,true);
      revealPierChoices();
    }
    else if(d.go==='crossing'){
      const source=phase==='pier-end'&&G.result(game)==='escaped'?'train':phase==='evac'&&departure?.evacDone?departure.evacPath:'';
      if(!Object.hasOwn(ferry,source))return;
      departure.crossing={source,total:source==='train'?3:6,safe:0,ready:false,kitSpent:false,last:'',tarp:false};
      phase='crossing'; redrawFocus('[data-use-crossing]',keyboard,true);
    }
    else if(d.useCrossing&&phase==='crossing'){
      const trip=departure.crossing;
      if(trip.ready||trip.safe===trip.total)return;
      trip.ready=true;
      note(168,0,'triangle',.09); note(154,.2,'triangle',.24);
      redrawFocus('[data-voyage="special"]',keyboard);
    }
    else if(d.voyage&&phase==='crossing'){
      const trip=departure.crossing, cargo=d.voyage==='cargo'&&trip.safe===0;
      const craft=cargo?tarpBoat:d.voyage==='skiff'?skiff:d.voyage==='special'&&trip.ready?ferry[trip.source]:null;
      if(!craft||trip.safe===trip.total)return;
      if(cargo)trip.tarp=true;
      if(d.voyage==='special'&&trip.source==='canal')trip.kitSpent=true;
      trip.safe=Math.min(trip.total,trip.safe+craft.seats); trip.last=d.voyage;
      note(195,0,'triangle',.18);
      const nextBoat=cargo?(trip.ready?'special':'skiff'):d.voyage;
      redrawFocus(trip.safe===trip.total?'[data-go="refuge"]':'[data-voyage="'+nextBoat+'"]',keyboard);
    }
    else if(d.go==='refuge'&&departure?.crossing&&departure.crossing.safe===departure.crossing.total){
      const patio=phase==='lookout'?departure.lookout:null;
      if(phase!=='crossing'&&!patio?.caught&&patio?.turn!==0)return;
      phase='refuge';
      redrawFocus(patio?'[data-guide="'+patio.guide+'"]':'[data-guide]',keyboard,true);
    }
    else if(d.guide&&phase==='refuge'&&G.lookout.roster(departure.outcome==='rescue').includes(d.guide)){
      departure.lookout=G.lookout.start(d.guide,departure.outcome==='rescue',departure.crossing.tarp);
      phase='lookout'; redrawFocus('[data-watch-tile]:not([disabled])',keyboard,true);
    }
    else if(d.watchRetry&&phase==='lookout'&&departure.lookout.caught){
      departure.lookout=G.lookout.start(departure.lookout.guide,departure.outcome==='rescue',departure.crossing.tarp);
      redrawFocus('[data-watch-tile]:not([disabled])',keyboard);
    }
    else if(phase==='lookout'&&(d.watchTile!=null||d.watchWait||d.watchTalent)){
      const state=departure.lookout, kind=d.watchTile!=null?'tile':d.watchWait?'wait':'talent';
      if(!G.lookout.play(state,kind,Number(d.watchTile)))return;
      note(state.caught?104:231);
      redrawFocus(state.done?'[data-go="beacon"]':state.caught?'[data-watch-retry]':'[data-watch-tile]:not([disabled])',keyboard);
    }
    else if(d.go==='beacon'&&phase==='lookout'&&departure.lookout.done){
      departure.beacon=G.beacon.start(true);
      phase='beacon'; redrawFocus('[data-route-power="lamp"]',keyboard,true);
    }
    else if(d.beaconRetry&&phase==='beacon'&&G.beacon.result(departure.beacon)==='missed'){
      departure.beacon=G.beacon.start(true); redrawFocus('[data-route-power="lamp"]',keyboard);
    }
    else if(d.routePower&&phase==='beacon'){
      if(!G.beacon.play(departure.beacon,d.routePower))return;
      const outcome=G.beacon.result(departure.beacon);
      note(outcome==='missed'?104:outcome==='reply'?352:232);
      redrawFocus(outcome==='missed'?'[data-beacon-retry]':outcome?'[data-go="shore"]':'[data-route-power="lamp"]',keyboard);
    }
    else if(d.go==='shore'){
      const relay=departure?.beacon&&G.beacon.result(departure.beacon);
      if(!['reply','silent'].includes(relay)||(phase!=='beacon'&&!(phase==='shore-end'&&G.result(game)==='defeat')))return;
      phase='shore-entry'; redrawFocus('[data-shore]',keyboard,true);
    }
    else if(d.shore&&phase==='shore-entry'){
      const heard=G.beacon.result(departure.beacon)==='reply', tarp=d.shore==='boat-tarp';
      if(d.shore!=='boat'&&!(d.shore==='east'&&heard)&&!(tarp&&departure.lookout.tarp))return;
      game=G.startBreakwater(tarp?'boat':d.shore,heard,tarp);
      phase='battle'; actor=0; pending=''; plan=[null,null]; lastEvents=[];
      note(125,0,'triangle',.29); enterBattleFocus(keyboard);
    }
    else if(d.go==='shore-end'&&game?.stage==='shore'&&G.result(game)){
      const won=G.result(game)==='shore';
      if(won)departure.tape={played:false,choice:'',replay:false};
      phase='shore-end'; redrawFocus(won?'[data-tape-play]':'[data-go="shore"]',keyboard,true);
    }
    else if(d.tapePlay&&phase==='shore-end'&&departure.tape&&!departure.tape.played){
      departure.tape.played=true; note(168,0,'triangle',.09); note(154,.2,'triangle',.24);
      redrawFocus('[data-tape-choice]',keyboard);
    }
    else if(['publish','keep'].includes(d.tapeChoice)&&phase==='shore-end'&&departure.tape?.played&&!departure.tape.choice){
      departure.tape.choice=d.tapeChoice; note(223);
      redrawFocus(d.tapeChoice==='publish'?'[data-go="registry"]':'[data-tape-replay]',keyboard);
    }
    else if(d.go==='registry'&&phase==='shore-end'&&departure.tape?.choice){
      departure.registry=G.registry.start(departure.tape.choice,departure.beacon.tablet);
      phase='registry'; redrawFocus('[data-registry]',keyboard,true);
    }
    else if(d.registry&&phase==='registry'){
      const cabinet=departure.registry;
      const prop=cabinet.reel==='wedged'?'brace':'tablet';
      if(!G.registry.play(cabinet,d.registry))return;
      if(d.registry==='take'&&cabinet.tablet==='inserted')departure.beacon.tablet=false;
      note(196,0,'triangle',.16);
      redrawFocus(cabinet.item?'[data-go="lock"]':d.registry==='retrieve'?'[data-registry="'+prop+'"]':'[data-registry="take"]',keyboard);
    }
    else if(d.go==='lock'&&phase==='registry'&&departure.registry.item){
      departure.lock=G.lock.start(departure.registry.item);
      phase='lock'; redrawFocus('[data-lock-action="raise"]',keyboard,true);
    }
    else if(d.lockRetry&&phase==='lock'&&departure.lock.result==='swept'){
      departure.lock=G.lock.start(departure.registry.item);
      redrawFocus('[data-lock-action="raise"]',keyboard);
    }
    else if(d.lockAction&&phase==='lock'&&G.lock.play(departure.lock,d.lockAction)){
      const {result}=departure.lock;
      note(result==='swept'?91:196,0,'triangle',.17);
      redrawFocus(result==='swept'?'[data-lock-retry]':result?(departure.outcome==='rescue'?'[data-bank-partner="mist"]':'[data-go="bank"]'):
        d.lockAction==='raise'?'[data-lock-action="cross-low"]':d.lockAction==='bridge'?'[data-lock-action="cross-high"]':
        d.lockAction==='release-float'?'[data-lock-action="board-float"]':d.lockAction==='board-float'?'[data-lock-action="tie-float"]':'[data-lock-action]',keyboard);
    }
    else if(d.go==='bank-party'&&departure?.outcome==='rescue'&&
      (beforeFirstBankTurn()||phase==='bank-end'&&game.stage==='bank'&&G.result(game)==='defeat')){
      phase='lock'; plan=[]; pending='';
      redrawFocus('[data-bank-partner="'+(departure.bankPartner==='mist'?'captive':'mist')+'"]',true,true);
    }
    else if((d.bankPartner||d.go==='bank')&&['low','high','float'].includes(departure?.lock?.result)){
      if(phase==='lock'&&departure.outcome==='rescue'){
        if(!['mist','captive'].includes(d.bankPartner))return;
        departure.bankPartner=d.bankPartner;
      }else if(d.go!=='bank'||!(phase==='lock'||phase==='bank-end'&&G.result(game)==='defeat'))return;
      game=G.startBank(departure.lock.result==='float'?'high':departure.lock.result,departure.bankPartner,keepsCanalKit(departure.crossing),
        departure.tape.choice==='publish');
      phase='battle'; actor=0; pending=''; plan=[null,null]; lastEvents=[];
      note(139,0,'triangle',.21); enterBattleFocus(keyboard);
    }
    else if(d.go==='bank-end'&&game?.stage==='bank'&&G.result(game)){
      phase='bank-end';
      const won=G.result(game)==='bank';
      redrawFocus(won?'[data-bank-escape] h1':'[data-go="bank"]',keyboard,true);
    }
    else if(d.go==='crate'&&phase==='bank-end'&&G.result(game)==='bank'){
      departure.crate=G.secondCrate.start(game.escaped,departure.outcome==='rescue');
      phase='crate'; redrawFocus('[data-crate-action="hook"]',keyboard,true);
    }
    else if(d.crateAction&&phase==='crate'&&G.secondCrate.play(departure.crate,d.crateAction)){
      const stage=departure.crate.stage;
      redrawFocus(stage==='tied'?'[data-crate-action="open"]':stage==='empty'?'[data-crate-action="keep"]':'[data-go="harbor"]',keyboard,true);
    }
    else if(d.go==='harbor'&&phase==='crate'&&['kept','released'].includes(departure.crate.stage)){
      departure.harbor=G.harbor.start(departure.crate.stage);
      phase='harbor'; redrawFocus('.harbor h1',keyboard,true);
    }
    else if(phase==='harbor'&&(d.harborCell||d.harborLine)&&G.harbor.play(departure.harbor,d.harborLine?'rope':'move',d.harborCell)){
      redrawFocus(departure.harbor.found?'.harbor h1':d.harborLine?'[data-harbor-line]':'[data-harbor-cell]:not([disabled])',keyboard);
    }
    else if(departure?.harbor?.found&&(d.go==='sorting'&&phase==='harbor'||d.go==='sorting-retry'&&phase==='sorting-end'&&G.result(game)!=='sorting')){
      game=G.startSorting(departure.harbor.found,departure.harbor.approach);
      phase='battle'; actor=0; pending=''; plan=[null,null]; lastEvents=[];
      enterBattleFocus(keyboard);
    }
    else if(d.go==='sorting-end'&&phase==='battle'&&game.stage==='sorting'&&G.result(game)){
      phase='sorting-end'; redrawFocus(G.result(game)==='sorting'?'.sorting-end h1':'[data-go="sorting-retry"]',keyboard,true);
    }
    else if(d.go==='last-load'&&phase==='sorting-end'&&G.result(game)==='sorting'||
      d.go==='last-retry'&&phase==='last-load'&&G.lastLoad.result(departure.lastLoad)==='failed'){
      departure.lastLoad=G.lastLoad.start(departure.harbor.found);
      phase='last-load'; redrawFocus('.last-load h1',keyboard,true);
    }
    else if(phase==='last-load'&&d.loadAction&&G.lastLoad.play(departure.lastLoad,d.loadAction)){
      const end=G.lastLoad.result(departure.lastLoad);
      const next=d.loadAction==='lower'||d.loadAction==='prepare'&&departure.lastLoad.proof==='hook'?'gate':'lower';
      redrawFocus(end==='failed'?'[data-go="last-retry"]':end?'.last-load h1':'[data-load-action="'+next+'"]',
        true,end==='caught'||end==='rescued');
    }
    else if(d.tapeReplay&&phase==='shore-end'&&departure.tape?.choice==='keep'){
      departure.tape.replay=!departure.tape.replay;
      if(departure.tape.replay){note(168,0,'triangle',.09); note(154,.2,'triangle',.24);}
      redrawFocus('[data-tape-replay]',true);
      if(departure.tape.replay)host.querySelector('#private-transcript').scrollIntoView({block:'nearest'});
    }
    else if(d.go==='freight'&&departure?.done&&departure.route==='train'){
      Object.assign(departure,{knockCount:0,knockMiss:false,knockClue:false});
      phase='freight'; redrawFocus('[data-knock="short"]'); window.scrollTo(0,0);
    }
    else if(d.readKnocks&&phase==='freight'){
      departure.knockClue=!departure.knockClue; note(168,0,'triangle',.09); note(154,.2,'triangle',.24);
      redrawFocus('[data-read-knocks]');
    }
    else if(d.knock&&phase==='freight'&&departure.knockCount<knocks.length){
      departure.knockMiss=d.knock!==knocks[departure.knockCount];
      departure.knockCount=departure.knockMiss?0:departure.knockCount+1;
      const open=departure.knockCount===knocks.length;
      note(d.knock==='short'?168:154,0,'triangle',d.knock==='short'?.09:.24);
      if(open) note(260,.16,'triangle',.28);
      redrawFocus(open?'[data-go="pier"]':'[data-knock="'+d.knock+'"]');
      if(open)revealPierChoices();
    }
    else if(d.clue) { seenClue=!seenClue; note(208); drawKeyboardFocus('[data-clue]',keyboard); }
    else if(d.drainPower!=null&&phase==='yard'&&(seenClue||drainPower)){
      drainPower=!drainPower; redrawFocus(seenClue||drainPower?'[data-drain-power]':'[data-clue]',keyboard);
    }
    else if(d.route) startStation(d.route,keyboard);
    else if(d.actor!=null) { actor=Number(d.actor); pending=''; drawKeyboardFocus('[data-actor="'+actor+'"]',keyboard); }
    else if(d.skill) {
      if(d.skill==='guard'&&(G.can(game,actor,'dress')||G.can(game,actor,'interpose'))){
        pending='guard'; drawKeyboardFocus('[data-cover="guard"]',keyboard);
      }else if(d.skill==='ward'&&G.can(game,actor,'brace-cart',actor)){
        pending='ward'; redrawFocus('[data-cover="ward"]',keyboard);
      }else if(G.skills[d.skill].target||d.skill==='winch'&&game.relevo){
        pending=d.skill; drawKeyboardFocus('[data-target]:not([disabled])',keyboard);
      }else choose(d.skill,undefined,keyboard);
    }
    else if(pending==='guard'&&['guard','dress','interpose'].includes(d.cover)) choose(d.cover,undefined,keyboard);
    else if(pending==='ward'&&d.cover==='ward') choose('ward',undefined,keyboard);
    else if(pending==='ward'&&d.parapet!=null) choose('brace-cart',Number(d.parapet),keyboard);
    else if(d.target!=null&&pending) choose(pending,Number(d.target),keyboard);
    else if(d.back) {
      const previous=pending; pending='';
      drawKeyboardFocus('[data-skill="'+previous+'"]',keyboard);
    }
    else if(d.commit&&!pending)commitTurn(plan,keyboard);
  }
  function commitTurn(orders,keyboard){
      if(!game||phase!=='battle'||!G.play(game,orders))return false;
      showing=!replaying; pending=''; lastEvents=replaying?[]:game.events.slice();
      lastEvents.slice(0,6).forEach((item,i)=>note(item.kind==='rescue'?440:item.kind==='guard'?160:94+i*18,i*.065,item.kind==='attack'?'triangle':'sine',.16));
      actor=game.allies.findIndex(alive); if(actor<0)actor=0;
      plan=[null,null];
      const next=G.result(game)?'[data-go="'+battleExit()+'"]':firstSkill;
      drawKeyboardFocus(next,keyboard&&!!G.result(game));
      if(replaying)return true;
      feedbackTimer=setTimeout(()=>{
        stopFeedback();
        const active=document.activeElement, review=host.querySelector('[data-turn-review]');
        const reviewing=active===review?.querySelector('summary');
        if(review?.open||reviewing){
          const scroll=review.querySelector('ol').scrollTop;
          draw();
          const restored=host.querySelector('[data-turn-review]');
          restored.open=review.open;
          restored.querySelector('ol').scrollTop=scroll;
          if(reviewing)restored.querySelector('summary').focus({preventScroll:true});
        }else drawKeyboardFocus(next,keyboard&&(active===document.body||host.contains(active)));
      },reduce.matches?0:470);
      return true;
  }
  audio.addEventListener('click',()=>{
    try {
      if(!ctx) { const Sound=window.AudioContext||window.webkitAudioContext; if(!Sound)return; ctx=new Sound(); }
      sound=!sound; if(sound){ctx.resume().catch(()=>{}); note(220,0,'sine',.28); note(329.6,.12,'sine',.4);}
      audio.setAttribute('aria-pressed',String(sound)); audio.setAttribute('aria-label',sound?'Desactivar sonido':'Activar sonido');
      audio.querySelector('span').textContent=sound?'Sonido':'Sin audio';
    } catch { sound=false; }
  });
  // Compare only campaign state: opening a combat picker/withdrawal prompt is not a checkpoint.
  const campaignState=()=>JSON.stringify([phase,selectedRoute,seenClue,drainPower,game,departure]);
  const controlKey=button=>Object.entries(button.dataset)[0];
  const matchesKey=(button,key,value)=>{
    const first=controlKey(button);
    return first?.[0]===key&&first[1]===value;
  };
  function checkpoint(command){
    if(!command||actions.length>=maxActions)return;
    actions.push(command);
    const snapshot={version:saveVersion,data:{actions:actions.slice(),phase}};
    if(JSON.stringify(snapshot).length>maxBytes){actions.pop();saving=false;return;}
    queuedSave=snapshot;
    void flushSave();
  }
  async function flushSave(){
    if(writing)return;
    writing=true;
    try {
      while(queuedSave){
        const snapshot=queuedSave;
        queuedSave=null;
        try { await bridge.save(snapshot); } catch { /* Keep playing; the next checkpoint can retry. */ }
      }
    } finally { writing=false; }
  }
  function replayCommand(entry){
    if(!Array.isArray(entry)||entry.length!==2)return false;
    const [key,value]=entry;
    if(key==='turn'){
      if(!Array.isArray(value)||value.length!==2||!value.every(p=>p===null||Array.isArray(p)&&p.length===2&&
        typeof p[0]==='string'&&Object.hasOwn(G.skills,p[0])&&[null,0,1].includes(p[1])))return false;
      return commitTurn(value.map(p=>p&&({id:p[0],target:p[1]??undefined})),false);
    }
    if(typeof key!=='string'||!/^[a-zA-Z]{1,32}$/.test(key)||typeof value!=='string'||!/^[a-zA-Z0-9-]{0,40}$/.test(value)||
      ['actor','skill','cover','target','parapet','back','commit','tapeReplay','stationWithdraw','stationWithdrawCancel'].includes(key)||
      key==='go'&&(value.startsWith('practice')||value==='restart'))return false;
    const find=(k,v)=>Array.from(host.querySelectorAll('button:not([disabled])')).find(button=>matchesKey(button,k,v));
    if(key==='stationWithdrawConfirm'){
      const opener=find('stationWithdraw','');
      if(!opener)return false;
      applyControl(opener,false);
    }
    const button=find(key,value);
    if(!button)return false;
    const before=campaignState();
    applyControl(button,false);
    return before!==campaignState();
  }
  async function resumeCampaign(){
    host.setAttribute('aria-busy','true');
    host.textContent='Cargando partida…';
    let snapshot;
    try { snapshot=await bridge.load(); }
    catch {
      host.removeAttribute('aria-busy');
      draw();
      return;
    }
    if(snapshot===null){
      saving=true;
    }else{
      replaying=true;
      try {
        const recovered=snapshot?.data;
        if(snapshot?.version!==saveVersion||!Array.isArray(recovered?.actions)||!recovered.actions.length||
          recovered.actions.length>maxActions||JSON.stringify(snapshot).length>maxBytes)throw Error('Formato incompatible');
        draw();
        if(!recovered.actions.every(replayCommand)||phase!==recovered.phase||phase==='intro'||game?.practice)throw Error('Progreso incompatible');
        actions=recovered.actions;
        saving=true;
      } catch {
        restartRun();
        try { bridge.incompatible?.(); } catch { /* The wrapper may have closed. */ }
      } finally { replaying=false; }
    }
    host.removeAttribute('aria-busy');
    draw();
    window.scrollTo(0,0);
  }
  if(bridge)void resumeCampaign();
  else draw();
})();
