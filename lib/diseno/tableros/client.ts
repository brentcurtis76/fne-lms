/**
 * Diseño 2027, release 3: the browser's quiet fetchers of the two boards and of the combined informe (PRD 9 screens
 * 12 and 13, PRD 7.2).
 *
 * GET `/api/diseno/comunidad`, `/api/diseno/colegio`, `/api/diseno/informe-combinado/{colegio,comunidad,comunidades}`.
 * Like `lib/diseno/contrapartes/client.ts` (whose `requestDiseno` they use) they never throw, never show a toast
 * and never log: every answer is `ok`, `not_found` (the route's one 404), `refused` (a 400 with the route's sentence)
 * or `failed`. A 200 body is kept only when it has the route's form. Only types come from the server's shapes; no
 * server module runs here.
 *
 * The combined informe is read again here as the server sends it: a row is shown with numbers only when it says
 * `protected: false` and carries five whole counts; any other row is kept as protected, with no number at all.
 *
 * The PDF of the combined informe is not fetched: `informePdfHref` gives the address of a plain link the browser
 * follows.
 */
import { isRow, requestDiseno, type DisenoClientResult } from '../contrapartes/client';
import type {
  ColegioBoard,
  CombinedCommunities,
  CombinedCommunity,
  CombinedInforme,
  CombinedPractica,
  ComunidadBoard,
  PorNivel,
} from './shapes';

export type { DisenoClientResult };

function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export function comunidadBoardApi(year?: number): string {
  return `/api/diseno/comunidad${query({ year })}`;
}

export function colegioBoardApi(schoolId: number, year?: number): string {
  return `/api/diseno/colegio${query({ schoolId, year })}`;
}

export function informeColegioApi(schoolId: number, year: number): string {
  return `/api/diseno/informe-combinado/colegio${query({ schoolId, year })}`;
}

export function informeComunidadApi(schoolId: number, communityId: string, year: number): string {
  return `/api/diseno/informe-combinado/comunidad${query({ schoolId, communityId, year })}`;
}

export function informeComunidadesApi(schoolId: number): string {
  return `/api/diseno/informe-combinado/comunidades${query({ schoolId })}`;
}

/**
 * «Descargar PDF»: the address of the combined informe's PDF (another part of release 3 serves it). With a
 * community the `comunidad` scope; without, the school's.
 */
export function informePdfHref(params: { schoolId: number; communityId: string | null; year: number }): string {
  const { schoolId, communityId, year } = params;
  return communityId
    ? `/api/diseno/informe-combinado/pdf${query({ ambito: 'comunidad', schoolId, communityId, year })}`
    : `/api/diseno/informe-combinado/pdf${query({ ambito: 'colegio', schoolId, year })}`;
}

const wholeCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The community board's answer, kept only when it has its form (the route has already typed every row). */
export function comunidadBoardFromBody(body: unknown): ComunidadBoard | null {
  if (!isRow(body) || typeof body.year !== 'number' || !Array.isArray(body.comunidades)) return null;
  return body as unknown as ComunidadBoard;
}

/** The school board's answer, kept only when it has its form. */
export function colegioBoardFromBody(body: unknown): ColegioBoard | null {
  if (!isRow(body) || typeof body.school_id !== 'number' || typeof body.year !== 'number') return null;
  if (!Array.isArray(body.disenos)) return null;
  return body as unknown as ColegioBoard;
}

function readPractica(raw: unknown): CombinedPractica | null {
  if (!isRow(raw) || typeof raw.practica_key !== 'string' || raw.practica_key === '') return null;
  const base = {
    area: typeof raw.area === 'string' ? raw.area : '-',
    proceso_name: typeof raw.proceso_name === 'string' ? raw.proceso_name : '-',
    practica_name: typeof raw.practica_name === 'string' ? raw.practica_name : '-',
    practica_key: raw.practica_key,
  };
  const levels = raw.por_nivel;
  if (raw.protected === false && Array.isArray(levels) && levels.length === 5 && levels.every(wholeCount)) {
    return { ...base, protected: false, por_nivel: [...levels] as PorNivel };
  }
  return { ...base, protected: true };
}

/** The combined informe's answer; a row is shown with numbers only when it is plainly not protected. */
export function combinedInformeFromBody(body: unknown): CombinedInforme | null {
  if (!isRow(body) || typeof body.school_id !== 'number' || typeof body.year !== 'number') return null;
  if (!Array.isArray(body.practicas)) return null;
  return {
    school_id: body.school_id,
    community_id: typeof body.community_id === 'string' ? body.community_id : null,
    year: body.year,
    practicas: body.practicas.map(readPractica).filter((p): p is CombinedPractica => p !== null),
  };
}

function readCommunity(raw: unknown): CombinedCommunity | null {
  if (!isRow(raw) || typeof raw.community_id !== 'string' || raw.community_id === '') return null;
  return {
    community_id: raw.community_id,
    community_name: typeof raw.community_name === 'string' ? raw.community_name : '',
  };
}

/** The community filter's answer. */
export function combinedCommunitiesFromBody(body: unknown): CombinedCommunities | null {
  if (!isRow(body) || typeof body.school_id !== 'number' || !Array.isArray(body.comunidades)) return null;
  return {
    school_id: body.school_id,
    comunidades: body.comunidades.map(readCommunity).filter((c): c is CombinedCommunity => c !== null),
  };
}

/** «Diseño 2027 de mi comunidad»: the caller's communities, their courses and promesas from «Prometida» on. */
export function fetchComunidadBoard(year?: number): Promise<DisenoClientResult<ComunidadBoard>> {
  return requestDiseno(comunidadBoardApi(year), { method: 'GET' }, comunidadBoardFromBody);
}

/** «Diseño 2027 del colegio»: per diseño the numbers by state and the legado's state. */
export function fetchColegioBoard(schoolId: number, year?: number): Promise<DisenoClientResult<ColegioBoard>> {
  return requestDiseno(colegioBoardApi(schoolId, year), { method: 'GET' }, colegioBoardFromBody);
}

/** «Informe del colegio» (the whole school). `year` is the year of the registros counted. */
export function fetchInformeColegio(schoolId: number, year: number): Promise<DisenoClientResult<CombinedInforme>> {
  return requestDiseno(informeColegioApi(schoolId, year), { method: 'GET' }, combinedInformeFromBody);
}

/** «Informe de mi comunidad», or the school's informe filtered by one community. */
export function fetchInformeComunidad(
  schoolId: number,
  communityId: string,
  year: number
): Promise<DisenoClientResult<CombinedInforme>> {
  return requestDiseno(informeComunidadApi(schoolId, communityId, year), { method: 'GET' }, combinedInformeFromBody);
}

/** The communities of a school whose informe the caller may ask (the filter of «Informe del colegio»). */
export function fetchInformeComunidades(schoolId: number): Promise<DisenoClientResult<CombinedCommunities>> {
  return requestDiseno(informeComunidadesApi(schoolId), { method: 'GET' }, combinedCommunitiesFromBody);
}
