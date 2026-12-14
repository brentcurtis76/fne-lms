// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the rest of the home «Diseño 2027» (`/diseno`). Who reaches it now (the page reads the
 * whole home: Irene with only «Donde colaboro», Lucía with only something waiting) and what each new part shows:
 * the cards' collaborators, promesas by state and contraparte (or the calm line), «Donde colaboro», «Esperan tu
 * respuesta», the one yellow button, nothing of release 4. Invented people and ids; the database and the viewer
 * are fakes.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getServerSideUser: vi.fn(),
  createServiceRoleClient: vi.fn(),
  createPagesServerClient: vi.fn(),
  getForcedPasswordChangeVerdict: vi.fn(),
}));

vi.mock('../../../../../lib/api-auth', () => ({
  getServerSideUser: mocks.getServerSideUser,
  createServiceRoleClient: mocks.createServiceRoleClient,
  getForcedPasswordChangeVerdict: mocks.getForcedPasswordChangeVerdict,
}));
vi.mock('@supabase/auth-helpers-nextjs', () => ({ createPagesServerClient: mocks.createPagesServerClient }));
vi.mock('../../../../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="marco">{children}</div>,
}));
vi.mock('../../../../../components/gestor-nuevo/diseno/visor', () => ({ default: () => <div data-testid="visor-falso" /> }));

import DisenoInicioPage, { getServerSideProps } from '../../../../../pages/diseno/index';
import type { DisenoHomeFull } from '../../../../../lib/diseno/inicio/shapes';
import { promesasLine } from '../../../../../components/gestor-nuevo/diseno/inicio/textos';

const DISENO_5A = '0a5a0000-0000-4000-8000-000000000001';
const DISENO_6B = '0a6b0000-0000-4000-8000-000000000002';
const DISENO_VIA = '0a7c0000-0000-4000-8000-000000000003';
const PROMESA_1 = '0d010000-0000-4000-8000-000000000011';
const PROMESA_2 = '0d020000-0000-4000-8000-000000000012';
const CONDICION_1 = '0e010000-0000-4000-8000-000000000021';

const CURSO_5A = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5 BASICO A', legado_entregado: true,
};
const CURSO_6B = { ...CURSO_5A, diseno_id: DISENO_6B, subject_label: '6 BASICO B', legado_entregado: false };
const EXTRA_5A = {
  diseno_id: DISENO_5A, colaboradores: ['Irene Soto', 'Bruno Lagos'], colaboradores_count: 2,
  promesas_por_estado: { prometida: 1, propuesta: 1, borrador: 2 }, contraparte_name: 'Lucía Mena',
};
const EXTRA_6B = { diseno_id: DISENO_6B, colaboradores: [], colaboradores_count: 0, promesas_por_estado: {}, contraparte_name: null };
const DONDE_5A = {
  diseno_id: DISENO_5A, school_id: 501, school_name: 'Colegio Los Aromos', year: 2027, subject_kind: 'course',
  subject_label: '5 BASICO A', legado_entregado: true, a_cargo_name: 'Marta Ríos', colaboradores: ['Irene Soto'],
  colaboradores_count: 1, promesas_por_estado: { borrador: 2 }, contraparte_name: 'Lucía Mena',
};
const ESPERA_CONTRAPARTE = {
  promesa_id: PROMESA_1, diseno_id: DISENO_5A, subject_kind: 'course', subject_label: '5 BASICO A',
  realizador_name: 'Marta Ríos', practica_name: 'Lectura compartida', as: 'contraparte', condicion_id: null,
  condicion_texto: null, since: '2027-03-10T15:00:00+00:00', proposal_round: 1, revision: 3,
};
const ESPERA_PROVIDER = {
  promesa_id: PROMESA_2, diseno_id: DISENO_5A, subject_kind: 'course', subject_label: '5 BASICO A',
  realizador_name: 'Marta Ríos', practica_name: 'Lectura compartida', as: 'provider', condicion_id: CONDICION_1,
  condicion_texto: 'Traspasar el material de proyectos del 4° A', since: '2027-03-11T15:00:00+00:00', proposal_round: 1, revision: 3,
};
const COMENTARIOS_5A = { diseno_id: DISENO_5A, school_name: 'Colegio Los Aromos', subject_kind: 'course', subject_label: '5 BASICO A', open: 2 };

const HOME_EMPTY = { mis_cursos: [], mi_informe: [] };
const MORE_EMPTY = { cursos: [], donde_colaboro: [], esperan: { promesas: [], comentarios: [] } };

const context = {} as any;
const session = { rpc: vi.fn(), from: vi.fn() };
const service = { rpc: vi.fn(), from: vi.fn() };

function world(home: unknown, more: unknown) {
  session.rpc.mockImplementation(async (name: string) => {
    if (name === 'diseno_home') return { data: home, error: null };
    if (name === 'diseno_home_more') return { data: more, error: null };
    return { data: null, error: { message: 'unexpected' } };
  });
}

async function pageFor(home: unknown, more: unknown) {
  world(home, more);
  const result = (await getServerSideProps(context)) as { props: { home: DisenoHomeFull } };
  return render(<DisenoInicioPage home={result.props.home} />);
}

function links(container: HTMLElement): Array<string | null> {
  return Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
}

/** Release 4's acts and pieces: never offered in release 3, not even disabled. */
const RELEASE_4 = ['Avance', 'avance', 'Cerrar hito', 'Reclamo', 'reclamo', 'Renegociar', 'Declarar cumplimiento', 'Leer el legado', 'Tu próximo paso'];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-3' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('getServerSideProps, release 3', () => {
  it('reads both parts of the home with the person’s own session, never the service client, and nothing else', async () => {
    world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A] });
    const result = await getServerSideProps(context);
    expect(result).toHaveProperty('props.home.misCursosMas.0.contraparteName', 'Lucía Mena');
    expect(session.rpc).toHaveBeenCalledTimes(2);
    expect(session.rpc).toHaveBeenCalledWith('diseno_home');
    expect(session.rpc).toHaveBeenCalledWith('diseno_home_more');
    expect(session.from).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
    expect(service.from).not.toHaveBeenCalled();
  });

  it.each([
    ['a person with nothing', () => world(HOME_EMPTY, MORE_EMPTY)],
    ['a failed second read (never half a home)', () => world({ mis_cursos: [CURSO_5A], mi_informe: [] }, null)],
    ['a second read without its keys', () => world({ mis_cursos: [CURSO_5A], mi_informe: [] }, { cursos: [] })],
  ])('%s gets "not found" as today', async (_label, setUp) => {
    setUp();
    await expect(getServerSideProps(context)).resolves.toEqual({ notFound: true });
  });

  it('Irene, only a collaborator (S7), and Lucía, only waited for (S24), get their home, not "not found"', async () => {
    world(HOME_EMPTY, { ...MORE_EMPTY, donde_colaboro: [DONDE_5A] });
    await expect(getServerSideProps(context)).resolves.toHaveProperty('props.home.dondeColaboro.0.disenoId', DISENO_5A);
    world(HOME_EMPTY, { ...MORE_EMPTY, esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    await expect(getServerSideProps(context)).resolves.toHaveProperty('props.home.esperan.promesas.0.promesaId', PROMESA_1);
  });
});

describe('the page, release 3', () => {
  it('Marta: her card shows the collaborators and their count, the promesas by state with their words, and the contraparte', async () => {
    const { container } = await pageFor({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A] });
    expect(screen.getByText('Recibes el legado de tu curso y diseñas el año con quienes participan en él.')).toBeInTheDocument();
    const card = screen.getByTestId('mis-cursos-item');
    expect(within(card).getByRole('heading', { name: '5° A · 2027' })).toBeInTheDocument();
    expect(within(card).getByText('Colegio Los Aromos')).toBeInTheDocument();
    expect(within(card).getByText('Legado recibido')).toBeInTheDocument();
    const personas = within(card).getByTestId('mis-cursos-personas');
    expect(personas).toHaveTextContent('Personas');
    expect(within(personas).getByText('Irene Soto, Bruno Lagos')).toBeInTheDocument();
    expect(within(personas).getByText('2 colaboran')).toBeInTheDocument();
    const promesas = within(card).getByTestId('mis-cursos-promesas');
    expect(promesas).toHaveTextContent('Promesas');
    expect(promesas).toHaveTextContent('1 prometida · 1 propuesta · 2 borradores');
    const contraparte = within(card).getByTestId('mis-cursos-contraparte');
    expect(contraparte).toHaveTextContent('Contraparte');
    expect(within(contraparte).getByText('Lucía Mena')).toBeInTheDocument();
    const abrir = within(card).getByTestId('mis-cursos-abrir');
    expect(abrir).toHaveAttribute('href', `/diseno/${DISENO_5A}`);
    expect(abrir).toHaveTextContent('Abrir el diseño');
    expect(abrir).toHaveAccessibleName('Abrir el diseño del 5° A');
    expect(screen.queryByTestId('esperan')).not.toBeInTheDocument();
    expect(screen.queryByTestId('donde-colaboro')).not.toBeInTheDocument();
    expect(links(container)).toEqual([`/diseno/${DISENO_5A}`]);
  });

  it('Marta without a contraparte: the calm line of PRD 3.2; no collaborators and no promesas said plainly', async () => {
    await pageFor({ mis_cursos: [CURSO_6B], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_6B] });
    const card = screen.getByTestId('mis-cursos-item');
    expect(within(card).getByText('Tu colegio aún no te ha asignado una contraparte')).toBeInTheDocument();
    expect(within(card).getByText('Aún nadie colabora en este diseño')).toBeInTheDocument();
    expect(within(card).getByText('Aún no hay promesas')).toBeInTheDocument();
    expect(within(card).getByText('Aún sin legado')).toBeInTheDocument();
  });

  it('one yellow button: only the first card’s «Abrir el diseño»; the others are outline', async () => {
    await pageFor({ mis_cursos: [CURSO_5A, CURSO_6B], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A, EXTRA_6B] });
    const [first, second] = screen.getAllByTestId('mis-cursos-abrir');
    expect(first.className).toContain('bg-brand_accent');
    expect(second.className).not.toContain('bg-brand_accent');
    expect(screen.getByText('2 cursos a tu cargo')).toBeInTheDocument();
  });

  it('Irene, only a collaborator: «Donde colaboro» with course, year, person a cargo, school, promesas and a link; nothing else', async () => {
    const { container } = await pageFor(HOME_EMPTY, { ...MORE_EMPTY, donde_colaboro: [DONDE_5A] });
    expect(screen.queryByText('Mis cursos')).not.toBeInTheDocument();
    expect(screen.queryByText('Mi informe 2026')).not.toBeInTheDocument();
    expect(screen.queryByText('Esperan tu respuesta')).not.toBeInTheDocument();
    const section = screen.getByTestId('donde-colaboro');
    expect(within(section).getByRole('heading', { level: 2, name: 'Donde colaboro' })).toBeInTheDocument();
    expect(within(section).getByText('1 curso')).toBeInTheDocument();
    const item = within(section).getByTestId('donde-colaboro-item');
    expect(within(item).getByRole('heading', { name: '5° A · 2027 · a cargo: Marta Ríos' })).toBeInTheDocument();
    expect(within(item).getByText('Colegio Los Aromos')).toBeInTheDocument();
    expect(within(item).getByText('2 borradores')).toBeInTheDocument();
    const abrir = within(item).getByTestId('donde-colaboro-abrir');
    expect(abrir).toHaveAttribute('href', `/diseno/${DISENO_5A}`);
    expect(abrir).toHaveTextContent('Abrir');
    expect(abrir).toHaveAccessibleName('Abrir el diseño del 5° A');
    expect(links(container)).toEqual([`/diseno/${DISENO_5A}`]);
  });

  it('Lucía, only waited for: «Esperan tu respuesta» first, the proposal and a link to the promesa', async () => {
    const { container } = await pageFor(HOME_EMPTY, { ...MORE_EMPTY, esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    const section = screen.getByTestId('esperan');
    expect(within(section).getByRole('heading', { level: 2, name: 'Esperan tu respuesta' })).toBeInTheDocument();
    expect(within(section).getByText('1 pendiente')).toBeInTheDocument();
    const item = within(section).getByTestId('esperan-promesa');
    expect(within(item).getByRole('heading', { name: 'Marta Ríos te propone una promesa: «Lectura compartida»' })).toBeInTheDocument();
    expect(within(item).getByText('Eres su contraparte para el 5° A. Léela y acéptala, o devuélvela con un comentario.')).toBeInTheDocument();
    expect(within(item).getByText('Te la envió el 10 de marzo de 2027')).toBeInTheDocument();
    const abrir = within(item).getByTestId('esperan-promesa-abrir');
    expect(abrir).toHaveAttribute('href', `/diseno/promesas/${PROMESA_1}`);
    expect(abrir).toHaveTextContent('Ver y responder');
    expect(links(container)).toEqual([`/diseno/promesas/${PROMESA_1}`]);
    expect(screen.queryByText('Mis cursos')).not.toBeInTheDocument();
    expect(screen.queryByText('Donde colaboro')).not.toBeInTheDocument();
  });

  it('a person a cargo of nothing reads what waits for her and where she takes part; a person with a course keeps the legado sentence', async () => {
    const aCargo = 'Recibes el legado de tu curso y diseñas el año con quienes participan en él.';
    const sinCurso = 'Aquí está lo que espera tu respuesta y los diseños en los que participas.';
    await pageFor(HOME_EMPTY, { ...MORE_EMPTY, esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    expect(screen.getByText(sinCurso)).toBeInTheDocument();
    expect(screen.queryByText(aCargo)).not.toBeInTheDocument();
    cleanup();
    await pageFor(HOME_EMPTY, { ...MORE_EMPTY, donde_colaboro: [DONDE_5A] });
    expect(screen.getByText(sinCurso)).toBeInTheDocument();
    cleanup();
    await pageFor({ mis_cursos: [CURSO_5A], mi_informe: [] }, { ...MORE_EMPTY, cursos: [EXTRA_5A], esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } });
    expect(screen.getByText(aCargo)).toBeInTheDocument();
    expect(screen.queryByText(sinCurso)).not.toBeInTheDocument();
  });

  it('Raúl, named in a condición, and Marta’s open comments: each item with its words and its link; the block comes before «Mis cursos»', async () => {
    const { container } = await pageFor(
      { mis_cursos: [CURSO_5A], mi_informe: [] },
      { ...MORE_EMPTY, cursos: [EXTRA_5A], esperan: { promesas: [ESPERA_PROVIDER], comentarios: [COMENTARIOS_5A] } }
    );
    const section = screen.getByTestId('esperan');
    expect(within(section).getByText('2 pendientes')).toBeInTheDocument();
    const promesa = within(section).getByTestId('esperan-promesa');
    expect(within(promesa).getByRole('heading', { name: 'Marta Ríos necesita algo de ti: «Traspasar el material de proyectos del 4° A»' })).toBeInTheDocument();
    expect(
      within(promesa).getByText('Es una condición de una promesa suya para el 5° A. Si respondes «Cuenta conmigo», Marta Ríos podrá contar con tu aporte para cumplirla.')
    ).toBeInTheDocument();
    expect(within(promesa).getByText('Te lo pidió el 11 de marzo de 2027')).toBeInTheDocument();
    expect(within(promesa).getByTestId('esperan-promesa-abrir')).toHaveAttribute('href', `/diseno/promesas/${PROMESA_2}`);
    const comentarios = within(section).getByTestId('esperan-comentarios');
    expect(within(comentarios).getByRole('heading', { name: '2 comentarios por responder en el diseño del 5° A' })).toBeInTheDocument();
    expect(within(comentarios).getByText('Colegio Los Aromos')).toBeInTheDocument();
    const abrir = within(comentarios).getByTestId('esperan-comentarios-abrir');
    expect(abrir).toHaveAttribute('href', `/diseno/${DISENO_5A}`);
    expect(abrir).toHaveAccessibleName('Abrir el diseño del 5° A');
    const order = Array.from(container.querySelectorAll('section')).map((s) => s.getAttribute('data-testid'));
    expect(order).toEqual(['esperan', 'mis-cursos']);
    // No answer is given on the home: no «Cuenta conmigo» or «No puedo» button.
    expect(screen.queryByRole('button', { name: /Cuenta conmigo|No puedo/ })).not.toBeInTheDocument();
  });

  it('everything at once: the order of the sections, and nothing of release 4 anywhere', async () => {
    const { container } = await pageFor(
      { mis_cursos: [CURSO_5A], mi_informe: [] },
      { cursos: [EXTRA_5A], donde_colaboro: [{ ...DONDE_5A, diseno_id: DISENO_VIA, subject_kind: 'via', subject_label: 'Liderazgo', a_cargo_name: null }], esperan: { promesas: [ESPERA_CONTRAPARTE], comentarios: [] } }
    );
    const order = Array.from(container.querySelectorAll('section')).map((s) => s.getAttribute('data-testid'));
    expect(order).toEqual(['esperan', 'mis-cursos', 'donde-colaboro']);
    const via = screen.getByTestId('donde-colaboro-item');
    expect(within(via).getByRole('heading', { name: 'Liderazgo · 2027' })).toBeInTheDocument();
    expect(within(via).getByTestId('donde-colaboro-abrir')).toHaveAccessibleName('Abrir el diseño de la vía Liderazgo');
    for (const word of RELEASE_4) expect(container.textContent).not.toContain(word);
    expect(container.querySelectorAll('button[disabled], a[aria-disabled="true"]')).toHaveLength(0);
  });

  it('a person of release 2 with nothing new: the card exactly as today (stored name, «Abrir», no extras)', async () => {
    await pageFor({ mis_cursos: [CURSO_5A], mi_informe: [] }, MORE_EMPTY);
    expect(screen.getByText('El legado de los cursos que tienes a cargo en 2027 y tu informe 2026.')).toBeInTheDocument();
    const card = screen.getByTestId('mis-cursos-item');
    expect(within(card).getByText('5 BASICO A · 2027')).toBeInTheDocument();
    expect(within(card).getByTestId('mis-cursos-abrir')).toHaveTextContent(/^Abrir$/);
    expect(within(card).queryByTestId('mis-cursos-detalle')).not.toBeInTheDocument();
  });
});

describe('promesasLine', () => {
  it('says each state with its word, singular and plural, made first and drafts last; none is null', () => {
    expect(promesasLine({})).toBeNull();
    expect(promesasLine({ borrador: 0 })).toBeNull();
    expect(promesasLine({ devuelta: 1, revocada: 3, prometida: 2 })).toBe('2 prometidas · 3 revocadas · 1 devuelta');
    expect(promesasLine({ borrador: 1, propuesta: 2 })).toBe('2 propuestas · 1 borrador');
    expect(promesasLine({ prometida: 1, propuesta: 1, borrador: 1 })).toBe('1 prometida · 1 propuesta · 1 borrador');
  });
});
