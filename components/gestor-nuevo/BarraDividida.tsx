import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

/**
 * The split bar of the new look's «Cumplimiento de Expectativas» (redesign, release GC2): one green part for the
 * courses that meet the expectation and one yellow part for the others, each as wide as its count, and the two
 * counts written out under it («Cumplen: n», «En desarrollo: n»). The counts come from the caller (gc2.md C12);
 * the bar itself is decoration and carries no role and no accessible name.
 */
export function BarraDividida({ cumplen, enDesarrollo }: { cumplen: number; enDesarrollo: number }) {
  return (
    <div className="grid gap-3" data-testid="barra-dividida">
      <div aria-hidden="true" className="flex h-7 gap-0.5">
        {cumplen > 0 && (
          <span
            data-parte="cumplen"
            className="flex min-w-[28px] items-center rounded px-2.5 text-[0.8125rem] font-bold text-white bg-green-600"
            style={{ flex: cumplen }}
          >
            {cumplen}
          </span>
        )}
        {enDesarrollo > 0 && (
          <span
            data-parte="en-desarrollo"
            className="flex min-w-[28px] items-center rounded px-2.5 text-[0.8125rem] font-bold text-brand_primary bg-brand_accent_hover"
            style={{ flex: enDesarrollo }}
          >
            {enDesarrollo}
          </span>
        )}
      </div>
      <div className="grid gap-1.5 text-[0.8125rem] text-brand_primary">
        <span className="flex items-center gap-2">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 flex-none text-green-600" />
          <span>
            Cumplen: <b>{cumplen}</b>
          </span>
        </span>
        <span className="flex items-center gap-2">
          <AlertTriangle aria-hidden="true" className="h-4 w-4 flex-none text-amber-700" />
          <span>
            En desarrollo: <b>{enDesarrollo}</b>
          </span>
        </span>
      </div>
    </div>
  );
}
