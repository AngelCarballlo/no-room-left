/** Server-provided, already visibility-filtered combat events. No impact is inferred from aim. */
export type CombatConfirm = "collision" | "wave" | "contact" | "guard" | "hurt";

export function confirmedCue(effect: string): Exclude<CombatConfirm,"hurt"> | undefined {
  switch (effect) {
    case "roll-impact": return "collision";
    case "roll-wave": return "wave";
    case "impact": return "contact";
    case "intercept": return "guard";
  }
}

/** Audible in the immediate combat mix only; no stereo aiming or source identification. */
export function localCueGain(
  volume: number,
  observer: { x: number; z: number },
  contact: { x: number; z: number },
) {
  const d = Math.hypot(contact.x - observer.x, contact.z - observer.z);
  return Number.isFinite(volume) && volume > 0 && d < 14
    ? Math.min(volume, 1) * (d <= 5 ? 1 : (14 - d) / 9)
    : 0;
}
