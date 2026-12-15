import Guia from '../guias/Guia';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Field,
  LoadingBlock,
  Notice,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useConfirm,
} from '../../../ui/kit';
import type {
  ContrapartePersonRow,
  ContrapartesSchool,
  ContraparteSubjectRow,
  NameableContraparte,
} from '../../../../lib/diseno/contrapartes/shapes';
import {
  asignarContraparte,
  fetchCandidatos,
  fetchContrapartesColegio,
  type DisenoClientResult,
} from '../../../../lib/diseno/contrapartes/tabClient';
import { HOW_WORDS, elSubject, howWords, rolesLine, sinContraparteNotice, subjectName } from './textos';

/**
 * Diseño 2027, release 3: the tab «Contrapartes» of «Diseño 2027 del colegio» (PRD 3.2; picture 12b). The notice of
 * how many people a cargo cannot propose yet, and the list of people a cargo with the contraparte of each course or
 * vía, or none. «Asignar» / «Cambiar» (a pop-up with the candidates the route gives) and «Quitar» (the route's
 * `contraparteId: null`, after a confirmation) are drawn only when the route says the caller may assign: the
 * candidates' route answers only an equipo directivo of the school or an FNE admin, so it is asked once, for the
 * first person of the list, and its 404 hides every button (S19b: a consultor sees the list and no button). Every
 * refusal shows the route's own sentence. Kit pieces only, so both looks hold.
 */

export interface ContrapartesProps {
  schoolId: number;
  /** The diseño's year (the board's). */
  year: number;
}

const GENERAL = 'No se pudo completar la acción. Inténtalo de nuevo.';
const YA_NO = 'Ya no puedes asignar la contraparte de esta persona. Vuelve a cargar la página.';

/** The sentence shown for an act that did not go through: the route's own when it sent one. */
export function refusalSentence(result: DisenoClientResult<unknown>): string | null {
  if (result.kind === 'ok') return null;
  if (result.kind === 'not_found') return YA_NO;
  if (result.kind === 'refused') return result.message;
  return result.message ?? GENERAL;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function PrometePor({ subjects }: { subjects: ContraparteSubjectRow[] }) {
  if (subjects.length === 0) return <span>-</span>;
  return (
    <ul className="grid gap-0.5">
      {subjects.map((s) => (
        <li key={s.diseno_id}>{capital(elSubject(s.subject_label, s.subject_kind))}</li>
      ))}
    </ul>
  );
}

function SuContraparte({ person }: { person: ContrapartePersonRow }) {
  if (person.assignment) {
    return (
      <span className="grid gap-0.5" data-testid="contraparte-de">
        <span className="font-semibold text-gray-900">{person.assignment.contraparte_name}</span>
        <span className="text-sm text-gray-600">{HOW_WORDS.assigned}</span>
      </span>
    );
  }
  const varios = person.subjects.length > 1;
  return (
    <ul className="grid gap-1" data-testid="contraparte-de">
      {person.subjects.map((s) => (
        <li key={s.diseno_id} className="grid gap-0.5">
          {s.contraparte_name ? (
            <span className="font-semibold text-gray-900">
              {varios ? `${subjectName(s.subject_label, s.subject_kind)}: ${s.contraparte_name}` : s.contraparte_name}
            </span>
          ) : (
            <span>
              {varios ? `${subjectName(s.subject_label, s.subject_kind)}: ` : ''}
              <Badge tone="warning">Sin contraparte</Badge>
            </span>
          )}
          {s.contraparte_name || s.how === 'choice_pending' ? (
            <span className="text-sm text-gray-600">{howWords(s.how, s.subject_kind)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

interface AsignarProps {
  person: ContrapartePersonRow;
  schoolId: number;
  year: number;
  candidatos: Map<string, NameableContraparte[]>;
  onClose: () => void;
  onDone: (sentence: string) => void;
}

function AsignarDialog({ person, schoolId, year, candidatos, onClose, onDone }: AsignarProps) {
  const [lista, setLista] = useState<NameableContraparte[] | null>(candidatos.get(person.person_id) ?? null);
  const [cargaFallida, setCargaFallida] = useState<string | null>(null);
  const [elegida, setElegida] = useState<string>(person.assignment?.contraparte_id ?? '');
  const [enviando, setEnviando] = useState(false);
  const [rechazo, setRechazo] = useState<string | null>(null);

  useEffect(() => {
    if (lista !== null) return undefined;
    let vivo = true;
    void fetchCandidatos(schoolId, person.person_id, year).then((answer) => {
      if (!vivo) return;
      if (answer.kind === 'ok') {
        candidatos.set(person.person_id, answer.data.candidates);
        setLista(answer.data.candidates);
      } else {
        setCargaFallida(answer.kind === 'not_found' ? YA_NO : answer.kind === 'failed' && answer.message ? answer.message : GENERAL);
      }
    });
    return () => {
      vivo = false;
    };
    // Asked once per opening, only when this person's candidates are not already known.
  }, [lista, schoolId, person.person_id, year, candidatos]);

  const cambiar = person.assignment !== null;
  const enviar = async () => {
    if (!elegida) return;
    setEnviando(true);
    setRechazo(null);
    const answer = await asignarContraparte(schoolId, { year, realizadorId: person.person_id, contraparteId: elegida });
    setEnviando(false);
    const sentence = refusalSentence(answer);
    if (sentence) {
      setRechazo(sentence);
      return;
    }
    const nombre = lista?.find((c) => c.person_id === elegida)?.name ?? '';
    onDone(`Listo: ${nombre} es ahora la contraparte de ${person.person_name}.`);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={cambiar ? 'Cambiar contraparte' : 'Asignar contraparte'}
      description={`Para ${person.person_name}. Sus promesas abiertas pasan a la nueva contraparte.`}
      data-testid="asignar-dialogo"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={enviando} data-testid="asignar-cancelar">
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void enviar()}
            loading={enviando}
            disabled={!elegida || lista === null}
            data-testid="asignar-confirmar"
          >
            {cambiar ? 'Cambiar' : 'Asignar'}
          </Button>
        </>
      }
    >
      {cargaFallida ? (
        <Notice tone="error" data-testid="asignar-error-carga">
          {cargaFallida}
        </Notice>
      ) : lista === null ? (
        <LoadingBlock label="Cargando las personas" />
      ) : lista.length === 0 ? (
        <p className="text-sm text-gray-700" data-testid="asignar-sin-candidatos">
          No hay otras personas con un rol activo en el colegio que puedan ser contraparte.
        </p>
      ) : (
        <Field label="Contraparte">
          <Select value={elegida} onChange={(event) => setElegida(event.target.value)} data-testid="asignar-select">
            <option value="">Elegir contraparte</option>
            {lista.map((c) => {
              const roles = rolesLine(c.roles);
              return (
                <option key={c.person_id} value={c.person_id}>
                  {roles ? `${c.name} (${roles})` : c.name}
                </option>
              );
            })}
          </Select>
        </Field>
      )}
      {rechazo ? (
        <Notice tone="error" className="mt-3" data-testid="asignar-rechazo">
          {rechazo}
        </Notice>
      ) : null}
    </Dialog>
  );
}

export default function Contrapartes({ schoolId, year }: ContrapartesProps) {
  const [lista, setLista] = useState<DisenoClientResult<ContrapartesSchool> | null>(null);
  const [puedeAsignar, setPuedeAsignar] = useState(false);
  const [abierto, setAbierto] = useState<ContrapartePersonRow | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const candidatos = useRef(new Map<string, NameableContraparte[]>());
  const preguntado = useRef(false);
  const { confirm, confirmDialog } = useConfirm();

  const cargar = useCallback(async () => {
    const answer = await fetchContrapartesColegio(schoolId, year);
    setLista(answer);
    // The leave to assign: the candidates' route answers only those who may assign. Asked once.
    if (answer.kind === 'ok' && answer.data.people.length > 0 && !preguntado.current) {
      preguntado.current = true;
      const first = answer.data.people[0];
      const probe = await fetchCandidatos(schoolId, first.person_id, year);
      if (probe.kind === 'ok') {
        candidatos.current.set(first.person_id, probe.data.candidates);
        setPuedeAsignar(true);
      }
    }
  }, [schoolId, year]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const recargar = () => {
    setLista(null);
    void cargar();
  };

  const terminar = (sentence: string) => {
    setAbierto(null);
    setError(null);
    setHecho(sentence);
    recargar();
  };

  const quitar = async (person: ContrapartePersonRow) => {
    if (!person.assignment) return;
    const si = await confirm({
      title: 'Quitar la contraparte asignada',
      message: `${person.person_name} dejará de tener a ${person.assignment.contraparte_name} como contraparte asignada. Si nadie más puede serlo, no podrá proponer sus promesas hasta que le asignes otra.`,
      confirmLabel: 'Quitar',
      tone: 'danger',
    });
    if (!si) return;
    setQuitando(person.person_id);
    setHecho(null);
    setError(null);
    const answer = await asignarContraparte(schoolId, { year, realizadorId: person.person_id, contraparteId: null });
    setQuitando(null);
    const sentence = refusalSentence(answer);
    if (sentence) {
      setError(sentence);
      return;
    }
    terminar(`Listo: ${person.person_name} ya no tiene una contraparte asignada.`);
  };

  if (lista === null) return <LoadingBlock label="Cargando las contrapartes" />;
  if (lista.kind === 'not_found') {
    return (
      <Notice tone="neutral" data-testid="contrapartes-no-disponible">
        Esta lista no está disponible para ti.
      </Notice>
    );
  }
  if (lista.kind !== 'ok') {
    return (
      <Notice tone="error" title="No se pudo cargar la lista de contrapartes." data-testid="contrapartes-error">
        <Button size="sm" variant="outline" className="mt-2" onClick={recargar} data-testid="contrapartes-reintentar">
          Reintentar
        </Button>
      </Notice>
    );
  }

  const people = lista.data.people;
  const esperan = people.filter((p) => p.waits).length;

  return (
    <section className="space-y-4" aria-labelledby="contrapartes-titulo" data-testid="contrapartes">
      {hecho ? (
        <Notice tone="success" data-testid="contrapartes-hecho">
          {hecho}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" data-testid="contrapartes-rechazo">
          {error}
        </Notice>
      ) : null}
      {esperan > 0 ? (
        <Notice tone="warning" data-testid="contrapartes-aviso">
          {sinContraparteNotice(esperan)}
        </Notice>
      ) : null}

      <h2 id="contrapartes-titulo" className="text-xl font-semibold text-gray-900">
        Quién responde a quién
      </h2>

      {puedeAsignar && people.length > 0 && <Guia id="g08" />}
      {people.length === 0 ? (
        <EmptyState
          headingLevel={3}
          title="Aún no hay personas a cargo"
          description="Cuando el colegio asigne sus cursos y vías, sus personas a cargo aparecerán aquí."
          data-testid="contrapartes-vacio"
        />
      ) : (
        <Table stackOnPhone aria-label="Quién responde a quién">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Persona</TableHeaderCell>
              <TableHeaderCell>Promete por</TableHeaderCell>
              <TableHeaderCell>Su contraparte</TableHeaderCell>
              {puedeAsignar ? (
                <TableHeaderCell>
                  <span className="sr-only">Acciones</span>
                </TableHeaderCell>
              ) : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.person_id} data-testid="contraparte-fila" data-persona={person.person_id}>
                <TableCell primary label="Persona">
                  <span className="grid gap-1">
                    <span className="font-semibold text-gray-900">{person.person_name}</span>
                    {person.waits ? (
                      <span>
                        <Badge tone="warning">No puede proponer</Badge>
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell label="Promete por">
                  <PrometePor subjects={person.subjects} />
                </TableCell>
                <TableCell label="Su contraparte">
                  <SuContraparte person={person} />
                </TableCell>
                {puedeAsignar ? (
                  <TableCell label="Acciones">
                    <span className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setHecho(null);
                          setError(null);
                          setAbierto(person);
                        }}
                        aria-label={`${person.assignment ? 'Cambiar' : 'Asignar'} la contraparte de ${person.person_name}`}
                        data-testid={person.assignment ? 'contraparte-cambiar' : 'contraparte-asignar'}
                      >
                        {person.assignment ? 'Cambiar' : 'Asignar'}
                      </Button>
                      {person.assignment ? (
                        <Button
                          size="sm"
                          variant="quiet"
                          onClick={() => void quitar(person)}
                          loading={quitando === person.person_id}
                          aria-label={`Quitar la contraparte asignada a ${person.person_name}`}
                          data-testid="contraparte-quitar"
                        >
                          Quitar
                        </Button>
                      ) : null}
                    </span>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Notice tone="neutral" data-testid="contrapartes-regla">
        {puedeAsignar
          ? 'Quien está a cargo de un curso promete a quien lidera su comunidad. Aquí asignas la contraparte de las y los líderes que tienen curso, de quienes no tienen comunidad y de las vías del colegio.'
          : 'Quien está a cargo de un curso promete a quien lidera su comunidad. El equipo directivo asigna la contraparte de las y los líderes que tienen curso, de quienes no tienen comunidad y de las vías del colegio.'}
      </Notice>

      {abierto ? (
        <AsignarDialog
          person={abierto}
          schoolId={schoolId}
          year={year}
          candidatos={candidatos.current}
          onClose={() => setAbierto(null)}
          onDone={terminar}
        />
      ) : null}
      {confirmDialog}
    </section>
  );
}
