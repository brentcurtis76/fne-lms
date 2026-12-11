// @vitest-environment jsdom
/**
 * F23c GES-2.14 — «Precios de programas»: the admins' screen for the programmes'
 * prices. The route /api/quotes/programs is replaced by a fake fetch that records
 * every call; the layout, head, link and toast are replaced. Invented programmes only.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as any).React = React;

const { toastError, toastSuccess } = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

vi.mock('next/head', () => ({ default: () => null }));
vi.mock('next/link', () => ({ default: ({ children, href, className }: any) => <a href={href} className={className}>{children}</a> }));
vi.mock('react-hot-toast', () => ({ toast: { error: toastError, success: toastSuccess } }));
vi.mock('../../components/layout/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import ProgramPricesPage from '../../pages/admin/quotes/programs';

const PROGRAMS = [
  { id: 'p-1', name: 'Programa Inventado Uno', description: 'Primera semana', price: 1200000, pdf_url: null, display_order: 1, is_active: true },
  { id: 'p-2', name: 'Programa Inventado Dos', description: null, price: 900000, pdf_url: 'https://example.invalid/dos.pdf', display_order: 2, is_active: true },
  { id: 'p-3', name: 'Programa Inventado Tres', description: null, price: 500000, pdf_url: 'javascript:alert(1)', display_order: 3, is_active: true },
  { id: 'p-4', name: 'Programa Inventado Cuatro', description: 'Con enlace antiguo', price: 800000, pdf_url: '/programas/uno.pdf', display_order: 4, is_active: true },
];

/** The programmes the fake GET returns; a test may replace it before rendering. */
let listed: Array<Record<string, unknown>> = PROGRAMS;

type Call = { url: string; method: string; body: any };
let calls: Call[] = [];
let failNext: { status: number; body: unknown } | null = null;
/** When set, every GET after the first waits until releaseReads() is called. */
let holdReads = false;
let heldReads: Array<() => void> = [];
/** When set, every POST waits until releaseWrites() is called. */
let holdPosts = false;
let heldWrites: Array<() => void> = [];
const releaseWrites = () => {
  const waiting = heldWrites;
  heldWrites = [];
  waiting.forEach((go) => go());
};
const releaseReads = () => {
  const waiting = heldReads;
  heldReads = [];
  waiting.forEach((go) => go());
};

function fakeFetch(url: string, init?: RequestInit) {
  const method = init?.method ?? 'GET';
  calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (method !== 'GET' && failNext) {
    const f = failNext;
    failNext = null;
    return Promise.resolve(new Response(JSON.stringify(f.body), { status: f.status }));
  }
  if (method === 'GET') {
    const reply = () => new Response(JSON.stringify({ programs: listed }), { status: 200 });
    if (holdReads && calls.filter((c) => c.method === 'GET').length > 1) {
      return new Promise<Response>((resolve) => heldReads.push(() => resolve(reply())));
    }
    return Promise.resolve(reply());
  }
  const ok = () => new Response(JSON.stringify({ success: true }), { status: 200 });
  if (method === 'POST' && holdPosts) return new Promise<Response>((resolve) => heldWrites.push(() => resolve(ok())));
  return Promise.resolve(ok());
}

const writes = () => calls.filter((c) => c.method !== 'GET');
const reads = () => calls.filter((c) => c.method === 'GET');

async function renderPage() {
  render(<ProgramPricesPage />);
  await screen.findByText('Programa Inventado Uno');
}

beforeEach(() => {
  listed = PROGRAMS;
  calls = [];
  failNext = null;
  holdReads = false;
  heldReads = [];
  holdPosts = false;
  heldWrites = [];
  toastError.mockReset();
  toastSuccess.mockReset();
  global.fetch = vi.fn(fakeFetch as any) as any;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('«Precios de programas»', () => {
  it('shows the title, the sentence about sent quotes, and the active programmes with their prices in pesos', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { name: /Precios de programas/ })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Las cotizaciones ya enviadas conservan los precios con que se enviaron. Los borradores y las nuevas cotizaciones usan los precios de esta lista.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Volver a cotizaciones/ })).toHaveAttribute('href', '/admin/quotes');
    const table = screen.getByTestId('programs-table');
    expect(within(table).getByTestId('program-row-p-1')).toHaveTextContent('$1.200.000');
    expect(within(table).getByTestId('program-row-p-2')).toHaveTextContent('$900.000');
    expect(reads().map((c) => c.url)).toEqual(['/api/quotes/programs']);
  });

  it('«1.300.000» typed sends only id and price 1300000 with PUT, then reads the list again', async () => {
    await renderPage();
    const row = screen.getByTestId('program-row-p-1');
    fireEvent.click(within(row).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '1.300.000' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toEqual({
      url: '/api/quotes/programs',
      method: 'PUT',
      body: { id: 'p-1', price: 1300000 },
    });
    expect(reads()).toHaveLength(2);
    expect(screen.queryByTestId('program-price-input')).not.toBeInTheDocument();
  });

  it('«1.300.000,5» shows the sentence and sends nothing', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-1')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '1.300.000,5' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(screen.getByText('Escriba el precio en pesos, sin decimales.')).toBeInTheDocument();
    expect(writes()).toEqual([]);
    expect(screen.getByTestId('program-price-input')).toBeInTheDocument();
  });

  it('«Cancelar» closes the row without sending', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-1')).getByRole('button', { name: 'Editar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByTestId('program-price-input')).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('«Desactivar» asks in the page\'s own box before calling DELETE', async () => {
    const nativeConfirm = vi.spyOn(window, 'confirm');
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-2')).getByTestId('program-deactivate'));
    expect(writes()).toEqual([]);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('¿Desactivar «Programa Inventado Dos»? Las cotizaciones ya enviadas que lo incluyen no cambian.');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    });
    expect(writes()).toEqual([{ url: '/api/quotes/programs', method: 'DELETE', body: { id: 'p-2' } }]);
    expect(reads()).toHaveLength(2);
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it('cancelling the box sends nothing', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-2')).getByTestId('program-deactivate'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('«Nuevo programa» sends POST with the typed fields, then reads the list again', async () => {
    await renderPage();
    const form = screen.getByTestId('program-new');
    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Programa Inventado Tres' } });
    fireEvent.change(within(form).getByLabelText('Precio (CLP)'), { target: { value: '750.000' } });
    fireEvent.change(within(form).getByLabelText('Orden'), { target: { value: '3' } });
    await act(async () => {
      fireEvent.click(within(form).getByRole('button', { name: /Crear programa/ }));
    });
    expect(writes()).toEqual([
      {
        url: '/api/quotes/programs',
        method: 'POST',
        body: { name: 'Programa Inventado Tres', description: null, price: 750000, pdf_url: null, display_order: 3 },
      },
    ]);
    expect(reads()).toHaveLength(2);
  });

  it("a refusal of the route is shown with the route's error", async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-1')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Programa'), { target: { value: '   ' } });
    failNext = { status: 400, body: { error: 'Datos del programa no válidos', details: 'El nombre del programa no puede quedar vacío.' } };
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(writes()).toEqual([{ url: '/api/quotes/programs', method: 'PUT', body: { id: 'p-1', name: '' } }]);
    expect(toastError).toHaveBeenCalledWith('Datos del programa no válidos: El nombre del programa no puede quedar vacío.');
    expect(screen.getByTestId('program-price-input')).toBeInTheDocument();
    expect(reads()).toHaveLength(2);
  });

  it('a price above the storage limit shows a sentence and sends nothing', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-1')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '100.000.000' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(screen.getByText('El precio no puede superar $99.999.999.')).toBeInTheDocument();
    expect(writes()).toEqual([]);

    const form = screen.getByTestId('program-new');
    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Programa Caro' } });
    fireEvent.change(within(form).getByLabelText('Precio (CLP)'), { target: { value: '100.000.000' } });
    await act(async () => {
      fireEvent.click(within(form).getByRole('button', { name: /Crear programa/ }));
    });
    expect(within(form).getByText('El precio no puede superar $99.999.999.')).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('after a successful create the button stays disabled until the list is read again; a second click sends nothing', async () => {
    await renderPage();
    holdReads = true;
    const form = screen.getByTestId('program-new');
    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Programa Inventado Cuatro' } });
    fireEvent.change(within(form).getByLabelText('Precio (CLP)'), { target: { value: '750.000' } });
    const create = within(form).getByRole('button', { name: /Crear programa/ });
    await act(async () => {
      fireEvent.click(create);
    });
    expect(writes().filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(heldReads).toHaveLength(1);
    expect(create).toBeDisabled();
    await act(async () => {
      fireEvent.click(create);
      fireEvent.submit(form);
    });
    expect(writes().filter((c) => c.method === 'POST')).toHaveLength(1);
    await act(async () => {
      releaseReads();
    });
    expect(create).not.toBeDisabled();
    expect(within(form).getByLabelText('Nombre')).toHaveValue('');
    expect(within(form).getByLabelText('Precio (CLP)')).toHaveValue('');
  });

  it('a stored legacy link left untouched is not sent: a price change sends exactly { id, price }', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-4')).getByRole('button', { name: 'Editar' }));
    expect(within(screen.getByTestId('program-row-p-4')).getByLabelText('Enlace al documento')).toHaveValue('/programas/uno.pdf');
    fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '1.300.000' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(writes()).toEqual([{ url: '/api/quotes/programs', method: 'PUT', body: { id: 'p-4', price: 1300000 } }]);
    expect(screen.queryByTestId('program-price-input')).not.toBeInTheDocument();
  });

  it('the legacy link replaced by an https address is sent', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-4')).getByRole('button', { name: 'Editar' }));
    fireEvent.change(within(screen.getByTestId('program-row-p-4')).getByLabelText('Enlace al documento'), { target: { value: 'https://example.org/uno.pdf' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(writes()).toEqual([
      { url: '/api/quotes/programs', method: 'PUT', body: { id: 'p-4', pdf_url: 'https://example.org/uno.pdf' } },
    ]);
  });

  it('«Guardar» with nothing changed sends nothing and closes the edit', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByTestId('program-row-p-4')).getByRole('button', { name: 'Editar' }));
    await act(async () => {
      fireEvent.click(screen.getByTestId('program-save'));
    });
    expect(writes()).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
    expect(screen.queryByTestId('program-price-input')).not.toBeInTheDocument();
  });

  it('while a create is still being sent, a second submit of the still-filled form (Enter) sends no second POST', async () => {
    await renderPage();
    holdPosts = true;
    const form = screen.getByTestId('program-new');
    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Programa Inventado Cinco' } });
    fireEvent.change(within(form).getByLabelText('Precio (CLP)'), { target: { value: '750.000' } });
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(heldWrites).toHaveLength(1);
    expect(within(form).getByLabelText('Nombre')).toHaveValue('Programa Inventado Cinco');
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(writes().filter((c) => c.method === 'POST')).toHaveLength(1);
    await act(async () => {
      releaseWrites();
    });
    expect(writes().filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(within(form).getByLabelText('Nombre')).toHaveValue('');
  });

  it('a document link is shown only when it is an http or https address', async () => {
    await renderPage();
    expect(within(screen.getByTestId('program-row-p-2')).getByRole('link', { name: 'Documento' })).toHaveAttribute('href', 'https://example.invalid/dos.pdf');
    expect(within(screen.getByTestId('program-row-p-3')).queryByRole('link')).not.toBeInTheDocument();
  });

  describe('a stored price with decimals left untouched never blocks an edit', () => {
    const withStoredPrice = (price: number | string) => {
      listed = [
        ...PROGRAMS,
        { id: 'p-5', name: 'Programa Inventado Cinco', description: null, price, pdf_url: null, display_order: 5, is_active: true },
      ];
    };
    const editFive = () => fireEvent.click(within(screen.getByTestId('program-row-p-5')).getByRole('button', { name: 'Editar' }));
    const save = async () => {
      await act(async () => {
        fireEvent.click(screen.getByTestId('program-save'));
      });
    };

    it.each([1300000.5, '1300000.50'])('stored price %s: only the name changed sends exactly { id, name }', async (price) => {
      withStoredPrice(price);
      await renderPage();
      editFive();
      fireEvent.change(within(screen.getByTestId('program-row-p-5')).getByLabelText('Programa'), { target: { value: 'Programa Inventado Cinco B' } });
      await save();
      expect(screen.queryByText('Escriba el precio en pesos, sin decimales.')).not.toBeInTheDocument();
      expect(writes()).toEqual([{ url: '/api/quotes/programs', method: 'PUT', body: { id: 'p-5', name: 'Programa Inventado Cinco B' } }]);
    });

    it('the same row: a price changed to «1.400.000» sends price 1400000', async () => {
      withStoredPrice(1300000.5);
      await renderPage();
      editFive();
      fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '1.400.000' } });
      await save();
      expect(writes()).toEqual([{ url: '/api/quotes/programs', method: 'PUT', body: { id: 'p-5', price: 1400000 } }]);
    });

    it('the same row: a price changed to «1.400.000,5» shows the sentence and sends nothing', async () => {
      withStoredPrice(1300000.5);
      await renderPage();
      editFive();
      fireEvent.change(screen.getByTestId('program-price-input'), { target: { value: '1.400.000,5' } });
      await save();
      expect(screen.getByText('Escriba el precio en pesos, sin decimales.')).toBeInTheDocument();
      expect(writes()).toEqual([]);
      expect(screen.getByTestId('program-price-input')).toBeInTheDocument();
    });
  });
});
