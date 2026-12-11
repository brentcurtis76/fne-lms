// @vitest-environment jsdom
/**
 * «Diseño 2027», release 2: the «Legado» column of the 2027 tab of «Contexto Transversal» (`Contexto2027`).
 * The legado rides on the existing year answer: «Legado cargado» or «Sin legado» per course, and «Entregado a …»
 * (names only) where it was delivered. The tab makes exactly the requests it made before. Every person, school
 * and id is invented (SCENARIOS.md).
 */
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Contexto2027 from '@/components/gestor-nuevo/contexto/Contexto2027';

const SCHOOL = 7;
const YEAR_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const C5A = 'cccccccc-0000-4000-8000-000000000001';
const C6B = 'cccccccc-0000-4000-8000-000000000002';
const C1C = 'cccccccc-0000-4000-8000-000000000003';
const MARTA = 'aaaaaaaa-0000-4000-8000-000000000004';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const ELENA = 'aaaaaaaa-0000-4000-8000-000000000006';
const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';

type Course = Record<string, unknown>;

function courses(withLegado: boolean): Course[] {
  const rows: Course[] = [
    { id: C1C, gradeLevel: '1_basico', courseName: '1 BASICO C', disposition: 'opens', linked: false, person2026: null, assignment: null },
    {
      id: C5A,
      gradeLevel: '5_basico',
      courseName: '5 BASICO A',
      disposition: 'continues',
      linked: true,
      person2026: { id: TOMAS, name: 'Tomás Vera' },
      assignment: { id: 'asg-1', personId: MARTA, personName: 'Marta Ríos' },
    },
    {
      id: C6B,
      gradeLevel: '6_basico',
      courseName: '6 BASICO B',
      disposition: 'continues',
      linked: true,
      person2026: { id: ELENA, name: 'Elena Paz' },
      assignment: null,
    },
  ];
  if (!withLegado) return rows;
  const legados: Record<string, unknown> = {
    [C1C]: { cargado: false, entregadoA: [] },
    [C5A]: { cargado: true, entregadoA: ['Marta Ríos'] },
    [C6B]: { cargado: true, entregadoA: [] },
  };
  return rows.map((r) => ({ ...r, legado: legados[r.id as string] }));
}

function yearBody(withLegado: boolean, canWrite = true) {
  return {
    designYear: 2027,
    has2026Context: true,
    canWrite,
    year: { id: YEAR_ID, year: 2027, status: 'preparing', programmeStage: 3, stageConfirmed: true, stage2026: 2, confirmedAt: null },
    courses: courses(withLegado),
    vias: [{ area: 'liderazgo', label: 'Liderazgo', person2026: { id: ANA, name: 'Ana Fuentes' }, assignment: null }],
  };
}

let body: unknown;
let log: string[];

function fakeFetch(input: unknown, init?: { method?: string }) {
  const url = String(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  log.push(`${method} ${url}`);
  let reply: { status: number; body: unknown } = { status: 404, body: { error: 'No encontrado' } };
  if (url.startsWith('/api/school/diseno-2027/year')) reply = { status: 200, body };
  if (url.startsWith('/api/school/diseno-2027/candidates')) reply = { status: 200, body: { courses: [], vias: [] } };
  return Promise.resolve({ ok: reply.status === 200, status: reply.status, json: () => Promise.resolve(reply.body) });
}

async function settle() {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  log = [];
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function requestsFor(withLegado: boolean, canWrite = true): Promise<string[]> {
  body = yearBody(withLegado, canWrite);
  log = [];
  const view = render(<Contexto2027 schoolId={SCHOOL} />);
  await settle();
  const made = [...log];
  view.unmount();
  return made;
}

describe('the «Legado» column of the 2027 tab', () => {
  it('shows per course «Legado cargado» or «Sin legado», and «Entregado a» with names only', async () => {
    body = yearBody(true);
    render(<Contexto2027 schoolId={SCHOOL} />);
    await settle();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Curso',
      'A cargo en 2026',
      'A cargo en 2027',
      'Legado',
      'Vía',
      'Responsable en 2027',
    ]);
    expect(screen.getByTestId(`d27-legado-${C1C}`).textContent).toBe('Sin legado');
    expect(screen.getByTestId(`d27-legado-${C5A}`).textContent).toBe('Legado cargadoEntregado a Marta Ríos');
    expect(screen.getByTestId(`d27-legado-${C6B}`).textContent).toBe('Legado cargado');
    expect(within(screen.getByTestId(`d27-curso-${C5A}`)).getByText('Entregado a Marta Ríos')).toBeTruthy();
  });

  it('a reader (consultor) sees the same column', async () => {
    body = yearBody(true, false);
    render(<Contexto2027 schoolId={SCHOOL} />);
    await settle();
    expect(screen.getByRole('columnheader', { name: 'Legado' })).toBeTruthy();
    expect(screen.getByTestId(`d27-legado-${C1C}`).textContent).toBe('Sin legado');
  });

  it('without legado fields in the answer the tab is as in release 1: no column, no word «legado»', async () => {
    body = yearBody(false);
    render(<Contexto2027 schoolId={SCHOOL} />);
    await settle();
    expect(screen.queryByRole('columnheader', { name: 'Legado' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/legado/i);
  });

  it('the column adds no request: the same requests with and without it, for a writer and for a reader', async () => {
    const before = await requestsFor(false);
    const after = await requestsFor(true);
    expect(after).toEqual(before);
    expect(after.every((r) => r.startsWith('GET /api/school/diseno-2027/'))).toBe(true);
    expect(after.some((r) => r.includes('legado') || r.includes('informe'))).toBe(false);
    expect(await requestsFor(true, false)).toEqual(await requestsFor(false, false));
  });
});
