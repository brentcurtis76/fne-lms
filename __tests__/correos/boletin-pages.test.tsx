// @vitest-environment jsdom
/**
 * The three public newsletter pages (Correos release 2), page side, named by scenario id. The server side is
 * tested in boletin-routes.test.ts and lib/correos/__tests__; here every answer of a route is a fake `fetch`.
 * Invented addresses only.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

// The public layout's own effects (scroll, cursor, reveal) are not under test: a frame that shows its head tags.
vi.mock('../../components/site/SiteLayout', () => ({
  default: ({ title, head, children }: { title: string; head?: React.ReactNode; children: React.ReactNode }) => (
    <div data-testid="layout" data-title={title}>
      <div data-testid="layout-head">{head}</div>
      <main>{children}</main>
    </div>
  ),
}));

import BoletinPage from '../../pages/boletin/index';
import BoletinConfirmar, { getServerSideProps as confirmarProps } from '../../pages/boletin/confirmar';
import BoletinPreferencias, { getServerSideProps as preferenciasProps } from '../../pages/boletin/preferencias';
import {
  changedChoices,
  confirmViewFor,
  emptySignup,
  initialTicks,
  readPreferencesAnswer,
  shownLists,
  signupBody,
  signupOutcome,
  tokenFromQuery,
  type PreferencesAnswer,
} from '../../components/correos/boletin/logic';
import { BOLETIN_WORDING as W } from '../../lib/correos-host/boletin-wording';

const TOKEN = '6f0c1f7e-3a52-4c1e-9d3b-1b2a3c4d5e6f';
const PUBLIC_A = '11111111-1111-4111-8111-111111111111';
const PUBLIC_B = '22222222-2222-4222-8222-222222222222';
const PRIVATE_L = '33333333-3333-4333-8333-333333333333';

interface Call {
  url: string;
  method: string;
  body: any;
}

/** A fetch that records every call and answers from a list of [status, body], in order. */
function fakeFetch(answers: Array<[number, unknown]>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const [status, body] = answers.shift() ?? [500, { ok: false }];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

let logged: unknown[][] = [];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The token is never written to the console (W4). */
function expectTokenNeverLogged() {
  expect(JSON.stringify(logged)).not.toContain(TOKEN);
}

/** No link on the page carries the token (W4). */
function expectTokenInNoLink(container: HTMLElement) {
  for (const anchor of Array.from(container.querySelectorAll('a'))) expect(anchor.getAttribute('href') ?? '').not.toContain(TOKEN);
}

function consentBox(): HTMLInputElement {
  return screen.getByTestId('boletin-consentimiento') as HTMLInputElement;
}

// ---------------------------------------------------------------------------------------------------------
describe('/boletin: the form', () => {
  it('S2: the consent box is not ticked when the page loads', () => {
    fakeFetch([]);
    render(<BoletinPage />);
    expect(consentBox()).not.toBeChecked();
    expect(emptySignup().consent).toBe(false);
  });

  it('S2: without the box the form does not submit (no request), and says what is missing', async () => {
    const calls = fakeFetch([]);
    render(<BoletinPage />);
    fireEvent.change(screen.getByTestId('boletin-correo'), { target: { value: 'ana.prueba@example.test' } });
    fireEvent.click(screen.getByTestId('boletin-enviar'));
    expect(await screen.findByText(W.form.errors.consentMissing)).toBeInTheDocument();
    expect(screen.getByTestId('boletin-error')).toHaveAttribute('role', 'alert');
    expect(calls).toHaveLength(0);
  });

  it('S2: after a failed send the box is unticked again', async () => {
    const calls = fakeFetch([[400, { ok: false, error: 'invalid_address', message: 'x' }]]);
    render(<BoletinPage />);
    fireEvent.change(screen.getByTestId('boletin-correo'), { target: { value: 'no-es-un-correo' } });
    fireEvent.click(consentBox());
    expect(consentBox()).toBeChecked();
    fireEvent.click(screen.getByTestId('boletin-enviar'));
    expect(await screen.findByTestId('boletin-error')).toHaveTextContent(W.form.errors.invalidAddress);
    expect(calls).toHaveLength(1);
    expect(consentBox()).not.toBeChecked();
    // The address field is marked and tied to its message.
    expect(screen.getByTestId('boletin-correo')).toHaveAttribute('aria-invalid', 'true');
  });

  it('S2: a page brought back by the browser (back button) has the box unticked', async () => {
    fakeFetch([]);
    render(<BoletinPage />);
    fireEvent.click(consentBox());
    expect(consentBox()).toBeChecked();
    await act(async () => {
      const event = new Event('pageshow') as PageTransitionEvent;
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
    });
    expect(consentBox()).not.toBeChecked();
  });

  it('S2: the consent wording and the privacy link come before the button', () => {
    fakeFetch([]);
    render(<BoletinPage />);
    const note = screen.getByTestId('boletin-consentimiento-nota');
    const button = screen.getByTestId('boletin-enviar');
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note).toHaveTextContent(W.form.consentNote);
    expect(screen.getByTestId('boletin-privacidad')).toHaveAttribute('href', '/privacidad');
    expect(consentBox()).toHaveAttribute('aria-describedby', expect.stringContaining('boletin-consentimiento-nota'));
  });

  it('S8: the one box says 18 or older and accepting, in the draft’s words', () => {
    fakeFetch([]);
    render(<BoletinPage />);
    expect(screen.getByLabelText(W.form.consentBox)).toBe(consentBox());
    expect(W.form.consentBox).toMatch(/mayor de 18 años/);
  });

  it('S1, S3: an accepted send shows "revisa tu correo", whatever the address', async () => {
    const calls = fakeFetch([[200, { ok: true, state: 'received' }]]);
    render(<BoletinPage />);
    fireEvent.change(screen.getByTestId('boletin-correo'), { target: { value: ' ana.prueba@example.test ' } });
    fireEvent.change(screen.getByTestId('boletin-nombre'), { target: { value: 'Ana' } });
    fireEvent.click(consentBox());
    fireEvent.click(screen.getByTestId('boletin-enviar'));
    expect(await screen.findByTestId('boletin-recibido')).toHaveTextContent(W.received.text);
    expect(screen.getByTestId('boletin-titulo')).toHaveTextContent(W.received.title);
    expect(calls[0]).toEqual({
      url: '/api/boletin/suscribir',
      method: 'POST',
      body: { email: 'ana.prueba@example.test', name: 'Ana', consent: true, website: '' },
    });
    // One view for every 200: the page has nothing that could tell a known address from a new one.
    expect(signupOutcome(200, { ok: true, state: 'received' })).toBe('received');
  });

  it('S5: the trap field is off screen, out of the tab order and hidden from screen readers', () => {
    fakeFetch([]);
    render(<BoletinPage />);
    const trap = screen.getByTestId('boletin-website') as HTMLInputElement;
    expect(trap.name).toBe('website');
    expect(trap.tabIndex).toBe(-1);
    expect(trap.getAttribute('autocomplete')).toBe('off');
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(trap.closest('[aria-hidden="true"]')!.className).toContain('left-[-9999px]');
    // What a bot types there is sent as typed (the server answers as S3 and stores nothing).
    expect(signupBody({ ...emptySignup(), email: 'bot@example.test', consent: true, website: 'http://spam.invalid' }).website).toBe('http://spam.invalid');
  });

  it('S6: any 429 shows the "too many attempts" text', async () => {
    fakeFetch([[429, { error: 'Too many requests' }]]);
    render(<BoletinPage />);
    fireEvent.change(screen.getByTestId('boletin-correo'), { target: { value: 'ana.prueba@example.test' } });
    fireEvent.click(consentBox());
    fireEvent.click(screen.getByTestId('boletin-enviar'));
    expect(await screen.findByTestId('boletin-error')).toHaveTextContent(W.form.errors.tooManyAttempts);
    expect(signupOutcome(429, { ok: false, error: 'too_many' })).toBe('tooMany');
  });

  it('S7: a name with markup is shown nowhere and sent as typed (the server cleans it); the server’s message is never echoed', async () => {
    fakeFetch([[400, { ok: false, error: 'invalid_address', message: '<b>eco</b>' }]]);
    const { container } = render(<BoletinPage />);
    fireEvent.change(screen.getByTestId('boletin-correo'), { target: { value: 'x@' } });
    fireEvent.change(screen.getByTestId('boletin-nombre'), { target: { value: '<img src=x onerror=alert(1)>' } });
    fireEvent.click(consentBox());
    fireEvent.click(screen.getByTestId('boletin-enviar'));
    await screen.findByTestId('boletin-error');
    // Only inside the field's own value: no element is made of it, and the server's words are not shown.
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).not.toContain('eco');
  });

  it('W4: /boletin may be indexed (no robots meta)', () => {
    fakeFetch([]);
    render(<BoletinPage />);
    expect(screen.getByTestId('layout-head').querySelector('meta[name="robots"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
describe('/boletin/confirmar', () => {
  it('C2: opening the page makes ONE GET and nothing else; only the button POSTs (C1)', async () => {
    const calls = fakeFetch([
      [200, { ok: true, state: 'ready' }],
      [200, { ok: true, state: 'confirmed' }],
    ]);
    const { container } = render(<BoletinConfirmar token={TOKEN} />);
    expect(await screen.findByTestId('boletin-confirmar-boton')).toHaveTextContent(W.confirmPage.ready.button);
    expect(calls).toEqual([{ url: `/api/boletin/confirmar?t=${TOKEN}`, method: 'GET', body: undefined }]);
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent.click(screen.getByTestId('boletin-confirmar-boton'));
    expect(await screen.findByTestId('boletin-confirmar-listo')).toHaveTextContent(W.confirmPage.done.text);
    expect(calls[1]).toEqual({ url: '/api/boletin/confirmar', method: 'POST', body: { token: TOKEN } });
    expect(screen.getByTestId('boletin-confirmar-titulo')).toHaveTextContent(W.confirmPage.done.title);
    expectTokenNeverLogged();
    expectTokenInNoLink(container);
  });

  it('C3: a link already used shows the calm "confirmed" page, with no button and no POST', async () => {
    const calls = fakeFetch([[200, { ok: true, state: 'confirmed' }]]);
    render(<BoletinConfirmar token={TOKEN} />);
    expect(await screen.findByTestId('boletin-confirmar-listo')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('C4: every link that does not work gets the one neutral page, with a link to /boletin', async () => {
    const pages: string[] = [];
    for (const token of [TOKEN, 'inventado', TOKEN.slice(0, 20), '']) {
      fakeFetch([[200, { ok: false, state: 'invalid' }]]);
      const { container, unmount } = render(<BoletinConfirmar token={token} />);
      await screen.findByTestId('boletin-confirmar-no-valido');
      expect(screen.getByTestId('boletin-confirmar-titulo')).toHaveTextContent(W.confirmPage.invalid.title);
      expect(screen.getByTestId('boletin-confirmar-ir-al-boletin')).toHaveAttribute('href', '/boletin');
      expect(screen.queryByRole('button')).toBeNull();
      pages.push(container.querySelector('main')!.innerHTML);
      unmount();
    }
    expect(new Set(pages).size).toBe(1);
    expect(confirmViewFor(200, { ok: false, state: 'invalid' })).toBe('invalid');
  });

  it('W4: no index, no referrer (meta and headers); the token is passed on as given, a long one as empty', async () => {
    fakeFetch([[200, { ok: true, state: 'ready' }]]);
    render(<BoletinConfirmar token={TOKEN} />);
    const head = screen.getByTestId('layout-head');
    expect(head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    expect(head.querySelector('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await screen.findByTestId('boletin-confirmar-boton');

    const headers: Record<string, string> = {};
    const res = { setHeader: (name: string, value: string) => (headers[name] = value) };
    const result = await confirmarProps({ query: { t: TOKEN }, res } as any);
    expect(result).toEqual({ props: { token: TOKEN } });
    expect(headers).toMatchObject({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
    expect(tokenFromQuery('x'.repeat(201))).toBe('');
    expect(tokenFromQuery([TOKEN, 'otro'])).toBe(TOKEN);
  });
});

// ---------------------------------------------------------------------------------------------------------
const VIEW: PreferencesAnswer & { ok: true; state: 'ok' } = {
  ok: true,
  state: 'ok',
  address: 'a***@example.test',
  blocked: false,
  left: false,
  lists: [
    { id: PUBLIC_A, name: 'Boletín general', description: 'Novedades de la Fundación', public: true, state: 'subscribed', canJoin: false, canLeave: true },
    { id: PUBLIC_B, name: 'Novedades de pasantías', description: null, public: true, state: 'none', canJoin: true, canLeave: false },
    { id: PRIVATE_L, name: 'Directivos', description: null, public: false, state: 'subscribed', canJoin: false, canLeave: true },
  ],
};

function boxOf(name: string): HTMLInputElement {
  const row = document.querySelector(`[data-testid="boletin-preferencias-lista"][data-list-name="${name}"]`)!;
  return row.querySelector('input[type="checkbox"]') as HTMLInputElement;
}

describe('/boletin/preferencias', () => {
  it('P1: the lists with the person’s state, the address masked; the token in no link and no log', async () => {
    fakeFetch([[200, VIEW]]);
    const { container } = render(<BoletinPreferencias token={TOKEN} />);
    expect(await screen.findByTestId('boletin-preferencias-correo')).toHaveTextContent('a***@example.test');
    expect(screen.getAllByTestId('boletin-preferencias-lista').map((row) => row.getAttribute('data-list-name'))).toEqual([
      'Boletín general',
      'Novedades de pasantías',
      'Directivos',
    ]);
    expect(boxOf('Boletín general')).toBeChecked();
    expect(boxOf('Novedades de pasantías')).not.toBeChecked();
    expect(boxOf('Directivos')).toBeChecked();
    expect(screen.getByTestId('boletin-preferencias-guardar')).toHaveTextContent(W.preferencesPage.save);
    expect(screen.getByTestId('boletin-preferencias-baja-todo')).toHaveTextContent(W.preferencesPage.leaveAll);
    expectTokenInNoLink(container);
    expectTokenNeverLogged();
  });

  it('P2: saving sends ONLY the boxes the person changed; the consent line shows under a public list they tick', async () => {
    const after = {
      ...VIEW,
      saved: true,
      lists: [
        { ...VIEW.lists[0], state: 'unsubscribed', canJoin: true, canLeave: false },
        { ...VIEW.lists[1], state: 'subscribed', canJoin: false, canLeave: true },
        VIEW.lists[2],
      ],
    };
    const calls = fakeFetch([
      [200, VIEW],
      [200, after],
    ]);
    render(<BoletinPreferencias token={TOKEN} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    expect(screen.queryByTestId('boletin-preferencias-aceptas')).toBeNull();
    fireEvent.click(boxOf('Novedades de pasantías'));
    expect(screen.getByTestId('boletin-preferencias-aceptas')).toHaveTextContent(W.preferencesPage.joinNote);
    fireEvent.click(boxOf('Boletín general'));
    fireEvent.click(screen.getByTestId('boletin-preferencias-guardar'));
    expect(await screen.findByTestId('boletin-preferencias-guardado')).toHaveTextContent(W.preferencesPage.saved);
    expect(calls[1]).toEqual({
      url: '/api/boletin/preferencias',
      method: 'POST',
      body: {
        token: TOKEN,
        action: 'save',
        choices: [
          { listId: PUBLIC_A, subscribed: false },
          { listId: PUBLIC_B, subscribed: true },
        ],
      },
    });
    // The page now shows what the server says.
    expect(boxOf('Boletín general')).not.toBeChecked();
    expect(boxOf('Novedades de pasantías')).toBeChecked();
  });

  it('P2: saving with nothing changed sends nothing', async () => {
    const calls = fakeFetch([[200, VIEW]]);
    render(<BoletinPreferencias token={TOKEN} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    fireEvent.click(screen.getByTestId('boletin-preferencias-guardar'));
    await screen.findByTestId('boletin-preferencias-guardado');
    expect(calls).toHaveLength(1);
    expect(changedChoices(VIEW, initialTicks(VIEW))).toEqual([]);
  });

  it('P2: a non-public list the person left is not offered again', () => {
    const left = { ...VIEW, lists: [{ ...VIEW.lists[2], state: 'unsubscribed' as const, canLeave: false }] };
    expect(shownLists(left)).toEqual([]);
  });

  it('P3, P4: «Darme de baja de todo» leaves everything; the same page then lets the person join a public list again', async () => {
    const leftAll = {
      ...VIEW,
      left: true,
      saved: true,
      lists: [
        { ...VIEW.lists[0], state: 'unsubscribed', canJoin: true, canLeave: false },
        { ...VIEW.lists[1], canJoin: true },
      ],
    };
    const rejoined = { ...leftAll, left: false, lists: [{ ...VIEW.lists[0] }, leftAll.lists[1]] };
    const calls = fakeFetch([
      [200, VIEW],
      [200, leftAll],
      [200, rejoined],
    ]);
    render(<BoletinPreferencias token={TOKEN} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    fireEvent.click(screen.getByTestId('boletin-preferencias-baja-todo'));
    expect(await screen.findByTestId('boletin-preferencias-baja')).toHaveTextContent(W.preferencesPage.leftAll);
    expect(calls[1].body).toEqual({ token: TOKEN, action: 'leave_all' });
    expect(boxOf('Boletín general')).not.toBeChecked();
    expect(screen.queryByText('Directivos')).toBeNull();

    fireEvent.click(boxOf('Boletín general'));
    expect(screen.getByTestId('boletin-preferencias-aceptas')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('boletin-preferencias-guardar'));
    await screen.findByTestId('boletin-preferencias-guardado');
    expect(calls[2].body).toEqual({ token: TOKEN, action: 'save', choices: [{ listId: PUBLIC_A, subscribed: true }] });
    expect(boxOf('Boletín general')).toBeChecked();
  });

  it('P5: a blocked person sees only the lists they are on (leaving only), never a list to join', async () => {
    const blocked = {
      ...VIEW,
      blocked: true,
      lists: [VIEW.lists[0], { ...VIEW.lists[1], canJoin: false }, VIEW.lists[2]],
    };
    fakeFetch([[200, blocked]]);
    render(<BoletinPreferencias token={TOKEN} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    expect(screen.getAllByTestId('boletin-preferencias-lista').map((row) => row.getAttribute('data-list-name'))).toEqual([
      'Boletín general',
      'Directivos',
    ]);
    // Even a join the server would allow is never sent for a blocked person.
    const answer = readPreferencesAnswer(200, { ...blocked, lists: [{ ...VIEW.lists[1] }] }) as PreferencesAnswer;
    expect(shownLists(answer)).toEqual([]);
  });

  it('P5, P6: an erased person’s or a forged token gets the one neutral page, the same as C4', async () => {
    fakeFetch([[200, { ok: false, state: 'invalid' }]]);
    render(<BoletinPreferencias token="inventado" />);
    expect(await screen.findByTestId('boletin-preferencias-no-valido')).toHaveTextContent(W.confirmPage.invalid.text);
    expect(screen.getByTestId('boletin-preferencias-titulo')).toHaveTextContent(W.confirmPage.invalid.title);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('W4: no index, no referrer (meta and headers)', async () => {
    fakeFetch([[200, VIEW]]);
    render(<BoletinPreferencias token={TOKEN} />);
    const head = screen.getByTestId('layout-head');
    expect(head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    expect(head.querySelector('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await screen.findByTestId('boletin-preferencias-formulario');
    const headers: Record<string, string> = {};
    await preferenciasProps({ query: { t: TOKEN }, res: { setHeader: (n: string, v: string) => (headers[n] = v) } } as any);
    expect(headers).toMatchObject({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
  });
});

describe('W3: labels tied to their fields', () => {
  it('the address and the name have their labels; the lists’ boxes are labelled by the list’s name', async () => {
    fakeFetch([]);
    render(<BoletinPage />);
    expect(screen.getByLabelText(new RegExp(W.form.emailLabel))).toBe(screen.getByTestId('boletin-correo'));
    expect(screen.getByLabelText(new RegExp(`^${W.form.nameLabel}`))).toBe(screen.getByTestId('boletin-nombre'));
    cleanup();
    fakeFetch([[200, VIEW]]);
    render(<BoletinPreferencias token={TOKEN} />);
    await waitFor(() => expect(screen.getByLabelText('Boletín general')).toBe(boxOf('Boletín general')));
  });
});
