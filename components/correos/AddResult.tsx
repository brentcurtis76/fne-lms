import React, { useEffect, useRef } from 'react';
import { Notice } from '../ui/kit';
import type { AddCounts } from '../../lib/correos/contacts';
import { countOf, formatCount, NOUNS, type Noun } from '../../lib/correos/labels';

const ROWS: { key: keyof AddCounts; label: string; testId: string }[] = [
  { key: 'accepted', label: 'Agregadas', testId: 'aceptadas' },
  { key: 'duplicate', label: 'Repetidas o que ya estaban en esas listas', testId: 'repetidas' },
  { key: 'blocked', label: 'Bloqueadas (no se agregaron)', testId: 'bloqueadas' },
  { key: 'left', label: 'Se dieron de baja por decisión propia, no se volvieron a agregar', testId: 'bajas' },
  { key: 'invalid', label: 'Direcciones mal escritas', testId: 'invalidas' },
];

const fmt = formatCount;

/**
 * The result of bringing people in: each count, and that they add up to the total. When it appears it is
 * scrolled into view and takes the focus (it is a status region, so a screen reader reads it out): the button
 * that started the work was at the foot of the form, far below. Its scroll margin (7rem, 112 px) is larger than the
 * fixed top bar (80 px today, 56 px in the new look; `--topbar-height` in the host's token stylesheet), so the first line
 * is never hidden under the bar (X3).
 */
/** The extra row of an add from a people source: people of the groups who may no longer be mailed. */
const LEFT_OUT_LABEL = 'No se agregaron porque ya no se les puede escribir';

/**
 * `leftOut` and `asked` (an add from a people source, summed over its groups): one more row, the people left out,
 * and the total is the people asked for, which must equal the five counts plus the left out.
 */
export function AddResult({
  counts,
  noun = NOUNS.fila,
  leftOut,
  asked,
}: {
  counts: AddCounts;
  noun?: Noun;
  leftOut?: number;
  asked?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'start' });
    element.focus({ preventScroll: true });
  }, []);
  const withLeftOut = leftOut !== undefined;
  const total = asked ?? counts.total + (leftOut ?? 0);
  const sum = counts.accepted + counts.duplicate + counts.blocked + counts.left + counts.invalid + (leftOut ?? 0);
  const adds = sum === total;
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 scroll-mt-28 focus:outline-none"
      data-testid="correos-resultado"
    >
      <Notice tone={counts.accepted > 0 ? 'success' : 'neutral'} title="Listo.">
        {total === 1 ? 'Se revisó' : 'Se revisaron'} {countOf(total, noun)}.{' '}
        {counts.accepted === 1 ? 'Se agregó' : 'Se agregaron'} {fmt(counts.accepted)}.
      </Notice>
      <dl className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white nuevo:border-brand_primary/[0.12]">
        {ROWS.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
            <dt className="text-gray-700">{row.label}</dt>
            <dd className="font-semibold tabular-nums text-gray-900" data-testid={`correos-resultado-${row.testId}`}>
              {fmt(counts[row.key])}
            </dd>
          </div>
        ))}
        {withLeftOut ? (
          <div className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
            <dt className="text-gray-700">{LEFT_OUT_LABEL}</dt>
            <dd className="font-semibold tabular-nums text-gray-900" data-testid="correos-resultado-fuera">
              {fmt(leftOut ?? 0)}
            </dd>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
          <dt className="font-semibold text-gray-900">Total</dt>
          <dd className="font-semibold tabular-nums text-gray-900" data-testid="correos-resultado-total">
            {fmt(total)}
          </dd>
        </div>
      </dl>
      <p className="text-sm text-gray-700" data-testid="correos-resultado-suma">
        {adds
          ? `Las ${withLeftOut ? 'seis' : 'cinco'} cifras suman ${fmt(sum)}, el total.`
          : `Las cifras suman ${fmt(sum)} y el total es ${fmt(total)}: avisa al equipo técnico.`}
      </p>
    </div>
  );
}
