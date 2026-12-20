import type { Snapshot, ViewUnit } from "../../../packages/sim/src/index";
type Mode = "2v2" | "3v3";
export type SpectatorInvite = {
  code: string;
  mode: Mode;
  team: 0 | 1;
  delaySeconds: number;
};
export type SpectatorFrame = SpectatorInvite &
  (
    | { phase: "waiting"; snapshot?: never }
    | { phase: "playing" | "ended"; snapshot: Snapshot }
  );
const object = (o: unknown): o is Record<string, unknown> =>
  !!o && typeof o === "object" && !Array.isArray(o);
const team = (n: unknown): n is 0 | 1 => n === 0 || n === 1;
const mode = (m: unknown): m is Mode => m === "2v2" || m === "3v3";
const number = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);
const counter = (n: unknown): n is number =>
  number(n) && Number.isSafeInteger(n) && n >= 0;
const token = (t: unknown): t is string =>
  typeof t === "string" && t.length > 0 && t.length <= 100;
export const validSpectatorCode = (x: unknown): x is string =>
  typeof x === "string" && /^S-[A-Z2-9]{10}$/.test(x);
function parseInvite(x: unknown): SpectatorInvite | null {
  if (
    !object(x) ||
    !validSpectatorCode(x.code) ||
    !mode(x.mode) ||
    !team(x.team) ||
    !counter(x.delaySeconds) ||
    x.delaySeconds < 45
  )
    return null;
  return {
    code: x.code,
    mode: x.mode,
    team: x.team,
    delaySeconds: x.delaySeconds,
  };
}
export function parseSpectatorInvites(
  x: unknown,
): { invites: SpectatorInvite[] } | null {
  if (!object(x) || !Array.isArray(x.invites) || x.invites.length > 100)
    return null;
  const invites = x.invites.map(parseInvite);
  return invites.every((item): item is SpectatorInvite => item !== null)
    ? { invites }
    : null;
}
const isKind = (k: unknown): k is ViewUnit["kind"] =>
  k === "hero" ||
  k === "minion" ||
  k === "tower" ||
  k === "core" ||
  k === "neutral";
const isHero = (h: unknown): h is NonNullable<ViewUnit["hero"]> =>
  h === "roller" ||
  h === "boar" ||
  h === "scout" ||
  h === "smith" ||
  h === "tide" ||
  h === "spark";
const safeId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_!?-]{1,100}$/.test(id);
function parseUnit(x: unknown): ViewUnit | null {
  if (
    !object(x) ||
    !safeId(x.id) ||
    !isKind(x.kind) ||
    (!team(x.team) && x.team !== 2) ||
    !number(x.x) ||
    !number(x.z) ||
    !number(x.hp) ||
    !number(x.maxHp) ||
    x.maxHp <= 0 ||
    x.hp < 0 ||
    x.hp > x.maxHp ||
    (x.kind === "hero" && !isHero(x.hero))
  )
    return null;
  return {
    id: x.id,
    kind: x.kind,
    team: x.team,
    x: x.x,
    z: x.z,
    hp: x.hp,
    maxHp: x.maxHp,
    ...(isHero(x.hero) ? { hero: x.hero } : {}),
  };
}
type Effect = Snapshot["effects"][number];
function parseEffect(x: unknown): Effect | null {
  if (
    !object(x) ||
    !counter(x.id) ||
    !token(x.type) ||
    !counter(x.until) ||
    !number(x.x) ||
    !number(x.z)
  )
    return null;
  return {
    id: x.id,
    type: x.type,
    until: x.until,
    x: x.x,
    z: x.z,
    ...(number(x.toX) && number(x.toZ) ? { toX: x.toX, toZ: x.toZ } : {}),
    ...(safeId(x.actor) ? { actor: x.actor } : {}),
  };
}
function parseSnap(x: unknown, m: Mode): Snapshot | null {
  if (
    !object(x) ||
    x.mode !== m ||
    !counter(x.tick) ||
    (x.winner !== null && !team(x.winner)) ||
    !Array.isArray(x.units) ||
    x.units.length > 2000 ||
    !Array.isArray(x.effects) ||
    x.effects.length > 3000
  )
    return null;
  const units = x.units.map(parseUnit),
    effects = x.effects.map(parseEffect);
  if (
    !units.every((a): a is ViewUnit => a !== null) ||
    !effects.every((a): a is Effect => a !== null)
  )
    return null;
  return { mode: m, tick: x.tick, winner: x.winner, units, effects };
}
export function parseSpectatorFrame(x: unknown): SpectatorFrame | null {
  const invite = parseInvite(x);
  if (!invite || !object(x)) return null;
  if (x.phase === "waiting")
    return x.snapshot === undefined ? { ...invite, phase: "waiting" } : null;
  if (x.phase !== "playing" && x.phase !== "ended") return null;
  const snapshot = parseSnap(x.snapshot, invite.mode);
  if (!snapshot || (x.phase === "ended") !== (snapshot.winner !== null))
    return null;
  return { ...invite, phase: x.phase, snapshot };
}
export const newSpectatorTick = (previous: number, next: number) =>
  next > previous;
