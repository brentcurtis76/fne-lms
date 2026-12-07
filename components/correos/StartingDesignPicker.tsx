import React from 'react';
import { Card, Notice } from '../ui/kit';
import { STARTING_DESIGNS, type StartingDesign, type StartingDesignKey, type StartingDesignOptions } from '../../lib/correos/designs';
import type { EmailContent } from '../../lib/correos/types';

/** The test id of each design's choice. */
export const DESIGN_TEST_IDS: Record<StartingDesignKey, string> = {
  boletin: 'correos-diseno-boletin',
  invitacion: 'correos-diseno-invitacion',
  comunicado: 'correos-diseno-comunicado',
  'en-blanco': 'correos-diseno-en-blanco',
};

/**
 * Release 8, part 8e (scenarios D1, D4): before the editor of a NEW email, the admin chooses one of the starting
 * designs. Each choice is one button (an interactive card of the kit): its name and its sentence. Choosing hands
 * the design's first content to `onChoose` («En blanco» hands null: the editor opens as it always did). It is shown
 * once, on the new-email page only; an email that exists never shows it.
 *
 * `options` (the site address and the pictures' absolute addresses) comes from the page's server side; without it
 * a design that holds pictures cannot be built, so only the designs without pictures are offered, with a quiet note.
 */
export function StartingDesignPicker({
  options,
  onChoose,
}: {
  options: StartingDesignOptions | null;
  onChoose: (start: EmailContent | null, design: StartingDesign) => void;
}) {
  const designs = STARTING_DESIGNS.filter((design) => options !== null || !design.hasPictures);
  const choose = (design: StartingDesign) => {
    if (design.key === 'en-blanco') {
      onChoose(null, design);
      return;
    }
    onChoose(design.build(options ?? { baseUrl: '', pictures: { header: '', items: [] } }), design);
  };
  return (
    <section aria-labelledby="correos-disenos-titulo" data-testid="correos-disenos">
      <h2 id="correos-disenos-titulo" className="text-lg font-semibold text-gray-900 nuevo:text-brand_primary">
        Elige cómo empezar
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Cada diseño trae bloques con textos e imágenes de muestra que luego cambias. Nada se guarda hasta que guardes la campaña.
      </p>
      {options === null ? (
        <div className="mt-3">
          <Notice tone="neutral" title="Los diseños con imágenes no están disponibles ahora.">
            No se pudo leer la dirección del sitio, que las imágenes necesitan.
          </Notice>
        </div>
      ) : null}
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2" role="list">
        {designs.map((design) => (
          <li key={design.key} className="flex">
            <Card interactive onClick={() => choose(design)} data-testid={DESIGN_TEST_IDS[design.key]} className="flex-1">
              {/* Spans, not the kit's CardBody (a div): the card is a button, which holds phrasing content only. */}
              <span className="block p-6 nuevo:p-[18px]">
                <span className="block text-base font-semibold text-gray-900 nuevo:text-brand_primary">{design.name}</span>
                <span className="mt-1 block text-sm text-gray-600">{design.description}</span>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
