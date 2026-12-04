import React from 'react';
import { Field, Select } from '../ui/kit';
import type { PeopleFilterWire } from '../../lib/correos/people-wire';
import type { FilterChoice } from './people-run';

/**
 * The filters a people source declares, drawn from its setup answer: any number, any names, in its order. The
 * first choice of each is «Todos» (the filter is not sent). Nothing is drawn for a source without filters.
 */
export function PeopleFilters({
  filters,
  value,
  onChange,
  testPrefix,
  disabled = false,
}: {
  filters: readonly PeopleFilterWire[];
  value: FilterChoice;
  onChange: (key: string, choice: string) => void;
  testPrefix: string;
  disabled?: boolean;
}) {
  if (filters.length === 0) return null;
  return (
    <>
      {filters.map((filter) => (
        <Field key={filter.key} label={filter.label} className="w-full min-w-0 sm:w-56">
          <Select
            value={value[filter.key] ?? ''}
            disabled={disabled}
            onChange={(event) => onChange(filter.key, event.currentTarget.value)}
            data-testid={`${testPrefix}-filtro-${filter.key}`}
          >
            <option value="">Todos</option>
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      ))}
    </>
  );
}
