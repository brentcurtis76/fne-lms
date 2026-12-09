import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Card } from '@/components/ui/kit';

/**
 * A card that opens and closes (redesign, Gestor de Cambio, release GC3, part C): its head is ONE button, its body
 * is drawn only while it is open. Whether it is open belongs to the caller (`abierta`, `onAlternar`), as today's
 * results page keeps it. As today's module card, the button carries no `aria-expanded` and no name of its own: the
 * words of its head are its name (gc3.md 7.6).
 */
export function TarjetaPlegable({
  abierta,
  onAlternar,
  cabecera,
  children,
}: {
  abierta: boolean;
  onAlternar: () => void;
  cabecera: React.ReactNode;
  children: React.ReactNode;
}) {
  const Flecha = abierta ? ChevronUp : ChevronDown;
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={onAlternar}
        className="flex w-full items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-brand_primary/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent motion-reduce:transition-none"
      >
        <div className="min-w-0 flex-1">{cabecera}</div>
        <Flecha aria-hidden="true" className="h-5 w-5 flex-none text-gray-600" />
      </button>
      {abierta && <div className="border-t border-brand_primary/[0.12]">{children}</div>}
    </Card>
  );
}
