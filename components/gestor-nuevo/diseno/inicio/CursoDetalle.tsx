import React from 'react';
import type { DisenoCursoMas } from '../../../../lib/diseno/inicio/shapes';
import { SIN_COLABORADORES, SIN_CONTRAPARTE, SIN_PROMESAS, colaboranLine, promesasLine } from './textos';

/**
 * «Diseño 2027», release 3: what a card of «Mis cursos» adds to release 2's: the people who collaborate (names and
 * count), the promesas by state (numbers with their state's word) and the contraparte, or the calm line that there
 * is none yet. A list of terms and their values, one row each; on a phone the term goes above its value.
 */

function Row({ term, children, testId }: { term: string; children: React.ReactNode; testId: string }) {
  return (
    <div className="flex flex-col gap-1 border-t border-gray-200 pt-3 sm:flex-row sm:gap-4" data-testid={testId}>
      <dt className="text-xs font-semibold uppercase tracking-wide text-gray-700 sm:w-32 sm:flex-none">{term}</dt>
      <dd className="min-w-0 text-sm text-gray-900">{children}</dd>
    </div>
  );
}

export default function CursoDetalle({ mas }: { mas: DisenoCursoMas }) {
  const promesas = promesasLine(mas.promesasPorEstado);
  return (
    <dl className="mt-4 space-y-3" data-testid="mis-cursos-detalle">
      <Row term="Personas" testId="mis-cursos-personas">
        {mas.colaboradoresCount > 0 ? (
          <>
            {mas.colaboradores.length > 0 ? <span className="mr-2">{mas.colaboradores.join(', ')}</span> : null}
            <span className="text-gray-700">{colaboranLine(mas.colaboradoresCount)}</span>
          </>
        ) : (
          <span className="text-gray-700">{SIN_COLABORADORES}</span>
        )}
      </Row>
      <Row term="Promesas" testId="mis-cursos-promesas">
        {promesas ?? <span className="text-gray-700">{SIN_PROMESAS}</span>}
      </Row>
      <Row term="Contraparte" testId="mis-cursos-contraparte">
        {mas.contraparteName ? (
          <span className="font-semibold">{mas.contraparteName}</span>
        ) : (
          <span className="text-gray-700">{mas.choicePending ? 'Abre el diseño para elegir tu contraparte.' : SIN_CONTRAPARTE}</span>
        )}
      </Row>
    </dl>
  );
}
