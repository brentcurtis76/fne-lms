import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Count, Field, LoadingBlock, Notice, Radio } from '../../../ui/kit';
import { fetchPeople, removePerson } from '../../../../lib/diseno/colaboracion/client';
import type { DisenoCollaborator, DisenoPeople, DisenoPerson } from '../../../../lib/diseno/colaboracion/shapes';
import { chooseContraparte, fetchContraparte } from '../../../../lib/diseno/contrapartes/client';
import type { ContraparteView } from '../../../../lib/diseno/contrapartes/shapes';
import { subjectShortLabel } from '../../../../lib/diseno/shared';
import AgregarPersonas from './AgregarPersonas';
import { Iniciales, ofSubject, roleLabel, thisSubject } from './textos';

/**
 * Diseño 2027, release 3: the people of a diseño, for the aside of the course page (PRD 8.7, 3.2; pictures 02, 07).
 * Card «Personas»: the person a cargo, the collaborators with their count; card «Contraparte»: who it is, the calm
 * sentence that there is none yet, or, for the person a cargo who must choose, the choice among the people the route
 * gives. Buttons only where the answer says the caller may: «Agregar personas» and «Quitar» (`can_manage`), «Salir de
 * este curso» (`can_leave`, and only when the shell says which row is the caller's), the choice (`must_choose`).
 * Nobody else sees a button. It reads its own answers once on mount; a 404 of the people route renders nothing.
 */

export interface PersonasCursoProps {
  disenoId: string;
  /** The course or vía as stored or already short; shown short («5° A»). */
  subjectLabel: string;
  /** The caller is the person a cargo (the shell's page answer): only the words «Tú» and the line under the list. */
  isACargo: boolean;
  /** The signed-in person's id: needed to offer «Salir de este curso» on their own row. Without it no «Salir». */
  callerPersonId?: string;
  /** The design year, for the pop-up's eyebrow «Diseño 2027». */
  year?: number;
  /** Called after the caller left; without it a notice says so. */
  onLeft?: () => void;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'hidden' }
  | { kind: 'failed' }
  | { kind: 'ready'; people: DisenoPeople; contraparte: ContraparteView | null };

type Pending = { kind: 'quitar'; person: DisenoCollaborator } | { kind: 'salir'; person: DisenoCollaborator } | { kind: 'elegir'; personId: string; name: string };

const ACT_FAILED = 'No se pudo completar la acción. Inténtalo de nuevo.';

function PersonRow({ person, note, action }: { person: DisenoPerson; note?: string; action?: React.ReactNode }) {
  const role = roleLabel(person.role);
  const sub = [note, role].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-3 py-2" data-testid="persona" data-person-id={person.person_id}>
      <Iniciales name={person.name} />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold text-gray-900" data-testid="persona-nombre">
          {person.name}
        </span>
        {sub ? <span className="block text-sm text-gray-600">{sub}</span> : null}
      </span>
      {action}
    </li>
  );
}

export default function PersonasCurso({ disenoId, subjectLabel, isACargo, callerPersonId, year, onLeft }: PersonasCursoProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [working, setWorking] = useState(false);
  const [actError, setActError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string>('');
  const [left, setLeft] = useState(false);

  const read = useCallback(async () => {
    const [people, contraparte] = await Promise.all([fetchPeople(disenoId), fetchContraparte(disenoId)]);
    if (people.kind === 'not_found') setLoad({ kind: 'hidden' });
    else if (people.kind !== 'ok') setLoad({ kind: 'failed' });
    else setLoad({ kind: 'ready', people: people.data, contraparte: contraparte.kind === 'ok' ? contraparte.data : null });
  }, [disenoId]);

  useEffect(() => {
    setLoad({ kind: 'loading' });
    void read();
  }, [read]);

  if (left) {
    return (
      <Notice tone="neutral" data-testid="personas-saliste">
        Saliste de este diseño. Ya no ves su legado ni sus borradores.
      </Notice>
    );
  }
  if (load.kind === 'hidden') return null;
  if (load.kind === 'loading') return <LoadingBlock label="Cargando a las personas" />;
  if (load.kind === 'failed') {
    return (
      <Notice tone="error" title="No se pudo cargar a las personas del curso." data-testid="personas-error-carga">
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={() => {
            setLoad({ kind: 'loading' });
            void read();
          }}
          data-testid="personas-reintentar"
        >
          Reintentar
        </Button>
      </Notice>
    );
  }

  const { people, contraparte } = load;
  const kind = people.subject_kind;
  const subject = subjectShortLabel(subjectLabel, kind);
  const total = (people.a_cargo ? 1 : 0) + people.collaborators.length;
  const own = callerPersonId ? callerPersonId.toLowerCase() : null;

  const confirm = async () => {
    if (!pending) return;
    setWorking(true);
    setActError(null);
    if (pending.kind === 'elegir') {
      const result = await chooseContraparte(disenoId, pending.personId);
      setWorking(false);
      setPending(null);
      if (result.kind === 'ok') {
        setChoice('');
        void read();
      } else {
        setActError(result.kind === 'refused' || result.kind === 'failed' ? (result.message ?? ACT_FAILED) : ACT_FAILED);
      }
      return;
    }
    const result = await removePerson(disenoId, pending.person.person_id);
    const wasLeaving = pending.kind === 'salir';
    setWorking(false);
    setPending(null);
    if (result.kind === 'ok') {
      if (wasLeaving || result.data.removal === 'left') {
        if (onLeft) onLeft();
        else setLeft(true);
        return;
      }
      void read();
    } else {
      setActError(result.kind === 'refused' || result.kind === 'failed' ? (result.message ?? ACT_FAILED) : ACT_FAILED);
    }
  };

  const contraparteCard = () => {
    const name = contraparte ? contraparte.contraparte_name : (people.contraparte?.name ?? null);
    const role = people.contraparte && people.contraparte.name === name ? people.contraparte.role : null;
    // Without the contraparte answer only a name the people answer gives is shown; nothing is guessed.
    if (!contraparte && !name) return null;
    const callerIsACargo = contraparte ? contraparte.caller_is_a_cargo : false;
    let content: React.ReactNode;
    if (name) {
      content = (
        <ul>
          <PersonRow
            person={{ person_id: people.contraparte?.person_id ?? 'contraparte', name, role }}
            note={contraparte?.caller_is_contraparte ? 'Tú' : undefined}
          />
        </ul>
      );
    } else if (contraparte?.must_choose && contraparte.candidates.length > 0) {
      const picked = contraparte.candidates.find((c) => c.person_id === choice);
      content = (
        <div className="space-y-3" data-testid="contraparte-elegir">
          <p className="text-sm text-gray-700">
            {`Puedes elegir entre más de una persona. Elige a tu contraparte: la elección vale para todas las promesas ${ofSubject(kind, subject)}.`}
          </p>
          <Field group label="Tu contraparte">
            {contraparte.candidates.map((candidate) => (
              <Radio
                key={candidate.person_id}
                name={`contraparte-${disenoId}`}
                value={candidate.person_id}
                checked={choice === candidate.person_id}
                onChange={() => setChoice(candidate.person_id)}
                label={candidate.name}
                data-testid="contraparte-candidato"
              />
            ))}
          </Field>
          <Button
            size="sm"
            variant="outline"
            disabled={!picked}
            onClick={() => picked && setPending({ kind: 'elegir', personId: picked.person_id, name: picked.name })}
            data-testid="contraparte-elegir-boton"
          >
            Elegir contraparte
          </Button>
        </div>
      );
    } else if (callerIsACargo) {
      content = (
        <div className="space-y-1" data-testid="contraparte-ninguna">
          <p className="font-semibold text-gray-900">Tu colegio aún no te ha asignado una contraparte</p>
          <p className="text-sm text-gray-700">
            Puedes escribir tus promesas y guardarlas como borrador. Podrás proponerlas cuando tengas contraparte.
          </p>
        </div>
      );
    } else {
      content = (
        <p className="text-sm text-gray-700" data-testid="contraparte-ninguna">
          {kind === 'via' ? 'Esta vía aún no tiene contraparte.' : 'Este curso aún no tiene contraparte.'}
        </p>
      );
    }
    return (
      <Card data-testid="contraparte">
        <CardHeader>
          <CardTitle as="h2">Contraparte</CardTitle>
        </CardHeader>
        <CardBody>{content}</CardBody>
      </Card>
    );
  };

  const confirmText = (): { title: string; message: string; label: string; danger: boolean } | null => {
    if (!pending) return null;
    if (pending.kind === 'quitar') {
      return {
        title: `¿Quitar a ${pending.person.name} ${ofSubject(kind, subject)}?`,
        message: 'Dejará de ver el legado y los borradores. Sus comentarios quedan, con su nombre. Le avisaremos.',
        label: 'Quitar',
        danger: true,
      };
    }
    if (pending.kind === 'salir') {
      return {
        title: `¿Salir ${ofSubject(kind, subject)}?`,
        message: 'Dejarás de ver el legado y los borradores. Tus comentarios quedan, con tu nombre.',
        label: 'Salir',
        danger: true,
      };
    }
    return {
      title: `¿Elegir a ${pending.name} como tu contraparte?`,
      message: `La elección vale para todas las promesas ${ofSubject(kind, subject)}.`,
      label: 'Elegir',
      danger: false,
    };
  };
  const question = confirmText();

  return (
    <div className="min-w-0 space-y-4" data-testid="personas-curso">
      <Card data-testid="personas">
        <CardHeader className="flex items-center justify-between gap-2">
          <CardTitle as="h2">Personas</CardTitle>
          <Count value={total} label={`${total} ${total === 1 ? 'persona' : 'personas'}`} data-testid="personas-cuenta" />
        </CardHeader>
        <CardBody className="space-y-4">
          {actError ? (
            <Notice tone="error" data-testid="personas-rechazo">
              {actError}
            </Notice>
          ) : null}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-700">A cargo</h3>
            {people.a_cargo ? (
              <ul data-testid="personas-a-cargo">
                <PersonRow person={people.a_cargo} note={isACargo ? 'Tú' : undefined} />
              </ul>
            ) : (
              <p className="py-2 text-sm text-gray-700">Aún no hay una persona a cargo.</p>
            )}
          </section>
          <section>
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-700">
              Colaboran
              <span className="font-normal normal-case tracking-normal text-gray-600" data-testid="personas-colaboran-cuenta">
                {`(${people.collaborators.length})`}
              </span>
            </h3>
            {people.collaborators.length === 0 ? (
              <p className="py-2 text-sm text-gray-700" data-testid="personas-sin-colaboradores">
                Aún no colaboran otras personas.
              </p>
            ) : (
              <ul data-testid="personas-colaboran">
                {people.collaborators.map((person) => {
                  const mine = own !== null && person.person_id.toLowerCase() === own;
                  let action: React.ReactNode = null;
                  if (people.can_manage) {
                    action = (
                      <Button size="sm" variant="quiet" onClick={() => setPending({ kind: 'quitar', person })} data-testid="persona-quitar">
                        Quitar
                      </Button>
                    );
                  }
                  return <PersonRow key={person.person_id} person={person} note={mine ? 'Tú' : undefined} action={action} />;
                })}
              </ul>
            )}
          </section>
          {people.can_manage ? (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-testid="personas-agregar">
              Agregar personas
            </Button>
          ) : null}
          <p className="text-sm text-gray-600">
            {isACargo
              ? 'Quienes colaboran leen el legado y comentan tus promesas. Solo tú las escribes.'
              : `Quienes colaboran leen el legado y comentan las promesas ${ofSubject(kind, subject)}.`}
          </p>
          {people.can_leave && own !== null
            ? (() => {
                const me = people.collaborators.find((c) => c.person_id.toLowerCase() === own);
                return me ? (
                  <Button size="sm" variant="quiet" onClick={() => setPending({ kind: 'salir', person: me })} data-testid="personas-salir">
                    {`Salir de ${thisSubject(kind)}`}
                  </Button>
                ) : null;
              })()
            : null}
        </CardBody>
      </Card>
      {contraparteCard()}
      {people.can_manage ? (
        <AgregarPersonas
          open={adding}
          onClose={() => setAdding(false)}
          disenoId={disenoId}
          subject={subject}
          subjectKind={kind}
          people={people}
          eyebrow={year ? `Diseño ${year}` : undefined}
          onAdded={() => void read()}
        />
      ) : null}
      <ConfirmDialog
        open={question !== null}
        title={question?.title ?? ''}
        message={question?.message}
        confirmLabel={question?.label}
        tone={question?.danger ? 'danger' : 'default'}
        loading={working}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
        data-testid="personas-confirmar"
      />
    </div>
  );
}
