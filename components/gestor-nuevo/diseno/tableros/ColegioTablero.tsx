import Biblioteca from '../guias/Biblioteca';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  TabLinks,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../ui/kit';
import type { PromesaState } from '../../../../lib/diseno/shared';
import type { ColegioBoard, ColegioDiseno } from '../../../../lib/diseno/tableros/shapes';
import Contrapartes from './Contrapartes';
import InformeCombinado from './InformeCombinado';
import { LEGADO_BADGE, SIN_PROMESAS, STATE_ORDER, counterName, porEstadoLine, subjectName } from './textos';

/**
 * Diseño 2027, release 3: «Diseño 2027 del colegio» (`/diseno/colegio`; PRD 9 screen 13 as amended (A3), pictures
 * 12a and 12b) with its tabs as addresses (`?vista=contrapartes`, `?vista=informe`). The first tab holds what the
 * PRD's row says and the route gives: counters by state that filter the table (pressing one filters, pressing it
 * again clears; the state is said in words), and a table by course or vía with its person a cargo, the state of its
 * legado and how many promesas it has in each state (drafts as a number, never a text). Nothing of release 4 is
 * offered; the screen has no yellow button. Kit pieces only, so both looks hold; the table becomes a list on a phone.
 */

export type ColegioVista = 'cursos' | 'contrapartes' | 'informe';

export interface ColegioTableroProps {
  schoolId: number;
  schoolName: string;
  board: ColegioBoard;
  vista: ColegioVista;
}

export const COLEGIO_PATH = '/diseno/colegio';

/** The menu's id of «Diseño 2027 del colegio» (`DISENO_COLEGIO_CHILD_ID` in the sidebar, not exported there). */
export const COLEGIO_CURRENT_PAGE = 'diseno-colegio';

export function colegioTitle(year: number): string {
  return `Diseño ${year} del colegio`;
}

const VISTA_LABEL: Readonly<Record<ColegioVista, string>> = {
  cursos: 'Cursos y promesas',
  contrapartes: 'Contrapartes',
  informe: 'Informe del colegio',
};

/** The address of a tab; the school stays in it. */
export function colegioHref(schoolId: number, vista: ColegioVista): string {
  const base = `${COLEGIO_PATH}?colegio=${encodeURIComponent(String(schoolId))}`;
  return vista === 'cursos' ? base : `${base}&vista=${vista}`;
}

export function colegioCrumbs(schoolId: number, year: number, vista: ColegioVista) {
  const crumbs: Array<{ label: string; href?: string }> = [{ label: 'Gestor de Cambio' }];
  if (vista === 'cursos') {
    crumbs.push({ label: colegioTitle(year) });
  } else {
    crumbs.push({ label: colegioTitle(year), href: colegioHref(schoolId, 'cursos') }, { label: VISTA_LABEL[vista] });
  }
  return crumbs;
}

/** A counter's filter: a state, or the diseños with no promesa at all. */
export type Filtro = PromesaState | 'sin_promesas';

function hasPromesas(diseno: ColegioDiseno): boolean {
  return Object.values(diseno.por_estado).some((n) => (n ?? 0) > 0);
}

export function matches(diseno: ColegioDiseno, filtro: Filtro | null): boolean {
  if (filtro === null) return true;
  if (filtro === 'sin_promesas') return !hasPromesas(diseno);
  return (diseno.por_estado[filtro] ?? 0) > 0;
}

/** The counters: each state with at least one promesa, in the boards' order, and the diseños with none. */
export function counters(disenos: ColegioDiseno[]): Array<{ filtro: Filtro; n: number; label: string }> {
  const out: Array<{ filtro: Filtro; n: number; label: string }> = [];
  for (const state of STATE_ORDER) {
    const n = disenos.reduce((sum, d) => sum + (d.por_estado[state] ?? 0), 0);
    if (n > 0) out.push({ filtro: state, n, label: counterName(state) });
  }
  const sin = disenos.filter((d) => !hasPromesas(d)).length;
  if (sin > 0) out.push({ filtro: 'sin_promesas', n: sin, label: 'Sin promesas' });
  return out;
}

function filtroWords(filtro: Filtro): string {
  return filtro === 'sin_promesas' ? 'Sin promesas' : counterName(filtro);
}

function Cursos({ board }: { board: ColegioBoard }) {
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const lista = useMemo(() => counters(board.disenos), [board.disenos]);
  const filas = board.disenos.filter((d) => matches(d, filtro));

  if (board.disenos.length === 0) {
    return (
      <EmptyState
        headingLevel={2}
        title="Aún no hay cursos en el diseño de este colegio"
        description="Cuando el equipo directivo confirme quién está a cargo de cada curso y vía, aparecerán aquí."
        data-testid="colegio-vacio"
      />
    );
  }

  return (
    <div className="space-y-4">
      {lista.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Promesas por estado" data-testid="colegio-contadores">
          {lista.map((c) => {
            const on = filtro === c.filtro;
            return (
              <li key={c.filtro}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFiltro(on ? null : c.filtro)}
                  className={`flex w-full flex-col items-start rounded-lg border bg-white px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent ${
                    on ? 'border-gray-900' : 'border-gray-200'
                  }`}
                  data-testid="colegio-contador"
                  data-filtro={c.filtro}
                >
                  <span className="text-2xl font-semibold text-gray-900">{c.n}</span>
                  <span className="text-sm text-gray-700">{c.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {filtro ? (
        <div className="flex flex-wrap items-center gap-2" role="status" data-testid="colegio-filtro">
          <p className="text-sm text-gray-700">{`Filtrado por «${filtroWords(filtro)}»: ${filas.length} de ${board.disenos.length}.`}</p>
          <Button size="sm" variant="quiet" onClick={() => setFiltro(null)} data-testid="colegio-quitar-filtro">
            Quitar filtro
          </Button>
        </div>
      ) : null}

      <Table stackOnPhone aria-label="Cursos y vías del colegio">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Curso o vía</TableHeaderCell>
            <TableHeaderCell>A cargo</TableHeaderCell>
            <TableHeaderCell>Legado</TableHeaderCell>
            <TableHeaderCell>Promesas</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {filas.map((d) => {
            const name = subjectName(d.subject_label, d.subject_kind);
            const titulo = d.subject_kind === 'via' ? `Vía ${name}` : name;
            const legado = LEGADO_BADGE[d.legado_state];
            return (
              <TableRow key={d.diseno_id} data-testid="colegio-fila" data-diseno={d.diseno_id}>
                <TableCell primary label="Curso o vía">
                  <Link href={`/diseno/${encodeURIComponent(d.diseno_id)}`} className="font-semibold underline underline-offset-2">
                    {titulo}
                  </Link>
                </TableCell>
                <TableCell label="A cargo">{d.a_cargo_name ?? 'Sin persona a cargo'}</TableCell>
                <TableCell label="Legado">
                  <Badge tone={legado.tone}>{legado.text}</Badge>
                </TableCell>
                <TableCell label="Promesas">
                  <span data-testid="colegio-fila-promesas">{porEstadoLine(d.por_estado) ?? SIN_PROMESAS}</span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default function ColegioTablero({ schoolId, schoolName, board, vista }: ColegioTableroProps) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6" data-testid="colegio-tablero">
      <PageHeader
        eyebrow="Gestor de Cambio"
        title={colegioTitle(board.year)}
        actions={<Biblioteca />}
        description={`${schoolName} · Los cursos, las personas a cargo y sus promesas, y las vías del colegio.`}
      />
      <TabLinks
        label="Vistas del diseño del colegio"
        items={(['cursos', 'contrapartes', 'informe'] as const).map((v) => ({
          href: colegioHref(schoolId, v),
          label: VISTA_LABEL[v],
          current: vista === v,
          'data-testid': `tab-${v}`,
        }))}
      />
      {vista === 'contrapartes' ? (
        <Contrapartes schoolId={schoolId} year={board.year} />
      ) : vista === 'informe' ? (
        <InformeCombinado ambito="colegio" schoolId={schoolId} boardYear={board.year} />
      ) : (
        <Cursos board={board} />
      )}
    </div>
  );
}

/** A school the person may open, for the list «Elige un colegio». */
export interface ColegioOpcion {
  id: number;
  name: string;
}

/** For a person who oversees several switched-on schools and opened the page without naming one. */
export function ColegioElegir({ year, schools }: { year: number; schools: ColegioOpcion[] }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6" data-testid="colegio-elegir">
      <PageHeader eyebrow="Gestor de Cambio" title={colegioTitle(year)} />
      <section className="space-y-3" aria-labelledby="colegio-elegir-titulo">
        <h2 id="colegio-elegir-titulo" className="text-xl font-semibold text-gray-900">
          Elige un colegio
        </h2>
        <ul className="grid gap-2" data-testid="colegio-elegir-lista">
          {schools.map((school) => (
            <li key={school.id}>
              <Link
                href={colegioHref(school.id, 'cursos')}
                className="block rounded-lg border border-gray-200 bg-white px-4 py-3 font-semibold text-gray-900 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                data-testid="colegio-elegir-enlace"
              >
                {school.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
