import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Button, Dialog } from '../../../ui/kit';
import { guideGroups } from './catalogo';
import Guia from './Guia';

/** Browsing the examples never grants the actions shown in them. */
export default function Biblioteca() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="quiet" size="sm" data-testid="guias-abrir" onClick={() => setOpen(true)}>
        <BookOpen className="h-4 w-4" aria-hidden /> Guías de Diseño 2027
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Guías de Diseño 2027"
        size="wide"
        data-testid="guias-biblioteca"
        description="Elige una guía de Legados y Promesas. Los ejemplos son ficticios. Las acciones disponibles dependen de tu rol y del estado de cada promesa."
      >
        <div className="space-y-5">
          {guideGroups.map((group) => (
            <section key={group.section}>
              <h3 className="mb-1 font-semibold">{group.section}</h3>
              <ul className="divide-y divide-gray-100">
                {group.ids.map((id) => (
                  <li key={id}>
                    <Guia id={id} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Dialog>
    </>
  );
}
