import type { Command, Slot } from "../../../packages/sim/src/index";
type Position = { x: number; z: number };
type Unit = { id?: string; team: number; hp: number };
export function actionAt(
  me: Unit,
  p: Position,
  hit?: Unit,
  slot?: Slot,
): Command | null {
  if (me.hp <= 0 || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
  const enemy = hit && hit.team !== me.team && hit.hp > 0 ? hit.id : undefined;
  if (slot)
    return { type: "cast", slot, ...p, ...(enemy ? { target: enemy } : {}) };
  return enemy ? { type: "attack", target: enemy } : { type: "move", ...p };
}
export function roomCode(input: string) {
  const code = input.trim().toUpperCase();
  return /^[A-Z0-9_-]{4,16}$/.test(code) ? code : "";
}
export function clockText(t: number) {
  const s = Math.floor(Math.max(0, t) / 20);
  return [Math.floor(s / 60), s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function connectionUrl(
  input: string,
  location: Pick<Location, "host" | "hostname" | "protocol">,
  dev = false,
): string | null {
  if (!input) {
    if (!["http:", "https:"].includes(location.protocol)) return null;
    const host =
      dev && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
        ? location.hostname + ":2567"
        : location.host;
    return (location.protocol === "https:" ? "wss://" : "ws://") + host;
  }
  try {
    const u = new URL(input);
    if (
      !["http:", "https:", "ws:", "wss:"].includes(u.protocol) ||
      (location.protocol === "https:" &&
        ["ws:", "http:"].includes(u.protocol)) ||
      u.username ||
      u.password ||
      u.hash ||
      u.search
    )
      return null;
    return input;
  } catch {
    return null;
  }
}
export const arenaDisplay = (mode: "2v2" | "3v3") =>
  mode === "2v2" ? "Salinas de Lúa" : "El Estuario de Bronce";

// Colyseus 0.16 codes: the server positively identified a disposed room or expired reservation.
export const expiredRoom = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error.code === 4212 || error.code === 4214);
