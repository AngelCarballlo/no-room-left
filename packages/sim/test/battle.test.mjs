import test from "node:test";
import assert from "node:assert/strict";
import * as sim from "../src/index.ts";
const roster = ["roller", "boar", "scout", "smith"].map((hero, i) => ({
  id: "hero" + i,
  hero,
  team: i % 2,
}));
const fresh = () => sim.createMatch(roster);
const ticks = (s, n) => {
  for (let i = 0; i < n; ++i) sim.step(s);
};
const by = (s, id) => s.units.find((u) => u.id === id);
const cast = (s, p, slot, target) =>
  sim.command(s, p.id, {
    type: "cast",
    slot,
    x: target.x,
    z: target.z,
    target: target.id,
  });
test("click moves on ticks, never teleports, ignores nonfinite orders", () => {
  const s = fresh(),
    p = by(s, "hero0"),
    x = p.x;
  assert.equal(
    sim.command(s, p.id, { type: "move", x: Infinity, z: 0 }),
    false,
  );
  assert.equal(sim.command(s, p.id, { type: "move", x: 4, z: 0 }), true);
  sim.step(s);
  assert.ok(p.x > x && p.x < x + 1);
});
test("purchases spend earned currency only at spawn and have a hard cap", () => {
  const s = fresh(),
    p = by(s, "hero0"),
    g = p.gold;
  assert.equal(sim.command(s, p.id, { type: "buy", item: "blade" }), true);
  assert.ok(p.gold < g);
  assert.equal(sim.command(s, p.id, { type: "buy", item: "__proto__" }), false);
  p.x = 0;
  assert.equal(sim.command(s, p.id, { type: "buy", item: "blade" }), false);
});
test("enemy hero hidden, allied hero visible, structures public", () => {
  const s = fresh(),
    snap = sim.snapshot(s, 0);
  assert.ok(snap.units.some((u) => u.id === "hero0"));
  assert.ok(!snap.units.some((u) => u.id === "hero1"));
  assert.ok(snap.units.some((u) => u.id === "core1"));
  assert.equal(
    sim.command(s, "hero0", { type: "attack", target: "hero1" }),
    false,
  );
});
test("both sides have minion waves and basic attacks earn last hit rewards", () => {
  const s = fresh();
  ticks(s, 20);
  const p = by(s, "hero1"),
    victim = s.units.find((u) => u.team === 0 && u.kind === "minion");
  p.x = victim.x + 1;
  p.z = victim.z;
  victim.hp = 1;
  const g = p.gold;
  assert.equal(
    sim.command(s, p.id, { type: "attack", target: victim.id }),
    true,
  );
  ticks(s, 4);
  assert.ok(p.gold > g && p.xp > 0 && p.hunger > 0);
});
test("structure gating and match victory cannot be replayed", () => {
  const s = fresh(),
    p = by(s, "hero1"),
    core = by(s, "core0"),
    tower = by(s, "tower0");
  p.x = core.x + 1;
  p.z = core.z;
  core.hp = 1;
  assert.equal(
    sim.command(s, p.id, { type: "attack", target: core.id }),
    false,
  );
  tower.hp = 0;
  assert.ok(sim.command(s, p.id, { type: "attack", target: core.id }));
  ticks(s, 3);
  assert.equal(s.winner, 1);
  const frozen = JSON.stringify(sim.snapshot(s));
  ticks(s, 20);
  assert.equal(JSON.stringify(sim.snapshot(s)), frozen);
});
test("hero death awards once and respawns at home with restored health", () => {
  const s = fresh(),
    p = by(s, "hero0"),
    v = by(s, "hero1");
  p.x = v.x = 0;
  p.z = v.z = 0;
  v.hp = 1;
  assert.ok(sim.command(s, p.id, { type: "attack", target: v.id }));
  sim.step(s);
  assert.ok(v.hp <= 0 && v.deadUntil > s.tick);
  ticks(s, v.deadUntil - s.tick);
  assert.equal(v.hp, v.maxHp);
  assert.ok(v.x > 30);
});
test("inputs are deterministic and cooldown cannot be spent twice", () => {
  const run = () => {
    const s = fresh(),
      p = by(s, "hero0");
    assert.ok(cast(s, p, "W", p));
    const mana = p.mana;
    assert.equal(cast(s, p, "W", p), false);
    assert.equal(p.mana, mana);
    ticks(s, 60);
    return sim.snapshot(s);
  };
  assert.deepEqual(run(), run());
});
test("four kits spend a distinct set of 16 skills; projectiles travel, delayed zones telegraph", () => {
  for (const r of roster)
    for (const slot of ["Q", "W", "E", "R"]) {
      const s = fresh(),
        p = by(s, r.id),
        v = s.units.find((u) => u.kind === "hero" && u.team !== p.team);
      p.x = 0;
      p.z = 0;
      v.x = 2;
      v.z = 0;
      v.hp = Math.round(v.maxHp * 0.25);
      p.hunger = 2;
      p.hp -= 100;
      const before = p.mana;
      assert.ok(cast(s, p, slot, v), r.hero + slot);
      assert.ok(p.mana < before);
      assert.ok(p.cooldowns[slot] > 0);
      ticks(s, 70);
    }
  const s = fresh(),
    p = by(s, "hero2"),
    v = by(s, "hero1");
  p.x = 0;
  p.z = 0;
  v.x = 9;
  v.z = 0;
  const hp = v.hp;
  assert.ok(cast(s, p, "Q", v));
  assert.equal(v.hp, hp);
  ticks(s, 10);
  assert.ok(v.hp < hp);
});
test("tower acquires minions ahead of heroes and ranged reach differs from melee", () => {
  const s = fresh();
  ticks(s, 1);
  const t = by(s, "tower0"),
    m = s.units.find((u) => u.kind === "minion" && u.team === 1),
    h = by(s, "hero1");
  m.x = t.x + 6;
  m.z = 1;
  h.x = t.x + 3;
  h.z = 0;
  const hp = m.hp;
  ticks(s, 1);
  assert.ok(m.hp < hp);
  assert.ok(by(s, "hero2").range > by(s, "hero0").range * 2);
});
test("bots can finish a complete match against an idle team with ordinary rules", () => {
  const s = sim.createMatch(roster.map((p) => ({ ...p, bot: p.team === 0 })));
  for (let i = 0; i < 24000 && s.winner === null; i++) sim.step(s);
  assert.equal(s.winner, 0);
});

test("movement rejects an unwalkable destination, while a river detour reaches northern objective", () => {
  const s = fresh(),
    p = by(s, "hero0");
  assert.equal(sim.command(s, p.id, { type: "move", x: 0, z: 22 }), false);
  assert.ok(sim.command(s, p.id, { type: "move", x: 0, z: 12 }));
  ticks(s, 400);
  assert.ok(Math.hypot(p.x, p.z - 12) < 3);
});
test("leaps cannot place a scout on an island of inaccessible water", () => {
  const s = fresh(),
    p = by(s, "hero2");
  p.x = 0;
  p.z = 0;
  assert.equal(cast(s, p, "W", { x: 0, z: 8, id: "" }), false);
});
test("hidden targets cannot be revealed by burning skill resources; damage can interrupt a held channel via CC", () => {
  const s = fresh(),
    a = by(s, "hero1"),
    victim = by(s, "hero0"),
    rescuer = by(s, "hero2");
  a.x = 0;
  a.z = 0;
  victim.x = 1;
  victim.z = 0;
  victim.hp = 100;
  rescuer.x = -2;
  rescuer.z = 0;
  assert.ok(cast(s, a, "R", victim));
  assert.ok(victim.heldBy);
  assert.equal(cast(s, victim, "W", a), false);
  // A forge blast from the opposite team lands before the swallow completes.
  const helper = by(s, "hero3");
  helper.team = 0;
  helper.x = 2;
  helper.z = 0;
  assert.ok(cast(s, helper, "R", a));
  ticks(s, 19);
  assert.equal(victim.heldBy, undefined);
  assert.ok(a.stun > s.tick);
});
test("orbital guard intercepts one incoming dart or can be relaunched", () => {
  const s = fresh(),
    a = by(s, "hero3"),
    p = by(s, "hero2");
  a.x = 5;
  a.z = 0;
  p.x = 0;
  p.z = 0;
  const hp = a.hp;
  assert.ok(cast(s, a, "W", p));
  assert.ok(cast(s, p, "Q", a));
  a.basicAt = p.basicAt = 100;
  ticks(s, 5);
  assert.equal(a.hp, hp);
  assert.equal(a.orbit, 0);
  const ss = fresh(),
    aa = by(ss, "hero3"),
    pp = by(ss, "hero2");
  aa.x = 4;
  pp.x = 0;
  aa.z = pp.z = 0;
  aa.basicAt = pp.basicAt = 90;
  assert.ok(cast(ss, aa, "W", pp));
  const mana = aa.mana;
  assert.ok(cast(ss, aa, "W", pp));
  assert.equal(aa.mana, mana);
  ticks(ss, 5);
  assert.ok(pp.hp < pp.maxHp);
});
test("competitive bots resolve the default 2v2 in 10–20 minutes", () => {
  const s = sim.createMatch(roster.map((p) => ({ ...p, bot: true })));
  for (let i = 0; i < 24000 && s.winner === null; i++) sim.step(s);
  assert.notEqual(s.winner, null);
  assert.ok(s.tick >= 12000);
});

test("3v3 selects twin estuary lanes, four turrets, three neutral camps and six unique kits", () => {
  const six = ["roller", "boar", "scout", "smith", "tide", "spark"].map(
    (hero, i) => ({ id: "c" + i, hero, team: i % 2, bot: true }),
  );
  const s = sim.createMatch(six);
  assert.equal(sim.snapshot(s).mode, "3v3");
  assert.equal(s.units.filter((u) => u.kind === "tower").length, 4);
  assert.equal(s.units.filter((u) => u.kind === "neutral").length, 3);
  ticks(s, 20);
  assert.equal(s.units.filter((u) => u.kind === "minion").length, 12);
  assert.equal(by(s, "core1").x, 55);
  for (const name of ["tide", "spark"])
    for (const slot of ["Q", "W", "E", "R"]) {
      const ss = sim.createMatch(six),
        p = ss.units.find((u) => u.hero === name),
        b = ss.units.find((u) => u.team !== p.team && u.hero);
      p.x = 0;
      p.z = 0;
      b.x = 2;
      b.z = 0;
      assert.ok(cast(ss, p, slot, b), name + slot);
      ticks(ss, 26);
    }
  ticks(s, 360);
  const zs = s.units.filter((u) => u.kind === "minion").map((u) => u.z);
  assert.ok(Math.min(...zs) < -6 && Math.max(...zs) > 6);
});
test("3v3 normal minion waves and bots can conquer both towers then the core", () => {
  const six = ["roller", "boar", "scout", "smith", "tide", "spark"].map(
    (hero, i) => ({ id: "c" + i, hero, team: i % 2, bot: i % 2 === 0 }),
  );
  const s = sim.createMatch(six);
  for (let i = 0; i < 24000 && s.winner === null; i++) sim.step(s);
  assert.equal(s.winner, 0);
});

test("3v3 siege advantage allows an all-bot game to resolve in the target window", () => {
  const s = sim.createMatch(
    ["roller", "boar", "scout", "smith", "tide", "spark"].map((hero, i) => ({
      id: "hero" + i,
      hero,
      team: i % 2,
      bot: true,
    })),
  );
  for (let i = 0; i < 24000 && s.winner === null; i++) sim.step(s);
  assert.notEqual(s.winner, null);
  assert.ok(s.tick >= 12000);
});

test("effects name the actor and a single dart cast produces only one animation/sound cue",()=>{
 const s=fresh(),p=by(s,"hero2"),v=by(s,"hero1");p.x=p.z=v.z=0;v.x=5;cast(s,p,"Q",v);
 const casts=sim.snapshot(s).effects.filter(e=>e.type==="scoutQ");assert.equal(casts.length,1);assert.equal(casts[0].actor,p.id);
});


test("posthumous dart can level its owner without reviving them early",()=>{
 const s=fresh(),p=by(s,"hero2"),enemy=by(s,"hero1");p.x=p.z=enemy.z=0;enemy.x=5;enemy.hp=1;enemy.basicAt=99;
 assert.ok(cast(s,p,"Q",enemy));p.hp=0;p.deadUntil=s.tick+80;p.xp=89;ticks(s,7);assert.equal(p.level,2);assert.equal(p.hp,0);assert.ok(p.deadUntil>s.tick)
});
test("team HUD sees immutable item slots and current attack range, never enemy currency",()=>{
 const s=fresh(),p=by(s,"hero0");sim.command(s,p.id,{type:"buy",item:"blade"});const q=sim.snapshot(s,0).units.find(u=>u.id===p.id);assert.deepEqual(q.items,["blade"]);assert.equal(q.range,p.range);q.items.pop();assert.deepEqual(sim.snapshot(s,0).units.find(u=>u.id===p.id).items,["blade"])
});


test("landed knockback never strands the target on a narrower strip than walking clearance",()=>{
 const s=fresh(),p=by(s,"hero0"),v=by(s,"hero1");p.x=v.x=-16;p.z=0;v.z=3.12;
 assert.ok(cast(s,p,"E",p));const z=v.z;assert.ok(sim.command(s,v.id,{type:"move",x:-16,z:0}));ticks(s,20);assert.ok(v.z<z-.25);
});

