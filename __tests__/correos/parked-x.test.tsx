// @vitest-environment jsdom
/**
 * The four parked items of release 1 (X1-X4), on the admin screens. Invented people only.
 *
 * X1: a slow earlier search answer never overwrites a newer one (PickPeople and the contacts screen).
 * X2: on importar the disabled «Importar» says what is missing, tied to the button for screen readers.
 * X3: the result of adding scrolls to a margin larger than the fixed top bar.
 * X4: the file label gives a true size (170 bytes is not «1 KB»).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), query: {}, asPath: '/' }) }));
vi.mock('../../lib/correos-host/page-guard', () => ({ correosAdminPage: vi.fn() }));

import { PickPeople } from '../../components/correos/PickPeople';
import { latestRequestCounter } from '../../components/correos/latest';
import { AddResult } from '../../components/correos/AddResult';
import { EMPTY_REASON } from '../../components/correos/ReasonFields';
import { formatFileSize, NOUNS } from '../../lib/correos/labels';
import CorreosContactos from '../../pages/admin/correos/contactos/index';
import { importMissingText } from '../../pages/admin/correos/importar';

interface Deferred {
  url: string;
  resolve: (body: unknown) => void;
}

/**
 * A fetch whose answers the test hands out by hand, in any order. Lists, and the picker's setup (release 6: its
 * filters and limits, asked once and not under test here), come back at once.
 */
function manualFetch(pending: Deferred[]) {
  return vi.fn((url: string) => {
    if (String(url).startsWith('/api/admin/correos/listas')) {
      return Promise.resolve(new Response(JSON.stringify({ lists: [] }), { status: 200 }));
    }
    if (String(url).includes('view=setup')) {
      const setup = { filters: [], limits: { groupSize: 250, ceiling: null, confirmAbove: 200 } };
      return Promise.resolve(new Response(JSON.stringify(setup), { status: 200 }));
    }
    return new Promise<Response>((resolve) => {
      pending.push({ url: String(url), resolve: (body) => resolve(new Response(JSON.stringify(body), { status: 200 })) });
    });
  });
}

function pageOf(email: string) {
  return {
    items: [{ id: `id-${email}`, email, first_name: null, last_name: null, organization: null, created_at: '2026-11-20T12:00:00Z', blocked: false }],
    total: 1,
    page: 1,
    pageSize: 25,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('X1: a slow earlier answer never overwrites a newer one', () => {
  it('the counter: only the latest request is current', () => {
    const begin = latestRequestCounter();
    const first = begin();
    expect(first()).toBe(true);
    const second = begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });

  it('PickPeople: answers in the wrong order leave the newer one on screen', async () => {
    const pending: Deferred[] = [];
    vi.stubGlobal('fetch', manualFetch(pending));
    render(
      <PickPeople<{ id: string; email: string }>
        api="/api/admin/correos/usuarios"
        idsField="user_ids"
        testPrefix="prueba"
        columns={[{ header: 'Correo', cell: (row) => row.email, primary: true }]}
        noun={NOUNS.usuario}
        searchLabel="Buscar usuarios"
        emptyTitle="Nadie"
        emptyDescription="Nadie"
        rowLabel={(row) => row.email}
      />,
    );
    await waitFor(() => expect(pending).toHaveLength(1));
    fireEvent.change(screen.getByTestId('prueba-buscar'), { target: { value: 'nueva' } });
    await waitFor(() => expect(pending).toHaveLength(2), { timeout: 2000 });
    expect(pending[1].url).toContain('q=nueva');

    await act(async () => pending[1].resolve(pageOf('nueva@example.test')));
    await waitFor(() => expect(screen.getAllByText('nueva@example.test').length).toBeGreaterThan(0));
    await act(async () => pending[0].resolve(pageOf('vieja@example.test')));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryAllByText('vieja@example.test')).toHaveLength(0);
    expect(screen.getAllByText('nueva@example.test').length).toBeGreaterThan(0);
  });

  it('contactos: answers in the wrong order leave the newer one on screen', async () => {
    const pending: Deferred[] = [];
    vi.stubGlobal('fetch', manualFetch(pending));
    render(<CorreosContactos />);
    await waitFor(() => expect(pending).toHaveLength(1));
    fireEvent.change(screen.getByLabelText('Buscar personas'), { target: { value: 'nueva' } });
    await waitFor(() => expect(pending).toHaveLength(2), { timeout: 2000 });
    expect(pending[1].url).toContain('q=nueva');

    await act(async () => pending[1].resolve(pageOf('nueva@example.test')));
    await waitFor(() => expect(screen.getAllByText('nueva@example.test').length).toBeGreaterThan(0));
    await act(async () => pending[0].resolve(pageOf('vieja@example.test')));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryAllByText('vieja@example.test')).toHaveLength(0);
  });
});

describe('X2: the disabled «Importar» says what is missing', () => {
  const file = { name: 'contactos.csv', size: 170, text: 'correo\nana@example.test\n' };

  it('names every missing part, in the order of the form', () => {
    expect(importMissingText(null, [], { ...EMPTY_REASON })).toBe(
      'Para importar falta elegir o escribir: el archivo, al menos una lista, de dónde viene el permiso y la nota sobre el permiso.',
    );
    expect(importMissingText(file, ['l1'], { legal_basis: 'consent_form', basis_note: 'Formulario de 2025', consent_notice_version: '' })).toBe(
      'Para importar falta elegir o escribir: la versión del aviso de privacidad.',
    );
    expect(importMissingText(file, ['l1'], { legal_basis: 'manual_verified', basis_note: '', consent_notice_version: '' })).toBe(
      'Para importar falta elegir o escribir: la nota sobre el permiso.',
    );
  });

  it('nothing is said when nothing is missing', () => {
    expect(importMissingText(file, ['l1'], { legal_basis: 'manual_verified', basis_note: 'Lo pidieron por escrito', consent_notice_version: '' })).toBeNull();
  });

  it('the message is tied to the button for screen readers', () => {
    const source = readFileSync(join(__dirname, '../../pages/admin/correos/importar.tsx'), 'utf8');
    expect(source).toContain("aria-describedby={missingText ? 'correos-importar-falta' : undefined}");
    expect(source).toContain('id="correos-importar-falta"');
  });
});

describe('X3: the result of adding is fully visible below the fixed top bar', () => {
  it('its scroll margin is larger than the 80 px top bar', () => {
    const html = renderToStaticMarkup(
      <AddResult counts={{ accepted: 1, duplicate: 0, blocked: 0, left: 0, invalid: 0, total: 1 }} />,
    );
    const margin = /scroll-mt-(\d+)/.exec(html);
    expect(margin).not.toBeNull();
    // Tailwind's scale: one step is 0.25 rem = 4 px.
    expect(Number(margin![1]) * 4).toBeGreaterThan(80);
    const tokens = readFileSync(join(__dirname, '../../styles/fne-tokens.css'), 'utf8');
    expect(tokens).toContain('--topbar-height: 80px;');
  });
});

describe('X4: the file label gives a true size', () => {
  it('bytes below 1 KB', () => {
    expect(formatFileSize(170)).toBe('170 bytes');
    expect(formatFileSize(1)).toBe('1 byte');
    expect(formatFileSize(0)).toBe('0 bytes');
    expect(formatFileSize(1023)).toBe('1.023 bytes');
  });

  it('KB and MB never larger than the file', () => {
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(2047)).toBe('1 KB');
    expect(formatFileSize(500 * 1024)).toBe('500 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1 MB');
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1,5 MB');
  });
});
