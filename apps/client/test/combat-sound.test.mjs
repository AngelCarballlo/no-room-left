import test from "node:test";
import assert from "node:assert/strict";
import {confirmedCue, localCueGain} from "../src/art/combat-confirm.ts";

test("a cast, aiming marker, trap or defeat is never a contact confirmation", () => {
  for (const type of ["rollerQ","rollerR","boarR","scoutQ","smithQ","smithW","anvil-tell","defeat","basic","unknown"])
    assert.equal(confirmedCue(type), undefined, type);
  assert.equal(confirmedCue("roll-impact"), "collision");
  assert.equal(confirmedCue("roll-wave"), "wave");
  assert.equal(confirmedCue("impact"), "contact");
  assert.equal(confirmedCue("intercept"), "guard");
});

test("distance never boosts the mix and unrenderable positions are silent", () => {
  const me = {x: 0, z: 0};
  assert.equal(localCueGain(.35, me, {x: 4, z: 3}), .35);
  assert.ok(localCueGain(.35, me, {x: 8, z: 1}) < .35);
  assert.equal(localCueGain(.35, me, {x: 14, z: 0}), 0);
  assert.equal(localCueGain(.35, me, {x: NaN, z: 0}), 0);
  assert.equal(localCueGain(0, me, {x: 0, z: 0}), 0);
  assert.equal(localCueGain(Infinity, me, {x: 0, z: 0}), 0);
});
