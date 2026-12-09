import React from 'react';
import { ArrowLeft, Edit2, HelpCircle, Loader2, Lock, Plus, Save, Shield, ToggleLeft, ToggleRight, X } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '@/components/ui/kit';
import type { ContextGeneralQuestion, ContextQuestionType } from '@/types/assessment-builder';

/**
 * «Preguntas de Contexto» in the new look (redesign, Gestor de Cambio, release GC3, part C). The page keeps every
 * state, effect, data call, toast and redirect; this view only draws them, with today's texts, `title`s and the
 * `is_required` id, and calls the page's own handlers. It fetches nothing.
 */

export const CRUMBS_PREGUNTAS = [{ label: 'Gestor de Cambio' }, { label: 'Preguntas de Contexto' }];

interface FormData {
  question_text: string;
  question_type: ContextQuestionType;
  options: string;
  placeholder: string;
  help_text: string;
  is_required: boolean;
  display_order: number;
}

export interface PreguntasContextoNuevoProps {
  questions: ContextGeneralQuestion[];
  fetchLoading: boolean;
  showForm: boolean;
  editingId: string | null;
  formData: FormData;
  saving: boolean;
  editingIsStructural: boolean;
  togglingId: string | null;
  showOptionsField: boolean;
  typeLabels: Record<ContextQuestionType, string>;
  isStructuralQuestion: (q: ContextGeneralQuestion) => boolean;
  onBack: () => void;
  openAddForm: () => void;
  openEditForm: (q: ContextGeneralQuestion) => void;
  closeForm: () => void;
  handleFormChange: (field: keyof FormData, value: string | boolean | number) => void;
  handleSave: () => void;
  handleToggleActive: (q: ContextGeneralQuestion) => void;
}

/** Today's red star after a required field's words. */
const Star = () => <span className="text-red-600">*</span>;

/** The centred spinner of the list while it loads (today shows a spinner with no words). */
export function PreguntasCargandoNuevo() {
  return (
    <div className="flex justify-center px-4 py-16">
      <Spinner size="md" />
    </div>
  );
}

export default function PreguntasContextoNuevo(p: PreguntasContextoNuevoProps) {
  const { questions, formData } = p;
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        icon={<HelpCircle />}
        title="Preguntas de Contexto Transversal"
        description={`${questions.length} pregunta${questions.length !== 1 ? 's' : ''}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="quiet" onClick={p.onBack}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Volver a configuración
        </Button>
        {!p.showForm && (
          <Button variant="primary" onClick={p.openAddForm}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Agregar Pregunta
          </Button>
        )}
      </div>

      {p.showForm && (
        <Card className="grid gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-brand_primary nuevo:font-mont nuevo:text-[1.0625rem] nuevo:font-extrabold">
                {p.editingId ? 'Editar Pregunta' : 'Nueva Pregunta'}
              </h2>
              {p.editingIsStructural && (
                <Badge tone="neutral" plain>
                  <Shield aria-hidden="true" className="h-3.5 w-3.5" />
                  Pregunta Estructural
                </Badge>
              )}
            </div>
            <Button variant="quiet" size="sm" onClick={p.closeForm}>
              <X aria-hidden="true" className="h-5 w-5" />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field className="md:col-span-2" label={<>Texto de la pregunta <Star /></>}>
              <Textarea
                value={formData.question_text}
                onChange={(e) => p.handleFormChange('question_text', e.target.value)}
                rows={3}
                placeholder="Ej: ¿Cuántos estudiantes tiene el establecimiento?"
              />
            </Field>

            <div className="grid gap-1">
              <Field label={<>Tipo de pregunta <Star /></>}>
                <Select
                  value={formData.question_type}
                  onChange={(e) => p.handleFormChange('question_type', e.target.value as ContextQuestionType)}
                  disabled={p.editingIsStructural}
                >
                  {(Object.keys(p.typeLabels) as ContextQuestionType[]).map((type) => (
                    <option key={type} value={type}>
                      {p.typeLabels[type]}
                    </option>
                  ))}
                </Select>
              </Field>
              {p.editingIsStructural && (
                <p className="flex items-center gap-1 text-xs text-gray-600">
                  <Lock aria-hidden="true" className="h-3 w-3" />
                  El tipo no se puede cambiar en preguntas estructurales
                </p>
              )}
            </div>

            <Field label="Orden de visualización">
              <Input
                type="number"
                value={formData.display_order}
                onChange={(e) => p.handleFormChange('display_order', parseInt(e.target.value, 10) || 0)}
                min={0}
              />
            </Field>

            {p.showOptionsField && (
              <div className="grid gap-1 md:col-span-2">
                <Field label={<>Opciones <Star /></>}>
                  <Input
                    type="text"
                    value={formData.options}
                    onChange={(e) => p.handleFormChange('options', e.target.value)}
                    placeholder="Opción 1, Opción 2, Opción 3"
                  />
                </Field>
                <p className="text-xs text-gray-600">Separa las opciones con comas</p>
              </div>
            )}

            <Field label="Placeholder">
              <Input
                type="text"
                value={formData.placeholder}
                onChange={(e) => p.handleFormChange('placeholder', e.target.value)}
                placeholder="Texto de ejemplo para el campo"
              />
            </Field>

            <Field label="Texto de ayuda">
              <Input
                type="text"
                value={formData.help_text}
                onChange={(e) => p.handleFormChange('help_text', e.target.value)}
                placeholder="Instrucciones adicionales para el usuario"
              />
            </Field>

            <Checkbox
              className="md:col-span-2"
              id="is_required"
              checked={formData.is_required}
              onChange={(e) => p.handleFormChange('is_required', e.target.checked)}
              label="Respuesta obligatoria"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-brand_primary/[0.12] pt-4">
            <Button variant="outline" onClick={p.closeForm} disabled={p.saving}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={p.handleSave} disabled={p.saving}>
              {p.saving ? (
                <>
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                <>
                  <Save aria-hidden="true" className="h-4 w-4" />
                  {p.editingId ? 'Actualizar' : 'Crear Pregunta'}
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {p.fetchLoading ? (
        <PreguntasCargandoNuevo />
      ) : questions.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HelpCircle strokeWidth={1.25} />}
            title="No hay preguntas todavía"
            description="Agrega preguntas personalizadas para la sección de Contexto Transversal de las evaluaciones."
            action={
              !p.showForm ? (
                <Button variant="primary" onClick={p.openAddForm}>
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Agregar Primera Pregunta
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Table stackOnPhone>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Orden</TableHeaderCell>
              <TableHeaderCell>Pregunta</TableHeaderCell>
              <TableHeaderCell>Tipo</TableHeaderCell>
              <TableHeaderCell>Obligatoria</TableHeaderCell>
              <TableHeaderCell>Estado</TableHeaderCell>
              <TableHeaderCell align="right">Acciones</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {questions.map((question) => {
              const structural = p.isStructuralQuestion(question);
              return (
                <TableRow key={question.id} className={!question.is_active ? 'opacity-60' : undefined}>
                  <TableCell label="Orden">{question.display_order}</TableCell>
                  <TableCell primary>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-brand_primary">{question.question_text}</span>
                      {structural && (
                        <Badge tone="neutral" plain>
                          <Shield aria-hidden="true" className="h-3 w-3" />
                          Estructural
                        </Badge>
                      )}
                    </div>
                    {question.help_text && <div className="mt-1 text-xs text-gray-600">{question.help_text}</div>}
                    {question.options && question.options.length > 0 && (
                      <div className="mt-1 text-xs text-gray-600">Opciones: {question.options.join(', ')}</div>
                    )}
                  </TableCell>
                  <TableCell label="Tipo">
                    <Badge tone="neutral">{p.typeLabels[question.question_type] || question.question_type}</Badge>
                  </TableCell>
                  <TableCell label="Obligatoria">
                    {question.is_required ? <Badge tone="neutral">Obligatoria</Badge> : <Badge tone="neutral" plain>Opcional</Badge>}
                  </TableCell>
                  <TableCell label="Estado">
                    {question.is_active ? <Badge tone="success">Activa</Badge> : <Badge tone="neutral">Inactiva</Badge>}
                  </TableCell>
                  <TableCell label="Acciones" align="right">
                    <div className="flex items-center justify-end gap-2">
                      <Button variant="quiet" size="sm" onClick={() => p.openEditForm(question)} title="Editar">
                        <Edit2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                      {structural ? (
                        <span className="inline-flex p-2 text-brand_primary/60" title="Las preguntas estructurales no se pueden desactivar">
                          <Lock aria-hidden="true" className="h-4 w-4" />
                        </span>
                      ) : (
                        <Button
                          variant="quiet"
                          size="sm"
                          onClick={() => p.handleToggleActive(question)}
                          disabled={p.togglingId === question.id}
                          title={question.is_active ? 'Desactivar' : 'Activar'}
                        >
                          {p.togglingId === question.id ? (
                            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                          ) : question.is_active ? (
                            <ToggleRight aria-hidden="true" className="h-5 w-5" />
                          ) : (
                            <ToggleLeft aria-hidden="true" className="h-5 w-5" />
                          )}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
