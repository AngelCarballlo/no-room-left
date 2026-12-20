import {
  parseSpectatorInvites,
  parseSpectatorFrame,
  validSpectatorCode,
} from "./spectator-api.ts";
import { parseReceipt, parseShop } from "./cosmetic-api.ts";
import type { CosmeticKind } from "../../../packages/cosmetics/src/index";
export type Access = {
  enabled: boolean;
  requireAccount: boolean;
  requireInvite: boolean;
};
export type Profile = { id: string; alias: string };
export type Stats = {
  played: number;
  wins: number;
  kills: number;
  deaths: number;
};
type Match = {
  id: string;
  mode: "2v2" | "3v3";
  endedAt: string;
  team: 0 | 1;
  winner: 0 | 1;
  hero: string;
  kills: number;
  deaths: number;
  seconds: number;
};
type History = { matches: Match[]; stats: Stats };
type Friends = { friends: Profile[]; incoming: Profile[]; outgoing: Profile[] };
type Ranking = { ranking: (Profile & Stats)[] };
type Fetch = typeof fetch;
class AccountError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const prefix = "/api/v1/account";
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isCount = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;
const isProfile = (v: unknown): v is Profile =>
  isObject(v) && isText(v.id) && isText(v.alias);
const isStats = (v: unknown): v is Stats =>
  isObject(v) &&
  isCount(v.played) &&
  isCount(v.wins) &&
  isCount(v.kills) &&
  isCount(v.deaths);
const isMatch = (v: unknown): v is Match =>
  isObject(v) &&
  isText(v.id) &&
  (v.mode === "2v2" || v.mode === "3v3") &&
  isText(v.endedAt) &&
  (v.team === 0 || v.team === 1) &&
  (v.winner === 0 || v.winner === 1) &&
  isText(v.hero) &&
  isCount(v.kills) &&
  isCount(v.deaths) &&
  isCount(v.seconds);
const isList = <T>(v: unknown, f: (entry: unknown) => entry is T): v is T[] =>
  Array.isArray(v) && v.every(f);
const badFormat = () => new AccountError(502, "Formato de cuentas inesperado");
export function accountApi(fetcher: Fetch = fetch) {
  async function call(
    path = "",
    body?: Record<string, string | null>,
    orderKey?: string,
    signal?: AbortSignal,
  ) {
    let r: Response;
    try {
      r = await fetcher(prefix + path, {
        method: body ? "POST" : "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
          : AbortSignal.timeout(10000),
        ...(body
          ? {
              headers: {
                "Content-Type": "application/json",
                ...(orderKey ? { "Idempotency-Key": orderKey } : {}),
              },
              body: JSON.stringify(body),
            }
          : {}),
      });
    } catch {
      throw new AccountError(503, "No se pudo contactar con cuentas");
    }
    if (!r.ok) {
      const problem: unknown = await r.json().catch(() => null);
      throw new AccountError(
        r.status,
        "Cuenta no disponible",
        isObject(problem) && isText(problem.error) ? problem.error : undefined,
      );
    }
    if (r.status === 204) return null;
    try {
      return (await r.json()) as unknown;
    } catch {
      throw badFormat();
    }
  }
  function parseProfile(x: unknown) {
    if (!isObject(x) || !isProfile(x.profile)) throw badFormat();
    return { profile: x.profile };
  }
  return {
    async shop() {
      const state = parseShop(await call("/shop"));
      if (!state) throw badFormat();
      return state;
    },
    async buyCosmetic(
      sku: string,
      orderKey: string,
      buyerId: string,
      recipientId?: string,
    ) {
      const receipt = parseReceipt(
        await call(
          "/shop/purchase",
          { sku, ...(recipientId ? { recipientId } : {}) },
          orderKey,
        ),
      );
      if (
        !receipt ||
        receipt.sku !== sku ||
        receipt.recipientId !== (recipientId ?? buyerId) ||
        receipt.kind !== (recipientId ? "gift" : "purchase")
      )
        throw badFormat();
      return receipt;
    },
    async equipCosmetic(kind: CosmeticKind, sku: string | null) {
      await call("/shop/equip", { kind, sku });
    },
    async spectatorInvites() {
      const parsed = parseSpectatorInvites(await call("/spectate"));
      if (!parsed) throw badFormat();
      return parsed;
    },
    async spectatorFrame(code: string, signal: AbortSignal) {
      if (!validSpectatorCode(code)) throw badFormat();
      const parsed = parseSpectatorFrame(
        await call("/spectate/" + code, undefined, undefined, signal),
      );
      if (!parsed || parsed.code !== code) throw badFormat();
      return parsed;
    },
    async inviteSpectator(code: string, friendId: string) {
      if (!/^[A-Z2-9]{8}$/.test(code)) throw badFormat();
      await call("/spectate/invite", { code, friendId });
    },
    async declineSpectator(code: string) {
      if (!validSpectatorCode(code)) throw badFormat();
      await call("/spectate/" + code + "/decline", {});
    },
    async access(): Promise<Access> {
      const x = await call("/access");
      if (
        !isObject(x) ||
        typeof x.enabled !== "boolean" ||
        typeof x.requireAccount !== "boolean" ||
        typeof x.requireInvite !== "boolean"
      )
        throw badFormat();
      return {
        enabled: x.enabled,
        requireAccount: x.requireAccount,
        requireInvite: x.requireInvite,
      };
    },
    async current() {
      try {
        return parseProfile(await call()).profile;
      } catch (e) {
        if (e instanceof AccountError && e.status === 401) return null;
        throw e;
      }
    },
    async register(alias: string, password: string, inviteCode?: string) {
      return parseProfile(
        await call("/register", {
          alias,
          password,
          ...(inviteCode ? { inviteCode } : {}),
        }),
      );
    },
    async login(alias: string, password: string) {
      return parseProfile(await call("/login", { alias, password }));
    },
    async logout() {
      await call("/logout", {});
    },
    async history(): Promise<History> {
      const x = await call("/matches");
      if (!isObject(x) || !isList(x.matches, isMatch) || !isStats(x.stats))
        throw badFormat();
      return { matches: x.matches, stats: x.stats };
    },
    async friends(): Promise<Friends> {
      const x = await call("/friends");
      if (
        !isObject(x) ||
        !isList(x.friends, isProfile) ||
        !isList(x.incoming, isProfile) ||
        !isList(x.outgoing, isProfile)
      )
        throw badFormat();
      return { friends: x.friends, incoming: x.incoming, outgoing: x.outgoing };
    },
    async leaderboard(): Promise<Ranking> {
      const x = await call("/leaderboard");
      if (
        !isObject(x) ||
        !Array.isArray(x.ranking) ||
        !x.ranking.every((v) => isProfile(v) && isStats(v))
      )
        throw badFormat();
      return { ranking: x.ranking };
    },
    async requestFriend(alias: string) {
      await call("/friends/request", { alias });
    },
    async acceptFriend(id: string) {
      await call("/friends/accept", { id });
    },
    async removeFriend(id: string) {
      await call("/friends/remove", { id });
    },
  };
}
export function validateAlias(input: string) {
  const alias = input.trim();
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,23}$/.test(alias) ? alias : null;
}
export function validateRegistration(password: string, repeat: string) {
  if (password.length < 12) return "Usa al menos 12 caracteres de contraseña.";
  if (new TextEncoder().encode(password).length > 72)
    return "La contraseña es demasiado larga. Usa un máximo de 72 bytes.";
  return password !== repeat ? "Las contraseñas no coinciden." : null;
}
export const accountProblem = (e: unknown) =>
  e instanceof AccountError
    ? { code: e.code, status: e.status }
    : { code: undefined, status: 503 };
export const isExpiredAccount = (e: unknown) =>
  e instanceof AccountError && e.status === 401;
export function accountError(
  error: unknown,
  operation: "auth" | "load" | "friend" = "load",
  canGuest: boolean | null = true,
) {
  const status = error instanceof AccountError ? error.status : 0;
  if (error instanceof AccountError && error.code === "invite_required")
    return "La invitación no es válida o el registro está cerrado en esta versión.";
  if (status === 401)
    return operation === "auth"
      ? "Alias o contraseña incorrectos."
      : "La sesión ha caducado. Vuelve a entrar.";
  if (status === 409)
    return operation === "auth"
      ? "Ese alias no está disponible."
      : "Ya existe una invitación o relación con ese alias.";
  if (status === 400) return "Revisa los datos y vuelve a intentarlo.";
  if (status === 429)
    return "Demasiados intentos. Espera un momento antes de repetir.";
  if (status === 404)
    return operation === "friend"
      ? "No se pudo completar esa acción. Revisa el alias o vuelve a cargar."
      : "Esta sección aún no está disponible.";
  if (status >= 500) {
    const offline = "Las cuentas no están disponibles en este momento.";
    return canGuest === true
      ? offline + " Puedes seguir jugando como invitado."
      : canGuest === false
        ? offline + " Esta versión requiere una cuenta para jugar."
        : offline;
  }
  return "No se pudo completar la acción. Vuelve a intentarlo.";
}
export function whenResolved<T>(
  promise: Promise<T>,
  ticket: number,
  current: () => number,
  apply: (value: T) => void,
  failed?: (error: unknown) => void,
) {
  return promise.then(
    (value) => {
      if (ticket === current()) apply(value);
    },
    (error) => {
      if (ticket === current()) failed?.(error);
    },
  );
}
