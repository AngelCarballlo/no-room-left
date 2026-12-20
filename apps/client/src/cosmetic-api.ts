import type {
  Cosmetic,
  CosmeticKind,
} from "../../../packages/cosmetics/src/index";
export type ShopItem = Cosmetic & { available: boolean };
export type LedgerRow = {
  kind: "match-reward" | "purchase" | "gift";
  sku: string | null;
  matchId: string | null;
  coins: number;
  createdAt: string;
};
export type ShopState = {
  coin: { id: string; name: string };
  balance: number;
  catalog: ShopItem[];
  inventory: string[];
  equipped: Partial<Record<CosmeticKind, string>>;
  ledger: LedgerRow[];
};
export type Receipt = {
  kind: "gift" | "purchase";
  sku: string;
  recipientId: string;
  balance: number;
};
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const sku = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length <= 64 &&
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v);
const count = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const kind = (v: unknown): v is CosmeticKind =>
  typeof v === "string" &&
  ["icon", "skin", "emote", "dance", "victory-effect"].includes(v);
export function assetKey(item: ShopItem | undefined) {
  return item?.available && item.kind === "icon" && sku(item.artKey)
    ? item.artKey
    : null;
}
const validItem = (v: unknown): v is ShopItem =>
  isObj(v) &&
  sku(v.id) &&
  kind(v.kind) &&
  text(v.name) &&
  text(v.description) &&
  sku(v.artKey) &&
  count(v.price) &&
  v.price > 0 &&
  typeof v.available === "boolean" &&
  (v.kind !== "skin" || text(v.hero));
const validRow = (v: unknown): v is LedgerRow =>
  isObj(v) &&
  (v.kind === "match-reward" || v.kind === "purchase" || v.kind === "gift") &&
  (v.sku === null || sku(v.sku)) &&
  (v.matchId === null || text(v.matchId)) &&
  typeof v.coins === "number" &&
  Number.isSafeInteger(v.coins) &&
  text(v.createdAt);
export function parseShop(v: unknown): ShopState | null {
  if (
    !isObj(v) ||
    !isObj(v.coin) ||
    !text(v.coin.id) ||
    !text(v.coin.name) ||
    !count(v.balance) ||
    !Array.isArray(v.catalog) ||
    !v.catalog.every(validItem) ||
    !Array.isArray(v.inventory) ||
    !v.inventory.every(sku) ||
    !isObj(v.equipped) ||
    !Object.entries(v.equipped).every(([k, s]) => kind(k) && sku(s)) ||
    !Array.isArray(v.ledger) ||
    !v.ledger.every(validRow)
  )
    return null;
  return {
    coin: { id: v.coin.id, name: v.coin.name },
    balance: v.balance,
    catalog: v.catalog,
    inventory: v.inventory,
    equipped: v.equipped,
    ledger: v.ledger,
  };
}
export function parseReceipt(v: unknown): Receipt | null {
  return isObj(v) &&
    (v.kind === "purchase" || v.kind === "gift") &&
    sku(v.sku) &&
    text(v.recipientId) &&
    count(v.balance)
    ? {
        kind: v.kind,
        sku: v.sku,
        recipientId: v.recipientId,
        balance: v.balance,
      }
    : null;
}
export function createOrderKeys(generate = () => crypto.randomUUID()) {
  const map = new Map<string, string>();
  const identity = (account: string, item: string, destination?: string) =>
    JSON.stringify([account, item, destination ?? null]);
  return {
    for(account: string, item: string, destination?: string) {
      const k = identity(account, item, destination);
      const existing = map.get(k);
      if (existing) return existing;
      const generated = generate();
      map.set(k, generated);
      return generated;
    },
    finish(account: string, item: string, destination?: string) {
      map.delete(identity(account, item, destination));
    },
  };
}
export function cosmeticMessage(code: string | undefined, status: number) {
  switch (code) {
    case "already-owned":
      return "El sello ya está en ese inventario.";
    case "insufficient-funds":
      return "No tienes suficientes Marcas de Marea.";
    case "friendship-required":
      return "Solo puedes regalar a amistades aceptadas.";
    case "gift-limit":
      return "Has alcanzado el límite de regalos de hoy.";
    case "not-owned":
      return "Ese sello no está en tu inventario.";
    case "unavailable":
    case "unknown-sku":
      return "Ese sello ya no está disponible.";
    case "idempotency-conflict":
      return "La operación no coincide con la original. Cierra y vuelve a abrir la tienda.";
  }
  if (status >= 500)
    return "No se pudo confirmar. Puedes reintentar la misma operación; no se cobrará dos veces.";
  if (status === 429) return "Espera un momento antes de repetir la operación.";
  return "No se pudo completar la operación. Revisa el inventario o inténtalo de nuevo.";
}
