import test from "node:test";
import assert from "node:assert/strict";
import {
  assetKey,
  createOrderKeys,
  parseShop,
  cosmeticMessage,
} from "../src/cosmetic-api.ts";
const item = {
  id: "seal-saltwheel",
  kind: "icon",
  artKey: "icon-saltwheel",
  name: "Sello de la Rueda",
  description: "Original",
  price: 40,
  available: true,
};
const state = {
  coin: { id: "crest", name: "Marca de Marea" },
  balance: 40,
  catalog: [item],
  inventory: [],
  equipped: {},
  ledger: [],
};
test("only same-origin slug assets are eligible, never unavailable items or incorrect extensions", () => {
  assert.equal(assetKey(item), "icon-saltwheel");
  assert.equal(assetKey({ ...item, available: false }), null);
  assert.equal(
    assetKey({ ...item, artKey: "https://example.com/payload" }),
    null,
  );
  assert.equal(assetKey({ ...item, artKey: "../secret" }), null);
});
test("order retries keep the key if outcome is uncertain; recipient and account scope never collide", () => {
  let n = 0;
  const keys = createOrderKeys(() => String(++n));
  assert.equal(keys.for("player", "item"), "1");
  assert.equal(keys.for("player", "item"), "1");
  assert.equal(keys.for("player", "item", "peer"), "2");
  assert.equal(keys.for("peer", "item"), "3");
  keys.finish("player", "item");
  assert.equal(keys.for("player", "item"), "4");
});
test("server state is decoded without filling missing items or inventing a zero balance", () => {
  assert.deepEqual(parseShop(state), state);
  assert.equal(parseShop({ ...state, balance: undefined }), null);
  assert.equal(
    parseShop({ ...state, catalog: [{ ...item, price: -3 }] }),
    null,
  );
  assert.equal(parseShop({ ...state, equipped: { icon: null } }), null);
});
test("failed actions distinguish already owned, friends required and unknown outcome", () => {
  assert.match(cosmeticMessage("already-owned", 409), /inventario/);
  assert.match(
    cosmeticMessage("friendship-required", 403),
    /amistades aceptadas/,
  );
  assert.match(cosmeticMessage(undefined, 503), /misma operación/);
});
