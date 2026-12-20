// Run from the project root against a dedicated loopback PostgreSQL test DB:
// DATABASE_URL=postgres://... TEST_ACCOUNTS_BROWSER=1 node apps/client/test/accounts-browser.mjs
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { chromium, webkit } from "playwright-core";

const withDB = process.env.TEST_ACCOUNTS_BROWSER === "1";
const guestAllowed = !withDB || process.env.ALLOW_GUEST_BROWSER_TEST === "1";
const database = withDB ? new URL(process.env.DATABASE_URL) : undefined;
if (
  database &&
  (!["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) ||
    !["postgres:", "postgresql:"].includes(database.protocol))
) {
  throw Error(
    "Use an isolated development PostgreSQL database on loopback only.",
  );
}
const schema = "ui_test_" + randomBytes(6).toString("hex");
const admin = database && new pg.Pool({ connectionString: database.href });
if (admin && database) {
  await admin.query("CREATE SCHEMA " + schema);
  database.searchParams.set("options", "-c search_path=" + schema);
}
const invite = randomBytes(384).toString("base64url");
const server = fork(new URL("../../server/src/index.ts", import.meta.url), [], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
  execArgv: [],
  env: {
    ...process.env,
    DATABASE_URL: database?.href ?? "",
    PORT: "0",
    HOST: "127.0.0.1",
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "",
    ALLOW_GUEST_PLAY: guestAllowed ? "1" : "0",
    ARENA_PREVIEW_INVITE: withDB ? invite : "",
  },
});
const deadline = setTimeout(() => server.kill("SIGKILL"), 90_000);
let browser;
try {
  const port = await Promise.race([
    new Promise((resolve) =>
      server.on("message", (message) => {
        if (Number.isInteger(message?.port)) resolve(message.port);
      }),
    ),
    once(server, "exit").then(() => {
      throw Error("Local arena server exited before browser check");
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
  async function newPage() {
    const ctx = await browser.newContext({
        viewport: { width: 1250, height: 755 },
        locale: "es-ES",
      }),
      page = await ctx.newPage();
    page.setDefaultTimeout(13_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin);
    return { ctx, page };
  }
  async function account(page) {
    await page.getByRole("button", { name: "Mi cuenta" }).click();
    await page.locator(".account-panel[open]").waitFor();
  }
  async function section(page, name) {
    await page
      .locator(".account-panel")
      .getByRole("button", { name, exact: true })
      .click();
  }
  const { ctx, page } = await newPage();
  if (!withDB) {
    await account(page);
    await page
      .getByText("Puedes seguir jugando como invitado.", { exact: false })
      .waitFor();
    await page.getByRole("button", { name: "Seguir como invitado" }).click();
    await page.locator("[data-create]").click();
    await page.locator("#copy").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Cuenta no disponible se indica y crear sala como invitado sigue funcionando.",
    );
  } else {
    if (guestAllowed) await account(page);
    else {
      await page.locator("[data-create]").click();
      await page
        .getByText("Inicia sesión con una cuenta autorizada", { exact: false })
        .first()
        .waitFor();
      await page.locator(".account-panel[open]").waitFor();
      assert.equal(
        await page.locator("#copy").count(),
        0,
        "Guest cannot create an invite-only room",
      );
    }
    const { page: peer } = await newPage(),
      { page: outsider } = await newPage();
    const prefix = "qa_" + randomBytes(4).toString("hex");
    const us = prefix + "_a",
      them = prefix + "_b",
      third = prefix + "_c";
    const password = randomBytes(18).toString("hex");
    async function register(p, alias) {
      await p
        .getByRole("button", { name: "Crear cuenta", exact: true })
        .click();
      await p.locator("#account-alias").fill(alias);
      await p.locator("#account-password").fill(password);
      await p.locator("#account-repeat").fill(password);
      await p.locator("#account-invite").fill(invite);
      await p.getByRole("button", { name: "Crear mi cuenta" }).click();
      await p
        .locator(".account-profile")
        .getByText(alias, { exact: true })
        .waitFor();
      await p.getByText("Aún no hay partidas guardadas.").waitFor();
    }
    await register(page, us);
    await account(peer);
    await register(peer, them);
    await account(outsider);
    await register(outsider, third);
    assert(
      (await ctx.cookies()).some((cookie) => cookie.httpOnly),
      "Browser receives an HttpOnly credential",
    );
    await page.reload();
    await account(page);
    await page
      .locator(".account-profile")
      .getByText(us, { exact: true })
      .waitFor();
    await section(page, "Amigos");
    await page.locator("#friend-alias").fill(them);
    await page.getByRole("button", { name: "Invitar" }).click();
    await page.getByText("Invitación enviada.").waitFor();
    await section(page, "Clasificación");
    await page.getByRole("row").nth(1).waitFor();
    assert.equal(
      await page.getByRole("row").count(),
      2,
      "Pending requests are not visible in private ranking",
    );
    await section(peer, "Amigos");
    await peer.getByRole("button", { name: "Aceptar" }).click();
    await peer.getByText("Invitación aceptada.").waitFor();
    await section(page, "Historial");
    await section(page, "Clasificación");
    await page.getByRole("row").nth(2).waitFor();
    assert.equal(
      await page.getByRole("row").count(),
      3,
      "Only self and accepted friend appear",
    );
    assert.equal(await page.getByText(third, { exact: true }).count(), 0);
    const activated = page.getByRole("button", { name: "Amigos", exact: true });
    await activated.focus();
    await page.keyboard.press("Enter");
    await page.locator("#friend-invite").waitFor();
    assert.equal(
      await page.evaluate(() => document.activeElement?.textContent),
      "Amigos",
      "Keyboard focus stays on selected tab",
    );

    // Revoke the real browser session server-side while the private screen is still open.
    const status = await page.evaluate(
      async () =>
        (
          await fetch("/api/v1/account/logout", {
            credentials: "same-origin",
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          })
        ).status,
    );
    assert.equal(status, 204);
    await section(page, "Historial");
    await page.getByText("La sesión ha caducado. Vuelve a entrar.").waitFor();
    assert.equal(await page.locator(".account-profile").count(), 0);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "account-alias",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const path = process.env.ARENA_ACCOUNT_SCREENSHOTS;
    if (path) {
      await mkdir(path, { recursive: true });
      await page.screenshot({ path: path + "/acceso-movil-prueba.png" });
    }
    await page.locator("#account-alias").fill(us);
    await page.locator("#account-password").fill("incorrect-" + password);
    await page.getByRole("button", { name: "Entrar con mi alias" }).click();
    await page.getByText("Alias o contraseña incorrectos.").waitFor();
    await page.locator("#account-password").fill(password);
    await page.getByRole("button", { name: "Entrar con mi alias" }).click();
    await page.getByText("Aún no hay partidas guardadas.").waitFor();
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "account-section",
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    if (path)
      await page.screenshot({ path: path + "/historial-movil-prueba.png" });

    if (guestAllowed) {
      await page.getByRole("button", { name: "Cerrar sesión" }).click();
      await page
        .getByText("Sesión cerrada. Puedes seguir jugando como invitado.")
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        "account-alias",
      );
      assert(
        !(await ctx.cookies()).some((cookie) => cookie.httpOnly),
        "Logout removes the session cookie",
      );
    }
    await page.getByRole("button", { name: "Cerrar mi cuenta" }).click();
    await page.locator("[data-create]").click();
    await page.locator("#copy").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Registro, sesión y caducidad, amistad, clasificación privada, foco, móvil y sala comprobados en navegador.",
    );
  }
} finally {
  clearTimeout(deadline);
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  if (admin) {
    await admin.query("DROP SCHEMA " + schema + " CASCADE");
    await admin.end();
  }
}
