import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Count,
  Field,
  LoadingBlock,
  Notice,
  Select,
  Textarea,
} from '../../../ui/kit';
import {
  deleteComment,
  editComment,
  fetchComments,
  resolveComment,
  writeComment,
} from '../../../../lib/diseno/colaboracion/client';
import type { DisenoClientResult } from '../../../../lib/diseno/colaboracion/client';
import type { CommentPart, CommentThread, DisenoComment } from '../../../../lib/diseno/colaboracion/shapes';
import { momentText } from '../archivo';
import { Iniciales } from '../personas/textos';

/**
 * Diseño 2027, release 3: one thread of comments (PRD 8.7; pictures 02, 06, 07). Without `promesaId` it is
 * «Conversación del curso» («Conversación de la vía» on a school vía); with it, the «Comentarios» of that promesa (`?promesa=`). Comments in order, newest last,
 * each with its author, day and text; answers under the comment they answer. Write and answer where the answer's
 * `can_write` says; edit and delete one's own (`mine`); «Marcar como resuelto» where `can_resolve` says. A deleted
 * comment shows «Comentario eliminado», never its text; a resolved comment says «Resuelto» in words. A 404 (the caller
 * may not read comments) renders nothing at all. It reads its own answer once on mount, and again after an act.
 */

/** A part of the promesa a comment may point at, as the promesa page knows it («Hito 2»). */
export interface ConversacionParte {
  part: CommentPart;
  /** The hito's or condición's id; null for «niveles» and «fecha_evidencia». */
  partKey: string | null;
  label: string;
}

export interface ConversacionProps {
  disenoId: string;
  /** The promesa whose thread this is; absent: «Conversación del curso». */
  promesaId?: string;
  /** For a promesa's thread: the parts a comment may point at (the select «Sobre»). Absent: the whole promesa only. */
  partes?: ConversacionParte[];
  /** The diseño's kind, for the title of the thread without a promesa; absent: a course. */
  subjectKind?: 'course' | 'via';
}

const PART_WORDS: Record<CommentPart, string> = {
  niveles: 'Niveles',
  fecha_evidencia: 'Fecha y evidencia',
  condicion: 'Una condición',
  hito: 'Un hito',
};

const ACT_FAILED = 'No se pudo completar la acción. Inténtalo de nuevo.';
const EMPTY_BODY = 'Escribe tu comentario antes de enviarlo.';

function sentenceOf<T>(result: DisenoClientResult<T>): string | null {
  if (result.kind === 'ok') return null;
  if (result.kind === 'refused') return result.message;
  if (result.kind === 'failed') return result.message ?? ACT_FAILED;
  return ACT_FAILED;
}

/** «Sobre: Hito 2», from the promesa page's labels, else the part's general word. */
export function sobreText(comment: Pick<DisenoComment, 'part' | 'part_key'>, partes: ConversacionParte[] = []): string | null {
  if (!comment.part) return null;
  const known = partes.find((p) => p.part === comment.part && (p.partKey ?? null) === (comment.part_key ?? null));
  return `Sobre: ${known ? known.label : PART_WORDS[comment.part]}`;
}

type Load = { kind: 'loading' } | { kind: 'hidden' } | { kind: 'failed' } | { kind: 'ready'; thread: CommentThread };

function Escritura({
  label,
  submitLabel,
  initial = '',
  partes,
  onSubmit,
  onCancel,
  testId,
}: {
  label: string;
  submitLabel: string;
  initial?: string;
  partes?: ConversacionParte[];
  onSubmit: (body: string, parte: ConversacionParte | null) => Promise<string | null>;
  onCancel?: () => void;
  testId: string;
}) {
  const [text, setText] = useState(initial);
  const [sobre, setSobre] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (text.trim() === '') {
      setError(EMPTY_BODY);
      return;
    }
    setSending(true);
    setError(null);
    const parte = partes && sobre !== '' ? (partes[Number(sobre)] ?? null) : null;
    const refusal = await onSubmit(text.trim(), parte);
    setSending(false);
    if (refusal) setError(refusal);
    else {
      setText('');
      setSobre('');
    }
  };
  return (
    <form onSubmit={send} className="space-y-2" data-testid={testId} noValidate>
      <Field label={label} error={error ?? undefined}>
        <Textarea
          rows={3}
          value={text}
          disabled={sending}
          onChange={(event) => setText(event.target.value)}
          data-testid={`${testId}-texto`}
        />
      </Field>
      <div className="flex flex-wrap items-end justify-between gap-2">
        {partes && partes.length > 0 ? (
          <Field label="Sobre" className="min-w-0">
            <Select
              value={sobre}
              disabled={sending}
              onChange={(event) => setSobre(event.target.value)}
              data-testid={`${testId}-sobre`}
            >
              <option value="">Toda la promesa</option>
              {partes.map((parte, i) => (
                <option key={`${parte.part}-${parte.partKey ?? ''}`} value={String(i)}>
                  {parte.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap gap-2">
          {onCancel ? (
            <Button size="sm" variant="quiet" onClick={onCancel} disabled={sending} data-testid={`${testId}-cancelar`}>
              Cancelar
            </Button>
          ) : null}
          <Button size="sm" variant="outline" type="submit" loading={sending} data-testid={`${testId}-enviar`}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function Conversacion({ disenoId, promesaId, partes, subjectKind }: ConversacionProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [editing, setEditing] = useState<string | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DisenoComment | null>(null);
  const [working, setWorking] = useState(false);
  const [actError, setActError] = useState<string | null>(null);

  const read = useCallback(async () => {
    const result = await fetchComments(disenoId, promesaId ?? null);
    if (result.kind === 'ok') setLoad({ kind: 'ready', thread: result.data });
    else if (result.kind === 'not_found') setLoad({ kind: 'hidden' });
    else setLoad({ kind: 'failed' });
  }, [disenoId, promesaId]);

  useEffect(() => {
    setLoad({ kind: 'loading' });
    void read();
  }, [read]);

  const title = promesaId ? 'Comentarios' : subjectKind === 'via' ? 'Conversación de la vía' : 'Conversación del curso';

  if (load.kind === 'hidden') return null;
  if (load.kind === 'loading') return <LoadingBlock label="Cargando los comentarios" />;
  if (load.kind === 'failed') {
    return (
      <Notice tone="error" title="No se pudieron cargar los comentarios." data-testid="conversacion-error-carga">
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={() => {
            setLoad({ kind: 'loading' });
            void read();
          }}
          data-testid="conversacion-reintentar"
        >
          Reintentar
        </Button>
      </Notice>
    );
  }

  const { thread } = load;
  const ids = new Set(thread.comments.map((c) => c.comment_id));
  const tops = thread.comments.filter((c) => !c.reply_to || !ids.has(c.reply_to));
  const repliesOf = (id: string) => thread.comments.filter((c) => c.reply_to === id);
  const shown = thread.comments.filter((c) => !c.deleted).length;

  const act = async <T,>(run: () => Promise<DisenoClientResult<T>>): Promise<string | null> => {
    setActError(null);
    const result = await run();
    const refusal = sentenceOf(result);
    if (refusal === null) await read();
    return refusal;
  };

  const resolve = async (comment: DisenoComment) => {
    setWorking(true);
    const refusal = await act(() => resolveComment(comment.comment_id));
    setWorking(false);
    if (refusal) setActError(refusal);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setWorking(true);
    const refusal = await act(() => deleteComment(deleting.comment_id));
    setWorking(false);
    setDeleting(null);
    if (refusal) setActError(refusal);
  };

  const renderComment = (comment: DisenoComment, isReply: boolean) => {
    const day = momentText(comment.created_at);
    const sobre = sobreText(comment, partes);
    const resolved = comment.resolved_at !== null;
    return (
      <li
        key={comment.comment_id}
        className={isReply ? 'mt-3 rounded-md bg-gray-50 p-3' : 'border-t border-gray-200 py-3 first:border-t-0'}
        data-testid="comentario"
        data-comment-id={comment.comment_id}
        data-eliminado={comment.deleted ? 'true' : 'false'}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Iniciales name={comment.author_name} />
          <span className="font-semibold text-gray-900" data-testid="comentario-autor">
            {comment.author_name}
          </span>
          {day ? (
            <span className="text-sm text-gray-600" data-testid="comentario-dia">
              {day}
            </span>
          ) : null}
          {comment.edited_at && !comment.deleted ? <span className="text-sm text-gray-600">(editado)</span> : null}
          {sobre ? (
            <Badge tone="neutral" plain data-testid="comentario-sobre">
              {sobre}
            </Badge>
          ) : null}
          {resolved ? (
            <Badge tone="success" data-testid="comentario-resuelto">
              Resuelto
            </Badge>
          ) : null}
        </div>
        {editing === comment.comment_id ? (
          <div className="mt-2">
            <Escritura
              label="Edita tu comentario"
              submitLabel="Guardar"
              initial={comment.body ?? ''}
              onCancel={() => setEditing(null)}
              onSubmit={async (body) => {
                const refusal = await act(() => editComment(comment.comment_id, body));
                if (!refusal) setEditing(null);
                return refusal;
              }}
              testId="comentario-editar-form"
            />
          </div>
        ) : comment.deleted ? (
          <p className="mt-2 text-sm italic text-gray-600" data-testid="comentario-eliminado">
            Comentario eliminado
          </p>
        ) : (
          <p className="mt-2 whitespace-pre-line break-words text-gray-900" data-testid="comentario-texto">
            {comment.body}
          </p>
        )}
        {resolved && comment.resolved_by_name ? (
          <p className="mt-1 text-sm text-gray-600" data-testid="comentario-resuelto-por">
            {`Marcado como resuelto por ${comment.resolved_by_name}${momentText(comment.resolved_at) ? ` el ${momentText(comment.resolved_at)}` : ''}.`}
          </p>
        ) : null}
        {!comment.deleted && editing !== comment.comment_id ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {!isReply && thread.can_write ? (
              <Button size="sm" variant="quiet" onClick={() => setAnswering(comment.comment_id)} data-testid="comentario-responder">
                Responder
              </Button>
            ) : null}
            {comment.mine ? (
              <>
                <Button size="sm" variant="quiet" onClick={() => setEditing(comment.comment_id)} data-testid="comentario-editar">
                  Editar
                </Button>
                <Button size="sm" variant="quiet" onClick={() => setDeleting(comment)} data-testid="comentario-eliminar">
                  Eliminar
                </Button>
              </>
            ) : null}
            {!isReply && thread.can_resolve && !resolved ? (
              <Button
                size="sm"
                variant="quiet"
                onClick={() => void resolve(comment)}
                disabled={working}
                data-testid="comentario-resolver"
              >
                Marcar como resuelto
              </Button>
            ) : null}
          </div>
        ) : null}
        {!isReply ? (
          <>
            {repliesOf(comment.comment_id).length > 0 ? (
              <ul className="pl-4 sm:pl-8">{repliesOf(comment.comment_id).map((r) => renderComment(r, true))}</ul>
            ) : null}
            {answering === comment.comment_id && thread.can_write ? (
              <div className="mt-3 pl-4 sm:pl-8">
                <Escritura
                  label={`Responde a ${comment.author_name}`}
                  submitLabel="Responder"
                  onCancel={() => setAnswering(null)}
                  onSubmit={async (body) => {
                    const refusal = await act(() =>
                      writeComment(disenoId, {
                        promesaId: promesaId ?? null,
                        part: null,
                        partKey: null,
                        body,
                        replyTo: comment.comment_id,
                      })
                    );
                    if (!refusal) setAnswering(null);
                    return refusal;
                  }}
                  testId="comentario-respuesta-form"
                />
              </div>
            ) : null}
          </>
        ) : null}
      </li>
    );
  };

  return (
    <Card data-testid="conversacion" data-promesa={promesaId ?? ''}>
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle as="h2" className="flex items-center gap-2">
          {title}
          {shown > 0 ? <Count value={shown} label={`${shown} ${shown === 1 ? 'comentario' : 'comentarios'}`} /> : null}
        </CardTitle>
      </CardHeader>
      <CardBody className="space-y-3">
        {actError ? (
          <Notice tone="error" data-testid="conversacion-rechazo">
            {actError}
          </Notice>
        ) : null}
        {tops.length === 0 ? (
          <p className="text-sm text-gray-700" data-testid="conversacion-vacia">
            Aún no hay comentarios.
          </p>
        ) : (
          <ul data-testid="conversacion-lista">{tops.map((c) => renderComment(c, false))}</ul>
        )}
        {thread.can_write ? (
          <Escritura
            label="Escribe un comentario"
            submitLabel="Comentar"
            partes={promesaId ? partes : undefined}
            onSubmit={(body, parte) =>
              act(() =>
                writeComment(disenoId, {
                  promesaId: promesaId ?? null,
                  part: parte?.part ?? null,
                  partKey: parte?.partKey ?? null,
                  body,
                  replyTo: null,
                })
              )
            }
            testId="conversacion-escribir"
          />
        ) : null}
      </CardBody>
      <ConfirmDialog
        open={deleting !== null}
        title="¿Eliminar tu comentario?"
        message="En la conversación quedará «Comentario eliminado» en su lugar."
        confirmLabel="Eliminar"
        tone="danger"
        loading={working}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
        data-testid="conversacion-eliminar"
      />
    </Card>
  );
}
