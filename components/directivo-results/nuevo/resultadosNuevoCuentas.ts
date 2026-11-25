import type { CourseResult } from '../directivoResultsTypes';
import type { DirectivoResultsDecision } from '@/hooks/useDirectivoResults';

/**
 * The new look's count of the courses that meet the expectation (redesign, release GC2, gc2.md C12 and C13).
 * Today's panel counts every scored course, also a course without any completed registro (the server gives it 0
 * and «no cumple»). The new look leaves those out: a course «sin registros» is exactly the one for which today's
 * course card writes «Sin registros completados» (no area breakdown and no unavailable result). Nothing here
 * works out a level or a verdict: «cumple» is the server's `meetsExpectations`. `decide()` is not changed.
 */
export function sinRegistros(k: Pick<DirectivoResultsDecision, 'hasNoAreaBreakdown'>, c: CourseResult): boolean {
  return k.hasNoAreaBreakdown(c) && !((c.summary.unavailableResults ?? 0) > 0);
}

export interface CuentasNuevo {
  /** The scored courses that have at least one completed registro. */
  conResultado: CourseResult[];
  /** Of those, the ones the server says meet the expectation. */
  cumplen: CourseResult[];
  /** `conResultado.length - cumplen.length`. */
  enDesarrollo: number;
}

export function cuentasNuevo(k: Pick<DirectivoResultsDecision, 'scoredCourses' | 'hasNoAreaBreakdown'>): CuentasNuevo {
  const conResultado = k.scoredCourses.filter((c) => !sinRegistros(k, c));
  const cumplen = conResultado.filter((c) => c.summary.meetsExpectations);
  return { conResultado, cumplen, enDesarrollo: conResultado.length - cumplen.length };
}
