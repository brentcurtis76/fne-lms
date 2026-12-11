// @vitest-environment jsdom
/**
 * «Diseño 2027», release 1: the 2027 tab of «Contexto Transversal» (`Contexto2027`), with `fetch` faked.
 *
 * Choosing writes nothing; «Guardar» writes each changed or offered row, one request each, and stops at the
 * first refusal; «Confirmar asignación 2027» asks, saves, then confirms. Every state of the tab, the reader
 * (a consultor) without a control, and no «Legado» column (release 2). Every person, school and id is invented.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Contexto2027 from '@/components/gestor-nuevo/contexto/Contexto2027';

const SCHOOL = 7;
const YEAR_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const C5A = 'cccccccc-0000-4000-8000-000000000001';
const C6B = 'cccccccc-0000-4000-8000-000000000002';
const C1C = 'cccccccc-0000-4000-8000-000000000003';
const MARTA = 'aaaaaaaa-0000-4000-8000-000000000004';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const ELENA = 'aaaaaaaa-0000-4000-8000-000000000006';
const DIEGO = 'aaaaaaaa-0000-4000-8000-000000000008';
const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const PABLO = 'aaaaaaaa-0000-4000-8000-000000000007';

type Reply = { status?: number; body?: unknown };
let replies: Record<string, Reply | Reply[]>;
let used: Record<string, number>;
let log: { method: string; url: string; body?: unknown }[];

function yearBody(over: Record<string, unknown> = {}) {
  return {
    designYear: 2027,
    has2026Context: true,
    canWrite: true,
    year: {
      id: YEAR_ID,
      year: 2027,
      status: 'preparing',
      programmeStage: 3,
      stageConfirmed: true,
      stage2026: 2,
      confirmedAt: null,
    },
    courses: [
      { id: C1C, gradeLevel: '1_basico', courseName: '1 BASICO C', disposition: 'opens', linked: false, person2026: null, assignment: null },
      {
        id: C5A,
        gradeLevel: '5_basico',
        courseName: '5 BASICO A',
        disposition: 'continues',
        linked: true,
        person2026: { id: TOMAS, name: 'Tomás Vera' },
        assignment: { id: 'asg-1', personId: MARTA, personName: 'Marta Ríos' },
      },
      {
        id: C6B,
        gradeLevel: '6_basico',
        courseName: '6 BASICO B',
        disposition: 'continues',
        linked: true,
        person2026: { id: ELENA, name: 'Elena Paz' },
        assignment: null,
      },
    ],
    vias: [{ area: 'liderazgo', label: 'Liderazgo', person2026: { id: ANA, name: 'Ana Fuentes' }, assignment: null }],
    ...over,
  };
}

const CANDIDATES = {
  courses: [
    { id: ANA, name: 'Ana Fuentes' },
    { id: DIEGO, name: 'Diego Lara' },
    { id: ELENA, name: 'Elena Paz' },
    { id: MARTA, name: 'Marta Ríos' },
  ],
  vias: [
    { id: ANA, name: 'Ana Fuentes' },
    { id: PABLO, name: 'Pablo Rey' },
  ],
};

function fakeFetch(input: unknown, init?: { method?: string; body?: string }) {
  const url = String(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  log.push(init?.body ? { method, url, body: JSON.parse(init.body) } : { method, url });
  const key = Object.keys(replies)
    .filter((k) => `${method} ${url}`.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  let reply: Reply = { status: 404, body: { error: 'No encontrado' } };
  if (key) {
    const given = replies[key];
    if (Array.isArray(given)) {
      const at = used[key] ?? 0;
      used[key] = at + 1;
      reply = given[Math.min(at, given.length - 1)];
    } else reply = given;
  }
  const status = reply.status ?? 200;
  return Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(reply.body) });
}

async function settle() {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const writes = () => log.filter((l) => l.method !== 'GET');

beforeEach(() => {
  replies = {
    'GET /api/school/diseno-2027/year': { body: yearBody() },
    'GET /api/school/diseno-2027/candidates': { body: CANDIDATES },
    'POST /api/school/diseno-2027/': { body: { ok: true, id: null } },
    'PATCH /api/school/diseno-2027/': { body: { ok: true, id: null } },
  };
  used = {};
  log = [];
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function draw(props: Partial<React.ComponentProps<typeof Contexto2027>> = {}) {
  const view = render(<Contexto2027 schoolId={SCHOOL} {...props} />);
  await settle();
  return view;
}

describe('states', () => {
  it('loading, then an error with «Reintentar» that asks again', async () => {
    replies['GET /api/school/diseno-2027/year'] = [{ status: 500, body: { error: 'x' } }, { body: yearBody() }];
    render(<Contexto2027 schoolId={SCHOOL} />);
    expect(screen.getByText('Cargando 2027…')).toBeTruthy();
    await settle();
    expect(screen.getByText('No se pudo cargar 2027.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await settle();
    expect(screen.getByText('Personas a cargo en 2027')).toBeTruthy();
  });

  it('no 2026 context: a notice and no button', async () => {
    replies['GET /api/school/diseno-2027/year'] = { body: { ...yearBody(), year: null, courses: [], vias: [], has2026Context: false } };
    await draw();
    expect(screen.getByTestId('contexto-2027-sin-2026').textContent).toContain('aún no tiene su contexto transversal 2026');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('not prepared, a writer: «Preparar 2027» posts prepare and reloads', async () => {
    replies['GET /api/school/diseno-2027/year'] = [
      { body: { ...yearBody(), year: null, courses: [], vias: [] } },
      { body: yearBody({ year: { ...yearBody().year, stageConfirmed: false } }) },
    ];
    await draw();
    expect(writes()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Preparar 2027' }));
    await settle();
    expect(writes()).toEqual([{ method: 'POST', url: '/api/school/diseno-2027/prepare', body: { school_id: SCHOOL } }]);
    expect(screen.getByText('Para 2027 se propone el año 3; falta confirmarlo.', { exact: false })).toBeTruthy();
  });

  it('prepare refused for want of a 2026 context shows the no-context state', async () => {
    replies['GET /api/school/diseno-2027/year'] = { body: { ...yearBody(), year: null, courses: [], vias: [] } };
    replies['POST /api/school/diseno-2027/prepare'] = { status: 400, body: { error: 'x', code: 'no_context' } };
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'Preparar 2027' }));
    await settle();
    expect(screen.getByTestId('contexto-2027-sin-2026')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('not prepared, a reader: a short empty state, no button', async () => {
    replies['GET /api/school/diseno-2027/year'] = { body: { ...yearBody(), canWrite: false, year: null, courses: [], vias: [] } };
    await draw();
    expect(screen.getByText('Cuando el equipo directivo prepare 2027, se verá aquí.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(log.map((l) => l.url)).not.toContain(`/api/school/diseno-2027/candidates?school_id=${SCHOOL}`);
  });

  it('confirmed: the date, people may still change, no «Confirmar asignación 2027»', async () => {
    const onConfirmadoChange = vi.fn();
    replies['GET /api/school/diseno-2027/year'] = {
      body: yearBody({ year: { ...yearBody().year, status: 'confirmed', confirmedAt: '2026-12-11T15:00:00Z' } }),
    };
    await draw({ onConfirmadoChange });
    expect(screen.getByTestId('contexto-2027-aviso').textContent).toBe(
      `La asignación 2027 quedó confirmada el ${new Date('2026-12-11T15:00:00Z').toLocaleDateString('es-CL')}. Nada cambió en 2026 ni en sus registros.`
    );
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirmar asignación 2027' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Marcar que cierra' })).toBeNull();
    expect(onConfirmadoChange).toHaveBeenLastCalledWith(true);
  });
});

describe('preparing, a writer (Ana)', () => {
  it('draws the mock-up’s texts, offers the 2026 person, and has no «Legado» column', async () => {
    await draw();
    expect(screen.getByTestId('contexto-2027-aviso').textContent).toBe(
      'Estás preparando 2027 a partir de 2026. Nada cambia en 2026 ni en sus registros.'
    );
    const steps = screen.getByRole('list', { name: 'Pasos para preparar 2027' });
    const items = within(steps).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Paso 1: Cursos (listo)', '2Paso 2: Personas a cargo', '3Paso 3: Confirmar']);
    expect(items.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Curso',
      'A cargo en 2026',
      'A cargo en 2027',
      'Vía',
      'Responsable en 2027',
    ]);
    expect(document.body.textContent).not.toMatch(/legado/i);
    // 6° B: no assignment yet, Elena offered, «Sigue a cargo».
    const sel6B = screen.getByRole('combobox', { name: 'A cargo en 2027 de 6° Básico B' }) as HTMLSelectElement;
    expect(sel6B.value).toBe(ELENA);
    expect(screen.getByTestId(`d27-tag-${C6B}`).textContent).toBe('Sigue a cargo');
    // 1° C opens: «Curso nuevo», nobody yet, «Falta elegir».
    const row1C = screen.getByTestId(`d27-curso-${C1C}`);
    expect(within(row1C).getByText('Curso nuevo')).toBeTruthy();
    expect(screen.getByTestId(`d27-tag-${C1C}`).textContent).toBe('Falta elegir');
    // 5° A: assigned to Marta (new person), no tag.
    expect((screen.getByRole('combobox', { name: 'A cargo en 2027 de 5° Básico A' }) as HTMLSelectElement).value).toBe(MARTA);
    expect(screen.queryByTestId(`d27-tag-${C5A}`)).toBeNull();
    expect(screen.getByTestId('d27-cuenta').textContent).toBe('2 de 3 cursos con persona a cargo');
    expect(screen.getByText('Al confirmar, la asignación 2027 queda registrada. Nada cambia en 2026 ni en sus registros.')).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it('choosing writes nothing; «Guardar» writes each changed or offered row, one request each', async () => {
    await draw();
    fireEvent.change(screen.getByRole('combobox', { name: 'A cargo en 2027 de 1° Básico C' }), { target: { value: DIEGO } });
    await settle();
    expect(writes()).toEqual([]);
    expect(screen.getByTestId('d27-cuenta').textContent).toBe('3 de 3 cursos con persona a cargo');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await settle();
    expect(writes()).toEqual([
      {
        method: 'POST',
        url: '/api/school/diseno-2027/assign',
        body: { school_id: SCHOOL, school_year_id: YEAR_ID, course_year_id: C1C, person_id: DIEGO },
      },
      {
        method: 'POST',
        url: '/api/school/diseno-2027/assign',
        body: { school_id: SCHOOL, school_year_id: YEAR_ID, course_year_id: C6B, person_id: ELENA },
      },
      {
        method: 'POST',
        url: '/api/school/diseno-2027/assign',
        body: { school_id: SCHOOL, school_year_id: YEAR_ID, area: 'liderazgo', person_id: ANA },
      },
    ]);
    expect(writes().some((w) => w.url.includes('/transversal-context'))).toBe(false);
  });

  it('«Guardar» stops at the first refusal and shows its sentence', async () => {
    replies['POST /api/school/diseno-2027/assign'] = [
      { body: { ok: true } },
      { status: 400, body: { error: 'Esa persona no puede quedar a cargo.', code: 'person_not_eligible' } },
    ];
    await draw();
    fireEvent.change(screen.getByRole('combobox', { name: 'A cargo en 2027 de 1° Básico C' }), { target: { value: DIEGO } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await settle();
    expect(writes().map((w) => (w.body as any).course_year_id ?? (w.body as any).area)).toEqual([C1C, C6B]);
    expect(screen.getByTestId('contexto-2027-mensaje').textContent).toBe('Esa persona no puede quedar a cargo.');
  });

  it('«Confirmar asignación 2027» asks; cancel writes nothing; yes saves then confirms', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar asignación 2027' }));
    await settle();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Nada cambia en 2026 ni en sus registros.');
    expect(dialog.textContent).toContain('1 de 3 cursos aún no tienen persona a cargo.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await settle();
    expect(writes()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar asignación 2027' }));
    await settle();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar asignación' }));
    await settle();
    expect(writes().map((w) => w.url)).toEqual([
      '/api/school/diseno-2027/assign',
      '/api/school/diseno-2027/assign',
      '/api/school/diseno-2027/confirm',
    ]);
    expect(writes()[2].body).toEqual({ school_id: SCHOOL, school_year_id: YEAR_ID });
  });

  it('the stage: unconfirmed blocks «Confirmar asignación 2027»; «Confirmar etapa» posts the chosen year', async () => {
    replies['GET /api/school/diseno-2027/year'] = { body: yearBody({ year: { ...yearBody().year, stageConfirmed: false } }) };
    await draw();
    expect((screen.getByRole('button', { name: 'Confirmar asignación 2027' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Año del programa en 2027' }), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar etapa' }));
    await settle();
    expect(writes()).toEqual([
      { method: 'POST', url: '/api/school/diseno-2027/stage', body: { school_id: SCHOOL, school_year_id: YEAR_ID, stage: 4 } },
    ]);
  });

  it('«Agregar curso» and marking a course that closes', async () => {
    await draw();
    fireEvent.change(screen.getByRole('combobox', { name: 'Nivel del curso que abre en 2027' }), { target: { value: '2_basico' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar curso' }));
    await settle();
    const row6B = screen.getByTestId(`d27-curso-${C6B}`);
    fireEvent.click(within(row6B).getByRole('button', { name: 'Marcar que cierra' }));
    await settle();
    expect(writes()).toEqual([
      { method: 'POST', url: '/api/school/diseno-2027/courses', body: { school_id: SCHOOL, school_year_id: YEAR_ID, grade_level: '2_basico' } },
      { method: 'PATCH', url: '/api/school/diseno-2027/courses', body: { school_id: SCHOOL, course_year_id: C6B, disposition: 'closes' } },
    ]);
  });

  it('a closing course offers no person and «Deshacer cierre» returns it to its own disposition', async () => {
    const body = yearBody();
    body.courses = body.courses.map((c: any) => (c.id === C6B || c.id === C1C ? { ...c, disposition: 'closes' } : c));
    replies['GET /api/school/diseno-2027/year'] = { body };
    await draw();
    expect(screen.queryByRole('combobox', { name: 'A cargo en 2027 de 6° Básico B' })).toBeNull();
    expect(screen.getByTestId('d27-cuenta').textContent).toBe('1 de 1 cursos con persona a cargo');
    fireEvent.click(within(screen.getByTestId(`d27-curso-${C6B}`)).getByRole('button', { name: 'Deshacer cierre' }));
    await settle();
    fireEvent.click(within(screen.getByTestId(`d27-curso-${C1C}`)).getByRole('button', { name: 'Deshacer cierre' }));
    await settle();
    expect(writes().map((w) => (w.body as any).disposition)).toEqual(['continues', 'opens']);
  });
});

describe('a reader (Sofía, consultora)', () => {
  it('sees everything, with no select and no button, and asks for no candidates', async () => {
    replies['GET /api/school/diseno-2027/year'] = { body: yearBody({ canWrite: false }) };
    await draw();
    expect(screen.getByText('Personas a cargo en 2027')).toBeTruthy();
    expect(screen.queryAllByRole('combobox')).toEqual([]);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText('Marta Ríos')).toBeTruthy();
    expect(screen.getByTestId('contexto-2027-aviso').textContent).toBe(
      '2027 se está preparando a partir de 2026. Nada cambia en 2026 ni en sus registros.'
    );
    expect(log.map((l) => l.url)).toEqual([`/api/school/diseno-2027/year?school_id=${SCHOOL}`]);
  });
});

describe('the panel while its tab is not chosen', () => {
  it('stays mounted and is hidden by `hidden` and an own `display: none`, which a layout rule cannot beat', async () => {
    // The built style sheet's order: the rule for `[hidden]`, then the panel's layout rule, as specific and later.
    const sheet = document.createElement('style');
    sheet.textContent = '[hidden]{display:none}.grid{display:grid}';
    document.head.appendChild(sheet);
    try {
      // The control: an element with only the attribute and the layout rule is shown, which is the fault.
      const control = document.createElement('div');
      control.hidden = true;
      control.className = 'grid';
      document.body.appendChild(control);
      expect(getComputedStyle(control).display).toBe('grid');
      control.remove();

      const view = await draw({ hidden: true });
      const panel = screen.getByTestId('contexto-2027');
      expect(panel).toHaveAttribute('hidden');
      expect(panel.style.display).toBe('none');
      expect(getComputedStyle(panel).display).toBe('none');

      view.rerender(<Contexto2027 schoolId={SCHOOL} hidden={false} />);
      await settle();
      expect(screen.getByTestId('contexto-2027')).toBe(panel);
      expect(panel).not.toHaveAttribute('hidden');
      expect(panel.style.display).toBe('');
      expect(getComputedStyle(panel).display).toBe('grid');
      expect(log.filter((l) => l.url.startsWith('/api/school/diseno-2027/year'))).toHaveLength(1);
    } finally {
      sheet.remove();
    }
  });

  it('carries the ids its tab gives it: its own id and the tab that names it', async () => {
    await draw({ ids: { tab: 'anos-tab-2027', panel: 'anos-panel-2027' } });
    const panel = screen.getByRole('tabpanel');
    expect(panel).toBe(screen.getByTestId('contexto-2027'));
    expect(panel.id).toBe('anos-panel-2027');
    expect(panel).toHaveAttribute('aria-labelledby', 'anos-tab-2027');
    expect(panel).not.toHaveAttribute('aria-label');
  });
});
