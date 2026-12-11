import React from 'react';
import { Button, Card, CardBody } from '../../../ui/kit';
import type { DisenoDondeColaboro } from '../../../../lib/diseno/inicio/shapes';
import { SIN_PROMESAS, cursosCount, delSubject, promesasLine, subjectName } from './textos';

/**
 * «Diseño 2027», release 3: the section «Donde colaboro» of the home. The diseños of others in which the person
 * collaborates: the course, the school, the person a cargo, the promesas by state, and a link to the diseño.
 * Not drawn when there is none.
 */

function Item({ item }: { item: DisenoDondeColaboro }) {
  const title = [subjectName(item.subjectLabel, item.subjectKind), String(item.year), item.aCargoName ? `a cargo: ${item.aCargoName}` : null]
    .filter((part): part is string => part !== null)
    .join(' · ');
  return (
    <li data-testid="donde-colaboro-item">
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            <p className="mt-1 text-sm text-gray-700">{item.schoolName}</p>
            <p className="mt-1 text-sm text-gray-700">{promesasLine(item.promesasPorEstado) ?? SIN_PROMESAS}</p>
          </div>
          <div className="flex-none">
            <Button
              href={`/diseno/${item.disenoId}`}
              variant="outline"
              size="sm"
              aria-label={`Abrir el diseño ${delSubject(item.subjectLabel, item.subjectKind)}`}
              data-testid="donde-colaboro-abrir"
            >
              Abrir
            </Button>
          </div>
        </CardBody>
      </Card>
    </li>
  );
}

export default function DondeColaboro({ items }: { items: DisenoDondeColaboro[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="donde-colaboro-titulo" data-testid="donde-colaboro">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="donde-colaboro-titulo" className="text-xl font-semibold text-gray-900">
          Donde colaboro
        </h2>
        <span className="text-sm text-gray-700">{cursosCount(items.length)}</span>
      </div>
      <ul className="space-y-4">
        {items.map((item) => (
          <Item key={item.disenoId} item={item} />
        ))}
      </ul>
    </section>
  );
}
