// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: the PDF viewer (`VisorPdf`) with react-pdf replaced by a fake. The file address, the
 * worker served by the platform, page turning by button and by keyboard, the error line with «Reintentar», and
 * the download link's address. Invented ids.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  documents: [] as Array<{ file: unknown; options: unknown; onLoadSuccess: (pdf: { numPages: number }) => void; onLoadError: (e: Error) => void }>,
  pages: [] as Array<{ pageNumber: number; onRenderError: (e: Error) => void }>,
  options: { workerSrc: '' },
}));

vi.mock('react-pdf', () => ({
  pdfjs: { GlobalWorkerOptions: fake.options, version: '0.0.0' },
  Document: (props: any) => {
    fake.documents.push(props);
    return <div data-testid="documento-falso">{props.children}</div>;
  },
  Page: (props: any) => {
    fake.pages.push(props);
    return <div data-testid="pagina-falsa" data-page={props.pageNumber} />;
  },
}));

import VisorPdf from '@/components/gestor-nuevo/diseno/VisorPdf';

const VERSION = '0B5A0000-0000-4000-8000-000000000002';
const FILE = '/api/diseno/informes/0b5a0000-0000-4000-8000-000000000002/archivo';

const lastDocument = () => fake.documents[fake.documents.length - 1];
const lastPage = () => fake.pages[fake.pages.length - 1];

async function load(numPages: number) {
  await act(async () => lastDocument().onLoadSuccess({ numPages }));
}

beforeEach(() => {
  fake.documents.length = 0;
  fake.pages.length = 0;
});

describe('VisorPdf', () => {
  it('reads the PDF only from the platform’s signed-in route, with a worker the platform serves itself', () => {
    render(<VisorPdf versionId={VERSION} title="Informe del 5° A · 2026" />);
    expect(lastDocument().file).toBe(FILE);
    expect(lastDocument().options).toEqual({ isEvalSupported: false });
    expect(fake.options.workerSrc).toMatch(/pdf\.worker\.min\.js$/);
    expect(fake.options.workerSrc).not.toMatch(/unpkg|cdn|jsdelivr|^https?:\/\/(?!localhost)/);
    expect(screen.getByRole('region', { name: 'Informe: Informe del 5° A · 2026' })).toBeInTheDocument();
  });

  it('shows page by page, with the page count, «Anterior» and «Siguiente»', async () => {
    render(<VisorPdf versionId={VERSION} title="Informe" />);
    const back = screen.getByTestId('visor-anterior');
    const forward = screen.getByTestId('visor-siguiente');
    expect(back).toBeDisabled();
    expect(forward).toBeDisabled();
    await load(3);
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 1 de 3');
    expect(lastPage().pageNumber).toBe(1);
    expect(back).toBeDisabled();
    fireEvent.click(forward);
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 2 de 3');
    expect(lastPage().pageNumber).toBe(2);
    fireEvent.click(forward);
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 3 de 3');
    expect(forward).toBeDisabled();
    fireEvent.click(back);
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 2 de 3');
  });

  it('turns pages with the arrow keys on the focused pages', async () => {
    render(<VisorPdf versionId={VERSION} title="Informe" />);
    await load(2);
    const well = screen.getByLabelText(/Páginas del informe/);
    expect(well).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(well, { key: 'ArrowRight' });
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 2 de 2');
    fireEvent.keyDown(well, { key: 'ArrowRight' });
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 2 de 2');
    fireEvent.keyDown(well, { key: 'ArrowLeft' });
    expect(screen.getByTestId('visor-pagina')).toHaveTextContent('Página 1 de 2');
  });

  it('shows a plain Spanish line when the file cannot be shown, and «Reintentar» loads it again', async () => {
    render(<VisorPdf versionId={VERSION} title="Informe" />);
    await act(async () => lastDocument().onLoadError(new Error('Unexpected server response (404)')));
    expect(screen.getByTestId('visor-error')).toHaveTextContent(
      'No se pudo mostrar el informe. Puede que ya no esté disponible para ti o que falle la conexión.'
    );
    expect(screen.queryByTestId('documento-falso')).not.toBeInTheDocument();
    expect(screen.getByTestId('visor-siguiente')).toBeDisabled();
    const before = fake.documents.length;
    fireEvent.click(screen.getByTestId('visor-reintentar'));
    expect(fake.documents.length).toBeGreaterThan(before);
    expect(lastDocument().file).toBe(FILE);
    expect(screen.queryByTestId('visor-error')).not.toBeInTheDocument();
  });

  it('a page that fails to draw shows the same line', async () => {
    render(<VisorPdf versionId={VERSION} title="Informe" />);
    await load(2);
    await act(async () => lastPage().onRenderError(new Error('render')));
    expect(screen.getByTestId('visor-error')).toBeInTheDocument();
  });

  it('«Descargar» is a plain link to the download address, and can be left out', () => {
    const { unmount } = render(<VisorPdf versionId={VERSION} title="Informe" />);
    const link = screen.getByTestId('visor-descargar');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', `${FILE}?descargar=1`);
    expect(link).toHaveTextContent('Descargar');
    unmount();
    render(<VisorPdf versionId={VERSION} title="Informe" withDownload={false} />);
    expect(screen.queryByTestId('visor-descargar')).not.toBeInTheDocument();
  });

  it('refuses a version id that is not one', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<VisorPdf versionId="../../otra-cosa" title="Informe" />)).toThrow();
    log.mockRestore();
  });
});
