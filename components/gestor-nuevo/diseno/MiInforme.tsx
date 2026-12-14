import React, { useState } from 'react';
import { Button, Card, CardBody, buttonClasses } from '../../ui/kit';
import type { DisenoInforme } from '../../../lib/diseno/reader';
import { dayText, informeDownloadUrl, joinNames } from './archivo';
import VisorPdf from './visor';

/**
 * Diseño 2027, release 2: «Mi informe 2026» on the home. Each informe of the person's 2026 (the course, title,
 * authors, date written), read inside the page with «Leer» and saved with «Descargar». One open at a time.
 */
export default function MiInforme({ informes }: { informes: DisenoInforme[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="space-y-4" data-testid="mi-informe">
      {informes.map((informe) => {
        const isOpen = open === informe.versionId;
        const written = dayText(informe.writtenOn);
        const facts = [
          informe.coversWholeCourse ? 'Todo el curso' : informe.viaLabels?.length ? `Vías: ${informe.viaLabels.join(', ')}` : null,
          informe.authors.length > 0 ? `Escrito por ${joinNames(informe.authors)}` : null,
          written ? `Escrito el ${written}` : null,
        ].filter((part): part is string => part !== null);
        const viewerId = `mi-informe-visor-${informe.versionId}`;
        return (
          <li key={informe.versionId} data-testid="mi-informe-item">
            <Card>
              <CardBody>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-700">
                      {[`${informe.subjectLabel} · ${informe.year}`, informe.schoolName].filter(Boolean).join(' · ')}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-gray-900">{informe.title}</h3>
                    {facts.length > 0 ? <p className="mt-1 text-sm text-gray-700">{facts.join(' · ')}</p> : null}
                  </div>
                  <div className="flex flex-none flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? viewerId : undefined}
                      onClick={() => setOpen(isOpen ? null : informe.versionId)}
                      data-testid="mi-informe-leer"
                    >
                      {isOpen ? 'Cerrar' : 'Leer'}
                    </Button>
                    <a
                      href={informeDownloadUrl(informe.versionId)}
                      className={buttonClasses({ variant: 'quiet', size: 'sm' })}
                      data-testid="mi-informe-descargar"
                    >
                      Descargar
                    </a>
                  </div>
                </div>
                {isOpen ? (
                  <div id={viewerId} className="mt-4">
                    <VisorPdf versionId={informe.versionId} title={informe.title} withDownload={false} />
                  </div>
                ) : null}
              </CardBody>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
