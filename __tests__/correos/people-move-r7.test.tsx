// @vitest-environment jsdom
/**
 * Release 7: the screen «Usuarios de la plataforma» and its route moved into the kit; everything host-specific now
 * comes from the host's ONE people file (`lib/correos-host/people.ts`). In GENERA nothing may look different.
 * Invented people only; no network, no database.
 *
 *   G1  GENERA's people file is thin: its source is `STAFF_SOURCE` (filters «Colegio» and «Rol», source
 *       `profiles`, ceiling 50,000, the same check), and the route serves exactly that source.
 *   N   GENERA's screen shows the release-6 words: title, breadcrumbs, description, search label, columns, the
 *       empty text, and the sentence about people who are not offered (N3: now the host's data, same words).
 *   K   the picker without a host sentence ends neutrally (no GENERA word in the kit's default).
 *   K4  an add under a source name the database does not know is refused whole, with nothing written, and the
 *       route's answer says so in plain words.
 *   R   send-back 2: the screen offers exactly the bases the people file's `reason.allowed` lets the route accept,
 *       and asks for the notice version exactly when the route takes it from the request (`fromRecord: false`);
 *       with `fromRecord: true` each person's own record brings it. GENERA's reason fields read as on release 6.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), query: {}, asPath: '/', pathname: '/admin/correos/usuarios' }) }));
vi.mock('../../lib/correos-host/page-guard', () => ({
  correosAdminPage: vi.fn(async (_context: unknown, props: unknown) => ({ props })),
}));
// The frame stands in for GENERA's admin layout; it shows what the page hands it.
vi.mock('../../lib/correos-host/shell', () => ({
  AdminShell: ({ children, pageTitle, breadcrumbs }: { children: React.ReactNode; pageTitle: string; breadcrumbs: { label: string }[] }) => (
    <div data-testid="marco" data-page-title={pageTitle} data-crumbs={breadcrumbs.map((crumb) => crumb.label).join('|')}>
      {children}
    </div>
  ),
}));

import CorreosUsuarios, { getServerSideProps } from '../../pages/admin/correos/usuarios';
import { PEOPLE } from '../../lib/correos-host/people';
import { STAFF_CEILING, STAFF_SOURCE } from '../../lib/correos-host/staff';
import { PickPeople } from '../../components/correos/PickPeople';
import { NOUNS } from '../../lib/correos/labels';
import { peopleRoute, type PeopleSource } from '../../lib/correos/people-source';
import { FROM_RECORD_HELP, columnText, rowName, screenReason, type PeopleScreenReason } from '../../lib/correos/people-screen';
import { LEGAL_BASES, LEGAL_BASIS_LABELS, REASON_MESSAGES, type LegalBasis } from '../../lib/correos/reason';
import { DATABASE_CODE_MESSAGES } from '../../lib/correos/messages';
import { TEST_ACCOUNT_NOT_SENT_TEXT } from '../../lib/correos-host/brand';
import { TEST_ACCOUNT_NOT_SENT_TEXT as SAMPLE_TEST_ACCOUNT_NOT_SENT_TEXT } from '../../kit/correos/host-sample/brand';

/** The words of release 6's `pages/admin/correos/usuarios.tsx` and `PickPeople.tsx`, copied by hand. */
const RELEASE_6 = {
  pageTitle: 'Agregar usuarios de la plataforma',
  crumbs: 'Administración|Correos|Usuarios de la plataforma',
  title: 'Usuarios de la plataforma',
  description: 'Agrega a personas del equipo y de los colegios que tienen un rol activo. Se copian su nombre y su correo tal como están hoy.',
  searchLabel: 'Buscar usuarios por correo o nombre',
  emptyTitle: 'Nadie coincide',
  emptyDescription: 'Solo aparecen usuarios con un rol activo y un correo válido.',
  hiddenMany: 'En esta página hay 2 personas que no se ofrecen: no tienen un correo válido o están vinculadas a un colegio de prueba.',
  hiddenOne: 'En esta página hay 1 persona que no se ofrece: no tienen un correo válido o están vinculadas a un colegio de prueba.',
  /** `components/correos/ReasonFields.tsx` as GENERA's users screen showed it: three bases, none chosen, the version. */
  reasonGroup: '¿De dónde viene el permiso para escribirles?',
  bases: ['Dio su consentimiento en un formulario', 'Tiene una relación de trabajo con nosotros', 'Lo verificamos a mano con la persona'],
  note: 'Nota sobre el permiso',
  version: 'Versión del aviso de privacidad que aceptaron',
  /** `pages/admin/correos/vista-previa.tsx`, the test send held back for a test account (now the host's brand file). */
  testAccountNotSent: 'Tu cuenta está vinculada a un colegio de prueba, y a esas cuentas no les enviamos correos reales.',
};

/** GENERA's reason settings as its page hands them to the screen. */
const GENERA_REASON: PeopleScreenReason = screenReason(PEOPLE.source.reason);

const ANA = { id: '33333333-3333-4333-8333-000000000001', first_name: 'Ana', last_name: 'Inventada', email: 'ana.inventada@example.test' };
const SOLO_CORREO = { id: '33333333-3333-4333-8333-000000000002', first_name: null, last_name: null, email: 'solo.correo@example.test' };

function stubFetch(page: { items: unknown[]; hidden: number; total: number }) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(String(url));
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (String(url).startsWith('/api/admin/correos/listas')) return json({ lists: [] });
      if (String(url).includes('view=setup')) return json({ filters: [], limits: { groupSize: 250, ceiling: STAFF_CEILING, confirmAbove: 200 } });
      return json({ ...page, page: 1, pageSize: 25 });
    })
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('G1: GENERA\'s people file points at its own staff source', () => {
  it('the source is STAFF_SOURCE, unchanged: «Colegio» and «Rol», source profiles, ceiling 50,000', () => {
    expect(PEOPLE.source).toBe(STAFF_SOURCE);
    expect(PEOPLE.source.source).toBe('profiles');
    expect(PEOPLE.source.idsField).toBe('user_ids');
    expect(PEOPLE.source.limits).toEqual({ groupSize: 250, ceiling: 50_000, confirmAbove: 200 });
    expect(PEOPLE.source.filters.map((filter) => [filter.key, filter.label])).toEqual([
      ['colegio', 'Colegio'],
      ['rol', 'Rol'],
    ]);
  });

  it('the page hands the browser only the words and the ids field, as plain data', async () => {
    const result = (await getServerSideProps({ resolvedUrl: '/admin/correos/usuarios' } as never)) as { props: Record<string, unknown> };
    // Send-back 2: the people file's reason settings travel too. GENERA's: every basis, the version from the form.
    expect(result.props).toEqual({ screen: PEOPLE.screen, idsField: 'user_ids', reason: { allowed: null, versionFromForm: true } });
    // Server-side props must survive JSON as they are (no function, no undefined).
    expect(JSON.parse(JSON.stringify(result.props))).toEqual(result.props);
  });
});

describe('N: GENERA\'s screen reads as on release 6', () => {
  it('title, breadcrumbs, description, search, columns, names and the sentence about people not offered', async () => {
    const calls = stubFetch({ items: [ANA, SOLO_CORREO], hidden: 2, total: 4 });
    render(<CorreosUsuarios screen={PEOPLE.screen} idsField="user_ids" reason={GENERA_REASON} />);
    const frame = screen.getByTestId('marco');
    expect(frame).toHaveAttribute('data-page-title', RELEASE_6.pageTitle);
    expect(frame).toHaveAttribute('data-crumbs', RELEASE_6.crumbs);
    expect(screen.getByRole('heading', { name: RELEASE_6.title })).toBeInTheDocument();
    expect(screen.getByText(RELEASE_6.description)).toBeInTheDocument();
    expect(screen.getByTestId('correos-usuarios-buscar')).toHaveAttribute('aria-label', RELEASE_6.searchLabel);
    expect(screen.getByTestId('correos-usuarios-buscar')).toHaveAttribute('placeholder', RELEASE_6.searchLabel);
    expect(screen.getByTestId('correos-nav-usuarios')).toHaveAttribute('aria-current', 'page');

    await waitFor(() => expect(screen.getAllByTestId('correos-usuarios-fila')).toHaveLength(2));
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Marcar a todas las personas de esta página', 'Nombre', 'Correo']);
    const [ana, solo] = screen.getAllByTestId('correos-usuarios-fila');
    // The name in bold (first and last name; the address when there is no name), the address as an address.
    expect(within(ana).getByText('Ana Inventada').tagName).toBe('SPAN');
    expect(within(ana).getByText('Ana Inventada')).toHaveClass('font-semibold');
    expect(within(ana).getByText('Elegir a Ana Inventada')).toBeInTheDocument();
    expect(within(solo).getByText('Elegir a solo.correo@example.test')).toBeInTheDocument();
    expect(within(solo).getAllByText('solo.correo@example.test').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('correos-usuarios-ocultas').textContent).toBe(RELEASE_6.hiddenMany);
    // The screen asks GENERA's route, sends no filter it was not given, and the ids travel as user_ids.
    expect(calls.some((url) => url === '/api/admin/correos/usuarios?view=setup')).toBe(true);
    expect(calls.some((url) => url === '/api/admin/correos/usuarios?page=1')).toBe(true);
  });

  it('the one-person sentence and the empty text', async () => {
    stubFetch({ items: [ANA], hidden: 1, total: 2 });
    render(<CorreosUsuarios screen={PEOPLE.screen} idsField="user_ids" reason={GENERA_REASON} />);
    await waitFor(() => expect(screen.getByTestId('correos-usuarios-ocultas').textContent).toBe(RELEASE_6.hiddenOne));
    cleanup();
    stubFetch({ items: [], hidden: 0, total: 0 });
    render(<CorreosUsuarios screen={PEOPLE.screen} idsField="user_ids" reason={GENERA_REASON} />);
    await waitFor(() => expect(screen.getByText(RELEASE_6.emptyTitle)).toBeInTheDocument());
    expect(screen.getByText(RELEASE_6.emptyDescription)).toBeInTheDocument();
  });

  it('the column text: fields joined, empty ones skipped, else the fallback', () => {
    const [name, address] = PEOPLE.screen.columns;
    expect(columnText(ANA, name)).toBe('Ana Inventada');
    expect(columnText({ ...ANA, last_name: '' }, name)).toBe('Ana');
    expect(columnText(SOLO_CORREO, name)).toBe('solo.correo@example.test');
    expect(columnText(ANA, address)).toBe('ana.inventada@example.test');
    expect(rowName(SOLO_CORREO, PEOPLE.screen.columns)).toBe('solo.correo@example.test');
  });
});

describe('N and K: the preview page\'s sentence for a test account comes from the host\'s brand file', () => {
  it('GENERA keeps its words; the sample\'s sentence has no GENERA word', () => {
    expect(TEST_ACCOUNT_NOT_SENT_TEXT).toBe(RELEASE_6.testAccountNotSent);
    expect(SAMPLE_TEST_ACCOUNT_NOT_SENT_TEXT).not.toMatch(/colegio/i);
    expect(SAMPLE_TEST_ACCOUNT_NOT_SENT_TEXT).toMatch(/prueba/);
    // The page takes the sentence from the host's file and has no GENERA word of its own.
    const page = readFileSync(join(__dirname, '../../pages/admin/correos/vista-previa.tsx'), 'utf8');
    // Release 10: the sentence is the page's answer to the host's own refusal `suppressed_qa` (shared test messages).
    expect(page).toContain("reason === 'suppressed_qa' ? TEST_ACCOUNT_NOT_SENT_TEXT");
    expect(page).not.toMatch(/colegio de prueba/i);
  });
});

describe('K: the kit\'s picker carries no host sentence of its own', () => {
  it('without the host\'s words the sentence ends after «no se ofrecen»', async () => {
    stubFetch({ items: [ANA], hidden: 3, total: 4 });
    render(
      <PickPeople<typeof ANA>
        api="/api/admin/correos/usuarios"
        idsField="user_ids"
        testPrefix="p"
        columns={[{ header: 'Correo', cell: (row) => row.email, primary: true }]}
        noun={NOUNS.usuario}
        searchLabel="Buscar"
        emptyTitle="Nadie"
        emptyDescription="Nadie"
        rowLabel={(row) => row.email}
      />
    );
    await waitFor(() => expect(screen.getByTestId('p-ocultas').textContent).toBe('En esta página hay 3 personas que no se ofrecen.'));
  });
});

describe('K4: a source name the database does not know', () => {
  it('is refused whole, nothing is written, and the answer says so in plain words', async () => {
    // The database as the kit's migrations make it: a source outside the registered ones raises before any row
    // is written (email_add_contacts: source_invalid), so the whole group is refused.
    const registered = ['manual', 'csv_import', 'host_users'];
    const written: unknown[] = [];
    const db = {
      rpc: vi.fn(async (name: string, args: { p_source: string; p_rows: unknown[] }) => {
        if (name !== 'email_add_contacts') throw new Error(`unexpected rpc ${name}`);
        if (!registered.includes(args.p_source)) return { data: null, error: { code: '22023', message: 'email_add_contacts: source_invalid' } };
        written.push(...args.p_rows);
        return { data: { total: args.p_rows.length, accepted: args.p_rows.length, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: 0, memberships_created: 0 }, error: null };
      }),
    } as unknown as SupabaseClient;
    const source: PeopleSource<{ id: string }> = {
      source: 'fuente_no_registrada' as PeopleSource<{ id: string }>['source'],
      idsField: 'user_ids',
      filters: [],
      reason: { fromRecord: false },
      limits: { groupSize: 250, ceiling: null, confirmAbove: 200 },
      messages: { readFailed: 'No se pudo leer (inventado).' },
      async listPage() {
        return { ok: true, items: [], hidden: 0, total: 0, pageSize: 25 };
      },
      async readMatching() {
        return { ok: true, ids: [], found: 0 };
      },
      async checkGroup(_db, ids) {
        return { ok: true, may: new Map(ids.map((id) => [id, { email: `${id.slice(-4)}@example.test` }])) };
      },
    };
    let status = 0;
    let body: any = null;
    const res = { status: (code: number) => ({ json: (value: unknown) => ((status = code), (body = value)) }) };
    await peopleRoute(source).POST(
      {
        query: {},
        body: {
          user_ids: [ANA.id, SOLO_CORREO.id],
          list_ids: ['11111111-1111-4111-8111-111111111111'],
          legal_basis: 'customer_relationship',
          basis_note: 'Nota inventada.',
          consent_notice_version: null,
        },
      },
      res,
      { db, adminId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
    );
    expect(written).toEqual([]);
    expect(status).toBe(400);
    // Release 7: a source name the database does not know is refused whole, so the screen says "not added".
    expect(body.code).toBe('add_refused');
    expect(body.written).toBe('nothing');
    expect(body.error).toBe(DATABASE_CODE_MESSAGES.source_invalid);
    expect(body.error).toContain('No se agregó nada');
    expect(body.counts).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------------------
// R: the screen offers and asks for exactly what the route accepts and records (send-back 2)
// ---------------------------------------------------------------------------------------------------------

type ReasonSettings = PeopleSource<{ id: string }>['reason'];

/** The bases the screen shows, in order, read from the page as drawn. */
function offeredBases(): string[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"][name="correos-usuarios-motivo"]')).map((radio) => radio.value);
}

function renderPage(reason: PeopleScreenReason) {
  stubFetch({ items: [ANA], hidden: 0, total: 1 });
  return render(<CorreosUsuarios screen={PEOPLE.screen} idsField="user_ids" reason={reason} />);
}

/** A people source with the given reason settings whose check gives each person the row `rowFor` builds. */
function sourceWith(reason: ReasonSettings, rowFor: (id: string) => Record<string, string> = (id) => ({ email: `${id.slice(-4)}@example.test` })) {
  const calls: { p_rows: Record<string, string>[]; p_legal_basis: string; p_consent_notice_version: string | null }[] = [];
  const db = {
    rpc: vi.fn(async (_name: string, args: (typeof calls)[number]) => {
      calls.push(args);
      const n = args.p_rows.length;
      return { data: { total: n, accepted: n, duplicate: 0, blocked: 0, left: 0, invalid: 0, contacts_created: n, memberships_created: n }, error: null };
    }),
  } as unknown as SupabaseClient;
  const source: PeopleSource<{ id: string }> = {
    source: 'profiles',
    idsField: 'user_ids',
    filters: [],
    reason,
    limits: { groupSize: 250, ceiling: null, confirmAbove: 200 },
    messages: { readFailed: 'No se pudo leer (inventado).' },
    async listPage() {
      return { ok: true, items: [], hidden: 0, total: 0, pageSize: 25 };
    },
    async readMatching() {
      return { ok: true, ids: [], found: 0 };
    },
    async checkGroup(_db, ids) {
      return { ok: true, may: new Map(ids.map((id) => [id, rowFor(id)])) };
    },
  };
  return { source, db, calls };
}

async function post(reason: ReasonSettings, body: Record<string, unknown>, rowFor?: (id: string) => Record<string, string>) {
  const { source, db, calls } = sourceWith(reason, rowFor);
  let status = 0;
  let answer: any = null;
  const res = { status: (code: number) => ({ json: (value: unknown) => ((status = code), (answer = value)) }) };
  await peopleRoute(source).POST(
    { query: {}, body: { user_ids: [ANA.id, SOLO_CORREO.id], list_ids: ['11111111-1111-4111-8111-111111111111'], ...body } },
    res,
    { db, adminId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
  );
  return { status, answer, calls };
}

describe('R: GENERA\'s reason fields read as on release 6', () => {
  it('all three bases in the same order and words, none chosen, the note, and the version for a consent form', async () => {
    renderPage(GENERA_REASON);
    expect(screen.getByText(RELEASE_6.reasonGroup)).toBeInTheDocument();
    expect(offeredBases()).toEqual([...LEGAL_BASES]);
    RELEASE_6.bases.forEach((label, index) => {
      const radio = screen.getByLabelText(label) as HTMLInputElement;
      expect(radio.value).toBe(LEGAL_BASES[index]);
      expect(radio.checked).toBe(false);
    });
    expect(screen.getByLabelText(RELEASE_6.note, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(FROM_RECORD_HELP)).not.toBeInTheDocument();
    expect(screen.queryByTestId('correos-usuarios-version')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(RELEASE_6.bases[0]));
    expect(screen.getByTestId('correos-usuarios-version')).toBeInTheDocument();
    expect(screen.getByText(RELEASE_6.version)).toBeInTheDocument();
  });
});

describe('R: the screen follows the people file\'s reason settings', () => {
  it('screenReason: all bases when none are named; the named ones in the kit\'s order; the version from the form unless fromRecord', () => {
    expect(screenReason({ fromRecord: false })).toEqual({ allowed: null, versionFromForm: true });
    expect(screenReason({ allowed: ['manual_verified', 'customer_relationship', 'manual_verified'], fromRecord: false })).toEqual({
      allowed: ['customer_relationship', 'manual_verified'],
      versionFromForm: true,
    });
    expect(screenReason({ allowed: ['consent_form'], fromRecord: true })).toEqual({ allowed: ['consent_form'], versionFromForm: false });
    // Plain data: it survives JSON as it is (a server-side prop).
    const settings = screenReason({ allowed: ['consent_form'], fromRecord: true });
    expect(JSON.parse(JSON.stringify(settings))).toEqual(settings);
  });

  it('a narrower allowed: the screen offers only those bases, none chosen', async () => {
    renderPage(screenReason({ allowed: ['customer_relationship', 'manual_verified'], fromRecord: false }));
    await waitFor(() => expect(screen.getAllByTestId('correos-usuarios-fila')).toHaveLength(1));
    expect(offeredBases()).toEqual(['customer_relationship', 'manual_verified']);
    expect(screen.queryByLabelText(LEGAL_BASIS_LABELS.consent_form)).not.toBeInTheDocument();
    for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="correos-usuarios-motivo"]')) expect(radio.checked).toBe(false);
  });

  it('fromRecord: true: a consent form asks for no version, and the screen says each person\'s record brings it', async () => {
    renderPage(screenReason({ allowed: ['consent_form'], fromRecord: true }));
    expect(offeredBases()).toEqual(['consent_form']);
    expect(screen.getByText(FROM_RECORD_HELP)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(LEGAL_BASIS_LABELS.consent_form));
    expect(screen.queryByTestId('correos-usuarios-version')).not.toBeInTheDocument();
    expect(screen.queryByText(RELEASE_6.version)).not.toBeInTheDocument();
  });

  it('fromRecord: true: the route records each person\'s own time and version, and leaves out whoever has none', async () => {
    const own = { basis_recorded_at: '2026-01-02T03:04:05.000Z', consent_notice_version: 'aviso-inventado-3' };
    const { status, answer, calls } = await post(
      { allowed: ['consent_form'], fromRecord: true },
      { legal_basis: 'consent_form', basis_note: 'Nota inventada.', consent_notice_version: null },
      (id) => (id === ANA.id ? { email: 'ana.inventada@example.test', ...own } : { email: 'solo.correo@example.test' })
    );
    expect(status).toBe(200);
    expect(answer.left_out).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0].p_rows).toEqual([{ email: 'ana.inventada@example.test', ...own }]);
    expect(calls[0].p_legal_basis).toBe('consent_form');
  });

  const SETTINGS: ReasonSettings[] = [
    { fromRecord: false },
    { allowed: ['customer_relationship'], fromRecord: false },
    { allowed: ['consent_form', 'manual_verified'], fromRecord: false },
    { allowed: ['consent_form'], fromRecord: true },
    { fromRecord: true },
  ];

  it.each(SETTINGS)('route and screen agree for %j', async (settings) => {
    const shown = screenReason(settings);
    const offered: readonly LegalBasis[] = shown.allowed ?? LEGAL_BASES;
    for (const basis of LEGAL_BASES) {
      // Exactly what the screen sends once the admin has filled in what it shows: basis, note, and the version only
      // where the screen asks for it.
      const asksVersion = basis === 'consent_form' && shown.versionFromForm;
      const sent = await post(settings, { legal_basis: basis, basis_note: 'Nota inventada.', consent_notice_version: asksVersion ? 'v-inventada' : null });
      if (offered.includes(basis)) {
        expect(sent.status, `${basis} offered, so accepted`).toBe(200);
        expect(sent.calls.length + sent.answer.left_out).toBeGreaterThan(0);
        if (sent.calls.length > 0) expect(sent.calls[0].p_consent_notice_version).toBe(asksVersion ? 'v-inventada' : null);
      } else {
        expect(sent.status, `${basis} not offered, so refused`).toBe(400);
        expect(sent.answer.error).toBe(REASON_MESSAGES.basisNotAllowed);
        expect(sent.calls).toHaveLength(0);
      }
      if (basis === 'consent_form' && offered.includes(basis)) {
        // Where the screen asks for the version, the route refuses without it; where it does not, the route never needs it.
        const without = await post(settings, { legal_basis: basis, basis_note: 'Nota inventada.', consent_notice_version: null });
        expect(without.status).toBe(shown.versionFromForm ? 400 : 200);
        if (shown.versionFromForm) expect(without.answer.error).toBe(REASON_MESSAGES.version);
      }
    }
  });
});
