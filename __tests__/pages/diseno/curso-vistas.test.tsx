// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the shell of one diseño's page (`/diseno/<id>`, PRD 9 screen 2). The tabs as addresses
 * (none or `promesas`, `legado`, `ruta`; anything else is "not found" before anything is read), only the current
 * tab read and drawn, the one yellow link «Hacer una promesa» only for the person a cargo (learnt on the server
 * from `diseno_people`'s `can_manage`, with the person's own session), `callerPersonId` and `isACargo` handed to the
 * mounted parts, the list of promesas read on the server (a failed or refused read = an empty list), and nothing of
 * release 4. Invented people and ids; the database answers, the viewer and the mounted parts are fakes.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  createApiSupabaseClient: vi.fn(),
  requireVerifiedCaller: vi.fn(),
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../components/layout/MainLayout', () => ({
  default: ({ children, currentPage }: { children: React.ReactNode; currentPage: string }) => (
    <div data-testid="marco" data-current={currentPage}>
      {children}
    </div>
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/visor', () => ({
  default: ({ versionId }: { versionId: string }) => <div data-testid="visor-falso" data-version={versionId} />,
}));
vi.mock('../../../components/gestor-nuevo/diseno/ruta/RutaCurso', () => ({
  default: ({ disenoId, subjectLabel, isACargo }: { disenoId: string; subjectLabel: string; isACargo: boolean }) => (
    <div data-testid="ruta-falsa" data-diseno={disenoId} data-subject={subjectLabel} data-a-cargo={String(isACargo)} />
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/personas/PersonasCurso', () => ({
  default: (props: { disenoId: string; subjectLabel: string; isACargo: boolean; callerPersonId?: string; year?: number }) => (
    <div
      data-testid="personas-falsas"
      data-diseno={props.disenoId}
      data-subject={props.subjectLabel}
      data-a-cargo={String(props.isACargo)}
      data-caller={props.callerPersonId ?? ''}
      data-year={String(props.year ?? '')}
    />
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({
  default: (props: { disenoId: string; promesaId?: string }) => (
    <div data-testid="conversacion-falsa" data-diseno={props.disenoId} data-promesa={props.promesaId ?? ''} />
  ),
}));

import DisenoCursoPage, { getServerSideProps } from '../../../pages/diseno/[id]';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const VERSION = '0b5a0000-0000-4000-8000-000000000002';
const PROMESA_1 = '0d5a0000-0000-4000-8000-000000000011';
const PROMESA_2 = '0d5a0000-0000-4000-8000-000000000012';
const MARTA = '1a5a0000-0000-4000-8000-0000000000a1';
const IRENE = '1a5a0000-0000-4000-8000-0000000000a2';
const CARLA = '1a5a0000-0000-4000-8000-0000000000a3';

const PAGE = {
  diseno_id: DISENO, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5 BASICO A', area: null, a_cargo_name: 'Marta Ríos',
  legado: {
    informe_id: '0c5a0000-0000-4000-8000-000000000003', informe_year: 2026, informe_subject_label: '5° A', version_id: VERSION,
    version_no: 1, title: 'Informe del 5° A · 2026', authors: ['Rocío Inventada'], written_on: '2026-12-02',
    covers_whole_course: true, vias: [], via_labels: [], informe_persons: ['Tomás Vera'], delivered_at: '2026-12-11T13:00:00Z',
  },
};

const people = (canManage: boolean, canLeave = false) => ({
  diseno_id: DISENO, subject_kind: 'course', subject_label: '5 BASICO A',
  a_cargo: { person_id: MARTA, name: 'Marta Ríos', role: 'docente' }, contraparte: null,
  collaborators: [{ person_id: IRENE, name: 'Irene Soto', role: 'docente', added_at: '2026-12-12T10:00:00Z' }],
  can_manage: canManage, can_leave: canLeave,
});

const item = (over: Record<string, unknown>) => ({
  promesa_id: PROMESA_1, practica_key: 'practica-1', state: 'prometida', area: 'evaluacion', via_name: 'Evaluación',
  proceso_name: 'Evaluación formativa', practica_name: 'Construcción de rúbricas', nivel_partida: 1, nivel_prometido: 3,
  fecha: '2027-11-30', evidencia: 'Las rúbricas del curso', condiciones: [], realizador_name: 'Marta Ríos',
  contraparte_name: 'Lucía Mena', proposal_round: 1, revision: 4, made_at: '2026-12-16T15:00:00Z', plazo_vencido: false,
  necesita_contraparte: true, en_apoyo_de: null, ...over,
});

const LIST = {
  diseno_id: DISENO, subject_kind: 'course', subject_label: '5 BASICO A',
  promesas: [
    item({}),
    item({ promesa_id: PROMESA_2, practica_key: 'practica-2', state: 'borrador', practica_name: 'Autoevaluación', nivel_partida: null, nivel_prometido: null, fecha: null, revision: 1, made_at: null }),
  ],
};

type Answer = { data: unknown; error: unknown } | Error;
let answers: Record<string, Answer>;

const session = {
  rpc: vi.fn(async (name: string) => {
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    return answer ?? { data: null, error: { message: `unexpected ${name}` } };
  }),
  from: vi.fn(),
};
const service = { rpc: vi.fn(), from: vi.fn() };
const contextFor = (query: Record<string, unknown> = {}, id: unknown = DISENO) => ({ params: { id }, query }) as any;
const ok = (data: unknown) => ({ data, error: null });
const calledNames = () => session.rpc.mock.calls.map((call) => call[0]);

type Props = React.ComponentProps<typeof DisenoCursoPage>;
async function propsFor(query: Record<string, unknown> = {}): Promise<Props> {
  const result = (await getServerSideProps(contextFor(query))) as { props: Props };
  expect(result).toHaveProperty('props');
  return result.props;
}

beforeEach(() => {
  vi.clearAllMocks();
  answers = { diseno_page: ok(PAGE), diseno_people: ok(people(true)), diseno_promesas_of: ok(LIST) };
  mocks.getServerSideUser.mockResolvedValue({ id: MARTA });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});
afterEach(cleanup);

describe('the tabs as addresses', () => {
  it.each([
    ['no vista', {}, 'promesas'],
    ['vista=promesas', { vista: 'promesas' }, 'promesas'],
    ['vista=legado', { vista: 'legado' }, 'legado'],
    ['vista=ruta', { vista: 'ruta' }, 'ruta'],
  ])('%s opens the tab «%s»', async (_label, query, vista) => {
    const props = await propsFor(query);
    expect(props.vista).toBe(vista);
    render(<DisenoCursoPage {...props} />);
    expect(screen.getByTestId('curso-vista')).toHaveAttribute('data-vista', vista);
    expect(screen.getByTestId(`curso-tab-${vista}`)).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('marco')).toHaveAttribute('data-current', 'diseno-curso');
  });

  it.each([['otra'], [''], ['LEGADO'], ['promesas '], [['legado', 'ruta']]])(
    'an unknown vista (%j) is "not found" before anything is asked',
    async (vista) => {
      await expect(getServerSideProps(contextFor({ vista }))).resolves.toEqual({ notFound: true });
      expect(mocks.getServerSideUser).not.toHaveBeenCalled();
      expect(session.rpc).not.toHaveBeenCalled();
    }
  );

  it('the tabs are three links, in order, to the three addresses', async () => {
    render(<DisenoCursoPage {...await propsFor({ vista: 'ruta' })} />);
    const nav = screen.getByRole('navigation', { name: 'Secciones del diseño' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Promesas', 'Legado', 'Ruta']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      `/diseno/${DISENO}`,
      `/diseno/${DISENO}?vista=legado`,
      `/diseno/${DISENO}?vista=ruta`,
    ]);
    expect(links.map((l) => l.getAttribute('aria-current'))).toEqual([null, null, 'page']);
  });

  it('only the tab «Promesas» reads the list; the others draw only their own content', async () => {
    const legado = await propsFor({ vista: 'legado' });
    expect(legado.promesas).toBeNull();
    expect(calledNames()).not.toContain('diseno_promesas_of');
    render(<DisenoCursoPage {...legado} />);
    expect(screen.getByTestId('curso-legado')).toBeInTheDocument();
    expect(screen.queryByTestId('ruta-falsa')).not.toBeInTheDocument();
    expect(screen.queryByTestId('curso-promesas')).not.toBeInTheDocument();
    cleanup();

    session.rpc.mockClear();
    const ruta = await propsFor({ vista: 'ruta' });
    expect(ruta.promesas).toBeNull();
    expect(calledNames()).not.toContain('diseno_promesas_of');
    render(<DisenoCursoPage {...ruta} />);
    expect(screen.getByTestId('ruta-falsa')).toBeInTheDocument();
    expect(screen.queryByTestId('curso-legado')).not.toBeInTheDocument();
    expect(screen.queryByTestId('curso-promesas')).not.toBeInTheDocument();
    cleanup();

    session.rpc.mockClear();
    const promesas = await propsFor({});
    expect(calledNames()).toContain('diseno_promesas_of');
    render(<DisenoCursoPage {...promesas} />);
    expect(screen.getByTestId('curso-promesas')).toBeInTheDocument();
    expect(screen.queryByTestId('ruta-falsa')).not.toBeInTheDocument();
    expect(screen.queryByTestId('curso-legado')).not.toBeInTheDocument();
  });
});

describe('who gets the page: exactly who `diseno_page` answers', () => {
  it.each([
    ['no answer (not a reader, a school that is off, an unknown id)', () => (answers.diseno_page = ok(null))],
    ['a failed read', () => (answers.diseno_page = { data: null, error: { message: 'boom' } })],
    ['a read that throws', () => (answers.diseno_page = new Error('network'))],
    ['signed out', () => mocks.getServerSideUser.mockResolvedValue(null)],
    ['held for a password change', () => mocks.getForcedPasswordChangeVerdict.mockResolvedValue('required')],
  ])('%s: "not found", and nothing more is read', async (_label, setUp) => {
    setUp();
    await expect(getServerSideProps(contextFor({}))).resolves.toEqual({ notFound: true });
    expect(calledNames()).not.toContain('diseno_people');
    expect(calledNames()).not.toContain('diseno_promesas_of');
  });

  it('every read uses the person’s own session, never the service client', async () => {
    await propsFor({});
    expect(session.rpc).toHaveBeenCalledWith('diseno_page', { p_diseno_id: DISENO });
    expect(session.rpc).toHaveBeenCalledWith('diseno_people', { p_diseno_id: DISENO });
    expect(session.rpc).toHaveBeenCalledWith('diseno_promesas_of', { p_diseno_id: DISENO });
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });
});

describe('«Hacer una promesa»: the one yellow link, only for the person a cargo', () => {
  it.each(['promesas', 'legado', 'ruta'])('the person a cargo sees it on the tab «%s»', async (vista) => {
    const props = await propsFor({ vista });
    expect(props.isACargo).toBe(true);
    render(<DisenoCursoPage {...props} />);
    const link = screen.getByTestId('curso-hacer-promesa');
    expect(link).toHaveTextContent('Hacer una promesa');
    expect(link).toHaveAttribute('href', `/diseno/${DISENO}/promesas/nueva`);
    expect(screen.getAllByRole('link', { name: 'Hacer una promesa' })).toHaveLength(1);
  });

  it.each([
    ['a collaborator', () => { answers.diseno_people = ok(people(false, true)); mocks.getServerSideUser.mockResolvedValue({ id: IRENE }); }],
    ['the audience or an overseer (the people answer says not a cargo)', () => { answers.diseno_people = ok(people(false)); mocks.getServerSideUser.mockResolvedValue({ id: CARLA }); }],
    ['a person the people answer refuses', () => (answers.diseno_people = ok(null))],
    ['a failed read of that fact', () => (answers.diseno_people = { data: null, error: { message: 'boom' } })],
    ['a read of that fact that throws', () => (answers.diseno_people = new Error('network'))],
    ['an answer not of the function’s form', () => (answers.diseno_people = ok({ can_manage: true }))],
    ['an answer about another diseño', () => (answers.diseno_people = ok({ ...people(true), diseno_id: PROMESA_1 }))],
  ])('%s: no link, on any tab, and the page still opens', async (_label, setUp) => {
    setUp();
    for (const vista of ['promesas', 'legado', 'ruta']) {
      const props = await propsFor({ vista });
      expect(props.isACargo).toBe(false);
      render(<DisenoCursoPage {...props} />);
      expect(screen.queryByTestId('curso-hacer-promesa')).not.toBeInTheDocument();
      expect(screen.queryByText('Hacer una promesa')).not.toBeInTheDocument();
      expect(document.querySelector('a[href$="/promesas/nueva"]')).toBeNull();
      cleanup();
    }
  });
});

describe('the mounted parts', () => {
  it('the aside holds the people (with callerPersonId, isACargo and the year) and the course’s conversation', async () => {
    render(<DisenoCursoPage {...await propsFor({ vista: 'legado' })} />);
    const aside = screen.getByTestId('curso-aside');
    expect(aside.tagName).toBe('ASIDE');
    const personas = within(aside).getByTestId('personas-falsas');
    expect(personas).toHaveAttribute('data-diseno', DISENO);
    expect(personas).toHaveAttribute('data-caller', MARTA);
    expect(personas).toHaveAttribute('data-a-cargo', 'true');
    expect(personas).toHaveAttribute('data-year', '2027');
    expect(personas).toHaveAttribute('data-subject', '5 BASICO A');
    const conversacion = within(aside).getByTestId('conversacion-falsa');
    expect(conversacion).toHaveAttribute('data-diseno', DISENO);
    expect(conversacion).toHaveAttribute('data-promesa', '');
  });

  it('a collaborator: the aside gets her own id and isACargo false', async () => {
    answers.diseno_people = ok(people(false, true));
    mocks.getServerSideUser.mockResolvedValue({ id: IRENE });
    render(<DisenoCursoPage {...await propsFor({})} />);
    const personas = screen.getByTestId('personas-falsas');
    expect(personas).toHaveAttribute('data-caller', IRENE);
    expect(personas).toHaveAttribute('data-a-cargo', 'false');
  });

  it.each([[true], [false]])('the ruta gets the diseño, its label and isACargo = %s', async (aCargo) => {
    answers.diseno_people = ok(people(aCargo));
    render(<DisenoCursoPage {...await propsFor({ vista: 'ruta' })} />);
    const ruta = screen.getByTestId('ruta-falsa');
    expect(ruta).toHaveAttribute('data-diseno', DISENO);
    expect(ruta).toHaveAttribute('data-subject', '5 BASICO A');
    expect(ruta).toHaveAttribute('data-a-cargo', String(aCargo));
  });

  it('the aside is on every tab', async () => {
    for (const vista of ['promesas', 'legado', 'ruta']) {
      render(<DisenoCursoPage {...await propsFor({ vista })} />);
      expect(screen.getByTestId('personas-falsas')).toBeInTheDocument();
      expect(screen.getByTestId('conversacion-falsa')).toBeInTheDocument();
      cleanup();
    }
  });
});

describe('the tab «Promesas»', () => {
  it('each promesa is a link to its page with its sentence, its state in words and its levels', async () => {
    answers.diseno_promesas_of = ok({
      ...LIST,
      promesas: [item({ plazo_vencido: true }), LIST.promesas[1]],
    });
    render(<DisenoCursoPage {...await propsFor({})} />);
    const rows = screen.getAllByTestId('curso-promesa');
    expect(rows).toHaveLength(2);

    const first = within(rows[0]).getByRole('link');
    expect(first).toHaveAttribute('href', `/diseno/promesas/${PROMESA_1}`);
    expect(first).toHaveTextContent(
      'Prometo que en la práctica Construcción de rúbricas, de la vía Evaluación, en el 5° A, nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027.'
    );
    expect(within(rows[0]).getByTestId('curso-promesa-estado')).toHaveTextContent('Prometida');
    expect(within(rows[0]).getByTestId('curso-promesa-plazo-vencido')).toHaveTextContent('Plazo vencido');
    expect(within(rows[0]).getByTestId('curso-promesa-partida')).toHaveAttribute('data-nivel', '1');
    expect(within(rows[0]).getByTestId('curso-promesa-prometido')).toHaveAttribute('data-nivel', '3');
    expect(within(rows[0]).getAllByTestId('nivel-marca')).toHaveLength(2);

    const second = within(rows[1]).getByRole('link');
    expect(second).toHaveAttribute('href', `/diseno/promesas/${PROMESA_2}`);
    expect(second).toHaveTextContent('Prometo que en la práctica Autoevaluación, de la vía Evaluación, en el 5° A, nuestro nivel pasará de … a … al ….');
    expect(within(rows[1]).getByTestId('curso-promesa-estado')).toHaveTextContent('Borrador');
    expect(within(rows[1]).queryByTestId('curso-promesa-plazo-vencido')).not.toBeInTheDocument();
    expect(within(rows[1]).queryByTestId('curso-promesa-niveles')).not.toBeInTheDocument();
  });

  it('what reaches the browser is only what the rows draw (no evidence, condiciones, names or revision)', async () => {
    const props = await propsFor({});
    expect(props.promesas).toEqual([
      { promesaId: PROMESA_1, state: 'prometida', practicaName: 'Construcción de rúbricas', viaName: 'Evaluación', nivelPartida: 1, nivelPrometido: 3, fecha: '2027-11-30', plazoVencido: false },
      { promesaId: PROMESA_2, state: 'borrador', practicaName: 'Autoevaluación', viaName: 'Evaluación', nivelPartida: null, nivelPrometido: null, fecha: null, plazoVencido: false },
    ]);
    expect(JSON.stringify(props)).not.toContain('Las rúbricas del curso');
    expect(JSON.stringify(props)).not.toContain('Lucía Mena');
  });

  it('none, for the person a cargo: a calm empty state that points to «Hacer una promesa»', async () => {
    answers.diseno_promesas_of = ok({ ...LIST, promesas: [] });
    render(<DisenoCursoPage {...await propsFor({})} />);
    const empty = screen.getByTestId('curso-promesas-vacio');
    expect(within(empty).getByRole('heading', { level: 2, name: 'Aún no hay promesas' })).toBeInTheDocument();
    expect(empty).toHaveTextContent('Cuando hagas una promesa, aparecerá aquí. Empieza con «Hacer una promesa».');
  });

  it('none, for anybody else: an empty state that promises nothing', async () => {
    answers.diseno_people = ok(people(false));
    answers.diseno_promesas_of = ok({ ...LIST, promesas: [] });
    render(<DisenoCursoPage {...await propsFor({})} />);
    const empty = screen.getByTestId('curso-promesas-vacio');
    expect(within(empty).getByRole('heading', { level: 2, name: 'No hay promesas para mostrar' })).toBeInTheDocument();
    expect(empty.textContent).toBe('No hay promesas para mostrar');
  });

  it.each([
    ['a refused list (NULL)', () => (answers.diseno_promesas_of = ok(null))],
    ['a failed list', () => (answers.diseno_promesas_of = { data: null, error: { message: 'boom' } })],
    ['a list that throws', () => (answers.diseno_promesas_of = new Error('network'))],
    ['an answer not of the function’s form', () => (answers.diseno_promesas_of = ok({ promesas: 'x' }))],
    ['a list about another diseño', () => (answers.diseno_promesas_of = ok({ ...LIST, diseno_id: PROMESA_1 }))],
  ])('%s is an empty list, never a broken page', async (_label, setUp) => {
    setUp();
    const props = await propsFor({});
    expect(props.promesas).toEqual([]);
    render(<DisenoCursoPage {...props} />);
    expect(screen.getByTestId('curso-promesas-vacio')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '5 BASICO A' })).toBeInTheDocument();
  });
});

describe('nothing of release 4', () => {
  it.each(['promesas', 'legado', 'ruta'])('on the tab «%s», for the person a cargo', async (vista) => {
    answers.diseno_promesas_of = ok({ ...LIST, promesas: [item({ plazo_vencido: true })] });
    const { container } = render(<DisenoCursoPage {...await propsFor({ vista })} />);
    for (const word of ['Avance', 'avance', 'Renegociar', 'renegoci', 'Reclamo', 'Reparación', 'Declarar', 'Cerrar el hito', 'cumplimiento', 'Satisfacción', 'Reconocimiento', 'Revocar']) {
      expect(container.textContent).not.toContain(word);
    }
    // The only buttons on these tabs open contextual help. No release 4 act belongs here.
    const buttons = Array.from(container.querySelectorAll('button'), (button) => button.dataset.testid);
    expect(buttons).toEqual(vista === 'promesas' ? ['guia-g02'] : vista === 'legado' ? ['guia-g01'] : []);
    expect(container.querySelector('video')).toBeNull();
    for (const link of Array.from(container.querySelectorAll('a'))) {
      expect(link.getAttribute('href')).toMatch(
        new RegExp(`^/diseno/(${DISENO}(\\?vista=(legado|ruta)|/promesas/nueva)?|promesas/[0-9a-f-]{36})$`)
      );
    }
  });
});
