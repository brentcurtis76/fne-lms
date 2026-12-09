/** Invented data for the docente list tests of release GC3, part C. */
export const DOCENTE = { id: 'docente-inventado-gc3' };
export const LIST_ALL = 'GET /api/docente/assessments?';
export const listFor = (status: string) => `GET /api/docente/assessments?status=${status}`;

const base = {
  assigneeId: 'asg-inventado',
  templateArea: 'evaluacion',
  canEdit: true,
  canSubmit: true,
  hasStarted: false,
  hasSubmitted: false,
  assignedAt: '2026-03-02T12:00:00Z',
};

export const ASSESSMENTS = [
  // A newer version of a template already completed: «Actualizado».
  { ...base, id: 'ins-nueva', templateId: 'tpl-a', templateName: 'Registro Inventado A', templateVersion: '2.0.0', transformationYear: 2, generationType: 'GT', status: 'in_progress', gradeLevel: '3_basico', courseName: '3°B inventado', hasStarted: true },
  { ...base, id: 'ins-pendiente', templateId: 'tpl-b', templateName: 'Registro Inventado B', templateArea: 'familias', templateVersion: '1.0.0', transformationYear: 1, generationType: 'GI', status: 'pending', courseName: 'Curso inventado' },
  { ...base, id: 'ins-completa', templateId: 'tpl-a', templateName: 'Registro Inventado A', templateVersion: '1.0.0', transformationYear: 1, status: 'completed', gradeLevel: 'grado_inventado', completedAt: '2026-03-20T12:00:00Z' },
  { ...base, id: 'ins-archivada', templateId: 'tpl-c', templateName: 'Registro Inventado C', templateArea: 'liderazgo', templateVersion: '1.1.0', transformationYear: 3, generationType: 'GT', status: 'archived', gradeLevel: 'kinder', courseName: 'kinder' },
];

/** A pending registro of a template whose other version is only archived: not «Actualizado». */
export const NOT_NEWER = [
  { ...base, id: 'ins-p2', templateId: 'tpl-d', templateName: 'Registro Inventado D', templateVersion: '2.0.0', transformationYear: 1, status: 'pending' },
  { ...base, id: 'ins-a2', templateId: 'tpl-d', templateName: 'Registro Inventado D', templateVersion: '1.0.0', transformationYear: 1, status: 'archived' },
  { ...base, id: 'ins-c2', templateId: 'tpl-e', templateName: 'Registro Inventado E', templateVersion: '1.0.0', transformationYear: 1, status: 'completed' },
  { ...base, id: 'ins-p3', templateId: 'tpl-e', templateName: 'Registro Inventado E', templateVersion: '2.0.0', transformationYear: 1, status: 'pending' },
];
