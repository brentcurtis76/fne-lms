import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../lib/diseno/ground/act';
import { sendDisenoNoticesNow } from '../../../../lib/diseno/notices/afterAct';
import { runPromesaSave, tellWaitingAfterSave } from '../../../../lib/diseno/promesas/act';
import {
  FIELDS_BODY_SENTENCE,
  PROMESA_GENERAL_SENTENCE,
  REVISION_REQUIRED_SENTENCE,
  VIEW_FAILED_SENTENCE,
  sendMethodNotAllowed,
  sendPromesaBadRequest,
} from '../../../../lib/diseno/promesas/errors';
import { readPromesaView } from '../../../../lib/diseno/promesas/readers';
import { parseSaveBody } from '../../../../lib/diseno/promesas/requests';

/**
 * /api/diseno/promesas/[id] (Diseño 2027, releases 3 and 4, PRD 6, 8.1 to 8.5): one promesa.
 *
 * GET: the promesa as the caller may see it (`diseno_promesa_view`). The database decides which view it is
 * (`caller.is_realizador`, `caller.is_contraparte`, `caller.is_provider`; all false: a collaborator or the
 * audience) and which acts it offers (`puede`); the route passes both through and computes neither. Release 4's
 * keys (hitos' declarations, avances, alerts, the renegotiation and past terms, the closing, the reclamo,
 * reconocimientos, «Nace de», «Registro posterior»: R4 contract, section 4) are shaped like the rest, only the known
 * keys, as the database gives them to this caller.
 * PUT `{ expectedState, expectedRevision, fields }`: saves the fields of a draft or a returned promesa
 * (`diseno_promesa_save`); `expectedState` and `expectedRevision` are the view's `state` and `revision`, both
 * REQUIRED (missing: 400); the answer is `{ promesa_id, revision }`. Someone else's change meanwhile is the
 * database's `stale`: 409 with its sentence. The route reads the view first: it names the promesa's diseño, and
 * only the person a cargo (`caller.is_realizador`) reaches the save; anyone else gets the one 404 and calls no
 * write. When the view says «Proponer» is blocked for want of a contraparte, the equipo directivo is told once
 * after the save.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the body (400 with a
 * sentence), then the database. Every "may not", "does not exist" and "switched off" is the one 404 body.
 */
const METHODS = ['GET', 'PUT'] as const;

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const rawId = req.query.id;
  if (!isUuid(rawId)) return sendDisenoNotFound(res);
  const promesaId = rawId.toLowerCase();

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'GET') {
    const view = await readPromesaView(session, promesaId);
    if (view.kind === 'not_found') return sendDisenoNotFound(res);
    if (view.kind === 'error') return res.status(500).json({ error: VIEW_FAILED_SENTENCE });
    return res.status(200).json(view.answer);
  }

  const parsed = parseSaveBody(req.body as unknown);
  if (parsed.ok === false) {
    return sendPromesaBadRequest(res, parsed.reason === 'revision' ? REVISION_REQUIRED_SENTENCE : FIELDS_BODY_SENTENCE);
  }

  // The door: the database's view, read with the person's session. Only the person a cargo saves.
  const view = await readPromesaView(session, promesaId);
  if (view.kind === 'not_found') return sendDisenoNotFound(res);
  if (view.kind === 'error') return res.status(500).json({ error: PROMESA_GENERAL_SENTENCE });
  if (!view.answer.caller.is_realizador) return sendDisenoNotFound(res);

  const saved = await runPromesaSave(res, session, {
    disenoId: view.answer.diseno_id,
    promesaId,
    expectedState: parsed.value.expectedState,
    expectedRevision: parsed.value.expectedRevision,
    fields: parsed.value.fields,
  });
  if (!saved) return;

  if (view.answer.proponer_bloqueado === 'no_contraparte') await tellWaitingAfterSave(session, view.answer.diseno_id);

  // NOTICES (part N): what the act wrote into the ledger is sent now, best effort, before the answer (S7).
  await sendDisenoNoticesNow(deadline);
  return res.status(200).json(saved);
}
