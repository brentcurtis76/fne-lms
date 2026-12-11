// @vitest-environment jsdom
/**
 * Diseño 2027, release 2: «Cargar informe» (`CargarInforme`) and the upload in pieces (`subida.ts`), with
 * `fetch` faked. Each rule's message beside its field (the routes' own sentences), the proposal confirmed by
 * hand, the pieces sent in order with the right sizes for a file made here, one retry of a failed piece, cancel,
 * the wording of a new version, the refusals of the last step, and the upload used again after a refusal. The
 * PDFs are a few bytes made in the test; every person and id is invented (SCENARIOS.md).
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CargarInforme from '../../../../components/gestor-nuevo/legados/CargarInforme';
import { FALLA_PIEZA, subirEnPartes } from '../../../../components/gestor-nuevo/legados/subida';
import type { LegadoSubject } from '../../../../lib/diseno/legados';

const SCHOOL = 501;
const KEY_4A = '33333333-0000-4000-8000-000000000004';
const KEY_5A = '33333333-0000-4000-8000-000000000001';
const UPLOAD = '55555555-0000-4000-8000-000000000001';
const UPLOAD_2 = '55555555-0000-4000-8000-000000000002';
const REG_EVA = '66666666-0000-4000-8000-000000000001';
const REG_FAM = '66666666-0000-4000-8000-000000000002';
const TOMAS = 'aaaaaaaa-0000-4000-8000-000000000005';
const MARTA = 'aaaaaaaa-0000-4000-8000-000000000004';
const ELENA = 'aaaaaaaa-0000-4000-8000-000000000006';
const MB4 = 4_194_304;

const S = {
  not_pdf: 'El archivo no es un PDF. Solo se pueden cargar informes en PDF.',
  bad_size: 'El archivo debe pesar como máximo 20 MB y no puede estar vacío.',
  bad_title: 'El título debe tener entre 1 y 200 caracteres.',
  bad_written_on: 'La fecha de redacción debe estar entre el 1 de enero de 2000 y hoy.',
  bad_vias: 'Marque «Todo el curso» o una o más vías del curso, no ambas cosas.',
  bad_authors: 'Indique entre 1 y 20 autores, sin repetir nombres, de hasta 200 caracteres cada uno.',
  reason_required: 'Para quitar o agregar a una persona, escriba el motivo.',
  upload_used: 'Ese archivo ya se usó para cargar un informe. Súbalo de nuevo.',
  load_uncertain: 'No se pudo confirmar si el informe quedó cargado. Revise la lista e intente nuevamente.',
};

const COURSE: LegadoSubject = {
  subject_kind: 'course',
  legacy_course_key: KEY_4A,
  course_year_id: null,
  area: null,
  subject_label: '4° Básico A',
  loadable: true,
  informe_id: null,
  state: 'sin_legado',
  delivered_to: [],
  current: null,
  earlier: null,
};

const WITH_INFORME: LegadoSubject = {
  ...COURSE,
  legacy_course_key: KEY_5A,
  subject_label: '5° Básico A',
  informe_id: '22222222-0000-4000-8000-000000000001',
  state: 'cargado',
  current: {
    version_id: '11111111-0000-4000-8000-000000000001',
    version_no: 1,
    title: 'Informe del 5° A · 2026',
    authors: ['Nora Vidal'],
    written_on: '2026-12-02',
    covers_whole_course: true,
    vias: [],
    loaded_by_name: 'Nora Vidal',
    loaded_at: '2026-12-04T13:30:00+00:00',
  },
};

const VIA: LegadoSubject = { ...COURSE, subject_kind: 'via', legacy_course_key: null, area: 'liderazgo', subject_label: 'Liderazgo' };

const PROPOSAL = {
  sources: [
    { instanceId: REG_EVA, area: 'evaluacion', areaLabel: 'Evaluación', templateName: 'Registro Evaluación 4° básico', templateVersion: 2, assignedAt: '2026-04-01T12:00:00Z', completedAt: '2026-11-14T15:00:00Z' },
    { instanceId: REG_FAM, area: 'familias', areaLabel: 'Familias', templateName: 'Registro Familias 4° básico', templateVersion: 1, assignedAt: '2026-04-02T12:00:00Z', completedAt: '2026-11-20T15:00:00Z' },
  ],
  persons: [
    { personId: TOMAS, name: 'Tomás Vera', source: 'assignment_history', isCurrent: false, onInforme: false, removed: false },
    { personId: ELENA, name: 'Elena Paz', source: 'active_assignment', isCurrent: true, onInforme: false, removed: false },
    { personId: MARTA, name: 'Marta Ríos', source: 'change_log', isCurrent: false, onInforme: false, removed: true },
  ],
};

type Reply = { status?: number; body?: unknown } | 'hang' | 'network';
let replies: Record<string, Reply | Reply[]>;
let used: Record<string, number>;
let log: { method: string; url: string; body?: unknown; size?: number; type?: string }[];

function fakeFetch(input: unknown, init: { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}) {
  const url = String(input);
  const method = (init.method ?? 'GET').toUpperCase();
  const entry: (typeof log)[number] = { method, url };
  if (typeof init.body === 'string') entry.body = JSON.parse(init.body);
  if (init.body instanceof Blob) {
    entry.size = init.body.size;
    entry.type = init.headers?.['Content-Type'];
  }
  log.push(entry);
  const key = Object.keys(replies)
    .filter((k) => `${method} ${url}`.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  let reply: Reply = { status: 404, body: { error: 'No encontrado' } };
  if (key) {
    const given = replies[key];
    if (Array.isArray(given)) {
      const at = used[key] ?? 0;
      used[key] = at + 1;
      reply = given[Math.min(at, given.length - 1)];
    } else reply = given;
  }
  if (reply === 'network') return Promise.reject(new TypeError('Failed to fetch'));
  if (reply === 'hang') {
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  }
  const status = reply.status ?? 200;
  const body = reply.body;
  return Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
}

async function settle(rounds = 20) {
  for (let i = 0; i < rounds; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function pdf(size: number, name = 'informe-4A.pdf', type = 'application/pdf'): File {
  const bytes = new Uint8Array(size);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d].slice(0, size));
  return new File([bytes], name, { type });
}

const UPLOAD_OK = (id = UPLOAD) => ({
  'POST /api/diseno/informes/subida': { body: { uploadId: id, pieceMaxBytes: MB4, maxPieces: 6, maxBytes: 20_971_520 } },
  [`PUT /api/diseno/informes/subida/${id}/`]: { body: { piece: 0, bytes: 1 } },
  [`POST /api/diseno/informes/subida/${id}/terminar`]: { body: { uploadId: id } },
});

let onLoaded: ReturnType<typeof vi.fn>;
let onUncertain: ReturnType<typeof vi.fn>;
let onClose: ReturnType<typeof vi.fn>;

beforeEach(() => {
  replies = {
    'GET /api/diseno/informes/propuesta': { body: PROPOSAL },
    ...UPLOAD_OK(),
    'POST /api/diseno/informes': { body: { informeId: 'i-1', versionId: 'v-1', versionNo: 1, subjectLabel: '4° Básico A', year: 2026 } },
  };
  used = {};
  log = [];
  onLoaded = vi.fn();
  onUncertain = vi.fn();
  onClose = vi.fn();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function draw(subject: LegadoSubject = COURSE) {
  render(
    <CargarInforme schoolId={SCHOOL} year={2026} subject={subject} onClose={onClose} onLoaded={onLoaded} onUncertain={onUncertain} />
  );
  await settle();
}

const dialog = () => screen.getByRole('dialog');
const submit = () => within(dialog()).getByTestId('cargar-enviar');

/** The texts that describe a control or a group (its help and its error). */
function described(el: HTMLElement): string {
  return (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
}

function chooseFile(file: File) {
  fireEvent.change(screen.getByTestId('cargar-archivo'), { target: { files: [file] } });
}

function fillValid(file = pdf(10)) {
  chooseFile(file);
  fireEvent.change(screen.getByRole('textbox', { name: 'Título' }), { target: { value: '  Informe del 4° A · 2026  ' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Evaluación' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Autor 1' }), { target: { value: 'Nora Vidal' } });
  fireEvent.change(screen.getByLabelText(/Fecha en que se escribió/), { target: { value: '2026-11-30' } });
}

const loads = () => log.filter((l) => l.method === 'POST' && l.url === '/api/diseno/informes');
const pieces = () => log.filter((l) => l.method === 'PUT');

describe('before anything is sent', () => {
  it('says the limit before the upload, reads the proposal for the subject, and proposes its registros ticked', async () => {
    await draw();
    expect(screen.getByRole('dialog', { name: 'Cargar informe · 4° Básico A' })).toBeTruthy();
    expect(described(screen.getByTestId('cargar-archivo'))).toBe('Un PDF de hasta 20 MB.');
    expect(log).toEqual([
      {
        method: 'GET',
        url: `/api/diseno/informes/propuesta?schoolId=${SCHOOL}&subjectKind=course&legacyCourseKey=${KEY_4A}&year=2026`,
      },
    ]);
    const eva = screen.getByRole('checkbox', { name: 'Registro Evaluación · completado el 14 de noviembre de 2026 · Registro Evaluación 4° básico' }) as HTMLInputElement;
    expect(eva.checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: /Registro Familias/ }) as HTMLInputElement).checked).toBe(true);
    // People: Tomás proposed and ticked; Elena a cargo today, cannot be unticked; Marta removed earlier, out.
    expect((screen.getByRole('checkbox', { name: 'Tomás Vera' }) as HTMLInputElement).checked).toBe(true);
    const elena = screen.getByRole('checkbox', { name: 'Elena Paz' }) as HTMLInputElement;
    expect(elena.checked).toBe(true);
    expect(elena.disabled).toBe(true);
    expect(described(elena)).toBe('A cargo hoy: no se puede quitar.');
    expect((screen.getByRole('checkbox', { name: 'Marta Ríos' }) as HTMLInputElement).checked).toBe(false);
  });

  it('a vía of the school: the proposal for the vía, no «Qué cubre»', async () => {
    await draw(VIA);
    expect(log[0].url).toBe(`/api/diseno/informes/propuesta?schoolId=${SCHOOL}&subjectKind=via&area=liderazgo&year=2026`);
    expect(screen.queryByRole('group', { name: /Qué cubre/ })).toBeNull();
  });

  it('a proposal that cannot be read: a message with «Reintentar», and nothing can be sent', async () => {
    replies['GET /api/diseno/informes/propuesta'] = [{ status: 500, body: { error: 'x' } }, { body: PROPOSAL }];
    await draw();
    expect(screen.getByTestId('cargar-propuesta-error').textContent).toContain('No se pudo cargar la propuesta de registros y personas.');
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await settle();
    expect((submit() as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('each rule says its message beside its field, and nothing is sent', () => {
  it('an empty form: file, title, what it covers, authors and date', async () => {
    await draw();
    fireEvent.click(submit());
    await settle();
    expect(described(screen.getByTestId('cargar-archivo'))).toContain('Elija el archivo PDF del informe.');
    expect(described(screen.getByRole('textbox', { name: 'Título' }))).toContain(S.bad_title);
    expect(described(screen.getByRole('group', { name: /Qué cubre/ }))).toContain(S.bad_vias);
    expect(described(screen.getByRole('group', { name: /Quién lo escribió/ }))).toContain(S.bad_authors);
    expect(described(screen.getByLabelText(/Fecha en que se escribió/))).toContain(S.bad_written_on);
    const summary = screen.getByTestId('cargar-resumen');
    expect(summary.textContent).toContain('Revise los campos marcados:');
    expect(within(summary).getAllByRole('listitem')).toHaveLength(5);
    expect(log).toHaveLength(1); // only the proposal
  });

  it('a file that is not a PDF by its type, and one above 20 MB or empty, are refused in the browser at once', async () => {
    await draw();
    chooseFile(new File(['hola'], 'informe.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    expect(described(screen.getByTestId('cargar-archivo'))).toContain(S.not_pdf);
    const big = pdf(10);
    Object.defineProperty(big, 'size', { value: 20_971_521 });
    chooseFile(big);
    expect(described(screen.getByTestId('cargar-archivo'))).toContain(S.bad_size);
    chooseFile(pdf(0));
    expect(described(screen.getByTestId('cargar-archivo'))).toContain(S.bad_size);
    chooseFile(pdf(10));
    expect(described(screen.getByTestId('cargar-archivo'))).toBe('Un PDF de hasta 20 MB.');
    expect(screen.getByTestId('cargar-archivo-elegido').textContent).toBe('informe-4A.pdf · 0,0 MB');
  });

  it('«Todo el curso» and the vías exclude each other', async () => {
    await draw();
    const todo = screen.getByRole('checkbox', { name: 'Todo el curso' }) as HTMLInputElement;
    const eva = screen.getByRole('checkbox', { name: 'Evaluación' }) as HTMLInputElement;
    fireEvent.click(eva);
    fireEvent.click(todo);
    expect(todo.checked).toBe(true);
    expect(eva.checked).toBe(false);
    fireEvent.click(eva);
    expect(todo.checked).toBe(false);
    expect(eva.checked).toBe(true);
  });

  it('two authors with the same name; a date before 2000', async () => {
    await draw();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar autor' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Autor 2' }), { target: { value: 'Nora Vidal' } });
    fireEvent.change(screen.getByLabelText(/Fecha en que se escribió/), { target: { value: '1999-12-31' } });
    fireEvent.click(submit());
    await settle();
    expect(described(screen.getByRole('group', { name: /Quién lo escribió/ }))).toContain(S.bad_authors);
    expect(described(screen.getByLabelText(/Fecha en que se escribió/))).toContain(S.bad_written_on);
    expect(log).toHaveLength(1);
  });

  it('unticking a proposed person, or ticking again one removed earlier, asks for a written reason', async () => {
    await draw();
    fillValid();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tomás Vera' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marta Ríos' }));
    fireEvent.click(submit());
    await settle();
    expect(described(screen.getByRole('textbox', { name: 'Motivo para quitar a Tomás Vera' }))).toContain(S.reason_required);
    expect(described(screen.getByRole('textbox', { name: 'Motivo para agregar a Marta Ríos' }))).toContain(S.reason_required);
    expect(log).toHaveLength(1);
    // Ticking Tomás again takes the reason field away.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tomás Vera' }));
    expect(screen.queryByRole('textbox', { name: 'Motivo para quitar a Tomás Vera' })).toBeNull();
  });
});

describe('the upload in pieces and the loading', () => {
  it('sends the pieces in order with the right sizes, then finishes, then loads with the confirmed form', async () => {
    await draw();
    fillValid(pdf(2 * MB4 + 10));
    fireEvent.click(screen.getByRole('checkbox', { name: /Registro Familias/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tomás Vera' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Motivo para quitar a Tomás Vera' }), { target: { value: ' No estuvo a cargo. ' } });
    fireEvent.click(submit());
    await settle(60);
    expect(log.slice(1, 5).map((l) => [l.method, l.url, l.size ?? null, l.type ?? null])).toEqual([
      ['POST', '/api/diseno/informes/subida', null, null],
      ['PUT', `/api/diseno/informes/subida/${UPLOAD}/0?schoolId=${SCHOOL}`, MB4, 'application/octet-stream'],
      ['PUT', `/api/diseno/informes/subida/${UPLOAD}/1?schoolId=${SCHOOL}`, MB4, 'application/octet-stream'],
      ['PUT', `/api/diseno/informes/subida/${UPLOAD}/2?schoolId=${SCHOOL}`, 10, 'application/octet-stream'],
    ]);
    expect(log[1].body).toEqual({ schoolId: SCHOOL, size: 2 * MB4 + 10 });
    expect(log[5]).toEqual({ method: 'POST', url: `/api/diseno/informes/subida/${UPLOAD}/terminar?schoolId=${SCHOOL}` });
    expect(log[6]).toEqual({
      method: 'POST',
      url: '/api/diseno/informes',
      body: {
        schoolId: SCHOOL,
        uploadId: UPLOAD,
        subjectKind: 'course',
        legacyCourseKey: KEY_4A,
        year: 2026,
        title: 'Informe del 4° A · 2026',
        coversWholeCourse: false,
        vias: ['evaluacion'],
        authors: [{ name: 'Nora Vidal' }],
        writtenOn: '2026-11-30',
        sourceInstanceIds: [REG_EVA],
        persons: [{ personId: TOMAS, include: false, reason: 'No estuvo a cargo.' }],
      },
    });
    expect(log).toHaveLength(7);
    expect(onLoaded).toHaveBeenCalledWith({ versionNo: 1 });
  });

  it('a vía: the area, and no «Todo el curso» or vías in the body', async () => {
    await draw(VIA);
    chooseFile(pdf(10));
    fireEvent.change(screen.getByRole('textbox', { name: 'Título' }), { target: { value: 'Informe de Liderazgo' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Autor 1' }), { target: { value: 'Nora Vidal' } });
    fireEvent.change(screen.getByLabelText(/Fecha en que se escribió/), { target: { value: '2026-11-30' } });
    fireEvent.click(submit());
    await settle(40);
    const body = loads()[0].body as Record<string, unknown>;
    expect(body.subjectKind).toBe('via');
    expect(body.area).toBe('liderazgo');
    expect(body).not.toHaveProperty('legacyCourseKey');
    expect(body).not.toHaveProperty('coversWholeCourse');
    expect(body).not.toHaveProperty('vias');
  });

  it('a failed piece is sent once more, and the upload goes on', async () => {
    replies[`PUT /api/diseno/informes/subida/${UPLOAD}/1`] = [{ status: 500, body: { error: 'x' } }, { body: { piece: 1, bytes: 10 } }];
    await draw();
    fillValid(pdf(MB4 + 10));
    fireEvent.click(submit());
    await settle(60);
    expect(pieces().map((p) => p.url.replace(/\?.*/, '').split('/').pop())).toEqual(['0', '1', '1']);
    expect(loads()).toHaveLength(1);
    expect(onLoaded).toHaveBeenCalled();
  });

  it('a piece that fails twice: told plainly, nothing loaded; starting again begins a new upload', async () => {
    replies[`PUT /api/diseno/informes/subida/${UPLOAD}/1`] = 'network';
    await draw();
    fillValid(pdf(MB4 + 10));
    fireEvent.click(submit());
    await settle(60);
    expect(pieces().map((p) => p.url.replace(/\?.*/, '').split('/').pop())).toEqual(['0', '1', '1']);
    expect(screen.getByTestId('cargar-error-general').textContent).toBe(FALLA_PIEZA);
    expect(log.some((l) => l.url.includes('/terminar'))).toBe(false);
    expect(loads()).toHaveLength(0);
    expect(onLoaded).not.toHaveBeenCalled();
    replies[`PUT /api/diseno/informes/subida/${UPLOAD}/1`] = { body: { piece: 1, bytes: 10 } };
    fireEvent.click(submit());
    await settle(60);
    expect(log.filter((l) => l.url === '/api/diseno/informes/subida')).toHaveLength(2);
    expect(onLoaded).toHaveBeenCalled();
  });

  it('shows the progress and can be cancelled: nothing is finished or loaded', async () => {
    replies[`PUT /api/diseno/informes/subida/${UPLOAD}/0`] = 'hang';
    await draw();
    fillValid(pdf(10));
    fireEvent.click(submit());
    await settle();
    const bar = screen.getByRole('progressbar', { name: 'Subida del archivo' });
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByTestId('cargar-progreso').textContent).toContain('Subiendo el archivo: 0 de 1 partes');
    // The progress sits in the dialog's fixed foot beside «Cancelar subida», not in the scrolling form.
    const foot = screen.getByRole('button', { name: 'Cancelar subida' }).parentElement;
    expect(screen.getByTestId('cargar-progreso').parentElement).toBe(foot);
    expect(foot?.contains(screen.getByRole('textbox', { name: 'Título' }))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar subida' }));
    await settle();
    expect(screen.getByTestId('cargar-aviso').textContent).toBe('Se canceló la subida. No se cargó nada.');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(log.some((l) => l.url.includes('/terminar'))).toBe(false);
    expect(loads()).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a refusal at the last step of the upload («not a PDF» by its bytes) is shown beside the file', async () => {
    replies[`POST /api/diseno/informes/subida/${UPLOAD}/terminar`] = { status: 415, body: { error: S.not_pdf, code: 'not_pdf' } };
    await draw();
    fillValid(pdf(10, 'solo-el-nombre.pdf'));
    fireEvent.click(submit());
    await settle(40);
    expect(described(screen.getByTestId('cargar-archivo'))).toContain(S.not_pdf);
    expect(loads()).toHaveLength(0);
  });
});

describe('refusals of the loading', () => {
  it('a field refusal is shown beside the field; sending again uses the same upload', async () => {
    replies['POST /api/diseno/informes'] = [
      { status: 400, body: { error: S.bad_title, code: 'bad_title' } },
      { body: { informeId: 'i-1', versionId: 'v-1', versionNo: 1, subjectLabel: '4° Básico A', year: 2026 } },
    ];
    await draw();
    fillValid();
    fireEvent.click(submit());
    await settle(40);
    expect(described(screen.getByRole('textbox', { name: 'Título' }))).toContain(S.bad_title);
    expect(onLoaded).not.toHaveBeenCalled();
    fireEvent.click(submit());
    await settle(40);
    expect(log.filter((l) => l.url === '/api/diseno/informes/subida')).toHaveLength(1);
    expect(loads()).toHaveLength(2);
    expect((loads()[1].body as any).uploadId).toBe(UPLOAD);
    expect(onLoaded).toHaveBeenCalledWith({ versionNo: 1 });
  });

  it('a person refusal goes beside the people; «sources changed» offers to read the proposal again', async () => {
    replies['POST /api/diseno/informes'] = {
      status: 400,
      body: { error: 'Los registros propuestos cambiaron. Cargue la propuesta de nuevo y confirme las fuentes otra vez.', code: 'bad_sources' },
    };
    await draw();
    fillValid();
    fireEvent.click(submit());
    await settle(40);
    expect(described(screen.getByRole('group', { name: 'Registros de los que nace' }))).toContain('Los registros propuestos cambiaron.');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la propuesta de nuevo' }));
    await settle();
    expect(log.filter((l) => l.url.startsWith('/api/diseno/informes/propuesta'))).toHaveLength(2);
  });

  it('«upload used»: the sentence beside the file, and the next try uploads again', async () => {
    replies['POST /api/diseno/informes'] = [
      { status: 409, body: { error: S.upload_used, code: 'upload_used' } },
      { body: { informeId: 'i-1', versionId: 'v-1', versionNo: 1, subjectLabel: '4° Básico A', year: 2026 } },
    ];
    await draw();
    fillValid();
    fireEvent.click(submit());
    await settle(40);
    expect(described(screen.getByTestId('cargar-archivo'))).toContain(S.upload_used);
    Object.assign(replies, UPLOAD_OK(UPLOAD_2));
    fireEvent.click(submit());
    await settle(40);
    expect(log.filter((l) => l.url === '/api/diseno/informes/subida')).toHaveLength(2);
    expect((loads()[1].body as any).uploadId).toBe(UPLOAD_2);
  });

  it('«load uncertain»: the sentence, and the list is read again', async () => {
    replies['POST /api/diseno/informes'] = { status: 503, body: { error: S.load_uncertain, code: 'load_uncertain' } };
    await draw();
    fillValid();
    fireEvent.click(submit());
    await settle(40);
    expect(screen.getByTestId('cargar-error-general').textContent).toBe(S.load_uncertain);
    expect(onUncertain).toHaveBeenCalledTimes(1);
    expect(onLoaded).not.toHaveBeenCalled();
  });

  it('the one not-found answer is shown as it is', async () => {
    replies['POST /api/diseno/informes'] = { status: 404, body: { error: 'No encontrado' } };
    await draw();
    fillValid();
    fireEvent.click(submit());
    await settle(40);
    expect(screen.getByTestId('cargar-error-general').textContent).toBe('No encontrado');
  });
});

describe('a new version (A2)', () => {
  it('says before the act that it replaces the current version for every reader and that they will be told', async () => {
    await draw(WITH_INFORME);
    expect(screen.getByRole('dialog', { name: 'Cargar nueva versión · 5° Básico A' })).toBeTruthy();
    expect(screen.getByTestId('cargar-aviso-version').textContent).toBe(
      'Este curso ya tiene un informe cargado (versión 1). La nueva versión reemplaza a la vigente para todas las personas que leen el informe, y se les avisará.'
    );
    expect(submit().textContent).toBe('Cargar nueva versión');
    expect(screen.queryByRole('button', { name: 'Cargar informe' })).toBeNull();
  });
});

describe('subirEnPartes', () => {
  it('a file of exactly 20 MB goes in five pieces of 4 MB', async () => {
    const file = pdf(10);
    Object.defineProperty(file, 'size', { value: 5 * MB4 });
    file.slice = ((start: number, end: number) => new Blob([new Uint8Array(end - start)])) as any;
    const progress: Array<[number, number]> = [];
    const result = await subirEnPartes(file, SCHOOL, { onProgress: (a, b) => progress.push([a, b]) });
    expect(result).toEqual({ kind: 'ok', uploadId: UPLOAD });
    expect(pieces().map((p) => p.size)).toEqual([MB4, MB4, MB4, MB4, MB4]);
    expect(progress).toEqual([[0, 5], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]);
  });

  it('a refused start carries the route’s sentence and code', async () => {
    replies['POST /api/diseno/informes/subida'] = { status: 400, body: { error: S.bad_size, code: 'bad_size' } };
    expect(await subirEnPartes(pdf(10), SCHOOL)).toEqual({ kind: 'failed', message: S.bad_size, code: 'bad_size' });
    expect(pieces()).toHaveLength(0);
  });

  it('an already cancelled signal sends nothing', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await subirEnPartes(pdf(10), SCHOOL, { signal: controller.signal })).toEqual({ kind: 'cancelled' });
    expect(log).toHaveLength(0);
  });
});
