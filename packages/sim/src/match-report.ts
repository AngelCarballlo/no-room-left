import type { HeroId, Match, Snapshot, Team } from "./index.ts";

export type ScorecardLine = Readonly<{
  team: Team;
  hero: HeroId;
  level: number;
  kills: number;
  deaths: number;
  you?: true;
}>;
export type MatchReport = readonly ScorecardLine[];
export type PlayerFrame = Snapshot & { report?: MatchReport };
type ReportWithSeats = ReadonlyArray<ScorecardLine & { id: string }>;

/** The acta is final-only. It contains no motion, loadout, or hidden world information. */
export function matchReport(game: Match): ReportWithSeats | undefined {
  if (game.winner === null) return undefined;
  return game.units.flatMap((u) =>
    u.kind === "hero" && u.hero && (u.team === 0 || u.team === 1)
      ? [
          {
            id: u.id,
            team: u.team,
            hero: u.hero,
            level: u.level,
            kills: u.kills,
            deaths: u.deaths,
          },
        ]
      : [],
  );
}
/** New object so the shared fog-filtered frame remains intact for the spectator feed. */
export function playerFrame(
  frame: Snapshot,
  report?: ReportWithSeats,
  ownId?: string,
): PlayerFrame {
  if (frame.winner === null || !report) return frame;
  return {
    ...frame,
    report: report.map(({ id, ...line }) =>
      id === ownId ? { ...line, you: true } : line,
    ),
  };
}
