/**
 * Invented data for the «Preguntas de Contexto» tests of release GC3, part C: an admin, a signed-in person who is
 * not one, and three questions (a structural one, a plain one with help, an inactive choice with options).
 */
import type { ContextGeneralQuestion } from '@/types/assessment-builder';

export const LIST = 'GET /api/admin/context-questions';
export const ADMIN = { id: 'admin-inventado', user_metadata: { roles: ['admin'] } };
export const NOT_ADMIN = { id: 'docente-inventado', user_metadata: { roles: ['docente'] } };

export const QUESTIONS: ContextGeneralQuestion[] = [
  {
    id: 'q-estructural',
    question_key: 'total_inventado',
    question_text: '¿Cuántos estudiantes tiene el colegio inventado?',
    question_type: 'number',
    widget_type: 'total_students',
    is_required: true,
    is_active: true,
    display_order: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'q-texto',
    question_key: 'texto_inventado',
    question_text: 'Describa una práctica inventada',
    question_type: 'text',
    widget_type: 'generic',
    help_text: 'Ayuda inventada',
    placeholder: 'Ejemplo inventado',
    is_required: false,
    is_active: true,
    display_order: 2,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'q-inactiva',
    question_key: 'eleccion_inventada',
    question_text: 'Elija una opción inventada',
    question_type: 'select',
    options: ['Alfa', 'Beta'],
    is_required: false,
    is_active: false,
    display_order: 3,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];
