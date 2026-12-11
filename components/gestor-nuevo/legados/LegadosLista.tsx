import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Badge,
  Button,
  EmptyState,
  LoadingBlock,
  Notice,
  PageHeader,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useConfirm,
} from '../../ui/kit';

/**
 * «Legados» (Diseño 2027, release 1): the list of schools and, for an FNE admin only, the switch of each.
 * Release 2: each school that is on leads to its own page of legados (`/diseno/legados/<school id>`), where the
 * informes are loaded. Kit pieces only, so both looks hold.
 */

export interface LegadosSchoolRow {
  id: number;
  name: string;
  enabled: boolean;
  since: string | null;
}

export const LEGADOS_API = '/api/diseno/legados';
export const LEGADOS_CRUMBS = [{ label: 'Gestor de Cambio' }, { label: 'Legados' }];

/** The page of legados of one school (release 2). */
export function legadosColegioHref(schoolId: number): string {
  return `/diseno/legados/${schoolId}`;
}

const DATE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' });

export function sinceText(since: string | null): string {
  if (!since) return '—';
  const at = new Date(since);
  return Number.isNaN(at.getTime()) ? '—' : DATE.format(at);
}

async function readList(): Promise<LegadosSchoolRow[] | null> {
  try {
    const response = await fetch(LEGADOS_API, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (response.status !== 200) return null;
    const body = (await response.json()) as { schools?: unknown } | null;
    const schools = body?.schools;
    return Array.isArray(schools) ? (schools as LegadosSchoolRow[]) : null;
  } catch {
    return null;
  }
}

async function writeSwitch(schoolId: number, enabled: boolean): Promise<boolean> {
  try {
    const response = await fetch(`${LEGADOS_API}/${schoolId}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    return response.status === 200;
  } catch {
    return false;
  }
}

export default function LegadosLista({ canSwitch }: { canSwitch: boolean }) {
  const [schools, setSchools] = useState<LegadosSchoolRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirm('legados-confirmar');

  const load = useCallback(async () => {
    setLoadFailed(false);
    const list = await readList();
    if (list) setSchools(list);
    else setLoadFailed(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = () => {
    setSchools(null);
    void load();
  };

  const change = async (school: LegadosSchoolRow, enabled: boolean) => {
    if (sendingId !== null) return;
    const yes = await confirm(
      enabled
        ? {
            title: `¿Activar Diseño 2027 en ${school.name}?`,
            message:
              'El equipo directivo del colegio recibirá un aviso y un correo para preparar el Contexto Transversal 2027.',
            confirmLabel: 'Activar',
          }
        : {
            title: `¿Desactivar Diseño 2027 en ${school.name}?`,
            message:
              'El colegio deja de ver Diseño 2027. Lo que ya se preparó se conserva y no se avisa a nadie.',
            confirmLabel: 'Desactivar',
            tone: 'danger',
          }
    );
    if (!yes) return;
    setFailure(null);
    setSendingId(school.id);
    const ok = await writeSwitch(school.id, enabled);
    if (ok) {
      const list = await readList();
      setSchools((current) =>
        list ?? (current ?? []).map((row) => (row.id === school.id ? { ...row, enabled, since: enabled ? row.since : null } : row))
      );
    } else {
      setFailure(
        enabled
          ? `No se pudo activar Diseño 2027 en ${school.name}. Inténtalo de nuevo.`
          : `No se pudo desactivar Diseño 2027 en ${school.name}. Inténtalo de nuevo.`
      );
    }
    setSendingId(null);
  };

  return (
    <div data-testid="legados" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        eyebrow="Gestor de Cambio"
        title="Legados"
        description="Los colegios y el estado de Diseño 2027 en cada uno."
      />

      {failure ? (
        <Notice tone="error" className="mt-4" data-testid="legados-fallo">
          {failure}
        </Notice>
      ) : null}

      <div className="mt-6">
        {loadFailed ? (
          <Notice tone="error" title="No se pudo cargar la lista de colegios." data-testid="legados-error-carga">
            <Button size="sm" variant="outline" className="mt-2" onClick={retry} data-testid="legados-reintentar">
              Reintentar
            </Button>
          </Notice>
        ) : !schools ? (
          <LoadingBlock label="Cargando los colegios" />
        ) : schools.length === 0 ? (
          <EmptyState title="No hay colegios para mostrar" description="Cuando haya colegios, aparecerán aquí." />
        ) : (
          <Table stackOnPhone aria-label="Colegios y Diseño 2027">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Colegio</TableHeaderCell>
                <TableHeaderCell>Estado</TableHeaderCell>
                <TableHeaderCell>Desde</TableHeaderCell>
                {canSwitch ? <TableHeaderCell>Diseño 2027</TableHeaderCell> : null}
              </TableRow>
            </TableHead>
            <TableBody>
              {schools.map((school) => (
                <TableRow key={school.id} data-testid="legados-fila" data-school-id={school.id}>
                  <TableCell primary label="Colegio">
                    {school.enabled ? (
                      <Link
                        href={legadosColegioHref(school.id)}
                        className="font-semibold underline underline-offset-2"
                        data-testid="legados-colegio-enlace"
                      >
                        {school.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{school.name}</span>
                    )}
                  </TableCell>
                  <TableCell label="Estado">
                    {school.enabled ? <Badge tone="success">Activo</Badge> : <Badge tone="neutral">Inactivo</Badge>}
                  </TableCell>
                  <TableCell label="Desde">{school.enabled ? sinceText(school.since) : '—'}</TableCell>
                  {canSwitch ? (
                    <TableCell label="Diseño 2027">
                      <Switch
                        label={<span className="sr-only">{`Diseño 2027 en ${school.name}`}</span>}
                        checked={school.enabled}
                        disabled={sendingId !== null}
                        aria-busy={sendingId === school.id ? true : undefined}
                        onChange={(event) => void change(school, event.currentTarget.checked)}
                        data-testid="legados-switch"
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}
