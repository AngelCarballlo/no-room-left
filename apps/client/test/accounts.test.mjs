import test from "node:test";
import assert from "node:assert/strict";
import {
  accountApi,
  validateAlias,
  validateRegistration,
  accountError,
  isExpiredAccount,
  whenResolved,
} from "../src/account-api.ts";

test("alias trims and excludes personal names with spaces and unexpected characters", () => {
  assert.equal(validateAlias("  zarza-27 "), "zarza-27");
  for (const bad of [
    "ab",
    "a".repeat(25),
    "Full Name",
    "-oculto",
    "<script>",
    "esto/otro",
    "Frágua",
  ])
    assert.equal(validateAlias(bad), null);
});
test("registration requires twelve characters and matching entries without trimming secrets", () => {
  assert.equal(validateRegistration("   abcdefghi", "   abcdefghi"), null);
  assert.ok(validateRegistration("abcdefghijk", "abcdefghijk"));
  assert.ok(validateRegistration("abcdefghijkl", "abcdefghijkl "));
  assert.ok(validateRegistration("á".repeat(37), "á".repeat(37)));
});
test("request is same-origin, no store, no account ID from local storage; body keeps password exact", async () => {
  const api = accountApi(async (url, init) => {
    assert.equal(url, "/api/v1/account/register");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.cache, "no-store");
    assert.deepEqual(JSON.parse(init.body), {
      alias: "sprout",
      password: "SecretOne567 ",
    });
    return Response.json(
      { profile: { id: "id", alias: "sprout" } },
      { status: 201 },
    );
  });
  assert.equal(
    (await api.register("sprout", "SecretOne567 ")).profile.alias,
    "sprout",
  );
});
test("401 account probe is guest but backend misconfiguration is explicitly unavailable", async () => {
  const guest = accountApi(async () =>
    Response.json({ error: "unauthenticated" }, { status: 401 }),
  );
  assert.equal(await guest.current(), null);
  const broken = accountApi(async () =>
    Response.json({ error: "accounts_unavailable" }, { status: 503 }),
  );
  await assert.rejects(broken.current(), (e) =>
    accountError(e).includes("invitado"),
  );
});
test("404 HTML never becomes a fake account or successful login", async () => {
  const api = accountApi(
    async () => new Response("<html></html>", { status: 404 }),
  );
  await assert.rejects(api.current(), (e) =>
    accountError(e).includes("disponible"),
  );
});
test("discard stale response after sign-out/closing view", async () => {
  let seq = 1,
    shown = "";
  const retired = whenResolved(
    Promise.resolve("old"),
    1,
    () => seq,
    (x) => (shown = x),
  );
  seq = 2;
  await retired;
  assert.equal(shown, "");
  await whenResolved(
    Promise.resolve("new"),
    2,
    () => seq,
    (x) => (shown = x),
  );
  assert.equal(shown, "new");
});
test("invite mode exposes only three flags; invitation sent only to register", async () => {
  const api = accountApi(async (url, init) => {
    if (url.endsWith("/access"))
      return Response.json({
        enabled: true,
        requireAccount: true,
        requireInvite: true,
      });
    assert.equal(url, "/api/v1/account/register");
    assert.equal(JSON.parse(init.body).inviteCode, "placeholder-only");
    return Response.json({ error: "invite_required" }, { status: 403 });
  });
  assert.deepEqual(await api.access(), {
    enabled: true,
    requireAccount: true,
    requireInvite: true,
  });
  await assert.rejects(
    api.register("sprout", "secret-12-more", "placeholder-only"),
    (e) => /registro está cerrado/.test(accountError(e, "auth")),
  );
});
test("only an HTTP 401 expires the authenticated view", async () => {
  for (const status of [401, 403, 503]) {
    const api = accountApi(async () =>
      Response.json({ error: "problem" }, { status }),
    );
    await assert.rejects(
      api.history(),
      (error) => isExpiredAccount(error) === (status === 401),
    );
  }
});
test("private mode and unknown mode never promise that guest play works", async () => {
  const api = accountApi(async () =>
    Response.json({ error: "offline" }, { status: 503 }),
  );
  await assert.rejects(
    api.logout(),
    (error) =>
      !accountError(error, "load", false).includes("invitado") &&
      !accountError(error, "load", null).includes("invitado"),
  );
});
test("purchase cannot accept the wrong SKU, recipient or kind under a valid-looking receipt", async () => {
  const api = accountApi(async () =>
    Response.json({
      sku: "different",
      kind: "gift",
      recipientId: "wrong",
      balance: 12,
    }),
  );
  await assert.rejects(
    api.buyCosmetic("seal-saltwheel", "order-key", "owner", "friend"),
    (e) => accountError(e).includes("no están disponibles"),
  );
});
