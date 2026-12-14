// @vitest-environment jsdom
/**
 * Diseño 2027, release 4: «Esperan tu respuesta» on the home with the kinds of waiting the widened reader adds (a
 * renegotiation, a hito declared, a condición said not met, the promesa declared fulfilled, a reparación), each in
 * words and linking to its promesa; and a release 3 answer drawn exactly as before. Invented people and ids.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import EsperanTuRespuesta from '../../../../../components/gestor-nuevo/diseno/inicio/EsperanTuRespuesta';
import { esperaWords } from '../../../../../components/gestor-nuevo/diseno/inicio/textos';
import type { DisenoEsperaPromesa } from '../../../../../lib/diseno/inicio/shapes';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000011';
const COND = '0c5a0000-0000-4000-8000-000000000031';
const HITO = '0e5a0000-0000-4000-8000-000000000021';

const item = (over: Partial<DisenoEsperaPromesa> = {}): DisenoEsperaPromesa => ({
  promesaId: PROMESA,
  disenoId: DISENO,
  subjectKind: 'course',
  subjectLabel: '5° A',
  realizadorName: 'Marta Ríos',
  practicaName: 'Lectura compartida',
  as: 'contraparte',
  condicionId: null,
  condicionTexto: null,
  since: '2027-06-12T15:00:00Z',
  proposalRound: 1,
  revision: 3,
  kind: 'propuesta',
  hitoKey: null,
  ...over,
});
const provider = { as: 'provider' as const, condicionId: COND, condicionTexto: 'Sala de computación los martes' };

afterEach(cleanup);

describe('esperaWords', () => {
  const WHEN = '12 de junio de 2027';

  it('keeps release 3’s words for a proposal', () => {
    expect(esperaWords(item(), WHEN)).toEqual({
      title: 'Marta Ríos te propone una promesa: «Lectura compartida»',
      line: 'Eres su contraparte para el 5° A. Léela y acéptala, o devuélvela con un comentario.',
      since: `Te la envió el ${WHEN}`,
    });
    expect(esperaWords(item(provider), null)).toEqual({
      title: 'Marta Ríos necesita algo de ti: «Sala de computación los martes»',
      line: 'Es una condición de una promesa suya para el 5° A. Si respondes «Cuenta conmigo», Marta Ríos podrá contar con tu aporte para cumplirla.',
      since: null,
    });
  });

  it.each([
    [{ kind: 'renegociacion' as const }, 'Marta Ríos te propone renegociar su promesa: «Lectura compartida»', 'Te la envió el'],
    [{ kind: 'renegociacion' as const, ...provider }, 'Marta Ríos necesita algo de ti para renegociar: «Sala de computación los martes»', 'Te lo pidió el'],
    [{ kind: 'hito' as const, hitoKey: HITO }, 'Marta Ríos declaró cumplido un hito de su promesa: «Lectura compartida»', 'Lo declaró el'],
    [{ kind: 'alerta' as const, ...provider }, 'Marta Ríos te avisa que una condición aún no se cumple: «Sala de computación los martes»', 'Te avisó el'],
    [{ kind: 'cumplimiento' as const }, 'Marta Ríos declaró cumplida su promesa: «Lectura compartida»', 'Lo declaró el'],
    [{ kind: 'reparacion' as const }, 'Marta Ríos te propone una reparación: «Lectura compartida»', 'Te la envió el'],
  ])('words %j', (over, title, since) => {
    const words = esperaWords(item(over), WHEN);
    expect(words.title).toBe(title);
    expect(words.since).toBe(`${since} ${WHEN}`);
    expect(words.line).toMatch(/para el 5° A/);
  });

  it('a reclamo is said not to be blame; a vía is named as a vía', () => {
    expect(esperaWords(item({ kind: 'cumplimiento' }), null).line).toContain('un reclamo no es una culpa');
    expect(esperaWords(item({ kind: 'hito', subjectKind: 'via', subjectLabel: 'Liderazgo' }), null).line).toContain('para la vía Liderazgo');
  });
});

describe('EsperanTuRespuesta, release 4', () => {
  it('lists every kind, each linking to its promesa, with the count of all', () => {
    const kinds = [
      item({ kind: 'renegociacion' }),
      item({ kind: 'renegociacion', ...provider }),
      item({ kind: 'hito', hitoKey: HITO }),
      item({ kind: 'hito', hitoKey: '0e5a0000-0000-4000-8000-000000000022' }),
      item({ kind: 'alerta', ...provider }),
      item({ kind: 'cumplimiento' }),
      item({ kind: 'reparacion' }),
    ];
    render(<EsperanTuRespuesta esperan={{ promesas: kinds, comentarios: [] }} />);
    const section = screen.getByTestId('esperan');
    expect(within(section).getByText('7 pendientes')).toBeInTheDocument();
    const rows = within(section).getAllByTestId('esperan-promesa');
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual([
      'renegociacion', 'renegociacion', 'hito', 'hito', 'alerta', 'cumplimiento', 'reparacion',
    ]);
    for (const row of rows) {
      expect(within(row).getByRole('link', { name: 'Ver y responder' })).toHaveAttribute('href', `/diseno/promesas/${PROMESA}`);
      expect(within(row).getByText(/^(Te la envió|Te lo pidió|Lo declaró|Te avisó) el /)).toBeInTheDocument();
    }
    expect(within(rows[2]).getByRole('heading', { level: 3 })).toHaveTextContent('declaró cumplido un hito');
  });

  it('an answer with proposals only draws as release 3 (no kind mark)', () => {
    render(<EsperanTuRespuesta esperan={{ promesas: [item(), item(provider)], comentarios: [] }} />);
    const rows = screen.getAllByTestId('esperan-promesa');
    expect(rows.map((row) => row.hasAttribute('data-kind'))).toEqual([false, false]);
    expect(rows[0]).toHaveTextContent('Marta Ríos te propone una promesa: «Lectura compartida»');
    expect(rows[1]).toHaveTextContent('Marta Ríos necesita algo de ti: «Sala de computación los martes»');
    expect(rows[1]).toHaveTextContent('Te lo pidió el');
  });

  it('draws nothing when nothing waits', () => {
    const { container } = render(<EsperanTuRespuesta esperan={{ promesas: [], comentarios: [] }} />);
    expect(container.innerHTML).toBe('');
  });
});
