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

import PromesaPagina, { ACTOS_FILA, actoPrincipal } from '../../../../../components/gestor-nuevo/diseno/promesa/PromesaPagina';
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

/** Workflow actions only. Each role's guide controls are asserted separately. */
function buttonNames(): string[] {
  return screen.queryAllByRole('button').filter(b => !b.matches('[data-testid^="guia-g"]')).map((b) => (b.textContent ?? '').trim()).sort();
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
  const cases: Array<{ name: string; view: PromesaView; buttons: string[]; guide?: string; editar: boolean }> = [
    {
      name: 'person a cargo, «Borrador»',
      view: vista({ caller: A_CARGO, puede: [{ act: 'proponer' }, { act: 'eliminar' }, { act: 'editar' }] }),
      guide: 'guia-g03',
      buttons: ['Eliminar borrador', 'Proponer promesa'],
      editar: true,
    },
    {
      name: 'person a cargo, «Propuesta»',
      view: vista({ caller: A_CARGO, state: 'propuesta', proposal_round: 1, terms_id: TERMS, puede: [{ act: 'retirar' }] }),
      guide: 'guia-g03',
      buttons: ['Retirar la propuesta'],
      editar: false,
    },
    {
      name: 'person a cargo, «Devuelta»',
      view: vista({ caller: A_CARGO, state: 'devuelta', proposal_round: 1, puede: [{ act: 'proponer' }, { act: 'editar' }, { act: 'retirar' }] }),
      guide: 'guia-g03',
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
      guide: 'guia-g09',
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
      guide: 'guia-g10',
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
      expect(screen.queryAllByTestId(/^guia-g/).map(b => b.dataset.testid)).toEqual(c.guide ? [c.guide] : []);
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

  it('withholds obsolete draft actions if the post-write read returns a previous revision', async () => {
    const view = vista({ caller: A_CARGO, revision: 11, puede: [{ act: 'proponer' }, { act: 'eliminar' }] });
    routes[`POST ${ACT_URL}`] = [{ status: 200, body: { promesa_id: PROMESA, state: 'propuesta', proposal_round: 1, terms_id: TERMS, revision: 12, deleted: false } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: view }];
    render(<PromesaPagina view={view} />);
    fireEvent.click(screen.getByTestId('acto-proponer'));
    await settle();
    await settle();
    expect(screen.getByTestId('promesa-actualizar')).toHaveTextContent('El cambio se guardó');
    expect(screen.queryByTestId('acto-proponer')).toBeNull();
    expect(screen.queryByTestId('acto-eliminar')).toBeNull();
    expect(screen.queryByTestId('promesa-aviso')).toBeNull();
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

/* ------------------------------------------------------------------------------------------------------------------
 * Release 4 (R4-U4): each piece only when the view carries its key, its buttons only where `puede` offers the act,
 * one yellow button, each act's body and the view read again, a refusal's sentence, «Declarar cumplimiento» waiting
 * for the hitos, «Retirar la renegociación» asking first, the words of a reclamo only when the view carries them.
 * ---------------------------------------------------------------------------------------------------------------- */

const AVANCE_1 = '0b5a0000-0000-4000-8000-000000000001';
const RENEG_TERMS = '0f5a0000-0000-4000-8000-000000000002';
const RENEG_COND = '0c5a0000-0000-4000-8000-000000000009';
const NACE = '0d5a0000-0000-4000-8000-000000000005';
const PROVIDER_PERSON = '0a5a0000-0000-4000-8000-0000000000f1';
const RECONOCIMIENTOS_URL = `${VIEW_URL}/reconocimientos`;

/** A view with release 4's keys (parts D1 and D2), «Prometida». */
function vistaR4(extra: Partial<PromesaView> = {}): PromesaView {
  const base = vista({ state: 'prometida', proposal_round: 1, terms_id: TERMS, made_at: '2026-12-16T15:00:00Z' });
  return {
    ...base,
    condiciones: [{ ...base.condiciones[0], answer: 'cuenta_conmigo', alert_state: 'none', alert_comment: null, alert_at: null, alert_answer_comment: null }],
    hitos: [
      {
        ...base.hitos[0],
        declared_at: null,
        declared_note: null,
        declared_links: [],
        people_named: null,
        reconocimiento: null,
        closed_at: null,
        returned_comment: null,
      },
    ],
    avances: [
      {
        avance_id: AVANCE_1,
        hito_key: null,
        texto: 'Los niños terminaron su primera rúbrica.',
        links: [],
        author_name: 'Marta Ríos',
        created_at: '2027-05-22T15:00:00Z',
        answer_text: null,
        answered_by_name: null,
        answered_at: null,
      },
    ],
    renegociacion: null,
    terminos_anteriores: [],
    cierre: null,
    reclamo: null,
    reconocimientos: [],
    puede_reconocer: { promesa: false, hito_keys: [] },
    nace_de: null,
    registro_posterior: null,
    ...extra,
  };
}

const ok = (state: string, revision: number) => ({
  status: 200,
  body: { promesa_id: PROMESA, state, proposal_round: 1, terms_id: TERMS, revision, deleted: false },
});

function postBody(): Record<string, unknown> {
  const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
  return JSON.parse(String(post[1]!.body));
}

describe('release 4: the person a cargo', () => {
  const realizador = (extra: Partial<PromesaView> = {}) =>
    vistaR4({
      caller: A_CARGO,
      revision: 9,
      puede: [{ act: 'avance' }, { act: 'renegociar' }, { act: 'revocar' }, { act: 'declarar_cumplimiento' }, { act: 'dicha_ante_claustro' }],
      ...extra,
    });

  it('draws the Gantt, the hitos and the avances; «Dar cuenta de un avance» is the one yellow button', () => {
    render(<PromesaPagina view={realizador()} />);
    expect(screen.getByText(/Carta Gantt 2027/)).toBeInTheDocument();
    expect(screen.getByTestId('seguimiento-hitos')).toBeInTheDocument();
    expect(screen.getByText('Los niños terminaron su primera rúbrica.')).toBeInTheDocument();
    expect(screen.queryByTestId('promesa-hitos')).toBeNull();
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Dar cuenta de un avance']);
    expect(screen.getByRole('button', { name: 'Renegociar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revocar a tiempo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anotar cuándo la dijiste ante el claustro' })).toBeInTheDocument();
  });

  it('R4-U7: the act rows let a long label («Anotar cuándo la dijiste ante el claustro») wrap inside the card', () => {
    render(<PromesaPagina view={realizador()} />);
    const claustro = screen.getByTestId('acto-claustro');
    const fila = claustro.parentElement!;
    expect(fila).toBe(screen.getByTestId('promesa-actos-cierre'));
    expect(fila.className).toBe(ACTOS_FILA);
    for (const cls of ['flex-wrap', '[&>button]:max-w-full', '[&>button]:whitespace-normal']) expect(fila.className.split(' ')).toContain(cls);
    expect(screen.getByTestId('acto-avance').parentElement!.className).toBe(ACTOS_FILA);
  });

  it('«Declarar cumplimiento» is disabled with its reason while a hito is not closed (the server leaves its offer out)', () => {
    render(<PromesaPagina view={realizador({ puede: [{ act: 'avance' }, { act: 'renegociar' }, { act: 'revocar' }, { act: 'dicha_ante_claustro' }] })} />);
    const boton = screen.getByRole('button', { name: /Declarar cumplimiento/ });
    expect(boton).toBeDisabled();
    expect(screen.getByText('Disponible cuando cierres tus hitos')).toBeInTheDocument();
  });

  it('with every hito closed, «Declarar cumplimiento» opens and is the one yellow button', async () => {
    const view = realizador();
    view.hitos = view.hitos.map((h) => ({ ...h, state: 'cerrado' as const, closed_at: '2027-05-31T15:00:00Z' }));
    render(<PromesaPagina view={view} />);
    const boton = screen.getByRole('button', { name: /Declarar cumplimiento/ });
    expect(boton).not.toBeDisabled();
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Declarar cumplimiento']);
    expect(screen.queryByText('Disponible cuando cierres tus hitos')).toBeNull();
    fireEvent.click(boton);
    expect(await screen.findByText('El cierre de tu promesa')).toBeInTheDocument();
  });

  it('«Renegociar» opens the pop-up; «Retirar la renegociación» asks first, then sends', async () => {
    const { unmount } = render(<PromesaPagina view={realizador()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Renegociar' }));
    expect(await screen.findByText('Renegociar la promesa')).toBeInTheDocument();
    unmount();
    const reneg = realizador({
      state: 'en_renegociacion',
      puede: [{ act: 'retirar_renegociacion' }],
      renegociacion: {
        terms_id: RENEG_TERMS,
        terms_no: 2,
        reason: 'Una licencia corta en agosto.',
        nivel_prometido: 3,
        fecha: '2027-12-15',
        evidencia: 'Las rúbricas elaboradas por los niños',
        created_at: '2027-06-01T15:00:00Z',
        contraparte_accepted: false,
        condiciones: [],
        hitos: [],
      },
    });
    routes[`POST ${ACT_URL}`] = [ok('prometida', 10)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...reneg, state: 'prometida', renegociacion: null, revision: 10, puede: [] } }];
    render(<PromesaPagina view={reneg} />);
    expect(screen.getByTestId('renegociacion-propuesta')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('renegociacion-retirar'));
    expect(fetchMock).not.toHaveBeenCalled();
    const confirm = await screen.findByTestId('confirmar-retirar-renegociacion');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Retirar' }));
    await settle();
    await settle();
    expect(postBody()).toEqual({
      act: 'retirar_renegociacion',
      expectedState: 'en_renegociacion',
      expectedRound: 1,
      expectedTermsId: TERMS,
      expectedRevision: 9,
    });
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Prometida');
    expect(screen.queryByTestId('renegociacion-propuesta')).toBeNull();
  });

  it('«Dicha ante el claustro»: a day of another year is refused on screen; a day of the year is sent', async () => {
    routes[`POST ${ACT_URL}`] = [ok('prometida', 10)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...realizador(), dicha_ante_claustro: '2027-03-03', revision: 10 } }];
    render(<PromesaPagina view={realizador()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Anotar cuándo la dijiste ante el claustro' }));
    const dialog = await screen.findByTestId('claustro-dialogo');
    fireEvent.change(within(dialog).getByTestId('claustro-fecha'), { target: { value: '2026-03-03' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar la fecha' }));
    expect(within(dialog).getByText('Indica una fecha dentro de 2027.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByTestId('claustro-fecha'), { target: { value: '2027-03-03' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar la fecha' }));
    await settle();
    await settle();
    expect(postBody()).toMatchObject({ act: 'dicha_ante_claustro', fecha: '2027-03-03', expectedRevision: 9 });
    expect(screen.getByTestId('dato-claustro')).toHaveTextContent('3 de marzo de 2027');
  });

  it('a release-3 answer offering release-4 acts draws none of them', () => {
    render(<PromesaPagina view={vista({ caller: A_CARGO, state: 'prometida', puede: [{ act: 'avance' }, { act: 'declarar_cumplimiento' }, { act: 'revocar' }] })} />);
    expect(buttonNames()).toEqual(['Revocar a tiempo']);
    expect(screen.getByTestId('promesa-hitos')).toBeInTheDocument();
  });
});

describe('release 4: the contraparte', () => {
  const declarado = () => {
    const view = vistaR4({
      caller: CONTRAPARTE,
      revision: 12,
      puede: [
        { act: 'hito_satisfaccion', hito_key: HITO_KEY_1 },
        { act: 'hito_devolver', hito_key: HITO_KEY_1 },
        { act: 'responder_avance', avance_id: AVANCE_1 },
      ],
    });
    view.hitos = view.hitos.map((h) => ({ ...h, state: 'cumplimiento_declarado' as const, declared_at: '2027-06-10T15:00:00Z', declared_note: 'Se hizo.' }));
    return view;
  };

  it('a hito waiting for her: «Tu respuesta al hito» holds the one yellow button; the act is sent and the view read again', async () => {
    routes[`POST ${ACT_URL}`] = [ok('prometida', 13)];
    const after = declarado();
    after.hitos = after.hitos.map((h) => ({ ...h, state: 'cerrado' as const }));
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...after, revision: 13, puede: [] } }];
    render(<PromesaPagina view={declarado()} />);
    expect(screen.getByTestId('respuesta-hito')).toBeInTheDocument();
    expect(yellowButtons()).toHaveLength(1);
    expect(yellowButtons()[0]).toHaveAttribute('data-testid', 'respuesta-hito-satisfaccion');
    fireEvent.change(screen.getByTestId('respuesta-hito-texto'), { target: { value: 'Gracias por abrir el camino.' } });
    fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    await settle();
    await settle();
    expect(postBody()).toEqual({
      act: 'hito_satisfaccion',
      expectedState: 'prometida',
      expectedRound: 1,
      expectedTermsId: TERMS,
      expectedRevision: 12,
      hitoKey: HITO_KEY_1,
      reconocimiento: 'Gracias por abrir el camino.',
    });
    expect(screen.queryByTestId('respuesta-hito')).toBeNull();
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent('Declaraste tu satisfacción con el hito.');
  });

  it('a refusal shows the server’s sentence in the card', async () => {
    const refusal = 'Este hito no tiene una declaración por responder. Vuelve a cargar la página para verlo.';
    routes[`POST ${ACT_URL}`] = [{ status: 400, body: { error: refusal, code: 'hito_not_declared' } }];
    render(<PromesaPagina view={declarado()} />);
    fireEvent.change(screen.getByTestId('respuesta-hito-texto'), { target: { value: 'Gracias.' } });
    fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    await settle();
    await settle();
    expect(screen.getByTestId('respuesta-hito-error')).toHaveTextContent(refusal);
  });

  it('a renegotiation to answer: its «Aceptar los nuevos términos» is the one yellow button and sends the act', async () => {
    const reneg = vistaR4({
      caller: CONTRAPARTE,
      state: 'en_renegociacion',
      // In «En renegociación» the view's terms_id is the open proposal's (R4 contract section 3).
      terms_id: RENEG_TERMS,
      revision: 4,
      puede: [{ act: 'aceptar_renegociacion' }, { act: 'rechazar_renegociacion' }],
      renegociacion: {
        terms_id: RENEG_TERMS,
        terms_no: 2,
        reason: 'Una licencia corta en agosto.',
        nivel_prometido: 3,
        fecha: '2027-12-15',
        evidencia: 'Las rúbricas elaboradas por los niños',
        created_at: '2027-06-01T15:00:00Z',
        contraparte_accepted: false,
        condiciones: [],
        hitos: [],
      },
    });
    routes[`POST ${ACT_URL}`] = [ok('prometida', 5)];
    // After acceptance the view carries the new date and the original terms as past terms (S15b, scenario 10).
    routes[`GET ${VIEW_URL}`] = [
      {
        status: 200,
        body: {
          ...reneg,
          state: 'prometida',
          terms_id: RENEG_TERMS,
          fecha: '2027-12-15',
          renegociacion: null,
          revision: 5,
          puede: [],
          terminos_anteriores: [
            {
              terms_id: TERMS,
              terms_no: 1,
              kind: 'original',
              status: 'superseded',
              nivel_prometido: 3,
              fecha: '2027-11-30',
              evidencia: 'Las rúbricas elaboradas por los niños',
              reason: null,
              decided_at: '2027-06-05T15:00:00Z',
            },
          ],
        },
      },
    ];
    render(<PromesaPagina view={reneg} />);
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Aceptar los nuevos términos']);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar los nuevos términos' }));
    await settle();
    await settle();
    expect(postBody()).toEqual({
      act: 'aceptar_renegociacion',
      expectedState: 'en_renegociacion',
      expectedRound: 1,
      expectedTermsId: RENEG_TERMS,
      expectedRevision: 4,
    });
    // Both dates stay visible: the new one in force, the earlier one in the history with how it ended.
    expect(screen.getByTestId('dato-fecha')).toHaveTextContent('15 de diciembre de 2027');
    const pasados = screen.getByTestId('terminos-anteriores');
    expect(within(pasados).getByText('Términos originales')).toBeInTheDocument();
    expect(within(pasados).getByTestId('termino-anterior-fecha')).toHaveTextContent('Para el 30 de noviembre de 2027');
    expect(within(pasados).getByTestId('termino-anterior-fin')).toHaveTextContent('Reemplazados por nuevos términos el 5 de junio de 2027.');
  });

  it('cumplimiento declared: «Declarar satisfacción» is the one yellow button; «Abrir un reclamo» opens its pop-up', async () => {
    const view = vistaR4({
      caller: CONTRAPARTE,
      state: 'cumplimiento_declarado',
      puede: [{ act: 'declarar_satisfaccion' }, { act: 'abrir_reclamo' }],
      cierre: {
        nivel_alcanzado: 3,
        evidence_links: [{ url: 'https://ejemplo.invalid/evidencia', label: 'Rúbricas' }],
        material_legado: [{ url: 'https://ejemplo.invalid/legado', label: 'Pauta' }],
        que_funciono: 'Que los niños eligieran.',
        que_no_funciono: 'El calendario.',
        que_recomiendo: 'Fijar fechas en marzo.',
        declared_at: '2027-11-28T15:00:00Z',
        satisfaccion_at: null,
        reconocimiento: null,
        revoke_reason: null,
      },
    });
    view.hitos = view.hitos.map((h) => ({ ...h, state: 'cerrado' as const }));
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('cierre-promesa')).toBeInTheDocument();
    expect(screen.getByTestId('satisfaccion-cierre')).toBeInTheDocument();
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Declarar satisfacción']);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir un reclamo' }));
    expect(await screen.findByText('Abrir el reclamo')).toBeInTheDocument();
  });
});

describe('release 4: reclamo, alerts and the lines of a closed promesa', () => {
  const enReclamo = (reclamo: PromesaView['reclamo']) =>
    vistaR4({
      state: 'en_reclamo',
      cierre: {
        nivel_alcanzado: 2,
        evidence_links: [],
        material_legado: [],
        que_funciono: 'a',
        que_no_funciono: 'b',
        que_recomiendo: 'c',
        declared_at: '2027-11-28T15:00:00Z',
        satisfaccion_at: null,
        reconocimiento: null,
        revoke_reason: null,
      },
      reclamo,
    });

  it('the audience sees «En reclamo» and no words of the reclamo; a reader the view gives them to reads them', () => {
    const { unmount } = render(<PromesaPagina view={enReclamo(null)} />);
    expect(screen.getByTestId('aviso-reclamo')).toBeInTheDocument();
    expect(screen.getByTestId('cierre-solo-en-reclamo')).toBeInTheDocument();
    expect(screen.queryByTestId('reclamo-texto')).toBeNull();
    expect(buttonNames()).toEqual([]);
    unmount();
    render(
      <PromesaPagina
        view={enReclamo({ texto: 'El tercer encuentro no se hizo.', opened_by_name: 'Lucía Mena', opened_at: '2027-12-02T15:00:00Z', reparaciones: [] })}
      />
    );
    expect(screen.getByTestId('reclamo-texto')).toHaveTextContent('El tercer encuentro no se hizo.');
  });

  it('the person a cargo proposes a reparación (the one yellow button)', async () => {
    const view = {
      ...enReclamo({ texto: 'El tercer encuentro no se hizo.', opened_by_name: 'Lucía Mena', opened_at: '2027-12-02T15:00:00Z', reparaciones: [] }),
      caller: A_CARGO,
      revision: 20,
      puede: [{ act: 'proponer_reparacion' as const }],
    };
    routes[`POST ${ACT_URL}`] = [ok('en_reclamo', 21)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, revision: 21, puede: [] } }];
    render(<PromesaPagina view={view} />);
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Proponer reparación']);
    fireEvent.change(screen.getByTestId('reparacion-campo'), { target: { value: 'Haré el encuentro en marzo.' } });
    fireEvent.click(screen.getByTestId('acto-proponer-reparacion'));
    await settle();
    await settle();
    expect(postBody()).toMatchObject({ act: 'proponer_reparacion', texto: 'Haré el encuentro en marzo.', nuevaPromesaFollows: false, expectedRevision: 20 });
  });

  it('a provider answers an alert: «Ya está resuelta» is the one yellow button and sends resuelta', async () => {
    const base = vistaR4({ caller: PROVIDER, revision: 6, puede: [{ act: 'responder_alerta', condicion_id: COND_1 }] });
    const view = {
      ...base,
      condiciones: [{ ...base.condiciones[0], mine: true, alert_state: 'not_met' as const, alert_comment: 'No hubo hora en mayo.', alert_at: '2027-05-20T15:00:00Z' }],
    };
    routes[`POST ${ACT_URL}`] = [ok('prometida', 7)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, revision: 7, puede: [] } }];
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('alerta-comentario')).toHaveTextContent('No hubo hora en mayo.');
    expect(yellowButtons().map((b) => b.textContent)).toEqual(['Ya está resuelta']);
    fireEvent.click(screen.getByTestId('alerta-resuelta'));
    await settle();
    await settle();
    expect(postBody()).toMatchObject({ act: 'responder_alerta', condicionId: COND_1, resuelta: true, expectedRevision: 6 });
  });

  it('«Registro posterior», «Nace de» and the reconocimientos of a closed promesa (sent to their route)', async () => {
    const view = vistaR4({
      state: 'cumplida',
      registro_posterior: { nivel: 3, registered_month: '2027-12-01' },
      nace_de: { promesa_id: NACE, practica_name: 'Encuentros de familia', state: 'cerrada_con_reparacion' },
      puede_reconocer: { promesa: true, hito_keys: [] },
      reconocimientos: [],
    });
    routes[`POST ${RECONOCIMIENTOS_URL}`] = [{ status: 200, body: { reconocimiento_id: '0a5a0000-0000-4000-8000-0000000000e1' } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: view }];
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('registro-posterior')).toHaveTextContent('Avanzado');
    expect(screen.getByTestId('promesa-nace-de')).toHaveTextContent('Encuentros de familia');
    fireEvent.change(screen.getByTestId('reconocimiento-campo'), { target: { value: 'Gracias, Marta.' } });
    fireEvent.click(screen.getByTestId('reconocimiento-dejar'));
    await settle();
    await settle();
    const post = fetchMock.mock.calls.find(([url, init]) => url === RECONOCIMIENTOS_URL && init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ texto: 'Gracias, Marta.', hitoKey: null });
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent('Dejaste tu reconocimiento.');
  });
});

describe('release 4: the browser keeps a condición’s provider_id when the database sends it', () => {
  it('kept when it is an id; absent otherwise', async () => {
    const { readPromesaView } = await import('../../../../../lib/diseno/promesas/client');
    const raw = vista({ caller: A_CARGO });
    const withId = readPromesaView({ ...raw, condiciones: [{ ...raw.condiciones[0], provider_id: PROVIDER_PERSON }] });
    expect(withId?.condiciones[0].provider_id).toBe(PROVIDER_PERSON);
    const without = readPromesaView({ ...raw, condiciones: [{ ...raw.condiciones[0], provider_id: null }] });
    expect(without?.condiciones[0]).not.toHaveProperty('provider_id');
    expect(readPromesaView(raw)?.condiciones[0]).not.toHaveProperty('provider_id');
  });
});

/* ------------------------------------------------------------------------------------------------------------------
 * R4-U6 (the code reader's first read): a 409 keeps a release-4 window and what was typed; an answer that never
 * arrives ends at the deadline with what was typed kept, and the view is read again before another send; the closing
 * card draws no empty step; the declared day is Chile's.
 * ---------------------------------------------------------------------------------------------------------------- */

describe('release 4: a window keeps what was typed (R4-U6)', () => {
  const STALE = 'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';
  const TIEMPO =
    'La respuesta no llegó a tiempo y no sabemos si tu acción quedó guardada. Revisa la promesa antes de enviarla de nuevo; lo que escribiste sigue aquí.';
  const REVISA = 'Volvimos a leer la promesa. Revisa si tu acción anterior ya quedó guardada antes de enviarla de nuevo.';
  const realizador = () => {
    const base = vistaR4({ caller: A_CARGO, revision: 9, puede: [{ act: 'avance' }, { act: 'renegociar' }] });
    // The person a cargo reads each condición's provider_id (a renegotiation keeps the person).
    return { ...base, condiciones: base.condiciones.map((c) => ({ ...c, provider_id: PROVIDER_PERSON })) };
  };
  const posts = () => fetchMock.mock.calls.filter(([url, init]) => url === ACT_URL && init?.method === 'POST');
  const gets = () => fetchMock.mock.calls.filter(([url, init]) => url === VIEW_URL && (init?.method ?? 'GET') === 'GET');

  async function abrirRenegociacion() {
    fireEvent.click(screen.getByRole('button', { name: 'Renegociar' }));
    const dialog = await screen.findByTestId('renegociar-dialogo');
    fireEvent.change(within(dialog).getByTestId('renegociar-fecha'), { target: { value: '2027-12-15' } });
    fireEvent.change(within(dialog).getByTestId('renegociar-motivo'), { target: { value: 'El semestre parte más tarde.' } });
    return dialog;
  }

  afterEach(() => vi.useRealTimers());

  it('a 409 while filling the renegotiation: the window stays with the fields, shows the refusal, and the next send carries the new revision', async () => {
    const view = realizador();
    routes[`POST ${ACT_URL}`] = [{ status: 409, body: { error: STALE, code: 'stale' } }, ok('en_renegociacion', 11)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, revision: 10 } }];
    render(<PromesaPagina view={view} />);
    await abrirRenegociacion();
    fireEvent.click(screen.getByTestId('renegociar-proponer'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(gets()).toHaveLength(1);
    const dialog = screen.getByTestId('renegociar-dialogo');
    expect(within(dialog).getByTestId('renegociar-error')).toHaveTextContent(STALE);
    expect(within(dialog).getByTestId('renegociar-fecha')).toHaveValue('2027-12-15');
    expect(within(dialog).getByTestId('renegociar-motivo')).toHaveValue('El semestre parte más tarde.');
    expect(screen.queryByTestId('promesa-aviso')).toBeNull();
    fireEvent.click(screen.getByTestId('renegociar-proponer'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(2);
    expect(JSON.parse(String(posts()[1][1]!.body))).toMatchObject({ act: 'renegociar', expectedRevision: 10, fecha: '2027-12-15' });
  });

  it('a 409 in a seguimiento window: the refusal comes back to it (not null), so it stays open with the text', async () => {
    const view = realizador();
    routes[`POST ${ACT_URL}`] = [{ status: 409, body: { error: STALE, code: 'stale' } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, revision: 10 } }];
    render(<PromesaPagina view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dar cuenta de un avance' }));
    const dialog = await screen.findByTestId('avance-dialogo');
    fireEvent.change(within(dialog).getByTestId('avance-texto'), { target: { value: 'Terminamos la segunda rúbrica.' } });
    fireEvent.click(within(dialog).getByTestId('avance-confirmar'));
    await settle();
    await settle();
    expect(gets()).toHaveLength(1);
    expect(screen.getByTestId('avance-dialogo')).toBeInTheDocument();
    expect(screen.getByTestId('avance-texto')).toHaveValue('Terminamos la segunda rúbrica.');
    expect(screen.getByTestId('avance-error')).toHaveTextContent(STALE);
  });

  it('an answer that never arrives: at the deadline the window can be cancelled and keeps the fields; the view is read before another send', async () => {
    const { PROMESA_DEADLINE_MS } = await import('../../../../../lib/diseno/promesas/client');
    const view = realizador();
    // The first POST never answers until its signal aborts; the view cannot be read either.
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })
    );
    routes[`GET ${VIEW_URL}`] = [{ status: 500, body: { error: 'No se pudo cargar la promesa. Inténtalo de nuevo.' } }];
    render(<PromesaPagina view={view} />);
    await abrirRenegociacion();
    // Fake timers only from the send on (finding the window waits on real ones).
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId('renegociar-proponer'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PROMESA_DEADLINE_MS - 1);
    });
    expect(screen.getByTestId('renegociar-cancelar')).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByTestId('renegociar-error')).toHaveTextContent(TIEMPO);
    expect(screen.getByTestId('renegociar-cancelar')).not.toBeDisabled();
    expect(screen.getByTestId('renegociar-fecha')).toHaveValue('2027-12-15');
    expect(screen.getByTestId('renegociar-motivo')).toHaveValue('El semestre parte más tarde.');
    expect(gets()).toHaveLength(1);

    // The next press reads the view first and sends nothing.
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, revision: 10 } }];
    fireEvent.click(screen.getByTestId('renegociar-proponer'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(posts()).toHaveLength(1);
    expect(gets()).toHaveLength(2);
    expect(screen.getByTestId('renegociar-error')).toHaveTextContent(REVISA);

    // Then a send goes out with the revision read again.
    routes[`POST ${ACT_URL}`] = [ok('en_renegociacion', 11)];
    fireEvent.click(screen.getByTestId('renegociar-proponer'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(posts()).toHaveLength(2);
    expect(JSON.parse(String(posts()[1][1]!.body))).toMatchObject({ act: 'renegociar', expectedRevision: 10 });
  });
});

/* ------------------------------------------------------------------------------------------------------------------
 * R4-U6 send-back 1 (the code reader's second read): the view read again after a 409 or a timeout CHANGES THE STATE
 * and REMOVES THE OFFER. The open window keeps every field, shows the refusal inside it, cannot send, and cancels;
 * the hito card keeps ITS hito; two presses send one request. Each `puede` is what the database lists for that
 * state and caller (migration 20261214100100, `diseno_promesa_view`).
 * ---------------------------------------------------------------------------------------------------------------- */

describe('release 4: an open window keeps its draft when the act is no longer offered (R4-U6 send-back 1)', () => {
  const STALE = 'Alguien cambió esta promesa mientras la tenías abierta. Vuelve a cargarla para ver lo último y repite lo que querías hacer.';
  const TIEMPO =
    'La respuesta no llegó a tiempo y no sabemos si tu acción quedó guardada. Revisa la promesa antes de enviarla de nuevo; lo que escribiste sigue aquí.';
  const NO_DISPONIBLE = 'La promesa cambió y este paso ya no está disponible. Lo que escribiste sigue aquí: puedes copiarlo antes de cancelar.';
  const HITO_2 = '0e5a0000-0000-4000-8000-000000000002';
  const HITO_KEY_2 = '0e5a0000-0000-4000-8000-0000000000b2';
  const posts = () => fetchMock.mock.calls.filter(([url, init]) => url === ACT_URL && init?.method === 'POST');
  const gets = () => fetchMock.mock.calls.filter(([url, init]) => url === VIEW_URL && (init?.method ?? 'GET') === 'GET');
  const conflicto = { status: 409, body: { error: STALE, code: 'stale' } };

  /** «Prometida», every hito closed: the person a cargo's offers (cumplimiento is listed: no hito is open). */
  const cerrados = () => {
    const base = vistaR4({
      caller: A_CARGO,
      revision: 9,
      puede: [
        { act: 'alerta_condicion', condicion_id: COND_1 },
        { act: 'avance' },
        { act: 'declarar_cumplimiento' },
        { act: 'dicha_ante_claustro' },
        { act: 'renegociar' },
        { act: 'revocar' },
      ],
    });
    return {
      ...base,
      condiciones: base.condiciones.map((c) => ({ ...c, provider_id: PROVIDER_PERSON })),
      hitos: base.hitos.map((h) => ({ ...h, state: 'cerrado' as const, closed_at: '2027-05-31T15:00:00Z', reconocimiento: 'Bien hecho.' })),
    };
  };

  /** Another tab proposed a renegotiation: «En renegociación», and «Declarar cumplimiento» is no longer listed. */
  const enRenegociacion = (view: PromesaView): PromesaView => ({
    ...view,
    state: 'en_renegociacion',
    revision: 10,
    renegociacion: {
      terms_id: RENEG_TERMS,
      terms_no: 2,
      reason: 'Una licencia corta en agosto.',
      nivel_prometido: 3,
      fecha: '2027-12-15',
      evidencia: 'Las rúbricas elaboradas por los niños',
      created_at: '2027-06-01T15:00:00Z',
      contraparte_accepted: false,
      condiciones: [],
      hitos: [],
    },
    puede: [
      { act: 'alerta_condicion', condicion_id: COND_1 },
      { act: 'avance' },
      { act: 'dicha_ante_claustro' },
      { act: 'retirar_renegociacion' },
      { act: 'revocar' },
    ],
  });

  async function llenarCumplimiento() {
    fireEvent.click(screen.getByTestId('acto-declarar-cumplimiento'));
    const dialog = await screen.findByTestId('cumplimiento-dialogo');
    fireEvent.change(within(dialog).getByTestId('cumplimiento-nivel'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-evidencia-url'), { target: { value: 'https://ejemplo.invalid/rubricas' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-evidencia-label'), { target: { value: 'Rúbricas del curso' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-legado-url'), { target: { value: 'https://ejemplo.invalid/pauta' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-legado-label'), { target: { value: 'Pauta para el año siguiente' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-que-funciono'), { target: { value: 'Que los niños eligieran.' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-que-no-funciono'), { target: { value: 'El calendario de junio.' } });
    fireEvent.change(within(dialog).getByTestId('cumplimiento-que-recomiendo'), { target: { value: 'Fijar las fechas en marzo.' } });
    return dialog;
  }

  function cumplimientoIntacto() {
    const dialog = screen.getByTestId('cumplimiento-dialogo');
    expect(within(dialog).getByTestId('cumplimiento-nivel')).toHaveValue('3');
    expect(within(dialog).getByTestId('cumplimiento-evidencia-url')).toHaveValue('https://ejemplo.invalid/rubricas');
    expect(within(dialog).getByTestId('cumplimiento-evidencia-label')).toHaveValue('Rúbricas del curso');
    expect(within(dialog).getByTestId('cumplimiento-legado-url')).toHaveValue('https://ejemplo.invalid/pauta');
    expect(within(dialog).getByTestId('cumplimiento-legado-label')).toHaveValue('Pauta para el año siguiente');
    expect(within(dialog).getByTestId('cumplimiento-que-funciono')).toHaveValue('Que los niños eligieran.');
    expect(within(dialog).getByTestId('cumplimiento-que-no-funciono')).toHaveValue('El calendario de junio.');
    expect(within(dialog).getByTestId('cumplimiento-que-recomiendo')).toHaveValue('Fijar las fechas en marzo.');
    return dialog;
  }

  afterEach(() => vi.useRealTimers());

  it('cumplimiento: a 409 whose re-read is «En renegociación» keeps every field, shows the refusal inside, cannot send, and cancels', async () => {
    const view = cerrados();
    routes[`POST ${ACT_URL}`] = [conflicto];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: enRenegociacion(view) }];
    render(<PromesaPagina view={view} />);
    await llenarCumplimiento();
    fireEvent.click(screen.getByTestId('cumplimiento-confirmar'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(gets()).toHaveLength(1);
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('En renegociación');
    const dialog = cumplimientoIntacto();
    expect(within(dialog).getByTestId('cumplimiento-error')).toHaveTextContent(STALE);
    expect(within(dialog).getByTestId('cumplimiento-no-disponible')).toHaveTextContent(NO_DISPONIBLE);
    expect(within(dialog).getByTestId('cumplimiento-no-disponible')).toHaveAttribute('role', 'alert');
    expect(within(dialog).getByTestId('cumplimiento-confirmar')).toBeDisabled();
    fireEvent.click(within(dialog).getByTestId('cumplimiento-confirmar'));
    await settle();
    expect(posts()).toHaveLength(1);
    fireEvent.click(within(dialog).getByTestId('cumplimiento-cancelar'));
    expect(screen.queryByTestId('cumplimiento-dialogo')).toBeNull();
  });

  it('cumplimiento: an answer that never arrives, then a re-read without the offer: the same, after the deadline', async () => {
    const { PROMESA_DEADLINE_MS } = await import('../../../../../lib/diseno/promesas/client');
    const view = cerrados();
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })
    );
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: enRenegociacion(view) }];
    render(<PromesaPagina view={view} />);
    await llenarCumplimiento();
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId('cumplimiento-confirmar'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PROMESA_DEADLINE_MS);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(posts()).toHaveLength(1);
    expect(gets()).toHaveLength(1);
    const dialog = cumplimientoIntacto();
    expect(within(dialog).getByTestId('cumplimiento-error')).toHaveTextContent(TIEMPO);
    expect(within(dialog).getByTestId('cumplimiento-no-disponible')).toHaveTextContent(NO_DISPONIBLE);
    expect(within(dialog).getByTestId('cumplimiento-confirmar')).toBeDisabled();
    expect(within(dialog).getByTestId('cumplimiento-cancelar')).not.toBeDisabled();
    fireEvent.click(within(dialog).getByTestId('cumplimiento-confirmar'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(posts()).toHaveLength(1);
    fireEvent.click(within(dialog).getByTestId('cumplimiento-cancelar'));
    expect(screen.queryByTestId('cumplimiento-dialogo')).toBeNull();
  });

  it('avance: a 409 whose re-read is «Cumplimiento declarado» (nothing offered to her) keeps the text, the hito and the link', async () => {
    const view = cerrados();
    routes[`POST ${ACT_URL}`] = [conflicto];
    routes[`GET ${VIEW_URL}`] = [
      {
        status: 200,
        body: {
          ...view,
          state: 'cumplimiento_declarado',
          revision: 10,
          puede: [],
          cierre: {
            nivel_alcanzado: 3,
            evidence_links: [{ url: 'https://ejemplo.invalid/evidencia', label: 'Rúbricas' }],
            material_legado: [{ url: 'https://ejemplo.invalid/legado', label: 'Pauta' }],
            que_funciono: 'a',
            que_no_funciono: 'b',
            que_recomiendo: 'c',
            declared_at: '2027-11-28T15:00:00Z',
            satisfaccion_at: null,
            reconocimiento: null,
            revoke_reason: null,
          },
        },
      },
    ];
    render(<PromesaPagina view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dar cuenta de un avance' }));
    const dialog = await screen.findByTestId('avance-dialogo');
    fireEvent.change(within(dialog).getByTestId('avance-texto'), { target: { value: 'Terminamos la segunda rúbrica.' } });
    fireEvent.change(within(dialog).getByTestId('avance-sobre'), { target: { value: HITO_KEY_1 } });
    fireEvent.change(within(dialog).getByTestId('avance-enlaces-url-0'), { target: { value: 'https://ejemplo.invalid/segunda' } });
    fireEvent.click(within(dialog).getByTestId('avance-confirmar'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(screen.getByTestId('promesa-estado')).toHaveTextContent('Cumplimiento declarado');
    const kept = screen.getByTestId('avance-dialogo');
    expect(within(kept).getByTestId('avance-texto')).toHaveValue('Terminamos la segunda rúbrica.');
    expect(within(kept).getByTestId('avance-sobre')).toHaveValue(HITO_KEY_1);
    expect(within(kept).getByTestId('avance-enlaces-url-0')).toHaveValue('https://ejemplo.invalid/segunda');
    expect(within(kept).getByTestId('avance-error')).toHaveTextContent(STALE);
    expect(within(kept).getByTestId('avance-no-disponible')).toHaveTextContent(NO_DISPONIBLE);
    expect(within(kept).getByTestId('avance-confirmar')).toBeDisabled();
    fireEvent.click(within(kept).getByTestId('avance-confirmar'));
    await settle();
    expect(posts()).toHaveLength(1);
    fireEvent.click(within(kept).getByTestId('avance-cancelar'));
    expect(screen.queryByTestId('avance-dialogo')).toBeNull();
  });

  /** «Prometida», two hitos: the person a cargo may declare each («pendiente»). */
  const dosPendientes = () => {
    const base = vistaR4({
      caller: A_CARGO,
      revision: 9,
      puede: [
        { act: 'alerta_condicion', condicion_id: COND_1 },
        { act: 'avance' },
        { act: 'declarar_hito', hito_key: HITO_KEY_1 },
        { act: 'declarar_hito', hito_key: HITO_KEY_2 },
        { act: 'dicha_ante_claustro' },
        { act: 'renegociar' },
        { act: 'revocar' },
      ],
    });
    return {
      ...base,
      hitos: [
        base.hitos[0],
        { ...base.hitos[0], hito_id: HITO_2, hito_key: HITO_KEY_2, nombre: 'Segundo proyecto con rúbrica', mes_inicio: '2027-06-01', fecha_fin: '2027-08-31' },
      ],
    };
  };

  it('a hito pop-up: a 409 whose re-read declared that hito elsewhere keeps the hito and the fields; send is disabled; cancel closes', async () => {
    const view = dosPendientes();
    routes[`POST ${ACT_URL}`] = [conflicto];
    routes[`GET ${VIEW_URL}`] = [
      {
        status: 200,
        body: {
          ...view,
          revision: 10,
          hitos: [
            { ...view.hitos[0], state: 'cumplimiento_declarado', declared_at: '2027-05-30T15:00:00Z', declared_note: 'Declarado en otra pestaña.' },
            view.hitos[1],
          ],
          puede: view.puede.filter((o) => !(o.act === 'declarar_hito' && o.hito_key === HITO_KEY_1)),
        },
      },
    ];
    render(<PromesaPagina view={view} />);
    fireEvent.click(screen.getAllByTestId('seguimiento-hito-declarar')[0]);
    const dialog = await screen.findByTestId('declarar-hito-dialogo');
    expect(dialog).toHaveTextContent('Primer proyecto con rúbrica');
    fireEvent.change(within(dialog).getByTestId('declarar-hito-nota'), { target: { value: 'Cada grupo presentó su rúbrica.' } });
    fireEvent.change(within(dialog).getByTestId('declarar-hito-enlaces-url-0'), { target: { value: 'https://ejemplo.invalid/fotos' } });
    fireEvent.click(within(dialog).getByTestId('declarar-hito-confirmar'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(String(posts()[0][1]!.body))).toMatchObject({ act: 'declarar_hito', hitoKey: HITO_KEY_1 });
    const kept = screen.getByTestId('declarar-hito-dialogo');
    expect(kept).toHaveTextContent('Primer proyecto con rúbrica');
    expect(kept).not.toHaveTextContent('Segundo proyecto con rúbrica');
    expect(within(kept).getByTestId('declarar-hito-nota')).toHaveValue('Cada grupo presentó su rúbrica.');
    expect(within(kept).getByTestId('declarar-hito-enlaces-url-0')).toHaveValue('https://ejemplo.invalid/fotos');
    expect(within(kept).getByTestId('declarar-hito-error')).toHaveTextContent(STALE);
    expect(within(kept).getByTestId('declarar-hito-no-disponible')).toHaveTextContent(NO_DISPONIBLE);
    expect(within(kept).getByTestId('declarar-hito-confirmar')).toBeDisabled();
    fireEvent.click(within(kept).getByTestId('declarar-hito-confirmar'));
    await settle();
    expect(posts()).toHaveLength(1);
    fireEvent.click(within(kept).getByTestId('declarar-hito-cancelar'));
    expect(screen.queryByTestId('declarar-hito-dialogo')).toBeNull();
  });

  it('the hito card keeps ITS hito after a 409, though another hito now waits for her; cancel lets it go to the next one', async () => {
    const declarados = vistaR4({
      caller: CONTRAPARTE,
      revision: 12,
      puede: [
        { act: 'hito_devolver', hito_key: HITO_KEY_1 },
        { act: 'hito_devolver', hito_key: HITO_KEY_2 },
        { act: 'hito_satisfaccion', hito_key: HITO_KEY_1 },
        { act: 'hito_satisfaccion', hito_key: HITO_KEY_2 },
        { act: 'responder_avance', avance_id: AVANCE_1 },
      ],
    });
    const declarado = { ...declarados.hitos[0], state: 'cumplimiento_declarado' as const, declared_at: '2027-06-10T15:00:00Z', declared_note: 'Se hizo.' };
    const view = {
      ...declarados,
      hitos: [declarado, { ...declarado, hito_id: HITO_2, hito_key: HITO_KEY_2, nombre: 'Segundo proyecto con rúbrica' }],
    };
    routes[`POST ${ACT_URL}`] = [conflicto];
    // In another tab she returned the first hito: only the second still waits for her.
    routes[`GET ${VIEW_URL}`] = [
      {
        status: 200,
        body: {
          ...view,
          revision: 13,
          hitos: [{ ...view.hitos[0], state: 'devuelto', returned_comment: 'Falta la rúbrica final.' }, view.hitos[1]],
          puede: view.puede.filter((o) => o.hito_key !== HITO_KEY_1),
        },
      },
    ];
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('respuesta-hito-linea')).toHaveTextContent('Hito 1 · Primer proyecto con rúbrica');
    fireEvent.change(screen.getByTestId('respuesta-hito-texto'), { target: { value: 'Gracias por abrir el camino.' } });
    fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(screen.getByTestId('respuesta-hito-linea')).toHaveTextContent('Hito 1 · Primer proyecto con rúbrica');
    expect(screen.getByTestId('respuesta-hito-texto')).toHaveValue('Gracias por abrir el camino.');
    expect(screen.getByTestId('respuesta-hito-error')).toHaveTextContent(STALE);
    expect(screen.getByTestId('respuesta-hito-no-disponible')).toHaveTextContent(NO_DISPONIBLE);
    expect(screen.getByTestId('respuesta-hito-satisfaccion')).toBeDisabled();
    fireEvent.click(screen.getByTestId('respuesta-hito-satisfaccion'));
    await settle();
    expect(posts()).toHaveLength(1);
    fireEvent.click(screen.getByTestId('respuesta-hito-cancelar'));
    expect(screen.getByTestId('respuesta-hito-linea')).toHaveTextContent('Hito 2 · Segundo proyecto con rúbrica');
    expect(screen.getByTestId('respuesta-hito-texto')).toHaveValue('');
    expect(screen.getByTestId('respuesta-hito-satisfaccion')).not.toBeDisabled();
    expect(screen.queryByTestId('respuesta-hito-no-disponible')).toBeNull();
  });

  it('a 409 on a reconocimiento puts the refusal in its own window too, not only in the page notice', async () => {
    const refusal = 'Esto se puede reconocer cuando esté cerrado.';
    const view = vistaR4({ state: 'cumplida', puede_reconocer: { promesa: true, hito_keys: [] }, reconocimientos: [] });
    routes[`POST ${RECONOCIMIENTOS_URL}`] = [{ status: 409, body: { error: refusal, code: 'not_closed' } }];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: view }];
    render(<PromesaPagina view={view} />);
    fireEvent.change(screen.getByTestId('reconocimiento-campo'), { target: { value: 'Gracias, Marta.' } });
    fireEvent.click(screen.getByTestId('reconocimiento-dejar'));
    await settle();
    await settle();
    expect(screen.getByTestId('reconocimiento-error')).toHaveTextContent(refusal);
    expect(screen.getByTestId('promesa-aviso')).toHaveTextContent(refusal);
    expect(screen.getByTestId('reconocimiento-campo')).toHaveValue('Gracias, Marta.');
  });

  it('two presses of «Declarar cumplimiento» in the same moment send one request', async () => {
    const view = cerrados();
    routes[`POST ${ACT_URL}`] = [ok('cumplimiento_declarado', 10)];
    routes[`GET ${VIEW_URL}`] = [{ status: 200, body: { ...view, state: 'cumplimiento_declarado', revision: 10, puede: [] } }];
    render(<PromesaPagina view={view} />);
    await llenarCumplimiento();
    const boton = screen.getByTestId('cumplimiento-confirmar');
    act(() => {
      boton.click();
      boton.click();
    });
    await settle();
    await settle();
    expect(posts()).toHaveLength(1);
    expect(screen.queryByTestId('cumplimiento-dialogo')).toBeNull();
  });
});

describe('release 4: the closing card and the declared day (R4-U6)', () => {
  it('no closing step is drawn when every conditional child is empty', () => {
    render(<PromesaPagina view={vistaR4({ caller: A_CARGO, puede: [{ act: 'avance' }] })} />);
    expect(screen.queryByTestId('cierre-promesa')).toBeNull();
    expect(screen.queryByTestId('cierre-paso-accion')).toBeNull();
  });

  it('«Cumplimiento declarado» is Chile’s day, as in the closing timeline', () => {
    const view = vistaR4({
      state: 'cumplimiento_declarado',
      cierre: {
        nivel_alcanzado: 3,
        evidence_links: [],
        material_legado: [],
        que_funciono: 'a',
        que_no_funciono: 'b',
        que_recomiendo: 'c',
        declared_at: '2027-06-11T01:00:00Z',
        satisfaccion_at: null,
        reconocimiento: null,
        revoke_reason: null,
      },
    });
    render(<PromesaPagina view={view} />);
    expect(screen.getByTestId('dato-cumplimiento')).toHaveTextContent('10 de junio de 2027');
  });
});
