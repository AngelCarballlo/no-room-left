import { IDS, type LaunchHero } from "./identity.ts";

export function resultGesture(
  self: { kind: string; team: number; hero?: string } | undefined,
  winner: 0 | 1 | null,
): LaunchHero | undefined {
  if (
    winner === null || !self || self.kind !== "hero" || self.team !== winner ||
    !IDS.includes(self.hero as LaunchHero)
  ) return undefined;
  return self.hero as LaunchHero;
}

export function gestureMarkup(id: LaunchHero, base: string) {
  const name = base + "art/result/" + id;
  return (
    '<picture class="result-gesture" aria-hidden="true">' +
    '<source media="(prefers-reduced-motion: no-preference)" srcset="' + name + '.webp">' +
    '<img src="' + name + '-still.webp" alt="" width="224" height="224" decoding="async">' +
    '</picture>'
  );
}
