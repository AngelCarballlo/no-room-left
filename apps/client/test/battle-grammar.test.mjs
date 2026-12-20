import {test} from 'node:test';
import assert from 'node:assert/strict';
import {battleMark} from '../src/art/battle-grammar.ts';
test("only ranged confirmed casts get a directional projectile", () => {
  for (const id of ["boarQ","boarE","boarR","rollerQ","rollerR","scoutW","smithR"])
    assert.ok(!["dart","shard","bolt","basic"].includes(battleMark(id,true)));
  assert.equal(battleMark("basic",false),"melee");
  assert.equal(battleMark("basic",true),"basic");
  assert.equal(battleMark("scoutQ"),"dart");
  assert.equal(battleMark("barrage"),"dart");
  assert.equal(battleMark("smithQ"),"shard");
});
test("confirmed roll collision gets the impact stamp rather than another cast puff", () => {
  assert.equal(battleMark("roll-impact"),"impact");
  assert.equal(battleMark("roll-wave"),"impact");
  assert.equal(battleMark("rollerQ"),"roll-start");
  assert.equal(battleMark("boarR"),"bite");
});
