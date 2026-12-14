/**
 * Diseño 2027, release 3: the promesa as one sentence, built from the fields as the person fills them in (PRD 6.1):
 * «Prometo que en la práctica Construcción de rúbricas por parte de los estudiantes, de la vía Evaluación, en el
 * 5° A, nuestro nivel pasará de Incipiente a Avanzado al 30 de noviembre de 2027. Lo mostrarán … Para cumplir
 * necesito …». For a school vía: «…, en nuestro colegio, …». A part not filled in yet shows «…». Pure.
 */
import { levelName } from '../../../../lib/diseno/shared';
import type { Level } from '../../../../lib/diseno/shared';

export interface SentenceInput {
  practicaName: string | null;
  viaName: string | null;
  subjectKind: 'course' | 'via';
  /** The course said as people say it («5° A»). */
  subject: string;
  nivelPartida: Level | null;
  nivelPrometido: Level | null;
  /** YYYY-MM-DD or ''. */
  fecha: string;
  evidencia: string;
  /** The texts of the condiciones, in order. */
  condiciones: string[];
}

/** One piece of the sentence; `strong` pieces are the values the person chose. */
export interface SentencePart {
  text: string;
  strong: boolean;
}

export const GAP = '…';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** «30 de noviembre de 2027»; null for anything that is not a day. */
export function dateWords(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${day} de ${MONTHS[month - 1]} de ${m[1]}`;
}

/** «Marzo», «Abril de 2027» kind of words for a month YYYY-MM; null otherwise. */
export function monthWords(value: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(value);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const name = MONTHS[month - 1];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The first letter in lower case when the word is not written in capitals («Las rúbricas» → «las rúbricas»). */
function lowerFirst(text: string): string {
  if (text.length < 2) return text;
  const second = text.charAt(1);
  return second === second.toLowerCase() && second !== second.toUpperCase()
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;
}

function endSentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** «Lo mostrarán …»: the person's text, after «Lo mostrarán» unless it already begins that way. */
export function evidenciaSentence(evidencia: string): string {
  const text = evidencia.trim().replace(/\s+/g, ' ');
  if (text === '') return `Lo mostrarán ${GAP}`;
  if (/^lo mostrar/i.test(text)) return endSentence(text);
  return endSentence(`Lo mostrarán ${lowerFirst(text)}`);
}

/** «Para cumplir necesito a, b y c.»; null without condiciones that say something. */
export function condicionesSentence(condiciones: string[]): string | null {
  const texts = condiciones.map((c) => c.trim().replace(/\s+/g, ' ').replace(/[.]+$/, '')).filter((c) => c !== '');
  if (texts.length === 0) return null;
  const words = texts.map(lowerFirst);
  const joined = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`;
  return `Para cumplir necesito ${joined}.`;
}

export function sentenceParts(input: SentenceInput): SentencePart[] {
  const plain = (text: string): SentencePart => ({ text, strong: false });
  const value = (text: string | null): SentencePart => (text ? { text, strong: true } : { text: GAP, strong: false });
  const parts: SentencePart[] = [
    plain('Prometo que en la práctica '),
    value(input.practicaName),
    plain(', de la vía '),
    value(input.viaName),
  ];
  if (input.subjectKind === 'via') {
    parts.push(plain(', en nuestro colegio, '));
  } else {
    parts.push(plain(', en el '), value(input.subject), plain(', '));
  }
  parts.push(
    plain('nuestro nivel pasará de '),
    value(input.nivelPartida === null ? null : levelName(input.nivelPartida)),
    plain(' a '),
    value(input.nivelPrometido === null ? null : levelName(input.nivelPrometido)),
    plain(' al '),
    value(dateWords(input.fecha)),
    plain('. '),
    plain(evidenciaSentence(input.evidencia))
  );
  const necesito = condicionesSentence(input.condiciones);
  if (necesito) parts.push(plain(` ${necesito}`));
  return parts;
}

/** The sentence as plain text. */
export function sentenceText(input: SentenceInput): string {
  return sentenceParts(input)
    .map((p) => p.text)
    .join('');
}
