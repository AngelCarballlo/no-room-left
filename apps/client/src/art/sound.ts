import type { ArtHero } from './index';
export type Cue='attack'|'q'|'w'|'e'|'r'|'hit';
let context:AudioContext|undefined, bus:DynamicsCompressorNode|undefined, dust:AudioBuffer|undefined;
// Explicit opt-in under a click/tap. No audio device is opened on page load.
export async function unlockArtAudio():Promise<void>{
 if(typeof AudioContext==='undefined')return;
 if(!context){
  context=new AudioContext();bus=context.createDynamicsCompressor();bus.threshold.value=-14;bus.ratio.value=7;bus.attack.value=.006;bus.release.value=.13;bus.connect(context.destination);
  dust=context.createBuffer(1,Math.ceil(context.sampleRate*.35),context.sampleRate);
  // Deterministic short noise grain, reused only through a per-event filtered envelope.
  let seed=824;const out=dust.getChannelData(0);for(let i=0;i<out.length;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;out[i]=seed/2147483648;}
 }
 if(context.state==='suspended')await context.resume();
}
const motif:Record<ArtHero,[number,number,number]>={roller:[107,67,228],boar:[153,78,194],scout:[742,526,991],smith:[316,728,1098],tide:[382,573,765],spark:[617,925,1225]};
const phrase:Record<Cue,number[]>={attack:[1],q:[.77,1.14],w:[1,1.25,1.5],e:[1.32,.81],r:[.75,1,1.33,1.5],hit:[.63]};
export function playCue(id:ArtHero,action:Cue,volume=.55){
 const a=context;if(!a||a.state!=='running'||!motif[id]||!phrase[action]||!Number.isFinite(volume)||volume<=0)return;
 const t=a.currentTime, vol=Math.min(1,volume)*.105;
 function tone(when:number,f:number,end:number,len:number,level:number,type:OscillatorType){
  const o=a!.createOscillator(),gain=a!.createGain();o.type=type;
  o.frequency.setValueAtTime(f,when);o.frequency.exponentialRampToValueAtTime(Math.max(28,end),when+len);
  gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(Math.max(.00011,vol*level),when+Math.min(.018,len*.12));gain.gain.exponentialRampToValueAtTime(.0001,when+len);
  o.connect(gain);gain.connect(bus!);o.start(when);o.stop(when+len+.01);o.onended=()=>{o.disconnect();gain.disconnect();};
 }
 function grain(when:number,frequency:number,end:number,len:number,level:number,q:number){
  const n=a!.createBufferSource(),filter=a!.createBiquadFilter(),g=a!.createGain();n.buffer=dust!;
  filter.type='bandpass';filter.Q.value=q;filter.frequency.setValueAtTime(frequency,when);filter.frequency.exponentialRampToValueAtTime(end,when+len);
  g.gain.setValueAtTime(.0001,when);g.gain.linearRampToValueAtTime(vol*level,when+.009);g.gain.exponentialRampToValueAtTime(.0001,when+len);
  n.connect(filter);filter.connect(g);g.connect(bus!);n.start(when);n.stop(when+len);n.onended=()=>{n.disconnect();filter.disconnect();g.disconnect();};
 }
 if(action==='hit'){
  grain(t,1100,310,.08,.91,.7);
 }else if(id==='roller'){
  const knocks=action==='r'?6:action==='q'?4:2;
  for(let i=0;i<knocks;i++)grain(t+i*.044,380+i*53,170,.061,.9-i*.08,.8);
 }else if(id==='boar'){
  grain(t,590,129,.17,1.52,1.15);if(action==='q'||action==='r')grain(t+.13,1450,380,.075,1.05,.8);
 }else if(id==='scout'){
  grain(t,1070,3280,.13,1.2,.62);
 }else if(id==='smith'){
  grain(t,2300,760,.042,1.42,.66);tone(t+.012,1977,1947,.19,.24,'sine');
 }else if(id==='tide'){
  grain(t,640,1530,.20,.74,.92);
 }else{
  for(const d of [0,.072,.126])grain(t+d,2460,890,.042,.72,1.2);
 }
 phrase[action].forEach((ratio,i)=>{
  const start=t+i*(action==='r'?.085:.053),[lo,hi,over]=motif[id],dur=action==='hit'?.092:action==='r'?.30:.19;
  tone(start,lo*ratio,hi*ratio,dur,1,id==='boar'?'triangle':'sine');
  tone(start+.007,over*ratio,over*ratio*(id==='smith'?.996:.68),dur*(id==='smith'?1.5:.66),.48,id==='scout'?'sine':'triangle');
 });
}
