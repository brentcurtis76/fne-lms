import React from 'react';
import type { SchoolRole } from '../../../../lib/diseno/colaboracion/shapes';

/**
 * Diseño 2027, release 3: the small words and the initials mark shared by the people and the comments of a diseño.
 */

const ROLE_LABELS: Record<SchoolRole, string> = {
  docente: 'Docente',
  equipo_directivo: 'Equipo directivo',
  lider_comunidad: 'Líder de comunidad',
  lider_generacion: 'Líder de generación',
  consultor: 'Consultor FNE',
  admin: 'Administrador FNE',
};

/** The role shown under a name; empty when the route gave none. */
export function roleLabel(role: SchoolRole | null): string {
  return role ? ROLE_LABELS[role] : '';
}

/** «CM» for «Carolina Méndez»; «?» when there is no letter. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0]?.[0], words.length > 1 ? words[words.length - 1]?.[0] : undefined].filter(Boolean).join('');
  return letters ? letters.toUpperCase() : '?';
}

/** «este curso» or «esta vía». */
export function thisSubject(kind: 'course' | 'via'): string {
  return kind === 'via' ? 'esta vía' : 'este curso';
}

/** «del 5° A» or «de Liderazgo». */
export function ofSubject(kind: 'course' | 'via', subject: string): string {
  return kind === 'via' ? `de ${subject}` : `del ${subject}`;
}

/** The initials in a round mark; the name beside it is the accessible text. */
export function Iniciales({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-full bg-brand_primary text-xs font-semibold text-white"
    >
      {initials(name)}
    </span>
  );
}
