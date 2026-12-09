import { MATURITY_LEVELS } from '@/types/assessment-builder';

/**
 * The levels of the new results view (redesign, Gestor de Cambio, release GC3, part C; gc3.md D4). Only today's
 * expressions, copied from the classic results pieces, so both looks print the same number, level and name. No
 * level is taken from the server's `ModuleResult.level`, and nothing is rounded anew.
 */

/**
 * A module's or an objective's level from its score: `ModuleResultCard.tsx:43-44` and `DetailedResults.tsx:32-33`.
 * (`Math.round(score / 25)` and the first level when that index has none.)
 */
export function nivelDePuntaje(score: number) {
  const moduleLevel = Math.round(score / 25);
  const moduleLevelInfo = MATURITY_LEVELS[moduleLevel] || MATURITY_LEVELS[0];
  return moduleLevelInfo;
}

/**
 * The summary's level entry: `SummaryCards.tsx:34`. Today it only colours the summary's badge and icon; the new
 * look draws no level in colour, so the summary's mark takes `overallLevel` and `overallLevelLabel` as given and
 * this lookup is kept for the levels test, which proves both looks name the same level.
 */
export function nivelGeneral(overallLevel: number) {
  return MATURITY_LEVELS.find((l) => l.value === overallLevel);
}

/** The level of a Profundidad answer: `ModuleResultCard.tsx:23-24` (`undefined` when the value names none). */
export function nivelDeRespuesta(value: boolean | number) {
  const level = MATURITY_LEVELS.find((l) => l.value === value);
  return level;
}
