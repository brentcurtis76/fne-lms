/**
 * «Diseño 2027», release 3: the words and addresses of the page of one diseño (`/diseno/<id>`, PRD 9 screen 2): its
 * three tabs as addresses, the main action «Hacer una promesa», and the first sentence of each promesa of the tab
 * «Promesas». Pure; safe in the browser (no server module is imported here).
 */
import { levelName, subjectShortLabel } from '../../../../lib/diseno/shared';
import type { Level, PromesaState } from '../../../../lib/diseno/shared';

/** The three tabs of the page, in their order (PRD 9 row 2). */
export type CursoVista = 'promesas' | 'legado' | 'ruta';

export const CURSO_VISTAS: readonly CursoVista[] = ['promesas', 'legado', 'ruta'];

export const VISTA_LABEL: Readonly<Record<CursoVista, string>> = {
  promesas: 'Promesas',
  legado: 'Legado',
  ruta: 'Ruta',
};

/**
 * The tab an address asks for: none (or `promesas`) is «Promesas»; `legado` and `ruta` are theirs. Anything else
 * (another word, an empty value, the key given twice) is null: the page answers it as "not found".
 */
export function parseVista(raw: unknown): CursoVista | null {
  if (raw === undefined) return 'promesas';
  return typeof raw === 'string' && (CURSO_VISTAS as readonly string[]).includes(raw) ? (raw as CursoVista) : null;
}

/** The address of a tab: «Promesas» has none of its own (`/diseno/<id>`). */
export function vistaHref(disenoId: string, vista: CursoVista): string {
  const base = `/diseno/${encodeURIComponent(disenoId)}`;
  return vista === 'promesas' ? base : `${base}?vista=${vista}`;
}

/** The form's page (release 3, part U2), for the person a cargo only. */
export function nuevaPromesaHref(disenoId: string): string {
  return `/diseno/${encodeURIComponent(disenoId)}/promesas/nueva`;
}

/** The page of one promesa. */
export function promesaHref(promesaId: string): string {
  return `/diseno/promesas/${encodeURIComponent(promesaId)}`;
}

export const HACER_PROMESA = 'Hacer una promesa';
export const TABS_LABEL = 'Secciones del diseño';
export const ASIDE_LABEL = 'Personas y conversación';
export const LISTA_LABEL = 'Promesas de este diseño';

export const VACIO_A_CARGO = {
  title: 'Aún no hay promesas',
  description: 'Cuando hagas una promesa, aparecerá aquí. Empieza con «Hacer una promesa».',
};
export const VACIO_OTROS = { title: 'No hay promesas para mostrar' };

/**
 * One promesa of the tab «Promesas», as the page keeps it: only what the row draws. The page's server copies these
 * fields from `diseno_promesas_of` (the database decides which promesas the person may read).
 */
export interface CursoPromesa {
  promesaId: string;
  state: PromesaState;
  practicaName: string;
  viaName: string | null;
  nivelPartida: Level | null;
  nivelPrometido: Level | null;
  /** YYYY-MM-DD, or null while a draft has none. */
  fecha: string | null;
  /** The database's own answer (only «Prometida» past its date). */
  plazoVencido: boolean;
}

/** The fields of one list entry this file reads (the server's list entry has more; they are not copied). */
export interface CursoPromesaSource {
  promesa_id: string;
  state: PromesaState;
  practica_name: string;
  via_name: string | null;
  nivel_partida: Level | null;
  nivel_prometido: Level | null;
  fecha: string | null;
  plazo_vencido: boolean;
}

/** Copies only what the row draws, in the database's order. */
export function cursoPromesas(list: readonly CursoPromesaSource[]): CursoPromesa[] {
  return list.map((p) => ({
    promesaId: p.promesa_id,
    state: p.state,
    practicaName: p.practica_name,
    viaName: p.via_name,
    nivelPartida: p.nivel_partida,
    nivelPrometido: p.nivel_prometido,
    fecha: p.fecha,
    plazoVencido: p.plazo_vencido,
  }));
}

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

/** «30 de noviembre de 2027» from «2027-11-30», as written (no clock, no time zone); null otherwise. */
export function diaPalabras(value: string | null): string | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${day} de ${MONTHS[month - 1]} de ${m[1]}`;
}

const FALTA = '…';

/**
 * The first sentence of a promesa (PRD 6.1), as the promesa's own page writes it: «Prometo que en la práctica X, de
 * la vía Y, en el 5° A, nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027.» A school vía says
 * «en nuestro colegio». A part a draft does not have yet shows «…». The evidence and the condiciones are read on
 * the promesa's page.
 */
export function primeraFrase(
  promesa: Pick<CursoPromesa, 'practicaName' | 'viaName' | 'nivelPartida' | 'nivelPrometido' | 'fecha'>,
  subjectLabel: string,
  subjectKind: 'course' | 'via'
): string {
  const via = promesa.viaName ? `, de la vía ${promesa.viaName}` : '';
  const donde = subjectKind === 'via' ? ', en nuestro colegio' : `, en el ${subjectShortLabel(subjectLabel, subjectKind)}`;
  const de = levelName(promesa.nivelPartida) ?? FALTA;
  const a = levelName(promesa.nivelPrometido) ?? FALTA;
  const al = diaPalabras(promesa.fecha) ?? FALTA;
  return `Prometo que en la práctica ${promesa.practicaName}${via}${donde}, nuestro nivel pasará de ${de} a ${a} al ${al}.`;
}
