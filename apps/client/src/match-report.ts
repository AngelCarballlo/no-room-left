import type {
  MatchReport,
  ScorecardLine,
} from "../../../packages/sim/src/match-report.ts";
import { TEAM, fighter, escapeText } from "./identity.ts";

const fmt = new Intl.NumberFormat("es-ES");
export function matchReportMarkup(
  report: MatchReport | undefined,
  ownTeam: 0 | 1,
  winner: 0 | 1,
) {
  if (!report?.length)
    return '<p class="match-report-missing">No se recibió el acta de ambos bandos.</p>';
  function line(r: ScorecardLine) {
    const you = r.you === true;
    return (
      "<tr" +
      (you ? ' class="match-report-you"' : "") +
      '><th scope="row">' +
      escapeText(fighter(r.hero).name) +
      (you ? ' <span class="report-you-tag">Tú</span>' : "") +
      "</th><td>" +
      fmt.format(r.kills) +
      "</td><td>" +
      fmt.format(r.deaths) +
      "</td><td>" +
      fmt.format(r.level) +
      "</td></tr>"
    );
  }
  function table(team: 0 | 1) {
    const status = team === winner ? "Ganador" : "Derrotado";
    const roster = report!.filter((r) => r.team === team);
    return (
      '<table class="report-team report-team-' +
      team +
      '"><caption><b>' +
      TEAM[team] +
      "</b><span>" +
      status +
      (team === ownTeam ? " · Tu bando" : "") +
      '</span></caption><thead><tr><th scope="col">Campeón</th><th scope="col">Bajas</th><th scope="col">Muertes</th><th scope="col">Nivel</th></tr></thead><tbody>' +
      roster.map(line).join("") +
      "</tbody></table>"
    );
  }
  return (
    '<section class="match-report" aria-label="Estadísticas finales"><div class="report-heading"><h2>Estadísticas finales</h2><span>CIERRE DE PARTIDA</span></div><div class="report-grid">' +
    table(ownTeam) +
    table(ownTeam === 0 ? 1 : 0) +
    '</div><p class="report-detail">Asistencias no registradas.</p></section>'
  );
}
