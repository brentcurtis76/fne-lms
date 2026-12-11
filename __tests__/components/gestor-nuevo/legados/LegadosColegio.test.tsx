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
  it('the informe\'s free text breaks anywhere and its boxes may shrink; the subject and names wrap only between words', () => {
    render(
      <LegadosColegio schoolId={501} schoolName="Colegio Inventado" canWithdraw initial={{ school_id: 501, year: 2026, subjects: [COURSE] }} />
    );
    const row = screen.getByTestId('legado-fila');
    fireEvent.click(within(row).getByRole('button', { name: 'Versiones anteriores (1)' }));
    const informe = within(row).getByTestId('legado-informe');
    expect(informe.classList.contains('whitespace-normal')).toBe(true);
    expect(informe.contains(within(row).getByTestId('legado-vigente'))).toBe(true);
    expect(informe.contains(within(row).getByTestId('legado-versiones'))).toBe(true);
    // Only the informe's free text may break inside a word; every grid box on its way may shrink to the column.
    const motivo = within(row).getByTestId('legado-version-estado');
    for (const free of [within(row).getByTestId('legado-vigente-titulo'), motivo, within(row).getByText(/^Autores:/)]) {
      expect(free.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    }
    for (let box: HTMLElement | null = motivo; box && box !== informe.parentElement; box = box.parentElement) {
      expect(box.classList.contains('min-w-0')).toBe(true);
    }
    // The subject and the list of names wrap only between words: no break inside an ordinary word.
    const nombres = within(row).getByText('a Marta Inventada y Tomás Ficticio');
    const asunto = within(row).getByText('4° Básico A');
    for (const words of [nombres, asunto]) {
      expect(words.classList.contains('whitespace-normal')).toBe(true);
      expect(words.classList.contains('[overflow-wrap:anywhere]')).toBe(false);
      expect(words.closest('[class*="anywhere"]')).toBeNull();
    }
    expect(within(row).getByRole('button', { name: 'Retirar' })).toBeTruthy();
  });
});
