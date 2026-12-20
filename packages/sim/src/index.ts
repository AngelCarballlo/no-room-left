import { HEROES, ITEMS, HZ } from "./balance.ts";
import type { HeroId, Slot, Item } from "./balance.ts";
export { HEROES, ITEMS, HZ };
export type { HeroId, Slot, Item };
export type Team = 0 | 1;
export type Point = { x: number; z: number };
export type Player = { id: string; team: Team; hero: HeroId; bot?: boolean };
export type Command =
  | ({ type: "move" } & Point)
  | { type: "attack"; target: string }
  | ({ type: "cast"; slot: Slot; target?: string } & Point)
  | { type: "buy"; item: Item };
type Kind = "hero" | "minion" | "core" | "tower" | "neutral";
type CDs = Record<Slot, number>;
type Effect = {
  id: number;
  actor?: string;
  type: string;
  until: number;
  toX?: number;
  toZ?: number;
} & Point;
export type ViewUnit = Point & {
  id: string;
  team: Team | 2;
  kind: Kind;
  hp: number;
  maxHp: number;
  hero?: HeroId;
  mana?: number;
  maxMana?: number;
  level?: number;
  gold?: number;
  cooldowns?: CDs;
  deadUntil?: number;
  kills?: number;
  deaths?: number;
  shield?: number;
  range?: number;
  attack?: number;
  xp?: number;
  items?: Item[];
};
type Unit = ViewUnit & {
  mode: Mode;
  lane: number;
  waypoint: number;
  hero?: HeroId;
  mana: number;
  maxMana: number;
  level: number;
  gold: number;
  cooldowns: CDs;
  deadUntil: number;
  kills: number;
  deaths: number;
  speed: number;
  range: number;
  attack: number;
  period: number;
  basicAt: number;
  spawn: Point;
  goal?: Point;
  target?: string;
  bot: boolean;
  xp: number;
  hunger: number;
  heat: number;
  inertia: number;
  shield: number;
  shieldUntil: number;
  charge: number;
  stun: number;
  ccImmune: number;
  slow: number;
  buff: number;
  haste: number;
  lastAct: string;
  items: Item[];
  orbit: number;
  aim: Point;
  channel?: {
    kind: string;
    end: number;
    next: number;
    amount: number;
    held?: string;
  };
  heldBy?: string;
};
type Spell = Point & {
  id: number;
  owner: string;
  kind: string;
  dx: number;
  dz: number;
  left: number;
  damage: number;
  range: number;
  next: number;
  end: number;
  span: number;
};
type Mode = "2v2" | "3v3";
export type Match = {
  mode: Mode;
  tick: number;
  winner: Team | null;
  units: Unit[];
  effects: Effect[];
  spells: Spell[];
  serial: number;
};
export type Snapshot = {
  mode: Mode;
  tick: number;
  winner: Team | null;
  units: ViewUnit[];
  effects: Effect[];
};
const UNIT_CLEARANCE = 0.4;
const slots: Slot[] = ["Q", "W", "E", "R"];
const cds = (): CDs => ({ Q: 0, W: 0, E: 0, R: 0 });
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
const bounded = (p: Point) => ({
  x: clamp(p.x, -63, 63),
  z: clamp(p.z, -32, 32),
});
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const vec = (a: Point, b: Point) => {
  const n = dist(a, b);
  return n < 1e-8 ? { x: 0, z: 0 } : { x: (b.x - a.x) / n, z: (b.z - a.z) / n };
};
const forward = (a: Point, d: Point, n: number) =>
  bounded({ x: a.x + d.x * n, z: a.z + d.z * n });
const at = (s: Match, id?: string) => s.units.find((u) => u.id === id);
const side = (t: number) => (t === 0 ? -1 : 1);
const unit = (
  id: string,
  kind: Kind,
  team: Team | 2,
  x: number,
  z: number,
  hp: number,
  mode: Mode = "2v2",
): Unit => ({
  id,
  kind,
  mode,
  lane: 0,
  waypoint: 1,
  team,
  x,
  z,
  hp,
  maxHp: hp,
  mana: 0,
  maxMana: 0,
  level: 1,
  gold: 0,
  cooldowns: cds(),
  deadUntil: 0,
  kills: 0,
  deaths: 0,
  speed: 0,
  range: 0,
  attack: 0,
  period: 20,
  basicAt: 0,
  spawn: { x, z },
  bot: false,
  xp: 0,
  hunger: 0,
  heat: 0,
  inertia: 0,
  shield: 0,
  shieldUntil: 0,
  charge: 0,
  stun: 0,
  ccImmune: 0,
  slow: 0,
  buff: 0,
  haste: 0,
  lastAct: "",
  items: [],
  orbit: 0,
  aim: { x: 1, z: 0 },
});
export function createMatch(players: Player[]): Match {
  const mode = players.length > 4 ? "3v3" : "2v2",
    arena = getArena(mode);
  const s: Match = {
    mode,
    tick: 0,
    winner: null,
    units: [],
    effects: [],
    spells: [],
    serial: 0,
  };
  for (const c of arena.cores) {
    s.units.push(
      unit("core" + c.team, "core", c.team as Team, c.x, c.z, 2600, mode),
    );
  }
  for (const [i, t] of arena.towers.entries()) {
    s.units.push(
      Object.assign(
        unit(
          "tower" + t.team + (mode === "3v3" ? "-" + i : ""),
          "tower",
          t.team as Team,
          t.x,
          t.z,
          1600,
          mode,
        ),
        { attack: 70, range: 10.5, period: 19 },
      ),
    );
  }
  s.units.sort(
    (a, b) =>
      a.team - b.team ||
      Number(a.kind === "tower") - Number(b.kind === "tower"),
  );
  const n = [0, 0];
  for (const p of players) {
    if (
      !Object.hasOwn(HEROES, p.hero) ||
      !(p.team === 0 || p.team === 1) ||
      !p.id ||
      at(s, p.id) ||
      /^(mob-|neutral$)/.test(p.id)
    )
      throw Error("Invalid roster");
    const h = HEROES[p.hero],
      x = arena.cores[p.team].x - 2 * side(p.team),
      z = ((n[p.team]++ % 3) - 0.5) * 2;
    s.units.push(
      Object.assign(unit(p.id, "hero", p.team, x, z, h.maxHp, mode), {
        lane: (n[p.team] - 1) % arena.lanes.length,
        hero: p.hero,
        mana: h.maxMana,
        maxMana: h.maxMana,
        gold: 180,
        bot: !!p.bot,
        speed: h.speed,
        range: h.range,
        attack: h.attack,
        period: h.period,
        aim: { x: -side(p.team), z: 0 },
      }),
    );
  }
  for (const [i, c] of arena.camps.entries()) {
    s.units.push(
      Object.assign(
        unit(
          i ? "jungle-" + i : "neutral",
          "neutral",
          2,
          c.x,
          c.z,
          i ? 490 : 900,
          mode,
        ),
        { attack: 38, range: 3.3, period: 25, speed: 2.8 },
      ),
    );
  }
  return s;
}
const structure = (u: Unit) => u.kind === "tower" || u.kind === "core";
const canHit = (s: Match, a: Unit, b: Unit) =>
  a.team !== b.team &&
  b.hp > 0 &&
  !b.heldBy &&
  (b.kind !== "core" ||
    !s.units.some((u) => u.kind === "tower" && u.team === b.team && u.hp > 0));
function visible(s: Match, t: Team, u: Unit) {
  if (u.team === t || structure(u)) return true;
  const arena = getArena(s.mode),
    b = brushAt(arena, u.x, u.z);
  return s.units.some(
    (a) =>
      a.team === t &&
      a.hp > 0 &&
      dist(a, u) < (a.kind === "minion" ? 10 : 15) &&
      (b === null || brushAt(arena, a.x, a.z) === b || dist(a, u) < 2.3),
  );
}
function fx(s: Match, type: string, p: Point & {id?:string},  to?: Point, duration = 8) {
  s.effects.push({
    id: ++s.serial,
    type,
    actor: typeof p.id === 'string' ? p.id : undefined,
    x: p.x,
    z: p.z,
    toX: to?.x,
    toZ: to?.z,
    until: s.tick + duration,
  });
}
function pointVisible(s: Match, t: Team, p: Point) {
  return visible(s, t, { ...p, kind: "neutral", team: 2 } as Unit);
}
export function snapshot(s: Match, team?: Team): Snapshot {
  return {
    mode: s.mode,
    tick: s.tick,
    winner: s.winner,
    units: s.units
      .filter(
        (u) =>
          (u.kind === "hero" || structure(u) || u.hp > 0) &&
          (team === undefined || visible(s, team, u)),
      )
      .map((u) => {
        const v: ViewUnit = {
          id: u.id,
          kind: u.kind,
          team: u.team,
          x: u.x,
          z: u.z,
          hp: u.hp,
          maxHp: u.maxHp,
        };
        if (u.hero) {
          Object.assign(v, {
            hero: u.hero,
            level: u.level,
            mana: u.mana,
            maxMana: u.maxMana,
            kills: u.kills,
            deaths: u.deaths,
            deadUntil: u.deadUntil,
            shield: u.shield,
          });
          if (team === undefined || team === u.team)
            Object.assign(v, { gold: u.gold, xp: u.xp, attack: u.attack, range: u.range, items:[...u.items], cooldowns: { ...u.cooldowns } });
        }
        return v;
      }),
    effects: s.effects
      .filter(
        (e) =>
          team === undefined ||
          (pointVisible(s, team, e) &&
            (e.toX === undefined ||
              pointVisible(s, team, { x: e.toX, z: e.toZ! }))),
      )
      .map((e) => ({ ...e })),
  };
}
function reward(u: Unit, g: number, xp: number) {
  if (u.kind !== "hero") return;
  u.gold += g;
  u.xp += xp;
  while (u.level < 12 && u.xp >= u.level * 90) {
    u.xp -= u.level * 90;
    u.level++;
    u.maxHp += 32;
    if (u.hp > 0) u.hp = Math.min(u.maxHp, u.hp + 32);
    u.attack += 3;
  }
}
function damage(s: Match, a: Unit, b: Unit, raw: number) {
  if (!canHit(s, a, b)) return false;
  const siege =
    structure(b) && s.tick > HZ * 720
      ? 1 + Math.min(3, (s.tick / HZ - 720) / 100)
      : 1;
  let amount = Math.max(
    1,
    Math.round(
      siege * raw * (1 - (b.hero === "roller" ? b.inertia * 0.002 : 0)),
    ),
  );
  if (b.shield > 0) {
    const block = Math.min(amount, b.shield);
    b.shield -= block;
    amount -= block;
    b.charge = Math.min(60, b.charge + block * 0.35);
  }
  b.hp = Math.max(0, b.hp - amount);
  if (b.hp) return true;
  fx(s, "defeat", b, undefined, 16);
  b.goal = undefined;
  b.target = undefined;
  release(s, b, false);
  if (b.heldBy) {
    const holder = at(s, b.heldBy);
    if (holder) release(s, holder, false);
  }
  if (b.kind === "core") s.winner = (1 - b.team) as Team;
  if (b.kind === "hero") {
    b.deaths++;
    b.deadUntil =
      s.tick +
      HZ *
        (6 +
          b.level +
          (s.mode === "3v3"
            ? Math.min(27, Math.max(0, Math.floor(s.tick / (HZ * 20)) - 25))
            : 0));
    a.kills++;
    reward(a, 140, 110);
  }
  if (b.kind === "minion") {
    reward(a, 26, 32);
    if (a.hero === "boar") a.hunger = Math.min(5, a.hunger + 1);
  }
  if (b.kind === "tower")
    for (const h of s.units.filter(
      (u) => u.kind === "hero" && u.team === a.team,
    ))
      reward(h, 110, 80);
  if (b.kind === "neutral") {
    b.deadUntil = s.tick + HZ * 75;
    for (const h of s.units.filter(
      (u) => u.kind === "hero" && u.team === a.team,
    ))
      reward(h, 90, 80);
  }
  return true;
}
function nearby(s: Match, a: Unit, p: Point, r: number) {
  return s.units
    .filter((b) => !structure(b) && canHit(s, a, b) && dist(p, b) <= r)
    .sort((u, v) => dist(p, u) - dist(p, v) || u.id.localeCompare(v.id));
}
function cc(s: Match, b: Unit, ticks: number) {
  if (b.ccImmune > s.tick) return;
  b.stun = s.tick + ticks;
  b.ccImmune = b.stun + 14;
  release(s, b, false);
}
function displaced(b: Unit, p: Point) {
  const arena = getArena(b.mode);
  const start = { x: b.x, z: b.z };
  for (let i = 1; i <= 12; i++) {
    const q = {
      x: start.x + ((p.x - start.x) * i) / 12,
      z: start.z + ((p.z - start.z) * i) / 12,
    };
    if (!canTraverse(arena, b, q, UNIT_CLEARANCE)) break;
    Object.assign(b, q);
  }
}
function push(b: Unit, from: Point, n: number) {
  displaced(b, forward(b, vec(from, b), n));
}
function release(s: Match, a: Unit, complete: boolean) {
  const ch = a.channel;
  if (!ch) return;
  a.channel = undefined;
  if (ch.held) {
    const b = at(s, ch.held);
    if (b) {
      b.heldBy = undefined;
      displaced(b, forward(a, a.aim, 2.4));
      if (complete) damage(s, a, b, ch.amount);
    }
  }
}
function act(s: Match, a: Unit, kind: string) {
  if (a.hero === "scout" && a.lastAct && a.lastAct !== kind)
    a.haste = s.tick + 45;
  a.lastAct = kind;
}
const shot = (
  s: Match,
  a: Unit,
  kind: string,
  aim: Point,
  damage: number,
  range: number,
) => {
  s.spells.push({
    id: ++s.serial,
    x: a.x,
    z: a.z,
    owner: a.id,
    kind,
    dx: aim.x,
    dz: aim.z,
    left: range,
    range,
    damage,
    next: 0,
    end: 0,
    span: 0,
  });
  if(!/Q$/.test(kind)) fx(s, kind, a, forward(a, aim, range), 8);
};
function area(
  s: Match,
  a: Unit,
  kind: string,
  p: Point,
  dmg: number,
  span: number,
  delay: number,
  lifetime: number,
) {
  s.spells.push({
    id: ++s.serial,
    owner: a.id,
    kind,
    x: p.x,
    z: p.z,
    dx: a.x,
    dz: a.z,
    left: 0,
    range: 0,
    damage: dmg,
    next: s.tick + delay,
    end: s.tick + delay + lifetime,
    span,
  });
  fx(s, kind + "-tell", p, undefined, delay + lifetime);
}
function cast(s: Match, a: Unit, c: Extract<Command, { type: "cast" }>) {
  const arena = getArena(s.mode),
    hero = a.hero!,
    k = c.slot,
    sk = HEROES[hero].skills[k],
    orb = hero === "smith" && k === "W" && a.orbit > s.tick;
  if ((a.cooldowns[k] > 0 && !orb) || (!orb && a.mana < sk.cost) || a.channel)
    return false;
  const d = vec(a, c),
    aim = dist(a, c) > 0.01 ? d : a.aim,
    p = forward(a, aim, Math.min(sk.range, dist(a, c)));
  const candidate = c.target ? at(s, c.target) : undefined;
  const close =
    candidate &&
    canHit(s, a, candidate) &&
    !structure(candidate) &&
    dist(a, candidate) <= sk.range &&
    visible(s, a.team as Team, candidate)
      ? candidate
      : nearby(s, a, a, sk.range).find(
          (b) => visible(s, a.team as Team, b) && dist(b, c) < 3,
        );
  const key = hero + k;
  if (
    (key === "scoutW" || key === "rollerE" || key === "sparkW") &&
    !isWalkable(arena, p.x, p.z, UNIT_CLEARANCE)
  )
    return false;
  if (
    (key === "boarE" || key === "boarR") &&
    (!close ||
      (key === "boarR" &&
        (close.kind !== "hero" || close.hp > close.maxHp * 0.4)))
  )
    return false;
  if (key === "boarW" && !a.hunger) return false;
  if (!orb) {
    a.mana -= sk.cost;
    a.cooldowns[k] = sk.cd;
  }
  a.aim = aim;
  act(s, a, "skill");
  fx(s, key, a, p, 10);
  if (hero === "smith") a.heat = Math.min(3, a.heat + 1);
  switch (key) {
    case "rollerQ":
    case "rollerR":
      a.channel = {
        kind: key,
        end: s.tick + (k === "R" ? 29 : 21),
        next: 0,
        amount: sk.damage,
      };
      a.goal = p;
      break;
    case "rollerW":
      a.shield = 115;
      a.shieldUntil = s.tick + 60;
      break;
    case "rollerE":
      Object.assign(a, p);
      a.goal = undefined;
      for (const b of nearby(s, a, p, 3.6)) {
        damage(s, a, b, sk.damage + a.charge);
        push(b, p, 2);
        b.slow = s.tick + 30;
      }
      a.charge = 0;
      break;
    case "boarQ":
      for (const b of nearby(s, a, a, sk.range)) {
        const v = vec(a, b);
        if (v.x * aim.x + v.z * aim.z < 0.3) continue;
        damage(s, a, b, sk.damage);
        status(s, a, b, "bleed", 10);
      }
      break;
    case "boarW":
      a.hp = Math.min(a.maxHp, a.hp + 28 * a.hunger);
      a.hunger = 0;
      a.buff = s.tick + 80;
      break;
    case "boarE":
      damage(s, a, close!, sk.damage);
      if (close!.hp > 0) {
        displaced(close!, forward(a, aim, 4.3));
        cc(s, close!, 7);
      }
      break;
    case "boarR":
      close!.heldBy = a.id;
      a.channel = {
        kind: key,
        end: s.tick + 21,
        next: 0,
        amount: sk.damage,
        held: close!.id,
      };
      break;
    case "scoutQ":
    case "smithQ":
      shot(s, a, key, aim, sk.damage, sk.range);
      break;
    case "scoutW":
      Object.assign(a, p);
      a.goal = undefined;
      break;
    case "scoutE":
      area(s, a, "fruit", p, sk.damage, 3.3, 9, 55);
      break;
    case "scoutR":
      a.channel = {
        kind: key,
        end: s.tick + 40,
        next: s.tick + 2,
        amount: sk.damage,
      };
      break;
    case "smithW":
      if (orb) {
        a.orbit = 0;
        shot(s, a, "orb", aim, sk.damage, sk.range);
      } else a.orbit = s.tick + 80;
      break;
    case "smithE":
      area(s, a, "forge", p, sk.damage, 1.5, 7, 56);
      break;
    case "tideQ":
    case "sparkQ":
      shot(s, a, key, aim, sk.damage, sk.range);
      break;
    case "tideW": {
      const ally =
        s.units
          .filter(
            (u) =>
              u.team === a.team && u.hero && u.hp > 0 && dist(a, u) <= sk.range,
          )
          .sort((u, v) => dist(c, u) - dist(c, v))[0] ?? a;
      ally.hp = Math.min(ally.maxHp, ally.hp + sk.damage);
      fx(s, "mend", a, ally);
      break;
    }
    case "tideE":
      area(s, a, "reeds", p, sk.damage, 3.8, 5, 32);
      break;
    case "tideR":
      area(s, a, "tide", p, sk.damage, 5.1, 14, 0);
      break;
    case "sparkW":
      Object.assign(a, p);
      a.goal = undefined;
      a.haste = s.tick + 38;
      break;
    case "sparkE":
      area(s, a, "cinder", p, sk.damage, 2.7, 9, 0);
      break;
    case "sparkR":
      area(s, a, "beacon", p, sk.damage, 4.7, 17, 0);
      break;
    case "smithR":
      area(s, a, "anvil", p, sk.damage, 4, 19, 0);
      break;
  }
  return true;
}
function status(s: Match, a: Unit, b: Unit, kind: string, amount: number) {
  s.spells.push({
    id: ++s.serial,
    owner: a.id,
    kind: kind + ":" + b.id,
    x: b.x,
    z: b.z,
    dx: 0,
    dz: 0,
    left: 0,
    range: 0,
    damage: amount,
    next: s.tick + 12,
    end: s.tick + 36,
    span: 0,
  });
}
export function command(s: Match, id: string, c: Command): boolean {
  const a = at(s, id);
  if (!a?.hero || s.winner !== null || !c || typeof c !== "object")
    return false;
  if (c.type === "buy") {
    if (!Object.hasOwn(ITEMS, c.item) || dist(a, a.spawn) > 6 || a.hp <= 0)
      return false;
    const cost = ITEMS[c.item].cost;
    if (
      a.gold < cost ||
      (c.item !== "tonic" && a.items.length >= 6) ||
      (c.item === "tonic" && a.hp >= a.maxHp && a.mana >= a.maxMana)
    )
      return false;
    a.gold -= cost;
    if (c.item === "blade") {
      a.attack += 8;
      a.items.push(c.item);
    }
    if (c.item === "ward") {
      a.maxHp += 78;
      a.hp += 78;
      a.items.push(c.item);
    }
    if (c.item === "tonic") {
      a.hp = Math.min(a.maxHp, a.hp + 120);
      a.mana = Math.min(a.maxMana, a.mana + 65);
    }
    return true;
  }
  if (a.hp <= 0 || a.stun > s.tick || a.heldBy) return false;
  if (c.type === "attack") {
    const b = at(s, c.target);
    if (!b || !canHit(s, a, b) || !visible(s, a.team as Team, b)) return false;
    a.target = b.id;
    a.goal = undefined;
    return true;
  }
  if (c.type !== "cast" && c.type !== "move") return false;
  if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) return false;
  if (c.type === "move") {
    if (!isWalkable(getArena(s.mode), c.x, c.z, UNIT_CLEARANCE)) return false;
    a.goal = bounded(c);
    a.target = undefined;
    if (a.channel && dist(a, c) > 0.01) a.aim = vec(a, c);
    return true;
  }
  return slots.includes(c.slot) && cast(s, a, c);
}

function segment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    t = clamp(
      ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1),
      0,
      1,
    );
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
function spells(s: Match) {
  s.spells = s.spells.filter((e) => {
    const a = at(s, e.owner);
    if (!a) return false;
    if (e.range > 0) {
      const n = Math.min(1.35, e.left),
        end = forward(e, { x: e.dx, z: e.dz }, n);
      const hit = s.units
        .filter(
          (b) => !structure(b) && canHit(s, a, b) && segment(b, e, end) <= 0.86,
        )
        .sort((u, v) => dist(e, u) - dist(e, v))[0];
      if (hit) {
        if (hit.orbit > s.tick) {
          hit.orbit = 0;
          fx(s, "intercept", hit);
          return false;
        }
        damage(s, a, hit, e.damage);
        if (e.kind === "scoutQ") status(s, a, hit, "poison", 9);
        if (e.kind === "smithQ")
          for (const b of nearby(s, a, hit, 2.9))
            if (b !== hit) damage(s, a, b, Math.round(e.damage * 0.5));
        fx(s, "impact", hit);
        return false;
      }
      Object.assign(e, end);
      e.left -= n;
      return e.left > 0.001;
    }
    if (s.tick < e.next) return true;
    if (e.kind.includes(":")) {
      const b = at(s, e.kind.slice(e.kind.indexOf(":") + 1));
      if (!b || b.hp <= 0) return false;
      damage(s, a, b, e.damage);
      e.next += 12;
      return e.next <= e.end;
    }
    const enemies =
      e.kind === "forge"
        ? nearby(s, a, e, 17).filter(
            (b) => segment(b, { x: e.dx, z: e.dz }, e) <= e.span,
          )
        : nearby(s, a, e, e.span);
    for (const b of enemies) {
      if (e.kind !== "fruit" || e.end - e.next === 55)
        damage(s, a, b, e.damage);
      if (e.kind === "tide") push(b, e, 3.2);
      if (e.kind === "beacon") status(s, a, b, "ember", 12);
      if (e.kind === "anvil" && dist(b, e) < 1.9) cc(s, b, 16);
      if (e.kind !== "anvil") b.slow = s.tick + 19;
    }
    e.next += 12;
    return e.next <= e.end;
  });
}
function channel(s: Match, a: Unit) {
  const c = a.channel;
  if (!c) return false;
  if (c.held) {
    const b = at(s, c.held);
    if (b) {
      b.x = a.x;
      b.z = a.z;
    }
  }
  if (c.kind.startsWith("roller")) {
    const next = forward(a, a.aim, c.kind === "rollerR" ? 0.68 : 0.57);
    if (!canTraverse(getArena(s.mode), a, next, UNIT_CLEARANCE)) {
      a.aim = { x: -a.aim.x, z: -a.aim.z };
    } else Object.assign(a, next);
    const hit = nearby(s, a, a, 1.8)[0];
    if (hit && c.kind === "rollerQ") {
      damage(s, a, hit, c.amount + a.charge);
      a.charge = 0;
      push(hit, a, 2.6);
      cc(s, hit, 5);
      a.channel = undefined;
      a.goal = undefined;
      fx(s, "roll-impact", a);
      return true;
    }
    if (c.kind === "rollerR" && hit && s.tick >= c.next) {
      damage(s, a, hit, c.amount * 0.35);
      c.next = s.tick + 7;
    }
  }
  if (c.kind === "scoutR" && s.tick >= c.next) {
    shot(s, a, "barrage", a.aim, c.amount, 16);
    c.next = s.tick + 7;
  }
  if (s.tick >= c.end) {
    if (c.kind === "rollerR") {
      for (const b of nearby(s, a, a, 4.2)) {
        damage(s, a, b, c.amount + a.charge);
        push(b, a, 2);
      }
      a.charge = 0;
      fx(s, "roll-wave", a);
    }
    release(s, a, true);
    a.goal = undefined;
  }
  return c.kind !== "boarR";
}
function walk(s: Match, a: Unit, p: Point) {
  const arena = getArena(s.mode),
    step =
      (a.speed / HZ) *
      (a.slow > s.tick ? 0.6 : 1) *
      (a.haste > s.tick ? 1.18 : 1) *
      (a.channel?.held ? 0.35 : 1);
  const d = dist(a, p);
  if (d <= 0.03) return false;
  let waypoint = p;
  const walker = a as Unit & { route?: Point[]; routeEnd?: Point };
  if (
    (a.kind === "hero" || a.kind === "minion") &&
    !canTraverse(arena, a, p, UNIT_CLEARANCE)
  ) {
    if (
      !walker.route?.length ||
      !walker.routeEnd ||
      dist(walker.routeEnd, p) > 1 ||
      !canTraverse(arena, a, walker.route[0], UNIT_CLEARANCE)
    ) {
      walker.route = routePath(arena, a, p, UNIT_CLEARANCE);
      walker.routeEnd = { ...p };
    }
    while (walker.route.length && dist(a, walker.route[0]) < 0.08)
      walker.route.shift();
    if (!walker.route.length) return false;
    waypoint = walker.route[0];
  }
  const goal = forward(a, vec(a, waypoint), Math.min(step, dist(a, waypoint)));
  if (!canTraverse(arena, a, goal, UNIT_CLEARANCE)) return false;
  Object.assign(a, goal);
  if (a.hero === "roller") a.inertia = Math.min(50, a.inertia + 0.24);
  return true;
}
function strike(s: Match, a: Unit, b: Unit) {
  if (s.tick < a.basicAt) return;
  a.basicAt = s.tick + a.period;
  act(s, a, "basic");
  const heated = a.hero === "smith" && a.heat >= 3;
  const amount = a.attack + (a.buff > s.tick ? 13 : 0);
  damage(s, a, b, amount);
  if (heated) {
    a.heat = 0;
    for (const u of nearby(s, a, b, 2.6)) damage(s, a, u, 28);
    fx(s, "heat-burst", b);
  }
  fx(s, "basic", a, b, 5);
}
function nearest(
  s: Match,
  a: Unit,
  r: number,
  filter: (b: Unit) => boolean = () => true,
) {
  return s.units
    .filter(
      (b) =>
        b.kind !== "neutral" &&
        canHit(s, a, b) &&
        dist(a, b) <= r &&
        filter(b) &&
        (a.team === 2 || visible(s, a.team, b)),
    )
    .sort((a1, b) => dist(a, a1) - dist(a, b) || a1.id.localeCompare(b.id))[0];
}
function update(s: Match, a: Unit) {
  if (a.hp <= 0) {
    if (a.deadUntil > 0 && s.tick >= a.deadUntil) {
      Object.assign(a, a.spawn, {
        hp: a.maxHp,
        mana: a.maxMana,
        deadUntil: 0,
        waypoint: 1,
        shield: 0,
        stun: 0,
        slow: 0,
        heldBy: undefined,
        channel: undefined,
      });
      fx(s, "respawn", a);
    }
    return;
  }
  if (a.hero) {
    if (a.bot && a.items.length < 6 && dist(a, a.spawn) < 6 && s.tick % 20 === 0)
      command(s, a.id, {
        type: "buy",
        item: a.items.length % 3 === 2 ? "ward" : "blade",
      });
    for (const k of slots) if (a.cooldowns[k] > 0) a.cooldowns[k]--;
    if (s.tick % 20 === 0) {
      a.gold += 2;
      a.mana = Math.min(a.maxMana, a.mana + (dist(a, a.spawn) < 6 ? 12 : 3));
      if (dist(a, a.spawn) < 6) a.hp = Math.min(a.maxHp, a.hp + 10);
    }
    if (a.shieldUntil <= s.tick) a.shield = 0;
  }
  if (a.heldBy || a.stun > s.tick || channel(s, a)) return;
  if (a.kind === "core") return;
  if (a.kind === "tower") {
    if (s.tick >= a.basicAt) {
      const b =
        nearest(s, a, a.range, (b) => b.kind === "minion") ??
        nearest(s, a, a.range);
      if (b) strike(s, a, b);
    }
    return;
  }
  if (a.kind === "neutral") {
    const b = s.units
      .filter((b) => b.kind === "hero" && b.hp > 0 && dist(b, a.spawn) < 5.2)
      .sort((p, q) => dist(p, a) - dist(q, a))[0];
    if (b && dist(a, b) <= a.range) strike(s, a, b);
    else walk(s, a, b ?? a.spawn);
    return;
  }
  let t = at(s, a.target);
  if (s.tick >= HZ * 750 && (a.kind === "minion" || a.bot)) {
    const core = at(s, "core" + (1 - a.team));
    if (
      core &&
      canHit(s, a, core) &&
      dist(a, core) < Math.max(9, a.range + 2)
    ) {
      t = core;
      a.target = core.id;
    }
  }
  if (t && (!canHit(s, a, t) || !visible(s, a.team as Team, t))) {
    t = undefined;
    a.target = undefined;
  }
  if (!t && !a.goal) {
    t = nearest(s, a, a.bot || a.kind === "minion" ? 11 : a.range);
    a.target = t?.id;
  }
  if (
    t &&
    a.kind === "minion" &&
    dist(a, t) > a.range &&
    !canTraverse(getArena(s.mode), a, t, UNIT_CLEARANCE)
  ) {
    t = undefined;
    a.target = undefined;
  }
  if (t) {
    if (dist(a, t) <= a.range) strike(s, a, t);
    else walk(s, a, t);
    if (a.bot && a.hero && t.kind === "hero" && s.tick % 8 === 0) {
      for (const slot of ["R", "Q", "E", "W"] as Slot[])
        if (
          command(s, a.id, { type: "cast", slot, x: t.x, z: t.z, target: t.id })
        )
          break;
    }
  } else if (a.goal) {
    if (!walk(s, a, a.goal) || dist(a, a.goal) < 0.05) a.goal = undefined;
  } else if (a.bot || a.kind === "minion") {
    if (s.mode === "2v2")
      walk(s, a, { x: 40 * -side(a.team), z: a.spawn.z * 0.4 });
    else {
      const lane = getArena(s.mode).lanes[a.lane],
        get = (i: number) => lane[a.team === 0 ? i : lane.length - 1 - i];
      while (a.waypoint < lane.length - 1 && dist(a, get(a.waypoint)) < 1.6)
        a.waypoint++;
      walk(s, a, get(a.waypoint));
    }
  }
  if (a.hero === "roller" && !a.goal && !t)
    a.inertia = Math.max(0, a.inertia - 0.16);
}
function wave(s: Match) {
  const arena = getArena(s.mode);
  for (const team of [0, 1] as const)
    for (let lane = 0; lane < arena.lanes.length; lane++) {
      for (let i = 0; i < 3; i++) {
        const m = unit(
          "mob-" + ++s.serial,
          "minion",
          team,
          arena.cores[team].x - side(team) * (3 - i * 0.8),
          (i - 1) * 1.1,
          155,
          s.mode,
        );
        m.lane = lane;
        const siege = Math.max(0, Math.floor((s.tick / HZ - 600) / 45) + 1);
        const breach =
          s.mode === "3v3" && siege > 0
            ? s.units.filter(
                (u) => u.kind === "tower" && u.team !== team && u.hp <= 0,
              ).length
            : 0;
        m.hp += siege * 75 + (i === 2 ? breach * 190 : 0);
        m.maxHp = m.hp;
        Object.assign(m, {
          attack:
            (i === 2 ? 18 : 22) + siege * 13 + (i === 2 ? breach * 28 : 0),
          range: i === 2 ? 5 : 1.55,
          period: 23,
          speed: 3.2,
        });
        s.units.push(m);
      }
    }
}
export function step(s: Match): void {
  if (s.winner !== null) return;
  s.tick++;
  s.effects = s.effects.filter((e) => e.until > s.tick);
  if ((s.tick - 1) % 320 === 0) wave(s);
  spells(s); // rotate execution priority each tick so mirrored combats don't always favour team zero.
  const n = s.units.length;
  for (let i = 0; i < n && s.winner === null; i++)
    update(s, s.units[(i + s.tick) % n]);
  s.units = s.units.filter((u) => u.kind !== "minion" || u.hp > 0);
}
import {
  getArena,
  canTraverse,
  routePath,
  brushAt,
  isWalkable,
} from "../../maps/index.mjs";
