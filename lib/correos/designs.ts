/**
 * The starting designs of a new email (release 8, part 8e): «Boletín», «Invitación», «Comunicado» and «En blanco».
 * A design is data: a stable key, its name, one sentence for the picker and a function that builds its first
 * content (the shape `sampleContent` returns). The texts are neutral Spanish placeholders the admin replaces; the
 * pictures are neutral placeholders whose absolute addresses the host hands in (the kit knows no path, no
 * environment value and no host), and every link points at the host's own site address.
 *
 * What every design keeps to, so it is valid for any brand:
 *   - only the block and rich-text shapes of the kit (headings and bold through the rich body, never symbols);
 *   - no colour mark and no background key (a brand's palette is its own, so no key is in every palette);
 *   - no subject and no preview line: the admin writes them (a placeholder subject could be sent by accident).
 */
import type { Block, EmailContent, RichBody, RichInline, RichNode } from './types';

export type StartingDesignKey = 'boletin' | 'invitacion' | 'comunicado' | 'en-blanco';

/** The absolute addresses of the placeholder pictures, from the host's brand file. */
export interface DesignPictures {
  /** The header picture (1200 x 400). */
  header: string;
  /** The news items' pictures (600 x 400), used in turn; at least one. */
  items: readonly string[];
}

export interface StartingDesignOptions {
  /** The host's own site address: every link of a design points here. */
  baseUrl: string;
  pictures: DesignPictures;
}

export interface StartingDesign {
  key: StartingDesignKey;
  /** The name the picker shows. */
  name: string;
  /** One sentence that says what the design holds. */
  description: string;
  /** Whether the design holds pictures (and so needs the host's picture addresses). */
  hasPictures: boolean;
  /** The design's first content: no subject, no preview line, the blocks. */
  build: (options: StartingDesignOptions) => EmailContent;
}

// --- small builders of the rich body -----------------------------------------------------------------------

const rich = (...nodes: RichNode[]): RichBody => ({ format: 'rich', version: 1, nodes });
const words = (text: string): RichInline => ({ type: 'text', text });
const bold = (text: string): RichInline => ({ type: 'text', text, bold: true });
const paragraph = (...content: RichInline[]): RichNode => ({ type: 'paragraph', content });
const heading = (level: 2 | 3, text: string): RichNode => ({ type: 'heading', level, content: [words(text)] });

function siteAddress(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/`;
}

function empty(blocks: Block[]): EmailContent {
  return { subject: '', previewLine: '', blocks };
}

// --- the designs -------------------------------------------------------------------------------------------

const ITEM_COUNT = 3;

function newsletter(options: StartingDesignOptions): EmailContent {
  const items = options.pictures.items.length > 0 ? options.pictures.items : [options.pictures.header];
  const blocks: Block[] = [
    { kind: 'header-picture', url: options.pictures.header, description: 'Imagen de muestra: formas grises sobre un fondo claro.' },
    {
      kind: 'text',
      body: rich(
        heading(2, 'Título del boletín'),
        paragraph(words('Escribe aquí una introducción breve: qué trae este número y por qué vale la pena leerlo.'))
      ),
    },
  ];
  for (let n = 0; n < ITEM_COUNT; n += 1) {
    if (n > 0) blocks.push({ kind: 'divider' });
    blocks.push({
      kind: 'columns',
      left: { picture: { url: items[n % items.length], description: 'Imagen de muestra de la noticia: formas grises.' } },
      right: { text: rich(heading(3, 'Título de la noticia'), paragraph(words('Escribe aquí el texto de tu noticia.'))) },
    });
  }
  blocks.push({ kind: 'button', label: 'Ver más novedades', link: siteAddress(options.baseUrl) });
  return empty(blocks);
}

function invitation(options: StartingDesignOptions): EmailContent {
  return empty([
    {
      kind: 'text',
      body: rich(
        heading(2, 'Nombre del evento'),
        paragraph(words('Escribe aquí una invitación breve: de qué se trata, a quién está dirigido y por qué vale la pena asistir.'))
      ),
    },
    {
      kind: 'highlight',
      body: rich(paragraph(bold('Fecha:'), words(' día, mes y hora')), paragraph(bold('Lugar:'), words(' dirección del evento'))),
    },
    { kind: 'button', label: 'Más información', link: siteAddress(options.baseUrl) },
  ]);
}

function announcement(): EmailContent {
  return empty([
    {
      kind: 'text',
      body: rich(
        heading(2, 'Título del comunicado'),
        paragraph(words('Escribe aquí el mensaje principal en pocas líneas.')),
        paragraph(words('Agrega en este párrafo los detalles que quien lee necesita conocer: qué cambia, desde cuándo y qué debe hacer.')),
        paragraph(words('Si hace falta, usa un párrafo más para las preguntas frecuentes o para dónde pedir ayuda.'))
      ),
    },
    { kind: 'divider' },
    {
      kind: 'text',
      body: rich(paragraph(words('Escribe aquí un saludo de cierre.')), paragraph(bold('Nombre y cargo de quien firma'))),
    },
  ]);
}

export const STARTING_DESIGNS: readonly StartingDesign[] = [
  {
    key: 'boletin',
    name: 'Boletín',
    description: 'Una imagen de cabecera, una introducción y tres noticias con imagen, para un resumen de novedades.',
    hasPictures: true,
    build: newsletter,
  },
  {
    key: 'invitacion',
    name: 'Invitación',
    description: 'Un evento con la fecha y el lugar en un recuadro destacado, y un botón.',
    hasPictures: false,
    build: invitation,
  },
  {
    key: 'comunicado',
    name: 'Comunicado',
    description: 'Un título y algunos párrafos de texto, sin imágenes, para un aviso o un mensaje formal.',
    hasPictures: false,
    build: announcement,
  },
  {
    key: 'en-blanco',
    name: 'En blanco',
    description: 'Un correo vacío para armarlo bloque por bloque.',
    hasPictures: false,
    build: () => empty([]),
  },
];

export const STARTING_DESIGN_KEYS: readonly StartingDesignKey[] = STARTING_DESIGNS.map((design) => design.key);

/** The design of a key, or null for anything that is not one. */
export function findStartingDesign(key: unknown): StartingDesign | null {
  return STARTING_DESIGNS.find((design) => design.key === key) ?? null;
}
