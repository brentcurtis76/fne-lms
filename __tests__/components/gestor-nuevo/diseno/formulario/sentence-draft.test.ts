/**
 * Diseño 2027, release 3: the promesa's sentence (PRD 6.1, word for word) and the draft's fields as the save reads
 * them (`formulario/sentence.ts`, `formulario/draft.ts`). Invented texts.
 */
import { describe, expect, it } from 'vitest';
import {
  condicionesSentence,
  dateWords,
  evidenciaSentence,
  sentenceText,
  type SentenceInput,
} from '../../../../../components/gestor-nuevo/diseno/formulario/sentence';
import {
  buildFields,
  draftFromView,
  draftIssues,
  emptyCondicion,
  emptyDraft,
  emptyHito,
  hasIssues,
  isDayInYear,
  isMonthInYear,
} from '../../../../../components/gestor-nuevo/diseno/formulario/draft';
import { readFormView, type FormView } from '../../../../../lib/diseno/promesas/formClient';
import { COND_1, HITO_1, RAUL, viewAnswer } from './fixtures';

const FULL: SentenceInput = {
  practicaName: 'Construcción de rúbricas por parte de los estudiantes',
  viaName: 'Evaluación',
  subjectKind: 'course',
  subject: '5° A',
  nivelPartida: 1,
  nivelPrometido: 3,
  fecha: '2027-11-30',
  evidencia: 'Lo mostrarán las rúbricas elaboradas por los niños.',
  condiciones: ['Una hora semanal protegida', 'Una sesión mensual de acompañamiento'],
};

describe('the sentence', () => {
  it('is PRD 6.1 word for word for a course', () => {
    expect(sentenceText(FULL)).toBe(
      'Prometo que en la práctica Construcción de rúbricas por parte de los estudiantes, de la vía Evaluación, en el 5° A, ' +
        'nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027. Lo mostrarán las rúbricas elaboradas por ' +
        'los niños. Para cumplir necesito una hora semanal protegida y una sesión mensual de acompañamiento.'
    );
  });

  it('says «en nuestro colegio» for a school vía', () => {
    expect(sentenceText({ ...FULL, subjectKind: 'via', subject: 'Liderazgo', viaName: 'Liderazgo' })).toContain(
      ', de la vía Liderazgo, en nuestro colegio, nuestro nivel pasará de'
    );
  });

  it('shows «…» for each part not filled in, and no «Para cumplir» without condiciones', () => {
    expect(sentenceText({ ...FULL, practicaName: null, nivelPartida: null, nivelPrometido: null, fecha: '', evidencia: '', condiciones: [] })).toBe(
      'Prometo que en la práctica …, de la vía Evaluación, en el 5° A, nuestro nivel pasará de … a … al …. Lo mostrarán …'
    );
  });

  it('puts «Lo mostrarán» before an evidencia that does not start with it', () => {
    expect(evidenciaSentence('Las rúbricas del curso')).toBe('Lo mostrarán las rúbricas del curso.');
    expect(evidenciaSentence('PDF del curso')).toBe('Lo mostrarán PDF del curso.');
    expect(condicionesSentence(['  ', 'Tiempo.'])).toBe('Para cumplir necesito tiempo.');
    expect(dateWords('2027-03-01')).toBe('1 de marzo de 2027');
    expect(dateWords('no')).toBeNull();
  });
});

describe('the draft', () => {
  it('dates of the year only', () => {
    expect(isDayInYear('2027-02-28', 2027)).toBe(true);
    expect(isDayInYear('2027-02-30', 2027)).toBe(false);
    expect(isDayInYear('2028-01-01', 2027)).toBe(false);
    expect(isMonthInYear('2027-12', 2027)).toBe(true);
    expect(isMonthInYear('2027-13', 2027)).toBe(false);
  });

  it('the first save carries the práctica; later ones do not; empty texts are null', () => {
    const d = { ...emptyDraft('k-rubricas'), nivelPartida: 1 as const };
    expect(buildFields(d, 2027, true).fields).toEqual({
      practica_key: 'k-rubricas',
      nivel_partida: 1,
      nivel_prometido: null,
      fecha: null,
      evidencia: null,
      en_apoyo_de: null,
      condiciones: [],
      hitos: [],
    });
    expect(buildFields(d, 2027, false).fields).not.toHaveProperty('practica_key');
  });

  it('a fecha outside the year is held back and marked', () => {
    const d = { ...emptyDraft('k'), fecha: '2026-12-01' };
    const built = buildFields(d, 2027, false);
    expect(built.fields).not.toHaveProperty('fecha');
    expect(built.leftover).toBe(true);
    expect(draftIssues(d, 2027).fecha).toBe('Indica una fecha dentro de 2027.');
  });

  it('a hito that starts after it ends is marked', () => {
    const d = { ...emptyDraft('k'), hitos: [{ ...emptyHito(), mesInicio: '2027-06', fechaFin: '2027-05-31' }] };
    const issues = draftIssues(d, 2027);
    expect(hasIssues(issues)).toBe(true);
    expect(Object.values(issues.hitos)).toEqual(['El hito debe empezar antes de su fecha de término.']);
    expect(buildFields(d, 2027, false).fields.hitos).toEqual([]);
  });

  it('a stored promesa becomes the draft, with its keys and its month', () => {
    const view = readFormView(viewAnswer()) as FormView;
    const d = draftFromView(view);
    expect(d.condiciones[0]).toMatchObject({ key: COND_1, texto: 'Una hora semanal protegida', provider: { id: RAUL, name: 'Raúl Pinto' } });
    expect(d.hitos[0]).toMatchObject({ key: HITO_1, mesInicio: '2027-03', fechaFin: '2027-03-31' });
    expect(buildFields(d, 2027, false).leftover).toBe(false);
  });

  it('a new condición without its person waits', () => {
    const d = { ...emptyDraft('k'), condiciones: [emptyCondicion()] };
    expect(Object.values(draftIssues(d, 2027).condiciones)).toEqual(['Elige quién lo aporta para guardar esta condición.']);
    expect(buildFields(d, 2027, false).leftover).toBe(true);
  });
});
