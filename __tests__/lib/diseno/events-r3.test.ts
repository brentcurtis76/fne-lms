// @vitest-environment node
/**
 * Diseño 2027, release 3: events 4, 5, 6, 7, 8, 9, 10, 11 (the reminder digest), 17 and 21. Their words for each kind
 * of recipient, chosen from the payload exactly as the release 3 migrations write it (diseno_people_payload,
 * diseno_promesa_payload, the reminder 11 sweep, diseno_contraparte_assign, diseno_contraparte_waiting); no level,
 * score, comment, registro or legado text in any form (S22); malformed payloads; `noticePath`; the dispatcher's known
 * list; the registry and the catalog. Invented people, schools and ids only.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_CATALOG, buildNotificationUrl, resolveNotificationSource } from '../../../lib/notifications/catalog';
import { NOTIFICATION_EVENTS } from '../../../lib/notificationEvents';
import {
  DISENO_RELEASE_2_EVENTS,
  DISENO_RELEASE_3_EVENTS,
  DISENO_RELEASE_4_EVENTS,
  noticePath,
  renderDisenoNotice,
} from '../../../lib/diseno/notices/render';
import { DISENO_KNOWN_EVENT_TYPES } from '../../../lib/diseno/notices/dispatch';
// The shared email shell the dispatcher uses (`dispatch.ts`, `readEmailGate`), not changed here.
import { buildNotificationEmail, platformPath } from '../../../lib/email/notifications';
import { getAppBaseUrl } from '../../../lib/utils/app-url';

const SCHOOL = 'Colegio Los Aromos';
const D = '11111111-2222-4333-8444-555555555555';
const P = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const P2 = 'abababab-cdcd-4efe-8a8a-bcbcbcbcbcbc';
const STORED = '5 BASICO A';

/** diseno_people_payload: the base of events 4 and 5. */
const people = (actor: string) => ({ subject_label: STORED, subject_kind: 'course', school_name: SCHOOL, actor_name: actor });
/** diseno_promesa_payload: the base of events 6, 7, 8, 9, 10 and 17. */
const promesa = (actor: string) => ({
  subject_label: STORED,
  subject_kind: 'course',
  school_name: SCHOOL,
  realizador_name: 'Marta Ríos',
  actor_name: actor,
  path: `/diseno/promesas/${P}`,
});
/** diseno_contraparte_assign: event 21, assigned or ended. */
const cp = (kind: string, to: string, path: string) => ({
  kind, to, realizador_name: 'Marta Ríos', contraparte_name: 'Lucía Mena', school_name: SCHOOL, year: 2027,
  subject_labels: [STORED], path,
});

/** Every payload exactly as the database writes it, per event and recipient. */
const PAYLOADS = {
  e4Added: { ...people('Marta Ríos'), change: 'added', path: `/diseno/${D}` },
  e4Removed: { ...people('Marta Ríos'), change: 'removed', path: '/diseno' },
  e5PromesaACargo: { ...people('Irene Soto'), thread: 'promesa', path: `/diseno/promesas/${P}`, to: 'a_cargo' },
  e5PromesaThread: { ...people('Marta Ríos'), thread: 'promesa', path: `/diseno/promesas/${P}`, to: 'thread' },
  e5CursoACargo: { ...people('Irene Soto'), thread: 'curso', path: `/diseno/${D}`, to: 'a_cargo' },
  e5CursoThread: { ...people('Marta Ríos'), thread: 'curso', path: `/diseno/${D}`, to: 'thread' },
  e6Contraparte: { ...promesa('Marta Ríos'), to: 'contraparte', round: 1 },
  e6Collaborator: { ...promesa('Marta Ríos'), to: 'collaborator', round: 1 },
  e7Provider: { ...promesa('Marta Ríos'), to: 'provider', round: 1 },
  e8Si: { ...promesa('Raúl Pinto'), to: 'realizador', answer: 'cuenta_conmigo', provider_name: 'Raúl Pinto' },
  e8No: { ...promesa('Raúl Pinto'), to: 'realizador', answer: 'no_puedo', provider_name: 'Raúl Pinto' },
  e9Realizador: { ...promesa('Lucía Mena'), to: 'realizador', round: 1 },
  e9Collaborator: { ...promesa('Lucía Mena'), to: 'collaborator', round: 1 },
  e10Realizador: { ...promesa('Lucía Mena'), to: 'realizador' },
  e10Audience: { ...promesa('Lucía Mena'), to: 'audience' },
  e10Collaborator: { ...promesa('Lucía Mena'), to: 'collaborator' },
  e11One: {
    count: 1,
    items: [{ subject_label: STORED, realizador_name: 'Marta Ríos', as: 'contraparte', days: 12, path: `/diseno/promesas/${P}` }],
    path: '/diseno',
  },
  e11Many: {
    count: 17,
    items: [
      { subject_label: STORED, realizador_name: 'Marta Ríos', as: 'contraparte', days: 12, path: `/diseno/promesas/${P}` },
      { subject_label: '6 BASICO B', realizador_name: 'Elena Paz', as: 'provider', days: 5, path: `/diseno/promesas/${P2}` },
    ],
    path: '/diseno',
  },
  e17Contraparte: { ...promesa('Marta Ríos'), to: 'contraparte' },
  e17Provider: { ...promesa('Marta Ríos'), to: 'provider' },
  e17Audience: { ...promesa('Marta Ríos'), to: 'audience' },
  e17Collaborator: { ...promesa('Marta Ríos'), to: 'collaborator' },
  e21AssignedRealizador: cp('assigned', 'realizador', `/diseno/${D}`),
  e21AssignedContraparte: cp('assigned', 'contraparte', `/diseno/${D}`),
  e21EndedContraparte: cp('ended', 'contraparte', '/diseno'),
  e21EndedRealizador: cp('ended', 'realizador', `/diseno/${D}`),
  e21Waiting: {
    kind: 'waiting', to: 'directivo', realizador_name: 'Marta Ríos', subject_label: STORED, school_name: SCHOOL,
    year: 2027, path: `/diseno/${D}`,
  },
};
type Form = keyof typeof PAYLOADS;

const EVENT_OF: Record<Form, string> = {
  e4Added: 'diseno_colaborador',
  e4Removed: 'diseno_colaborador',
  e5PromesaACargo: 'diseno_comentario',
  e5PromesaThread: 'diseno_comentario',
  e5CursoACargo: 'diseno_comentario',
  e5CursoThread: 'diseno_comentario',
  e6Contraparte: 'diseno_promesa_propuesta',
  e6Collaborator: 'diseno_promesa_propuesta',
  e7Provider: 'diseno_condicion_pedida',
  e8Si: 'diseno_condicion_respondida',
  e8No: 'diseno_condicion_respondida',
  e9Realizador: 'diseno_promesa_devuelta',
  e9Collaborator: 'diseno_promesa_devuelta',
  e10Realizador: 'diseno_promesa_hecha',
  e10Audience: 'diseno_promesa_hecha',
  e10Collaborator: 'diseno_promesa_hecha',
  e11One: 'diseno_recordatorios',
  e11Many: 'diseno_recordatorios',
  e17Contraparte: 'diseno_promesa_revocada',
  e17Provider: 'diseno_promesa_revocada',
  e17Audience: 'diseno_promesa_revocada',
  e17Collaborator: 'diseno_promesa_revocada',
  e21AssignedRealizador: 'diseno_contraparte',
  e21AssignedContraparte: 'diseno_contraparte',
  e21EndedContraparte: 'diseno_contraparte',
  e21EndedRealizador: 'diseno_contraparte',
  e21Waiting: 'diseno_contraparte',
};

const EXPECTED: Record<Form, { title: string; description: string; relatedUrl: string }> = {
  e4Added: {
    title: 'Marta Ríos te sumó al Diseño 2027 del 5° A',
    description: 'Ahora participas en el Diseño 2027 del 5° A en Colegio Los Aromos: puedes leer su legado, ver sus promesas y comentarlas.',
    relatedUrl: `/diseno/${D}`,
  },
  e4Removed: {
    title: 'Ya no participas en el Diseño 2027 del 5° A',
    description: 'Marta Ríos te quitó de las personas del Diseño 2027 del 5° A en Colegio Los Aromos: ya no verás su legado ni sus borradores, y tus comentarios se mantienen con tu nombre.',
    relatedUrl: '/diseno',
  },
  e5PromesaACargo: {
    title: 'Irene Soto comentó una promesa del 5° A',
    description: 'Irene Soto escribió un comentario en una promesa del 5° A en Colegio Los Aromos: puedes leerlo y responder en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e5PromesaThread: {
    title: 'Marta Ríos respondió en los comentarios de una promesa del 5° A',
    description: 'Marta Ríos respondió en los comentarios de una promesa del 5° A en Colegio Los Aromos, donde tú también comentaste: puedes leerlo y responder en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e5CursoACargo: {
    title: 'Irene Soto comentó en la conversación del Diseño 2027 del 5° A',
    description: 'Irene Soto escribió un comentario en la conversación del Diseño 2027 del 5° A en Colegio Los Aromos: puedes leerlo y responder en Diseño 2027.',
    relatedUrl: `/diseno/${D}`,
  },
  e5CursoThread: {
    title: 'Marta Ríos respondió en la conversación del Diseño 2027 del 5° A',
    description: 'Marta Ríos respondió en la conversación del Diseño 2027 del 5° A en Colegio Los Aromos, donde tú también comentaste: puedes leerlo y responder en Diseño 2027.',
    relatedUrl: `/diseno/${D}`,
  },
  e6Contraparte: {
    title: 'Marta Ríos te propone una promesa',
    description: 'Marta Ríos te propone una promesa para el 5° A en Colegio Los Aromos, y tú eres su contraparte: léela y acéptala, o devuélvela con un comentario.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e6Collaborator: {
    title: 'Marta Ríos propuso una promesa para el 5° A',
    description: 'Marta Ríos propuso una promesa para el 5° A en Colegio Los Aromos a su contraparte: puedes seguirla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e7Provider: {
    title: 'Marta Ríos necesita algo de ti para cumplir una promesa',
    description: 'Marta Ríos te nombró en una condición de su promesa para el 5° A en Colegio Los Aromos: léela y responde «Cuenta conmigo» o «No puedo».',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e8Si: {
    title: 'Raúl Pinto respondió a tu condición: Cuenta conmigo',
    description: 'Raúl Pinto respondió «Cuenta conmigo» a la condición de tu promesa para el 5° A en Colegio Los Aromos: puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e8No: {
    title: 'Raúl Pinto respondió a tu condición: No puedo',
    description: 'Raúl Pinto respondió «No puedo» a la condición de tu promesa para el 5° A en Colegio Los Aromos: revísala en Diseño 2027 y decide cómo seguir.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e9Realizador: {
    title: 'Lucía Mena te devolvió tu promesa con un comentario',
    description: 'Lucía Mena te devolvió con un comentario tu promesa para el 5° A en Colegio Los Aromos: léelo, ajusta lo que haga falta y vuelve a proponerla.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e9Collaborator: {
    title: 'Lucía Mena devolvió una promesa para el 5° A',
    description: 'Lucía Mena devolvió con un comentario la promesa de Marta Ríos para el 5° A en Colegio Los Aromos: puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e10Realizador: {
    title: 'Tu promesa quedó hecha',
    description: 'Tu promesa para el 5° A en Colegio Los Aromos quedó hecha: ya es «Prometida» y puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e10Audience: {
    title: 'Marta Ríos hizo una promesa para el 5° A',
    description: 'Marta Ríos hizo una promesa para el 5° A en Colegio Los Aromos: puedes leerla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e10Collaborator: {
    title: 'Marta Ríos hizo una promesa para el 5° A',
    description: 'Marta Ríos hizo una promesa para el 5° A en Colegio Los Aromos: puedes leerla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e11One: {
    title: 'Una promesa espera tu respuesta desde hace 12 días',
    description: 'Espera tu respuesta: la promesa de Marta Ríos para el 5° A, como contraparte, desde hace 12 días. Entra a Diseño 2027 para responder.',
    relatedUrl: '/diseno',
  },
  e11Many: {
    title: '17 promesas esperan tu respuesta',
    description: 'Esperan tu respuesta: la promesa de Marta Ríos para el 5° A, como contraparte, desde hace 12 días; la promesa de Elena Paz para el 6° B, por una condición, desde hace 5 días; y 15 promesas más. Entra a Diseño 2027 para responder.',
    relatedUrl: '/diseno',
  },
  e17Contraparte: {
    title: 'Marta Ríos revocó a tiempo una promesa',
    description: 'Marta Ríos revocó a tiempo su promesa para el 5° A en Colegio Los Aromos, de la que eras contraparte: ya no espera una respuesta tuya.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e17Provider: {
    title: 'Marta Ríos revocó a tiempo una promesa',
    description: 'Marta Ríos revocó a tiempo su promesa para el 5° A en Colegio Los Aromos, en la que te nombró en una condición: ya no necesita lo que te pidió.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e17Audience: {
    title: 'Marta Ríos revocó a tiempo una promesa',
    description: 'Marta Ríos revocó a tiempo su promesa para el 5° A en Colegio Los Aromos: puedes ver lo que pasó en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e17Collaborator: {
    title: 'Marta Ríos revocó a tiempo una promesa',
    description: 'Marta Ríos revocó a tiempo su promesa para el 5° A en Colegio Los Aromos: puedes ver lo que pasó en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e21AssignedRealizador: {
    title: 'Tu contraparte es Lucía Mena',
    description: 'Lucía Mena es ahora tu contraparte para tus promesas 2027 del 5° A en Colegio Los Aromos: cuando propongas una promesa, le llegará para que la acepte o te la devuelva.',
    relatedUrl: `/diseno/${D}`,
  },
  e21AssignedContraparte: {
    title: 'Eres contraparte de Marta Ríos',
    description: 'Ahora eres contraparte de Marta Ríos para sus promesas 2027 del 5° A en Colegio Los Aromos: cuando te proponga una promesa, te avisaremos para que la revises.',
    relatedUrl: `/diseno/${D}`,
  },
  e21EndedContraparte: {
    title: 'Ya no eres contraparte de Marta Ríos',
    description: 'Dejaste de ser contraparte de Marta Ríos para sus promesas 2027 del 5° A en Colegio Los Aromos: ya no te llegarán sus propuestas.',
    relatedUrl: '/diseno',
  },
  e21EndedRealizador: {
    title: 'Ya no tienes a Lucía Mena como contraparte',
    description: 'Lucía Mena dejó de ser tu contraparte para tus promesas 2027 del 5° A en Colegio Los Aromos: mientras no tengas una, puedes seguir escribiendo tus promesas como borradores.',
    relatedUrl: `/diseno/${D}`,
  },
  e21Waiting: {
    title: 'Marta Ríos necesita una contraparte para sus promesas',
    description: 'Marta Ríos está a cargo del 5° A en 2027 en Colegio Los Aromos y no tiene contraparte: asígnale una en «Diseño 2027 del colegio», en la pestaña «Contrapartes», para que pueda proponer sus promesas.',
    relatedUrl: `/diseno/${D}`,
  },
};

/** The payload values a form may show; any other digit in a rendered form is a leak. */
const ALLOWED_TEXT = ['5° A', '6° B', '2027', '12 días', '5 días', '17 promesas', '15 promesas', SCHOOL];

function everyRenderedForm(event: string, payload: unknown): string {
  const rendered = renderDisenoNotice(event, payload)!;
  const entry = NOTIFICATION_EVENTS[event];
  const email = buildNotificationEmail({
    title: rendered.title,
    description: rendered.description,
    url: `https://genera.ejemplo.test${platformPath(rendered.relatedUrl)}`,
  });
  return [
    rendered.title, rendered.description, rendered.relatedUrl,
    entry.defaultTitle(payload as any), entry.defaultDescription(payload as any), email.subject, email.html,
  ].join('\n');
}

describe('the words, per event and recipient (PRD 10 rows 4 to 11, 17 and 21)', () => {
  it.each(Object.keys(PAYLOADS) as Form[])('%s', (form) => {
    const rendered = renderDisenoNotice(EVENT_OF[form], PAYLOADS[form]);
    expect(rendered).toEqual(EXPECTED[form]);
    // The stored course name never shows; no digit but the allowed payload values; no level, score or «undefined».
    let rest = `${rendered!.title} ${rendered!.description}`;
    expect(rest).not.toContain(STORED);
    for (const allowed of ALLOWED_TEXT) rest = rest.split(allowed).join('');
    expect(rest).not.toMatch(/\d/);
    expect(rest).not.toMatch(/nivel|puntaje|undefined|null|NaN|\[object/i);
    // The ledger keeps a title of at most 255 characters and a description of at most 4000.
    expect(rendered!.title.length).toBeLessThanOrEqual(255);
    expect(rendered!.description.length).toBeLessThanOrEqual(4000);
  });

  it('the titles PRD 10 gives are word for word', () => {
    const title = (form: Form) => renderDisenoNotice(EVENT_OF[form], PAYLOADS[form])!.title;
    expect(title('e4Added')).toBe('Marta Ríos te sumó al Diseño 2027 del 5° A');
    expect(title('e4Removed')).toBe('Ya no participas en el Diseño 2027 del 5° A');
    expect(title('e5PromesaACargo')).toBe('Irene Soto comentó una promesa del 5° A');
    expect(title('e6Contraparte')).toBe('Marta Ríos te propone una promesa');
    expect(title('e7Provider')).toBe('Marta Ríos necesita algo de ti para cumplir una promesa');
    expect(title('e8Si')).toBe('Raúl Pinto respondió a tu condición: Cuenta conmigo');
    expect(title('e8No')).toBe('Raúl Pinto respondió a tu condición: No puedo');
    expect(title('e9Realizador')).toBe('Lucía Mena te devolvió tu promesa con un comentario');
    expect(title('e10Realizador')).toBe('Tu promesa quedó hecha');
    expect(title('e10Audience')).toBe('Marta Ríos hizo una promesa para el 5° A');
    expect(title('e11One')).toBe('Una promesa espera tu respuesta desde hace 12 días');
    expect(title('e17Audience')).toBe('Marta Ríos revocó a tiempo una promesa');
    expect(title('e21AssignedRealizador')).toBe('Tu contraparte es Lucía Mena');
    expect(title('e21Waiting')).toBe('Marta Ríos necesita una contraparte para sus promesas');
  });

  it('a school vía reads «la vía»; a course name the rule does not know stays as stored', () => {
    const via = { subject_label: 'Liderazgo', subject_kind: 'via' };
    expect(renderDisenoNotice('diseno_colaborador', { ...PAYLOADS.e4Added, ...via, actor_name: 'Ana Fuentes' })!.title).toBe(
      'Ana Fuentes te sumó al Diseño 2027 de la vía Liderazgo'
    );
    expect(renderDisenoNotice('diseno_promesa_hecha', { ...PAYLOADS.e10Audience, ...via, realizador_name: 'Ana Fuentes' })!.title).toBe(
      'Ana Fuentes hizo una promesa para la vía Liderazgo'
    );
    expect(renderDisenoNotice('diseno_contraparte', { ...PAYLOADS.e21AssignedContraparte, subject_labels: ['Liderazgo'] })!.description).toContain(
      'para sus promesas 2027 de la vía Liderazgo en'
    );
    expect(renderDisenoNotice('diseno_promesa_hecha', { ...PAYLOADS.e10Audience, subject_label: 'TALLER DE ARTE' })!.title).toBe(
      'Marta Ríos hizo una promesa para el TALLER DE ARTE'
    );
    expect(renderDisenoNotice('diseno_promesa_hecha', { ...PAYLOADS.e10Audience, subject_label: '1 MEDIO B' })!.title).toBe(
      'Marta Ríos hizo una promesa para el 1° Medio B'
    );
  });

  it('event 21 names up to three of the person\'s courses and counts the rest', () => {
    const labels = (subject_labels: unknown) =>
      renderDisenoNotice('diseno_contraparte', { ...PAYLOADS.e21AssignedRealizador, subject_labels })!.description;
    expect(labels(['5 BASICO A', '6 BASICO B'])).toContain('tus promesas 2027 del 5° A y del 6° B en');
    expect(labels(['5 BASICO A', '6 BASICO B', 'Liderazgo'])).toContain('del 5° A, del 6° B y de la vía Liderazgo en');
    expect(labels(['1 BASICO A', '2 BASICO A', '3 BASICO A', '4 BASICO A', '5 BASICO A'])).toContain(
      'del 1° A, del 2° A, del 3° A y 2 más en'
    );
    expect(labels([])).toContain('para tus promesas 2027 en Colegio Los Aromos');
  });

  it('the reminder digest lists at most the items its payload holds, counts the rest, and always opens the home', () => {
    const items = Array.from({ length: 15 }, (_, i) => ({
      subject_label: STORED, realizador_name: `Persona ${String.fromCharCode(65 + i)}`, as: 'provider', days: 5 + i,
      path: `/diseno/promesas/${P}`,
    }));
    const rendered = renderDisenoNotice('diseno_recordatorios', { count: 40, items, path: `/diseno/promesas/${P}` })!;
    expect(rendered.title).toBe('40 promesas esperan tu respuesta');
    expect((rendered.description.match(/la promesa de Persona/g) ?? []).length).toBe(15);
    expect(rendered.description).toContain('; y 25 promesas más. Entra a Diseño 2027 para responder.');
    expect(rendered.relatedUrl).toBe('/diseno');
    // More than the 15 the database writes are never listed.
    const sixteen = [...items, { ...items[0], realizador_name: 'Persona Dieciseis' }];
    expect(renderDisenoNotice('diseno_recordatorios', { count: 16, items: sixteen, path: '/diseno' })!.description).not.toContain(
      'Dieciseis'
    );
    // Very long names: the description stays within what the ledger keeps.
    const long = items.map((it) => ({ ...it, realizador_name: 'N'.repeat(400), subject_label: 'L'.repeat(400) }));
    const cut = renderDisenoNotice('diseno_recordatorios', { count: 15, items: long, path: '/diseno' })!;
    expect(cut.description.length).toBeLessThanOrEqual(4000);
    expect(cut.description).toMatch(/promesas? más\. Entra a Diseño 2027 para responder\.$/);
  });

  it('a title stays within what the ledger keeps, whatever the names', () => {
    const rendered = renderDisenoNotice('diseno_colaborador', {
      ...PAYLOADS.e4Added, actor_name: 'N'.repeat(400), subject_label: 'L'.repeat(400),
    })!;
    expect(rendered.title.length).toBeLessThanOrEqual(255);
  });
});

describe('S22: no level, score, comment, registro, legado or promesa text in any form (canaries in every other field)', () => {
  /** Fields no notice may show, added to every payload; none of them chooses the form. */
  const FORBIDDEN = [
    'level', 'nivel', 'nivel_actual', 'nivel_meta', 'score', 'puntaje', 'body', 'text', 'texto', 'comment',
    'comentario', 'answer_comment', 'reason', 'motivo', 'registro', 'registro_text', 'legado', 'legado_text',
    'informe_title', 'title', 'titulo', 'description', 'descripcion', 'practica_name', 'evidencia', 'hito',
    'condicion_texto', 'email', 'recipient_email', 'promesa_id', 'diseno_id', 'comment_id', 'school_id', 'person_id',
    'recipient_id', 'url', 'link',
  ];
  /** Each form's own keys the words do not show. */
  const UNSHOWN: Partial<Record<Form, string[]>> = {
    e4Added: [], e4Removed: [],
    e6Contraparte: ['actor_name'], e6Collaborator: ['actor_name'], e7Provider: ['actor_name'],
    e8Si: ['realizador_name', 'actor_name'], e8No: ['realizador_name', 'actor_name'],
    e9Realizador: ['realizador_name'], e10Realizador: ['realizador_name', 'actor_name'],
    e10Audience: ['actor_name'], e10Collaborator: ['actor_name'],
    e17Contraparte: ['actor_name'], e17Provider: ['actor_name'], e17Audience: ['actor_name'], e17Collaborator: ['actor_name'],
    e21AssignedRealizador: ['realizador_name'], e21AssignedContraparte: ['contraparte_name'],
    e21EndedContraparte: ['contraparte_name'], e21EndedRealizador: ['realizador_name'],
    e21Waiting: ['contraparte_name'],
  };

  it.each(Object.keys(PAYLOADS) as Form[])('%s', (form) => {
    const event = EVENT_OF[form];
    const clean = PAYLOADS[form] as Record<string, unknown>;
    const canaried: Record<string, unknown> = { ...clean };
    for (const field of [...FORBIDDEN, ...(UNSHOWN[form] ?? [])]) canaried[field] = `Canario ${field} QX7Z`;
    if (Array.isArray(clean.items)) {
      canaried.items = (clean.items as Array<Record<string, unknown>>).map((item) => {
        const out: Record<string, unknown> = { ...item, path: 'Canario path QX7Z' };
        for (const field of FORBIDDEN) out[field] = `Canario ${field} QX7Z`;
        return out;
      });
    }
    expect(renderDisenoNotice(event, canaried)).toEqual(renderDisenoNotice(event, clean));
    expect(everyRenderedForm(event, canaried)).not.toMatch(/canario|QX7Z/i);
  });

  /** Valid, distinctive numbers in the numeric fields no form may show (the round, a level, a score, an id). */
  it.each(Object.keys(PAYLOADS) as Form[])('%s, numeric canaries', (form) => {
    const event = EVENT_OF[form];
    const clean = PAYLOADS[form] as Record<string, unknown>;
    const numbers: Record<string, number> = { round: 7319, level: 6143, nivel: 5927, score: 8641, puntaje: 9358, school_id: 37591 };
    for (const as of ['numbers', 'digit strings'] as const) {
      const canaried: Record<string, unknown> = { ...clean };
      for (const [field, value] of Object.entries(numbers)) canaried[field] = as === 'numbers' ? value : String(value);
      expect(renderDisenoNotice(event, canaried)).toEqual(renderDisenoNotice(event, clean));
      const text = everyRenderedForm(event, canaried);
      for (const [field, value] of Object.entries(numbers)) expect(text, `${form}: ${field}`).not.toContain(String(value));
    }
  });
});

describe('malformed payloads give a calm general form, never «undefined», never a broken address, never a throw', () => {
  const forms: Array<[string, unknown]> = [];
  for (const event of DISENO_RELEASE_3_EVENTS) {
    forms.push([event, undefined], [event, null], [event, 'texto'], [event, []], [event, {}], [event, 42]);
  }
  const specific: Record<string, unknown[]> = {
    diseno_colaborador: [{ change: 'otro' }, { change: 42, path: '/admin' }, { ...PAYLOADS.e4Added, actor_name: null }, { ...PAYLOADS.e4Added, subject_label: '  ' }],
    diseno_comentario: [{ thread: 42 }, { thread: 'otro', to: 'thread' }, { ...PAYLOADS.e5PromesaThread, actor_name: null }, { ...PAYLOADS.e5CursoACargo, actor_name: [] }],
    diseno_promesa_propuesta: [{ to: 'nadie' }, { ...PAYLOADS.e6Contraparte, realizador_name: null }, { ...PAYLOADS.e6Collaborator, realizador_name: 7 }],
    diseno_condicion_pedida: [{ to: 'provider' }, { ...PAYLOADS.e7Provider, realizador_name: '' }],
    diseno_condicion_respondida: [{ answer: 'quizas' }, { ...PAYLOADS.e8Si, provider_name: null }, { ...PAYLOADS.e8No, answer: null }],
    diseno_promesa_devuelta: [{ to: 'otro' }, { ...PAYLOADS.e9Realizador, actor_name: null }, { ...PAYLOADS.e9Collaborator, actor_name: null, realizador_name: null }],
    diseno_promesa_hecha: [{ to: 'realizador' }, { ...PAYLOADS.e10Audience, realizador_name: null }],
    diseno_recordatorios: [
      { items: 'no es lista' }, { items: [null, 5, 'x', [], { days: -3 }, { days: 1.5, as: 'otro' }] }, { count: 'muchos' },
      { count: -4, items: [] }, { count: 1, items: [{ days: 1 }] }, { count: 3 },
    ],
    diseno_promesa_revocada: [{ to: 'contraparte' }, { ...PAYLOADS.e17Provider, realizador_name: null }],
    diseno_contraparte: [
      { kind: 'raro' }, { kind: 'assigned', to: 'otro' }, { kind: 'ended' }, { kind: 'waiting' },
      { ...PAYLOADS.e21AssignedRealizador, contraparte_name: null, subject_labels: 'x', year: 'dos mil' },
      { ...PAYLOADS.e21EndedRealizador, contraparte_name: null, year: 1999 },
      { ...PAYLOADS.e21AssignedContraparte, realizador_name: null, subject_labels: [null, 4] },
    ],
  };
  for (const [event, payloads] of Object.entries(specific)) for (const p of payloads) forms.push([event, p]);

  it.each(forms)('%s with %j', (event, payload) => {
    const rendered = renderDisenoNotice(event, payload);
    expect(rendered).not.toBeNull();
    expect(JSON.stringify(rendered)).not.toMatch(/undefined|null|NaN|\[object/);
    expect(rendered!.title.length).toBeGreaterThan(5);
    expect(rendered!.description.length).toBeGreaterThan(20);
    expect(['/diseno', `/diseno/${D}`, `/diseno/promesas/${P}`]).toContain(rendered!.relatedUrl);
  });

  it('the general forms read as sentences', () => {
    expect(renderDisenoNotice('diseno_colaborador', {})).toEqual({
      title: 'Cambió tu participación en el Diseño 2027',
      description: 'Hubo un cambio en tu participación en el Diseño 2027 en tu colegio: entra a Diseño 2027 para verlo.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_comentario', {})).toEqual({
      title: 'Hay un comentario nuevo en el Diseño 2027',
      description: 'Se escribió un comentario en el Diseño 2027 en tu colegio: puedes leerlo en Diseño 2027.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_promesa_propuesta', {})!.title).toBe('Hay una promesa propuesta');
    expect(renderDisenoNotice('diseno_condicion_pedida', {})!.title).toBe('Una promesa necesita algo de ti');
    expect(renderDisenoNotice('diseno_condicion_respondida', {})!.title).toBe('Respondieron a tu condición');
    expect(renderDisenoNotice('diseno_promesa_devuelta', {})!.title).toBe('Se devolvió una promesa');
    expect(renderDisenoNotice('diseno_promesa_hecha', {})!.title).toBe('Hay una promesa nueva');
    expect(renderDisenoNotice('diseno_recordatorios', {})).toEqual({
      title: 'Una promesa espera tu respuesta',
      description: 'Una promesa espera tu respuesta: entra a Diseño 2027 para responder.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_promesa_revocada', {})!.title).toBe('Se revocó a tiempo una promesa');
    expect(renderDisenoNotice('diseno_contraparte', {})).toEqual({
      title: 'Hubo un cambio de contraparte en Diseño 2027',
      description: 'Hubo un cambio en las contrapartes de Diseño 2027 en tu colegio: puedes verlo en Diseño 2027.',
      relatedUrl: '/diseno',
    });
  });

  it('a removed collaborator and an ended contraparte are always sent to the home, whatever the payload says', () => {
    expect(renderDisenoNotice('diseno_colaborador', { ...PAYLOADS.e4Removed, path: `/diseno/${D}` })!.relatedUrl).toBe('/diseno');
    expect(renderDisenoNotice('diseno_contraparte', { ...PAYLOADS.e21EndedContraparte, path: `/diseno/${D}` })!.relatedUrl).toBe('/diseno');
  });

  it('a payload key from the prototype chain is not read', () => {
    const payload = Object.create({ actor_name: 'Heredado', realizador_name: 'Heredado', change: 'added', kind: 'assigned', to: 'realizador' });
    for (const event of DISENO_RELEASE_3_EVENTS) {
      expect(JSON.stringify(renderDisenoNotice(event, payload))).not.toContain('Heredado');
    }
    expect(renderDisenoNotice('diseno_colaborador', payload)!.title).toBe('Cambió tu participación en el Diseño 2027');
  });
});

describe('noticePath: exactly the addresses the database writes', () => {
  it.each(['/diseno', '/diseno/legados', `/diseno/${D}`, `/diseno/promesas/${P}`])('accepts %s', (path) => {
    expect(noticePath(path)).toBe(path);
  });

  it.each([
    `/diseno/promesas/${P.toUpperCase()}`, `/diseno/promesas/${P}/`, `/diseno/promesas/${P}/editar`, `/diseno/promesas/${P}?x=1`,
    `/diseno/promesas/${P}#a`, '/diseno/promesas/', '/diseno/promesas', '/diseno/promesas/no-es-uuid', `/diseno/promesas//${P}`,
    `/diseno/${D}?vista=ruta`, `/diseno/${D}/extra`, '/diseno/comunidad', '/diseno/colegio', '/diseno/../admin',
    `//otro.ejemplo.test/diseno/promesas/${P}`, `https://otro.ejemplo.test/diseno/promesas/${P}`, 'javascript:alert(1)',
    '/admin', ' /diseno', '', 42, null, undefined, [`/diseno/promesas/${P}`],
  ])('refuses %j and gives the home', (path) => {
    expect(noticePath(path)).toBe('/diseno');
    expect(renderDisenoNotice('diseno_promesa_hecha', { ...PAYLOADS.e10Audience, path })!.relatedUrl).toBe('/diseno');
    expect(renderDisenoNotice('diseno_comentario', { ...PAYLOADS.e5CursoACargo, path })!.relatedUrl).toBe('/diseno');
  });

  it('release 2\'s events keep their addresses', () => {
    expect(renderDisenoNotice('diseno_legado_entregado', { from_names: ['Tomás Vera'], path: `/diseno/${D}` })!.relatedUrl).toBe(`/diseno/${D}?vista=legado`);
    expect(renderDisenoNotice('diseno_sin_legado', { a_cargo_name: 'Marta Ríos', path: '/diseno/legados' })!.relatedUrl).toBe('/diseno/legados');
  });
});

describe('hostile names, course labels and school names through the real email shell', () => {
  const NAME = 'Ana "<script>alert(1)</script>" & </a> Ríos';
  const LABEL = '5° A "<script>x()</script>" & </a>';
  const SCHOOL_HOSTILE = 'Colegio "<script>y()</script>" & </a> Inventado';
  const HOSTILE: Record<string, unknown> = {
    subject_label: LABEL, school_name: SCHOOL_HOSTILE, actor_name: NAME, realizador_name: NAME, provider_name: NAME,
    contraparte_name: NAME, subject_labels: [LABEL],
  };
  function hostile(payload: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = { ...payload };
    for (const [key, value] of Object.entries(HOSTILE)) if (key in payload) out[key] = value;
    if (Array.isArray(payload.items)) {
      out.items = (payload.items as Array<Record<string, unknown>>).map((it) => ({ ...it, subject_label: LABEL, realizador_name: NAME }));
    }
    return out;
  }
  function email(event: string, payload: Record<string, unknown>) {
    const rendered = renderDisenoNotice(event, payload)!;
    return buildNotificationEmail({ title: rendered.title, description: rendered.description, url: `${getAppBaseUrl()}${platformPath(rendered.relatedUrl)}` });
  }
  const tags = (html: string) => html.match(/<\/?[a-z][a-z0-9]*/gi) ?? [];

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.ejemplo.test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(Object.keys(PAYLOADS) as Form[])('%s', (form) => {
    const event = EVENT_OF[form];
    const payload = PAYLOADS[form] as Record<string, unknown>;
    const plain = email(event, payload);
    const attacked = email(event, hostile(payload));
    expect(attacked.html).toContain('&lt;script&gt;');
    expect(attacked.html).not.toMatch(/<script/i);
    expect(tags(attacked.html)).toEqual(tags(plain.html));
    expect(attacked.html).toContain(`href="https://genera.ejemplo.test${renderDisenoNotice(event, payload)!.relatedUrl}"`);
    expect(attacked.subject).not.toMatch(/[\r\n]/);
    expect(attacked.subject).toBe(renderDisenoNotice(event, hostile(payload))!.title);
  });

  it('control and direction characters never reach a form', () => {
    const rendered = renderDisenoNotice('diseno_promesa_propuesta', {
      ...PAYLOADS.e6Contraparte, realizador_name: 'Marta\u0000\nRíos‮', school_name: 'Colegio\r\nInventado',
    })!;
    expect(rendered.title).toBe('Marta Ríos te propone una promesa');
    expect(rendered.description).not.toMatch(/[\u0000-\u001f‪-‮]/);
  });
});

describe('the known list, the registry and the catalog', () => {
  it('the dispatcher claims release 1, 2 and 3 types, exactly, then release 4\'s (events-r4.test.ts)', () => {
    expect(DISENO_KNOWN_EVENT_TYPES).toEqual(['diseno_activado', ...DISENO_RELEASE_2_EVENTS, ...DISENO_RELEASE_3_EVENTS, ...DISENO_RELEASE_4_EVENTS]);
    expect(DISENO_RELEASE_3_EVENTS).toEqual([
      'diseno_colaborador', 'diseno_comentario', 'diseno_promesa_propuesta', 'diseno_condicion_pedida',
      'diseno_condicion_respondida', 'diseno_promesa_devuelta', 'diseno_promesa_hecha', 'diseno_recordatorios',
      'diseno_promesa_revocada', 'diseno_contraparte',
    ]);
  });

  it('every release 3 type is a type the committed migrations write', () => {
    const dir = join(process.cwd(), 'supabase/migrations');
    const sql = [
      '20261213100100_diseno_contrapartes.sql',
      '20261213100200_diseno_promesas.sql',
      '20261213100300_diseno_collaborators_comments.sql',
    ].map((file) => readFileSync(join(dir, file), 'utf8')).join('\n');
    for (const type of DISENO_RELEASE_3_EVENTS) expect(sql, type).toContain(`'${type}'`);
  });

  it.each(DISENO_RELEASE_3_EVENTS)('%s: assignments, immediate, not mandatory, the ledger\'s audience, never the outbox worker\'s', (event) => {
    expect(NOTIFICATION_CATALOG[event]).toMatchObject({
      category: 'assignments',
      audience: 'diseno_ledger',
      emailDefault: 'immediate',
      mandatory: false,
      templates: 'registry',
      fallbackUrl: '/diseno',
    });
    expect('source' in NOTIFICATION_CATALOG[event]).toBe(false);
    expect(resolveNotificationSource(event, PAYLOADS.e10Audience)).toEqual({ status: 'unsupported', code: 'event_unsupported' });
    expect(buildNotificationUrl(event, {})).toBe('/diseno');
    expect(NOTIFICATION_EVENTS[event]).toMatchObject({ defaultUrl: '/diseno', category: 'assignments' });
  });

  it('the registry shows the same words as the dispatcher', () => {
    for (const form of Object.keys(PAYLOADS) as Form[]) {
      const event = EVENT_OF[form];
      const rendered = renderDisenoNotice(event, PAYLOADS[form])!;
      expect(NOTIFICATION_EVENTS[event].defaultTitle(PAYLOADS[form] as any)).toBe(rendered.title);
      expect(NOTIFICATION_EVENTS[event].defaultDescription(PAYLOADS[form] as any)).toBe(rendered.description);
    }
  });
});
