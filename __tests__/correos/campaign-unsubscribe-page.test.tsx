// @vitest-environment jsdom
/**
 * Release 3, the browser way of the unsubscribe through a campaign email, page side: the preferences page opened
 * with a send id hands it, untouched, to its endpoint when the person presses «Darme de baja de todo», and only
 * then (saving single lists sends no send id). Opened without one, the page sends exactly what release 2 sent.
 * The server side is in campaign-unsubscribe.test.ts. Invented values only.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('../../components/site/SiteLayout', () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div data-testid="layout" data-title={title}>
      <main>{children}</main>
    </div>
  ),
}));

import BoletinPreferencias from '../../pages/boletin/preferencias';

const TOKEN = '6f0c1f7e-3a52-4c1e-9d3b-1b2a3c4d5e6f';
const SEND_ID = '00000005-0000-4000-8000-000000000042';
const LIST = '11111111-1111-4111-8111-111111111111';
const VIEW = {
  ok: true,
  state: 'ok',
  address: 'a***@example.test',
  blocked: false,
  left: false,
  lists: [{ id: LIST, name: 'Boletín general', description: null, public: true, state: 'subscribed', canJoin: false, canLeave: true }],
};
const LEFT = { ...VIEW, left: true, saved: true, lists: [{ ...VIEW.lists[0], state: 'unsubscribed', canJoin: true, canLeave: false }] };

function fakeFetch(answers: unknown[]) {
  const bodies: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(init?.body ? JSON.parse(String(init.body)) : undefined);
      return new Response(JSON.stringify(answers.shift() ?? { ok: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    })
  );
  return bodies;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/boletin/preferencias opened from a campaign email', () => {
  it('«Darme de baja de todo» sends the send id along with the token', async () => {
    const bodies = fakeFetch([VIEW, LEFT]);
    render(<BoletinPreferencias token={TOKEN} sendId={SEND_ID} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    fireEvent.click(screen.getByTestId('boletin-preferencias-baja-todo'));
    await screen.findByTestId('boletin-preferencias-baja');
    expect(bodies).toEqual([undefined, { token: TOKEN, action: 'leave_all', sendId: SEND_ID }]);
  });

  it('saving single lists sends no send id', async () => {
    const bodies = fakeFetch([VIEW, { ...LEFT, left: false }]);
    render(<BoletinPreferencias token={TOKEN} sendId={SEND_ID} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    const box = document.querySelector('[data-testid="boletin-preferencias-lista"] input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(box);
    fireEvent.click(screen.getByTestId('boletin-preferencias-guardar'));
    await screen.findByTestId('boletin-preferencias-guardado');
    expect(bodies[1]).toEqual({ token: TOKEN, action: 'save', choices: [{ listId: LIST, subscribed: false }] });
  });

  it('without a send id: exactly what release 2 sent', async () => {
    const bodies = fakeFetch([VIEW, LEFT]);
    render(<BoletinPreferencias token={TOKEN} />);
    await screen.findByTestId('boletin-preferencias-formulario');
    fireEvent.click(screen.getByTestId('boletin-preferencias-baja-todo'));
    await screen.findByTestId('boletin-preferencias-baja');
    expect(bodies[1]).toEqual({ token: TOKEN, action: 'leave_all' });
  });
});
