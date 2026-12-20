import test from "node:test";
import assert from "node:assert/strict";
import {
  parseSpectatorInvites,
  parseSpectatorFrame,
  newSpectatorTick,
} from "../src/spectator-api.ts";
const invite = { code: "S-AQ2345GH7P", mode: "2v2", team: 1, delaySeconds: 45 };
const snap = {
  mode: "2v2",
  tick: 40,
  winner: null,
  units: [
    {
      id: "viewer-side",
      kind: "hero",
      team: 1,
      hero: "roller",
      x: 10,
      z: 2,
      hp: 630,
      maxHp: 640,
      gold: 100,
      items: ["blade"],
      cooldowns: { Q: 2 },
    },
  ],
  effects: [],
};

test("list rejects invite with invalid code/team/delay instead of treating it as public", () => {
  assert.deepEqual(parseSpectatorInvites({ invites: [invite] }), {
    invites: [invite],
  });
  for (const invalid of [
    { ...invite, team: 2 },
    { ...invite, delaySeconds: 0 },
    { ...invite, code: "<img>" },
  ]) {
    assert.equal(parseSpectatorInvites({ invites: [invalid] }), null);
  }
});
test("waiting and ended do not leak a playing frame or invent a winner", () => {
  assert.deepEqual(parseSpectatorFrame({ ...invite, phase: "waiting" }), {
    ...invite,
    phase: "waiting",
  });
  assert.equal(
    parseSpectatorFrame({ ...invite, phase: "waiting", snapshot: snap }),
    null,
  );
  assert.equal(parseSpectatorFrame({ ...invite, phase: "playing" }), null);
  assert.equal(parseSpectatorFrame({ ...invite, phase: "ended" }), null);
});
test("spectator accepts server frame only and strips tactical stats, including allied gold", () => {
  const state = parseSpectatorFrame({
    ...invite,
    phase: "playing",
    snapshot: snap,
  });
  assert.equal(state.snapshot.units[0].hero, "roller");
  assert.equal(state.snapshot.units[0].gold, undefined);
  assert.equal(state.snapshot.units[0].items, undefined);
  assert.equal(state.snapshot.units[0].cooldowns, undefined);
  assert.equal(
    parseSpectatorFrame({ ...invite, phase: "ended", snapshot: snap }),
    null,
  );
  assert.equal(
    parseSpectatorFrame({
      ...invite,
      phase: "ended",
      snapshot: { ...snap, winner: 1 },
    }).snapshot.winner,
    1,
  );
});
test("a late duplicated or reversed frame never moves the match clock backwards", () => {
  assert.equal(newSpectatorTick(19, 20), true);
  assert.equal(newSpectatorTick(20, 20), false);
  assert.equal(newSpectatorTick(20, 19), false);
});
