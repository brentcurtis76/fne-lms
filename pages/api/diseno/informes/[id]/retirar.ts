import type { NextApiRequest, NextApiResponse } from 'next';
import { createServiceRoleClient, loggableError } from '../../../../../lib/api-auth';
import { sendDisenoNotFound } from '../../../../../lib/diseno/switch';
import { dispatchDisenoNotices, newDispatchOwner } from '../../../../../lib/diseno/notices/dispatch';
import { isUuid, queryValue, readInformeCaller } from '../../../../../lib/diseno/informes/caller';
import { sendInformeError } from '../../../../../lib/diseno/informes/errors';
import { isCleanString } from '../../../../../lib/diseno/shared/nul';

/**
 * POST /api/diseno/informes/[id]/retirar `{ reason }` (Diseño 2027, release 2): an FNE admin withdraws informe
 * `id` with a reason (1 to 500 characters). `diseno_informe_withdraw` with the admin's own session decides:
 * anyone else, an unknown informe and a school that is off get the component's one 404. The record stays; the
 * informe has no current version until a new one is loaded.
 * Answer: `{ informeId, versionId, versionNo, withdrawnAt }`.
 *
 * After the act the notice dispatcher runs once, best effort (limit 25, 20 seconds); a failed dispatch never fails
 * the withdrawal.
 */
export const config = { maxDuration: 60 };

const DISPATCH_LIMIT = 25;
const DISPATCH_BUDGET_MS = 20_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return sendDisenoNotFound(res);

  const caller = await readInformeCaller(req, res);
  if (!caller) return sendDisenoNotFound(res);
  const informeId = queryValue(req.query.id);
  if (!isUuid(informeId)) return sendDisenoNotFound(res);
  const reason = (req.body && typeof req.body === 'object' ? (req.body as { reason?: unknown }).reason : undefined);
  // A reason holding a NUL character (U+0000) is answered as a reason that is not a text: the database refuses it.
  const reasonText = isCleanString(reason) ? reason.slice(0, 2000) : null;

  let answer: { informeId: string | null; versionId: string | null; versionNo: number | null; withdrawnAt: string | null };
  try {
    const { data, error } = await caller.sessionClient.rpc('diseno_informe_withdraw', {
      p_informe_id: informeId.toLowerCase(),
      p_reason: reasonText,
    });
    if (error) return sendInformeError(res, error);
    const row = (data ?? {}) as Record<string, unknown>;
    answer = {
      informeId: isUuid(row.informe_id) ? row.informe_id : null,
      versionId: isUuid(row.version_id) ? row.version_id : null,
      versionNo: typeof row.version_no === 'number' ? row.version_no : null,
      withdrawnAt: typeof row.withdrawn_at === 'string' ? row.withdrawn_at : null,
    };
  } catch {
    return sendInformeError(res, null);
  }

  try {
    await dispatchDisenoNotices(createServiceRoleClient(), {
      owner: newDispatchOwner('informe-withdraw'),
      limit: DISPATCH_LIMIT,
      budgetMs: DISPATCH_BUDGET_MS,
    });
  } catch (error) {
    console.error('[diseno-informes] dispatch failed', loggableError(error));
  }

  return res.status(200).json(answer);
}
