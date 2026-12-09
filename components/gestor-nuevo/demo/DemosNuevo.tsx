import React from 'react';
import { Eye, Play } from 'lucide-react';
import { Badge, Button, Card, EmptyState, LoadingBlock, Notice, PageHeader } from '@/components/ui/kit';

/**
 * The demo list in the new look (redesign, Gestor de Cambio, release GC3, part C). The page keeps the session
 * check, the avatar read, the list read and its toast; this view draws what they left, with today's texts and
 * links. It fetches nothing. The area is named in words on a neutral badge (no colour per area, D6); the demo
 * banner is composed as the demo registro's (`Notice` warning with the eye, D8).
 */

export interface DemoNuevoItem {
  templateId: string;
  name: string;
  areaLabel: string;
  version: string;
  description: string;
}

/** Today's «Cargando...» while the session is checked, inside the frame. */
export function DemosCargandoNuevo() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <LoadingBlock label="Cargando..." />
    </div>
  );
}

export default function DemosNuevo({ demos, loading }: { demos: DemoNuevoItem[]; loading: boolean }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader icon={<Eye />} title="Demos Disponibles" description="Instrumentos de evaluación en modo de práctica" />

      <Notice tone="warning" icon={<Eye />}>
        MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica para conocer los instrumentos.
      </Notice>

      {loading ? (
        <LoadingBlock label="Cargando demos..." />
      ) : demos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Eye strokeWidth={1.25} />}
            title="No tienes demos asignados"
            description="Contacta a un administrador para solicitar acceso a demos de instrumentos."
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {demos.map((demo) => (
            <Card key={demo.templateId} className="flex flex-col">
              <div className="grid flex-1 content-start gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="line-clamp-2 text-base font-semibold text-brand_primary nuevo:font-bold">{demo.name}</h3>
                  <span className="whitespace-nowrap text-xs text-gray-600">v{demo.version}</span>
                </div>
                <div>
                  <Badge tone="neutral">{demo.areaLabel}</Badge>
                </div>
                {demo.description && <p className="line-clamp-3 text-sm text-gray-600">{demo.description}</p>}
              </div>
              <div className="px-5 pb-5">
                <Button href={`/demo/assessments/${demo.templateId}`} variant="default" className="w-full">
                  <Play aria-hidden="true" className="h-4 w-4" />
                  Iniciar Demo
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
