// Release 8, part 8c: invented blocks of every kind for the kit's tests (no real organisation, person or address).
// The palette keys are AURORA's (`fixtures.ts`): bosque (dark), crema (light), arcilla (between).
import type { Block, ColumnSide, EmailContent, RichBody } from '../types';

/** A short rich body: a small heading and a paragraph with a link. */
export const RICH_SHORT: RichBody = {
  format: 'rich',
  version: 1,
  nodes: [
    { type: 'heading', level: 3, content: [{ type: 'text', text: 'Un título corto' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Lee ' },
        { type: 'text', text: 'la nota', link: 'https://aurora.example.test/nota' },
        { type: 'text', text: '.' },
      ],
    },
  ],
};

/** A rich body with a colour mark in crema (readable on bosque, not on crema or on the sheet). */
export function richWithColor(color: string): RichBody {
  return {
    format: 'rich',
    version: 1,
    nodes: [{ type: 'paragraph', content: [{ type: 'text', text: 'Con color', color }] }],
  };
}

export const FULL_LEFT: ColumnSide = {
  picture: { url: 'https://aurora.example.test/izquierda.png', description: 'Foto de la izquierda', link: 'https://aurora.example.test/izquierda' },
  text: RICH_SHORT,
  button: { label: 'Ver la izquierda', link: 'https://aurora.example.test/boton-izquierda' },
};

export const FULL_RIGHT: ColumnSide = {
  picture: { url: 'https://aurora.example.test/derecha.png', description: 'Foto de la derecha', link: 'mailto:hola@aurora.example.test' },
  text: 'Texto **antiguo** con [enlace](https://aurora.example.test/antiguo).',
  button: { label: 'Ver la derecha', link: 'https://aurora.example.test/boton-derecha' },
};

/** One block of every kind, each with every optional field set (as `cleanBlocks` stores them). */
export const ALL_KINDS: Block[] = [
  { kind: 'header-picture', url: 'https://aurora.example.test/cabecera.png', description: 'Patio del colegio' },
  { kind: 'text', title: 'Un título', body: RICH_SHORT, background: 'crema' },
  { kind: 'picture', url: 'https://aurora.example.test/foto.png', description: 'Una foto', link: 'https://aurora.example.test/foto' },
  { kind: 'button', label: 'Inscribirse', link: 'https://aurora.example.test/inscripcion', background: 'bosque' },
  { kind: 'columns', left: FULL_LEFT, right: FULL_RIGHT, background: 'crema' },
  { kind: 'divider' },
  { kind: 'spacer', height: 'small' },
  { kind: 'spacer', height: 'medium' },
  { kind: 'spacer', height: 'large' },
  { kind: 'highlight', body: richWithColor('crema'), background: 'bosque' },
];

/** The same kinds with no optional field (the minimal valid forms). */
export const MINIMAL_KINDS: Block[] = [
  { kind: 'header-picture', url: 'https://aurora.example.test/cabecera.png', description: 'Patio' },
  { kind: 'text', body: 'Hola.' },
  { kind: 'picture', url: 'https://aurora.example.test/foto.png', description: 'Una foto' },
  { kind: 'button', label: 'Inscribirse', link: 'https://aurora.example.test/inscripcion' },
  { kind: 'columns', left: { text: 'Solo a la izquierda.' }, right: {} },
  { kind: 'divider' },
  { kind: 'spacer', height: 'medium' },
  { kind: 'highlight', body: 'Importante.' },
];

export const BLOCKS_CONTENT: EmailContent = {
  subject: 'Correo con bloques nuevos',
  previewLine: 'Columnas, líneas, espacios y recuadros',
  blocks: ALL_KINDS,
};
