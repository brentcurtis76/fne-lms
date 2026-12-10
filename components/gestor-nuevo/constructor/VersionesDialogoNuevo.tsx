import React from 'react';
import { History } from 'lucide-react';
import { Button, Dialog } from '../../ui/kit';
import { ENTITY_LABELS } from '../../../types/assessment-builder';
import { TEXTO_SUAVE } from './constructorNuevo';
import type { Setter } from './editorNuevo';

/**
 * The editor's «Historial de Versiones» pop-up in the new look (redesign, Gestor de Cambio, release GC4, part
 * C2a): the kit's dialog around the editor page's own state (gc4.md D4). Today's unlabelled close mark becomes
 * the kit X «Cerrar»; «Cerrar», Escape and the veil close it as today through the page's setter. Loading, the
 * empty case and the list of versions with today's words and date format. No state of its own, no fetch (the
 * page loads the versions when it opens it).
 */

/** A published version as the versions route gives it (the page keeps them as `any[]`). */
export interface VersionEditor {
  id: string;
  version: string | number;
  createdAt: string;
  stats: { objectives: number; modules: number; indicators: number };
}

export interface VersionesDialogoNuevoProps {
  isVersionHistoryOpen: boolean;
  setIsVersionHistoryOpen: Setter<boolean>;
  loadingVersions: boolean;
  versions: VersionEditor[];
  /**
   * `false` while the evaluator preview is drawn over this pop-up (send-back 1): Escape, the veil and the X are
   * then left to the preview, so one Escape closes one pop-up, the preview first, as today. Default `true`.
   */
  dismissable?: boolean;
}

export default function VersionesDialogoNuevo({
  isVersionHistoryOpen,
  setIsVersionHistoryOpen,
  loadingVersions,
  versions,
  dismissable = true,
}: VersionesDialogoNuevoProps) {
  return (
    <Dialog
      open={isVersionHistoryOpen}
      onClose={() => setIsVersionHistoryOpen(false)}
      dismissable={dismissable}
      title="Historial de Versiones"
      size="md"
      data-testid="versiones-dialogo-nuevo"
      footer={
        <Button variant="quiet" onClick={() => setIsVersionHistoryOpen(false)}>
          Cerrar
        </Button>
      }
    >
      {loadingVersions ? (
        <div className={`py-8 text-center ${TEXTO_SUAVE}`}>
          Cargando versiones...
        </div>
      ) : versions.length === 0 ? (
        <div className="grid justify-items-center gap-1 py-8 text-center">
          <History className="h-12 w-12 text-brand_primary/[0.16]" />
          <p className="mt-3 text-gray-600">
            No hay versiones publicadas aún.
          </p>
          <p className={TEXTO_SUAVE}>
            Publica el template para crear la primera versión.
          </p>
        </div>
      ) : (
        <div className="grid max-h-96 gap-3 overflow-y-auto">
          {versions.map((version) => (
            <div
              key={version.id}
              className="grid gap-2 rounded border border-brand_primary/[0.12] p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-brand_primary">
                  Versión {version.version}
                </span>
                <span className="text-xs text-gray-600">
                  {new Date(version.createdAt).toLocaleDateString('es-CL', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className={`flex flex-wrap items-center gap-4 ${TEXTO_SUAVE}`}>
                {version.stats.objectives > 0 && <span>{version.stats.objectives} objetivos</span>}
                <span>{version.stats.modules} {ENTITY_LABELS.modules.toLowerCase()}</span>
                <span>{version.stats.indicators} indicadores</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
