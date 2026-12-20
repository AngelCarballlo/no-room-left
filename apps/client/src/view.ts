import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Culling/ray";
import { createHeroArt, playCue } from "./art";
import { playConfirmedCue, setCombatMuted } from "./art/sound";
import { confirmedCue, localCueGain } from "./art/combat-confirm";
import { BattleInk } from "./art/battle-ink";
import { HEROES } from "../../../packages/sim/src/balance";
import { buildArena, createWorldEntity } from "./maps/arena";
import { actionAt } from "./controls";
import { fighter } from "./identity";
import type {
  Command,
  Snapshot,
  ViewUnit,
  Slot,
} from "../../../packages/sim/src/index";
type Art = Awaited<ReturnType<typeof createHeroArt>>;
type Clip = Parameters<Art["play"]>[0];
type Actor = {
  root: TransformNode;
  unit: ViewUnit;
  fromX: number;
  fromZ: number;
  received: number;
  art?: Art;
  tag?: HTMLElement;
  clip?: Clip;
  hold: number;
  hitMarkAt: number;
};
const identity = Matrix.Identity();
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const tint = (team: number) =>
  team === 0 ? "#6de3cd" : team === 1 ? "#ff8b67" : "#e6c872";
export class ArenaView {
  private engine: Engine;
  private scene: Scene;
  private battleInk: BattleInk;
  private camera: ArcRotateCamera;
  private surface: ReturnType<typeof buildArena>;
  private actors = new Map<string, Actor>();
  private seenFx = new Map<number, number>();
  private motes: {
    mesh: Mesh;
    born: number;
    life: number;
    to?: Vector3;
    from: Vector3;
  }[] = [];
  private inks = new Map<string, StandardMaterial>();
  private snap: Snapshot | null = null;
  private self: string;
  private watching?: 0 | 1;
  private send: (cmd: Command) => void;
  private take: () => Slot | undefined;
  private note: (s: string) => void;
  private emitPing: (x: number, z: number) => void;
  private canvas: HTMLCanvasElement;
  private dead = false;
  private aim: { x: number; y: number } | null = null;
  private loud = 0.35;
  private impactOn = 0;
  private hurtOn = 0;
  private resize: ResizeObserver;
  private labels: HTMLDivElement;
  private spectatorOffset = v(0, 0, 0);
  private pan = new Set<string>();
  private mode: "2v2" | "3v3";
  private first = true;
  private badArt = false;
  constructor(
    canvas: HTMLCanvasElement,
    mode: "2v2" | "3v3",
    self: string,
    send: (cmd: Command) => void,
    take: () => Slot | undefined,
    note: (s: string) => void,
    ping: (x: number, z: number) => void,
    watching?: 0 | 1,
  ) {
    this.canvas = canvas;
    this.mode = mode;
    this.self = self;
    this.watching = watching;
    if (watching !== undefined) this.loud = 0;
    this.send = send;
    this.take = take;
    this.note = note;
    this.emitPing = ping;
    this.engine = new Engine(
      canvas,
      true,
      {
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: "high-performance",
      },
      false,
    );
    this.engine.setHardwareScalingLevel(
      1 / Math.min(window.devicePixelRatio || 1, 1.5),
    );
    this.scene = new Scene(this.engine);
    this.battleInk = new BattleInk(this.scene);
    this.scene.clearColor = new Color4(0.088, 0.144, 0.158, 1);
    this.scene.skipPointerMovePicking = true;
    this.camera = new ArcRotateCamera(
      "strategy",
      -Math.PI * 0.57,
      0.66,
      watching === undefined ? 34 : 49,
      v(0, 0, 0),
      this.scene,
    );
    this.camera.minZ = 0.3;
    this.camera.maxZ = 240;
    this.camera.fov = 0.75;
    const sky = new HemisphericLight("salt-air", v(0.15, 1, -0.28), this.scene);
    sky.intensity = 1.55;
    sky.groundColor = Color3.FromHexString("#806765");
    const sun = new DirectionalLight(
      "low-sun",
      v(-0.42, -0.9, 0.35),
      this.scene,
    );
    sun.intensity = 1.7;
    sun.diffuse = Color3.FromHexString("#ffe1ac");
    this.surface = buildArena(this.scene, mode);
    this.labels = document.createElement("div");
    this.labels.className = "unit-labels";
    canvas.after(this.labels);
    if (watching === undefined) {
      canvas.addEventListener("contextmenu", this.context);
      canvas.addEventListener("pointermove", this.point);
      canvas.addEventListener("pointerleave", this.leave);
      canvas.addEventListener("pointerdown", this.press);
      canvas.addEventListener("wheel", this.zoom, { passive: false });
      window.addEventListener("keydown", this.key);
      window.addEventListener("keyup", this.keyUp);
      window.addEventListener("blur", this.blur);
    }
    this.resize = new ResizeObserver(() => this.engine.resize());
    this.resize.observe(canvas);
    this.engine.runRenderLoop(() => this.frame());
    if (watching === undefined) canvas.focus();
  }
  ping(x: number, z: number, kind: string) {
    this.ring(x, z, 3.8, kind === "danger" ? "#ff8368" : "#ddce73", 1200);
  }
  volume(level: number) {
    if (this.watching !== undefined) return;
    this.loud = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
    setCombatMuted(this.loud === 0);
  }
  private context = (e: Event) => e.preventDefault();
  private point = (e: PointerEvent) => {
    this.aim = { x: e.clientX, y: e.clientY };
  };
  private leave = () => {
    this.aim = null;
  };
  private zoom = (e: WheelEvent) => {
    e.preventDefault();
    this.camera.radius = Math.min(
      53,
      Math.max(20, this.camera.radius + Math.sign(e.deltaY) * 1.8),
    );
  };
  private press = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.point(e);
    this.canvas.focus();
    if (e.altKey) {
      this.order(undefined, true);
      return;
    }
    if (e.button === 2) {
      e.preventDefault();
      this.order(this.take());
      return;
    }
    const k = this.take();
    if (k || e.pointerType === "touch") this.order(k);
  };
  private key = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey
    )
      return;
    if (e.code.startsWith("Arrow")) {
      this.pan.add(e.code);
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === "Space") {
      this.spectatorOffset.setAll(0);
      e.preventDefault();
      return;
    }
    const k = e.code.slice(-1) as Slot;
    if (/^Key[QWER]$/.test(e.code)) {
      e.preventDefault();
      this.order(k);
    }
  };
  private keyUp = (e: KeyboardEvent) => {
    this.pan.delete(e.code);
  };
  private blur = () => {
    this.pan.clear();
    this.aim = null;
  };
  private order(slot?: Slot, ping = false) {
    const me = this.actors.get(this.self)?.unit;
    if (!me || !this.aim) return;
    const box = this.canvas.getBoundingClientRect(),
      px = this.aim.x - box.left,
      py = this.aim.y - box.top;
    if (px < 0 || py < 0 || px > box.width || py > box.height) return;
    const ray = this.scene.createPickingRay(px, py, identity, this.camera);
    if (Math.abs(ray.direction.y) < 0.001) return;
    const d = -ray.origin.y / ray.direction.y;
    if (d < 0) return;
    const p = ray.origin.add(ray.direction.scale(d));
    if (ping) {
      this.emitPing(p.x, p.z);
      return;
    }
    const pick = this.scene.pickWithRay(
      ray,
      (m) => m.isPickable && !!m.metadata?.arenaUnit,
    );
    const target = pick?.pickedMesh?.metadata?.arenaUnit as string | undefined;
    const hit = target ? this.actors.get(target)?.unit : undefined;
    const cmd = actionAt(me, { x: hit?.x ?? p.x, z: hit?.z ?? p.z }, hit, slot);
    if (!cmd) return;
    this.send(cmd);
    if (cmd.type === "move") this.ring(p.x, p.z, 0.7, "#c7e38a", 440);
    if (cmd.type === "attack" && hit)
      this.ring(hit.x, hit.z, 1.1, "#ff8368", 350);
  }
  private ink(color: string) {
    let mat = this.inks.get(color);
    if (!mat) {
      mat = new StandardMaterial("cue-" + color, this.scene);
      mat.disableLighting = true;
      mat.emissiveColor = Color3.FromHexString(color);
      this.inks.set(color, mat);
    }
    return mat;
  }
  private ring(
    x: number,
    z: number,
    size: number,
    color: string,
    time: number,
  ) {
    const mesh = CreateTorus(
      "cue",
      { diameter: size, thickness: 0.07, tessellation: 30 },
      this.scene,
    );
    mesh.position.set(x, 0.16, z);
    mesh.material = this.ink(color);
    mesh.isPickable = false;
    this.motes.push({
      mesh,
      born: performance.now(),
      life: time,
      from: mesh.position.clone(),
    });
  }
  private decorate(mesh: AbstractMesh, id: string) {
    mesh.isPickable = true;
    mesh.metadata = { ...mesh.metadata, arenaUnit: id };
  }
  private setClip(a: Actor, clip: Clip, hold = 0) {
    if (!a.art) return;
    if (clip !== a.clip || hold) {
      a.art.play(clip);
      a.clip = clip;
    }
    a.hold = Math.max(a.hold, performance.now() + hold);
  }
  private add(u: ViewUnit, time: number) {
    const root = new TransformNode("unit-" + u.id, this.scene);
    root.position.set(u.x, 0, u.z);
    const a: Actor = {
      root,
      unit: u,
      fromX: u.x,
      fromZ: u.z,
      received: time,
      hold: 0,
      hitMarkAt: 0,
    };
    this.actors.set(u.id, a);
    if (u.hero) {
      const heroId = u.hero;
      // A ground medallion remains visible during the first GLB load, not a stand-in character.
      const medallion = CreateTorus(
        "team-ring",
        {
          diameter: 1.75,
          thickness: u.id === this.self ? 0.096 : 0.055,
          tessellation: 32,
        },
        this.scene,
      );
      medallion.material = this.ink(tint(u.team));
      medallion.parent = root;
      medallion.position.y = 0.12;
      medallion.isPickable = false;
      void createHeroArt(this.scene, heroId)
        .then((art) => {
          if (this.dead || this.actors.get(u.id) !== a) {
            art.dispose();
            return;
          }
          a.art = art;
          art.root.parent = root;
          art.root.getChildMeshes().forEach((m) => this.decorate(m, u.id));
          this.setClip(a, "idle");
        })
        .catch(() => {
          if (!this.dead && !this.badArt) {
            this.badArt = true;
            this.note("No se pudo cargar un modelo. Recarga para reintentar.");
          }
        });
    } else {
      const asset = createWorldEntity(this.scene, u.kind, u.team);
      asset.parent = root;
      asset.getChildMeshes().forEach((m) => this.decorate(m, u.id));
    }
    if (u.kind !== "minion") {
      const el = document.createElement("div");
      el.className = "life-tag";
      el.style.setProperty("--team", tint(u.team));
      const practiceNeutral = u.kind === "neutral" && this.canvas.dataset.practice === "3v3";
      if (practiceNeutral) el.classList.add("practice-neutral");
      const title = document.createElement("span");
      title.textContent = u.hero
        ? fighter(u.hero).name
        : u.kind === "neutral"
          ? practiceNeutral
            ? u.id === "neutral"
              ? "Guardián central"
              : "Campamento neutral"
            : "Guardián"
          : u.kind === "tower"
            ? "Atalaya"
            : "Crisol";
      const meter = document.createElement("i");
      el.append(title, meter);
      this.labels.append(el);
      a.tag = el;
    }
    return a;
  }
  update(s: Snapshot) {
    if (this.dead) return;
    const time = performance.now();
    const me = s.units.find((u) => u.id === this.self);
    const visionTeam = this.watching ?? me?.team;
    if (
      visionTeam !== undefined &&
      (this.watching !== undefined || !this.snap || s.tick % 4 === 0)
    ) {
      const fog = this.surface as typeof this.surface & {
        setVision?: (a: { x: number; z: number; radius: number }[]) => void;
      };
      fog.setVision?.(
        s.units
          .filter((u) => u.team === visionTeam && u.hp > 0)
          .map((u) => ({
            x: u.x,
            z: u.z,
            radius: u.kind === "minion" ? 10 : 15,
          })),
      );
    }
    this.snap = s;
    const live = new Set(s.units.map((u) => u.id));
    for (const [id, a] of this.actors) {
      if (live.has(id)) continue;
      a.art?.dispose();
      a.root.dispose();
      a.tag?.remove();
      this.actors.delete(id);
    }
    const landed = new Set(
      s.effects
        .filter((fx) => fx.type === "impact" && !this.seenFx.has(fx.id))
        .map((fx) => fx.actor),
    );
    for (const u of s.units) {
      const a = this.actors.get(u.id) ?? this.add(u, time),
        prev = a.unit;
      if (u.hero && prev.hp > 0 && u.hp <= 0) this.setClip(a, "death", 950);
      if (prev.hp <= 0 && u.hp > 0) this.setClip(a, "respawn", 660);
      if (u.id === this.self && prev.hp > u.hp && this.watching === undefined && this.loud > 0 && time >= this.hurtOn) {
        this.hurtOn = time + 170;
        playConfirmedCue("hurt", this.loud);
      }
      if (u.hp < prev.hp && u.hp > 0) {
        if (a.hold < time) this.setClip(a, "hit", 150);
        // Consequence (e.g. Colmillo's release) derives from confirmed HP, not aiming or a timer.
        if (u.hero && !landed.has(u.id) && time >= a.hitMarkAt) {
          this.battleInk.emit(
            { type: "hero-hit", x: u.x, z: u.z },
            false,
            time,
            u.team,
          );
          a.hitMarkAt = time + 160;
        }
      }
      a.fromX = a.root.position.x;
      a.fromZ = a.root.position.z;
      a.unit = u;
      a.received = time;
      const dx = u.x - a.fromX,
        dz = u.z - a.fromZ;
      if (Math.hypot(dx, dz) > 5) {
        a.fromX = u.x;
        a.fromZ = u.z;
      }
      if (Math.hypot(dx, dz) > 0.04 && u.hp > 0) {
        a.root.rotation.y = Math.atan2(dx, dz);
        if (a.hold < time) this.setClip(a, "walk");
      } else if (a.hold < time && u.hp > 0) this.setClip(a, "idle");
      a.root.setEnabled(u.hp > 0 || (!!u.hero && a.hold > time));
      if (a.tag) {
        a.tag.hidden = u.hp <= 0;
        a.tag.style.setProperty(
          "--life",
          Math.max(0, (100 * u.hp) / u.maxHp) + "%",
        );
      }
    }
    for (const fx of s.effects) {
      if (this.seenFx.has(fx.id)) continue;
      this.seenFx.set(fx.id, fx.until);
      // Same filtered snapshot as the visuals. Polling/spectator playback is silent.
      const mark = confirmedCue(fx.type);
      if (mark && me && this.watching === undefined && this.loud > 0 && time >= this.impactOn) {
        const gain = localCueGain(this.loud, me, fx);
        if (gain > 0) {
          this.impactOn = time + 65;
          playConfirmedCue(mark, gain);
        }
      }
      const actorId = (fx as typeof fx & { actor?: string }).actor;
      const a = actorId ? this.actors.get(actorId) : undefined;
      const sk = /^(roller|boar|scout|smith|tide|spark)([QWER])$/.exec(fx.type),
        clip = sk?.[2].toLowerCase() as "q" | "w" | "e" | "r" | undefined;
      if (a?.unit.hero && (sk?.[1] === a.unit.hero || fx.type === "basic")) {
        const c = clip || "attack";
        const hold =
          fx.type === "rollerQ" || fx.type === "boarR"
            ? 1050
            : fx.type === "rollerR"
              ? 1450
              : c === "r"
                ? 700
                : 345;
        this.setClip(a, c, hold);
        if (fx.toX !== undefined)
          a.root.rotation.y = Math.atan2(fx.toX - fx.x, fx.toZ! - fx.z);
        if (this.loud)
          try {
            playCue(a.unit.hero, c, this.loud);
          } catch {
            /* muted audio on restricted devices */
          }
      }
      if (
        a?.unit.hero === "roller" &&
        (fx.type === "roll-impact" || fx.type === "roll-wave")
      ) {
        // The authoritative collision/end may arrive before the full animation.
        a.hold = time;
        this.setClip(a, "idle");
      }
      const remote =
        a?.unit.hero !== undefined
          ? HEROES[a.unit.hero].range >= 5
          : Math.hypot((fx.toX ?? fx.x) - fx.x, (fx.toZ ?? fx.z) - fx.z) > 3.2;
      if (this.battleInk.emit(fx, remote, time, a?.unit.team)) continue;
      const color =
        sk?.[1] === "smith" || fx.type.includes("forge")
          ? "#ffc784"
          : fx.type.includes("fruit")
            ? "#b4e282"
            : fx.type.includes("anvil")
              ? "#ff7461"
              : fx.type === "basic"
                ? "#f9d79a"
                : "#a3d8d1";
      if (fx.type === "mend" && fx.toX !== undefined && fx.toZ !== undefined) {
        const mesh = CreateIcoSphere(
          "missive",
          { radius: 0.24, subdivisions: 1 },
          this.scene,
        );
        mesh.material = this.ink(color);
        mesh.isPickable = false;
        mesh.position.set(fx.x, 1.15, fx.z);
        this.motes.push({
          mesh,
          born: time,
          life: Math.max(110, Math.min(390, (fx.until - s.tick) * 50)),
          from: mesh.position.clone(),
          to: v(fx.toX, 1.0, fx.toZ),
        });
      } else
        this.ring(
          fx.x,
          fx.z,
          fx.type.includes("tell") ? 5 : 1.45,
          color,
          Math.max(150, Math.min(1400, (fx.until - s.tick) * 50)),
        );
    }
    for (const [id, end] of this.seenFx)
      if (end < s.tick) this.seenFx.delete(id);
  }
  private frame() {
    if (this.dead) return;
    const now = performance.now(),
      dt = Math.min(0.06, this.engine.getDeltaTime() * 0.001),
      actor =
        this.watching === undefined
          ? this.actors.get(this.self)
          : ([...this.actors.values()]
              .filter(
                (a) =>
                  a.unit.team === this.watching &&
                  a.unit.kind === "hero" &&
                  a.unit.hp > 0,
              )
              .reduce<
                Actor | undefined
              >((best, a) => (!best || Math.hypot(a.unit.x, a.unit.z) < Math.hypot(best.unit.x, best.unit.z) ? a : best), undefined) ??
            this.actors.get("core" + this.watching));
    for (const a of this.actors.values()) {
      const q = Math.min(
        1,
        (now - a.received) / (this.watching === undefined ? 95 : 680),
      );
      a.root.position.x = a.fromX + (a.unit.x - a.fromX) * q;
      a.root.position.z = a.fromZ + (a.unit.z - a.fromZ) * q;
    }
    if (actor) {
      if (this.pan.has("ArrowLeft")) this.spectatorOffset.x -= dt * 16;
      if (this.pan.has("ArrowRight")) this.spectatorOffset.x += dt * 16;
      if (this.pan.has("ArrowUp")) this.spectatorOffset.z += dt * 16;
      if (this.pan.has("ArrowDown")) this.spectatorOffset.z -= dt * 16;
      const pos = actor.root.position.add(this.spectatorOffset),
        bound = this.mode === "2v2" ? 48 : 63;
      const marginX = Math.min(
          bound * 0.36,
          (this.camera.radius * 0.3 * this.canvas.clientWidth) /
            Math.max(1, this.canvas.clientHeight),
        ),
        limX = bound - marginX,
        limZ = bound / 2 - Math.min(this.camera.radius * 0.17, 8);
      pos.x = Math.max(-limX, Math.min(limX, pos.x));
      pos.z = Math.max(-limZ, Math.min(limZ, pos.z));
      if (this.first) {
        this.camera.target.copyFrom(pos);
        this.first = false;
      } else
        Vector3.LerpToRef(
          this.camera.target,
          pos,
          1 - Math.exp(-dt * 12),
          this.camera.target,
        );
    }
    this.motes = this.motes.filter((m) => {
      const t = (now - m.born) / m.life;
      if (t >= 1) {
        m.mesh.dispose();
        return false;
      }
      if (m.to) Vector3.LerpToRef(m.from, m.to, t, m.mesh.position);
      else m.mesh.scaling.setAll(0.65 + t * 0.9);
      return true;
    });
    this.battleInk.frame(now);
    this.scene.render();
    const cw = this.canvas.clientWidth,
      ch = this.canvas.clientHeight,
      vp = this.camera.viewport.toGlobal(cw, ch);
    for (const a of this.actors.values())
      if (a.tag) {
        const h =
          a.unit.kind === "tower" ? 4 : a.unit.kind === "core" ? 4 : 2.9;
        const p = Vector3.Project(
          a.root.position.add(v(0, h, 0)),
          Matrix.IdentityReadOnly,
          this.scene.getTransformMatrix(),
          vp,
        );
        a.tag.hidden =
          a.unit.hp <= 0 ||
          p.z < 0 ||
          p.z > 1 ||
          p.x < 0 ||
          p.x > cw ||
          p.y < 0 ||
          p.y > ch;
        if (!a.tag.hidden)
          a.tag.style.transform =
            "translate(" +
            Math.round(p.x) +
            "px," +
            Math.round(p.y) +
            "px) translate(-50%,-100%)";
      }
  }
  ready() {
    return !this.dead && this.scene.isReady();
  }
  dispose() {
    this.dead = true;
    if (this.watching === undefined) setCombatMuted(true);
    this.resize.disconnect();
    this.canvas.removeEventListener("contextmenu", this.context);
    this.canvas.removeEventListener("pointermove", this.point);
    this.canvas.removeEventListener("pointerleave", this.leave);
    this.canvas.removeEventListener("pointerdown", this.press);
    this.canvas.removeEventListener("wheel", this.zoom);
    window.removeEventListener("keydown", this.key);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("blur", this.blur);
    this.engine.stopRenderLoop();
    this.actors.forEach((a) => a.art?.dispose());
    this.labels.remove();
    this.battleInk.dispose();
    this.surface.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
