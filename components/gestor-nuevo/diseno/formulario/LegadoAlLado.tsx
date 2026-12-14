import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Card, CardBody } from '../../../ui/kit';
import { LegadoLector } from '../CursoLegado';
import type { DisenoLegado } from '../../../../lib/diseno/reader';
import { legadoHref } from './tarjetas';
import * as T from './textos';

/**
 * Diseño 2027, release 3: the legado beside the form (PRD 9 row 5; picture 04, the card under «Tu promesa»).
 *
 * On a wide screen the column beside the form holds the legado's reader (release 2's `LegadoLector`: «Lo deja …»,
 * the informe's facts and the PDF read in the page) from the start, and the column stays in view while the form
 * scrolls. On a phone the column ends the page and the reader waits behind the disclosure «Ver el legado», closed
 * at first, so the form comes first; the reader (and with it the PDF viewer, which fetches the file when it is
 * mounted) is mounted only once the disclosure is open. The link that opens the legado in another tab stays on
 * both. Without a legado: the calm sentence and no reader.
 */

/** The width from which the form and its column stand side by side (the kit's large breakpoint, 1024 px). */
export const ANCHO_QUERY = '(min-width: 1024px)';

/** True on a wide screen. False on the server and until the browser has answered, so a phone never mounts early. */
export function useAncho(query: string = ANCHO_QUERY): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    setWide(list.matches);
    const onChange = (event: MediaQueryListEvent) => setWide(event.matches);
    if (typeof list.addEventListener === 'function') {
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    }
    list.addListener(onChange);
    return () => list.removeListener(onChange);
  }, [query]);
  return wide;
}

export interface LegadoAlLadoProps {
  legado: DisenoLegado | null;
  disenoId: string;
  subject: string;
  subjectKind: 'course' | 'via';
}

export default function LegadoAlLado({ legado, disenoId, subject, subjectKind }: LegadoAlLadoProps) {
  const wide = useAncho();
  const [open, setOpen] = useState(false);
  const mounted = legado !== null && (wide || open);
  const panelId = 'legado-al-lado';
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <>
      <Card data-testid="resumen-legado">
        <CardBody className="space-y-2 px-4 py-4 sm:px-5">
          <h2 className="font-semibold uppercase tracking-wide text-gray-900">{T.LEGADO_DEL(subject, subjectKind)}</h2>
          {legado ? (
            <>
              {mounted ? null : <p className="break-words text-sm text-gray-700">{legado.title}</p>}
              <a
                className="block text-sm font-semibold underline"
                href={legadoHref(disenoId)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="legado-enlace"
              >
                {T.ABRIR_LEGADO_PESTANA}
              </a>
              <button
                type="button"
                className="flex items-center gap-1 text-sm font-semibold text-gray-900 lg:hidden"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((value) => !value)}
                data-testid="legado-ver"
              >
                <Icon aria-hidden="true" className="h-4 w-4 flex-none" />
                <span>{T.VER_LEGADO}</span>
              </button>
            </>
          ) : (
            <p className="text-sm text-gray-700" data-testid="sin-legado">
              {subjectKind === 'via' ? T.SIN_LEGADO_VIA : T.SIN_LEGADO}
            </p>
          )}
        </CardBody>
      </Card>
      {legado && mounted ? (
        <div id={panelId} className="min-w-0" data-testid="legado-lector" data-montaje={wide ? 'ancho' : 'abierto'}>
          <LegadoLector legado={legado} subjectKind={subjectKind} />
        </div>
      ) : null}
    </>
  );
}
