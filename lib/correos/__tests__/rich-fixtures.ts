// Invented rich bodies for the tests of release 8, part 8b. Colour keys are the AURORA brand's (fixtures.ts):
// `bosque` and `arcilla` read on its sheet, `crema` does not.
import type { EmailContent, RichBody } from '../types';

/** One rich body with every formatting: both headings, three sizes, bold, italic, colour, links, centre, bullets, breaks. */
export const RICH_ALL: RichBody = {
  format: 'rich',
  version: 1,
  nodes: [
    { type: 'heading', level: 2, content: [{ type: 'text', text: 'Título grande' }] },
    { type: 'heading', level: 3, align: 'center', content: [{ type: 'text', text: 'Título chico ' }, { type: 'text', text: 'en arcilla', color: 'arcilla' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Texto normal, ' },
        { type: 'text', text: 'negrita', bold: true },
        { type: 'text', text: ', ' },
        { type: 'text', text: 'cursiva', italic: true },
        { type: 'text', text: ', ' },
        { type: 'text', text: 'ambas', bold: true, italic: true },
        { type: 'text', text: ' y ' },
        { type: 'text', text: 'verde bosque', color: 'bosque' },
        { type: 'text', text: '.' },
        { type: 'break' },
        { type: 'text', text: 'Segunda línea: ' },
        { type: 'text', text: 'chica', size: 'small' },
        { type: 'text', text: ', ' },
        { type: 'text', text: 'normal', size: 'normal' },
        { type: 'text', text: ' y ' },
        { type: 'text', text: 'grande', size: 'large' },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'paragraph',
      align: 'center',
      content: [
        { type: 'text', text: 'Un párrafo centrado con ' },
        { type: 'text', text: 'nuestra ', link: 'https://aurora.example.test/noticias' },
        { type: 'text', text: 'página', link: 'https://aurora.example.test/noticias', bold: true },
        { type: 'text', text: ', un ' },
        { type: 'text', text: 'enlace en arcilla', link: 'https://aurora.example.test/arcilla', color: 'arcilla' },
        { type: 'text', text: ' y ' },
        { type: 'text', text: 'la secretaría', link: 'mailto:secretaria@aurora.example.test' },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'list',
      items: [
        [{ type: 'text', text: 'Primer punto' }],
        [{ type: 'text', text: 'Segundo punto con ' }, { type: 'text', text: 'enlace', link: 'http://aurora.example.test/a' }],
        [{ type: 'text', text: 'Tercer punto, ' }, { type: 'text', text: 'en dos', bold: true }, { type: 'break' }, { type: 'text', text: 'líneas' }],
      ],
    },
    { type: 'paragraph', align: 'left', content: [{ type: 'text', text: 'Escrito a mano: <b>hola</b> <script>alert(1)</script> <img src=x onerror=alert(1)> & "comillas".' }] },
  ],
};

export const RICH_ALL_TEXT = [
  'Título grande',
  '',
  'Título chico en arcilla',
  '',
  'Texto normal, negrita, cursiva, ambas y verde bosque.',
  'Segunda línea: chica, normal y grande.',
  '',
  'Un párrafo centrado con nuestra página (https://aurora.example.test/noticias), un enlace en arcilla (https://aurora.example.test/arcilla) y la secretaría (secretaria@aurora.example.test).',
  '',
  '- Primer punto',
  '- Segundo punto con enlace (http://aurora.example.test/a)',
  '- Tercer punto, en dos',
  'líneas',
  '',
  'Escrito a mano: <b>hola</b> <script>alert(1)</script> <img src=x onerror=alert(1)> & "comillas".',
].join('\n');

export const RICH_CONTENT: EmailContent = {
  subject: 'Correo con formato',
  previewLine: 'Todo el formato de la versión 8',
  blocks: [
    { kind: 'text', title: 'Un bloque con formato', body: RICH_ALL },
    { kind: 'button', label: 'Inscribirse', link: 'https://aurora.example.test/inscripcion' },
  ],
};
