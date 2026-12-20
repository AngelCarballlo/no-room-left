/** Deterministic balance sandbox. Run: node packages/sim/balance.mjs [2v2|3v3] [--mirror] */
import {createMatch,HEROES,HZ,step} from './src/index.ts';
const args=process.argv.slice(2), mode=args.find(a=>!a.startsWith('--'))??'2v2';
if(!['2v2','3v3'].includes(mode))throw Error('Usage: balance.mjs 2v2|3v3 [--mirror]');
const picks=args.find(a=>a.startsWith('--picks='))?.slice(8).split(',')??Object.keys(HEROES).slice(0,mode==='2v2'?4:6);
if(picks.length!==(mode==='2v2'?4:6)||picks.some(k=>!Object.hasOwn(HEROES,k)))throw Error('Supply one valid hero per roster slot');
for(const mirror of (args.includes('--mirror')?[0,1]:[0])){
 const s=createMatch(picks.map((hero,i)=>({id:'hero'+i,hero,team:(i+mirror)%2,bot:true})));
 const t=performance.now();while(s.tick<20*60*HZ&&s.winner===null)step(s);
 console.log(JSON.stringify({mode,mirror:!!mirror,seconds:s.tick/HZ,winner:s.winner,simulatedTicks:s.tick,computeMs:Math.round(performance.now()-t),heroes:s.units.filter(u=>u.kind==='hero').map(({hero,team,level,kills,deaths,gold})=>({hero,team,level,kills,deaths,gold})),cores:s.units.filter(u=>u.kind==='core').map(({team,hp})=>({team,hp}))},null,2));
}
