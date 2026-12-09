import React from 'react';

/**
 * A percentage ring of the new look (redesign, release GC3, part B): the yellow arc of `porcentaje` over a grey
 * track, starting at the top and going clockwise, with the figure printed in its middle exactly as given
 * (`{porcentaje}%`). It replaces today's chart library in «Plan de Migración»'s new view only. Drawn in SVG with
 * the colour tokens; the ring itself is hidden from screen readers, the figure is plain text.
 *
 * The arc is drawn with the figure held between 0 and 100 (a ring cannot be fuller than full); the printed figure
 * is never changed.
 */

const SIZE = 80;
const STROKE = 16;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function AnilloPorcentaje({ porcentaje, actual = false }: { porcentaje: number; actual?: boolean }) {
  const drawn = Math.max(0, Math.min(100, Number.isFinite(porcentaje) ? porcentaje : 0));
  const filled = (drawn / 100) * CIRCUMFERENCE;
  return (
    <div
      data-testid="anillo-porcentaje"
      data-actual={actual ? 'true' : 'false'}
      className={`relative h-20 w-20 flex-none ${actual ? 'rounded-full ring-2 ring-brand_accent ring-offset-4' : ''}`}
    >
      <svg aria-hidden="true" viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-20 w-20 -rotate-90">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-gray-200" />
        {drawn > 0 && (
          <circle
            data-part="arco"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
            className="stroke-brand_accent"
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-base font-bold text-brand_primary">
        {porcentaje}%
      </span>
    </div>
  );
}
