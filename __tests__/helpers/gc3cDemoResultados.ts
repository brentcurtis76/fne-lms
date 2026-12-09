/**
 * Invented stored data for the demo results tests of release GC3, part C: what the demo registro leaves in the
 * browser's session storage (`demo_template_<id>`, `demo_responses_<id>`), scored in the page by today's
 * `calculateDemoScores`. Three modules under two objectives, expectations for GT year 2.
 */
export const TEMPLATE_ID = 'tpl-demo-res';
export const PERSONA_DEMO = { id: 'persona-demo-resultados' };
export const KEY_TEMPLATE = `demo_template_${TEMPLATE_ID}`;
export const KEY_RESPONSES = `demo_responses_${TEMPLATE_ID}`;

const ind = (id: string, category: string, displayOrder: number, more: Record<string, unknown> = {}) => ({
  id,
  code: id.toUpperCase(),
  name: `Indicador demo ${id}`,
  category,
  weight: 1,
  displayOrder,
  ...more,
});

const M1 = { id: 'dm1', name: 'Práctica Demo Primera Con Nombre', weight: 1, indicators: [ind('a1', 'cobertura', 1), ind('a2', 'profundidad', 2), ind('a3', 'frecuencia', 3, { frequencyConfig: { type: 'count', min: 0, max: 10 } })] };
const M2 = { id: 'dm2', name: 'Práctica Demo Segunda', weight: 1, indicators: [ind('b1', 'cobertura', 1), ind('b2', 'profundidad', 2)] };
const M3 = { id: 'dm3', name: 'Práctica Demo Tercera', weight: 1, indicators: [ind('c1', 'profundidad', 1), ind('c2', 'traspaso', 2)] };

export function storedTemplate(over: { flat?: boolean; generationType?: 'GT' | 'GI'; twoModules?: boolean } = {}) {
  const modules = over.twoModules ? [M1, M2] : [M1, M2, M3];
  return {
    template: {
      id: TEMPLATE_ID,
      version: '3.0.0',
      name: 'Instrumento Demo de Resultados',
      area: 'evaluacion',
      scoringConfig: {
        level_thresholds: { consolidated: 87.5, advanced: 62.5, developing: 37.5, emerging: 12.5 },
        default_weights: { objective: 1, module: 1, indicator: 1 },
      },
    },
    objectives: over.flat
      ? []
      : [
          { id: 'do1', name: 'Proceso Demo Uno', weight: 1, modules: [M1, M2] },
          ...(over.twoModules ? [] : [{ id: 'do2', name: 'Proceso Demo Dos', weight: 1, modules: [M3] }]),
        ],
    modules,
    expectations: ['a2', 'b2', 'c1'].map((id, i) => ({
      id: `exp-${id}`,
      template_id: TEMPLATE_ID,
      indicator_id: id,
      generation_type: 'GT',
      year_2_expected: 2 + (i % 2),
      tolerance: 0,
      created_at: '2026-01-01T00:00:00Z',
    })),
    year: 2,
    generationType: over.generationType ?? 'GT',
  };
}

export const RESPONSES = {
  a1: { coverageValue: true },
  a2: { profundityLevel: 3 },
  a3: { frequencyValue: 6 },
  b1: { coverageValue: false },
  b2: { profundityLevel: 1 },
  c1: { profundityLevel: 4 },
  c2: { subResponses: { evidence_link: 'https://example.invalid/evidencia-demo' } },
};

export function stored(over: Parameters<typeof storedTemplate>[0] = {}): Record<string, string> {
  return { [KEY_TEMPLATE]: JSON.stringify(storedTemplate(over)), [KEY_RESPONSES]: JSON.stringify(RESPONSES) };
}
