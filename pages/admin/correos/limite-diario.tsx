import React, { useEffect, useRef, useState } from 'react';
import type { GetServerSideProps } from 'next';
import MainLayout from '../../../components/layout/MainLayout';
import { Button, Card, CardBody, Field, Input, LoadingBlock, Notice, PageHeader } from '../../../components/ui/kit';
import { CorreosNav } from '../../../components/correos/CorreosNav';
import { callApi, failureText } from '../../../components/correos/api';
import { ResultNotice } from '../../../components/correos/CampaignFrame';
import { formatWhole, LIMIT_INVALID, readLimitInput } from '../../../components/correos/campaign-screens';
import { correosAdminPage } from '../../../lib/correos-host/page-guard';

/** The daily limit of campaign emails (S7): read it and change it (a positive whole number). Admins only. */

export const getServerSideProps: GetServerSideProps = (context) => correosAdminPage(context);

const API = '/api/admin/correos/ajustes';

export default function CorreosLimiteDiario() {
  const [limit, setLimit] = useState<number | null>(null);
  const [value, setValue] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ n: number; text: string } | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    let alive = true;
    callApi<{ daily_limit: number }>(API).then((answer) => {
      if (!alive) return;
      if (answer.status === 200 && typeof answer.body?.daily_limit === 'number') {
        setLimit(answer.body.daily_limit);
        setValue(String(answer.body.daily_limit));
      } else setLoadError(failureText(answer));
    });
    return () => {
      alive = false;
    };
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    setSaved(null);
    const wanted = readLimitInput(value);
    if (wanted === null) {
      setFieldError(LIMIT_INVALID);
      return;
    }
    setSaving(true);
    const answer = await callApi<{ daily_limit: number }>(API, { method: 'PATCH', body: { daily_limit: wanted } });
    setSaving(false);
    if (answer.status === 200 && typeof answer.body?.daily_limit === 'number') {
      setLimit(answer.body.daily_limit);
      setValue(String(answer.body.daily_limit));
      counter.current += 1;
      setSaved({ n: counter.current, text: `El límite diario ahora es ${formatWhole(answer.body.daily_limit)} correos.` });
    } else setFieldError(failureText(answer));
  };

  return (
    <MainLayout
      currentPage="admin"
      pageTitle="Límite diario de correos"
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos', href: '/admin/correos/campanas' }, { label: 'Límite diario' }]}
    >
      <div data-testid="correos-limite" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <PageHeader
          eyebrow="Correos"
          title="Límite diario"
          description="Cuántos correos de campañas pueden salir en un día de Chile, entre todas las campañas. Las confirmaciones y las pruebas no cuentan."
        />
        <CorreosNav current="limite" />
        <div className="mt-6 flex flex-col gap-4">
          {saved ? (
            <ResultNotice key={saved.n} tone="success" title="Límite guardado." testId="correos-limite-resultado">
              {saved.text}
            </ResultNotice>
          ) : null}
          {loadError ? (
            <Notice tone="error" title="No se pudo leer el límite.">
              {loadError}
            </Notice>
          ) : limit === null ? (
            <LoadingBlock label="Cargando el límite" />
          ) : (
            <Card>
              <CardBody>
                <form onSubmit={save} noValidate className="flex flex-col gap-4">
                  <p className="text-sm text-gray-700">
                    Ahora: <span className="font-semibold" data-testid="correos-limite-actual">{formatWhole(limit)}</span> correos por día. Lo que no
                    cabe en un día sale al día siguiente.
                  </p>
                  <Field label="Nuevo límite diario" required error={fieldError ?? undefined} help="Un número entero mayor que cero.">
                    <Input
                      inputMode="numeric"
                      value={value}
                      onChange={(event) => setValue(event.currentTarget.value)}
                      data-testid="correos-limite-campo"
                    />
                  </Field>
                  <div>
                    <Button type="submit" variant="primary" loading={saving} data-testid="correos-limite-guardar">
                      Guardar
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
