// Run with TEST_COSMETIC_DATABASE pointing to a dedicated loopback PostgreSQL.
// The initial wallet credit is a test fixture, not evidence of earning rewards in a game.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import pg from "pg";
import { chromium, webkit } from "playwright-core";

const db = new URL(process.env.TEST_COSMETIC_DATABASE);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
  !["pg:", "postgres:", "postgresql:"].includes(db.protocol)
)
  throw Error("Loopback test DB only.");
const admin = new pg.Pool({ connectionString: db.href });
const schema = "cosmetic_test_" + randomBytes(6).toString("hex");
await admin.query("CREATE SCHEMA " + schema);
db.searchParams.set("options", "-c search_path=" + schema);
const invite = randomBytes(24).toString("base64url");
const server = fork(new URL("../../server/src/index.ts", import.meta.url), [], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
  execArgv: [],
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "0",
    DATABASE_URL: db.href,
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "",
    ALLOW_GUEST_PLAY: "0",
    ARENA_PREVIEW_INVITE: invite,
  },
});
let browser;
const timeout = setTimeout(() => server.kill("SIGKILL"), 85000);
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
      });
  const errors = [];
  const pass = randomBytes(18).toString("hex");
  async function register(alias) {
    const ctx = await browser.newContext({
        viewport: { width: 1250, height: 840 },
      }),
      page = await ctx.newPage();
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(13000);
    await page.goto(origin);
    await page.getByRole("button", { name: "Mi cuenta" }).click();
    await page
      .getByRole("button", { name: "Crear cuenta", exact: true })
      .click();
    await page.locator("#account-alias").fill(alias);
    await page.locator("#account-password").fill(pass);
    await page.locator("#account-repeat").fill(pass);
    await page.locator("#account-invite").fill(invite);
    await page.getByRole("button", { name: "Crear mi cuenta" }).click();
    await page.getByText("Aún no hay partidas guardadas.").waitFor();
    return page;
  }
  async function section(page, name) {
    await page
      .locator(".account-panel")
      .getByRole("button", { name, exact: true })
      .click();
  }
  const me = "qa_rueda_" + randomBytes(3).toString("hex"),
    other = "qa_campanero_" + randomBytes(3).toString("hex");
  const a = await register(me),
    b = await register(other);
  await admin.query(
    `INSERT INTO "${schema}".arena_wallets(account_id,balance)
     SELECT id,100 FROM "${schema}".arena_accounts WHERE alias=$1
     ON CONFLICT(account_id) DO UPDATE SET balance=100`,
    [me],
  );
  await section(a, "Cosméticos");
  await a
    .locator(".cosmetic-wallet b")
    .getByText("100", { exact: true })
    .waitFor();
  assert.equal(
    await a.locator("[data-sku]").count(),
    2,
    "Only supplied assets are offered",
  );
  const historyRequested = Promise.withResolvers(),
    pendingHistory = Promise.withResolvers();
  await a.route(
    "**/api/v1/account/matches",
    async (route) => {
      historyRequested.resolve();
      await pendingHistory.promise;
      await route.fulfill({
        status: 503,
        json: { error: "accounts_unavailable" },
      });
    },
    { times: 1 },
  );
  await section(a, "Historial");
  await historyRequested.promise;
  await section(a, "Cosméticos");
  await a.locator(".cosmetic-wallet").waitFor();
  const oldHistory = a.waitForResponse(
    (r) => r.url().endsWith("/matches") && r.status() === 503,
  );
  pendingHistory.resolve();
  await oldHistory;
  await a.evaluate(() => new Promise((r) => setTimeout(r, 120)));
  assert.equal(
    await a.locator("#account-notice").isVisible(),
    false,
    "Late History failure cannot overwrite the shop view",
  );
  const wheel = a.locator('[data-sku="seal-saltwheel"]');
  const bell = a.locator('[data-sku="seal-campanero"]');
  await bell.getByRole("button", { name: "Regalar" }).click();
  await a
    .getByText("No tienes amistades aceptadas a las que regalar.")
    .waitFor();
  await section(a, "Amigos");
  await a.locator("#friend-alias").fill(other);
  await a.locator("#friend-invite button").click();
  await a.getByText("Invitación enviada.").waitFor();
  await section(b, "Amigos");
  await b.getByRole("button", { name: "Aceptar" }).click();
  await b.getByText("Invitación aceptada.").waitFor();
  await section(a, "Cosméticos");
  // Forward the first request to the actual game server, then lose only its response.
  // This verifies the UI retries with the same key and the wallet is not charged twice.
  const keys = [];
  await a.route("**/api/v1/account/shop/purchase", async (route) => {
    const key = route.request().headers()["idempotency-key"];
    keys.push(key);
    if (keys.length === 1) {
      const res = await route.fetch();
      assert.equal(res.status(), 200);
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  await wheel.getByRole("button", { name: "Comprar", exact: true }).click();
  await a.getByRole("button", { name: "Confirmar compra" }).click();
  await a
    .getByText("Puedes reintentar la misma operación", { exact: false })
    .waitFor();
  await a.getByRole("button", { name: "Confirmar compra" }).click();
  await a.getByText("Sello añadido a tu inventario.").waitFor();
  await a
    .locator(".cosmetic-wallet b")
    .getByText("60", { exact: true })
    .waitFor();
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
  await wheel.getByRole("button", { name: "Equipar", exact: true }).click();
  await a.locator(".account-monogram img[src$='icon-saltwheel.svg']").waitFor();
  await bell.getByRole("button", { name: "Regalar" }).click();
  await a.locator("#cosmetic-friend").selectOption({ label: other });
  await a.getByRole("button", { name: "Revisar regalo" }).click();
  await a
    .locator(".cosmetic-review")
    .getByText(other, { exact: false })
    .waitFor();
  await a
    .locator(".cosmetic-review")
    .getByText("50 Marcas", { exact: false })
    .waitFor();
  await a.getByRole("button", { name: "Confirmar regalo" }).click();
  await a.getByText("Regalo enviado.").waitFor();
  await a
    .locator(".cosmetic-wallet b")
    .getByText("10", { exact: true })
    .waitFor();
  await a.locator(".cosmetic-ledger summary").click();
  await a
    .getByText("Regalo enviado · Sello del Campanero", { exact: true })
    .waitFor();
  await section(b, "Cosméticos");
  const recipientBell = b.locator('[data-sku="seal-campanero"]');
  await recipientBell
    .getByRole("button", { name: "Equipar", exact: true })
    .click();
  await b.locator(".account-monogram img[src$='icon-campanero.svg']").waitFor();
  const screenshot = process.env.ARENA_COSMETICS_SCREENSHOTS;
  if (screenshot) {
    await mkdir(screenshot, { recursive: true });
    await a.screenshot({ path: screenshot + "/compra-regalo-sellos.png" });
    await b.setViewportSize({ width: 390, height: 844 });
    await b.screenshot({ path: screenshot + "/sello-icono-perfil-movil.png" });
  }
  // Hold delivery of actual server responses at the fetch boundary, without replacing them.
  await b.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.shopQa = { holds: {} };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      const hold = window.shopQa.holds[url];
      const result = await real(input, init);
      if (hold) {
        hold.status = result.status;
        await new Promise((resolve) => {
          hold.release = resolve;
        });
        hold.delivered = true;
      }
      return result;
    };
  });
  await b.reload();
  await b.getByRole("button", { name: "Mi cuenta" }).click();
  await b.locator(".account-monogram img[src$='icon-campanero.svg']").waitFor();
  await b.evaluate(() => {
    window.shopQa.holds["/api/v1/account/shop"] = {};
    window.shopQa.holds["/api/v1/account/logout"] = {};
  });
  await section(b, "Cosméticos");
  await b.waitForFunction(
    () => window.shopQa.holds["/api/v1/account/shop"].status === 200,
  );
  await b.getByRole("button", { name: "Cerrar sesión" }).click();
  await b.waitForFunction(
    () => window.shopQa.holds["/api/v1/account/logout"].status === 204,
  );
  await b.evaluate(() => window.shopQa.holds["/api/v1/account/shop"].release());
  await b.waitForFunction(
    () => window.shopQa.holds["/api/v1/account/shop"].delivered === true,
  );
  await b.evaluate(() => new Promise((r) => setTimeout(r, 80)));
  assert.equal(
    await b.locator("[data-sku]").count(),
    0,
    "Late GET shop cannot redraw purchase controls during logout",
  );
  await b.evaluate(() =>
    window.shopQa.holds["/api/v1/account/logout"].release(),
  );
  await b.getByText("Sesión cerrada.", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Dos sellos reales: compra, reintento sin doble cargo, regalo, equipar y perfil persistente verificados.",
  );
} finally {
  clearTimeout(timeout);
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  await admin.query("DROP SCHEMA " + schema + " CASCADE");
  await admin.end();
}
