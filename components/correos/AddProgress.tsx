import React from 'react';
import { formatCount } from '../../lib/correos/labels';
import { peopleWord } from './people-run';

/**
 * How far an add in groups has got: a bar (`role="progressbar"`, the kit has none) and the same in words, in a
 * live region so a screen reader hears it move.
 */
export function AddProgress({ done, total, 'data-testid': testId }: { done: number; total: number; 'data-testid'?: string }) {
  const share = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const words = `Agregando: ${formatCount(done)} de ${formatCount(total)} ${peopleWord(total)}`;
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div
        role="progressbar"
        aria-label="Agregando a las personas marcadas"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={words}
        className="h-2 w-full overflow-hidden rounded-full bg-gray-200"
      >
        <div className="h-full rounded-full bg-brand_primary transition-[width]" style={{ width: `${share}%` }} />
      </div>
      <p className="text-sm text-gray-900" role="status" aria-live="polite" data-testid={testId ? `${testId}-texto` : undefined}>
        {words}
      </p>
    </div>
  );
}
