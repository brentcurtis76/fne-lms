import React, { useState } from 'react';
import type { GetServerSideProps } from 'next';
import MainLayout from '../../../components/layout/MainLayout';
import { Button, Card, CardBody, Notice, PageHeader } from '../../../components/ui/kit';
import { AddResult } from '../../../components/correos/AddResult';
import { CorreosNav } from '../../../components/correos/CorreosNav';
import { CsvFilePicker, type PickedFile } from '../../../components/correos/CsvFilePicker';
import { ListPicker } from '../../../components/correos/ListPicker';
import {
  EMPTY_REASON,
  ReasonFields,
  firstReasonControl,
  focusControl,
  reasonBody,
  reasonComplete,
  reasonMessage,
  reasonProblems,
  type ReasonValue,
} from '../../../components/correos/ReasonFields';
import { callApi, failureText } from '../../../components/correos/api';
import type { AddCounts } from '../../../lib/correos/contacts';
import { correosAdminPage } from '../../../lib/correos-host/page-guard';

/**
 * CSV import: a file, one or more lists, and the reason for the whole file (no default). The server reads the
 * file and brings everyone in with one call; the result shows each count and that they add up. Admins only.
 */

/**
 * What still keeps «Importar» disabled, in plain Spanish, in the order of the form (X2); null when nothing is
 * missing. Shown beside the button and tied to it (`aria-describedby`), so a screen reader says it too.
 */
export function importMissingText(file: PickedFile | null, listIds: string[], reason: ReasonValue): string | null {
  const problems = reasonProblems(reason);
  const missing: string[] = [];
  if (!file) missing.push('el archivo');
  if (listIds.length === 0) missing.push('al menos una lista');
  if (problems.basis) missing.push('de dónde viene el permiso');
  if (problems.note) missing.push('la nota sobre el permiso');
  if (problems.version) missing.push('la versión del aviso de privacidad');
  if (missing.length === 0) return null;
  const listed = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} y ${missing[missing.length - 1]}`;
  return `Para importar falta elegir o escribir: ${listed}.`;
}

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

export default function CorreosImportar() {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [listIds, setListIds] = useState<string[]>([]);
  const [reason, setReason] = useState<ReasonValue>({ ...EMPTY_REASON });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<AddCounts | null>(null);
  const [showReasonErrors, setShowReasonErrors] = useState(false);

  const ready = Boolean(file) && listIds.length > 0 && reasonComplete(reason);
  const missingText = ready ? null : importMissingText(file, listIds, reason);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!file) return setError('Elige un archivo.');
    if (listIds.length === 0) return setError('Elige al menos una lista.');
    const missing = reasonMessage(reason);
    if (missing) {
      setShowReasonErrors(true);
      setError(`${missing} Vale para todo el archivo.`);
      focusControl(firstReasonControl(reason, 'correos-importar'));
      return;
    }
    setSending(true);
    setCounts(null);
    const answer = await callApi<{ counts: AddCounts }>('/api/admin/correos/importar', {
      method: 'POST',
      body: { csv: file.text, list_ids: listIds, ...reasonBody(reason) },
    });
    setSending(false);
    if (answer.status === 200 && answer.body) {
      setCounts(answer.body.counts);
      setFile(null);
      setShowReasonErrors(false);
    } else if (answer.status === 413) {
      setError('El archivo es demasiado grande (más de 8 MB). No se importó nada: divídelo en archivos más pequeños.');
    } else setError(failureText(answer));
  };

  return (
    <MainLayout
      currentPage="admin"
      pageTitle="Importar contactos"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos' }, { label: 'Importar archivo' }]}
    >
      <div data-testid="correos-importar" className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos"
          title="Importar un archivo"
          description="Agrega muchas personas de una vez desde un archivo CSV. Las direcciones bloqueadas y quienes se dieron de baja no se agregan."
        />
        <CorreosNav current="importar" />

        {counts ? (
          <div className="mt-6">
            <AddResult counts={counts} />
            <Button className="mt-4" variant="outline" onClick={() => setCounts(null)} data-testid="correos-importar-otro">
              Importar otro archivo
            </Button>
          </div>
        ) : (
          <Card className="mt-6">
            <CardBody>
              <form onSubmit={start} noValidate className="flex flex-col gap-6">
                <CsvFilePicker file={file} onFile={setFile} disabled={sending} />
                <ListPicker idPrefix="correos-importar" value={listIds} onChange={setListIds} />
                <ReasonFields
                  idPrefix="correos-importar"
                  value={reason}
                  onChange={setReason}
                  basisHelp="Vale para todas las personas del archivo. Se guarda junto a cada una, con la fecha de hoy y tu nombre."
                  showErrors={showReasonErrors}
                />
                {error ? (
                  <Notice tone="error" title="No se importó nada." data-testid="correos-importar-error">
                    {error}
                  </Notice>
                ) : null}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={sending}
                    disabled={!ready}
                    aria-describedby={missingText ? 'correos-importar-falta' : undefined}
                    data-testid="correos-importar-empezar"
                  >
                    Importar
                  </Button>
                  {missingText ? (
                    <p id="correos-importar-falta" className="text-sm text-gray-700" data-testid="correos-importar-falta">
                      {missingText}
                    </p>
                  ) : null}
                </div>
              </form>
            </CardBody>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
