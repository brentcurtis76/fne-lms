import React, { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import { AdminShell } from '../../../lib/correos-host/shell';
import { Button, LoadingBlock, Notice, PageHeader } from '../../../components/ui/kit';
import { correosAdminPage } from '../../../lib/correos-host/page-guard';
import { TEST_ACCOUNT_NOT_SENT_TEXT } from '../../../lib/correos-host/brand';
import { callApi } from '../../../components/correos/api';
import {
  addressPart,
  describeTestAnswer,
  screenCheck,
  screenRefusal,
  TestAddressField,
  TestResult,
  useTestAddress,
  type TestOutcome,
  type TestViewer,
} from '../../../components/correos/TestAddress';

/**
 * Correos, release 1: the sample email in the host's brand, and a test of it.
 *
 * Admins only, and reachable only by typing the address: no sidebar entry, no menu entry, no link. The email
 * is drawn by `/api/admin/correos/vista-previa` (GET) inside a sandboxed frame. Release 10: the test (POST) goes to
 * the address in the field (`TestAddress`): filled with the signed-in admin's own address, editable; ONE message to
 * that ONE address, checked by the server.
 */

type Props = { viewer: TestViewer };

// The page protection of every Correos screen (verified user, forced password change, global admin); release 10:
// with the signed-in admin's own id and address for the test field.
export const getServerSideProps: GetServerSideProps<Props> = (context) => correosAdminPage(context, {}, { viewer: true });

const API = '/api/admin/correos/vista-previa';

const WIDTHS = {
  escritorio: { label: 'Computador', px: 600 },
  telefono: { label: 'Teléfono', px: 375 },
} as const;
type WidthKey = keyof typeof WIDTHS;

interface Preview {
  subject: string;
  html: string;
}

/** The host's own refusal of the admin's account (a QA account), in the host's words. */
const hostReason = (reason: string) => (reason === 'suppressed_qa' ? TEST_ACCOUNT_NOT_SENT_TEXT : null);

export default function CorreosVistaPrevia({ viewer }: Partial<Props>) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [width, setWidth] = useState<WidthKey>('escritorio');
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<TestOutcome | null>(null);
  const address = useTestAddress(viewer);

  useEffect(() => {
    let alive = true;
    fetch(API, { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as Preview;
        if (alive) setPreview({ subject: body.subject, html: body.html });
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const sendTest = async () => {
    if (sending) return;
    const typed = address.value;
    const refused = screenCheck(typed);
    if (refused) {
      setOutcome(screenRefusal(refused));
      return;
    }
    setSending(true);
    setOutcome(null);
    const part = addressPart(typed, address.own);
    const answer = await callApi(API, part.to === undefined ? { method: 'POST' } : { method: 'POST', body: part });
    const next = describeTestAnswer(answer, { typed, hostReason });
    address.remember(next);
    setOutcome(next);
    setSending(false);
  };

  const frameWidth = WIDTHS[width].px;

  return (
    <AdminShell
      currentPage="admin"
      pageTitle="Vista previa de correos"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos' }, { label: 'Vista previa' }]}
    >
      <div data-testid="correos-vista-previa" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos"
          title="Vista previa del correo"
          description="Así se ve un correo de ejemplo con la marca de la Fundación. Puedes enviar una prueba a una dirección."
        />

        <form
          noValidate
          className="mt-4 min-w-0"
          aria-label="Enviar una prueba"
          onSubmit={(event) => {
            event.preventDefault();
            void sendTest();
          }}
        >
          <TestAddressField
            id="correos-prueba-destino"
            value={address.value}
            onChange={address.setValue}
            onEnter={() => void sendTest()}
            testId="correos-prueba-destino"
          >
            <Button type="submit" variant="primary" loading={sending} className="w-full sm:w-auto" data-testid="correos-enviar-prueba">
              Enviar prueba
            </Button>
          </TestAddressField>
        </form>

        {outcome ? <TestResult key={outcome.n} outcome={outcome} className="mt-4" testId="correos-resultado" /> : null}

        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Ancho de la vista previa">
          {(Object.keys(WIDTHS) as WidthKey[]).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={width === key ? 'default' : 'quiet'}
              aria-pressed={width === key}
              onClick={() => setWidth(key)}
              data-testid={`correos-ancho-${key}`}
            >
              {WIDTHS[key].label}
            </Button>
          ))}
          <span className="text-sm text-gray-600">{frameWidth} px</span>
        </div>

        {preview ? (
          <p className="mt-4 text-sm text-gray-700">
            <span className="font-semibold">Asunto:</span> {preview.subject}
          </p>
        ) : null}

        <div className="mt-3 overflow-x-auto">
          {loadError ? (
            <Notice tone="error" title="No se pudo mostrar el correo.">
              Vuelve a cargar la página en un momento.
            </Notice>
          ) : preview ? (
            <iframe
              title="Correo de ejemplo"
              srcDoc={preview.html}
              sandbox=""
              data-testid="correos-marco"
              className="border border-gray-200 bg-white nuevo:border-brand_primary/[0.24]"
              style={{ width: `${frameWidth}px`, maxWidth: '100%', height: '900px' }}
            />
          ) : (
            <LoadingBlock label="Cargando el correo de ejemplo" />
          )}
        </div>
      </div>
    </AdminShell>
  );
}
