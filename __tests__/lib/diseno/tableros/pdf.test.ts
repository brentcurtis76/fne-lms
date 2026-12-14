// @vitest-environment node
/**
 * Diseño 2027, release 3: the combined informe as a PDF (PRD 7.2, S18). The document's texts are read twice: from
 * the pure model before anything is drawn, and back from the real bytes (jsPDF and jspdf-autotable run for real;
 * pdf-lib parses the file strictly and yields each page's strings). An open row prints its five counts; a protected
 * row prints the PRD's sentence and no number; no name, course, registro, score, key or id is in the bytes; Spanish
 * letters print right. Invented data only.
 */
import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { shapeCombinedInforme, type CombinedInforme } from '../../../../lib/diseno/tableros/shapes';
import {
  combinedInformeFileName,
  combinedInformePdfModel,
  makeCombinedInformePdf,
} from '../../../../lib/diseno/tableros/pdf';

const SENTENCE = 'Aún no hay suficientes registros para mostrar esta práctica sin identificar a nadie.';
const COMMUNITY = '0e0e0e0e-0000-4000-8000-000000000001';

/**
 * The database's rows as `diseno_combined_counts` might give them, with keys the shape must drop (a name, a
 * registro, a score, a course) and a protected row whose numbers the shape drops.
 */
const RAW_ROWS = [
  { area: 'evaluacion', proceso_name: 'Evaluación formativa', practica_name: 'Retroalimentación oportuna y descriptiva', practica_key: 'eva-1', protected: false, n0: 0, n1: 1, n2: 3, n3: 2, n4: 1 },
  { area: 'evaluacion', proceso_name: 'Evaluación formativa', practica_name: 'Autoevaluación entre estudiantes', practica_key: 'eva-2', protected: true, n0: 13, n1: 17, n2: 19, n3: 23, n4: 29, person_name: 'Marta Ríos', registro_id: '0b0b0b0b-0000-4000-8000-000000000001' },
  { area: 'evaluacion', proceso_name: 'Evaluación auténtica', practica_name: 'Portafolio de evidencias', practica_key: 'eva-3', protected: false, n0: 4, n1: 0, n2: 0, n3: 5, n4: 0, score: 62.5, course_name: '5° A' },
  { area: 'personalizacion', proceso_name: 'Atención a la diversidad', practica_name: 'Diseño de «proyectos» con niñas y niños', practica_key: 'cre-1', protected: false, n0: 2, n1: 3, n2: 2, n3: 0, n4: 0 },
  { area: 'familias', proceso_name: 'Alianza con familias', practica_name: 'Encuentros con familias', practica_key: 'fam-1', protected: true, n0: null, n1: null, n2: null, n3: null, n4: null },
];

const informe = (communityId: string | null, year = 2026): CombinedInforme =>
  shapeCombinedInforme(RAW_ROWS, 501, communityId, year)!;

const STRICT_LOAD = { throwOnInvalidObject: true, updateMetadata: false };
const PDF_ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };

/** Literal `( … )` strings in drawing order, escapes resolved (ISO 32000-1 §7.3.4.2). */
function literalStrings(content: string): string[] {
  const strings: string[] = [];
  for (let i = content.indexOf('('); i !== -1; i = content.indexOf('(', i)) {
    let depth = 1;
    let s = '';
    for (i++; depth > 0 && i < content.length; i++) {
      const c = content[i];
      if (c === '\\') {
        const octal = /^[0-7]{1,3}/.exec(content.slice(i + 1, i + 4));
        const next = content[i + 1];
        if (octal) {
          s += String.fromCharCode(parseInt(octal[0], 8));
          i += octal[0].length;
        } else if (next in PDF_ESCAPES) {
          s += PDF_ESCAPES[next];
          i++;
        } else {
          i++;
        }
      } else if (c === '(') {
        depth++;
        s += c;
      } else if (c === ')') {
        if (--depth > 0) s += c;
      } else {
        s += c;
      }
    }
    strings.push(s);
  }
  return strings;
}

/** Every string drawn on every page, in order (jsPDF leaves its content streams readable). */
async function drawnStrings(bytes: Buffer): Promise<string[]> {
  const doc = await PDFDocument.load(bytes, STRICT_LOAD);
  const strings: string[] = [];
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    for (const stream of streams) {
      if (!(stream instanceof PDFRawStream)) throw new Error('page content is not a raw stream');
      strings.push(...literalStrings(Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')));
    }
  }
  return strings;
}

describe('the document model (before anything is drawn)', () => {
  it('«Informe de mi comunidad»: title, year, notice, heads, and per vía and proceso each práctica', () => {
    const model = combinedInformePdfModel(informe(COMMUNITY), 'comunidad');
    expect(model.fileName).toBe('informe-de-mi-comunidad-2026.pdf');
    expect(model.title).toBe('Informe de mi comunidad');
    expect(model.yearLine).toBe('Registros completados en 2026');
    expect(model.notice).toBe(
      'Este informe reúne los registros de la comunidad sin nombres ni cursos. Una práctica muestra sus números solo ' +
        'cuando la registraron al menos tres personas. No es parte del legado de ningún curso.'
    );
    expect(model.heads).toEqual([
      'Práctica',
      'N0 Por Comenzar',
      'N1 Incipiente',
      'N2 En Desarrollo',
      'N3 Avanzado',
      'N4 Consolidado',
    ]);
    expect(model.emptyLine).toBeNull();
    expect(model.vias).toEqual([
      {
        via: 'Evaluación',
        procesos: [
          {
            proceso: 'Evaluación formativa',
            practicas: [
              { practica: 'Retroalimentación oportuna y descriptiva', protected: false, counts: ['0', '1', '3', '2', '1'] },
              { practica: 'Autoevaluación entre estudiantes', protected: true, sentence: SENTENCE },
            ],
          },
          {
            proceso: 'Evaluación auténtica',
            practicas: [{ practica: 'Portafolio de evidencias', protected: false, counts: ['4', '0', '0', '5', '0'] }],
          },
        ],
      },
      {
        via: 'Crecimiento',
        procesos: [
          {
            proceso: 'Atención a la diversidad',
            practicas: [{ practica: 'Diseño de «proyectos» con niñas y niños', protected: false, counts: ['2', '3', '2', '0', '0'] }],
          },
        ],
      },
      {
        via: 'Familias',
        procesos: [
          {
            proceso: 'Alianza con familias',
            practicas: [{ practica: 'Encuentros con familias', protected: true, sentence: SENTENCE }],
          },
        ],
      },
    ]);
  });

  it('a protected row holds the sentence and no digit; nothing names a person, a course, a registro or a score', () => {
    const model = combinedInformePdfModel(informe(COMMUNITY), 'comunidad');
    const rows = model.vias.flatMap((v) => v.procesos.flatMap((p) => p.practicas));
    const protectedRows = rows.filter((r) => r.protected);
    expect(protectedRows).toHaveLength(2);
    for (const row of protectedRows) {
      expect(Object.keys(row).sort()).toEqual(['practica', 'protected', 'sentence']);
      expect(JSON.stringify(row)).not.toMatch(/\d/);
    }
    const text = JSON.stringify(model);
    expect(text).not.toMatch(/Marta|Ríos|5° A|62\.5|0b0b0b0b|registro_id|person_name|score|course_name/);
    expect(text).not.toMatch(/eva-1|eva-2|cre-1|fam-1|practica_key/);
    expect(text).not.toContain(COMMUNITY);
    expect(text).not.toContain('501');
  });

  it('«Informe del colegio»: its title, notice and file name; an informe with no práctica says so', () => {
    const model = combinedInformePdfModel({ school_id: 501, community_id: null, year: 2027, practicas: [] }, 'colegio');
    expect(model.title).toBe('Informe del colegio');
    expect(model.fileName).toBe('informe-del-colegio-2027.pdf');
    expect(model.notice).toContain('Este informe reúne los registros del colegio sin nombres ni cursos.');
    expect(model.vias).toEqual([]);
    expect(model.emptyLine).toBe('Todavía no hay prácticas con registros para mostrar en este informe.');
    expect(combinedInformeFileName('comunidad', 2026)).toBe('informe-de-mi-comunidad-2026.pdf');
  });
});

describe('the bytes', () => {
  it('a valid PDF whose drawn texts are the model’s, Spanish letters intact, no number of a protected row', async () => {
    const bytes = await makeCombinedInformePdf(informe(COMMUNITY), 'comunidad');
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const strings = await drawnStrings(bytes);

    for (const t of [
      'Informe de mi comunidad',
      'Registros completados en 2026',
      'Práctica',
      'Evaluación',
      'Evaluación formativa',
      'Evaluación auténtica',
      'Crecimiento',
      'Atención a la diversidad',
      'Diseño de «proyectos» con niñas y niños',
      'Familias',
      'Página 1 de 1',
    ]) {
      expect(strings, t).toContain(t);
    }

    // The level heads (a cell may wrap a head across two lines).
    const words = strings.join(' ');
    for (const head of ['N0 Por Comenzar', 'N1 Incipiente', 'N2 En Desarrollo', 'N3 Avanzado', 'N4 Consolidado']) {
      expect(words.replace(/\s+/g, ' '), head).toContain(head);
    }

    // The open row: its name, then its five counts in order.
    const open = strings.indexOf('Retroalimentación oportuna y descriptiva');
    expect(open).toBeGreaterThan(-1);
    expect(strings.slice(open + 1, open + 6)).toEqual(['0', '1', '3', '2', '1']);

    // The protected rows: the sentence (wrapped across lines by the cell), never their numbers.
    const joined = words;
    expect(joined.split('Aún no hay suficientes registros').length - 1).toBe(2);
    expect(joined).toMatch(/sin\s+identificar\s+a\s+nadie\./);
    const prot = strings.indexOf('Autoevaluación entre estudiantes');
    expect(prot).toBeGreaterThan(-1);
    expect(strings[prot + 1]).toMatch(/^Aún no hay/);
    for (const n of ['13', '17', '19', '23', '29']) expect(strings).not.toContain(n);
  });

  it('no name, course, registro, score, key or id anywhere in the bytes', async () => {
    const bytes = await makeCombinedInformePdf(informe(COMMUNITY), 'comunidad');
    const raw = bytes.toString('latin1');
    for (const forbidden of [
      'Marta',
      'Ríos',
      '62.5',
      '0b0b0b0b',
      'registro_id',
      'person_name',
      'course_name',
      'score',
      'practica_key',
      'eva-1',
      'fam-1',
      COMMUNITY,
    ]) {
      expect(raw, forbidden).not.toContain(forbidden);
    }
    expect((await drawnStrings(bytes)).join('\n')).not.toMatch(/5° A|\b501\b/);
  });

  it('«Informe del colegio» with no práctica: a one-page PDF that says so', async () => {
    const bytes = await makeCombinedInformePdf({ school_id: 501, community_id: null, year: 2027, practicas: [] }, 'colegio');
    const strings = await drawnStrings(bytes);
    expect(strings).toContain('Informe del colegio');
    expect(strings).toContain('Registros completados en 2027');
    expect(strings).toContain('Todavía no hay prácticas con registros para mostrar en este informe.');
    expect(strings).toContain('Página 1 de 1');
  });
});
