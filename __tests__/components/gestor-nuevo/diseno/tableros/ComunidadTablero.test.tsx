// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the community board (`ComunidadTablero`), its column «Próximo hito». A revoked promesa
 * has no next hito: the cell shows the board's empty mark even when the answer still names a hito; a promesa made
 * keeps its hito and date. Invented data.
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ComunidadTablero from '../../../../../components/gestor-nuevo/diseno/tableros/ComunidadTablero';
import type { ComunidadBoard } from '../../../../../lib/diseno/tableros/shapes';

afterEach(() => {
  cleanup();
});

const HITO = { nombre: 'Hito 1', fecha_fin: '2027-06-30' };

const BOARD: ComunidadBoard = {
  year: 2027,
  comunidades: [
    {
      community_id: '0b5a0000-0000-4000-8000-000000000001',
      community_name: 'Comunidad Inventada',
      school_id: 901,
      school_name: 'Colegio Inventado',
      is_leader: true,
      puede_pedir_informe: false,
      cursos: [
        {
          diseno_id: '0a5a0000-0000-4000-8000-000000000001',
          subject_kind: 'course',
          subject_label: '5 BASICO A',
          a_cargo_name: 'Persona Inventada',
          por_estado: { prometida: 1, revocada: 1 },
          promesas: [
            { promesa_id: '0d5a0000-0000-4000-8000-000000000001', practica_name: 'Práctica uno', state: 'prometida', proximo_hito: HITO },
            { promesa_id: '0d5a0000-0000-4000-8000-000000000002', practica_name: 'Práctica dos', state: 'revocada', proximo_hito: HITO },
          ],
        },
      ],
    },
  ],
};

describe('«Próximo hito» on the community board', () => {
  it('a revoked promesa shows the empty mark; a promesa made keeps its hito and date', () => {
    render(<ComunidadTablero board={BOARD} vista="cursos" />);
    const hitos = screen.getAllByTestId('comunidad-promesa-hito').map((cell) => cell.textContent);
    expect(hitos).toEqual(['Hito 1 · 30 de junio de 2027', '—']);
  });
});
