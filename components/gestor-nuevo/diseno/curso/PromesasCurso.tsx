import React from 'react';
import Link from 'next/link';
import { Badge, Card, CardBody, EmptyState } from '../../../ui/kit';
import { NivelMarca } from '../../NivelMarca';
import { PLAZO_VENCIDO, levelMark, promesaStateInfo } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';
import {
  LISTA_LABEL,
  VACIO_A_CARGO,
  VACIO_OTROS,
  primeraFrase,
  promesaHref,
  type CursoPromesa,
} from './textos';

/**
 * «Diseño 2027», release 3: the tab «Promesas» of one diseño (PRD 9 screen 2). The promesas the person may read, as
 * the page's server read them with the person's own session (`diseno_promesas_of`): drafts reach only the person a
 * cargo and the collaborators because the database says so; nothing is filtered here. Each row is a link to the
 * promesa's page with its first sentence, its state in words, «Plazo vencido» where the database says so, and the
 * levels the list gives with their marks. No act is offered here. None: a calm empty state.
 */

export interface PromesasCursoProps {
  promesas: CursoPromesa[];
  subjectLabel: string;
  subjectKind: 'course' | 'via';
  /** The person a cargo is pointed to «Hacer una promesa»; anybody else is promised nothing. */
  isACargo: boolean;
}

function Nivel({ level, testId }: { level: Level; testId: string }) {
  const mark = levelMark(level);
  if (!mark) return null;
  return (
    <span data-testid={testId} data-nivel={mark.level} title={mark.label}>
      <NivelMarca nivel={mark.level} nombre={mark.name} />
    </span>
  );
}

function Niveles({ partida, prometido }: { partida: Level | null; prometido: Level | null }) {
  if (partida === null && prometido === null) return null;
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="curso-promesa-niveles">
      {partida !== null ? (
        <>
          <span className={prometido !== null ? 'sr-only' : 'text-sm text-gray-600'}>Nivel de partida: </span>
          <Nivel level={partida} testId="curso-promesa-partida" />
        </>
      ) : null}
      {partida !== null && prometido !== null ? (
        <span aria-hidden="true" className="text-gray-600">
          →
        </span>
      ) : null}
      {prometido !== null ? (
        <>
          <span className={partida !== null ? 'sr-only' : 'text-sm text-gray-600'}>Nivel prometido: </span>
          <Nivel level={prometido} testId="curso-promesa-prometido" />
        </>
      ) : null}
    </span>
  );
}

function Fila({ promesa, subjectLabel, subjectKind }: { promesa: CursoPromesa; subjectLabel: string; subjectKind: 'course' | 'via' }) {
  const info = promesaStateInfo(promesa.state);
  return (
    <li className="py-4 first:pt-0 last:pb-0" data-testid="curso-promesa" data-promesa={promesa.promesaId}>
      <Link
        href={promesaHref(promesa.promesaId)}
        className="block break-words font-semibold text-gray-900 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
        data-testid="curso-promesa-enlace"
      >
        {primeraFrase(promesa, subjectLabel, subjectKind)}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {info ? (
          <Badge tone={info.tone} data-testid="curso-promesa-estado">
            {info.text}
          </Badge>
        ) : null}
        {promesa.plazoVencido ? (
          <Badge tone={PLAZO_VENCIDO.tone} data-testid="curso-promesa-plazo-vencido">
            {PLAZO_VENCIDO.text}
          </Badge>
        ) : null}
        <Niveles partida={promesa.nivelPartida} prometido={promesa.nivelPrometido} />
      </div>
    </li>
  );
}

export default function PromesasCurso({ promesas, subjectLabel, subjectKind, isACargo }: PromesasCursoProps) {
  if (promesas.length === 0) {
    return isACargo ? (
      <EmptyState
        headingLevel={2}
        title={VACIO_A_CARGO.title}
        description={VACIO_A_CARGO.description}
        data-testid="curso-promesas-vacio"
      />
    ) : (
      <EmptyState headingLevel={2} title={VACIO_OTROS.title} data-testid="curso-promesas-vacio" />
    );
  }
  return (
    <Card data-testid="curso-promesas">
      <CardBody>
        <ul className="divide-y divide-gray-200" aria-label={LISTA_LABEL} data-testid="curso-promesas-lista">
          {promesas.map((promesa) => (
            <Fila key={promesa.promesaId} promesa={promesa} subjectLabel={subjectLabel} subjectKind={subjectKind} />
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
