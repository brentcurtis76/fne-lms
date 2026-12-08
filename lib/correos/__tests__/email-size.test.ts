/**
 * Release 8, part 8d1, scenario E7 and plan rule 8: the size of a drawn email against Gmail's clipping, in UTF-8
 * bytes with room for what is added per recipient at send time. Invented brand and content only.
 */
import { describe, expect, it } from 'vitest';
import {
  GMAIL_CLIP_BYTES,
  GMAIL_CLIP_MESSAGES,
  SEND_ALLOWANCE_BYTES,
  SEND_ALLOWANCE_PER_LINK_BYTES,
  measureEmailHtml,
  trackedLinkCount,
  utf8Bytes,
} from '../index';
import { campaignLinks, PREVIEW_SEND_ID, PREVIEW_TOKEN } from '../campaign-message';
import { renderEmail } from '../template';
import type { Block, PublicPaths, RichBody } from '../types';
import { validateBlocks } from '../validate';
import { FULL_LEFT, FULL_RIGHT } from './blocks-fixtures';
import { AURORA } from './fixtures';

const BASE = 'https://aurora.example.test';
const PATHS = { oneClick: '/api/boletin/baja', preferencesPage: '/boletin/preferencias' } as unknown as PublicPaths;

describe('the measure', () => {
  it('counts UTF-8 bytes, not characters (ñ and á are 2 bytes, an emoji 4)', () => {
    const text = 'año más 🎉';
    expect(text.length).toBe(10); // the emoji is two UTF-16 units
    expect(utf8Bytes(text)).toBe(14); // a,ñ(2),o, ,m,á(2),s, ,🎉(4)
    expect(utf8Bytes('abc')).toBe(3);
    expect(measureEmailHtml(`<p>${text}</p>`).bytes).toBe(7 + 14 + SEND_ALLOWANCE_BYTES);
  });

  it('adds the fixed allowance once, and the per-link allowance for each http(s) link only', () => {
    expect(measureEmailHtml('').bytes).toBe(SEND_ALLOWANCE_BYTES);
    const html = '<a href="https://x.test/a">a</a><a href="http://x.test/b">b</a><a href="mailto:a@x.test">c</a><img src="https://x.test/i.png">';
    expect(trackedLinkCount(html)).toBe(2);
    expect(measureEmailHtml(html).bytes).toBe(utf8Bytes(html) + SEND_ALLOWANCE_BYTES + 2 * SEND_ALLOWANCE_PER_LINK_BYTES);
  });

  it('the limit is 90 KB (92,160 bytes); at it nothing is said, one byte over is too large', () => {
    expect(GMAIL_CLIP_BYTES).toBe(92160);
    const at = 'x'.repeat(GMAIL_CLIP_BYTES - SEND_ALLOWANCE_BYTES);
    expect(measureEmailHtml(at)).toEqual({ bytes: GMAIL_CLIP_BYTES, tooLarge: false });
    expect(measureEmailHtml(`${at}x`)).toEqual({ bytes: GMAIL_CLIP_BYTES + 1, tooLarge: true });
    // Just under and just over with a two-byte letter: the bytes decide, not the characters.
    const under = 'ñ'.repeat((GMAIL_CLIP_BYTES - SEND_ALLOWANCE_BYTES) / 2);
    expect(under.length).toBeLessThan(GMAIL_CLIP_BYTES);
    expect(measureEmailHtml(under).tooLarge).toBe(false);
    expect(measureEmailHtml(`${under}ñ`).tooLarge).toBe(true);
  });

  it('the warning words', () => {
    expect(GMAIL_CLIP_MESSAGES.title).toBe('Gmail mostrará este correo cortado');
    expect(GMAIL_CLIP_MESSAGES.help).toMatch(/Gmail esconde el final .* acorta el texto o quita algunos bloques\./);
  });

  it('the preview already holds the per-recipient links at their sent length (token and send id are uuids)', () => {
    const preview = campaignLinks({ baseUrl: BASE, paths: PATHS }, PREVIEW_TOKEN, PREVIEW_SEND_ID);
    const person = campaignLinks({ baseUrl: BASE, paths: PATHS }, '9f8e7d6c-5b4a-4321-8fed-cba987654321', 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
    expect(person.unsubscribeUrl.length).toBe(preview.unsubscribeUrl.length);
    expect(person.preferencesUrl.length).toBe(preview.preferencesUrl.length);
  });
});

/** A text of honest length: three paragraphs of about 600 characters with two links and some accents. */
function honestText(n: number): RichBody {
  const sentence = `Esta semana el equipo ${n} preparó una jornada abierta para las familias, con talleres, música y una muestra de trabajos. `;
  return {
    format: 'rich',
    version: 1,
    nodes: [
      { type: 'heading', level: 2, content: [{ type: 'text', text: `Novedades del mes, parte ${n}` }] },
      { type: 'paragraph', content: [{ type: 'text', text: sentence.repeat(2) }, { type: 'text', text: 'Lee el programa', link: `${BASE}/programa/${n}` }, { type: 'text', text: '.' }] },
      { type: 'paragraph', content: [{ type: 'text', text: sentence }, { type: 'text', text: 'Inscríbete aquí', link: `${BASE}/inscripcion/${n}`, bold: true }] },
      { type: 'paragraph', content: [{ type: 'text', text: sentence.repeat(2) }] },
    ],
  };
}

function honestBlocks(): Block[] {
  const blocks: Block[] = [{ kind: 'header-picture', url: `${BASE}/cabecera.png`, description: 'El patio del colegio' }];
  for (let n = 1; blocks.length < 50; n += 1) {
    const kinds: Block[] = [
      { kind: 'text', title: `Sección ${n}`, body: honestText(n) },
      { kind: 'picture', url: `${BASE}/fotos/${n}.png`, description: `Foto de la jornada ${n}`, link: `${BASE}/galeria/${n}` },
      { kind: 'button', label: 'Ver más', link: `${BASE}/mas/${n}` },
      { kind: 'columns', left: FULL_LEFT, right: FULL_RIGHT, background: 'crema' },
      { kind: 'highlight', body: honestText(n), background: 'bosque' },
      { kind: 'divider' },
      { kind: 'spacer', height: 'medium' },
    ];
    for (const block of kinds) if (blocks.length < 50) blocks.push(block);
  }
  return blocks;
}

function lightBlocks(): Block[] {
  const blocks: Block[] = [];
  for (let n = 1; blocks.length < 50; n += 1) {
    const kinds: Block[] = [
      { kind: 'text', title: `Noticia ${n}`, body: `Un párrafo corto sobre la noticia ${n}, con lo esencial y un [enlace](${BASE}/noticias/${n}).` },
      { kind: 'picture', url: `${BASE}/fotos/${n}.png`, description: `Foto ${n}` },
      { kind: 'button', label: 'Leer la noticia', link: `${BASE}/noticias/${n}` },
      { kind: 'divider' },
      { kind: 'spacer', height: 'small' },
    ];
    for (const block of kinds) if (blocks.length < 50) blocks.push(block);
  }
  return blocks;
}

async function measured(blocks: Block[]) {
  expect(blocks).toHaveLength(50);
  expect(validateBlocks(blocks, AURORA)).toEqual([]);
  const links = campaignLinks({ baseUrl: BASE, paths: PATHS }, PREVIEW_TOKEN, PREVIEW_SEND_ID);
  const { html } = await renderEmail(AURORA, { subject: 'Boletín inventado', previewLine: 'Todo lo del mes', blocks }, links);
  const size = measureEmailHtml(html);
  console.info(`[8d1] html ${utf8Bytes(html)} bytes, ${trackedLinkCount(html)} links, measured ${size.bytes}, tooLarge ${size.tooLarge}`);
  return { html, size };
}

describe('an email of 50 blocks (the most the checks allow)', () => {
  it('50 full blocks (long rich texts, two-column blocks, highlighted boxes) pass the line: the warning shows', async () => {
    // Measured when written: about 87 KB of HTML with 79 links, about 103 KB with the allowance. The HTML alone is
    // under 90 KB; the click-tracking allowance takes it over. Said in the report of part 8d1.
    const { html, size } = await measured(honestBlocks());
    expect(utf8Bytes(html)).toBeLessThan(GMAIL_CLIP_BYTES);
    expect(size.tooLarge).toBe(true);
  });

  it('50 light blocks (short news with a picture and a button each) stay under it', async () => {
    const { size } = await measured(lightBlocks());
    expect(size.tooLarge).toBe(false);
  });
});
