import Guia from './guias/Guia';
import React from 'react';
import { Button, Card, CardBody, EmptyState, PageHeader, TabLinks } from '../../ui/kit';
import type { DisenoLegado, DisenoPage } from '../../../lib/diseno/reader';
import { dayText, joinNames, deliveryText } from './archivo';
import VisorPdf from './visor';
import RutaCurso from './ruta/RutaCurso';
import PersonasCurso from './personas/PersonasCurso';
import Conversacion from './conversacion/Conversacion';
import PromesasCurso from './curso/PromesasCurso';
import Cierres from './legado/Cierres';
import {
  ASIDE_LABEL,
  CURSO_VISTAS,
  HACER_PROMESA,
  TABS_LABEL,
  VISTA_LABEL,
  nuevaPromesaHref,
  vistaHref,
  type CursoPromesa,
  type CursoVista,
} from './curso/textos';

/**
 * Diseño 2027: the page of one course's diseño (PRD 9 screen 2). Release 2 drew its one tab «Legado»; release 3
 * makes it the shell: release 2's header, the tabs «Promesas», «Legado» and «Ruta» as addresses (only the current
 * tab is drawn, and only it reads anything), the aside with the people, the contraparte and the course's
 * conversation (each reads its own answer and draws nothing for a person the database does not answer), and the
 * page's one yellow button «Hacer una promesa», drawn only for the person a cargo (the page's server learnt it from
 * the database with the person's own session). Kit pieces only, so both looks hold. Release 4
 * adds, below the tab «Legado»'s informe, how last year's promesas closed.
 */

export function disenoCrumbs(page: Pick<DisenoPage, 'year' | 'subjectLabel'>) {
  return [{ label: `Diseño ${page.year}` }, { label: page.subjectLabel }];
}

function headerLine(page: DisenoPage): string {
  const parts = [page.aCargoName ? `A cargo: ${page.aCargoName}` : 'Sin persona a cargo', page.schoolName].filter(Boolean);
  return parts.join(' · ');
}

/** «Lo deja Tomás Vera, a cargo del 5° A en 2026» (a vía: «Lo deja Ana Soto (Liderazgo, 2026)»). */
export function dejaLine(legado: DisenoLegado, subjectKind: DisenoPage['subjectKind']): string {
  const who = `Lo ${legado.informePersons.length > 1 ? 'dejan' : 'deja'} ${joinNames(legado.informePersons)}`;
  return subjectKind === 'course'
    ? `${who}, a cargo del ${legado.informeSubjectLabel} en ${legado.informeYear}`
    : `${who} (${legado.informeSubjectLabel}, ${legado.informeYear})`;
}

export interface LegadoLectorProps {
  legado: DisenoLegado;
  subjectKind: DisenoPage['subjectKind'];
}

/**
 * The legado's reader, as the tab «Legado» draws it (release 2): «Lo deja …», the informe's title and facts, and the
 * PDF read inside the page with «Descargar». Exported so that another screen (the form, PRD 9 row 5) can mount it.
 */
export function LegadoLector({ legado, subjectKind }: LegadoLectorProps) {
  const written = dayText(legado.writtenOn);
  const delivered = deliveryText(legado.deliveredAt);
  const facts = [
    legado.coversWholeCourse ? 'Todo el curso' : legado.viaLabels.length > 0 ? `Vías: ${legado.viaLabels.join(', ')}` : null,
    legado.authors.length > 0 ? `Escrito por ${joinNames(legado.authors)}` : null,
    written ? `Escrito el ${written}` : null,
  ].filter((part): part is string => part !== null);
  return (
    <div className="space-y-4" data-testid="curso-legado">
      <Card>
        <CardBody>
          {legado.informePersons.length > 0 ? (
            <p className="text-sm text-gray-700" data-testid="curso-legado-deja">
              {dejaLine(legado, subjectKind)}
            </p>
          ) : null}
          <h2 className="mt-1 text-lg font-semibold text-gray-900" data-testid="curso-legado-titulo">
            {legado.title}
          </h2>
          {facts.length > 0 ? <p className="mt-1 text-sm text-gray-700">{facts.join(' · ')}</p> : null}
          {delivered ? <p className="mt-1 text-sm text-gray-700">{`Entregado el ${delivered}`}</p> : null}
        </CardBody>
      </Card>
      <VisorPdf versionId={legado.versionId} title={legado.title} />
    </div>
  );
}

/**
 * The tab «Legado»: release 2's informe (or its empty state) and, from release 4, below it how last year's promesas
 * of the course closed (`legado/Cierres`, which draws nothing unless its reader returns closings, so without them
 * the tab is exactly as before).
 */
function LegadoTab({ page }: { page: DisenoPage }) {
  return (
    <>
      {page.legado ? (
        <LegadoLector legado={page.legado} subjectKind={page.subjectKind} />
      ) : (
        <EmptyState
          headingLevel={2}
          title="Este curso aún no tiene legado"
          description="Cuando se cargue el informe 2026 de este curso, lo leerás aquí."
          data-testid="curso-sin-legado"
        />
      )}
      <Cierres disenoId={page.disenoId} />
    </>
  );
}

export interface CursoLegadoProps {
  page: DisenoPage;
  vista: CursoVista;
  /** Learnt on the server from the database's answer to the person's own session; false when unsure. */
  isACargo: boolean;
  /** The signed-in person's id (their profile id), for «Salir de este curso». */
  callerPersonId: string;
  /** The tab «Promesas»'s list, read on the server; null on the other tabs. */
  promesas: CursoPromesa[] | null;
}

export default function CursoLegado({ page, vista, isACargo, callerPersonId, promesas }: CursoLegadoProps) {
  return (
    <div data-testid="curso" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        eyebrow={`Diseño ${page.year}`}
        title={page.subjectLabel}
        description={headerLine(page)}
        actions={
          isACargo ? (
            <Button variant="primary" href={nuevaPromesaHref(page.disenoId)} data-testid="curso-hacer-promesa">
              {HACER_PROMESA}
            </Button>
          ) : undefined
        }
      />
      <TabLinks
        className="mt-6"
        label={TABS_LABEL}
        data-testid="curso-tabs"
        items={CURSO_VISTAS.map((v) => ({
          href: vistaHref(page.disenoId, v),
          label: VISTA_LABEL[v],
          current: vista === v,
          'data-testid': `curso-tab-${v}`,
        }))}
      />
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <div className="min-w-0" data-testid="curso-vista" data-vista={vista}>
          {vista === 'legado' && page.subjectKind === 'course' && <Guia id="g01" />}
          {vista === 'promesas' && isACargo && <Guia id="g02" />}
          {vista === 'legado' ? (
            <LegadoTab page={page} />
          ) : vista === 'ruta' ? (
            <RutaCurso disenoId={page.disenoId} subjectLabel={page.subjectLabel} isACargo={isACargo} />
          ) : (
            <PromesasCurso
              promesas={promesas ?? []}
              subjectLabel={page.subjectLabel}
              subjectKind={page.subjectKind}
              isACargo={isACargo}
            />
          )}
        </div>
        <aside className="min-w-0 space-y-4" aria-label={ASIDE_LABEL} data-testid="curso-aside">
          <PersonasCurso
            disenoId={page.disenoId}
            subjectLabel={page.subjectLabel}
            isACargo={isACargo}
            callerPersonId={callerPersonId}
            year={page.year}
          />
          <Conversacion disenoId={page.disenoId} subjectKind={page.subjectKind} />
        </aside>
      </div>
    </div>
  );
}
