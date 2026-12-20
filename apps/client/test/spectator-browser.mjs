// Integration: fresh local PostgreSQL + shipped client + real account/spectator service.
// Without FAST_SPECTATOR_BROWSER=1 this waits for the full production 45-second delay.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import pg from "pg";
import { chromium, webkit } from "playwright-core";

const db = new URL(process.env.TEST_SPECTATOR_DATABASE);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
  !["postgres:", "postgresql:"].includes(db.protocol)
)
  throw Error("Loopback PostgreSQL test DB only.");
const admin = new pg.Pool({ connectionString: db.href });
const schema = "spectator_ui_" + randomBytes(6).toString("hex");
await admin.query("CREATE SCHEMA " + schema);
db.searchParams.set("options", "-c search_path=" + schema);
const invite = randomBytes(24).toString("base64url"),
  password = randomBytes(18).toString("hex");
const fast = process.env.FAST_SPECTATOR_BROWSER === "1";
const server = fork(new URL("../../server/src/index.ts", import.meta.url), [], {
  execArgv: fast
    ? [
        "--import",
        new URL(
          "../../server/test/fixtures/fast-spectator-clock.mjs",
          import.meta.url,
        ).href,
      ]
    : [],
  stdio: ["ignore", "inherit", "inherit", "ipc"],
  env: {
    ...process.env,
    PORT: "0",
    HOST: "127.0.0.1",
    DATABASE_URL: db.href,
    ALLOW_GUEST_PLAY: "0",
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "",
    ARENA_PREVIEW_INVITE: invite,
  },
});
const deadline = setTimeout(() => server.kill("SIGKILL"), 115000);
let browser;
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
  function label(p, name) {
    return p.getByRole("button", { name, exact: true });
  }
  async function open(p) {
    await label(p, "Mi cuenta").click();
  }
  async function shut(p) {
    await label(p, "Cerrar mi cuenta").click();
  }
  async function register(alias) {
    const c = await browser.newContext({
      viewport: { width: 1060, height: 660 },
      locale: "es-ES",
    });
    const p = await c.newPage();
    p.on("pageerror", (error) => errors.push(error.message));
    p.setDefaultTimeout(11000);
    await p.goto(origin);
    await open(p);
    await label(p, "Crear cuenta").click();
    await p.locator("#account-alias").fill(alias);
    await p.locator("#account-invite").fill(invite);
    await p.locator("#account-password").fill(password);
    await p.locator("#account-repeat").fill(password);
    await p.locator('#account-auth button[type="submit"]').click();
    await p.getByText("Aún no hay partidas guardadas.").waitFor();
    return { c, p };
  }
  const pool = "qa_" + randomBytes(3).toString("hex"),
    hostAlias = pool + "_host",
    watchAlias = pool + "_grada";
  const { p: host } = await register(hostAlias),
    { p: watch, c: watchContext } = await register(watchAlias);
  await label(host, "Amigos").click();
  await host.locator("#friend-alias").fill(watchAlias);
  await host.locator("#friend-invite button").click();
  await host.getByText("Invitación enviada.").waitFor();
  await label(watch, "Amigos").click();
  await label(watch, "Aceptar").click();
  await watch.getByText("Invitación aceptada.").waitFor();
  let sockets = 0;
  watch.on("websocket", () => sockets++);
  await shut(host);
  await host.locator("[data-create]").click();
  const room = await host.locator("#copy b").textContent();
  await label(host, "Invitar espectador").click();
  await host.locator("#host-watch-friend").selectOption({ label: watchAlias });
  await host.locator(".spectator-invite form button").click();
  await host.getByText("Tu amistad la verá", { exact: false }).waitFor();
  await label(host, "Cerrar invitación").click();
  const inv = await (
    await watchContext.request.get(origin + "/api/v1/account/spectate")
  ).json();
  assert.equal(inv.invites.length, 1);
  const code = inv.invites[0].code;
  assert.notEqual(code, room);
  assert.equal(inv.invites[0].delaySeconds, 45);
  assert.equal(
    (await fetch(origin + "/api/v1/account/spectate/" + code)).status,
    401,
  );
  await label(watch, "Espectador").click();
  await label(watch, "Ver partida").click();
  await watch.getByRole("heading", { name: "Esperando la señal" }).waitFor();
  await watch.getByText("Bando Marea · 45 s de retraso").waitFor();
  const proof = process.env.ARENA_SPECTATOR_SCREENSHOTS;
  if (proof) {
    await mkdir(proof, { recursive: true });
    await watch.screenshot({ path: proof + "/grada-espera.png" });
  }
  await label(host, "Marcar listo").click();
  await label(host, "Cancelar listo").waitFor();
  const start = performance.now();
  await host.locator("#start").click();
  await host.locator("#field").waitFor();
  assert.equal(
    await watch.locator("#watch-clock").isVisible(),
    false,
    "No clock from live play before the buffer",
  );
  await watch
    .locator("#watch-clock")
    .waitFor({ timeout: fast ? 25000 : 62000 });
  if (!fast)
    assert(
      performance.now() - start >= 44_000,
      "No delayed frame was delivered before the 45 second hold",
    );
  await watch
    .locator('#watch-field[data-ready="1"]')
    .waitFor({ timeout: 25000 });
  await watch
    .locator(".unit-labels .life-tag")
    .first()
    .waitFor({ state: "attached", timeout: 25000 });
  assert(
    (await watch.locator("#watch-clock").innerText()) <=
      (await host.locator("#clock").innerText()),
  );
  const status = await (
    await watchContext.request.get(origin + "/api/v1/account/spectate/" + code)
  ).json();
  assert.equal(status.phase, "playing");
  assert.ok(status.snapshot.units.length);
  for (const u of status.snapshot.units)
    for (const key of ["gold", "cooldowns", "items", "mana", "xp"])
      assert.equal(key in u, false);
  assert.equal(
    await watch
      .locator("#skills,#store,#teamlog,[data-key],[data-reconnect]")
      .count(),
    0,
  );
  await watch.mouse.click(405, 325, { button: "right" });
  await watch.keyboard.press("Q");
  assert.equal(sockets, 0, "Spectators have no Colyseus room or battle socket");
  if (proof) {
    const shot = await watch.screenshot({
      path: proof + "/grada-con-retraso.png",
    });
    assert(
      shot.length > 75_000,
      "Actual arena terrain is rendered, not a flat loading field",
    );
  }

  await label(watch, "Salir de espectador").click();
  await open(watch);
  await label(watch, "Espectador").click();
  await label(watch, "Rechazar").click();
  await watch
    .getByText("No tienes invitaciones de espectador ahora mismo.")
    .waitFor();
  assert.equal(
    (
      await watchContext.request.get(
        origin + "/api/v1/account/spectate/" + code,
      )
    ).status(),
    404,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Espectador real: amistad, invitación, " +
      (fast ? "reloj de prueba (45 s nominales)" : "45 s reales") +
      ", 3D, sin controles/plaza/WS y retirada comprobados.",
  );
} finally {
  clearTimeout(deadline);
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const terminated = once(server, "exit");
    server.kill("SIGTERM");
    await terminated;
  }
  await admin.query("DROP SCHEMA " + schema + " CASCADE");
  await admin.end();
}
