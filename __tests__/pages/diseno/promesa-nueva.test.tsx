// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the page that writes a promesa (`/diseno/<id>/promesas/nueva`), its first data and who
 * gets it. The person a cargo reads it (a new promesa, a draft, a returned one); anybody else, a wrong id, a school
 * switched off, a failed read and anybody signed out get the same "not found" as a wrong address (S20, S24); a
 * promesa in another state sends the person to its page. The database answers and the viewer are fakes; invented
 * people and ids.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  default: ({ children, breadcrumbs }: { children: React.ReactNode; breadcrumbs: Array<{ label: string; href?: string }> }) => (
    <div data-testid="marco">
      <nav aria-label="Migas">{breadcrumbs.map((b) => `${b.label}${b.href ? `→${b.href}` : ''}`).join(' / ')}</nav>
      {children}
    </div>
  ),
}));
vi.mock('../../../components/gestor-nuevo/diseno/formulario/FormularioPromesa', () => ({
  default: (props: {
    view: { state: string } | null;
    practicaInicial: string | null;
    subjectLabel: string;
    year: number;
    subjectKind: string;
    legado: { versionId: string } | null;
  }) => (
    <div
      data-testid="formulario-falso"
      data-legado={props.legado?.versionId ?? ''}
      data-tipo={props.subjectKind}
      data-estado={props.view?.state ?? 'nueva'}
      data-practica={props.practicaInicial ?? ''}
      data-curso={props.subjectLabel}
      data-anio={props.year}
    />
  ),
}));

import NuevaPromesaPage, { getServerSideProps } from '../../../pages/diseno/[id]/promesas/nueva';
import { DISENO, FORM, PROMESA, viewAnswer } from '../../components/gestor-nuevo/diseno/formulario/fixtures';

const PAGE = {
  diseno_id: DISENO,
  school_id: 501,
  school_name: 'Colegio Los Aromos',
  year: 2027,
  subject_kind: 'course',
  subject_label: '5 BASICO A',
  area: null,
  a_cargo_name: 'Marta Ríos',
  legado: {
    informe_id: '0c5a0000-0000-4000-8000-000000000003',
    informe_year: 2026,
    informe_subject_label: '5° A',
    version_id: '0b5a0000-0000-4000-8000-000000000009',
    version_no: 1,
    title: 'Informe del 5° A · 2026',
    authors: [],
    written_on: null,
    covers_whole_course: true,
    vias: [],
    via_labels: [],
    informe_persons: ['Tomás Vera'],
    delivered_at: null,
  },
};

type Db = { form?: unknown; page?: unknown; view?: unknown; former?: boolean; error?: string };
let db: Db;
const session = {
  rpc: vi.fn(async (name: string) => {
    if (db.error === name) return { data: null, error: { message: 'boom' } };
    if (name === 'diseno_promesa_form') return { data: db.form ?? null, error: null };
    if (name === 'diseno_return_to_panel') return { data: db.former ?? false, error: null };
    if (name === 'diseno_page') return { data: db.page ?? null, error: null };
    if (name === 'diseno_promesa_view') return { data: db.view ?? null, error: null };
    return { data: null, error: null };
  }),
  from: vi.fn(),
};
const service = { rpc: vi.fn(), from: vi.fn() };
const contextFor = (id: unknown, query: Record<string, string> = {}) => ({ params: { id }, query }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  db = { form: FORM, page: PAGE };
  mocks.getServerSideUser.mockResolvedValue({ id: 'cuenta-inventada-1' });
  mocks.getForcedPasswordChangeVerdict.mockResolvedValue('allowed');
  mocks.createPagesServerClient.mockReturnValue(session);
  mocks.createServiceRoleClient.mockReturnValue(service);
});

describe('getServerSideProps', () => {
  it('a new promesa for the person a cargo: the form first, with the person’s own session', async () => {
    const result = (await getServerSideProps(contextFor(DISENO))) as { props: Record<string, unknown> };
    expect(session.rpc.mock.calls[0]).toEqual(['diseno_promesa_form', { p_diseno_id: DISENO }]);
    expect(session.rpc).toHaveBeenCalledWith('diseno_page', { p_diseno_id: DISENO });
    expect(service.rpc).not.toHaveBeenCalled();
    expect(result.props).toMatchObject({
      disenoId: DISENO,
      year: 2027,
      subjectKind: 'course',
      subjectLabel: '5 BASICO A',
      view: null,
      practicaInicial: null,
      legado: { title: 'Informe del 5° A · 2026' },
    });
    expect((result.props.form as { contraparte: unknown }).contraparte).toEqual({ status: 'resolved', name: 'Lucía Mena' });
  });

  it('?practica= passes through for a new promesa', async () => {
    const result = (await getServerSideProps(contextFor(DISENO, { practica: 'k-rubricas' }))) as { props: { practicaInicial: string } };
    expect(result.props.practicaInicial).toBe('k-rubricas');
  });

  it('only the former assignment check follows a denied form read', async () => {
    db.form = null;
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ notFound: true });
    expect(session.rpc).toHaveBeenCalledTimes(2);
    expect(session.rpc).toHaveBeenLastCalledWith('diseno_return_to_panel', { p_id: DISENO });
  });

  it('gives a former owner only the return link, without any course data', async () => {
    db = { form: null, former: true };
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ props: { returnToPanel: true } });
  });

  it('a malformed id, a malformed promesa id, signed out, a forced password change, a failed read: not found', async () => {
    expect(await getServerSideProps(contextFor('no-es-un-id'))).toEqual({ notFound: true });
    expect(await getServerSideProps(contextFor(DISENO, { promesa: 'x' }))).toEqual({ notFound: true });
    expect(session.rpc).not.toHaveBeenCalled();
    mocks.getServerSideUser.mockResolvedValueOnce(null);
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ notFound: true });
    mocks.getForcedPasswordChangeVerdict.mockResolvedValueOnce('forced');
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ notFound: true });
    db.error = 'diseno_promesa_form';
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ notFound: true });
    db.error = undefined;
    db.page = null;
    expect(await getServerSideProps(contextFor(DISENO))).toEqual({ notFound: true });
  });

  it('a draft of this diseño is edited; its view comes with the props', async () => {
    db.view = viewAnswer();
    const result = (await getServerSideProps(contextFor(DISENO, { promesa: PROMESA }))) as { props: { view: { promesa_id: string; revision: number; state: string } } };
    expect(session.rpc).toHaveBeenCalledWith('diseno_promesa_view', { p_promesa_id: PROMESA });
    expect(result.props.view).toMatchObject({ promesa_id: PROMESA, revision: 4, state: 'borrador' });
  });

  it('a returned promesa is edited too', async () => {
    db.view = viewAnswer({ state: 'devuelta', puede: [{ act: 'editar' }, { act: 'proponer' }, { act: 'retirar' }] });
    const result = (await getServerSideProps(contextFor(DISENO, { promesa: PROMESA }))) as { props: { view: { state: string } } };
    expect(result.props.view.state).toBe('devuelta');
  });

  it('a promesa in another state sends the person to its page', async () => {
    db.view = viewAnswer({ state: 'propuesta', puede: [{ act: 'retirar' }] });
    expect(await getServerSideProps(contextFor(DISENO, { promesa: PROMESA }))).toEqual({
      redirect: { destination: `/diseno/promesas/${PROMESA}`, permanent: false },
    });
  });

  it('a promesa of another diseño, or one nobody may read: not found', async () => {
    db.view = viewAnswer({ diseno_id: '0a5a0000-0000-4000-8000-0000000000ff' });
    expect(await getServerSideProps(contextFor(DISENO, { promesa: PROMESA }))).toEqual({ notFound: true });
    db.view = null;
    expect(await getServerSideProps(contextFor(DISENO, { promesa: PROMESA }))).toEqual({ notFound: true });
  });
});

describe('the legado beside the form (PRD 9 row 5)', () => {
  it('passes the page’s whole legado and its subjectKind, from the same diseno_page read: no new read', async () => {
    const result = (await getServerSideProps(contextFor(DISENO))) as { props: Record<string, unknown> };
    expect(session.rpc.mock.calls.map(([name]) => name)).toEqual(['diseno_promesa_form', 'diseno_page']);
    expect(service.rpc).not.toHaveBeenCalled();
    expect(result.props.subjectKind).toBe('course');
    expect(result.props.legado).toEqual({
      informeId: PAGE.legado.informe_id,
      informeYear: 2026,
      informeSubjectLabel: '5° A',
      versionId: PAGE.legado.version_id,
      versionNo: 1,
      title: 'Informe del 5° A · 2026',
      authors: [],
      writtenOn: null,
      coversWholeCourse: true,
      viaLabels: [],
      informePersons: ['Tomás Vera'],
      deliveredAt: null,
    });
  });

  it('a vía passes its subjectKind; no legado passes null', async () => {
    db.page = { ...PAGE, subject_kind: 'via', subject_label: 'Liderazgo', area: 'liderazgo', legado: null };
    const result = (await getServerSideProps(contextFor(DISENO))) as { props: Record<string, unknown> };
    expect(result.props.subjectKind).toBe('via');
    expect(result.props.legado).toBeNull();
  });

  it('the form is given the legado and the subjectKind', async () => {
    const result = (await getServerSideProps(contextFor(DISENO))) as { props: React.ComponentProps<typeof NuevaPromesaPage> };
    render(<NuevaPromesaPage {...result.props} />);
    expect(screen.getByTestId('formulario-falso').getAttribute('data-legado')).toBe(PAGE.legado.version_id);
    expect(screen.getByTestId('formulario-falso').getAttribute('data-tipo')).toBe('course');
  });
});

describe('the page', () => {
  it('draws the form inside the frame with the crumbs «Diseño 2027 / 5° A / Nueva promesa»', async () => {
    const result = (await getServerSideProps(contextFor(DISENO))) as { props: React.ComponentProps<typeof NuevaPromesaPage> };
    render(<NuevaPromesaPage {...result.props} />);
    expect(screen.getByRole('navigation', { name: 'Migas' }).textContent).toBe(
      `Diseño 2027→/diseno / 5° A→/diseno/${DISENO} / Nueva promesa`
    );
    expect(screen.getByTestId('formulario-falso').getAttribute('data-estado')).toBe('nueva');
    expect(screen.getByTestId('formulario-falso').getAttribute('data-anio')).toBe('2027');
  });
});
