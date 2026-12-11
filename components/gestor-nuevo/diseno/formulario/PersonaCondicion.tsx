import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, Field, SearchInput } from '../../../ui/kit';
import { Iniciales, roleLabel } from '../personas/textos';
import type { SchoolRole } from '../../../../lib/diseno/colaboracion/shapes';
import { PEOPLE_MIN_LENGTH, searchPeople, type FormPerson } from '../../../../lib/diseno/promesas/formClient';
import type { DraftPerson } from './draft';
import { BUSCANDO, BUSCAR_PERSONA, CAMBIAR, DOS_LETRAS, NADIE, PERSONAS_ERROR } from './textos';

/**
 * Diseño 2027, release 3: «Quién lo aporta» of one condición (PRD 6.1, 8.2): one named person of the school,
 * searched by name through `?buscar=` (the person a cargo only; at most 20, never an email). The route decides who
 * may be named; a person chosen here is checked again by the save. Kit pieces only.
 */

/** The pause after typing before the search asks. */
export const PEOPLE_PAUSE_MS = 300;

const ROLES: readonly SchoolRole[] = ['equipo_directivo', 'lider_comunidad', 'lider_generacion', 'docente', 'consultor', 'admin'];
const roleText = (role: string) => roleLabel(ROLES.find((r) => r === role) ?? null);

export interface PersonaCondicionProps {
  disenoId: string;
  value: DraftPerson | null;
  onChange: (person: DraftPerson) => void;
  label: React.ReactNode;
  disabled?: boolean;
  error?: string;
}

type Search =
  | { kind: 'short' }
  | { kind: 'loading' }
  | { kind: 'done'; people: FormPerson[] }
  | { kind: 'failed' };

export default function PersonaCondicion({ disenoId, value, onChange, label, disabled, error }: PersonaCondicionProps) {
  const [searching, setSearching] = useState(value === null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ kind: 'short' });
  const asked = useRef(0);
  const listId = useId();

  useEffect(() => {
    if (!searching) return undefined;
    const q = query.trim();
    if (q.length < PEOPLE_MIN_LENGTH) {
      asked.current += 1;
      setSearch({ kind: 'short' });
      return undefined;
    }
    const ticket = ++asked.current;
    const timer = setTimeout(() => {
      setSearch({ kind: 'loading' });
      void searchPeople(disenoId, q).then((answer) => {
        // An older answer never overwrites a newer question.
        if (ticket !== asked.current) return;
        setSearch(answer.kind === 'ok' ? { kind: 'done', people: answer.data } : { kind: 'failed' });
      });
    }, PEOPLE_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [query, searching, disenoId]);

  if (!searching && value) {
    return (
      <div className="min-w-0" data-testid="condicion-persona">
        <p className="mb-1 text-sm font-medium text-gray-700">{label}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-gray-300 px-3 py-2">
          <Iniciales name={value.name} />
          <span className="min-w-0 flex-1 break-words font-semibold text-gray-900" data-testid="condicion-persona-nombre">
            {value.name}
          </span>
          <Button size="sm" variant="quiet" disabled={disabled} onClick={() => setSearching(true)} data-testid="condicion-persona-cambiar">
            {CAMBIAR}
          </Button>
        </div>
        {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
      </div>
    );
  }

  const choose = (person: FormPerson) => {
    onChange({ id: person.person_id, name: person.name });
    setSearching(false);
    setQuery('');
    setSearch({ kind: 'short' });
  };

  return (
    <div className="min-w-0" data-testid="condicion-buscar">
      <Field label={label} error={error} help={search.kind === 'short' && query.trim() !== '' ? DOS_LETRAS : undefined}>
        <SearchInput
          value={query}
          placeholder={BUSCAR_PERSONA}
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          aria-controls={listId}
          data-testid="condicion-buscar-campo"
        />
      </Field>
      <div id={listId} aria-live="polite">
        {search.kind === 'loading' ? <p className="mt-1 text-sm text-gray-600">{BUSCANDO}</p> : null}
        {search.kind === 'failed' ? (
          <p className="mt-1 text-sm text-red-600" data-testid="condicion-buscar-error">
            {PERSONAS_ERROR}
          </p>
        ) : null}
        {search.kind === 'done' && search.people.length === 0 ? (
          <p className="mt-1 text-sm text-gray-600" data-testid="condicion-buscar-nadie">
            {NADIE}
          </p>
        ) : null}
        {search.kind === 'done' && search.people.length > 0 ? (
          <ul className="mt-1 divide-y divide-gray-200 rounded-lg border border-gray-200" data-testid="condicion-buscar-lista">
            {search.people.map((person) => (
              <li key={person.person_id}>
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                  onClick={() => choose(person)}
                  data-testid="condicion-buscar-persona"
                >
                  <Iniciales name={person.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold text-gray-900">{person.name}</span>
                    {roleText(person.role) ? <span className="block text-xs text-gray-600">{roleText(person.role)}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {value ? (
        <Button size="sm" variant="quiet" className="mt-1" onClick={() => setSearching(false)} data-testid="condicion-buscar-cancelar">
          {`Mantener a ${value.name}`}
        </Button>
      ) : null}
    </div>
  );
}
