import React from 'react';
import { Badge, Button, Card, CardBody, PageHeader } from '../../ui/kit';
import type { DisenoCurso, DisenoHome } from '../../../lib/diseno/reader';
import MiInforme from './MiInforme';

/**
 * Diseño 2027, release 2: the home «Diseño 2027». Only «Mis cursos» (the courses and vías the person is a cargo
 * of) and «Mi informe 2026» (the informes of their 2026); a section with nothing is not drawn. Nothing else of the
 * component is offered until it exists. Kit pieces only, so both looks hold.
 */

export const DISENO_INICIO_CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Diseño 2027' }];

function cursosLine(count: number): string {
  return count === 1 ? '1 curso a tu cargo' : `${count} cursos a tu cargo`;
}

function Curso({ curso }: { curso: DisenoCurso }) {
  return (
    <li data-testid="mis-cursos-item">
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-gray-900">{`${curso.subjectLabel} · ${curso.year}`}</h3>
            <p className="mt-1 text-sm text-gray-700">{curso.schoolName}</p>
            <div className="mt-2">
              {curso.legadoEntregado ? (
                <Badge tone="success">Legado recibido</Badge>
              ) : (
                <Badge tone="neutral">Aún sin legado</Badge>
              )}
            </div>
          </div>
          <Button
            href={`/diseno/${curso.disenoId}`}
            variant="outline"
            size="sm"
            aria-label={`Abrir el diseño del ${curso.subjectLabel}`}
            data-testid="mis-cursos-abrir"
          >
            Abrir
          </Button>
        </CardBody>
      </Card>
    </li>
  );
}

export default function DisenoInicio({ home }: { home: DisenoHome }) {
  return (
    <div data-testid="diseno-inicio" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        eyebrow="Gestor de Cambio"
        title="Diseño 2027"
        description="El legado de los cursos que tienes a cargo en 2027 y tu informe 2026."
      />

      {home.misCursos.length > 0 ? (
        <section className="mt-8" aria-labelledby="mis-cursos-titulo" data-testid="mis-cursos">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="mis-cursos-titulo" className="text-xl font-semibold text-gray-900">
              Mis cursos
            </h2>
            <span className="text-sm text-gray-700">{cursosLine(home.misCursos.length)}</span>
          </div>
          <ul className="space-y-4">
            {home.misCursos.map((curso) => (
              <Curso key={curso.disenoId} curso={curso} />
            ))}
          </ul>
        </section>
      ) : null}

      {home.miInforme.length > 0 ? (
        <section className="mt-8" aria-labelledby="mi-informe-titulo" data-testid="mi-informe-seccion">
          <h2 id="mi-informe-titulo" className="mb-3 text-xl font-semibold text-gray-900">
            Mi informe 2026
          </h2>
          <MiInforme informes={home.miInforme} />
        </section>
      ) : null}
    </div>
  );
}
