// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: «Legados» of one school (`LegadosColegio`). The table's text cells let long lines and
 * long words wrap in both looks, so a long title, name list or reason never widens the table and pushes the
 * row's buttons out of view. Every person, title and id is invented (SCENARIOS.md).
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import LegadosColegio from '../../../../components/gestor-nuevo/legados/LegadosColegio';
import type { LegadoSubject } from '../../../../lib/diseno/legados';

const LONG = 'Informe-de-traspaso-sin-espacios-que-sigue-y-sigue-hasta-el-final-del-curso';

const COURSE: LegadoSubject = {
  subject_kind: 'course',
  legacy_course_key: '33333333-0000-4000-8000-000000000004',
  course_year_id: null,
  area: null,
  subject_label: '4° Básico A',
  loadable: true,
  informe_id: '77777777-0000-4000-8000-000000000001',
  state: 'entregado',
  delivered_to: ['Marta Inventada', 'Tomás Ficticio'],
  current: {
    version_id: '88888888-0000-4000-8000-000000000002',
    version_no: 2,
    title: LONG,
    authors: ['Marta Inventada'],
    written_on: '2026-11-20',
    covers_whole_course: true,
    vias: [],
    loaded_by_name: 'Elena Supuesta',
    loaded_at: '2026-11-25T15:00:00Z',
  },
  earlier: [
    {
      version_id: '88888888-0000-4000-8000-000000000001',
      version_no: 1,
      title: 'Primer informe del curso',
      loaded_by_name: 'Elena Supuesta',
      loaded_at: '2026-11-21T15:00:00Z',
      withdrawn_at: '2026-11-24T15:00:00Z',
      withdrawn_by_name: 'Elena Supuesta',
      withdraw_reason: 'Se cargó por error un borrador con una explicación larga que ocupa toda una línea y más.',
    },
  ],
};

afterEach(() => cleanup());

describe('the legados table wraps long lines', () => {
  it('the informe, its earlier versions, the name list and the subject wrap instead of widening the table', () => {
    render(
      <LegadosColegio schoolId={501} schoolName="Colegio Inventado" canWithdraw initial={{ school_id: 501, year: 2026, subjects: [COURSE] }} />
    );
    const row = screen.getByTestId('legado-fila');
    fireEvent.click(within(row).getByRole('button', { name: 'Versiones anteriores (1)' }));
    const informe = within(row).getByTestId('legado-informe');
    expect(informe.classList.contains('whitespace-normal')).toBe(true);
    expect(informe.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    expect(informe.contains(within(row).getByTestId('legado-vigente'))).toBe(true);
    expect(informe.contains(within(row).getByTestId('legado-versiones'))).toBe(true);
    expect(within(row).getByText(/Motivo: Se cargó por error/).closest('[data-testid="legado-informe"]')).toBe(informe);
    expect(within(row).getByText('a Marta Inventada y Tomás Ficticio').classList.contains('whitespace-normal')).toBe(true);
    expect(within(row).getByText('4° Básico A').classList.contains('whitespace-normal')).toBe(true);
    expect(within(row).getByRole('button', { name: 'Retirar' })).toBeTruthy();
  });
});
