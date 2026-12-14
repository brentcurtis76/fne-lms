/**
 * Genera - Notification Events Registry
 *
 * Centralized configuration for all notification event types.
 * Provides type-safe defaults that can be overridden by database templates.
 *
 * Architecture: Hybrid (Code Defaults + DB Override)
 * - Code provides sensible defaults for all events
 * - Database templates can override when more flexibility is needed
 * - If DB template substitution fails, code defaults are used
 */

import {
  DISENO_ACTIVADO_PATH,
  DISENO_ACTIVADO_TITLE,
  DISENO_HOME_PATH,
  disenoActivadoDescription,
  renderDisenoNotice,
} from './diseno/notices/render';

// ============================================
// EVENT DATA INTERFACES
// ============================================

/** Base interface for all event data */
export interface BaseEventData {
  [key: string]: unknown;
}

/** Course-related event data */
export interface CourseEventData extends BaseEventData {
  course?: {
    id?: string;
    name?: string;
  };
  assigned_by?: string;
  student_id?: string;
}

/** Module-related event data */
export interface ModuleEventData extends BaseEventData {
  module?: {
    id?: string;
    name?: string;
  };
  course?: {
    id?: string;
    name?: string;
  };
  student_id?: string;
}

/** Learning path event data */
export interface LearningPathEventData extends BaseEventData {
  learning_path?: {
    id?: string;
    name?: string;
  };
  assigned_by?: string;
}

/** Assignment-related event data */
export interface AssignmentEventData extends BaseEventData {
  assignment?: {
    id?: string;
    title?: string;
    due_date?: string;
  };
  student_id?: string;
  submission_id?: string;
}

/**
 * Message-related event data, as `/api/messaging/send` persists it. The nested
 * `sender.name` / `message_preview` shape is an older fallback.
 */
export interface MessageEventData extends BaseEventData {
  sender_name?: string;
  content?: string;
  sender?: {
    id?: string;
    name?: string;
  };
  message_preview?: string;
  message_id?: string;
  recipient_id?: string;
}

/**
 * Mention event data, as `/api/messaging/mention` persists it. The nested
 * `mentioned_by.name` shape is an older fallback.
 */
export interface MentionEventData extends BaseEventData {
  author_name?: string;
  content_preview?: string;
  mentioned_by?: {
    id?: string;
    name?: string;
  };
  workspace?: {
    id?: string;
    name?: string;
  };
  mentioned_user_id?: string;
  workspace_id?: string;
}

/** Feedback event data */
export interface FeedbackEventData extends BaseEventData {
  school?: {
    id?: string;
    name?: string;
  };
  feedback_preview?: string;
  feedback_id?: string;
  assigned_users?: string[];
}

/** Consultant assignment event data */
export interface ConsultantEventData extends BaseEventData {
  consultant?: {
    id?: string;
    name?: string;
  };
  student_id?: string;
}

/** System update event data */
export interface SystemUpdateEventData extends BaseEventData {
  update_title?: string;
  update_message?: string;
}

/** Consultor session event data */
export interface SessionEventData extends BaseEventData {
  session?: {
    id?: string;
    title?: string;
    date?: string;
    time?: string;
    /**
     * End of the session, pre-formatted (`"10:30"`). Carried so `session_rescheduled`
     * can render a RANGE: a duration-only move (09:00–10:30 → 09:00–11:30) leaves the
     * start identical, and start-only copy would show the reader the same thing twice.
     */
    end_time?: string | null;
    /**
     * Absolute platform URL (`{base}/meet/session/{id}`), never the raw
     * `meeting_link`: notification payloads are persisted in the event log and
     * rendered into e-mail, so the link they carry must be one that
     * re-authorizes the reader.
     */
    join_url?: string | null;
    /**
     * The schedule a `session_rescheduled` event is moving AWAY from, pre-formatted
     * for display. Optional — only that event carries them: a reader holding the old
     * time in their calendar needs to see what changed, not just what it is now.
     */
    previous_date?: string | null;
    previous_time?: string | null;
    previous_end_time?: string | null;
  };
  requester?: {
    id?: string;
    name?: string;
  };
  requester_id?: string;
  changed_fields?: string[];
  review_notes?: string;
  admin_user_ids?: string[];
  facilitator_ids?: string[];
  attendee_ids?: string[];
}

/** Union type for all event data types */
export type NotificationEventData =
  | CourseEventData
  | ModuleEventData
  | LearningPathEventData
  | AssignmentEventData
  | MessageEventData
  | MentionEventData
  | FeedbackEventData
  | ConsultantEventData
  | SystemUpdateEventData
  | SessionEventData
  | BaseEventData;

// ============================================
// CONFIGURATION INTERFACE
// ============================================

/**
 * Event data accessor type for runtime flexibility.
 *
 * H-3 NOTE: We use Record<string, any> for the accessor because template
 * functions need to access nested properties dynamically (d.course?.name).
 * The typed interfaces above serve as documentation for expected data shapes.
 *
 * The template functions safely handle missing properties via optional
 * chaining, so undefined access returns undefined rather than throwing.
 *
 * For type-safe calls, use explicit typing:
 * @example
 * const data: CourseEventData = { course: { name: 'Test' } };
 * NOTIFICATION_EVENTS['course_assigned'].defaultTitle(data);
 */
type EventDataAccessor = Record<string, any>;

/** Longest name and preview a registry template puts in a title or description. */
const NAME_MAX = 80;
const PREVIEW_MAX = 120;

/** Payload text for display: whitespace collapsed, cut to `max` characters with an ellipsis; '' when not a string. */
function bounded(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export interface NotificationEventConfig {
  /** Function to generate default title from event data */
  defaultTitle: (data: EventDataAccessor) => string;
  /** Function to generate default description from event data */
  defaultDescription: (data: EventDataAccessor) => string;
  /** Default URL to navigate to when notification is clicked */
  defaultUrl: string;
  /** Importance level: affects display priority and quiet hours behavior */
  importance: 'low' | 'normal' | 'high';
  /** Category for grouping and filtering notifications */
  category: string;
}

/**
 * Registry of all notification event configurations.
 *
 * To add a new event type:
 * 1. Add entry here with appropriate defaults
 * 2. Ensure the API route passes the expected data structure
 * 3. Optionally add a database template to override
 */

/** A Diseño 2027 event of release 2, 3 or 4, worded by `lib/diseno/notices/render.ts` (which words every one of them). */
function disenoLedgerEvent(eventType: string): NotificationEventConfig {
  return {
    defaultTitle: (d) => renderDisenoNotice(eventType, d)?.title ?? 'Diseño 2027',
    defaultDescription: (d) => renderDisenoNotice(eventType, d)?.description ?? '',
    defaultUrl: DISENO_HOME_PATH,
    importance: 'normal',
    category: 'assignments',
  };
}

export const NOTIFICATION_EVENTS: Record<string, NotificationEventConfig> = {
  // ============================================
  // COURSE EVENTS
  // ============================================

  course_assigned: {
    defaultTitle: (d) =>
      d.course?.name
        ? `Nuevo curso asignado: ${d.course.name}`
        : 'Nuevo curso asignado',
    defaultDescription: (d) =>
      d.course?.name
        ? `Se te ha asignado el curso "${d.course.name}". Haz clic para comenzar tu aprendizaje.`
        : 'Se te ha asignado un nuevo curso.',
    defaultUrl: '/mi-aprendizaje',
    importance: 'normal',
    category: 'courses',
  },

  course_completed: {
    defaultTitle: (d) =>
      d.course?.name
        ? `¡Curso completado!: ${d.course.name}`
        : '¡Curso completado!',
    defaultDescription: (d) =>
      d.course?.name
        ? `Has completado exitosamente el curso "${d.course.name}". ¡Felicitaciones!`
        : 'Has completado un curso exitosamente.',
    defaultUrl: '/mi-aprendizaje',
    importance: 'normal',
    category: 'courses',
  },

  module_completed: {
    defaultTitle: (d) =>
      d.module?.name ? `Módulo completado: ${d.module.name}` : 'Módulo completado',
    defaultDescription: (d) => {
      const moduleName = d.module?.name || 'el módulo';
      const courseName = d.course?.name ? ` del curso "${d.course.name}"` : '';
      return `Has completado ${moduleName}${courseName}.`;
    },
    defaultUrl: '/mi-aprendizaje',
    importance: 'low',
    category: 'courses',
  },

  // ============================================
  // LEARNING PATH EVENTS
  // ============================================

  learning_path_assigned: {
    defaultTitle: (d) =>
      d.learning_path?.name
        ? `Nueva ruta asignada: ${d.learning_path.name}`
        : 'Nueva ruta de aprendizaje asignada',
    defaultDescription: (d) =>
      d.learning_path?.name
        ? `Se te ha asignado la ruta de aprendizaje "${d.learning_path.name}".`
        : 'Se te ha asignado una nueva ruta de aprendizaje.',
    defaultUrl: '/mi-aprendizaje',
    importance: 'normal',
    category: 'courses',
  },

  // ============================================
  // ASSIGNMENT EVENTS
  // ============================================

  assignment_created: {
    defaultTitle: (d) =>
      d.assignment?.title
        ? `Nueva tarea: ${d.assignment.title}`
        : 'Nueva tarea asignada',
    defaultDescription: (d) => {
      const title = d.assignment?.title || 'una nueva tarea';
      const dueDate = d.assignment?.due_date
        ? ` Fecha límite: ${new Date(d.assignment.due_date).toLocaleDateString('es-CL')}.`
        : '';
      return `Tienes asignada la tarea "${title}".${dueDate}`;
    },
    defaultUrl: '/assignments',
    importance: 'normal',
    category: 'assignments',
  },

  assignment_feedback: {
    defaultTitle: (d) =>
      d.assignment?.title
        ? `Retroalimentación recibida: ${d.assignment.title}`
        : 'Has recibido retroalimentación',
    defaultDescription: (d) =>
      d.assignment?.title
        ? `Tu tarea "${d.assignment.title}" ha sido revisada.`
        : 'Una de tus tareas ha sido revisada.',
    defaultUrl: '/assignments',
    importance: 'normal',
    category: 'assignments',
  },

  assignment_due_soon: {
    defaultTitle: (d) =>
      d.assignment?.title
        ? `Tarea próxima a vencer: ${d.assignment.title}`
        : 'Tarea próxima a vencer',
    defaultDescription: (d) => {
      const title = d.assignment?.title || 'una tarea';
      const dueDate = d.assignment?.due_date
        ? new Date(d.assignment.due_date).toLocaleDateString('es-CL')
        : 'pronto';
      return `La tarea "${title}" vence el ${dueDate}. No olvides completarla.`;
    },
    defaultUrl: '/assignments',
    importance: 'high',
    category: 'assignments',
  },

  // ============================================
  // MESSAGING EVENTS
  // ============================================

  message_sent: {
    defaultTitle: (d) => {
      const name = bounded(d.sender_name, NAME_MAX) || bounded(d.sender?.name, NAME_MAX);
      return name ? `Mensaje de ${name}` : 'Nuevo mensaje';
    },
    defaultDescription: (d) =>
      bounded(d.content, PREVIEW_MAX) ||
      bounded(d.message_preview, PREVIEW_MAX) ||
      'Has recibido un nuevo mensaje.',
    defaultUrl: '/messages',
    importance: 'normal',
    category: 'messaging',
  },

  user_mentioned: {
    defaultTitle: (d) => {
      const name = bounded(d.author_name, NAME_MAX) || bounded(d.mentioned_by?.name, NAME_MAX);
      return name ? `${name} te ha mencionado` : 'Te han mencionado';
    },
    defaultDescription: (d) => {
      const preview = bounded(d.content_preview, PREVIEW_MAX);
      if (preview) return preview;
      const workspace = bounded(d.workspace?.name, NAME_MAX);
      return `Has sido mencionado en una conversación${workspace ? ` en "${workspace}"` : ''}.`;
    },
    defaultUrl: '/workspace',
    importance: 'normal',
    category: 'messaging',
  },

  // ============================================
  // ADMIN EVENTS
  // ============================================

  new_feedback: {
    defaultTitle: (d) => {
      const school = d.school?.name;
      return school ? `Nuevo feedback: ${school}` : 'Nuevo feedback recibido';
    },
    defaultDescription: (d) => {
      const preview = d.feedback_preview?.substring(0, 100);
      return preview ? `${preview}...` : 'Un usuario ha enviado nuevo feedback.';
    },
    defaultUrl: '/admin/feedback',
    importance: 'high',
    category: 'admin',
  },

  feedback_reply: {
    defaultTitle: () => 'Tu reporte tiene una respuesta de Soporte',
    defaultDescription: () => 'Soporte respondió a un problema que reportaste. Ábrelo en «Mis reportes».',
    defaultUrl: '/profile/reportes',
    importance: 'normal',
    category: 'system',
  },

  consultant_assigned: {
    defaultTitle: (d) =>
      d.consultant?.name
        ? `Nuevo consultor asignado: ${d.consultant.name}`
        : 'Consultor asignado',
    defaultDescription: (d) =>
      d.consultant?.name
        ? `${d.consultant.name} ha sido asignado como tu consultor.`
        : 'Se te ha asignado un nuevo consultor.',
    defaultUrl: '/mi-perfil',
    importance: 'normal',
    category: 'admin',
  },

  // ============================================
  // QA TESTING EVENTS
  // ============================================

  qa_test_failed: {
    defaultTitle: (d) =>
      d.scenario_name
        ? `QA Fallo: ${d.scenario_name}`
        : 'Fallo en prueba QA',
    defaultDescription: (d) => {
      const step = d.step_index ? `Paso ${d.step_index}` : 'Un paso';
      const tester = d.tester_email ? ` (probado por ${d.tester_email})` : '';
      return `${step} falló: "${d.step_instruction || 'Sin descripción'}"${tester}`;
    },
    defaultUrl: '/admin/qa',
    importance: 'high',
    category: 'admin',
  },

  qa_scenario_assigned: {
    defaultTitle: (d) => {
      const count = d.scenario_count || 1;
      return count > 1
        ? `${count} escenarios QA asignados`
        : 'Nuevo escenario QA asignado';
    },
    defaultDescription: (d) => {
      const count = d.scenario_count || 1;
      const names = d.scenario_names as string[] | undefined;
      const dueDate = d.due_date
        ? ` Fecha límite: ${new Date(d.due_date as string).toLocaleDateString('es-CL')}.`
        : '';

      if (count === 1 && names && names.length > 0) {
        return `Se te ha asignado el escenario "${names[0]}".${dueDate}`;
      }
      return `Se te han asignado ${count} escenarios para pruebas QA.${dueDate}`;
    },
    defaultUrl: '/qa',
    importance: 'normal',
    category: 'qa',
  },

  // ============================================
  // CONSULTOR SESSION EVENTS
  // ============================================

  // Lifecycle events (Zoom plan §15, chunk Z2-4a). Emitted by
  // `lib/services/session-lifecycle-notifications.ts`, never inline in a route.
  // Recipients are the session's own facilitators and attendees.

  session_created: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Sesión agendada: ${d.session.title}`
        : 'Nueva sesión agendada',
    defaultDescription: (d) => {
      const date = d.session?.date;
      const time = d.session?.time;
      const when = date
        ? `el ${date}${time ? ` a las ${time}` : ''}`
        : 'en una fecha por confirmar';
      return `Su sesión quedó agendada para ${when}.`;
    },
    defaultUrl: '/consultor/sessions',
    // `normal`: the session is typically days away and nothing is required of the
    // reader right now — this is the confirmation, not a call to act.
    importance: 'normal',
    category: 'sessions',
  },

  session_rescheduled: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Sesión reprogramada: ${d.session.title}`
        : 'Sesión reprogramada',
    defaultDescription: (d) => {
      // Renders a RANGE, not just the start (r15). `hasScheduleChanged` now counts
      // `end_time`, so a duration-only move reaches this copy — and "se movió de 09:00
      // a 09:00" would be worse than saying nothing. With both ends shown, the reader
      // always sees what actually changed. The "Antes: … Ahora: …" shape is used rather
      // than "de X a Y" because a range already contains "de … a …" and nesting the two
      // reads as gibberish in Spanish.
      const when = (
        date?: string | null,
        time?: string | null,
        endTime?: string | null
      ): string | null => {
        if (!date) return null;
        if (!time) return date;
        return endTime ? `${date}, de ${time} a ${endTime}` : `${date}, a las ${time}`;
      };

      const before =
        when(d.session?.previous_date, d.session?.previous_time, d.session?.previous_end_time) ??
        'su horario anterior';
      const after =
        when(d.session?.date, d.session?.time, d.session?.end_time) ?? 'un nuevo horario';

      return `Su sesión cambió. Antes: ${before}. Ahora: ${after}. Actualice su calendario.`;
    },
    defaultUrl: '/consultor/sessions',
    // `high`: the reader is holding a now-wrong time in their calendar. Reading this
    // late means arriving at the wrong moment.
    importance: 'high',
    category: 'sessions',
  },

  session_cancelled: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Sesión cancelada: ${d.session.title}`
        : 'Sesión cancelada',
    defaultDescription: (d) => {
      const date = d.session?.date;
      const time = d.session?.time;
      const when = date ? ` del ${date}${time ? ` a las ${time}` : ''}` : '';
      return `Su sesión${when} fue cancelada. No necesita conectarse.`;
    },
    defaultUrl: '/consultor/sessions',
    // `high`: same reason as the reschedule — without it the reader shows up to a
    // meeting that no longer exists.
    importance: 'high',
    category: 'sessions',
  },

  session_edit_request_submitted: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Solicitud de cambio: ${d.session.title}`
        : 'Nueva solicitud de cambio en sesión',
    defaultDescription: (d) => {
      const fields = d.changed_fields as string[] | undefined;
      const fieldList = fields ? fields.join(', ') : 'campos';
      return `${d.requester?.name || 'Un consultor'} solicita cambios en ${fieldList}.`;
    },
    defaultUrl: '/admin/sessions/approvals',
    importance: 'high',
    category: 'sessions',
  },

  session_edit_request_approved: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Cambios aprobados: ${d.session.title}`
        : 'Solicitud de cambio aprobada',
    defaultDescription: (d) => {
      const fields = d.changed_fields as string[] | undefined;
      const fieldList = fields ? fields.join(', ') : 'los campos solicitados';
      const notes = d.review_notes ? ` Nota: ${d.review_notes}` : '';
      return `Los cambios en ${fieldList} han sido aprobados.${notes}`;
    },
    defaultUrl: '/consultor/sessions',
    importance: 'normal',
    category: 'sessions',
  },

  session_edit_request_rejected: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Cambios rechazados: ${d.session.title}`
        : 'Solicitud de cambio rechazada',
    defaultDescription: (d) => {
      const notes = d.review_notes ? ` Motivo: ${d.review_notes}` : '';
      return `Su solicitud de cambios ha sido rechazada.${notes}`;
    },
    defaultUrl: '/consultor/sessions',
    importance: 'normal',
    category: 'sessions',
  },

  session_reminder_24h: {
    defaultTitle: (d) =>
      d.session?.title
        ? `Recordatorio: ${d.session.title} mañana`
        : 'Sesión programada para mañana',
    defaultDescription: (d) => {
      const date = d.session?.date || 'mañana';
      const time = d.session?.time || '';
      return `Tiene una sesión programada para ${date}${time ? ' a las ' + time : ''}.`;
    },
    defaultUrl: '/consultor/sessions',
    importance: 'normal',
    category: 'sessions',
  },

  session_reminder_1h: {
    defaultTitle: (d) =>
      d.session?.title
        ? `${d.session.title} comienza en 1 hora`
        : 'Sesión comienza en 1 hora',
    defaultDescription: (d) => {
      const link = d.session?.join_url ? ' El enlace de reunión está disponible en la sesión.' : '';
      return `Su sesión está por comenzar.${link}`;
    },
    defaultUrl: '/consultor/sessions',
    importance: 'high',
    category: 'sessions',
  },

  // ============================================
  // LICITACION EVENTS
  // ============================================

  licitacion_created: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Nueva licitacion: ${d.numero_licitacion}`
        : 'Nueva licitacion creada',
    defaultDescription: (d) =>
      `Se ha creado la licitacion ${d.numero_licitacion || ''} para ${d.school_name || 'una escuela'}.`,
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  licitacion_published: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Publicacion registrada: ${d.numero_licitacion}`
        : 'Publicacion registrada',
    defaultDescription: (d) =>
      `La licitacion ${d.numero_licitacion || ''} ha sido publicada el ${d.fecha_publicacion || ''}.`,
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  licitacion_bases_deadline_1d: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Manana vence plazo de bases: ${d.numero_licitacion}`
        : 'Manana vence plazo de solicitud de bases',
    defaultDescription: (d) =>
      `El plazo de solicitud de bases para la licitacion ${d.numero_licitacion || ''} vence manana.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_bases_deadline: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Hoy vence plazo de bases: ${d.numero_licitacion}`
        : 'Hoy vence plazo de solicitud de bases',
    defaultDescription: (d) =>
      `El plazo de solicitud de bases para la licitacion ${d.numero_licitacion || ''} vence hoy.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_consultas_deadline_1d: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Manana vence plazo de consultas: ${d.numero_licitacion}`
        : 'Manana vence plazo de consultas',
    defaultDescription: (d) =>
      `El plazo de consultas para la licitacion ${d.numero_licitacion || ''} vence manana.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_consultas_deadline: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Hoy vence plazo de consultas: ${d.numero_licitacion}`
        : 'Hoy vence plazo de consultas',
    defaultDescription: (d) =>
      `El plazo de consultas para la licitacion ${d.numero_licitacion || ''} vence hoy.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_propuestas_open: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Ventana de propuestas abierta: ${d.numero_licitacion}`
        : 'Ventana de propuestas abierta',
    defaultDescription: (d) =>
      `La ventana de recepcion de propuestas para la licitacion ${d.numero_licitacion || ''} ya esta abierta.`,
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  licitacion_propuestas_deadline_1d: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Manana vence plazo de propuestas: ${d.numero_licitacion}`
        : 'Manana vence plazo de propuestas',
    defaultDescription: (d) =>
      `El plazo de recepcion de propuestas para la licitacion ${d.numero_licitacion || ''} vence manana.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_propuestas_deadline: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Hoy vence plazo de propuestas: ${d.numero_licitacion}`
        : 'Hoy vence plazo de propuestas',
    defaultDescription: (d) =>
      `El plazo de recepcion de propuestas para la licitacion ${d.numero_licitacion || ''} vence hoy.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_evaluacion_start: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Evaluacion iniciada: ${d.numero_licitacion}`
        : 'Periodo de evaluacion iniciado',
    defaultDescription: (d) =>
      `El periodo de evaluacion para la licitacion ${d.numero_licitacion || ''} ha comenzado.`,
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  licitacion_evaluacion_deadline_1d: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Manana vence plazo de evaluacion: ${d.numero_licitacion}`
        : 'Manana vence plazo de evaluacion',
    defaultDescription: (d) =>
      `El plazo de evaluacion para la licitacion ${d.numero_licitacion || ''} vence manana.`,
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_evaluacion_complete: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Evaluacion completada: ${d.numero_licitacion}`
        : 'Evaluacion completada',
    defaultDescription: (d) => {
      const winner = d.ganador_nombre ? ` ATE ganadora: ${d.ganador_nombre}.` : '';
      return `La evaluacion de la licitacion ${d.numero_licitacion || ''} ha sido completada.${winner}`;
    },
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  licitacion_adjudicada: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Licitacion adjudicada: ${d.numero_licitacion}`
        : 'Licitacion adjudicada',
    defaultDescription: (d) => {
      const winner = d.ganador_nombre ? ` ATE seleccionada: ${d.ganador_nombre}.` : '';
      return `La licitacion ${d.numero_licitacion || ''} ha sido adjudicada.${winner}`;
    },
    defaultUrl: '/licitaciones',
    importance: 'high',
    category: 'licitaciones',
  },

  licitacion_contrato_generado: {
    defaultTitle: (d) =>
      d.numero_licitacion
        ? `Contrato generado: ${d.numero_licitacion}`
        : 'Contrato generado',
    defaultDescription: (d) =>
      `Se ha generado el contrato para la licitacion ${d.numero_licitacion || ''}.`,
    defaultUrl: '/licitaciones',
    importance: 'normal',
    category: 'licitaciones',
  },

  // ============================================
  // MEETING EVENTS
  // ============================================

  meeting_finalized: {
    defaultTitle: (d) => {
      const title = bounded(d.title, PREVIEW_MAX);
      return title ? `Reunión finalizada: ${title}` : 'Reunión finalizada';
    },
    defaultDescription: (d) => {
      const finalizer = bounded(d.finalizer_name, NAME_MAX);
      const who = finalizer ? ` por ${finalizer}` : '';
      const audience =
        d.audience === 'attended'
          ? ' Enviada a quienes asistieron.'
          : ' Enviada a la Comunidad de Crecimiento.';
      return `La reunión "${bounded(d.title, PREVIEW_MAX) || 'sin título'}" fue finalizada${who}.${audience}`;
    },
    defaultUrl: '/comunidades-crecimiento',
    importance: 'normal',
    category: 'workspace',
  },

  // ============================================
  // SYSTEM EVENTS
  // ============================================

  system_update: {
    defaultTitle: (d) => d.update_title || 'Actualización del sistema',
    defaultDescription: (d) =>
      d.update_message || 'Hay una nueva actualización disponible en la plataforma.',
    defaultUrl: '/dashboard',
    importance: 'low',
    category: 'system',
  },

  // ============================================
  // DISEÑO 2027 EVENTS (delivered by lib/diseno/notices, words in its render.ts)
  // ============================================

  diseno_activado: {
    defaultTitle: () => DISENO_ACTIVADO_TITLE,
    defaultDescription: (d) => disenoActivadoDescription(d.school_name),
    defaultUrl: DISENO_ACTIVADO_PATH,
    importance: 'normal',
    category: 'assignments',
  },

  // Release 2, events 1, 2, 3 and 24: the same words as the dispatcher, chosen from the payload's own fields.
  diseno_legado_entregado: disenoLedgerEvent('diseno_legado_entregado'),
  diseno_sin_legado: disenoLedgerEvent('diseno_sin_legado'),
  diseno_informe_version: disenoLedgerEvent('diseno_informe_version'),
  diseno_informe_disponible: disenoLedgerEvent('diseno_informe_disponible'),

  // Release 3, events 4, 5, 6, 7, 8, 9, 10, 11 (the reminder digest), 17 and 21: the same words as the dispatcher.
  diseno_colaborador: disenoLedgerEvent('diseno_colaborador'),
  diseno_comentario: disenoLedgerEvent('diseno_comentario'),
  diseno_promesa_propuesta: disenoLedgerEvent('diseno_promesa_propuesta'),
  diseno_condicion_pedida: disenoLedgerEvent('diseno_condicion_pedida'),
  diseno_condicion_respondida: disenoLedgerEvent('diseno_condicion_respondida'),
  diseno_promesa_devuelta: disenoLedgerEvent('diseno_promesa_devuelta'),
  diseno_promesa_hecha: disenoLedgerEvent('diseno_promesa_hecha'),
  diseno_recordatorios: disenoLedgerEvent('diseno_recordatorios'),
  diseno_promesa_revocada: disenoLedgerEvent('diseno_promesa_revocada'),
  diseno_contraparte: disenoLedgerEvent('diseno_contraparte'),

  // Release 4, events 13, 14, 15, 16, 19, 20 and 22 (reminders 12 and 18 are items of event 11): the same words as the
  // dispatcher.
  diseno_hito: disenoLedgerEvent('diseno_hito'),
  diseno_avance: disenoLedgerEvent('diseno_avance'),
  diseno_condicion_alerta: disenoLedgerEvent('diseno_condicion_alerta'),
  diseno_renegociacion: disenoLedgerEvent('diseno_renegociacion'),
  diseno_cumplimiento: disenoLedgerEvent('diseno_cumplimiento'),
  diseno_reclamo: disenoLedgerEvent('diseno_reclamo'),
  diseno_cambio_a_cargo: disenoLedgerEvent('diseno_cambio_a_cargo'),
};

/**
 * Get the configuration for an event type with fallback to generic defaults.
 *
 * @param eventType - The event type to get configuration for
 * @returns NotificationEventConfig for the event type, or generic fallback
 */
export function getEventConfig(eventType: string): NotificationEventConfig {
  return (
    NOTIFICATION_EVENTS[eventType] || {
      defaultTitle: () => 'Nueva notificación',
      defaultDescription: () => 'Tienes una nueva notificación en la plataforma.',
      defaultUrl: '/dashboard',
      importance: 'normal' as const,
      category: 'system',
    }
  );
}

/**
 * Check if an event type has a registered configuration.
 * Useful for validation and debugging.
 *
 * @param eventType - The event type to check
 * @returns true if event type has a registered config
 */
export function hasEventConfig(eventType: string): boolean {
  return eventType in NOTIFICATION_EVENTS;
}

/**
 * Get list of all registered event types.
 * Useful for admin interfaces and debugging.
 *
 * @returns Array of registered event type names
 */
export function getRegisteredEventTypes(): string[] {
  return Object.keys(NOTIFICATION_EVENTS);
}
