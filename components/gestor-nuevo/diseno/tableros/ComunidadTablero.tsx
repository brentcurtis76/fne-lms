import Biblioteca from '../guias/Biblioteca';
import React from 'react';
import Link from 'next/link';
import {
  Badge,
  Card,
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
import { promesaStateInfo } from '../../../../lib/diseno/shared';
import { promesaPageHref } from '../../../../lib/diseno/promesas/client';
import type { Comunidad, ComunidadBoard, ComunidadCurso } from '../../../../lib/diseno/tableros/shapes';
import InformeCombinado, { type InformeComunidad } from './InformeCombinado';
import { SIN_PROMESAS, porEstadoLine, proximoHitoDe, subjectName } from './textos';

/**
 * Diseño 2027, release 3: «Diseño 2027 de mi comunidad» (`/diseno/comunidad`; PRD 9 screen 12, picture 11a) and its
 * tab «Informe de mi comunidad» (`?vista=informe`; picture 11b). Per community the answer gives: the courses and
 * vías of its people, each with its person a cargo, its promesas by state (from «Prometida» on: the database
 * decides) and, for each promesa the caller may read, its práctica, its state in words and its next hito as the
 * answer gives it; the práctica is a link to that promesa's page (the answer lists only promesas the caller may
 * read, with the same check as the promesa's own page). The course is a link to its diseño only where the answer
 * carries the diseño's id. The tab of
 * the informe is offered only when the answer says the caller may ask it. Nothing of release 4 is offered. Kit
 * pieces only, so both looks hold; the tables become lists on a phone.
 */

export type ComunidadVista = 'cursos' | 'informe';

export interface ComunidadTableroProps {
  board: ComunidadBoard;
  vista: ComunidadVista;
}

export const COMUNIDAD_PATH = '/diseno/comunidad';

/** The menu's id of «Diseño 2027 de mi comunidad» (`DISENO_COMUNIDAD_CHILD_ID` in the sidebar, not exported there). */
export const COMUNIDAD_CURRENT_PAGE = 'diseno-comunidad';

export function comunidadTitle(year: number): string {
  return `Diseño ${year} de mi comunidad`;
}

export function comunidadCrumbs(year: number, vista: ComunidadVista) {
  const crumbs: Array<{ label: string; href?: string }> = [{ label: 'Gestor de Cambio' }];
  if (vista === 'informe') {
    crumbs.push({ label: comunidadTitle(year), href: COMUNIDAD_PATH }, { label: 'Informe de mi comunidad' });
  } else {
    crumbs.push({ label: comunidadTitle(year) });
  }
  return crumbs;
}

/** The communities whose informe the caller may ask, in the board's order. */
export function informeComunidades(board: ComunidadBoard): InformeComunidad[] {
  return board.comunidades
    .filter((c) => c.puede_pedir_informe)
    .map((c) => ({ community_id: c.community_id, community_name: c.community_name, school_id: c.school_id }));
}

function promesasCount(comunidad: Comunidad): number {
  return comunidad.cursos.reduce(
    (sum, curso) => sum + Object.values(curso.por_estado).reduce((s, n) => s + (n ?? 0), 0),
    0
  );
}

function resumen(comunidad: Comunidad): string {
  const cursos = comunidad.cursos.length;
  const promesas = promesasCount(comunidad);
  return `${cursos === 1 ? '1 curso o vía' : `${cursos} cursos y vías`} · ${promesas === 1 ? '1 promesa' : `${promesas} promesas`}`;
}

function Curso({ curso }: { curso: ComunidadCurso }) {
  const name = subjectName(curso.subject_label, curso.subject_kind);
  const titulo = curso.subject_kind === 'via' ? `Vía ${name}` : name;
  const linea = porEstadoLine(curso.por_estado);
  return (
    <li data-testid="comunidad-curso">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h4 className="text-lg font-semibold text-gray-900">
              {curso.diseno_id ? (
                <Link
                  href={`/diseno/${encodeURIComponent(curso.diseno_id)}`}
                  className="underline underline-offset-2"
                  data-testid="comunidad-curso-enlace"
                >
                  {titulo}
                </Link>
              ) : (
                <span data-testid="comunidad-curso-nombre">{titulo}</span>
              )}
            </h4>
            <p className="text-sm text-gray-700">{curso.a_cargo_name ? `A cargo: ${curso.a_cargo_name}` : 'Sin persona a cargo'}</p>
          </div>
          <p className="text-sm text-gray-700" data-testid="comunidad-curso-estados">
            {linea ?? SIN_PROMESAS}
          </p>
        </div>
        {curso.promesas.length > 0 ? (
          <div className="px-2 pb-3 sm:px-3">
            <Table stackOnPhone aria-label={`Promesas de ${titulo}`}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Práctica</TableHeaderCell>
                  <TableHeaderCell>Estado</TableHeaderCell>
                  <TableHeaderCell>Próximo hito</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {curso.promesas.map((promesa) => {
                  const info = promesaStateInfo(promesa.state);
                  return (
                    <TableRow key={promesa.promesa_id} data-testid="comunidad-promesa">
                      <TableCell primary label="Práctica">
                        <Link
                          href={promesaPageHref(promesa.promesa_id)}
                          className="break-words underline underline-offset-2"
                          data-testid="comunidad-promesa-enlace"
                        >
                          {promesa.practica_name}
                        </Link>
                      </TableCell>
                      <TableCell label="Estado">{info ? <Badge tone={info.tone}>{info.text}</Badge> : null}</TableCell>
                      <TableCell label="Próximo hito">
                        <span data-testid="comunidad-promesa-hito">{proximoHitoDe(promesa)}</span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </Card>
    </li>
  );
}

function ComunidadSeccion({ comunidad, conColegio }: { comunidad: Comunidad; conColegio: boolean }) {
  const cursos = comunidad.cursos.filter((c) => c.subject_kind === 'course');
  const vias = comunidad.cursos.filter((c) => c.subject_kind === 'via');
  const headingId = `comunidad-${comunidad.community_id}`;
  return (
    <section className="space-y-3" aria-labelledby={headingId} data-testid="comunidad-seccion" data-comunidad={comunidad.community_id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-xl font-semibold text-gray-900">
          {conColegio ? `${comunidad.community_name} · ${comunidad.school_name}` : 'Cursos de la comunidad'}
        </h2>
        <p className="text-sm text-gray-600" data-testid="comunidad-resumen">
          {resumen(comunidad)}
        </p>
      </div>
      {comunidad.cursos.length === 0 ? (
        <EmptyState
          headingLevel={3}
          title="Aún no hay cursos en esta comunidad"
          description="Cuando las personas de la comunidad tengan un curso o una vía a cargo en el año, aparecerán aquí."
          data-testid="comunidad-vacia"
        />
      ) : (
        <>
          {cursos.length > 0 ? (
            <ul className="space-y-3">
              {cursos.map((curso, i) => (
                <Curso key={curso.diseno_id ?? `${curso.subject_label}-${i}`} curso={curso} />
              ))}
            </ul>
          ) : null}
          {vias.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-lg font-semibold text-gray-900">Vías del colegio</h3>
              <ul className="space-y-3">
                {vias.map((curso, i) => (
                  <Curso key={curso.diseno_id ?? `${curso.subject_label}-${i}`} curso={curso} />
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

export default function ComunidadTablero({ board, vista }: ComunidadTableroProps) {
  const askable = informeComunidades(board);
  const una = board.comunidades.length === 1 ? board.comunidades[0] : null;
  const variosColegios = new Set(board.comunidades.map((c) => c.school_id)).size > 1;
  const descripcion = una
    ? `${una.community_name} · ${una.school_name}`
    : 'Los cursos y las promesas de las comunidades de las que eres parte.';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6" data-testid="comunidad-tablero">
      <PageHeader eyebrow="Gestor de Cambio" title={comunidadTitle(board.year)} description={descripcion} actions={<Biblioteca />} />
      {askable.length > 0 ? (
        <TabLinks
          label="Vistas del diseño de mi comunidad"
          items={[
            { href: COMUNIDAD_PATH, label: 'Cursos y promesas', current: vista === 'cursos', 'data-testid': 'tab-cursos' },
            {
              href: `${COMUNIDAD_PATH}?vista=informe`,
              label: 'Informe de mi comunidad',
              current: vista === 'informe',
              'data-testid': 'tab-informe',
            },
          ]}
        />
      ) : null}
      {vista === 'informe' && askable.length > 0 ? (
        <InformeCombinado ambito="comunidad" boardYear={board.year} comunidades={askable} />
      ) : (
        <div className="space-y-8">
          {board.comunidades.map((comunidad) => (
            <ComunidadSeccion
              key={comunidad.community_id}
              comunidad={comunidad}
              conColegio={!una || variosColegios}
            />
          ))}
        </div>
      )}
    </div>
  );
}
