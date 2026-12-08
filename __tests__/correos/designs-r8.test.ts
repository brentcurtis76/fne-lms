// @vitest-environment node
/**
 * Release 8, part 8e: the four starting designs (scenarios D2, D3, D5, D6), built with GENERA's brand and with the
 * kit's sample brand. Each filled design is a valid email as it opens: the save's own parser passes it with only a
 * subject added (the subject was always the admin's to write; no design gives one); it comes back equal through
 * `cleanBlocks` and through the editor's conversion; it is drawn as HTML and as plain text; every picture address
 * is absolute, on the given site address, and names a file in both picture folders, which are equal byte for byte.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STARTING_DESIGNS,
  STARTING_DESIGN_KEYS,
  findStartingDesign,
  renderEmail,
  renderText,
  validateContent,
  type Block,
  type Brand,
  type DesignPictures,
  type EmailContent,
  type RichBody,
  type TextBody,
} from '../../lib/correos';
import { cleanBlocks, parseCampaignInput } from '../../lib/correos/campaigns';
import { generaBrand, generaDesignPictureUrls, designPictureUrls as generaNeutralName, GENERA_DESIGN_PICTURE_PATHS } from '../../lib/correos-host/brand';
import { sampleBrand, designPictureUrls, DESIGN_PICTURE_PATHS } from '../../kit/correos/host-sample/brand';
import { toEditorBlocks, toStoredBlocks } from '../../components/correos/campaign-screens';
import { docToRich, richToDoc } from '../../components/correos/rich-convert';

const REPO = join(__dirname, '../..');
const GENERA_FOLDER = join(REPO, 'public/correos/disenos');
const KIT_FOLDER = join(REPO, 'kit/correos/host-sample/public/correos/disenos');
const BASE = 'https://sitio.example.test';
const LINKS = { unsubscribeUrl: `${BASE}/api/boletin/baja?t=1`, preferencesUrl: `${BASE}/boletin/preferencias?t=1` };
const SUBJECT = 'Asunto inventado';

const brands: Array<[string, Brand, DesignPictures]> = [
  ['GENERA', generaBrand(`${BASE}/`), generaDesignPictureUrls(`${BASE}/`)],
  ['sample', sampleBrand(BASE), designPictureUrls(BASE)],
];

const FILLED = STARTING_DESIGNS.filter((design) => design.key !== 'en-blanco');

function pictureUrls(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'picture' || block.kind === 'header-picture') out.push(block.url);
    if (block.kind === 'columns') for (const side of [block.left, block.right]) if (side.picture) out.push(side.picture.url);
  }
  return out;
}

function links(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'button') out.push(block.link);
    if (block.kind === 'picture' && block.link) out.push(block.link);
    if (block.kind === 'columns') for (const side of [block.left, block.right]) {
      if (side.button) out.push(side.button.link);
      if (side.picture?.link) out.push(side.picture.link);
    }
  }
  return out;
}

function bodies(blocks: Block[]): TextBody[] {
  const out: TextBody[] = [];
  for (const block of blocks) {
    if (block.kind === 'text' || block.kind === 'highlight') out.push(block.body);
    if (block.kind === 'columns') for (const side of [block.left, block.right]) if (side.text !== undefined) out.push(side.text);
  }
  return out;
}

describe('the list of designs', () => {
  it('holds the four designs in order, with their names and one sentence each', () => {
    expect(STARTING_DESIGNS.map((design) => design.name)).toEqual(['Boletín', 'Invitación', 'Comunicado', 'En blanco']);
    expect(STARTING_DESIGN_KEYS).toEqual(['boletin', 'invitacion', 'comunicado', 'en-blanco']);
    for (const design of STARTING_DESIGNS) {
      expect(design.description.trim().endsWith('.'), design.key).toBe(true);
      expect(design.description.split(/[.!?](\s|$)/).filter((part) => part && part.trim()).length, design.key).toBe(1);
    }
    expect(findStartingDesign('invitacion')?.name).toBe('Invitación');
    expect(findStartingDesign('otro')).toBeNull();
    expect(findStartingDesign(undefined)).toBeNull();
  });

  it('carries no word of the brand nor of education in particular (D6)', () => {
    const source = readFileSync(join(REPO, 'lib/correos/designs.ts'), 'utf8');
    for (const word of [/\bgenera\b/i, /nueva\s+educaci[oó]n/i, /nuevaeducacion/i, /fundaci[oó]n/i, /\baula/i, /docente/i, /colegio/i, /escuela/i, /estudiante/i, /alumn/i, /profesor/i, /apoderad/i, /educa/i, /lorem/i]) {
      expect(source, String(word)).not.toMatch(word);
    }
  });
});

describe('the placeholder pictures', () => {
  it('are the same files, byte for byte, in GENERA and in the kit, and the brand files name the same paths', () => {
    const names = readdirSync(GENERA_FOLDER).sort();
    expect(readdirSync(KIT_FOLDER).sort()).toEqual(names);
    expect(names).toEqual(['cabecera.png', 'noticia-1.png', 'noticia-2.png', 'noticia-3.png']);
    for (const name of names) expect(readFileSync(join(KIT_FOLDER, name)).equals(readFileSync(join(GENERA_FOLDER, name))), name).toBe(true);
    expect(GENERA_DESIGN_PICTURE_PATHS).toEqual(DESIGN_PICTURE_PATHS);
    expect(generaNeutralName).toBe(generaDesignPictureUrls);
  });

  it('are PNG files of the agreed sizes, each under 60 KB', () => {
    const size = (name: string) => {
      const bytes = readFileSync(join(GENERA_FOLDER, name));
      expect(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), name).toBe(true);
      expect(bytes.length, name).toBeLessThan(60 * 1024);
      return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    };
    expect(size('cabecera.png')).toEqual([1200, 400]);
    for (const name of ['noticia-1.png', 'noticia-2.png', 'noticia-3.png']) expect(size(name)).toEqual([600, 400]);
  });
});

describe.each(brands)('with the %s brand', (_label, brand, pictures) => {
  const options = { baseUrl: BASE, pictures };

  describe.each(FILLED.map((design) => [design.key, design] as const))('«%s»', (_key, design) => {
    const content = design.build(options);

    it('gives no subject and no preview line (the admin writes them)', () => {
      expect(content.subject).toBe('');
      expect(content.previewLine ?? '').toBe('');
    });

    it('passes the save parser with only a subject added, and is stored exactly as built (D3)', () => {
      expect(validateContent({ ...content, subject: SUBJECT }, brand)).toEqual([]);
      const parsed = parseCampaignInput({ subject: SUBJECT, previewLine: content.previewLine, blocks: content.blocks, listIds: [] }, brand);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.input.blocks).toEqual(content.blocks);
    });

    it('comes back equal through cleanBlocks and through the editor conversion', () => {
      expect(cleanBlocks(content.blocks)).toEqual(content.blocks);
      expect(toStoredBlocks(toEditorBlocks(content.blocks, { openText: true }))).toEqual(content.blocks);
      expect(toStoredBlocks(toEditorBlocks(content.blocks))).toEqual(content.blocks);
      // The rich editor reads and writes each body without changing it.
      for (const body of bodies(content.blocks)) expect(docToRich(richToDoc(body as RichBody))).toEqual(body);
    });

    it('is drawn as HTML and as plain text', async () => {
      const full: EmailContent = { ...content, subject: SUBJECT };
      const rendered = await renderEmail(brand, full, LINKS);
      expect(rendered.html).toContain('<html');
      for (const url of pictureUrls(content.blocks)) expect(rendered.html).toContain(url);
      const text = renderText(brand, full, LINKS);
      expect(text.length).toBeGreaterThan(0);
      // No symbol of the old markup: bold and headings come from the rich body.
      expect(text).not.toContain('**');
      expect(text).toContain(design.key === 'invitacion' ? 'Fecha: día, mes y hora' : 'Escribe aquí');
      for (const url of links(content.blocks)) expect(text).toContain(url);
    });

    it('points every picture and link at the site address, and every picture names a file in both folders (D5)', () => {
      for (const url of [...pictureUrls(content.blocks), ...links(content.blocks)]) {
        expect(url.startsWith(`${BASE}/`), url).toBe(true);
        expect(new URL(url).origin).toBe(BASE);
      }
      for (const url of pictureUrls(content.blocks)) {
        const name = new URL(url).pathname.replace(/^\/correos\/disenos\//, '');
        expect(new URL(url).pathname, url).toBe(`/correos/disenos/${name}`);
        expect(readdirSync(GENERA_FOLDER)).toContain(name);
        expect(readdirSync(KIT_FOLDER)).toContain(name);
      }
    });

    it('uses no colour mark and no background key', () => {
      const json = JSON.stringify(content.blocks);
      expect(json).not.toMatch(/"color"|"background"|"size"/);
    });
  });

  it('«Boletín» holds a header picture first, three news items in two columns with a divider between them, and one button last', () => {
    const blocks = findStartingDesign('boletin')!.build(options).blocks;
    expect(blocks.map((block) => block.kind)).toEqual(['header-picture', 'text', 'columns', 'divider', 'columns', 'divider', 'columns', 'button']);
    for (const block of blocks.filter((b) => b.kind === 'columns')) {
      if (block.kind !== 'columns') continue;
      expect(block.left.picture?.url).toMatch(/^https:\/\/sitio\.example\.test\/correos\/disenos\/noticia-\d\.png$/);
      const heading = (block.right.text as RichBody).nodes[0];
      expect(heading.type).toBe('heading');
    }
    expect(blocks[0].kind === 'header-picture' && blocks[0].url).toBe(`${BASE}/correos/disenos/cabecera.png`);
  });

  it('«Invitación» holds a heading, a text, the date and the place in a highlighted box, and exactly one button', () => {
    const blocks = findStartingDesign('invitacion')!.build(options).blocks;
    expect(blocks.map((block) => block.kind)).toEqual(['text', 'highlight', 'button']);
    expect(blocks.filter((block) => block.kind === 'button')).toHaveLength(1);
    const box = JSON.stringify(blocks[1]);
    expect(box).toContain('Fecha:');
    expect(box).toContain('Lugar:');
  });

  it('«Comunicado» is text with at most a dividing line, and no picture', () => {
    const blocks = findStartingDesign('comunicado')!.build(options).blocks;
    expect(blocks.every((block) => block.kind === 'text' || block.kind === 'divider')).toBe(true);
    expect(blocks.filter((block) => block.kind === 'divider').length).toBeLessThanOrEqual(1);
    expect(pictureUrls(blocks)).toEqual([]);
  });

  it('«En blanco» holds no block; it asks only what an empty email always asked (a subject, a first block)', () => {
    const content = findStartingDesign('en-blanco')!.build(options);
    expect(content).toEqual({ subject: '', previewLine: '', blocks: [] });
    expect(validateContent(content, brand)).toEqual(['El correo necesita un asunto.', 'El correo necesita al menos un bloque.']);
  });
});
