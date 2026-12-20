import test from "node:test";
import assert from "node:assert/strict";
import {
  actionAt,
  roomCode,
  clockText,
  connectionUrl,
  arenaDisplay,
  expiredRoom,
} from "../src/controls.ts";
test("enemy click attacks; allies and floor issue movement; corpses never directed", () => {
  const me = { team: 0, hp: 10 };
  const p = { x: 3, z: -2 };
  assert.deepEqual(actionAt(me, p, { team: 1, hp: 20, id: "enemy" }), {
    type: "attack",
    target: "enemy",
  });
  assert.deepEqual(actionAt(me, p, { team: 0, hp: 20, id: "ally" }), {
    type: "move",
    ...p,
  });
  assert.deepEqual(actionAt(me, p, { team: 1, hp: 0, id: "ghost" }), {
    type: "move",
    ...p,
  });
  assert.equal(actionAt({ ...me, hp: 0 }, p), null);
});
test("a spell takes pointer world position, and enemy ID only when targetable", () => {
  const p = { x: 1, z: 2 },
    me = { team: 0, hp: 5 };
  assert.deepEqual(actionAt(me, p, { team: 1, hp: 5, id: "unit" }, "Q"), {
    type: "cast",
    slot: "Q",
    ...p,
    target: "unit",
  });
  assert.deepEqual(actionAt(me, p, undefined, "E"), {
    type: "cast",
    slot: "E",
    ...p,
  });
  assert.equal(actionAt(me, { x: NaN, z: 1 }), null);
});
test("invite codes normalize; timer uses authoritative 20Hz clock", () => {
  assert.equal(roomCode(" b4Na2x "), "B4NA2X");
  assert.equal(roomCode("<oops>"), "");
  assert.equal(clockText(1220), "01:01");
});
test("deployment never misdirects browsers to localhost", () => {
  assert.equal(
    connectionUrl("", {
      hostname: "localhost",
      host: "localhost:8042",
      protocol: "http:",
    }),
    "ws://localhost:8042",
  );
  assert.equal(
    connectionUrl("", {
      hostname: "example.org",
      host: "example.org",
      protocol: "https:",
    }),
    "wss://example.org",
  );
  assert.equal(
    connectionUrl("ws://example.org", {
      hostname: "example.org",
      protocol: "https:",
    }),
    null,
  );
  assert.equal(
    connectionUrl("wss://games.example.org", {
      hostname: "example.org",
      protocol: "https:",
    }),
    "wss://games.example.org",
  );
});
test("shows the authoritative mode’s original arena name", () => {
  assert.equal(arenaDisplay("2v2"), "Salinas de Lúa");
  assert.equal(arenaDisplay("3v3"), "El Estuario de Bronce");
});
test("only definitive missing or expired room codes clear a reconnection token", () => {
  for (const code of [4212, 4214]) assert.ok(expiredRoom({ code }));
  for (const error of [
    new TypeError("fetch failed"),
    { code: 4213 },
    { code: 4215 },
    { code: 500 },
  ])
    assert.ok(!expiredRoom(error));
});
