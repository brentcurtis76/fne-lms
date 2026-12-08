/**
 * Release 8, part 8d2 (scenarios B1, B2, B5, B7): the settings of the blocks beyond text and button: a picture's
 * fields (a picture block, a header picture, the picture of a column side), the background colour of a block
 * (the brand's colours with «Sin fondo»), the spacer's three heights, and the two sides of a two-column block,
 * each with an optional picture, text and button. What they produce is exactly the stored shapes of part 8c
 * (`lib/correos/types.ts`); an empty part of a side is left out of what is stored by `toStoredBlocks`.
 */
import React, { useRef } from 'react';
import { Button, Checkbox, Field, Input, Radio } from '../ui/kit';
import { COLUMN_SIDES, SPACER_HEIGHTS, SPACER_HEIGHT_NAMES, SPACER_PIXELS } from '../../lib/correos/blocks';
import type { ColumnButton, ColumnPicture, ColumnSide, SpacerHeight, TextBody } from '../../lib/correos/types';
import type { EditorBlock } from './campaign-screens';
import { colorOf, textKeysFor, type EditorBrand } from './editor-brand';
import { emptyRich, stripColors } from './rich-convert';
import { RichTextEditor } from './RichTextEditor';

type Tester = (name: string) => string;

export const SETTINGS_WORDS = Object.freeze({
  background: 'Color de fondo',
  noBackground: 'Sin fondo',
  backgroundHelp: 'Solo los colores de la marca sobre los que el texto se lee bien.',
  colorRemoved: 'Se quitó el color de algunas palabras porque no se leía sobre el nuevo fondo.',
  spacer: 'Altura del espacio',
  divider: 'Una línea fina de lado a lado, en el color de la marca. No tiene nada que ajustar.',
  sideParts: 'Qué lleva este lado',
  sideEmpty: 'Este lado está vacío. Un lado puede quedar vacío, pero no los dos.',
  picture: 'Imagen',
  text: 'Texto',
  button: 'Botón',
  uploadHint: 'Guarda la campaña una vez para poder subir imágenes.',
  /** The reason beside a side's «Imagen» box before the first save: the add-picture buttons' own words. */
  pictureNeedsSave: 'Guarda la campaña una vez para agregar imágenes.',
  uploadKinds: 'PNG, JPG, GIF o WEBP, de hasta 2 MB.',
});

/** The Spanish side names in test ids. */
const SIDE_IDS = { left: 'izquierda', right: 'derecha' } as const;
const SPACER_IDS: Record<SpacerHeight, string> = { small: 'pequeno', medium: 'mediano', large: 'grande' };

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

// ---------------------------------------------------------------------------------------------------------
// Background
// ---------------------------------------------------------------------------------------------------------

/**
 * The block with a new background, and how many runs lost a colour that no longer reads on it (scenario B5:
 * a colour mark that is not readable on the new background is removed).
 */
export function withBackground(block: EditorBlock, key: string | null, brand: EditorBrand | null | undefined): { block: EditorBlock; removed: number } {
  const keep = textKeysFor(brand, key);
  let removed = 0;
  const strip = (body: TextBody): TextBody => {
    const out = stripColors(body, keep);
    removed += out.removed;
    return out.body;
  };
  const stripSide = (side: ColumnSide): ColumnSide => (side.text === undefined ? side : { ...side, text: strip(side.text) });
  const background = key === null ? {} : { background: key };
  if (block.kind === 'text') {
    const { background: _old, ...rest } = block;
    return { block: { ...rest, ...background, body: strip(block.body) }, removed };
  }
  if (block.kind === 'highlight') {
    const { background: _old, ...rest } = block;
    return { block: { ...rest, ...background, body: strip(block.body) }, removed };
  }
  if (block.kind === 'columns') {
    const { background: _old, ...rest } = block;
    return { block: { ...rest, ...background, left: stripSide(block.left), right: stripSide(block.right) }, removed };
  }
  if (block.kind === 'button') {
    const { background: _old, ...rest } = block;
    return { block: { ...rest, ...background }, removed };
  }
  return { block, removed };
}

const SWATCH_BUTTON =
  'inline-flex min-h-[32px] items-center gap-1.5 rounded border border-gray-300 px-2 text-sm text-gray-800 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent aria-pressed:border-brand_primary aria-pressed:bg-brand_primary/10 aria-pressed:font-semibold';

export function BackgroundField({
  value,
  brand,
  readOnly,
  onChoose,
  t,
  nameSuffix,
  notice,
}: {
  value: string | null | undefined;
  brand: EditorBrand | null | undefined;
  readOnly: boolean;
  onChoose: (key: string | null) => void;
  t: Tester;
  nameSuffix: string;
  notice?: string | null;
}) {
  const current = value ?? null;
  const chosen = colorOf(brand, current);
  if (readOnly || !brand) {
    // Without the brand's colours (or read-only) the background is only named.
    return (
      <p className="text-sm text-gray-700" data-testid={t('correos-bloque-fondo-actual')}>
        {SETTINGS_WORDS.background}: {current === null ? SETTINGS_WORDS.noBackground.toLowerCase() : chosen?.label ?? current}
      </p>
    );
  }
  const offered = brand.backgrounds.map((key) => colorOf(brand, key)).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div role="group" aria-label={`${SETTINGS_WORDS.background}${nameSuffix}`} className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary" aria-hidden="true">
          {SETTINGS_WORDS.background}
        </span>
        <div className="flex min-w-0 flex-wrap gap-1">
          <button type="button" className={SWATCH_BUTTON} aria-pressed={current === null} onClick={() => onChoose(null)} data-testid={t('correos-bloque-fondo-ninguno')}>
            <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full border border-dashed border-gray-400" />
            {SETTINGS_WORDS.noBackground}
          </button>
          {offered.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className={SWATCH_BUTTON}
              aria-pressed={current === entry.key}
              onClick={() => onChoose(entry.key)}
              data-testid={t(`correos-bloque-fondo-${entry.key}`)}
            >
              <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full border border-gray-400" style={{ backgroundColor: entry.value }} />
              {entry.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-gray-600">{SETTINGS_WORDS.backgroundHelp}</span>
      </div>
      {notice ? (
        <p role="status" className="text-sm text-gray-700" data-testid={t('correos-bloque-color-quitado')}>
          {notice}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Spacer
// ---------------------------------------------------------------------------------------------------------

export function SpacerField({ value, name, readOnly, onChoose, t }: { value: SpacerHeight; name: string; readOnly: boolean; onChoose: (height: SpacerHeight) => void; t: Tester }) {
  return (
    <Field label="Altura del espacio" group>
      {SPACER_HEIGHTS.map((height) => (
        <Radio
          key={height}
          name={name}
          label={`${capital(SPACER_HEIGHT_NAMES[height])} (${SPACER_PIXELS[height]} px)`}
          checked={value === height}
          disabled={readOnly && value !== height}
          readOnly={readOnly}
          onChange={() => {
            if (!readOnly) onChoose(height);
          }}
          data-testid={t(`correos-bloque-espacio-${SPACER_IDS[height]}`)}
        />
      ))}
    </Field>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------------------------------------

export interface PictureValue {
  url: string;
  description: string;
  link?: string;
}

/**
 * A picture's fields: the upload (today's route and limits; it needs a saved campaign, and says so), the
 * description (required) and, where the kind has one, the optional link.
 */
export function PictureFields({
  value,
  withLink,
  inputId,
  ids,
  readOnly,
  canUpload,
  uploading,
  errors,
  onChange,
  onFile,
  nameSuffix = '',
}: {
  value: PictureValue;
  withLink: boolean;
  inputId: string;
  /** The test ids of the file input, the description, the link and the upload error. */
  ids: { file: string; description: string; link: string; error: string };
  readOnly: boolean;
  canUpload: boolean;
  uploading: boolean;
  errors: Partial<Record<string, string>>;
  onChange: (value: PictureValue) => void;
  onFile: (file: File | undefined) => void;
  nameSuffix?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${inputId}-error`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary">
          Imagen
        </label>
        {value.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value.url} alt={value.description || 'Imagen del bloque, todavía sin descripción'} className="max-h-40 max-w-full self-start border border-gray-200" />
        ) : null}
        {readOnly ? null : (
          <>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              disabled={!canUpload || uploading}
              aria-describedby={errors.url ? errorId : undefined}
              onChange={(event) => {
                onFile(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }}
              data-testid={ids.file}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                loading={uploading}
                disabled={!canUpload}
                aria-label={nameSuffix ? `${value.url ? 'Cambiar imagen' : 'Subir imagen'}${nameSuffix}` : undefined}
                onClick={() => inputRef.current?.click()}
              >
                {value.url ? 'Cambiar imagen' : 'Subir imagen'}
              </Button>
              <span className="text-sm text-gray-600">{canUpload ? SETTINGS_WORDS.uploadKinds : SETTINGS_WORDS.uploadHint}</span>
            </div>
          </>
        )}
        {errors.url ? (
          <span id={errorId} className="text-sm text-red-600 nuevo:text-xs" data-testid={ids.error}>
            {errors.url}
          </span>
        ) : null}
      </div>
      <Field
        label="Descripción de la imagen"
        required
        error={errors.description}
        help="Obligatoria. La leen los lectores de pantalla y se muestra cuando las imágenes están bloqueadas."
      >
        <Input value={value.description} readOnly={readOnly} onChange={(event) => onChange({ ...value, description: event.currentTarget.value })} data-testid={ids.description} />
      </Field>
      {withLink ? (
        <Field label="Enlace de la imagen" help="Opcional. Adónde lleva la imagen al hacer clic." error={errors.link}>
          <Input type="url" value={value.link ?? ''} readOnly={readOnly} onChange={(event) => onChange({ ...value, link: event.currentTarget.value })} data-testid={ids.link} />
        </Field>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Two columns
// ---------------------------------------------------------------------------------------------------------

/**
 * Uploads `file` for the picture at `place` (`uploadPlace`): `done` gets its address, `fail` a plain message. Release 9,
 * fix 4: only the newest upload of a place answers; an older one, or one whose picture or block was removed meanwhile,
 * calls neither.
 */
export type UploadTo = (place: string, file: File | undefined, done: (url: string) => void, fail: (message: string) => void) => void;

/**
 * Release 9, fix 4: the place of one picture of a block, the place an upload belongs to: the block's key (which stays
 * the same when the block moves) and which picture of it (`picture` for a picture or header picture block, the side
 * for a column's picture).
 */
export function uploadPlace(blockKey: string, which: 'picture' | 'left' | 'right'): string {
  return `${blockKey}:${which}`;
}

/** Release 9, fix 4: whether `place` is one of the block's pictures. */
export function placeOfBlock(place: string, blockKey: string): boolean {
  return place.startsWith(`${blockKey}:`);
}

function sideHasSomething(side: ColumnSide): boolean {
  return side.picture !== undefined || side.text !== undefined || side.button !== undefined;
}

/**
 * The two sides of a two-column block. Each part (picture, text, button) is switched on with its tick box and
 * is optional; a part switched off is not in the block at all, and one left empty is not stored either.
 */
export function ColumnsFields({
  block,
  brand,
  readOnly,
  canUpload,
  uploading,
  uploadTo,
  forgetUpload,
  partErrors,
  setPartError,
  onChange,
  t,
  nameSuffix,
}: {
  block: Extract<EditorBlock, { kind: 'columns' }>;
  brand: EditorBrand | null | undefined;
  readOnly: boolean;
  canUpload: boolean;
  /** The places whose upload is under way (release 9, fix 4). */
  uploading: ReadonlySet<string>;
  uploadTo: UploadTo;
  /** Release 9, fix 4: drops the upload under way at a place whose picture is removed (its late answer writes nothing). */
  forgetUpload: (place: string) => void;
  partErrors: Record<string, string>;
  setPartError: (key: string, message: string | null) => void;
  /** Called with a function of the block as it is at that moment (an upload may finish after other changes). */
  onChange: (change: (current: Extract<EditorBlock, { kind: 'columns' }>) => Extract<EditorBlock, { kind: 'columns' }>) => void;
  t: Tester;
  nameSuffix: string;
}) {
  const changeSide = (side: 'left' | 'right', next: (current: ColumnSide) => ColumnSide) => onChange((current) => ({ ...current, [side]: next(current[side] ?? {}) }));
  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-2">
      {COLUMN_SIDES.map(({ side, name }) => {
        const value: ColumnSide = block[side] ?? {};
        const sideId = SIDE_IDS[side];
        const base = `correos-columna-${sideId}`;
        const label = capital(name);
        const of = ` del ${name}${nameSuffix}`;
        const place = uploadPlace(block.key, side);
        // Release 9, part 9c (L1, way b): before the campaign's first save a side cannot be given a picture, since
        // the picture could not be uploaded and the email could not be saved with it; the same reason as the
        // add-picture buttons is said beside the box. A picture the side already holds (a starting design's) stays.
        const pictureLocked = !canUpload && value.picture === undefined;
        const whyId = `${t(base)}-${block.key}-imagen-por-que`;
        const set = <K extends keyof ColumnSide>(part: K, on: boolean, start: () => NonNullable<ColumnSide[K]>) =>
          changeSide(side, (current) => {
            const copy: ColumnSide = { ...current };
            if (on) copy[part] = current[part] ?? start();
            else delete copy[part];
            return copy;
          });
        return (
          <fieldset key={side} className="flex min-w-0 flex-col gap-3 rounded-lg border border-gray-200 p-3" data-testid={t(base)}>
            <legend className="px-1 text-sm font-semibold text-brand_primary">{label}</legend>
            {readOnly ? null : (
              <div role="group" aria-label={`${SETTINGS_WORDS.sideParts}${of}`} className="flex flex-wrap gap-4">
                <Checkbox
                  label={SETTINGS_WORDS.picture}
                  aria-label={`${SETTINGS_WORDS.picture}${of}`}
                  checked={value.picture !== undefined}
                  disabled={pictureLocked}
                  aria-describedby={pictureLocked ? whyId : undefined}
                  onChange={(event) => {
                    if (pictureLocked) return;
                    const on = event.currentTarget.checked;
                    // Release 9, fix 4: a picture taken away takes its upload (and its refusal) with it.
                    if (!on) {
                      forgetUpload(place);
                      setPartError(place, null);
                    }
                    set('picture', on, (): ColumnPicture => ({ url: '', description: '' }));
                  }}
                  data-testid={t(`${base}-con-imagen`)}
                />
                <Checkbox
                  label={SETTINGS_WORDS.text}
                  aria-label={`${SETTINGS_WORDS.text}${of}`}
                  checked={value.text !== undefined}
                  onChange={(event) => set('text', event.currentTarget.checked, () => emptyRich())}
                  data-testid={t(`${base}-con-texto`)}
                />
                <Checkbox
                  label={SETTINGS_WORDS.button}
                  aria-label={`${SETTINGS_WORDS.button}${of}`}
                  checked={value.button !== undefined}
                  onChange={(event) => set('button', event.currentTarget.checked, (): ColumnButton => ({ label: '', link: '' }))}
                  data-testid={t(`${base}-con-boton`)}
                />
                {pictureLocked ? (
                  <span id={whyId} className="w-full text-sm text-gray-600" data-testid={t(`${base}-imagen-por-que`)}>
                    {SETTINGS_WORDS.pictureNeedsSave}
                  </span>
                ) : null}
              </div>
            )}
            {!sideHasSomething(value) ? <p className="text-sm text-gray-600">{SETTINGS_WORDS.sideEmpty}</p> : null}
            {value.picture ? (
              <PictureFields
                value={value.picture}
                withLink
                inputId={`${t(base)}-${block.key}-archivo`}
                ids={{ file: t(`${base}-imagen-archivo`), description: t(`${base}-imagen-descripcion`), link: t(`${base}-imagen-enlace`), error: t(`${base}-imagen-error`) }}
                readOnly={readOnly}
                canUpload={canUpload}
                uploading={uploading.has(place)}
                errors={partErrors[place] ? { url: partErrors[place] } : {}}
                nameSuffix={of}
                onChange={(picture) =>
                  changeSide(side, (current) => ({ ...current, picture: { url: picture.url, description: picture.description, ...(picture.link !== undefined ? { link: picture.link } : {}) } }))
                }
                onFile={(file) =>
                  uploadTo(
                    place,
                    file,
                    (url) => {
                      setPartError(place, null);
                      // Into the side's picture as it is now: a picture taken away is never brought back.
                      changeSide(side, (current) => (current.picture ? { ...current, picture: { ...current.picture, url } } : current));
                    },
                    (message) => setPartError(place, message)
                  )
                }
              />
            ) : null}
            {value.text !== undefined ? (
              <RichTextEditor
                value={value.text}
                onChange={(body) => changeSide(side, (current) => ({ ...current, text: body }))}
                brand={brand}
                background={block.background ?? null}
                label={`Texto del ${name}`}
                readOnly={readOnly}
                testId={t(`${base}-texto`)}
                t={(id) => t(id.replace(/^correos-texto/, `${base}-texto`))}
                nameSuffix={of}
              />
            ) : null}
            {value.button ? (
              <>
                <Field label="Texto del botón" required>
                  <Input
                    value={value.button.label}
                    readOnly={readOnly}
                    aria-label={`Texto del botón${of}`}
                    onChange={(event) => {
                      const label = event.currentTarget.value;
                      changeSide(side, (current) => ({ ...current, button: { label, link: current.button?.link ?? '' } }));
                    }}
                    data-testid={t(`${base}-boton-texto`)}
                  />
                </Field>
                <Field label="Enlace del botón" required help="Empieza con https://, http:// o mailto:.">
                  <Input
                    type="url"
                    value={value.button.link}
                    readOnly={readOnly}
                    aria-label={`Enlace del botón${of}`}
                    onChange={(event) => {
                      const link = event.currentTarget.value;
                      changeSide(side, (current) => ({ ...current, button: { label: current.button?.label ?? '', link } }));
                    }}
                    data-testid={t(`${base}-boton-enlace`)}
                  />
                </Field>
              </>
            ) : null}
          </fieldset>
        );
      })}
    </div>
  );
}
