/** Order follows the work, not the recording numbers. */
export const guides = {
  g01: {
    label: '¿Dónde encuentro el legado?',
    duration: '0:44',
    practice: 'Rutina del Buen Día',
    section: 'Al recibir el curso',
  },
  g02: {
    label: '¿Cómo hago mi primera promesa?',
    duration: '0:54',
    practice: 'Círculo de palabra',
    section: 'Al recibir el curso',
  },
  g05: {
    label: '¿Cómo pido apoyo?',
    duration: '0:52',
    practice: 'Círculo de palabra',
    section: 'Al escribir una promesa',
  },
  g06: {
    label: '¿Cómo defino un hito?',
    duration: '0:47',
    practice: 'Equipos base cooperativos',
    section: 'Al escribir una promesa',
  },
  g07: {
    label: '¿Qué hago si falta mi contraparte?',
    duration: '0:42',
    practice: 'Coherencia pedagógica entre los educadores del grupo',
    section: 'Al escribir una promesa',
  },
  g03: {
    label: '¿Cuándo queda prometida?',
    duration: '0:44',
    practice: 'Círculo de palabra',
    section: 'Al escribir una promesa',
  },
  g09: {
    label: '¿Acepto o pido un ajuste?',
    duration: '0:50',
    practice: 'Elección y voz del estudiante',
    section: 'Al recibir una petición',
  },
  g10: {
    label: '¿Cómo respondo a un pedido de apoyo?',
    duration: '0:44',
    practice: 'Coherencia pedagógica entre los educadores del grupo',
    section: 'Al recibir una petición',
  },
  g11: {
    label: '¿Cómo registro un avance?',
    duration: '0:45',
    practice: 'Equipos base cooperativos',
    section: 'Durante el seguimiento',
  },
  g12: {
    label: '¿Quién podrá leer mi aviso?',
    duration: '0:47',
    practice: 'Coherencia pedagógica entre los educadores del grupo',
    section: 'Durante el seguimiento',
  },
  g13: {
    label: '¿Cómo cambio lo acordado?',
    duration: '0:55',
    practice: 'Elección y voz del estudiante',
    section: 'Durante el seguimiento',
  },
  g14: {
    label: '¿Qué dejo como evidencia y como legado?',
    duration: '0:51',
    practice: 'Capitanes del día',
    section: 'Al cerrar la promesa',
  },
  g15: {
    label: '¿Cómo respondo al cierre?',
    duration: '0:46',
    practice: 'Comunidades de crecimiento por nivel',
    section: 'Al cerrar la promesa',
  },
  g16: {
    label: '¿Cómo acordamos una reparación?',
    duration: '0:44',
    practice: 'Comunidades de crecimiento por nivel',
    section: 'Al cerrar la promesa',
  },
  g04: {
    label: '¿Cómo cargo o actualizo un informe?',
    duration: '0:58',
    practice: 'Capitanes del día',
    section: 'En la gestión del colegio',
  },
  g08: {
    label: '¿Cómo asigno una contraparte?',
    duration: '0:48',
    practice: 'Comunidades de crecimiento por nivel',
    section: 'En la gestión del colegio',
  },
} as const;

export type GuideId = keyof typeof guides;

export const guideGroups = Array.from(new Set(Object.values(guides).map((g) => g.section))).map((section) => ({
  section,
  ids: (Object.keys(guides) as GuideId[]).filter((id) => guides[id].section === section),
}));
