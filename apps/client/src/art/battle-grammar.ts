/** Rendering taxonomy. A cast with an aim coordinate is not necessarily a shot. */
export function battleMark(kind: string, remote = false) {
  switch (kind) {
    case "scoutQ":
    case "barrage":
      return "dart";
    case "smithQ":
    case "orb":
      return "shard";
    case "sparkQ":
    case "tideQ":
      return "bolt";
    case "boarQ":
    case "boarE":
      return "tusk";
    case "boarR":
      return "bite";
    case "rollerQ":
    case "rollerR":
      return "roll-start";
    case "roll-impact":
    case "roll-wave":
    case "impact":
    case "hero-hit":
      return "impact";
    case "basic":
      return remote ? "basic" : "melee";
    default:
      return "legacy";
  }
}
