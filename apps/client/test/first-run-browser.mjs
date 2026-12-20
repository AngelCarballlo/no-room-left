// Real browser journey: start PostgreSQL on loopback and set TEST_FIRST_RUN_DATABASE.
// Set BASELINE_FIRST_RUN=1 to reproduce the pre-fix extra close + submit.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import pg from "pg";
import { chromium, webkit } from "playwright-core";

const database = new URL(process.env.TEST_FIRST_RUN_DATABASE);
if (
  !["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) ||
  !["postgres:", "postgresql:"].includes(database.protocol)
)
  throw Error("Loopback PostgreSQL test DB only.");
const admin = new pg.Pool({ connectionString: database.href });
const schema = "first_run_" + randomBytes(6).toString("hex");
await admin.query("CREATE SCHEMA " + schema);
database.searchParams.set("options", "-c search_path=" + schema);
const invite = randomBytes(24).toString("base64url"),
  password = randomBytes(18).toString("hex");
const server = fork(new URL("../../server/src/index.ts", import.meta.url), [], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
  execArgv: [],
  env: {
    ...process.env,
    DATABASE_URL: database.href,
    PORT: "0",
    HOST: "127.0.0.1",
    NODE_ENV: "development",
    PUBLIC_ORIGIN: "",
    ALLOW_GUEST_PLAY: "0",
    ARENA_PREVIEW_INVITE: invite,
  },
});
let browser;
const timer = setTimeout(() => server.kill("SIGKILL"), 100000);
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
  const executable = process.env.WEBKIT_PATH ?? process.env.CHROMIUM_PATH;
  browser = process.env.WEBKIT_PATH
    ? await webkit.launch({ executablePath: executable, headless: true })
    : await chromium.launch({
        executablePath: executable,
        headless: true,
        args: [
          "--use-gl=angle",
          "--use-angle=swiftshader",
          "--enable-unsafe-swiftshader",
        ],
      });
  const errors = [];
  function label(page, txt) {
    return page.getByRole("button", { name: txt, exact: true });
  }
  async function newPage(holdRegister = false) {
    const p = await (
      await browser.newContext({
        viewport: { width: 1110, height: 690 },
        locale: "es-ES",
      })
    ).newPage();
    p.setDefaultTimeout(11000);
    p.on("pageerror", (err) => errors.push(err.message));
    if (holdRegister)
      await p.addInitScript(() => {
        const real = window.fetch.bind(window);
        window.pendingRegistration = {};
        window.fetch = async (input, init) => {
          const result = await real(input, init);
          if (input === "/api/v1/account/register") {
            window.pendingRegistration.status = result.status;
            await new Promise((resolve) => {
              window.pendingRegistration.release = resolve;
            });
            window.pendingRegistration.delivered = true;
          }
          return result;
        };
      });
    await p.goto(origin);
    return p;
  }
  async function signup(p, alias) {
    await label(p, "Crear cuenta").click();
    await p.locator("#account-alias").fill(alias);
    await p.locator("#account-password").fill(password);
    await p.locator("#account-repeat").fill(password);
    await p.locator("#account-invite").fill(invite);
    await label(p, "Crear mi cuenta →").click();
  }
  const owner = await newPage(),
    newcomer = await newPage(),
    alias = "qa_" + randomBytes(3).toString("hex");
  await label(owner, "Mi cuenta").click();
  await signup(owner, alias + "_host");
  await owner.getByText("Aún no hay partidas guardadas.").waitFor();
  await label(owner, "Cerrar mi cuenta").click();
  await owner.locator("[data-create]").click();
  const code = (await owner.locator("#copy b").textContent()).trim();
  if (process.env.BASELINE_FIRST_RUN !== "1") {
    const pending = await newPage(true);
    let pendingJoins = 0;
    pending.on("request", (r) => {
      if (r.url().includes("/matchmake/joinById/")) pendingJoins++;
    });
    await pending.locator("#code").fill(code);
    await pending.locator("#join button").click();
    await signup(pending, alias + "_pending");
    await pending.waitForFunction(
      () => window.pendingRegistration.status === 201,
    );
    // Close and release the already-successful HTTP response in the same JavaScript turn.
    // The native close event may still be queued when the fetch promise settles.
    await pending.evaluate(() => {
      document.querySelector(".close-account").click();
      window.pendingRegistration.release();
    });
    await pending.waitForFunction(
      () => window.pendingRegistration.delivered === true,
    );
    await pending.locator(".account-panel").waitFor({ state: "detached" });
    await pending.evaluate(
      () => new Promise((resolve) => setTimeout(resolve, 150)),
    );
    assert.equal(
      pendingJoins,
      1,
      "Cancelling during an in-flight sign-in discards that room continuation",
    );
    assert.equal(await pending.locator("#ready").count(), 0);
    await label(pending, "Mi cuenta").click();
    await pending.getByText("Aún no hay partidas guardadas.").waitFor();
    assert.equal(
      pendingJoins,
      1,
      "Opening a profile after cancelled join never replays the join",
    );
    await label(pending, "Cerrar mi cuenta").click();
    const cancelled = await newPage();
    let requests = 0;
    cancelled.on("request", (r) => {
      if (r.url().includes("/matchmake/joinById/")) requests++;
    });
    await cancelled.locator("#code").fill(code);
    await cancelled.locator("#join button").click();
    await cancelled.locator(".account-panel[open]").waitFor();
    await label(cancelled, "Cerrar mi cuenta").click();
    await label(cancelled, "Mi cuenta").click();
    await signup(cancelled, alias + "_cancel");
    await cancelled.getByText("Aún no hay partidas guardadas.").waitFor();
    assert.equal(
      requests,
      1,
      "Cancelling abandons the continuation; normal signup never joins",
    );
    await label(cancelled, "Cerrar sesión").click();
    await cancelled.getByText("Sesión cerrada.", { exact: true }).waitFor();
    await label(cancelled, "Cerrar mi cuenta").click();
    await cancelled.locator("#code").fill(code);
    await cancelled.locator("#join button").click();
    await cancelled.locator("#account-alias").fill(alias + "_cancel");
    await cancelled.locator("#account-password").fill(password);
    await label(cancelled, "Entrar con mi alias →").click();
    await cancelled.locator("#ready").waitFor();
    assert.equal(
      requests,
      3,
      "Existing account resumes exactly the submitted code once after login",
    );
    await label(cancelled, "Salir").click();
  }
  let attempts = 0;
  newcomer.on("request", (r) => {
    if (r.url().includes("/matchmake/joinById/")) attempts++;
  });
  await newcomer.locator("#code").fill(code.toLowerCase());
  await newcomer.locator("#join button").click();
  await newcomer
    .getByText("Inicia sesión con una cuenta autorizada", { exact: false })
    .first()
    .waitFor();
  await signup(newcomer, alias + "_new");
  const dir = process.env.ARENA_FIRST_RUN_PROOF;
  if (dir) await mkdir(dir, { recursive: true });
  if (process.env.BASELINE_FIRST_RUN === "1") {
    await newcomer.getByText("Aún no hay partidas guardadas.").waitFor();
    assert.equal(await newcomer.locator(".account-panel[open]").count(), 1);
    assert.equal(await newcomer.locator("#ready").count(), 0);
    assert.equal(attempts, 1);
    if (dir)
      await newcomer
        .locator(".account-panel")
        .screenshot({ path: dir + "/antes-perfil-interrumpe.png" });
    await label(newcomer, "Cerrar mi cuenta").click();
    await newcomer.locator("#join button").click();
    console.log(
      "BASELINE: registro deja perfil abierto; hacen falta cerrar el perfil y reenviar la entrada.",
    );
  }
  await newcomer.locator("#ready").waitFor();
  assert.equal(
    attempts,
    2,
    "One rejected request and one authorized join, not a duplicate",
  );
  assert.equal(await newcomer.locator(".account-panel[open]").count(), 0);
  const start = performance.now();
  await newcomer.locator('[data-hero="scout"]').click();
  await newcomer.locator('[data-hero="scout"][aria-pressed=true]').waitFor();
  if (dir && process.env.BASELINE_FIRST_RUN !== "1")
    await newcomer
      .locator(".fighters")
      .screenshot({ path: dir + "/despues-seleccion-directa.png" });
  await label(newcomer, "Marcar listo").click();
  await label(newcomer, "Cancelar listo").waitFor();
  await label(owner, "Marcar listo").click();
  await label(owner, "Cancelar listo").waitFor();
  await owner.locator("#start").click();
  await newcomer.locator("#field").waitFor();
  await newcomer.locator("#vitals").getByText("Zarza").waitFor();
  await newcomer
    .locator(".unit-labels .life-tag")
    .first()
    .waitFor({ state: "attached" });
  await newcomer.mouse.click(731, 340, { button: "right" });
  await newcomer.keyboard.press("Q");
  await newcomer.waitForFunction(() =>
    Boolean(document.querySelector('[data-key="Q"] b')?.textContent),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Selección, partida 3D y habilidad Q verificada (" +
      Math.round(performance.now() - start) +
      " ms desde selección de héroe).",
  );
} finally {
  clearTimeout(timer);
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  await admin.query("DROP SCHEMA " + schema + " CASCADE");
  await admin.end();
}
