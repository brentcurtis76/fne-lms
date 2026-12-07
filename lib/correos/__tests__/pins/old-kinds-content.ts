// An email made only of the kinds that existed before part 8c of release 8: text (old string body and rich body,
// with and without a title), picture (with and without a link) and button (invented data). Its drawing at the
// commit before part 8c (9eafcff56) is pinned in `old-kinds.html` and `old-kinds.txt` beside this file.
import type { EmailContent, ListLinks } from '../../types';
import { RICH_ALL } from '../rich-fixtures';

export const OLD_KINDS_CONTENT: EmailContent = {
  subject: 'Correo con los bloques de siempre',
  previewLine: 'Texto, imagen y botón',
  blocks: [
    { kind: 'text', title: 'Un título', body: 'Hola a **todas y todos**.\n\n- un punto\n- otro con [enlace](https://aurora.example.test/a)' },
    { kind: 'picture', url: 'https://aurora.example.test/foto.png', description: 'Una foto inventada' },
    { kind: 'picture', url: 'https://aurora.example.test/otra.png', description: 'Otra foto', link: 'https://aurora.example.test/galeria' },
    { kind: 'text', body: RICH_ALL },
    { kind: 'button', label: 'Inscribirse', link: 'https://aurora.example.test/inscripcion' },
    { kind: 'text', title: 'Cierre', body: 'Gracias.' },
  ],
};

export const OLD_KINDS_LINKS: ListLinks = {
  unsubscribeUrl: 'https://aurora.example.test/baja?t=invented',
  preferencesUrl: 'https://aurora.example.test/preferencias?t=invented',
};
