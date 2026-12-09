import React from 'react';
import { Check } from 'lucide-react';
import type { ModuleData, ObjectiveData, ResponseData } from '@/components/assessment';
import { compuertaDePractica, progresoDePractica } from './practicaProgreso';
import { idDePractica } from './PracticaNuevo';

/**
 * The new registro's index (redesign, release GC2, C1), on a desktop only (1024 px and up): per process
 * its name, per práctica a dot (all, some or none answered), its name and «No impl.» or «answered/total».
 * A click opens the práctica if it is closed and brings it into view.
 */
interface RegistroIndiceNuevoProps {
  objectives: ObjectiveData[];
  modules: ModuleData[];
  responses: Record<string, ResponseData>;
  expandedModules: Set<string>;
  toggleModule: (moduleId: string) => void;
}

function Fila({ module, responses, onGo }: { module: ModuleData; responses: Record<string, ResponseData>; onGo: () => void }) {
  const { gate } = compuertaDePractica(module, responses);
  const { answered, total } = progresoDePractica(module, responses);
  const all = total > 0 && answered === total;
  const dot = all
    ? 'border-brand_primary bg-brand_primary text-white'
    : answered > 0
      ? 'border-brand_accent_hover bg-white'
      : 'border-brand_primary/30 bg-white';
  return (
    <button
      type="button"
      onClick={onGo}
      data-testid={`registro-indice-${module.id}`}
      className="flex w-full items-center gap-2 rounded px-2 py-[7px] text-left text-sm leading-snug text-brand_primary hover:bg-brand_primary/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
    >
      <span aria-hidden="true" data-punto={all ? 'todo' : answered > 0 ? 'parte' : 'nada'} className={`grid h-[18px] w-[18px] flex-none place-content-center rounded-full border-[1.5px] ${dot}`}>
        {all && <Check className="h-[11px] w-[11px]" />}
        {!all && answered > 0 && <span className="block h-2 w-2 rounded-full bg-brand_accent" />}
      </span>
      <span className="min-w-0 flex-1">{module.name}</span>
      <span className="text-xs text-gray-600">{gate.state === 'no' ? 'No impl.' : `${answered}/${total}`}</span>
    </button>
  );
}

const EYEBROW = 'font-mont text-[0.625rem] font-bold uppercase tracking-[0.2em] text-gray-600';

const RegistroIndiceNuevo: React.FC<RegistroIndiceNuevoProps> = ({ objectives, modules, responses, expandedModules, toggleModule }) => {
  const go = (moduleId: string) => {
    if (!expandedModules.has(moduleId)) toggleModule(moduleId);
    document.getElementById(idDePractica(moduleId))?.scrollIntoView?.({ block: 'start' });
  };
  const fila = (module: ModuleData) => <Fila key={module.id} module={module} responses={responses} onGo={() => go(module.id)} />;

  return (
    <nav
      aria-label="Índice del registro"
      data-testid="registro-indice"
      className="sticky top-[150px] hidden max-h-[calc(100vh-170px)] content-start gap-4 overflow-y-auto p-0.5 lg:grid"
    >
      {objectives.length > 0
        ? objectives.map((objective) => (
            <div key={objective.id} className="grid gap-1">
              <p className={EYEBROW}>{objective.name}</p>
              {objective.modules.map(fila)}
              {objective.modules.length === 0 && <span className="pl-2 text-xs text-gray-600">Sin prácticas</span>}
            </div>
          ))
        : <div className="grid gap-1">{modules.map(fila)}</div>}
    </nav>
  );
};

export default RegistroIndiceNuevo;
