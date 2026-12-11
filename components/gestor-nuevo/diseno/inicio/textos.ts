/**
 * «Diseño 2027», release 3: the words of the home's new parts («Esperan tu respuesta», «Donde colaboro», the
 * extras of a card of «Mis cursos»). Pure; safe in the browser. Every course name goes through the shared
 * `subjectShortLabel`; every state word comes from the shared `promesaStateInfo`, so a state is always said in
 * words, never by colour alone.
 */
import {
  promesaStateInfo,
  subjectShortLabel,
  type PromesaState,
} from '../../../../lib/diseno/shared';
import type { PromesasPorEstado } from '../../../../lib/diseno/inicio/shapes';

/** The plural of each state word, when the number is not 1 (the singular is the shared badge text, in small letters). */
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

function stateWord(state: PromesaState, n: number): string {
  if (n !== 1) return PLURAL[state];
  const info = promesaStateInfo(state);
  const word = info ? info.text.toLowerCase() : state;
  return state === 'cumplimiento_declarado' ? `con ${word}` : word;
}

/** The order of the line, as the picture says it: the promesas made first, the drafts last. */
const LINE_ORDER: readonly PromesaState[] = [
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

/** «1 prometida · 1 propuesta · 2 borradores» (picture 01-diseno-2027's order); null when there is none. */
export function promesasLine(porEstado: PromesasPorEstado): string | null {
  const parts = LINE_ORDER.filter((state) => (porEstado[state] ?? 0) > 0).map((state) => {
    const n = porEstado[state] as number;
    return `${n} ${stateWord(state, n)}`;
  });
  return parts.length > 0 ? parts.join(' · ') : null;
}

export const SIN_PROMESAS = 'Aún no hay promesas';

/** «3 colaboran», «1 colabora». */
export function colaboranLine(count: number): string {
  return count === 1 ? '1 colabora' : `${count} colaboran`;
}

export const SIN_COLABORADORES = 'Aún nadie colabora en este diseño';

/** PRD 3.2, the screen's words when the person a cargo has no contraparte. */
export const SIN_CONTRAPARTE = 'Tu colegio aún no te ha asignado una contraparte';

/** The course's short name («5° A»), or the vía's name as given. */
export function subjectName(label: string, kind: 'course' | 'via'): string {
  return subjectShortLabel(label, kind);
}

/** «del 5° A», «de la vía Liderazgo». */
export function delSubject(label: string, kind: 'course' | 'via'): string {
  const name = subjectName(label, kind);
  return kind === 'via' ? `de la vía ${name}` : `del ${name}`;
}

/** «para el 5° A», «para la vía Liderazgo». */
export function paraSubject(label: string, kind: 'course' | 'via'): string {
  const name = subjectName(label, kind);
  return kind === 'via' ? `para la vía ${name}` : `para el ${name}`;
}

/** «1 pendiente», «3 pendientes». */
export function pendientesLine(count: number): string {
  return count === 1 ? '1 pendiente' : `${count} pendientes`;
}

/** «1 comentario por responder», «2 comentarios por responder». */
export function comentariosLine(open: number): string {
  return open === 1 ? '1 comentario por responder' : `${open} comentarios por responder`;
}

/** «1 curso», «2 cursos» (the count beside «Donde colaboro»). */
export function cursosCount(count: number): string {
  return count === 1 ? '1 curso' : `${count} cursos`;
}
