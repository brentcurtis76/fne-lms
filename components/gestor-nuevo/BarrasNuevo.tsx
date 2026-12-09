import React from 'react';

/** One row of the bars: its name, its value from 0 to 100 (already rounded by the caller), the browser's tooltip. */
export interface BarraFila {
  /** A key that is unique among the rows. */
  id: string;
  nombre: string;
  valor: number;
  /** The words of the browser's own tooltip on the row (the `title` the brief approves). */
  pista: string;
  /** Drawn after the value (an icon). Decorative. */
  extra?: React.ReactNode;
}

const MARCAS = [0, 25, 50, 75, 100];

/**
 * Horizontal bars of the new look's «Panel de Resultados» (redesign, release GC2): one row per value on ONE axis
 * from 0 to 100, one colour (the rows are one series), grid lines at every quarter and the axis' numbers under
 * them. There is no line for the expected level and no level axis (gc2.md N1): the bars only show the server's
 * scores. The rows carry no role and no accessible name; each row's name and value are written out as text.
 */
export function BarrasNuevo({ filas, testId }: { filas: BarraFila[]; testId?: string }) {
  return (
    <div data-testid={testId} className="relative grid min-w-0">
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[calc(7.5rem+0.75rem)] right-[calc(3.5rem+0.75rem)] max-sm:left-[calc(5.75rem+0.75rem)]">
        {MARCAS.map((x) => (
          <i key={x} className="absolute bottom-[22px] top-0 w-px bg-brand_primary/10" style={{ left: `${x}%` }} />
        ))}
      </div>
      {filas.map((f) => (
        <div
          key={f.id}
          data-testid="barra-fila"
          title={f.pista}
          className="relative grid h-[30px] grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-sm hover:bg-brand_primary/[.04] max-sm:grid-cols-[5.75rem_minmax(0,1fr)_3.5rem]"
        >
          <span className="truncate text-[0.8125rem] text-brand_primary">{f.nombre}</span>
          <span className="relative h-3.5">
            <i
              aria-hidden="true"
              data-testid="barra-largo"
              className="absolute inset-y-0 left-0 min-w-[2px] rounded-r bg-brand_primary"
              style={{ width: `${Math.min(100, Math.max(0, f.valor))}%` }}
            />
          </span>
          <span className="flex items-center justify-end gap-1 text-right text-[0.8125rem] font-bold tabular-nums text-brand_primary">
            {`${f.valor}%`}
            {f.extra}
          </span>
        </div>
      ))}
      <div aria-hidden="true" className="grid h-[22px] grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-end gap-3 max-sm:grid-cols-[5.75rem_minmax(0,1fr)_3.5rem]">
        <i />
        <div className="relative h-4">
          {MARCAS.map((x) => (
            <span key={x} className="absolute -translate-x-1/2 text-[0.6875rem] tabular-nums text-gray-600" style={{ left: `${x}%` }}>
              {x}
            </span>
          ))}
        </div>
        <i />
      </div>
    </div>
  );
}

/** The key under a chart: a small swatch and its words. */
export function ClaveNuevo({ children, muestra = 'barra' }: { children: React.ReactNode; muestra?: 'barra' | 'area' }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-600">
      <span>
        <i
          aria-hidden="true"
          className={
            muestra === 'barra'
              ? 'mr-1.5 inline-block h-2 w-3.5 rounded-r-sm bg-brand_primary align-middle'
              : 'mr-1.5 inline-block h-2.5 w-3.5 rounded-sm border-2 border-brand_primary bg-brand_accent/40 align-middle'
          }
        />
        {children}
      </span>
    </p>
  );
}
