import React, { useState } from 'react';
import { CheckCircle, Clock } from 'lucide-react';
import { useLook } from '@/contexts/LookContext';
import AyudaFlotante from '@/components/gestor-nuevo/AyudaFlotante';

interface CompletionStatusBadgeProps {
  isCompleted: boolean;
  completedByName?: string;
  completedAt?: string;
  lastUpdatedByName?: string;
  lastUpdatedAt?: string;
}

// The new look's class strings: the kit Badge's own (`components/ui/kit/Badge.tsx`, plain, in its warning
// and success tones), the done badge with its two additions at the end.
const BADGE_NUEVO =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium nuevo:gap-[0.5em] nuevo:rounded-sm nuevo:px-[0.8em] nuevo:py-[0.5em] nuevo:font-mont nuevo:text-[0.625rem] nuevo:font-bold nuevo:uppercase nuevo:leading-none nuevo:tracking-[0.12em]';
const NUEVO = {
  pending: `${BADGE_NUEVO} bg-yellow-100 text-yellow-800 nuevo:bg-amber-100 nuevo:text-amber-700`,
  done: `${BADGE_NUEVO} bg-green-100 text-green-800 nuevo:bg-green-100 nuevo:text-green-600 relative cursor-default`,
};

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const CompletionStatusBadge: React.FC<CompletionStatusBadgeProps> = ({
  isCompleted,
  completedByName,
  completedAt,
  lastUpdatedByName,
  lastUpdatedAt,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  // Redesign, Gestor de Cambio, release GC3: the new look (an account that chose it) draws the kit's badge;
  // the words, the role, the focus and the help bubble are today's.
  const isNuevo = useLook().look === 'nuevo';

  // ONE element in both looks (release GC3, send-back 1): the badge keeps its place and type when the look
  // changes, so the keyboard focus on «Completado» survives; only its class string, the kit badge's tone
  // and the help bubble (decorative) are chosen by the look. Today's literals are kept byte for byte.
  if (!isCompleted) {
    return (
      <span
        data-tone={isNuevo ? 'warning' : undefined}
        className={isNuevo ? NUEVO.pending : 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800'}
      >
        <Clock className="h-3 w-3" />
        Pendiente
      </span>
    );
  }

  return (
    <span
      data-tone={isNuevo ? 'success' : undefined}
      className={isNuevo ? NUEVO.done : 'relative inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 cursor-default'}
      tabIndex={0}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      onFocus={() => setShowTooltip(true)}
      onBlur={() => setShowTooltip(false)}
      role="status"
      aria-label={`Completado${completedByName ? ` por ${completedByName}` : ''}`}
    >
      <CheckCircle className="h-3 w-3" />
      Completado

      {isNuevo ? (
        <AyudaFlotante abierta={showTooltip && Boolean(completedByName || lastUpdatedByName)}>
          {completedByName && completedAt && (
            <span className="block">
              Completado por {completedByName} el {formatDate(completedAt)}.
            </span>
          )}
          {lastUpdatedByName && lastUpdatedAt && (
            <span className="block mt-0.5">
              Última modificación por {lastUpdatedByName} el {formatDate(lastUpdatedAt)}.
            </span>
          )}
        </AyudaFlotante>
      ) : showTooltip && (completedByName || lastUpdatedByName) && (
        <span className="absolute z-20 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 bg-gray-800 text-white text-xs rounded shadow-lg whitespace-normal">
          {completedByName && completedAt && (
            <span className="block">
              Completado por {completedByName} el {formatDate(completedAt)}.
            </span>
          )}
          {lastUpdatedByName && lastUpdatedAt && (
            <span className="block mt-0.5">
              Última modificación por {lastUpdatedByName} el {formatDate(lastUpdatedAt)}.
            </span>
          )}
          {/* Arrow */}
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
        </span>
      )}
    </span>
  );
};

export default CompletionStatusBadge;
