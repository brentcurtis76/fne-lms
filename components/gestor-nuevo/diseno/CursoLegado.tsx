import React from 'react';
import { Card, CardBody, EmptyState, PageHeader, Tab, TabList, TabPanel, Tabs } from '../../ui/kit';
import type { DisenoLegado, DisenoPage } from '../../../lib/diseno/reader';
import { dayText, joinNames, momentText } from './archivo';
import VisorPdf from './visor';

/**
 * Diseño 2027, release 2: the page of one course's diseño with its one tab, «Legado». Either «Este curso aún no
 * tiene legado» or the inherited informe, read inside the page, with «Descargar». Kit pieces only, so both looks
 * hold.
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

function Legado({ legado, subjectKind }: { legado: DisenoLegado; subjectKind: DisenoPage['subjectKind'] }) {
  const written = dayText(legado.writtenOn);
  const delivered = momentText(legado.deliveredAt);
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

export default function CursoLegado({ page }: { page: DisenoPage }) {
  return (
    <div data-testid="curso" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader eyebrow={`Diseño ${page.year}`} title={page.subjectLabel} description={headerLine(page)} />
      <Tabs defaultValue="legado" className="mt-6">
        <TabList label="Secciones del diseño">
          <Tab value="legado">Legado</Tab>
        </TabList>
        <TabPanel value="legado" className="pt-4">
          {page.legado ? (
            <Legado legado={page.legado} subjectKind={page.subjectKind} />
          ) : (
            <EmptyState
              headingLevel={2}
              title="Este curso aún no tiene legado"
              description="Cuando se cargue el informe 2026 de este curso, lo leerás aquí."
              data-testid="curso-sin-legado"
            />
          )}
        </TabPanel>
      </Tabs>
    </div>
  );
}
