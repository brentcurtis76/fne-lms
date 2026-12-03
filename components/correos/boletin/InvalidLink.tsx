import React from 'react';
import Link from 'next/link';
import { invalidTextParts } from './logic';

/**
 * The one neutral sentence for every link that does not work (C4, P5, P6): «El enlace no es válido o ya venció.
 * Puedes suscribirte de nuevo en la página del boletín.», its last words a link to /boletin.
 */
export function InvalidLink({ testId }: { testId: string }) {
  const parts = invalidTextParts();
  return (
    <p className="text-base text-gray-900" data-testid={`${testId}-no-valido`}>
      {parts.before}
      <Link href={parts.href} className="font-semibold underline" data-testid={`${testId}-ir-al-boletin`}>
        {parts.link}
      </Link>
      {parts.after}
    </p>
  );
}
