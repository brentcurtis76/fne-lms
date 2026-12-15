import Guia from '../diseno/guias/Guia';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, Field, Input, LoadingBlock, Notice, Textarea } from '../../ui/kit';
import type { LegadoSubject } from '../../../lib/diseno/legados';
import { diaDeMomento, hoyEnChile, viaNombre, VIAS_DEL_CURSO } from './formato';
import { ARCHIVO_MAXIMO, subirEnPartes } from './subida';

/**
 * «Cargar informe» (Diseño 2027, release 2; PRD 5.2, amendments A2 and A5): the pop-up through which an FNE admin
 * or an assigned consultor loads the one informe PDF of a 2026 course or school vía, or a new version of it.
 *
 * - The proposal (GET /api/diseno/informes/propuesta) gives the source registros and the people of 2026; the
 *   loader confirms or changes them by hand. Unticking a proposed person, or ticking again one removed earlier,
 *   needs a written reason.
 * - The PDF goes up in pieces (`./subida.ts`) with a progress bar and a way to cancel; the informe exists only
 *   once POST /api/diseno/informes answers. After a refusal of that last step the same upload is used again
 *   (the route keeps it for 24 hours), unless the route says it is used or expired.
 * - Each refusal shows the route's own Spanish sentence beside the field it concerns; the browser's own checks
 *   use the same sentences and are only a courtesy (the server decides).
 */

export interface CargarInformeProps {
  schoolId: number;
  year: number;
  subject: LegadoSubject;
  onClose: () => void;
  /** The informe was loaded: the list reads again. */
  onLoaded: (answer: { versionNo: number | null }) => void;
  /** The route could not say whether it was loaded: the list reads again. */
  onUncertain: () => void;
}

interface ProposedSource {
  instanceId: string;
  areaLabel: string | null;
  templateName: string | null;
  completedAt: string | null;
}

interface ProposedPerson {
  personId: string;
  name: string | null;
  isCurrent: boolean;
  onInforme: boolean;
  removed: boolean;
}

type Campo = 'archivo' | 'titulo' | 'cubre' | 'autores' | 'fecha' | 'registros' | 'personas' | 'general';
type Errores = Partial<Record<string, string>>;

export const INFORMES_API = '/api/diseno/informes';
export const PROPUESTA_API = '/api/diseno/informes/propuesta';

/** The routes' own sentences (R2-P2-routes.md; `lib/diseno/informes/errors.ts`), for the browser's courtesy checks. */
export const FRASES = {
  not_pdf: 'El archivo no es un PDF. Solo se pueden cargar informes en PDF.',
  bad_size: 'El archivo debe pesar como máximo 20 MB y no puede estar vacío.',
  bad_title: 'El título debe tener entre 1 y 200 caracteres.',
  bad_written_on: 'La fecha de redacción debe estar entre el 1 de enero de 2000 y hoy.',
  bad_vias: 'Marque «Todo el curso» o una o más vías del curso, no ambas cosas.',
  bad_authors: 'Indique entre 1 y 20 autores, sin repetir nombres, de hasta 200 caracteres cada uno.',
  bad_reason: 'El motivo debe tener entre 1 y 500 caracteres.',
  reason_required: 'Para quitar o agregar a una persona, escriba el motivo.',
} as const;

const SIN_ARCHIVO = 'Elija el archivo PDF del informe.';
const GENERAL = 'No se pudo completar la acción. Intente nuevamente.';
const SIN_PROPUESTA = 'No se pudo cargar la propuesta de registros y personas.';
const CANCELADA = 'Se canceló la subida. No se cargó nada.';
const REVISE = 'Revise los campos marcados:';

/** Where each code of the routes is shown. Codes not listed go to the top of the form. */
const CAMPO_DE_CODIGO: Record<string, Campo> = {
  not_pdf: 'archivo',
  bad_size: 'archivo',
  too_large: 'archivo',
  size_mismatch: 'archivo',
  incomplete_upload: 'archivo',
  empty_piece: 'archivo',
  piece_too_large: 'archivo',
  bad_piece: 'archivo',
  upload_used: 'archivo',
  upload_expired: 'archivo',
  bad_title: 'titulo',
  bad_vias: 'cubre',
  bad_authors: 'autores',
  bad_written_on: 'fecha',
  bad_sources: 'registros',
  bad_persons: 'personas',
  bad_reason: 'personas',
  reason_required: 'personas',
  cannot_remove_current: 'personas',
  person_not_eligible: 'personas',
};

function texto(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function leerPropuesta(body: unknown): { sources: ProposedSource[]; persons: ProposedPerson[] } | null {
  if (!body || typeof body !== 'object') return null;
  const { sources, persons } = body as { sources?: unknown; persons?: unknown };
  if (!Array.isArray(sources) || !Array.isArray(persons)) return null;
  return {
    sources: sources
      .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object' && typeof (s as any).instanceId === 'string')
      .map((s) => ({
        instanceId: s.instanceId as string,
        areaLabel: texto(s.areaLabel),
        templateName: texto(s.templateName),
        completedAt: texto(s.completedAt),
      })),
    persons: persons
      .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object' && typeof (p as any).personId === 'string')
      .map((p) => ({
        personId: p.personId as string,
        name: texto(p.name),
        isCurrent: p.isCurrent === true,
        onInforme: p.onInforme === true,
        removed: p.removed === true,
      })),
  };
}

/** A person is on the informe unless removed at an earlier loading; the person a cargo now always is. */
function porDefecto(p: ProposedPerson): boolean {
  return p.isCurrent || !p.removed;
}

/** «Registro Evaluación · completado el 14 de noviembre de 2026 · <nombre del instrumento>». */
function fuenteTexto(s: ProposedSource): string {
  const head = s.areaLabel ? `Registro ${s.areaLabel}` : 'Registro';
  return [head, `completado el ${diaDeMomento(s.completedAt)}`, s.templateName].filter(Boolean).join(' · ');
}

function tamano(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} MB`;
}

function urlPropuesta(schoolId: number, year: number, subject: LegadoSubject): string {
  const params = new URLSearchParams({ schoolId: String(schoolId) });
  if (subject.subject_kind === 'course') {
    params.set('subjectKind', 'course');
    params.set('legacyCourseKey', subject.legacy_course_key ?? '');
  } else {
    params.set('subjectKind', 'via');
    params.set('area', subject.area ?? '');
  }
  params.set('year', String(year));
  return `${PROPUESTA_API}?${params.toString()}`;
}

/** The browser's courtesy check of a chosen file: by size and type only. */
export function revisarArchivo(file: File | null): string | null {
  if (!file) return SIN_ARCHIVO;
  if (file.type !== '' && file.type !== 'application/pdf') return FRASES.not_pdf;
  if (file.size < 1 || file.size > ARCHIVO_MAXIMO) return FRASES.bad_size;
  return null;
}

export default function CargarInforme({ schoolId, year, subject, onClose, onLoaded, onUncertain }: CargarInformeProps) {
  const isCourse = subject.subject_kind === 'course';
  const nuevaVersion = subject.current !== null;
  const accion = nuevaVersion ? 'Cargar nueva versión' : 'Cargar informe';

  const [archivo, setArchivo] = useState<File | null>(null);
  const [titulo, setTitulo] = useState('');
  const [todoElCurso, setTodoElCurso] = useState(false);
  const [vias, setVias] = useState<string[]>([]);
  const [autores, setAutores] = useState<string[]>(['']);
  const [fecha, setFecha] = useState('');
  const [propuesta, setPropuesta] = useState<{ sources: ProposedSource[]; persons: ProposedPerson[] } | null>(null);
  const [propuestaFallo, setPropuestaFallo] = useState(false);
  const [registros, setRegistros] = useState<string[]>([]);
  const [personas, setPersonas] = useState<Record<string, { incluida: boolean; motivo: string }>>({});
  const [errores, setErrores] = useState<Errores>({});
  const [resumen, setResumen] = useState<string[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fase, setFase] = useState<'lista' | 'subiendo' | 'cargando'>('lista');
  const [progreso, setProgreso] = useState<{ hechas: number; total: number }>({ hechas: 0, total: 0 });
  const [releer, setReleer] = useState(false);
  const subida = useRef<{ file: File; id: string } | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  const vivo = useRef(true);
  const hoy = hoyEnChile();

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      cancelar.current?.abort();
    };
  }, []);

  const direccionPropuesta = urlPropuesta(schoolId, year, subject);
  const cargarPropuesta = useCallback(async () => {
    setPropuesta(null);
    setPropuestaFallo(false);
    let leida: ReturnType<typeof leerPropuesta> = null;
    try {
      const response = await fetch(direccionPropuesta, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (response.status === 200) leida = leerPropuesta(await response.json());
    } catch {
      leida = null;
    }
    if (!vivo.current) return;
    if (!leida) {
      setPropuestaFallo(true);
      return;
    }
    setPropuesta(leida);
    setRegistros(leida.sources.map((s) => s.instanceId));
    setPersonas(Object.fromEntries(leida.persons.map((p) => [p.personId, { incluida: porDefecto(p), motivo: '' }])));
  }, [direccionPropuesta]);

  useEffect(() => {
    void cargarPropuesta();
  }, [cargarPropuesta]);

  const ocupado = fase !== 'lista';

  const cambiosDePersonas = () =>
    (propuesta?.persons ?? [])
      .filter((p) => !p.isCurrent && personas[p.personId] && personas[p.personId].incluida !== porDefecto(p))
      .map((p) => ({ person: p, incluida: personas[p.personId].incluida, motivo: personas[p.personId].motivo.trim() }));

  const validar = (): Errores => {
    const found: Errores = {};
    const fileError = revisarArchivo(archivo);
    if (fileError) found.archivo = fileError;
    const t = titulo.trim();
    if (t.length < 1 || t.length > 200) found.titulo = FRASES.bad_title;
    if (isCourse && todoElCurso === (vias.length > 0)) found.cubre = FRASES.bad_vias;
    const nombres = autores.map((a) => a.trim()).filter((a) => a !== '');
    if (nombres.length < 1 || nombres.length > 20 || new Set(nombres).size !== nombres.length || nombres.some((a) => a.length > 200)) {
      found.autores = FRASES.bad_authors;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < '2000-01-01' || fecha > hoy) found.fecha = FRASES.bad_written_on;
    for (const c of cambiosDePersonas()) {
      if (c.motivo.length < 1) found[`motivo:${c.person.personId}`] = FRASES.reason_required;
      else if (c.motivo.length > 500) found[`motivo:${c.person.personId}`] = FRASES.bad_reason;
    }
    return found;
  };

  const mostrar = (found: Errores) => {
    setErrores(found);
    setResumen(Object.entries(found).filter(([k]) => k !== 'general').map(([, v]) => v as string).filter((v, i, all) => all.indexOf(v) === i));
  };

  const cerrar = () => {
    if (fase === 'cargando') return;
    cancelar.current?.abort();
    onClose();
  };

  const enviar = async () => {
    if (ocupado || !propuesta) return;
    setAviso(null);
    setReleer(false);
    const found = validar();
    if (Object.keys(found).length > 0) {
      mostrar(found);
      return;
    }
    mostrar({});
    const file = archivo as File;

    let uploadId = subida.current && subida.current.file === file ? subida.current.id : null;
    if (!uploadId) {
      const controller = new AbortController();
      cancelar.current = controller;
      setProgreso({ hechas: 0, total: 0 });
      setFase('subiendo');
      const result = await subirEnPartes(file, schoolId, {
        signal: controller.signal,
        onProgress: (hechas, total) => {
          if (vivo.current) setProgreso({ hechas, total });
        },
      });
      cancelar.current = null;
      if (!vivo.current) return;
      if (result.kind === 'cancelled') {
        setFase('lista');
        setAviso(CANCELADA);
        return;
      }
      if (result.kind === 'failed') {
        setFase('lista');
        const campo = (result.code && CAMPO_DE_CODIGO[result.code]) || 'general';
        mostrar({ [campo]: result.message });
        return;
      }
      uploadId = result.uploadId;
      subida.current = { file, id: uploadId };
    }

    setFase('cargando');
    const nombres = autores.map((a) => a.trim()).filter((a) => a !== '');
    const body: Record<string, unknown> = {
      schoolId,
      uploadId,
      subjectKind: subject.subject_kind,
      ...(isCourse ? { legacyCourseKey: subject.legacy_course_key } : { area: subject.area }),
      year,
      title: titulo.trim(),
      ...(isCourse ? { coversWholeCourse: todoElCurso, vias: todoElCurso ? [] : vias } : {}),
      authors: nombres.map((name) => ({ name })),
      writtenOn: fecha,
      sourceInstanceIds: registros,
      persons: cambiosDePersonas().map((c) => ({ personId: c.person.personId, include: c.incluida, reason: c.motivo })),
    };
    let status = 0;
    let answer: Record<string, unknown> | null = null;
    try {
      const response = await fetch(INFORMES_API, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      status = response.status;
      try {
        const parsed = (await response.json()) as unknown;
        answer = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        answer = null;
      }
    } catch {
      status = 0;
    }
    if (!vivo.current) return;
    setFase('lista');

    if (status === 200) {
      onLoaded({ versionNo: typeof answer?.versionNo === 'number' ? answer.versionNo : null });
      return;
    }
    const code = typeof answer?.code === 'string' ? answer.code : null;
    const sentence = typeof answer?.error === 'string' && answer.error !== '' ? answer.error : GENERAL;
    if (code === 'upload_used' || code === 'upload_expired') subida.current = null;
    if (code === 'bad_sources' || code === 'bad_persons') setReleer(true);
    if (code === 'load_uncertain') onUncertain();
    const campo = (code && CAMPO_DE_CODIGO[code]) || 'general';
    mostrar({ [campo]: status === 0 ? GENERAL : sentence });
  };

  const elegirArchivo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0] ?? null;
    setArchivo(file);
    const problem = file ? revisarArchivo(file) : null;
    setErrores((current) => {
      const next = { ...current };
      if (problem) next.archivo = problem;
      else delete next.archivo;
      return next;
    });
  };

  const marcarVia = (area: string, ticked: boolean) => {
    setVias((current) => (ticked ? [...current.filter((v) => v !== area), area] : current.filter((v) => v !== area)));
    if (ticked) setTodoElCurso(false);
  };

  const marcarRegistro = (id: string, ticked: boolean) =>
    setRegistros((current) => (ticked ? [...current.filter((r) => r !== id), id] : current.filter((r) => r !== id)));

  const marcarPersona = (id: string, incluida: boolean) =>
    setPersonas((current) => ({ ...current, [id]: { incluida, motivo: current[id]?.motivo ?? '' } }));

  const motivoPersona = (id: string, motivo: string) =>
    setPersonas((current) => ({ ...current, [id]: { incluida: current[id]?.incluida ?? true, motivo } }));

  const porcentaje = progreso.total > 0 ? Math.round((progreso.hechas / progreso.total) * 100) : 0;

  const footer =
    fase === 'subiendo' ? (
      <>
        {/* In the dialog's fixed foot, on a line of its own, so it stays in view during the whole upload. */}
        <div className="grid w-full min-w-full gap-2" data-testid="cargar-progreso">
          <p className="text-sm text-gray-700">
            {progreso.total > 0 ? `Subiendo el archivo: ${progreso.hechas} de ${progreso.total} partes` : 'Preparando la subida…'}
          </p>
          <div
            role="progressbar"
            aria-label="Subida del archivo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={porcentaje}
            className="h-2 w-full overflow-hidden rounded bg-gray-200"
          >
            <div className="h-full bg-brand_primary" style={{ width: `${porcentaje}%` }} />
          </div>
        </div>
        <Button variant="outline" onClick={() => cancelar.current?.abort()} data-testid="cargar-cancelar-subida">
          Cancelar subida
        </Button>
        <Button variant="primary" loading>
          {accion}
        </Button>
      </>
    ) : (
      <>
        <Button variant="outline" onClick={cerrar} disabled={fase === 'cargando'}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          onClick={() => void enviar()}
          loading={fase === 'cargando'}
          disabled={!propuesta}
          data-testid="cargar-enviar"
        >
          {accion}
        </Button>
      </>
    );

  return (
    <Dialog
      open
      onClose={cerrar}
      dismissable={fase !== 'cargando'}
      size="wide"
      eyebrow={`Legados · ${year}`}
      title={`${accion} · ${subject.subject_label}`}
      footer={footer}
      data-testid="cargar-informe"
    >
      <div className="grid gap-5">
        {nuevaVersion && (
          <Notice tone="warning" data-testid="cargar-aviso-version">
            {`${isCourse ? 'Este curso' : 'Esta vía'} ya tiene un informe cargado (versión ${subject.current?.version_no ?? '—'}). La nueva versión reemplaza a la vigente para todas las personas que leen el informe, y se les avisará.`}
          </Notice>
        )}

        {resumen.length > 0 && (
          <Notice tone="error" title={REVISE} data-testid="cargar-resumen">
            <ul className="mt-1 list-disc pl-5">
              {resumen.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Notice>
        )}
        {errores.general && (
          <Notice tone="error" data-testid="cargar-error-general">
            {errores.general}
          </Notice>
        )}
        {aviso && (
          <Notice tone="neutral" data-testid="cargar-aviso">
            {aviso}
          </Notice>
        )}
        {releer && (
          <div>
            <Button variant="outline" size="sm" onClick={() => void cargarPropuesta()} disabled={ocupado} data-testid="cargar-releer">
              Cargar la propuesta de nuevo
            </Button>
          </div>
        )}

        <Guia id="g04" />
        <Field label="Archivo" required help="Un PDF de hasta 20 MB." error={errores.archivo}>
          <Input type="file" accept="application/pdf,.pdf" onChange={elegirArchivo} disabled={ocupado} data-testid="cargar-archivo" />
        </Field>
        {archivo && <p className="-mt-3 text-sm text-gray-600" data-testid="cargar-archivo-elegido">{`${archivo.name} · ${tamano(archivo.size)}`}</p>}

        <Field label="Título" required error={errores.titulo}>
          <Input value={titulo} maxLength={200} onChange={(e) => setTitulo(e.currentTarget.value)} disabled={ocupado} />
        </Field>

        {isCourse && (
          <Field group required label="Qué cubre" error={errores.cubre}>
            <Checkbox
              label="Todo el curso"
              checked={todoElCurso}
              disabled={ocupado}
              onChange={(e) => {
                const ticked = e.currentTarget.checked;
                setTodoElCurso(ticked);
                if (ticked) setVias([]);
              }}
            />
            {VIAS_DEL_CURSO.map((area) => (
              <Checkbox
                key={area}
                label={viaNombre(area)}
                checked={vias.includes(area)}
                disabled={ocupado}
                onChange={(e) => marcarVia(area, e.currentTarget.checked)}
              />
            ))}
          </Field>
        )}

        <Field group required label="Quién lo escribió" error={errores.autores}>
          {autores.map((nombre, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Autor ${i + 1}`}
                value={nombre}
                maxLength={200}
                disabled={ocupado}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  setAutores((current) => current.map((a, at) => (at === i ? value : a)));
                }}
              />
              {autores.length > 1 && (
                <Button
                  variant="quiet"
                  size="sm"
                  aria-label={`Quitar autor ${i + 1}`}
                  disabled={ocupado}
                  onClick={() => setAutores((current) => current.filter((_, at) => at !== i))}
                >
                  Quitar
                </Button>
              )}
            </div>
          ))}
          <div>
            <Button
              variant="quiet"
              size="sm"
              disabled={ocupado || autores.length >= 20}
              onClick={() => setAutores((current) => [...current, ''])}
            >
              Agregar autor
            </Button>
          </div>
        </Field>

        <Field label="Fecha en que se escribió" required error={errores.fecha}>
          <Input type="date" min="2000-01-01" max={hoy} value={fecha} onChange={(e) => setFecha(e.currentTarget.value)} disabled={ocupado} />
        </Field>

        {propuestaFallo ? (
          <Notice tone="error" title={SIN_PROPUESTA} data-testid="cargar-propuesta-error">
            <Button size="sm" variant="outline" className="mt-2" onClick={() => void cargarPropuesta()}>
              Reintentar
            </Button>
          </Notice>
        ) : !propuesta ? (
          <LoadingBlock label="Cargando la propuesta de registros y personas" />
        ) : (
          <>
            <Field
              group
              label="Registros de los que nace"
              help="Guardamos el informe junto a sus registros para que el sistema aprenda a generarlos más adelante."
              error={errores.registros}
              data-testid="cargar-registros"
            >
              <p className="text-sm text-gray-600">
                {propuesta.sources.length > 0
                  ? 'La plataforma propone los registros completados de 2026. Confirme o cambie la selección.'
                  : 'No hay registros completados de 2026 que proponer.'}
              </p>
              {propuesta.sources.map((s) => (
                <Checkbox
                  key={s.instanceId}
                  label={fuenteTexto(s)}
                  checked={registros.includes(s.instanceId)}
                  disabled={ocupado}
                  onChange={(e) => marcarRegistro(s.instanceId, e.currentTarget.checked)}
                />
              ))}
            </Field>

            <Field
              group
              label="Personas del informe"
              help="La plataforma propone a quienes estuvieron a cargo en 2026. Para quitar a una persona, o volver a agregarla, escriba el motivo."
              error={errores.personas}
              data-testid="cargar-personas"
            >
              {propuesta.persons.length === 0 && <p className="text-sm text-gray-600">No hay personas que proponer.</p>}
              {propuesta.persons.map((p) => {
                const estado = personas[p.personId] ?? { incluida: porDefecto(p), motivo: '' };
                const cambiada = !p.isCurrent && estado.incluida !== porDefecto(p);
                const nombre = p.name ?? 'Sin nombre';
                return (
                  <div key={p.personId} className="grid gap-2">
                    <Checkbox
                      label={nombre}
                      checked={p.isCurrent || estado.incluida}
                      disabled={ocupado || p.isCurrent}
                      help={
                        p.isCurrent
                          ? 'A cargo hoy: no se puede quitar.'
                          : p.removed
                            ? 'Se quitó en una carga anterior.'
                            : p.onInforme
                              ? 'Ya figura en el informe.'
                              : undefined
                      }
                      onChange={(e) => marcarPersona(p.personId, e.currentTarget.checked)}
                    />
                    {cambiada && (
                      <Field
                        label={estado.incluida ? `Motivo para agregar a ${nombre}` : `Motivo para quitar a ${nombre}`}
                        required
                        error={errores[`motivo:${p.personId}`]}
                      >
                        <Textarea
                          rows={2}
                          maxLength={500}
                          value={estado.motivo}
                          disabled={ocupado}
                          onChange={(e) => motivoPersona(p.personId, e.currentTarget.value)}
                        />
                      </Field>
                    )}
                  </div>
                );
              })}
            </Field>
          </>
        )}

        {fase === 'cargando' && (
          <p className="text-sm text-gray-700" role="status" data-testid="cargar-cargando">
            Cargando el informe…
          </p>
        )}
      </div>
    </Dialog>
  );
}
