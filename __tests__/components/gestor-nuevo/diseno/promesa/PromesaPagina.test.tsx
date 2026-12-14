// @vitest-environment jsdom
/**
 * Diseño 2027, release 3: the page of one promesa (`PromesaPagina`) with `fetch` faked by address (PRD 8.1, 8.2, 8.4,
 * 8.6; S7, S10, S12, S12b, S15a, S19b, S24). Each view shows exactly the acts its `puede` lists and no other; 'editar'
 * is a link, never a button; one yellow button at most; nothing of release 4 is in the document; the revoke pop-up
 * (no reason = nothing sent; the body sent); accept and return; a provider's answers; a 409 shows the route's sentence
 * and reads the view again. Invented people and ids; the comments component is a stub (another part's).
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerPush = vi.fn();
vi.mock('next/router', () => ({ useRouter: () => ({ push: routerPush }) }));
vi.mock('../../../../../components/gestor-nuevo/diseno/conversacion/Conversacion', () => ({
  default: ({ disenoId, promesaId, partes }: { disenoId: string; promesaId?: string; partes?: Array<{ label: string }> }) => (
    <div
      data-testid="conversacion-falsa"
      data-diseno={disenoId}
      data-promesa={promesaId}
      data-partes={(partes ?? []).map((p) => p.label).join('|')}
    />
  ),
}));

import PromesaPagina, { actoPrincipal } from '../../../../../components/gestor-nuevo/diseno/promesa/PromesaPagina';
import { fraseTexto, historiaLinea, revocarAviso } from '../../../../../components/gestor-nuevo/diseno/promesa/textos';
import type { PromesaView } from '../../../../../lib/diseno/promesas/client';

const DISENO = '0a5a0000-0000-4000-8000-000000000001';
const PROMESA = '0d5a0000-0000-4000-8000-000000000001';
const TERMS = '0f5a0000-0000-4000-8000-000000000001';
const COND_1 = '0c5a0000-0000-4000-8000-000000000001';
const COND_2 = '0c5a0000-0000-4000-8000-000000000002';
const KEY_1 = '0c5a0000-0000-4000-8000-0000000000a1';
const KEY_2 = '0c5a0000-0000-4000-8000-0000000000a2';
const HITO_1 = '0e5a0000-0000-4000-8000-000000000001';
const HITO_KEY_1 = '0e5a0000-0000-4000-8000-0000000000b1';
const APOYO = '0d5a0000-0000-4000-8000-000000000009';

const VIEW_URL = `/api/diseno/promesas/${PROMESA}`;
const ACT_URL = `${VIEW_URL}/acto`;

type Answer = { status: number; body: unknown } | 'throw';
let routes: Record<string, Answer[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const key = `${init?.method ?? 'GET'} ${url}`;
  const list = routes[key];
  const next = list && list.length > 1 ? list.shift()! : list?.[0] ?? { status: 404, body: { error: 'No encontrado' } };
  if (next === 'throw') throw new Error('network');
  return { status: next.status, json: async () => next.body } as Response;
});

function vista(extra: Partial<PromesaView> = {}): PromesaView {
  return {
    promesa_id: PROMESA,
    diseno_id: DISENO,
    school_id: 501,
    year: 2027,
    subject_kind: 'course',
    subject_label: '5 BASICO A',
    state: 'borrador',
    proposal_round: 0,
    revision: 3,
    terms_id: null,
    practica_key: 'practica-inventada-1',
    area: 'evaluacion',
    via_name: 'Evaluación',
    proceso_name: 'Evaluación formativa',
    practica_name: 'Construcción de rúbricas por parte de los estudiantes',
    nivel_partida: 1,
    nivel_prometido: 3,
    fecha: '2027-11-30',
    evidencia: 'Las rúbricas elaboradas por los niños',
    dicha_ante_claustro: null,
    proposed_at: null,
    made_at: null,
    closed_at: null,
    realizador_name: 'Marta Ríos',
    contraparte_name: 'Lucía Mena',
    contraparte_accepted: false,
    necesita_contraparte: true,
    espera_realizador: false,
    proponer_bloqueado: null,
    plazo_vencido: false,
    condiciones: [
      {
        condicion_id: COND_1,
        condicion_key: KEY_1,
        texto: 'Una hora semanal protegida',
        provider_name: 'Raúl Pinto',
        answer: 'pending',
        answer_comment: null,
        answered_at: null,
        mine: false,
      },
    ],
    hitos: [
      {
        hito_id: HITO_1,
        hito_key: HITO_KEY_1,
        nombre: 'Primer proyecto con rúbrica',
        mes_inicio: '2027-04-01',
        fecha_fin: '2027-05-31',
        evidencia: 'la rúbrica del proyecto',
        state: 'pendiente',
      },
    ],
    en_apoyo_de: null,
    sostienen: [],
    historia: [],
    puede: [],
    caller: { is_realizador: false, is_contraparte: false, is_provider: false },
    ...extra,
  };
}

const A_CARGO = { is_realizador: true, is_contraparte: false, is_provider: false };
const CONTRAPARTE = { is_realizador: false, is_contraparte: true, is_provider: false };
const PROVIDER = { is_realizador: false, is_contraparte: false, is_provider: true };

/** Every button's accessible name, the comments stub has none. */
function buttonNames(): string[] {
  return screen.queryAllByRole('button').map((b) => (b.textContent ?? '').trim()).sort();
}

function yellowButtons(): HTMLElement[] {
  return [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')].filter((el) =>
    el.className.split(/\s+/).includes('bg-brand_accent')
  );
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const RELEASE_4_WORDS = [
  /Dar cuenta de un avance/i,
  /Renegociar/i,
  /Declarar cumplimiento/i,
  /Carta Gantt/i,
  /Avances/i,
  /reclamo/i,
  /reconocimiento/i,
  /satisfacci[oó]n/i,
  /Avisar que no se está cumpliendo/i,
  /material de legado/i,
  /Cumplimiento declarado/i,
];

beforeEach(() => {
  routes = {};
  routerPush.mockReset();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('each view shows exactly its acts', () => {
  const cases: Array<{ name: string; view: PromesaView; buttons: string[]; editar: boolean }> = [
    {
      name: 'person a cargo, «Borrador»',
      view: vista({ caller: A_CARGO, puede: [{ act: 'proponer' }, { act: 'eliminar' }, { act: 'editar' }] }),
      buttons: ['Eliminar borrador', 'Proponer promesa'],
      editar: true,
    },
    {
      name: 'person a cargo, «Propuesta»',
      view: vista({ caller: A_CARGO, state: 'propuesta', proposal_round: 1, terms_id: TERMS, puede: [{ act: 'retirar' }] }),
      buttons: ['Retirar la propuesta'],
      editar: false,
    },
    {
      name: 'person a cargo, «Devuelta»',
      view: vista({ caller: A_CARGO, state: 'devuelta', proposal_round: 1, puede: [{ act: 'proponer' }, { act: 'editar' }, { act: 'retirar' }] }),
      buttons: ['Proponer promesa', 'Retirar la propuesta'],
      editar: true,
    },
    {
      name: 'person a cargo, «Prometida»',
      view: vista({ caller: A_CARGO, state: 'prometida', proposal_round: 1, terms_id: TERMS, puede: [{ act: 'revocar' }] }),
      buttons: ['Revocar a tiempo'],
      editar: false,
    },
    {
      name: 'collaborator, «Borrador»',
      view: vista({ puede: [] }),
      buttons: [],
      editar: false,
    },
    {
      name: 'contraparte, «Propuesta»',
      view: vista({ caller: CONTRAPARTE, state: 'propuesta', proposal_round: 1, terms_id: TERMS, puede: [{ act: 'aceptar' }, { act: 'devolver' }] }),
      buttons: ['Aceptar promesa', 'Devolver con un comentario'],
      editar: false,
    },
    {
      name: 'a person asked in a condición, «Propuesta»',
      view: vista({
        caller: PROVIDER,
        state: 'propuesta',
        proposal_round: 1,
        terms_id: TERMS,
        condiciones: [{ ...vista().condiciones[0], mine: true }],
        puede: [
          { act: 'cuenta_conmigo', condicion_id: COND_1 },
          { act: 'no_puedo', condicion_id: COND_1 },
        ],
      }),
      buttons: ['Cuenta conmigo', 'No puedo'],
      editar: false,
    },
    {
      name: 'audience, «Prometida»',
      view: vista({ state: 'prometida', proposal_round: 1, terms_id: TERMS, made_at: '2026-12-16T15:00:00Z', puede: [] }),
      buttons: [],
      editar: false,
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      render(<PromesaPagina view={c.view} />);
      expect(buttonNames()).toEqual([...c.buttons].sort());
      expect(yellowButtons().length).toBeLessThanOrEqual(1);
      const editar = screen.queryByRole('link', { name: 'Editar' });
      if (c.editar) {
        expect(editar).toHaveAttribute('href', `/diseno/${DISENO}/promesas/nueva?promesa=${PROMESA}`);
      } else {
        expect(editar).toBeNull();
      }
      expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull();
      const text = document.body.textContent ?? '';
      for (const word of RELEASE_4_WORDS) expect(text).not.toMatch(word);
      expect(screen.getByTestId('conversacion-falsa')).toHaveAttribute('data-promesa', PROMESA);
    });
  }

  it('the yellow button is «Proponer promesa» for the person a cargo and «Aceptar promesa» for the contraparte', () => {
    const { unmount } = render(
      <PromesaPagina view={vista({ caller: A_CARGO, puede: [{ act: 'proponer' }, { act: 'eliminar' }, { act: 'editar' }] })} />
    );
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Proponer promesa']);
    unmount();
    render(<PromesaPagina view={vista({ caller: CONTRAPARTE, state: 'propuesta', puede: [{ act: 'aceptar' }, { act: 'devolver' }] })} />);
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Aceptar promesa']);
  });

  it('never draws an offer it does not know as a button, nor «cambio_contraparte»', () => {
    const odd = vista({ caller: A_CARGO, puede: [{ act: 'editar' }, { act: 'cambio_contraparte' as never }, { act: 'renegociar' as never }] });
    render(<PromesaPagina view={odd} />);
    expect(buttonNames()).toEqual([]);
    expect(screen.getByRole('link', { name: 'Editar' })).toBeInTheDocument();
  });

  it('a provider with two condiciones gets one yellow button only', () => {
    const second = { ...vista().condiciones[0], condicion_id: COND_2, condicion_key: KEY_2, texto: 'Una sesión mensual', mine: true };
    render(
      <PromesaPagina
        view={vista({
          caller: PROVIDER,
          state: 'propuesta',
          condiciones: [{ ...vista().condiciones[0], mine: true }, second],
          puede: [
            { act: 'cuenta_conmigo', condicion_id: COND_1 },
            { act: 'no_puedo', condicion_id: COND_1 },
            { act: 'cuenta_conmigo', condicion_id: COND_2 },
            { act: 'no_puedo', condicion_id: COND_2 },
          ],
        })}
      />
    );
    expect(screen.getAllByRole('button', { name: 'Cuenta conmigo' })).toHaveLength(2);
    expect(yellowButtons()).toHaveLength(1);
  });
});

describe('what the page shows', () => {
  it('the sentence, the state in words, the levels with their marks, the course, the people, the condiciones and the hitos', () => {
    const view = vista({
      state: 'prometida',
      plazo_vencido: true,
      made_at: '2026-12-16T15:00:00Z',
      condiciones: [{ ...vista().condiciones[0], answer: 'cuenta_conmigo', answered_at: '2026-12-15T15:00:00Z' }],
      en_apoyo_de: {
        promesa_id: APOYO,
        subject_kind: 'via',
        subject_label: 'Liderazgo',
        realizador_name: 'Ana Fuentes',
        via_name: 'Liderazgo',
        practica_name: 'Tiempo protegido para las comunidades',
        state: 'prometida',
      },
      historia: [
        { acted_at: '2026-12-14T15:00:00Z', act: 'proponer', actor_name: 'Marta Ríos', actor_kind: 'realizador', from_state: 'borrador', to_state: 'propuesta', proposal_round: 1, comment: null },
        { acted_at: '2026-12-16T15:00:00Z', act: 'aceptar', actor_name: 'Lucía Mena', actor_kind: 'contraparte', from_state: 'propuesta', to_state: 'prometida', proposal_round: 1, comment: 'Adelante.' },
      ],
    });
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('promesa-frase')).toHaveTextContent(
      'Prometo que en la práctica Construcción de rúbricas por parte de los estudiantes, de la vía Evaluación, en el 5° A, nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027. Lo mostrarán las rúbricas elaboradas por los niños. Para cumplir necesito una hora semanal protegida.'
    );
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Prometida');
    expect(screen.getByTestId('promesa-plazo-vencido')).toHaveTextContent('Plazo vencido');
    expect(screen.getByTestId('promesa-curso')).toHaveTextContent('5° A · 2027');
    const niveles = screen.getByTestId('promesa-niveles');
    expect(within(niveles).getByTestId('promesa-niveles-partida')).toHaveAttribute('data-nivel', '1');
    expect(within(niveles).getByTestId('promesa-niveles-prometido')).toHaveAttribute('data-nivel', '3');
    expect(within(niveles).getAllByTestId('nivel-marca')).toHaveLength(2);
    expect(niveles).toHaveTextContent('Incipiente');
    expect(niveles).toHaveTextContent('Avanzado');
    expect(screen.getByTestId('promesa-a-cargo')).toHaveTextContent('Marta Ríos');
    expect(screen.getByTestId('promesa-contraparte')).toHaveTextContent('Lucía Mena');
    expect(screen.getByTestId('condicion-respuesta')).toHaveTextContent('Cuenta conmigo');
    expect(screen.getByTestId('hito-fechas')).toHaveTextContent('De abril de 2027 al 31 de mayo de 2027');
    expect(screen.getByTestId('promesa-en-apoyo-de')).toHaveTextContent('Tiempo protegido para las comunidades');
    expect(screen.getByRole('link', { name: 'Ver promesa' })).toHaveAttribute('href', `/diseno/promesas/${APOYO}`);
    const lines = screen.getAllByTestId('historia-linea').map((l) => l.textContent);
    expect(lines[0]).toContain('Lucía Mena aceptó la promesa. Quedó «Prometida».');
    expect(lines[0]).toContain('«Adelante.»');
    expect(lines[1]).toContain('Marta Ríos propuso la promesa. Quedó «Propuesta».');
    expect(screen.getByTestId('conversacion-falsa')).toHaveAttribute('data-partes', 'Niveles|Fecha y evidencia|Condición 1|Hito 1');
    expect(screen.getByTestId('conversacion-falsa')).toHaveAttribute('data-diseno', DISENO);
  });

  it('a pending condición of a draft says «Sin enviar»; of a proposal «Espera respuesta»', () => {
    const { unmount } = render(<PromesaPagina view={vista()} />);
    expect(screen.getByTestId('condicion-respuesta')).toHaveTextContent('Sin enviar');
    unmount();
    render(<PromesaPagina view={vista({ state: 'propuesta' })} />);
    expect(screen.getByTestId('condicion-respuesta')).toHaveTextContent('Espera respuesta');
  });

  it('a school vía says «en nuestro colegio»; a draft without levels shows «…»', () => {
    const view = vista({ subject_kind: 'via', subject_label: 'Liderazgo', via_name: null, nivel_prometido: null, fecha: null, evidencia: null, condiciones: [] });
    expect(fraseTexto(view)).toBe(
      'Prometo que en la práctica Construcción de rúbricas por parte de los estudiantes, en nuestro colegio, nuestro nivel pasará de Incipiente a … al …. Lo mostrarán ….'
    );
  });

  it('says why «Proponer» is not offered, and that a promesa waits for its person a cargo', () => {
    const { unmount } = render(<PromesaPagina view={vista({ caller: A_CARGO, proponer_bloqueado: 'no_contraparte', puede: [{ act: 'editar' }] })} />);
    expect(screen.getByTestId('promesa-sin-contraparte')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proponer promesa' })).toBeNull();
    unmount();
    render(<PromesaPagina view={vista({ state: 'propuesta', espera_realizador: true, puede: [] })} />);
    expect(screen.getByTestId('promesa-en-espera')).toBeInTheDocument();
    expect(buttonNames()).toEqual([]);
  });

  it('history lines of the database itself, and a return seen again', () => {
    expect(
      historiaLinea({ acted_at: '2026-12-20T15:00:00Z', act: 'cambio_contraparte', actor_name: null, actor_kind: 'system', from_state: 'propuesta', to_state: 'propuesta', proposal_round: 1, comment: null })
    ).toBe('Cambió la contraparte.');
    expect(
      historiaLinea({ acted_at: '2026-12-20T15:00:00Z', act: 'proponer', actor_name: 'Marta Ríos', actor_kind: 'realizador', from_state: 'devuelta', to_state: 'propuesta', proposal_round: 2, comment: null })
    ).toBe('Marta Ríos volvió a proponer la promesa. Quedó «Propuesta».');
  });

  it('picks the yellow act in order: proponer, aceptar, the first «Cuenta conmigo»', () => {
    expect(actoPrincipal([{ act: 'eliminar' }, { act: 'proponer' }])).toBe('proponer');
    expect(actoPrincipal([{ act: 'devolver' }, { act: 'aceptar' }])).toBe('aceptar');
    expect(actoPrincipal([{ act: 'no_puedo', condicion_id: COND_1 }, { act: 'cuenta_conmigo', condicion_id: COND_2 }])).toBe(`cuenta_conmigo:${COND_2}`);
    expect(actoPrincipal([{ act: 'revocar' }, { act: 'editar' }])).toBeNull();
  });
});

describe('the revoke pop-up (S15a)', () => {
  const prometida = () =>
    vista({ caller: A_CARGO, state: 'prometida', proposal_round: 1, terms_id: TERMS, revision: 7, puede: [{ act: 'revocar' }] });

  it('opens with the warning text; with no reason nothing is sent', async () => {
    render(<PromesaPagina view={prometida()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Revocar a tiempo' }));
    const dialog = await screen.findByTestId('revocar-dialogo');
    expect(within(dialog).getByText('Revocar a tiempo')).toBeInTheDocument();
    expect(within(dialog).getByTestId('revocar-aviso')).toHaveTextContent(revocarAviso(prometida()));
    expect(within(dialog).getByTestId('revocar-aviso')).toHaveTextContent(
      'Si ya sabes que no será posible, avisar ahora cuida a quienes cuentan contigo. Lucía, quienes aportan condiciones, quienes participan en el 5° A, tu comunidad y el equipo directivo recibirán el aviso.'
    );
    fireEvent.change(within(dialog).getByTestId('revocar-motivo'), { target: { value: '   ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revocar la promesa' }));
    await settle();
    expect(within(dialog).getByText('Escribe por qué revocas la promesa.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('names the equipo directivo among those told; a vía keeps «quienes ven la promesa en tu colegio»', () => {
    const curso = { contraparte_name: 'Lucía Mena', subject_label: '5 BASICO A', subject_kind: 'course' as const };
    expect(revocarAviso(curso)).toContain('tu comunidad y el equipo directivo recibirán el aviso.');
    expect(revocarAviso({ ...curso, subject_label: 'Crecimiento', subject_kind: 'via' as const })).toContain(
      'Lucía, quienes aportan condiciones y quienes ven la promesa en tu colegio recibirán el aviso.'
    );
  });

  it('sends the reason with the view it read, then reads the view again and shows «Revocada»', async () => {
    routes[`POST ${ACT_URL}`] = [
      { status: 200, body: { promesa_id: PROMESA, state: 'revocada', proposal_round: 1, terms_id: TERMS, revision: 8, deleted: false } },
    ];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...prometida(), state: 'revocada', revision: 8, puede: [], closed_at: '2027-06-12T15:00:00Z' } }];
    render(<PromesaPagina view={prometida()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Revocar a tiempo' }));
    const dialog = await screen.findByTestId('revocar-dialogo');
    fireEvent.change(within(dialog).getByTestId('revocar-motivo'), { target: { value: '  Tendré una licencia desde agosto.  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revocar la promesa' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(post[0]).toBe(ACT_URL);
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      act: 'revocar',
      expectedState: 'prometida',
      expectedRound: 1,
      expectedTermsId: TERMS,
      expectedRevision: 7,
      reason: 'Tendré una licencia desde agosto.',
    });
    expect(fetchMock.mock.calls.some(([url, init]) => url === VIEW_URL && (init?.method ?? 'GET') === 'GET')).toBe(true);
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Revocada');
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent('Revocaste la promesa.');
    expect(screen.queryByRole('button', { name: 'Revocar a tiempo' })).toBeNull();
  });

  it('a 400 keeps the window open with the route’s sentence', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 400, body: { error: 'Escribe por qué revocas la promesa.', code: 'reason_required' } }];
    render(<PromesaPagina view={prometida()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Revocar a tiempo' }));
    const dialog = await screen.findByTestId('revocar-dialogo');
    fireEvent.change(within(dialog).getByTestId('revocar-motivo'), { target: { value: 'Motivo inventado' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revocar la promesa' }));
    await settle();
    expect(within(screen.getByTestId('revocar-dialogo')).getByTestId('revocar-error')).toHaveTextContent('Escribe por qué revocas la promesa.');
  });
});

describe('accept and return (S12, S12b)', () => {
  const propuesta = () =>
    vista({ caller: CONTRAPARTE, state: 'propuesta', proposal_round: 2, terms_id: TERMS, revision: 5, puede: [{ act: 'aceptar' }, { act: 'devolver' }] });

  it('«Devolver» needs a comment: without one nothing is sent', async () => {
    render(<PromesaPagina view={propuesta()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Devolver con un comentario' }));
    await settle();
    expect(screen.getByText('Escribe un comentario: ayuda a ajustar la promesa.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('«Devolver» sends the comment and shows «Devuelta» after reading the view again', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'devuelta', proposal_round: 2, terms_id: TERMS, revision: 6, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...propuesta(), state: 'devuelta', revision: 6, puede: [] } }];
    render(<PromesaPagina view={propuesta()} />);
    fireEvent.change(screen.getByTestId('respuesta-comentario'), { target: { value: 'Ajusta la fecha, por favor.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Devolver con un comentario' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      act: 'devolver',
      expectedState: 'propuesta',
      expectedRound: 2,
      expectedTermsId: TERMS,
      expectedRevision: 5,
      comment: 'Ajusta la fecha, por favor.',
    });
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Devuelta');
    expect(buttonNames()).toEqual([]);
  });

  it('«Aceptar» without a comment sends no comment; the promesa stays «Propuesta» while a condición waits', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 2, terms_id: TERMS, revision: 6, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...propuesta(), contraparte_accepted: true, revision: 6, puede: [] } }];
    render(<PromesaPagina view={propuesta()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar promesa' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      act: 'aceptar',
      expectedState: 'propuesta',
      expectedRound: 2,
      expectedTermsId: TERMS,
      expectedRevision: 5,
    });
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Propuesta');
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent('Aceptaste la promesa.');
    expect(screen.queryByRole('button', { name: 'Aceptar promesa' })).toBeNull();
  });

  it('once she accepted, «te propone» is gone at once and after a reload, though «Devolver» is still offered', async () => {
    const aceptada = () => ({ ...propuesta(), contraparte_accepted: true, revision: 6, puede: [{ act: 'devolver' as const }] });
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 2, terms_id: TERMS, revision: 6, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: aceptada() }];
    render(<PromesaPagina view={propuesta()} />);
    expect(screen.getByTestId('promesa-te-propone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar promesa' }));
    await settle();
    await settle();
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent('Aceptaste la promesa.');
    expect(screen.queryByTestId('promesa-te-propone')).toBeNull();
    cleanup();
    render(<PromesaPagina view={aceptada()} />);
    expect(screen.queryByTestId('promesa-te-propone')).toBeNull();
  });

  it('«Tu respuesta» says she accepted, at once and after a reload; before the acceptance it offers both', async () => {
    const before = 'Puedes aceptar su promesa tal como está o devolvérsela para conversarla.';
    const after = 'Ya aceptaste su promesa: quedará «Prometida» cuando cada condición tenga un «Cuenta conmigo». Todavía puedes devolvérsela para conversarla.';
    const aceptada = () => ({ ...propuesta(), contraparte_accepted: true, revision: 6, puede: [{ act: 'devolver' as const }] });
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 2, terms_id: TERMS, revision: 6, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: aceptada() }];
    render(<PromesaPagina view={propuesta()} />);
    const card = () => screen.getByTestId('promesa-tu-respuesta');
    expect(card()).toHaveTextContent(`Eres la contraparte de`);
    expect(card()).toHaveTextContent(before);
    expect(card()).toHaveTextContent('Opcional para aceptar; necesario para devolver.');
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar promesa' }));
    await settle();
    await settle();
    expect(card()).toHaveTextContent(after);
    expect(card()).toHaveTextContent('Necesario para devolver.');
    expect(card()).not.toHaveTextContent(before);
    expect(card()).not.toHaveTextContent('Opcional para aceptar');
    cleanup();
    render(<PromesaPagina view={aceptada()} />);
    expect(card()).toHaveTextContent(after);
    expect(card()).not.toHaveTextContent('Opcional para aceptar');
    expect(screen.getByRole('button', { name: 'Devolver con un comentario' })).toBeInTheDocument();
  });

  it('a 409 shows the route’s sentence and reads the view again', async () => {
    const stale = 'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';
    routes[`POST ${ACT_URL}`] = [{ status: 409, body: { error: stale, code: 'stale' } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...propuesta(), state: 'borrador', proposal_round: 2, revision: 9, puede: [] } }];
    render(<PromesaPagina view={propuesta()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar promesa' }));
    await settle();
    await settle();
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent(stale);
    expect(fetchMock.mock.calls.filter(([url]) => url === VIEW_URL)).toHaveLength(1);
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Borrador');
    expect(buttonNames()).toEqual([]);
  });

  it('when the view cannot be read again after an act, the page says so instead of showing an old state', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'prometida', proposal_round: 2, terms_id: TERMS, revision: 6, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 404, body: { error: 'No encontrado' } }];
    render(<PromesaPagina view={propuesta()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar promesa' }));
    await settle();
    await settle();
    expect(screen.getByTestId('promesa-no-disponible')).toBeInTheDocument();
  });
});

describe('a person asked in a condición', () => {
  const pedida = () =>
    vista({
      caller: PROVIDER,
      state: 'propuesta',
      proposal_round: 1,
      terms_id: TERMS,
      revision: 4,
      condiciones: [{ ...vista().condiciones[0], mine: true }],
      puede: [
        { act: 'cuenta_conmigo', condicion_id: COND_1 },
        { act: 'no_puedo', condicion_id: COND_1 },
      ],
    });

  it('«No puedo» needs a comment; «Cuenta conmigo» sends the condición', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'prometida', proposal_round: 1, terms_id: TERMS, revision: 5, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...pedida(), state: 'prometida', revision: 5, puede: [] } }];
    render(<PromesaPagina view={pedida()} />);
    fireEvent.click(screen.getByRole('button', { name: 'No puedo' }));
    await settle();
    expect(screen.getByText('Escribe un comentario: ayuda a ajustar la promesa.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cuenta conmigo' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      act: 'cuenta_conmigo',
      expectedState: 'propuesta',
      expectedRound: 1,
      expectedTermsId: TERMS,
      expectedRevision: 4,
      condicionId: COND_1,
    });
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Prometida');
  });

  it('«No puedo» with a comment sends it', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'devuelta', proposal_round: 1, terms_id: TERMS, revision: 5, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...pedida(), state: 'devuelta', revision: 5, puede: [] } }];
    render(<PromesaPagina view={pedida()} />);
    fireEvent.change(screen.getByTestId('condicion-comentario-campo'), { target: { value: 'Ese horario no lo tengo.' } });
    fireEvent.click(screen.getByRole('button', { name: 'No puedo' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({ act: 'no_puedo', condicionId: COND_1, comment: 'Ese horario no lo tengo.' });
  });
});

describe('the person a cargo', () => {
  it('«Proponer promesa» sends the revision it read', async () => {
    const view = vista({ caller: A_CARGO, revision: 11, puede: [{ act: 'proponer' }, { act: 'editar' }] });
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 12, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 12, puede: [{ act: 'retirar' }] } }];
    render(<PromesaPagina view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'Proponer promesa' }));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      act: 'proponer',
      expectedState: 'borrador',
      expectedRound: 0,
      expectedTermsId: null,
      expectedRevision: 11,
    });
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Propuesta');
    expect(buttonNames()).toEqual(['Retirar la propuesta']);
  });

  it('«Eliminar borrador» asks first, then goes to the diseño', async () => {
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'borrador', proposal_round: 0, terms_id: null, revision: 4, deleted: true } }];
    render(<PromesaPagina view={vista({ caller: A_CARGO, puede: [{ act: 'eliminar' }] })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar borrador' }));
    expect(fetchMock).not.toHaveBeenCalled();
    const confirm = await screen.findByTestId('confirmar-eliminar');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Eliminar' }));
    await settle();
    expect(routerPush).toHaveBeenCalledWith(`/diseno/${DISENO}`);
  });
});
