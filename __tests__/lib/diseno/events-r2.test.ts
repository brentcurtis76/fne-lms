// @vitest-environment node
/**
 * Diseño 2027, release 2: events 1, 2, 3 and 24 in the platform's registry and catalog, and their words for each
 * kind of recipient, chosen from the payload the database writes (R2 database, section 4). Invented people,
 * schools and ids only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_CATALOG, buildNotificationUrl, resolveNotificationSource } from '../../../lib/notifications/catalog';
import { NOTIFICATION_EVENTS } from '../../../lib/notificationEvents';
import { DISENO_RELEASE_2_EVENTS, legadoNoticePath, noticePath, renderDisenoNotice } from '../../../lib/diseno/notices/render';
// The shared email shell the dispatcher uses for these events (`dispatch.ts`, `readEmailGate`), not changed here.
import { buildNotificationEmail, platformPath } from '../../../lib/email/notifications';
import { getAppBaseUrl } from '../../../lib/utils/app-url';

const SCHOOL = 'Colegio Los Aromos';
const DISENO = '11111111-2222-4333-8444-555555555555';

/** Every payload exactly as the database writes it, per event and recipient. */
const PAYLOADS = {
  e1ACargo: {
    subject_label: '6° A', year: 2027, school_name: SCHOOL, informe_subject_label: '5° A', informe_year: 2026,
    from_names: ['Tomás Fuentes'], path: `/diseno/${DISENO}`,
  },
  e1Leaver: {
    subject_label: '5° A', year: 2026, school_name: SCHOOL, to_name: 'Ana Ríos', diseno_subject_label: '6° A',
    diseno_year: 2027, path: '/diseno',
  },
  e2ACargo: { subject_label: '6° A', year: 2027, school_name: SCHOOL, path: `/diseno/${DISENO}` },
  e2Loader: { subject_label: '6° A', year: 2027, school_name: SCHOOL, a_cargo_name: 'Ana Ríos', path: '/diseno/legados' },
  e3Reader: {
    subject_label: '6° A', informe_subject_label: '5° A', year: 2026, version_no: 3, school_name: SCHOOL,
    path: `/diseno/${DISENO}`,
  },
  e3Person: { subject_label: '5° A', year: 2026, version_no: 3, school_name: SCHOOL, path: '/diseno' },
  e24: { subject_label: '5° A', year: 2026, school_name: SCHOOL, path: '/diseno' },
};

const ALLOWED_PAYLOAD_TEXT = ['6° A', '5° A', '2027', '2026', SCHOOL, 'Tomás Fuentes', 'Ana Ríos'];

describe('the words, per event and recipient', () => {
  it.each([
    ['diseno_legado_entregado', PAYLOADS.e1ACargo, {
      title: 'Recibiste el legado del 6° A',
      description: 'Tomás Fuentes te deja el legado del 6° A en Colegio Los Aromos: ya puedes leerlo en Diseño 2027.',
      relatedUrl: `/diseno/${DISENO}?vista=legado`,
    }],
    ['diseno_legado_entregado', PAYLOADS.e1Leaver, {
      title: 'Tu legado del 5° A fue entregado a Ana Ríos',
      description: 'Ana Ríos recibió tu informe 2026 del 5° A como legado del 6° A en Colegio Los Aromos: tú lo sigues encontrando en Diseño 2027.',
      relatedUrl: '/diseno',
    }],
    ['diseno_sin_legado', PAYLOADS.e2ACargo, {
      title: 'Estás a cargo del 6° A en 2027',
      description: 'El 6° A en Colegio Los Aromos aún no tiene legado: te avisaremos cuando llegue, y mientras tanto puedes entrar a Diseño 2027.',
      relatedUrl: `/diseno/${DISENO}`,
    }],
    ['diseno_sin_legado', PAYLOADS.e2Loader, {
      title: 'El 6° A espera su legado',
      description: 'Ana Ríos está a cargo del 6° A en 2027 en Colegio Los Aromos y aún no tiene legado: puedes cargar su informe desde Legados.',
      relatedUrl: '/diseno/legados',
    }],
    ['diseno_informe_version', PAYLOADS.e3Reader, {
      title: 'El legado del 6° A tiene una versión nueva',
      description: 'El informe del legado del 6° A en Colegio Los Aromos se reemplazó por una versión nueva: puedes leerla en Diseño 2027.',
      relatedUrl: `/diseno/${DISENO}?vista=legado`,
    }],
    ['diseno_informe_version', PAYLOADS.e3Person, {
      title: 'Tu informe 2026 del 5° A tiene una versión nueva',
      description: 'Se cargó una versión nueva de tu informe 2026 del 5° A en Colegio Los Aromos: puedes leerla en Diseño 2027, en «Mi informe 2026».',
      relatedUrl: '/diseno',
    }],
    ['diseno_informe_disponible', PAYLOADS.e24, {
      title: 'Tu informe 2026 del 5° A está disponible',
      description: 'Tu informe 2026 del 5° A en Colegio Los Aromos ya está cargado: puedes leerlo en Diseño 2027, en «Mi informe 2026».',
      relatedUrl: '/diseno',
    }],
  ])('%s %#', (eventType, payload, expected) => {
    const rendered = renderDisenoNotice(eventType, payload);
    expect(rendered).toEqual(expected);
    // Only the allowed payload values appear: never the version number, a level or a score.
    let rest = `${rendered!.title} ${rendered!.description}`;
    for (const allowed of ALLOWED_PAYLOAD_TEXT) rest = rest.split(allowed).join('');
    expect(rest).not.toMatch(/\d/);
    expect(rest).not.toMatch(/nivel|puntaje|undefined|null/i);
  });

  describe('only the shown payload fields reach any rendered form (canaries in every other field)', () => {
    /**
     * Fields no notice may show (a level, a score, an informe's title or content, a registro, ids, the version
     * number, an address), added to every payload, plus each form's own fields the details file does not list as
     * shown. None of them is a key that chooses the form, so the form stays the same.
     */
    const FORBIDDEN = [
      'level', 'nivel', 'score', 'puntaje', 'informe_title', 'informe_titulo', 'title', 'titulo', 'description',
      'content', 'contenido', 'registro', 'registro_text', 'body', 'text', 'notes', 'email', 'recipient_email',
      'version_no', 'version', 'informe_id', 'diseno_id', 'school_id', 'person_id', 'recipient_id', 'url', 'link',
    ];
    const UNSHOWN: Record<keyof typeof PAYLOADS, string[]> = {
      e1ACargo: ['year', 'informe_subject_label', 'informe_year'],
      e1Leaver: ['diseno_year'],
      e2ACargo: [],
      e2Loader: [],
      e3Reader: ['informe_subject_label', 'year'],
      e3Person: [],
      e24: [],
    };
    const EVENT_OF: Record<keyof typeof PAYLOADS, string> = {
      e1ACargo: 'diseno_legado_entregado',
      e1Leaver: 'diseno_legado_entregado',
      e2ACargo: 'diseno_sin_legado',
      e2Loader: 'diseno_sin_legado',
      e3Reader: 'diseno_informe_version',
      e3Person: 'diseno_informe_version',
      e24: 'diseno_informe_disponible',
    };

    it.each(Object.keys(PAYLOADS) as Array<keyof typeof PAYLOADS>)('%s', (form) => {
      const event = EVENT_OF[form];
      const clean = PAYLOADS[form];
      const canaried: Record<string, unknown> = { ...clean };
      for (const field of [...FORBIDDEN, ...UNSHOWN[form]]) canaried[field] = `Canario ${field} QX7Z`;

      const rendered = renderDisenoNotice(event, canaried)!;
      // The canaries change nothing: the same words and link as the clean payload.
      expect(rendered).toEqual(renderDisenoNotice(event, clean));

      const entry = NOTIFICATION_EVENTS[event];
      const email = buildNotificationEmail({
        title: rendered.title,
        description: rendered.description,
        url: `https://genera.ejemplo.test${platformPath(rendered.relatedUrl)}`,
      });
      const everyForm = [
        rendered.title,
        rendered.description,
        rendered.relatedUrl,
        entry.defaultTitle(canaried as any),
        entry.defaultDescription(canaried as any),
        email.subject,
        email.html,
      ].join('\n');
      expect(everyForm).not.toMatch(/canario|QX7Z/i);
    });

    /**
     * Beside the strings: valid, distinctive NUMERIC values in the numeric fields no form may show, so a value
     * that passes the renderer's number checks (a year 2000-2100, an integer) would be seen if it leaked. Each
     * year field gets its own year, so a leak names its field.
     */
    const NUMERIC_FORBIDDEN: Record<string, number> = {
      version_no: 7319, version: 6247, level: 6143, nivel: 5927, score: 8641, puntaje: 9358,
      school_id: 37591, informe_id: 48213, person_id: 51937,
    };
    const NUMERIC_UNSHOWN: Record<keyof typeof PAYLOADS, Record<string, number>> = {
      e1ACargo: { year: 2093, informe_year: 2087 },
      e1Leaver: { diseno_year: 2079 },
      e2ACargo: {},
      e2Loader: {},
      e3Reader: { year: 2071 },
      e3Person: {},
      e24: {},
    };
    const everyRenderedForm = (event: string, payload: Record<string, unknown>) => {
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
    };

    it.each(
      (Object.keys(PAYLOADS) as Array<keyof typeof PAYLOADS>).flatMap((form) => [
        [form, 'numbers'] as const,
        [form, 'digit strings'] as const,
      ])
    )('%s, numeric canaries as %s', (form, as) => {
      const event = EVENT_OF[form];
      const clean = PAYLOADS[form];
      const numbers = { ...NUMERIC_FORBIDDEN, ...NUMERIC_UNSHOWN[form] };
      const canaried: Record<string, unknown> = { ...clean };
      for (const [field, value] of Object.entries(numbers)) canaried[field] = as === 'numbers' ? value : String(value);

      // The values are distinctive: the clean message holds none of them.
      const cleanText = everyRenderedForm(event, clean);
      for (const value of Object.values(numbers)) expect(cleanText).not.toContain(String(value));

      expect(renderDisenoNotice(event, canaried)).toEqual(renderDisenoNotice(event, clean));
      const text = everyRenderedForm(event, canaried);
      for (const [field, value] of Object.entries(numbers)) {
        expect(text, `${form}: ${field}`).not.toContain(String(value));
      }
    });
  });

  it('the titles are PRD 10 rows 1, 2, 3 and 24, with the course, the year and the person in place', () => {
    const title = (t: string, p: unknown) => renderDisenoNotice(t, p)!.title;
    expect(title('diseno_legado_entregado', PAYLOADS.e1ACargo)).toBe('Recibiste el legado del 6° A');
    expect(title('diseno_legado_entregado', PAYLOADS.e1Leaver)).toBe('Tu legado del 5° A fue entregado a Ana Ríos');
    expect(title('diseno_sin_legado', PAYLOADS.e2ACargo)).toBe('Estás a cargo del 6° A en 2027');
    expect(title('diseno_sin_legado', PAYLOADS.e2Loader)).toBe('El 6° A espera su legado');
    expect(title('diseno_informe_version', PAYLOADS.e3Reader)).toBe('El legado del 6° A tiene una versión nueva');
    expect(title('diseno_informe_version', PAYLOADS.e3Person)).toBe('Tu informe 2026 del 5° A tiene una versión nueva');
    expect(title('diseno_informe_disponible', PAYLOADS.e24)).toBe('Tu informe 2026 del 5° A está disponible');
  });

  it('a school vía reads «la vía»', () => {
    const via = { ...PAYLOADS.e2Loader, subject_label: 'Liderazgo' };
    expect(renderDisenoNotice('diseno_sin_legado', via)!.title).toBe('La vía Liderazgo espera su legado');
    expect(renderDisenoNotice('diseno_sin_legado', { ...PAYLOADS.e2ACargo, subject_label: 'Liderazgo' })!.title).toBe(
      'Estás a cargo de la vía Liderazgo en 2027'
    );
  });

  it('several people leave a legado: up to three are named, the rest counted', () => {
    const two = renderDisenoNotice('diseno_legado_entregado', { ...PAYLOADS.e1ACargo, from_names: ['Tomás Fuentes', 'Sofía Lagos'] });
    expect(two!.description).toBe('Tomás Fuentes y Sofía Lagos te dejan el legado del 6° A en Colegio Los Aromos: ya puedes leerlo en Diseño 2027.');
    const five = renderDisenoNotice('diseno_legado_entregado', { ...PAYLOADS.e1ACargo, from_names: ['A Uno', 'B Dos', 'C Tres', 'D Cuatro', 'E Cinco'] });
    expect(five!.description).toBe('A Uno, B Dos, C Tres y 2 personas más te dejan el legado del 6° A en Colegio Los Aromos: ya puedes leerlo en Diseño 2027.');
  });
});

describe('payloads that lack a value give the plain form, never «undefined» and never a throw', () => {
  const forms: Array<[string, unknown]> = [];
  for (const event of DISENO_RELEASE_2_EVENTS) {
    forms.push([event, undefined], [event, null], [event, 'texto'], [event, []], [event, {}]);
  }
  for (const [event, payload] of Object.entries({
    diseno_legado_entregado: [{ from_names: [] }, { to_name: null }, { path: '/diseno' }, { from_names: 'no es lista' }],
    diseno_sin_legado: [{ a_cargo_name: null }, { path: '/diseno/legados' }, { year: 'dos mil' }],
    diseno_informe_version: [{ informe_subject_label: null }, { path: `/diseno/${DISENO}` }, { year: 1999 }],
    diseno_informe_disponible: [{ subject_label: '   ' }, { year: '2026' }],
  })) {
    for (const p of payload) forms.push([event, p]);
  }

  it.each(forms)('%s with %j', (event, payload) => {
    const rendered = renderDisenoNotice(event, payload);
    expect(rendered).not.toBeNull();
    const text = JSON.stringify(rendered);
    expect(text).not.toMatch(/undefined|null|NaN|\[object/);
    expect(rendered!.title.length).toBeGreaterThan(5);
    expect(rendered!.description).toMatch(/en tu colegio|en Colegio/);
    expect(['/diseno', '/diseno/legados', `/diseno/${DISENO}`, `/diseno/${DISENO}?vista=legado`]).toContain(rendered!.relatedUrl);
  });

  it('the plain forms read as sentences', () => {
    expect(renderDisenoNotice('diseno_legado_entregado', {})).toEqual({
      title: 'Recibiste un legado en Diseño 2027',
      description: 'Te llegó el legado en tu colegio: ya puedes leerlo en Diseño 2027.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_legado_entregado', { to_name: null, path: '/diseno' })).toEqual({
      title: 'Tu legado fue entregado',
      description: 'Tu informe fue entregado como legado en tu colegio: tú lo sigues encontrando en Diseño 2027.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_sin_legado', {})!.title).toBe('Tienes un curso a cargo');
    expect(renderDisenoNotice('diseno_sin_legado', { a_cargo_name: null })).toEqual({
      title: 'Un curso espera su legado',
      description: 'La persona a cargo en tu colegio aún no tiene legado: puedes cargar su informe desde Legados.',
      relatedUrl: '/diseno',
    });
    expect(renderDisenoNotice('diseno_informe_version', { informe_subject_label: 'x' })!.title).toBe('Un legado tiene una versión nueva');
    expect(renderDisenoNotice('diseno_informe_version', {})!.title).toBe('Tu informe tiene una versión nueva');
    expect(renderDisenoNotice('diseno_informe_disponible', { year: 'x' })!.title).toBe('Tu informe está disponible');
  });
});

describe('hostile payload values', () => {
  it('foreign or odd paths fall back to /diseno', () => {
    for (const path of [
      'https://otro.ejemplo.test/diseno', '//otro.ejemplo.test', '/diseno/../admin', '/diseno/legados?x=1',
      `/diseno/${DISENO}/extra`, '/diseno/no-es-uuid', 'javascript:alert(1)', '/admin', 42, null,
    ]) {
      expect(renderDisenoNotice('diseno_informe_disponible', { ...PAYLOADS.e24, path })!.relatedUrl).toBe('/diseno');
      expect(renderDisenoNotice('diseno_legado_entregado', { ...PAYLOADS.e1ACargo, path })!.relatedUrl).toBe('/diseno');
    }
  });

  it('text is one line, without control or direction characters, and cut to a length', () => {
    const rendered = renderDisenoNotice('diseno_legado_entregado', {
      ...PAYLOADS.e1Leaver,
      to_name: 'Ana\u0000\nRíos‮',
      subject_label: `5° A ${'x'.repeat(400)}`,
      school_name: '<b>Colegio</b>\r\nInventado',
    })!;
    expect(rendered.title).not.toMatch(/[\u0000-\u001f‪-‮]/);
    expect(rendered.description).not.toMatch(/[\u0000-\u001f‪-‮]/);
    expect(rendered.title).toContain('Ana Ríos');
    expect(rendered.title.length).toBeLessThan(200);
    // HTML is escaped where it is shown (the email shell, the bell's text node); here it stays plain text.
    expect(rendered.description).toContain('<b>Colegio</b> Inventado');
  });

  describe('hostile names, course labels and school names through the real email shell, every recipient form', () => {
    const NAME = 'Ana "<script>alert(1)</script>" & </a> Ríos';
    const COURSE = '5° A "<script>x()</script>" & </a>';
    const SCHOOL_HOSTILE = 'Colegio "<script>y()</script>" & </a> Inventado';
    const HOSTILE = {
      subject_label: COURSE,
      diseno_subject_label: COURSE,
      informe_subject_label: COURSE,
      school_name: SCHOOL_HOSTILE,
      from_names: [NAME, NAME],
      to_name: NAME,
      a_cargo_name: NAME,
    };
    const FORMS: Array<[string, string, Record<string, unknown>]> = [
      ['event 1, person a cargo', 'diseno_legado_entregado', PAYLOADS.e1ACargo],
      ['event 1, leaver', 'diseno_legado_entregado', PAYLOADS.e1Leaver],
      ['event 2, person a cargo', 'diseno_sin_legado', PAYLOADS.e2ACargo],
      ['event 2, loaders', 'diseno_sin_legado', PAYLOADS.e2Loader],
      ['event 3, legado readers', 'diseno_informe_version', PAYLOADS.e3Reader],
      ['event 3, informe people', 'diseno_informe_version', PAYLOADS.e3Person],
      ['event 24', 'diseno_informe_disponible', PAYLOADS.e24],
    ];
    /** Only the fields the form already has become hostile, so the form stays the same. */
    function hostile(payload: Record<string, unknown>): Record<string, unknown> {
      const out: Record<string, unknown> = { ...payload };
      for (const [key, value] of Object.entries(HOSTILE)) if (key in payload) out[key] = value;
      return out;
    }
    /** As the dispatcher builds it (`readEmailGate`): the shared shell, the link on the platform's origin. */
    function email(event: string, payload: Record<string, unknown>) {
      const rendered = renderDisenoNotice(event, payload)!;
      return buildNotificationEmail({
        title: rendered.title,
        description: rendered.description,
        url: `${getAppBaseUrl()}${platformPath(rendered.relatedUrl)}`,
      });
    }
    const tags = (html: string) => html.match(/<\/?[a-z][a-z0-9]*/gi) ?? [];
    const rawQuotes = (html: string) => (html.match(/"/g) ?? []).length;

    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.ejemplo.test');
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each(FORMS)('%s', (_name, event, payload) => {
      const plain = email(event, payload);
      const attacked = email(event, hostile(payload));

      // The hostile values are in the message, and only escaped.
      expect(attacked.html).toContain('&lt;script&gt;');
      expect(attacked.html).toContain('&quot;');
      expect(attacked.html).toContain(' &amp; &lt;/a&gt;');
      expect(attacked.html).not.toMatch(/<script/i);
      // They add no element, no closing tag and no attribute: the same markup as the plain message.
      expect(tags(attacked.html)).toEqual(tags(plain.html));
      expect(rawQuotes(attacked.html)).toBe(rawQuotes(plain.html));
      // The link is still the row's page, untouched by the values.
      expect(attacked.html).toContain(`href="https://genera.ejemplo.test${renderDisenoNotice(event, payload)!.relatedUrl}"`);
      // The subject is a header: one line, the plain title.
      expect(attacked.subject).not.toMatch(/[\r\n]/);
      expect(attacked.subject).toBe(renderDisenoNotice(event, hostile(payload))!.title);
    });
  });

  it('a payload key from the prototype chain is not read', () => {
    const payload = Object.create({ to_name: 'Heredado', a_cargo_name: 'Heredado' });
    expect(JSON.stringify(renderDisenoNotice('diseno_legado_entregado', payload))).not.toContain('Heredado');
    expect(JSON.stringify(renderDisenoNotice('diseno_sin_legado', payload))).not.toContain('Heredado');
  });
});

describe('registry and catalog', () => {
  it.each(DISENO_RELEASE_2_EVENTS)('%s: assignments, immediate, not mandatory, its own audience, never the outbox worker\'s', (event) => {
    expect(NOTIFICATION_CATALOG[event]).toMatchObject({
      category: 'assignments',
      audience: 'diseno_ledger',
      emailDefault: 'immediate',
      mandatory: false,
      templates: 'registry',
      fallbackUrl: '/diseno',
    });
    expect('source' in NOTIFICATION_CATALOG[event]).toBe(false);
    expect(resolveNotificationSource(event, PAYLOADS.e24)).toEqual({ status: 'unsupported', code: 'event_unsupported' });
    expect(buildNotificationUrl(event, {})).toBe('/diseno');
  });

  it('the registry shows the same words as the dispatcher', () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ['diseno_legado_entregado', PAYLOADS.e1ACargo],
      ['diseno_legado_entregado', PAYLOADS.e1Leaver],
      ['diseno_sin_legado', PAYLOADS.e2ACargo],
      ['diseno_sin_legado', PAYLOADS.e2Loader],
      ['diseno_informe_version', PAYLOADS.e3Reader],
      ['diseno_informe_version', PAYLOADS.e3Person],
      ['diseno_informe_disponible', PAYLOADS.e24],
    ];
    for (const [event, payload] of cases) {
      const entry = NOTIFICATION_EVENTS[event];
      const rendered = renderDisenoNotice(event, payload)!;
      expect(entry.defaultTitle(payload as any)).toBe(rendered.title);
      expect(entry.defaultDescription(payload as any)).toBe(rendered.description);
      expect(entry.defaultUrl).toBe('/diseno');
      expect(entry.category).toBe('assignments');
    }
  });
});

describe('release 3: a legado notice still opens the legado (`?vista=legado`)', () => {
  const LEGADO = `/diseno/${DISENO}?vista=legado`;
  const PROMESA = '/diseno/promesas/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  /** The legado notices whose reader the database sends to the diseño's page: event 1 to the person a cargo, event 3 to legado readers. */
  const LEGADO_FORMS: Array<[string, string, Record<string, unknown>]> = [
    ['event 1, person a cargo', 'diseno_legado_entregado', PAYLOADS.e1ACargo],
    ['event 3, legado readers', 'diseno_informe_version', PAYLOADS.e3Reader],
  ];

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', 'https://genera.ejemplo.test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(LEGADO_FORMS)('%s: the bell and the email both link to the legado view', (_name, event, payload) => {
    const rendered = renderDisenoNotice(event, payload)!;
    // The bell keeps the rendered path as its related URL (`dispatch.ts`, `diseno_notice_freeze`, then the bell).
    expect(rendered.relatedUrl).toBe(LEGADO);
    // The email's button, as the dispatcher builds it (`readEmailGate`): the shared shell keeps the query.
    expect(platformPath(rendered.relatedUrl)).toBe(LEGADO);
    const email = buildNotificationEmail({
      title: rendered.title,
      description: rendered.description,
      url: `${getAppBaseUrl()}${platformPath(rendered.relatedUrl)}`,
    });
    expect(email.html).toContain(`href="https://genera.ejemplo.test${LEGADO}"`);
  });

  it('the other forms of events 1, 2, 3 and 24 keep their paths', () => {
    expect(renderDisenoNotice('diseno_legado_entregado', PAYLOADS.e1Leaver)!.relatedUrl).toBe('/diseno');
    expect(renderDisenoNotice('diseno_sin_legado', PAYLOADS.e2ACargo)!.relatedUrl).toBe(`/diseno/${DISENO}`);
    expect(renderDisenoNotice('diseno_sin_legado', PAYLOADS.e2Loader)!.relatedUrl).toBe('/diseno/legados');
    expect(renderDisenoNotice('diseno_informe_version', PAYLOADS.e3Person)!.relatedUrl).toBe('/diseno');
    expect(renderDisenoNotice('diseno_informe_disponible', PAYLOADS.e24)!.relatedUrl).toBe('/diseno');
  });

  it.each(LEGADO_FORMS)('%s: a path that is not a diseño page is not given the legado view', (_name, event, payload) => {
    expect(renderDisenoNotice(event, { ...payload, path: '/diseno' })!.relatedUrl).toBe('/diseno');
    expect(renderDisenoNotice(event, { ...payload, path: '/diseno/legados' })!.relatedUrl).toBe('/diseno/legados');
    expect(renderDisenoNotice(event, { ...payload, path: PROMESA })!.relatedUrl).toBe(PROMESA);
  });

  it.each(LEGADO_FORMS)('%s: a malformed path still falls back to /diseno, a query in the payload included', (_name, event, payload) => {
    for (const path of [
      `/diseno/${DISENO}?vista=legado`, `/diseno/${DISENO}?vista=ruta`, `/diseno/${DISENO}/extra`,
      '/diseno/AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE', '/diseno/no-es-uuid', 'https://otro.ejemplo.test/diseno', '//otro.ejemplo.test',
      '/admin', 42, null, undefined,
    ]) {
      expect(renderDisenoNotice(event, { ...payload, path })!.relatedUrl).toBe('/diseno');
    }
  });

  it('the helper: only an exact diseño page gets the view; noticePath still refuses a query string', () => {
    expect(legadoNoticePath(`/diseno/${DISENO}`)).toBe(LEGADO);
    for (const path of ['/diseno', '/diseno/legados', PROMESA, '/school/transversal-context']) {
      expect(legadoNoticePath(path)).toBe(path);
    }
    expect(noticePath(LEGADO)).toBe('/diseno');
    expect(noticePath(`/diseno/${DISENO}`)).toBe(`/diseno/${DISENO}`);
  });
});
