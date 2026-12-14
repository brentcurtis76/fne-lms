/**
 * «Diseño 2027», releases 3 and 4: the words of the home's new parts («Esperan tu respuesta», «Donde colaboro», the
 * extras of a card of «Mis cursos»). Pure; safe in the browser. Every course name goes through the shared
 * `subjectShortLabel`; every state word comes from the shared `promesaStateInfo`, so a state is always said in
 * words, never by colour alone.
 */
import {
  promesaStateInfo,
  subjectShortLabel,
  type PromesaState,
} from '../../../../lib/diseno/shared';
import type { DisenoEsperaPromesa, PromesasPorEstado } from '../../../../lib/diseno/inicio/shapes';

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

/** The three lines of one entry of «Esperan tu respuesta»: its title, what the person is asked, and since when. */
export interface EsperaWords {
  title: string;
  line: string;
  /** Null when the database gave no moment. */
  since: string | null;
}

/**
 * The words of one promesa that waits for the person, by why it waits (release 3's proposal words unchanged; release
 * 4 adds a renegotiation, a hito or the promesa declared fulfilled, a condición said not met and a reparación). No
 * level, no score and no text of a registro: only the names, the práctica and the condición the answer already gives.
 * `when` is the moment already written as a date («11 de diciembre de 2026»), or null.
 */
export function esperaWords(item: DisenoEsperaPromesa, when: string | null): EsperaWords {
  const who = item.realizadorName;
  const para = paraSubject(item.subjectLabel, item.subjectKind);
  const at = (prefix: string): string | null => (when ? `${prefix} ${when}` : null);
  switch (item.kind) {
    case 'renegociacion':
      return item.as === 'provider'
        ? {
            title: `${who} necesita algo de ti para renegociar: «${item.condicionTexto ?? ''}»`,
            line: `Es una condición de los nuevos términos de una promesa suya ${para}. Si respondes «Cuenta conmigo», ${who} podrá contar con tu aporte para cumplirla.`,
            since: at('Te lo pidió el'),
          }
        : {
            title: `${who} te propone renegociar su promesa: «${item.practicaName}»`,
            line: `Eres su contraparte ${para}. Lee los nuevos términos y la razón, y acéptalos o recházalos. Mientras tanto siguen valiendo los términos de antes.`,
            since: at('Te la envió el'),
          };
    case 'hito':
      return {
        title: `${who} declaró cumplido un hito de su promesa: «${item.practicaName}»`,
        line: `Eres su contraparte ${para}. Mira lo que hizo y declara tu satisfacción, o devuélvelo con un comentario.`,
        since: at('Lo declaró el'),
      };
    case 'alerta':
      return {
        title: `${who} te avisa que una condición aún no se cumple: «${item.condicionTexto ?? ''}»`,
        line: `Es una condición de una promesa suya ${para}. Respóndele para que sepa cómo sigue.`,
        since: at('Te avisó el'),
      };
    case 'cumplimiento':
      return {
        title: `${who} declaró cumplida su promesa: «${item.practicaName}»`,
        line: `Eres su contraparte ${para}. Mira la evidencia y declara tu satisfacción. Si lo recibido no es lo prometido, puedes abrir un reclamo: un reclamo no es una culpa.`,
        since: at('Lo declaró el'),
      };
    case 'reparacion':
      return {
        title: `${who} te propone una reparación: «${item.practicaName}»`,
        line: `Eres su contraparte ${para}. Léela y acéptala, o devuélvela con un comentario.`,
        since: at('Te la envió el'),
      };
    case 'propuesta':
    default:
      return item.as === 'provider'
        ? {
            title: `${who} necesita algo de ti: «${item.condicionTexto ?? ''}»`,
            line: `Es una condición de una promesa suya ${para}. Si respondes «Cuenta conmigo», ${who} podrá contar con tu aporte para cumplirla.`,
            since: at('Te lo pidió el'),
          }
        : {
            title: `${who} te propone una promesa: «${item.practicaName}»`,
            line: `Eres su contraparte ${para}. Léela y acéptala, o devuélvela con un comentario.`,
            since: at('Te la envió el'),
          };
  }
}
