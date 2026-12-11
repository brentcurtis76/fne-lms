// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the pop-up «Agregar personas» (`AgregarPersonas`) with `fetch` faked and the clock faked
 * (PRD 8.7, picture 05; S7). The two-character floor, the pause before asking, an older answer that never overwrites a
 * newer one, the groups, several people chosen at once, the contraparte and present collaborators not choosable, a
 * refused add showing the route's sentence, success, and no email anywhere. Invented people.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AgregarPersonas, { SEARCH_PAUSE_MS, seleccionadas } from '../../../../../components/gestor-nuevo/diseno/personas/AgregarPersonas';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const IRENE = '0b5a0000-0000-4000-8000-000000000002';
const BRUNO = '0b5a0000-0000-4000-8000-000000000003';
const LUCIA = '0b5a0000-0000-4000-8000-000000000004';
const CARLA = '0b5a0000-0000-4000-8000-000000000006';
const DIEGO = '0b5a0000-0000-4000-8000-000000000007';

const SEARCH = (q: string) => `/api/diseno/cursos/${DISENO}/personas/buscar?q=${encodeURIComponent(q)}`;
const PEOPLE_URL = `/api/diseno/cursos/${DISENO}/personas`;

type Pending = { url: string; init?: RequestInit; resolve: (r: { status: number; body: unknown }) => void };
let pending: Pending[];
const fetchMock = vi.fn(
  (url: string, init?: RequestInit) =>
    new Promise<Response>((resolve) => {
      pending.push({
        url,
        init,
        resolve: (r) => resolve({ status: r.status, json: async () => r.body } as Response),
      });
    })
);

const CANDIDATES = [
  { person_id: IRENE, name: 'Irene Soto', role: 'docente', group: 'comunidad' },
  { person_id: LUCIA, name: 'Lucía Mena', role: 'lider_comunidad', group: 'comunidad' },
  { person_id: BRUNO, name: 'Bruno Lagos', role: 'docente', group: 'colegio' },
  { person_id: DIEGO, name: 'Diego Lara', role: 'docente', group: 'colegio' },
];

const onAdded = vi.fn();
const onClose = vi.fn();

function open(collaborators = [{ person_id: CARLA, name: 'Carla Núñez', role: 'docente' as const, added_at: '' }]) {
  render(
    <AgregarPersonas
      open
      onClose={onClose}
      disenoId={DISENO}
      subject="5° A"
      subjectKind="course"
      eyebrow="Diseño 2027"
      people={{ collaborators, contraparte: { person_id: LUCIA, name: 'Lucía Mena', role: 'lider_comunidad' } }}
      onAdded={onAdded}
    />
  );
}

const type = (text: string) => fireEvent.change(screen.getByTestId('agregar-buscar'), { target: { value: text } });
const pause = async (ms = SEARCH_PAUSE_MS) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
const answer = async (i: number, status: number, body: unknown) => {
  await act(async () => {
    pending[i].resolve({ status, body });
  });
};
const row = (id: string) => screen.getAllByTestId('agregar-candidato').find((r) => r.getAttribute('data-person-id') === id)!;

beforeEach(() => {
  pending = [];
  fetchMock.mockClear();
  onAdded.mockClear();
  onClose.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AgregarPersonas', () => {
  it('shows the texts of picture 05', () => {
    open();
    const dialog = screen.getByTestId('agregar-personas');
    expect(within(dialog).getByRole('heading', { name: 'Agregar personas al 5° A' })).toBeTruthy();
    expect(dialog.textContent).toContain('Diseño 2027');
    expect(dialog.textContent).toContain('Suma a quienes participan en el curso. Podrán leer el legado y comentar tus promesas. Les avisaremos por correo.');
    expect((screen.getByTestId('agregar-buscar') as HTMLInputElement).placeholder).toBe('Buscar por nombre o correo');
    expect(screen.getByTestId('agregar-ya-colaboran').textContent).toBe('Ya colaboran: Carla Núñez');
    expect(screen.getByTestId('agregar-cuenta').textContent).toBe('0 seleccionadas');
    expect(screen.getByTestId('agregar-confirmar').textContent).toBe('Agregar al curso');
    expect((screen.getByTestId('agregar-confirmar') as HTMLButtonElement).disabled).toBe(true);
    expect(seleccionadas(1)).toBe('1 seleccionada');
  });

  it('asks nothing under two characters', async () => {
    open();
    type('i');
    await pause(2000);
    type(' i ');
    await pause(2000);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('waits for the typing to pause before asking, and asks once for the last text', async () => {
    open();
    type('ir');
    await pause(SEARCH_PAUSE_MS - 50);
    type('ire');
    await pause(SEARCH_PAUSE_MS - 50);
    expect(fetchMock).not.toHaveBeenCalled();
    await pause(50);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pending[0].url).toBe(SEARCH('ire'));
  });

  it('an older answer never overwrites a newer one', async () => {
    open();
    type('bru');
    await pause();
    type('die');
    await pause();
    expect(pending.map((p) => p.url)).toEqual([SEARCH('bru'), SEARCH('die')]);
    await answer(1, 200, { candidates: [CANDIDATES[3]] });
    await answer(0, 200, { candidates: [CANDIDATES[2]] });
    const names = screen.getAllByTestId('agregar-candidato').map((r) => r.getAttribute('data-person-id'));
    expect(names).toEqual([DIEGO]);
  });

  it('groups as the route gives them; the contraparte and present collaborators cannot be ticked; never an email', async () => {
    open([{ person_id: IRENE, name: 'Irene Soto', role: 'docente', added_at: '' }]);
    type('do');
    await pause();
    await answer(0, 200, { candidates: CANDIDATES.map((c) => ({ ...c, email: 'oculto@ejemplo.cl' })) });
    expect(within(screen.getByTestId('agregar-grupo-comunidad')).getByRole('heading').textContent).toBe('Tu comunidad');
    expect(within(screen.getByTestId('agregar-grupo-colegio')).getByRole('heading').textContent).toBe('Tu colegio');
    expect(within(screen.getByTestId('agregar-grupo-comunidad')).getAllByTestId('agregar-candidato')).toHaveLength(2);
    expect((within(row(LUCIA)).getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
    expect(within(row(LUCIA)).getByTestId('agregar-candidato-motivo').textContent).toBe('Ya participa como tu contraparte');
    expect((within(row(IRENE)).getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
    expect(within(row(IRENE)).getByTestId('agregar-candidato-motivo').textContent).toBe('Ya colabora');
    expect(row(BRUNO).textContent).toContain('Docente');
    expect(document.body.textContent).not.toContain('ejemplo.cl');
  });

  it('several people at once, kept across searches; «Agregar al curso» POSTs them, then refreshes and closes', async () => {
    open();
    type('bru');
    await pause();
    await answer(0, 200, { candidates: [CANDIDATES[2]] });
    fireEvent.click(within(row(BRUNO)).getByRole('checkbox'));
    type('die');
    await pause();
    await answer(1, 200, { candidates: [CANDIDATES[3]] });
    fireEvent.click(within(row(DIEGO)).getByRole('checkbox'));
    expect(screen.getByTestId('agregar-cuenta').textContent).toBe('2 seleccionadas');
    fireEvent.click(screen.getByTestId('agregar-confirmar'));
    expect(pending[2].url).toBe(PEOPLE_URL);
    expect(pending[2].init?.method).toBe('POST');
    expect(JSON.parse(pending[2].init?.body as string)).toEqual({ personIds: [BRUNO, DIEGO] });
    await answer(2, 200, { diseno_id: DISENO, added: [BRUNO, DIEGO], skipped: [] });
    expect(onAdded).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a refused add shows the route sentence and keeps the window open', async () => {
    open();
    type('bru');
    await pause();
    await answer(0, 200, { candidates: [CANDIDATES[2]] });
    fireEvent.click(within(row(BRUNO)).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('agregar-confirmar'));
    await answer(1, 400, {
      error: 'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.',
      code: 'person_not_eligible',
    });
    expect(screen.getByTestId('agregar-rechazo').textContent).toBe(
      'Una de las personas que elegiste no se puede agregar: necesita un rol activo en tu colegio. Elige solo personas de la lista.'
    );
    expect(onAdded).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('nobody found, and a failed search, say so', async () => {
    open();
    type('zzz');
    await pause();
    await answer(0, 200, { candidates: [] });
    expect(screen.getByTestId('agregar-sin-resultados').textContent).toBe('No encontramos a nadie con ese nombre o correo en tu colegio.');
    type('yyy');
    await pause();
    await answer(1, 500, { error: 'No se pudo buscar a las personas. Inténtalo de nuevo.' });
    expect(screen.getByTestId('agregar-error-busqueda').textContent).toBe('No se pudo buscar a las personas. Inténtalo de nuevo.');
  });
});
