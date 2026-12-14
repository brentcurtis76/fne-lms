import { useEffect, useRef, useState } from 'react';
import { fetchDisenoMenuEntries, onDisenoMenuChanged } from '../../../../lib/diseno/menuClient';
import type { EnlacesPropios } from './textos';

/**
 * Diseño 2027, release 4 (R4-U7 point 4): which of Diseño 2027's addresses are the person's, for the promesa page's
 * links. The page's server reads it first (the course with `diseno_page()`, the home with `diseno_menu()`, both with
 * the person's own session). After an act that went through (the request helpers say «the menu may have changed»),
 * the home is asked again with the menu's one quiet GET, the same answer the sidebar reads: a person whose only part
 * was to answer has nothing left once they answered, and «Diseño 2027» must not lead them to "not found". A failed
 * answer counts as "not theirs". The course is not asked again.
 *
 * Send-back 1: while the home is being asked again, its step is plain text (never a link that may lead to "not
 * found"), and only the latest request's answer counts (a counter: an older answer arriving late is dropped). `clave`
 * is the promesa's id: Next keeps the page mounted when the person moves to another promesa, so a new promesa, or a
 * new server answer for the home, is adopted at once and every request still on its way is dropped. Leaving the page
 * drops them too.
 */
export function useEnlacesPropios(inicial: EnlacesPropios, clave: string): EnlacesPropios {
  const [inicio, setInicio] = useState(inicial.inicio);
  // The server's answer last adopted: when the page's props bring another promesa or another answer, take it now.
  const [base, setBase] = useState({ clave, inicio: inicial.inicio });
  if (base.clave !== clave || base.inicio !== inicial.inicio) {
    setBase({ clave, inicio: inicial.inicio });
    setInicio(inicial.inicio);
  }
  const ultimo = useRef(0);
  useEffect(() => {
    const off = onDisenoMenuChanged(() => {
      const pedido = ++ultimo.current;
      setInicio(false);
      void fetchDisenoMenuEntries().then((entries) => {
        if (ultimo.current === pedido) setInicio(entries.diseno);
      });
    });
    return () => {
      ultimo.current += 1;
      off();
    };
  }, [clave, inicial.inicio]);
  return { inicio, curso: inicial.curso };
}
