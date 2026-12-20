/** Shared authoritative world geometry. Coordinates are horizontal metres (x,z); y=0 is the standing plane. */
const pt=([x,z])=>({x,z});
const route=(id,radius,...points)=>({id,radius,points:points.map(pt)});
const db={};
function define(mode, label, extent, coreX, routes, laneIds, towers, camps, bushes){
 const compact=mode==='2v2';
 const cores=[-coreX,coreX].map((x,team)=>({id:'core-'+team,x,z:0,team}));
 const spawns=[-1,1].map((s,team)=>({x:s*(coreX+2),z:0,team}));
 const pads=cores.map(c=>({...c,radius:compact?6:7})).concat(camps.map(([x,z],i)=>({x,z,radius:i===0?4.1:3.3})));
 db[mode]={mode,label,bounds:pt(extent),cores,spawns,routes,pads,
  lanes:laneIds.map(id=>routes.find(r=>r.id===id).points),towers:towers.map(([x,z])=>({x,z,team:x<0?0:1})),
  camps:camps.map(([x,z],i)=>({x,z,id:i===0?'warden':'camp-'+i})),
  bushes:bushes.map(([x,z],i)=>({x,z,radius:1.75,id:'brush-'+i}))};
}
const meridian=route('procession',3.65,[-42,0],[-29,0],[-21,0],[-8,0],[0,0],[8,0],[21,0],[29,0],[42,0]);
define('2v2','Salinas de Lúa',[48,24],40,[
 meridian,
 route('salt-walk',2.55,[-29,0],[-23,8],[-14,13],[-8,13],[0,12],[8,13],[14,13],[23,8],[29,0]),
 route('smugglers-cut',2.2,[-29,0],[-26,-9],[-18,-14],[-9,-12],[0,-12],[9,-12],[18,-14],[26,-9],[29,0]),
 ...[-8,8].flatMap(x=>[route('reed-'+x,2.1,[x,0],[x,7],[x,13]),route('stairs-'+x,1.9,[x,0],[x,-6],[x,-12])])
],['procession'],[[-21,0],[21,0]],[[0,12]],[[-8,7],[8,7],[-8,-7],[8,-7]]);
const lanes=[-1,1].map(s=>route(s<0?'low-quay':'high-quay',3.35,[-55,0],[-42,s*6],[-34,s*12],[-29,s*13],[-14,s*17],[0,s*16],[14,s*17],[29,s*13],[34,s*12],[42,s*6],[55,0]));
define('3v3','El Estuario de Bronce',[63,32],55,[
 ...lanes,
 route('foundry',2.85,[-55,0],[-40,0],[-28,-2],[-18,0],[-10,3],[0,0],[10,3],[18,0],[28,-2],[40,0],[55,0]),
 ...[-1,1].flatMap(s=>[
 route('lower-gate-'+s,2.3,[s*29,-13],[s*24,-8],[s*18,0],[s*18,7],[s*14,17]),
 route('upper-lock-'+s,2.15,[s*14,-17],[s*7,-10],[0,0],[s*7,10],[s*14,17]),
 ])
],['low-quay','high-quay'],[[-29,13],[-29,-13],[29,13],[29,-13]],[[0,0],[-18,0],[18,0]],[[-24,-8],[24,-8],[-18,7],[18,7],[-7,10],[7,10]]);
export function getArena(mode='2v2'){if(!Object.hasOwn(db,mode))throw new RangeError('unknown arena');return db[mode]}
const geometry=new WeakMap();
function edges(a){if(!geometry.has(a))geometry.set(a,a.routes.flatMap(r=>r.points.slice(1).map((q,i)=>{
 const p=r.points[i],dx=q.x-p.x,dz=q.z-p.z;return {p,dx,dz,inv:1/(dx*dx+dz*dz),r:r.radius};
})));return geometry.get(a)}
/** Signed conservative clearance from ribbons and pads; positive is traversable. */
export function clearance(a,x,z){let v=-Infinity;
 for(const e of edges(a)){const dx=x-e.p.x,dz=z-e.p.z,t=Math.min(1,Math.max(0,(dx*e.dx+dz*e.dz)*e.inv));
 const d=e.r-Math.sqrt((dx-t*e.dx)**2+(dz-t*e.dz)**2);if(d>v)v=d;}
 for(const p of a.pads)v=Math.max(v,p.radius-Math.hypot(x-p.x,z-p.z));
 return Math.min(v,a.bounds.x-Math.abs(x),a.bounds.z-Math.abs(z));
}
export function isWalkable(a,x,z,radius=0){return Number.isFinite(x)&&Number.isFinite(z)&&Number.isFinite(radius)&&radius>=0&&clearance(a,x,z)+1e-9>=radius}
export function brushAt(a,x,z){return a.bushes.find(b=>(b.x-x)**2+(b.z-z)**2<=b.radius*b.radius)?.id??null}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function canTraverse(a,p,q,radius=0.55){
 if(!isWalkable(a,p.x,p.z,radius)||!isWalkable(a,q.x,q.z,radius))return false;
 // Clearance is 1-Lipschitz. Accepted spans are guaranteed to fit, not just point sampled.
 const safe=(p,q,depth)=>{const h=dist(p,q)/2;if(h<1e-8)return true;
 const mid={x:(p.x+q.x)/2,z:(p.z+q.z)/2},c=clearance(a,mid.x,mid.z)-radius;
 return c>=h || (c>=0 && depth<12 && safe(p,mid,depth+1)&&safe(mid,q,depth+1))};
 return safe(p,q,0);
}
const graphs=new WeakMap();
function nav(a,r){
 let byRadius=graphs.get(a);if(!byRadius)graphs.set(a,byRadius=new Map());
 if(byRadius.has(r))return byRadius.get(r);
 const nodes=[],links=[],index=new Map();
 function add(p){const k=p.x+','+p.z;if(index.has(k))return index.get(k);
 const i=nodes.push(p)-1;index.set(k,i);links.push([]);return i;}
 for(const road of a.routes){if(r>road.radius)continue;
 road.points.slice(1).forEach((q,i)=>{const v=add(road.points[i]),w=add(q);
 if(v!==w){links[v].push(w);links[w].push(v)}});
 }
 const g={nodes,links};if(byRadius.size<8)byRadius.set(r,g);return g;
}
/** Returns verified intermediate waypoints and destination (without start), [] if unreachable. */
export function routePath(a,p,q,r=0.55){
 if(!isWalkable(a,p.x,p.z,r)||!isWalkable(a,q.x,q.z,r))return [];
 if(canTraverse(a,p,q,r))return [{x:q.x,z:q.z}];
 const {nodes,links}=nav(a,r),n=nodes.length,D=Array(n).fill(Infinity),prev=Array(n).fill(-1),seen=new Set();
 const nearest=(p)=>nodes.map((v,i)=>[dist(p,v),i]).sort((a,b)=>a[0]-b[0]).filter(([,i])=>canTraverse(a,p,nodes[i],r)).slice(0,4);
 for(const [d,i] of nearest(p))D[i]=d;
 const ends=new Map(nearest(q).map(([d,i])=>[i,d]));let best=-1,score=Infinity;
 for(;;){let u=-1;for(let i=0;i<n;i++)if(!seen.has(i)&&D[i]<score&&(u<0||D[i]<D[u]))u=i;
 if(u<0||!Number.isFinite(D[u]))break;seen.add(u);
 if(ends.has(u)&&D[u]+ends.get(u)<score){score=D[u]+ends.get(u);best=u}
 for(const v of links[u]){const next=D[u]+dist(nodes[u],nodes[v]);if(next<D[v]){D[v]=next;prev[v]=u}}
 }
 if(best<0)return [];
 const path=[{x:q.x,z:q.z}];for(let i=best;i>=0;i=prev[i])path.unshift(nodes[i]);
 return path.filter((v,i)=>dist(v,i?path[i-1]:p)>1e-7);
}
