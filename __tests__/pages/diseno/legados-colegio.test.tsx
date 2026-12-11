// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: «Legados» of one school (`/diseno/legados/<school id>`). Who reaches it
 * (getServerSideProps), what the list shows for each state, admin against consultor (earlier versions and
 * «Retirar» only for the admin), «Retirar» with its reason, the list read again after an act without reloading
 * the page, and the link from the list of schools. The invented people of SCENARIOS.md.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PEOPLE, SCHOOL_A, SCHOOL_B, newWorld, serviceClient, sessionClient, type PersonKey } from '../../api/diseno/fakeWorld';
import type { LegadoSubject, LegadosSchoolAnswer } from '../../../lib/diseno/legados';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
}));

vi.mock('../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => b.label).join(' / ')}</nav>
      {children}
    </div>
  ),
}));

import LegadosColegioPage, { getServerSideProps } from '../../../pages/diseno/legados/[schoolId]';
import LegadosColegio from '../../../components/gestor-nuevo/legados/LegadosColegio';
import LegadosLista from '../../../components/gestor-nuevo/legados/LegadosLista';

const V1 = '11111111-0000-4000-8000-000000000001';
const V2 = '11111111-0000-4000-8000-000000000002';
const V3 = '11111111-0000-4000-8000-000000000003';
const INFORME_5A = '22222222-0000-4000-8000-000000000001';
const INFORME_6B = '22222222-0000-4000-8000-000000000002';
const KEY_5A = '33333333-0000-4000-8000-000000000001';
const KEY_6B = '33333333-0000-4000-8000-000000000002';
const KEY_4A = '33333333-0000-4000-8000-000000000004';
const CY_1C = '44444444-0000-4000-8000-000000000003';

function subjects(admin: boolean): LegadoSubject[] {
  return [
    {
      subject_kind: 'course',
      legacy_course_key: KEY_4A,
      course_year_id: null,
      area: null,
      subject_label: '4° Básico A',
      loadable: true,
      informe_id: null,
      state: 'sin_legado',
      delivered_to: [],
      current: null,
      earlier: null,
    },
    {
      subject_kind: 'course',
      legacy_course_key: KEY_5A,
      course_year_id: null,
      area: null,
      subject_label: '5° Básico A',
      loadable: true,
      informe_id: INFORME_5A,
      state: 'entregado',
      delivered_to: ['Marta Ríos'],
      current: {
        version_id: V2,
        version_no: 2,
        title: 'Informe del 5° A · 2026',
        authors: ['Nora Vidal', 'Sofía Bravo'],
        written_on: '2026-12-02',
        covers_whole_course: false,
        vias: ['evaluacion', 'familias'],
        loaded_by_name: 'Nora Vidal',
        loaded_at: '2026-12-04T13:30:00+00:00',
      },
      earlier: admin
        ? [
            {
              version_id: V1,
              version_no: 1,
              title: 'Primer informe del 5° A',
              loaded_by_name: 'Sofía Bravo',
              loaded_at: '2026-12-03T13:30:00+00:00',
              withdrawn_at: null,
              withdrawn_by_name: null,
              withdraw_reason: null,
            },
          ]
        : null,
    },
    {
      subject_kind: 'course',
      legacy_course_key: KEY_6B,
      course_year_id: null,
      area: null,
      subject_label: '6° Básico B',
      loadable: true,
      informe_id: INFORME_6B,
      state: 'cargado',
      delivered_to: [],
      current: {
        version_id: V3,
        version_no: 1,
        title: 'Informe del 6° B · 2026',
        authors: ['Nora Vidal'],
        written_on: '2026-11-30',
        covers_whole_course: true,
        vias: [],
        loaded_by_name: 'Sofía Bravo',
        loaded_at: '2026-12-01T12:00:00+00:00',
      },
      earlier: admin ? [] : null,
    },
    {
      subject_kind: 'course',
      legacy_course_key: null,
      course_year_id: CY_1C,
      area: null,
      subject_label: '1 BASICO C',
      loadable: false,
      informe_id: null,
      state: 'sin_legado',
      delivered_to: [],
      current: null,
      earlier: null,
    },
    {
      subject_kind: 'via',
      legacy_course_key: null,
      course_year_id: null,
      area: 'liderazgo',
      subject_label: 'Liderazgo',
      loadable: true,
      informe_id: null,
      state: 'sin_legado',
      delivered_to: [],
      current: null,
      earlier: null,
    },
  ];
}

function answer(admin: boolean): LegadosSchoolAnswer {
  return { school_id: SCHOOL_A, year: 2026, subjects: subjects(admin) };
}

/* ---------------------------------------------------------------- getServerSideProps */

function signIn(who: PersonKey | null, on: number[] = [SCHOOL_A], options: { readerError?: boolean } = {}) {
  const world = newWorld(on);
  const base = who ? sessionClient(world, who) : null;
  const person = who ? PEOPLE[who] : null;
  const admin = person?.roles.some((r) => r.role_type === 'admin') ?? false;
  const session = {
    from: base ? base.from : vi.fn(),
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === 'diseno_legados_school') {
        if (options.readerError) return { data: null, error: { code: '57014' } };
        const schoolId = Number(args?.p_school_id);
        const loader = admin || Boolean(person?.assigned.includes(schoolId));
        if (!person || !on.includes(schoolId) || !loader || schoolId !== SCHOOL_A) return { data: null, error: null };
        return { data: answer(admin), error: null };
      }
      return base ? base.rpc(fn, args) : { data: null, error: null };
    }),
  };
  const service = serviceClient();
  mocks.getServerSideUser.mockResolvedValue(person ? { id: person.id } : null);
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
  return { session, service };
}

const contextFor = (schoolId: unknown) => ({ params: { schoolId } }) as any;

describe('getServerSideProps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  });

  it('Nora (admin): the school, its name, the list, and «Retirar»', async () => {
    const { session } = signIn('nora');
    const result = await getServerSideProps(contextFor(String(SCHOOL_A)));
    expect(result).toEqual({
      props: { schoolId: SCHOOL_A, schoolName: 'Colegio Los Aromos', canWithdraw: true, initial: answer(true) },
    });
    expect(session.rpc).toHaveBeenCalledWith('diseno_legados_school', { p_school_id: SCHOOL_A });
  });

  it('Sofía (consultor assigned to school A): the list without «Retirar»', async () => {
    signIn('sofia');
    const result = (await getServerSideProps(contextFor(String(SCHOOL_A)))) as any;
    expect(result.props.canWithdraw).toBe(false);
    expect(result.props.initial).toEqual(answer(false));
  });

  it.each<[string, PersonKey | null, number[], string]>([
    ['signed out', null, [SCHOOL_A], String(SCHOOL_A)],
    ['Ana (equipo directivo)', 'ana', [SCHOOL_A], String(SCHOOL_A)],
    ['Marta (docente)', 'marta', [SCHOOL_A], String(SCHOOL_A)],
    ['Hugo (outsider)', 'hugo', [SCHOOL_A], String(SCHOOL_A)],
    ['Mario (consultor of school B only)', 'mario', [SCHOOL_A, SCHOOL_B], String(SCHOOL_A)],
    ['Nora, school A switched off', 'nora', [], String(SCHOOL_A)],
    ['Nora, school B (off)', 'nora', [SCHOOL_A], String(SCHOOL_B)],
    ['Nora, an unknown school', 'nora', [SCHOOL_A], '999'],
    ['Nora, a malformed id', 'nora', [SCHOOL_A], 'abc'],
    ['Nora, an out-of-range id', 'nora', [SCHOOL_A], '2147483648'],
  ])('%s: "not found"', async (_label, who, on, schoolId) => {
    signIn(who, on);
    await expect(getServerSideProps(contextFor(schoolId))).resolves.toEqual({ notFound: true });
  });

  it('a malformed id asks nothing at all', async () => {
    const { session, service } = signIn('nora');
    await getServerSideProps(contextFor('5; drop'));
    expect(mocks.getServerSideUser).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it('held for a password change: "not found", no database call for the person', async () => {
    const { session } = signIn('nora');
    mocks.getForcedPasswordChangeVerdict.mockResolvedValue('required');
    await expect(getServerSideProps(contextFor(String(SCHOOL_A)))).resolves.toEqual({ notFound: true });
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it('a failed read: "not found"', async () => {
    signIn('nora', [SCHOOL_A], { readerError: true });
    await expect(getServerSideProps(contextFor(String(SCHOOL_A)))).resolves.toEqual({ notFound: true });
  });

  it('the page draws the list inside the frame, with the school in the crumbs', () => {
    vi.stubGlobal('fetch', vi.fn());
    render(<LegadosColegioPage schoolId={SCHOOL_A} schoolName="Colegio Los Aromos" canWithdraw={false} initial={answer(false)} />);
    expect(screen.getByRole('navigation', { name: 'Migas' }).textContent).toBe('Gestor de Cambio / Legados / Colegio Los Aromos');
    expect(screen.getByRole('heading', { level: 1, name: 'Legados' })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
    cleanup();
    vi.unstubAllGlobals();
  });
});

/* ---------------------------------------------------------------- the list */

type Reply = { status?: number; body?: unknown };
let replies: Record<string, Reply | Reply[]>;
let used: Record<string, number>;
let log: { method: string; url: string; body?: unknown }[];

function fakeFetch(input: unknown, init?: { method?: string; body?: unknown }) {
  const url = String(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  log.push(typeof init?.body === 'string' ? { method, url, body: JSON.parse(init.body) } : { method, url });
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

function row(label: string): HTMLElement {
  const found = screen.getAllByTestId('legado-fila').find((r) => within(r).queryByText(label, { selector: 'span.font-semibold' }));
  if (!found) throw new Error(`no row ${label}`);
  return found;
}

function drawList(admin: boolean, initial = answer(admin)) {
  return render(<LegadosColegio schoolId={SCHOOL_A} schoolName="Colegio Los Aromos" canWithdraw={admin} initial={initial} />);
}

describe('the list of one school', () => {
  beforeEach(() => {
    replies = {};
    used = {};
    log = [];
    vi.stubGlobal('fetch', vi.fn(fakeFetch));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('each state with its words: «Sin legado», «Legado cargado», «Entregado a …»', () => {
    drawList(false);
    expect(within(row('4° Básico A')).getByTestId('legado-estado').textContent).toBe('Sin legado');
    expect(within(row('6° Básico B')).getByTestId('legado-estado').textContent).toBe('Legado cargado');
    expect(within(row('5° Básico A')).getByTestId('legado-estado').textContent).toBe('Entregado a Marta Ríos');
    expect(within(row('Liderazgo')).getByTestId('legado-estado').textContent).toBe('Sin legado');
    expect(screen.getByRole('heading', { name: 'Cursos 2026' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Vías del colegio' })).toBeTruthy();
  });

  it('a loaded informe: title, version, date written, authors, vías, who loaded it and when, «Descargar» through the platform', () => {
    drawList(false);
    const vigente = within(row('5° Básico A')).getByTestId('legado-vigente');
    expect(vigente.textContent).toContain('Informe del 5° A · 2026');
    expect(vigente.textContent).toContain('Versión 2 · escrito el 2 de diciembre de 2026');
    expect(vigente.textContent).toContain('Autores: Nora Vidal y Sofía Bravo');
    expect(vigente.textContent).toContain('Cubre: Evaluación, Familias');
    expect(vigente.textContent).toMatch(/Cargado el 4 de diciembre de 2026, 10:30 por Nora Vidal/);
    expect(within(vigente).getByRole('link', { name: 'Descargar' }).getAttribute('href')).toBe(
      `/api/diseno/informes/${V2}/archivo?descargar=1`
    );
    expect(within(row('6° Básico B')).getByTestId('legado-vigente').textContent).toContain('Cubre: Todo el curso');
  });

  it('S6a: the course that opens in 2027 is «Sin legado», says why, and offers no loading', () => {
    drawList(true);
    const c1 = row('1 BASICO C');
    expect(within(c1).getByTestId('legado-estado').textContent).toBe('Sin legadoAbre en 2027: no tiene informe de 2026.');
    expect(within(c1).queryByRole('button')).toBeNull();
  });

  it('«Cargar informe» where there is none, «Cargar nueva versión» where there is one', () => {
    drawList(false);
    expect(within(row('4° Básico A')).getByRole('button', { name: 'Cargar informe' })).toBeTruthy();
    expect(within(row('Liderazgo')).getByRole('button', { name: 'Cargar informe' })).toBeTruthy();
    expect(within(row('5° Básico A')).getByRole('button', { name: 'Cargar nueva versión' })).toBeTruthy();
    expect(within(row('6° Básico B')).getByRole('button', { name: 'Cargar nueva versión' })).toBeTruthy();
  });

  it('a consultor: no «Retirar» anywhere and no earlier versions', () => {
    drawList(false);
    expect(screen.queryByRole('button', { name: 'Retirar' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Versiones anteriores/ })).toBeNull();
    expect(document.body.innerHTML).not.toContain(V1);
  });

  it('an admin: «Retirar» on each current version, and the earlier versions, each saved through the platform', () => {
    drawList(true);
    expect(screen.getAllByRole('button', { name: 'Retirar' })).toHaveLength(2);
    expect(within(row('4° Básico A')).queryByRole('button', { name: 'Retirar' })).toBeNull();
    const toggle = within(row('5° Básico A')).getByRole('button', { name: 'Versiones anteriores (1)' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const version = screen.getByTestId('legado-version');
    expect(version.textContent).toContain('Versión 1 · Primer informe del 5° A');
    expect(version.textContent).toContain('Cargada el 3 de diciembre de 2026, 10:30 por Sofía Bravo');
    expect(version.textContent).toContain('Reemplazada por una versión posterior.');
    expect(within(version).getByRole('link', { name: 'Descargar' }).getAttribute('href')).toBe(
      `/api/diseno/informes/${V1}/archivo?descargar=1`
    );
    // 6° B has no earlier version: no toggle.
    expect(within(row('6° Básico B')).queryByRole('button', { name: /Versiones anteriores/ })).toBeNull();
  });

  it('an admin sees a withdrawn version with when, by whom and why', () => {
    const initial = answer(true);
    const s5a = initial.subjects[1];
    s5a.earlier = [
      {
        version_id: V1,
        version_no: 1,
        title: 'Primer informe del 5° A',
        loaded_by_name: 'Sofía Bravo',
        loaded_at: '2026-12-03T13:30:00+00:00',
        withdrawn_at: '2026-12-05T15:00:00+00:00',
        withdrawn_by_name: 'Nora Vidal',
        withdraw_reason: 'Se cargó el PDF de otro curso.',
      },
    ];
    drawList(true, initial);
    fireEvent.click(screen.getByRole('button', { name: 'Versiones anteriores (1)' }));
    expect(screen.getByTestId('legado-version').textContent).toContain(
      'Retirada el 5 de diciembre de 2026, 12:00 por Nora Vidal. Motivo: Se cargó el PDF de otro curso.'
    );
  });

  it('«Retirar»: asks for the reason, says every reader loses the file at once, sends it, and reads the list again', async () => {
    const after = answer(true);
    after.subjects[1] = { ...after.subjects[1], state: 'sin_legado', delivered_to: [], current: null };
    replies[`POST /api/diseno/informes/${INFORME_5A}/retirar`] = {
      body: { informeId: INFORME_5A, versionId: V2, versionNo: 2, withdrawnAt: '2026-12-11T13:00:00Z' },
    };
    replies[`GET /api/diseno/legados/colegio/${SCHOOL_A}`] = { body: after };
    drawList(true);
    fireEvent.click(within(row('5° Básico A')).getByRole('button', { name: 'Retirar' }));
    const dialog = screen.getByRole('dialog', { name: 'Retirar el informe de 5° Básico A' });
    expect(within(dialog).getByTestId('retirar-aviso').textContent).toBe(
      'Se retira la versión 2. Todas las personas que leen este informe dejan de verlo en el mismo momento. El registro se conserva, y queda «Sin legado» hasta que se cargue una nueva versión.'
    );
    // No reason: the route's own sentence beside the field, nothing sent.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirar informe' }));
    await settle();
    expect(within(dialog).getByText('El motivo debe tener entre 1 y 500 caracteres.')).toBeTruthy();
    expect(log).toEqual([]);
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Motivo/ }), { target: { value: '  Se cargó el PDF de otro curso. ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirar informe' }));
    await settle();
    expect(log).toEqual([
      { method: 'POST', url: `/api/diseno/informes/${INFORME_5A}/retirar`, body: { reason: 'Se cargó el PDF de otro curso.' } },
      { method: 'GET', url: `/api/diseno/legados/colegio/${SCHOOL_A}` },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('legados-colegio-hecho').textContent).toBe('Se retiró la versión 2 del informe de 5° Básico A.');
    expect(within(row('5° Básico A')).getByTestId('legado-estado').textContent).toBe('Sin legado');
    expect(within(row('5° Básico A')).getByRole('button', { name: 'Cargar informe' })).toBeTruthy();
  });

  it('«Retirar» refused: the route’s sentence is shown, the dialog stays', async () => {
    replies[`POST /api/diseno/informes/${INFORME_5A}/retirar`] = {
      status: 409,
      body: { error: 'Este informe no tiene una versión vigente que retirar.', code: 'nothing_current' },
    };
    drawList(true);
    fireEvent.click(within(row('5° Básico A')).getByRole('button', { name: 'Retirar' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Motivo/ }), { target: { value: 'Error de carga' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirar informe' }));
    await settle();
    expect(within(dialog).getByTestId('retirar-error').textContent).toBe('Este informe no tiene una versión vigente que retirar.');
    expect(log.filter((l) => l.method === 'GET')).toEqual([]);
  });

  it('a list that cannot be read again says so and offers «Reintentar»', async () => {
    replies[`POST /api/diseno/informes/${INFORME_5A}/retirar`] = { body: { informeId: INFORME_5A, versionId: V2, versionNo: 2, withdrawnAt: 'x' } };
    replies[`GET /api/diseno/legados/colegio/${SCHOOL_A}`] = [{ status: 500, body: { error: 'x' } }, { body: answer(true) }];
    drawList(true);
    fireEvent.click(within(row('5° Básico A')).getByRole('button', { name: 'Retirar' }));
    fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox', { name: /Motivo/ }), { target: { value: 'Motivo' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar informe' }));
    await settle();
    expect(screen.getByTestId('legados-colegio-error').textContent).toContain('No se pudo actualizar la lista de legados.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await settle();
    expect(screen.queryByTestId('legados-colegio-error')).toBeNull();
  });

  it('no request names a stored file, and nothing on the page does', () => {
    drawList(true);
    fireEvent.click(screen.getByRole('button', { name: 'Versiones anteriores (1)' }));
    const html = document.body.innerHTML;
    expect(html).not.toMatch(/storage|supabase|object_name|upload/i);
    for (const a of Array.from(document.querySelectorAll('a'))) {
      expect(a.getAttribute('href')).toMatch(/^\/(api\/diseno\/informes\/[0-9a-f-]+\/archivo\?descargar=1|diseno\/legados)$/);
    }
  });
});

describe('the list of schools leads to each school that is on', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        status: 200,
        json: async () => ({
          canSwitch: true,
          schools: [
            { id: SCHOOL_A, name: 'Colegio Los Aromos', enabled: true, since: '2026-12-11T13:00:00.000Z' },
            { id: SCHOOL_B, name: 'Escuela El Maitén', enabled: false, since: null },
          ],
        }),
      }))
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('a link for school A (on), none for school B (off); the switch stays', async () => {
    render(<LegadosLista canSwitch />);
    await settle();
    const links = screen.getAllByTestId('legados-colegio-enlace');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Colegio Los Aromos');
    expect(links[0].getAttribute('href')).toBe(`/diseno/legados/${SCHOOL_A}`);
    expect(screen.getAllByTestId('legados-switch')).toHaveLength(2);
  });
});
