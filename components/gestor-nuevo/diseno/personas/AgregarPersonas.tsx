import React, { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, Field, Notice, SearchInput, Spinner } from '../../../ui/kit';
import { addPeople, searchCandidates, SEARCH_MIN_LENGTH } from '../../../../lib/diseno/colaboracion/client';
import type { CollaboratorCandidate, DisenoPeople } from '../../../../lib/diseno/colaboracion/shapes';
import { Iniciales, roleLabel } from './textos';
import { joinNames } from '../archivo';

/**
 * Diseño 2027, release 3: the pop-up «Agregar personas» (PRD 8.7, picture 05), on the kit's Dialog. A search by name
 * or email (nothing is asked under two characters; the request waits for the typing to pause; an older answer never
 * overwrites a newer one), the people found grouped «Tu comunidad» and «Tu colegio» as the route gives them, several
 * chosen at once (the choice stays while the search changes), «Agregar al curso». A refusal shows the route's own
 * sentence. It never shows an email: the route never gives one.
 */

/** How long the typing must pause before the search asks, in milliseconds. */
export const SEARCH_PAUSE_MS = 350;

export interface AgregarPersonasProps {
  open: boolean;
  onClose: () => void;
  disenoId: string;
  /** The course or vía, already short («5° A»). */
  subject: string;
  subjectKind: 'course' | 'via';
  /** The people answer the list was drawn from: who already collaborates and who is the contraparte. */
  people: Pick<DisenoPeople, 'collaborators' | 'contraparte'>;
  /** «Diseño 2027», when the shell knows the year. */
  eyebrow?: string;
  /** Called after a successful add; the list refreshes from it. */
  onAdded: () => void;
}

export function seleccionadas(n: number): string {
  return `${n} ${n === 1 ? 'seleccionada' : 'seleccionadas'}`;
}

type Search =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; candidates: CollaboratorCandidate[] }
  | { kind: 'failed'; message: string };

const SEARCH_FAILED = 'No se pudo buscar a las personas. Inténtalo de nuevo.';
const ADD_FAILED = 'No se pudo completar la acción. Inténtalo de nuevo.';

export default function AgregarPersonas({
  open,
  onClose,
  disenoId,
  subject,
  subjectKind,
  people,
  eyebrow,
  onAdded,
}: AgregarPersonasProps) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ kind: 'idle' });
  const [chosen, setChosen] = useState<Map<string, string>>(new Map());
  const [adding, setAdding] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const asked = useRef(0);

  // A fresh window each time it opens.
  useEffect(() => {
    if (!open) return;
    asked.current += 1;
    setQuery('');
    setSearch({ kind: 'idle' });
    setChosen(new Map());
    setRefusal(null);
    setAdding(false);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const q = query.trim();
    const ticket = ++asked.current;
    if (q.length < SEARCH_MIN_LENGTH) {
      setSearch({ kind: 'idle' });
      return undefined;
    }
    setSearch({ kind: 'loading' });
    const timer = setTimeout(() => {
      void searchCandidates(disenoId, q).then((result) => {
        if (ticket !== asked.current) return; // a newer search was started: this answer is old
        if (result.kind === 'ok') setSearch({ kind: 'done', candidates: result.data.candidates });
        else setSearch({ kind: 'failed', message: result.kind === 'not_found' ? SEARCH_FAILED : (result.message ?? SEARCH_FAILED) });
      });
    }, SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [query, open, disenoId]);

  const collaboratorIds = new Set(people.collaborators.map((c) => c.person_id));
  const contraparteId = people.contraparte?.person_id ?? null;

  const toggle = (candidate: CollaboratorCandidate, on: boolean) => {
    setRefusal(null);
    setChosen((current) => {
      const next = new Map(current);
      if (on) next.set(candidate.person_id, candidate.name);
      else next.delete(candidate.person_id);
      return next;
    });
  };

  const add = async () => {
    if (chosen.size === 0 || adding) return;
    setAdding(true);
    setRefusal(null);
    const result = await addPeople(disenoId, Array.from(chosen.keys()));
    setAdding(false);
    if (result.kind === 'ok') {
      onAdded();
      onClose();
      return;
    }
    setRefusal(result.kind === 'refused' ? result.message : result.kind === 'failed' ? (result.message ?? ADD_FAILED) : ADD_FAILED);
  };

  const groups: Array<{ key: CollaboratorCandidate['group']; title: string }> = [
    { key: 'comunidad', title: 'Tu comunidad' },
    { key: 'colegio', title: 'Tu colegio' },
  ];

  const row = (candidate: CollaboratorCandidate) => {
    const isContraparte = candidate.person_id === contraparteId;
    const collaborates = collaboratorIds.has(candidate.person_id);
    const why = isContraparte ? 'Ya participa como tu contraparte' : collaborates ? 'Ya colabora' : null;
    const role = roleLabel(candidate.role);
    return (
      <li
        key={candidate.person_id}
        className="rounded-md border border-gray-200 p-3"
        data-testid="agregar-candidato"
        data-person-id={candidate.person_id}
      >
        <Checkbox
          checked={why === null && chosen.has(candidate.person_id)}
          disabled={why !== null}
          onChange={(event) => toggle(candidate, event.target.checked)}
          label={
            <span className="flex min-w-0 items-start gap-2">
              <Iniciales name={candidate.name} />
              <span className="min-w-0">
                <span className="block font-semibold text-gray-900">{candidate.name}</span>
                {role ? <span className="block text-sm text-gray-600">{role}</span> : null}
                {why ? (
                  <span className="block text-sm text-gray-600" data-testid="agregar-candidato-motivo">
                    {why}
                  </span>
                ) : null}
              </span>
            </span>
          }
        />
      </li>
    );
  };

  const found = search.kind === 'done' ? search.candidates : [];

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!adding) onClose();
      }}
      dismissable={!adding}
      size="wide"
      className="max-[559px]:min-h-[85vh]"
      eyebrow={eyebrow}
      title={`Agregar personas ${subjectKind === 'via' ? 'a' : 'al'} ${subject}`}
      description={`Suma a quienes participan en ${subjectKind === 'via' ? 'la vía' : 'el curso'}. Podrán leer el legado y comentar tus promesas. Les avisaremos por correo.`}
      data-testid="agregar-personas"
      footer={
        <>
          <span className="mr-auto self-center text-sm font-semibold text-gray-900" aria-live="polite" data-testid="agregar-cuenta">
            {seleccionadas(chosen.size)}
          </span>
          <Button variant="outline" onClick={onClose} disabled={adding} data-testid="agregar-cancelar">
            Cancelar
          </Button>
          <Button variant="primary" onClick={add} loading={adding} disabled={chosen.size === 0} data-testid="agregar-confirmar">
            {subjectKind === 'via' ? 'Agregar a la vía' : 'Agregar al curso'}
          </Button>
        </>
      }
    >
      <Field label="Buscar personas" help="Escribe al menos dos letras del nombre o del correo.">
        <SearchInput
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por nombre o correo"
          autoComplete="off"
          data-testid="agregar-buscar"
        />
      </Field>
      {refusal ? (
        <Notice tone="error" data-testid="agregar-rechazo">
          {refusal}
        </Notice>
      ) : null}
      {search.kind === 'loading' ? <Spinner label="Buscando…" /> : null}
      {search.kind === 'failed' ? (
        <Notice tone="error" data-testid="agregar-error-busqueda">
          {search.message}
        </Notice>
      ) : null}
      {search.kind === 'done' && found.length === 0 ? (
        <p className="text-sm text-gray-700" data-testid="agregar-sin-resultados">
          No encontramos a nadie con ese nombre o correo en tu colegio.
        </p>
      ) : null}
      {groups.map((group) => {
        const list = found.filter((c) => c.group === group.key);
        if (list.length === 0) return null;
        return (
          <section key={group.key} data-testid={`agregar-grupo-${group.key}`} className="min-w-0">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-700">{group.title}</h3>
            <ul className="space-y-2">{list.map(row)}</ul>
          </section>
        );
      })}
      {people.collaborators.length > 0 ? (
        <p className="border-t border-gray-200 pt-3 text-sm text-gray-700" data-testid="agregar-ya-colaboran">
          {`Ya colaboran: ${joinNames(people.collaborators.map((c) => c.name))}`}
        </p>
      ) : null}
    </Dialog>
  );
}
