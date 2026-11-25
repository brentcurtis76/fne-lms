import React, { useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Button, Card, CardBody, CardHeader, CardTitle, Field, Input, Notice, Textarea } from '../ui/kit';
import { callApi, failureText } from './api';
import { campaignApi, ResultNotice, type CampaignDetail } from './CampaignFrame';
import {
  BLOCK_KIND_WORDS,
  moveBlock,
  newBlock,
  NO_ERRORS,
  refusalMessages,
  removeBlock,
  replaceBlock,
  sortRefusals,
  stateWord,
  toEditorBlocks,
  toStoredBlocks,
  type EditorBlock,
  type FieldErrors,
} from './campaign-screens';

const IMAGE_MAX_BYTES = 2 * 1024 * 1024;

type Result = { tone: 'success' | 'error' | 'warning'; title: string; text?: string; n: number };

/**
 * The editor of a campaign (W1): subject, preview line and the blocks (text, picture, button), each moved with
 * «Subir» and «Bajar» and removable. Saving sends the whole draft; the server checks it and its refusals appear
 * beside the field they are about. A campaign that has started (or was cancelled) is shown read-only.
 *
 * `campaign` null is a new campaign: the first save creates it and the page moves to its address. A picture is
 * uploaded to the campaign it belongs to, so pictures can be added once the campaign has been saved once: before
 * that, «Agregar imagen» is off and says why beside it.
 */
export function CampaignEditor({ campaign, onSaved }: { campaign: CampaignDetail | null; onSaved?: () => void }) {
  const router = useRouter();
  const readOnly = campaign !== null && !campaign.editable;
  const [subject, setSubject] = useState(campaign?.subject ?? '');
  const [previewLine, setPreviewLine] = useState(campaign?.previewLine ?? '');
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => (campaign ? toEditorBlocks(campaign.blocks) : [newBlock('text')]));
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(() =>
    campaign && router?.query?.guardada === '1' ? { tone: 'success', title: 'Campaña guardada.', text: 'Ya puedes agregar imágenes y ver la vista previa.', n: 0 } : null
  );
  const counter = useRef(1);
  const show = (next: Omit<Result, 'n'>) => {
    counter.current += 1;
    setResult({ ...next, n: counter.current });
  };

  const update = (index: number, block: EditorBlock) => setBlocks((current) => replaceBlock(current, index, block));
  const blockError = (index: number) => errors.blocks[index] ?? {};

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (readOnly) return;
    setSaving(true);
    setErrors(NO_ERRORS);
    setResult(null);
    const body = { subject, previewLine, blocks: toStoredBlocks(blocks), listIds: campaign?.target_list_ids ?? [] };
    const answer = campaign
      ? await callApi(campaignApi(campaign.id), { method: 'PATCH', body })
      : await callApi<{ id: string }>('/api/admin/correos/campanas', { method: 'POST', body });
    setSaving(false);
    if (answer.status === 201 && answer.body && typeof (answer.body as { id?: unknown }).id === 'string') {
      router.replace(`/admin/correos/campanas/${(answer.body as { id: string }).id}?guardada=1`);
      return;
    }
    if (answer.status === 200) {
      show({ tone: 'success', title: 'Cambios guardados.' });
      onSaved?.();
      return;
    }
    if (answer.status === 422) {
      const sorted = sortRefusals(refusalMessages(answer.body));
      setErrors(sorted);
      show({ tone: 'error', title: 'No se guardó.', text: 'Revisa los campos marcados.' });
      return;
    }
    show({ tone: 'error', title: 'No se guardó.', text: failureText(answer) });
    if (answer.status === 409) onSaved?.();
  };

  const upload = async (index: number, block: Extract<EditorBlock, { kind: 'picture' }>, file: File | undefined) => {
    if (!file || !campaign) return;
    const setUrlError = (message: string) =>
      setErrors((current) => ({ ...current, blocks: { ...current.blocks, [index]: { ...(current.blocks[index] ?? {}), url: message } } }));
    if (file.size > IMAGE_MAX_BYTES) {
      setUrlError('La imagen pesa más de 2 MB. Elige una más liviana.');
      return;
    }
    setUploading(block.key);
    const form = new FormData();
    form.append('file', file);
    let status = 0;
    let answerBody: unknown = null;
    try {
      const response = await fetch(campaignApi(campaign.id, 'imagen'), { method: 'POST', credentials: 'same-origin', body: form });
      status = response.status;
      answerBody = await response.json().catch(() => null);
    } catch {
      status = 0;
    }
    setUploading(null);
    const url = answerBody && typeof answerBody === 'object' ? (answerBody as { url?: unknown }).url : undefined;
    if (status === 201 && typeof url === 'string') {
      setBlocks((current) => current.map((item) => (item.key === block.key && item.kind === 'picture' ? { ...item, url } : item)));
      setErrors((current) => {
        const row = { ...(current.blocks[index] ?? {}) };
        delete row.url;
        return { ...current, blocks: { ...current.blocks, [index]: row } };
      });
      return;
    }
    setUrlError(failureText({ status, body: answerBody }));
  };

  const add = (kind: EditorBlock['kind']) => setBlocks((current) => [...current, newBlock(kind)]);

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-6" data-testid="correos-editor" aria-label="Contenido de la campaña">
      {readOnly && campaign ? (
        <Notice tone="neutral" title="Solo lectura." data-testid="correos-editor-solo-lectura">
          Esta campaña está «{stateWord(campaign.state, campaign.cancel_reason).toLowerCase()}» y su contenido ya no se puede cambiar.
        </Notice>
      ) : null}

      {result ? (
        <ResultNotice key={result.n} tone={result.tone} title={result.title} testId="correos-editor-resultado">
          {result.text}
          {errors.general.length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {errors.general.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : null}
        </ResultNotice>
      ) : null}

      <Card>
        <CardBody className="flex flex-col gap-4">
          <Field label="Asunto" required error={errors.subject} help="Lo que la persona ve primero en su bandeja de entrada.">
            <Input
              value={subject}
              maxLength={300}
              readOnly={readOnly}
              onChange={(event) => setSubject(event.currentTarget.value)}
              data-testid="correos-editor-asunto"
            />
          </Field>
          <Field
            label="Línea de vista previa"
            error={errors.previewLine}
            help="Opcional. El texto corto que algunas bandejas muestran después del asunto."
          >
            <Input
              value={previewLine}
              maxLength={300}
              readOnly={readOnly}
              onChange={(event) => setPreviewLine(event.currentTarget.value)}
              data-testid="correos-editor-vista-previa"
            />
          </Field>
        </CardBody>
      </Card>

      <section aria-labelledby="correos-editor-bloques" className="flex flex-col gap-4">
        <h2 id="correos-editor-bloques" className="text-lg font-semibold text-brand_primary">
          Bloques del correo
        </h2>
        {blocks.length === 0 ? (
          <Notice tone="warning" title="El correo no tiene bloques.">
            Agrega al menos un bloque de texto, imagen o botón.
          </Notice>
        ) : null}
        {blocks.map((block, index) => {
          const place = index + 1;
          const kindWord = BLOCK_KIND_WORDS[block.kind];
          const err = blockError(index);
          return (
            <Card key={block.key} data-testid="correos-bloque" data-kind={block.kind}>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle as="h3">
                  Bloque {place}: {kindWord.toLowerCase()}
                </CardTitle>
                {readOnly ? null : (
                  <span className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={index === 0}
                      aria-label={`Subir el bloque ${place}`}
                      onClick={() => {
                        setErrors(NO_ERRORS);
                        setBlocks((current) => moveBlock(current, index, -1));
                      }}
                      data-testid="correos-bloque-subir"
                    >
                      Subir
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={index === blocks.length - 1}
                      aria-label={`Bajar el bloque ${place}`}
                      onClick={() => {
                        setErrors(NO_ERRORS);
                        setBlocks((current) => moveBlock(current, index, 1));
                      }}
                      data-testid="correos-bloque-bajar"
                    >
                      Bajar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="quiet"
                      aria-label={`Quitar el bloque ${place}`}
                      onClick={() => {
                        setErrors(NO_ERRORS);
                        setBlocks((current) => removeBlock(current, index));
                      }}
                      data-testid="correos-bloque-quitar"
                    >
                      Quitar
                    </Button>
                  </span>
                )}
              </CardHeader>
              <CardBody className="flex flex-col gap-4">
                {err.general ? <Notice tone="error">{err.general}</Notice> : null}
                {block.kind === 'text' ? (
                  <>
                    <Field label="Título" help="Opcional." error={err.title}>
                      <Input
                        value={block.title ?? ''}
                        readOnly={readOnly}
                        onChange={(event) => update(index, { ...block, title: event.currentTarget.value })}
                        data-testid="correos-bloque-titulo"
                      />
                    </Field>
                    <Field
                      label="Texto"
                      required
                      error={err.body}
                      help="**así** queda en negrita; [palabras](https://…) es un enlace; una línea que empieza con «- » es una viñeta; una línea en blanco separa párrafos."
                    >
                      <Textarea
                        rows={6}
                        value={block.body}
                        readOnly={readOnly}
                        onChange={(event) => update(index, { ...block, body: event.currentTarget.value })}
                        data-testid="correos-bloque-texto"
                      />
                    </Field>
                  </>
                ) : null}
                {block.kind === 'picture' ? (
                  <PictureFields
                    block={block}
                    index={index}
                    readOnly={readOnly}
                    canUpload={campaign !== null}
                    uploading={uploading === block.key}
                    errors={err}
                    onChange={(next) => update(index, next)}
                    onFile={(file) => upload(index, block, file)}
                  />
                ) : null}
                {block.kind === 'button' ? (
                  <>
                    <Field label="Texto del botón" required error={err.label}>
                      <Input
                        value={block.label}
                        readOnly={readOnly}
                        onChange={(event) => update(index, { ...block, label: event.currentTarget.value })}
                        data-testid="correos-bloque-boton-texto"
                      />
                    </Field>
                    <Field label="Enlace del botón" required error={err.link} help="Empieza con https://, http:// o mailto:.">
                      <Input
                        type="url"
                        value={block.link}
                        readOnly={readOnly}
                        onChange={(event) => update(index, { ...block, link: event.currentTarget.value })}
                        data-testid="correos-bloque-boton-enlace"
                      />
                    </Field>
                  </>
                ) : null}
              </CardBody>
            </Card>
          );
        })}

        {readOnly ? null : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Agregar un bloque">
            <Button type="button" variant="outline" onClick={() => add('text')} data-testid="correos-agregar-texto">
              Agregar texto
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={campaign === null}
              aria-describedby={campaign === null ? 'correos-agregar-imagen-por-que' : undefined}
              onClick={() => {
                if (campaign !== null) add('picture');
              }}
              data-testid="correos-agregar-imagen"
            >
              Agregar imagen
            </Button>
            <Button type="button" variant="outline" onClick={() => add('button')} data-testid="correos-agregar-boton">
              Agregar botón
            </Button>
            {campaign === null ? (
              <span id="correos-agregar-imagen-por-que" className="self-center text-sm text-gray-600" data-testid="correos-agregar-imagen-por-que">
                Guarda la campaña una vez para agregar imágenes.
              </span>
            ) : null}
          </div>
        )}
      </section>

      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={saving} data-testid="correos-editor-guardar">
            {campaign ? 'Guardar cambios' : 'Guardar campaña'}
          </Button>
          <span className="text-sm text-gray-600">Guardar no envía nada.</span>
        </div>
      )}
    </form>
  );
}

function PictureFields({
  block,
  index,
  readOnly,
  canUpload,
  uploading,
  errors,
  onChange,
  onFile,
}: {
  block: Extract<EditorBlock, { kind: 'picture' }>;
  index: number;
  readOnly: boolean;
  canUpload: boolean;
  uploading: boolean;
  errors: Partial<Record<string, string>>;
  onChange: (block: Extract<EditorBlock, { kind: 'picture' }>) => void;
  onFile: (file: File | undefined) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = `correos-bloque-${index}-archivo`;
  const errorId = `${inputId}-error`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-gray-700 nuevo:text-[0.8125rem] nuevo:font-semibold nuevo:text-brand_primary">
          Imagen
        </label>
        {block.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={block.url} alt={block.description || 'Imagen del bloque, todavía sin descripción'} className="max-h-40 max-w-full self-start border border-gray-200" />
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
              data-testid="correos-bloque-imagen-archivo"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" loading={uploading} disabled={!canUpload} onClick={() => inputRef.current?.click()}>
                {block.url ? 'Cambiar imagen' : 'Subir imagen'}
              </Button>
              <span className="text-sm text-gray-600">
                {canUpload ? 'PNG, JPG, GIF o WEBP, de hasta 2 MB.' : 'Guarda la campaña una vez para poder subir imágenes.'}
              </span>
            </div>
          </>
        )}
        {errors.url ? (
          <span id={errorId} className="text-sm text-red-600 nuevo:text-xs" data-testid="correos-bloque-imagen-error">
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
        <Input
          value={block.description}
          readOnly={readOnly}
          onChange={(event) => onChange({ ...block, description: event.currentTarget.value })}
          data-testid="correos-bloque-imagen-descripcion"
        />
      </Field>
      <Field label="Enlace de la imagen" help="Opcional. Adónde lleva la imagen al hacer clic." error={errors.link}>
        <Input
          type="url"
          value={block.link ?? ''}
          readOnly={readOnly}
          onChange={(event) => onChange({ ...block, link: event.currentTarget.value })}
          data-testid="correos-bloque-imagen-enlace"
        />
      </Field>
    </>
  );
}
