// Real paired browser capture using local production assets. The fixture accelerates
// server ticks, not combat or outcomes; no stats are manufactured in the browser.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright-core";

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
  async function page() {
    const p = await (
      await browser.newContext({
        viewport: { width: 1110, height: 800 },
        reducedMotion: "reduce",
        locale: "es-ES",
      })
    ).newPage();
    p.setDefaultTimeout(13000);
    p.on("pageerror", (error) => errors.push(error.message));
    await p.goto(origin);
    return p;
  }
  const a = await page(),
    b = await page();
  await a.locator("[data-create]").click();
  const code = (await a.locator("#copy b").textContent()).trim();
  await b.locator("#code").fill(code);
  await b.locator("#join button").click();
  for (const [p, hero] of [
    [a, "roller"],
    [b, "scout"],
  ]) {
    const card = p.locator('[data-hero="' + hero + '"]');
    await card.click();
    await p.locator('[data-hero="' + hero + '"][aria-pressed=true]').waitFor();
    await p.locator("#ready").click();
    await p
      .getByRole("button", { name: "Cancelar listo", exact: true })
      .waitFor();
    assert.equal(await p.locator(".match-report").count(), 0);
  }
  await a.locator("#start").click();
  await Promise.all(
    [a, b].map((p) => p.locator(".result h1").waitFor({ timeout: 65000 })),
  );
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
