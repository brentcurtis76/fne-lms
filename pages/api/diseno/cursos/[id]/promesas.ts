import type { NextApiRequest, NextApiResponse } from 'next';
import { queryValue, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { parseDisenoId } from '../../../../../lib/diseno/reader';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../../lib/diseno/ground/act';
import { sendDisenoNoticesNow } from '../../../../../lib/diseno/notices/afterAct';
import { runPromesaSave, tellWaitingAfterSave } from '../../../../../lib/diseno/promesas/act';
import {
  FIELDS_BODY_SENTENCE,
  FORM_FAILED_SENTENCE,
  LIST_FAILED_SENTENCE,
  PEOPLE_FAILED_SENTENCE,
  PROMESA_GENERAL_SENTENCE,
  sendMethodNotAllowed,
  sendPromesaBadRequest,
} from '../../../../../lib/diseno/promesas/errors';
import { readPromesaForm, readPromesaPeople, readPromesasOf } from '../../../../../lib/diseno/promesas/readers';
import { parseCreateBody } from '../../../../../lib/diseno/promesas/requests';
import { hasNul } from '../../../../../lib/diseno/shared/nul';

/**
 * /api/diseno/cursos/[id]/promesas (Diseño 2027, release 3, PRD 6, 8.1): the promesas of one diseño.
 *
 * GET: the promesas the caller may read (`diseno_promesas_of`), each with its state and revision, passed through
 * typed. The database already gives each caller only what they may read (drafts: the person a cargo and the
 * collaborators only); this route neither narrows nor widens the list.
 * GET `?formulario=1`: what the form needs before a promesa exists (`diseno_promesa_form`: the contraparte's
 * status, the audience, the promesas that may be supported, the prácticas already taken). The database answers
 * the person a cargo only.
 * GET `?buscar=<texto>`: the people who may be named in a condición (`diseno_promesa_people`, at most 20, by name;
 * an empty list under two letters). The person a cargo only.
 * POST `{ fields }`: a new draft (`diseno_promesa_save` without a promesa id and without a revision); 201
 * `{ promesa_id, revision }`. The route reads the form first (the person a cargo's door: anyone else calls no
 * write); after the creation, when the form says the diseño has no contraparte, the equipo directivo is told once.
 *
 * Order: the method (405 for any other), the id's form (404), the verified person (404), the body (400 with a
 * sentence), then the database. Every "may not", "does not exist" and "switched off" is the one 404 body. A failed
 * read is a 500 with a sentence; a refused write is mapped by `lib/diseno/promesas/errors.ts`.
 */
const METHODS = ['GET', 'POST'] as const;

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const disenoId = parseDisenoId(req.query.id);
  if (!disenoId) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'GET') {
    const buscar = queryValue(req.query.buscar);
    if (buscar !== undefined) {
      // A NUL character cannot reach the database (it refuses it): refused here, never stripped (lib/diseno/shared/nul.ts).
      if (hasNul(buscar)) return sendPromesaBadRequest(res, PEOPLE_FAILED_SENTENCE);
      const people = await readPromesaPeople(session, disenoId, buscar);
      if (people.kind === 'not_found') return sendDisenoNotFound(res);
      if (people.kind === 'error') return res.status(500).json({ error: PEOPLE_FAILED_SENTENCE });
      return res.status(200).json(people.answer);
    }
    if (queryValue(req.query.formulario) === '1') {
      const form = await readPromesaForm(session, disenoId);
      if (form.kind === 'not_found') return sendDisenoNotFound(res);
      if (form.kind === 'error') return res.status(500).json({ error: FORM_FAILED_SENTENCE });
      return res.status(200).json(form.answer);
    }
    const list = await readPromesasOf(session, disenoId);
    if (list.kind === 'not_found') return sendDisenoNotFound(res);
    if (list.kind === 'error') return res.status(500).json({ error: LIST_FAILED_SENTENCE });
    return res.status(200).json(list.answer);
  }

  const parsed = parseCreateBody(req.body as unknown);
  if (!parsed.ok) return sendPromesaBadRequest(res, FIELDS_BODY_SENTENCE);

  // The door: the form is read only by the person a cargo now, in a school that is on.
  const form = await readPromesaForm(session, disenoId);
  if (form.kind === 'not_found') return sendDisenoNotFound(res);
  if (form.kind === 'error') return res.status(500).json({ error: PROMESA_GENERAL_SENTENCE });

  const saved = await runPromesaSave(res, session, {
    disenoId,
    promesaId: null,
    expectedState: null,
    expectedRevision: null,
    fields: parsed.value,
  });
  if (!saved) return;

  if (form.answer.contraparte.status === 'none') await tellWaitingAfterSave(session, disenoId);

  // NOTICES (part N): what the act wrote into the ledger is sent now, best effort, before the answer (S7).
  await sendDisenoNoticesNow(deadline);
  return res.status(201).json(saved);
}
