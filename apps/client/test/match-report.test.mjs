import test from "node:test";
import assert from "node:assert/strict";
import { matchReportMarkup } from "../src/match-report.ts";
const someone = {
  hero: "smith",
  team: 1,
  kills: 0,
  deaths: 3,
  level: 6,
};
const own = {
  you: true,
  hero: "roller",
  team: 0,
  kills: 2,
  deaths: 0,
  level: 7,
};
test("two labeled accessible team tables, with a single own row and no exposed seat ID", () => {
  const html = matchReportMarkup([someone, own], 0, 1);
  assert.equal((html.match(/<caption>/g) ?? []).length, 2);
  assert.equal((html.match(/class="match-report-you"/g) ?? []).length, 1);
  assert.match(html, /Ganador/);
  assert.match(html, /Tu bando/);
  assert.doesNotMatch(html, />Oro</);
  assert.match(html, /Asistencias no registradas/);
  assert.match(html, /<td>0<\/td><td>3<\/td><td>6<\/td>/);
  assert.doesNotMatch(html, /sensitive-seat-id/);
});
test("missing terminal report never invents a row or a zero", () => {
  const html = matchReportMarkup(undefined, 0, 1);
  assert.match(html, /No se recibió/);
  assert.doesNotMatch(html, /<tr>|<td>/);
});
