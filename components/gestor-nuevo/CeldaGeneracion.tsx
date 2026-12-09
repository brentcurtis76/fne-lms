import React from 'react';
import type { GenerationType } from '../../types/assessment-builder';

/**
 * A cell of «Matriz de Migración» in the new look (redesign, release GC3, part B): a two-state button that shows
 * its generation (`GT` or `GI`). GT is filled with the accent, GI is dashed and neutral. Its `disabled` and
 * `title` are today's expressions (`pages/school/migration-plan/index.tsx`, the cell's button), copied word for
 * word; a click calls the page's own handler.
 */

const BASE =
  'inline-flex h-8 w-12 items-center justify-center rounded-sm font-mont text-[0.6875rem] font-bold tracking-[0.12em] transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent focus-visible:ring-offset-2';
const GT = 'border border-brand_accent bg-brand_accent text-brand_primary';
const GI = 'border-2 border-dashed border-brand_primary/30 bg-white text-brand_primary';

export function CeldaGeneracion({
  genType,
  isLocked,
  canWritePlan,
  onClick,
}: {
  genType: GenerationType;
  isLocked: boolean;
  canWritePlan: boolean;
  onClick: () => void;
}) {
  const isGT = genType === 'GT';
  const cursor = isLocked ? 'cursor-not-allowed opacity-60' : canWritePlan ? 'cursor-pointer hover:border-brand_primary' : 'cursor-default';
  return (
    <button
      type="button"
      data-gen={genType}
      onClick={onClick}
      disabled={isLocked || !canWritePlan}
      className={`${BASE} ${cursor} ${isGT ? GT : GI}`}
      title={isLocked ? 'Este nivel es siempre GT' : !canWritePlan ? 'Solo lectura' : `Clic para cambiar a ${isGT ? 'GI' : 'GT'}`}
    >
      {genType}
    </button>
  );
}
