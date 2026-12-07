// An email written before release 8: text bodies in the old symbol markup (invented data). Its drawing at the
// commit before part 8b of release 8 is pinned in `old-body.html` and `old-body.txt` beside this file.
import type { EmailContent, ListLinks } from '../../types';

export const OLD_BODY_CONTENT: EmailContent = {
  subject: 'Boletín de prueba',
  previewLine: 'Lo que viene este mes',
  blocks: [
    {
      kind: 'text',
      title: 'Novedades del mes',
      body:
        'Hola a **todas y todos**.\nEsta es una segunda línea del mismo párrafo.\n\n' +
        'Lee [nuestra **página**](https://aurora.example.test/noticias?mes=12) o escribe a [la secretaría](mailto:secretaria@aurora.example.test).\n' +
        'También [https://aurora.example.test/](https://aurora.example.test/) y un enlace malo [aquí](javascript:alert(1)).\n\n' +
        '- primer **punto**\n- segundo punto con [enlace](http://aurora.example.test/a)\n  - tercero con sangría\n\n' +
        'Texto escrito <b>hola</b> <script>x</script> & "comillas".\n\n\n\nÚltimo párrafo.',
    },
    { kind: 'text', body: 'Un bloque sin título.\r\nCon salto de Windows.' },
    { kind: 'button', label: 'Inscribirse', link: 'https://aurora.example.test/inscripcion' },
  ],
};

export const OLD_BODY_LINKS: ListLinks = {
  unsubscribeUrl: 'https://aurora.example.test/baja?t=invented',
  preferencesUrl: 'https://aurora.example.test/preferencias?t=invented',
};
