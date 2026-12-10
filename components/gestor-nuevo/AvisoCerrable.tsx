import React from 'react';
import { X } from 'lucide-react';
import { Button, Notice } from '@/components/ui/kit';
import type { NoticeTone } from '@/components/ui/kit';

/**
 * A notice that stays until it is closed (release GC3, redesign of Gestor de Cambio): the kit's `Notice`
 * with a quiet close button at its right. The close button keeps today's test id and today's `title`
 * «Cerrar» (its only name, as today); the notice keeps the test id and the role it is given.
 */
export interface AvisoCerrableProps {
  tone: Exclude<NoticeTone, 'error'>;
  'data-testid': string;
  /** The close button's test id. */
  cerrarTestId: string;
  onCerrar: () => void;
  role?: 'status';
  className?: string;
  children: React.ReactNode;
}

export default function AvisoCerrable({
  tone,
  'data-testid': testId,
  cerrarTestId,
  onCerrar,
  role = 'status',
  className,
  children,
}: AvisoCerrableProps) {
  return (
    <Notice tone={tone} role={role} data-testid={testId} className={['[&>div]:flex-1', className].filter(Boolean).join(' ')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">{children}</div>
        <Button variant="quiet" size="sm" data-testid={cerrarTestId} onClick={onCerrar} title="Cerrar" className="-my-1 flex-none">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </Notice>
  );
}
