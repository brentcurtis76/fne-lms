import React from 'react';

/**
 * The new look's level mark of the Gestor de Cambio (redesign, release GC2): four small bars filled up to the
 * level (0 to 4), and the level's name only when the caller gives it. The level and its name come from the
 * server (`avgLevel`, `levelLabel`, `avgLevelLabel`); this piece never works one out. The bars are decoration
 * (the name or the text beside the mark says the level), so the mark carries no title and no accessible name.
 */
export function NivelMarca({ nivel, nombre }: { nivel: number; nombre?: string }) {
  return (
    <span
      data-testid="nivel-marca"
      className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-brand_primary"
    >
      <span aria-hidden="true" className="inline-flex flex-none gap-0.5">
        {[1, 2, 3, 4].map((i) => (
          <i
            key={i}
            data-on={i <= nivel ? 'true' : 'false'}
            className={`block h-3.5 w-1.5 rounded-sm ${i <= nivel ? 'bg-brand_primary' : 'bg-brand_primary/[.14]'}`}
          />
        ))}
      </span>
      {nombre !== undefined && <span>{nombre}</span>}
    </span>
  );
}
