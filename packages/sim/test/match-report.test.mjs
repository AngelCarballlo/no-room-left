import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, snapshot } from "../src/index.ts";
import { matchReport, playerFrame } from "../src/match-report.ts";
const roster = [
  { id: "one", team: 0, hero: "roller" },
  { id: "two", team: 0, hero: "tide" },
  { id: "three", team: 0, hero: "smith" },
  { id: "four", team: 1, hero: "scout" },
  { id: "five", team: 1, hero: "spark" },
  { id: "six", team: 1, hero: "boar" },
];
test("live player and spectator snapshots cannot carry a final scorecard", () => {
  const game = createMatch(roster);
  assert.equal(matchReport(game), undefined);
  assert.ok(!("report" in playerFrame(snapshot(game, 0), matchReport(game))));
  assert.ok(!("report" in snapshot(game, 1)));
  assert.ok(
    !("report" in playerFrame(snapshot(game, 0), [])),
    "A caller cannot attach any report while live",
  );
});
test("terminal player acta includes all seats, even hidden enemies, and no tactical fields", () => {
  const game = createMatch(roster);
  const hero = game.units.find((x) => x.id === "four");
  Object.assign(hero, {
    level: 9,
    kills: 5,
    deaths: 3,
    gold: 321,
    hp: hero.maxHp,
  });
  game.winner = 1;
  const scoped = snapshot(game, 0);
  assert.ok(
    !scoped.units.some((x) => x.id === "four"),
    "Opponent really lies outside the vision-0 snapshot",
  );
  const terminal = playerFrame(scoped, matchReport(game), "one");
  assert.equal(terminal.report.length, 6);
  assert.deepEqual(
    terminal.report.find((x) => x.hero === "scout"),
    {
      team: 1,
      hero: "scout",
      level: 9,
      kills: 5,
      deaths: 3,
    },
  );
  assert.equal(terminal.report.filter((row) => row.you).length, 1);
  assert.ok(terminal.report.every((row) => !("id" in row)));
  assert.ok(
    !("report" in scoped),
    "By design it never mutates the fog-filtered snapshot for spectators",
  );
});
