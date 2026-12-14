import React from 'react';
import { Badge, Button, Card, CardBody, CardHeader } from '../../../ui/kit';
import type { DisenoEsperan, DisenoEsperaComentarios, DisenoEsperaPromesa } from '../../../../lib/diseno/inicio/shapes';
import { momentText } from '../archivo';
import { comentariosLine, delSubject, paraSubject, pendientesLine } from './textos';

/**
 * «Diseño 2027», release 3: the block «Esperan tu respuesta» of the home. The promesas that wait for the person
 * (as their contraparte, or as the person named in a condición), each a link to the promesa's page, where the
 * person answers; and, per diseño a cargo, the comments of others still open, a link to the diseño. Nothing is
 * answered here: the answer is given on the promesa's own page. Not drawn when there is nothing.
 */

function PromesaItem({ item }: { item: DisenoEsperaPromesa }) {
  const when = momentText(item.since);
  const provider = item.as === 'provider';
  const title = provider
    ? `${item.realizadorName} necesita algo de ti: «${item.condicionTexto ?? ''}»`
    : `${item.realizadorName} te propone una promesa: «${item.practicaName}»`;
  const line = provider
    ? `Es una condición de una promesa suya ${paraSubject(item.subjectLabel, item.subjectKind)}. Si respondes «Cuenta conmigo», ${item.realizadorName} podrá contar con tu aporte para cumplirla.`
    : `Eres su contraparte ${paraSubject(item.subjectLabel, item.subjectKind)}. Léela y acéptala, o devuélvela con un comentario.`;
  const since = when ? (provider ? `Te lo pidió el ${when}` : `Te la envió el ${when}`) : null;
  return (
    <li data-testid="esperan-promesa" className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
        <p className="mt-1 text-sm text-gray-700">{line}</p>
        {since ? <p className="mt-1 text-sm text-gray-700">{since}</p> : null}
      </div>
      <div className="flex-none">
        <Button
          href={`/diseno/promesas/${item.promesaId}`}
          variant="outline"
          size="sm"
          data-testid="esperan-promesa-abrir"
        >
          Ver y responder
        </Button>
      </div>
    </li>
  );
}

function ComentariosItem({ item }: { item: DisenoEsperaComentarios }) {
  const del = delSubject(item.subjectLabel, item.subjectKind);
  return (
    <li data-testid="esperan-comentarios" className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-gray-900">{`${comentariosLine(item.open)} en el diseño ${del}`}</h3>
        {item.schoolName ? <p className="mt-1 text-sm text-gray-700">{item.schoolName}</p> : null}
      </div>
      <div className="flex-none">
        <Button
          href={`/diseno/${item.disenoId}`}
          variant="outline"
          size="sm"
          aria-label={`Abrir el diseño ${del}`}
          data-testid="esperan-comentarios-abrir"
        >
          Abrir
        </Button>
      </div>
    </li>
  );
}

export default function EsperanTuRespuesta({ esperan }: { esperan: DisenoEsperan }) {
  const total = esperan.promesas.length + esperan.comentarios.length;
  if (total === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="esperan-titulo" data-testid="esperan">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="esperan-titulo" className="text-xl font-semibold text-gray-900">
            Esperan tu respuesta
          </h2>
          <Badge tone="warning">{pendientesLine(total)}</Badge>
        </CardHeader>
        <CardBody>
          <ul className="divide-y divide-gray-200">
            {esperan.promesas.map((item) => (
              <PromesaItem key={`${item.promesaId}-${item.as}-${item.condicionId ?? ''}`} item={item} />
            ))}
            {esperan.comentarios.map((item) => (
              <ComentariosItem key={item.disenoId} item={item} />
            ))}
          </ul>
        </CardBody>
      </Card>
    </section>
  );
}
