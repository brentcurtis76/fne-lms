import type { NextApiRequest, NextApiResponse } from 'next';
import { isUuid, queryValue, readInformeCaller } from '../../../../lib/diseno/informes/caller';
import { parseSchoolId, sendDisenoNotFound } from '../../../../lib/diseno/switch';
import { groundRequestDeadline } from '../../../../lib/diseno/ground/act';
import { holdDisenoAnswer, sendDisenoNoticesNow } from '../../../../lib/diseno/notices/afterAct';
import { runContraparteAct } from '../../../../lib/diseno/contrapartes/act';
import {
  ASSIGN_BODY_SENTENCE,
  CONTRAPARTE_GENERAL_SENTENCE,
  SCHOOL_FAILED_SENTENCE,
  YEAR_SENTENCE,
  sendContraparteBadRequest,
  sendMethodNotAllowed,
} from '../../../../lib/diseno/contrapartes/errors';
import {
  parseRequestYear,
  readContrapartesSchool,
  readNameableContrapartes,
  resolveYear,
} from '../../../../lib/diseno/contrapartes/readers';
import { shapeAssignAnswer } from '../../../../lib/diseno/contrapartes/shapes';

/**
 * /api/diseno/contrapartes/[schoolId] (Diseño 2027, release 3, PRD 3.2): the contrapartes of one school.
 *
 * GET `?year=`: the tab «Contrapartes» of the school board, `diseno_contrapartes_school` with the caller's own
 * session, passed through typed (its own keys). The database decides who reads it (equipo directivo, assigned
 * consultores, FNE admins of a switched-on school); everyone else gets the one 404.
 *
 * POST `{ year?, realizadorId, contraparteId }`: assign, change or end (`contraparteId: null`) the contraparte of a
 * person a cargo (`diseno_contraparte_assign`); the answer is `{ ok: true, assignment_id }` (null when ended or
 * when nothing was active). `contraparteId` must be present: null ends, it is never left out by accident. The
 * route first asks `diseno_contraparte_candidates` for the same school, year and person: it answers only for the
 * people the act admits (an active equipo directivo of the school or an FNE admin, a school that is on, a person
 * a cargo of that school and year), so a consultor or a stranger calls no act and gets the one 404.
 *
 * The year, when the request names none, is `diseno_design_year()`, as release 2's school routes take it.
 * Order: the method (405), the school id's form (404), the verified person (404), the year's and body's form
 * (400 with a sentence), then the database. A failed read is a 500 with a sentence; a refused act is mapped by
 * `lib/diseno/contrapartes/errors.ts`.
 */
const METHODS = ['GET', 'POST'] as const;

interface AssignBody {
  year: number | undefined;
  realizadorId: string;
  contraparteId: string | null;
}

/** The assign body, or null when it does not have the form the route reads. */
function parseAssignBody(raw: unknown): AssignBody | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const year = parseRequestYear(body.year);
  if (year === null) return null;
  const realizadorId = body.realizadorId;
  if (!isUuid(realizadorId)) return null;
  if (!Object.prototype.hasOwnProperty.call(body, 'contraparteId')) return null;
  const rawContraparte = body.contraparteId;
  let contraparteId: string | null = null;
  if (rawContraparte !== null) {
    if (!isUuid(rawContraparte)) return null;
    contraparteId = rawContraparte.toLowerCase();
  }
  return { year, realizadorId: realizadorId.toLowerCase(), contraparteId };
}

/** The host's limit, as the ground routes have it: the sending after the act waits within it. */
export const config = { maxDuration: 60 };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // First: the answer must leave by this time, whatever the reads, the act and the sending take.
  const deadline = groundRequestDeadline();
  res.setHeader('Cache-Control', 'private, no-store');
  const method = (req.method ?? '').toUpperCase();
  if (!(METHODS as readonly string[]).includes(method)) return sendMethodNotAllowed(res, METHODS);
  const schoolId = parseSchoolId(Array.isArray(req.query.schoolId) ? undefined : req.query.schoolId);
  if (schoolId === null) return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const session = caller.sessionClient;

  if (method === 'GET') {
    if (Array.isArray(req.query.year)) return sendContraparteBadRequest(res, YEAR_SENTENCE);
    const named = parseRequestYear(queryValue(req.query.year));
    if (named === null) return sendContraparteBadRequest(res, YEAR_SENTENCE);
    const year = await resolveYear(session, named);
    if (year === null) return res.status(500).json({ error: SCHOOL_FAILED_SENTENCE });
    const result = await readContrapartesSchool(session, schoolId, year);
    if (result.kind === 'not_found') return sendDisenoNotFound(res);
    if (result.kind === 'error') return res.status(500).json({ error: SCHOOL_FAILED_SENTENCE });
    return res.status(200).json(result.answer);
  }

  const body = parseAssignBody(req.body);
  if (!body) return sendContraparteBadRequest(res, ASSIGN_BODY_SENTENCE);
  const year = await resolveYear(session, body.year);
  if (year === null) return res.status(500).json({ error: CONTRAPARTE_GENERAL_SENTENCE });

  // Who may assign: the database's own answer for this school, year and person a cargo. NULL is the one 404 and
  // no act is called.
  const door = await readNameableContrapartes(session, schoolId, year, body.realizadorId);
  if (door.kind === 'not_found') return sendDisenoNotFound(res);
  if (door.kind === 'error') return res.status(500).json({ error: CONTRAPARTE_GENERAL_SENTENCE });

  // NOTICES (part N): the act's answer is held; what a successful act wrote into the ledger is sent now, best
  // effort, and then the answer leaves exactly as the act wrote it (S7).
  const held = holdDisenoAnswer(res);
  await runContraparteAct(
    held.res,
    session,
    'diseno_contraparte_assign',
    {
      p_school_id: schoolId,
      p_year: year,
      p_realizador_id: body.realizadorId,
      p_contraparte_id: body.contraparteId,
    },
    shapeAssignAnswer
  );
  if (held.succeeded()) await sendDisenoNoticesNow(deadline);
  return held.send();
}
