// @vitest-environment node
/**
 * Diseño 2027, release 3: the forms of the collaborator and comment requests, read before any database call.
 */
import { describe, expect, it } from 'vitest';
import {
  parseAddBody,
  parseCommentText,
  parseEditBody,
  parseSearchQuery,
  parseWriteBody,
} from '../../../../lib/diseno/colaboracion/requests';
import {
  ADD_BODY_SENTENCE,
  BODY_REQUIRED_SENTENCE,
  BODY_TOO_LONG_SENTENCE,
  COMMENT_FORM_SENTENCE,
  SEARCH_SENTENCE,
} from '../../../../lib/diseno/colaboracion/errors';

const id = (n: number) => `0c0c0c0c-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('parseAddBody', () => {
  it('1 to 100 uuids, in lower case', () => {
    expect(parseAddBody({ personIds: [id(1).toUpperCase()] })).toEqual({ ok: true, value: [id(1)] });
    const hundred = Array.from({ length: 100 }, (_, i) => id(i + 1));
    expect(parseAddBody({ personIds: hundred })).toEqual({ ok: true, value: hundred });
  });

  it.each([
    [undefined],
    [{}],
    [{ personIds: [] }],
    [{ personIds: Array.from({ length: 101 }, (_, i) => id(i + 1)) }],
    [{ personIds: [id(1), id(1).toUpperCase()] }],
    [{ personIds: ['marta'] }],
    [{ personIds: [null] }],
    [{ personIds: id(1) }],
    [[id(1)]],
  ])('refuses %j with the sentence', (body) => {
    expect(parseAddBody(body)).toEqual({ ok: false, sentence: ADD_BODY_SENTENCE });
  });
});

describe('parseCommentText', () => {
  it('trims; refuses empty and over 4000 characters (counted as the database counts them)', () => {
    expect(parseCommentText('  hola \n')).toEqual({ ok: true, value: 'hola' });
    expect(parseCommentText(' \n\t ')).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    expect(parseCommentText(undefined)).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    expect(parseCommentText(7)).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    expect(parseCommentText(`  ${'a'.repeat(4000)}  `)).toEqual({ ok: true, value: 'a'.repeat(4000) });
    expect(parseCommentText('a'.repeat(4001))).toEqual({ ok: false, sentence: BODY_TOO_LONG_SENTENCE });
    // 4000 characters outside the basic plane are 8000 UTF-16 units, still 4000 characters.
    expect(parseCommentText('🙂'.repeat(4000)).ok).toBe(true);
    expect(parseCommentText('🙂'.repeat(4001)).ok).toBe(false);
  });

  it('a text holding a NUL character (U+0000) is refused as a value that is not a string, never stripped', () => {
    for (const raw of ['a\u0000b', '\u0000', ' hola\u0000 ']) {
      expect(parseCommentText(raw)).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    }
    expect(parseEditBody({ body: 'a\u0000b' })).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    expect(parseWriteBody({ body: 'a\u0000b' })).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
  });

  it('parseEditBody reads { body }', () => {
    expect(parseEditBody({ body: ' nuevo ' })).toEqual({ ok: true, value: 'nuevo' });
    expect(parseEditBody('nuevo')).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
  });
});

describe('parseWriteBody', () => {
  it('the course thread: only a text', () => {
    expect(parseWriteBody({ body: ' Hola ' })).toEqual({
      ok: true,
      value: { promesaId: null, part: null, partKey: null, body: 'Hola', replyTo: null },
    });
  });

  it('a promesa, a part, its key and a reply, ids in lower case', () => {
    expect(
      parseWriteBody({ promesaId: id(1).toUpperCase(), part: 'hito', partKey: id(2), body: 'x', replyTo: id(3) })
    ).toEqual({ ok: true, value: { promesaId: id(1), part: 'hito', partKey: id(2), body: 'x', replyTo: id(3) } });
  });

  it.each([
    [{ promesaId: 'x', body: 'a' }],
    [{ part: 'titulo', body: 'a' }],
    [{ part: 7, body: 'a' }],
    [{ partKey: 'k', body: 'a' }],
    [{ replyTo: 3, body: 'a' }],
  ])('a malformed id or part (%j): the form sentence', (body) => {
    expect(parseWriteBody(body)).toEqual({ ok: false, sentence: COMMENT_FORM_SENTENCE });
  });

  it('no object, no text: the text sentence', () => {
    expect(parseWriteBody(undefined)).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
    expect(parseWriteBody({ promesaId: id(1) })).toEqual({ ok: false, sentence: BODY_REQUIRED_SENTENCE });
  });
});

describe('parseSearchQuery', () => {
  it('trims; fewer than two characters is short', () => {
    expect(parseSearchQuery(undefined)).toEqual({ ok: true, value: { query: '', short: true } });
    expect(parseSearchQuery('  i ')).toEqual({ ok: true, value: { query: 'i', short: true } });
    expect(parseSearchQuery(' ir ')).toEqual({ ok: true, value: { query: 'ir', short: false } });
    expect(parseSearchQuery(['ir', 'br'])).toEqual({ ok: false, sentence: SEARCH_SENTENCE });
  });

  it('a text holding a NUL character (U+0000) is refused as two values are, never stripped', () => {
    for (const raw of ['ir\u0000', '\u0000', ` ${'a'.repeat(200)}\u0000 `]) {
      expect(parseSearchQuery(raw)).toEqual({ ok: false, sentence: SEARCH_SENTENCE });
    }
  });
});
