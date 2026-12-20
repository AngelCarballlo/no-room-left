import {getCosmetic, plainRecord, PRICE_LIMITS, skuKey} from "./catalog.ts";
export {CATALOG, KINDS, getCosmetic, PRICE_LIMITS, validateCatalog} from "./catalog.ts";
export type {Cosmetic, CosmeticKind} from "./catalog.ts";

export const COIN = Object.freeze({ id: "crest", name: "Marca de Marea" });
export const LIMITS = Object.freeze({
  ...PRICE_LIMITS,
  maxBalance: 1_000_000,
  giftsPerDay: 5,
  rewardsPerDay: 10,
  maxMatchSeconds: 6 * 3600,
  minimumMatchSeconds: Object.freeze({ "2v2": 180, "3v3": 240 }),
  winCoins: 28,
  lossCoins: 20,
});

const isIdentifier = (v: unknown): v is string =>
  typeof v === "string" && v.trim() === v && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(v);
const isCount = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

type Refusal<C extends string> = Readonly<{ ok: false; code: C }>;
const reject = <C extends string>(code: C): Refusal<C> => ({ok:false, code});
type PurchaseFailure = "invalid-request" | "invalid-facts" | "unknown-sku" |
  "unavailable" | "friendship-required" | "gift-limit" | "already-owned" | "insufficient-funds";
export type PurchaseDecision = Refusal<PurchaseFailure> | Readonly<{
  ok:true; kind:"purchase"|"gift"; sku:string; recipientId:string; debit:number; quantity:1;
}>;
export type ShopRequest = Readonly<{ sku:string; recipientId?:string; quantity?:1 }>;
export type PurchaseFacts = Readonly<{
  actorId:string; recipientId:string; balance:number; recipientOwns:boolean;
  acceptedFriendship:boolean; giftsToday:number; available:boolean;
}>;
const requestKeys = new Set(["sku","recipientId","quantity"]);
/** Calls do not debit or grant anything; facts must come from the locked transaction. */
export function decidePurchase(request: unknown, facts: PurchaseFacts): PurchaseDecision {
  if (!plainRecord(request) || !Object.hasOwn(request,"sku") || !skuKey(request.sku) ||
    Reflect.ownKeys(request).some(k => typeof k !== "string" || !requestKeys.has(k)) ||
    (Object.hasOwn(request,"recipientId") && !isIdentifier(request.recipientId)) ||
    (Object.hasOwn(request,"quantity") && request.quantity !== 1)) return reject("invalid-request");
  if (!facts || !isIdentifier(facts.actorId) || !isIdentifier(facts.recipientId) ||
    !isCount(facts.balance,LIMITS.maxBalance) || !isCount(facts.giftsToday) ||
    !isBool(facts.recipientOwns) || !isBool(facts.acceptedFriendship) || !isBool(facts.available)) return reject("invalid-facts");
  const gift = Object.hasOwn(request,"recipientId");
  if (gift && request.recipientId === facts.actorId) return reject("invalid-request");
  if (facts.recipientId !== (gift ? request.recipientId : facts.actorId)) return reject("invalid-facts");
  const sku = getCosmetic(request.sku);
  if (!sku) return reject("unknown-sku");
  if (!facts.available) return reject("unavailable");
  if (gift && !facts.acceptedFriendship) return reject("friendship-required");
  if (gift && facts.giftsToday >= LIMITS.giftsPerDay) return reject("gift-limit");
  if (facts.recipientOwns) return reject("already-owned");
  if (facts.balance < sku.price) return reject("insufficient-funds");
  return {ok:true,kind:gift?"gift":"purchase",sku:sku.id,recipientId:facts.recipientId,debit:sku.price,quantity:1};
}

export type MatchFacts = Readonly<{
  accountId:string; matchId:string; outcome:"win"|"loss"; mode:"2v2"|"3v3";
  durationSeconds:number; humanPlayers:number; opposingHumans:number;
  participated:boolean; completed:boolean; awardsToday:number; balance:number;
}>;
export type RewardDecision = Refusal<"invalid-facts" | "ineligible-match" | "reward-limit" | "wallet-full"> |
  Readonly<{ok:true;kind:"match-reward";accountId:string;rewardKey:string;coins:number}>;
/** A deterministic proposal from an authoritative final result; persistence consumes it only once. */
export function decideMatchReward(facts: MatchFacts): RewardDecision {
  if (!facts || !isIdentifier(facts.accountId) || !isIdentifier(facts.matchId) ||
    (facts.mode !== "2v2" && facts.mode !== "3v3") ||
    (facts.outcome !== "win" && facts.outcome !== "loss") ||
    !isCount(facts.durationSeconds,LIMITS.maxMatchSeconds) ||
    !isCount(facts.awardsToday) || !isCount(facts.balance,LIMITS.maxBalance) ||
    !isBool(facts.participated) || !isBool(facts.completed)) return reject("invalid-facts");
  const side = facts.mode === "2v2" ? 2 : 3;
  if (!isCount(facts.humanPlayers,side*2) || !isCount(facts.opposingHumans,side) ||
    (facts.participated && facts.opposingHumans >= facts.humanPlayers) ||
    facts.opposingHumans > facts.humanPlayers || facts.humanPlayers - facts.opposingHumans > side) return reject("invalid-facts");
  if (!facts.participated || !facts.completed || facts.humanPlayers < 2 || facts.opposingHumans < 1 ||
    facts.durationSeconds < LIMITS.minimumMatchSeconds[facts.mode]) return reject("ineligible-match");
  if (facts.awardsToday >= LIMITS.rewardsPerDay) return reject("reward-limit");
  const coins = Math.min(LIMITS.maxBalance-facts.balance, facts.outcome==="win"?LIMITS.winCoins:LIMITS.lossCoins);
  if (coins === 0) return reject("wallet-full");
  return {ok:true,kind:"match-reward",accountId:facts.accountId,rewardKey:"match:"+facts.matchId,coins};
}
