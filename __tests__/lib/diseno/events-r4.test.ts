// @vitest-environment node
/**
 * Diseño 2027, release 4: events 13, 14, 15, 16, 19, 20 and 22, and the reminder digest (event 11) widened to the
 * items of reminders 12 and 18 (PRD 10: one email per person per day). Their words for each kind of recipient, chosen
 * from the payload as the R4 contract (section 6) says the release 4 migrations write it; no level, score, promesa,
 * hito, avance, reclamo, reparación, reconocimiento, registro or legado text in any form (S22); malformed payloads;
 * the dispatcher's known list; the registry and the catalog. Invented people, schools and ids only (SCENARIOS.md).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_CATALOG, buildNotificationUrl, resolveNotificationSource } from '../../../lib/notifications/catalog';
import { NOTIFICATION_EVENTS } from '../../../lib/notificationEvents';
import { DISENO_RELEASE_4_EVENTS, PLATFORM_START_PATH, fechaText, renderDisenoNotice } from '../../../lib/diseno/notices/render';
import { DISENO_KNOWN_EVENT_TYPES } from '../../../lib/diseno/notices/dispatch';
import { buildNotificationEmail, platformPath } from '../../../lib/email/notifications';
import { getAppBaseUrl } from '../../../lib/utils/app-url';

const SCHOOL = 'Colegio Los Aromos';
const D = '11111111-2222-4333-8444-555555555555';
const P = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const P2 = 'abababab-cdcd-4efe-8a8a-bcbcbcbcbcbc';
const STORED = '5 BASICO A';
const PROMESA_PATH = `/diseno/promesas/${P}`;

/** diseno_promesa_payload (release 3): the base of events 13, 14, 15, 16, 19 and 20. */
const promesa = (actor: string) => ({
  subject_label: STORED,
  subject_kind: 'course',
  school_name: SCHOOL,
  realizador_name: 'Marta Ríos',
  actor_name: actor,
  path: PROMESA_PATH,
});
/** diseno_people_payload (release 3) plus the keys of event 22. */
const cargo = (to: string, path: string) => ({
  subject_label: STORED, subject_kind: 'course', school_name: SCHOOL, actor_name: 'Ana Fuentes', to,
  new_name: 'Elena Paz', earlier_name: 'Marta Ríos', path,
});
/** One item of reminder 12 or 18 as the R4 sweep writes it (contract section 6). */
const r = (reminder_no: number, as: string, when: string, fecha: string, extra: Record<string, unknown> = {}) => ({
  subject_label: STORED, realizador_name: 'Marta Ríos', as, reminder_no, when, fecha, path: PROMESA_PATH, ...extra,
});
const r11 = { subject_label: '6 BASICO B', realizador_name: 'Elena Paz', as: 'contraparte', days: 12, path: `/diseno/promesas/${P2}` };

const PAYLOADS = {
  e13Declarado: { ...promesa('Marta Ríos'), to: 'contraparte', kind: 'declarado' },
  e13ReconocidoRealizador: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'reconocido' },
  e13ReconocidoAudience: { ...promesa('Lucía Mena'), to: 'audience', kind: 'reconocido' },
  e13Devuelto: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'devuelto' },
  e14Contraparte: { ...promesa('Marta Ríos'), to: 'contraparte' },
  e14Collaborator: { ...promesa('Marta Ríos'), to: 'collaborator' },
  e15Provider: { ...promesa('Marta Ríos'), to: 'provider' },
  e15Contraparte: { ...promesa('Marta Ríos'), to: 'contraparte' },
  e16Propuesta: { ...promesa('Marta Ríos'), to: 'contraparte', kind: 'propuesta' },
  e16Aceptada: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'respuesta', answer: 'aceptada' },
  e16Rechazada: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'respuesta', answer: 'rechazada' },
  e16NoPuedo: { ...promesa('Raúl Pinto'), to: 'realizador', kind: 'respuesta', answer: 'no_puedo' },
  e19Declarado: { ...promesa('Marta Ríos'), to: 'contraparte', kind: 'declarado' },
  e19SatisfaccionRealizador: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'satisfaccion' },
  e19SatisfaccionAudience: { ...promesa('Lucía Mena'), to: 'audience', kind: 'satisfaccion' },
  e20Reclamo: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'reclamo' },
  e20Reparacion: { ...promesa('Marta Ríos'), to: 'contraparte', kind: 'reparacion' },
  e20Aceptada: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'respuesta', answer: 'aceptada' },
  e20Devuelta: { ...promesa('Lucía Mena'), to: 'realizador', kind: 'respuesta', answer: 'devuelta' },
  e22Nueva: cargo('nueva', `/diseno/${D}`),
  e22Anterior: cargo('anterior', '/diseno'),
  e22Contraparte: cargo('contraparte', `/diseno/${D}`),
  e22Collaborator: cargo('collaborator', `/diseno/${D}`),
  r12Coming: { count: 1, items: [r(12, 'realizador', 'm7', '2027-06-15')], path: '/diseno' },
  r12PassedRealizador: { count: 1, items: [r(12, 'realizador', '0', '2027-06-15')], path: '/diseno' },
  r12PassedContraparte: { count: 1, items: [r(12, 'contraparte', '0', '2027-06-15')], path: '/diseno' },
  r18Coming30: { count: 1, items: [r(18, 'realizador', 'm30', '2027-11-30')], path: '/diseno' },
  r18Coming7: { count: 1, items: [r(18, 'realizador', 'm7', '2027-11-30')], path: '/diseno' },
  r18PassedRealizador: { count: 1, items: [r(18, 'realizador', '0', '2027-11-30')], path: '/diseno' },
  r18PassedContraparte: { count: 1, items: [r(18, 'contraparte', '0', '2027-11-30')], path: '/diseno' },
  digestMixed: {
    count: 6,
    items: [
      { ...r11, reminder_no: 11 },
      r(12, 'realizador', 'm7', '2027-06-15'),
      r(18, 'contraparte', '0', '2027-11-30', { realizador_name: 'Tomás Vera', subject_label: '6 BASICO B' }),
      r(18, 'realizador', 'm30', '2027-11-30'),
    ],
    path: '/diseno',
  },
};
type Form = keyof typeof PAYLOADS;

const EVENT_OF = (form: Form): string => {
  if (form.startsWith('e13')) return 'diseno_hito';
  if (form.startsWith('e14')) return 'diseno_avance';
  if (form.startsWith('e15')) return 'diseno_condicion_alerta';
  if (form.startsWith('e16')) return 'diseno_renegociacion';
  if (form.startsWith('e19')) return 'diseno_cumplimiento';
  if (form.startsWith('e20')) return 'diseno_reclamo';
  if (form.startsWith('e22')) return 'diseno_cambio_a_cargo';
  return 'diseno_recordatorios';
};

const EXPECTED: Record<Form, { title: string; description: string; relatedUrl: string }> = {
  e13Declarado: {
    title: 'Marta Ríos declaró cumplido un hito',
    description: 'Marta Ríos declaró cumplido un hito de su promesa para el 5° A en Colegio Los Aromos, con su evidencia: revísala y declara tu satisfacción con un reconocimiento, o devuélvelo con un comentario.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e13ReconocidoRealizador: {
    title: 'Lucía Mena reconoció tu hito',
    description: 'Lucía Mena declaró su satisfacción con un hito de tu promesa para el 5° A en Colegio Los Aromos: el hito quedó «Cerrado» y puedes leer su reconocimiento en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e13ReconocidoAudience: {
    title: 'Lucía Mena reconoció un hito de Marta Ríos',
    description: 'Un hito de la promesa de Marta Ríos para el 5° A en Colegio Los Aromos quedó «Cerrado» con un reconocimiento: puedes verlo en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e13Devuelto: {
    title: 'Lucía Mena te devolvió un hito con un comentario',
    description: 'Lucía Mena te devolvió con un comentario un hito de tu promesa para el 5° A en Colegio Los Aromos: léelo, completa lo que haga falta y vuelve a declararlo.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e14Contraparte: {
    title: 'Marta Ríos dio cuenta de un avance',
    description: 'Marta Ríos dio cuenta de un avance en su promesa para el 5° A en Colegio Los Aromos: puedes leerlo y responderle en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e14Collaborator: {
    title: 'Marta Ríos dio cuenta de un avance',
    description: 'Marta Ríos dio cuenta de un avance en su promesa para el 5° A en Colegio Los Aromos: puedes leerlo en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e15Provider: {
    title: 'Marta Ríos avisa que una condición no se está cumpliendo',
    description: 'Marta Ríos avisa que una condición de su promesa para el 5° A en Colegio Los Aromos, en la que te nombró, no se está cumpliendo: léela y responde si ya quedó resuelta.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e15Contraparte: {
    title: 'Marta Ríos avisa que una condición no se está cumpliendo',
    description: 'Marta Ríos avisa que una condición de su promesa para el 5° A en Colegio Los Aromos, de la que eres contraparte, no se está cumpliendo: puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e16Propuesta: {
    title: 'Marta Ríos te propone renegociar una promesa',
    description: 'Marta Ríos propone renegociar su promesa para el 5° A en Colegio Los Aromos con nuevos términos, y explica por qué: léelos y acéptalos, o recházalos con un comentario. Mientras tanto siguen valiendo los términos acordados.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e16Aceptada: {
    title: 'Lucía Mena respondió a tu renegociación',
    description: 'Lucía Mena aceptó la renegociación de tu promesa para el 5° A en Colegio Los Aromos: los nuevos términos valen en cuanto cada condición nueva o cambiada tenga «Cuenta conmigo». Puedes ver en qué va en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e16Rechazada: {
    title: 'Lucía Mena respondió a tu renegociación',
    description: 'Lucía Mena rechazó con un comentario la renegociación de tu promesa para el 5° A en Colegio Los Aromos: siguen valiendo los términos acordados. Puedes leer su comentario en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e16NoPuedo: {
    title: 'Raúl Pinto respondió a tu renegociación',
    description: 'Raúl Pinto respondió «No puedo» a una condición de la renegociación de tu promesa para el 5° A en Colegio Los Aromos: la renegociación terminó y siguen valiendo los términos acordados.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e19Declarado: {
    title: 'Marta Ríos declaró cumplida su promesa',
    description: 'Marta Ríos declaró cumplida su promesa para el 5° A en Colegio Los Aromos, con su evidencia y su material de legado: revísala y declara tu satisfacción con un reconocimiento, o abre un reclamo si hay diferencia entre lo prometido y lo recibido.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e19SatisfaccionRealizador: {
    title: 'Lucía Mena declaró su satisfacción con tu promesa',
    description: 'Lucía Mena declaró su satisfacción con tu promesa para el 5° A en Colegio Los Aromos: tu promesa quedó «Cumplida» y puedes leer su reconocimiento en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e19SatisfaccionAudience: {
    title: 'Lucía Mena declaró su satisfacción con la promesa de Marta Ríos',
    description: 'La promesa de Marta Ríos para el 5° A en Colegio Los Aromos quedó «Cumplida»: puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e20Reclamo: {
    title: 'Lucía Mena abrió un reclamo sobre tu promesa',
    description: 'Lucía Mena abrió un reclamo sobre tu promesa para el 5° A en Colegio Los Aromos. Un reclamo no es una culpa: dice la diferencia entre lo prometido y lo recibido. Léelo y propón una reparación.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e20Reparacion: {
    title: 'Marta Ríos te propone una reparación',
    description: 'Marta Ríos responde con una reparación al reclamo que abriste sobre su promesa para el 5° A en Colegio Los Aromos: léela y acéptala, o devuélvela con un comentario.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e20Aceptada: {
    title: 'Lucía Mena respondió a tu reparación',
    description: 'Lucía Mena aceptó tu reparación de la promesa para el 5° A en Colegio Los Aromos: la promesa quedó «Cerrada con reparación» y puedes verla en Diseño 2027.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e20Devuelta: {
    title: 'Lucía Mena respondió a tu reparación',
    description: 'Lucía Mena te devolvió con un comentario tu reparación de la promesa para el 5° A en Colegio Los Aromos: léelo y propón una reparación nueva.',
    relatedUrl: `/diseno/promesas/${P}`,
  },
  e22Nueva: {
    title: 'Ahora estás a cargo del Diseño 2027 del 5° A',
    description: 'Desde ahora estás a cargo del Diseño 2027 del 5° A en Colegio Los Aromos, en lugar de Marta Ríos: entra a Diseño 2027 para ver su legado, sus personas y sus promesas.',
    relatedUrl: `/diseno/${D}`,
  },
  e22Anterior: {
    title: 'Ya no estás a cargo del Diseño 2027 del 5° A',
    description: 'Desde ahora Elena Paz está a cargo del Diseño 2027 del 5° A en Colegio Los Aromos: la historia de sus promesas guarda con tu nombre lo que hiciste.',
    relatedUrl: '/diseno',
  },
  e22Contraparte: {
    title: 'Elena Paz está ahora a cargo del Diseño 2027 del 5° A',
    description: 'Elena Paz está ahora a cargo del Diseño 2027 del 5° A en Colegio Los Aromos, en lugar de Marta Ríos: como contraparte, puedes ver en Diseño 2027 en qué quedaron sus promesas.',
    relatedUrl: `/diseno/${D}`,
  },
  e22Collaborator: {
    title: 'Elena Paz está ahora a cargo del Diseño 2027 del 5° A',
    description: 'Elena Paz está ahora a cargo del Diseño 2027 del 5° A en Colegio Los Aromos, en lugar de Marta Ríos: puedes verlo en Diseño 2027.',
    relatedUrl: `/diseno/${D}`,
  },
  r12Coming: {
    title: 'Se acerca un hito de tu promesa',
    description: 'Un hito de tu promesa para el 5° A vence el 15 de junio de 2027: si ya lo cumpliste, declara su cumplimiento con la evidencia en Diseño 2027.',
    relatedUrl: '/diseno',
  },
  r12PassedRealizador: {
    title: 'Un hito de tu promesa pasó su fecha',
    description: 'Un hito de tu promesa para el 5° A pasó su fecha, el 15 de junio de 2027: si ya lo cumpliste, declara su cumplimiento con la evidencia; si necesitas otra fecha, propón una renegociación.',
    relatedUrl: '/diseno',
  },
  r12PassedContraparte: {
    title: 'Un hito de la promesa de Marta Ríos pasó su fecha',
    description: 'Un hito de la promesa de Marta Ríos para el 5° A pasó su fecha, el 15 de junio de 2027: puedes verla en Diseño 2027.',
    relatedUrl: '/diseno',
  },
  r18Coming30: {
    title: 'Tu promesa vence el 30 de noviembre de 2027',
    description: 'Tu promesa para el 5° A vence el 30 de noviembre de 2027: cuando la cumplas, declara su cumplimiento con la evidencia y el material de legado en Diseño 2027.',
    relatedUrl: '/diseno',
  },
  r18Coming7: {
    title: 'Tu promesa vence el 30 de noviembre de 2027',
    description: 'Tu promesa para el 5° A vence el 30 de noviembre de 2027: cuando la cumplas, declara su cumplimiento con la evidencia y el material de legado en Diseño 2027.',
    relatedUrl: '/diseno',
  },
  r18PassedRealizador: {
    title: 'Tu promesa pasó su fecha',
    description: 'Tu promesa para el 5° A pasó su fecha, el 30 de noviembre de 2027: si ya la cumpliste, declara su cumplimiento; si necesitas otra fecha, propón una renegociación.',
    relatedUrl: '/diseno',
  },
  r18PassedContraparte: {
    title: 'La promesa de Marta Ríos pasó su fecha',
    description: 'La promesa de Marta Ríos para el 5° A pasó su fecha, el 30 de noviembre de 2027: puedes verla en Diseño 2027.',
    relatedUrl: '/diseno',
  },
  digestMixed: {
    title: 'Tienes 6 recordatorios en Diseño 2027',
    description: 'Tus recordatorios de hoy: la promesa de Elena Paz para el 6° B espera tu respuesta como contraparte desde hace 12 días; un hito de tu promesa para el 5° A vence el 15 de junio de 2027; la promesa de Tomás Vera para el 6° B pasó su fecha, el 30 de noviembre de 2027; tu promesa para el 5° A vence el 30 de noviembre de 2027; y 2 recordatorios más. Entra a Diseño 2027 para verlos.',
    relatedUrl: '/diseno',
  },
};

/** The payload values a form may show; any other digit in a rendered form is a leak. */
const ALLOWED_TEXT = [
  '5° A', '6° B', 'Diseño 2027', '15 de junio de 2027', '30 de noviembre de 2027', '12 días', '6 recordatorios', '2 recordatorios',
  SCHOOL,
];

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

describe('the words, per event and recipient (PRD 10 rows 12 to 16, 18 to 20 and 22)', () => {
  it.each(Object.keys(PAYLOADS) as Form[])('%s', (form) => {
    const rendered = renderDisenoNotice(EVENT_OF(form), PAYLOADS[form]);
    expect(rendered).toEqual(EXPECTED[form]);
    let rest = `${rendered!.title} ${rendered!.description}`;
    expect(rest).not.toContain(STORED);
    for (const allowed of ALLOWED_TEXT) rest = rest.split(allowed).join('');
    expect(rest).not.toMatch(/\d/);
    expect(rest).not.toMatch(/nivel|puntaje|undefined|null|NaN|\[object/i);
    expect(rendered!.title.length).toBeLessThanOrEqual(255);
    expect(rendered!.description.length).toBeLessThanOrEqual(4000);
  });

  it('the titles PRD 10 gives are word for word', () => {
    const title = (form: Form) => renderDisenoNotice(EVENT_OF(form), PAYLOADS[form])!.title;
    expect(title('r12Coming')).toBe('Se acerca un hito de tu promesa');
    expect(title('r12PassedContraparte')).toBe('Un hito de la promesa de Marta Ríos pasó su fecha');
    expect(title('e13Declarado')).toBe('Marta Ríos declaró cumplido un hito');
    expect(title('e13ReconocidoRealizador')).toBe('Lucía Mena reconoció tu hito');
    expect(title('e13Devuelto')).toBe('Lucía Mena te devolvió un hito con un comentario');
    expect(title('e14Contraparte')).toBe('Marta Ríos dio cuenta de un avance');
    expect(title('e15Provider')).toBe('Marta Ríos avisa que una condición no se está cumpliendo');
    expect(title('e16Propuesta')).toBe('Marta Ríos te propone renegociar una promesa');
    expect(title('e16Aceptada')).toBe('Lucía Mena respondió a tu renegociación');
    expect(title('r18Coming30')).toBe('Tu promesa vence el 30 de noviembre de 2027');
    expect(title('r18PassedContraparte')).toBe('La promesa de Marta Ríos pasó su fecha');
    expect(title('e19Declarado')).toBe('Marta Ríos declaró cumplida su promesa');
    expect(title('e19SatisfaccionRealizador')).toBe('Lucía Mena declaró su satisfacción con tu promesa');
    expect(title('e20Reclamo')).toBe('Lucía Mena abrió un reclamo sobre tu promesa');
    expect(title('e20Reparacion')).toBe('Marta Ríos te propone una reparación');
    expect(title('e20Aceptada')).toBe('Lucía Mena respondió a tu reparación');
    expect(title('e22Nueva')).toBe('Ahora estás a cargo del Diseño 2027 del 5° A');
  });

  it('a school vía reads «la vía»', () => {
    const via = { subject_label: 'Liderazgo', subject_kind: 'via' };
    expect(renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS.e22Nueva, ...via })!.title).toBe(
      'Ahora estás a cargo del Diseño 2027 de la vía Liderazgo'
    );
    expect(renderDisenoNotice('diseno_avance', { ...PAYLOADS.e14Collaborator, ...via })!.description).toContain(
      'en su promesa para la vía Liderazgo en'
    );
  });

  it('the earlier person a cargo gets the home, never the diseño, whatever the payload says', () => {
    expect(renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS.e22Anterior, path: `/diseno/${D}` })!.relatedUrl).toBe('/diseno');
    for (const path of [undefined, null, 42, '/admin', '/dashboard/', '/dashboard?x=1', ' /dashboard', 'https://genera.ejemplo.test/dashboard']) {
      expect(renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS.e22Anterior, path })!.relatedUrl).toBe('/diseno');
    }
  });

  it('the earlier person a cargo with nothing of Diseño 2027 left gets the platform\'s start page, with the same words', () => {
    const rendered = renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS.e22Anterior, path: '/dashboard' })!;
    expect(rendered).toEqual({ ...EXPECTED.e22Anterior, relatedUrl: '/dashboard' });
    expect(PLATFORM_START_PATH).toBe('/dashboard');
    expect(platformPath(rendered.relatedUrl)).toBe('/dashboard');
    expect(everyRenderedForm('diseno_cambio_a_cargo', { ...PAYLOADS.e22Anterior, path: '/dashboard' })).toContain(
      'https://genera.ejemplo.test/dashboard'
    );
  });

  it('only the earlier person\'s notice may lead to the start page: every other recipient of event 22 keeps its link', () => {
    for (const form of ['e22Nueva', 'e22Contraparte', 'e22Collaborator'] as const) {
      expect(renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS[form], path: '/dashboard' })!.relatedUrl).toBe('/diseno');
    }
    expect(renderDisenoNotice('diseno_cambio_a_cargo', { ...PAYLOADS.e22Anterior, to: 'otro', path: '/dashboard' })!.relatedUrl).toBe(
      '/diseno'
    );
  });
});

describe('the one reminder email of the day: reminders 11, 12 and 18 together', () => {
  it('reminder 11 alone keeps release 3\'s words exactly', () => {
    const one = { count: 1, items: [{ ...r11, reminder_no: 11 }], path: '/diseno' };
    expect(renderDisenoNotice('diseno_recordatorios', one)).toEqual({
      title: 'Una promesa espera tu respuesta desde hace 12 días',
      description: 'Espera tu respuesta: la promesa de Elena Paz para el 6° B, como contraparte, desde hace 12 días. Entra a Diseño 2027 para responder.',
      relatedUrl: '/diseno',
    });
    // An item without `reminder_no` (release 3's sweep) is an item of reminder 11.
    const { reminder_no: _drop, ...plain } = { ...r11, reminder_no: 11 };
    void _drop;
    expect(renderDisenoNotice('diseno_recordatorios', { count: 1, items: [plain], path: '/diseno' })).toEqual(
      renderDisenoNotice('diseno_recordatorios', one)
    );
  });

  it('each kind is worded as its own: a hito coming due, a promised date coming due, a date passed', () => {
    const text = renderDisenoNotice('diseno_recordatorios', PAYLOADS.digestMixed)!.description;
    expect(text).toContain('espera tu respuesta como contraparte desde hace 12 días');
    expect(text).toContain('un hito de tu promesa para el 5° A vence el 15 de junio de 2027');
    expect(text).toContain('la promesa de Tomás Vera para el 6° B pasó su fecha, el 30 de noviembre de 2027');
    expect(text).toContain('tu promesa para el 5° A vence el 30 de noviembre de 2027');
  });

  it('a hito\'s name, the promesa\'s text and the item\'s own path never show', () => {
    const items = PAYLOADS.digestMixed.items.map((it) => ({
      ...it, hito_nombre: 'Canario hito QX7Z', nombre: 'Canario nombre QX7Z', texto: 'Canario texto QX7Z', practica_name: 'Canario practica QX7Z',
      nivel_prometido: 'Canario nivel QX7Z', evidencia: 'Canario evidencia QX7Z', path: 'Canario path QX7Z', terms_id: 'Canario terms QX7Z',
      hito_key: 'Canario hito_key QX7Z', item_key: 'Canario key QX7Z',
    }));
    const canaried = { ...PAYLOADS.digestMixed, items };
    expect(renderDisenoNotice('diseno_recordatorios', canaried)).toEqual(renderDisenoNotice('diseno_recordatorios', PAYLOADS.digestMixed));
    expect(everyRenderedForm('diseno_recordatorios', canaried)).not.toMatch(/canario|QX7Z/i);
  });

  it('lists at most fifteen items, counts the rest, stays within what the ledger keeps', () => {
    const items = Array.from({ length: 15 }, (_, i) => r(i % 2 ? 12 : 18, 'realizador', 'm7', '2027-06-15', { subject_label: `${i + 1} BASICO A` }));
    const rendered = renderDisenoNotice('diseno_recordatorios', { count: 40, items, path: '/diseno' })!;
    expect(rendered.title).toBe('Tienes 40 recordatorios en Diseño 2027');
    expect((rendered.description.match(/vence el 15 de junio de 2027/g) ?? []).length).toBe(15);
    expect(rendered.description).toContain('; y 25 recordatorios más. Entra a Diseño 2027 para verlos.');
    expect(rendered.relatedUrl).toBe('/diseno');
    const long = items.map((it) => ({ ...it, realizador_name: 'N'.repeat(400), subject_label: 'L'.repeat(400), as: 'contraparte' }));
    const cut = renderDisenoNotice('diseno_recordatorios', { count: 15, items: long, path: '/diseno' })!;
    expect(cut.description.length).toBeLessThanOrEqual(4000);
    expect(cut.title.length).toBeLessThanOrEqual(255);
    expect(cut.description).toMatch(/recordatorios? más\. Entra a Diseño 2027 para verlos\.$/);
  });

  it('an item it does not know is left out; a date it cannot read is not shown', () => {
    const odd = { count: 1, items: [r(13, 'realizador', 'm7', '2027-06-15')], path: '/diseno' };
    expect(renderDisenoNotice('diseno_recordatorios', odd)!.title).toBe('Una promesa espera tu respuesta');
    for (const fecha of ['2027-02-30', '15/06/2027', '2027-6-5', '2027-06-15T00:00:00Z', 20270615, null]) {
      const bad = { count: 1, items: [r(18, 'realizador', 'm7', fecha as any)], path: '/diseno' };
      expect(renderDisenoNotice('diseno_recordatorios', bad)).toEqual({
        title: 'Tu promesa vence pronto',
        description: 'Tu promesa para el 5° A vence pronto: cuando la cumplas, declara su cumplimiento con la evidencia y el material de legado en Diseño 2027.',
        relatedUrl: '/diseno',
      });
    }
    const unknownWhen = { count: 1, items: [r(12, 'otro', 'm99', '2027-06-15')], path: '/diseno' };
    expect(renderDisenoNotice('diseno_recordatorios', unknownWhen)).toEqual({
      title: 'Se acerca un hito de una promesa',
      description: 'Un hito de una promesa para el 5° A tiene una fecha que revisar: puedes verla en Diseño 2027.',
      relatedUrl: '/diseno',
    });
  });

  it('fechaText reads only real calendar dates', () => {
    expect(fechaText('2027-01-01')).toBe('1 de enero de 2027');
    expect(fechaText('2028-02-29')).toBe('29 de febrero de 2028');
    expect(fechaText('2027-02-29')).toBeNull();
    expect(fechaText('2027-13-01')).toBeNull();
    expect(fechaText('1999-12-31')).toBeNull();
  });
});

describe('S22: no level, score, comment, reason or text of a promesa, hito, avance, reclamo or reparación in any form', () => {
  const FORBIDDEN = [
    'level', 'nivel', 'nivel_prometido', 'nivel_alcanzado', 'score', 'puntaje', 'body', 'text', 'texto', 'comment',
    'comentario', 'reason', 'motivo', 'registro', 'legado', 'material_legado', 'evidence_links', 'que_funciono',
    'que_no_funciono', 'que_recomiendo', 'reconocimiento', 'reclamo_texto', 'reparacion_texto', 'answer_text',
    'hito', 'hito_nombre', 'nombre', 'declared_note', 'avance_texto', 'condicion_texto', 'practica_name', 'evidencia',
    'fecha', 'title', 'description', 'email', 'promesa_id', 'diseno_id', 'hito_key', 'terms_id', 'avance_id',
    'condicion_id', 'reclamo_id', 'reparacion_id', 'assignment_id', 'school_id', 'recipient_id', 'url', 'link',
  ];

  it.each((Object.keys(PAYLOADS) as Form[]).filter((f) => !f.startsWith('r') && f !== 'digestMixed'))('%s', (form) => {
    const event = EVENT_OF(form);
    const clean = PAYLOADS[form] as Record<string, unknown>;
    const canaried: Record<string, unknown> = { ...clean };
    for (const field of FORBIDDEN) canaried[field] = `Canario ${field} QX7Z`;
    expect(renderDisenoNotice(event, canaried)).toEqual(renderDisenoNotice(event, clean));
    expect(everyRenderedForm(event, canaried)).not.toMatch(/canario|QX7Z/i);
  });

  it.each(Object.keys(PAYLOADS) as Form[])('%s, numeric canaries', (form) => {
    const event = EVENT_OF(form);
    const clean = PAYLOADS[form] as Record<string, unknown>;
    const numbers: Record<string, number> = { round: 7319, level: 6143, nivel: 5927, nivel_alcanzado: 4813, score: 8641, school_id: 37591 };
    const canaried: Record<string, unknown> = { ...clean };
    for (const [field, value] of Object.entries(numbers)) canaried[field] = value;
    expect(renderDisenoNotice(event, canaried)).toEqual(renderDisenoNotice(event, clean));
    const text = everyRenderedForm(event, canaried);
    for (const value of Object.values(numbers)) expect(text).not.toContain(String(value));
  });
});

describe('malformed payloads give a calm general form, never «undefined», never a broken address, never a throw', () => {
  const forms: Array<[string, unknown]> = [];
  for (const event of DISENO_RELEASE_4_EVENTS) {
    forms.push([event, undefined], [event, null], [event, 'texto'], [event, []], [event, {}], [event, 42]);
    forms.push([event, { kind: 'otro', to: 'otro', answer: 'quizas' }]);
  }
  const specific: Record<string, unknown[]> = {
    diseno_hito: [{ kind: 'declarado' }, { kind: 'reconocido', to: 'realizador' }, { kind: 'reconocido' }, { kind: 'devuelto' }, { ...PAYLOADS.e13Declarado, actor_name: null, realizador_name: null }],
    diseno_avance: [{ to: 'contraparte' }, { ...PAYLOADS.e14Contraparte, actor_name: 7, realizador_name: '' }],
    diseno_condicion_alerta: [{ to: 'provider' }, { to: 'contraparte' }],
    diseno_renegociacion: [{ kind: 'propuesta' }, { kind: 'respuesta' }, { kind: 'respuesta', answer: 'aceptada' }, { kind: 'respuesta', answer: 'no_puedo' }, { kind: 'respuesta', answer: 'rechazada' }],
    diseno_cumplimiento: [{ kind: 'declarado' }, { kind: 'satisfaccion', to: 'realizador' }, { kind: 'satisfaccion' }],
    diseno_reclamo: [{ kind: 'reclamo' }, { kind: 'reparacion' }, { kind: 'respuesta' }, { kind: 'respuesta', answer: 'aceptada' }, { kind: 'respuesta', answer: 'devuelta' }],
    diseno_cambio_a_cargo: [{ to: 'nueva' }, { to: 'anterior' }, { to: 'contraparte' }, { to: 'collaborator' }, { ...PAYLOADS.e22Nueva, earlier_name: null, path: '/admin' }],
    diseno_recordatorios: [
      { count: 1, items: [{ reminder_no: 12 }] }, { count: 1, items: [{ reminder_no: 18, as: 'contraparte' }] },
      { count: 2, items: [{ reminder_no: 18, when: 'm7' }, { reminder_no: 12, when: 0, as: 'realizador' }] },
      { count: 'x', items: [{ reminder_no: '12' }] },
    ],
  };
  for (const [event, payloads] of Object.entries(specific)) for (const p of payloads) forms.push([event, p]);

  it.each(forms)('%s with %j', (event, payload) => {
    const rendered = renderDisenoNotice(event, payload);
    expect(rendered).not.toBeNull();
    expect(JSON.stringify(rendered)).not.toMatch(/undefined|null|NaN|\[object/);
    expect(rendered!.title.length).toBeGreaterThan(5);
    expect(rendered!.description.length).toBeGreaterThan(20);
    expect(['/diseno', `/diseno/${D}`, PROMESA_PATH]).toContain(rendered!.relatedUrl);
  });

  it('a payload key from the prototype chain is not read', () => {
    const payload = Object.create({ actor_name: 'Heredado', realizador_name: 'Heredado', new_name: 'Heredado', kind: 'declarado', to: 'nueva' });
    for (const event of DISENO_RELEASE_4_EVENTS) expect(JSON.stringify(renderDisenoNotice(event, payload))).not.toContain('Heredado');
  });
});

describe('hostile names, course labels and school names through the real email shell', () => {
  const NAME = 'Ana "<script>alert(1)</script>" & </a> Ríos';
  const LABEL = '5° A "<script>x()</script>" & </a>';
  const SCHOOL_HOSTILE = 'Colegio "<script>y()</script>" & </a> Inventado';
  function hostile(payload: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = { ...payload };
    for (const key of ['actor_name', 'realizador_name', 'new_name', 'earlier_name']) if (key in payload) out[key] = NAME;
    if ('subject_label' in payload) out.subject_label = LABEL;
    if ('school_name' in payload) out.school_name = SCHOOL_HOSTILE;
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
    const event = EVENT_OF(form);
    const payload = PAYLOADS[form] as Record<string, unknown>;
    const plain = email(event, payload);
    const attacked = email(event, hostile(payload));
    expect(attacked.html).toContain('&lt;script&gt;');
    expect(attacked.html).not.toMatch(/<script/i);
    expect(tags(attacked.html)).toEqual(tags(plain.html));
    expect(attacked.subject).not.toMatch(/[\r\n]/);
  });
});

describe('the known list, the registry and the catalog', () => {
  it('the dispatcher claims release 4\'s types after release 3\'s, exactly', () => {
    expect(DISENO_RELEASE_4_EVENTS).toEqual([
      'diseno_hito', 'diseno_avance', 'diseno_condicion_alerta', 'diseno_renegociacion', 'diseno_cumplimiento',
      'diseno_reclamo', 'diseno_cambio_a_cargo',
    ]);
    expect(DISENO_KNOWN_EVENT_TYPES.slice(-7)).toEqual([...DISENO_RELEASE_4_EVENTS]);
  });

  it.each(DISENO_RELEASE_4_EVENTS)('%s: assignments, immediate, not mandatory, the ledger\'s audience, never the outbox worker\'s', (event) => {
    expect(NOTIFICATION_CATALOG[event]).toMatchObject({
      category: 'assignments',
      audience: 'diseno_ledger',
      emailDefault: 'immediate',
      mandatory: false,
      templates: 'registry',
      fallbackUrl: '/diseno',
    });
    expect('source' in NOTIFICATION_CATALOG[event]).toBe(false);
    expect(resolveNotificationSource(event, PAYLOADS.e13Declarado)).toEqual({ status: 'unsupported', code: 'event_unsupported' });
    expect(buildNotificationUrl(event, {})).toBe('/diseno');
    expect(NOTIFICATION_EVENTS[event]).toMatchObject({ defaultUrl: '/diseno', category: 'assignments' });
  });

  it('the registry shows the same words as the dispatcher', () => {
    for (const form of Object.keys(PAYLOADS) as Form[]) {
      const event = EVENT_OF(form);
      const rendered = renderDisenoNotice(event, PAYLOADS[form])!;
      expect(NOTIFICATION_EVENTS[event].defaultTitle(PAYLOADS[form] as any)).toBe(rendered.title);
      expect(NOTIFICATION_EVENTS[event].defaultDescription(PAYLOADS[form] as any)).toBe(rendered.description);
    }
  });
});
