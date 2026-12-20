// Real paired browser capture using local production assets. The fixture accelerates
// server ticks, not combat or outcomes; no stats are manufactured in the browser.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright-core";
import { Client } from "colyseus.js";
import { setTimeout as delay } from "node:timers/promises";

const baseline = process.env.BASELINE_MATCH_REPORT === "1";
const proof = process.env.ARENA_MATCH_REPORT_PROOF;
const server = fork(new URL("../../server/src/index.ts", import.meta.url), [], {
  execArgv: [
    "--import",
    new URL("../../server/test/fixtures/fast-first-room.mjs", import.meta.url)
      .href,
  ],
  stdio: ["ignore", "inherit", "inherit", "ipc"],
  env: {
    ...process.env,
    PORT: "0",
    HOST: "127.0.0.1",
    NODE_ENV: "development",
    ALLOW_GUEST_PLAY: "1",
    DATABASE_URL: "",
    PUBLIC_ORIGIN: "",
    ARENA_PREVIEW_INVITE: "",
  },
});
let browser;
const timer = setTimeout(() => server.kill("SIGKILL"), 85000);
try {
  const port = await Promise.race([
    new Promise((res) =>
      server.on("message", (m) => {
        if (Number.isInteger(m?.port)) res(m.port);
      }),
    ),
    once(server, "exit").then(() => {
      throw Error("Server failed");
    }),
  ]);
  const origin = "http://127.0.0.1:" + port;
  browser = process.env.WEBKIT_PATH
    ? await webkit.launch({
        executablePath: process.env.WEBKIT_PATH,
        headless: true,
      })
    : await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
        headless: true,
        args: [
          "--use-gl=angle",
          "--use-angle=swiftshader",
          "--enable-unsafe-swiftshader",
        ],
      });
  const errors = [];
  // The SDK drives actual legal movement/attack/cast inputs in an ordinary room.
  // Leaving both test humans idle can deadlock the bots for over an hour of sim time.
  const network = new Client(origin);
  const aRoom = await network.create("arena", { mode: "2v2", hero: "smith" });
  const bRoom = await network.joinById(aRoom.roomId, { hero: "scout" });
  let lobby, terminal;
  aRoom.onMessage("lobby", (data) => (lobby = data));
  for (const [seat, team] of [
    [aRoom, 0],
    [bRoom, 1],
  ]) {
    let last = -160,
      count = 0;
    seat.onMessage("snapshot", (s) => {
      if (s.winner !== null) {
        if (team === 0) terminal = s;
        return;
      }
      assert.ok(!("report" in s), "No scorecard in live snapshots");
      if (s.tick - last < 160) return;
      last = s.tick;
      count++;
      const hero = s.units.find((u) => u.id === seat.sessionId);
      if (!hero || hero.hp <= 0) return;
      const send = (input) => seat.send("input", input);
      if (team === 1 || s.tick < 3400) {
        send({
          type: "move",
          x: team === 1 ? 44 : -40,
          z: count % 2 ? 1.5 : -1.5,
        });
        return;
      }
      const distance = (u) => Math.hypot(u.x - hero.x, u.z - hero.z);
      const target =
        s.units
          .filter((u) => u.team === 1 && u.hp > 0 && u.kind !== "core")
          .sort((x, y) => distance(x) - distance(y))[0] ??
        s.units.find((u) => u.id === "core1");
      if (target && distance(target) < 15) {
        send({ type: "attack", target: target.id });
        send({
          type: "cast",
          slot: count % 3 ? "Q" : "R",
          x: target.x,
          z: target.z,
          target: target.id,
        });
      } else send({ type: "move", x: Math.min(38, hero.x + 8), z: 0 });
    });
    seat.send("select", { team, ready: true });
  }
  async function until(fn, ms = 5500) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const result = fn();
      if (result) return result;
      await delay(20);
    }
    throw Error("Real match did not reach the expected state");
  }
  await until(
    () => lobby?.players?.length === 2 && lobby.players.every((p) => p.ready),
  );
  aRoom.send("start", { fillBots: true });
  await until(() => terminal, 23000);
  assert.equal(terminal.winner, 0);
  if (!baseline) assert.equal(terminal.report.length, 4);

  async function page(seat) {
    const ctx = await browser.newContext({
      viewport: { width: 1110, height: 800 },
      reducedMotion: "reduce",
      locale: "es-ES",
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(13000);
    p.on("pageerror", (error) => errors.push(error.message));
    await p.addInitScript(
      (token) => sessionStorage.setItem("gherkin-liza/reconnect-v1", token),
      seat.reconnectionToken,
    );
    const disconnected = new Promise((resolve) => seat.onLeave(resolve));
    seat.connection.close(4001);
    await disconnected;
    await delay(80);
    await p.goto(origin);
    await p.locator("[data-reconnect]").click();
    await p.locator(".result h1").waitFor();
    return p;
  }
  const [a, b] = await Promise.all([page(aRoom), page(bRoom)]);
  const at = await a.locator(".result h1").textContent(),
    bt = await b.locator(".result h1").textContent();
  assert.deepEqual([at, bt].sort(), ["Derrota", "Victoria"]);
  const win = at === "Victoria" ? a : b,
    lose = win === a ? b : a;
  await win.locator(".result-gesture img").evaluate((img) => img.decode());
  assert.equal(await lose.locator(".result-gesture").count(), 0);
  assert.equal(await win.locator("#copy,#field").count(), 0);
  assert.equal(await lose.locator("#copy,#field").count(), 0);
  if (!baseline) {
    for (const p of [win, lose]) {
      await p.getByRole("table").first().waitFor();
      assert.equal(
        await p.evaluate(() => document.activeElement?.tagName),
        "H1",
        "Result heading takes keyboard focus away from the closed game canvas",
      );
      assert.equal(await p.getByRole("table").count(), 2);
      assert.equal(await p.locator(".match-report tbody tr").count(), 4);
      assert.equal(
        await p.locator(".match-report .match-report-you").count(),
        1,
      );
      assert.equal(await p.locator(".match-report tbody td").count(), 12);
      assert.doesNotMatch(await p.locator(".match-report").innerText(), /Oro/);
      assert.match(
        await p.locator(".match-report").innerText(),
        /Asistencias no registradas/,
      );
    }
  } else assert.equal(await win.getByRole("table").count(), 0);
  if (proof) {
    await mkdir(proof, { recursive: true });
    await win.screenshot({
      path:
        proof +
        "/" +
        (baseline ? "antes-victoria.png" : "despues-victoria.png"),
      fullPage: true,
    });
  }
  if (!baseline) {
    await lose.setViewportSize({ width: 360, height: 800 });
    await lose.evaluate(() => document.fonts.ready);
    assert.equal(
      await lose.evaluate(() => document.documentElement.scrollWidth),
      360,
    );
    assert.equal(await lose.getByRole("table").count(), 2);
    if (proof)
      await lose.screenshot({
        path: proof + "/despues-derrota-360.png",
        fullPage: true,
      });
  }
  await win
    .getByRole("button", { name: "Volver al vestíbulo →", exact: true })
    .click();
  await win.locator("[data-create]").waitFor();
  assert.equal(await win.locator(".result-gesture,.match-report").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    baseline
      ? "Base: cierre real Victoria/Derrota con celebración pero sin tabla."
      : "Acta real: dos bandos, cuatro campeones, Victoria/Derrota, gesto conservado, 360px y volver comprobados.",
  );
} finally {
  clearTimeout(timer);
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
}
