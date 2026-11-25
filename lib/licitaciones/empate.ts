/**
 * A tie at the top of a tender's evaluation (LIC-D16, GENERA fixes F24c).
 *
 * Brent, 20 Nov 2026: a tie at the top is broken by the commission, with NO
 * automatic winner. The commission breaks it by changing its scores or the
 * amounts; while the totals tie at the top, no provider is the winner, the Acta
 * is not generated and the tender does not move on to the award.
 *
 * Pure and dependency-free on purpose: the evaluation route, the Acta route,
 * the advance route and the evaluation screen import it.
 */

export const MENSAJE_EMPATE =
  'Hay un empate en el primer lugar de la evaluación: la comisión debe resolverlo antes de generar el Acta.';

/**
 * The ids whose total equals the highest total, when two or more do; [] otherwise.
 * Rows with a null or undefined total are ignored; an empty list gives [].
 * A tie on a lower place is no tie; a single provider is never a tie.
 */
export function empateEnPrimerLugar(
  rows: Array<{ id: string; puntaje_total: number | null | undefined }>
): string[] {
  const scored = rows.filter(
    (r): r is { id: string; puntaje_total: number } =>
      r.puntaje_total !== null && r.puntaje_total !== undefined && Number.isFinite(Number(r.puntaje_total))
  );
  if (scored.length < 2) return [];
  const top = Math.max(...scored.map(r => Number(r.puntaje_total)));
  const tied = scored.filter(r => Number(r.puntaje_total) === top).map(r => r.id);
  return tied.length >= 2 ? tied : [];
}
