// @vitest-environment node
/**
 * Diseño 2027, release 1: event 23 (`diseno_activado`) in the platform's registry and catalog, and its words.
 */
import { describe, expect, it } from 'vitest';
import { NOTIFICATION_CATALOG, buildNotificationUrl, resolveNotificationSource } from '../../../lib/notifications/catalog';
import { NOTIFICATION_EVENTS } from '../../../lib/notificationEvents';
import {
  DISENO_ACTIVADO_PATH,
  DISENO_ACTIVADO_TITLE,
  disenoActivadoDescription,
  renderDisenoNotice,
} from '../../../lib/diseno/notices/render';

describe('diseno_activado', () => {
  it('is in the catalog: assignments, immediate, not mandatory, its own audience, never the outbox worker\'s', () => {
    expect(NOTIFICATION_CATALOG.diseno_activado).toMatchObject({
      category: 'assignments',
      audience: 'diseno_directivos',
      emailDefault: 'immediate',
      mandatory: false,
      templates: 'registry',
    });
    expect('source' in NOTIFICATION_CATALOG.diseno_activado).toBe(false);
    expect(resolveNotificationSource('diseno_activado', { school_name: 'X' })).toEqual({ status: 'unsupported', code: 'event_unsupported' });
    expect(buildNotificationUrl('diseno_activado', {})).toBe('/school/transversal-context');
  });

  it('the registry shows the same words as the dispatcher', () => {
    const entry = NOTIFICATION_EVENTS.diseno_activado;
    expect(entry.defaultTitle({})).toBe(DISENO_ACTIVADO_TITLE);
    expect(entry.defaultDescription({ school_name: 'Colegio Los Aromos' })).toBe(disenoActivadoDescription('Colegio Los Aromos'));
    expect(entry.defaultUrl).toBe(DISENO_ACTIVADO_PATH);
    expect(entry.category).toBe('assignments');
  });

  it('the title is exactly PRD 10, row 23; one sentence names the school; no level or score', () => {
    expect(DISENO_ACTIVADO_TITLE).toBe('Diseño 2027 ya está disponible en tu colegio: prepara el Contexto Transversal 2027');
    const rendered = renderDisenoNotice('diseno_activado', { school_name: '  Colegio   Los Aromos ', path: '//elsewhere' });
    expect(rendered).toEqual({
      title: DISENO_ACTIVADO_TITLE,
      description:
        'Diseño 2027 está activo en Colegio Los Aromos: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.',
      relatedUrl: '/school/transversal-context',
    });
    expect(disenoActivadoDescription(undefined)).toBe(
      'Diseño 2027 está activo en tu colegio: ya puedes preparar el Contexto Transversal 2027 desde la página Contexto Transversal.'
    );
    expect(JSON.stringify(rendered)).not.toMatch(/nivel|puntaje|score/i);
  });

  it('words no other event type', () => {
    expect(renderDisenoNotice('diseno_evento_de_otra_entrega', { school_name: 'X' })).toBeNull();
  });
});
