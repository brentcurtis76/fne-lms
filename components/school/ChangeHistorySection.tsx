import React, { useState, useCallback } from 'react';
import { ChevronDown, ChevronRight, Clock } from 'lucide-react';
import { useLook } from '@/contexts/LookContext';
// The kit's pieces by their own files: the index would also load pieces this section does not draw.
import { buttonClasses } from '@/components/ui/kit/Button';
import { Count } from '@/components/ui/kit/Badge';
import { Skeleton } from '@/components/ui/kit/Loading';

interface ChangeHistoryEntry {
  id: string;
  school_id: number;
  feature: string;
  action: string;
  changed_fields: string[];
  previous_state: Record<string, unknown> | null;
  new_state: Record<string, unknown> | null;
  user_id: string;
  user_name: string;
  created_at: string;
}

interface ChangeHistorySectionProps {
  schoolId: number;
  feature: 'transversal_context' | 'migration_plan' | 'context_responses';
  title?: string;
  fieldLabels?: Record<string, string>;
}

const PAGE_SIZE = 10;

// The new look's class strings of the elements that keep their identity across a look change. The card is
// the kit Card's own string (`components/ui/kit/Card.tsx`, a static card) with this section's additions at
// the end; «Ver más» is the kit's quiet small button.
const NUEVO = {
  card: 'block min-w-0 rounded-lg bg-white text-left shadow-md nuevo:border nuevo:border-brand_primary/[0.12] nuevo:[box-shadow:none] mt-6 overflow-hidden',
  toggle:
    'flex w-full items-center gap-2 px-[18px] py-[14px] text-left transition-colors hover:bg-brand_primary/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent motion-reduce:transition-none',
  more: buttonClasses({ variant: 'quiet', size: 'sm' }),
};

function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMs < 0) return 'hace un momento';
  if (diffMin < 1) return 'hace un momento';
  if (diffMin < 60) return `hace ${diffMin} ${diffMin === 1 ? 'minuto' : 'minutos'}`;
  if (diffHours < 24) return `hace ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'}`;
  if (diffDays < 30) return `hace ${diffDays} ${diffDays === 1 ? 'día' : 'días'}`;

  return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatFieldName(field: string, fieldLabels?: Record<string, string>): string {
  if (fieldLabels && fieldLabels[field]) return fieldLabels[field];
  return field;
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  if (Array.isArray(val)) return val.join(', ');
  return String(val);
}

function actionLabel(action: string): string {
  switch (action) {
    case 'initial_save': return 'Registro inicial';
    case 'update': return 'Actualización';
    case 'delete': return 'Eliminación';
    default: return action;
  }
}

const DEFAULT_TITLES: Record<string, string> = {
  transversal_context: 'Historial — Contexto Estructural',
  migration_plan: 'Historial — Plan de Migración',
  context_responses: 'Historial — Preguntas de Contexto',
};

const ChangeHistorySection: React.FC<ChangeHistorySectionProps> = ({
  schoolId,
  feature,
  title,
  fieldLabels,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<ChangeHistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const fetchHistory = useCallback(async (offset: number) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/school/change-history?school_id=${schoolId}&feature=${feature}&limit=${PAGE_SIZE}&offset=${offset}`
      );
      if (res.ok) {
        const data = await res.json();
        if (offset === 0) {
          setEntries(data.history || []);
        } else {
          setEntries(prev => [...prev, ...(data.history || [])]);
        }
        setTotal(data.total ?? 0);
      }
    } catch (err) {
      console.error('Error fetching change history:', err);
      setError(true);
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [schoolId, feature]);
  // Redesign, Gestor de Cambio, release GC3: the new look (an account that chose it) draws the kit's pieces;
  // the state, the reads and the words are today's.
  const isNuevo = useLook().look === 'nuevo';

  const handleToggle = () => {
    const willExpand = !expanded;
    setExpanded(willExpand);
    if (willExpand && !initialLoaded) {
      fetchHistory(0);
    }
  };

  const handleLoadMore = () => {
    fetchHistory(entries.length);
  };

  // ONE tree in both looks (release GC3, send-back 1): every element keeps its place and type when the look
  // changes, so the open history, the focus on its toggle and on «Ver más» survive; only the class strings
  // (and the purely decorative pieces) are chosen by the look. Today's literals are kept byte for byte.
  return (
    <div className={isNuevo ? NUEVO.card : 'border border-gray-200 rounded-lg bg-white mt-6'}>
      {/* Header */}
      <button
        onClick={handleToggle}
        className={isNuevo ? NUEVO.toggle : 'w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors'}
        aria-expanded={expanded}
      >
        {isNuevo ? (
          <>
            {expanded ? (
              <ChevronDown className="h-4 w-4 flex-none text-brand_primary/60" />
            ) : (
              <ChevronRight className="h-4 w-4 flex-none text-brand_primary/60" />
            )}
            <Clock className="h-4 w-4 flex-none text-brand_primary/60" />
            <span className="font-mont text-[0.8125rem] font-bold uppercase tracking-[0.1em] text-brand_primary">
              {title || DEFAULT_TITLES[feature] || 'Historial de cambios'}
            </span>
            {expanded && total > 0 && <Count value={total} />}
          </>
        ) : (
          <div className="flex items-center gap-2">
            {expanded ? (
              <ChevronDown className="h-4 w-4 text-gray-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-gray-400" />
            )}
            <Clock className="h-4 w-4 text-brand_primary/60" />
            <span className="text-sm font-medium text-brand_primary">
              {title || DEFAULT_TITLES[feature] || 'Historial de cambios'}
            </span>
            {expanded && total > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-brand_primary/10 text-brand_primary">
                {total}
              </span>
            )}
          </div>
        )}
      </button>

      {/* Content */}
      {expanded && (
        <div className={isNuevo ? 'border-t border-brand_primary/[0.12] px-[18px] pb-4' : 'px-4 pb-4 border-t border-gray-100'}>
          {loading && entries.length === 0 ? (
            // Loading skeleton
            <div className="space-y-3 pt-3">
              {[1, 2, 3].map(i => (
                <div key={i} className={isNuevo ? 'flex gap-3' : 'animate-pulse flex gap-3'}>
                  {isNuevo ? (
                    <Skeleton width={8} height={8} className="mt-1.5 flex-none rounded-full" />
                  ) : (
                    <div className="w-2 h-2 rounded-full bg-gray-200 mt-1.5 flex-shrink-0" />
                  )}
                  <div className="flex-1 space-y-1">
                    {isNuevo ? <Skeleton width="66%" /> : <div className="h-3 bg-gray-200 rounded w-2/3" />}
                    {isNuevo ? <Skeleton width="33%" /> : <div className="h-3 bg-gray-200 rounded w-1/3" />}
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <p className={isNuevo ? 'py-4 text-center text-sm text-red-600' : 'text-sm text-red-400 py-4 text-center'}>
              Error al cargar el historial. Intente de nuevo.
            </p>
          ) : entries.length === 0 ? (
            <p className={isNuevo ? 'py-4 text-center text-sm text-gray-600' : 'text-sm text-gray-400 py-4 text-center'}>
              No hay cambios registrados aún
            </p>
          ) : (
            <div className={isNuevo ? 'pt-1' : 'space-y-0 pt-1'}>
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className={isNuevo ? 'flex gap-3 border-b border-brand_primary/[0.08] py-3 last:border-b-0' : 'flex gap-3 py-3 border-b border-gray-50 last:border-b-0'}
                >
                  {/* Timeline dot */}
                  <div className={isNuevo ? 'mt-1.5 h-2 w-2 flex-none rounded-full bg-brand_accent' : 'w-2 h-2 rounded-full bg-brand_accent mt-1.5 flex-shrink-0'} />

                  <div className={isNuevo ? 'min-w-0 flex-1' : 'flex-1 min-w-0'}>
                    {/* Header line */}
                    <div className={isNuevo ? 'flex flex-wrap items-baseline gap-2' : 'flex items-baseline gap-2 flex-wrap'}>
                      <span className={isNuevo ? 'text-sm font-semibold text-brand_primary' : 'text-sm font-medium text-brand_primary'}>
                        {entry.user_name}
                      </span>
                      <span className={isNuevo ? 'text-xs text-gray-600' : 'text-xs text-gray-400'}>
                        {formatRelativeTime(entry.created_at)}
                      </span>
                    </div>

                    {/* Action */}
                    <p className={isNuevo ? 'mt-0.5 text-sm text-gray-700' : 'text-sm text-gray-600 mt-0.5'}>
                      {actionLabel(entry.action)}
                    </p>

                    {/* Changed fields with before→after */}
                    {entry.changed_fields && entry.changed_fields.length > 0 && (
                      <div className="mt-1 space-y-0.5">
                        {entry.changed_fields.map(field => {
                          const prevVal = entry.previous_state?.[field];
                          const newVal = entry.new_state?.[field];
                          const label = formatFieldName(field, fieldLabels);

                          return (
                            <div key={field} className={isNuevo ? 'break-words text-xs text-gray-600' : 'text-xs text-gray-500'}>
                              <span className="font-medium">{label}</span>
                              {prevVal !== undefined && newVal !== undefined ? (
                                <>
                                  {': '}
                                  <span className={isNuevo ? 'line-through' : 'line-through text-gray-400'}>
                                    {formatValue(prevVal)}
                                  </span>
                                  {' → '}
                                  <span className="text-brand_primary">
                                    {formatValue(newVal)}
                                  </span>
                                </>
                              ) : newVal !== undefined ? (
                                <>
                                  {': '}
                                  <span className="text-brand_primary">
                                    {formatValue(newVal)}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Load more */}
              {entries.length < total && (
                <div className="pt-2 text-center">
                  <button
                    type={isNuevo ? 'button' : undefined}
                    onClick={handleLoadMore}
                    disabled={loading}
                    className={isNuevo ? NUEVO.more : 'text-sm text-brand_accent hover:text-brand_primary font-medium disabled:opacity-50'}
                  >
                    {loading ? 'Cargando...' : 'Ver más'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ChangeHistorySection;
