import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { battleMark } from "./battle-grammar";

type Mark = ReturnType<typeof battleMark>;
type Aim = { type: string; x: number; z: number; toX?: number; toZ?: number };
type Stroke = [number, number][];
type Style = readonly [outline: string, accent: string];
const dart: Stroke = [[0,.66],[-.12,.27],[-.085,-.37],[-.22,-.74],[0,-.61],[.22,-.74],[.085,-.37],[.12,.27]];
const shard: Stroke = [[0,.59],[-.28,.13],[-.2,-.37],[0,-.61],[.29,-.23],[.21,.18]];
const bolt: Stroke = [[0,.55],[-.23,.20],[-.19,-.12],[0,-.59],[.19,-.12],[.23,.2]];
const crescent: Stroke = [[-.93,.12],[-.81,.61],[-.49,.95],[-.03,1.10],[.26,1.03],[-.06,.82],[-.36,.63],[-.52,.40],[-.60,.12],[-.51,-.14],[-.30,-.34],[-.13,-.39],[-.48,-.41],[-.78,-.22]];
const rivet: Stroke = [[0,.34],[-.12,.12],[-.105,-.18],[0,-.32],[.105,-.18],[.12,.12]];
const palette: Record<Exclude<Mark,"legacy">, Style> = {
  dart:["#297446","#ecf799"], shard:["#924623","#fff0bb"],
  bolt:["#407a88","#ddfff1"], basic:["#856738","#fff3d4"],
  melee:["#79463e","#ffe3b8"], tusk:["#c1674c","#ffdab2"],
  bite:["#b95342","#ffe6b4"], "roll-start":["#286f76","#d7efb5"],
  impact:["#408780","#eeffe0"],
};
type Piece = { mesh: Mesh; ox: number; oz: number };
type Pulse = { pieces: Piece[]; x: number; z: number; dx: number; dz: number; born: number; life: number; mode: 'trail'|'bite'|'kick'|'fixed'; span:number };

/** Readable under the in-game camera. No picking, area reticles, hit checks or visibility bypass. */
export class BattleInk {
  private cache = new Map<string, StandardMaterial>();
  private pulses: Pulse[] = [];
  private readonly reduce = typeof matchMedia==="function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly scene: Scene;
  constructor(scene: Scene) { this.scene = scene; }
  private material(color: string) {
    let m = this.cache.get(color);
    if (!m) {
      m = new StandardMaterial("fight-paint-"+color,this.scene);
      m.disableLighting=true;
      m.emissiveColor=Color3.FromHexString(color);
      m.backFaceCulling=false;
      this.cache.set(color,m);
    }
    return m;
  }
  private draw(name:string, id: string, stroke:Stroke, color:string, ox=0,oz=0):Piece {
    // The crescent is concave, so its triangulation is explicit below.
    const mesh=new Mesh("fight-"+name+"-"+id,this.scene);
    mesh.isPickable=false;
    const data=new VertexData();
    const scale=id==="core"?.54:1;
    data.positions = stroke.flatMap(([x,z])=>[x*scale,0,z*scale]);
    data.normals = stroke.flatMap(()=>[0,1,0]);
    if(stroke===crescent) {
      // The control polygon describes the outside from tip to tip, then the return along the inside.
      data.indices=[0,1,8,1,2,7,1,7,8,2,3,6,2,6,7,3,4,5,3,5,6,0,8,9,0,9,13,9,10,13,10,12,13,10,11,12];
    } else {
      data.indices = Array.from({length:stroke.length-2},(_,i)=>[0,i+1,i+2]).flat();
    }
    data.applyToMesh(mesh);
    mesh.material=this.material(color);
    return {mesh,ox,oz};
  }
  emit(e:Aim, remote:boolean, now:number, team?:number) {
    const kind=battleMark(e.type,remote);
    if(kind==="legacy") return false;
    const t=e.toX!==undefined&&e.toZ!==undefined;
    let dx=t?e.toX!-e.x:0,dz=t?e.toZ!-e.z:1;
    const distance=Math.hypot(dx,dz);
    if(distance>.005){dx/=distance;dz/=distance;}else{dx=0;dz=1;}
    // No ambiguous projectile is drawn for movement, melee, or an aimed area cast.
    const isShot=kind==="dart"||kind==="bolt"||kind==="shard"||kind==="basic";
    if(isShot&&!t)return true;
    const [rim,tint]=palette[kind];
    const front = (kind==="roll-start"||kind==="tusk"||kind==="bite"||kind==="melee")? .50 :0;
    const y=kind==="bite"?.83:e.type==="hero-hit"?1.14:kind==="roll-start"?.18:isShot?1.18:.25;
    // A brief muzzle trace gives direction; it cannot portray unseen simulation or promise a hit.
    const trace=isShot ? Math.min(distance,3.35):0;
    const life=kind==="bite"?520:kind==="roll-start"?240:isShot?220:240;
    let pieces:Piece[]=[];
    const led=team===1?"#ff9779":team===0?"#a4edd8":rim;
    let mode:Pulse["mode"]="fixed";
    if(isShot){
      const shape=kind==="dart"?dart:kind==="shard"?shard:bolt;
      pieces=[this.draw(kind,"shell",shape,rim),this.draw(kind,"core",shape,tint,0,.14)];
      mode=this.reduce?"fixed":"trail";
    } else if (kind==="tusk" || kind==="bite" || kind==="melee") {
      pieces=[this.draw(kind,"left",crescent,tint,-.13,.14),this.draw(kind,"right",crescent,tint,.13,.14)];
      pieces[1].mesh.scaling.x=-1;
      mode=this.reduce?"fixed":kind==="bite"?"bite":"kick";
    } else if(kind==="roll-start"){
      pieces=[this.draw(kind,"left",rivet,led,-.37,.19),this.draw(kind,"right",rivet,led,.37,.19),this.draw(kind,"core",shard,tint,0,.50)];
      mode=this.reduce?"fixed":"kick";
    } else {
      const spark = e.type==="roll-impact" || e.type==="roll-wave";
      pieces=[this.draw(kind,"left",shard,spark?"#8bdac8":rim,-.57,.14),this.draw(kind,"right",shard,spark?"#8bdac8":rim,.57,.14),this.draw(kind,"core",bolt,tint)];
      mode=this.reduce?"fixed":"kick";
    }
    // Separate the ink planes: the lighter core must not be hidden by its coplanar silhouette.
    pieces.forEach(({mesh},i)=>{mesh.position.y=y+(isShot&&i===1?.035:0);});
    if(this.pulses.length>=32)this.pulses.shift()?.pieces.forEach(p=>p.mesh.dispose());
    this.pulses.push({pieces,x:e.x+dx*front,z:e.z+dz*front,dx,dz,born:now,life,mode,span:trace});
    return true;
  }
  frame(now:number) {
    this.pulses=this.pulses.filter(f=>{
      const t=Math.max(0,(now-f.born)/f.life);
      if(t>=1){for(const p of f.pieces)p.mesh.dispose();return false;}
      const y=Math.atan2(f.dx,f.dz);
      const shift=f.mode==="trail"?f.span*t:this.reduce&&f.span?Math.min(f.span,.86):0;
      const reveal=f.mode==="bite" ? .75+Math.max(0,1-t*2)*.75 : f.mode==="kick" ? .9+1.25*t:1;
      for(const p of f.pieces){
        const m=p.mesh;
        m.position.x=f.x+f.dx*(shift+p.oz*reveal)+f.dz*p.ox*reveal;
        m.position.z=f.z+f.dz*(shift+p.oz*reveal)-f.dx*p.ox*reveal;
        m.rotation.y=y;
        const sign=m.scaling.x<0?-1:1;
        const pulse=f.mode==="bite" ? 1.18-.27*Math.min(1,t*3) : f.mode==="kick"?1+.45*Math.sin(Math.PI*t):1;
        m.scaling.set(sign*pulse,1,pulse);
      }
      return true;
    });
  }
  dispose(){
    for(const f of this.pulses)for(const p of f.pieces)p.mesh.dispose();
    this.pulses=[];
    for(const m of this.cache.values())m.dispose();
    this.cache.clear();
  }
}
