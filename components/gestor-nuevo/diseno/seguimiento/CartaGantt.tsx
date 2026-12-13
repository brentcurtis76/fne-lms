import React from 'react';
import { Badge, Card, CardBody, CardHeader, CardTitle } from '../../../ui/kit';
import { chileDay, hitoStateInfo, type HitoState } from '../../../../lib/diseno/shared';
import {
  MESES_CORTOS,
  T,
  diaCorto,
  diaTexto,
  ganttBarra,
  ganttMeses,
  ganttPosicion,
  ganttRango,
  ganttTitulo,
  hitoFin,
  hitoMeses,
  hitoNumero,
  hoyEtiqueta,
} from './textos';
import type { SeguimientoHito } from './tipos';

/**
 * Diseño 2027, release 4: the «Carta Gantt» of a promesa (PRD 8.3; picture 06). The promesa's year by months, one
 * row per hito from its start month to the month of its end date with its state written on the bar (never by colour
 * alone), a standing last row «Declaración de cumplimiento, material de legado y evaluación cualitativa» as a dot at the
 * promesa's date, and a line «Hoy». Drawn by hand with the shared colour names (no chart library).
 *
 * The drawing is for the eye only (`aria-hidden`) and shows from the middle width up. The dated list of hitos is
 * always in the document: it IS the Gantt on a phone, and on a wider screen it stays for screen readers only.
 */

export interface CartaGanttProps {
  /** The promesa's year. */
  year: number;
  hitos: SeguimientoHito[];
  /** The promesa's date («YYYY-MM-DD»). */
  fecha: string | null;
  /** Today in Chile («YYYY-MM-DD»); default: worked out from the clock. */
  today?: string;
}

const BARRA: Readonly<Record<HitoState, string>> = {
  cerrado: 'border-brand_primary bg-brand_primary text-white',
  cumplimiento_declarado: 'border-brand_accent bg-brand_accent_light text-gray-900',
  pendiente: 'border-gray-300 bg-gray-100 text-gray-900',
  devuelto: 'border-dashed border-gray-900 bg-white text-gray-900',
};

function pct(x: number): string {
  return `${(x * 100).toFixed(3)}%`;
}

function Lineas({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n - 1 }, (_, i) => (
        <span key={i} className="absolute inset-y-0 border-l border-gray-200" style={{ left: pct((i + 1) / n) }} />
      ))}
    </>
  );
}

function Hoy({ at }: { at: number | null }) {
  if (at === null) return null;
  return <span className="absolute inset-y-0 border-l-2 border-gray-900" style={{ left: pct(at) }} />;
}

export default function CartaGantt({ year, hitos, fecha, today }: CartaGanttProps) {
  const hoy = today ?? chileDay(new Date());
  const meses = ganttMeses(year, hitos, fecha);
  const n = meses.hasta - meses.desde + 1;
  const hoyAt = ganttPosicion(hoy, year, meses);
  const cierreAt = ganttPosicion(fecha, year, meses);
  const cierre = diaTexto(fecha);
  const etiquetas = Array.from({ length: n }, (_, i) => MESES_CORTOS[meses.desde - 1 + i]);
  const rowCls = 'grid grid-cols-[13rem_minmax(0,1fr)] border-t border-gray-200';

  return (
    <Card data-testid="carta-gantt">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2">{ganttTitulo(year)}</CardTitle>
        <span className="text-sm text-gray-600">{ganttRango(meses)}</span>
      </CardHeader>
      <CardBody>
        {/* The drawing (wider screens; kept from screen readers). */}
        <div className="hidden md:block" aria-hidden="true" data-testid="carta-gantt-dibujo">
          <div className="grid grid-cols-[13rem_minmax(0,1fr)]">
            <span />
            <div className="relative">
              <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                {etiquetas.map((m) => (
                  <span key={m} className="py-2 text-center text-xs font-semibold uppercase tracking-wide text-gray-600">
                    {m}
                  </span>
                ))}
              </div>
              {hoyAt !== null ? (
                <div className="relative h-6">
                  <span
                    className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded bg-gray-900 px-2 py-0.5 text-xs font-semibold uppercase text-white"
                    style={{ left: pct(hoyAt) }}
                  >
                    {hoyEtiqueta(hoy)}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
          {hitos.map((hito, i) => {
            const barra = ganttBarra(hito, year);
            const info = hitoStateInfo(hito.state);
            return (
              <div key={hito.hito_id} className={rowCls} data-testid="carta-gantt-fila">
                <div className="py-3 pr-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{hitoNumero(i + 1)}</p>
                  <p className="line-clamp-2 break-words text-sm text-gray-900">{hito.nombre ?? T.sinNombre}</p>
                </div>
                <div className="relative min-h-[3.5rem]">
                  <Lineas n={n} />
                  <Hoy at={hoyAt} />
                  {barra && info ? (
                    <span
                      className={`absolute top-1/2 flex h-7 -translate-y-1/2 items-center overflow-hidden rounded border-2 px-2 text-xs font-semibold uppercase ${BARRA[hito.state]}`}
                      style={{
                        left: pct((barra.inicio - meses.desde) / n),
                        width: `calc(${pct((barra.fin - barra.inicio + 1) / n)} - 4px)`,
                      }}
                      title={info.text}
                    >
                      <span className="truncate">{hito.state === 'cerrado' ? `✓ ${info.text}` : info.text}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
          <div className={rowCls}>
            <div className="py-3 pr-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{T.cierreEtiqueta}</p>
              <p className="break-words text-sm text-gray-900">{T.cierreNombre}</p>
            </div>
            <div className="relative min-h-[3.5rem]">
              <Lineas n={n} />
              <Hoy at={hoyAt} />
              {cierreAt !== null ? (
                <>
                  <span
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-gray-900 bg-white"
                    style={{ left: pct(cierreAt) }}
                  />
                  <span
                    className="absolute top-1/2 -translate-x-full -translate-y-1/2 whitespace-nowrap pr-4 text-sm font-semibold text-gray-900"
                    style={{ left: pct(cierreAt) }}
                  >
                    {diaCorto(fecha)}
                  </span>
                </>
              ) : null}
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
            {(['cerrado', 'cumplimiento_declarado', 'pendiente', 'devuelto'] as HitoState[]).map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className={`inline-block h-3 w-6 rounded-sm border-2 ${BARRA[s]}`} />
                {hitoStateInfo(s)?.text}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="inline-block h-4 border-l-2 border-gray-900" />
              {T.hoy}
            </li>
          </ul>
        </div>

        {/* The dated list: the Gantt on a phone; for screen readers on a wider screen. */}
        <div className="md:sr-only" data-testid="carta-gantt-lista">
          <p className="mb-2 text-sm text-gray-600">{`${T.hoy}: ${diaTexto(hoy) ?? hoy}`}</p>
          <ol className="divide-y divide-gray-200">
            {hitos.map((hito, i) => {
              const info = hitoStateInfo(hito.state);
              const meses = hitoMeses(hito.mes_inicio, hito.fecha_fin);
              const fin = hitoFin(hito);
              return (
                <li key={hito.hito_id} className="space-y-1 py-3" data-testid="carta-gantt-item">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{hitoNumero(i + 1)}</p>
                  <p className="break-words font-semibold text-gray-900">{hito.nombre ?? T.sinNombre}</p>
                  {meses || fin ? <p className="text-sm text-gray-600">{[meses, fin].filter(Boolean).join(' · ')}</p> : null}
                  {info ? <Badge tone={info.tone}>{info.text}</Badge> : null}
                </li>
              );
            })}
            <li className="space-y-1 py-3" data-testid="carta-gantt-item-cierre">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{T.cierreEtiqueta}</p>
              <p className="break-words font-semibold text-gray-900">{T.cierreNombre}</p>
              {cierre ? <p className="text-sm text-gray-600">{cierre}</p> : null}
            </li>
          </ol>
        </div>
      </CardBody>
    </Card>
  );
}
