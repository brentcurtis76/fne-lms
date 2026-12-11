import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { Button, LoadingBlock, Notice, buttonClasses } from '../../ui/kit';
import { informeDownloadUrl, informeFileUrl } from './archivo';

/**
 * Diseño 2027: an informe's PDF drawn inside the page, page by page (release 2).
 *
 * The file comes only from the platform's signed-in route (`archivo.ts`); the route's own headers stop the
 * browser's PDF viewer, so the pages are drawn with react-pdf. Its worker is the installed pdfjs-dist file, which
 * the build copies into the platform's own static files through `new URL(…, import.meta.url)`: nothing is fetched
 * from another site. Load this file only with a dynamic import and no server rendering.
 */
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.js', import.meta.url).toString();

/** pdf.js options: no code built from the file's text. One object, so the document is not loaded again. */
const OPTIONS = { isEvalSupported: false } as const;

/** The widest a page is drawn, in pixels. */
const MAX_WIDTH = 860;

export interface VisorPdfProps {
  versionId: string;
  /** The informe's title, to name the viewer for screen readers. */
  title: string;
  /** Show «Descargar» in the viewer's bar. */
  withDownload?: boolean;
}

export default function VisorPdf({ versionId, title, withDownload = true }: VisorPdfProps) {
  const fileUrl = informeFileUrl(versionId);
  const [pages, setPages] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState<number | null>(null);
  const well = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = well.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(0, Math.min(MAX_WIDTH, element.clientWidth - 16)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setPages(null);
    setPage(1);
    setFailed(false);
  }, [versionId]);

  const fail = useCallback(() => setFailed(true), []);
  const loaded = useCallback(({ numPages }: { numPages: number }) => {
    setPages(numPages > 0 ? numPages : null);
    setPage(1);
    if (!(numPages > 0)) setFailed(true);
  }, []);

  const retry = () => {
    setFailed(false);
    setPages(null);
    setPage(1);
    setAttempt((n) => n + 1);
  };

  const canBack = pages !== null && page > 1;
  const canForward = pages !== null && page < pages;
  const back = () => canBack && setPage((n) => n - 1);
  const forward = () => canForward && setPage((n) => n + 1);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      back();
    } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      forward();
    }
  };

  return (
    <section
      aria-label={`Informe: ${title}`}
      data-testid="visor-pdf"
      className="min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={back} disabled={!canBack || failed} data-testid="visor-anterior">
            Anterior
          </Button>
          <span className="whitespace-nowrap text-sm text-gray-700" aria-live="polite" data-testid="visor-pagina">
            {pages !== null && !failed ? `Página ${page} de ${pages}` : ''}
          </span>
          <Button size="sm" variant="outline" onClick={forward} disabled={!canForward || failed} data-testid="visor-siguiente">
            Siguiente
          </Button>
        </div>
        {withDownload ? (
          <a href={informeDownloadUrl(versionId)} className={buttonClasses({ variant: 'quiet', size: 'sm' })} data-testid="visor-descargar">
            Descargar
          </a>
        ) : null}
      </div>
      <div
        ref={well}
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-label="Páginas del informe. Usa las flechas izquierda y derecha para cambiar de página."
        className="flex min-h-[12rem] justify-center overflow-hidden p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent"
      >
        {failed ? (
          <Notice tone="error" className="m-2 w-full" data-testid="visor-error">
            No se pudo mostrar el informe. Puede que ya no esté disponible para ti o que falle la conexión.
            <div className="mt-2">
              <Button size="sm" variant="outline" onClick={retry} data-testid="visor-reintentar">
                Reintentar
              </Button>
            </div>
          </Notice>
        ) : (
          <Document
            key={attempt}
            file={fileUrl}
            options={OPTIONS}
            onLoadSuccess={loaded}
            onLoadError={fail}
            onSourceError={fail}
            loading={<LoadingBlock label="Cargando el informe" />}
            error={<span />}
            noData={<span />}
          >
            {pages !== null ? (
              <Page
                pageNumber={page}
                width={width !== null && width > 0 ? width : undefined}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                onRenderError={fail}
                loading={<LoadingBlock label="Cargando la página" />}
                className="bg-white shadow-md"
              />
            ) : null}
          </Document>
        )}
      </div>
    </section>
  );
}
