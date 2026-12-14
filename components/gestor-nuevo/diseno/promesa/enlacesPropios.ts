import { useEffect, useState } from 'react';
import { fetchDisenoMenuEntries, onDisenoMenuChanged } from '../../../../lib/diseno/menuClient';
import type { EnlacesPropios } from './textos';

/**
 * Diseño 2027, release 4 (R4-U7 point 4): which of Diseño 2027's addresses are the person's, for the promesa page's
 * links. The page's server reads it first (the course with `diseno_page()`, the home with `diseno_menu()`, both with
 * the person's own session). After an act that went through (the request helpers say «the menu may have changed»),
 * the home is asked again with the menu's one quiet GET, the same answer the sidebar reads: a person whose only part
 * was to answer has nothing left once they answered, and «Diseño 2027» must not lead them to "not found". A failed
 * answer counts as "not theirs". The course is not asked again.
 */
export function useEnlacesPropios(inicial: EnlacesPropios): EnlacesPropios {
  const [inicio, setInicio] = useState(inicial.inicio);
  useEffect(() => {
    let vivo = true;
    const off = onDisenoMenuChanged(() => {
      void fetchDisenoMenuEntries().then((entries) => {
        if (vivo) setInicio(entries.diseno);
      });
    });
    return () => {
      vivo = false;
      off();
    };
  }, []);
  return { inicio, curso: inicial.curso };
}
