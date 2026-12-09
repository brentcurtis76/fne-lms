import type { BadgeTone } from '@/components/ui/kit';
import type { GenerationType, TransformationArea } from '@/types/assessment-builder';

/**
 * The docente list's new view (redesign, Gestor de Cambio, release GC3, part C): its crumbs, the tones of its
 * badges, and today's version check of a card, copied word for word from `pages/docente/assessments/index.tsx`
 * (`AssessmentCard`), so both looks decide «Actualizado» by the same lines.
 */

export const CRUMBS_MIS_REGISTROS = [{ label: 'Gestor de Cambio' }, { label: 'Mis Registros' }];

/** The fields of a list item the new view reads (the page's own `AssessmentListItem`). */
export interface RegistroItem {
  id: string;
  templateId: string;
  templateName: string;
  templateArea: TransformationArea;
  templateVersion: string;
  transformationYear: number;
  generationType?: GenerationType;
  status: 'pending' | 'in_progress' | 'completed' | 'archived';
  courseName?: string;
  gradeLevel?: string;
  assignedAt: string;
  completedAt?: string;
}

/** The status badge's tone (gc3.md DL-5); the words stay today's `STATUS_CONFIG` labels. */
export const TONO_ESTADO: Record<RegistroItem['status'], BadgeTone> = {
  pending: 'warning',
  in_progress: 'info',
  completed: 'success',
  archived: 'neutral',
};

/** GT accent, GI neutral (gc3.md 7.5: the generation is not an area). */
export const tonoGeneracion = (generationType: GenerationType): BadgeTone => (generationType === 'GT' ? 'accent' : 'neutral');

/** Today's version check of a card, word for word. */
export function versionesDe(assessment: RegistroItem, allAssessments: RegistroItem[]) {
  // Check if there are other versions of the same template
  const relatedVersions = allAssessments.filter(
    a => a.templateId === assessment.templateId && a.id !== assessment.id
  );
  const hasMultipleVersions = relatedVersions.length > 0;

  // Check if this is a newer version
  const isNewerVersion = hasMultipleVersions &&
    (assessment.status === 'pending' || assessment.status === 'in_progress') &&
    relatedVersions.some(r => r.status === 'completed');

  return { relatedVersions, hasMultipleVersions, isNewerVersion };
}
