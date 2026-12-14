/**
 * «Diseño 2027», release 3: the words of the two boards, the tab «Contrapartes» and the combined informe. Pure;
 * safe in the browser. Course names go through the shared `subjectShortLabel`; state words come from the shared
 * `promesaStateInfo` (singular) or the plurals below, so a state is always said in words, never by colour alone.
 */
import {
  promesaStateInfo,
  subjectShortLabel,
  type PromesaState,
} from '../../../../lib/diseno/shared';
import type { BadgeTone } from '../../../ui/kit';
import type { LegadoState, PorEstado, ProximoHito, SubjectKind } from '../../../../lib/diseno/tableros/shapes';
import type { ContraparteHow } from '../../../../lib/diseno/contrapartes/shapes';

/** The order the boards say states in: the promesas made first, the drafts last (picture 01's order). */
export const STATE_ORDER: readonly PromesaState[] = [
  'prometida',
  'en_renegociacion',
  'cumplimiento_declarado',
  'cumplida',
  'en_reclamo',
  'cerrada_con_reparacion',
  'revocada',
  'devuelta',
  'propuesta',
  'borrador',
];

/** The word of a state when the number is not 1, in small letters. */
const PLURAL: Readonly<Record<PromesaState, string>> = {
  borrador: 'borradores',
  propuesta: 'propuestas',
  devuelta: 'devueltas',
  prometida: 'prometidas',
  en_renegociacion: 'en renegociación',
  revocada: 'revocadas',
  cumplimiento_declarado: 'con cumplimiento declarado',
  cumplida: 'cumplidas',
  en_reclamo: 'en reclamo',
  cerrada_con_reparacion: 'cerradas con reparación',
};

/** The word of a state after a number: «1 prometida», «2 borradores». */
export function stateWord(state: PromesaState, n: number): string {
  if (n !== 1) return PLURAL[state];
  const info = promesaStateInfo(state);
  const word = info ? info.text.toLowerCase() : state;
  return state === 'cumplimiento_declarado' ? `con ${word}` : word;
}

/** The counter's name: «Prometidas», «Borradores» (picture 12a's counters). */
export function counterName(state: PromesaState): string {
  const word = PLURAL[state];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** «2 prometidas · 1 revocada · 3 borradores», or null when there is none. Drafts are a number only. */
export function porEstadoLine(porEstado: PorEstado): string | null {
  const parts = STATE_ORDER.filter((state) => (porEstado[state] ?? 0) > 0).map((state) => {
    const n = porEstado[state] as number;
    return `${n} ${stateWord(state, n)}`;
  });
  return parts.length > 0 ? parts.join(' · ') : null;
}

export const SIN_PROMESAS = 'Aún no hay promesas';

/** The course's short name («5° A»), or the vía's name as given. */
export function subjectName(label: string, kind: SubjectKind): string {
  return subjectShortLabel(label, kind);
}

/** «el 5° A», «la vía Liderazgo». */
export function elSubject(label: string, kind: SubjectKind): string {
  const name = subjectName(label, kind);
  return kind === 'via' ? `la vía ${name}` : `el ${name}`;
}

/** The legado's state in the words of «Legados» (release 2). */
export const LEGADO_BADGE: Readonly<Record<LegadoState, { text: string; tone: BadgeTone }>> = {
  entregado: { text: 'Entregado', tone: 'success' },
  cargado: { text: 'Legado cargado', tone: 'neutral' },
  sin_legado: { text: 'Sin legado', tone: 'warning' },
};

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `YYYY-MM-DD` as «30 de junio de 2027»; null for anything else (no clock, no time zone). */
export function fechaLarga(iso: string | null): string | null {
  if (typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${day} de ${MONTHS[month - 1]} de ${match[1]}`;
}

/** «Hito 2 · 30 de junio de 2027», the hito's name alone, or «Sin hitos por delante». */
export function proximoHitoLine(hito: ProximoHito | null): string {
  if (!hito) return 'Sin hitos por delante';
  const fecha = fechaLarga(hito.fecha_fin);
  return fecha ? `${hito.nombre} · ${fecha}` : hito.nombre;
}

/** The boards' mark for "none" in a cell. */
export const NINGUNO = '—';

/** The column «Próximo hito» of one promesa: a revoked promesa has no next hito, so it shows the empty mark. */
export function proximoHitoDe(promesa: { state: PromesaState; proximo_hito: ProximoHito | null }): string {
  return promesa.state === 'revocada' ? NINGUNO : proximoHitoLine(promesa.proximo_hito);
}

/** «1 persona», «3 personas». */
export function personasCount(n: number): string {
  return n === 1 ? '1 persona' : `${n} personas`;
}

/** «7 registros», «1 registro». */
export function registrosCount(n: number): string {
  return n === 1 ? '1 registro' : `${n} registros`;
}

/** Picture 12b's notice, for 1 or N people a cargo with no contraparte. */
export function sinContraparteNotice(n: number): string {
  return n === 1
    ? '1 persona no puede proponer sus promesas porque no tiene contraparte.'
    : `${n} personas no pueden proponer sus promesas porque no tienen contraparte.`;
}

/** How the contraparte of a course or vía was found, in a few words. */
export const HOW_WORDS: Readonly<Record<ContraparteHow, string>> = {
  assigned: 'asignada por el equipo directivo',
  chosen: 'elegida por quien está a cargo',
  leader: 'líder de su comunidad',
  choice_pending: 'aún debe elegirla entre las y los líderes de su comunidad',
  none: 'sin contraparte',
};

/** HOW_WORDS for one row: a school vía's person a cargo chooses among the colleagues of the equipo directivo. */
export function howWords(how: ContraparteHow, kind: 'course' | 'via'): string {
  if (how === 'choice_pending' && kind === 'via') return 'aún debe elegirla entre sus colegas del equipo directivo';
  return HOW_WORDS[how];
}

/** Role names as the school knows them, for the candidates' list. */
const ROLE_WORDS: Readonly<Record<string, string>> = {
  docente: 'Docente',
  admin: 'Administración FNE',
  consultor: 'Consultoría',
  equipo_directivo: 'Equipo directivo',
  lider_generacion: 'Líder de generación',
  lider_comunidad: 'Líder de comunidad',
};

/** «Equipo directivo, Docente»; unknown roles are left out. */
export function rolesLine(roles: string[]): string {
  return roles
    .map((r) => ROLE_WORDS[r])
    .filter((r): r is string => typeof r === 'string')
    .join(', ');
}
